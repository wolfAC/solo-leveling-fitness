const COMMANDS: &[&str] = &["google_sign_in", "sign_out", "app_check_token"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
