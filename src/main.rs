#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;
use tauri::{webview::WebviewBuilder, LogicalPosition, LogicalSize, Manager, Webview, WebviewUrl};
use uuid::Uuid;

fn require_shell(view: &Webview) -> Result<(), String> {
    if view.label() == "main" {
        Ok(())
    } else {
        Err("Only Helia can manage profiles.".into())
    }
}

fn profile_id(id: &str) -> Result<String, String> {
    Uuid::parse_str(id)
        .map(|uuid| uuid.to_string())
        .map_err(|_| "Invalid profile.".into())
}

fn message(error: tauri::Error) -> String {
    error.to_string()
}

#[tauri::command]
async fn open_profile(webview: Webview, id: String, left: f64, top: f64) -> Result<(), String> {
    require_shell(&webview)?;
    let id = profile_id(&id)?;
    let window = webview.window();
    let directory = webview
        .path()
        .app_local_data_dir()
        .map_err(message)?
        .join("profiles")
        .join(&id);
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let size = window
        .inner_size()
        .map_err(message)?
        .to_logical::<f64>(window.scale_factor().map_err(message)?);
    for child in window.webviews() {
        if child.label().starts_with("muse-") {
            child.close().map_err(message)?;
        }
    }
    let url = WebviewUrl::External("https://muse.ai/".parse().unwrap());
    let builder = WebviewBuilder::new(format!("muse-{id}"), url)
        .data_directory(directory)
        .on_navigation(|url| url.scheme() == "https");
    window
        .add_child(
            builder,
            LogicalPosition::new(left, top),
            LogicalSize::new((size.width - left).max(1.), (size.height - top).max(1.)),
        )
        .map_err(message)?;
    Ok(())
}

#[tauri::command]
async fn resize_muse(webview: Webview, width: f64, height: f64) -> Result<(), String> {
    require_shell(&webview)?;
    for child in webview.window().webviews() {
        if child.label().starts_with("muse-") {
            child
                .set_size(LogicalSize::new(width.max(1.), height.max(1.)))
                .map_err(message)?;
        }
    }
    Ok(())
}

#[tauri::command]
async fn usage(webview: Webview, id: String) -> Result<Option<u8>, String> {
    require_shell(&webview)?;
    let label = format!("muse-{}", profile_id(&id)?);
    let Some(child) = webview.get_webview(&label) else {
        return Ok(None);
    };
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    child
        .eval_with_callback(include_str!("usage.js"), move |value| {
            let _ = tx.try_send(value);
        })
        .map_err(message)?;
    let value = tokio::time::timeout(Duration::from_secs(2), rx.recv())
        .await
        .ok()
        .flatten();
    Ok(value.and_then(|s| s.parse().ok()).filter(|n| *n <= 100))
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_profile, resize_muse, usage])
        .run(tauri::generate_context!())
        .expect("Unable to launch Helia");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profiles_have_distinct_canonical_directory_names() {
        let first = Uuid::new_v4();
        let second = Uuid::new_v4();
        assert_eq!(
            profile_id(&first.to_string().to_uppercase()).unwrap(),
            first.to_string()
        );
        assert_ne!(
            profile_id(&first.to_string()),
            profile_id(&second.to_string())
        );
        assert!(profile_id("../main").is_err());
    }
}
