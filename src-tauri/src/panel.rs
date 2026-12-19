use std::{mem::size_of, sync::Mutex};
use tauri::{LogicalSize, State, WebviewWindow};
use windows_sys::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};

struct Normal {
    placement: WINDOWPLACEMENT,
    pinned: bool,
    layered: bool,
}

#[derive(Default)]
pub struct Panel {
    normal: Option<Normal>,
    alpha: Option<u8>,
}

fn hwnd(window: &WebviewWindow) -> Result<HWND, String> {
    window.hwnd().map(|h| h.0).map_err(|e| e.to_string())
}

fn topmost(handle: HWND) -> bool {
    unsafe { GetWindowLongW(handle, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST != 0 }
}

// Windows can accept a z-order request on a newly shown inactive window
// without applying it. Retry from a different z-order position without
// taking focus from the game. Report only the actual style.
fn set_pinned(handle: HWND, flag: bool) -> Result<bool, String> {
    if topmost(handle) == flag {
        return Ok(flag);
    }
    let move_to = |after, flags| unsafe {
        SetWindowPos(handle, after, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | flags) != 0
    };
    let target = if flag { HWND_TOPMOST } else { HWND_NOTOPMOST };
    let mut ok = move_to(target, SWP_NOACTIVATE);
    if flag && !topmost(handle) {
        move_to(HWND_BOTTOM, SWP_NOACTIVATE);
        ok = move_to(target, SWP_NOACTIVATE);
    }
    let actual = topmost(handle);
    if flag && !actual {
        move_to(HWND_TOP, SWP_NOACTIVATE);
    }
    if actual == flag {
        Ok(actual)
    } else if !ok {
        Err(std::io::Error::last_os_error().to_string())
    } else {
        Err("窗口层级未生效，请激活窗口后重试".into())
    }
}

fn restore(handle: HWND, normal: &Normal) -> Result<(), String> {
    unsafe {
        let style = GetWindowLongW(handle, GWL_EXSTYLE);
        if style & WS_EX_LAYERED as i32 != 0 {
            if SetLayeredWindowAttributes(handle, 0, 255, LWA_ALPHA) == 0 {
                return Err(std::io::Error::last_os_error().to_string());
            }
            if !normal.layered {
                SetWindowLongW(handle, GWL_EXSTYLE, style & !(WS_EX_LAYERED as i32));
            }
        }
        if SetWindowPlacement(handle, &normal.placement) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    set_pinned(handle, normal.pinned)?;
    Ok(())
}

fn opacity(handle: HWND, alpha: u8) -> Result<(), String> {
    unsafe {
        let style = GetWindowLongW(handle, GWL_EXSTYLE);
        SetWindowLongW(handle, GWL_EXSTYLE, style | WS_EX_LAYERED as i32);
        if SetLayeredWindowAttributes(handle, 0, alpha, LWA_ALPHA) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    Ok(())
}

#[cfg(test)]
#[test]
fn pin_and_opacity_on_inactive_window() {
    use std::ptr::null_mut;
    unsafe {
        let handle = CreateWindowExW(
            0,
            windows_sys::core::w!("STATIC"),
            std::ptr::null(),
            WS_POPUP,
            0,
            0,
            100,
            100,
            null_mut(),
            null_mut(),
            null_mut(),
            std::ptr::null(),
        );
        assert!(!handle.is_null());
        for flag in [true, true, false, false, true, false] {
            assert_eq!(set_pinned(handle, flag).unwrap(), flag);
            assert_eq!(topmost(handle), flag);
        }
        for alpha in [89, 199, 255] {
            opacity(handle, alpha).unwrap();
            let mut actual = 0;
            assert_ne!(
                GetLayeredWindowAttributes(handle, null_mut(), &mut actual, null_mut()),
                0
            );
            assert_eq!(actual, alpha);
        }
        DestroyWindow(handle);
    }
}

#[tauri::command]
pub fn float_opacity(
    window: WebviewWindow,
    state: State<Mutex<Panel>>,
    value: f64,
) -> Result<(), String> {
    let mut panel = state.lock().unwrap();
    let alpha = (value.clamp(0.35, 1.) * 255.).round() as u8;
    if panel.normal.is_some() {
        opacity(hwnd(&window)?, alpha)?;
    }
    panel.alpha = Some(alpha);
    Ok(())
}

#[tauri::command]
pub fn pin(window: WebviewWindow, flag: bool) -> Result<bool, String> {
    set_pinned(hwnd(&window)?, flag)
}

#[tauri::command]
pub fn compact(
    window: WebviewWindow,
    state: State<Mutex<Panel>>,
    flag: bool,
) -> Result<bool, String> {
    let mut panel = state.lock().unwrap();
    let handle = hwnd(&window)?;
    if flag && panel.normal.is_none() {
        let mut placement = WINDOWPLACEMENT::default();
        placement.length = size_of::<WINDOWPLACEMENT>() as u32;
        if unsafe { GetWindowPlacement(handle, &mut placement) } == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let style = unsafe { GetWindowLongW(handle, GWL_EXSTYLE) } as u32;
        let normal = Normal {
            placement,
            pinned: style & WS_EX_TOPMOST != 0,
            layered: style & WS_EX_LAYERED != 0,
        };
        if placement.showCmd == SW_SHOWMAXIMIZED as u32 {
            unsafe {
                ShowWindow(handle, SW_RESTORE);
            }
        }
        let changed = window
            .set_size(LogicalSize::new(470., 245.))
            .map_err(|e| e.to_string())
            .and_then(|_| set_pinned(handle, true))
            .and_then(|_| opacity(handle, panel.alpha.unwrap_or(199)));
        if let Err(error) = changed {
            restore(handle, &normal)?;
            return Err(error);
        }
        panel.normal = Some(normal);
    } else if !flag {
        if let Some(normal) = panel.normal.as_ref() {
            restore(handle, normal)?;
            panel.normal = None;
        }
    }
    Ok(panel.normal.is_some())
}
