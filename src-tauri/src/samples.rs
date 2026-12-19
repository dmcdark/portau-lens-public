use serde_json::Value;
use std::{ffi::OsString, fs, os::windows::ffi::OsStringExt, path::Path, sync::Mutex};
use tauri::{Manager, WebviewWindow};
use windows_sys::Win32::UI::Controls::Dialogs::*;

#[tauri::command]
pub fn save_sample(window: WebviewWindow, data: String) -> Result<Option<String>, String> {
    let mut path = vec![0u16; 32768];
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis();
    let name = format!("Portau-sample-{stamp}.json");
    for (dst, src) in path.iter_mut().zip(name.encode_utf16()) {
        *dst = src;
    }
    let mut dialog = OPENFILENAMEW::default();
    dialog.lStructSize = std::mem::size_of::<OPENFILENAMEW>() as u32;
    dialog.hwndOwner = window.hwnd().map_err(|e| e.to_string())?.0;
    dialog.lpstrFile = path.as_mut_ptr();
    dialog.nMaxFile = path.len() as u32;
    dialog.lpstrFilter = windows_sys::core::w!("标注样本\0*.json\0");
    dialog.lpstrDefExt = windows_sys::core::w!("json");
    dialog.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
    if unsafe { GetSaveFileNameW(&mut dialog) } == 0 {
        let error = unsafe { CommDlgExtendedError() };
        if error == 0 {
            return Ok(None);
        }
        return Err(format!("保存窗口打开失败：{error}"));
    }
    let end = path.iter().position(|&n| n == 0).unwrap_or(path.len());
    let target = OsString::from_wide(&path[..end]);
    fs::write(&target, data).map_err(|e| e.to_string())?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

fn write_file(path: &Path, data: &[u8]) -> std::io::Result<()> {
    use std::{io::Write, time::Duration};
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp = path.with_added_extension(format!("{}-{stamp}.tmp", std::process::id()));
    let mut file = fs::File::create_new(&tmp)?;
    let result = file.write_all(data);
    drop(file);
    let result = result.and_then(|_| {
        // Windows readers can temporarily deny replacement of an open label.
        // Keep the previous file intact until the atomic rename succeeds.
        for delay in [15, 35, 75, 150, 300] {
            match fs::rename(&tmp, path) {
                Err(err) if matches!(err.raw_os_error(), Some(5 | 32 | 33)) => {
                    std::thread::sleep(Duration::from_millis(delay));
                }
                result => return result,
            }
        }
        fs::rename(&tmp, path)
    });
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn valid_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}

pub fn store(root: &Path, bytes: &[u8]) -> Result<String, String> {
    static SAVE: Mutex<()> = Mutex::new(());
    let split = bytes
        .iter()
        .position(|&c| c == b'\n')
        .ok_or("缺少样本信息")?;
    let mut header: Value = serde_json::from_slice(&bytes[..split]).map_err(|e| e.to_string())?;
    let png = &bytes[split + 1..];
    let id = header["id"]
        .as_str()
        .filter(|id| valid_id(id))
        .ok_or("样本标识无效")?
        .to_owned();
    let meta = &mut header["metadata"];
    let dir = root.join(match meta["schema"].as_str() {
        Some("portau-turn-frame-v1") => "dealer-turns",
        Some("portau-live-label-v1") => "live-samples",
        _ => return Err("样本类型无效".into()),
    });
    let _lock = SAVE.lock().unwrap();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let image = format!("{id}.png");
    let path = dir.join(&image);
    if !png.is_empty() {
        if !png.starts_with(b"\x89PNG\r\n\x1a\n") {
            return Err("样本图片无效".into());
        }
        write_file(&path, png).map_err(|e| e.to_string())?;
    } else if !path.is_file() {
        return Err("找不到样本原图".into());
    }
    meta["image"] = Value::String(image);
    write_file(&dir.join(format!("{id}.json")), meta.to_string().as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn save_live_label(
    window: WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let root = crate::data_dir(window.app_handle()).map_err(|e| e.to_string())?;
    let data = crate::raw(&request)?;
    tauri::async_runtime::spawn_blocking(move || store(&root, &data))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
#[test]
fn relabel_during_a_read() {
    use std::{os::windows::fs::OpenOptionsExt, time::Duration};
    let root = std::env::temp_dir().join(format!("portau-lock-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let target = root.join("label.json");
    fs::write(&target, b"original").unwrap();
    let read = || {
        fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&target)
            .unwrap()
    };
    let lock = read();
    let reader = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(60));
        drop(lock);
    });
    write_file(&target, b"updated").unwrap();
    reader.join().unwrap();
    let lock = read();
    assert!(write_file(&target, b"blocked").is_err());
    drop(lock);
    assert_eq!(fs::read(&target).unwrap(), b"updated");
    assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    fs::remove_file(target).unwrap();
    fs::remove_dir(root).unwrap();
}
