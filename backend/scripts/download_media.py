"""
Download all playlist MP4s into backend/media/. Run from repo root:
  python backend/scripts/download_media.py
Or from backend:
  python scripts/download_media.py
"""
from __future__ import annotations

import json
import os
import ssl
import sys
import urllib.error
import urllib.request

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(_HERE)
_APP = os.path.join(_BACKEND, "app")
_MEDIA = os.path.join(_BACKEND, "media")
_PLAYLIST = os.path.join(_APP, "playlist.json")


def main() -> None:
    os.makedirs(_MEDIA, exist_ok=True)
    with open(_PLAYLIST, encoding="utf-8") as f:
        clips: list[dict] = json.load(f)
    ctx = ssl.create_default_context()
    ok = 0
    for row in clips:
        url = row.get("url")
        name = row["file"]
        if not url:
            print(f"skip (no url): {name}")
            continue
        dest = os.path.join(_MEDIA, name)
        print(f"downloading {name} ...")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "GlobalTV/1.0"})
            with urllib.request.urlopen(req, context=ctx, timeout=300) as resp:
                data = resp.read()
            with open(dest, "wb") as out:
                out.write(data)
            print(f"  saved {len(data)} bytes -> {dest}")
            ok += 1
        except (urllib.error.URLError, OSError, ValueError) as exc:
            print(f"  FAILED {name}: {exc}")
    print(f"done. {ok}/{len(clips)} ok.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(e, file=sys.stderr)
        sys.exit(1)
