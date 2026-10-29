import 'dart:ui';

import 'package:flutter/widgets.dart';
import 'app.dart';
import 'core/config/environment.dart';
import 'core/config/environment_config.dart';
import 'core/config/environment_guard.dart';
import 'core/di/injection_container.dart' as di;
import 'core/logging/app_logger.dart';

/// Shared startup sequence for all environment-specific entry points.
///
/// Entry points:
/// - main_dev.dart
/// - main_uat.dart
/// - main_prod.dart
///
/// Startup order:
/// 1. Initialize Flutter
/// 2. Resolve environment configuration
/// 3. Configure global error handling
/// 4. Validate environment/package mismatch
/// 5. Initialize dependencies
/// 6. Start the application
Future<void> bootstrapApp(Environment environment) async {
  WidgetsFlutterBinding.ensureInitialized();

  final config = EnvironmentConfig.of(environment);

  final logger = AppLogger(minLevel: config.minLogLevel, name: config.appName,);

// Capture uncaught Flutter errors.
  FlutterError.onError = (details) {
    logger.fatal('Uncaught Flutter error', error: details.exception,
      stackTrace: details.stack,);
  };

// Capture uncaught platform errors.
  PlatformDispatcher.instance.onError = (error, stack) {
    logger.fatal('Uncaught platform error', error: error, stackTrace: stack,);

    return true;
  };

// Validate that the installed application package matches
// the environment selected by the entry point.
  final mismatch = await EnvironmentGuard(logger: logger,).verify(config);

  if (mismatch != null) {

    logger.error('This build was packaged for one environment but '
        'was launched as another. Startup has been stopped.'
        'Declared environment: ${mismatch.environment.name},'
        'Expected package id: ${mismatch.expected},'
        'Actual installed package id: ${mismatch.actual}');
    return;
  }

// Initialize dependency injection only after the environment
// has been successfully validated.
  await di.initDependencies(config: config, logger: logger,);

  logger.info('Application bootstrapped', context: {
    'environment': config.environment.name,
    'appName': config.appName,
  },);

  runApp(const WebShellApp());
}
