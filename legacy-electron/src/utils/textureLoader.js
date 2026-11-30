const MAX_CACHE = 6;
const imageCache = new Map();
const inflightMap = new Map();

export function clearTextureCache() {
  imageCache.clear();
}

export function normalizeTextureUrl(url) {
  return typeof url === 'string'
    ? url.replace(/^http:\/\/textures\.minecraft\.net/i, 'https://textures.minecraft.net')
    : '';
}

export async function loadTextureImage(url) {
  const safeUrl = normalizeTextureUrl(url);
  if (!safeUrl) throw new Error('Empty texture URL');

  if (imageCache.has(safeUrl)) {
    return imageCache.get(safeUrl);
  }
  if (inflightMap.has(safeUrl)) {
    return inflightMap.get(safeUrl);
  }

  const loadFromSrc = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });

  const promise = (async () => {
    let img = null;
    try {
      img = await loadFromSrc(safeUrl);
    } catch {
      if (window.glaunch?.fetchTexture) {
        const dataUrl = await window.glaunch.fetchTexture(safeUrl);
        if (dataUrl) {
          img = await loadFromSrc(dataUrl);
        }
      }
    }
    if (!img) throw new Error('Failed to load texture');
    if (imageCache.size >= MAX_CACHE) {
      const oldest = imageCache.keys().next().value;
      imageCache.delete(oldest);
    }
    imageCache.set(safeUrl, img);
    return img;
  })();

  inflightMap.set(safeUrl, promise);
  try {
    return await promise;
  } finally {
    inflightMap.delete(safeUrl);
  }
}
