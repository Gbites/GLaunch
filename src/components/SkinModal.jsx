import React, { useEffect, useState, useRef } from 'react';
import { X, Upload, Check, RefreshCw, Plus, Trash2 } from 'lucide-react';
import { loadTextureImage } from '../utils/textureLoader';

function CapeThumb({ url }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    if (!url) return;
    let cancelled = false;
    loadTextureImage(url)
      .then((img) => {
        if (cancelled || !ref.current) return;
        const ctx = ref.current.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 10, 16);
        ctx.drawImage(img, 1, 1, 10, 16, 0, 0, 10, 16);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div className="w-5 h-8 rounded-[2px] border border-white/10 bg-[#18181B] shrink-0 overflow-hidden flex items-center justify-center">
      <canvas
        ref={ref}
        width={10}
        height={16}
        style={{ width: 20, height: 32, imageRendering: 'pixelated' }}
        className={ready ? 'block' : 'hidden'}
      />
    </div>
  );
}

function cropToDataUrl(img, sx, sy, sw, sh, overlayArgs = null) {
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  if (overlayArgs) {
    ctx.drawImage(img, ...overlayArgs, 0, 0, sw, sh);
  }
  return c.toDataURL();
}

function Interactive3DSkin({ skinUrl, capeUrl = '', variant = 'classic' }) {
  const [faces, setFaces] = useState(null);
  const [rot, setRot] = useState({ x: -12, y: -24 });
  const draggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!skinUrl) {
      setFaces(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      loadTextureImage(skinUrl),
      capeUrl ? loadTextureImage(capeUrl).catch(() => null) : Promise.resolve(null)
    ])
      .then(([img, capeImg]) => {
        if (cancelled) return;
        const isSlim = String(variant).toLowerCase() === 'slim';
        const has64 = img.height >= 64;
        const aw = isSlim ? 3 : 4;
        setFaces({
          aw,
          headFront: cropToDataUrl(img, 8, 8, 8, 8, [40, 8, 8, 8]),
          headBack: cropToDataUrl(img, 24, 8, 8, 8, [56, 8, 8, 8]),
          headRight: cropToDataUrl(img, 0, 8, 8, 8, [32, 8, 8, 8]),
          headLeft: cropToDataUrl(img, 16, 8, 8, 8, [48, 8, 8, 8]),
          headTop: cropToDataUrl(img, 8, 0, 8, 8, [40, 0, 8, 8]),
          torsoFront: cropToDataUrl(img, 20, 20, 8, 12, has64 ? [20, 36, 8, 12] : null),
          torsoBack: cropToDataUrl(img, 32, 20, 8, 12, has64 ? [32, 36, 8, 12] : null),
          armRFront: cropToDataUrl(img, 44, 20, aw, 12, has64 ? [44, 36, aw, 12] : null),
          armRBack: cropToDataUrl(img, 48 + aw, 20, aw, 12, has64 ? [48 + aw, 36, aw, 12] : null),
          armLFront: has64
            ? cropToDataUrl(img, 36, 52, aw, 12, [52, 52, aw, 12])
            : cropToDataUrl(img, 44, 20, aw, 12),
          armLBack: has64
            ? cropToDataUrl(img, 40 + aw, 52, aw, 12, [56 + aw, 52, aw, 12])
            : cropToDataUrl(img, 48 + aw, 20, aw, 12),
          legRFront: cropToDataUrl(img, 4, 20, 4, 12, has64 ? [4, 36, 4, 12] : null),
          legRBack: cropToDataUrl(img, 12, 20, 4, 12, has64 ? [12, 36, 4, 12] : null),
          legLFront: has64
            ? cropToDataUrl(img, 20, 52, 4, 12, [4, 52, 4, 12])
            : cropToDataUrl(img, 4, 20, 4, 12),
          legLBack: has64
            ? cropToDataUrl(img, 28, 52, 4, 12, [12, 52, 4, 12])
            : cropToDataUrl(img, 12, 20, 4, 12),
          capeBack: capeImg ? cropToDataUrl(capeImg, 1, 1, 10, 16) : ''
        });
      })
      .catch(() => {
        if (!cancelled) setFaces(null);
      });
    return () => {
      cancelled = true;
    };
  }, [skinUrl, capeUrl, variant]);

  useEffect(() => {
    const onMove = (e) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;
      lastPosRef.current = { x: e.clientX, y: e.clientY };
      setRot((r) => ({
        x: Math.max(-55, Math.min(55, r.x - dy * 0.7)),
        y: r.y + dx * 0.9
      }));
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!faces) {
    return (
      <div className="w-24 h-48 flex items-center justify-center font-mono text-[10px] text-zinc-500">
        Loading 3D...
      </div>
    );
  }

  const px = 5.2;
  const imgStyle = (url, w, h, transform) => ({
    position: 'absolute',
    width: w * px,
    height: h * px,
    left: '50%',
    top: '50%',
    marginLeft: (-w * px) / 2,
    marginTop: (-h * px) / 2,
    backgroundImage: `url("${url}")`,
    backgroundSize: '100% 100%',
    imageRendering: 'pixelated',
    backfaceVisibility: 'hidden',
    transform
  });

  const aw = faces.aw;
  const armOffset = (4 + aw / 2) * px;

  return (
    <div
      onPointerDown={(e) => {
        draggingRef.current = true;
        lastPosRef.current = { x: e.clientX, y: e.clientY };
      }}
      onDoubleClick={() => setRot({ x: -12, y: -24 })}
      title="Drag to rotate · Double-click to reset"
      className="relative w-28 h-48 flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
      style={{ perspective: 460 }}
    >
      <div
        style={{
          position: 'relative',
          width: 0,
          height: 0,
          transformStyle: 'preserve-3d',
          transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`
        }}
      >
        {/* Head */}
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translateY(${-12 * px}px)` }}>
          <div style={imgStyle(faces.headFront, 8, 8, `translateZ(${4 * px}px)`)} />
          <div style={imgStyle(faces.headBack, 8, 8, `rotateY(180deg) translateZ(${4 * px}px)`)} />
          <div style={imgStyle(faces.headRight, 8, 8, `rotateY(-90deg) translateZ(${4 * px}px)`)} />
          <div style={imgStyle(faces.headLeft, 8, 8, `rotateY(90deg) translateZ(${4 * px}px)`)} />
          <div style={imgStyle(faces.headTop, 8, 8, `rotateX(90deg) translateZ(${4 * px}px)`)} />
        </div>
        {/* Torso */}
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translateY(${-2 * px}px)` }}>
          <div style={imgStyle(faces.torsoFront, 8, 12, `translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.torsoBack, 8, 12, `rotateY(180deg) translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.torsoFront, 4, 12, `rotateY(-90deg) translateZ(${4 * px}px)`)} />
          <div style={imgStyle(faces.torsoFront, 4, 12, `rotateY(90deg) translateZ(${4 * px}px)`)} />
        </div>
        {/* Right & Left Arms */}
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate3d(${-armOffset}px, ${-2 * px}px, 0)` }}>
          <div style={imgStyle(faces.armRFront, aw, 12, `translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.armRBack, aw, 12, `rotateY(180deg) translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.armRFront, 4, 12, `rotateY(-90deg) translateZ(${(aw * px) / 2}px)`)} />
        </div>
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate3d(${armOffset}px, ${-2 * px}px, 0)` }}>
          <div style={imgStyle(faces.armLFront, aw, 12, `translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.armLBack, aw, 12, `rotateY(180deg) translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.armLFront, 4, 12, `rotateY(90deg) translateZ(${(aw * px) / 2}px)`)} />
        </div>
        {/* Right & Left Legs */}
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate3d(${-2 * px}px, ${10 * px}px, 0)` }}>
          <div style={imgStyle(faces.legRFront, 4, 12, `translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.legRBack, 4, 12, `rotateY(180deg) translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.legRFront, 4, 12, `rotateY(-90deg) translateZ(${2 * px}px)`)} />
        </div>
        <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate3d(${2 * px}px, ${10 * px}px, 0)` }}>
          <div style={imgStyle(faces.legLFront, 4, 12, `translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.legLBack, 4, 12, `rotateY(180deg) translateZ(${2 * px}px)`)} />
          <div style={imgStyle(faces.legLFront, 4, 12, `rotateY(90deg) translateZ(${2 * px}px)`)} />
        </div>
        {/* Cape */}
        {faces.capeBack && (
          <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translateY(${0 * px}px)` }}>
            <div style={imgStyle(faces.capeBack, 10, 16, `rotateY(180deg) translateZ(${2.4 * px}px)`)} />
          </div>
        )}
      </div>
    </div>
  );
}

function SkinCanvas({ skinUrl, capeUrl = '', variant = 'classic', side = 'front' }) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'

  useEffect(() => {
    if (!skinUrl) {
      setStatus('error');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    Promise.all([
      loadTextureImage(skinUrl),
      capeUrl ? loadTextureImage(capeUrl).catch(() => null) : Promise.resolve(null)
    ])
      .then(([img, capeImg]) => {
        if (cancelled || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;

        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 16, 32);

        const isSlim = String(variant).toLowerCase() === 'slim';
        const armW = isSlim ? 3 : 4;
        const rightArmX = isSlim ? 1 : 0;
        const has64x64 = img.height >= 64;

        if (side === 'back') {
          // Head + Hat (back)
          ctx.drawImage(img, 24, 8, 8, 8, 4, 0, 8, 8);
          ctx.drawImage(img, 56, 8, 8, 8, 4, 0, 8, 8);

          // Torso + Jacket (back)
          ctx.drawImage(img, 32, 20, 8, 12, 4, 8, 8, 12);
          if (has64x64) {
            ctx.drawImage(img, 32, 36, 8, 12, 4, 8, 8, 12);
          }

          // Left Arm (back, on viewer's left)
          if (has64x64) {
            ctx.drawImage(img, 40 + armW, 52, armW, 12, rightArmX, 8, armW, 12);
            ctx.drawImage(img, 56 + armW, 52, armW, 12, rightArmX, 8, armW, 12);
          } else {
            ctx.drawImage(img, 48 + armW, 20, armW, 12, rightArmX, 8, armW, 12);
          }

          // Right Arm (back, on viewer's right)
          ctx.drawImage(img, 48 + armW, 20, armW, 12, 12, 8, armW, 12);
          if (has64x64) {
            ctx.drawImage(img, 48 + armW, 36, armW, 12, 12, 8, armW, 12);
          }

          // Left Leg (back, on viewer's left)
          if (has64x64) {
            ctx.drawImage(img, 28, 52, 4, 12, 4, 20, 4, 12);
            ctx.drawImage(img, 12, 52, 4, 12, 4, 20, 4, 12);
          } else {
            ctx.drawImage(img, 12, 20, 4, 12, 4, 20, 4, 12);
          }

          // Right Leg (back, on viewer's right)
          ctx.drawImage(img, 12, 20, 4, 12, 8, 20, 4, 12);
          if (has64x64) {
            ctx.drawImage(img, 12, 36, 4, 12, 8, 20, 4, 12);
          }

          // Cape overlay centered on back
          if (capeImg) {
            ctx.drawImage(capeImg, 1, 1, 10, 16, 3, 8, 10, 16);
          }
        } else {
          // Head + Hat (front)
          ctx.drawImage(img, 8, 8, 8, 8, 4, 0, 8, 8);
          ctx.drawImage(img, 40, 8, 8, 8, 4, 0, 8, 8);

          // Torso + Jacket (front)
          ctx.drawImage(img, 20, 20, 8, 12, 4, 8, 8, 12);
          if (has64x64) {
            ctx.drawImage(img, 20, 36, 8, 12, 4, 8, 8, 12);
          }

          // Right Arm + sleeve (front, on viewer's left)
          ctx.drawImage(img, 44, 20, armW, 12, rightArmX, 8, armW, 12);
          if (has64x64) {
            ctx.drawImage(img, 44, 36, armW, 12, rightArmX, 8, armW, 12);
          }

          // Left Arm + sleeve (front, on viewer's right)
          if (has64x64) {
            ctx.drawImage(img, 36, 52, armW, 12, 12, 8, armW, 12);
            ctx.drawImage(img, 52, 52, armW, 12, 12, 8, armW, 12);
          } else {
            ctx.drawImage(img, 44, 20, armW, 12, 12, 8, armW, 12);
          }

          // Right Leg + pants (front, on viewer's left)
          ctx.drawImage(img, 4, 20, 4, 12, 4, 20, 4, 12);
          if (has64x64) {
            ctx.drawImage(img, 4, 36, 4, 12, 4, 20, 4, 12);
          }

          // Left Leg + pants (front, on viewer's right)
          if (has64x64) {
            ctx.drawImage(img, 20, 52, 4, 12, 8, 20, 4, 12);
            ctx.drawImage(img, 4, 52, 4, 12, 8, 20, 4, 12);
          } else {
            ctx.drawImage(img, 4, 20, 4, 12, 8, 20, 4, 12);
          }
        }

        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [skinUrl, capeUrl, variant, side]);

  return (
    <div className="relative w-24 h-48 flex items-center justify-center">
      <canvas
        key={`${skinUrl}-${side}-${variant}`}
        ref={canvasRef}
        width={16}
        height={32}
        style={{ width: 96, height: 192, imageRendering: 'pixelated' }}
        className={status === 'ready' ? 'block animate-view-enter' : 'hidden'}
      />
      {status === 'loading' && (
        <span className="font-mono text-[10px] text-zinc-500">Loading...</span>
      )}
      {status === 'error' && (
        <span className="font-mono text-[10px] text-zinc-600">Preview unavailable</span>
      )}
    </div>
  );
}

export default function SkinModal({ account, savedSkins = [], onClose, onStateUpdated }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [variant, setVariant] = useState('classic');
  const [side, setSide] = useState('3d'); // '3d' | 'front' | 'back'
  const [error, setError] = useState('');

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.glaunch.getSkinProfile(account.id);
      setProfile(res.profile);
      if (res.state) onStateUpdated(res.state);
      const activeSkin = (res.profile?.skins || []).find((s) => s.state === 'ACTIVE');
      if (activeSkin?.variant) setVariant(activeSkin.variant.toLowerCase());
    } catch (err) {
      setError(err.message || 'Failed to load Minecraft profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [account.id]);

  const activeSkin =
    (profile?.skins || []).find((s) => s.state === 'ACTIVE') ||
    profile?.skins?.[0] ||
    (account.skinUrl ? { url: account.skinUrl, variant: 'CLASSIC' } : null);

  const capes = profile?.capes || [];
  const activeCape = capes.find((c) => c.state === 'ACTIVE') || null;

  const handleUpload = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await window.glaunch.uploadSkin({ accountId: account.id, variant });
      if (res?.profile) {
        setProfile(res.profile);
        if (res.state) onStateUpdated(res.state);
      }
    } catch (err) {
      setError(err.message || 'Failed to upload skin.');
    } finally {
      setBusy(false);
    }
  };

  const handleCape = async (capeId) => {
    setBusy(true);
    setError('');
    try {
      const res = await window.glaunch.setCape({ accountId: account.id, capeId });
      if (res?.profile) {
        setProfile(res.profile);
        if (capeId) setSide('back');
      }
    } catch (err) {
      setError(err.message || 'Failed to update cape.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-6 animate-backdrop-in">
      <div className="w-full max-w-lg bg-[#111113] border border-white/15 rounded-[6px] shadow-2xl overflow-hidden animate-modal-in">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
              Minecraft Services
            </div>
            <div className="text-[14px] font-semibold text-zinc-100">
              Skin & Capes · {account.name}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={loadProfile}
              disabled={loading}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="px-5 py-2 bg-red-500/10 border-b border-red-500/25 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="p-5 grid grid-cols-[156px_1fr] gap-6 items-start">
          <div className="p-3.5 rounded-[5px] bg-[#09090B] border border-white/[0.08] flex flex-col items-center gap-3">
            {activeSkin?.url ? (
              side === '3d' ? (
                <Interactive3DSkin
                  skinUrl={activeSkin.url}
                  capeUrl={activeCape?.url || ''}
                  variant={activeSkin.variant || variant}
                />
              ) : (
                <SkinCanvas
                  skinUrl={activeSkin.url}
                  capeUrl={activeCape?.url || ''}
                  variant={activeSkin.variant || variant}
                  side={side}
                />
              )
            ) : (
              <div className="h-48 flex items-center justify-center font-mono text-[11px] text-zinc-600">
                No skin
              </div>
            )}

            <div className="w-full flex items-center gap-1 bg-[#111113] p-0.5 rounded-[4px] border border-white/[0.08]">
              {['3d', 'front', 'back'].map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setSide(dir)}
                  className={`flex-1 py-1 rounded-[3px] font-mono text-[10px] uppercase tracking-wider transition-colors ${
                    side === dir ? 'accent-bg font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>
            {side === '3d' && activeSkin?.url && (
              <span className="font-mono text-[9.5px] text-zinc-600">Drag to rotate</span>
            )}
          </div>

          <div className="space-y-5">
            <div className="space-y-2.5">
              <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
                Upload Custom Skin (.png)
              </div>
              <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-[4px] border border-white/[0.08]">
                {[
                  { id: 'classic', label: 'Classic (4px)' },
                  { id: 'slim', label: 'Slim (3px)' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVariant(opt.id)}
                    className={`flex-1 py-1 rounded-[3px] text-[11.5px] font-medium transition-colors ${
                      variant === opt.id ? 'accent-bg' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleUpload}
                className="w-full py-2 px-3 rounded-[4px] accent-bg disabled:opacity-50 text-[12px] font-semibold flex items-center justify-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{busy ? 'Uploading...' : 'Select & Upload PNG'}</span>
              </button>
            </div>

            {/* Saved Skins Locker */}
            <div className="space-y-2 pt-3 border-t border-white/[0.08]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
                  Saved Locker ({savedSkins.length})
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      const nextState = await window.glaunch.saveSkinToLocker({ variant });
                      if (nextState) onStateUpdated(nextState);
                    } catch (err) {
                      setError(err.message);
                    }
                  }}
                  className="text-[11px] text-zinc-300 hover:text-white flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Save PNG</span>
                </button>
              </div>

              {savedSkins.length > 0 && (
                <div className="max-h-24 overflow-y-auto space-y-1">
                  {savedSkins.map((sk) => (
                    <div
                      key={sk.id}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded-[4px] bg-[#09090B] border border-white/[0.08]"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-[11.5px] text-zinc-200 truncate">{sk.name}</span>
                        <span className="font-mono text-[9.5px] text-zinc-500 uppercase shrink-0">
                          {sk.variant}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError('');
                            try {
                              const res = await window.glaunch.uploadSavedSkin({
                                accountId: account.id,
                                skinId: sk.id
                              });
                              if (res?.profile) setProfile(res.profile);
                              if (res?.state) onStateUpdated(res.state);
                            } catch (err) {
                              setError(err.message || 'Failed applying skin.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2 py-0.5 rounded-[3px] accent-bg text-[10px] font-semibold"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextState = await window.glaunch.deleteSavedSkin(sk.id);
                            if (nextState) onStateUpdated(nextState);
                          }}
                          className="p-1 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-white/[0.08]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
                  Capes ({capes.length})
                </span>
                {activeCape && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCape(null)}
                    className="text-[11px] text-zinc-400 hover:text-zinc-100"
                  >
                    Hide Cape
                  </button>
                )}
              </div>

              {capes.length === 0 ? (
                <div className="text-[11.5px] text-zinc-500">
                  {loading ? 'Loading capes...' : 'No capes unlocked on this account.'}
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {capes.map((c) => {
                    const isActive = c.state === 'ACTIVE';
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={busy}
                        onClick={() => handleCape(c.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-[4px] border text-left transition-colors ${
                          isActive
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-[#09090B] border-white/[0.08] text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CapeThumb url={c.url} />
                          <span className="text-[12px] font-medium truncate">{c.alias || c.id}</span>
                        </div>
                        {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
