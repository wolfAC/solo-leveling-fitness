import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../../../core/bridge/bridge_service.dart';
import '../../../../core/bridge/web_navigation_policy.dart';
import '../../../../core/config/app_values.dart';
import '../../../../core/config/environment_config.dart';
import '../../../../core/di/injection_container.dart' as di;
import '../widgets/bridge_connected_toast.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import '../../../../core/config/environment.dart';

class WebAppHostPage extends StatefulWidget {
  const WebAppHostPage({super.key});

  @override
  State<WebAppHostPage> createState() => _WebAppHostPageState();
}

class _WebAppHostPageState extends State<WebAppHostPage> {
  late final WebNavigationPolicy _navPolicy = WebNavigationPolicy.fromWebUrl(
    di.sl<EnvironmentConfig>().webUrl,
  );

  InAppWebViewController? _controller;

  /// Mirrors the WebView's own `canGoBack()`; drives [PopScope.canPop] so
  /// system back walks React's in-WebView history first and only falls
  /// through to normal Android/Flutter back once that history is empty.
  bool _webCanGoBack = false;

  /// Serialises back presses so rapid taps can't overlap `goBack()` calls.
  bool _backInFlight = false;

  void _onWebViewCreated(InAppWebViewController controller) {
    debugPrint('[BridgeHost] onWebViewCreated');
    _controller = controller;
    di.sl<BridgeService>().attachController(
      controller,
      originPolicy: _navPolicy,
    );
  }

  // Camera rep counting (docs/PLAN.md → §3a): the app's own page may use the
  // camera, nothing else. The OS permission is requested first, since the
  // WebView can only pass on what the app itself holds.
  Future<PermissionResponse> _onPermissionRequest(
    InAppWebViewController controller,
    PermissionRequest request,
  ) async {
    final cameraOnly = request.resources.every((r) => r == PermissionResourceType.CAMERA);
    if (!_navPolicy.isAppOrigin(request.origin) || !cameraOnly) {
      return PermissionResponse(resources: request.resources, action: PermissionResponseAction.DENY);
    }
    final granted = await Permission.camera.request().isGranted;
    return PermissionResponse(
      resources: request.resources,
      action: granted ? PermissionResponseAction.GRANT : PermissionResponseAction.DENY,
    );
  }

  // A new main-frame load (initial or reload) discards the previous page's
  // bridge: drop to `connecting` until React sends `BRIDGE_READY` again.
  void _onLoadStart(InAppWebViewController controller, WebUri? url) {
    debugPrint('[BridgeHost] onLoadStart url=$url');
    di.sl<BridgeService>().markPageLoading();
  }

  void _onLoadStop(InAppWebViewController controller, WebUri? url) {
    debugPrint('[BridgeHost] onLoadStop url=$url (React loaded)');
    _refreshCanGoBack(controller);
  }

  // Fires for full loads and for React Router's pushState/replaceState/back,
  // so the history flag stays in sync without knowing any React routes.
  Future<void> _refreshCanGoBack(InAppWebViewController controller) async {
    final canGoBack = await controller.canGoBack();
    if (mounted && canGoBack != _webCanGoBack) {
      setState(() => _webCanGoBack = canGoBack);
    }
  }

  // Only reached while [_webCanGoBack] is true (PopScope blocked the pop).
  // Re-checks the real history so a stale flag can never trap the user: at
  // worst one press resyncs it and the next one exits normally.
  Future<void> _handleBack() async {
    final controller = _controller;
    if (_backInFlight || controller == null) return;
    _backInFlight = true;
    try {
      if (await controller.canGoBack()) {
        debugPrint('[BridgeHost] system back -> WebView goBack');
        await controller.goBack();
      } else if (mounted) {
        setState(() => _webCanGoBack = false);
      }
    } finally {
      _backInFlight = false;
    }
  }

  // Renderer died (Android `onRenderProcessGone`, iOS
  // `onWebContentProcessDidTerminate`): report disconnected, then reload,
  // which re-enters `connecting` via [_onLoadStart].
  void _onWebViewLost(InAppWebViewController controller) {
    di.sl<BridgeService>().markWebViewLost();
    controller.reload();
  }

  @override
  void dispose() {
    _controller = null;
    di.sl<BridgeService>().detachController();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final config = di.sl<EnvironmentConfig>();

    // The web app follows the system theme, so the shell does too: the
    // background behind the status bar and inset strips, and the system bar
    // icons, which stay readable on that background.
    final background = MediaQuery.platformBrightnessOf(context) == Brightness.dark
        ? AppValues.backgroundColorDark
        : AppValues.backgroundColor;
    final iconBrightness =
        ThemeData.estimateBrightnessForColor(background) == Brightness.dark
            ? Brightness.light
            : Brightness.dark;

    // The Flutter view is edge-to-edge on both platforms, so the WebView must
    // take the bottom inset (Android nav bar / gesture area, iOS Home
    // Indicator) from Flutter: the page's `env(safe-area-inset-bottom)` resolves
    // to 0 inside the WebView. [background] fills the inset strips to match
    // the web app.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle(
        statusBarColor: background,
        statusBarIconBrightness: iconBrightness,
        // iOS names the bar's background brightness, the inverse of its icons.
        statusBarBrightness: iconBrightness == Brightness.dark
            ? Brightness.light
            : Brightness.dark,
        systemNavigationBarIconBrightness: iconBrightness,
      ),
      child: PopScope(
        // WebView has history: block the pop and step React back instead.
        // At its root page: let normal Flutter/Android back proceed.
        canPop: !_webCanGoBack,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _handleBack();
        },
        child: Scaffold(
          backgroundColor: background,
          body: SafeArea(
            child: BridgeConnectedToast(
              child: Stack(
                children: [
                  Positioned.fill(
                    child: InAppWebView(
                      initialUrlRequest: URLRequest(url: WebUri(config.webUrl)),
                      initialSettings: InAppWebViewSettings(
                        // The web app checks for this marker to use the bridge
                        // (web/src/lib/native/bridge.ts → isNative).
                        applicationNameForUserAgent: 'SoloLevelingShell',
                        // Camera rep counting plays the camera inline (§3a).
                        mediaPlaybackRequiresUserGesture: false,
                        allowsInlineMediaPlayback: true,
                        isInspectable:
                        config.environment == Environment.dev && kDebugMode,

                        javaScriptCanOpenWindowsAutomatically: false,
                        useShouldOverrideUrlLoading: true,
                        disableContextMenu: true,
                        allowFileAccessFromFileURLs: false,
                        allowUniversalAccessFromFileURLs: false,
                        allowFileAccess: false,
                        allowContentAccess: false,
                        supportMultipleWindows: false,
                        safeBrowsingEnabled: true,
                        isFraudulentWebsiteWarningEnabled: true,
                        allowsLinkPreview: false,
                        // iOS edge-swipe walks the WebView's history (iOS has no
                      // system back button). History only ever holds app-origin
                      // main-frame pages — [WebNavigationPolicy] cancels the rest.
                      allowsBackForwardNavigationGestures: true,
                      ),
                      onPermissionRequest: _onPermissionRequest,
                      shouldOverrideUrlLoading: (controller, navigationAction) async {
                        // Lock the WebView to the app's own origin (derived from
                        // `webUrl`) — the one JS realm that ever holds a valid
                        // session token. Parsed scheme/host/port match, so React
                        // Router's client-side routing keeps working while other
                        // hosts, `javascript:`/`file:`/`content:`/`intent:` and
                        // other schemes are cancelled. See [WebNavigationPolicy].
                        return _navPolicy.decide(
                          navigationAction.request.url,
                          isMainFrame: navigationAction.isForMainFrame,
                        );
                      },
                      onWebViewCreated: _onWebViewCreated,
                      onLoadStart: _onLoadStart,
                      onLoadStop: _onLoadStop,
                      onUpdateVisitedHistory: (controller, _, _) =>
                          _refreshCanGoBack(controller),
                      onRenderProcessGone: (controller, _) =>
                          _onWebViewLost(controller),
                      onWebContentProcessDidTerminate: _onWebViewLost,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
