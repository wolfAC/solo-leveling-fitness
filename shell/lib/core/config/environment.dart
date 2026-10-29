/// Which backend/deployment this build targets. Selected at compile time by
/// which `main_*.dart` entry point was used to build/run the app, and
/// cross-checked at runtime by [EnvironmentGuard] against the actual
/// installed applicationId/bundle id — see environment_config.dart and
/// environment_guard.dart.
enum Environment { prod, dev, uat }
