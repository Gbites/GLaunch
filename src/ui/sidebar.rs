use crate::app::{GLaunchApp, NavTab};
use crate::models::Account;
use crate::ui::theme::{accent_fg, hairline_stroke, inset_fill, panel_fill, BG_CARD_SOLID, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::ui::widgets::draw_player_head_from_skin;
use egui::{Color32, CornerRadius, Sense, Stroke, Ui, Vec2};

pub fn draw_sidebar(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let ap = &app.config_store.appearance;
    let width = 204.0;
    let avail = ui.available_rect_before_wrap();
    let sidebar_rect = egui::Rect::from_min_size(avail.min, Vec2::new(width, avail.height()));
    ui.painter().rect_filled(sidebar_rect, 0.0, panel_fill(ap));
    ui.painter().line_segment(
        [egui::Pos2::new(sidebar_rect.max.x, sidebar_rect.min.y), egui::Pos2::new(sidebar_rect.max.x, sidebar_rect.max.y)],
        hairline_stroke(),
    );

    ui.allocate_ui_with_layout(
        Vec2::new(width, avail.height()),
        egui::Layout::top_down(egui::Align::Min),
        |ui| {
            ui.set_min_width(width);
            ui.set_max_width(width);
            egui::Frame::NONE.inner_margin(egui::Margin::symmetric(12, 14)).show(ui, |ui| {
                ui.label(egui::RichText::new("WORKSPACE").monospace().size(10.0).color(TEXT_MUTED));
                ui.add_space(6.0);

                for (tab, label) in [
                    (NavTab::Play, "Play"),
                    (NavTab::Versions, "Versions"),
                    (NavTab::Mods, "Mods"),
                    (NavTab::Customize, "Customize"),
                    (NavTab::Settings, "Settings"),
                ] {
                    let active = app.active_tab == tab;
                    let (row_rect, resp) = ui.allocate_exact_size(Vec2::new(width - 24.0, 34.0), Sense::click());
                    let bg = if active {
                        Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 32)
                    } else if resp.hovered() {
                        Color32::from_rgba_unmultiplied(255, 255, 255, 10)
                    } else {
                        Color32::TRANSPARENT
                    };
                    let stroke = if active {
                        Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 90))
                    } else {
                        Stroke::NONE
                    };
                    ui.painter().rect_filled(row_rect, 5.0, bg);
                    if active {
                        ui.painter().rect_stroke(row_rect, 5.0, stroke, egui::StrokeKind::Inside);
                        let bar = egui::Rect::from_min_size(
                            egui::Pos2::new(row_rect.min.x + 2.0, row_rect.min.y + 7.0),
                            Vec2::new(3.0, row_rect.height() - 14.0),
                        );
                        ui.painter().rect_filled(bar, 1.5, accent);
                    }
                    let txt_col = if active { TEXT_PRIMARY } else if resp.hovered() { TEXT_PRIMARY } else { TEXT_SUB };
                    ui.painter().text(
                        egui::Pos2::new(row_rect.min.x + 14.0, row_rect.center().y),
                        egui::Align2::LEFT_CENTER,
                        label,
                        egui::FontId::proportional(13.0),
                        txt_col,
                    );
                    if resp.clicked() {
                        app.switch_tab(tab);
                    }
                    ui.add_space(2.0);
                }

                // Spacer pushes account card cleanly to bottom
                let rem = (ui.available_height() - 78.0).max(8.0);
                ui.add_space(rem);
                ui.separator();
                ui.add_space(8.0);

                // Active account card
                let active_acc = app.active_account().cloned().unwrap_or_else(|| Account::offline("Player"));
                let skin_key = format!("acc_skin:{}", active_acc.id);
                if !active_acc.skin_url.is_empty() && !app.tex_cache.has_key(&skin_key) {
                    app.spawn_fetch_skin_texture(&skin_key, &active_acc.skin_url);
                }
                let skin_rgba = app.tex_cache.get_rgba(&skin_key);

                let card_w = width - 24.0;
                let mut toggle_acc_menu = false;
                let mut trigger_skin_modal = false;
                egui::Frame::NONE
                    .fill(inset_fill(&app.config_store.appearance))
                    .stroke(hairline_stroke())
                    .corner_radius(CornerRadius::same(5))
                    .inner_margin(8.0)
                    .show(ui, |ui| {
                        ui.set_min_width(card_w - 16.0);
                        ui.horizontal(|ui| {
                            let (head_rect, _) = ui.allocate_exact_size(Vec2::splat(28.0), Sense::hover());
                            draw_player_head_from_skin(ui.painter(), head_rect, skin_rgba, accent);

                            ui.vertical(|ui| {
                                ui.label(egui::RichText::new(&active_acc.name).strong().size(12.5).color(TEXT_PRIMARY));
                                let badge = if active_acc.kind == "msa" { "XBOX LIVE" } else { "OFFLINE" };
                                ui.label(egui::RichText::new(badge).monospace().size(9.5).color(if active_acc.kind == "msa" { accent } else { TEXT_MUTED }));
                            });
                        });
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if ui.small_button("Accounts").clicked() {
                                toggle_acc_menu = true;
                            }
                            if ui.small_button("Skins").clicked() {
                                trigger_skin_modal = true;
                            }
                        });
                    });
                if toggle_acc_menu {
                    app.account_menu_open = !app.account_menu_open;
                }
                if trigger_skin_modal {
                    app.open_skin_modal(&active_acc.id);
                }
            });
        },
    );

    if app.account_menu_open {
        let mut open = app.account_menu_open;
        egui::Window::new("Accounts")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::LEFT_BOTTOM, Vec2::new(212.0, -14.0))
            .fixed_size(Vec2::new(300.0, 260.0))
            .frame(
                egui::Frame::window(&ui.ctx().style())
                    .fill(BG_CARD_SOLID)
                    .stroke(hairline_stroke()),
            )
            .show(ui.ctx(), |ui| {
                ui.horizontal(|ui| {
                    let fg = accent_fg(app.config_store.appearance.rgb);
                    if ui
                        .add(egui::Button::new(egui::RichText::new("Sign in with Microsoft").color(fg).strong()).fill(accent))
                        .clicked()
                    {
                        app.start_microsoft_login_dialog();
                        app.account_menu_open = false;
                    }
                });

                ui.add_space(8.0);
                ui.label(egui::RichText::new("ADD OFFLINE ACCOUNT").monospace().size(9.5).color(TEXT_MUTED));
                ui.horizontal(|ui| {
                    ui.add(egui::TextEdit::singleline(&mut app.offline_input).desired_width(185.0).hint_text("Username..."));
                    if ui.button("Add").clicked() && !app.offline_input.trim().is_empty() {
                        let name = app.offline_input.clone();
                        app.offline_input.clear();
                        app.add_offline_account(&name);
                    }
                });

                ui.add_space(8.0);
                ui.separator();
                ui.add_space(6.0);

                egui::ScrollArea::vertical().max_height(150.0).show(ui, |ui| {
                    let accounts = app.config_store.data.accounts.clone();
                    let active_id = app.config_store.data.active_account_id.clone();
                    for acc in accounts {
                        let is_cur = acc.id == active_id;
                        ui.horizontal(|ui| {
                            if ui
                                .selectable_label(is_cur, format!("{} ({})", acc.name, if acc.kind == "msa" { "MSA" } else { "Offline" }))
                                .clicked()
                            {
                                app.switch_account(&acc.id);
                            }
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if app.config_store.data.accounts.len() > 1 && ui.small_button("x").clicked() {
                                    app.remove_account(&acc.id);
                                }
                                if ui.small_button("Skin").clicked() {
                                    app.open_skin_modal(&acc.id);
                                    app.account_menu_open = false;
                                }
                            });
                        });
                    }
                });
            });
        app.account_menu_open = open;
    }

    // Pure Rust Microsoft OAuth Dialog (System Browser + Auto Clipboard Detect)
    if app.ms_auth_open {
        let mut open = app.ms_auth_open;
        let mut trigger_url: Option<String> = None;

        // Auto-watch clipboard for the login.live.com/oauth20_desktop.srf?code= redirect URL
        if !app.ms_auth_loading {
            if let Ok(mut cb) = arboard::Clipboard::new() {
                if let Ok(txt) = cb.get_text() {
                    if txt != app.ms_auth_clipboard_seen && txt.contains("login.live.com/oauth20_desktop.srf") && txt.contains("code=") {
                        app.ms_auth_clipboard_seen = txt.clone();
                        app.ms_auth_url_input = txt.clone();
                        trigger_url = Some(txt);
                    }
                }
            }
        }

        egui::Window::new("Sign in with Microsoft")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, Vec2::ZERO)
            .default_width(430.0)
            .show(ui.ctx(), |ui| {
                ui.label("1. Complete Microsoft login in the browser window that opened.");
                ui.label("2. When redirected to the blank white page, click the browser address bar (Ctrl+L) and copy the URL (Ctrl+C). GLaunch auto-detects it from your clipboard!");
                ui.add_space(6.0);
                if ui.button("Re-open Microsoft Login Page").clicked() {
                    let _ = open::that(crate::auth::microsoft_authorize_url());
                }
                ui.add_space(8.0);
                ui.label(egui::RichText::new("Redirect URL or ?code=:").monospace().size(10.5).color(TEXT_MUTED));
                ui.add(
                    egui::TextEdit::singleline(&mut app.ms_auth_url_input)
                        .desired_width(f32::INFINITY)
                        .hint_text("https://login.live.com/oauth20_desktop.srf?code=..."),
                );
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    let fg = accent_fg(app.config_store.appearance.rgb);
                    let btn = egui::Button::new(
                        egui::RichText::new(if app.ms_auth_loading { "Signing in..." } else { "Complete Sign-In" }).color(fg),
                    )
                    .fill(accent);
                    if ui.add_enabled(!app.ms_auth_loading && !app.ms_auth_url_input.trim().is_empty(), btn).clicked() {
                        trigger_url = Some(app.ms_auth_url_input.clone());
                    }
                    if ui.button("Cancel").clicked() {
                        app.ms_auth_open = false;
                        app.ms_auth_loading = false;
                    }
                });
            });

        if !open {
            app.ms_auth_open = false;
        }
        if let Some(u) = trigger_url {
            app.complete_microsoft_login(&u);
        }
    }
}
