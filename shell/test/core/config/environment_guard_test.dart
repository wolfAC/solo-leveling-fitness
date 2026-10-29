import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/config/environment.dart';
import 'package:solo_leveling_shell/core/config/environment_config.dart';
import 'package:solo_leveling_shell/core/config/environment_guard.dart';

void main() {
  group('checkPackageIdentifier', () {
    test('returns null on an exact match', () {
      final result = checkPackageIdentifier(
        environment: Environment.prod,
        expectedPackageId: 'io.github.wolfac.sololeveling',
        actualPackageId: 'io.github.wolfac.sololeveling',
      );
      expect(result, isNull);
    });

    test('flags a prod-expected build actually installed as dev', () {
      final result = checkPackageIdentifier(
        environment: Environment.prod,
        expectedPackageId: 'io.github.wolfac.sololeveling',
        actualPackageId: 'io.github.wolfac.sololeveling.dev',
      );
      expect(result, isNotNull);
      expect(result!.expected, 'io.github.wolfac.sololeveling');
      expect(result.actual, 'io.github.wolfac.sololeveling.dev');
    });

    test(
      'does not let a suffix/prefix relationship pass as a match '
      '(the exact real-world mistake this guard exists to catch)',
      () {
        // io.github.wolfac.sololeveling is a literal string prefix of io.github.wolfac.sololeveling.dev —
        // a startsWith-based check would wrongly treat this pairing as valid.
        final result = checkPackageIdentifier(
          environment: Environment.prod,
          expectedPackageId: 'io.github.wolfac.sololeveling',
          actualPackageId: 'io.github.wolfac.sololeveling.dev',
        );
        expect(result, isNotNull);
      },
    );

    test('flags a dev-expected build actually installed as prod', () {
      final result = checkPackageIdentifier(
        environment: Environment.dev,
        expectedPackageId: 'io.github.wolfac.sololeveling.dev',
        actualPackageId: 'io.github.wolfac.sololeveling',
      );
      expect(result, isNotNull);
      expect(result!.expected, 'io.github.wolfac.sololeveling.dev');
      expect(result.actual, 'io.github.wolfac.sololeveling');
    });

    test('flags dev vs uat cross-mismatch', () {
      final result = checkPackageIdentifier(
        environment: Environment.dev,
        expectedPackageId: 'io.github.wolfac.sololeveling.dev',
        actualPackageId: 'io.github.wolfac.sololeveling.uat',
      );
      expect(result, isNotNull);
    });

    test('returns null (not applicable) when expectedPackageId is null', () {
      final result = checkPackageIdentifier(
        environment: Environment.prod,
        expectedPackageId: null,
        actualPackageId: 'io.github.wolfac.sololeveling',
      );
      expect(result, isNull);
    });

    test('returns null (not applicable) when actualPackageId is null', () {
      final result = checkPackageIdentifier(
        environment: Environment.prod,
        expectedPackageId: 'io.github.wolfac.sololeveling',
        actualPackageId: null,
      );
      expect(result, isNull);
    });
    test("each environment's configured iOS and Android ids pass", () {
      for (final environment in Environment.values) {
        final config = EnvironmentConfig.of(environment);
        for (final id in [config.iosBundleId, config.androidApplicationId]) {
          expect(
            checkPackageIdentifier(
              environment: environment,
              expectedPackageId: id,
              actualPackageId: id,
            ),
            isNull,
            reason: '${environment.name}: $id',
          );
        }
      }
    });

    test("flags an iOS build installed under another environment's bundle id", () {
      for (final environment in Environment.values) {
        final expected = EnvironmentConfig.of(environment).iosBundleId;
        for (final other in Environment.values.where((e) => e != environment)) {
          final actual = EnvironmentConfig.of(other).iosBundleId;
          final result = checkPackageIdentifier(
            environment: environment,
            expectedPackageId: expected,
            actualPackageId: actual,
          );
          expect(result, isNotNull, reason: '${environment.name} vs ${other.name}');
          expect(result!.expected, expected);
          expect(result.actual, actual);
          expect(result.environment, environment);
        }
      }
    });
  });
}
