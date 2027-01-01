/*
 * Font Face generator core
 * Pure JavaScript, no DOM or network access. Works in browsers and Node.js.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FontFaceCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MAGIC = 0x1234a55a;
  var HEADER_SIZE = 0xa8;
  var SEC5_INDEX = 5;
  var MAX_FONT_BYTES = 0xffffff;
  var MAX_META_BYTES = 63;
  var UTF8 = new TextEncoder();

  class FaceGenerationError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "FaceGenerationError";
      this.code = code;
    }
  }

  function fail(code, message) {
    throw new FaceGenerationError(code, message);
  }

  function asBytes(input) {
    if (input instanceof Uint8Array) {
      return input;
    }
    if (input instanceof ArrayBuffer) {
      return new Uint8Array(input);
    }
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    fail("INVALID_INPUT", "需要二进制字体数据。");
  }

  function viewOf(bytes) {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  function readU16BE(view, offset) {
    return view.getUint16(offset, false);
  }

  function readU32BE(view, offset) {
    return view.getUint32(offset, false);
  }

  function readU32LE(view, offset) {
    return view.getUint32(offset, true);
  }

  function tagAt(bytes, offset) {
    return String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
  }

  function truncateUtf8(text, maxBytes) {
    var limit = maxBytes === undefined ? MAX_META_BYTES : maxBytes;
    var result = "";
    for (var character of String(text)) {
      var candidate = result + character;
      if (UTF8.encode(candidate).length > limit) {
        break;
      }
      result = candidate;
    }
    return result;
  }

  function utf8ByteLength(text) {
    return UTF8.encode(String(text)).length;
  }

  function cleanMetaText(value) {
    return String(value).replace(/\0/g, "").trim();
  }

  function writeZeroPaddedUtf8(target, offset, length, text) {
    target.fill(0, offset, offset + length);
    var encoded = UTF8.encode(truncateUtf8(text, length - 1));
    target.set(encoded, offset);
  }

  function decodeNameBytes(bytes, platformID, encodingID, start, length) {
    var end = start + length;
    var output = "";
    if (platformID === 0 || platformID === 3) {
      for (var i = start; i + 1 < end; i += 2) {
        output += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      }
    } else {
      for (var j = start; j < end; j++) {
        output += String.fromCharCode(bytes[j]);
      }
    }
    return output.replace(/\0/g, "");
  }

  function parseNameTable(bytes, view, table) {
    var result = {};
    if (!table || table.length < 6) {
      return result;
    }
    var base = table.offset;
    if (base + 6 > bytes.length) {
      return result;
    }
    var count = readU16BE(view, base + 2);
    var stringsStart = readU16BE(view, base + 4);
    var bestScores = {};
    var wanted = { 1: true, 2: true, 4: true, 6: true, 16: true, 17: true };
    var maxRecords = Math.floor((Math.min(table.length, bytes.length - base) - 6) / 12);

    for (var i = 0; i < count && i < maxRecords; i++) {
      var record = base + 6 + i * 12;
      var platformID = readU16BE(view, record);
      var encodingID = readU16BE(view, record + 2);
      var languageID = readU16BE(view, record + 4);
      var nameID = readU16BE(view, record + 6);
      var length = readU16BE(view, record + 8);
      var relative = readU16BE(view, record + 10);
      if (!wanted[nameID]) {
        continue;
      }
      var absolute = base + stringsStart + relative;
      if (stringsStart + relative + length > table.length || absolute + length > bytes.length) {
        continue;
      }
      var score = platformID === 3 ? (encodingID === 1 || encodingID === 10 ? 100 : 60) : platformID === 0 ? 80 : platformID === 1 ? 30 : 0;
      if (languageID === 0x0409 || languageID === 0) {
        score += 10;
      }
      if (!(nameID in bestScores) || score > bestScores[nameID]) {
        var decoded = decodeNameBytes(bytes, platformID, encodingID, absolute, length).trim();
        if (decoded) {
          bestScores[nameID] = score;
          result[nameID] = decoded;
        }
      }
    }
    return result;
  }

  /**
   * Complete a lightweight validation and read display metadata from a TTF.
   * Throws FaceGenerationError with a user-facing Chinese message on failure.
   */
  function inspectTrueType(input) {
    var bytes = asBytes(input);
    if (bytes.length === 0) {
      fail("EMPTY_FILE", "文件是空的，请选择有效的 .ttf 字体。");
    }
    if (bytes.length > MAX_FONT_BYTES) {
      fail(
        "FONT_TOO_LARGE",
        "字体有 " + bytes.length.toLocaleString("zh-CN") + " 字节，超过 .face 字体资源的 15.99 MB 上限。请换用较小的 TTF，或先裁剪不需要的字形。"
      );
    }
    if (bytes.length < 12) {
      fail("NOT_A_FONT", "这个文件不是有效的 TrueType 字体。");
    }

    var view = viewOf(bytes);
    var signature = readU32BE(view, 0);
    if (signature === 0x4f54544f) {
      fail("CFF_NOT_SUPPORTED", "这是 OpenType/CFF 字体（OTTO），请上传使用 TrueType 轮廓的 .ttf 文件。");
    }
    if (signature === 0x74746366) {
      fail("TTC_NOT_SUPPORTED", "这是字体合集（TTC），请先拆分为单个 .ttf 文件。");
    }
    if (signature === 0x774f4646 || signature === 0x774f4632) {
      fail("WOFF_NOT_SUPPORTED", "这是 WOFF 网页字体，请上传未压缩的 .ttf 文件。");
    }
    if (signature !== 0x00010000 && signature !== 0x74727565) {
      fail("NOT_A_FONT", "没有识别到 TrueType 字体头。请确认上传的是单个 .ttf 文件。");
    }

    var numTables = readU16BE(view, 4);
    var directoryEnd = 12 + numTables * 16;
    if (numTables === 0 || directoryEnd > bytes.length) {
      fail("BROKEN_FONT", "字体的表目录不完整，文件可能已损坏。");
    }

    var tables = new Map();
    for (var i = 0; i < numTables; i++) {
      var record = 12 + i * 16;
      var tag = tagAt(bytes, record);
      var offset = readU32BE(view, record + 8);
      var length = readU32BE(view, record + 12);
      if (offset + length > bytes.length || offset < 0 || length < 0) {
        fail("BROKEN_FONT", "字体表 " + tag + " 超出文件范围，文件可能已损坏。");
      }
      tables.set(tag, { offset: offset, length: length });
    }

    var required = ["cmap", "head", "hhea", "hmtx", "maxp", "loca", "glyf"];
    var missing = required.filter(function (tag) {
      return !tables.has(tag);
    });
    if (missing.length) {
      fail("NOT_TRUETYPE_OUTLINE", "缺少 TrueType 轮廓所需的字体表（" + missing.join("、") + "）。");
    }

    var head = tables.get("head");
    var maxp = tables.get("maxp");
    var unitsPerEm = head.length >= 20 ? readU16BE(view, head.offset + 18) : 0;
    var numGlyphs = maxp.length >= 6 ? readU16BE(view, maxp.offset + 4) : 0;
    var weightClass = 0;
    if (tables.has("OS/2") && tables.get("OS/2").length >= 6) {
      weightClass = readU16BE(view, tables.get("OS/2").offset + 4);
    }

    var names = parseNameTable(bytes, view, tables.get("name"));
    return {
      format: "TrueType",
      size: bytes.length,
      sfntVersion: signature === 0x00010000 ? "1.0" : "true",
      tableCount: numTables,
      family: names[16] || names[1] || "",
      subfamily: names[17] || names[2] || "",
      fullName: names[4] || "",
      postScriptName: names[6] || "",
      numGlyphs: numGlyphs,
      unitsPerEm: unitsPerEm,
      weightClass: weightClass,
    };
  }

  function buildFaceId(fontInput, title) {
    var bytes = asBytes(fontInput);
    var h1 = 0x811c9dc5;
    var h2 = 0xc2b2ae35;
    for (var i = 0; i < bytes.length; i++) {
      h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ bytes[i], 0x27d4eb2d) >>> 0;
    }
    var titleBytes = UTF8.encode("\0" + String(title || ""));
    for (var j = 0; j < titleBytes.length; j++) {
      h1 = Math.imul(h1 ^ titleBytes[j], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ titleBytes[j], 0x27d4eb2d) >>> 0;
    }
    // The device requires the face ID to be a numeric string. Fold both hashes
    // into a positive nine-digit number (100000000–999999999), matching the
    // scale of the template's original ID and staying well below 2^31.
    var mixed = Math.imul(h1 ^ h2, 0x9e3779b1) >>> 0;
    return String(100000000 + (mixed % 900000000));
  }

  function validateNumericId(id) {
    var text = String(id);
    if (!/^[0-9]{1,19}$/.test(text)) {
      fail("INVALID_FACE_ID", "表盘 ID 必须为 1–19 位纯数字字符串。");
    }
    return text;
  }

  /**
   * Parse the template's section table and locate its two script assets.
   */
  function readTemplateLayout(template) {
    if (template.length < HEADER_SIZE || template[0] !== 0x5a || template[1] !== 0xa5 || template[2] !== 0x34 || template[3] !== 0x12) {
      fail("BAD_TEMPLATE", "内置模板损坏：缺少 5AA53412 文件头。");
    }
    var view = viewOf(template);
    if (readU32LE(view, 0) !== MAGIC) {
      fail("BAD_TEMPLATE", "内置模板损坏：魔数不匹配。");
    }
    if (template[0x1c] !== 1) {
      fail("BAD_TEMPLATE", "内置模板应只包含一个表盘。");
    }
    var previewOffset = readU32LE(view, 0x20);
    if (readU32LE(view, HEADER_SIZE + 4) !== previewOffset) {
      fail("BAD_TEMPLATE", "内置模板的预览图偏移不一致。");
    }
    var sec5Count = readU32LE(view, HEADER_SIZE + 8 + SEC5_INDEX * 8);
    var sec5Offset = readU32LE(view, HEADER_SIZE + 12 + SEC5_INDEX * 8);
    if (sec5Count !== 2 || sec5Offset + sec5Count * 16 > template.length) {
      fail("BAD_TEMPLATE", "内置模板的脚本资源表不符合预期。");
    }

    var fontRow = null;
    var mainRow = null;
    for (var i = 0; i < sec5Count; i++) {
      var rowOffset = sec5Offset + i * 16;
      var elementId = readU32LE(view, rowOffset);
      var reserved = readU32LE(view, rowOffset + 4);
      var payloadOffset = readU32LE(view, rowOffset + 8);
      var payloadSize = readU32LE(view, rowOffset + 12);
      if (reserved !== 0 || elementId !== ((0x05000000 | i) >>> 0)) {
        fail("BAD_TEMPLATE", "内置模板的脚本资源 ID 不符合预期。");
      }
      if (payloadOffset + 20 > template.length || payloadSize < 21) {
        fail("BAD_TEMPLATE", "内置模板的资源偏移超出文件范围。");
      }
      var packed = readU32LE(view, payloadOffset);
      var nameLength = packed >>> 24;
      var dataLength = packed & 0xffffff;
      var entrySize = 20 + nameLength + dataLength;
      if (payloadOffset + entrySize > template.length || entrySize !== payloadSize) {
        fail("BAD_TEMPLATE", "内置模板的资源长度不一致。");
      }
      var name = tagAt(template, payloadOffset + 20);
      // All names are longer than four characters; compare the full byte range.
      var nameBytes = template.subarray(payloadOffset + 20, payloadOffset + 20 + nameLength);
      var nameText = new TextDecoder().decode(nameBytes);
      if (!name) {
        fail("BAD_TEMPLATE", "内置模板的资源名称无效。");
      }
      var row = {
        index: i,
        rowOffset: rowOffset,
        payloadOffset: payloadOffset,
        payloadSize: payloadSize,
        nameLength: nameLength,
        dataLength: dataLength,
        name: nameText,
      };
      if (nameText === "lua/font.ttf") {
        fontRow = row;
      } else if (nameText === "lua/main.lua") {
        mainRow = row;
      }
    }
    if (!fontRow || !mainRow || fontRow.payloadOffset + fontRow.payloadSize > mainRow.payloadOffset) {
      fail("BAD_TEMPLATE", "内置模板缺少字体或安装脚本资源。");
    }
    if (previewOffset >= mainRow.payloadOffset || mainRow.payloadOffset + mainRow.payloadSize !== template.length) {
      fail("BAD_TEMPLATE", "内置模板的尾资源偏移不符合预期。");
    }
    return {
      view: view,
      fontRow: fontRow,
      mainRow: mainRow,
      previewOffset: previewOffset,
    };
  }

  /**
   * Build a complete .face whose lua/font.ttf is exactly the supplied font.
   *
   * The template's preview and Lua installer are kept byte-for-byte. Only the
   * absolute offsets after the font entry are shifted to match its new size.
   */
  function generateFace(templateInput, fontInput, options) {
    var template = asBytes(templateInput);
    var font = asBytes(fontInput);
    var settings = options || {};
    var info = inspectTrueType(font);
    var layout = readTemplateLayout(template);
    var view = layout.view;
    var fontRow = layout.fontRow;
    var mainRow = layout.mainRow;
    var nameLength = fontRow.nameLength;
    var newEntrySize = 20 + nameLength + font.length;
    if (font.length > 0xffffff || newEntrySize > 0xffffffff) {
      fail("FONT_TOO_LARGE", "字体超过 .face 字体资源的 15.99 MB 上限。");
    }
    var oldEntryEnd = fontRow.payloadOffset + fontRow.payloadSize;
    var delta = newEntrySize - fontRow.payloadSize;
    var outputLength = template.length + delta;
    if (outputLength < 0 || outputLength > 0xffffffff) {
      fail("OUTPUT_RANGE", "生成的 .face 大小超出范围。");
    }

    var output = new Uint8Array(outputLength);
    output.set(template.subarray(0, fontRow.payloadOffset), 0);
    output.set(template.subarray(oldEntryEnd), fontRow.payloadOffset + newEntrySize);
    var outView = viewOf(output);
    var newPacked = (nameLength * 0x1000000 + font.length) >>> 0;
    outView.setUint32(fontRow.payloadOffset, newPacked, true);
    output.fill(0, fontRow.payloadOffset + 4, fontRow.payloadOffset + 20);
    output.set(template.subarray(fontRow.payloadOffset + 20, fontRow.payloadOffset + 20 + nameLength), fontRow.payloadOffset + 20);
    output.set(font, fontRow.payloadOffset + 20 + nameLength);

    // The font row's packed entry now occupies a different number of bytes.
    outView.setUint32(fontRow.rowOffset + 12, newEntrySize, true);
    // Every resource physically after the font moves by the same delta.
    outView.setUint32(mainRow.rowOffset + 8, mainRow.payloadOffset + delta, true);
    outView.setUint32(0x20, layout.previewOffset + delta, true);
    outView.setUint32(HEADER_SIZE + 4, layout.previewOffset + delta, true);

    var finalTitle = cleanMetaText(new TextDecoder().decode(template.subarray(0x68, 0xa8)).replace(/\0.*$/, ""));
    var finalId = new TextDecoder().decode(template.subarray(0x28, 0x68)).replace(/\0.*$/, "");
    if (settings.title !== undefined) {
      finalTitle = cleanMetaText(settings.title) || "字库安装程序";
      writeZeroPaddedUtf8(output, 0x68, 64, finalTitle);
    }
    if (settings.id !== undefined) {
      finalId = validateNumericId(settings.id);
      writeZeroPaddedUtf8(output, 0x28, 64, finalId);
    }

    return {
      bytes: output,
      fontInfo: info,
      title: finalTitle,
      faceId: finalId,
      fontSize: font.length,
      generatedSize: output.length,
      delta: delta,
    };
  }

  return {
    MAX_FONT_BYTES: MAX_FONT_BYTES,
    MAX_META_BYTES: MAX_META_BYTES,
    FaceGenerationError: FaceGenerationError,
    inspectTrueType: inspectTrueType,
    generateFace: generateFace,
    buildFaceId: buildFaceId,
    truncateUtf8: truncateUtf8,
    utf8ByteLength: utf8ByteLength,
  };
});
