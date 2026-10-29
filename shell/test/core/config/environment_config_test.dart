import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/config/app_values.dart';
import 'package:solo_leveling_shell/core/config/environment.dart';
import 'package:solo_leveling_shell/core/config/environment_config.dart';
import 'package:solo_leveling_shell/core/logging/log_level.dart';

// Expectations derive from AppValues (generated per app), so these tests
// check the naming conventions rather than any one app's values.
void main() {
  group('EnvironmentConfig values', () {
    test('prod uses the base name and id', () {
      const config = EnvironmentConfig.prod;
      expect(config.appName, AppValues.appName);
      expect(config.webUrl, AppValues.prodWebUrl);
      expect(config.deepLinkDomain, AppValues.prodDeepLinkDomain);
      expect(config.androidApplicationId, AppValues.applicationId);
      expect(config.iosBundleId, AppValues.applicationId);
    });

    test('dev suffixes the name and id', () {
      const config = EnvironmentConfig.dev;
      expect(config.appName, '${AppValues.appName} - Dev');
      expect(config.webUrl, AppValues.devWebUrl);
      expect(config.deepLinkDomain, AppValues.devDeepLinkDomain);
      expect(config.androidApplicationId, '${AppValues.applicationId}.dev');
      expect(config.iosBundleId, '${AppValues.applicationId}.dev');
    });

    test('uat suffixes the name and id', () {
      const config = EnvironmentConfig.uat;
      expect(config.appName, '${AppValues.appName} - UAT');
      expect(config.webUrl, AppValues.uatWebUrl);
      expect(config.deepLinkDomain, AppValues.uatDeepLinkDomain);
      expect(config.androidApplicationId, '${AppValues.applicationId}.uat');
      expect(config.iosBundleId, '${AppValues.applicationId}.uat');
    });

    test('every environment has a distinct applicationId and iosBundleId', () {
      final configs = Environment.values.map(EnvironmentConfig.of).toList();
      expect(configs.map((c) => c.androidApplicationId).toSet(), hasLength(configs.length));
      expect(configs.map((c) => c.iosBundleId).toSet(), hasLength(configs.length));
    });

    test('every webUrl is an absolute https URL', () {
      for (final c in Environment.values.map(EnvironmentConfig.of)) {
        final uri = Uri.parse(c.webUrl);
        expect(uri.scheme, 'https', reason: c.environment.name);
        expect(uri.host, isNotEmpty, reason: c.environment.name);
      }
    });

    test('EnvironmentConfig.of never returns a config for the wrong environment', () {
      for (final environment in Environment.values) {
        expect(EnvironmentConfig.of(environment).environment, environment);
      }
    });

    test('prod logs at info; dev and uat log at debug', () {
      expect(EnvironmentConfig.prod.minLogLevel, LogLevel.info);
      expect(EnvironmentConfig.dev.minLogLevel, LogLevel.debug);
      expect(EnvironmentConfig.uat.minLogLevel, LogLevel.debug);
    });
  });
}
