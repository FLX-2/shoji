use tauri::Manager;
#[tauri::command]
fn apps(app: tauri::AppHandle) -> Vec<String> {
    vec!["Notes".into(), "Calendar".into(), format!("data: {}", app.path().app_data_dir().unwrap().display())]
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_, _, _| println!("SECOND INSTANCE")))
        .invoke_handler(tauri::generate_handler![apps])
        .run(tauri::generate_context!())
        .unwrap();
}
