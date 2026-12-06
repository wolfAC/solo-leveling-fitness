//! Thin Tauri host. The bridge logic lives in the web app (`web/src/lib/native/tauri.ts`);
//! this only registers the plugins it calls. Local native plugins (App Check, auth,
//! health, proximity, run tracking) are listed in `plugins/README.md` and are added here
//! once they exist.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init());

    #[cfg(mobile)]
    let builder = builder
        .plugin(tauri_plugin_haptics::init())
        .plugin(tauri_plugin_geolocation::init())
        .plugin(tauri_plugin_native_auth::init())
        .plugin(tauri_plugin_run_tracker::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running Solo Leveling Arise");
}
