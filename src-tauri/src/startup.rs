use std::{fs, path::Path};
use tauri::{App, WebviewUrl, WebviewWindowBuilder};

const BACKGROUND_ARGS: &str = "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

// Catch unwritable profiles before the browser waits for a child process that
// cannot initialize. Never remove lock files, caches, or existing user data.
fn check_profile(profile: &Path) -> std::io::Result<()> {
    let browser = profile.join("EBWebView");
    fs::create_dir_all(&browser)?;
    // Check for path collisions below the writable profile root without creating
    // browser-managed directories or modifying any existing file.
    let mut writable = browser.clone();
    let mut path = browser;
    for part in ["Default", "Local Storage", "leveldb"] {
        path.push(part);
        match fs::metadata(&path) {
            Ok(meta) if meta.is_dir() => writable = path.clone(),
            Ok(_) => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::NotADirectory,
                    format!("需要目录，但存在同名文件：{}", path.display()),
                ))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => break,
            Err(e) => return Err(e),
        }
    }
    let probe = writable.join(format!(
        ".portau-{}-{}.tmp",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    drop(fs::File::create_new(&probe)?);
    fs::remove_file(probe)
}

fn open(app: &App, profile: &Path, recovery: bool, background: bool) -> tauri::Result<()> {
    let title = if recovery {
        "Portau Lens · 恢复模式（日志与设置独立，原数据已保留）"
    } else {
        "Portau Lens"
    };
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .data_directory(profile.to_path_buf())
        .title(title)
        .inner_size(1250., 900.)
        .visible(false)
        .disable_drag_drop_handler()
        .use_https_scheme(true)
        .additional_browser_args(if background { BACKGROUND_ARGS } else { "" })
        .initialization_script(include_str!("bridge.js"))
        .on_navigation(|url| url.scheme() == "https" && url.host_str() == Some("tauri.localhost"))
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny);
    let window = builder.build()?;
    window.show()?;
    Ok(())
}

pub fn launch(app: &App, version: &str, force_recovery: bool) -> Result<(), String> {
    let root = crate::data_dir(app.handle()).map_err(|e| e.to_string())?;
    let mut errors = vec![];
    let mut started = false;
    for recovery in [false, true] {
        if !recovery && force_recovery {
            continue;
        }
        let profile = root.join(if recovery {
            "WebView2-Recovery"
        } else {
            "WebView2"
        });
        if let Err(e) = check_profile(&profile) {
            errors.push(format!("无法写入 {}\\EBWebView\n{e}", profile.display()));
            continue;
        }
        // Retry in the same profile first so transient creation failures do not
        // switch the user to an empty history. Only then isolate the profile.
        let attempts: &[bool] = if recovery { &[false] } else { &[true, false] };
        for &background in attempts {
            match open(app, &profile, recovery, background) {
                Ok(()) => {
                    started = true;
                    break;
                }
                Err(e) => errors.push(format!(
                    "{} ({})\n{e}",
                    profile.display(),
                    if background {
                        "常规启动"
                    } else {
                        "兼容启动"
                    }
                )),
            }
        }
        if started {
            break;
        }
    }
    if errors.is_empty() {
        return Ok(());
    }
    let diagnostic = format!("WebView2 {version}\n{}", errors.join("\n\n"));
    let log = root.join("startup-error.log");
    let logged = fs::write(&log, &diagnostic).is_ok();
    if started {
        return Ok(());
    }
    let detail = if logged {
        format!("{}\n\n详细记录：{}", errors.last().unwrap(), log.display())
    } else {
        diagnostic
    };
    Err(format!("无法启动 Portau Lens。请关闭其他实例后重试，检查以下目录是否可写。若仍然失败，请修复 Microsoft Edge WebView2 Runtime。\n\n{detail}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_probe_preserves_existing_files() {
        let root = std::env::temp_dir().join(format!("portau-probe-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let data = root.join("EBWebView");
        fs::write(&data, b"existing").unwrap();
        assert!(check_profile(&root).is_err());
        assert_eq!(fs::read(&data).unwrap(), b"existing");
        fs::remove_file(&data).unwrap();
        check_profile(&root).unwrap();
        assert_eq!(fs::read_dir(&data).unwrap().count(), 0);
        // The root probe alone succeeds if a browser storage path is a file.
        // Check each level with its parent already present and writable.
        let profile = data.join("Default");
        let local = profile.join("Local Storage");
        let db = local.join("leveldb");
        for path in [&profile, &local, &db] {
            fs::write(path, b"existing").unwrap();
            let err = check_profile(&root).unwrap_err();
            assert_eq!(err.kind(), std::io::ErrorKind::NotADirectory);
            assert_eq!(fs::read(path).unwrap(), b"existing");
            fs::remove_file(path).unwrap();
            fs::create_dir(path).unwrap();
            check_profile(&root).unwrap();
            assert_eq!(fs::read_dir(path).unwrap().count(), 0);
        }
        for path in [&db, &local, &profile] {
            fs::remove_dir(path).unwrap();
        }
        fs::remove_dir(&data).unwrap();
        fs::remove_dir(&root).unwrap();
    }
}
