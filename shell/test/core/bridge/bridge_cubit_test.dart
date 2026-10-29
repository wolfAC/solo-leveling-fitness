import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_connection_state.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_event.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_service.dart';
import 'package:solo_leveling_shell/core/connectivity/connectivity_service.dart';
import 'package:solo_leveling_shell/features/bridge/presentation/cubit/bridge_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('cubit mirrors BridgeService connection state', () async {
    SharedPreferences.setMockInitialValues({});
    final connectivity = ConnectivityService();
    final service = BridgeService(
      connectivityService: connectivity,
      prefs: await SharedPreferences.getInstance(),
    );
    final cubit = BridgeCubit(
      bridgeService: service,
      connectivityService: connectivity,
    );
    final seen = <BridgeConnectionState>[];
    cubit.stream.listen((s) => seen.add(s.connection));

    expect(cubit.state.connection, BridgeConnectionState.disconnected);

    await service.debugSimulateInboundRaw({
      'eventId': 'EVT-1',
      'eventType': BridgeEventType.bridgeReady,
      'timestamp': DateTime.now().toUtc().toIso8601String(),
      'source': BridgeSource.web,
    });
    await pumpEventQueue();
    expect(cubit.state.isConnected, isTrue);

    service.detachController();
    await pumpEventQueue();
    expect(cubit.state.connection, BridgeConnectionState.disconnected);
    expect(seen.contains(BridgeConnectionState.connected), isTrue);

    await cubit.close();
    service.dispose();
  });
}
