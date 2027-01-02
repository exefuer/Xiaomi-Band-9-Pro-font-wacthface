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
  var DEFAULT_DEVELOPER = "exefuer";
  var DEFAULT_HINT = "安装前自动备份原字体，安装完成后自动重启。";
  var INSTALLER_TEMPLATE = `local lvgl = require("lvgl")

local fsRoot = SCRIPT_PATH
local DEBUG_ENABLE = false
local USER_HINT = __HINT_LITERAL__

local function imgPath(src)
    return fsRoot .. src
end

local rootbase = lvgl.Object(nil, {
    w = lvgl.HOR_RES(),
    h = lvgl.VER_RES(),
    bg_color = 0,
    bg_opa = lvgl.OPA(100),
    border_width = 0,
})
rootbase:clear_flag(lvgl.FLAG.SCROLLABLE)
rootbase:add_flag(lvgl.FLAG.EVENT_BUBBLE)

local root = lvgl.Object(rootbase, {
    outline_width = 0,
    border_width = 0,
    pad_all = 0,
    bg_opa = 0,
    bg_color = 0,
    align = lvgl.ALIGN.CENTER,
    w = 336,
    h = 480
})
root:clear_flag(lvgl.FLAG.SCROLLABLE)
root:add_flag(lvgl.FLAG.EVENT_BUBBLE)

local txt = lvgl.Label(root, {
    x = 10,
    y = 10,
    width = lvgl.HOR_RES() - 20,
    text = "小米手环 9 Pro 字体安装器",
    text_color = '#8b8bd3',
    text_font = lvgl.Font("MiSans-Regular", 22),
    text_align = lvgl.ALIGN.TOP_LEFT,
})

local str = '小米手环 9 Pro 字体安装器\\n' .. USER_HINT .. '\\n'
local function addText(s2)
    str = str .. s2 .. '\\n'
    txt:set { text = str }
end

addText('')

local tmpLogFile = '/data/tmp.log'
if DEBUG_ENABLE then
    tmpLogFile = '/home/tmp.log'
end

local function runCmd(cmd)
    addText('> ' .. cmd)
    local result = os.execute(cmd .. " > " .. tmpLogFile)
    local out = ''
    for f in io.lines(tmpLogFile) do
        out = out .. f .. '\\n'
    end
    if out ~= '' then
        addText(out)
    end
    return result
end

local function commandSucceeded(result)
    return result == true or result == 0
end

local res_name = 'font.ttf'
local fontNames = {
    "MiSans-Demibold.ttf",
    "MiSans-Medium.ttf",
    "MiSans-Regular.ttf",
}

local function fileExists(path)
    local file = io.open(path, "rb")
    if file ~= nil then
        file:close()
        return true
    end
    return false
end

local function hasBackup()
    for i = 1, #fontNames do
        if not fileExists(imgPath(fontNames[i])) then
            return false
        end
    end
    return true
end

-- A persistent lock, stored next to the original-font backups. It prevents a
-- second install after the first one succeeded, including across app launches.
local installedMarkerPath = imgPath('.font-face-installed')

local function hasInstalledMarker()
    return fileExists(installedMarkerPath)
end

local function markInstalled()
    local file = io.open(installedMarkerPath, "wb")
    if file == nil then
        return false
    end
    file:write("installed\\n")
    file:close()
    return true
end

local function doMuiltCommand(cmds)
    local allOk = true
    for i = 1, #cmds do
        local cmd = cmds[i]
        if cmd == 'waitfor' then
            addText('命令执行完成，即将重启')
        else
            local result = runCmd(cmd)
            if not commandSucceeded(result) then
                allOk = false
            end
        end
    end
    addText('执行完成')
    return allOk
end

local installWd, resetWd
local installFlag = false
local resetFlag = false
local operationBusy = false

local function backup()
    addText('正在自动备份当前字体')
    local cmds = {
        "mkdir -p /systemrw",
        "mount -t yaffs -o rw /dev/nand_system /systemrw",
    }
    for i = 1, #fontNames do
        cmds[#cmds + 1] = "cp /systemrw/font/" .. fontNames[i] .. " " .. imgPath(fontNames[i])
    end
    cmds[#cmds + 1] = "umount /systemrw"
    doMuiltCommand(cmds)
end

local function install()
    -- Once an install has started, extra taps are ignored without appending
    -- any more text. This keeps the LVGL label (and Lua memory) from growing.
    if installFlag or resetFlag or operationBusy then
        return
    end
    if hasInstalledMarker() then
        installFlag = true
        installWd:clear_flag(lvgl.FLAG.CLICKABLE)
        addText('检测到字体已安装，已禁止重复安装。请先点击「恢复」还原原字体。')
        return
    end
    installFlag = true
    operationBusy = true
    installWd:clear_flag(lvgl.FLAG.CLICKABLE)
    local newPath = imgPath(res_name)

    if not hasBackup() then
        backup()
        if not hasBackup() then
            addText('自动备份失败，已取消安装并锁定本次操作；请重启应用后重试')
            operationBusy = false
            return
        end
    end

    addText('正在安装字体，请稍候')
    local cmds = {
        "mkdir -p /systemrw",
        "mount -t yaffs -o rw /dev/nand_system /systemrw",
        "mount -t yaffs -o remount,rw /dev/nand_system /system",
    }
    for i = 1, #fontNames do
        cmds[#cmds + 1] = "cp " .. newPath .. " /systemrw/font/" .. fontNames[i]
    end
    for i = 1, #fontNames do
        cmds[#cmds + 1] = "cp " .. newPath .. " /system/font/" .. fontNames[i]
    end
    local ok = doMuiltCommand(cmds)
    if not ok then
        addText('安装命令执行失败，已锁定本次操作；请重启应用后重试')
        operationBusy = false
        return
    end
    if not markInstalled() then
        addText('字体已写入，但无法保存防重复安装标记；已停止重启。请先点击「恢复」还原字体。')
        operationBusy = false
        return
    end
    addText('安装完成，已启用防重复安装保护')
    operationBusy = false
    doMuiltCommand({"waitfor", "waitfor", "waitfor", "waitfor", "reboot"})
end

local function reset()
    if resetFlag then
        return
    end
    if operationBusy then
        return
    end
    if not hasBackup() then
        addText('未找到备份，请先点击「安装」')
        return
    end
    resetFlag = true
    operationBusy = true
    resetWd:clear_flag(lvgl.FLAG.CLICKABLE)
    installWd:clear_flag(lvgl.FLAG.CLICKABLE)
    addText('正在恢复原字体，请稍候')
    local cmds = {
        "mkdir -p /systemrw",
        "mount -t yaffs -o rw /dev/nand_system /systemrw",
    }
    for i = 1, #fontNames do
        cmds[#cmds + 1] = "cp " .. imgPath(fontNames[i]) .. " /systemrw/font/" .. fontNames[i]
    end
    local ok = doMuiltCommand(cmds)
    if not ok then
        addText('恢复命令执行失败，已锁定本次操作；请重启应用后重试')
        operationBusy = false
        return
    end
    if hasInstalledMarker() and os.remove(installedMarkerPath) == nil then
        addText('原字体已恢复，但无法解除安装限制；已锁定本次操作，请重启后重试')
        operationBusy = false
        return
    end
    addText('原字体已恢复，可重新安装')
    operationBusy = false
    doMuiltCommand({"waitfor", "waitfor", "waitfor", "waitfor", "reboot"})
end

resetWd = lvgl.Label(root, {
    text = "恢复",
    text_color = '#1e0b60',
    text_font = lvgl.Font("MiSans-Regular", 22),
    bg_color = '#e9deff',
    bg_opa = lvgl.OPA(100),
    border_width = 0,
    radius = lvgl.RADIUS_CIRCLE,
    pad_left = 28,
    pad_right = 28,
    pad_top = 11,
    pad_bottom = 11,
    x = 60,
    y = 418,
})
resetWd:add_flag(lvgl.FLAG.CLICKABLE)
resetWd:onevent(lvgl.EVENT.CLICKED, function(obj, code)
    reset()
end)

installWd = lvgl.Label(root, {
    text = "安装",
    text_color = '#002116',
    text_font = lvgl.Font("MiSans-Regular", 22),
    bg_color = '#89f8c7',
    bg_opa = lvgl.OPA(100),
    border_width = 0,
    radius = lvgl.RADIUS_CIRCLE,
    pad_left = 28,
    pad_right = 28,
    pad_top = 11,
    pad_bottom = 11,
    x = 176,
    y = 418,
})
installWd:add_flag(lvgl.FLAG.CLICKABLE)
installWd:onevent(lvgl.EVENT.CLICKED, function(obj, code)
    install()
end)

if hasInstalledMarker() then
    installFlag = true
    installWd:clear_flag(lvgl.FLAG.CLICKABLE)
    addText('检测到字体已安装，已禁止重复安装。如需重装，请先点击「恢复」还原原字体。')
end
`;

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

  function cleanSingleLine(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/\0/g, "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function luaStringLiteral(value) {
    return '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  }

  function buildInstallerScript(hintInput) {
    var hint = cleanSingleLine(hintInput) || DEFAULT_HINT;
    return INSTALLER_TEMPLATE.replace("__HINT_LITERAL__", function () {
      return luaStringLiteral(hint);
    });
  }

  /**
   * Encode RGBA pixels into the template's preview format:
   * 12-byte Vela resource header + RLEReversed BGRA32 stream (pixel type 4).
   */
  function encodePreviewBlock(width, height, input) {
    var rgba = asBytes(input);
    if (!(width > 0 && height > 0 && width <= 0xffff && height <= 0xffff)) {
      fail("INVALID_PREVIEW", "预览图尺寸无效。");
    }
    var pixels = width * height;
    if (rgba.length !== pixels * 4) {
      fail("INVALID_PREVIEW", "预览图像素数量与尺寸不一致。");
    }
    var raw = new Uint8Array(pixels * 4);
    for (var source = 0, target = 0; source < rgba.length; source += 4, target += 4) {
      raw[target] = rgba[source + 2];
      raw[target + 1] = rgba[source + 1];
      raw[target + 2] = rgba[source];
      raw[target + 3] = rgba[source + 3];
    }
    var words = new Uint32Array(raw.buffer, raw.byteOffset, pixels);
    var compressed = new Uint8Array(raw.length + Math.ceil(pixels / 127) + 16);
    var cursor = 0;
    var index = 0;
    while (index < pixels) {
      var run = 1;
      while (run < 127 && index + run < pixels && words[index + run] === words[index]) {
        run++;
      }
      if (run >= 2) {
        compressed[cursor++] = run;
        compressed.set(raw.subarray(index * 4, index * 4 + 4), cursor);
        cursor += 4;
        index += run;
        continue;
      }
      var literalStart = index;
      while (index < pixels && index - literalStart < 127) {
        var nextRun = 1;
        while (nextRun < 127 && index + nextRun < pixels && words[index + nextRun] === words[index]) {
          nextRun++;
        }
        if (nextRun >= 2) {
          break;
        }
        index++;
      }
      var literalCount = index - literalStart;
      compressed[cursor++] = 0x80 | literalCount;
      compressed.set(raw.subarray(literalStart * 4, index * 4), cursor);
      cursor += literalCount * 4;
    }

    var streamLength = 8 + cursor;
    var block = new Uint8Array(12 + streamLength);
    var blockView = viewOf(block);
    block[0] = 0;
    block[1] = 4;
    blockView.setUint16(4, width, true);
    blockView.setUint16(6, height, true);
    blockView.setUint32(8, streamLength, true);
    block.set([0xe0, 0x21, 0xa5, 0x5a], 12);
    blockView.setUint32(16, (raw.length * 16 + 4) >>> 0, true);
    block.set(compressed.subarray(0, cursor), 20);
    return block;
  }

  /**
   * Decode a preview block back to RGBA. Primarily used for verification.
   */
  function decodePreviewBlock(input) {
    var block = asBytes(input);
    if (block.length < 20 || block[0] !== 0 || block[1] !== 4) {
      fail("INVALID_PREVIEW", "不是受支持的 BGRA32 RLE 预览图。");
    }
    var blockView = viewOf(block);
    var width = blockView.getUint16(4, true);
    var height = blockView.getUint16(6, true);
    var streamLength = blockView.getUint32(8, true);
    if (streamLength !== block.length - 12 || block[12] !== 0xe0 || block[13] !== 0x21 || block[14] !== 0xa5 || block[15] !== 0x5a) {
      fail("INVALID_PREVIEW", "预览图 RLE 头无效。");
    }
    var meta = blockView.getUint32(16, true);
    var rawLength = (meta - 4) / 16;
    if ((meta & 0xf) !== 4 || rawLength !== width * height * 4) {
      fail("INVALID_PREVIEW", "预览图像素长度不一致。");
    }
    var raw = new Uint8Array(rawLength);
    var position = 20;
    var output = 0;
    while (position < block.length) {
      var control = block[position++];
      if (control === 0) {
        fail("INVALID_PREVIEW", "预览图 RLE 控制字节无效。");
      }
      var count = control & 0x7f;
      if (control & 0x80) {
        var byteCount = count * 4;
        if (position + byteCount > block.length) {
          fail("INVALID_PREVIEW", "预览图 RLE literal 数据不完整。");
        }
        raw.set(block.subarray(position, position + byteCount), output);
        position += byteCount;
        output += byteCount;
      } else {
        if (position + 4 > block.length) {
          fail("INVALID_PREVIEW", "预览图 RLE repeat 数据不完整。");
        }
        for (var repeat = 0; repeat < count; repeat++) {
          raw.set(block.subarray(position, position + 4), output);
          output += 4;
        }
        position += 4;
      }
    }
    if (output !== rawLength) {
      fail("INVALID_PREVIEW", "预览图像素数量不一致。");
    }
    var rgba = new Uint8Array(rawLength);
    for (var offset = 0; offset < rawLength; offset += 4) {
      rgba[offset] = raw[offset + 2];
      rgba[offset + 1] = raw[offset + 1];
      rgba[offset + 2] = raw[offset];
      rgba[offset + 3] = raw[offset + 3];
    }
    return { width: width, height: height, rgba: rgba };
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
    if (previewOffset + 12 > mainRow.payloadOffset) {
      fail("BAD_TEMPLATE", "内置模板的预览图头不完整。");
    }
    var previewSize = 12 + readU32LE(view, previewOffset + 8);
    if (previewSize < 20 || previewSize > mainRow.payloadOffset - previewOffset || mainRow.payloadOffset - previewOffset - previewSize > 3) {
      fail("BAD_TEMPLATE", "内置模板的预览图长度不符合预期。");
    }
    return {
      view: view,
      fontRow: fontRow,
      mainRow: mainRow,
      previewOffset: previewOffset,
      previewSize: previewSize,
    };
  }

  function align4(size) {
    return (size + 3) & ~3;
  }

  /**
   * Build a complete .face whose lua/font.ttf is exactly the supplied font.
   *
   * Optional settings:
   * - preview: a complete BGRA32 RLE preview block (230 × 328).
   * - installer: { developer, hint } to rebuild the Chinese Lua installer.
   * Without those settings the template's preview and script are kept intact.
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
    var previewOffset = layout.previewOffset;
    var nameLength = fontRow.nameLength;
    var newEntrySize = 20 + nameLength + font.length;
    if (font.length > 0xffffff || newEntrySize > 0xffffffff) {
      fail("FONT_TOO_LARGE", "字体超过 .face 字体资源的 15.99 MB 上限。");
    }
    var oldEntryEnd = fontRow.payloadOffset + fontRow.payloadSize;
    var delta = newEntrySize - fontRow.payloadSize;

    var previewBytes;
    if (settings.preview !== undefined) {
      previewBytes = asBytes(settings.preview);
      var decodedPreview = decodePreviewBlock(previewBytes);
      if (decodedPreview.width !== 230 || decodedPreview.height !== 328) {
        fail("INVALID_PREVIEW", "预览图尺寸必须为 230 × 328。");
      }
    } else {
      previewBytes = template.subarray(previewOffset, previewOffset + layout.previewSize);
    }
    var previewPaddedLength = align4(previewBytes.length);

    var hint = null;
    var mainData;
    if (settings.installer !== undefined && settings.installer !== null) {
      hint = cleanSingleLine(settings.installer.hint) || DEFAULT_HINT;
      mainData = UTF8.encode(buildInstallerScript(hint));
      while ((20 + mainRow.nameLength + mainData.length) % 4 !== 0) {
        var padded = new Uint8Array(mainData.length + 1);
        padded.set(mainData);
        padded[mainData.length] = 0x0a;
        mainData = padded;
      }
    } else {
      var mainDataStart = mainRow.payloadOffset + 20 + mainRow.nameLength;
      mainData = template.subarray(mainDataStart, mainDataStart + mainRow.dataLength);
    }
    if (mainData.length > 0xffffff) {
      fail("SCRIPT_TOO_LARGE", "自定义安装提示过长，无法写入安装脚本。");
    }
    var newMainSize = 20 + mainRow.nameLength + mainData.length;
    var mainEntry = new Uint8Array(newMainSize);
    var mainView = viewOf(mainEntry);
    mainView.setUint32(0, (mainRow.nameLength * 0x1000000 + mainData.length) >>> 0, true);
    mainEntry.set(template.subarray(mainRow.payloadOffset + 20, mainRow.payloadOffset + 20 + mainRow.nameLength), 20);
    mainEntry.set(mainData, 20 + mainRow.nameLength);
    if (settings.installer === undefined || settings.installer === null) {
      // Preserve the exact original entry bytes when no installer override is requested.
      mainEntry.set(template.subarray(mainRow.payloadOffset, mainRow.payloadOffset + mainRow.payloadSize));
    }

    // Layout: prefix | new font entry | fixed middle (padding/orphan) | preview | main.lua.
    var between = template.subarray(oldEntryEnd, previewOffset);
    var newPreviewOffset = fontRow.payloadOffset + newEntrySize + between.length;
    var newMainOffset = newPreviewOffset + previewPaddedLength;
    var outputLength = newMainOffset + mainEntry.length;
    if (newMainOffset > 0xffffffff || outputLength > 0xffffffff) {
      fail("OUTPUT_RANGE", "生成的 .face 大小超出范围。");
    }

    var output = new Uint8Array(outputLength);
    output.set(template.subarray(0, fontRow.payloadOffset), 0);
    output.set(template.subarray(oldEntryEnd, previewOffset), fontRow.payloadOffset + newEntrySize);
    output.set(previewBytes, newPreviewOffset);
    output.set(mainEntry, newMainOffset);
    var outView = viewOf(output);
    var newPacked = (nameLength * 0x1000000 + font.length) >>> 0;
    outView.setUint32(fontRow.payloadOffset, newPacked, true);
    output.fill(0, fontRow.payloadOffset + 4, fontRow.payloadOffset + 20);
    output.set(template.subarray(fontRow.payloadOffset + 20, fontRow.payloadOffset + 20 + nameLength), fontRow.payloadOffset + 20);
    output.set(font, fontRow.payloadOffset + 20 + nameLength);

    // Rewrite lengths/offsets for both moving tail resources.
    outView.setUint32(fontRow.rowOffset + 12, newEntrySize, true);
    outView.setUint32(mainRow.rowOffset + 8, newMainOffset, true);
    outView.setUint32(mainRow.rowOffset + 12, newMainSize, true);
    outView.setUint32(0x20, newPreviewOffset, true);
    outView.setUint32(HEADER_SIZE + 4, newPreviewOffset, true);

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
      previewSize: previewBytes.length,
      previewOffset: newPreviewOffset,
      mainOffset: newMainOffset,
      mainScriptSize: mainData.length,
      hint: hint,
    };
  }

  return {
    MAX_FONT_BYTES: MAX_FONT_BYTES,
    MAX_META_BYTES: MAX_META_BYTES,
    DEFAULT_DEVELOPER: DEFAULT_DEVELOPER,
    DEFAULT_HINT: DEFAULT_HINT,
    FaceGenerationError: FaceGenerationError,
    inspectTrueType: inspectTrueType,
    generateFace: generateFace,
    buildFaceId: buildFaceId,
    buildInstallerScript: buildInstallerScript,
    encodePreviewBlock: encodePreviewBlock,
    decodePreviewBlock: decodePreviewBlock,
    truncateUtf8: truncateUtf8,
    utf8ByteLength: utf8ByteLength,
  };
});
