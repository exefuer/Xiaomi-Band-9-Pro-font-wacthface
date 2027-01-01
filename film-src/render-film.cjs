"use strict";
/*
 * 字形工坊 · deterministic HTML -> MP4 renderer.
 * For each 30fps frame: scrub the paused Web Animations timeline, capture a
 * lossless-timed JPEG screenshot with headless Chrome, pipe it to ffmpeg x264.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { pathToFileURL } = require("node:url");

const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const FFMPEG = process.env.FFMPEG_PATH || "C:\\Users\\Administrator\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffmpeg.exe";
const HTML = path.resolve(process.argv[2] || path.join(__dirname, "film-render.html"));
const OUT = path.resolve(process.argv[3] || path.join(__dirname, "render-video-only.mp4"));
const FPS = Number(process.env.FILM_FPS || 30);
const DURATION = Number(process.env.FILM_DURATION || 120);
const FROM = Number(process.env.FILM_FROM || 0);
const TO = Math.min(DURATION, Number(process.env.FILM_TO || DURATION));
const QUALITY = Number(process.env.FILM_JPEG_QUALITY || 97);
const CRF = Number(process.env.FILM_CRF || 20);
const PRESET = process.env.FILM_PRESET || "slow";
const LOG = path.resolve(process.env.FILM_LOG || path.join(__dirname, "render-progress.log"));
const TOTAL = Math.round((TO - FROM) * FPS);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const startedAt = performance.now();

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  fs.appendFileSync(LOG, line + "\n");
}

class CDP {
  constructor(url) {
    this.nextId = 0;
    this.pending = new Map();
    this.exceptions = [];
    this.socket = new WebSocket(url);
    this.socket.addEventListener("message", (event) => {
      const m = JSON.parse(typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8"));
      if (m.id) {
        const w = this.pending.get(m.id);
        if (!w) return;
        this.pending.delete(m.id);
        if (m.error) w.reject(new Error(JSON.stringify(m.error))); else w.resolve(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        this.exceptions.push(m.params.exceptionDetails);
      }
    });
  }
  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((res, rej) => { this.socket.addEventListener("open", res, { once: true }); this.socket.addEventListener("error", rej, { once: true }); });
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); });
  }
}

async function waitFor(fn, label, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const value = await fn(); if (value) return value; } catch (_) {}
    await sleep(100);
  }
  throw new Error("Timed out waiting for " + label);
}

(async () => {
  fs.writeFileSync(LOG, "");
  if (!fs.existsSync(HTML)) throw new Error("Missing render HTML: " + HTML);
  if (!fs.existsSync(CHROME)) throw new Error("Missing Chrome: " + CHROME);
  if (!fs.existsSync(FFMPEG)) throw new Error("Missing ffmpeg: " + FFMPEG);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "glyph-film-profile-"));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });

  const ffArgs = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(FPS), "-i", "-",
    "-an", "-c:v", "libx264", "-preset", PRESET, "-crf", String(CRF),
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.1",
    "-r", String(FPS), "-g", String(FPS * 2), "-keyint_min", String(FPS),
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
    "-x264-params", "aq-mode=3:aq-strength=0.9:deblock=-1,-1",
    "-movflags", "+faststart", "-metadata", "title=字形工坊 · 把喜欢的字体，装进表盘。",
    "-metadata", "artist=字形工坊 / 徐梦圆《China-P》",
    "-metadata", "comment=本项目以 AGPL-3.0 开源。使用风险提示见片内 01:39–01:50。",
    OUT,
  ];
  const ff = spawn(FFMPEG, ffArgs, { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
  let ffErr = "";
  ff.stderr.on("data", (chunk) => { ffErr += chunk.toString(); });
  const ffClosed = new Promise((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${ffErr.slice(-2000)}`)));
  });

  const chrome = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--remote-debugging-port=0", "--remote-allow-origins=*",
    "--user-data-dir=" + profile, "--window-size=1920,1080", "about:blank",
  ], { stdio: "ignore", windowsHide: true });

  try {
    const port = await waitFor(() => {
      const f = path.join(profile, "DevToolsActivePort");
      return fs.existsSync(f) ? fs.readFileSync(f, "utf8").split(/\r?\n/)[0] : null;
    }, "Chrome DevTools port");
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const cdp = new CDP(targets.find((x) => x.type === "page").webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: pathToFileURL(HTML).href + "?capture=1" });
    const evaluate = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await waitFor(() => evaluate(`!!window.film && window.film.animationCount > 0 && document.readyState === "complete"`), "film timeline");
    await evaluate(`Promise.all(Array.from(document.images).map(i => i.decode().catch(()=>{})))`);
    await evaluate(`document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))`);
    const info = JSON.parse(await evaluate(`JSON.stringify({animations:window.film.animationCount,duration:window.film.duration,fps:window.film.fps,title:document.title,images:Array.from(document.images).map(i=>[i.naturalWidth,i.naturalHeight]),stage:document.getElementById('stage').getBoundingClientRect().toJSON()})`));
    log(`RENDER START ${JSON.stringify({ from: FROM, to: TO, fps: FPS, frames: TOTAL, jpegQuality: QUALITY, crf: CRF, preset: PRESET, out: OUT })}`);
    log(`PAGE ${JSON.stringify(info)}`);
    if (info.animations < 150 || info.duration !== 120 || info.fps !== 30) throw new Error("Unexpected film timeline metadata: " + JSON.stringify(info));

    let lastReport = performance.now();
    for (let i = 0; i < TOTAL; i++) {
      const t = FROM + i / FPS;
      await evaluate(`(() => { window.film.seek(${t}); return new Promise(r => requestAnimationFrame(r)); })()`);
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: QUALITY, fromSurface: true });
      const frame = Buffer.from(shot.data, "base64");
      if (frame.length < 20000) throw new Error(`Frame ${i} looks empty (${frame.length} bytes)`);
      if (!ff.stdin.write(frame)) await once(ff.stdin, "drain");
      if (i % 30 === 0 || i === TOTAL - 1) {
        const now = performance.now();
        if (now - lastReport > 15000 || i === TOTAL - 1) {
          lastReport = now;
          const elapsed = (now - startedAt) / 1000;
          const rate = (i + 1) / elapsed;
          const eta = (TOTAL - i - 1) / rate;
          log(`progress ${i + 1}/${TOTAL} (${((i + 1) / TOTAL * 100).toFixed(1)}%) time=${t.toFixed(2)}s speed=${rate.toFixed(2)}fps elapsed=${elapsed.toFixed(1)}s eta=${eta.toFixed(0)}s`);
        }
      }
    }
    ff.stdin.end();
    await ffClosed;
    const elapsed = (performance.now() - startedAt) / 1000;
    log(`VIDEO DONE ${TOTAL} frames in ${elapsed.toFixed(1)}s -> ${OUT} (${fs.statSync(OUT).size} bytes)`);
    if (cdp.exceptions.length) throw new Error("Page exceptions: " + JSON.stringify(cdp.exceptions));
  } catch (error) {
    try { ff.stdin.destroy(); } catch (_) {}
    try { ff.kill(); } catch (_) {}
    log("RENDER ERROR " + (error && error.stack ? error.stack : error));
    throw error;
  } finally {
    try { chrome.kill(); } catch (_) {}
  }
})().catch((error) => { console.error(error); process.exit(1); });
