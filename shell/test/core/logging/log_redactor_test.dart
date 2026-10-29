import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/logging/log_redactor.dart';

void main() {
  group('redactFields', () {
    test('masks known sensitive keys', () {
      final result = redactFields({
        'accessToken': 'abc123',
        'password': 'hunter2',
        'otp': '123456',
      });

      expect(result['accessToken'], redactedPlaceholder);
      expect(result['password'], redactedPlaceholder);
      expect(result['otp'], redactedPlaceholder);
    });

    test('matches sensitive key fragments case-insensitively and as substrings', () {
      final result = redactFields({
        'userAccessToken': 'abc123',
        'SessionCookie': 'xyz',
        'Authorization': 'Bearer abc',
      });

      expect(result['userAccessToken'], redactedPlaceholder);
      expect(result['SessionCookie'], redactedPlaceholder);
      expect(result['Authorization'], redactedPlaceholder);
    });

    test('leaves non-sensitive keys untouched', () {
      final result = redactFields({
        'webUrl': 'https://app.example.com/',
        'userId': 'u_123',
        'environment': 'prod',
      });

      expect(result['webUrl'], 'https://app.example.com/');
      expect(result['userId'], 'u_123');
      expect(result['environment'], 'prod');
    });

    test('walks nested maps', () {
      final result = redactFields({
        'payload': {
          'user': {'password': 'hunter2', 'name': 'Ada'},
        },
      });

      final payload = result['payload'] as Map<String, Object?>;
      final user = payload['user'] as Map<String, Object?>;
      expect(user['password'], redactedPlaceholder);
      expect(user['name'], 'Ada');
    });

    test('walks maps nested inside a non-sensitive list', () {
      final result = redactFields({
        'items': [
          {'password': 'hunter2', 'name': 'Ada'},
        ],
      });

      final items = result['items'] as List;
      final first = items.first as Map<String, Object?>;
      expect(first['password'], redactedPlaceholder);
      expect(first['name'], 'Ada');
    });

    test('masks a sensitive-keyed list wholesale rather than descending into it', () {
      final result = redactFields({'tokens': ['a', 'b']});
      expect(result['tokens'], redactedPlaceholder);
    });
  });

  group('redactText', () {
    test('masks Bearer tokens', () {
      final result = redactText('calling with Authorization: Bearer abc.def-123');
      expect(result, isNot(contains('abc.def-123')));
      expect(result, contains('Bearer $redactedPlaceholder'));
    });

    test('masks JWT-shaped substrings', () {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PYb9qNz0';
      final result = redactText('token=$jwt');
      expect(result, isNot(contains(jwt)));
      expect(result, contains(redactedPlaceholder));
    });

    test('leaves ordinary text untouched', () {
      const text = 'Loaded https://app.example.com/ successfully';
      expect(redactText(text), text);
    });
  });
}
