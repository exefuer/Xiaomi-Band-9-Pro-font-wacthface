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
const Core = require("../src/core.js");
const FacePreview = require("../src/preview.js");

const ROOT = path.resolve(__dirname, "..");
const TEMPLATE = fs.readFileSync(path.join(ROOT, "src", "template.face"));
const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const FONT = process.env.FONT_PATH || "C:\\Users\\Administrator\\Desktop\\BiliTerminal-2.9.8fix\\app\\src\\main\\res\\font\\hywh.ttf";
const SMALL_FONT = path.join(process.env.FONT_TEST_DIR || "C:\\Windows\\Fonts", "arial.ttf");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function readResource(bytes, index) {
  const sec5 = bytes.readUInt32LE(0xa8 + 12 + 5 * 8);
  const row = sec5 + index * 16;
  const offset = bytes.readUInt32LE(row + 8);
  const size = bytes.readUInt32LE(row + 12);
  const packed = bytes.readUInt32LE(offset);
  const nameLength = packed >>> 24;
  const dataLength = packed & 0xffffff;
  return {
    offset,
    size,
    nameLength,
    dataLength,
    name: bytes.subarray(offset + 20, offset + 20 + nameLength).toString("ascii"),
    data: bytes.subarray(offset + 20 + nameLength, offset + 20 + nameLength + dataLength),
  };
}

function parseGeneratedFace(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x1234a55a);
  const previewOffset = bytes.readUInt32LE(0x20);
  assert.equal(bytes.readUInt32LE(0xa8 + 4), previewOffset);
  const previewLength = 12 + bytes.readUInt32LE(previewOffset + 8);
  const preview = bytes.subarray(previewOffset, previewOffset + previewLength);
  const font = readResource(bytes, 0);
  const main = readResource(bytes, 1);
  assert.equal(main.offset, previewOffset + ((previewLength + 3) & ~3));
  assert.equal(main.offset + main.size, bytes.length);
  assert.equal(bytes.readUInt32LE(0x120 + 8), main.offset);
  assert.equal(bytes.readUInt32LE(0x120 + 12), main.size);
  return { previewOffset, previewLength, preview, font, main };
}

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
    async function setFieldValue(id, value) {
      await evaluate(`(() => {
        const el = document.getElementById(${JSON.stringify(id)});
        el.value = ${JSON.stringify(value)};
        el.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
    }
    async function canvasHash() {
      return evaluate(`(async () => {
        const data = document.getElementById("facePreviewCanvas").getContext("2d").getImageData(0, 0, 230, 328).data;
        const digest = await crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      })()`);
    }
    async function snapshot() {
      return json(`(() => {
        const el = id => document.getElementById(id);
        const style = id => getComputedStyle(el(id));
        return {
          title: document.title,
          ready: document.readyState,
          coreReady: !!window.FontFaceCore,
          previewApiReady: !!window.FacePreview,
          templateChars: el("face-template").textContent.trim().length,
          themePrimary: getComputedStyle(document.body).getPropertyValue("--mx-primary").trim(),
          miuixVersion: window.Miuix ? window.Miuix.version : "",
          themeMode: document.body.dataset.theme || "",
          symbolCount: document.querySelectorAll("mx-symbol > svg").length,
          surfaceColor: style("statusText").color,
          cardRadius: getComputedStyle(document.querySelector(".upload-card")).borderRadius,
          buttonRadius: style("generateBtn").borderRadius,
          buttonBackground: style("generateBtn").backgroundColor,
          buttonImage: style("generateBtn").backgroundImage,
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
          developerValue: el("developerName").value,
          developerCount: el("developerCount").textContent,
          urlValue: el("previewUrl").value,
          urlCount: el("urlCount").textContent,
          hintValue: el("chineseHint").value,
          hintCount: el("hintCount").textContent,
          canvasWidth: el("facePreviewCanvas").width,
          canvasHeight: el("facePreviewCanvas").height,
          canvasCssWidth: el("facePreviewCanvas").offsetWidth,
          canvasCssHeight: el("facePreviewCanvas").offsetHeight,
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
      return s.ready === "complete" && s.coreReady && s.previewApiReady ? s : null;
    }, "page to load");
    assert.equal(initial.title, "字形工坊 · 小米手环 9 Pro 字体 Face 生成器");
    assert.equal(initial.deviceBadge, "适用设备：小米手环 9 Pro");
    assert.equal(initial.deviceDisplay, "flex");
    assert.equal(initial.templateChars, 4474268);
    assert.equal(initial.themePrimary, "#3482ff");
    assert.equal(initial.miuixVersion, "1.0.0rc5");
    assert.equal(initial.themeMode, "light");
    assert.equal(initial.symbolCount, 18);
    assert.equal(initial.cardRadius, "20px");
    assert.equal(initial.buttonRadius, "16px");
    assert.equal(initial.developerValue, Core.DEFAULT_DEVELOPER);
    assert.equal(initial.urlValue, FacePreview.DEFAULT_URL);
    assert.equal(initial.hintValue, Core.DEFAULT_HINT);
    assert.equal(initial.developerCount, "7 / 18");
    assert.equal(initial.urlCount, Array.from(FacePreview.DEFAULT_URL).length + " / 96");
    assert.equal(initial.hintCount, Array.from(Core.DEFAULT_HINT).length + " / 36");
    assert.equal(initial.canvasWidth, 230);
    assert.equal(initial.canvasHeight, 328);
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
    assert.equal(s.canvasCssWidth, 230);
    assert.equal(s.canvasCssHeight, 328);
    assert.match(s.status, /字体已就绪/);
    await waitFor(async () => (await snapshot()).fontLoaded, "uploaded font specimen to load");
    await waitFor(async () => (await snapshot()).buttonImage.includes("gradient"), "enabled Miuix primary button gradient");
    const defaultPreviewHash = await canvasHash();
    assert.match(defaultPreviewHash, /^[0-9a-f]{64}$/);
    const previewDataUrl = await evaluate(`document.getElementById("facePreviewCanvas").toDataURL("image/png")`);
    fs.writeFileSync(path.join(ROOT, "face-preview.png"), Buffer.from(previewDataUrl.split(",")[1], "base64"));
    console.log("PASS upload parsed metadata, numeric ID, live preview canvas and default customization");

    // 2. Edit public metadata and capture the filled-in state.
    await evaluate(`(() => { const el = document.getElementById("faceTitle"); el.value = "汉仪文黑 85W"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    s = await snapshot();
    assert.equal(s.titleCount, "8 / 21");
    assert.match(s.faceId, /^[1-9][0-9]{8}$/);
    assert.notEqual(s.faceId, defaultTitleId);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1860, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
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
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 2040, deviceScaleFactor: 1, mobile: false });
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
    const parsed = parseGeneratedFace(face);
    assert.equal(path.basename(downloaded), "hywh_字体安装.face");
    assert.equal(parsed.previewOffset, 0x325a48);
    const packed = face.readUInt32LE(0x150);
    assert.equal(packed >>> 24, 12);
    assert.equal(packed & 0xffffff, fs.statSync(FONT).size);
    assert.equal(face.subarray(0x164, 0x170).toString("ascii"), "lua/font.ttf");
    assert.deepEqual(face.subarray(0x170, 0x170 + fs.statSync(FONT).size), fs.readFileSync(FONT));
    assert.equal(parsed.font.offset, 0x150);
    assert.equal(parsed.font.name, "lua/font.ttf");
    assert.deepEqual(Buffer.from(parsed.font.data), fs.readFileSync(FONT));
    const idText = face.subarray(0x28, face.indexOf(0, 0x28)).toString("ascii");
    assert.match(idText, /^[1-9][0-9]{8}$/);
    assert.equal(idText, s.faceId);
    const titleEnd = face.indexOf(0, 0x68);
    assert.equal(face.subarray(0x68, titleEnd).toString("utf8"), "汉仪文黑 85W");
    const decodedDefaultPreview = Core.decodePreviewBlock(parsed.preview);
    assert.equal(decodedDefaultPreview.width, 230);
    assert.equal(decodedDefaultPreview.height, 328);
    assert.equal(sha256(Buffer.from(decodedDefaultPreview.rgba)), defaultPreviewHash);
    const oldTemplatePreviewLength = 12 + TEMPLATE.readUInt32LE(0x325a48 + 8);
    assert.equal(parsed.preview.equals(TEMPLATE.subarray(0x325a48, 0x325a48 + oldTemplatePreviewLength)), false);
    const defaultScript = parsed.main.data.toString("utf8");
    for (const expected of [
      'local USER_HINT = "' + Core.DEFAULT_HINT + '"',
      "小米手环 9 Pro 字体安装器",
      'text = "安装"',
      'text = "恢复"',
      "bg_color = '#89f8c7'",
      "bg_color = '#e9deff'",
      "radius = lvgl.RADIUS_CIRCLE",
      "pad_left = 28",
      "pad_right = 28",
      "正在自动备份当前字体",
      "自动备份失败，已取消安装",
      "local installedMarkerPath = imgPath('.font-face-installed')",
      "已启用防重复安装保护",
      "检测到字体已安装，已禁止重复安装",
      "os.remove(installedMarkerPath)",
    ]) {
      assert.ok(defaultScript.includes(expected), "missing default Chinese installer text: " + expected);
    }
    for (const removed of [
      'text = "Backup"',
      'text = "Install"',
      'text = "Reset"',
      "Band 9 Pro font installer",
      "USER_DEVELOPER",
      "local credit",
      'text = "@"',
      "@" + Core.DEFAULT_DEVELOPER,
      "@Velvetine",
      "GiveMeFive",
    ]) {
      assert.equal(defaultScript.includes(removed), false, "unwanted legacy/credit text remains: " + removed);
    }
    console.log("PASS downloaded face embeds default URL preview, Chinese installer and byte-identical font");
    console.log("  file:", downloaded, "bytes:", face.length, "sha256:", sha256(face));
    if (process.env.E2E_ARTIFACT_DIR) {
      fs.mkdirSync(process.env.E2E_ARTIFACT_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.E2E_ARTIFACT_DIR, "sample-default.face"), face);
    }

    // 4. Each customization updates the live bitmap and invalidates the generated file.
    const custom = {
      developer: "测试开发者",
      url: "https://example.com/custom-face/",
      hint: "这是自定义中文提示，安装前自动备份。",
    };
    await setFieldValue("developerName", custom.developer);
    const developerPreviewHash = await canvasHash();
    assert.notEqual(developerPreviewHash, defaultPreviewHash);
    s = await snapshot();
    assert.equal(s.developerValue, custom.developer);
    assert.equal(s.developerCount, Array.from(custom.developer).length + " / 18");
    assert.equal(s.resultHidden, true);
    assert.match(s.status, /预览或提示已更新/);
    await setFieldValue("previewUrl", custom.url);
    const urlPreviewHash = await canvasHash();
    assert.notEqual(urlPreviewHash, developerPreviewHash);
    await setFieldValue("chineseHint", custom.hint);
    const customPreviewHash = await canvasHash();
    assert.notEqual(customPreviewHash, urlPreviewHash);
    s = await snapshot();
    assert.equal(s.urlValue, custom.url);
    assert.equal(s.urlCount, Array.from(custom.url).length + " / 96");
    assert.equal(s.hintValue, custom.hint);
    assert.equal(s.hintCount, Array.from(custom.hint).length + " / 36");
    assert.equal(s.generateDisabled, false);
    // Switching back to an earlier field value must restore the same bitmap.
    await setFieldValue("developerName", Core.DEFAULT_DEVELOPER);
    await setFieldValue("developerName", custom.developer);
    assert.equal(await canvasHash(), customPreviewHash);
    console.log("PASS developer, URL and Chinese hint each re-render the live face preview");

    // 5. Changing title invalidates the old result; a smaller font regenerates with shifted offsets.
    await evaluate(`(() => { const el = document.getElementById("faceTitle"); el.value = "Arial 测试"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    s = await snapshot();
    assert.equal(s.resultHidden, true);
    assert.match(s.status, /重新生成/);
    s = await upload(SMALL_FONT, "arial.ttf");
    assert.equal(s.errorHidden, true);
    assert.equal(s.family, "Arial");
    assert.equal(s.developerValue, custom.developer);
    assert.equal(s.urlValue, custom.url);
    assert.equal(s.hintValue, custom.hint);
    assert.equal(await canvasHash(), customPreviewHash);
    await evaluate(`document.getElementById("generateBtn").click()`);
    s = await waitFor(async () => {
      const current = await snapshot();
      return !current.resultHidden ? current : null;
    }, "second generated result");
    assert.equal(s.download, "arial_字体安装.face");
    assert.equal(s.resultHidden, false);
    assert.match(s.faceId, /^[1-9][0-9]{8}$/);

    // Miuix pressed ripple is created on pointer down and cleans itself up.
    const ripple = JSON.parse(await evaluate(`JSON.stringify((() => {
      const button = document.getElementById("replaceBtn");
      button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 8, clientY: 8 }));
      const ink = button.querySelector(".mx-ripple");
      return ink ? { found: true, hidden: ink.getAttribute("aria-hidden"), position: getComputedStyle(ink).position } : { found: false };
    })())`));
    assert.deepEqual(ripple, { found: true, hidden: "true", position: "absolute" });
    await waitFor(async () => evaluate(`!document.querySelector("#replaceBtn .mx-ripple")`), "Miuix ripple cleanup");
    console.log("PASS Miuix runtime, primary tokens, symbols and pressed ripple");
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
    const smallParsed = parseGeneratedFace(smallFace);
    assert.equal(smallParsed.previewOffset, 0x325a48 + delta);
    assert.equal(smallFace.readUInt32LE(0x11c), 20 + 12 + smallFont.length);
    assert.equal(smallFace.readUInt32LE(0x150) & 0xffffff, smallFont.length);
    assert.deepEqual(Buffer.from(smallParsed.font.data), smallFont);
    const smallIdText = smallFace.subarray(0x28, smallFace.indexOf(0, 0x28)).toString("ascii");
    assert.match(smallIdText, /^[1-9][0-9]{8}$/);
    assert.equal(smallIdText, s.faceId);
    const smallDecodedPreview = Core.decodePreviewBlock(smallParsed.preview);
    assert.equal(sha256(Buffer.from(smallDecodedPreview.rgba)), customPreviewHash);
    const customScript = smallParsed.main.data.toString("utf8");
    assert.ok(customScript.includes('local USER_HINT = "' + custom.hint + '"'));
    assert.equal(customScript.includes('local USER_HINT = "' + Core.DEFAULT_HINT + '"'), false);
    assert.equal(customScript.includes(custom.developer), false);
    assert.equal(customScript.includes("USER_DEVELOPER"), false);
    assert.equal(customScript.includes('text = "@"'), false);
    assert.ok(customScript.includes("小米手环 9 Pro 字体安装器"));
    assert.equal(smallFace.length, smallParsed.main.offset + smallParsed.main.size);
    console.log("PASS smaller font with custom developer, URL bitmap and Chinese hint; offsets shifted by", delta, "bytes");
    if (process.env.E2E_ARTIFACT_DIR) {
      fs.writeFileSync(path.join(process.env.E2E_ARTIFACT_DIR, "sample-custom.face"), smallFace);
    }

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(`window.scrollTo(0, 0)`);
    await sleep(250);
    await screenshot("preview-mobile.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1430, deviceScaleFactor: 1, mobile: false });

    // 6. Invalid uploads show a useful message and disable Generate.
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
