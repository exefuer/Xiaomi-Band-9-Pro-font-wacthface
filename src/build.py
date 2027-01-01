"""Build the self-contained, offline Font Face generator page."""

from __future__ import annotations

import base64
import hashlib
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
OUTPUT = ROOT / "index.html"


def main() -> None:
    page = (SRC / "page.html").read_text(encoding="utf-8")
    vendor = SRC / "vendor" / "miuix"
    miuix_css = (vendor / "miuix.css").read_text(encoding="utf-8").strip()
    miuix_js = (vendor / "miuix.js").read_text(encoding="utf-8").strip()
    miuix_symbols = (vendor / "symbols.js").read_text(encoding="utf-8").strip()
    miuix_symbol_js = (vendor / "miuix-symbol.js").read_text(encoding="utf-8").strip()
    styles = (SRC / "styles.css").read_text(encoding="utf-8").strip()
    core = (SRC / "core.js").read_text(encoding="utf-8").strip()
    preview = (SRC / "preview.js").read_text(encoding="utf-8").strip()
    app = (SRC / "app.js").read_text(encoding="utf-8").strip()
    template = (SRC / "template.face").read_bytes()

    if template[:4] != b"\x5a\xa5\x34\x12":
        raise SystemExit("src/template.face does not have a 5AA53412 header")
    encoded = base64.b64encode(template).decode("ascii")

    replacements = {
        "/*__MIUIX_CSS__*/": miuix_css,
        "/*__STYLES__*/": styles,
        "__TEMPLATE_B64__": encoded,
        "/*__MIUIX_JS__*/": miuix_js,
        "/*__MIUIX_SYMBOLS__*/": miuix_symbols,
        "/*__MIUIX_SYMBOL_JS__*/": miuix_symbol_js,
        "/*__CORE_JS__*/": core,
        "/*__PREVIEW_JS__*/": preview,
        "/*__APP_JS__*/": app,
    }
    for needle, value in replacements.items():
        count = page.count(needle)
        if count != 1:
            raise SystemExit(f"Expected one {needle!r} placeholder, found {count}")
        page = page.replace(needle, value)

    for leftover in ("__MIUIX_CSS__", "__STYLES__", "__TEMPLATE_B64__", "__MIUIX_JS__", "__MIUIX_SYMBOLS__", "__MIUIX_SYMBOL_JS__", "__CORE_JS__", "__PREVIEW_JS__", "__APP_JS__"):
        if leftover in page:
            raise SystemExit(f"Unresolved placeholder: {leftover}")
    if page.lower().count("</script>") != (SRC / "page.html").read_text(encoding="utf-8").lower().count("</script>"):
        raise SystemExit("Unexpected </script> count: inline scripts contain a closing tag")

    OUTPUT.write_text(page, encoding="utf-8", newline="\n")
    digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    print(f"Built {OUTPUT}")
    print(f"  template: {len(template):,} bytes -> base64 {len(encoded):,} chars")
    print(f"  output:   {OUTPUT.stat().st_size:,} bytes")
    print(f"  sha256:   {digest}")


if __name__ == "__main__":
    main()
