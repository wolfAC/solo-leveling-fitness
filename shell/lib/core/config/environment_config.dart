import 'dart:io' show Platform;

import '../logging/log_level.dart';
import 'app_values.dart';
import 'environment.dart';

/// The single source of truth for everything that varies by environment.
///
/// No environment-specific value (a URL, an app name, a domain) may be
/// hardcoded anywhere else in the app — every consumer reads it from the
/// [EnvironmentConfig] resolved for the running build via [of]. This is what
/// makes it structurally impossible for the WebView to accidentally load a
/// different environment's URL than the one this config resolved to.
///
/// The per-app values come from [AppValues] (generated); this file only
/// encodes the naming conventions every generated app shares.
class EnvironmentConfig {
  const EnvironmentConfig._({
    required this.environment,
    required this.appName,
    required this.webUrl,
    required this.deepLinkDomain,
    required this.androidApplicationId,
    required this.iosBundleId,
    required this.minLogLevel,
  });

  final Environment environment;
  final String appName;
  final String webUrl;

  /// Must match `deep_link_host` of this flavor in
  /// android/app/build.gradle.kts.
  final String deepLinkDomain;
  final String androidApplicationId;

  /// Must match `PRODUCT_BUNDLE_IDENTIFIER` of this environment's iOS flavor
  /// configurations in `ios/Runner.xcodeproj`. [EnvironmentGuard] treats null
  /// as "not verifiable on this platform" rather than as a mismatch.
  final String? iosBundleId;

  final LogLevel minLogLevel;

  static const prod = EnvironmentConfig._(
    environment: Environment.prod,
    appName: AppValues.appName,
    webUrl: AppValues.prodWebUrl,
    deepLinkDomain: AppValues.prodDeepLinkDomain,
    androidApplicationId: AppValues.applicationId,
    iosBundleId: AppValues.applicationId,
    minLogLevel: LogLevel.info,
  );

  static const dev = EnvironmentConfig._(
    environment: Environment.dev,
    appName: '${AppValues.appName} - Dev',
    webUrl: AppValues.devWebUrl,
    deepLinkDomain: AppValues.devDeepLinkDomain,
    androidApplicationId: '${AppValues.applicationId}.dev',
    iosBundleId: '${AppValues.applicationId}.dev',
    minLogLevel: LogLevel.debug,
  );

  static const uat = EnvironmentConfig._(
    environment: Environment.uat,
    appName: '${AppValues.appName} - UAT',
    webUrl: AppValues.uatWebUrl,
    deepLinkDomain: AppValues.uatDeepLinkDomain,
    androidApplicationId: '${AppValues.applicationId}.uat',
    iosBundleId: '${AppValues.applicationId}.uat',
    minLogLevel: LogLevel.debug,
  );

  /// Exhaustive switch, not a `Map` lookup — adding a 4th [Environment]
  /// without giving it a config here is a compile error, not a silent null.
  static EnvironmentConfig of(Environment environment) => switch (environment) {
        Environment.prod => prod,
        Environment.dev => dev,
        Environment.uat => uat,
      };

  /// The package identifier this binary must be installed under on the
  /// current platform, or null when that platform's identifiers aren't
  /// configured per-environment.
  String? get expectedPackageId {
    if (Platform.isAndroid) return androidApplicationId;
    if (Platform.isIOS) return iosBundleId;
    return null;
  }
}
