"use strict";

/*
 * Real-browser smoke test: uploads a font through the actual file input,
 * clicks the Generate and Download controls, then verifies the downloaded file.
 * Run: node tests/e2e.cjs
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const FONT = process.env.FONT_PATH || "C:\\Users\\Administrator\\Desktop\\BiliTerminal-2.9.8fix\\app\\src\\main\\res\\font\\hywh.ttf";
const SMALL_FONT = path.join(process.env.FONT_TEST_DIR || "C:\\Windows\\Fonts", "arial.ttf");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CDP {
  constructor(url) {
    this.nextId = 0;
    this.pending = new Map();
    this.exceptions = [];
    this.socket = new WebSocket(url);
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8"));
      if (message.id) {
        const waiter = this.pending.get(message.id);
        if (!waiter) return;
        this.pending.delete(message.id);
        if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
        else waiter.resolve(message.result);
      } else if (message.method === "Runtime.exceptionThrown") {
        this.exceptions.push(message.params.exceptionDetails);
      }
    });
  }
  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.socket.close();
    } catch (_) {}
  }
}

async function waitFor(fn, description, timeout = 15000) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${description}${lastError ? ": " + lastError.message : ""}`);
}

async function main() {
  assert.ok(fs.existsSync(CHROME), "Chrome executable not found: " + CHROME);
  assert.ok(fs.existsSync(FONT), "Test font not found: " + FONT);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "face-gen-profile-"));
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "face-gen-downloads-"));
  const invalidFile = path.join(profile, "not-truetype.otf");
  fs.writeFileSync(invalidFile, Buffer.concat([Buffer.from("OTTO", "ascii"), Buffer.alloc(2048)]));

  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      "--remote-allow-origins=*",
      "--user-data-dir=" + profile,
      "--window-size=1440,1400",
      "about:blank",
    ],
    { stdio: "ignore" }
  );
  let cdp;
  try {
    const portFile = path.join(profile, "DevToolsActivePort");
    const port = await waitFor(() => {
      if (!fs.existsSync(portFile)) return null;
      return fs.readFileSync(portFile, "utf8").split(/\r?\n/)[0];
    }, "Chrome DevTools port");
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = targets.find((item) => item.type === "page");
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("DOM.enable");
    await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads }).catch(async () => {
      await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
    });
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });

    async function evaluate(expression) {
      const reply = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (reply.exceptionDetails) {
        throw new Error("Page exception: " + JSON.stringify(reply.exceptionDetails));
      }
      return reply.result.value;
    }
    async function json(expression) {
      return JSON.parse(await evaluate(`JSON.stringify(${expression})`));
    }
    async function screenshot(name) {
      const shot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
      fs.writeFileSync(path.join(ROOT, name), Buffer.from(shot.data, "base64"));
    }
    async function setInputFile(file) {
      const doc = await cdp.send("DOM.getDocument", { depth: 2 });
      const node = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "#fileInput" });
      await cdp.send("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [file] });
    }
    async function snapshot() {
      return json(`(() => {
        const el = id => document.getElementById(id);
        const style = id => getComputedStyle(el(id));
        return {
          title: document.title,
          ready: document.readyState,
          coreReady: !!window.FontFaceCore,
          templateChars: el("face-template").textContent.trim().length,
          themePrimary: getComputedStyle(document.documentElement).getPropertyValue("--md-primary").trim(),
          surfaceColor: style("statusText").color,
          cardRadius: getComputedStyle(document.querySelector(".upload-card")).borderRadius,
          buttonRadius: style("generateBtn").borderRadius,
          buttonBackground: style("generateBtn").backgroundColor,
          dropHidden: el("dropzone").hidden,
          detailsHidden: el("fileDetails").hidden,
          errorHidden: el("fileError").hidden,
          errorText: el("errorText").textContent,
          fileName: el("fileName").textContent,
          family: el("metaFamily").textContent,
          style: el("metaStyle").textContent,
          glyphs: el("metaGlyphs").textContent,
          faceId: el("faceId").textContent,
          titleValue: el("faceTitle").value,
          titleCount: el("titleCount").textContent,
          generateDisabled: el("generateBtn").disabled,
          generateBusy: el("generateBtn").classList.contains("is-busy"),
          status: el("statusText").textContent,
          statusClass: el("statusText").className,
          deviceBadge: document.querySelector(".device-badge") ? document.querySelector(".device-badge").textContent.replace(/\\s+/g, " ").trim() : "",
          deviceDisplay: document.querySelector(".device-badge") ? getComputedStyle(document.querySelector(".device-badge")).display : "",
          resultHidden: el("resultCard").hidden,
          resultName: el("resultName").textContent,
          resultSize: el("resultSize").textContent,
          resultGlyphs: el("resultGlyphs").textContent,
          download: el("downloadLink").getAttribute("download"),
          downloadHref: el("downloadLink").href,
          specimenFont: el("specimenMain").style.fontFamily,
          fontLoaded: /FacePreview_/.test(el("specimenMain").style.fontFamily) ? document.fonts.check('30px "' + el("specimenMain").style.fontFamily.split('"')[1] + '"') : false,
        };
      })()`);
    }
    async function upload(file, expectedName) {
      await setInputFile(file);
      await waitFor(async () => {
        const s = await snapshot();
        return (!s.detailsHidden && s.fileName === expectedName) || (!s.errorHidden);
      }, "file input change to be processed");
      return snapshot();
    }

    const base = pathToFileURL(path.join(ROOT, "index.html")).href;
    await cdp.send("Page.navigate", { url: base });
    const initial = await waitFor(async () => {
      const s = await snapshot();
      return s.ready === "complete" && s.coreReady ? s : null;
    }, "page to load");
    assert.equal(initial.title, "字形工坊 · 小米手环 9 Pro 字体 Face 生成器");
    assert.equal(initial.deviceBadge, "适用设备：小米手环 9 Pro");
    assert.equal(initial.deviceDisplay, "flex");
    assert.equal(initial.templateChars, 4474268);
    assert.equal(initial.themePrimary, "#006c51");
    assert.equal(initial.cardRadius, "38px");
    assert.equal(initial.buttonRadius, "999px");
    assert.equal(initial.dropHidden, false);
    assert.equal(initial.detailsHidden, true);
    assert.equal(initial.generateDisabled, true);
    assert.equal(initial.resultHidden, true);
    console.log("PASS initial page, inline template and disabled Generate button");

    // 1. Upload a real Chinese TrueType font through the file input.
    let s = await upload(FONT, path.basename(FONT));
    assert.equal(s.errorHidden, true);
    assert.equal(s.dropHidden, true);
    assert.equal(s.detailsHidden, false);
    assert.equal(s.family, "HYWenHei");
    assert.equal(s.style, "85W");
    assert.match(s.glyphs, /10,316/);
    assert.match(s.faceId, /^[1-9][0-9]{8}$/);
    const defaultTitleId = s.faceId;
    assert.equal(s.generateDisabled, false);
    assert.match(s.status, /字体已就绪/);
    await waitFor(async () => (await snapshot()).fontLoaded, "uploaded font specimen to load");
    await waitFor(async () => (await snapshot()).buttonBackground === "rgb(0, 108, 81)", "enabled button color transition");
    console.log("PASS upload parsed metadata, generated deterministic ID, rendered live preview");

    // 2. Edit public metadata and capture the filled-in state.
    await evaluate(`(() => { const el = document.getElementById("faceTitle"); el.value = "汉仪文黑 85W"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    s = await snapshot();
    assert.equal(s.titleCount, "8 / 21");
    assert.match(s.faceId, /^[1-9][0-9]{8}$/);
    assert.notEqual(s.faceId, defaultTitleId);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1430, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await screenshot("preview.png");
    console.log("PASS title edit refreshes counter and numeric ID");

    // 3. Generate using the real button and wait for a ready blob download.
    await evaluate(`document.getElementById("generateBtn").click()`);
    await waitFor(async () => {
      const current = await snapshot();
      return !current.resultHidden || current.statusClass.includes("is-error") ? current : null;
    }, "generated result");
    s = await snapshot();
    assert.equal(s.resultHidden, false, s.status);
    assert.equal(s.download, "hywh_字体安装.face");
    assert.match(s.downloadHref, /^blob:/);
    assert.match(s.resultName, /hywh_字体安装\.face/);
    assert.match(s.resultSize, /MB/);
    assert.match(s.resultGlyphs, /10,316/);
    assert.equal(s.generateBusy, false);
    assert.equal(s.statusClass.includes("is-success"), true);
    assert.equal(cdp.exceptions.length, 0, JSON.stringify(cdp.exceptions));
    console.log("PASS Generate button produced a downloadable blob:", s.resultName);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1640, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.scrollTo(0, 0)`);
    await sleep(200);
    await screenshot("preview-result.png");

    await evaluate(`document.getElementById("downloadLink").click()`);
    const downloaded = await waitFor(() => {
      const files = fs.readdirSync(downloads).filter((name) => name.endsWith(".face"));
      return files.length ? path.join(downloads, files[0]) : null;
    }, "downloaded .face file");
    await sleep(200);
    const face = fs.readFileSync(downloaded);
    assert.equal(path.basename(downloaded), "hywh_字体安装.face");
    assert.equal(face.readUInt32LE(0), 0x1234a55a);
    assert.equal(face.readUInt32LE(0x20), 0x325a48);
    assert.equal(face.readUInt32LE(0xa8 + 4), 0x325a48);
    const packed = face.readUInt32LE(0x150);
    assert.equal(packed >>> 24, 12);
    assert.equal(packed & 0xffffff, fs.statSync(FONT).size);
    assert.equal(face.subarray(0x164, 0x170).toString("ascii"), "lua/font.ttf");
    assert.deepEqual(face.subarray(0x170, 0x170 + fs.statSync(FONT).size), fs.readFileSync(FONT));
    const idText = face.subarray(0x28, face.indexOf(0, 0x28)).toString("ascii");
    assert.match(idText, /^[1-9][0-9]{8}$/);
    assert.equal(idText, s.faceId);
    const titleEnd = face.indexOf(0, 0x68);
    assert.equal(face.subarray(0x68, titleEnd).toString("utf8"), "汉仪文黑 85W");
    assert.equal(face.subarray(-5088).equals(fs.readFileSync(path.join(ROOT, "src", "template.face")).subarray(-5088)), true);
    console.log("PASS downloaded file has expected metadata, script and byte-identical embedded font");
    console.log("  file:", downloaded, "bytes:", face.length, "sha256:", crypto.createHash("sha256").update(face).digest("hex"));

    // 4. Changing title invalidates the old result; a smaller font regenerates with shifted offsets.
    await evaluate(`(() => { const el = document.getElementById("faceTitle"); el.value = "Arial 测试"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    s = await snapshot();
    assert.equal(s.resultHidden, true);
    assert.match(s.status, /重新生成/);
    s = await upload(SMALL_FONT, "arial.ttf");
    assert.equal(s.errorHidden, true);
    assert.equal(s.family, "Arial");
    await evaluate(`document.getElementById("generateBtn").click()`);
    s = await waitFor(async () => {
      const current = await snapshot();
      return !current.resultHidden ? current : null;
    }, "second generated result");
    assert.equal(s.download, "arial_字体安装.face");
    assert.equal(s.resultHidden, false);
    assert.match(s.faceId, /^[1-9][0-9]{8}$/);

    // Material state-layer ripple is created on pointer down and cleans itself up.
    const ripple = JSON.parse(await evaluate(`JSON.stringify((() => {
      const button = document.getElementById("replaceBtn");
      button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 8, clientY: 8 }));
      const ink = button.querySelector(".m3-ripple");
      return ink ? { found: true, hidden: ink.getAttribute("aria-hidden"), position: getComputedStyle(ink).position } : { found: false };
    })())`));
    assert.deepEqual(ripple, { found: true, hidden: "true", position: "absolute" });
    await waitFor(async () => evaluate(`!document.querySelector("#replaceBtn .m3-ripple")`), "Material ripple cleanup");
    console.log("PASS Material tonal tokens, pill button, large card radius, and state-layer ripple");
    await evaluate(`document.getElementById("downloadLink").click()`);
    const downloadedSmall = await waitFor(() => {
      const files = fs.readdirSync(downloads).filter((name) => name.endsWith(".face"));
      const hit = files.find((name) => name === "arial_字体安装.face");
      return hit ? path.join(downloads, hit) : null;
    }, "downloaded small-font face");
    await sleep(200);
    const smallFace = fs.readFileSync(downloadedSmall);
    const smallFont = fs.readFileSync(SMALL_FONT);
    const delta = smallFont.length - 3283784;
    assert.equal(smallFace.length, 3355700 + delta);
    assert.equal(smallFace.readUInt32LE(0x20), 0x325a48 + delta);
    assert.equal(smallFace.readUInt32LE(0x11c), 20 + 12 + smallFont.length);
    assert.equal(smallFace.readUInt32LE(0x120 + 8), 0x332034 + delta);
    assert.equal(smallFace.readUInt32LE(0x150) & 0xffffff, smallFont.length);
    assert.deepEqual(smallFace.subarray(0x170, 0x170 + smallFont.length), smallFont);
    const smallIdText = smallFace.subarray(0x28, smallFace.indexOf(0, 0x28)).toString("ascii");
    assert.match(smallIdText, /^[1-9][0-9]{8}$/);
    assert.equal(smallIdText, s.faceId);
    console.log("PASS re-upload and smaller-font download; offsets shifted by", delta, "bytes");

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(`window.scrollTo(0, 0)`);
    await sleep(250);
    await screenshot("preview-mobile.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1430, deviceScaleFactor: 1, mobile: false });

    // 5. Invalid uploads show a useful message and disable Generate.
    s = await upload(invalidFile, "not-truetype.otf");
    assert.equal(s.errorHidden, false);
    assert.match(s.errorText, /OpenType\/CFF/);
    assert.equal(s.detailsHidden, true);
    assert.equal(s.dropHidden, false);
    assert.equal(s.generateDisabled, true);
    assert.equal(s.resultHidden, true);
    console.log("PASS invalid OTF upload shows a clear error and disables generation");

    assert.equal(cdp.exceptions.length, 0, JSON.stringify(cdp.exceptions));
    console.log("ALL BROWSER E2E TESTS PASSED");
  } finally {
    if (cdp) {
      try {
        await Promise.race([cdp.send("Browser.close"), sleep(800)]);
      } catch (_) {}
      cdp.close();
    }
    await sleep(250);
    try {
      chrome.kill();
    } catch (_) {}
    await sleep(200);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    fs.rmSync(downloads, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
