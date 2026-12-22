import React, { useEffect, useRef } from 'react';

const STAR_COUNT_DESKTOP = 175;
const STAR_COUNT_MOBILE = 80;
const ANCHOR_COUNT = 4;

const STAR_TINTS = [
  [244, 246, 255],
  [226, 232, 248],
  [208, 218, 242],
  [255, 255, 255],
  [188, 202, 235]
];

function createHaloSprites() {
  const sprites = {};
  const size = 32;
  const half = size / 2;
  for (const tint of [
    [242, 246, 255],
    [206, 218, 246]
  ]) {
    const key = tint.join(',');
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (octx) {
      const halo = octx.createRadialGradient(half, half, 0, half, half, half);
      halo.addColorStop(0, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0.34)`);
      halo.addColorStop(0.28, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0.10)`);
      halo.addColorStop(1, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0)`);
      octx.fillStyle = halo;
      octx.beginPath();
      octx.arc(half, half, half, 0, Math.PI * 2);
      octx.fill();
    }
    sprites[key] = off;
  }
  return sprites;
}

function createStars(width, height) {
  const count = width <= 680 ? STAR_COUNT_MOBILE : STAR_COUNT_DESKTOP;
  const stars = [];
  for (let i = 0; i < count; i += 1) {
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

export default function GalaxyBackground({ paused = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let width = 0;
    let height = 0;
    let isMobile = false;
    let dpr = 1;
    let stars = [];
    let haloSprites = null;
    let initialized = false;
    let initRafId = null;
    let rafId = null;
    let startTimerId = null;
    let lastFrameTime = 0;
    let animationUnlocked = false;

    const configureSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width <= 680;
      dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = createStars(width, height);
      if (!haloSprites) haloSprites = createHaloSprites();
      initialized = true;
    };

    const drawFrame = (time, advance) => {
      if (!initialized) return;
      ctx.clearRect(0, 0, width, height);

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

        if (star.anchor && haloSprites) {
          const haloRadius = star.radius * 6;
          const sprite = haloSprites[`${r},${g},${b}`];
          if (sprite) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.drawImage(
              sprite,
              star.x - haloRadius,
              star.y - haloRadius,
              haloRadius * 2,
              haloRadius * 2
            );
            ctx.restore();
          }
        }

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const stopLoop = () => {
      if (initRafId !== null) {
        window.cancelAnimationFrame(initRafId);
        initRafId = null;
      }
      if (startTimerId !== null) {
        window.clearTimeout(startTimerId);
        startTimerId = null;
      }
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
      if (isMobile && time - lastFrameTime < 33) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      lastFrameTime = time;
      drawFrame(time, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const startDrift = () => {
      animationUnlocked = true;
      if (!initialized) {
        configureSize();
        drawFrame(window.performance.now(), false);
      }
      if (startTimerId !== null) {
        window.clearTimeout(startTimerId);
        startTimerId = null;
      }
      if (canAnimate() && rafId === null) {
        lastFrameTime = window.performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const syncLoop = () => {
      stopLoop();
      if (!initialized) return;
      drawFrame(window.performance.now(), false);
      if (canAnimate() && animationUnlocked) {
        lastFrameTime = window.performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      if (!initialized) return;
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

    const onUserInteract = () => {
      startDrift();
    };

    initRafId = window.requestAnimationFrame(() => {
      initRafId = null;
      configureSize();
      drawFrame(window.performance.now(), false);
      if (canAnimate()) {
        startTimerId = window.setTimeout(() => {
          startTimerId = null;
          startDrift();
        }, 1500);
      }
    });

    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onUserInteract, { passive: true, once: true });
    window.addEventListener('pointermove', onUserInteract, { passive: true, once: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true, once: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange);
    } else if (motionQuery.addListener) {
      motionQuery.addListener(onMotionChange);
    }

    return () => {
      stopLoop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onUserInteract);
      window.removeEventListener('pointermove', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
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
