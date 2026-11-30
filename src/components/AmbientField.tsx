import React, { useEffect, useRef } from 'react';

interface AmbientFieldProps {
  isEnergized: boolean;
}

/**
 * Subtle GPU-friendly Acoustic Harmonic Ribbon Canvas + Pointer Spotlight Tracker
 * Renders gentle standing-wave interference curves that breathe more vibrantly
 * whenever neural TTS synthesis or audio playback is active.
 */
export const AmbientField: React.FC<AmbientFieldProps> = ({ isEnergized }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const energizedRef = useRef(isEnergized);
  energizedRef.current = isEnergized;

  useEffect(() => {
    // Global pointer-tracked spotlight CSS variables (--mx, --my) for .studio-card
    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.('.studio-card') as HTMLElement | null;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastDraw = 0;
    let smoothEnergy = energizedRef.current ? 1 : 0.32;
    const pointer = { x: 0.65, tx: 0.65, y: 0.3, ty: 0.3 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const readThemeColors = () => {
      const cs = getComputedStyle(document.documentElement);
      return {
        wave: cs.getPropertyValue('--wave-rgb').trim() || '247, 242, 232',
        accent: cs.getPropertyValue('--wave-accent-rgb').trim() || '224, 112, 43'
      };
    };

    let colors = readThemeColors();
    const observer = new MutationObserver(() => {
      colors = readThemeColors();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });

    const onMove = (e: PointerEvent) => {
      if (width > 0 && height > 0) {
        pointer.tx = e.clientX / width;
        pointer.ty = e.clientY / height;
      }
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (document.hidden || now - lastDraw < 30) return;
      lastDraw = now;

      const t = now * 0.00075;
      const targetEnergy = energizedRef.current ? 1.0 : 0.34;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.04;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      ctx.clearRect(0, 0, width, height);

      // Soft ambient radial glow following pointer + upper studio corner
      const grad = ctx.createRadialGradient(
        width * pointer.x,
        height * pointer.y * 0.85,
        10,
        width * pointer.x,
        height * pointer.y * 0.85,
        Math.max(width, height) * 0.55
      );
      grad.addColorStop(0, `rgba(${colors.accent}, ${(0.065 * smoothEnergy + 0.025).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 4 subtle harmonic standing-wave ribbons across upper/mid viewport
      const ribbons = 4;
      const stepX = width < 640 ? 16 : 22;
      for (let r = 0; r < ribbons; r++) {
        const baseY = height * (0.2 + r * 0.16);
        const amp = (16 + r * 7) * smoothEnergy;
        const freq = 0.0032 + r * 0.0007;
        const phase = t * (1.1 + r * 0.25) + r * 1.3;

        ctx.beginPath();
        for (let x = 0; x <= width + stepX; x += stepX) {
          const envelope = Math.sin((x / Math.max(1, width)) * Math.PI);
          const y =
            baseY +
            (Math.sin(x * freq + phase) * 0.65 +
              Math.cos(x * freq * 1.8 - phase * 0.7 + pointer.x * 2.5) * 0.35) *
              amp *
              envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle =
          r === 1
            ? `rgba(${colors.accent}, ${(0.11 * smoothEnergy + 0.03).toFixed(3)})`
            : `rgba(${colors.wave}, ${(0.045 * smoothEnergy + 0.015).toFixed(3)})`;
        ctx.lineWidth = r === 1 ? 1.4 : 1;
        ctx.stroke();
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0"
      />
      <div className="studio-grain" aria-hidden="true" />
    </>
  );
};
