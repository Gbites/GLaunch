use crate::models::{Account, DecryptedTokens, FreshAuthSession, StoredTokens};
use crate::util::{dpapi_protect, dpapi_unprotect, http_client};
use base64::{engine::general_purpose::{STANDARD as B64, URL_SAFE_NO_PAD as B64_URL}, Engine as _};
use serde_json::{json, Value};

pub const MS_CLIENT_ID: &str = "00000000402b5328";
pub const MS_REDIRECT_URI: &str = "https://login.live.com/oauth20_desktop.srf";
pub const MS_SCOPE: &str = "XboxLive.signin offline_access";

pub fn microsoft_authorize_url() -> String {
    format!(
        "https://login.live.com/oauth20_authorize.srf?client_id={}&response_type=code&redirect_uri={}&scope={}&prompt=select_account",
        urlencoding::encode(MS_CLIENT_ID),
        urlencoding::encode(MS_REDIRECT_URI),
        urlencoding::encode(MS_SCOPE),
    )
}

pub fn extract_oauth_code(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let query = trimmed.split('?').nth(1)?;
        for pair in query.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                if k == "code" {
                    let decoded = urlencoding::decode(v).ok()?.into_owned();
                    if !decoded.is_empty() {
                        return Some(decoded);
                    }
                }
            }
        }
        return None;
    }
    if trimmed.starts_with("M.") && trimmed.len() >= 12 && !trimmed.contains(char::is_whitespace) {
        return Some(trimmed.to_string());
    }
    None
}

pub fn normalize_texture_url(url: &str) -> String {
    if let Some(rest) = url.strip_prefix("http://textures.minecraft.net") {
        format!("https://textures.minecraft.net{rest}")
    } else {
        url.to_string()
    }
}

pub fn format_uuid(raw_id: &str) -> String {
    let clean: String = raw_id.chars().filter(|c| *c != '-').collect();
    if clean.len() != 32 {
        return raw_id.to_string();
    }
    format!(
        "{}-{}-{}-{}-{}",
        &clean[0..8],
        &clean[8..12],
        &clean[12..16],
        &clean[16..20],
        &clean[20..32]
    )
}

pub fn parse_xuid_from_jwt(mc_token: &str) -> String {
    let Some(part) = mc_token.split('.').nth(1) else {
        return "0".to_string();
    };
    let Ok(bytes) = B64_URL.decode(part) else {
        return "0".to_string();
    };
    let Ok(val) = serde_json::from_slice::<Value>(&bytes) else {
        return "0".to_string();
    };
    val["xuid"].as_str().unwrap_or("0").to_string()
}

pub fn encrypt_tokens(tokens: &DecryptedTokens) -> Result<StoredTokens, String> {
    let json = serde_json::to_vec(tokens).map_err(|e| e.to_string())?;
    match dpapi_protect(&json) {
        Ok(cipher) => Ok(StoredTokens {
            encrypted: false,
            encrypted_dpapi: true,
            payload: B64.encode(cipher),
        }),
        Err(_) => Ok(StoredTokens {
            encrypted: false,
            encrypted_dpapi: false,
            payload: B64.encode(json),
        }),
    }
}

pub fn decrypt_tokens(stored: &StoredTokens) -> Option<DecryptedTokens> {
    if stored.payload.is_empty() {
        return None;
    }
    let bytes = B64.decode(&stored.payload).ok()?;
    if stored.encrypted_dpapi {
        let plain = dpapi_unprotect(&bytes).ok()?;
        return serde_json::from_slice::<DecryptedTokens>(&plain).ok();
    }
    if stored.encrypted {
        // Legacy Electron Chromium safeStorage blobs cannot be decrypted outside Chromium.
        return None;
    }
    serde_json::from_slice::<DecryptedTokens>(&bytes).ok()
}

pub fn map_xsts_error(x_err: u64) -> String {
    match x_err {
        2148916233 => "This Microsoft account does not have an Xbox profile. Sign into xbox.com once to create one.".into(),
        2148916235 => "Xbox Live is not available in your country/region.".into(),
        2148916236 | 2148916237 => "This account requires adult verification on Xbox Live.".into(),
        2148916238 => "This is a child account and must be added to a Microsoft Family group by an adult.".into(),
        other => format!("Xbox XSTS authentication failed (code {other})."),
    }
}

async fn exchange_oauth_token(params: &[(&str, &str)]) -> Result<(String, String), String> {
    let client = http_client();
    let mut form = vec![
        ("client_id", MS_CLIENT_ID),
        ("redirect_uri", MS_REDIRECT_URI),
        ("scope", MS_SCOPE),
    ];
    form.extend_from_slice(params);

    let resp = client
        .post("https://login.live.com/oauth20_token.srf")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Microsoft OAuth request error: {e}"))?;

    let status = resp.status();
    let data: Value = resp.json().await.unwrap_or_default();
    let Some(access) = data["access_token"].as_str() else {
        let msg = data["error_description"]
            .as_str()
            .or_else(|| data["error"].as_str())
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("Microsoft OAuth error ({status})"));
        return Err(msg);
    };
    let refresh = data["refresh_token"].as_str().unwrap_or("").to_string();
    Ok((access.to_string(), refresh))
}

async fn authenticate_xbox_and_minecraft(ms_access: &str, ms_refresh: &str) -> Result<Account, String> {
    let client = http_client();

    let xbl_res = client
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .header("Accept", "application/json")
        .json(&json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": format!("d={ms_access}")
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| format!("Xbox Live auth failed: {e}"))?;

    if !xbl_res.status().is_success() {
        return Err(format!("Xbox Live authentication failed ({})", xbl_res.status()));
    }
    let xbl: Value = xbl_res.json().await.map_err(|e| e.to_string())?;
    let xbl_token = xbl["Token"].as_str().ok_or("Xbox Live response missing Token")?;

    let xsts_res = client
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .header("Accept", "application/json")
        .json(&json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbl_token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| format!("Xbox XSTS request failed: {e}"))?;

    let xsts_status = xsts_res.status();
    let xsts: Value = xsts_res.json().await.unwrap_or_default();
    if let Some(xerr) = xsts["XErr"].as_u64() {
        return Err(map_xsts_error(xerr));
    }
    if !xsts_status.is_success() {
        return Err(format!("XSTS authorization failed ({xsts_status})"));
    }

    let uhs = xsts["DisplayClaims"]["xui"]
        .as_array()
        .and_then(|a| a.first())
        .and_then(|v| v["uhs"].as_str())
        .ok_or("Xbox XSTS missing user hash")?;
    let xsts_token = xsts["Token"].as_str().ok_or("Xbox XSTS missing Token")?;

    let mc_res = client
        .post("https://api.minecraftservices.com/authentication/login_with_xbox")
        .header("Accept", "application/json")
        .json(&json!({
            "identityToken": format!("XBL3.0 x={uhs};{xsts_token}")
        }))
        .send()
        .await
        .map_err(|e| format!("Minecraft Xbox login failed: {e}"))?;

    let mc_status = mc_res.status();
    let mc_auth: Value = mc_res.json().await.unwrap_or_default();
    let Some(mc_token) = mc_auth["access_token"].as_str() else {
        let msg = mc_auth["errorMessage"]
            .as_str()
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("Minecraft Xbox login failed ({mc_status})"));
        return Err(msg);
    };

    let prof_res = client
        .get("https://api.minecraftservices.com/minecraft/profile")
        .bearer_auth(mc_token)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Profile load failed: {e}"))?;

    if prof_res.status().as_u16() == 404 {
        return Err("This Microsoft account does not own Minecraft: Java Edition.".into());
    }
    if !prof_res.status().is_success() {
        return Err(format!("Failed loading Minecraft profile ({})", prof_res.status()));
    }

    let profile: Value = prof_res.json().await.map_err(|e| e.to_string())?;
    let uuid = format_uuid(profile["id"].as_str().unwrap_or(""));
    let name = profile["name"].as_str().unwrap_or("Player").to_string();
    let xuid = parse_xuid_from_jwt(mc_token);
    let expires_in = mc_auth["expires_in"].as_u64().unwrap_or(86400);
    let now_ms = chrono::Utc::now().timestamp_millis().max(0) as u64;
    let expires_at = now_ms + expires_in * 1000;

    let active_skin = profile["skins"]
        .as_array()
        .and_then(|skins| {
            skins
                .iter()
                .find(|s| s["state"].as_str() == Some("ACTIVE"))
                .or_else(|| skins.first())
        })
        .and_then(|s| s["url"].as_str())
        .map(normalize_texture_url)
        .unwrap_or_default();

    let tokens = encrypt_tokens(&DecryptedTokens {
        mc_access_token: mc_token.to_string(),
        ms_refresh_token: ms_refresh.to_string(),
    })?;

    Ok(Account {
        id: format!("msa:{uuid}"),
        kind: "msa".to_string(),
        name,
        uuid,
        xuid,
        skin_url: active_skin,
        expires_at,
        tokens: Some(tokens),
    })
}

pub async fn complete_microsoft_oauth(code_or_url: &str) -> Result<Account, String> {
    let code = extract_oauth_code(code_or_url).ok_or_else(|| {
        "Paste the full redirect URL from your browser (https://login.live.com/oauth20_desktop.srf?code=...)".to_string()
    })?;
    let (access, refresh) = exchange_oauth_token(&[
        ("code", code.as_str()),
        ("grant_type", "authorization_code"),
    ])
    .await?;
    authenticate_xbox_and_minecraft(&access, &refresh).await
}

pub async fn ensure_fresh_minecraft_session(account: &Account) -> Result<FreshAuthSession, String> {
    if account.kind != "msa" {
        return Err("Not a Microsoft account.".into());
    }
    let stored = account
        .tokens
        .as_ref()
        .ok_or_else(|| format!("Session expired for {}. Please sign in with Microsoft again.", account.name))?;

    let decrypted = decrypt_tokens(stored)
        .ok_or_else(|| format!("Session expired for {}. Please sign in with Microsoft again.", account.name))?;

    let now_ms = chrono::Utc::now().timestamp_millis().max(0) as u64;
    if !decrypted.mc_access_token.is_empty() && account.expires_at > now_ms + 5 * 60 * 1000 {
        return Ok(FreshAuthSession {
            updated_account: None,
            mc_access_token: decrypted.mc_access_token,
            uuid: account.uuid.clone(),
            xuid: if account.xuid.is_empty() { "0".into() } else { account.xuid.clone() },
            name: account.name.clone(),
        });
    }

    if decrypted.ms_refresh_token.is_empty() {
        return Err(format!("Refresh token missing for {}. Please sign in with Microsoft again.", account.name));
    }

    let (new_access, new_refresh) = exchange_oauth_token(&[
        ("refresh_token", decrypted.ms_refresh_token.as_str()),
        ("grant_type", "refresh_token"),
    ])
    .await?;

    let keep_refresh = if new_refresh.is_empty() {
        decrypted.ms_refresh_token
    } else {
        new_refresh
    };
    let updated = authenticate_xbox_and_minecraft(&new_access, &keep_refresh).await?;
    let fresh_dec = updated
        .tokens
        .as_ref()
        .and_then(decrypt_tokens)
        .ok_or("Failed decrypting refreshed token")?;

    Ok(FreshAuthSession {
        mc_access_token: fresh_dec.mc_access_token,
        uuid: updated.uuid.clone(),
        xuid: updated.xuid.clone(),
        name: updated.name.clone(),
        updated_account: Some(updated),
    })
}
