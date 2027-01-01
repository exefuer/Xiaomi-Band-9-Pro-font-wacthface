/* 字形工坊 · HTML film player.
 * All picture animation is authored as CSS keyframes on one absolute timeline.
 * This controller pauses every Web Animation and scrubs its currentTime, so
 * playback, pausing, chapter jumps and clean-frame captures share one clock.
 */
(() => {
  "use strict";

  const DURATION = 35.0;
  const POSTER_TIME = 1.72;
  const CHAPTERS = [
    { at: 0, label: "序章" },
    { at: 4.6, label: "01 上传" },
    { at: 9.9, label: "02 解析" },
    { at: 15.7, label: "03 定制" },
    { at: 21.7, label: "04 生成" },
    { at: 28.25, label: "05 片尾" },
  ];

  const root = document.documentElement;
  const film = document.getElementById("film");
  const stage = document.getElementById("stage");
  const poster = document.getElementById("poster");
  const posterPlay = document.getElementById("posterPlay");
  const filmUi = document.getElementById("filmUi");
  const playToggle = document.getElementById("playToggle");
  const fullscreenBtn = document.getElementById("fullscreenBtn");
  const timeline = document.getElementById("timeline");
  const timelineFill = document.getElementById("timelineFill");
  const timelineKnob = document.getElementById("timelineKnob");
  const timelineTicks = document.getElementById("timelineTicks");
  const chaptersRoot = document.getElementById("chapters");
  const timecode = document.getElementById("timecode");

  const params = new URLSearchParams(location.search);
  const isCapture = params.get("capture") === "1";
  const isPosterCapture = isCapture && params.get("poster") === "1";
  if (isCapture) {
    root.classList.add("capture-frame");
    if (isPosterCapture) root.classList.add("capture-poster");
  }

  let animations = [];
  let t = 0;
  let playing = false;
  let scrubbing = false;
  let scrubWasPlaying = false;
  let raf = 0;
  let lastNow = 0;
  let idleTimer = 0;

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const pad = (n) => String(Math.floor(n)).padStart(2, "0");
  const clock = (seconds) => `${pad(seconds / 60)}:${pad(seconds % 60)}`;
  const chapterButtons = [];

  function fitStage() {
    const frame = film.getBoundingClientRect();
    const scale = Math.max(0.05, Math.min(frame.width / 1920, frame.height / 1080));
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }

  function buildTransport() {
    for (const chapter of CHAPTERS) {
      const tick = document.createElement("i");
      tick.style.left = `${(chapter.at / DURATION) * 100}%`;
      timelineTicks.appendChild(tick);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chapter-btn";
      button.textContent = chapter.label;
      button.title = `跳到 ${chapter.label} · ${clock(chapter.at)}`;
      button.setAttribute("aria-label", `跳到 ${chapter.label}，${clock(chapter.at)}`);
      button.addEventListener("click", () => {
        revealFilm();
        seek(chapter.at);
        play();
      });
      chaptersRoot.appendChild(button);
      chapterButtons.push(button);
    }
    timeline.setAttribute("aria-valuetext", "0 秒，共 35 秒");
  }

  function updateTransport() {
    const progress = clamp(t / DURATION, 0, 1);
    const percent = (progress * 100).toFixed(3);
    timelineFill.style.width = `${percent}%`;
    timelineKnob.style.left = `${percent}%`;
    timeline.setAttribute("aria-valuenow", t.toFixed(2));
    timeline.setAttribute("aria-valuetext", `${clock(t)}，共 ${clock(DURATION)}`);
    timecode.innerHTML = `${clock(t)} <i>/ ${clock(DURATION)}</i>`;
    let current = 0;
    for (let i = 0; i < CHAPTERS.length; i++) if (t >= CHAPTERS[i].at) current = i;
    for (let i = 0; i < chapterButtons.length; i++) {
      chapterButtons[i].classList.toggle("is-current", i === current);
      if (i === current) chapterButtons[i].setAttribute("aria-current", "true");
      else chapterButtons[i].removeAttribute("aria-current");
    }
  }

  function paint(nextTime) {
    t = clamp(nextTime, 0, DURATION);
    const milliseconds = Math.round(t * 1000);
    for (const animation of animations) {
      try { animation.currentTime = milliseconds; } catch (_) { /* detached animation */ }
    }
    updateTransport();
  }

  function refreshAnimations() {
    animations = stage.getAnimations({ subtree: true });
    for (const animation of animations) {
      animation.pause();
    }
  }

  function showUi() {
    film.classList.remove("is-idle");
    clearTimeout(idleTimer);
    if (playing) idleTimer = setTimeout(() => { if (playing) film.classList.add("is-idle"); }, 2400);
  }

  function updatePlayLabel() {
    let label = "播放";
    if (playing) label = "暂停";
    else if (t >= DURATION) label = "重播";
    playToggle.setAttribute("aria-label", label);
    playToggle.title = label;
  }

  function revealFilm() {
    if (poster.hidden) return;
    poster.hidden = true;
    film.classList.remove("is-poster");
    film.classList.add("is-started");
  }

  function play() {
    if (playing) return;
    if (t >= DURATION) t = 0;
    revealFilm();
    playing = true;
    film.classList.add("is-playing");
    film.classList.remove("is-ended", "is-idle");
    updatePlayLabel();
    lastNow = performance.now();
    showUi();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function pause() {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(raf);
    film.classList.remove("is-playing", "is-idle");
    clearTimeout(idleTimer);
    updatePlayLabel();
    showUi();
  }

  function finish() {
    playing = false;
    cancelAnimationFrame(raf);
    film.classList.remove("is-playing", "is-idle");
    film.classList.add("is-ended");
    paint(DURATION);
    updatePlayLabel();
    showUi();
  }

  function tick(now) {
    if (!playing) return;
    const delta = Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (t + delta >= DURATION) {
      finish();
      return;
    }
    paint(t + delta);
    raf = requestAnimationFrame(tick);
  }

  function seek(seconds) {
    const next = clamp(seconds, 0, DURATION);
    paint(next);
    film.classList.toggle("is-ended", next >= DURATION);
    if (next >= DURATION && playing) {
      playing = false;
      cancelAnimationFrame(raf);
      film.classList.remove("is-playing", "is-idle");
    }
    updatePlayLabel();
  }

  function replay() {
    if (!poster.hidden) {
      revealFilm();
    }
    film.classList.remove("is-ended");
    paint(0);
    if (!playing) play();
    else lastNow = performance.now();
    showUi();
  }

  function togglePlayback() {
    if (playing) pause();
    else if (t >= DURATION) replay();
    else play();
  }

  function jump(delta) {
    if (!poster.hidden) revealFilm();
    seek(t + delta);
    showUi();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement === film) {
      document.exitFullscreen().catch(() => {});
    } else if (film.requestFullscreen) {
      film.requestFullscreen().catch(() => {});
    } else {
      film.classList.toggle("is-expanded");
      setTimeout(fitStage, 0);
    }
  }

  function timelineTime(event) {
    const rect = timeline.getBoundingClientRect();
    return clamp((event.clientX - rect.left) / rect.width, 0, 1) * DURATION;
  }

  posterPlay.addEventListener("click", () => {
    // Begin before t=0, then the first scene fades in from darkness.
    poster.hidden = true;
    film.classList.remove("is-poster", "is-ended");
    film.classList.add("is-started");
    t = 0;
    paint(0);
    play();
  });

  playToggle.addEventListener("click", () => {
    revealFilm();
    togglePlayback();
    showUi();
  });

  fullscreenBtn.addEventListener("click", toggleFullscreen);

  timeline.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    revealFilm();
    scrubbing = true;
    scrubWasPlaying = playing;
    if (playing) pause();
    try { timeline.setPointerCapture(event.pointerId); } catch (_) {}
    seek(timelineTime(event));
    showUi();
  });

  timeline.addEventListener("pointermove", (event) => {
    if (!scrubbing) return;
    seek(timelineTime(event));
  });

  function endScrub(event) {
    if (!scrubbing) return;
    scrubbing = false;
    try { timeline.releasePointerCapture(event.pointerId); } catch (_) {}
    if (scrubWasPlaying && t < DURATION) play();
    showUi();
  }

  timeline.addEventListener("pointerup", endScrub);
  timeline.addEventListener("pointercancel", endScrub);

  timeline.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault(); event.stopPropagation(); jump(-1);
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault(); event.stopPropagation(); jump(1);
    } else if (event.key === "Home") {
      event.preventDefault(); event.stopPropagation(); seek(0); showUi();
    } else if (event.key === "End") {
      event.preventDefault(); event.stopPropagation(); seek(DURATION); showUi();
    }
  });

  film.addEventListener("pointermove", showUi);
  film.addEventListener("pointerdown", showUi);

  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    const interactive = target && target.closest && target.closest("button, a, input, textarea, select");
    if (interactive) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!poster.hidden) posterPlay.click();
      else { togglePlayback(); showUi(); }
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      if (!poster.hidden) posterPlay.click();
      else replay();
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      toggleFullscreen();
    } else if (event.key === "ArrowRight") {
      event.preventDefault(); jump(2);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault(); jump(-2);
    }
  });

  document.addEventListener("fullscreenchange", () => {
    fullscreenBtn.setAttribute("aria-label", document.fullscreenElement === film ? "退出全屏" : "进入全屏");
    requestAnimationFrame(fitStage);
  });

  if ("ResizeObserver" in window) new ResizeObserver(fitStage).observe(film);
  window.addEventListener("resize", fitStage);

  buildTransport();
  refreshAnimations();
  fitStage();

  if (isCapture) {
    poster.hidden = !isPosterCapture;
    film.classList.remove("is-poster");
    film.classList.add("is-started");
    const rawTime = params.get("t");
    const queryTime = rawTime === null ? NaN : Number(rawTime);
    paint(Number.isFinite(queryTime) ? queryTime : isPosterCapture ? POSTER_TIME : 0);
    if (params.get("autoplay") === "1" && !isPosterCapture) {
      requestAnimationFrame(() => { playing = true; film.classList.add("is-playing"); lastNow = performance.now(); raf = requestAnimationFrame(tick); });
    }
  } else {
    film.classList.add("is-poster");
    paint(POSTER_TIME);
    updatePlayLabel();
  }

  window.promo = {
    duration: DURATION,
    seek(seconds) { revealFilm(); seek(seconds); return t; },
    play,
    pause,
    replay,
    toggleFullscreen,
    get time() { return t; },
    get playing() { return playing; },
    get animationCount() { return animations.length; },
    refresh() { refreshAnimations(); paint(t); return animations.length; },
  };

  // Refresh once after webfont metrics settle, without changing the timeline.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { fitStage(); });
  }
})();
