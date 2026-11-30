use crate::app::{GLaunchApp, VersionSubTab};
use crate::ui::theme::{accent_fg, card_fill, corner_radius, hairline_stroke, inset_fill, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::util::format_playtime;
use egui::{Color32, CornerRadius, Ui};
use std::collections::HashSet;

pub fn draw_versions_view(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let ap = &app.config_store.appearance;
    let card_bg = card_fill(ap);
    let cr = CornerRadius::same(corner_radius(ap) as u8);

    egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
        egui::Frame::NONE
            .inner_margin(egui::Margin { left: 26, right: 32, top: 24, bottom: 28 })
            .show(ui, |ui| {
                let w = ui.available_width().min(760.0);
                ui.set_max_width(w);

                // Header + Subtabs
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(egui::RichText::new("PROFILES & LOADERS").monospace().size(10.0).color(TEXT_MUTED));
                        ui.label(egui::RichText::new("Versions").strong().size(22.0).color(TEXT_PRIMARY));
                    });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("Import .mrpack").clicked() {
                            if let Some(p) = rfd::FileDialog::new().add_filter("Modrinth Modpack", &["mrpack"]).pick_file() {
                                app.import_mrpack_file(&p);
                            }
                        }
                        for (tab, lbl) in [(VersionSubTab::Remote, "Install New"), (VersionSubTab::Installed, "Installed")] {
                            let act = app.ver_sub_tab == tab;
                            let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                            let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                            if ui.add(egui::Button::new(egui::RichText::new(lbl).size(12.0).color(fg)).fill(fill)).clicked() {
                                app.ver_sub_tab = tab;
                                if tab == VersionSubTab::Remote && app.remote_catalog.is_none() && !app.remote_loading {
                                    app.fetch_remote_versions();
                                }
                            }
                        }
                    });
                });

                ui.add_space(8.0);
                ui.separator();
                ui.add_space(10.0);

                // Filter + Search + Layout Switcher
                ui.horizontal_wrapped(|ui| {
                    for (id, lbl) in [("all", "All"), ("modded", "Modded"), ("release", "Releases"), ("snapshot", "Snapshots")] {
                        let act = app.ver_filter == id;
                        let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                        let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                        if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                            app.ver_filter = id.into();
                        }
                    }
                    ui.add(egui::TextEdit::singleline(&mut app.ver_search).desired_width(170.0).hint_text("Search versions..."));
                    let mut changed = false;
                    for (id, lbl) in [("compact", "Compact"), ("card", "Card"), ("expanded", "Expanded"), ("grid", "Grid")] {
                        let act = app.config_store.appearance.list_style == id;
                        let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                        let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                        if ui.add(egui::Button::new(egui::RichText::new(lbl).size(10.5).color(fg)).fill(fill)).clicked() {
                            app.config_store.appearance.list_style = id.into();
                            changed = true;
                        }
                    }
                    if changed {
                        let _ = app.config_store.save_appearance();
                    }
                });

            ui.add_space(12.0);

            if let Some(prog) = &app.progress {
                ui.add(egui::ProgressBar::new(prog.percent as f32 / 100.0).text(&prog.message).fill(accent));
                ui.add_space(10.0);
            }

            let q = app.ver_search.trim().to_lowercase();
            match app.ver_sub_tab {
                VersionSubTab::Installed => {
                    let versions = app.versions.clone();
                    let list: Vec<_> = versions
                        .into_iter()
                        .filter(|v| {
                            if app.ver_filter == "modded" && !matches!(v.kind.as_str(), "fabric" | "quilt" | "optifine" | "forge") {
                                return false;
                            }
                            if app.ver_filter == "release" && v.kind != "release" {
                                return false;
                            }
                            if app.ver_filter == "snapshot" && v.kind != "snapshot" {
                                return false;
                            }
                            if !q.is_empty() {
                                return v.name.to_lowercase().contains(&q)
                                    || v.mc_version.to_lowercase().contains(&q)
                                    || v.loader.to_lowercase().contains(&q);
                            }
                            true
                        })
                        .collect();

                    if list.is_empty() {
                        ui.label(egui::RichText::new("No installed versions match filters.").size(12.0).color(TEXT_MUTED));
                    } else {
                        for v in list {
                            let is_pinned = app.config_store.data.pinned_versions.contains(&v.id);
                            let pad = if app.config_store.appearance.list_style == "expanded" { 14.0 } else { 9.0 };
                            egui::Frame::NONE
                                .fill(card_bg)
                                .stroke(hairline_stroke())
                                .corner_radius(cr)
                                .inner_margin(pad)
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.vertical(|ui| {
                                            ui.set_max_width((w - 285.0).max(160.0));
                                            ui.horizontal(|ui| {
                                                ui.add(egui::Label::new(egui::RichText::new(&v.name).strong().size(13.0).color(TEXT_PRIMARY)).truncate());
                                                ui.label(egui::RichText::new(v.loader.to_uppercase()).monospace().size(10.0).color(accent));
                                            });
                                            ui.add(
                                                egui::Label::new(
                                                    egui::RichText::new(format!("MC {} · Java {} · Playtime {}", v.mc_version, v.required_java, format_playtime(v.playtime_sec)))
                                                        .monospace()
                                                        .size(10.0)
                                                        .color(TEXT_MUTED),
                                                )
                                                .truncate(),
                                            );
                                        });

                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            if app.ver_confirm_del == v.id {
                                                if ui.small_button("Cancel").clicked() {
                                                    app.ver_confirm_del.clear();
                                                }
                                                if ui.add(egui::Button::new(egui::RichText::new("Confirm").color(Color32::from_rgb(248, 113, 113)))).clicked() {
                                                    app.delete_version(&v.id);
                                                    app.ver_confirm_del.clear();
                                                }
                                            } else if ui.small_button("Delete").clicked() {
                                                app.ver_confirm_del = v.id.clone();
                                            }
                                            if ui.small_button("Open").clicked() {
                                                let _ = crate::util::open_folder(&v.dir_path);
                                            }
                                            if ui.small_button("+ Instance").clicked() {
                                                app.create_instance_from_version(&v);
                                            }
                                            if ui.small_button(if is_pinned { "Pinned" } else { "Pin" }).clicked() {
                                                app.toggle_pin(&v.id);
                                            }
                                            let fg = accent_fg(app.config_store.appearance.rgb);
                                            if ui
                                                .add_enabled(app.status == "idle", egui::Button::new(egui::RichText::new("Play").color(fg)).fill(accent))
                                                .clicked()
                                            {
                                                app.select_profile(&v.id);
                                                app.switch_tab(crate::app::NavTab::Play);
                                                app.launch_selected(None);
                                            }
                                        });
                                    });
                                });
                            ui.add_space(6.0);
                        }
                    }
                }
                VersionSubTab::Remote => {
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Loader:").size(12.0).color(TEXT_SUB));
                        for (id, lbl) in [
                            ("vanilla", "Vanilla"),
                            ("fabric", "Fabric"),
                            ("quilt", "Quilt"),
                            ("neoforge", "NeoForge"),
                            ("forge", "Forge"),
                        ] {
                            let act = app.remote_loader == id;
                            let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                            let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                            if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                                app.remote_loader = id.into();
                            }
                        }
                        if ui.button("Refresh").clicked() {
                            app.fetch_remote_versions();
                        }
                    });
                    ui.add_space(8.0);

                    if !app.remote_error.is_empty() {
                        ui.label(egui::RichText::new(&app.remote_error).color(Color32::from_rgb(248, 113, 113)));
                    }
                    if app.remote_loading {
                        ui.label(egui::RichText::new("Fetching Mojang & loader manifests...").color(TEXT_MUTED));
                    } else if let Some(cat) = app.remote_catalog.clone() {
                        let installed_ids: HashSet<String> = app.versions.iter().map(|v| v.id.clone()).collect();
                        let list: Vec<_> = cat
                            .versions
                            .iter()
                            .filter(|v| {
                                if app.ver_filter == "release" && v.kind != "release" {
                                    return false;
                                }
                                if app.ver_filter == "snapshot" && v.kind != "snapshot" {
                                    return false;
                                }
                                if app.remote_loader == "fabric" && !v.fabric_supported {
                                    return false;
                                }
                                if app.remote_loader == "quilt" && !v.quilt_supported {
                                    return false;
                                }
                                if app.remote_loader == "forge" && v.forge_version.is_empty() {
                                    return false;
                                }
                                if app.remote_loader == "neoforge" && v.neoforge_version.is_empty() {
                                    return false;
                                }
                                if !q.is_empty() && !v.id.to_lowercase().contains(&q) {
                                    return false;
                                }
                                true
                            })
                            .take(100)
                            .collect();

                        for v in list {
                            let is_installed = app.remote_loader == "vanilla" && installed_ids.contains(&v.id);
                            let loader_ver = match app.remote_loader.as_str() {
                                "fabric" => cat.latest_fabric_loader.clone().unwrap_or_default(),
                                "quilt" => cat.latest_quilt_loader.clone().unwrap_or_default(),
                                "forge" => v.forge_version.clone(),
                                "neoforge" => v.neoforge_version.clone(),
                                _ => String::new(),
                            };
                            egui::Frame::NONE
                                .fill(card_bg)
                                .stroke(hairline_stroke())
                                .corner_radius(cr)
                                .inner_margin(9.0)
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.label(egui::RichText::new(&v.id).strong().size(13.0).color(TEXT_PRIMARY));
                                        ui.label(egui::RichText::new(v.kind.to_uppercase()).monospace().size(10.0).color(TEXT_MUTED));
                                        if !loader_ver.is_empty() {
                                            ui.label(egui::RichText::new(format!("{} {loader_ver}", app.remote_loader)).monospace().size(10.0).color(accent));
                                        }
                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            if is_installed {
                                                ui.label(egui::RichText::new("Installed").monospace().size(10.5).color(TEXT_MUTED));
                                            } else {
                                                let fg = accent_fg(app.config_store.appearance.rgb);
                                                let busy = !app.installing_version_id.is_empty();
                                                if ui
                                                    .add_enabled(!busy, egui::Button::new(egui::RichText::new("Install").color(fg)).fill(accent))
                                                    .clicked()
                                                {
                                                    app.install_remote_version(&v.id, &v.url, &app.remote_loader.clone(), &loader_ver);
                                                }
                                            }
                                        });
                                    });
                                });
                            ui.add_space(5.0);
                        }
                    }
                }
            }
        });
    });
}
