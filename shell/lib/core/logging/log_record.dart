import 'log_level.dart';

/// A single emitted log entry. [context] has already been passed through
/// [redactFields] by the time an [AppLogger] hands this to a sink — sinks
/// must never re-derive or bypass that redaction.
class LogRecord {
  const LogRecord({
    required this.level,
    required this.name,
    required this.message,
    required this.context,
    this.error,
    this.stackTrace,
  });

  final LogLevel level;
  final String name;
  final String message;
  final Map<String, Object?> context;
  final Object? error;
  final StackTrace? stackTrace;
}
