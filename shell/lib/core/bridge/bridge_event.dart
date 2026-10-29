import 'package:equatable/equatable.dart';
import 'package:uuid/uuid.dart';

/// The one event type every App↔Web message uses, mobile or web originated.
///
/// ```json
/// {
///   "eventId": "EVT-9c1f2e40-...",
///   "eventType": "ORDER_UPDATE",
///   "timestamp": "2026-09-15T12:30:05.123Z",
///   "source": "mobile",
///   "version": 1,
///   "ackRequired": true,
///   "retryCount": 0,
///   "payload": { "orderId": "ORD1001", "status": "COMPLETED", "price": 1250.50 }
/// }
/// ```
///
/// Control frames reuse this same envelope: [BridgeEventType.bridgeReady]
/// (empty payload, sent once by the web app when its listener is mounted)
/// and [BridgeEventType.ack] (`payload: {'ackForEventId': <id>}`).
class BridgeEvent extends Equatable {
  final String eventId;
  final String eventType;
  final DateTime timestamp; // always UTC
  final String source; // BridgeSource.mobile | BridgeSource.web
  final int version;
  final Map<String, dynamic> payload;
  final bool ackRequired;
  final int retryCount;

  /// Sender-authenticity/freshness token for the current WebView attach
  /// cycle (see `BridgeMessageContract`). Not a secret and not real user
  /// authentication — just proof this call came from JS running in the
  /// currently-attached page, since the last reload. `null` until the
  /// `SESSION_INIT` handshake has completed for this attach cycle.
  final String? sessionToken;

  const BridgeEvent({
    required this.eventId,
    required this.eventType,
    required this.timestamp,
    required this.source,
    this.version = 1,
    this.payload = const {},
    this.ackRequired = false,
    this.retryCount = 0,
    this.sessionToken,
  });

  /// App-originated convenience constructor — fills [eventId], [timestamp]
  /// and [source] automatically so call sites only supply what's specific
  /// to the event being sent.
  factory BridgeEvent.outbound({
    required String eventType,
    Map<String, dynamic> payload = const {},
    bool ackRequired = true,
  }) {
    return BridgeEvent(
      eventId: 'EVT-${const Uuid().v4()}',
      eventType: eventType,
      timestamp: DateTime.now().toUtc(),
      source: BridgeSource.mobile,
      payload: payload,
      ackRequired: ackRequired,
    );
  }

  /// Throws [FormatException] on missing/wrong-typed required fields —
  /// never returns a partially-valid event. Callers (`BridgeService`) catch
  /// this and log the input as malformed rather than letting it propagate.
  factory BridgeEvent.fromJson(Map<String, dynamic> json) {
    final eventId = json['eventId'];
    final eventType = json['eventType'];
    final timestamp = json['timestamp'];
    final source = json['source'];

    if (eventId is! String || eventId.isEmpty) {
      throw const FormatException('Missing or invalid "eventId"');
    }
    if (eventType is! String || eventType.isEmpty) {
      throw const FormatException('Missing or invalid "eventType"');
    }
    if (source != BridgeSource.mobile && source != BridgeSource.web) {
      throw const FormatException('Missing or invalid "source"');
    }
    DateTime parsedTimestamp;
    try {
      parsedTimestamp = DateTime.parse(timestamp as String).toUtc();
    } on Object {
      throw const FormatException('Missing or invalid "timestamp"');
    }

    final payload = json['payload'];
    final version = json['version'];
    final ackRequired = json['ackRequired'];
    final retryCount = json['retryCount'];
    final sessionToken = json['sessionToken'];

    return BridgeEvent(
      eventId: eventId,
      eventType: eventType,
      timestamp: parsedTimestamp,
      source: source,
      version: version is int ? version : 1,
      payload: payload is Map ? Map<String, dynamic>.from(payload) : const {},
      ackRequired: ackRequired is bool ? ackRequired : false,
      retryCount: retryCount is int ? retryCount : 0,
      sessionToken: sessionToken is String ? sessionToken : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'eventId': eventId,
        'eventType': eventType,
        'timestamp': timestamp.toIso8601String(),
        'source': source,
        'version': version,
        'payload': payload,
        'ackRequired': ackRequired,
        'retryCount': retryCount,
        if (sessionToken != null) 'sessionToken': sessionToken,
      };

  BridgeEvent copyWith({int? retryCount, String? sessionToken}) => BridgeEvent(
        eventId: eventId,
        eventType: eventType,
        timestamp: timestamp,
        source: source,
        version: version,
        payload: payload,
        ackRequired: ackRequired,
        retryCount: retryCount ?? this.retryCount,
        sessionToken: sessionToken ?? this.sessionToken,
      );

  bool get isControl =>
      eventType == BridgeEventType.bridgeReady ||
      eventType == BridgeEventType.ack ||
      eventType == BridgeEventType.sessionInit;

  @override
  List<Object?> get props => [
        eventId,
        eventType,
        timestamp,
        source,
        version,
        payload,
        ackRequired,
        retryCount,
        sessionToken,
      ];
}

/// Extensible event-type constants. New app-level event types are added
/// here, not by branching communication logic elsewhere — `BridgeService`
/// treats every non-control `eventType` identically.
class BridgeEventType {
  const BridgeEventType._();

  static const pushNotification = 'PUSH_NOTIFICATION';
  static const userAction = 'USER_ACTION';
  static const backgroundResult = 'BACKGROUND_RESULT';
  static const nativeEvent = 'NATIVE_EVENT';
  static const backendEvent = 'BACKEND_EVENT';

  /// Control: sent once by the web app when its bridge listener is mounted
  /// and ready to receive dispatches. Triggers `BridgeService`'s queue flush.
  static const bridgeReady = 'BRIDGE_READY';

  /// Control: acknowledges receipt of a specific `eventId`
  /// (`payload: {'ackForEventId': <id>}`).
  static const ack = 'ACK';

  /// Control: mobile→web only. Sent once per attach cycle right after
  /// `BRIDGE_READY`, carrying the fresh session token the web app must echo
  /// back on every subsequent message. Inbound (web→app) is always rejected
  /// by `BridgeMessageContract` — see that file.
  static const sessionInit = 'SESSION_INIT';

  /// Native→web, sent once the bridge is ready and again on every
  /// `ThemeCubit` change. `ThemeCubit`'s persisted `SharedPreferences` value
  /// stays the single source of truth — React never persists its own copy.
  static const themeState = 'THEME_STATE';

  /// Web→native. No dedicated response type — the `THEME_STATE` broadcast
  /// that follows a successful `ThemeCubit.setThemeMode` call is itself the
  /// confirmation.
  static const setThemeMode = 'SET_THEME_MODE';

  /// Native→web broadcast (`ackRequired: false`), mirroring
  /// `AppLifecycleCubit` transitions so React can pause/resume its own
  /// polling the way `RefreshOnForegroundMixin` did natively.
  static const appLifecycleChanged = 'APP_LIFECYCLE_CHANGED';

  // --- Solo Leveling native capabilities (docs/PLAN.md → §2) ---
  // Requests carry a `requestId` that the matching *_RESULT echoes back; a
  // failed request answers with `error` instead of its result fields.

  /// Web→native `{requestId}` → `AUTH_GOOGLE_RESULT {requestId, idToken}`.
  /// Google blocks its sign-in page in WebViews, so the shell signs in.
  static const authGoogleRequest = 'AUTH_GOOGLE_REQUEST';
  static const authGoogleResult = 'AUTH_GOOGLE_RESULT';

  /// Web→native `{requestId, nonce}` → `AUTH_APPLE_RESULT {requestId, idToken}`.
  /// iOS only: Sign in with Apple, offered next to Google (App Store
  /// guideline 4.8). `nonce` is the SHA-256 of the web's raw nonce.
  static const authAppleRequest = 'AUTH_APPLE_REQUEST';
  static const authAppleResult = 'AUTH_APPLE_RESULT';

  /// Web→native, no reply: drop the native Google session.
  static const authSignOut = 'AUTH_SIGN_OUT';

  /// Web→native `{requestId}` →
  /// `APP_CHECK_TOKEN_RESULT {requestId, token, expireTimeMillis}`.
  static const appCheckTokenRequest = 'APP_CHECK_TOKEN_REQUEST';
  static const appCheckTokenResult = 'APP_CHECK_TOKEN_RESULT';

  /// Web→native `{pattern}`: the iOS WebView ignores navigator.vibrate.
  static const haptic = 'HAPTIC';

  /// Web→native `{id, title, body, at}` (`at` is ISO-8601 UTC); a repeated
  /// `id` replaces the earlier notification.
  static const scheduleNotification = 'SCHEDULE_NOTIFICATION';

  /// Web→native `{id}`.
  static const cancelNotification = 'CANCEL_NOTIFICATION';

  /// Web→native, no reply: start GPS tracking for a run (§3a). The shell
  /// streams `RUN_TRACK_TICK {distanceM, elapsedSec, paceSecPerKm}`.
  static const runTrackStart = 'RUN_TRACK_START';
  static const runTrackTick = 'RUN_TRACK_TICK';

  /// Web→native `{requestId}` →
  /// `RUN_TRACK_RESULT {requestId, points, steps, mockedCount}`.
  static const runTrackStop = 'RUN_TRACK_STOP';
  static const runTrackResult = 'RUN_TRACK_RESULT';

  /// Web→native: count push-ups with the proximity sensor; the shell sends
  /// `PROXIMITY_REP {at}` for each one.
  static const proximityCountStart = 'PROXIMITY_COUNT_START';
  static const proximityCountStop = 'PROXIMITY_COUNT_STOP';
  static const proximityRep = 'PROXIMITY_REP';

  /// Web→native `{requestId}` → `LOCATION_RESULT {requestId, lat, lng, acc}`.
  /// Only the server sees the fix; it keeps the ~5 km cell (§4e).
  static const locationOnce = 'LOCATION_ONCE';
  static const locationResult = 'LOCATION_RESULT';

  /// Every type this bridge recognizes. `BridgeMessageContract` rejects
  /// anything not in this set.
  static const Set<String> known = {
    pushNotification,
    userAction,
    backgroundResult,
    nativeEvent,
    backendEvent,
    bridgeReady,
    ack,
    sessionInit,
    themeState,
    setThemeMode,
    appLifecycleChanged,
    authGoogleRequest,
    authGoogleResult,
    authAppleRequest,
    authAppleResult,
    authSignOut,
    appCheckTokenRequest,
    appCheckTokenResult,
    haptic,
    scheduleNotification,
    cancelNotification,
    runTrackStart,
    runTrackTick,
    runTrackStop,
    runTrackResult,
    proximityCountStart,
    proximityCountStop,
    proximityRep,
    locationOnce,
    locationResult,
  };
}

class BridgeSource {
  const BridgeSource._();

  static const mobile = 'mobile';
  static const web = 'web';
}
