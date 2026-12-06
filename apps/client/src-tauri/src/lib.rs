mod auth;
mod crypto;
mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // single-instance must be the first plugin: a second start focuses the running window.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();

                let _ = window.set_focus();
            }
        }));
    }

    #[cfg(target_os = "android")]
    {
        builder = builder.plugin(tauri_plugin_deep_link::init());
    }

    builder
        .plugin(tauri_plugin_log::Builder::new().level(log::LevelFilter::Info).build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .manage(auth::Auth::default())
        .manage(crypto::Keys::default())
        .setup(|app| {
            app.manage(db::open(app.handle())?);

            auth::init_store();

            // Android: Google's sign-in reply comes back as a com.carify.app:/oauth2redirect link.
            #[cfg(target_os = "android")]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                let handle = app.handle().clone();

                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        auth::deep_link(&handle.state::<auth::Auth>(), url);
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::db_execute,
            db::db_select,
            db::db_reset,
            auth::auth_sign_in,
            auth::auth_token,
            auth::auth_sign_out,
            auth::auth_signed_in,
            auth::auth_configured,
            crypto::crypto_wrap,
            crypto::crypto_status,
            crypto::crypto_unlock,
            crypto::crypto_encrypt,
            crypto::crypto_decrypt,
            crypto::crypto_forget,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
