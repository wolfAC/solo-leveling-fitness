import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'core/config/environment_config.dart';
import 'core/di/injection_container.dart' as di;
import 'features/bridge/presentation/cubit/bridge_cubit.dart';
import 'features/bridge/presentation/pages/web_app_host_page.dart';

class WebShellApp extends StatelessWidget {
  const WebShellApp({super.key});

  @override
  Widget build(BuildContext context) {
    final config = di.sl<EnvironmentConfig>();
    return MaterialApp(
      title: config.appName,
      debugShowCheckedModeBanner: false,
      home: BlocProvider(
        create: (_) => di.sl<BridgeCubit>(),
        child: const WebAppHostPage(),
      ),
    );
  }
}
