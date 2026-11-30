import React, { useEffect, useState } from 'react';

export default function ClickPulse() {
  const [pulses, setPulses] = useState([]);

  useEffect(() => {
    let seq = 0;
    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      const id = ++seq;
      const x = e.clientX;
      const y = e.clientY;
      setPulses((prev) => [...prev.slice(-6), { id, x, y }]);
      setTimeout(() => {
        setPulses((prev) => prev.filter((p) => p.id !== id));
      }, 360);
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden="true">
      {pulses.map((p) => (
        <span
          key={p.id}
          style={{ left: p.x, top: p.y, borderColor: 'rgba(var(--accent-rgb), 0.65)' }}
          className="absolute w-7 h-7 rounded-full border animate-click-ring"
        />
      ))}
    </div>
  );
}
