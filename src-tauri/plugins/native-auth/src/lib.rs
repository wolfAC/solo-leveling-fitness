//! Native Google sign-in and Firebase App Check (docs/TAURI.md, phase 3).
//!
//! Google blocks its sign-in page inside embedded WebViews, so the app signs in
//! natively and hands the ID token to the web app; App Check tokens come from
//! Play Integrity (Android) and, later, App Attest (iOS). Only Android is
//! implemented; other platforms answer every command with an error.

use serde_json::Value;
use tauri::{
    command,
    plugin::{Builder, TauriPlugin},
    AppHandle, Manager, Runtime,
};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "dev.wolf.solo_leveling_fitness.app.nativeauth";

#[cfg(target_os = "android")]
struct NativeAuth<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[cfg(target_os = "android")]
async fn call<R: Runtime>(app: &AppHandle<R>, method: &str, payload: Value) -> Result<Value, String> {
    let auth = app
        .try_state::<NativeAuth<R>>()
        .ok_or_else(|| "Native sign-in is not ready.".to_string())?;
    auth.0
        .run_mobile_plugin_async(method, payload)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
async fn call<R: Runtime>(_app: &AppHandle<R>, _method: &str, _payload: Value) -> Result<Value, String> {
    Err("This is not available on this device.".to_string())
}

/// Resolves `{ idToken }`. `web_client_id` is the project's OAuth web client, so
/// Firebase Auth on the web side accepts the token's audience.
#[command]
async fn google_sign_in<R: Runtime>(app: AppHandle<R>, web_client_id: String) -> Result<Value, String> {
    call(&app, "googleSignIn", serde_json::json!({ "webClientId": web_client_id })).await
}

#[command]
async fn sign_out<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    call(&app, "signOut", Value::Null).await
}

/// Resolves `{ token, expireTimeMillis }`. `options` are the Android app's public
/// Firebase identifiers: `apiKey`, `appId`, `projectId`, `messagingSenderId`.
#[command]
async fn app_check_token<R: Runtime>(app: AppHandle<R>, options: Value) -> Result<Value, String> {
    call(&app, "appCheckToken", options).await
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("native-auth")
        .invoke_handler(tauri::generate_handler![google_sign_in, sign_out, app_check_token])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _app.manage(NativeAuth(
                _api.register_android_plugin(PLUGIN_IDENTIFIER, "NativeAuthPlugin")?,
            ));
            Ok(())
        })
        .build()
}
