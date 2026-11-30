use crate::models::{AppearanceSettings, RgbColor};
use egui::{Color32, ColorImage, CornerRadius, Painter, Pos2, Rect, Shape, Stroke, TextureHandle, TextureOptions, Vec2};
use std::path::Path;

pub const BG_ROOT: Color32 = Color32::from_rgb(9, 9, 11);
pub const BG_SIDEBAR_SOLID: Color32 = Color32::from_rgb(12, 12, 14);
pub const BG_CARD_SOLID: Color32 = Color32::from_rgb(17, 17, 19);
pub const TEXT_PRIMARY: Color32 = Color32::from_rgb(250, 250, 250);
pub const TEXT_MUTED: Color32 = Color32::from_rgb(113, 113, 122);
pub const TEXT_SUB: Color32 = Color32::from_rgb(161, 161, 170);

pub fn clamp_byte(v: i32) -> u8 {
    v.clamp(0, 255) as u8
}

pub fn hsv_to_rgb(h: f32, s: f32, v: f32) -> RgbColor {
    let hue = ((h % 360.0) + 360.0) % 360.0;
    let c = v * s;
    let x = c * (1.0 - (((hue / 60.0) % 2.0) - 1.0).abs());
    let m = v - c;
    let (r1, g1, b1) = if hue < 60.0 {
        (c, x, 0.0)
    } else if hue < 120.0 {
        (x, c, 0.0)
    } else if hue < 180.0 {
        (0.0, c, x)
    } else if hue < 240.0 {
        (0.0, x, c)
    } else if hue < 300.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    RgbColor {
        r: ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        g: ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        b: ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
    }
}

pub fn rgb_to_hsv(rgb: RgbColor) -> (f32, f32, f32) {
    let r = rgb.r as f32 / 255.0;
    let g = rgb.g as f32 / 255.0;
    let b = rgb.b as f32 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let d = max - min;
    let mut h = 0.0;
    if d > 1e-6 {
        if (max - r).abs() < 1e-6 {
            h = 60.0 * (((g - b) / d) % 6.0);
        } else if (max - g).abs() < 1e-6 {
            h = 60.0 * ((b - r) / d + 2.0);
        } else {
            h = 60.0 * ((r - g) / d + 4.0);
        }
    }
    if h < 0.0 {
        h += 360.0;
    }
    let s = if max == 0.0 { 0.0 } else { d / max };
    (h, s, max)
}

pub fn active_accent_rgb(app: &AppearanceSettings, time_sec: f64) -> RgbColor {
    match app.color_mode.as_str() {
        "monochrome" => RgbColor { r: 250, g: 250, b: 250 },
        "rgb" => {
            let (base_h, _, _) = rgb_to_hsv(app.rgb);
            let h = (base_h + (time_sec as f32) * 45.0 * app.rgb_speed.max(0.2)) % 360.0;
            hsv_to_rgb(h, 0.84, 0.96)
        }
        _ => app.rgb,
    }
}

pub fn to_color32(rgb: RgbColor, alpha: u8) -> Color32 {
    Color32::from_rgba_unmultiplied(rgb.r, rgb.g, rgb.b, alpha)
}

pub fn accent_fg(rgb: RgbColor) -> Color32 {
    let lum = 0.299 * (rgb.r as f32) + 0.587 * (rgb.g as f32) + 0.114 * (rgb.b as f32);
    if lum > 145.0 {
        BG_ROOT
    } else {
        TEXT_PRIMARY
    }
}

pub fn corner_radius(app: &AppearanceSettings) -> f32 {
    match app.corner_style.as_str() {
        "sharp" => 2.0,
        "soft" => 10.0,
        _ => 5.0,
    }
}

pub fn has_wallpaper(app: &AppearanceSettings) -> bool {
    app.backdrop_preset != "oled"
}

pub fn card_fill(app: &AppearanceSettings) -> Color32 {
    if has_wallpaper(app) {
        Color32::from_rgba_unmultiplied(17, 17, 20, 214)
    } else {
        BG_CARD_SOLID
    }
}

pub fn panel_fill(app: &AppearanceSettings) -> Color32 {
    if has_wallpaper(app) {
        Color32::from_rgba_unmultiplied(12, 12, 15, 224)
    } else {
        BG_SIDEBAR_SOLID
    }
}

pub fn inset_fill(app: &AppearanceSettings) -> Color32 {
    if has_wallpaper(app) {
        Color32::from_rgba_unmultiplied(9, 9, 11, 196)
    } else {
        BG_ROOT
    }
}

pub fn hairline_stroke() -> Stroke {
    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 20))
}

pub fn apply_egui_visuals(ctx: &egui::Context, app: &AppearanceSettings, accent: Color32) {
    ctx.set_pixels_per_point(app.ui_scale.clamp(0.9, 1.1));
    let mut visuals = egui::Visuals::dark();
    let rad = corner_radius(app).round().clamp(1.0, 12.0) as u8;
    let cr = CornerRadius::same(rad);

    visuals.window_fill = BG_CARD_SOLID;
    visuals.panel_fill = Color32::TRANSPARENT;
    visuals.faint_bg_color = inset_fill(app);
    visuals.extreme_bg_color = BG_ROOT;
    visuals.selection.bg_fill = Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 48);
    visuals.selection.stroke = Stroke::new(1.0_f32, TEXT_PRIMARY);

    visuals.widgets.noninteractive.bg_fill = card_fill(app);
    visuals.widgets.noninteractive.bg_stroke = hairline_stroke();
    visuals.widgets.noninteractive.corner_radius = cr;
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, TEXT_SUB);

    visuals.widgets.inactive.bg_fill = inset_fill(app);
    visuals.widgets.inactive.weak_bg_fill = Color32::from_rgba_unmultiplied(255, 255, 255, 10);
    visuals.widgets.inactive.bg_stroke = hairline_stroke();
    visuals.widgets.inactive.corner_radius = cr;
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, TEXT_PRIMARY);

    visuals.widgets.hovered.bg_fill = Color32::from_rgba_unmultiplied(255, 255, 255, 18);
    visuals.widgets.hovered.weak_bg_fill = Color32::from_rgba_unmultiplied(255, 255, 255, 18);
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 55));
    visuals.widgets.hovered.corner_radius = cr;

    visuals.widgets.active.bg_fill = Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 40);
    visuals.widgets.active.bg_stroke = Stroke::new(1.0_f32, accent);
    visuals.widgets.active.corner_radius = cr;

    visuals.window_corner_radius = cr;
    visuals.window_stroke = Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 28));
    ctx.set_visuals(visuals);
}

#[derive(Default)]
pub struct BackdropRenderer {
    cached_path: String,
    cached_blur: u8,
    texture: Option<TextureHandle>,
}

impl BackdropRenderer {
    pub fn invalidate(&mut self) {
        self.cached_path.clear();
        self.texture = None;
    }

    pub fn draw(&mut self, ctx: &egui::Context, painter: &Painter, screen_rect: Rect, app: &AppearanceSettings, accent_rgb: RgbColor) {
        let rect = screen_rect;

        let base = if app.surface_theme == "graphite" && app.backdrop_preset == "oled" {
            Color32::from_rgb(14, 16, 21)
        } else {
            BG_ROOT
        };
        painter.rect_filled(rect, 0.0, base);

        let preset = app.backdrop_preset.as_str();
        if preset == "oled" {
            return;
        }

        if preset == "custom" && !app.custom_bg_path.is_empty() && Path::new(&app.custom_bg_path).exists() {
            if self.cached_path != app.custom_bg_path || self.cached_blur != app.backdrop_blur || self.texture.is_none() {
                if let Ok(img) = image::open(&app.custom_bg_path) {
                    let blurred = if app.backdrop_blur > 0 {
                        img.blur(app.backdrop_blur as f32 * 0.65)
                    } else {
                        img
                    };
                    let rgba = blurred.to_rgba8();
                    let size = [rgba.width() as usize, rgba.height() as usize];
                    let color_img = ColorImage::from_rgba_unmultiplied(size, &rgba.into_raw());
                    self.texture = Some(ctx.load_texture("custom_wallpaper", color_img, TextureOptions::LINEAR));
                    self.cached_path = app.custom_bg_path.clone();
                    self.cached_blur = app.backdrop_blur;
                }
            }
            if let Some(tex) = &self.texture {
                let tex_size = tex.size_vec2();
                let scale = (rect.width() / tex_size.x.max(1.0)).max(rect.height() / tex_size.y.max(1.0));
                let draw_w = tex_size.x * scale;
                let draw_h = tex_size.y * scale;
                let uv = Rect::from_min_max(
                    Pos2::new((draw_w - rect.width()) / (2.0 * draw_w), (draw_h - rect.height()) / (2.0 * draw_h)),
                    Pos2::new(1.0 - (draw_w - rect.width()) / (2.0 * draw_w), 1.0 - (draw_h - rect.height()) / (2.0 * draw_h)),
                );
                painter.image(tex.id(), rect, uv, Color32::WHITE);
            }
        } else if preset == "aurora" {
            paint_soft_glow(painter, Pos2::new(rect.width() * 0.82, rect.height() * 0.14), rect.width() * 0.56, accent_rgb, 68);
            paint_soft_glow(
                painter,
                Pos2::new(rect.width() * 0.16, rect.height() * 0.88),
                rect.width() * 0.48,
                RgbColor { r: 56, g: 189, b: 248 },
                38,
            );
            paint_soft_glow(painter, rect.center(), rect.width() * 0.40, accent_rgb, 22);
        } else if preset == "voxel" {
            paint_voxel_dusk(painter, rect, accent_rgb);
        } else if preset == "midnight" {
            paint_midnight_peak(painter, rect, accent_rgb);
        } else if preset == "graphite" {
            painter.rect_filled(rect, 0.0, Color32::from_rgb(19, 22, 30));
            paint_soft_glow(painter, Pos2::new(rect.width() * 0.2, rect.height() * 0.15), rect.width() * 0.6, RgbColor { r: 45, g: 52, b: 70 }, 30);
        } else if preset == "grid" {
            let step = 32.0;
            let stroke = Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(accent_rgb.r, accent_rgb.g, accent_rgb.b, 22));
            let mut x = rect.min.x;
            while x < rect.max.x {
                painter.line_segment([Pos2::new(x, rect.min.y), Pos2::new(x, rect.max.y)], stroke);
                x += step;
            }
            let mut y = rect.min.y;
            while y < rect.max.y {
                painter.line_segment([Pos2::new(rect.min.x, y), Pos2::new(rect.max.x, y)], stroke);
                y += step;
            }
        }

        // Adjustable contrast scrim so cards stay crisp over any image or scene
        let base_dim = (app.backdrop_dim as f32 / 100.0).clamp(0.25, 0.92);
        let eff_dim = if preset == "aurora" { base_dim * 0.45 } else { base_dim };
        painter.rect_filled(rect, 0.0, Color32::from_rgba_unmultiplied(9, 9, 11, (eff_dim * 255.0) as u8));
    }
}

fn paint_soft_glow(painter: &Painter, center: Pos2, radius: f32, rgb: RgbColor, peak_alpha: u8) {
    let segs: u32 = 40;
    let mut mesh = egui::Mesh::default();
    let mid_alpha = (peak_alpha as f32 * 0.34).round().clamp(0.0, 255.0) as u8;
    let c_center = Color32::from_rgba_unmultiplied(rgb.r, rgb.g, rgb.b, peak_alpha);
    let c_mid = Color32::from_rgba_unmultiplied(rgb.r, rgb.g, rgb.b, mid_alpha);
    let c_edge = Color32::from_rgba_unmultiplied(rgb.r, rgb.g, rgb.b, 0);

    mesh.colored_vertex(center, c_center);
    for i in 0..=segs {
        let ang = (i as f32 / segs as f32) * std::f32::consts::TAU;
        let (s, c) = ang.sin_cos();
        mesh.colored_vertex(Pos2::new(center.x + c * radius * 0.48, center.y + s * radius * 0.48), c_mid);
        mesh.colored_vertex(Pos2::new(center.x + c * radius, center.y + s * radius), c_edge);
    }
    for i in 0..segs {
        let m0 = 1 + i * 2;
        let o0 = m0 + 1;
        let m1 = 1 + (i + 1) * 2;
        let o1 = m1 + 1;
        mesh.add_triangle(0, m0, m1);
        mesh.add_triangle(m0, o0, m1);
        mesh.add_triangle(m1, o0, o1);
    }
    painter.add(Shape::mesh(mesh));
}

fn paint_voxel_dusk(painter: &Painter, rect: Rect, accent: RgbColor) {
    let w = rect.width();
    let h = rect.height();
    painter.rect_filled(rect, 0.0, Color32::from_rgb(16, 17, 34));
    paint_soft_glow(painter, Pos2::new(w * 0.72, h * 0.30), w * 0.40, accent, 85);

    // Blocky square sun
    let sun = Rect::from_min_size(Pos2::new(w * 0.68, h * 0.24), Vec2::splat((w * 0.065).clamp(48.0, 84.0)));
    painter.rect_filled(sun, 4.0, Color32::from_rgba_unmultiplied(accent.r, accent.g, accent.b, 190));

    // Pixel stars
    for &(sx, sy, sz) in &[(0.12, 0.14, 4.0), (0.24, 0.20, 5.0), (0.39, 0.10, 4.0), (0.54, 0.18, 5.0), (0.82, 0.12, 4.0), (0.90, 0.24, 4.0)] {
        painter.rect_filled(
            Rect::from_min_size(Pos2::new(w * sx, h * sy), Vec2::splat(sz)),
            0.0,
            Color32::from_rgba_unmultiplied(250, 250, 250, 90),
        );
    }

    // Stepped voxel skyline ridges
    let steps = [
        (0.00, 0.72, 0.14), (0.14, 0.64, 0.12), (0.26, 0.58, 0.14),
        (0.40, 0.66, 0.14), (0.54, 0.56, 0.16), (0.70, 0.62, 0.15), (0.85, 0.59, 0.16),
    ];
    for (x0, y0, wd) in steps {
        let r = Rect::from_min_max(Pos2::new(w * x0, h * y0), Pos2::new(w * (x0 + wd + 0.005), h));
        painter.rect_filled(r, 0.0, Color32::from_rgb(16, 19, 30));
    }
    let fg = [
        (0.00, 0.84, 0.18), (0.18, 0.78, 0.16), (0.34, 0.85, 0.18),
        (0.52, 0.77, 0.16), (0.68, 0.82, 0.17), (0.85, 0.79, 0.16),
    ];
    for (i, (x0, y0, wd)) in fg.into_iter().enumerate() {
        let r = Rect::from_min_max(Pos2::new(w * x0, h * y0), Pos2::new(w * (x0 + wd + 0.005), h));
        painter.rect_filled(r, 0.0, Color32::from_rgb(10, 12, 18));
        if i % 2 == 1 {
            let cap = Rect::from_min_size(r.min, Vec2::new(r.width(), 5.0));
            painter.rect_filled(cap, 0.0, Color32::from_rgba_unmultiplied(accent.r, accent.g, accent.b, 105));
        }
    }
}

fn paint_midnight_peak(painter: &Painter, rect: Rect, accent: RgbColor) {
    let w = rect.width();
    let h = rect.height();
    painter.rect_filled(rect, 0.0, Color32::from_rgb(9, 13, 24));
    paint_soft_glow(painter, Pos2::new(w * 0.28, h * 0.28), w * 0.45, RgbColor { r: 56, g: 189, b: 248 }, 55);
    paint_soft_glow(painter, Pos2::new(w * 0.34, h * 0.34), w * 0.35, accent, 32);

    let back = vec![
        Pos2::new(0.0, h),
        Pos2::new(0.0, h * 0.67),
        Pos2::new(w * 0.18, h * 0.46),
        Pos2::new(w * 0.36, h * 0.68),
        Pos2::new(w * 0.57, h * 0.40),
        Pos2::new(w * 0.77, h * 0.64),
        Pos2::new(w, h * 0.47),
        Pos2::new(w, h),
    ];
    painter.add(egui::Shape::convex_polygon(back, Color32::from_rgb(13, 17, 27), Stroke::NONE));

    let front = vec![
        Pos2::new(0.0, h),
        Pos2::new(0.0, h * 0.78),
        Pos2::new(w * 0.26, h * 0.60),
        Pos2::new(w * 0.47, h * 0.79),
        Pos2::new(w * 0.68, h * 0.57),
        Pos2::new(w * 0.89, h * 0.76),
        Pos2::new(w, h * 0.68),
        Pos2::new(w, h),
    ];
    painter.add(egui::Shape::convex_polygon(front, Color32::from_rgb(9, 11, 18), Stroke::NONE));
}
