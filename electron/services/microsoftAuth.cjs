const { BrowserWindow, safeStorage } = require('electron');

const CLIENT_ID = '00000000402b5328';
const REDIRECT_URI = 'https://login.live.com/oauth20_desktop.srf';
const SCOPE = 'XboxLive.signin offline_access';

function normalizeTextureUrl(url) {
  return typeof url === 'string' ? url.replace(/^http:\/\/textures\.minecraft\.net/i, 'https://textures.minecraft.net') : '';
}

function formatUuid(rawId) {
  const clean = String(rawId || '').replace(/-/g, '');
  if (clean.length !== 32) return rawId;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

function parseXuidFromJwt(mcToken) {
  try {
    const parts = mcToken.split('.');
    if (parts.length < 2) return '0';
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload.xuid || '0';
  } catch {
    return '0';
  }
}

function encryptTokens(tokenObj) {
  const json = JSON.stringify(tokenObj);
  try {
    if (safeStorage?.isEncryptionAvailable?.()) {
      return {
        encrypted: true,
        payload: safeStorage.encryptString(json).toString('base64')
      };
    }
  } catch {
    // Fall back to base64 if OS keychain / keyring denies access
  }
  return {
    encrypted: false,
    payload: Buffer.from(json, 'utf8').toString('base64')
  };
}

function decryptTokens(stored) {
  if (!stored?.payload) return null;
  try {
    const buf = Buffer.from(stored.payload, 'base64');
    const json = stored.encrypted && safeStorage?.isEncryptionAvailable?.()
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function mapXstsError(xErr) {
  switch (xErr) {
    case 2148916233:
      return 'This Microsoft account does not have an Xbox profile. Sign into xbox.com once to create one.';
    case 2148916235:
      return 'Xbox Live is not available in your country/region.';
    case 2148916236:
    case 2148916237:
      return 'This account requires adult verification on Xbox Live.';
    case 2148916238:
      return 'This is a child account and must be added to a Microsoft Family group by an adult.';
    default:
      return `Xbox XSTS authentication failed (code ${xErr}).`;
  }
}

async function exchangeOAuthToken(params) {
  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    ...params
  });

  const res = await fetch('https://login.live.com/oauth20_token.srf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Microsoft OAuth error (${res.status})`);
  }
  return data;
}

async function authenticateXboxAndMinecraft(msTokens) {
  // 1. Xbox Live user auth
  const xblRes = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${msTokens.access_token}`
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    })
  });

  if (!xblRes.ok) {
    throw new Error(`Xbox Live authentication failed (${xblRes.status})`);
  }
  const xbl = await xblRes.json();

  // 2. XSTS token for Minecraft Services
  const xstsRes = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      Properties: {
        SandboxId: 'RETAIL',
        UserTokens: [xbl.Token]
      },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    })
  });

  const xsts = await xstsRes.json().catch(() => ({}));
  if (!xstsRes.ok || xsts.XErr) {
    throw new Error(xsts.XErr ? mapXstsError(xsts.XErr) : `XSTS authorization failed (${xstsRes.status})`);
  }

  const uhs = xsts.DisplayClaims?.xui?.[0]?.uhs;
  if (!uhs || !xsts.Token) {
    throw new Error('Xbox XSTS response missing user hash or token.');
  }

  // 3. Minecraft Services login_with_xbox
  const mcRes = await fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      identityToken: `XBL3.0 x=${uhs};${xsts.Token}`
    })
  });

  const mcAuth = await mcRes.json().catch(() => ({}));
  if (!mcRes.ok || !mcAuth.access_token) {
    throw new Error(mcAuth.errorMessage || `Minecraft Xbox login failed (${mcRes.status})`);
  }

  // 4. Fetch Minecraft profile (verifies game ownership)
  const profRes = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: {
      Authorization: `Bearer ${mcAuth.access_token}`,
      Accept: 'application/json'
    }
  });

  if (profRes.status === 404) {
    throw new Error('This Microsoft account does not own Minecraft: Java Edition.');
  }
  if (!profRes.ok) {
    throw new Error(`Failed to load Minecraft profile (${profRes.status})`);
  }
  const profile = await profRes.json();

  const uuid = formatUuid(profile.id);
  const xuid = parseXuidFromJwt(mcAuth.access_token);
  const expiresAt = Date.now() + (mcAuth.expires_in || 86400) * 1000;
  const activeSkin = (profile.skins || []).find((s) => s.state === 'ACTIVE') || profile.skins?.[0];

  return {
    id: `msa:${uuid}`,
    type: 'msa',
    name: profile.name,
    uuid,
    xuid,
    skinUrl: normalizeTextureUrl(activeSkin?.url || ''),
    expiresAt,
    tokens: encryptTokens({
      mcAccessToken: mcAuth.access_token,
      msRefreshToken: msTokens.refresh_token || ''
    })
  };
}

function openMicrosoftLoginWindow(parentWindow) {
  return new Promise((resolve, reject) => {
    const authUrl =
      'https://login.live.com/oauth20_authorize.srf?' +
      new URLSearchParams({
        client_id: CLIENT_ID,
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: SCOPE,
        prompt: 'select_account'
      }).toString();

    const authWin = new BrowserWindow({
      width: 480,
      height: 660,
      parent: parentWindow || undefined,
      modal: Boolean(parentWindow),
      autoHideMenuBar: true,
      backgroundColor: '#09090B',
      title: 'Sign in with Microsoft — GLaunch',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        spellcheck: false,
        enableWebSQL: false,
        partition: 'persist:glaunch-ms-auth'
      }
    });

    authWin.setMenu(null);

    let finished = false;
    const closeAuthWindowSoon = () => {
      if (authWin.isDestroyed()) return;
      try { authWin.hide(); } catch {}
      setTimeout(() => {
        if (!authWin.isDestroyed()) authWin.close();
      }, 0);
    };
    const handleUrl = (url) => {
      if (finished || !url || !url.startsWith(REDIRECT_URI)) return false;
      let code = null;
      let err = null;
      try {
        const parsed = new URL(url);
        code = parsed.searchParams.get('code');
        err = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
        if (!code && parsed.hash) {
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          code = hashParams.get('code');
          err = err || hashParams.get('error_description') || hashParams.get('error');
        }
      } catch {
        const queryStr = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
        const params = new URLSearchParams(queryStr);
        code = params.get('code');
        err = params.get('error_description') || params.get('error');
      }

      finished = true;
      closeAuthWindowSoon();

      if (code) {
        resolve(code);
      } else {
        reject(new Error(err || 'Microsoft sign-in did not return an authorization code.'));
      }
      return true;
    };

    authWin.webContents.setWindowOpenHandler(({ url }) => {
      if (url && /^https:\/\//i.test(url)) {
        authWin.loadURL(url).catch(() => {});
      }
      return { action: 'deny' };
    });
    authWin.webContents.on('will-redirect', (event, url) => {
      if (handleUrl(url)) event.preventDefault();
    });
    authWin.webContents.on('did-navigate', (_, url) => {
      handleUrl(url);
    });
    authWin.webContents.on('did-finish-load', () => {
      if (!authWin.isDestroyed()) handleUrl(authWin.webContents.getURL());
    });
    authWin.webContents.on('render-process-gone', (_, details) => {
      if (finished) return;
      finished = true;
      closeAuthWindowSoon();
      reject(new Error(`Microsoft sign-in window crashed (${details?.reason || 'unknown'}). Please try again.`));
    });
    authWin.webContents.on('did-fail-load', (_, errorCode, errorDesc, validatedURL, isMainFrame) => {
      if (finished || !isMainFrame || errorCode === -3) return;
      if (validatedURL && validatedURL.startsWith(REDIRECT_URI)) {
        handleUrl(validatedURL);
        return;
      }
      finished = true;
      closeAuthWindowSoon();
      reject(new Error(`Could not load Microsoft sign-in page (${errorDesc || errorCode}).`));
    });

    authWin.on('closed', () => {
      if (!finished) {
        finished = true;
        reject(new Error('Microsoft sign-in cancelled.'));
      }
    });

    authWin.loadURL(authUrl).catch((err) => {
      if (finished || /ERR_ABORTED/i.test(err?.message || '')) return;
      finished = true;
      closeAuthWindowSoon();
      reject(new Error(err?.message || 'Failed to open Microsoft sign-in page.'));
    });
  });
}

async function signInWithMicrosoft(parentWindow) {
  const code = await openMicrosoftLoginWindow(parentWindow);
  const msTokens = await exchangeOAuthToken({
    code,
    grant_type: 'authorization_code'
  });
  return authenticateXboxAndMinecraft(msTokens);
}

async function ensureFreshMinecraftSession(account) {
  if (!account || account.type !== 'msa') return null;
  const decrypted = decryptTokens(account.tokens);
  if (!decrypted) {
    throw new Error(`Session expired for ${account.name}. Please sign in with Microsoft again.`);
  }

  // Refresh if expiring within 5 minutes
  if (decrypted.mcAccessToken && account.expiresAt && Date.now() < account.expiresAt - 5 * 60 * 1000) {
    return {
      updatedAccount: null,
      mcAccessToken: decrypted.mcAccessToken,
      uuid: account.uuid,
      xuid: account.xuid || '0',
      name: account.name
    };
  }

  if (!decrypted.msRefreshToken) {
    throw new Error(`Refresh token missing for ${account.name}. Please sign in with Microsoft again.`);
  }

  const refreshedMs = await exchangeOAuthToken({
    refresh_token: decrypted.msRefreshToken,
    grant_type: 'refresh_token'
  });

  // Preserve previous refresh token if endpoint omits it
  if (!refreshedMs.refresh_token) {
    refreshedMs.refresh_token = decrypted.msRefreshToken;
  }

  const updatedAccount = await authenticateXboxAndMinecraft(refreshedMs);
  const freshDecrypted = decryptTokens(updatedAccount.tokens);
  return {
    updatedAccount,
    mcAccessToken: freshDecrypted.mcAccessToken,
    uuid: updatedAccount.uuid,
    xuid: updatedAccount.xuid || '0',
    name: updatedAccount.name
  };
}

function sanitizeAccountForUI(account) {
  if (!account) return null;
  return {
    id: account.id,
    type: account.type,
    name: account.name,
    uuid: account.uuid || '',
    skinUrl: normalizeTextureUrl(account.skinUrl || ''),
    expiresAt: account.expiresAt || 0
  };
}

module.exports = {
  signInWithMicrosoft,
  ensureFreshMinecraftSession,
  sanitizeAccountForUI,
  authenticateXboxAndMinecraft,
  mapXstsError,
  formatUuid,
  normalizeTextureUrl
};
