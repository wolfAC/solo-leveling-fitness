import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_connection_state.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_event.dart';
import 'package:solo_leveling_shell/core/bridge/bridge_service.dart';
import 'package:solo_leveling_shell/core/connectivity/connectivity_service.dart';
import 'package:solo_leveling_shell/features/bridge/presentation/cubit/bridge_cubit.dart';
import 'package:solo_leveling_shell/features/bridge/presentation/widgets/bridge_connected_toast.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _ready(int n) => {
      'eventId': 'EVT-$n',
      'eventType': BridgeEventType.bridgeReady,
      'timestamp': DateTime.now().toUtc().toIso8601String(),
      'source': BridgeSource.web,
    };

void main() {
  testWidgets(
    'toast shows on connect and again after disconnect → reconnect',
    (tester) async {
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
      addTearDown(() async {
        await cubit.close();
        service.dispose();
      });

      await tester.pumpWidget(MaterialApp(
        home: BlocProvider.value(
          value: cubit,
          child: const BridgeConnectedToast(child: Scaffold()),
        ),
      ));
      const toast = BridgeConnectedToast.message;
      expect(find.text(toast), findsNothing);

      // 1. React handshake → connected → toast.
      await service.debugSimulateInboundRaw(_ready(1));
      await tester.pump();
      await tester.pump();
      expect(cubit.state.connection, BridgeConnectionState.connected);
      expect(find.text(toast), findsOneWidget);

      // 2. Toast dismissed; bridge drops → no toast while disconnected.
      ScaffoldMessenger.of(tester.element(find.byType(Scaffold)))
          .removeCurrentSnackBar();
      await tester.pump();
      service.detachController();
      await tester.pump();
      expect(cubit.state.connection, BridgeConnectionState.disconnected);
      expect(find.text(toast), findsNothing);

      // 3. React re-initialises → connected again → toast again.
      await service.debugSimulateInboundRaw(_ready(2));
      await tester.pump();
      await tester.pump();
      expect(find.text(toast), findsOneWidget);
    },
  );
}
