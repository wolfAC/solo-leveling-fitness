import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../cubit/bridge_cubit.dart';
import '../cubit/bridge_state.dart';

class BridgeConnectedToast extends StatelessWidget {

  static const message = 'Bridge connected successfully';

  final Widget child;

  const BridgeConnectedToast({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    debugPrint('[BridgeToast] build');
    return BlocListener<BridgeCubit, BridgeState>(
      listenWhen: (prev, curr) {
        final shouldListen = !prev.isConnected && curr.isConnected;
        debugPrint(
          '[BridgeToast] listenWhen ${prev.connection.name} -> '
          '${curr.connection.name} => $shouldListen',
        );
        return shouldListen;
      },
      listener: (context, _) {
        final messenger = ScaffoldMessenger.maybeOf(context);
        debugPrint(
          '[BridgeToast] listener fired, messenger=${messenger != null}',
        );
        messenger
          ?..hideCurrentSnackBar()
          ..showSnackBar(const SnackBar(content: Text(message)));
      },
      child: child,
    );
  }
}
