#!/usr/bin/env python3
"""Build the self-contained HTML film from src/promo + real UI captures."""
from __future__ import annotations

import base64
import hashlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
ASSETS = PROJECT / "promo-assets"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n").strip()


def data_uri(name: str) -> str:
    raw = (ASSETS / name).read_bytes()
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


def main() -> int:
    html = text(HERE / "page.html")
    html = html.replace("/*__PROMO_CSS__*/", text(HERE / "promo.css"))
    html = html.replace("/*__PROMO_JS__*/", text(HERE / "promo.js"))
    html = html.replace("__IMG_INITIAL__", data_uri("generator-initial@2x.png"))
    html = html.replace("__IMG_UPLOADED__", data_uri("generator-uploaded@2x.png"))
    html = html.replace("__IMG_RESULT__", data_uri("generator-result@2x.png"))
    html = html.replace("__IMG_THUMB__", data_uri("face-thumbnail.png"))
    for token in ("__PROMO_CSS__", "__PROMO_JS__", "__IMG_INITIAL__", "__IMG_UPLOADED__", "__IMG_RESULT__", "__IMG_THUMB__"):
        if token in html:
            raise SystemExit(f"Unresolved promo placeholder: {token}")
    out = PROJECT / "promo.html"
    out.write_bytes(html.encode("utf-8"))
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    print(f"Built {out}")
    print(f"  output:   {out.stat().st_size:,} bytes")
    print(f"  sha256:   {digest}")
    print("  assets:   real initial / uploaded / result UI captures + generated 230×328 face")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
