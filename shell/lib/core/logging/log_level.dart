/// Severity of a log record. Ordinal order is significant — [AppLogger]
/// compares `index` against its configured minimum level to decide whether
/// to emit a record at all.
enum LogLevel { debug, info, warning, error, fatal }
