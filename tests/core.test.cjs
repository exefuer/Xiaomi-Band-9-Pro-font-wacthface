"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../src/core.js");

const TEMPLATE = fs.readFileSync(path.join(__dirname, "..", "src", "template.face"));
const FONT_DIR = process.env.FONT_TEST_DIR || "C:\\Windows\\Fonts";
const HYW = "C:\\Users\\Administrator\\Desktop\\BiliTerminal-2.9.8fix\\app\\src\\main\\res\\font\\hywh.ttf";

function u32le(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);
}

function readResource(bytes, sec5Offset, index) {
  const row = sec5Offset + index * 16;
  const id = u32le(bytes, row);
  const reserved = u32le(bytes, row + 4);
  const offset = u32le(bytes, row + 8);
  const size = u32le(bytes, row + 12);
  const packed = u32le(bytes, offset);
  const nameLength = packed >>> 24;
  const dataLength = packed & 0xffffff;
  const name = Buffer.from(bytes.subarray(offset + 20, offset + 20 + nameLength)).toString("ascii");
  const data = Buffer.from(bytes.subarray(offset + 20 + nameLength, offset + 20 + nameLength + dataLength));
  return { id, reserved, offset, size, packed, nameLength, dataLength, name, data };
}

function expectError(fn, code, contains) {
  let caught = null;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, "expected an error");
  assert.equal(caught.name, "FaceGenerationError");
  assert.equal(caught.code, code);
  if (contains) {
    assert.match(caught.message, contains);
  }
}

function test(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (error) {
    console.error("FAIL", name);
    throw error;
  }
}

const templateSec5 = u32le(TEMPLATE, 0xa8 + 12 + 5 * 8);
const templateFont = readResource(TEMPLATE, templateSec5, 0);
const templateMain = readResource(TEMPLATE, templateSec5, 1);
const originalTitle = new TextDecoder().decode(TEMPLATE.subarray(0x68, 0xa8)).replace(/\0.*$/, "");
const originalId = new TextDecoder().decode(TEMPLATE.subarray(0x28, 0x68)).replace(/\0.*$/, "");
const originalFont = templateFont.data;
const originalPreviewOffset = u32le(TEMPLATE, 0x20);

test("template metadata and layout", () => {
  assert.equal(TEMPLATE.length, 3355700);
  assert.equal(templateFont.name, "lua/font.ttf");
  assert.equal(templateFont.dataLength, 3283784);
  assert.equal(templateMain.name, "lua/main.lua");
  assert.equal(templateMain.dataLength, 5088);
  assert.equal(templateMain.offset + templateMain.size, TEMPLATE.length);
  assert.equal(originalTitle, "字库安装程序");
  assert.equal(originalId, "167210065");
});

test("template's original font reproduces the template byte-for-byte", () => {
  const result = core.generateFace(TEMPLATE, originalFont, { title: originalTitle, id: originalId });
  assert.equal(result.delta, 0);
  assert.deepEqual(Buffer.from(result.bytes), TEMPLATE);
  assert.deepEqual(result.fontInfo, core.inspectTrueType(originalFont));
  assert.equal(result.fontInfo.family, "HYWenHei");
  assert.equal(result.fontInfo.subfamily, "85W");
  assert.equal(result.fontInfo.numGlyphs, 10316);
});

test("exact target font with auto title/id produces a valid numeric face ID", () => {
  const target = fs.readFileSync(HYW);
  const result = core.generateFace(TEMPLATE, target, { title: "汉仪文黑 85W", id: core.buildFaceId(target, "汉仪文黑 85W") });
  assert.deepEqual(Buffer.from(result.bytes), (() => {
    const copy = Buffer.from(TEMPLATE);
    Buffer.from("汉仪文黑 85W").copy(copy, 0x68);
    copy.fill(0, 0x68 + Buffer.byteLength("汉仪文黑 85W"), 0xa8);
    Buffer.from(result.faceId).copy(copy, 0x28);
    copy.fill(0, 0x28 + result.faceId.length, 0x68);
    return copy;
  })());
  assert.equal(result.fontSize, 3283784);
  assert.equal(result.generatedSize, TEMPLATE.length);
  assert.match(result.faceId, /^[1-9][0-9]{8}$/);
  assert.equal(result.title, "汉仪文黑 85W");
});

test("face IDs are deterministic, change with font/title, and reject non-numeric input", () => {
  const target = fs.readFileSync(HYW);
  const id = core.buildFaceId(target, "汉仪文黑 85W");
  assert.match(id, /^[1-9][0-9]{8}$/);
  assert.equal(core.buildFaceId(target, "汉仪文黑 85W"), id);
  assert.notEqual(core.buildFaceId(target, "汉仪文黑 85W（改名）"), id);
  assert.match(core.buildFaceId(fs.readFileSync(path.join(FONT_DIR, "arial.ttf")), "汉仪文黑 85W"), /^[1-9][0-9]{8}$/);
  assert.notEqual(core.buildFaceId(fs.readFileSync(path.join(FONT_DIR, "arial.ttf")), "汉仪文黑 85W"), id);

  const result = core.generateFace(TEMPLATE, target, { title: "纯数字 ID", id: "123456789" });
  assert.equal(result.faceId, "123456789");
  assert.equal(Buffer.from(result.bytes.subarray(0x28, 0x28 + 9)).toString("ascii"), "123456789");
  assert.equal(result.bytes[0x28 + 9], 0);
  for (const bad of ["font-abc", "123abc", "12-34", "", "１２３", "12345678901234567890"]) {
    expectError(() => core.generateFace(TEMPLATE, target, { id: bad }), "INVALID_FACE_ID", /纯数字/);
  }
});

test("BGRA32 preview codec round-trips pixels and validates malformed blocks", () => {
  const width = 230;
  const height = 328;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const inside = Math.pow(x - 115, 2) / Math.pow(108, 2) + Math.pow(y - 164, 2) / Math.pow(153, 2) <= 1;
      if (inside) {
        rgba[offset] = (x * 3) & 255;
        rgba[offset + 1] = (y * 2) & 255;
        rgba[offset + 2] = (x + y) & 255;
        rgba[offset + 3] = y < 30 ? 0 : 255;
      }
    }
  }
  const block = Buffer.from(core.encodePreviewBlock(width, height, rgba));
  assert.equal(block[0], 0);
  assert.equal(block[1], 4);
  assert.equal(block.readUInt16LE(4), width);
  assert.equal(block.readUInt16LE(6), height);
  assert.equal(block.readUInt32LE(8), block.length - 12);
  assert.equal(Buffer.from(block.subarray(12, 16)).toString("hex"), "e021a55a");
  assert.equal(block.readUInt32LE(16), ((width * height * 4) * 16 + 4) >>> 0);
  const decoded = core.decodePreviewBlock(block);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.deepEqual(Buffer.from(decoded.rgba), Buffer.from(rgba));
  expectError(() => core.decodePreviewBlock(block.subarray(0, block.length - 1)), "INVALID_PREVIEW");
  expectError(() => core.decodePreviewBlock(block.subarray(0, 16)), "INVALID_PREVIEW");
  expectError(() => core.encodePreviewBlock(8, 4, new Uint8Array(8)), "INVALID_PREVIEW");

  // The old template preview uses the same legacy BGRA32 RLE encoding.
  const oldPreview = TEMPLATE.subarray(originalPreviewOffset, originalPreviewOffset + 12 + u32le(TEMPLATE, originalPreviewOffset + 8));
  const oldDecoded = core.decodePreviewBlock(oldPreview);
  assert.equal(oldDecoded.width, 230);
  assert.equal(oldDecoded.height, 328);
  const reencoded = core.encodePreviewBlock(230, 328, oldDecoded.rgba);
  assert.deepEqual(Buffer.from(core.decodePreviewBlock(reencoded).rgba), Buffer.from(oldDecoded.rgba));
});

test("custom preview and Chinese installer are embedded with recomputed offsets", () => {
  const target = fs.readFileSync(HYW);
  const oldPreviewLength = 12 + u32le(TEMPLATE, originalPreviewOffset + 8);
  const oldDecoded = core.decodePreviewBlock(TEMPLATE.subarray(originalPreviewOffset, originalPreviewOffset + oldPreviewLength));
  const changedRgba = Buffer.from(oldDecoded.rgba);
  const changedPixel = (160 * 230 + 115) * 4;
  changedRgba[changedPixel] = 12;
  changedRgba[changedPixel + 1] = 200;
  changedRgba[changedPixel + 2] = 150;
  changedRgba[changedPixel + 3] = 255;
  const preview = Buffer.from(core.encodePreviewBlock(230, 328, changedRgba));
  assert.equal(preview.equals(TEMPLATE.subarray(originalPreviewOffset, originalPreviewOffset + oldPreviewLength)), false);

  const developer = "测试开发者";
  const hint = "安装前请阅读中文提示，确认后自动备份。";
  const result = core.generateFace(TEMPLATE, target, {
    title: "中文字体安装器",
    id: "123456789",
    preview,
    installer: { developer, hint },
  });
  const out = Buffer.from(result.bytes);
  assert.equal(result.previewSize, preview.length);
  assert.equal(result.hint, hint);
  assert.equal(result.previewOffset, u32le(out, 0x20));
  assert.equal(result.previewOffset, u32le(out, 0xa8 + 4));
  assert.deepEqual(out.subarray(result.previewOffset, result.previewOffset + preview.length), preview);
  const previewPadded = (preview.length + 3) & ~3;
  assert.ok(out.subarray(result.previewOffset + preview.length, result.previewOffset + previewPadded).every((value) => value === 0));

  const fontResource = readResource(out, templateSec5, 0);
  assert.deepEqual(fontResource.data, target);
  const mainResource = readResource(out, templateSec5, 1);
  assert.equal(mainResource.name, "lua/main.lua");
  assert.equal(mainResource.offset, result.mainOffset);
  assert.equal(mainResource.offset, result.previewOffset + previewPadded);
  assert.equal(mainResource.size, result.mainScriptSize + 20 + 12);
  assert.equal(mainResource.dataLength, result.mainScriptSize);
  assert.equal((20 + 12 + mainResource.dataLength) % 4, 0);
  assert.equal(mainResource.offset + mainResource.size, out.length);
  assert.equal(u32le(out, templateSec5 + 16 + 8), result.mainOffset);
  assert.equal(u32le(out, templateSec5 + 16 + 12), mainResource.size);

  const script = mainResource.data.toString("utf8");
  for (const expected of [
    'local USER_HINT = "' + hint + '"',
    "小米手环 9 Pro 字体安装器",
    'text = "安装"',
    'text = "恢复"',
    "正在自动备份当前字体",
    "自动备份失败，已取消安装",
    "正在安装字体，请稍候",
    "正在恢复原字体，请稍候",
    "未找到备份，请先点击「安装」",
  ]) {
    assert.ok(script.includes(expected), "missing localized script text: " + expected);
  }
  const resetBlock = script.slice(script.indexOf("resetWd = lvgl.Label"), script.indexOf("installWd = lvgl.Label"));
  const installBlock = script.slice(script.indexOf("installWd = lvgl.Label"));
  for (const expected of [
    "bg_color = '#e9deff'",
    "bg_opa = lvgl.OPA(100)",
    "border_width = 0",
    "radius = lvgl.RADIUS_CIRCLE",
    "pad_left = 28",
    "pad_right = 28",
    "pad_top = 11",
    "pad_bottom = 11",
    "x = 60",
    "y = 418",
  ]) {
    assert.ok(resetBlock.includes(expected), "restore pill is missing: " + expected);
  }
  for (const expected of [
    "bg_color = '#89f8c7'",
    "bg_opa = lvgl.OPA(100)",
    "border_width = 0",
    "radius = lvgl.RADIUS_CIRCLE",
    "pad_left = 28",
    "pad_right = 28",
    "pad_top = 11",
    "pad_bottom = 11",
    "x = 176",
    "y = 418",
  ]) {
    assert.ok(installBlock.includes(expected), "install pill is missing: " + expected);
  }
  for (const removed of [
    'text = "Backup"',
    'text = "Install"',
    'text = "Reset"',
    "Band 9 Pro font installer",
    "USER_DEVELOPER",
    "local credit",
    'text = "@"',
    "@" + developer,
    "@Velvetine",
    "GiveMeFive",
  ]) {
    assert.equal(script.includes(removed), false, "unwanted legacy/credit text remains: " + removed);
  }

  const escaped = core.buildInstallerScript('提示"x\\y');
  assert.ok(escaped.includes('提示\\"x\\\\y'));
  const fallback = core.buildInstallerScript("\n");
  assert.ok(fallback.includes('local USER_HINT = "' + core.DEFAULT_HINT + '"'));
  assert.equal(fallback.includes("USER_DEVELOPER"), false);
  expectError(
    () => core.generateFace(TEMPLATE, target, { preview: core.encodePreviewBlock(8, 4, new Uint8Array(8 * 4 * 4)) }),
    "INVALID_PREVIEW",
    /230 × 328/
  );
});

test("installer has a persistent reinstall lock and silent repeat-tap guard", () => {
  const script = core.buildInstallerScript();
  for (const expected of [
    "local installedMarkerPath = imgPath('.font-face-installed')",
    "local function hasInstalledMarker()",
    "local function markInstalled()",
    'file:write("installed\\n")',
    "local function commandSucceeded(result)",
    "local result = os.execute(cmd .. \" > \" .. tmpLogFile)",
    "if not commandSucceeded(result) then",
    "local installWd, resetWd",
    "local operationBusy = false",
    "installWd:clear_flag(lvgl.FLAG.CLICKABLE)",
    "已启用防重复安装保护",
    "检测到字体已安装，已禁止重复安装。如需重装，请先点击「恢复」还原原字体。",
    "原字体已恢复，可重新安装",
    "os.remove(installedMarkerPath)",
  ]) {
    assert.ok(script.includes(expected), "missing installer reinstall guard: " + expected);
  }
  assert.equal(script.includes("已执行过，无需重复操作"), false, "repeat taps must not append text");
  assert.equal(script.includes("local resetWd = lvgl.Label"), false, "reset button must be forward-declared");
  assert.equal(script.includes("local installWd = lvgl.Label"), false, "install button must be forward-declared");

  const installBody = script.slice(script.indexOf("local function install()"), script.indexOf("local function reset()"));
  const resetBody = script.slice(script.indexOf("local function reset()"), script.indexOf("resetWd = lvgl.Label"));
  const firstGuard = installBody.slice(0, installBody.indexOf("if hasInstalledMarker() then"));
  assert.match(firstGuard, /if installFlag or resetFlag or operationBusy then\s+return\s+end/, "repeat taps must return silently");
  assert.equal((firstGuard.match(/addText\(/g) || []).length, 0, "repeat tap guard must not grow the label");
  assert.ok(installBody.indexOf("if hasInstalledMarker() then") < installBody.indexOf("operationBusy = true"), "installed marker must block before any work");
  assert.equal((installBody.match(/doMuiltCommand\(cmds\)/g) || []).length, 1, "font copies must run exactly once");
  assert.ok(installBody.indexOf("if not markInstalled() then") > installBody.indexOf("doMuiltCommand(cmds)"), "marker must be written only after copies succeed");
  assert.ok(installBody.indexOf('doMuiltCommand({"waitfor", "waitfor", "waitfor", "waitfor", "reboot"})') > installBody.indexOf("if not markInstalled() then"), "reboot must happen after lock is armed");
  assert.equal((installBody.match(/reboot/g) || []).length, 1, "one reboot per install");
  assert.equal((resetBody.match(/doMuiltCommand\(cmds\)/g) || []).length, 1, "restore copies must run exactly once");
  assert.ok(resetBody.indexOf("os.remove(installedMarkerPath)") > resetBody.indexOf("doMuiltCommand(cmds)"), "restore may clear the lock only after copy success");
  assert.ok(resetBody.indexOf("原字体已恢复，可重新安装") < resetBody.indexOf('doMuiltCommand({"waitfor"'), "lock is cleared before the restore reboot");
  assert.equal((resetBody.match(/reboot/g) || []).length, 1, "one reboot per restore");
  assert.ok(script.lastIndexOf("if hasInstalledMarker() then") > script.indexOf("installWd:onevent"), "marker must be checked again at app launch");
});

for (const sample of [
  { name: "arial.ttf", relative: true },
  { name: "simhei.ttf", relative: true },
]) {
  const fontPath = path.join(FONT_DIR, sample.name);
  test(`generated face round-trips embedded font: ${sample.name}`, () => {
    const font = fs.readFileSync(fontPath);
    const info = core.inspectTrueType(font);
    assert.ok(info.family.length > 0, "font family was parsed");
    assert.ok(info.numGlyphs > 0, "glyph count was parsed");
    const title = `测试字体 · ${info.family}`;
    const id = core.buildFaceId(font, title);
    const result = core.generateFace(TEMPLATE, font, { title, id });
    const out = Buffer.from(result.bytes);
    const delta = font.length - originalFont.length;

    assert.equal(result.delta, delta);
    assert.equal(out.length, TEMPLATE.length + delta);
    assert.equal(out.length, result.generatedSize);
    assert.equal(u32le(out, 0), 0x1234a55a);
    assert.equal(out[0x1c], 1);
    assert.equal(u32le(out, 0x20), originalPreviewOffset + delta);
    assert.equal(u32le(out, 0xa8 + 4), originalPreviewOffset + delta);

    const fontResource = readResource(out, templateSec5, 0);
    assert.equal(fontResource.id, 0x05000000);
    assert.equal(fontResource.name, "lua/font.ttf");
    assert.equal(fontResource.offset, templateFont.offset);
    assert.equal(fontResource.dataLength, font.length);
    assert.equal(fontResource.size, 20 + 12 + font.length);
    assert.equal(fontResource.packed, (12 << 24) | font.length);
    assert.deepEqual(fontResource.data, font);

    const mainResource = readResource(out, templateSec5, 1);
    assert.equal(mainResource.id, 0x05000001);
    assert.equal(mainResource.name, "lua/main.lua");
    assert.equal(mainResource.offset, templateMain.offset + delta);
    assert.equal(mainResource.size, templateMain.size);
    assert.equal(mainResource.dataLength, 5088);
    assert.deepEqual(mainResource.data, templateMain.data);
    assert.equal(mainResource.offset + mainResource.size, out.length);

    const newPreviewOffset = originalPreviewOffset + delta;
    const oldPreviewBytes = TEMPLATE.subarray(originalPreviewOffset, templateMain.offset);
    assert.deepEqual(out.subarray(newPreviewOffset, mainResource.offset), oldPreviewBytes);
    assert.deepEqual(out.subarray(0x130, 0x150), TEMPLATE.subarray(0x130, 0x150));
    assert.deepEqual(out.subarray(0x154, 0x170), TEMPLATE.subarray(0x154, 0x170));
    assert.deepEqual(out.subarray(mainResource.offset, mainResource.offset + 32), templateMainSizeHeader(templateMain));
    assert.equal(resourceName(out, fontResource), "lua/font.ttf");
    assert.equal(resourceName(out, mainResource), "lua/main.lua");

    // Prefix metadata is the only thing other than the font that differs from the template.
    const expectedPrefix = Buffer.from(TEMPLATE.subarray(0, templateFont.offset));
    expectedPrefix.fill(0, 0x28, 0x68);
    expectedPrefix.fill(0, 0x68, 0xa8);
    Buffer.from(id).copy(expectedPrefix, 0x28);
    Buffer.from(title).copy(expectedPrefix, 0x68);
    expectedPrefix.writeUInt32LE(originalPreviewOffset + delta, 0x20);
    expectedPrefix.writeUInt32LE(originalPreviewOffset + delta, 0xa8 + 4);
    expectedPrefix.writeUInt32LE(fontResource.size, templateSec5 + 12);
    expectedPrefix.writeUInt32LE(templateMain.offset + delta, templateSec5 + 16 + 8);
    assert.deepEqual(out.subarray(0, templateFont.offset), expectedPrefix);
    assert.deepEqual(out.subarray(fontResource.offset + fontResource.size), TEMPLATE.subarray(templateFont.offset + templateFont.size));
    console.log("  font:", info.family, info.subfamily, `${info.numGlyphs} glyphs`, `${out.length} output bytes`, `delta ${delta}`);
  });
}

function templateMainSizeHeader(resource) {
  return TEMPLATE.subarray(resource.offset, resource.offset + 32);
}

function resourceName(bytes, resource) {
  return Buffer.from(bytes.subarray(resource.offset + 20, resource.offset + 20 + resource.nameLength)).toString("ascii");
}

test("UTF-8 metadata truncates on character boundaries and stays NUL padded", () => {
  const longTitle = "汉".repeat(30);
  const result = core.generateFace(TEMPLATE, originalFont, { title: longTitle, id: "1234567890123456789" });
  const titleBytes = result.bytes.subarray(0x68, 0xa8);
  assert.equal(new TextDecoder().decode(titleBytes).replace(/\0.*$/, ""), "汉".repeat(21));
  assert.equal(titleBytes[63], 0);
  assert.ok(result.title.length > 0);
  assert.equal(Array.from(titleBytes.subarray(63)).every((byte) => byte === 0), true);
  const emoji = core.truncateUtf8("a".repeat(60) + "😀", 63);
  assert.equal(emoji, "a".repeat(60));
  assert.ok(core.utf8ByteLength(emoji) <= 63);
});

test("invalid uploads have clear error codes", () => {
  expectError(() => core.inspectTrueType(new Uint8Array(0)), "EMPTY_FILE");
  expectError(() => core.inspectTrueType(Buffer.from("not a font")), "NOT_A_FONT");
  expectError(() => core.inspectTrueType(Buffer.alloc(0x1000000)), "FONT_TOO_LARGE");
  for (const [tag, code] of [["OTTO", "CFF_NOT_SUPPORTED"], ["ttcf", "TTC_NOT_SUPPORTED"], ["wOFF", "WOFF_NOT_SUPPORTED"]]) {
    const bad = Buffer.from(originalFont.subarray(0, 4096));
    bad.write(tag, 0, "ascii");
    expectError(() => core.inspectTrueType(bad), code);
  }
  const broken = Buffer.from(fs.readFileSync(path.join(FONT_DIR, "arial.ttf")));
  expectError(() => core.inspectTrueType(broken.subarray(0, 512)), "BROKEN_FONT");
  const noGlyf = Buffer.from(broken);
  const numTables = noGlyf.readUInt16BE(4);
  let found = false;
  for (let i = 0; i < numTables; i++) {
    if (noGlyf.toString("ascii", 12 + i * 16, 16 + i * 16) === "glyf") {
      noGlyf.write("xxxx", 12 + i * 16, "ascii");
      found = true;
    }
  }
  assert.equal(found, true);
  expectError(() => core.inspectTrueType(noGlyf), "NOT_TRUETYPE_OUTLINE", /glyf/);
  expectError(() => core.inspectTrueType(new Uint8Array(0xffffff + 1)), "FONT_TOO_LARGE");
});

console.log("ALL CORE TESTS PASSED");
