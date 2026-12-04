import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createBackdrop, type BackdropColors, type BackdropScene } from '../backdrop/scene';

function readColors(): BackdropColors {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const pick = (name: string, fallback: string) => new THREE.Color(cs.getPropertyValue(name).trim() || fallback);
  return {
    vivid: pick('--vivid', '#00f0ff'),
    vivid2: pick('--vivid-2', '#b537f2'),
    vivid3: pick('--vivid-3', '#2d9cdb'),
    dark: root.dataset.theme !== 'light',
  };
}

export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    let scene: BackdropScene;
    try {
      scene = createBackdrop(canvas, matchMedia('(max-width: 640px)').matches ? 'mobile' : 'desktop');
    } catch {
      document.documentElement.classList.add('no-webgl');
      return;
    }

    const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
    const dprCap = scene.tier === 'desktop' ? 1.5 : scene.tier === 'mobile' ? 1.25 : 1;
    const dpr = () => Math.min(window.devicePixelRatio || 1, dprCap);
    const minFrame = scene.tier === 'low' ? 33 : 0;

    let raf = 0;
    let t0 = performance.now();
    let last = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;

    const render = (t: number) => {
      cx += (tx - cx) * 0.07;
      cy += (ty - cy) * 0.07;
      scene.update(t, cx, cy);
    };

    const frame = (now: number) => {
      raf = 0;
      if (!minFrame || now - last >= minFrame) {
        last = now;
        render((now - t0) / 1000);
      }
      if (!reduceMq.matches && !document.hidden) raf = requestAnimationFrame(frame);
    };

    // 减弱动态时只画一帧静态画面，其余情况保证循环在跑
    const kick = () => {
      if (reduceMq.matches) render(0);
      else if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };

    const applySize = () => scene.resize(window.innerWidth, window.innerHeight, dpr());
    const applyTheme = () => scene.setColors(readColors());
    const onResize = () => {
      applySize();
      kick();
    };
    const onMove = (e: PointerEvent) => {
      if (reduceMq.matches) return;
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else {
        t0 = performance.now();
        kick();
      }
    };
    const onReduce = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      kick();
    };

    const observer = new MutationObserver(() => {
      applyTheme();
      kick();
    });

    applySize();
    applyTheme();
    kick();

    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    reduceMq.addEventListener('change', onReduce);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
      reduceMq.removeEventListener('change', onReduce);
      if (raf) cancelAnimationFrame(raf);
      scene.dispose();
    };
  }, []);

  return (
    <div aria-hidden className="deck">
      <div className="deck-dark" />
      <div className="deck-light" />
      <div className="deck-fallback" />
      <canvas className="deck-canvas" ref={ref} />
      <div className="deck-hud" />
      <div className="deck-vignette" />
      <div className="deck-scrim" />
    </div>
  );
}
