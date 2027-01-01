/* 字形工坊 · 120-second film clock.
 * One paused Web Animations timeline scrubbed deterministically to any second.
 * Used by the offline HTML->JPEG->H.264 frame renderer; also optionally playable
 * in a browser with ?t=12.34 or ?autoplay=1 for quick manual inspection.
 */
(() => {
  "use strict";
  const DURATION = 120.0;
  const FPS = 30;
  const root = document.documentElement;
  const stage = document.getElementById("stage");
  root.classList.add("capture-frame");
  let animations = [];
  let t = 0;
  let playing = false;
  let raf = 0;
  let lastNow = 0;

  function clamp(value, lo, hi) { return Math.min(hi, Math.max(lo, value)); }

  function refresh() {
    animations = stage.getAnimations({ subtree: true });
    for (const animation of animations) animation.pause();
    return animations.length;
  }

  function seek(seconds) {
    t = clamp(Number(seconds) || 0, 0, DURATION);
    const ms = Math.round(t * 1000);
    for (const animation of animations) {
      try { animation.currentTime = ms; } catch (_) { /* ignore detached */ }
    }
    return t;
  }

  function tick(now) {
    if (!playing) return;
    const delta = Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (t + delta >= DURATION) {
      seek(DURATION);
      playing = false;
      return;
    }
    seek(t + delta);
    raf = requestAnimationFrame(tick);
  }

  function play(from) {
    if (typeof from === "number") seek(from);
    if (t >= DURATION) seek(0);
    playing = true;
    lastNow = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
  }

  refresh();
  const params = new URLSearchParams(location.search);
  const paramT = params.get("t");
  seek(paramT === null ? 0 : Number(paramT));
  if (params.get("autoplay") === "1") requestAnimationFrame(() => play());

  window.film = {
    duration: DURATION,
    fps: FPS,
    frames: DURATION * FPS,
    seek,
    refresh,
    play,
    pause,
    get time() { return t; },
    get playing() { return playing; },
    get animationCount() { return animations.length; },
  };

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => refresh());
})();
