import 'package:package_info_plus/package_info_plus.dart';

import '../logging/app_logger.dart';
import 'environment.dart';
import 'environment_config.dart';

/// Details of a detected flavor/environment mismatch, e.g. an APK built with
/// `--flavor prod` but `-t lib/main_dev.dart` (or vice versa).
class EnvironmentMismatch {
  const EnvironmentMismatch({
    required this.expected,
    required this.actual,
    required this.environment,
  });

  final String expected;
  final String actual;
  final Environment environment;
}

/// Pure, synchronous decision at the heart of the environment guard —
/// deliberately takes plain strings (not an [EnvironmentConfig], which would
/// pull in `Platform.isAndroid`/`isIOS`) so it is unit-testable with no
/// platform channel, no mocking package, and no dependence on which OS the
/// test happens to run on.
///
/// Returns null when the identifiers match, or when verification isn't
/// applicable (either id is null). Comparison is EXACT string equality —
/// never `startsWith`/`contains` — because `io.github.wolfac.sololeveling` is a
/// literal prefix of `io.github.wolfac.sololeveling.dev`, so a prefix check would pass exactly
/// the mismatch this guard exists to catch.
EnvironmentMismatch? checkPackageIdentifier({
  required Environment environment,
  required String? expectedPackageId,
  required String? actualPackageId,
}) {
  if (expectedPackageId == null || actualPackageId == null) return null;
  if (expectedPackageId == actualPackageId) return null;
  return EnvironmentMismatch(
    expected: expectedPackageId,
    actual: actualPackageId,
    environment: environment,
  );
}

/// Thin async adapter around [checkPackageIdentifier]: reads the actual
/// installed package identifier from the platform and delegates the
/// decision to the pure function above.
class EnvironmentGuard {
  EnvironmentGuard({required this._logger});

  final AppLogger _logger;

  Future<EnvironmentMismatch?> verify(EnvironmentConfig config) async {
    final expectedPackageId = config.expectedPackageId;
    if (expectedPackageId == null) {
      _logger.warning(
        'Environment verification skipped: no package identifier configured for this platform',
        context: {'environment': config.environment.name},
      );
      return null;
    }

    final String actualPackageId;
    try {
      actualPackageId = (await PackageInfo.fromPlatform()).packageName;
    } catch (e, stackTrace) {
      // A platform-channel hiccup reading package info is not itself a
      // mismatch — it must not brick a production launch. Log and continue.
      _logger.error(
        'Could not read installed package identifier; skipping environment verification',
        error: e,
        stackTrace: stackTrace,
      );
      return null;
    }

    final mismatch = checkPackageIdentifier(
      environment: config.environment,
      expectedPackageId: expectedPackageId,
      actualPackageId: actualPackageId,
    );

    if (mismatch != null) {
      _logger.fatal(
        'ENVIRONMENT MISMATCH',
        context: {
          'environment': mismatch.environment.name,
          'expectedPackageId': mismatch.expected,
          'actualPackageId': mismatch.actual,
        },
      );
    }

    return mismatch;
  }
}
