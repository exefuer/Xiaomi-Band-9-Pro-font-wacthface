/*
 * Watch-face preview renderer (230 × 328) and RGBA extraction.
 * Runs locally in the browser; requires a CanvasRenderingContext2D.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./core.js"));
  } else {
    root.FacePreview = factory(root.FontFaceCore);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core) {
  "use strict";

  var WIDTH = 230;
  var HEIGHT = 328;
  var DEFAULT_DEVELOPER = Core.DEFAULT_DEVELOPER;
  var DEFAULT_HINT = Core.DEFAULT_HINT;
  var DEFAULT_URL = "https://exefuer.github.io/Xiaomi-Band-9-Pro-font-wacthface/";
  var FONT_SANS = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  var FONT_MONO = '"Cascadia Mono", Consolas, "SFMono-Regular", "Microsoft YaHei UI", monospace';

  function oneLine(value, fallback) {
    var text = String(value === undefined || value === null ? "" : value)
      .replace(/\0/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return text || fallback;
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    var characters = Array.from(text);
    var lines = [];
    var current = "";
    for (var i = 0; i < characters.length; i++) {
      var character = characters[i];
      var candidate = current + character;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        lines.push(current);
        current = character;
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(current);
    }
    if (lines.length === 0) {
      lines.push("");
    }
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last && ctx.measureText(last + "…").width > maxWidth) {
        last = Array.from(last).slice(0, -1).join("");
      }
      lines[maxLines - 1] = last + "…";
    }
    return lines;
  }

  function wrapUrlLines(ctx, text, maxWidth, maxLines) {
    var lines = [];
    var scheme = text.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//);
    var tokens = [];
    if (scheme) {
      tokens.push(scheme[0]);
      text = text.slice(scheme[0].length);
    }
    var token = "";
    for (var character of text) {
      token += character;
      if (character === "/" || character === "-" || character === "." || character === "_") {
        tokens.push(token);
        token = "";
      }
    }
    if (token) {
      tokens.push(token);
    }

    var current = "";
    var queue = tokens.slice();
    while (queue.length) {
      var next = queue.shift();
      if (ctx.measureText(next).width > maxWidth) {
        // A very long unbroken segment falls back to character-level wrapping.
        if (current) {
          lines.push(current);
          current = "";
        }
        for (var piece of Array.from(next)) {
          if (current && ctx.measureText(current + piece).width > maxWidth) {
            lines.push(current);
            current = piece;
          } else {
            current += piece;
          }
        }
        continue;
      }
      if (current && ctx.measureText(current + next).width > maxWidth) {
        lines.push(current);
        current = next;
      } else {
        current += next;
      }
    }
    if (current) {
      lines.push(current);
    }
    if (lines.length === 0) {
      lines.push("");
    }
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last && ctx.measureText(last + "…").width > maxWidth) {
        last = Array.from(last).slice(0, -1).join("");
      }
      lines[maxLines - 1] = last + "…";
    }
    return lines;
  }

  /**
   * Draw the complete preview bitmap. The caller owns a 230 × 328 canvas.
   */
  function draw(ctx, options) {
    var settings = options || {};
    var developer = oneLine(settings.developer, DEFAULT_DEVELOPER);
    var url = oneLine(settings.url, DEFAULT_URL);
    var hint = oneLine(settings.hint, DEFAULT_HINT);

    ctx.save();
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    // Dark tonal card with a soft mint highlight in the top-right corner.
    var background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    background.addColorStop(0, "#19242a");
    background.addColorStop(0.52, "#10191e");
    background.addColorStop(1, "#090f13");
    roundedRect(ctx, 0, 0, WIDTH, HEIGHT, 28);
    ctx.fillStyle = background;
    ctx.fill();

    ctx.save();
    roundedRect(ctx, 0, 0, WIDTH, HEIGHT, 28);
    ctx.clip();
    var glow = ctx.createRadialGradient(204, 20, 4, 204, 20, 115);
    glow.addColorStop(0, "rgba(137, 248, 199, 0.22)");
    glow.addColorStop(0.55, "rgba(137, 248, 199, 0.055)");
    glow.addColorStop(1, "rgba(137, 248, 199, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();

    // Hairline outline.
    roundedRect(ctx, 0.75, 0.75, WIDTH - 1.5, HEIGHT - 1.5, 27.25);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Expressive mint-to-lime download tile.
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    var tile = ctx.createLinearGradient(85, 29, 145, 89);
    tile.addColorStop(0, "#d6ff7b");
    tile.addColorStop(0.52, "#a8f9ab");
    tile.addColorStop(1, "#89f8c7");
    roundedRect(ctx, 85, 29, 60, 60, 20);
    ctx.fillStyle = tile;
    ctx.fill();
    ctx.restore();

    // Download glyph, drawn in deep green ink.
    ctx.strokeStyle = "#003e2e";
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(115, 48);
    ctx.lineTo(115, 73);
    ctx.moveTo(103, 62);
    ctx.lineTo(115, 74);
    ctx.lineTo(127, 62);
    ctx.moveTo(101, 78);
    ctx.lineTo(129, 78);
    ctx.stroke();

    // Fixed title.
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f7faf8";
    ctx.font = "800 21px " + FONT_SANS;
    ctx.fillText("字库安装表盘", 115, 125);

    // Customizable developer credit.
    var label = "开发者";
    var labelFont = "600 12.5px " + FONT_SANS;
    ctx.font = labelFont;
    var labelWidth = ctx.measureText(label).width;
    var gap = 7;
    var availableNameWidth = 190 - labelWidth - gap;
    var nameSize = 15;
    var nameFont;
    var nameWidth;
    do {
      nameFont = "700 " + nameSize + "px " + FONT_SANS;
      ctx.font = nameFont;
      nameWidth = ctx.measureText(developer).width;
      nameSize -= 0.5;
    } while (nameWidth > availableNameWidth && nameSize >= 10.5);
    ctx.font = nameFont;
    if (nameWidth > availableNameWidth) {
      var shortened = Array.from(developer);
      while (shortened.length > 1 && ctx.measureText(shortened.join("") + "…").width > availableNameWidth) {
        shortened.pop();
      }
      developer = shortened.join("") + "…";
      nameWidth = ctx.measureText(developer).width;
    }
    var developerStart = Math.round((WIDTH - (labelWidth + gap + nameWidth)) / 2);
    ctx.textAlign = "left";
    ctx.font = labelFont;
    ctx.fillStyle = "#9fb0bb";
    ctx.fillText(label, developerStart, 150);
    ctx.font = nameFont;
    ctx.fillStyle = "#b9f7d9";
    ctx.fillText(developer, developerStart + labelWidth + gap, 150);

    // Customizable Chinese prompt, centered and wrapped up to three lines.
    ctx.textAlign = "center";
    ctx.font = "600 16px " + FONT_SANS;
    ctx.fillStyle = "#f1f6f3";
    var hintLines = wrapCanvasText(ctx, hint, 186, 3);
    var hintStart = 177;
    for (var h = 0; h < hintLines.length; h++) {
      ctx.fillText(hintLines[h], 115, hintStart + h * 22);
    }

    // Footer label and the full customizable URL, bottom-anchored.
    ctx.font = "600 10.5px " + FONT_MONO;
    var urlLines = wrapUrlLines(ctx, url, 185, 3);
    var urlBottom = 303;
    var urlStart = urlBottom - (urlLines.length - 1) * 14;
    var labelY = urlStart - 18;
    var dividerY = labelY - 19;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(89, dividerY);
    ctx.lineTo(141, dividerY);
    ctx.stroke();

    ctx.font = "600 12.5px " + FONT_SANS;
    ctx.fillStyle = "#9fb2bd";
    ctx.fillText("更多资源请访问", 115, labelY);
    ctx.font = "600 10.5px " + FONT_MONO;
    ctx.fillStyle = "#a6f2d1";
    for (var u = 0; u < urlLines.length; u++) {
      ctx.fillText(urlLines[u], 115, urlStart + u * 14);
    }
    ctx.restore();
  }

  function encodeCanvas(canvas) {
    var context = canvas.getContext("2d", { willReadFrequently: true });
    var image = context.getImageData(0, 0, WIDTH, HEIGHT);
    return Core.encodePreviewBlock(WIDTH, HEIGHT, image.data);
  }

  return {
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    DEFAULT_DEVELOPER: DEFAULT_DEVELOPER,
    DEFAULT_HINT: DEFAULT_HINT,
    DEFAULT_URL: DEFAULT_URL,
    draw: draw,
    encodeCanvas: encodeCanvas,
    wrapCanvasText: wrapCanvasText,
    wrapUrlLines: wrapUrlLines,
  };
});
