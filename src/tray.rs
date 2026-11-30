use tray_icon::menu::{Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, TrayIcon, TrayIconBuilder};

pub enum TrayAction {
    Show,
    StopGame,
    Quit,
}

pub struct TrayController {
    _tray: TrayIcon,
    show_id: MenuId,
    stop_id: MenuId,
    quit_id: MenuId,
}

impl TrayController {
    pub fn create(has_running_game: bool) -> Result<Self, String> {
        let png_bytes = include_bytes!("../assets/icon.png");
        let img = image::load_from_memory(png_bytes)
            .map_err(|e| e.to_string())?
            .resize(32, 32, image::imageops::FilterType::Nearest)
            .to_rgba8();
        let (w, h) = img.dimensions();
        let icon = Icon::from_rgba(img.into_raw(), w, h).map_err(|e| e.to_string())?;

        let show_item = MenuItem::new("Show GLaunch", true, None);
        let stop_item = MenuItem::new("Stop Game", has_running_game, None);
        let quit_item = MenuItem::new("Quit GLaunch", true, None);

        let show_id = show_item.id().clone();
        let stop_id = stop_item.id().clone();
        let quit_id = quit_item.id().clone();

        let menu = Menu::new();
        let _ = menu.append_items(&[
            &show_item,
            &stop_item,
            &PredefinedMenuItem::separator(),
            &quit_item,
        ]);

        let tray = TrayIconBuilder::new()
            .with_menu(Box::new(menu))
            .with_tooltip("GLaunch — Minecraft Running")
            .with_icon(icon)
            .build()
            .map_err(|e| format!("Tray init error: {e}"))?;

        Ok(Self {
            _tray: tray,
            show_id,
            stop_id,
            quit_id,
        })
    }

    pub fn poll_action(&self) -> Option<TrayAction> {
        if let Ok(event) = MenuEvent::receiver().try_recv() {
            if event.id == self.show_id {
                return Some(TrayAction::Show);
            } else if event.id == self.stop_id {
                return Some(TrayAction::StopGame);
            } else if event.id == self.quit_id {
                return Some(TrayAction::Quit);
            }
        }
        None
    }
}
