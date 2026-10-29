import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_connection_state.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_event.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_service.dart';
import 'package:solo_leveling_shell/core/connectivity/connectivity_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _ready({String source = BridgeSource.web, String? type}) =>
    {
      'eventId': 'EVT-${DateTime.now().microsecondsSinceEpoch}',
      'eventType': type ?? BridgeEventType.bridgeReady,
      'timestamp': DateTime.now().toUtc().toIso8601String(),
      'source': source,
      'payload': <String, dynamic>{},
    };

void main() {
  late BridgeService service;
  late List<BridgeConnectionState> states;
  late List<bool> ready;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    service = BridgeService(
      connectivityService: ConnectivityService(),
      prefs: await SharedPreferences.getInstance(),
    );
    states = [];
    ready = [];
    service.connectionStateStream.listen(states.add);
    service.readyStream.listen(ready.add);
  });

  tearDown(() => service.dispose());

  test('starts disconnected and not ready', () {
    expect(service.connectionState, BridgeConnectionState.disconnected);
    expect(service.isReady, isFalse);
  });

  test('valid BRIDGE_READY connects and emits ready=true', () async {
    await service.debugSimulateInboundRaw(_ready());
    await pumpEventQueue();

    expect(service.connectionState, BridgeConnectionState.connected);
    expect(service.isReady, isTrue);
    expect(states, [BridgeConnectionState.connected]);
    expect(ready, [true]);
  });

  test('repeated BRIDGE_READY does not re-emit connected', () async {
    await service.debugSimulateInboundRaw(_ready());
    await service.debugSimulateInboundRaw(_ready());
    await pumpEventQueue();

    expect(service.isReady, isTrue);
    expect(states, [BridgeConnectionState.connected]);
    expect(ready, [true]);
  });

  test('invalid handshakes do not connect', () async {
    await service.debugSimulateInboundRaw('not a map');
    await service.debugSimulateInboundRaw(_ready(source: BridgeSource.mobile));
    await service.debugSimulateInboundRaw(_ready(type: 'NOT_A_TYPE'));
    await pumpEventQueue();

    expect(service.isReady, isFalse);
    expect(states, isEmpty);
  });

  test('detach returns to disconnected and emits ready=false', () async {
    await service.debugSimulateInboundRaw(_ready());
    service.detachController();
    await pumpEventQueue();

    expect(service.connectionState, BridgeConnectionState.disconnected);
    expect(ready, [true, false]);
  });

  test('markPageLoading/markWebViewLost are no-ops with no WebView', () {
    service.markPageLoading();
    service.markWebViewLost();
    expect(service.connectionState, BridgeConnectionState.disconnected);
  });
}
