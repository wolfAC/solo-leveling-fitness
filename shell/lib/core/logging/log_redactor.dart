/// Placeholder substituted for any value considered sensitive. Deliberately a
/// full replacement, not a partial mask (e.g. "last 4 chars") — partial
/// masking leaks entropy and invites arguing over how much is "safe".
const redactedPlaceholder = '<redacted>';

/// Key fragments (case-insensitive, substring match) that mark a field as
/// sensitive. Matches broadly on purpose: e.g. "userAccessToken" and
/// "sessionCookie" must both be caught, not just exact key names.
const _sensitiveKeyFragments = {
  'token',
  'accesstoken',
  'idtoken',
  'refreshtoken',
  'authorization',
  'auth',
  'password',
  'passwd',
  'secret',
  'apikey',
  'api_key',
  'otp',
  'pin',
  'cookie',
  'session',
  'credential',
  'signature',
};

bool _isSensitiveKey(String key) {
  final normalized = key.toLowerCase();
  return _sensitiveKeyFragments.any(normalized.contains);
}

/// Recursively masks values in [fields] whose key matches a sensitive
/// fragment. Nested [Map]s and [List]s are walked so a token buried in a
/// nested bridge payload is caught, not just top-level keys.
Map<String, Object?> redactFields(Map<String, Object?> fields) {
  return fields.map((key, value) {
    if (_isSensitiveKey(key)) return MapEntry(key, redactedPlaceholder);
    return MapEntry(key, _redactValue(value));
  });
}

Object? _redactValue(Object? value) {
  if (value is Map<String, Object?>) return redactFields(value);
  if (value is List) return value.map(_redactValue).toList();
  return value;
}

final _bearerTokenPattern = RegExp(r'Bearer\s+\S+', caseSensitive: false);
final _jwtShapedPattern = RegExp(r'[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}');

/// Masks Bearer-token and JWT-shaped substrings inside free-form text (e.g. a
/// log message body). Callers decide when to apply this — unlike
/// [redactFields], it is not automatic, since most log messages are static.
String redactText(String input) {
  return input
      .replaceAll(_bearerTokenPattern, 'Bearer $redactedPlaceholder')
      .replaceAll(_jwtShapedPattern, redactedPlaceholder);
}
