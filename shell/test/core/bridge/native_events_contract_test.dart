import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_event.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_message_contract.dart';

/// The Solo Leveling native events (docs/PLAN.md → §2) must pass the inbound
/// contract with their required fields and fail closed without them.
void main() {
  const token = 'SESS-test';

  BridgeEvent web(String type, Map<String, dynamic> payload) => BridgeEvent(
        eventId: 'EVT-1',
        eventType: type,
        timestamp: DateTime.utc(2026, 10, 29),
        source: BridgeSource.web,
        payload: payload,
        sessionToken: token,
      );

  BridgeRejectionReason? check(BridgeEvent e) => BridgeMessageContract.validateContract(
        e,
        currentSessionToken: token,
        isFirstHandshake: false,
      );

  test('accepts each native request with its required fields', () {
    expect(check(web(BridgeEventType.authGoogleRequest, {'requestId': 'r1'})), isNull);
    expect(check(web(BridgeEventType.authAppleRequest, {'requestId': 'r6', 'nonce': 'abc'})), isNull);
    expect(check(web(BridgeEventType.appCheckTokenRequest, {'requestId': 'r2'})), isNull);
    expect(check(web(BridgeEventType.authSignOut, {})), isNull);
    expect(check(web(BridgeEventType.haptic, {'pattern': 'penalty'})), isNull);
    expect(
      check(web(BridgeEventType.scheduleNotification, {
        'id': 'penalty-ending',
        'title': '[Penalty Zone]',
        'body': '30 minutes remain.',
        'at': '2026-10-29T20:30:00.000Z',
      })),
      isNull,
    );
    expect(check(web(BridgeEventType.cancelNotification, {'id': 'penalty-ending'})), isNull);
    expect(check(web(BridgeEventType.runTrackStart, {})), isNull);
    expect(check(web(BridgeEventType.runTrackStop, {'requestId': 'r4'})), isNull);
    expect(check(web(BridgeEventType.proximityCountStart, {})), isNull);
    expect(check(web(BridgeEventType.proximityCountStop, {})), isNull);
    expect(check(web(BridgeEventType.locationOnce, {'requestId': 'r5'})), isNull);
  });

  test('rejects requests missing their fields', () {
    expect(check(web(BridgeEventType.authGoogleRequest, {})), BridgeRejectionReason.malformedPayload);
    expect(check(web(BridgeEventType.authAppleRequest, {'requestId': 'r6'})), BridgeRejectionReason.malformedPayload);
    expect(check(web(BridgeEventType.haptic, {'pattern': ''})), BridgeRejectionReason.malformedPayload);
    expect(check(web(BridgeEventType.runTrackStop, {})), BridgeRejectionReason.malformedPayload);
    expect(
      check(web(BridgeEventType.scheduleNotification, {'id': 'x', 'title': 't', 'body': 'b'})),
      BridgeRejectionReason.malformedPayload,
    );
  });

  test('rejects native requests without the session token', () {
    final e = BridgeEvent(
      eventId: 'EVT-2',
      eventType: BridgeEventType.appCheckTokenRequest,
      timestamp: DateTime.utc(2026, 10, 29),
      source: BridgeSource.web,
      payload: const {'requestId': 'r3'},
    );
    expect(check(e), BridgeRejectionReason.invalidSession);
  });
}
