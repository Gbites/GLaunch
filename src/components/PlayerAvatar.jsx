import React, { useMemo, useState, useEffect, useRef } from 'react';
import { loadTextureImage } from '../utils/textureLoader';

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export default function PlayerAvatar({ username = 'Player', skinUrl = '', size = 28 }) {
  const [skinReady, setSkinReady] = useState(false);
  const canvasRef = useRef(null);

  useEffect(() => {
    setSkinReady(false);
    if (!skinUrl) return;
    let cancelled = false;

    loadTextureImage(skinUrl)
      .then((img) => {
        if (cancelled || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 8, 8);
        ctx.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);
        ctx.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8);
        setSkinReady(true);
      })
      .catch(() => {
        if (!cancelled) setSkinReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [skinUrl]);

  const palette = useMemo(() => {
    const h = hashString((username || 'Player').toLowerCase());
    const toneA = (h & 1) === 0 ? '#E4E4E7' : '#D4D4D8';
    const toneB = ((h >> 2) & 1) === 0 ? '#52525B' : '#3F3F46';
    const hairStyle = (h >> 4) % 3;
    const eyeTone = '#09090B';
    const mouthTone = ((h >> 7) & 1) === 0 ? '#27272A' : '#3F3F46';
    return { toneA, toneB, hairStyle, eyeTone, mouthTone };
  }, [username]);

  if (skinUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="relative rounded-[3px] border border-white/10 bg-[#18181B] shrink-0 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          width={8}
          height={8}
          style={{ width: size, height: size, imageRendering: 'pixelated' }}
          className={skinReady ? 'block' : 'hidden'}
        />
        {!skinReady && (
          <svg
            width={size}
            height={size}
            viewBox="0 0 8 8"
            shapeRendering="crispEdges"
            aria-label={`${username} avatar`}
          >
            <rect x="0" y="0" width="8" height="8" fill={palette.toneA} />
            <rect x="0" y="0" width="8" height="2" fill={palette.toneB} />
            <rect x="1" y="4" width="1" height="1" fill="#FAFAFA" />
            <rect x="2" y="4" width="1" height="1" fill={palette.eyeTone} />
            <rect x="5" y="4" width="1" height="1" fill={palette.eyeTone} />
            <rect x="6" y="4" width="1" height="1" fill="#FAFAFA" />
            <rect x="3" y="5" width="2" height="1" fill={palette.mouthTone} />
            <rect x="3" y="6" width="2" height="1" fill={palette.toneB} />
          </svg>
        )}
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      className="rounded-[3px] border border-white/10 bg-[#18181B] shrink-0"
      aria-label={`${username} avatar`}
    >
      <rect x="0" y="0" width="8" height="8" fill={palette.toneA} />
      <rect x="0" y="0" width="8" height="2" fill={palette.toneB} />
      {palette.hairStyle === 0 && (
        <>
          <rect x="0" y="2" width="1" height="2" fill={palette.toneB} />
          <rect x="7" y="2" width="1" height="2" fill={palette.toneB} />
        </>
      )}
      {palette.hairStyle === 1 && (
        <>
          <rect x="0" y="2" width="2" height="1" fill={palette.toneB} />
          <rect x="6" y="2" width="2" height="1" fill={palette.toneB} />
        </>
      )}
      {palette.hairStyle === 2 && (
        <>
          <rect x="1" y="2" width="1" height="1" fill={palette.toneB} />
          <rect x="6" y="2" width="1" height="1" fill={palette.toneB} />
        </>
      )}
      <rect x="1" y="4" width="1" height="1" fill="#FAFAFA" />
      <rect x="2" y="4" width="1" height="1" fill={palette.eyeTone} />
      <rect x="5" y="4" width="1" height="1" fill={palette.eyeTone} />
      <rect x="6" y="4" width="1" height="1" fill="#FAFAFA" />
      <rect x="3" y="5" width="2" height="1" fill={palette.mouthTone} />
      <rect x="3" y="6" width="2" height="1" fill={palette.toneB} />
    </svg>
  );
}
