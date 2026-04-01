from __future__ import annotations

import json
import os
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Clip:
    id: str
    title: str
    file: str
    duration_seconds: float
    url: str | None = None


def _playlist_path() -> str:
    return os.path.join(os.path.dirname(__file__), "playlist.json")


def load_clips() -> list[Clip]:
    path = _playlist_path()
    if not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8") as f:
        raw: list[dict[str, Any]] = json.load(f)
    out: list[Clip] = []
    for row in raw:
        out.append(
            Clip(
                id=str(row["id"]),
                title=str(row["title"]),
                file=str(row["file"]),
                duration_seconds=float(row["duration_seconds"]),
                url=row.get("url"),
            )
        )
    return out


def total_duration(clips: list[Clip]) -> float:
    return sum(c.duration_seconds for c in clips)


def available_clips(media_dir: str) -> list[Clip]:
    """Clips whose files exist under media_dir (playlist order preserved)."""
    raw = load_clips()
    out: list[Clip] = []
    for c in raw:
        path = os.path.join(media_dir, c.file)
        if os.path.isfile(path):
            out.append(c)
    return out


def clip_at_global_time(global_seconds: float, clips: list[Clip]) -> tuple[int, float, Clip]:
    """Return (index, offset within clip, clip) for a continuous timeline."""
    total = total_duration(clips)
    if total <= 0 or not clips:
        raise ValueError("playlist empty")
    t = global_seconds % total
    acc = 0.0
    for i, clip in enumerate(clips):
        dur = clip.duration_seconds
        if t < acc + dur:
            return i, max(0.0, t - acc), clip
        acc += dur
    last = clips[-1]
    return len(clips) - 1, max(0.0, last.duration_seconds - 1e-3), last
