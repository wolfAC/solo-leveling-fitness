import 'dart:async';

import 'package:flutter/widgets.dart';

import '../bridge/bridge_event.dart';
import '../bridge/bridge_service.dart';
import 'app_lifecycle_cubit.dart';

/// Broadcasts `AppLifecycleCubit` transitions to the WebView as
/// `APP_LIFECYCLE_CHANGED`, so React screens can pause/resume their own
/// polling the way `RefreshOnForegroundMixin` did for the native
/// Dashboard/Watchlist screens it replaces.
class LifecycleBridgeHandler {
  final BridgeService bridgeService;
  final AppLifecycleCubit lifecycleCubit;

  late final StreamSubscription<bool> _readySub;
  late final StreamSubscription<AppLifecycleState> _lifecycleSub;

  LifecycleBridgeHandler({
    required this.bridgeService,
    required this.lifecycleCubit,
  }) {
    _readySub = bridgeService.readyStream.listen((ready) {
      if (ready) _broadcast(lifecycleCubit.state);
    });
    _lifecycleSub = lifecycleCubit.stream.listen(_broadcast);
  }

  void dispose() {
    _readySub.cancel();
    _lifecycleSub.cancel();
  }

  void _broadcast(AppLifecycleState state) {
    unawaited(bridgeService.sendEvent(BridgeEvent.outbound(
      eventType: BridgeEventType.appLifecycleChanged,
      ackRequired: false,
      payload: {'state': state.name},
    )));
  }
}
