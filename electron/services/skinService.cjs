const fs = require('node:fs');
const path = require('node:path');

function normalizeProfileUrls(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const fixUrl = (u) =>
    typeof u === 'string'
      ? u.replace(/^http:\/\/textures\.minecraft\.net/i, 'https://textures.minecraft.net')
      : u;
  return {
    ...profile,
    skins: Array.isArray(profile.skins)
      ? profile.skins.map((s) => ({ ...s, url: fixUrl(s.url) }))
      : [],
    capes: Array.isArray(profile.capes)
      ? profile.capes.map((c) => ({ ...c, url: fixUrl(c.url) }))
      : []
  };
}

async function getMinecraftProfile(mcAccessToken) {
  const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: {
      Authorization: `Bearer ${mcAccessToken}`,
      Accept: 'application/json'
    }
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch profile (${res.status})`);
  }
  return normalizeProfileUrls(await res.json());
}

async function uploadSkinBuffer(mcAccessToken, buf, fileName = 'skin.png', variant = 'classic') {
  const blob = new Blob([buf], { type: 'image/png' });
  const form = new FormData();
  form.append('variant', variant === 'slim' ? 'slim' : 'classic');
  form.append('file', blob, fileName);

  const res = await fetch('https://api.minecraftservices.com/minecraft/profile/skins', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${mcAccessToken}`
    },
    body: form
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.errorMessage || `Skin upload failed (${res.status}). Ensure the PNG is 64×64 or 64×32.`);
  }
  return normalizeProfileUrls(await res.json());
}

async function uploadSkin(mcAccessToken, filePath, variant = 'classic') {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Selected skin file does not exist.');
  }
  const buf = fs.readFileSync(filePath);
  return uploadSkinBuffer(mcAccessToken, buf, path.basename(filePath), variant);
}

async function setActiveCape(mcAccessToken, capeId) {
  const url = 'https://api.minecraftservices.com/minecraft/profile/capes/active';
  const res = await fetch(url, {
    method: capeId ? 'PUT' : 'DELETE',
    headers: {
      Authorization: `Bearer ${mcAccessToken}`,
      'Content-Type': 'application/json'
    },
    body: capeId ? JSON.stringify({ capeId }) : undefined
  });
  if (!res.ok) {
    throw new Error(`Failed to update cape (${res.status})`);
  }
  return normalizeProfileUrls(await res.json());
}

async function fetchTextureDataUrl(textureUrl) {
  if (!textureUrl) return '';
  const safeUrl = textureUrl.replace(/^http:\/\//i, 'https://');
  const parsed = new URL(safeUrl);
  if (parsed.hostname !== 'textures.minecraft.net') {
    throw new Error('Unsupported texture host');
  }
  const res = await fetch(safeUrl);
  if (!res.ok) throw new Error(`Texture fetch failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || 'image/png';
  return `data:${contentType};base64,${buf.toString('base64')}`;
}

module.exports = {
  getMinecraftProfile,
  uploadSkin,
  uploadSkinBuffer,
  setActiveCape,
  fetchTextureDataUrl,
  normalizeProfileUrls
};
