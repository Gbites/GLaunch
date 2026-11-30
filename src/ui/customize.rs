use crate::app::GLaunchApp;
use crate::models::AppearanceSettings;
use crate::ui::theme::{accent_fg, card_fill, corner_radius, hairline_stroke, inset_fill, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::ui::widgets::draw_color_wheel_panel;
use egui::{Color32, CornerRadius, Sense, Stroke, Ui, Vec2};

const BACKDROP_PRESETS: &[(&str, &str, &str, Color32)] = &[
    ("aurora", "Aurora Aura", "Dynamic accent glow mesh", Color32::from_rgb(90, 18, 22)),
    ("voxel", "Voxel Dusk", "Stylized blocky twilight", Color32::from_rgb(38, 19, 42)),
    ("midnight", "Midnight Peak", "Deep alpine night ridge", Color32::from_rgb(16, 28, 48)),
    ("grid", "Tech Grid", "Crisp precision matrix", Color32::from_rgb(18, 20, 26)),
    ("graphite", "Graphite", "Brushed slate gradient", Color32::from_rgb(27, 31, 42)),
    ("oled", "Pure OLED", "Solid #09090B obsidian", Color32::from_rgb(9, 9, 11)),
];

pub fn draw_customize_view(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let mut changed = false;

    egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
        egui::Frame::NONE
            .inner_margin(egui::Margin { left: 26, right: 32, top: 24, bottom: 28 })
            .show(ui, |ui| {
                ui.set_max_width(ui.available_width().min(720.0));

            // Header
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(egui::RichText::new("APPEARANCE STUDIO").monospace().size(10.0).color(TEXT_MUTED));
                    ui.label(egui::RichText::new("Customize").strong().size(22.0).color(TEXT_PRIMARY));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.button("Reset All").clicked() {
                        app.config_store.appearance = AppearanceSettings::default();
                        app.backdrop.invalidate();
                        changed = true;
                    }
                });
            });
            ui.add_space(8.0);
            ui.separator();
            ui.add_space(16.0);

            // Background & Custom Picture Section
            ui.label(egui::RichText::new("BACKGROUND & WALLPAPER").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);

            let ap = &mut app.config_store.appearance;
            let card_bg = card_fill(ap);
            let card_r = CornerRadius::same(corner_radius(ap) as u8);

            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(card_r)
                .inner_margin(14.0)
                .show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            ui.label(egui::RichText::new("Launcher Backdrop").strong().size(13.0).color(TEXT_PRIMARY));
                            ui.label(egui::RichText::new("Pick a built-in low-RAM scene or upload any custom picture").size(11.5).color(TEXT_MUTED));
                        });
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui
                                .add(
                                    egui::Button::new(egui::RichText::new("Put Custom Photo").size(11.5).color(TEXT_PRIMARY))
                                        .fill(inset_fill(ap)),
                                )
                                .clicked()
                            {
                                if let Some(path) = rfd::FileDialog::new()
                                    .set_title("Select Launcher Background Picture")
                                    .add_filter("Images", &["png", "jpg", "jpeg", "webp", "bmp"])
                                    .pick_file()
                                {
                                    match crate::util::cache_wallpaper_image(&path, &app.config_store.user_data_dir) {
                                        Ok(cached) => {
                                            ap.custom_bg_path = cached;
                                            ap.backdrop_preset = "custom".into();
                                            app.backdrop.invalidate();
                                            changed = true;
                                        }
                                        Err(e) => app.error_banner = e,
                                    }
                                }
                            }
                            if !ap.custom_bg_path.is_empty() && ui.small_button("Clear Photo").clicked() {
                                ap.custom_bg_path.clear();
                                ap.backdrop_preset = "aurora".into();
                                app.backdrop.invalidate();
                                changed = true;
                            }
                        });
                    });

                    ui.add_space(10.0);

                    // Presets grid (3 columns)
                    let cols = 3;
                    let card_w = ((ui.available_width() - 20.0) / cols as f32).max(150.0);
                    for chunk in BACKDROP_PRESETS.chunks(cols) {
                        ui.horizontal(|ui| {
                            for &(id, label, desc, preview_col) in chunk {
                                let active = ap.backdrop_preset == id;
                                let (r, resp) = ui.allocate_exact_size(Vec2::new(card_w, 72.0), Sense::click());
                                let fill = if active {
                                    Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 30)
                                } else {
                                    inset_fill(ap)
                                };
                                let stroke = if active { Stroke::new(1.2_f32, accent) } else { hairline_stroke() };
                                ui.painter().rect_filled(r, 5.0, fill);
                                ui.painter().rect_stroke(r, 5.0, stroke, egui::StrokeKind::Inside);

                                let sw = egui::Rect::from_min_size(egui::Pos2::new(r.min.x + 8.0, r.min.y + 8.0), Vec2::new(card_w - 16.0, 22.0));
                                ui.painter().rect_filled(sw, 3.0, preview_col);
                                ui.painter().rect_stroke(sw, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
                                ui.painter().text(egui::Pos2::new(r.min.x + 8.0, r.min.y + 39.0), egui::Align2::LEFT_CENTER, label, egui::FontId::proportional(12.0), TEXT_PRIMARY);
                                ui.painter().text(egui::Pos2::new(r.min.x + 8.0, r.min.y + 56.0), egui::Align2::LEFT_CENTER, desc, egui::FontId::proportional(10.0), TEXT_MUTED);

                                if resp.clicked() {
                                    ap.backdrop_preset = id.to_string();
                                    ap.surface_theme = if matches!(id, "oled" | "graphite" | "grid") {
                                        id.to_string()
                                    } else {
                                        "oled".to_string()
                                    };
                                    changed = true;
                                }
                            }
                        });
                        ui.add_space(6.0);
                    }

                    if !ap.custom_bg_path.is_empty() {
                        let active = ap.backdrop_preset == "custom";
                        if ui
                            .selectable_label(active, format!("My Custom Photo ({})", std::path::Path::new(&ap.custom_bg_path).file_name().and_then(|s| s.to_str()).unwrap_or("wallpaper")))
                            .clicked()
                        {
                            ap.backdrop_preset = "custom".into();
                            changed = true;
                        }
                    }

                    if ap.backdrop_preset != "oled" {
                        ui.add_space(8.0);
                        ui.separator();
                        ui.add_space(8.0);
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new("Darkness Overlay").size(11.5).color(TEXT_SUB));
                            let mut dim = ap.backdrop_dim as i32;
                            if ui.add(egui::Slider::new(&mut dim, 25..=92).suffix("%")).changed() {
                                ap.backdrop_dim = dim as u8;
                                changed = true;
                            }
                            ui.add_space(16.0);
                            ui.label(egui::RichText::new("Backdrop Blur").size(11.5).color(TEXT_SUB));
                            let mut blur = ap.backdrop_blur as i32;
                            if ui.add(egui::Slider::new(&mut blur, 0..=18).suffix("px")).changed() {
                                ap.backdrop_blur = blur as u8;
                                changed = true;
                            }
                        });
                    }
                });

            ui.add_space(16.0);
            ui.label(egui::RichText::new("ACCENT & DYNAMIC RGB").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);
            if draw_color_wheel_panel(
                ui,
                &mut app.config_store.appearance,
                &mut app.theme_code_input,
                &mut app.theme_code_msg,
                accent,
            ) {
                changed = true;
            }

            ui.add_space(16.0);
            ui.label(egui::RichText::new("LAYOUT, GEOMETRY & MOTION").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);

            let ap = &mut app.config_store.appearance;
            egui::Frame::NONE
                .fill(card_fill(ap))
                .stroke(hairline_stroke())
                .corner_radius(CornerRadius::same(corner_radius(ap) as u8))
                .inner_margin(14.0)
                .show(ui, |ui| {
                    ui.label(egui::RichText::new("List Layout & Style").strong().size(13.0).color(TEXT_PRIMARY));
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        for (id, label) in [("compact", "Compact List"), ("card", "Comfort Cards"), ("expanded", "Expanded Row"), ("grid", "Grid Cards")] {
                            let act = ap.list_style == id;
                            let fg = if act { accent_fg(ap.rgb) } else { TEXT_SUB };
                            let fill = if act { accent } else { inset_fill(ap) };
                            if ui.add(egui::Button::new(egui::RichText::new(label).size(11.5).color(fg)).fill(fill)).clicked() {
                                ap.list_style = id.into();
                                changed = true;
                            }
                        }
                    });

                    ui.add_space(10.0);
                    ui.separator();
                    ui.add_space(8.0);

                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("UI Scale").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (val, lbl) in [(1.1f32, "110%"), (1.0f32, "100%"), (0.9f32, "90%")] {
                                let act = (ap.ui_scale - val).abs() < 0.02;
                                let fg = if act { accent_fg(ap.rgb) } else { TEXT_SUB };
                                let fill = if act { accent } else { inset_fill(ap) };
                                if ui.add(egui::Button::new(egui::RichText::new(lbl).monospace().size(11.0).color(fg)).fill(fill)).clicked() {
                                    ap.ui_scale = val;
                                    changed = true;
                                }
                            }
                        });
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Corner Radius").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (id, lbl) in [("soft", "Soft"), ("default", "Balanced"), ("sharp", "Sharp")] {
                                let act = ap.corner_style == id;
                                let fg = if act { accent_fg(ap.rgb) } else { TEXT_SUB };
                                let fill = if act { accent } else { inset_fill(ap) };
                                if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                                    ap.corner_style = id.into();
                                    changed = true;
                                }
                            }
                        });
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Accent Glow").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (id, lbl) in [("vibrant", "Vibrant"), ("subtle", "Subtle"), ("off", "Off")] {
                                let act = ap.accent_glow == id;
                                let fg = if act { accent_fg(ap.rgb) } else { TEXT_SUB };
                                let fill = if act { accent } else { inset_fill(ap) };
                                if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                                    ap.accent_glow = id.into();
                                    changed = true;
                                }
                            }
                        });
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Minimal Motion (Lowest CPU/RAM)").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.checkbox(&mut ap.reduced_motion, "").changed() {
                                changed = true;
                            }
                        });
                    });
                });
        });
    });

    if changed {
        let _ = app.config_store.save_appearance();
    }
}
