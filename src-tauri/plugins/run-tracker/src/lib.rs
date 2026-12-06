//! Background GPS run tracking (docs/TAURI.md, phase 4).
//!
//! The server trusts a run as verified GPS only when the app tracked it with the
//! screen locked and could rule out mocked locations. On Android a foreground
//! service records the fixes and counts mocked ones; `start` streams a tick per
//! second over a channel and `stop` returns every point. Only Android is
//! implemented; elsewhere both commands fail and the web app falls back to
//! foreground tracking that it reports as unverified.

use serde_json::Value;
use tauri::{
    command,
    ipc::Channel,
    plugin::{Builder, TauriPlugin},
    AppHandle, Manager, Runtime,
};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "dev.wolf.solo_leveling_fitness.app.runtracker";

#[cfg(target_os = "android")]
struct RunTracker<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[cfg(target_os = "android")]
async fn call<R: Runtime>(app: &AppHandle<R>, method: &str, payload: Value) -> Result<Value, String> {
    let tracker = app
        .try_state::<RunTracker<R>>()
        .ok_or_else(|| "Run tracking is not ready.".to_string())?;
    tracker
        .0
        .run_mobile_plugin_async(method, payload)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
async fn call<R: Runtime>(_app: &AppHandle<R>, _method: &str, _payload: Value) -> Result<Value, String> {
    Err("Background run tracking is not available on this device.".to_string())
}

/// Starts recording and streams `{ distanceM, elapsedSec, paceSecPerKm }` ticks over `channel`.
#[command]
async fn start<R: Runtime>(app: AppHandle<R>, channel: Channel) -> Result<Value, String> {
    let payload = serde_json::json!({ "channel": channel });
    call(&app, "start", payload).await
}

/// Ends the run and resolves `{ points, mockedCount, distanceM }`.
#[command]
async fn stop<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    call(&app, "stop", Value::Null).await
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("run-tracker")
        .invoke_handler(tauri::generate_handler![start, stop])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _app.manage(RunTracker(
                _api.register_android_plugin(PLUGIN_IDENTIFIER, "RunTrackerPlugin")?,
            ));
            Ok(())
        })
        .build()
}
