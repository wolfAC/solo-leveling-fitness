import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import '../../features/bridge/presentation/cubit/bridge_cubit.dart';
import '../../features/bridge/presentation/pages/web_app_host_page.dart';
import '../di/injection_container.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>();

class AppRouter {
  GoRouter get config => GoRouter(
        navigatorKey: _rootNavigatorKey,
        initialLocation: '/app',
        routes: [
          GoRoute(
            path: '/app',
            name: 'webApp',
            builder: (context, state) => BlocProvider(
              create: (_) => sl<BridgeCubit>(),
              child: const WebAppHostPage(),
            ),
          ),
        ],
        errorBuilder: (context, state) => Scaffold(
          appBar: AppBar(title: const Text('Page not found')),
          body: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.error_outline, size: 48),
                  const SizedBox(height: 12),
                  Text('No route for ${state.uri}',
                      textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: () => context.go('/app'),
                    child: const Text('Go to App'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}
