(function () {
  "use strict";

  var Core = window.FontFaceCore;
  var FacePreview = window.FacePreview;
  var byId = function (id) {
    return document.getElementById(id);
  };

  var els = {
    fileInput: byId("fileInput"),
    dropzone: byId("dropzone"),
    fileError: byId("fileError"),
    errorText: byId("errorText"),
    fileDetails: byId("fileDetails"),
    fileName: byId("fileName"),
    fileSize: byId("fileSize"),
    replaceBtn: byId("replaceBtn"),
    metaFamily: byId("metaFamily"),
    metaStyle: byId("metaStyle"),
    metaGlyphs: byId("metaGlyphs"),
    specimenMain: byId("specimenMain"),
    specimenSub: byId("specimenSub"),
    faceTitle: byId("faceTitle"),
    titleCount: byId("titleCount"),
    faceId: byId("faceId"),
    developerName: byId("developerName"),
    developerCount: byId("developerCount"),
    previewUrl: byId("previewUrl"),
    urlCount: byId("urlCount"),
    chineseHint: byId("chineseHint"),
    hintCount: byId("hintCount"),
    facePreviewCanvas: byId("facePreviewCanvas"),
    generateBtn: byId("generateBtn"),
    statusText: byId("statusText"),
    resultCard: byId("resultCard"),
    resultName: byId("resultName"),
    resultSize: byId("resultSize"),
    resultGlyphs: byId("resultGlyphs"),
    downloadLink: byId("downloadLink"),
  };

  var state = {
    file: null,
    fontBytes: null,
    fontInfo: null,
    templateBytes: null,
    previewFont: null,
    previewToken: 0,
    resultUrl: null,
    resultName: "",
    busy: false,
  };

  var numberFormat = new Intl.NumberFormat("zh-CN");

  function formatBytes(value) {
    if (value < 1024) {
      return value + " B";
    }
    var units = ["KB", "MB", "GB"];
    var amount = value / 1024;
    var index = 0;
    while (amount >= 1024 && index < units.length - 1) {
      amount = amount / 1024;
      index++;
    }
    var digits = amount >= 100 ? 1 : 2;
    return amount.toFixed(digits) + " " + units[index];
  }

  function errorMessage(error) {
    if (error && error.name === "FaceGenerationError") {
      return error.message;
    }
    return "处理字体时发生错误，请确认文件是完整的 TrueType .ttf 字体。";
  }

  function setStatus(text, tone) {
    els.statusText.textContent = text;
    els.statusText.className = "status-text" + (tone ? " is-" + tone : "");
  }

  function clearError() {
    els.fileError.hidden = true;
    els.errorText.textContent = "";
    els.dropzone.classList.remove("is-error");
  }

  function showError(message) {
    els.errorText.textContent = message;
    els.fileError.hidden = false;
    // Restart the short attention animation when another invalid file is chosen.
    els.dropzone.classList.remove("is-error");
    void els.dropzone.offsetWidth;
    els.dropzone.classList.add("is-error");
  }

  function clearGenerated() {
    if (state.resultUrl) {
      URL.revokeObjectURL(state.resultUrl);
      state.resultUrl = null;
    }
    state.resultName = "";
    els.resultCard.hidden = true;
    els.resultName.textContent = "";
    els.downloadLink.setAttribute("href", "#");
    els.downloadLink.removeAttribute("download");
  }

  function clearPreviewFont() {
    state.previewToken++;
    if (state.previewFont) {
      document.fonts.delete(state.previewFont);
      state.previewFont = null;
    }
    els.specimenMain.style.fontFamily = "";
    els.specimenSub.style.fontFamily = "";
  }

  function clearSelectedFile() {
    clearPreviewFont();
    clearGenerated();
    state.file = null;
    state.fontBytes = null;
    state.fontInfo = null;
    els.fileDetails.hidden = true;
    els.dropzone.hidden = false;
    els.generateBtn.disabled = true;
    els.faceId.textContent = "选择字体后生成";
  }

  function normalizedTitle() {
    var raw = els.faceTitle.value.replace(/\0/g, "").trim();
    if (!raw) {
      raw = "字库安装程序";
    }
    return Core.truncateUtf8(raw, Core.MAX_META_BYTES);
  }

  function updateTitleCounter() {
    var count = Array.from(els.faceTitle.value).length;
    els.titleCount.textContent = count + " / 21";
  }

  function updateIdPreview() {
    if (!state.fontBytes) {
      els.faceId.textContent = "选择字体后生成";
      return;
    }
    els.faceId.textContent = Core.buildFaceId(state.fontBytes, normalizedTitle());
  }

  function cleanCustomText(value, fallback) {
    var text = String(value || "").replace(/\0/g, "").replace(/\s+/g, " ").trim();
    return text || fallback;
  }

  function normalizedDeveloper() {
    return Array.from(cleanCustomText(els.developerName.value, Core.DEFAULT_DEVELOPER)).slice(0, 18).join("");
  }

  function normalizedUrl() {
    return Array.from(cleanCustomText(els.previewUrl.value, FacePreview.DEFAULT_URL)).slice(0, 96).join("");
  }

  function normalizedHint() {
    return Array.from(cleanCustomText(els.chineseHint.value, Core.DEFAULT_HINT)).slice(0, 36).join("");
  }

  function updateCustomizationCounters() {
    els.developerCount.textContent = Array.from(els.developerName.value).length + " / 18";
    els.urlCount.textContent = Array.from(els.previewUrl.value).length + " / 96";
    els.hintCount.textContent = Array.from(els.chineseHint.value).length + " / 36";
  }

  function currentPreviewOptions() {
    return {
      developer: normalizedDeveloper(),
      url: normalizedUrl(),
      hint: normalizedHint(),
    };
  }

  function renderFacePreview() {
    var context = els.facePreviewCanvas.getContext("2d", { willReadFrequently: true });
    FacePreview.draw(context, currentPreviewOptions());
  }

  function safeOutputName(originalName) {
    var withoutExtension = originalName.replace(/\.[^.]+$/, "");
    if (!withoutExtension.trim()) {
      withoutExtension = originalName;
    }
    var stem = withoutExtension
      .replace(/[\u0000-\u001f\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.+$/g, "")
      .slice(0, 80);
    if (!stem) {
      stem = "字体";
    }
    return stem + "_字体安装.face";
  }

  function loadTemplateBytes() {
    if (state.templateBytes) {
      return state.templateBytes;
    }
    var encoded = byId("face-template").textContent.trim();
    var binary = atob(encoded);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    state.templateBytes = bytes;
    return bytes;
  }

  async function loadPreviewFont(bytes, info) {
    var token = ++state.previewToken;
    if (!("FontFace" in window) || !document.fonts) {
      return;
    }
    var family = "FacePreview_" + Date.now() + "_" + token;
    try {
      var face = new FontFace(family, bytes.slice().buffer);
      var loaded = await face.load();
      if (token !== state.previewToken || state.fontBytes !== bytes) {
        return;
      }
      document.fonts.add(loaded);
      state.previewFont = loaded;
      els.specimenMain.style.fontFamily = '"' + family + '", "Microsoft YaHei", sans-serif';
      els.specimenSub.style.fontFamily = '"' + family + '", "Microsoft YaHei", sans-serif';
    } catch (error) {
      // The sfnt parser above is authoritative for generation; a browser-side
      // preview failure only leaves the specimen in its fallback typeface.
      if (info && info.family) {
        els.specimenMain.title = info.family;
      }
    }
  }

  function presentFile(file, bytes, info) {
    state.file = file;
    state.fontBytes = bytes;
    state.fontInfo = info;

    var family = info.family || file.name.replace(/\.[^.]+$/, "");
    var style = info.subfamily || "Regular";
    els.fileName.textContent = file.name;
    els.fileName.title = file.name;
    els.fileSize.textContent = formatBytes(file.size) + " · TrueType";
    els.metaFamily.textContent = family;
    els.metaFamily.title = family;
    els.metaStyle.textContent = style;
    els.metaStyle.title = style;
    els.metaGlyphs.textContent = info.numGlyphs ? numberFormat.format(info.numGlyphs) + " 个" : "—";
    els.metaGlyphs.title = info.numGlyphs ? info.numGlyphs + " glyphs" : "";

    els.dropzone.hidden = true;
    els.fileDetails.hidden = false;
    els.generateBtn.disabled = false;
    updateTitleCounter();
    updateIdPreview();
    renderFacePreview();
    setStatus("字体已就绪，确认预览与提示后即可生成", "");
    loadPreviewFont(bytes, info);
  }

  async function handleFile(file) {
    if (!file) {
      return;
    }
    clearError();
    clearSelectedFile();
    setStatus("正在读取并检查字体…", "");
    try {
      if (file.size > Core.MAX_FONT_BYTES) {
        throw new Core.FaceGenerationError(
          "FONT_TOO_LARGE",
          "这个字体有 " + formatBytes(file.size) + "，超过 .face 字体资源 15.99 MB 的上限。请换用较小的 TTF，或先裁剪不需要的字形。"
        );
      }
      var buffer = await file.arrayBuffer();
      var bytes = new Uint8Array(buffer);
      var info = Core.inspectTrueType(bytes);
      presentFile(file, bytes, info);
    } catch (error) {
      clearSelectedFile();
      showError(errorMessage(error));
      setStatus("请重新选择有效的 .ttf 字体", "error");
    }
  }

  function setBusy(busy) {
    state.busy = busy;
    els.generateBtn.classList.toggle("is-busy", busy);
    els.generateBtn.disabled = busy || !state.fontBytes;
    els.generateBtn.setAttribute("aria-busy", busy ? "true" : "false");
  }

  async function generate() {
    if (state.busy || !state.fontBytes) {
      return;
    }
    clearError();
    clearGenerated();
    setBusy(true);
    setStatus("正在校验并打包字体…", "");
    try {
      // Let the browser paint the busy state before the synchronous packing step.
      await new Promise(function (resolve) {
        requestAnimationFrame(function () {
          setTimeout(resolve, 30);
        });
      });
      var template = loadTemplateBytes();
      var title = normalizedTitle();
      var id = Core.buildFaceId(state.fontBytes, title);
      var customization = currentPreviewOptions();
      renderFacePreview();
      var previewBlock = FacePreview.encodeCanvas(els.facePreviewCanvas);
      var result = Core.generateFace(template, state.fontBytes, {
        title: title,
        id: id,
        preview: previewBlock,
        installer: {
          hint: customization.hint,
        },
      });
      var blob = new Blob([result.bytes], { type: "application/octet-stream" });
      state.resultUrl = URL.createObjectURL(blob);
      state.resultName = safeOutputName(state.file.name);

      els.downloadLink.href = state.resultUrl;
      els.downloadLink.download = state.resultName;
      els.resultName.textContent = state.resultName + " · " + formatBytes(result.generatedSize);
      els.resultSize.textContent = formatBytes(result.generatedSize);
      els.resultGlyphs.textContent = result.fontInfo.numGlyphs
        ? numberFormat.format(result.fontInfo.numGlyphs) + " 个"
        : "—";
      els.resultCard.hidden = false;
      setStatus("打包完成，预览图、中文提示与防重复安装器已写入", "success");
    } catch (error) {
      clearGenerated();
      setStatus(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  els.fileInput.addEventListener("change", function (event) {
    var files = event.target.files;
    var file = files && files[0];
    event.target.value = "";
    if (file) {
      handleFile(file);
    }
  });

  els.dropzone.addEventListener("click", function () {
    els.fileInput.click();
  });

  els.dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      els.fileInput.click();
    }
  });

  els.replaceBtn.addEventListener("click", function () {
    els.fileInput.click();
  });

  ["dragenter", "dragover"].forEach(function (type) {
    els.dropzone.addEventListener(type, function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
      els.dropzone.classList.add("drag-over");
    });
  });

  els.dropzone.addEventListener("dragleave", function (event) {
    if (!event.relatedTarget || !els.dropzone.contains(event.relatedTarget)) {
      els.dropzone.classList.remove("drag-over");
    }
  });

  els.dropzone.addEventListener("drop", function (event) {
    event.preventDefault();
    event.stopPropagation();
    els.dropzone.classList.remove("drag-over");
    var transfer = event.dataTransfer;
    if (!transfer || !transfer.files || !transfer.files.length) {
      return;
    }
    if (transfer.files.length > 1) {
      clearSelectedFile();
      clearError();
      showError("一次只能处理一个字体文件，请单独拖入一个 .ttf。");
      setStatus("请选择一个字体文件", "error");
      return;
    }
    handleFile(transfer.files[0]);
  });

  // Dropping a file outside the dropzone should never navigate away from the page.
  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  els.faceTitle.addEventListener("input", function () {
    updateTitleCounter();
    updateIdPreview();
    if (state.fontBytes) {
      if (state.resultUrl) {
        clearGenerated();
      }
      setStatus("名称已更新，请重新生成 .face", "");
    }
  });

  function handleCustomizationInput() {
    updateCustomizationCounters();
    renderFacePreview();
    if (state.resultUrl) {
      clearGenerated();
      if (state.fontBytes) {
        setStatus("预览或提示已更新，请重新生成 .face", "");
      }
    }
  }

  [els.developerName, els.previewUrl, els.chineseHint].forEach(function (input) {
    input.addEventListener("input", handleCustomizationInput);
  });

  els.generateBtn.addEventListener("click", generate);

  function attachRipple(element) {
    element.addEventListener("pointerdown", function (event) {
      var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduceMotion || event.button !== 0 || element.disabled) {
        return;
      }
      var rect = element.getBoundingClientRect();
      var diameter = Math.max(rect.width, rect.height) * 2.2;
      var ripple = document.createElement("span");
      ripple.className = "mx-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.width = diameter + "px";
      ripple.style.height = diameter + "px";
      ripple.style.left = event.clientX - rect.left - diameter / 2 + "px";
      ripple.style.top = event.clientY - rect.top - diameter / 2 + "px";
      element.appendChild(ripple);
      ripple.addEventListener("animationend", function () {
        ripple.remove();
      }, { once: true });
    });
  }

  [els.dropzone, els.replaceBtn, els.generateBtn, els.downloadLink].forEach(attachRipple);

  window.addEventListener("pagehide", function () {
    if (state.resultUrl) {
      URL.revokeObjectURL(state.resultUrl);
    }
  });

  updateTitleCounter();
  updateCustomizationCounters();
  renderFacePreview();
})();
