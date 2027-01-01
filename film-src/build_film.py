#!/usr/bin/env python3
"""Build the self-contained 120s HTML timeline used as input for the MP4 render."""
from __future__ import annotations

import base64
import hashlib
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
PROMO_ASSETS = PROJECT / "promo-assets"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n").strip()


def png(path: Path) -> str:
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def main() -> int:
    out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (HERE / "film-render.html")
    html = text(HERE / "film.html")
    css = text(HERE / "film.css") + "\n\n" + text(HERE / "film-extra.css")
    html = html.replace("/*__FILM_CSS__*/", css).replace("/*__FILM_JS__*/", text(HERE / "film.js"))
    assets = {
        "__IMG_INITIAL__": PROMO_ASSETS / "generator-initial@2x.png",
        "__IMG_UPLOADED__": PROMO_ASSETS / "generator-uploaded@2x.png",
        "__IMG_RESULT__": PROMO_ASSETS / "generator-result@2x.png",
        "__IMG_WATCH_BLANK__": HERE / "assets" / "band9pro-render.png",
        "__IMG_WATCH_FACE__": HERE / "assets" / "band9pro-with-face.png",
    }
    for token, asset in assets.items():
        html = html.replace(token, png(asset))
        if token in html:
            raise SystemExit(f"Unresolved film placeholder: {token}")
    out.write_bytes(html.encode("utf-8"))
    print(f"Built {out}")
    print(f"  output: {out.stat().st_size:,} bytes")
    print(f"  sha256: {hashlib.sha256(out.read_bytes()).hexdigest()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
