import 'dart:async';
import 'dart:io' show Platform;

import 'package:geolocator/geolocator.dart';
import 'package:health/health.dart';
import 'package:proximity_sensor/proximity_sensor.dart';

import '../bridge/bridge_event.dart';
import '../bridge/bridge_service.dart';
import '../logging/app_logger.dart';

/// Verified activity for the web app (docs/PLAN.md → §3a):
/// - GPS runs: records in the background (Android foreground service, iOS
///   background location) so the screen can lock, streams `RUN_TRACK_TICK`
///   for the HUD, and answers `RUN_TRACK_STOP` with the raw points, the
///   mocked-fix count and the session's steps from HealthKit / Health Connect.
///   The server measures the distance itself; nothing here is trusted.
/// - Proximity push-ups: one `PROXIMITY_REP` per cover-then-uncover.
class ActivityHandler {
  final BridgeService bridgeService;
  final AppLogger logger;

  late final StreamSubscription<BridgeEvent> _sub;
  StreamSubscription<Position>? _positions;
  StreamSubscription<int>? _proximity;
  Timer? _ticker;

  final List<Map<String, Object>> _points = [];
  int _mockedCount = 0;
  DateTime? _startedAt;
  double _distanceM = 0;
  final _health = Health();
  bool _healthConfigured = false;

  /// Fixes worse than this are kept for the server but left out of the live HUD.
  static const _hudAccuracyM = 30.0;

  ActivityHandler({required this.bridgeService, required this.logger}) {
    _sub = bridgeService.inboundEvents.listen(_onEvent);
  }

  void dispose() {
    _sub.cancel();
    _stopTracking();
    _proximity?.cancel();
  }

  Future<void> _onEvent(BridgeEvent event) async {
    try {
      switch (event.eventType) {
        case BridgeEventType.runTrackStart:
          await _startTracking();
        case BridgeEventType.runTrackStop:
          await _finishTracking(event.payload['requestId']);
        case BridgeEventType.proximityCountStart:
          _startProximity();
        case BridgeEventType.proximityCountStop:
          await _proximity?.cancel();
          _proximity = null;
        case BridgeEventType.locationOnce:
          await _locationOnce(event.payload['requestId']);
      }
    } catch (e, st) {
      logger.error('Activity ${event.eventType} failed', error: e, stackTrace: st);
    }
  }

  // --- GPS runs ---

  Future<void> _startTracking() async {
    _stopTracking();
    _points.clear();
    _mockedCount = 0;
    _distanceM = 0;
    _startedAt = DateTime.now();

    if (!await _ensureLocationPermission()) return;
    // Steps are optional: without access the server skips the steps check.
    unawaited(_ensureHealthPermission());

    final LocationSettings settings = Platform.isAndroid
        ? AndroidSettings(
            accuracy: LocationAccuracy.best,
            distanceFilter: 5,
            intervalDuration: const Duration(seconds: 5),
            foregroundNotificationConfig: const ForegroundNotificationConfig(
              notificationTitle: 'Dungeon run in progress',
              notificationText: 'The System is tracking your route.',
              enableWakeLock: true,
            ),
          )
        : AppleSettings(
            accuracy: LocationAccuracy.best,
            distanceFilter: 5,
            activityType: ActivityType.fitness,
            pauseLocationUpdatesAutomatically: false,
            allowBackgroundLocationUpdates: true,
            showBackgroundLocationIndicator: true,
          );

    _positions = Geolocator.getPositionStream(locationSettings: settings).listen(_onPosition);
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) => _sendTick());
  }

  void _onPosition(Position p) {
    if (p.isMocked) _mockedCount++;
    final prev = _points.isEmpty ? null : _points.last;
    _points.add({
      'lat': p.latitude,
      'lng': p.longitude,
      't': p.timestamp.millisecondsSinceEpoch,
      'acc': p.accuracy,
    });
    if (prev != null && p.accuracy <= _hudAccuracyM && (prev['acc'] as double) <= _hudAccuracyM) {
      _distanceM += Geolocator.distanceBetween(
        prev['lat'] as double,
        prev['lng'] as double,
        p.latitude,
        p.longitude,
      );
    }
  }

  void _sendTick() {
    final started = _startedAt;
    if (started == null) return;
    final elapsed = DateTime.now().difference(started).inMilliseconds / 1000;
    unawaited(bridgeService.sendEvent(BridgeEvent.outbound(
      eventType: BridgeEventType.runTrackTick,
      ackRequired: false,
      payload: {
        'distanceM': _distanceM,
        'elapsedSec': elapsed,
        'paceSecPerKm': _distanceM >= 100 ? elapsed / (_distanceM / 1000) : null,
      },
    )));
  }

  Future<void> _finishTracking(Object? requestId) async {
    final started = _startedAt;
    _stopTracking();
    int? steps;
    if (started != null) {
      try {
        steps = await _health.getTotalStepsInInterval(started, DateTime.now());
      } catch (_) {
        steps = null; // No Health access: the server skips the steps check.
      }
    }
    await bridgeService.sendEvent(BridgeEvent.outbound(
      eventType: BridgeEventType.runTrackResult,
      payload: {
        'requestId': requestId,
        'points': List<Map<String, Object>>.of(_points),
        'steps': steps,
        'mockedCount': _mockedCount,
      },
    ));
    _startedAt = null;
  }

  void _stopTracking() {
    _ticker?.cancel();
    _ticker = null;
    _positions?.cancel();
    _positions = null;
  }

  Future<bool> _ensureLocationPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) return false;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    return permission == LocationPermission.whileInUse || permission == LocationPermission.always;
  }

  Future<void> _ensureHealthPermission() async {
    try {
      if (!_healthConfigured) {
        await _health.configure();
        _healthConfigured = true;
      }
      const types = [HealthDataType.STEPS];
      if (await _health.hasPermissions(types) != true) await _health.requestAuthorization(types);
    } catch (e) {
      logger.warning('Health access unavailable: $e');
    }
  }

  // --- Nearby: one coarse-enough fix, on request ---

  Future<void> _locationOnce(Object? requestId) async {
    Map<String, Object?> payload;
    if (!await _ensureLocationPermission()) {
      payload = {'error': 'Location permission is off.'};
    } else {
      // Low accuracy is enough: the server only keeps a ~5 km cell.
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.low),
      );
      payload = {'lat': p.latitude, 'lng': p.longitude, 'acc': p.accuracy};
    }
    await bridgeService.sendEvent(BridgeEvent.outbound(
      eventType: BridgeEventType.locationResult,
      payload: {...payload, 'requestId': requestId},
    ));
  }

  // --- Proximity push-ups ---

  void _startProximity() {
    _proximity?.cancel();
    var near = false;
    var lastRep = DateTime.fromMillisecondsSinceEpoch(0);
    _proximity = ProximitySensor.events.listen((value) {
      final isNear = value > 0;
      if (near && !isNear) {
        // Uncovered after being covered: one rep. The server rejects reps
        // under 0.6 s too; this just avoids flooding the bridge with bounces.
        final now = DateTime.now();
        if (now.difference(lastRep).inMilliseconds >= 300) {
          lastRep = now;
          unawaited(bridgeService.sendEvent(BridgeEvent.outbound(
            eventType: BridgeEventType.proximityRep,
            ackRequired: false,
            payload: {'at': now.millisecondsSinceEpoch},
          )));
        }
      }
      near = isNear;
    });
  }
}
