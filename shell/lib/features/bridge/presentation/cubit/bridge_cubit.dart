import 'dart:async';

import 'package:flutter/foundation.dart' show debugPrint;
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/bridge/bridge_connection_state.dart';
import '../../../../core/bridge/bridge_event.dart';
import '../../../../core/bridge/bridge_service.dart';
import '../../../../core/connectivity/connectivity_service.dart';
import 'bridge_state.dart';

/// Drives the Bridge POC demo screen: forwards `BridgeService.logStream`
/// into UI state, and exposes one method per demo control button (each
/// exercising a specific test scenario from the POC's test matrix).
class BridgeCubit extends Cubit<BridgeState> {
  final BridgeService bridgeService;
  final ConnectivityService connectivityService;

  StreamSubscription? _logSub;
  StreamSubscription<BridgeConnectionState>? _connectionSub;
  BridgeEvent? _lastSent;

  BridgeCubit({required this.bridgeService, required this.connectivityService})
    : super(BridgeState(connection: bridgeService.connectionState)) {
    _logSub = bridgeService.logStream.listen(
      (entry) => emit(state.upsert(entry)),
    );
    debugPrint('[BridgeCubit] created, initial=${state.connection.name}');
    _connectionSub = bridgeService.connectionStateStream.listen((c) {
      debugPrint('[BridgeCubit] connection stream -> ${c.name}');
      emit(state.copyWith(connection: c));
    });
  }

  void simulateOffline() => connectivityService.debugOverrideOnline(false);

  void simulateOnline() => connectivityService.debugOverrideOnline(true);

  void clearLog() => emit(state.clear());

  Future<void> _send(BridgeEvent event) async {
    _lastSent = event;
    await bridgeService.sendEvent(event);
  }

  @override
  Future<void> close() {
    _logSub?.cancel();
    _connectionSub?.cancel();
    return super.close();
  }
}
