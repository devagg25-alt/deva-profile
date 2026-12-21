import React, { useEffect, useRef } from 'react';

const STAR_COUNT = 185;
const ANCHOR_COUNT = 4;

const STAR_TINTS = [
  [244, 246, 255],
  [226, 232, 248],
  [208, 218, 242],
  [255, 255, 255],
  [188, 202, 235]
];

function createStars(width, height) {
  const stars = [];
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const depth = Math.random();
    const tint = STAR_TINTS[i % STAR_TINTS.length];
    stars.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.5 + depth * 1.2,
      baseAlpha: 0.28 + Math.random() * 0.62,
      twinkleAmp: 0.12 + Math.random() * 0.28,
      twinkleSpeed: 0.0004 + Math.random() * 0.0012,
      phase: Math.random() * Math.PI * 2,
      vx: 0.04 + depth * 0.08,
      vy: -(0.015 + depth * 0.03),
      tint,
      anchor: false
    });
  }

  const anchorPositions = [
    { rx: 0.18, ry: 0.24 },
    { rx: 0.78, ry: 0.19 },
    { rx: 0.62, ry: 0.68 },
    { rx: 0.26, ry: 0.78 }
  ];

  for (let i = 0; i < ANCHOR_COUNT; i += 1) {
    const pos = anchorPositions[i];
    stars.push({
      x: width * pos.rx,
      y: height * pos.ry,
      radius: 1.9 + (i % 2) * 0.45,
      baseAlpha: 0.85,
      twinkleAmp: 0.18,
      twinkleSpeed: 0.00065 + i * 0.00018,
      phase: i * 1.4,
      vx: 0.035 + i * 0.008,
      vy: -0.012,
      tint: i % 2 === 0 ? [242, 246, 255] : [206, 218, 246],
      anchor: true
    });
  }

  return stars;
}

function buildNebulaCanvas(width, height) {
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.floor(width));
  off.height = Math.max(1, Math.floor(height));
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.fillStyle = '#05060A';
  ctx.fillRect(0, 0, off.width, off.height);

  // Seamless diagonal Milky Way glow (scaled circular gradient fades to 0 on every edge)
  ctx.save();
  ctx.translate(off.width * 0.5, off.height * 0.48);
  ctx.rotate(-0.44);

  const bandLength = Math.max(off.width, off.height) * 1.15;
  const bandHeight = Math.max(off.width, off.height) * 0.42;
  ctx.scale(1, bandHeight / bandLength);
  const bandGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, bandLength * 0.56);
  bandGrad.addColorStop(0, 'rgba(155, 170, 215, 0.12)');
  bandGrad.addColorStop(0.38, 'rgba(90, 108, 165, 0.075)');
  bandGrad.addColorStop(0.72, 'rgba(55, 68, 112, 0.028)');
  bandGrad.addColorStop(1, 'rgba(5, 6, 10, 0)');
  ctx.fillStyle = bandGrad;
  ctx.beginPath();
  ctx.arc(0, 0, bandLength * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Secondary softer cross-cloud for organic depth (no hard clipping)
  ctx.save();
  ctx.translate(off.width * 0.56, off.height * 0.36);
  ctx.rotate(-0.34);
  const subLen = Math.max(off.width, off.height) * 0.9;
  const subH = Math.max(off.width, off.height) * 0.28;
  ctx.scale(1, subH / subLen);
  const subGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, subLen * 0.52);
  subGrad.addColorStop(0, 'rgba(215, 225, 250, 0.07)');
  subGrad.addColorStop(0.48, 'rgba(145, 162, 210, 0.03)');
  subGrad.addColorStop(1, 'rgba(5, 6, 10, 0)');
  ctx.fillStyle = subGrad;
  ctx.beginPath();
  ctx.arc(0, 0, subLen * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Restrained monochrome/starlight-blue nebula clouds
  const clouds = [
    { x: 0.72, y: 0.22, r: 0.40, color: 'rgba(155, 170, 215, 0.095)' },
    { x: 0.26, y: 0.62, r: 0.44, color: 'rgba(90, 108, 165, 0.075)' },
    { x: 0.50, y: 0.44, r: 0.34, color: 'rgba(215, 225, 250, 0.055)' },
    { x: 0.16, y: 0.20, r: 0.28, color: 'rgba(155, 170, 215, 0.05)' },
    { x: 0.84, y: 0.78, r: 0.34, color: 'rgba(90, 108, 165, 0.055)' }
  ];

  const baseSpan = Math.max(off.width, off.height);
  for (const cloud of clouds) {
    const cx = off.width * cloud.x;
    const cy = off.height * cloud.y;
    const radius = baseSpan * cloud.r;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, cloud.color);
    g.addColorStop(0.55, 'rgba(90, 108, 165, 0.025)');
    g.addColorStop(1, 'rgba(5, 6, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, off.width, off.height);
  }

  // Soft edge vignette so edges melt cleanly into #05060A
  const vignette = ctx.createRadialGradient(
    off.width * 0.5,
    off.height * 0.5,
    baseSpan * 0.24,
    off.width * 0.5,
    off.height * 0.5,
    baseSpan * 0.78
  );
  vignette.addColorStop(0, 'rgba(5, 6, 10, 0)');
  vignette.addColorStop(1, 'rgba(5, 6, 10, 0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, off.width, off.height);

  return off;
}

export default function GalaxyBackground({ paused = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let nebulaCanvas = buildNebulaCanvas(width, height);
    let stars = createStars(width, height);
    let rafId = null;

    const configureSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nebulaCanvas = buildNebulaCanvas(width, height);
      stars = createStars(width, height);
    };

    const drawFrame = (time, advance) => {
      ctx.drawImage(nebulaCanvas, 0, 0, width, height);

      for (let i = 0; i < stars.length; i += 1) {
        const star = stars[i];
        if (advance) {
          star.x += star.vx;
          star.y += star.vy;
          if (star.x > width + 4) star.x = -4;
          if (star.y < -4) star.y = height + 4;
        }

        const twinkle = Math.sin(time * star.twinkleSpeed + star.phase);
        const alpha = Math.max(
          0.12,
          Math.min(0.98, star.baseAlpha + twinkle * star.twinkleAmp)
        );
        const [r, g, b] = star.tint;

        if (star.anchor) {
          const haloRadius = star.radius * 6;
          const halo = ctx.createRadialGradient(
            star.x,
            star.y,
            0,
            star.x,
            star.y,
            haloRadius
          );
          halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.34})`);
          halo.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, ${alpha * 0.10})`);
          halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(star.x, star.y, haloRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const canAnimate = () => !paused && !reducedMotion && !document.hidden;

    const tick = (time) => {
      if (!canAnimate()) {
        rafId = null;
        return;
      }
      drawFrame(time, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      stopLoop();
      drawFrame(window.performance.now(), false);
      if (canAnimate()) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      configureSize();
      drawFrame(window.performance.now(), false);
    };

    const onVisibility = () => {
      syncLoop();
    };

    const onMotionChange = (event) => {
      reducedMotion = event.matches;
      syncLoop();
    };

    configureSize();
    syncLoop();

    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange);
    } else if (motionQuery.addListener) {
      motionQuery.addListener(onMotionChange);
    }

    return () => {
      stopLoop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (motionQuery.removeEventListener) {
        motionQuery.removeEventListener('change', onMotionChange);
      } else if (motionQuery.removeListener) {
        motionQuery.removeListener(onMotionChange);
      }
    };
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      className="galaxy-canvas"
      aria-hidden="true"
    />
  );
}
