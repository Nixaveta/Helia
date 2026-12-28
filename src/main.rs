#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;
use tauri::webview::NewWindowResponse;
use tauri::{webview::WebviewBuilder, LogicalPosition, LogicalSize, Manager, Webview, WebviewUrl};
use uuid::Uuid;
mod update;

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
        .background_color(tauri::webview::Color(22, 22, 25, 255))
        .data_directory(directory)
        .on_navigation(|url| url.scheme() == "https")
        .on_new_window(|url, _| {
            // WebView2 opens an allowed popup in the originating profile.
            let host = url.domain().unwrap_or_default();
            let account_site = ["meta.com", "facebook.com"]
                .iter()
                .any(|domain| host == *domain || host.ends_with(&format!(".{domain}")));
            if url.scheme() == "https" && account_site {
                NewWindowResponse::Allow
            } else {
                NewWindowResponse::Deny
            }
        });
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
async fn resize_muse(
    webview: Webview,
    left: f64,
    top: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    require_shell(&webview)?;
    for child in webview.window().webviews() {
        if child.label().starts_with("muse-") {
            child
                .set_bounds(tauri::Rect {
                    position: LogicalPosition::new(left, top).into(),
                    size: LogicalSize::new(width.max(1.), height.max(1.)).into(),
                })
                .map_err(message)?;
        }
    }
    Ok(())
}

async fn evaluate(child: &Webview, script: String) -> Result<serde_json::Value, String> {
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    child
        .eval_with_callback(script, move |value| {
            let _ = tx.try_send(value);
        })
        .map_err(message)?;
    let response = tokio::time::timeout(Duration::from_secs(2), rx.recv())
        .await
        .ok()
        .flatten()
        .ok_or("Muse is not responding")?;
    serde_json::from_str(&response).map_err(|e| e.to_string())
}

#[tauri::command]
async fn usage(
    webview: Webview,
    id: String,
    panel_only: bool,
) -> Result<serde_json::Value, String> {
    require_shell(&webview)?;
    let label = format!("muse-{}", profile_id(&id)?);
    let child = webview.get_webview(&label).ok_or("Profile closed")?;
    if panel_only {
        return evaluate(&child, include_str!("panel.js").into()).await;
    }
    // WebView2 returns immediately for Promises. Poll only this request's scalar result.
    let key = format!("__helia_{}", Uuid::new_v4().simple());
    let script = include_str!("usage.js").replace("__HELIA_RESULT__", &key);
    let mut value = evaluate(&child, script).await?;
    for _ in 0..48 {
        if value != "pending" {
            break;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
        value = evaluate(&child, format!("window.{key} ?? null")).await?;
    }
    if value == "unlimited" || value.as_u64().is_some_and(|n| n <= 100) {
        Ok(value)
    } else {
        Ok(serde_json::Value::Null)
    }
}

#[tauri::command]
fn app_version(webview: Webview) -> Result<&'static str, String> {
    require_shell(&webview)?;
    Ok(env!("CARGO_PKG_VERSION"))
}

#[tauri::command]
async fn check_updates(
    webview: Webview,
    pending: tauri::State<'_, tokio::sync::Mutex<Option<String>>>,
) -> Result<Option<String>, String> {
    require_shell(&webview)?;
    if !cfg!(all(windows, target_arch = "x86_64", not(debug_assertions))) {
        return Err("Updates require a Windows x64 release build.".into());
    }
    let mut ready = pending.lock().await;
    if ready.is_none() {
        *ready = update::check()
            .await
            .map_err(|error| {
                if error.is::<reqwest::Error>() {
                    "Could not reach GitHub Releases. Try again later."
                } else if error.is::<std::io::Error>() {
                    "Could not install the update. Check folder permissions and free space."
                } else {
                    "Update failed. Check the release on GitHub."
                }
            })?
            .map(|version| version.to_string());
    }
    Ok(ready.clone())
}

fn main() {
    tauri::Builder::default()
        .on_page_load(|view, payload| {
            if view.label() == "main" && payload.event() == tauri::webview::PageLoadEvent::Finished
            {
                view.window().show().expect("Unable to show Helia");
            }
        })
        .manage(tokio::sync::Mutex::new(None::<String>))
        .invoke_handler(tauri::generate_handler![
            open_profile,
            resize_muse,
            usage,
            app_version,
            check_updates
        ])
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
