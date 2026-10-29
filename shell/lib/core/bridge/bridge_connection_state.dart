/// Whether the Flutter ↔ React bridge can currently carry messages.
///
/// - [disconnected]: no WebView attached, or it was lost (renderer died).
/// - [connecting]: WebView attached/loading; waiting for React's
///   `BRIDGE_READY` handshake.
/// - [connected]: a validated `BRIDGE_READY` was received for the current
///   page load.
enum BridgeConnectionState { disconnected, connecting, connected }
