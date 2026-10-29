import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/error/failures.dart';

void main() {
  group('Failure', () {
    test('equal Failures of the same concrete type with the same message are equal', () {
      expect(const ServerFailure('x'), const ServerFailure('x'));
      expect(const NetworkFailure('x'), const NetworkFailure('x'));
      expect(const CacheFailure('x'), const CacheFailure('x'));
    });

    test('different concrete types with the same message are not equal', () {
      expect(const ServerFailure('x') == const NetworkFailure('x'), isFalse);
    });

    test('each Failure type has a sensible default message', () {
      expect(const ServerFailure().message, isNotEmpty);
      expect(const NetworkFailure().message, isNotEmpty);
      expect(const CacheFailure().message, isNotEmpty);
    });
  });
}
