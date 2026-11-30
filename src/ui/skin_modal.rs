use crate::app::GLaunchApp;
use crate::ui::theme::{accent_fg, hairline_stroke, inset_fill, BG_CARD_SOLID, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::ui::widgets::{draw_3d_skin_viewer, draw_player_head_from_skin};
use egui::{Color32, Vec2};

pub fn draw_skin_modal(ctx: &egui::Context, app: &mut GLaunchApp, accent: Color32) {
    let Some(account_id) = app.skin_modal_account_id.clone() else {
        return;
    };
    let Some(account) = app.config_store.data.accounts.iter().find(|a| a.id == account_id).cloned() else {
        app.skin_modal_account_id = None;
        return;
    };

    let skin_key = format!("modal_skin:{}", account.id);
    if !account.skin_url.is_empty() && !app.tex_cache.has_key(&skin_key) {
        app.spawn_fetch_skin_texture(&skin_key, &account.skin_url);
    }

    let cape_url = app
        .skin_profile
        .as_ref()
        .and_then(|p| p.capes.iter().find(|c| c.state.as_deref() == Some("ACTIVE")).and_then(|c| c.url.clone()))
        .unwrap_or_default();
    let cape_key = format!("modal_cape:{cape_url}");
    if !cape_url.is_empty() && !app.tex_cache.has_key(&cape_key) {
        app.spawn_fetch_skin_texture(&cape_key, &cape_url);
    }

    let mut open = true;
    egui::Window::new(format!("Skin & Capes Studio — {}", account.name))
        .open(&mut open)
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, Vec2::ZERO)
        .default_width(660.0)
        .frame(
            egui::Frame::window(&ctx.style())
                .fill(BG_CARD_SOLID)
                .stroke(hairline_stroke()),
        )
        .show(ctx, |ui| {
            ui.horizontal_top(|ui| {
                // Left: Pure Rust interactive 3D drag-to-rotate skin & cape viewer
                ui.vertical(|ui| {
                    let skin_rgba = app.tex_cache.get_rgba(&skin_key);
                    let cape_rgba = if cape_url.is_empty() { None } else { app.tex_cache.get_rgba(&cape_key) };
                    draw_3d_skin_viewer(ui, skin_rgba, cape_rgba, &app.skin_variant, &mut app.skin_rot_x, &mut app.skin_rot_y);
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        if ui.small_button("Front").clicked() {
                            app.skin_rot_x = -10.0;
                            app.skin_rot_y = -20.0;
                        }
                        if ui.small_button("Back (Cape)").clicked() {
                            app.skin_rot_x = -10.0;
                            app.skin_rot_y = 160.0;
                        }
                    });
                });

                ui.add_space(16.0);

                // Right: Controls, Capes & Saved Skins Locker
                ui.vertical(|ui| {
                    ui.set_min_width(390.0);

                    if !app.skin_msg.is_empty() {
                        ui.label(egui::RichText::new(&app.skin_msg).size(11.5).color(accent));
                        ui.add_space(4.0);
                    }

                    ui.label(egui::RichText::new("MODEL VARIANT").monospace().size(9.5).color(TEXT_MUTED));
                    ui.horizontal(|ui| {
                        for (id, lbl) in [("classic", "Classic (4px)"), ("slim", "Slim (3px)")] {
                            let act = app.skin_variant == id;
                            let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                            let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                            if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.5).color(fg)).fill(fill)).clicked() {
                                app.skin_variant = id.into();
                            }
                        }
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        let is_msa = account.kind == "msa";
                        let fg = accent_fg(app.config_store.appearance.rgb);
                        if ui
                            .add_enabled(is_msa && !app.skin_busy, egui::Button::new(egui::RichText::new("Upload Skin PNG...").color(fg)).fill(accent))
                            .clicked()
                        {
                            if let Some(p) = rfd::FileDialog::new()
                                .set_title("Select Minecraft Skin PNG (64x64)")
                                .add_filter("PNG Image", &["png"])
                                .pick_file()
                            {
                                app.upload_skin_file(&account.id, &p);
                            }
                        }
                        if ui.add_enabled(is_msa && !app.skin_loading, egui::Button::new("Refresh Profile")).clicked() {
                            app.fetch_skin_profile(&account.id);
                        }
                    });
                    if account.kind != "msa" {
                        ui.label(egui::RichText::new("Microsoft Xbox account required for live Mojang skin/cape upload.").size(10.5).color(TEXT_MUTED));
                    }

                    // Capes
                    if let Some(prof) = app.skin_profile.clone() {
                        if !prof.capes.is_empty() {
                            ui.add_space(10.0);
                            ui.label(egui::RichText::new("CAPES").monospace().size(9.5).color(TEXT_MUTED));
                            ui.horizontal_wrapped(|ui| {
                                let none_active = prof.capes.iter().all(|c| c.state.as_deref() != Some("ACTIVE"));
                                let none_fg = if none_active { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                                let none_fill = if none_active { accent } else { inset_fill(&app.config_store.appearance) };
                                if ui.add(egui::Button::new(egui::RichText::new("No Cape").size(11.5).color(none_fg)).fill(none_fill)).clicked() {
                                    app.set_active_cape(&account.id, None);
                                }
                                for cape in &prof.capes {
                                    let active = cape.state.as_deref() == Some("ACTIVE");
                                    let alias = cape.alias.as_deref().unwrap_or("Cape");
                                    let fg = if active { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                                    let fill = if active { accent } else { inset_fill(&app.config_store.appearance) };
                                    if ui.add(egui::Button::new(egui::RichText::new(alias).size(11.5).color(fg)).fill(fill)).clicked() {
                                        app.set_active_cape(&account.id, cape.id.as_deref());
                                    }
                                }
                            });
                        }
                    }

                    ui.add_space(10.0);
                    ui.separator();
                    ui.add_space(8.0);

                    ui.label(egui::RichText::new("SAVED SKINS LOCKER").monospace().size(9.5).color(TEXT_MUTED));
                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut app.skin_locker_name).desired_width(190.0).hint_text("Preset name..."));
                        if ui.button("+ Save PNG to Locker").clicked() {
                            if let Some(p) = rfd::FileDialog::new()
                                .set_title("Save Skin PNG to Locker")
                                .add_filter("PNG Image", &["png"])
                                .pick_file()
                            {
                                app.save_skin_to_locker(&p);
                            }
                        }
                    });
                    ui.add_space(6.0);

                    egui::ScrollArea::vertical().max_height(130.0).show(ui, |ui| {
                        let saved = app.config_store.data.saved_skins.clone();
                        if saved.is_empty() {
                            ui.label(egui::RichText::new("No saved skin presets yet.").size(11.0).color(TEXT_MUTED));
                        } else {
                            for entry in saved {
                                let k = format!("locker:{}", entry.id);
                                if !app.tex_cache.has_key(&k) {
                                    if let Some(bytes) = crate::util::decode_base64_data_url(&entry.data_url) {
                                        app.tex_cache.insert_bytes(ui.ctx(), &k, &bytes);
                                    }
                                }
                                ui.horizontal(|ui| {
                                    let (hr, _) = ui.allocate_exact_size(Vec2::splat(22.0), egui::Sense::hover());
                                    draw_player_head_from_skin(ui.painter(), hr, app.tex_cache.get_rgba(&k), accent);
                                    ui.label(egui::RichText::new(format!("{} ({})", entry.name, entry.variant)).size(11.5).color(TEXT_PRIMARY));
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        if ui.small_button("Delete").clicked() {
                                            app.delete_saved_skin(&entry.id);
                                        }
                                        if account.kind == "msa" && ui.small_button("Apply").clicked() {
                                            app.upload_saved_skin(&account.id, &entry.id);
                                        }
                                    });
                                });
                            }
                        }
                    });
                });
            });
        });

    if !open {
        app.skin_modal_account_id = None;
    }
}
