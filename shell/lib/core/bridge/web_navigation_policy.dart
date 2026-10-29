import 'package:flutter_inappwebview/flutter_inappwebview.dart';

import '../config/app_values.dart';

/// Decides which URLs the app's WebView may navigate to, and which page
/// origin the bridge will listen to.
///
/// The web app is loaded remotely from `EnvironmentConfig.webUrl`
/// (one URL per flavour), so the trusted origin is derived from
/// that value, never hardcoded. Comparison is on parsed URL components
/// (scheme + host + port), never a string prefix — `startsWith` would accept
/// `https://app.example.com.evil.com` and `https://app.example.com@evil.com`.
///
/// Every check fails closed: anything unparseable or unrecognised is
/// cancelled.
class WebNavigationPolicy {
  /// Hosts allowed to load **inside a sub-frame only** (never as the
  /// top-level page). Exact match, no suffix wildcards; configured per app
  /// in [AppValues.trustedFrameHosts].
  static const Set<String> trustedFrameHosts = AppValues.trustedFrameHosts;

  final String _scheme;
  final String _host;
  final int _port;

  WebNavigationPolicy._(this._scheme, this._host, this._port);

  /// Builds the policy from the environment's web URL. Throws
  /// [ArgumentError] if it isn't an absolute `https` URL — a misconfigured
  /// environment must fail at startup, not silently allow everything.
  factory WebNavigationPolicy.fromWebUrl(String webUrl) {
    final uri = Uri.tryParse(webUrl);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      throw ArgumentError.value(
        webUrl,
        'webUrl',
        'must be an absolute https URL',
      );
    }
    return WebNavigationPolicy._(uri.scheme, uri.host, uri.port);
  }

  /// True if [url] is exactly the app's own origin (any path/query/fragment).
  bool isAppOrigin(Uri? url) {
    if (url == null || url.userInfo.isNotEmpty) return false;
    return url.scheme == _scheme && url.host == _host && url.port == _port;
  }

  NavigationActionPolicy decide(Uri? url, {required bool isMainFrame}) {
    if (url == null) return NavigationActionPolicy.CANCEL;

    if (!isMainFrame &&
        (url.toString() == 'about:blank' || url.toString() == 'about:srcdoc')) {
      return NavigationActionPolicy.ALLOW;
    }

    if (isAppOrigin(url)) return NavigationActionPolicy.ALLOW;

    if (!isMainFrame &&
        url.scheme == 'https' &&
        url.userInfo.isEmpty &&
        trustedFrameHosts.contains(url.host)) {
      return NavigationActionPolicy.ALLOW;
    }

    return NavigationActionPolicy.CANCEL;
  }
}
