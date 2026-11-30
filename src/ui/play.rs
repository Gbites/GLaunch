use crate::app::{DrawerTab, GLaunchApp, NavTab};
use crate::ui::theme::{accent_fg, card_fill, corner_radius, hairline_stroke, inset_fill, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use crate::ui::widgets::{draw_block_icon, draw_instance_icon, BLOCK_ICON_PRESETS};
use crate::util::{format_bytes, format_playtime, format_relative_time};
use egui::{Color32, CornerRadius, Ui, Vec2};
use std::path::PathBuf;

pub fn draw_play_view(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    let selected_inst = app.selected_instance().cloned();
    let selected_ver = app.selected_version().cloned();
    let selected_id = selected_inst
        .as_ref()
        .map(|i| i.id.clone())
        .or_else(|| selected_ver.as_ref().map(|v| v.id.clone()))
        .unwrap_or_default();

    let display_name = selected_inst
        .as_ref()
        .map(|i| i.name.clone())
        .or_else(|| selected_ver.as_ref().map(|v| v.name.clone()))
        .unwrap_or_else(|| "No version installed".into());
    let eff_loader = selected_inst
        .as_ref()
        .map(|i| i.loader.clone())
        .or_else(|| selected_ver.as_ref().map(|v| v.loader.clone()))
        .unwrap_or_else(|| "Vanilla".into());
    let eff_mc = selected_inst
        .as_ref()
        .map(|i| i.mc_version.clone())
        .or_else(|| selected_ver.as_ref().map(|v| v.mc_version.clone()))
        .unwrap_or_default();
    let eff_java = selected_inst
        .as_ref()
        .map(|i| i.required_java)
        .or_else(|| selected_ver.as_ref().map(|v| v.required_java))
        .unwrap_or(21);
    let eff_last = selected_inst
        .as_ref()
        .and_then(|i| i.last_played.clone())
        .or_else(|| selected_ver.as_ref().and_then(|v| v.last_played.clone()));
    let eff_pt = selected_inst
        .as_ref()
        .map(|i| i.playtime_sec)
        .or_else(|| selected_ver.as_ref().map(|v| v.playtime_sec))
        .unwrap_or(0);

    let ov = if selected_inst.is_none() {
        app.config_store.data.profile_overrides.get(&selected_id).cloned()
    } else {
        None
    };
    let eff_game_dir = selected_inst
        .as_ref()
        .map(|i| i.game_dir.clone())
        .or_else(|| ov.as_ref().map(|o| o.game_dir.clone()).filter(|s| !s.is_empty()))
        .or_else(|| selected_ver.as_ref().map(|v| v.game_dir.to_string_lossy().to_string()))
        .unwrap_or_else(|| app.config_store.data.minecraft_dir.clone());
    let eff_ram = selected_inst
        .as_ref()
        .and_then(|i| i.ram_mb)
        .or_else(|| ov.as_ref().and_then(|o| o.ram_mb))
        .unwrap_or(app.config_store.data.ram_mb);
    let eff_icon = selected_inst
        .as_ref()
        .map(|i| i.icon_url.clone())
        .filter(|s| !s.is_empty())
        .or_else(|| ov.as_ref().map(|o| o.icon_url.clone()).filter(|s| !s.is_empty()))
        .unwrap_or_else(|| "block:grass".into());

    if !eff_game_dir.is_empty() && app.quick_play_loaded_dir != eff_game_dir {
        app.quick_play_loaded_dir = eff_game_dir.clone();
        app.quick_play_selected.clear();
        app.quick_play_targets = crate::nbt::list_quick_play_targets(std::path::Path::new(&eff_game_dir));
    }

    let is_busy = app.status != "idle";
    let is_running = app.status == "running";
    let card_bg = card_fill(&app.config_store.appearance);
    let cr = CornerRadius::same(corner_radius(&app.config_store.appearance) as u8);

    egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
        egui::Frame::NONE.inner_margin(egui::Margin::same(32)).show(ui, |ui| {
            ui.set_max_width(720.0);

            // Top profile pill + account tag
            ui.horizontal(|ui| {
                if selected_inst.is_some() {
                    let fg = accent_fg(app.config_store.appearance.rgb);
                    ui.label(egui::RichText::new("INSTANCE").monospace().size(10.0).color(fg).background_color(accent));
                }
                ui.label(
                    egui::RichText::new(format!(
                        "{} · MC {} · JAVA {} · PLAYED {}",
                        eff_loader.to_uppercase(),
                        if eff_mc.is_empty() { "?" } else { &eff_mc },
                        eff_java,
                        format_playtime(eff_pt)
                    ))
                    .monospace()
                    .size(10.5)
                    .color(TEXT_MUTED),
                );
            });
            ui.add_space(6.0);

            // Hero block icon + Title
            ui.horizontal(|ui| {
                if !selected_id.is_empty() {
                    let r = draw_instance_icon(ui, &mut app.tex_cache, &eff_icon, 42.0);
                    if ui.interact(r, ui.id().with("hero_icon_click"), egui::Sense::click()).clicked() {
                        app.icon_picker_open = true;
                    }
                    ui.add_space(10.0);
                }
                ui.vertical(|ui| {
                    ui.label(egui::RichText::new(&display_name).strong().size(28.0).color(TEXT_PRIMARY));
                    ui.label(
                        egui::RichText::new(format!("Last played: {} · RAM: {} MB", format_relative_time(eff_last.as_deref()), eff_ram))
                            .size(11.5)
                            .color(TEXT_MUTED),
                    );
                });
            });

            ui.add_space(14.0);

            // Pinned quick-switch chips
            let pinned: Vec<String> = app.config_store.data.pinned_versions.clone();
            if !pinned.is_empty() {
                ui.horizontal_wrapped(|ui| {
                    ui.label(egui::RichText::new("PINNED:").monospace().size(9.5).color(TEXT_MUTED));
                    for pid in pinned {
                        let lbl = app
                            .instances
                            .iter()
                            .find(|i| i.id == pid)
                            .map(|i| i.name.clone())
                            .unwrap_or_else(|| pid.clone());
                        let is_act = pid == selected_id;
                        let fg = if is_act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                        let fill = if is_act { accent } else { inset_fill(&app.config_store.appearance) };
                        if ui
                            .add(egui::Button::new(egui::RichText::new(lbl).size(11.0).color(fg)).fill(fill))
                            .clicked()
                            && !is_busy
                        {
                            app.select_profile(&pid);
                        }
                    }
                });
                ui.add_space(8.0);
            }

            // Primary Launch + Selector Row
            ui.horizontal(|ui| {
                // Version/Instance picker combo
                if ui.button(format!("Select Profile: {}  v", display_name)).clicked() && !is_busy {
                    app.play_picker_open = !app.play_picker_open;
                }

                ui.add_space(8.0);
                let fg = accent_fg(app.config_store.appearance.rgb);
                if is_running {
                    if ui
                        .add(
                            egui::Button::new(egui::RichText::new("Stop Game").strong().size(14.0).color(Color32::WHITE))
                                .fill(Color32::from_rgb(220, 38, 38))
                                .min_size(Vec2::new(140.0, 38.0)),
                        )
                        .clicked()
                    {
                        app.kill_game();
                    }
                } else {
                    let can_launch = !is_busy && selected_ver.is_some();
                    let label = if app.status == "preparing" { "Preparing..." } else { "Launch Minecraft" };
                    if ui
                        .add_enabled(
                            can_launch,
                            egui::Button::new(egui::RichText::new(label).strong().size(14.0).color(fg))
                                .fill(accent)
                                .min_size(Vec2::new(170.0, 38.0)),
                        )
                        .clicked()
                    {
                        app.launch_selected(None);
                    }
                }

                if ui.button(if app.console_open { "Hide Console" } else { "Console" }).clicked() {
                    app.console_open = !app.console_open;
                }
            });

            // Profile selector dropdown panel
            if app.play_picker_open {
                ui.add_space(6.0);
                egui::Frame::NONE
                    .fill(card_bg)
                    .stroke(hairline_stroke())
                    .corner_radius(cr)
                    .inner_margin(10.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.add(egui::TextEdit::singleline(&mut app.play_search).desired_width(240.0).hint_text("Search instances or versions..."));
                            if ui.small_button("Close").clicked() {
                                app.play_picker_open = false;
                            }
                        });
                        ui.add_space(6.0);
                        let q = app.play_search.trim().to_lowercase();
                        egui::ScrollArea::vertical().max_height(210.0).show(ui, |ui| {
                            for inst in app.instances.clone() {
                                if !q.is_empty() && !inst.name.to_lowercase().contains(&q) && !inst.version_id.to_lowercase().contains(&q) {
                                    continue;
                                }
                                if ui
                                    .selectable_label(inst.id == selected_id, format!("[Instance] {}  ({} · {})", inst.name, inst.mc_version, inst.loader))
                                    .clicked()
                                {
                                    app.select_profile(&inst.id);
                                    app.play_picker_open = false;
                                }
                            }
                            for ver in app.versions.clone() {
                                if !q.is_empty() && !ver.name.to_lowercase().contains(&q) && !ver.loader.to_lowercase().contains(&q) {
                                    continue;
                                }
                                if ui
                                    .selectable_label(ver.id == selected_id, format!("{}  ({} · {})", ver.name, ver.mc_version, ver.loader))
                                    .clicked()
                                {
                                    app.select_profile(&ver.id);
                                    app.play_picker_open = false;
                                }
                            }
                        });
                    });
            }

            ui.add_space(10.0);

            // Quick-Play Worlds/Servers & Action Toolbar
            ui.horizontal_wrapped(|ui| {
                if !app.quick_play_targets.worlds.is_empty() || !app.quick_play_targets.servers.is_empty() {
                    let qp_label = if app.quick_play_selected.is_empty() {
                        "Quick-Play: Main Menu".into()
                    } else if let Some(w) = app.quick_play_selected.strip_prefix("world:") {
                        format!("World: {w}")
                    } else if let Some(s) = app.quick_play_selected.strip_prefix("server:") {
                        format!("Server: {s}")
                    } else {
                        "Quick-Play".into()
                    };
                    egui::ComboBox::from_id_salt("quick_play_combo")
                        .selected_text(qp_label)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut app.quick_play_selected, String::new(), "Main Menu (Default)");
                            for w in &app.quick_play_targets.worlds {
                                ui.selectable_value(&mut app.quick_play_selected, format!("world:{}", w.folder), format!("World: {}", w.name));
                            }
                            for s in &app.quick_play_targets.servers {
                                ui.selectable_value(&mut app.quick_play_selected, format!("server:{}", s.ip), format!("Server: {} ({})", s.name, s.ip));
                            }
                        });
                }

                if ui.button("+ New Instance").clicked() {
                    app.new_inst_name.clear();
                    app.new_inst_base = selected_ver.as_ref().map(|v| v.id.clone()).or_else(|| app.versions.first().map(|v| v.id.clone())).unwrap_or_default();
                    app.new_inst_icon = "block:grass".into();
                    app.new_inst_clone = false;
                    app.new_inst_fps = false;
                    app.create_inst_open = true;
                }
                if !selected_id.is_empty() {
                    let is_pinned = app.config_store.data.pinned_versions.contains(&selected_id);
                    if ui.button(if is_pinned { "Unpin" } else { "Pin" }).clicked() {
                        app.toggle_pin(&selected_id);
                    }
                    if ui.button(if app.drawer_open { "Hide Content" } else { "Mods & Content" }).clicked() {
                        app.drawer_open = !app.drawer_open;
                        if app.drawer_open {
                            app.refresh_drawer_content(&eff_game_dir);
                        }
                    }
                    if ui.button("Profile Settings").clicked() {
                        app.open_override_modal(&selected_id, eff_ram);
                    }
                    if ui.button("Export .mrpack").clicked() {
                        if let Some(save) = rfd::FileDialog::new()
                            .set_title("Export Instance Bundle (.mrpack)")
                            .set_file_name(format!("{}.mrpack", crate::util::sanitize_slug(&display_name, "instance")))
                            .add_filter("Modrinth Modpack", &["mrpack", "zip"])
                            .save_file()
                        {
                            if let Some(ver) = &selected_ver {
                                app.export_notice = match crate::modrinth::export_instance_mrpack(
                                    &display_name,
                                    ver,
                                    std::path::Path::new(&eff_game_dir),
                                    &save,
                                ) {
                                    Ok(_) => format!("Exported {}", save.file_name().and_then(|s| s.to_str()).unwrap_or("pack")),
                                    Err(e) => e,
                                };
                            }
                        }
                    }
                    if ui.button("Open Folder").clicked() {
                        let _ = crate::util::open_folder(std::path::Path::new(&eff_game_dir));
                    }
                    if selected_inst.is_some() {
                        if app.confirm_delete_inst {
                            if ui.button("Delete Config Only").clicked() {
                                app.delete_instance(&selected_id, false);
                                app.confirm_delete_inst = false;
                            }
                            if ui.add(egui::Button::new(egui::RichText::new("Delete With Files").color(Color32::from_rgb(248, 113, 113)))).clicked() {
                                app.delete_instance(&selected_id, true);
                                app.confirm_delete_inst = false;
                            }
                            if ui.small_button("Cancel").clicked() {
                                app.confirm_delete_inst = false;
                            }
                        } else if ui.small_button("Delete Instance").clicked() {
                            app.confirm_delete_inst = true;
                        }
                    }
                }
            });

            if !app.export_notice.is_empty() {
                ui.add_space(6.0);
                ui.label(egui::RichText::new(&app.export_notice).size(11.5).color(accent));
            }

            // Live Progress Bar
            if let Some(prog) = &app.progress {
                ui.add_space(12.0);
                egui::Frame::NONE
                    .fill(card_bg)
                    .stroke(hairline_stroke())
                    .corner_radius(cr)
                    .inner_margin(10.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new(&prog.message).size(11.5).color(TEXT_PRIMARY));
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                ui.label(egui::RichText::new(format!("{}%", prog.percent)).monospace().size(11.0).color(accent));
                            });
                        });
                        ui.add(egui::ProgressBar::new(prog.percent as f32 / 100.0).fill(accent));
                    });
            }

            // Crash Report Diagnostic Banner
            if let Some(crp) = app.crash_report.clone() {
                ui.add_space(12.0);
                egui::Frame::NONE
                    .fill(Color32::from_rgba_unmultiplied(127, 29, 29, 95))
                    .stroke(egui::Stroke::new(1.0_f32, Color32::from_rgb(239, 68, 68)))
                    .corner_radius(cr)
                    .inner_margin(12.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.label(egui::RichText::new(&crp.title).strong().size(13.0).color(Color32::from_rgb(254, 202, 202)));
                                ui.label(egui::RichText::new(&crp.detail).size(11.5).color(Color32::from_rgb(252, 165, 165)));
                            });
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.small_button("Dismiss").clicked() {
                                    app.crash_report = None;
                                }
                                if ui.button(&crp.action_label).clicked() {
                                    app.handle_crash_action(&crp);
                                }
                            });
                        });
                    });
            }

            // Inline Instance Content Drawer (Mods / Shaders / Packs / Worlds Backups / Screenshots)
            if app.drawer_open && !selected_id.is_empty() {
                ui.add_space(14.0);
                draw_instance_drawer(ui, app, accent, &selected_id, &eff_game_dir);
            }

            if selected_ver.is_none() {
                ui.add_space(20.0);
                egui::Frame::NONE
                    .fill(card_bg)
                    .stroke(hairline_stroke())
                    .corner_radius(cr)
                    .inner_margin(16.0)
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new("No Minecraft versions detected yet.").strong().size(13.0).color(TEXT_PRIMARY));
                        ui.label(egui::RichText::new("Go to Versions -> Install New to install Vanilla, Fabric, Quilt, NeoForge, or Forge.").size(11.5).color(TEXT_MUTED));
                        ui.add_space(6.0);
                        if ui.button("Open Versions").clicked() {
                            app.switch_tab(NavTab::Versions);
                        }
                    });
            }
        });
    });

    // Modals: New Instance / Icon Picker / Profile Overrides
    if app.create_inst_open {
        let mut open = true;
        egui::Window::new("Create Isolated Instance")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, Vec2::ZERO)
            .default_width(420.0)
            .show(ui.ctx(), |ui| {
                ui.label("Instance Name");
                ui.add(egui::TextEdit::singleline(&mut app.new_inst_name).desired_width(f32::INFINITY).hint_text("e.g. Survival FPS+"));
                ui.add_space(6.0);

                ui.label("Base Loader / Version");
                egui::ComboBox::from_id_salt("new_inst_base")
                    .selected_text(&app.new_inst_base)
                    .show_ui(ui, |ui| {
                        for v in &app.versions {
                            ui.selectable_value(&mut app.new_inst_base, v.id.clone(), format!("{} ({})", v.id, v.loader));
                        }
                    });
                ui.add_space(6.0);

                ui.label("Block Icon");
                ui.horizontal_wrapped(|ui| {
                    for &(id, lbl) in BLOCK_ICON_PRESETS {
                        let act = app.new_inst_icon == id;
                        let (r, resp) = ui.allocate_exact_size(Vec2::splat(26.0), egui::Sense::click());
                        draw_block_icon(ui.painter(), r, id);
                        if act {
                            ui.painter().rect_stroke(r.expand(2.0), 3.0, egui::Stroke::new(1.5_f32, accent), egui::StrokeKind::Outside);
                        }
                        if resp.on_hover_text(lbl).clicked() {
                            app.new_inst_icon = id.into();
                        }
                    }
                });

                ui.add_space(8.0);
                ui.checkbox(&mut app.new_inst_fps, "Install 1-Click FPS Boost Pack (Sodium, Lithium, FerriteCore, EntityCulling)");
                ui.checkbox(&mut app.new_inst_clone, "Clone mods, config & packs from current profile");
                ui.add_space(10.0);

                ui.horizontal(|ui| {
                    let fg = accent_fg(app.config_store.appearance.rgb);
                    let valid = !app.new_inst_name.trim().is_empty() && !app.new_inst_base.is_empty() && !app.creating_inst;
                    if ui.add_enabled(valid, egui::Button::new(egui::RichText::new("Create Instance").color(fg)).fill(accent)).clicked() {
                        let copy_dir = if app.new_inst_clone { eff_game_dir.clone() } else { String::new() };
                        app.create_instance(copy_dir);
                    }
                    if ui.button("Cancel").clicked() {
                        app.create_inst_open = false;
                    }
                });
            });
        if !open {
            app.create_inst_open = false;
        }
    }

    if app.icon_picker_open && !selected_id.is_empty() {
        let mut open = true;
        egui::Window::new("Select Profile Icon")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, Vec2::ZERO)
            .default_width(320.0)
            .show(ui.ctx(), |ui| {
                ui.horizontal_wrapped(|ui| {
                    for &(id, lbl) in BLOCK_ICON_PRESETS {
                        let (r, resp) = ui.allocate_exact_size(Vec2::splat(36.0), egui::Sense::click());
                        draw_block_icon(ui.painter(), r, id);
                        if resp.on_hover_text(lbl).clicked() {
                            app.set_profile_icon(&selected_id, id);
                            app.icon_picker_open = false;
                        }
                    }
                });
                ui.add_space(8.0);
                if ui.button("Upload Custom Icon Image...").clicked() {
                    if let Some(p) = rfd::FileDialog::new()
                        .set_title("Choose Icon Image")
                        .add_filter("Images", &["png", "jpg", "jpeg", "webp", "bmp"])
                        .pick_file()
                    {
                        if let Ok(data_url) = crate::util::pick_icon_data_url(&p) {
                            app.set_profile_icon(&selected_id, &data_url);
                            app.icon_picker_open = false;
                        }
                    }
                }
            });
        if !open {
            app.icon_picker_open = false;
        }
    }

    if app.override_modal_open && !selected_id.is_empty() {
        let mut open = true;
        egui::Window::new(format!("Profile Overrides — {display_name}"))
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, Vec2::ZERO)
            .default_width(420.0)
            .show(ui.ctx(), |ui| {
                ui.label("Memory Override (MB, blank = use global)");
                ui.add(egui::TextEdit::singleline(&mut app.ov_ram_text).desired_width(140.0).hint_text("e.g. 4096"));
                ui.add_space(6.0);
                ui.label("Java Executable Override");
                ui.horizontal(|ui| {
                    ui.add(egui::TextEdit::singleline(&mut app.ov_java_path).desired_width(280.0).hint_text("Global default"));
                    if ui.button("Browse").clicked() {
                        if let Some(p) = rfd::FileDialog::new().add_filter("Executable", &["exe"]).pick_file() {
                            app.ov_java_path = p.to_string_lossy().to_string();
                        }
                    }
                });
                ui.add_space(6.0);
                ui.label("JVM Arguments Override");
                ui.add(egui::TextEdit::singleline(&mut app.ov_jvm_args).desired_width(f32::INFINITY).hint_text("-XX:+UseZGC ..."));
                ui.add_space(10.0);
                ui.horizontal(|ui| {
                    let fg = accent_fg(app.config_store.appearance.rgb);
                    if ui.add(egui::Button::new(egui::RichText::new("Save").color(fg)).fill(accent)).clicked() {
                        app.save_override_modal(&selected_id);
                    }
                    if ui.button("Cancel").clicked() {
                        app.override_modal_open = false;
                    }
                });
            });
        if !open {
            app.override_modal_open = false;
        }
    }
}

fn draw_instance_drawer(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32, selected_id: &str, game_dir: &str) {
    let ap = &app.config_store.appearance;
    egui::Frame::NONE
        .fill(card_fill(ap))
        .stroke(hairline_stroke())
        .corner_radius(CornerRadius::same(corner_radius(ap) as u8))
        .inner_margin(14.0)
        .show(ui, |ui| {
            ui.horizontal(|ui| {
                for (tab, label) in [
                    (DrawerTab::Mods, "Mods"),
                    (DrawerTab::Shaders, "Shaders"),
                    (DrawerTab::ResourcePacks, "Packs"),
                    (DrawerTab::Worlds, "Worlds"),
                    (DrawerTab::Screenshots, "Shots"),
                ] {
                    let act = app.drawer_tab == tab;
                    let fg = if act { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                    let fill = if act { accent } else { inset_fill(&app.config_store.appearance) };
                    if ui.add(egui::Button::new(egui::RichText::new(label).size(11.0).color(fg)).fill(fill)).clicked() {
                        app.drawer_tab = tab;
                        app.refresh_drawer_content(game_dir);
                    }
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("Close").clicked() {
                        app.drawer_open = false;
                    }
                    if ui.small_button("Browse Modrinth").clicked() {
                        app.mods_target_id = selected_id.to_string();
                        app.switch_tab(NavTab::Mods);
                    }
                });
            });

            ui.add_space(8.0);

            match app.drawer_tab {
                DrawerTab::Mods | DrawerTab::Shaders | DrawerTab::ResourcePacks => {
                    let (key, ptype, ext_hint) = match app.drawer_tab {
                        DrawerTab::Mods => ("mods", "mod", "jar"),
                        DrawerTab::Shaders => ("shaderpacks", "shader", "zip"),
                        _ => ("resourcepacks", "resourcepack", "zip"),
                    };
                    let target_dir = PathBuf::from(game_dir).join(key);

                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut app.drawer_filter).desired_width(220.0).hint_text("Filter files..."));
                        if ui.button(format!("+ Add .{ext_hint}")).clicked() {
                            if let Some(files) = rfd::FileDialog::new().add_filter("Package", &[ext_hint]).pick_files() {
                                let _ = crate::modrinth::add_local_content(&target_dir, &files, ptype);
                                app.refresh_drawer_content(game_dir);
                            }
                        }
                        if ui.button("Refresh").clicked() {
                            app.refresh_drawer_content(game_dir);
                        }
                    });
                    ui.add_space(6.0);

                    let q = app.drawer_filter.trim().to_lowercase();
                    let items = app.drawer_items.get(key).cloned().unwrap_or_default();
                    egui::ScrollArea::vertical().max_height(210.0).show(ui, |ui| {
                        if items.is_empty() {
                            ui.label(egui::RichText::new(format!("No items in {key}/ yet.")).size(11.5).color(TEXT_MUTED));
                        } else {
                            for item in items {
                                if !q.is_empty() && !item.name.to_lowercase().contains(&q) && !item.file_name.to_lowercase().contains(&q) {
                                    continue;
                                }
                                ui.horizontal(|ui| {
                                    if ui.button(if item.enabled { "ON" } else { "OFF" }).clicked() {
                                        let _ = crate::modrinth::toggle_content(&target_dir, &item.file_name, ptype);
                                        app.refresh_drawer_content(game_dir);
                                    }
                                    ui.label(egui::RichText::new(&item.name).size(12.0).color(if item.enabled { TEXT_PRIMARY } else { TEXT_MUTED }));
                                    if !item.version.is_empty() {
                                        ui.label(egui::RichText::new(&item.version).monospace().size(10.0).color(TEXT_MUTED));
                                    }
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        if ui.small_button("Delete").clicked() {
                                            let _ = crate::modrinth::delete_content(&target_dir, &item.file_name, ptype);
                                            app.refresh_drawer_content(game_dir);
                                        }
                                        ui.label(egui::RichText::new(format_bytes(item.size_bytes)).monospace().size(10.0).color(TEXT_MUTED));
                                    });
                                });
                            }
                        }
                    });
                }
                DrawerTab::Worlds => {
                    if !app.drawer_worlds_backup_msg.is_empty() {
                        ui.label(egui::RichText::new(&app.drawer_worlds_backup_msg).size(11.0).color(accent));
                        ui.add_space(4.0);
                    }
                    let worlds = app.quick_play_targets.worlds.clone();
                    if worlds.is_empty() {
                        ui.label(egui::RichText::new("No saved worlds in saves/ yet.").size(11.5).color(TEXT_MUTED));
                    } else {
                        for w in worlds {
                            ui.horizontal(|ui| {
                                ui.label(egui::RichText::new(&w.name).strong().size(12.0).color(TEXT_PRIMARY));
                                ui.label(egui::RichText::new(format!("({})", w.folder)).monospace().size(10.0).color(TEXT_MUTED));
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    if ui.small_button("Play World").clicked() && app.status == "idle" {
                                        app.launch_selected(Some(("world".into(), w.folder.clone())));
                                    }
                                    if ui.small_button("Backup .zip").clicked() {
                                        app.drawer_worlds_backup_msg = match crate::modrinth::backup_world_zip(std::path::Path::new(game_dir), &w.folder) {
                                            Ok((_, fname, _)) => format!("Saved backup/ {fname}"),
                                            Err(e) => e,
                                        };
                                    }
                                });
                            });
                        }
                    }
                }
                DrawerTab::Screenshots => {
                    let shots = app.drawer_screenshots.clone();
                    if shots.is_empty() {
                        ui.label(egui::RichText::new("No PNG screenshots found yet.").size(11.5).color(TEXT_MUTED));
                    } else {
                        egui::ScrollArea::vertical().max_height(210.0).show(ui, |ui| {
                            for s in shots {
                                ui.horizontal(|ui| {
                                    ui.label(egui::RichText::new(&s.file_name).monospace().size(11.0).color(TEXT_PRIMARY));
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        if ui.small_button("Delete").clicked() {
                                            let _ = std::fs::remove_file(&s.full_path);
                                            app.refresh_drawer_content(game_dir);
                                        }
                                        if ui.small_button("Open").clicked() {
                                            let _ = open::that(&s.full_path);
                                        }
                                    });
                                });
                            }
                        });
                    }
                }
            }
        });
}
