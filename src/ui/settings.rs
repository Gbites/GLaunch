use crate::app::{GLaunchApp, NavTab};
use crate::models::APP_VERSION;
use crate::ui::theme::{accent_fg, card_fill, corner_radius, hairline_stroke, inset_fill, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use egui::{Color32, CornerRadius, Ui};
use std::path::PathBuf;

const MOJANG_RUNTIMES: &[(u32, &str, &str)] = &[
    (8, "jre-legacy", "Java 8 (1.8.9 / Forge)"),
    (17, "java-runtime-gamma", "Java 17 (1.18 - 1.20.4)"),
    (21, "java-runtime-delta", "Java 21 (1.20.5 - 1.21.x)"),
    (25, "java-runtime-epsilon", "Java 25 (26.x)"),
];

pub fn draw_settings_view(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let mut save_cfg = false;

    egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
        egui::Frame::NONE
            .inner_margin(egui::Margin { left: 26, right: 32, top: 24, bottom: 28 })
            .show(ui, |ui| {
                ui.set_max_width(ui.available_width().min(720.0));

            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(egui::RichText::new("CONFIGURATION").monospace().size(10.0).color(TEXT_MUTED));
                    ui.label(egui::RichText::new("Settings").strong().size(22.0).color(TEXT_PRIMARY));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.label(egui::RichText::new(format!("GLAUNCH V{APP_VERSION} · PURE RUST · BY GBITES")).monospace().size(10.0).color(TEXT_MUTED));
                });
            });
            ui.add_space(8.0);
            ui.separator();
            ui.add_space(16.0);

            let card_bg = card_fill(&app.config_store.appearance);
            let cr = CornerRadius::same(corner_radius(&app.config_store.appearance) as u8);

            // Customize Studio shortcut card
            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(cr)
                .inner_margin(12.0)
                .show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            ui.label(egui::RichText::new("Backgrounds, Wallpapers & Appearance").strong().size(13.0).color(TEXT_PRIMARY));
                            ui.label(egui::RichText::new("Managed in the dedicated Customize tab in the left navigation bar").size(11.0).color(TEXT_MUTED));
                        });
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.button("Open Customize ->").clicked() {
                                app.switch_tab(NavTab::Customize);
                            }
                        });
                    });
                });

            ui.add_space(16.0);
            ui.label(egui::RichText::new("MEMORY & JVM").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);

            let max_ram = app.system_ram_mb.clamp(4096, 16384);
            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(cr)
                .inner_margin(14.0)
                .show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            ui.label(egui::RichText::new("Allocated Memory").strong().size(13.0).color(TEXT_PRIMARY));
                            ui.label(egui::RichText::new(format!("System detected: {:.1} GB", app.system_ram_mb as f32 / 1024.0)).size(11.0).color(TEXT_MUTED));
                        });
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(egui::RichText::new(format!("{:.1} GB ({} MB)", app.config_store.data.ram_mb as f32 / 1024.0, app.config_store.data.ram_mb)).monospace().size(13.0).color(TEXT_PRIMARY));
                        });
                    });
                    let mut ram = app.config_store.data.ram_mb as i32;
                    if ui.add(egui::Slider::new(&mut ram, 1024..=max_ram as i32).step_by(512.0).show_value(false)).changed() {
                        app.config_store.data.ram_mb = ram as u32;
                        save_cfg = true;
                    }

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("GC Tuning Preset").size(12.5).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (id, lbl) in [("minimal", "Minimal"), ("g1gc", "G1GC")] {
                                let act = app.config_store.data.jvm_preset == id;
                                let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                                let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                                if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                                    app.config_store.data.jvm_preset = id.into();
                                    save_cfg = true;
                                }
                            }
                        });
                    });

                    ui.add_space(8.0);
                    ui.label(egui::RichText::new("Custom JVM Flags").size(12.0).color(TEXT_PRIMARY));
                    if ui
                        .add(
                            egui::TextEdit::singleline(&mut app.config_store.data.custom_jvm_args)
                                .desired_width(f32::INFINITY)
                                .hint_text("-XX:+UnlockExperimentalVMOptions ..."),
                        )
                        .changed()
                    {
                        save_cfg = true;
                    }
                });

            ui.add_space(16.0);
            ui.horizontal(|ui| {
                ui.label(egui::RichText::new("JAVA RUNTIMES").monospace().size(10.0).color(TEXT_MUTED));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("+ Add java.exe").clicked() {
                        if let Some(p) = rfd::FileDialog::new()
                            .set_title("Select java.exe")
                            .add_filter("Executable", &["exe"])
                            .pick_file()
                        {
                            app.pick_custom_java(&p);
                        }
                    }
                    if ui.small_button("Rescan").clicked() {
                        app.rescan_java();
                    }
                });
            });
            ui.add_space(6.0);

            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(cr)
                .inner_margin(12.0)
                .show(ui, |ui| {
                    if app.runtimes.is_empty() {
                        ui.label(egui::RichText::new("No local Java runtimes detected yet.").size(11.5).color(TEXT_MUTED));
                    } else {
                        for rt in &app.runtimes {
                            ui.horizontal(|ui| {
                                ui.label(egui::RichText::new(format!("Java {} ({})", rt.major, rt.arch)).strong().size(12.0).color(TEXT_PRIMARY));
                                ui.label(egui::RichText::new(&rt.vendor).size(11.0).color(TEXT_SUB));
                                ui.add(egui::Label::new(egui::RichText::new(&rt.path).monospace().size(9.5).color(TEXT_MUTED)).truncate());
                            });
                        }
                    }
                    ui.add_space(8.0);
                    ui.separator();
                    ui.add_space(6.0);
                    ui.label(egui::RichText::new("Install Official Mojang Runtime").size(11.5).color(TEXT_SUB));
                    ui.horizontal_wrapped(|ui| {
                        for &(major, comp, label) in MOJANG_RUNTIMES {
                            let has = app.runtimes.iter().any(|r| r.major == major);
                            let busy = !app.installing_java_comp.is_empty();
                            if ui
                                .add_enabled(!busy && !has, egui::Button::new(if has { format!("Installed Java {major}") } else { label.into() }))
                                .clicked()
                            {
                                app.install_java_runtime(comp);
                            }
                        }
                    });
                });

            ui.add_space(16.0);
            ui.label(egui::RichText::new("DIRECTORIES, WINDOW & TRAY").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);

            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(cr)
                .inner_margin(14.0)
                .show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Minecraft Directory:").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.small_button("Open").clicked() {
                                let _ = crate::util::open_folder(&PathBuf::from(&app.config_store.data.minecraft_dir));
                            }
                            if ui.small_button("Change").clicked() {
                                if let Some(dir) = rfd::FileDialog::new()
                                    .set_directory(&app.config_store.data.minecraft_dir)
                                    .pick_folder()
                                {
                                    app.config_store.data.minecraft_dir = dir.to_string_lossy().to_string();
                                    save_cfg = true;
                                    app.rescan_versions_and_java();
                                }
                            }
                        });
                    });
                    ui.add(egui::Label::new(egui::RichText::new(&app.config_store.data.minecraft_dir).monospace().size(10.5).color(TEXT_MUTED)).truncate());

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("On Game Launch:").size(12.0).color(TEXT_PRIMARY));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (id, lbl) in [("keep", "Keep Open"), ("tray", "Tray (Lowest RAM)"), ("hide", "Hide"), ("minimize", "Minimize")] {
                                let act = app.config_store.data.launch_behavior == id;
                                let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                                let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                                if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                                    app.config_store.data.launch_behavior = id.into();
                                    save_cfg = true;
                                }
                            }
                        });
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        if ui.checkbox(&mut app.config_store.data.use_custom_resolution, "Custom Game Window Size").changed() {
                            save_cfg = true;
                        }
                        if app.config_store.data.use_custom_resolution {
                            let mut w = app.config_store.data.custom_width as i32;
                            let mut h = app.config_store.data.custom_height as i32;
                            if ui.add(egui::DragValue::new(&mut w).range(640..=3840).prefix("W: ")).changed() {
                                app.config_store.data.custom_width = w as u32;
                                save_cfg = true;
                            }
                            if ui.add(egui::DragValue::new(&mut h).range(480..=2160).prefix("H: ")).changed() {
                                app.config_store.data.custom_height = h as u32;
                                save_cfg = true;
                            }
                        }
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        if ui.button("Desktop Shortcut").clicked() {
                            app.shortcut_notice = match crate::util::create_windows_shortcut("desktop") {
                                Ok(_) => "Created Desktop shortcut!".into(),
                                Err(e) => e,
                            };
                        }
                        if ui.button("Start Menu Shortcut").clicked() {
                            app.shortcut_notice = match crate::util::create_windows_shortcut("startmenu") {
                                Ok(_) => "Created Start Menu shortcut!".into(),
                                Err(e) => e,
                            };
                        }
                        if !app.shortcut_notice.is_empty() {
                            ui.label(egui::RichText::new(&app.shortcut_notice).size(11.0).color(accent));
                        }
                    });
                });

            ui.add_space(16.0);
            ui.label(egui::RichText::new("LAUNCHER UPDATES & SUPPORT").monospace().size(10.0).color(TEXT_MUTED));
            ui.add_space(6.0);

            egui::Frame::NONE
                .fill(card_bg)
                .stroke(hairline_stroke())
                .corner_radius(cr)
                .inner_margin(14.0)
                .show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            let status_txt = match &app.update_info {
                                Some(u) if u.has_update => format!("Update available: v{} (current v{})", u.latest_version, u.current_version),
                                Some(u) if u.up_to_date => format!("Up to date (v{})", u.current_version),
                                Some(u) if u.error.is_some() => format!("v{} ({})", u.current_version, u.error.as_deref().unwrap_or("")),
                                _ => format!("Installed v{APP_VERSION} · Pure Rust"),
                            };
                            ui.label(egui::RichText::new(status_txt).strong().size(12.5).color(TEXT_PRIMARY));
                            ui.label(egui::RichText::new("Support & feedback: Discord `gbite` · GitHub Gbites/GLaunch").size(11.0).color(TEXT_MUTED));
                        });
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if let Some(upd) = app.update_info.clone() {
                                if upd.has_update {
                                    if let Some(asset) = upd.asset {
                                        let fg = accent_fg(app.config_store.appearance.rgb);
                                        if ui
                                            .add_enabled(!app.installing_update, egui::Button::new(egui::RichText::new("Download & Install").color(fg)).fill(accent))
                                            .clicked()
                                        {
                                            app.install_app_update(asset);
                                        }
                                    }
                                }
                            }
                            if ui.add_enabled(!app.checking_update, egui::Button::new("Check Updates")).clicked() {
                                app.check_app_update();
                            }
                        });
                    });
                });
        });
    });

    if save_cfg {
        let _ = app.config_store.save_config();
    }
}
