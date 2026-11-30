use crate::models::{AppearanceSettings, RgbColor};
use crate::ui::theme::{accent_fg, clamp_byte, hairline_stroke, hsv_to_rgb, rgb_to_hsv, BG_ROOT, TEXT_MUTED, TEXT_PRIMARY, TEXT_SUB};
use egui::{Color32, ColorImage, CornerRadius, Painter, Pos2, Rect, Sense, Shape, Stroke, TextureHandle, TextureOptions, Ui, Vec2};
use image::RgbaImage;
use std::collections::HashMap;

pub const BLOCK_ICON_PRESETS: &[(&str, &str)] = &[
    ("block:grass", "Grass Block"),
    ("block:diamond", "Diamond Ore"),
    ("block:emerald", "Emerald Ore"),
    ("block:redstone", "Redstone Ore"),
    ("block:obsidian", "Obsidian"),
    ("block:planks", "Oak Planks"),
    ("block:endstone", "End Stone"),
    ("block:magma", "Magma Block"),
];

pub fn draw_block_icon(painter: &Painter, rect: Rect, preset_id: &str) {
    let cell = rect.width() / 8.0;
    let fill_px = |x: f32, y: f32, w: f32, h: f32, col: Color32| {
        let r = Rect::from_min_size(
            Pos2::new(rect.min.x + x * cell, rect.min.y + y * cell),
            Vec2::new(w * cell, h * cell),
        );
        painter.rect_filled(r, 0.0, col);
    };
    let hex = |r: u8, g: u8, b: u8| Color32::from_rgb(r, g, b);

    match preset_id {
        "block:diamond" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(82, 82, 91));
            fill_px(0.0, 0.0, 2.0, 1.0, hex(99, 99, 110));
            fill_px(5.0, 1.0, 2.0, 1.0, hex(68, 68, 76));
            fill_px(1.0, 1.0, 2.0, 1.0, hex(34, 211, 238));
            fill_px(5.0, 2.0, 1.0, 2.0, hex(103, 232, 249));
            fill_px(2.0, 4.0, 2.0, 1.0, hex(6, 182, 212));
            fill_px(1.0, 6.0, 1.0, 1.0, hex(103, 232, 249));
            fill_px(5.0, 5.0, 2.0, 2.0, hex(34, 211, 238));
        }
        "block:emerald" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(82, 82, 91));
            fill_px(2.0, 1.0, 1.0, 2.0, hex(34, 197, 94));
            fill_px(5.0, 1.0, 2.0, 2.0, hex(74, 222, 128));
            fill_px(1.0, 5.0, 2.0, 2.0, hex(22, 163, 74));
            fill_px(5.0, 5.0, 1.0, 1.0, hex(74, 222, 128));
            fill_px(4.0, 3.0, 1.0, 1.0, hex(34, 197, 94));
        }
        "block:redstone" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(82, 82, 91));
            fill_px(1.0, 1.0, 1.0, 1.0, hex(239, 68, 68));
            fill_px(4.0, 2.0, 2.0, 1.0, hex(248, 113, 113));
            fill_px(2.0, 3.0, 1.0, 2.0, hex(220, 38, 38));
            fill_px(6.0, 4.0, 1.0, 2.0, hex(239, 68, 68));
            fill_px(1.0, 6.0, 2.0, 1.0, hex(248, 113, 113));
        }
        "block:obsidian" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(20, 17, 30));
            fill_px(1.0, 0.0, 2.0, 1.0, hex(46, 16, 101));
            fill_px(5.0, 1.0, 2.0, 2.0, hex(59, 7, 100));
            fill_px(3.0, 2.0, 1.0, 1.0, hex(109, 40, 217));
            fill_px(4.0, 5.0, 2.0, 2.0, hex(46, 16, 101));
            fill_px(0.0, 6.0, 2.0, 2.0, hex(59, 7, 100));
        }
        "block:planks" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(161, 110, 63));
            fill_px(0.0, 0.0, 8.0, 1.0, hex(182, 128, 77));
            fill_px(0.0, 2.0, 8.0, 1.0, hex(125, 82, 43));
            fill_px(0.0, 5.0, 8.0, 1.0, hex(125, 82, 43));
            fill_px(6.0, 3.0, 1.0, 2.0, hex(125, 82, 43));
        }
        "block:endstone" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(227, 221, 167));
            fill_px(1.0, 1.0, 2.0, 1.0, hex(203, 195, 138));
            fill_px(5.0, 2.0, 2.0, 1.0, hex(182, 174, 117));
            fill_px(2.0, 4.0, 2.0, 2.0, hex(203, 195, 138));
        }
        "block:magma" => {
            fill_px(0.0, 0.0, 8.0, 8.0, hex(59, 29, 26));
            fill_px(1.0, 1.0, 2.0, 1.0, hex(234, 88, 12));
            fill_px(5.0, 0.0, 2.0, 2.0, hex(249, 115, 22));
            fill_px(3.0, 3.0, 2.0, 2.0, hex(250, 204, 21));
            fill_px(0.0, 4.0, 2.0, 2.0, hex(220, 38, 38));
        }
        _ => {
            // Grass Block
            fill_px(0.0, 0.0, 8.0, 8.0, hex(123, 84, 52));
            fill_px(1.0, 3.0, 1.0, 1.0, hex(99, 66, 39));
            fill_px(5.0, 4.0, 2.0, 1.0, hex(99, 66, 39));
            fill_px(0.0, 0.0, 8.0, 2.0, hex(85, 166, 48));
            fill_px(0.0, 0.0, 3.0, 1.0, hex(112, 194, 71));
            fill_px(5.0, 0.0, 2.0, 1.0, hex(112, 194, 71));
            fill_px(0.0, 2.0, 2.0, 1.0, hex(70, 140, 37));
            fill_px(6.0, 2.0, 2.0, 1.0, hex(70, 140, 37));
        }
    }
    painter.rect_stroke(rect, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
}

#[derive(Default)]
pub struct TextureCache {
    textures: HashMap<String, Option<TextureHandle>>,
    raw_images: HashMap<String, Option<RgbaImage>>,
}

impl TextureCache {
    pub fn get_or_decode_data_url(&mut self, ctx: &egui::Context, key: &str, data_url: &str) -> Option<&TextureHandle> {
        if !self.textures.contains_key(key) {
            let loaded = crate::util::decode_base64_data_url(data_url)
                .and_then(|bytes| image::load_from_memory(&bytes).ok())
                .map(|img| {
                    let rgba = img.to_rgba8();
                    let sz = [rgba.width() as usize, rgba.height() as usize];
                    let ci = ColorImage::from_rgba_unmultiplied(sz, &rgba.into_raw());
                    ctx.load_texture(key, ci, TextureOptions::NEAREST)
                });
            self.textures.insert(key.to_string(), loaded);
        }
        self.textures.get(key).and_then(|v| v.as_ref())
    }

    pub fn insert_bytes(&mut self, ctx: &egui::Context, key: &str, bytes: &[u8]) {
        let img = image::load_from_memory(bytes).ok().map(|i| i.to_rgba8());
        if let Some(rgba) = img {
            let sz = [rgba.width() as usize, rgba.height() as usize];
            let ci = ColorImage::from_rgba_unmultiplied(sz, rgba.as_raw());
            let tex = ctx.load_texture(key, ci, TextureOptions::NEAREST);
            self.raw_images.insert(key.to_string(), Some(rgba));
            self.textures.insert(key.to_string(), Some(tex));
        } else {
            self.raw_images.insert(key.to_string(), None);
            self.textures.insert(key.to_string(), None);
        }
    }

    pub fn get_rgba(&self, key: &str) -> Option<&RgbaImage> {
        self.raw_images.get(key).and_then(|v| v.as_ref())
    }

    pub fn has_key(&self, key: &str) -> bool {
        self.textures.contains_key(key)
    }

    pub fn clear_key(&mut self, key: &str) {
        self.textures.remove(key);
        self.raw_images.remove(key);
    }
}

pub fn draw_instance_icon(
    ui: &mut Ui,
    cache: &mut TextureCache,
    icon_url: &str,
    size: f32,
) -> Rect {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(size), Sense::hover());
    if icon_url.is_empty() || icon_url.starts_with("block:") {
        draw_block_icon(ui.painter(), rect, if icon_url.is_empty() { "block:grass" } else { icon_url });
    } else if icon_url.starts_with("data:") {
        let key = format!("icon:{:x}", crc_hash(icon_url));
        if let Some(tex) = cache.get_or_decode_data_url(ui.ctx(), &key, icon_url) {
            ui.painter().image(tex.id(), rect, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
            ui.painter().rect_stroke(rect, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
        } else {
            draw_block_icon(ui.painter(), rect, "block:grass");
        }
    } else {
        draw_block_icon(ui.painter(), rect, "block:grass");
    }
    rect
}

fn crc_hash(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

pub fn draw_player_head_from_skin(painter: &Painter, rect: Rect, skin: Option<&RgbaImage>, accent: Color32) {
    if let Some(img) = skin {
        let w = img.width();
        let h = img.height();
        if w >= 64 && h >= 32 {
            let cw = rect.width() / 8.0;
            let ch = rect.height() / 8.0;
            for py in 0..8 {
                for px in 0..8 {
                    let base = img.get_pixel(8 + px, 8 + py);
                    let mut col = Color32::from_rgba_unmultiplied(base[0], base[1], base[2], base[3]);
                    if w >= 64 && h >= 32 {
                        let ov = img.get_pixel(40 + px, 8 + py);
                        if ov[3] > 20 {
                            col = Color32::from_rgba_unmultiplied(ov[0], ov[1], ov[2], ov[3]);
                        }
                    }
                    let cell = Rect::from_min_size(
                        Pos2::new(rect.min.x + px as f32 * cw, rect.min.y + py as f32 * ch),
                        Vec2::new(cw + 0.5, ch + 0.5),
                    );
                    painter.rect_filled(cell, 0.0, col);
                }
            }
            painter.rect_stroke(rect, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
            return;
        }
    }

    // Crisp fallback Steve/pixel avatar
    painter.rect_filled(rect, 3.0, Color32::from_rgb(24, 24, 27));
    let cell = rect.width() / 8.0;
    let px = |x: f32, y: f32, w: f32, h: f32, col: Color32| {
        painter.rect_filled(
            Rect::from_min_size(Pos2::new(rect.min.x + x * cell, rect.min.y + y * cell), Vec2::new(w * cell, h * cell)),
            0.0,
            col,
        );
    };
    px(1.0, 1.0, 6.0, 6.0, Color32::from_rgb(228, 228, 231));
    px(2.0, 3.0, 1.5, 1.5, accent);
    px(4.5, 3.0, 1.5, 1.5, accent);
    px(2.5, 5.5, 3.0, 1.0, Color32::from_rgb(63, 63, 70));
    painter.rect_stroke(rect, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
}

#[derive(Clone, Copy)]
struct Vec3 {
    x: f32,
    y: f32,
    z: f32,
}

impl Vec3 {
    fn rotate(self, pitch_deg: f32, yaw_deg: f32) -> Self {
        let (sy, cy) = yaw_deg.to_radians().sin_cos();
        let (sp, cp) = pitch_deg.to_radians().sin_cos();
        // Yaw around Y
        let x1 = self.x * cy + self.z * sy;
        let z1 = -self.x * sy + self.z * cy;
        // Pitch around X
        let y2 = self.y * cp - z1 * sp;
        let z2 = self.y * sp + z1 * cp;
        Self { x: x1, y: y2, z: z2 }
    }
}

struct ProjectedQuad {
    pts: [Pos2; 4],
    z_avg: f32,
    color: Color32,
}

/// Interactive Pure-Rust 3D Minecraft character & cape viewer drawn via painter's Z-sorted quads
pub fn draw_3d_skin_viewer(
    ui: &mut Ui,
    skin: Option<&RgbaImage>,
    cape: Option<&RgbaImage>,
    variant: &str,
    rot_x: &mut f32,
    rot_y: &mut f32,
) {
    let size = Vec2::new(220.0, 265.0);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::drag());
    ui.painter().rect_filled(rect, 6.0, BG_ROOT);
    ui.painter().rect_stroke(rect, 6.0, hairline_stroke(), egui::StrokeKind::Inside);

    if resp.dragged() {
        let delta = resp.drag_delta();
        *rot_y += delta.x * 0.85;
        *rot_x = (*rot_x - delta.y * 0.65).clamp(-55.0, 55.0);
    }

    let Some(img) = skin else {
        ui.painter().text(
            rect.center(),
            egui::Align2::CENTER_CENTER,
            "No skin texture",
            egui::FontId::monospace(11.0),
            TEXT_MUTED,
        );
        return;
    };

    let is_slim = variant.eq_ignore_ascii_case("slim");
    let has_64 = img.height() >= 64;
    let aw = if is_slim { 3.0 } else { 4.0 };
    let scale = 6.0;
    let center = Pos2::new(rect.center().x, rect.center().y + 6.0);

    let mut quads: Vec<ProjectedQuad> = Vec::with_capacity(600);

    let sample = |tex: &RgbaImage, u: u32, v: u32| -> Color32 {
        if u < tex.width() && v < tex.height() {
            let p = tex.get_pixel(u, v);
            Color32::from_rgba_unmultiplied(p[0], p[1], p[2], p[3])
        } else {
            Color32::TRANSPARENT
        }
    };

    // Helper: emit a textured box divided cleanly at pixel resolution along its visible faces
    let mut push_box = |cx: f32,
                        cy: f32,
                        cz: f32,
                        bx: f32,
                        by: f32,
                        bz: f32,
                        uv_front: (u32, u32),
                        uv_back: (u32, u32),
                        uv_left: (u32, u32),
                        uv_right: (u32, u32),
                        uv_top: (u32, u32),
                        ov_front: Option<(u32, u32)>,
                        ov_back: Option<(u32, u32)>,
                        tex: &RgbaImage| {
        let hx = bx * 0.5;
        let hy = by * 0.5;
        let hz = bz * 0.5;

        let proj = |p: Vec3| -> (Pos2, f32) {
            let r = p.rotate(*rot_x, *rot_y);
            let persp = 1.0 / (1.0 - r.z * 0.012);
            (
                Pos2::new(center.x + r.x * scale * persp, center.y + r.y * scale * persp),
                r.z,
            )
        };

        let mut emit_face = |base_origin: Vec3, du: Vec3, dv: Vec3, cols: u32, rows: u32, uv: (u32, u32), ov: Option<(u32, u32)>, normal: Vec3| {
            let rn = normal.rotate(*rot_x, *rot_y);
            if rn.z <= -0.05 {
                return; // backface culled
            }
            for row in 0..rows {
                for col in 0..cols {
                    let mut c = sample(tex, uv.0 + col, uv.1 + row);
                    if let Some(ov_uv) = ov {
                        let o = sample(tex, ov_uv.0 + col, ov_uv.1 + row);
                        if o.a() > 25 {
                            c = o;
                        }
                    }
                    if c.a() < 16 {
                        continue;
                    }
                    let u0 = col as f32;
                    let v0 = row as f32;
                    let p00 = Vec3 {
                        x: base_origin.x + du.x * u0 + dv.x * v0,
                        y: base_origin.y + du.y * u0 + dv.y * v0,
                        z: base_origin.z + du.z * u0 + dv.z * v0,
                    };
                    let p10 = Vec3 {
                        x: p00.x + du.x,
                        y: p00.y + du.y,
                        z: p00.z + du.z,
                    };
                    let p11 = Vec3 {
                        x: p10.x + dv.x,
                        y: p10.y + dv.y,
                        z: p10.z + dv.z,
                    };
                    let p01 = Vec3 {
                        x: p00.x + dv.x,
                        y: p00.y + dv.y,
                        z: p00.z + dv.z,
                    };
                    let (a, za) = proj(p00);
                    let (b, zb) = proj(p10);
                    let (c2, zc) = proj(p11);
                    let (d, zd) = proj(p01);
                    // Subtle face shading
                    let shade = (0.78 + rn.z.clamp(0.0, 1.0) * 0.22).clamp(0.75, 1.0);
                    let col_shaded = Color32::from_rgb(
                        (c.r() as f32 * shade) as u8,
                        (c.g() as f32 * shade) as u8,
                        (c.b() as f32 * shade) as u8,
                    );
                    quads.push(ProjectedQuad {
                        pts: [a, b, c2, d],
                        z_avg: (za + zb + zc + zd) * 0.25,
                        color: col_shaded,
                    });
                }
            }
        };

        // Front (+Z), Back (-Z), Right (-X), Left (+X), Top (-Y)
        emit_face(
            Vec3 { x: cx - hx, y: cy - hy, z: cz + hz },
            Vec3 { x: 1.0, y: 0.0, z: 0.0 },
            Vec3 { x: 0.0, y: 1.0, z: 0.0 },
            bx as u32,
            by as u32,
            uv_front,
            ov_front,
            Vec3 { x: 0.0, y: 0.0, z: 1.0 },
        );
        emit_face(
            Vec3 { x: cx + hx, y: cy - hy, z: cz - hz },
            Vec3 { x: -1.0, y: 0.0, z: 0.0 },
            Vec3 { x: 0.0, y: 1.0, z: 0.0 },
            bx as u32,
            by as u32,
            uv_back,
            ov_back,
            Vec3 { x: 0.0, y: 0.0, z: -1.0 },
        );
        emit_face(
            Vec3 { x: cx - hx, y: cy - hy, z: cz - hz },
            Vec3 { x: 0.0, y: 0.0, z: 1.0 },
            Vec3 { x: 0.0, y: 1.0, z: 0.0 },
            bz as u32,
            by as u32,
            uv_right,
            None,
            Vec3 { x: -1.0, y: 0.0, z: 0.0 },
        );
        emit_face(
            Vec3 { x: cx + hx, y: cy - hy, z: cz + hz },
            Vec3 { x: 0.0, y: 0.0, z: -1.0 },
            Vec3 { x: 0.0, y: 1.0, z: 0.0 },
            bz as u32,
            by as u32,
            uv_left,
            None,
            Vec3 { x: 1.0, y: 0.0, z: 0.0 },
        );
        emit_face(
            Vec3 { x: cx - hx, y: cy - hy, z: cz - hz },
            Vec3 { x: 1.0, y: 0.0, z: 0.0 },
            Vec3 { x: 0.0, y: 0.0, z: 1.0 },
            bx as u32,
            bz as u32,
            uv_top,
            None,
            Vec3 { x: 0.0, y: -1.0, z: 0.0 },
        );
    };

    // Head (8x8x8) at y=-10
    push_box(0.0, -10.0, 0.0, 8.0, 8.0, 8.0, (8, 8), (24, 8), (16, 8), (0, 8), (8, 0), Some((40, 8)), Some((56, 8)), img);
    // Torso (8x12x4) at y=0
    push_box(0.0, 0.0, 0.0, 8.0, 12.0, 4.0, (20, 20), (32, 20), (28, 20), (16, 20), (20, 16), has_64.then_some((20, 36)), has_64.then_some((32, 36)), img);
    // Right arm
    let arm_off = 4.0 + aw * 0.5;
    let aw_u = aw as u32;
    push_box(-arm_off, 0.0, 0.0, aw, 12.0, 4.0, (44, 20), (48 + aw_u, 20), (48, 20), (40, 20), (44, 16), has_64.then_some((44, 36)), has_64.then_some((48 + aw_u, 36)), img);
    // Left arm
    let (laf, lab, lao_f, lao_b) = if has_64 {
        ((36, 52), (40 + aw_u, 52), Some((52, 52)), Some((56 + aw_u, 52)))
    } else {
        ((44, 20), (48 + aw_u, 20), None, None)
    };
    push_box(arm_off, 0.0, 0.0, aw, 12.0, 4.0, laf, lab, (48, 20), (40, 20), (44, 16), lao_f, lao_b, img);
    // Right leg
    push_box(-2.0, 12.0, 0.0, 4.0, 12.0, 4.0, (4, 20), (12, 20), (8, 20), (0, 20), (4, 16), has_64.then_some((4, 36)), has_64.then_some((12, 36)), img);
    // Left leg
    let (llf, llb, llo_f, llo_b) = if has_64 {
        ((20, 52), (28, 52), Some((4, 52)), Some((12, 52)))
    } else {
        ((4, 20), (12, 20), None, None)
    };
    push_box(2.0, 12.0, 0.0, 4.0, 12.0, 4.0, llf, llb, (8, 20), (0, 20), (4, 16), llo_f, llo_b, img);

    // Optional Cape on back (-Z)
    if let Some(c_img) = cape {
        push_box(0.0, 2.0, -2.6, 10.0, 16.0, 1.0, (1, 1), (1, 1), (0, 1), (11, 1), (1, 0), None, None, c_img);
    }

    quads.sort_by(|a, b| a.z_avg.partial_cmp(&b.z_avg).unwrap_or(std::cmp::Ordering::Equal));
    for q in quads {
        ui.painter().add(Shape::convex_polygon(q.pts.to_vec(), q.color, Stroke::NONE));
    }

    ui.painter().text(
        Pos2::new(rect.center().x, rect.max.y - 10.0),
        egui::Align2::CENTER_CENTER,
        "DRAG TO ROTATE 3D",
        egui::FontId::monospace(9.5),
        TEXT_MUTED,
    );
}

pub fn draw_color_wheel_panel(
    ui: &mut Ui,
    app: &mut AppearanceSettings,
    theme_input: &mut String,
    theme_msg: &mut String,
    accent: Color32,
) -> bool {
    let mut changed = false;

    egui::Frame::NONE
        .fill(crate::ui::theme::card_fill(app))
        .stroke(hairline_stroke())
        .corner_radius(CornerRadius::same(crate::ui::theme::corner_radius(app) as u8))
        .inner_margin(14.0)
        .show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(egui::RichText::new("Color Picker & Dynamic RGB").strong().size(13.0).color(TEXT_PRIMARY));
                    ui.label(egui::RichText::new("Customize accent color, wheel hue or RGB cycling").size(11.0).color(TEXT_MUTED));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    for (id, label) in [("rgb", "Dynamic RGB"), ("custom", "Custom"), ("monochrome", "Mono")] {
                        let active = app.color_mode == id;
                        let fill = if active { accent } else { BG_ROOT };
                        let fg = if active { accent_fg(app.rgb) } else { TEXT_SUB };
                        if ui.add(egui::Button::new(egui::RichText::new(label).size(11.0).color(fg)).fill(fill)).clicked() {
                            app.color_mode = id.to_string();
                            changed = true;
                        }
                    }
                });
            });

            ui.add_space(10.0);

            ui.horizontal(|ui| {
                // Render silky-smooth HSV color wheel via continuous vertex-colored Mesh
                let wheel_size = 116.0;
                let (w_rect, w_resp) = ui.allocate_exact_size(Vec2::splat(wheel_size), Sense::click_and_drag());
                let center = w_rect.center();
                let radius = wheel_size * 0.46;
                let (_, _, val) = rgb_to_hsv(app.rgb);
                let v_eff = val.max(0.25);

                let rings: u32 = 8;
                let segs: u32 = 48;
                let mut mesh = egui::Mesh::default();
                let center_c = hsv_to_rgb(0.0, 0.0, v_eff);
                mesh.colored_vertex(center, Color32::from_rgb(center_c.r, center_c.g, center_c.b));
                for r_i in 1..=rings {
                    let sat = r_i as f32 / rings as f32;
                    let rr = sat * radius;
                    for s_i in 0..=segs {
                        let hue = (s_i as f32 / segs as f32) * 360.0;
                        let ang = hue.to_radians();
                        let c = hsv_to_rgb(hue, sat, v_eff);
                        mesh.colored_vertex(
                            Pos2::new(center.x + ang.cos() * rr, center.y + ang.sin() * rr),
                            Color32::from_rgb(c.r, c.g, c.b),
                        );
                    }
                }
                let stride = segs + 1;
                for s_i in 0..segs {
                    mesh.add_triangle(0, 1 + s_i, 1 + s_i + 1);
                }
                for r_i in 1..rings {
                    let row0 = 1 + (r_i - 1) * stride;
                    let row1 = 1 + r_i * stride;
                    for s_i in 0..segs {
                        mesh.add_triangle(row0 + s_i, row1 + s_i, row0 + s_i + 1);
                        mesh.add_triangle(row0 + s_i + 1, row1 + s_i, row1 + s_i + 1);
                    }
                }
                ui.painter().add(Shape::mesh(mesh));
                ui.painter().circle_stroke(center, radius, hairline_stroke());

                if w_resp.clicked() || w_resp.dragged() {
                    if let Some(pos) = w_resp.interact_pointer_pos() {
                        let dx = pos.x - center.x;
                        let dy = pos.y - center.y;
                        let dist = (dx * dx + dy * dy).sqrt().min(radius);
                        let sat = (dist / radius).clamp(0.0, 1.0);
                        let mut hue = dy.atan2(dx).to_degrees();
                        if hue < 0.0 {
                            hue += 360.0;
                        }
                        app.color_mode = "custom".into();
                        app.rgb = hsv_to_rgb(hue, sat, val.max(0.2));
                        changed = true;
                    }
                }

                // Indicator knob
                let (h_cur, s_cur, _) = rgb_to_hsv(app.rgb);
                let ang = h_cur.to_radians();
                let knob = Pos2::new(center.x + ang.cos() * s_cur * radius, center.y + ang.sin() * s_cur * radius);
                ui.painter().circle_stroke(knob, 5.5, Stroke::new(2.0_f32, Color32::WHITE));

                ui.add_space(12.0);

                ui.vertical(|ui| {
                    // RGB numeric sliders
                    let mut r_val = app.rgb.r as i32;
                    let mut g_val = app.rgb.g as i32;
                    let mut b_val = app.rgb.b as i32;

                    for (lbl, v) in [("R", &mut r_val), ("G", &mut g_val), ("B", &mut b_val)] {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new(lbl).monospace().size(11.0).color(TEXT_MUTED));
                            if ui.add(egui::Slider::new(v, 0..=255).show_value(true)).changed() {
                                app.color_mode = "custom".into();
                                changed = true;
                            }
                        });
                    }
                    if changed {
                        app.rgb = RgbColor {
                            r: clamp_byte(r_val),
                            g: clamp_byte(g_val),
                            b: clamp_byte(b_val),
                        };
                    }

                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Presets:").size(11.0).color(TEXT_MUTED));
                        for (r, g, b) in [(227, 2, 0), (34, 211, 238), (34, 197, 94), (168, 85, 247), (250, 204, 21), (250, 250, 250)] {
                            let (sr, resp) = ui.allocate_exact_size(Vec2::splat(16.0), Sense::click());
                            ui.painter().rect_filled(sr, 3.0, Color32::from_rgb(r, g, b));
                            ui.painter().rect_stroke(sr, 3.0, hairline_stroke(), egui::StrokeKind::Inside);
                            if resp.clicked() {
                                app.color_mode = if (r, g, b) == (250, 250, 250) { "monochrome" } else { "custom" }.into();
                                app.rgb = RgbColor { r, g, b };
                                changed = true;
                            }
                        }
                    });

                    if app.color_mode == "rgb" {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new("Cycle Speed").size(11.0).color(TEXT_MUTED));
                            if ui.add(egui::Slider::new(&mut app.rgb_speed, 0.2..=4.0).suffix("x")).changed() {
                                changed = true;
                            }
                        });
                    }
                });
            });

            ui.add_space(8.0);
            ui.separator();
            ui.add_space(6.0);

            // Shareable Theme Code Copy & Import
            let current_code = crate::config::encode_theme_string(app);
            ui.horizontal(|ui| {
                ui.label(egui::RichText::new("Theme Code:").monospace().size(10.5).color(TEXT_MUTED));
                if ui.button("Copy Code").clicked() {
                    ui.ctx().copy_text(current_code);
                    *theme_msg = "Copied GLAUNCH theme code!".into();
                }
                ui.add(egui::TextEdit::singleline(theme_input).desired_width(180.0).hint_text("Paste GLAUNCH:... code"));
                if ui.button("Apply").clicked() {
                    if let Some(decoded) = crate::config::decode_theme_string(theme_input) {
                        let keep_preset = app.backdrop_preset.clone();
                        let keep_path = app.custom_bg_path.clone();
                        let keep_dim = app.backdrop_dim;
                        let keep_blur = app.backdrop_blur;
                        *app = decoded;
                        app.backdrop_preset = keep_preset;
                        app.custom_bg_path = keep_path;
                        app.backdrop_dim = keep_dim;
                        app.backdrop_blur = keep_blur;
                        *theme_msg = "Theme imported!".into();
                        changed = true;
                    } else {
                        *theme_msg = "Invalid GLAUNCH theme code".into();
                    }
                }
                if !theme_msg.is_empty() {
                    ui.label(egui::RichText::new(theme_msg.as_str()).size(10.5).color(accent));
                }
            });
        });

    changed
}
