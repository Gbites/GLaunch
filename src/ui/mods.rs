use crate::app::{GLaunchApp, ModsSubTab, NavTab};
use crate::modrinth::content_subdir;
use crate::ui::theme::{accent_fg, card_fill, corner_radius, hairline_stroke, inset_fill, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::util::{format_bytes, format_downloads};
use egui::{Color32, CornerRadius, Ui};
use std::path::PathBuf;

pub fn draw_mods_view(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let ap = &app.config_store.appearance;
    let card_bg = card_fill(ap);
    let cr = CornerRadius::same(corner_radius(ap) as u8);

    // Resolve target profile list (instances + base versions)
    let mut targets: Vec<(String, String, String, String, String)> = Vec::new();
    for inst in &app.instances {
        targets.push((
            inst.id.clone(),
            format!("{} (Instance)", inst.name),
            inst.mc_version.clone(),
            inst.loader.clone(),
            inst.game_dir.clone(),
        ));
    }
    for v in &app.versions {
        let gdir = app
            .config_store
            .data
            .profile_overrides
            .get(&v.id)
            .map(|o| o.game_dir.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| v.game_dir.to_string_lossy().to_string());
        targets.push((
            v.id.clone(),
            format!("{} ({})", v.name, v.loader),
            v.mc_version.clone(),
            v.loader.clone(),
            gdir,
        ));
    }

    if app.mods_target_id.is_empty() {
        app.mods_target_id = app.config_store.data.selected_version_id.clone();
    }
    let current_target = targets
        .iter()
        .find(|t| t.0 == app.mods_target_id)
        .or_else(|| targets.first())
        .cloned();
    let (target_id, target_label, target_mc, target_loader_raw, target_game_dir) = current_target
        .unwrap_or_else(|| (String::new(), "Default .minecraft".into(), String::new(), "fabric".into(), app.config_store.data.minecraft_dir.clone()));

    let target_loader = {
        let l = target_loader_raw.to_lowercase();
        if matches!(l.as_str(), "fabric" | "forge" | "neoforge" | "quilt") { l } else { "fabric".into() }
    };
    let active_dir = match content_subdir(&app.mods_content_type) {
        Some(sub) => PathBuf::from(&target_game_dir).join(sub),
        None => PathBuf::from(&app.config_store.data.minecraft_dir).join("instances"),
    };

    egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
        egui::Frame::NONE
            .inner_margin(egui::Margin { left: 26, right: 32, top: 24, bottom: 28 })
            .show(ui, |ui| {
                let w = ui.available_width().min(760.0);
                ui.set_max_width(w);

            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(egui::RichText::new("MODRINTH HUB").monospace().size(10.0).color(TEXT_MUTED));
                    ui.label(egui::RichText::new("Mods, Shaders & Packs").strong().size(22.0).color(TEXT_PRIMARY));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    for (tab, lbl) in [(ModsSubTab::Installed, "Installed"), (ModsSubTab::Browse, "Browse Modrinth")] {
                        let act = app.mods_sub_tab == tab;
                        let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                        let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                        if ui.add(egui::Button::new(egui::RichText::new(lbl).size(12.0).color(fg)).fill(fill)).clicked() {
                            app.mods_sub_tab = tab;
                            if tab == ModsSubTab::Installed {
                                app.mods_installed = crate::modrinth::list_installed_content(&active_dir, &app.mods_content_type);
                            }
                        }
                    }
                });
            });

            ui.add_space(8.0);
            ui.separator();
            ui.add_space(10.0);

            // Content Type + Target Selector
            ui.horizontal_wrapped(|ui| {
                for (id, lbl) in [
                    ("mod", "Mods"),
                    ("shader", "Shaders"),
                    ("resourcepack", "Resource Packs"),
                    ("modpack", "Modpacks"),
                ] {
                    let act = app.mods_content_type == id;
                    let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                    let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                    if ui.add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill)).clicked() {
                        app.mods_content_type = id.into();
                        if id == "modpack" {
                            app.mods_sub_tab = ModsSubTab::Browse;
                        }
                        app.mods_selected_hit = None;
                        app.search_modrinth(0, &target_mc, &target_loader);
                    }
                }

                ui.add_space(12.0);
                if app.mods_content_type != "modpack" && !targets.is_empty() {
                    ui.label(egui::RichText::new("Target:").size(11.5).color(TEXT_MUTED));
                    egui::ComboBox::from_id_salt("mods_target_combo")
                        .selected_text(&target_label)
                        .show_ui(ui, |ui| {
                            for (tid, lbl, ..) in &targets {
                                if ui.selectable_value(&mut app.mods_target_id, tid.clone(), lbl).changed() {
                                    app.mods_installed = crate::modrinth::list_installed_content(&active_dir, &app.mods_content_type);
                                }
                            }
                        });
                }
            });

            if !app.mods_notice.is_empty() {
                ui.add_space(6.0);
                ui.label(egui::RichText::new(&app.mods_notice).size(11.5).color(accent));
            }
            if !app.mods_error.is_empty() {
                ui.add_space(6.0);
                ui.label(egui::RichText::new(&app.mods_error).size(11.5).color(Color32::from_rgb(248, 113, 113)));
            }
            if let Some(prog) = &app.progress {
                ui.add_space(6.0);
                ui.add(egui::ProgressBar::new(prog.percent as f32 / 100.0).text(&prog.message).fill(accent));
            }

            ui.add_space(10.0);

            match app.mods_sub_tab {
                ModsSubTab::Browse => {
                    ui.horizontal_wrapped(|ui| {
                        let resp = ui.add(
                            egui::TextEdit::singleline(&mut app.mods_query)
                                .desired_width(290.0)
                                .hint_text("Search Modrinth (e.g. sodium, iris, cobblemon)..."),
                        );
                        let enter = resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                        if ui.button("Search").clicked() || enter {
                            app.mods_offset = 0;
                            app.search_modrinth(0, &target_mc, &target_loader);
                        }
                        if app.mods_content_type != "modpack" {
                            if ui.checkbox(&mut app.mods_match_profile, format!("Match {} {}", target_mc, target_loader)).changed() {
                                app.search_modrinth(0, &target_mc, &target_loader);
                            }
                        }
                        if app.mods_content_type == "mod" {
                            ui.checkbox(&mut app.mods_install_deps, "Auto Dependencies");
                        }
                    });

                    ui.add_space(10.0);

                    if app.mods_searching {
                        ui.label(egui::RichText::new("Searching Modrinth...").color(TEXT_MUTED));
                    } else if app.mods_hits.is_empty() {
                        ui.label(egui::RichText::new("Click Search or enter keywords to browse Modrinth.").color(TEXT_MUTED));
                    } else {
                        for hit in app.mods_hits.clone() {
                            let is_sel = app.mods_selected_hit.as_ref().map(|h| h.project_id == hit.project_id).unwrap_or(false);
                            egui::Frame::NONE
                                .fill(card_bg)
                                .stroke(hairline_stroke())
                                .corner_radius(cr)
                                .inner_margin(10.0)
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.vertical(|ui| {
                                            ui.set_max_width((w - 220.0).max(200.0));
                                            ui.horizontal(|ui| {
                                                ui.add(egui::Label::new(egui::RichText::new(&hit.title).strong().size(13.0).color(TEXT_PRIMARY)).truncate());
                                                ui.label(egui::RichText::new(format!("by {} · {} DL", hit.author, format_downloads(hit.downloads))).monospace().size(10.0).color(TEXT_MUTED));
                                            });
                                            ui.add(egui::Label::new(egui::RichText::new(&hit.description).size(11.5).color(TEXT_SUB)).truncate());
                                        });
                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            let fg = accent_fg(app.config_store.appearance.rgb);
                                            let busy = !app.mods_installing_id.is_empty();
                                            let lbl = if app.mods_content_type == "modpack" { "Create Instance" } else { "Install" };
                                            if ui
                                                .add_enabled(!busy, egui::Button::new(egui::RichText::new(lbl).color(fg)).fill(accent))
                                                .clicked()
                                            {
                                                let ver_id = if is_sel { app.mods_picked_version_id.clone() } else { String::new() };
                                                app.install_modrinth_item(&hit, &ver_id, &target_mc, &target_loader, &active_dir);
                                            }
                                            if ui.small_button(if is_sel { "Hide Versions" } else { "Versions" }).clicked() {
                                                if is_sel {
                                                    app.mods_selected_hit = None;
                                                } else {
                                                    app.load_modrinth_versions(&hit, &target_mc, &target_loader);
                                                }
                                            }
                                        });
                                    });

                                    if is_sel && !app.mods_project_versions.is_empty() {
                                        ui.add_space(6.0);
                                        ui.horizontal(|ui| {
                                            ui.label(egui::RichText::new("Release:").size(11.0).color(TEXT_MUTED));
                                            let sel_lbl = app
                                                .mods_project_versions
                                                .iter()
                                                .find(|v| v.id == app.mods_picked_version_id)
                                                .map(|v| format!("{} ({})", v.version_number, v.version_type))
                                                .unwrap_or_else(|| "Latest compatible".into());
                                            egui::ComboBox::from_id_salt("mod_ver_pick")
                                                .selected_text(sel_lbl)
                                                .show_ui(ui, |ui| {
                                                    for v in app.mods_project_versions.iter().take(20) {
                                                        ui.selectable_value(
                                                            &mut app.mods_picked_version_id,
                                                            v.id.clone(),
                                                            format!("{} ({})", v.version_number, v.version_type),
                                                        );
                                                    }
                                                });
                                        });
                                    }
                                });
                            ui.add_space(6.0);
                        }

                        ui.horizontal(|ui| {
                            if app.mods_offset >= 24 && ui.button("<- Prev").clicked() {
                                let prev = app.mods_offset - 24;
                                app.search_modrinth(prev, &target_mc, &target_loader);
                            }
                            ui.label(egui::RichText::new(format!("Showing {}+ / {}", app.mods_offset + 1, app.mods_total_hits)).monospace().size(10.5).color(TEXT_MUTED));
                            if (app.mods_offset as u64 + 24) < app.mods_total_hits && ui.button("Next ->").clicked() {
                                let next = app.mods_offset + 24;
                                app.search_modrinth(next, &target_mc, &target_loader);
                            }
                        });
                    }
                }
                ModsSubTab::Installed => {
                    ui.horizontal_wrapped(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut app.mods_installed_filter).desired_width(200.0).hint_text("Filter installed..."));
                        if ui.button("Open Folder").clicked() {
                            let _ = crate::util::open_folder(&active_dir);
                        }
                        if ui.button("Add Local").clicked() {
                            let ext = if app.mods_content_type == "mod" { "jar" } else { "zip" };
                            if let Some(files) = rfd::FileDialog::new().add_filter("Package", &[ext]).pick_files() {
                                if let Ok((_, list)) = crate::modrinth::add_local_content(&active_dir, &files, &app.mods_content_type) {
                                    app.mods_installed = list;
                                }
                            }
                        }
                        if ui.add_enabled(!app.mods_checking_updates, egui::Button::new("Check Updates")).clicked() {
                            app.check_mod_updates(&active_dir, &target_mc, &target_loader);
                        }
                        if !app.mods_updates.is_empty() {
                            let fg = accent_fg(app.config_store.appearance.rgb);
                            if ui
                                .add(egui::Button::new(egui::RichText::new(format!("Update All ({})", app.mods_updates.len())).color(fg)).fill(accent))
                                .clicked()
                            {
                                app.apply_mod_updates(&active_dir);
                            }
                        }
                    });
                    ui.add_space(10.0);

                    let q = app.mods_installed_filter.trim().to_lowercase();
                    let list = app.mods_installed.clone();
                    if list.is_empty() {
                        ui.label(egui::RichText::new("No installed items found in target folder.").color(TEXT_MUTED));
                    } else {
                        for item in list {
                            if !q.is_empty() && !item.name.to_lowercase().contains(&q) && !item.file_name.to_lowercase().contains(&q) {
                                continue;
                            }
                            egui::Frame::NONE
                                .fill(card_bg)
                                .stroke(hairline_stroke())
                                .corner_radius(cr)
                                .inner_margin(9.0)
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        if ui.button(if item.enabled { "ON" } else { "OFF" }).clicked() {
                                            if let Ok(next) = crate::modrinth::toggle_content(&active_dir, &item.file_name, &app.mods_content_type) {
                                                app.mods_installed = next;
                                            }
                                        }
                                        ui.vertical(|ui| {
                                            ui.horizontal(|ui| {
                                                ui.label(egui::RichText::new(&item.name).strong().size(12.5).color(if item.enabled { TEXT_PRIMARY } else { TEXT_MUTED }));
                                                if !item.version.is_empty() {
                                                    ui.label(egui::RichText::new(&item.version).monospace().size(10.0).color(TEXT_MUTED));
                                                }
                                            });
                                            ui.label(egui::RichText::new(format!("{} · {}", item.file_name, format_bytes(item.size_bytes))).monospace().size(10.0).color(TEXT_MUTED));
                                        });
                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            if app.mods_confirm_del == item.file_name {
                                                if ui.small_button("Cancel").clicked() {
                                                    app.mods_confirm_del.clear();
                                                }
                                                if ui.add(egui::Button::new(egui::RichText::new("Delete!").color(Color32::from_rgb(248, 113, 113)))).clicked() {
                                                    if let Ok(next) = crate::modrinth::delete_content(&active_dir, &item.file_name, &app.mods_content_type) {
                                                        app.mods_installed = next;
                                                    }
                                                    app.mods_confirm_del.clear();
                                                }
                                            } else if ui.small_button("Remove").clicked() {
                                                app.mods_confirm_del = item.file_name.clone();
                                            }
                                        });
                                    });
                                });
                            ui.add_space(5.0);
                        }
                    }
                }
            }
            let _ = target_id;
            let _ = NavTab::Play;
        });
    });
}
