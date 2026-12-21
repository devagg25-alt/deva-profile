import React, { useEffect, useRef } from 'react';

const GHOST_LAYERS = [
  { id: 0, src: '/ghost-1.webp', peak: 0.30 }, // Blue Holographic Wireframe (top)
  { id: 1, src: '/ghost-3.webp', peak: 0.28 }, // Neon Cyan/Magenta Outline
  { id: 2, src: '/ghost-4.webp', peak: 0.28 }, // Anaglyph Red/Cyan Outline
  { id: 3, src: '/ghost-2.webp', peak: 0.34 }  // Real Helmet Portrait (bottom)
];

const FEATHER_PCT = 30;
const LERP_NORMAL = 0.105;
const LERP_REDUCED = 0.18;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getScrollProgress() {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (maxScroll <= 1) return 0;
  return clamp(window.scrollY / maxScroll, 0, 1);
}

function applyLayer(el, peak, mode, t) {
  if (!el) return;
  if (mode === 'hidden') {
    el.style.opacity = '0';
    el.style.maskImage = 'none';
    el.style.webkitMaskImage = 'none';
    return;
  }

  if (mode === 'full') {
    el.style.opacity = String(peak);
    el.style.maskImage = 'none';
    el.style.webkitMaskImage = 'none';
    return;
  }

  const topStop = (1 - t) * (100 + FEATHER_PCT) - FEATHER_PCT;
  const botStop = topStop + FEATHER_PCT;
  const gradient = mode === 'in'
    ? `linear-gradient(to bottom, transparent ${topStop.toFixed(2)}%, #000 ${botStop.toFixed(2)}%)`
    : `linear-gradient(to bottom, #000 ${topStop.toFixed(2)}%, transparent ${botStop.toFixed(2)}%)`;

  el.style.opacity = String(peak);
  el.style.maskImage = gradient;
  el.style.webkitMaskImage = gradient;
}

export default function GhostMorphBackdrop({ paused = false }) {
  const figureRef = useRef(null);
  const layerRefs = useRef([]);
  const waveRef = useRef(null);
  const stateRef = useRef({ current: 0, target: 0, initialized: false });

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let rafId = null;

    const render = (p, velocity = 0) => {
      const layers = layerRefs.current;
      const t1 = clamp((p - 0.04) / 0.28, 0, 1);
      const t2 = clamp((p - 0.38) / 0.28, 0, 1);
      const t3 = clamp((p - 0.70) / 0.26, 0, 1);

      let activeT = 0;
      const motionBlurPx = !reducedMotion && velocity > 0.002
        ? Math.min(1.8, velocity * 90)
        : 0;
      const filterStr = motionBlurPx > 0.08 ? `blur(${motionBlurPx.toFixed(2)}px)` : 'none';

      for (let i = 0; i < layers.length; i += 1) {
        if (layers[i]) layers[i].style.filter = filterStr;
      }

      if (p <= 0.04) {
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'full', 1);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'hidden', 0);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'hidden', 0);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'hidden', 0);
      } else if (p < 0.32) {
        activeT = t1;
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'out', t1);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'in', t1);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'hidden', 0);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'hidden', 0);
      } else if (p <= 0.38) {
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'hidden', 0);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'full', 1);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'hidden', 0);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'hidden', 0);
      } else if (p < 0.66) {
        activeT = t2;
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'hidden', 0);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'out', t2);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'in', t2);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'hidden', 0);
      } else if (p <= 0.70) {
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'hidden', 0);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'hidden', 0);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'full', 1);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'hidden', 0);
      } else if (p < 0.96) {
        activeT = t3;
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'hidden', 0);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'hidden', 0);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'out', t3);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'in', t3);
      } else {
        applyLayer(layers[0], GHOST_LAYERS[0].peak, 'hidden', 0);
        applyLayer(layers[1], GHOST_LAYERS[1].peak, 'hidden', 0);
        applyLayer(layers[2], GHOST_LAYERS[2].peak, 'hidden', 0);
        applyLayer(layers[3], GHOST_LAYERS[3].peak, 'full', 1);
      }

      const wave = waveRef.current;
      if (wave) {
        if (activeT > 0 && activeT < 1) {
          const topStop = (1 - activeT) * (100 + FEATHER_PCT) - FEATHER_PCT;
          const midPct = topStop + FEATHER_PCT * 0.5;
          const alpha = Math.sin(activeT * Math.PI) * 0.45;
          wave.style.top = `${midPct.toFixed(2)}%`;
          wave.style.opacity = alpha.toFixed(3);
        } else {
          wave.style.opacity = '0';
        }
      }

      const figure = figureRef.current;
      if (figure) {
        const yOffset = window.innerWidth <= 680 ? '2vh' : '4vh';
        if (reducedMotion) {
          figure.style.transform = `translateY(${yOffset})`;
        } else {
          const scale = 1 + p * 0.04;
          figure.style.transform = `translateY(${yOffset}) scale(${scale.toFixed(4)})`;
        }
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = () => {
      const state = stateRef.current;
      const diff = state.target - state.current;
      const factor = reducedMotion ? LERP_REDUCED : LERP_NORMAL;

      if (Math.abs(diff) < 0.0004) {
        state.current = state.target;
        render(state.current, 0);
        rafId = null;
        return;
      }

      const step = diff * factor;
      state.current += step;
      render(state.current, Math.abs(step));
      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleUpdate = (snap = false) => {
      if (paused) return;
      const nextTarget = getScrollProgress();
      stateRef.current.target = nextTarget;
      if (snap) {
        stopLoop();
        stateRef.current.current = nextTarget;
        render(nextTarget, 0);
        return;
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (!stateRef.current.initialized) {
      const initial = getScrollProgress();
      stateRef.current.current = initial;
      stateRef.current.target = initial;
      stateRef.current.initialized = true;
    }

    render(stateRef.current.current);
    if (!paused) {
      scheduleUpdate(false);
    }

    const onScroll = () => scheduleUpdate(false);
    const onResize = () => scheduleUpdate(false);
    const onMotionChange = (event) => {
      reducedMotion = event.matches;
      scheduleUpdate(reducedMotion);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    let resizeObserver = null;
    if (typeof window.ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new window.ResizeObserver(() => {
        scheduleUpdate(false);
      });
      resizeObserver.observe(document.body);
    }

    if (motionQuery.addEventListener) {
      motionQuery.addEventListener('change', onMotionChange);
    } else if (motionQuery.addListener) {
      motionQuery.addListener(onMotionChange);
    }

    return () => {
      stopLoop();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (resizeObserver) resizeObserver.disconnect();
      if (motionQuery.removeEventListener) {
        motionQuery.removeEventListener('change', onMotionChange);
      } else if (motionQuery.removeListener) {
        motionQuery.removeListener(onMotionChange);
      }
    };
  }, [paused]);

  return (
    <div
      className={`ghost-backdrop ${paused ? 'ghost-paused' : ''}`}
      aria-hidden="true"
    >
      <div ref={figureRef} className="ghost-figure">
        {GHOST_LAYERS.map((layer, index) => (
          <img
            key={layer.id}
            ref={(el) => { layerRefs.current[index] = el; }}
            src={layer.src}
            alt=""
            className="ghost-layer"
            decoding="async"
          />
        ))}
        <div ref={waveRef} className="ghost-scan-wave" />
      </div>
    </div>
  );
}
