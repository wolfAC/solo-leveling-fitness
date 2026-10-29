import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show debugPrint;
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import '../connectivity/connectivity_service.dart';
import 'bridge_connection_state.dart';
import 'bridge_event.dart';
import 'bridge_log_entry.dart';
import 'bridge_message_contract.dart';
import 'web_navigation_policy.dart';

/// Owns the single [InAppWebViewController] for the bridge POC and every
/// piece of delivery bookkeeping around it: an outbound queue (persisted, so
/// nothing is lost across app restarts), inbound duplicate detection, and an
/// ACK/retry protocol for outbound events that request one.
///
/// Wire protocol (must match `web_poc/src/bridge.js`):
/// - App→Web: `controller.callAsyncJavaScript(functionBody:
///   "window.__nativeBridge.dispatch(event);", arguments: {'event': ...})`.
///   The React app defines `window.__nativeBridge.dispatch(eventObject)`.
///   Uses `callAsyncJavaScript`'s argument map rather than
///   `evaluateJavascript` + string-interpolated JSON, so payload content
///   never has to be safely embedded into a JS source string.
/// - Web→App: JS calls
///   `window.flutter_inappwebview.callHandler('nativeBridgeHandler', eventObject)`,
///   which arrives here as `arguments.first`, already JSON-decoded, and is
///   validated against [BridgeMessageContract] before it reaches
///   [inboundEvents]/ACK/dedup — see [_processInboundRaw].
///
/// Every attach cycle gets a fresh session token (see [attachController]),
/// handed to the web app via a `SESSION_INIT` event sent right after its
/// `BRIDGE_READY` handshake. The web app must echo it on every subsequent
/// message; a missing/stale token is rejected. This is sender-authenticity
/// and cross-reload replay protection for *this WebView instance* — not
/// real user authentication (the app has no login/session system yet).
///
/// Registered once as a `get_it` singleton (mirrors [ConnectivityService]);
/// the demo page attaches/detaches its controller as it's created/disposed.
class BridgeService {
  final ConnectivityService connectivityService;
  final SharedPreferences prefs;

  static const handlerName = 'nativeBridgeHandler';
  static const _queuePrefsKey = 'bridge_outbound_queue_v1';
  static const _maxDedupEntries = 200;
  static const _dedupTtl = Duration(minutes: 10);
  static const _ackTimeout = Duration(seconds: 4);
  static const _maxRetryAttempts = 3;
  static const _retryBackoff = [
    Duration(seconds: 2),
    Duration(seconds: 5),
    Duration(seconds: 10),
  ];

  static const _uuid = Uuid();

  InAppWebViewController? _controller;
  BridgeConnectionState _connectionState = BridgeConnectionState.disconnected;
  bool _flushing = false;

  /// Fresh per [attachController] call. `null` before the first attach.
  /// Stamped onto every outbound event and required (matching) on every
  /// inbound one, except the bootstrap `BRIDGE_READY` handshake itself.
  String? _sessionToken;

  /// Set by [attachController]; inbound calls from any other origin (or from
  /// a sub-frame such as an embedded checkout) are dropped.
  WebNavigationPolicy? _originPolicy;

  final List<BridgeEvent> _queue = [];
  final Map<String, BridgeLogEntry> _pendingAcks = {};
  final Map<String, Timer> _ackTimers = {};
  final Map<String, DateTime> _dedupSeen = {};

  final _readyController = StreamController<bool>.broadcast();
  final _connectionController =
      StreamController<BridgeConnectionState>.broadcast();
  final _inboundController = StreamController<BridgeEvent>.broadcast();
  final _logController = StreamController<BridgeLogEntry>.broadcast();

  StreamSubscription<bool>? _connectivitySub;

  BridgeService({required this.connectivityService, required this.prefs}) {
    _connectivitySub = connectivityService.onStatusChanged.listen((online) {
      if (online) unawaited(_maybeFlush());
    });
  }

  BridgeConnectionState get connectionState => _connectionState;
  Stream<BridgeConnectionState> get connectionStateStream =>
      _connectionController.stream;

  /// True only once React's `BRIDGE_READY` was validated for the current
  /// page load.
  bool get isReady => _connectionState == BridgeConnectionState.connected;

  /// Emits `true` on connect and `false` on leaving `connected`.
  Stream<bool> get readyStream => _readyController.stream;

  /// Validated, deduped, non-control Web→App events.
  Stream<BridgeEvent> get inboundEvents => _inboundController.stream;

  /// Unified log for the demo UI — every outbound status transition and
  /// every inbound receive/duplicate/malformed entry.
  Stream<BridgeLogEntry> get logStream => _logController.stream;

  /// Loads any outbound events persisted from a previous run (app was
  /// killed mid-delivery) so they flush again once the WebView is ready.
  Future<void> initialize() async {
    final raw = prefs.getString(_queuePrefsKey);
    if (raw == null) return;
    try {
      final decoded = jsonDecode(raw) as List;
      _queue.addAll(
        decoded
            .whereType<Map>()
            .map((e) => BridgeEvent.fromJson(Map<String, dynamic>.from(e))),
      );
    } catch (_) {
      // Corrupt persisted queue — start clean rather than crash startup.
      await prefs.remove(_queuePrefsKey);
    }
  }

  void attachController(
    InAppWebViewController controller, {
    required WebNavigationPolicy originPolicy,
  }) {
    _controller = controller;
    _originPolicy = originPolicy;
    // Fresh token every attach cycle: a token captured before a reload (or
    // from a previous WebView instance) is no longer the current one, so
    // any inbound message still carrying it fails closed as `invalidSession`.
    _sessionToken = _newSessionToken();
    _setConnectionState(BridgeConnectionState.connecting);
    controller.addJavaScriptHandler(
      handlerName: handlerName,
      callback: _onJsMessage,
    );
  }

  /// The attached WebView started a new main-frame load (initial load or
  /// reload). The previous page's bridge is gone, so drop back to
  /// `connecting` and invalidate its session token; the new page's
  /// `BRIDGE_READY` reconnects. No-op when nothing is attached.
  void markPageLoading() {
    if (_controller == null) return;
    _sessionToken = _newSessionToken();
    _setConnectionState(BridgeConnectionState.connecting);
  }

  /// The WebView's renderer/content process died; nothing can answer until
  /// it is reloaded (which calls [markPageLoading]).
  void markWebViewLost() {
    if (_controller == null) return;
    _sessionToken = _newSessionToken();
    _setConnectionState(BridgeConnectionState.disconnected);
  }

  String _newSessionToken() => 'SESS-${_uuid.v4()}';

  void _setConnectionState(BridgeConnectionState next) {
    debugPrint(
      '[BridgeSvc] _setConnectionState ${_connectionState.name} -> '
      '${next.name}${_connectionState == next ? ' (no-op)' : ''}',
    );
    if (_connectionState == next) return;
    final wasReady = isReady;
    _connectionState = next;
    _connectionController.add(next);
    if (isReady != wasReady) _readyController.add(isReady);
  }

  /// Called when the demo page is disposed. Outstanding sends will fail and
  /// retry/expire normally; re-attaching (page reopened) lets a still-queued
  /// event resume once `BRIDGE_READY` re-fires.
  void detachController() {
    _controller = null;
    _originPolicy = null;
    _sessionToken = null;
    _setConnectionState(BridgeConnectionState.disconnected);
  }

  /// App→Web. Queues (and persists) the event, then attempts delivery
  /// immediately if the web app is ready and the device is online.
  Future<void> sendEvent(BridgeEvent event) async {
    _queue.add(event);
    await _persistQueue();
    _emitLog(BridgeLogEntry(
      id: event.eventId,
      direction: BridgeDirection.appToWeb,
      event: event,
      status: BridgeDeliveryStatus.queued,
    ));
    unawaited(_maybeFlush());
  }

  /// Test/demo seam: feeds [rawPayload] through the exact same inbound
  /// validation/dedup/ack pipeline as a real `callHandler` message, without
  /// needing the React app's cooperation. Used by the "malformed event"
  /// demo control (an intentionally broken payload).
  Future<void> debugSimulateInboundRaw(Object? rawPayload) =>
      _processInboundRaw(rawPayload);

  void dispose() {
    _connectivitySub?.cancel();
    for (final timer in _ackTimers.values) {
      timer.cancel();
    }
    _readyController.close();
    _connectionController.close();
    _inboundController.close();
    _logController.close();
  }

  // --- outbound ---

  Future<void> _maybeFlush() async {
    if (_flushing) return;
    _flushing = true;
    try {
      while (_queue.isNotEmpty && isReady && connectivityService.isOnline) {
        final event = _queue.removeAt(0);
        await _persistQueue();
        await _dispatch(event);
      }
    } finally {
      _flushing = false;
    }
  }

  Future<void> _dispatch(BridgeEvent event) async {
    final entry = BridgeLogEntry(
      id: event.eventId,
      direction: BridgeDirection.appToWeb,
      event: event,
      status: BridgeDeliveryStatus.sending,
      attempt: event.retryCount,
      sentAt: DateTime.now(),
    );
    _emitLog(entry);

    // Registered *before* the JS call, not after awaiting it: the WebView
    // can call back into Dart via addJavaScriptHandler synchronously while
    // evaluateJavascript's own Future is still pending (the dispatched JS
    // runs and can call `callHandler` before the outer platform-channel
    // call returns). If a same-tick ACK arrived and this map entry didn't
    // exist yet, `_handleAck` would silently find nothing to clear, and the
    // event would time out and retry despite having already been acked.
    if (event.ackRequired) {
      _pendingAcks[event.eventId] =
          entry.copyWith(status: BridgeDeliveryStatus.awaitingAck);
    }

    final controller = _controller;
    try {
      if (controller == null) {
        throw StateError('No WebView attached');
      }
      final stamped = event.copyWith(sessionToken: _sessionToken);
      await controller.callAsyncJavaScript(
        functionBody: 'window.__nativeBridge.dispatch(event);',
        arguments: {'event': stamped.toJson()},
      );
    } catch (e) {
      _pendingAcks.remove(event.eventId);
      _handleDispatchFailure(event, entry, e);
      return;
    }

    if (!event.ackRequired) {
      _emitLog(entry.copyWith(status: BridgeDeliveryStatus.sent));
      return;
    }

    // Still present means no synchronous ACK arrived during the call above
    // — safe now to surface "awaiting ack" and start the timeout clock. If
    // it's gone, `_handleAck` already resolved and logged it as `acked`.
    final stillPending = _pendingAcks[event.eventId];
    if (stillPending != null) {
      _emitLog(stillPending);
      _scheduleAckTimeout(event);
    }
  }

  void _handleDispatchFailure(
    BridgeEvent event,
    BridgeLogEntry entry,
    Object error,
  ) {
    if (event.retryCount >= _maxRetryAttempts) {
      _emitLog(entry.copyWith(
        status: BridgeDeliveryStatus.failed,
        errorMessage: error.toString(),
      ));
      return;
    }
    final nextAttempt = event.retryCount + 1;
    _emitLog(entry.copyWith(
      status: BridgeDeliveryStatus.retrying,
      errorMessage: error.toString(),
      attempt: nextAttempt,
    ));
    final delay = _retryBackoff[event.retryCount.clamp(0, _retryBackoff.length - 1)];
    Timer(delay, () => _dispatch(event.copyWith(retryCount: nextAttempt)));
  }

  void _scheduleAckTimeout(BridgeEvent event) {
    _ackTimers[event.eventId]?.cancel();
    _ackTimers[event.eventId] = Timer(_ackTimeout, () {
      final pending = _pendingAcks.remove(event.eventId);
      if (pending == null) return; // already acked
      _handleDispatchFailure(
        event,
        pending,
        TimeoutException('No ACK within $_ackTimeout'),
      );
    });
  }

  void _handleAck(String ackForEventId) {
    _ackTimers.remove(ackForEventId)?.cancel();
    final pending = _pendingAcks.remove(ackForEventId);
    if (pending == null) return;
    _emitLog(pending.copyWith(
      status: BridgeDeliveryStatus.acked,
      ackedAt: DateTime.now(),
    ));
  }

  Future<void> _persistQueue() => prefs.setString(
        _queuePrefsKey,
        jsonEncode(_queue.map((e) => e.toJson()).toList()),
      );

  // --- inbound ---

  dynamic _onJsMessage(JavaScriptHandlerFunctionData data) {
    // Only the app's own top-level page may talk to native. Fails closed
    // when no policy is attached.
    final policy = _originPolicy;
    debugPrint(
      '[BridgeSvc] _onJsMessage origin=${data.origin} '
      'isMainFrame=${data.isMainFrame} policy=${policy != null}',
    );
    if (policy == null ||
        !data.isMainFrame ||
        !policy.isAppOrigin(data.origin)) {
      debugPrint('[BridgeSvc] message REJECTED: untrusted origin or frame');
      _emitLog(BridgeLogEntry(
        id: 'REJECTED-${DateTime.now().microsecondsSinceEpoch}',
        direction: BridgeDirection.webToApp,
        status: BridgeDeliveryStatus.rejected,
        errorMessage: 'message from untrusted origin or frame',
        receivedAt: DateTime.now(),
      ));
      return;
    }
    return _processInboundRaw(data.args.isNotEmpty ? data.args.first : null);
  }

  Future<void> _processInboundRaw(Object? raw) async {
    BridgeEvent event;
    try {
      if (raw is! Map) {
        throw const FormatException('Inbound payload was not a JSON object');
      }
      event = BridgeEvent.fromJson(Map<String, dynamic>.from(raw));
    } catch (e) {
      _emitLog(BridgeLogEntry(
        id: 'MALFORMED-${DateTime.now().microsecondsSinceEpoch}',
        direction: BridgeDirection.webToApp,
        status: BridgeDeliveryStatus.malformed,
        errorMessage: e.toString(),
        receivedAt: DateTime.now(),
      ));
      return;
    }

    final isFirstHandshake =
        event.eventType == BridgeEventType.bridgeReady && !isReady;
    final rejection = BridgeMessageContract.validateContract(
      event,
      currentSessionToken: _sessionToken,
      isFirstHandshake: isFirstHandshake,
    );
    debugPrint(
      '[BridgeSvc] inbound ${event.eventType} '
      'isFirstHandshake=$isFirstHandshake rejection=${rejection?.safeLabel}',
    );
    if (rejection != null) {
      _emitLog(BridgeLogEntry(
        id: event.eventId,
        direction: BridgeDirection.webToApp,
        event: event,
        status: BridgeDeliveryStatus.rejected,
        errorMessage: rejection.safeLabel,
        rejectionReason: rejection,
        receivedAt: DateTime.now(),
      ));
      return;
    }

    if (event.eventType == BridgeEventType.ack) {
      final ackForEventId = event.payload['ackForEventId'];
      if (ackForEventId is String) _handleAck(ackForEventId);
      return;
    }

    if (event.eventType == BridgeEventType.bridgeReady) {
      debugPrint('[BridgeSvc] BRIDGE_READY accepted, marking connected');
      _setConnectionState(BridgeConnectionState.connected);
      _emitLog(BridgeLogEntry(
        id: event.eventId,
        direction: BridgeDirection.webToApp,
        event: event,
        status: BridgeDeliveryStatus.received,
        receivedAt: DateTime.now(),
      ));
      await _sendSessionInit();
      unawaited(_maybeFlush());
      return;
    }

    if (_isDuplicate(event.eventId)) {
      _emitLog(BridgeLogEntry(
        id: event.eventId,
        direction: BridgeDirection.webToApp,
        event: event,
        status: BridgeDeliveryStatus.duplicate,
        receivedAt: DateTime.now(),
      ));
      return;
    }

    _emitLog(BridgeLogEntry(
      id: event.eventId,
      direction: BridgeDirection.webToApp,
      event: event,
      status: BridgeDeliveryStatus.received,
      receivedAt: DateTime.now(),
    ));
    _inboundController.add(event);
    if (event.ackRequired) unawaited(_sendAck(event.eventId));
  }

  Future<void> _sendAck(String forEventId) async {
    final ack = BridgeEvent.outbound(
      eventType: BridgeEventType.ack,
      payload: {'ackForEventId': forEventId},
      ackRequired: false,
    );
    await _sendControlEvent(ack);
  }

  /// Sent once per attach cycle, right after `BRIDGE_READY`, carrying the
  /// fresh token from [attachController]. Best-effort like [_sendAck]: a
  /// failed send just means every subsequent inbound message correctly
  /// fails closed as `invalidSession` until the next reload — self-healing,
  /// nothing else to do here.
  Future<void> _sendSessionInit() async {
    final token = _sessionToken;
    if (token == null) return;
    final sessionInit = BridgeEvent.outbound(
      eventType: BridgeEventType.sessionInit,
      payload: {'sessionToken': token},
      ackRequired: false,
    );
    await _sendControlEvent(sessionInit);
  }

  /// Shared dispatch for control frames (`ACK`, `SESSION_INIT`) that bypass
  /// the persisted queue and ACK/retry machinery entirely.
  Future<void> _sendControlEvent(BridgeEvent event) async {
    final controller = _controller;
    if (controller == null) return;
    final stamped = event.copyWith(sessionToken: _sessionToken);
    try {
      await controller.callAsyncJavaScript(
        functionBody: 'window.__nativeBridge.dispatch(event);',
        arguments: {'event': stamped.toJson()},
      );
    } catch (_) {
      // Best-effort — the sender's own timeout/retry path (for ACK) or the
      // next inbound rejection (for SESSION_INIT) handles the fallout;
      // nothing to surface here.
    }
  }

  /// Also records [eventId] as seen. Bounded by [_maxDedupEntries] with a
  /// [_dedupTtl] eviction sweep on every call, so this never grows unbounded
  /// across a long-running session.
  bool _isDuplicate(String eventId) {
    final now = DateTime.now();
    _dedupSeen.removeWhere((_, seenAt) => now.difference(seenAt) > _dedupTtl);
    if (_dedupSeen.containsKey(eventId)) return true;
    _dedupSeen[eventId] = now;
    while (_dedupSeen.length > _maxDedupEntries) {
      _dedupSeen.remove(_dedupSeen.keys.first);
    }
    return false;
  }

  void _emitLog(BridgeLogEntry entry) => _logController.add(entry);
}
