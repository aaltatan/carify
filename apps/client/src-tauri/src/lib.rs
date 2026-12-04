mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::new().level(log::LevelFilter::Info).build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_http::init())
        .setup(|app| {
            app.manage(db::open(app.handle())?);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db::db_execute, db::db_select])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
