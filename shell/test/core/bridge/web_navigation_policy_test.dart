import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:solo_leveling_shell/core/bridge/web_navigation_policy.dart';
import 'package:solo_leveling_shell/core/config/app_values.dart';
import 'package:solo_leveling_shell/core/config/environment_config.dart';

void main() {
  final policy = WebNavigationPolicy.fromWebUrl(EnvironmentConfig.prod.webUrl);

  // Derived from config, not hardcoded: every generated app has its own
  // URLs and frame hosts (lib/core/config/app_values.dart).
  final host = Uri.parse(EnvironmentConfig.prod.webUrl).host;
  final devHost = Uri.parse(EnvironmentConfig.dev.webUrl).host;

  NavigationActionPolicy decide(String? url, {bool main = true}) =>
      policy.decide(url == null ? null : Uri.tryParse(url), isMainFrame: main);

  group('allowed', () {
    for (final url in [
      'https://$host/',
      'https://$host',
      'https://$host/spaces/checkout?x=1#frag',
      'https://${host.toUpperCase()}/dashboard',
      'https://$host:443/dashboard',
    ]) {
      test(url, () => expect(decide(url), NavigationActionPolicy.ALLOW));
    }

    test('about:blank sub-frame', () {
      expect(decide('about:blank', main: false), NavigationActionPolicy.ALLOW);
    });
    for (final frameHost in AppValues.trustedFrameHosts) {
      test('trusted frame host $frameHost in sub-frame', () {
        expect(
          decide('https://$frameHost/some/frame?k=x', main: false),
          NavigationActionPolicy.ALLOW,
        );
      });
    }
  });

  group('cancelled', () {
    for (final url in [
      null,
      '',
      'http://$host/',
      'https://$host.evil.com/',
      'https://$host@evil.com/',
      'https://evil.com@$host/',
      'https://evil.com/',
      if (devHost != host) 'https://$devHost/',
      'https://$host:8443/',
      'https://firebasestorage.googleapis.com/v0/b/x/o/y.pdf',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'content://com.android.x/y',
      'intent://scan#Intent;scheme=zxing;end',
      'data:text/html,<h1>x</h1>',
      'blob:https://$host/abc',
      'mailto:support@example.com',
      'tel:+911234567890',
      'upi://pay?pa=x@y',
      'market://details?id=x',
      'about:blank',
      '//evil.com',
      'not a url',
    ]) {
      test('$url', () => expect(decide(url), NavigationActionPolicy.CANCEL));
    }

    for (final frameHost in AppValues.trustedFrameHosts) {
      test('trusted frame host $frameHost as main frame', () {
        expect(
          decide('https://$frameHost/some/frame'),
          NavigationActionPolicy.CANCEL,
        );
      });
      test('lookalikes of $frameHost in sub-frame', () {
        for (final url in [
          'https://$frameHost.evil.com/',
          'https://evil.$frameHost/',
          'http://$frameHost/some/frame',
          'https://$frameHost@evil.com/',
        ]) {
          expect(
            decide(url, main: false),
            NavigationActionPolicy.CANCEL,
            reason: url,
          );
        }
      });
    }
    test('unlisted host in sub-frame', () {
      expect(
        decide('https://evil.com/', main: false),
        NavigationActionPolicy.CANCEL,
      );
    });
  });

  group('isAppOrigin', () {
    test('matches own origin only', () {
      expect(
        policy.isAppOrigin(Uri.parse('https://$host/a')),
        isTrue,
      );
      expect(
        policy.isAppOrigin(Uri.parse('https://www.google.com/')),
        isFalse,
      );
      expect(policy.isAppOrigin(null), isFalse);
    });
  });

  group('fromWebUrl', () {
    test('every environment builds a policy for its own host', () {
      for (final c in [
        EnvironmentConfig.prod,
        EnvironmentConfig.dev,
        EnvironmentConfig.uat,
      ]) {
        final p = WebNavigationPolicy.fromWebUrl(c.webUrl);
        expect(p.isAppOrigin(Uri.parse(c.webUrl)), isTrue);
        // A deep link only stays inside the WebView when it lands on the
        // app's own origin; any other deep-link host is cancelled.
        final deepLink = Uri.parse('https://${c.deepLinkDomain}/x');
        expect(
          p.decide(deepLink, isMainFrame: true),
          p.isAppOrigin(deepLink)
              ? NavigationActionPolicy.ALLOW
              : NavigationActionPolicy.CANCEL,
        );
      }
    });
    test('rejects non-https / malformed config', () {
      expect(
        () => WebNavigationPolicy.fromWebUrl('http://localhost:8080'),
        throwsArgumentError,
      );
      expect(
        () => WebNavigationPolicy.fromWebUrl('nonsense'),
        throwsArgumentError,
      );
    });
  });
}
