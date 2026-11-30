use crate::auth::normalize_texture_url;
use crate::models::McProfile;
use crate::util::http_client;
use reqwest::multipart::{Form, Part};
use serde_json::json;

fn normalize_profile(mut p: McProfile) -> McProfile {
    for s in &mut p.skins {
        if let Some(u) = &mut s.url {
            *u = normalize_texture_url(u);
        }
    }
    for c in &mut p.capes {
        if let Some(u) = &mut c.url {
            *u = normalize_texture_url(u);
        }
    }
    p
}

pub async fn get_minecraft_profile(mc_access_token: &str) -> Result<McProfile, String> {
    let resp = http_client()
        .get("https://api.minecraftservices.com/minecraft/profile")
        .bearer_auth(mc_access_token)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Profile request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Failed to fetch profile ({})", resp.status()));
    }
    let profile: McProfile = resp.json().await.map_err(|e| e.to_string())?;
    Ok(normalize_profile(profile))
}

pub async fn upload_skin_bytes(
    mc_access_token: &str,
    png_bytes: Vec<u8>,
    file_name: &str,
    variant: &str,
) -> Result<McProfile, String> {
    let var = if variant.eq_ignore_ascii_case("slim") {
        "slim"
    } else {
        "classic"
    };
    let file_part = Part::bytes(png_bytes)
        .file_name(file_name.to_string())
        .mime_str("image/png")
        .map_err(|e| e.to_string())?;

    let form = Form::new().text("variant", var.to_string()).part("file", file_part);

    let resp = http_client()
        .post("https://api.minecraftservices.com/minecraft/profile/skins")
        .bearer_auth(mc_access_token)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Skin upload failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        let v: serde_json::Value = resp.json().await.unwrap_or_default();
        let msg = v["errorMessage"]
            .as_str()
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("Skin upload failed ({status}). Ensure PNG is 64x64 or 64x32."));
        return Err(msg);
    }
    let profile: McProfile = resp.json().await.map_err(|e| e.to_string())?;
    Ok(normalize_profile(profile))
}

pub async fn set_active_cape(mc_access_token: &str, cape_id: Option<&str>) -> Result<McProfile, String> {
    let url = "https://api.minecraftservices.com/minecraft/profile/capes/active";
    let client = http_client();
    let req = if let Some(cid) = cape_id.filter(|s| !s.is_empty()) {
        client
            .put(url)
            .bearer_auth(mc_access_token)
            .json(&json!({ "capeId": cid }))
    } else {
        client.delete(url).bearer_auth(mc_access_token)
    };

    let resp = req.send().await.map_err(|e| format!("Cape update failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Failed to update cape ({})", resp.status()));
    }
    let profile: McProfile = resp.json().await.map_err(|e| e.to_string())?;
    Ok(normalize_profile(profile))
}

pub async fn fetch_texture_bytes(url: &str) -> Result<Vec<u8>, String> {
    let safe_url = normalize_texture_url(url);
    if !safe_url.starts_with("https://textures.minecraft.net/") {
        return Err("Unsupported texture host".into());
    }
    let resp = http_client()
        .get(&safe_url)
        .send()
        .await
        .map_err(|e| format!("Texture download error: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Texture download failed ({})", resp.status()));
    }
    resp.bytes().await.map(|b| b.to_vec()).map_err(|e| e.to_string())
}
