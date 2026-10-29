import 'package:flutter/foundation.dart' show debugPrint;

import 'log_level.dart';
import 'log_record.dart';
import 'log_redactor.dart';

/// Receives a fully-formed (already redacted) [LogRecord]. Injectable so
/// tests can capture records without a mocking package, and so the output
/// destination can be swapped without touching any call site — which is
/// exactly what happened once: the original default sink used
/// `dart:developer.log()`, but Phase 1's own on-device verification (a
/// release APK, installed and launched on a real emulator, `adb logcat`
/// checked directly) found its output never reaches `adb logcat` on a
/// release build. [debugPrint] does, so that's the default now.
typedef LogSink = void Function(LogRecord record);

/// Small dependency-free logger. Deliberately not a third-party package:
/// `package:logging` still requires hand-writing the output sink, has no
/// redaction (the actual security-relevant requirement here), and manages
/// its level via global mutable state that fights [EnvironmentConfig] being
/// the single source of truth for what should be logged per environment.
class AppLogger {
  AppLogger({required this.minLevel, required this.name, LogSink? sink})
      : _sink = sink ?? _debugPrintLogSink;

  final LogLevel minLevel;
  final String name;
  final LogSink _sink;

  void debug(String message, {Map<String, Object?>? context}) =>
      _emit(LogLevel.debug, message, context: context);

  void info(String message, {Map<String, Object?>? context}) =>
      _emit(LogLevel.info, message, context: context);

  void warning(String message, {Map<String, Object?>? context}) =>
      _emit(LogLevel.warning, message, context: context);

  void error(
    String message, {
    Object? error,
    StackTrace? stackTrace,
    Map<String, Object?>? context,
  }) =>
      _emit(LogLevel.error, message, error: error, stackTrace: stackTrace, context: context);

  void fatal(
    String message, {
    Object? error,
    StackTrace? stackTrace,
    Map<String, Object?>? context,
  }) =>
      _emit(LogLevel.fatal, message, error: error, stackTrace: stackTrace, context: context);

  void _emit(
    LogLevel level,
    String message, {
    Object? error,
    StackTrace? stackTrace,
    Map<String, Object?>? context,
  }) {
    // Gate before redaction — a suppressed record shouldn't pay for it.
    if (level.index < minLevel.index) return;
    _sink(LogRecord(
      level: level,
      name: name,
      message: message,
      error: error,
      stackTrace: stackTrace,
      context: redactFields(context ?? const {}),
    ));
  }
}

void _debugPrintLogSink(LogRecord record) {
  final tag = '[${record.level.name.toUpperCase()}] ${record.name}';
  debugPrint('$tag: ${record.message}${_formatContext(record.context)}');
  if (record.error != null) debugPrint('$tag: error=${record.error}');
  if (record.stackTrace != null) debugPrint('$tag: ${record.stackTrace}');
}

String _formatContext(Map<String, Object?> context) =>
    context.isEmpty ? '' : ' ${context.toString()}';
