#![windows_subsystem = "windows"]

mod panel;
mod samples;
mod startup;

use tauri::ipc::{InvokeBody, Request};
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

fn raw(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        _ => Err("请传入二进制图片".into()),
    }
}

fn alert(text: &str) {
    let message: Vec<_> = text.encode_utf16().chain([0]).collect();
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            windows_sys::core::w!("Portau Lens"),
            MB_ICONERROR | MB_OK,
        );
    }
}

fn data_dir(app: &tauri::AppHandle) -> tauri::Result<std::path::PathBuf> {
    use tauri::Manager;
    if let Some(path) = std::env::var_os("PORTAU_DATA_DIR") {
        let dir = std::path::PathBuf::from(path);
        if dir.is_absolute() {
            return Ok(dir);
        }
    }
    app.path().app_local_data_dir()
}

// Verify the unpacked application and its offline worker before publishing a ZIP.
// This path does not create a window, access the screen or change a user profile.
fn check_bundle(context: &tauri::Context<tauri::Wry>) -> Result<(), String> {
    for path in [
        "index.html",
        "app.js",
        "capture.js",
        "cnn.js",
        "table.css",
        "card-face.js",
        "cnn-worker.js",
        "cnn-data.js",
    ] {
        if context.assets().get(&path.into()).is_none() {
            return Err(format!("Missing embedded asset: {path}"));
        }
    }
    Ok(())
}

fn main() {
    let context = tauri::generate_context!();
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--self-test")) {
        if let Err(err) = check_bundle(&context) {
            eprintln!("{err}");
            std::process::exit(1);
        }
        return;
    }
    let Ok(version) = tauri::webview_version() else {
        alert("未检测到 Microsoft Edge WebView2 运行时。请从微软官网下载并安装 Evergreen x64 后重新启动。\nhttps://developer.microsoft.com/microsoft-edge/webview2/");
        std::process::exit(1);
    };
    let recovery = std::env::args_os().any(|arg| arg == "--recovery");
    let result = tauri::Builder::default()
        .manage(std::sync::Mutex::new(panel::Panel::default()))
        .invoke_handler(tauri::generate_handler![
            panel::compact,
            panel::float_opacity,
            panel::pin,
            samples::save_live_label,
            samples::save_sample
        ])
        .setup(move |app| {
            if let Err(err) = startup::launch(app, &version, recovery) {
                alert(&err);
                app.handle().exit(1);
            }
            Ok(())
        })
        .run(context);
    if let Err(err) = result {
        alert(&format!("启动失败：{err}"));
        std::process::exit(1);
    }
}
