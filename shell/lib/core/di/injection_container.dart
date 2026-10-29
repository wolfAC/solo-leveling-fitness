import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:get_it/get_it.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../bridge/bridge_service.dart';
import '../config/environment_config.dart';
import '../config/firebase_values.dart';
import '../lifecycle/app_lifecycle_cubit.dart';
import '../lifecycle/app_lifecycle_service.dart';
import '../lifecycle/lifecycle_bridge_handler.dart';
import '../native/activity_handler.dart';
import '../native/native_capability_handler.dart';
import '../connectivity/connectivity_service.dart';
import '../../features/bridge/presentation/cubit/bridge_cubit.dart';
import '../logging/app_logger.dart';

/// Service locator, wired ONLY here (composition root). No `injectable`
/// codegen — registrations are written by hand, mirroring the POC's
/// `get_it`-as-manual-composition-root convention.
final sl = GetIt.instance;

/// [config] and [logger] are constructed in `bootstrap.dart` *before* this is
/// called (not registered as factories here), because the environment guard
/// must be able to log and abort before the DI graph exists at all.
Future<void> initDependencies({
  required EnvironmentConfig config,
  required AppLogger logger,
}) async {
  // Configuration — the resolved, already-verified environment.
  sl.registerLazySingleton<EnvironmentConfig>(() => config);

  // Cross-cutting: logging.
  sl.registerLazySingleton<AppLogger>(() => logger);

  // External      — (Phase 2: Dio)
  final prefs = await SharedPreferences.getInstance();
  sl.registerSingleton<SharedPreferences>(prefs);

  final connectivity = ConnectivityService();
  await connectivity.initialize();
  sl.registerSingleton<ConnectivityService>(connectivity);

  // Data          — (Phase 2+)
  // Domain        — (Phase 2+)
  // Presentation  — (Phase 2+: Cubits as lazy singletons, BlocProvider.value only)
  // Bridge        — readiness/transport; the cubit is per-screen (factory).
  final bridge = BridgeService(connectivityService: connectivity, prefs: prefs);
  await bridge.initialize();
  sl.registerSingleton<BridgeService>(bridge);
  sl.registerFactory<BridgeCubit>(
    () => BridgeCubit(bridgeService: bridge, connectivityService: connectivity),
  );

  // Firebase is only here for App Check and Google sign-in (docs/PLAN.md →
  // Decision 7). Debug builds use the debug providers: print the debug token
  // from the log and register it under App Check → Apps → Manage debug tokens.
  final firebaseValues = FirebaseValues.of(config.environment);
  await Firebase.initializeApp(options: firebaseValues.options);
  await FirebaseAppCheck.instance.activate(
    providerAndroid: kDebugMode ? const AndroidDebugProvider() : const AndroidPlayIntegrityProvider(),
    providerApple: kDebugMode ? const AppleDebugProvider() : const AppleAppAttestWithDeviceCheckFallbackProvider(),
  );

  // Bridge handlers. Both are long-lived and kept alive by the locator.
  final lifecycleService = AppLifecycleService();
  final lifecycleCubit = AppLifecycleCubit(service: lifecycleService);
  sl.registerSingleton<AppLifecycleService>(lifecycleService);
  sl.registerSingleton<AppLifecycleCubit>(lifecycleCubit);
  sl.registerSingleton<LifecycleBridgeHandler>(
    LifecycleBridgeHandler(bridgeService: bridge, lifecycleCubit: lifecycleCubit),
  );
  sl.registerSingleton<NativeCapabilityHandler>(
    NativeCapabilityHandler(bridgeService: bridge, firebaseValues: firebaseValues, logger: logger),
  );
  sl.registerSingleton<ActivityHandler>(ActivityHandler(bridgeService: bridge, logger: logger));
}
