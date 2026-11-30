#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod auth;
mod config;
mod crash;
mod java;
mod minecraft;
mod models;
mod modrinth;
mod nbt;
mod skin;
mod tray;
mod ui;
mod updater;
mod util;

use eframe::egui;

fn load_app_icon() -> Option<egui::IconData> {
    let bytes = include_bytes!("../assets/icon.png");
    let img = image::load_from_memory(bytes).ok()?.to_rgba8();
    let (w, h) = img.dimensions();
    Some(egui::IconData {
        rgba: img.into_raw(),
        width: w,
        height: h,
    })
}

fn main() -> eframe::Result<()> {
    let mut viewport = egui::ViewportBuilder::default()
        .with_title("GLaunch — Pure Rust")
        .with_inner_size([1040.0, 670.0])
        .with_min_inner_size([860.0, 560.0])
        .with_decorations(false)
        .with_resizable(true);

    if let Some(icon) = load_app_icon() {
        viewport = viewport.with_icon(std::sync::Arc::new(icon));
    }

    let options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    let args: Vec<String> = std::env::args().collect();
    let smoke_dir = args
        .windows(2)
        .find(|w| w[0] == "--smoke-dir")
        .map(|w| std::path::PathBuf::from(&w[1]));

    eframe::run_native(
        "GLaunch",
        options,
        Box::new(move |cc| Ok(Box::new(app::GLaunchApp::new(cc, smoke_dir)))),
    )
}
