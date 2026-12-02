// Crago's CLA desktop app: the same single-page app as the web version (ui/), shown in the system web view
// (WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux). Everything runs in the page; the plugins
// below only give it a native save dialog, file writing for the file the user picks, and opening web links
// in the default browser.

// no console window behind the app on Windows release builds
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running Crago's CLA");
}
