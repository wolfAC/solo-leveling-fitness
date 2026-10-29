import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/logging/app_logger.dart';
import 'package:solo_leveling_shell/core/logging/log_level.dart';
import 'package:solo_leveling_shell/core/logging/log_record.dart';

void main() {
  group('AppLogger', () {
    test('suppresses records below the configured minimum level', () {
      final captured = <LogRecord>[];
      final logger = AppLogger(
        minLevel: LogLevel.warning,
        name: 'test',
        sink: captured.add,
      );

      logger.debug('debug message');
      logger.info('info message');
      logger.warning('warning message');
      logger.error('error message');
      logger.fatal('fatal message');

      expect(captured.map((r) => r.level), [LogLevel.warning, LogLevel.error, LogLevel.fatal]);
    });

    test('emits everything when the minimum level is debug', () {
      final captured = <LogRecord>[];
      final logger = AppLogger(minLevel: LogLevel.debug, name: 'test', sink: captured.add);

      logger.debug('a');
      logger.info('b');

      expect(captured, hasLength(2));
    });

    test('carries level, name, message, error, and stack trace through to the sink', () {
      final captured = <LogRecord>[];
      final logger = AppLogger(minLevel: LogLevel.debug, name: 'solo_leveling_shell.test', sink: captured.add);
      final stackTrace = StackTrace.current;
      final error = StateError('boom');

      logger.error('failed', error: error, stackTrace: stackTrace);

      final record = captured.single;
      expect(record.level, LogLevel.error);
      expect(record.name, 'solo_leveling_shell.test');
      expect(record.message, 'failed');
      expect(record.error, error);
      expect(record.stackTrace, stackTrace);
    });

    test('redacts context before it reaches the sink', () {
      final captured = <LogRecord>[];
      final logger = AppLogger(minLevel: LogLevel.debug, name: 'test', sink: captured.add);

      logger.info('login', context: {'accessToken': 'abc123', 'userId': 'u_1'});

      final record = captured.single;
      expect(record.context['accessToken'], isNot('abc123'));
      expect(record.context['userId'], 'u_1');
    });
  });
}
