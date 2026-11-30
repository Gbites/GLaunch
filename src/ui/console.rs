use crate::app::GLaunchApp;
use crate::ui::theme::{accent_fg, card_fill, hairline_stroke, inset_fill, BG_ROOT, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use egui::{Color32, CornerRadius, Ui};

pub fn draw_console_drawer(ui: &mut Ui, app: &mut GLaunchApp, accent: Color32) {
    if !app.console_open {
        return;
    }

    let q_lower = app.console_query.trim().to_lowercase();
    let filtered: Vec<String> = app
        .logs
        .iter()
        .filter(|line| {
            let l = line.to_lowercase();
            if app.console_level == "error" && !l.contains("[error]") && !l.contains("[stderr]") && !l.contains("exception") && !l.contains("fatal") {
                return false;
            }
            if app.console_level == "warn" && !l.contains("[warn]") && !l.contains("warn") {
                return false;
            }
            if !q_lower.is_empty() && !l.contains(&q_lower) {
                return false;
            }
            true
        })
        .cloned()
        .collect();

    egui::Frame::NONE
        .fill(BG_ROOT)
        .stroke(hairline_stroke())
        .inner_margin(egui::Margin::symmetric(14, 8))
        .show(ui, |ui| {
            ui.set_min_height(190.0);
            ui.set_max_height(210.0);

            ui.horizontal(|ui| {
                ui.label(egui::RichText::new(format!("CONSOLE ({})", filtered.len())).monospace().size(10.5).color(TEXT_MUTED));

                for (id, label) in [("all", "All"), ("error", "Errors"), ("warn", "Warn")] {
                    let active = app.console_level == id;
                    let fill = if active { accent } else { inset_fill(&app.config_store.appearance) };
                    let fg = if active { accent_fg(app.config_store.appearance.rgb) } else { TEXT_SUB };
                    if ui.add(egui::Button::new(egui::RichText::new(label).monospace().size(10.0).color(fg)).fill(fill)).clicked() {
                        app.console_level = id.to_string();
                    }
                }

                ui.add(egui::TextEdit::singleline(&mut app.console_query).desired_width(150.0).hint_text("Filter logs..."));

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("Close").clicked() {
                        app.console_open = false;
                    }
                    if ui.small_button("Clear").clicked() {
                        app.logs.clear();
                    }
                    if ui.small_button("Copy").clicked() {
                        let txt = filtered.iter().map(|s| s.as_str()).collect::<Vec<_>>().join("\n");
                        ui.ctx().copy_text(txt);
                    }
                    let copied = app.copied_report_until.map(|t| ui.input(|i| i.time) < t).unwrap_or(false);
                    if ui.button(if copied { "Copied Bundle!" } else { "Debug Report" }).clicked() {
                        let report = app.build_debug_report();
                        ui.ctx().copy_text(report);
                        app.copied_report_until = Some(ui.input(|i| i.time) + 2.0);
                    }
                });
            });

            ui.add_space(4.0);
            ui.separator();
            ui.add_space(4.0);

            egui::ScrollArea::vertical()
                .max_height(145.0)
                .stick_to_bottom(true)
                .show(ui, |ui| {
                    ui.set_min_width(ui.available_width());
                    if filtered.is_empty() {
                        ui.label(
                            egui::RichText::new(if app.logs.is_empty() { "Waiting for launch output..." } else { "No logs match current filter." })
                                .monospace()
                                .size(11.0)
                                .color(TEXT_MUTED),
                        );
                    } else {
                        for line in filtered {
                            let l = line.to_lowercase();
                            let col = if l.contains("[error]") || l.contains("[stderr]") || l.contains("exception") || l.contains("fatal") {
                                Color32::from_rgb(248, 113, 113)
                            } else if l.contains("warn") {
                                Color32::from_rgb(252, 211, 77)
                            } else {
                                TEXT_SUB
                            };
                            ui.label(egui::RichText::new(line).monospace().size(11.0).color(col));
                        }
                    }
                });
        });

    let _ = card_fill(&app.config_store.appearance);
    let _ = CornerRadius::same(4);
    let _ = TEXT_PRIMARY;
}
