import 'dart:async';
import 'dart:convert';

import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import '../bridge/bridge_event.dart';
import '../bridge/bridge_service.dart';
import '../config/firebase_values.dart';
import '../logging/app_logger.dart';

/// Answers the web app's native requests (docs/PLAN.md → §2): Google and
/// Apple sign-in, App Check tokens, haptics and local notifications. Follows
/// [LifecycleBridgeHandler]'s shape — one listener on
/// [BridgeService.inboundEvents], replies via [BridgeService.sendEvent].
class NativeCapabilityHandler {
  final BridgeService bridgeService;
  final FirebaseValues firebaseValues;
  final AppLogger logger;

  final _notifications = FlutterLocalNotificationsPlugin();
  late final StreamSubscription<BridgeEvent> _sub;
  bool _signInReady = false;
  bool _notificationsReady = false;

  static const _channel = AndroidNotificationDetails(
    'quests',
    'Quests',
    channelDescription: 'Daily quest and Penalty Zone warnings',
    importance: Importance.high,
    priority: Priority.high,
  );

  NativeCapabilityHandler({
    required this.bridgeService,
    required this.firebaseValues,
    required this.logger,
  }) {
    _sub = bridgeService.inboundEvents.listen(_onEvent);
  }

  void dispose() => _sub.cancel();

  Future<void> _onEvent(BridgeEvent event) async {
    final p = event.payload;
    try {
      switch (event.eventType) {
        case BridgeEventType.authGoogleRequest:
          await _reply(BridgeEventType.authGoogleResult, p, _googleIdToken);
        case BridgeEventType.authAppleRequest:
          await _reply(BridgeEventType.authAppleResult, p, () => _appleIdToken(p['nonce'] as String));
        case BridgeEventType.authSignOut:
          if (_signInReady) await GoogleSignIn.instance.signOut();
        case BridgeEventType.appCheckTokenRequest:
          await _reply(BridgeEventType.appCheckTokenResult, p, _appCheckToken);
        case BridgeEventType.haptic:
          await _haptic(p['pattern'] as String);
        case BridgeEventType.scheduleNotification:
          await _schedule(p);
        case BridgeEventType.cancelNotification:
          await _ensureNotifications();
          await _notifications.cancel(id: _notificationId(p['id'] as String));
      }
    } catch (e, st) {
      logger.error('Native capability ${event.eventType} failed', error: e, stackTrace: st);
    }
  }

  /// Runs [work] and sends its result (or `error`) back with the request's id.
  Future<void> _reply(
    String resultType,
    Map<String, dynamic> request,
    Future<Map<String, dynamic>> Function() work,
  ) async {
    Map<String, dynamic> payload;
    try {
      payload = await work();
    } catch (e) {
      payload = {'error': _describe(e)};
    }
    await bridgeService.sendEvent(BridgeEvent.outbound(
      eventType: resultType,
      payload: {...payload, 'requestId': request['requestId']},
    ));
  }

  String _describe(Object e) {
    if (e is GoogleSignInException) {
      return e.code == GoogleSignInExceptionCode.canceled ? 'Sign-in was cancelled.' : 'Google sign-in failed.';
    }
    if (e is SignInWithAppleAuthorizationException) {
      return e.code == AuthorizationErrorCode.canceled ? 'Sign-in was cancelled.' : 'Apple sign-in failed.';
    }
    if (e is StateError) return e.message;
    return 'The native request failed.';
  }

  Future<Map<String, dynamic>> _googleIdToken() async {
    if (firebaseValues.webClientId.isEmpty) {
      throw StateError('Google sign-in is not configured for this build.');
    }
    if (!_signInReady) {
      await GoogleSignIn.instance.initialize(
        serverClientId: firebaseValues.webClientId,
        clientId: firebaseValues.iosClientId.isEmpty ? null : firebaseValues.iosClientId,
      );
      _signInReady = true;
    }
    final account = await GoogleSignIn.instance.authenticate();
    final idToken = account.authentication.idToken;
    if (idToken == null) throw StateError('Google returned no ID token.');
    return {'idToken': idToken};
  }

  /// [hashedNonce] is the SHA-256 of the web's raw nonce; Firebase checks the
  /// raw one against the token, so a replayed token can't be reused.
  Future<Map<String, dynamic>> _appleIdToken(String hashedNonce) async {
    if (!await SignInWithApple.isAvailable()) {
      throw StateError('Sign in with Apple is not available on this device.');
    }
    final credential = await SignInWithApple.getAppleIDCredential(
      scopes: [AppleIDAuthorizationScopes.email, AppleIDAuthorizationScopes.fullName],
      nonce: hashedNonce,
    );
    final idToken = credential.identityToken;
    if (idToken == null) throw StateError('Apple returned no ID token.');
    return {'idToken': idToken};
  }

  Future<Map<String, dynamic>> _appCheckToken() async {
    final token = await FirebaseAppCheck.instance.getToken();
    if (token == null) throw StateError('App Check returned no token.');
    return {'token': token, 'expireTimeMillis': _jwtExpiryMillis(token)};
  }

  /// App Check tokens are JWTs; the web SDK needs their expiry to refresh in time.
  static int _jwtExpiryMillis(String jwt) {
    try {
      final body = jwt.split('.')[1];
      final claims = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(body)))) as Map;
      return (claims['exp'] as num).toInt() * 1000;
    } catch (_) {
      // Unreadable: assume the default one-hour lifetime, minus a margin.
      return DateTime.now().add(const Duration(minutes: 50)).millisecondsSinceEpoch;
    }
  }

  static Future<void> _haptic(String pattern) async {
    switch (pattern) {
      case 'light':
        await HapticFeedback.lightImpact();
      case 'medium':
        await HapticFeedback.mediumImpact();
      case 'heavy':
        await HapticFeedback.heavyImpact();
      case 'success':
        await HapticFeedback.mediumImpact();
        await Future<void>.delayed(const Duration(milliseconds: 80));
        await HapticFeedback.lightImpact();
      case 'warning':
        await HapticFeedback.heavyImpact();
        await Future<void>.delayed(const Duration(milliseconds: 140));
        await HapticFeedback.heavyImpact();
      case 'penalty':
        for (var i = 0; i < 3; i++) {
          await HapticFeedback.heavyImpact();
          await Future<void>.delayed(const Duration(milliseconds: 160));
        }
    }
  }

  Future<void> _ensureNotifications() async {
    if (_notificationsReady) return;
    tzdata.initializeTimeZones();
    await _notifications.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        iOS: DarwinInitializationSettings(),
      ),
    );
    await _notifications
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.requestNotificationsPermission();
    _notificationsReady = true;
  }

  Future<void> _schedule(Map<String, dynamic> p) async {
    final at = DateTime.tryParse(p['at'] as String);
    if (at == null || at.isBefore(DateTime.now())) return;
    await _ensureNotifications();
    await _notifications.zonedSchedule(
      id: _notificationId(p['id'] as String),
      title: p['title'] as String,
      body: p['body'] as String,
      scheduledDate: tz.TZDateTime.from(at.toUtc(), tz.UTC),
      notificationDetails: const NotificationDetails(android: _channel, iOS: DarwinNotificationDetails()),
      // Inexact is accurate to a few minutes, which is plenty for a warning,
      // and avoids the restricted exact-alarm permission on Android 14+.
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
    );
  }

  /// Stable 31-bit id per string (FNV-1a), so the same id replaces itself across launches.
  static int _notificationId(String id) {
    var hash = 0x811c9dc5;
    for (final unit in utf8.encode(id)) {
      hash = ((hash ^ unit) * 0x01000193) & 0xffffffff;
    }
    return hash & 0x7fffffff;
  }
}
