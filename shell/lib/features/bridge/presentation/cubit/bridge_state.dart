import 'package:equatable/equatable.dart';

import '../../../../core/bridge/bridge_connection_state.dart';
import '../../../../core/bridge/bridge_log_entry.dart';

/// A continuously-updating event log, not a single async fetch's lifecycle —
/// deliberately a single concrete class rather than the sealed
/// `Initial/Loading/Loaded/Error` shape used elsewhere in this app (e.g.
/// `WatchlistState`). There's no "loading" phase here; errors (malformed/
/// failed deliveries) are just rows in the log, not a distinct app state.
class BridgeState extends Equatable {
  /// Upper bound on [log]: every bridge message passes through [upsert], so
  /// an uncapped log grows (and is copied + deep-compared) for the whole
  /// session.
  static const maxLogEntries = 50;

  /// Newest-first, at most [maxLogEntries] rows.
  final List<BridgeLogEntry> log;

  /// Mirrors `BridgeService.connectionState`.
  final BridgeConnectionState connection;

  const BridgeState({
    this.log = const [],
    this.connection = BridgeConnectionState.disconnected,
  });

  bool get isConnected => connection == BridgeConnectionState.connected;

  BridgeState copyWith({BridgeConnectionState? connection}) =>
      BridgeState(log: log, connection: connection ?? this.connection);

  /// Replaces the existing row with the same `id` (a status transition on
  /// an event already in the log — e.g. sending → awaitingAck → acked), or
  /// prepends a new row if none exists yet (dropping the oldest beyond
  /// [maxLogEntries]).
  BridgeState upsert(BridgeLogEntry entry) {
    final index = log.indexWhere((e) => e.id == entry.id);
    if (index == -1) {
      return BridgeState(
        log: [entry, ...log.take(maxLogEntries - 1)],
        connection: connection,
      );
    }
    final updated = List<BridgeLogEntry>.from(log);
    updated[index] = entry;
    return BridgeState(log: updated, connection: connection);
  }

  BridgeState clear() => BridgeState(connection: connection);

  @override
  List<Object?> get props => [log, connection];
}
