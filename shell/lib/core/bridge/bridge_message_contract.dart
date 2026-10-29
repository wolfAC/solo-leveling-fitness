import 'dart:convert';

import 'bridge_event.dart';

/// Why an inbound [BridgeEvent] was rejected. Every value maps to a fixed,
/// non-interpolated [safeLabel] — rejection logs must never include raw
/// payload content, exception text, or the offending token value, since the
/// payload may carry real order/account data once this bridge matures past
/// demo use.
enum BridgeRejectionReason {
  unknownEventType,
  malformedPayload,
  oversizedPayload,
  invalidSession;

  String get safeLabel => switch (this) {
        BridgeRejectionReason.unknownEventType => 'unknown event type',
        BridgeRejectionReason.malformedPayload =>
          'payload failed schema validation',
        BridgeRejectionReason.oversizedPayload =>
          'payload exceeds size limit',
        BridgeRejectionReason.invalidSession =>
          'missing or stale session token',
      };
}

/// The bridge's message contract: an explicit `eventType` allowlist, a
/// per-type payload schema (required fields only — extra fields are always
/// allowed, so this never has to change in lockstep with demo scenarios
/// adding incidental extra keys), a whole-envelope size cap, and the
/// session-token check that stands in for sender authenticity until this
/// app has real user auth.
///
/// [validateContract] is a pure function with no I/O — call it on every
/// inbound event before it reaches `inboundEvents`/ACK/dedup. `null` means
/// accepted; any other result means reject and stop processing.
class BridgeMessageContract {
  const BridgeMessageContract._();

  /// 64 KiB, measured as UTF-8 bytes of the full serialized envelope. The
  /// existing "large payload" demo scenario (~20-25 KB) stays well under
  /// this; it exists to bound worst-case size, not to fit real payloads
  /// tightly.
  static const int maxMessageBytes = 65536;

  static final Map<String, Map<String, Type>> _requiredPayloadFields = {
    BridgeEventType.pushNotification: {
      'title': String,
      'body': String,
    },
    BridgeEventType.userAction: {
      'action': String,
    },
    BridgeEventType.backgroundResult: {
      'note': String,
    },
    BridgeEventType.nativeEvent: {},
    BridgeEventType.backendEvent: {},
    BridgeEventType.bridgeReady: {},
    BridgeEventType.ack: {
      'ackForEventId': String,
    },
    BridgeEventType.sessionInit: {
      'sessionToken': String,
    },
    BridgeEventType.themeState: {
      'mode': String,
    },
    BridgeEventType.setThemeMode: {
      'mode': String,
    },
    BridgeEventType.appLifecycleChanged: {
      'state': String,
    },
    BridgeEventType.authGoogleRequest: {
      'requestId': String,
    },
    BridgeEventType.authGoogleResult: {
      'requestId': String,
    },
    BridgeEventType.authAppleRequest: {
      'requestId': String,
      'nonce': String,
    },
    BridgeEventType.authAppleResult: {
      'requestId': String,
    },
    BridgeEventType.authSignOut: {},
    BridgeEventType.appCheckTokenRequest: {
      'requestId': String,
    },
    BridgeEventType.appCheckTokenResult: {
      'requestId': String,
    },
    BridgeEventType.haptic: {
      'pattern': String,
    },
    BridgeEventType.scheduleNotification: {
      'id': String,
      'title': String,
      'body': String,
      'at': String,
    },
    BridgeEventType.cancelNotification: {
      'id': String,
    },
    BridgeEventType.runTrackStart: {},
    BridgeEventType.runTrackTick: {},
    BridgeEventType.runTrackStop: {
      'requestId': String,
    },
    BridgeEventType.runTrackResult: {
      'requestId': String,
    },
    BridgeEventType.proximityCountStart: {},
    BridgeEventType.proximityCountStop: {},
    BridgeEventType.proximityRep: {},
    BridgeEventType.locationOnce: {
      'requestId': String,
    },
    BridgeEventType.locationResult: {
      'requestId': String,
    },
  };

  /// Validates an **inbound** (web→app) event. Checks run in a fixed,
  /// short-circuiting order so the first failure reason is always the one
  /// reported. Fails closed: any check that can't be evaluated is a
  /// rejection, never a pass.
  static BridgeRejectionReason? validateContract(
    BridgeEvent event, {
    required String? currentSessionToken,
    required bool isFirstHandshake,
  }) {
    if (!BridgeEventType.known.contains(event.eventType)) {
      return BridgeRejectionReason.unknownEventType;
    }

    final sizeBytes = utf8.encode(jsonEncode(event.toJson())).length;
    if (sizeBytes > maxMessageBytes) {
      return BridgeRejectionReason.oversizedPayload;
    }

    final schema = _requiredPayloadFields[event.eventType] ?? const {};
    for (final entry in schema.entries) {
      final value = event.payload[entry.key];
      if (!_matchesType(value, entry.value)) {
        return BridgeRejectionReason.malformedPayload;
      }
    }

    if (event.source != BridgeSource.web) {
      // Every event this validates arrived over the inbound channel, so a
      // claimed `source: mobile` is spoofed, not just wrong.
      return BridgeRejectionReason.malformedPayload;
    }

    // Mobile→web-only control type; receiving it inbound means someone is
    // trying to forge a session handshake from the web side.
    if (event.eventType == BridgeEventType.sessionInit) {
      return BridgeRejectionReason.invalidSession;
    }

    if (event.eventType == BridgeEventType.bridgeReady && isFirstHandshake) {
      // The web app can't have a token it hasn't been given yet.
      return null;
    }

    if (currentSessionToken == null ||
        event.sessionToken != currentSessionToken) {
      return BridgeRejectionReason.invalidSession;
    }

    return null;
  }

  static bool _matchesType(Object? value, Type type) {
    if (value == null) return false;
    if (type == String) return value is String && value.isNotEmpty;
    if (type == num) return value is num;
    if (type == List) return value is List;
    if (type == Map) return value is Map;
    return true;
  }
}
