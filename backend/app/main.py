from __future__ import annotations

import os
import time
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .playlist import available_clips, clip_at_global_time, load_clips, total_duration

app = FastAPI(title="Global TV Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(os.path.dirname(__file__))
MEDIA_DIR = os.path.join(BASE_DIR, "media")

if os.path.isdir(MEDIA_DIR):
    app.mount("/media", StaticFiles(directory=MEDIA_DIR), name="media")

# Empty default = same-origin paths like /media/foo.mp4 (works with Vite proxy in dev).
# Set PUBLIC_ORIGIN=https://your-api.example.com when the API is on another host.
PUBLIC_ORIGIN = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")
_LEGACY_MOVIE = os.getenv("MOVIE_URL", f"{PUBLIC_ORIGIN}/media/test.mp4")
CHANNEL_NAME = os.getenv("CHANNEL_NAME", "Global TV")
STREAM_STARTED_AT = time.time()


def _media_url(filename: str) -> str:
    base = f"{PUBLIC_ORIGIN}/media/{filename}"
    local = os.path.join(MEDIA_DIR, filename)
    if os.path.isfile(local):
        v = int(os.path.getmtime(local))
        return f"{base}?v={v}"
    return base


def stream_position(now: float | None = None) -> float:
    current = now if now is not None else time.time()
    return max(0.0, current - STREAM_STARTED_AT)


def _clips() -> list:
    return available_clips(MEDIA_DIR)


def _session_payload(now: float) -> dict[str, Any]:
    clips = _clips()
    if clips:
        g = stream_position(now)
        total = total_duration(clips)
        idx, offset, clip = clip_at_global_time(g, clips)
        wrapped = g % total if total > 0 else 0.0
        return {
            "channelName": CHANNEL_NAME,
            "movieUrl": _media_url(clip.file),
            "serverTime": now,
            "positionSeconds": offset,
            "globalPositionSeconds": wrapped,
            "playlistTotalSeconds": total,
            "clipIndex": idx,
            "clipCount": len(clips),
            "clipId": clip.id,
            "clipTitle": clip.title,
            "playlistMode": True,
        }
    local = os.path.join(MEDIA_DIR, "test.mp4")
    base = _LEGACY_MOVIE
    if os.path.isfile(local) and "test.mp4" in base:
        v = int(os.path.getmtime(local))
        sep = "&" if "?" in base else "?"
        url = f"{base}{sep}v={v}"
    else:
        url = base
    return {
        "channelName": CHANNEL_NAME,
        "movieUrl": url,
        "serverTime": now,
        "positionSeconds": stream_position(now),
        "globalPositionSeconds": stream_position(now),
        "playlistTotalSeconds": None,
        "clipIndex": 0,
        "clipCount": 1,
        "clipId": "single",
        "clipTitle": "Broadcast",
        "playlistMode": False,
    }


@app.get("/api/session")
def read_session() -> dict[str, Any]:
    return _session_payload(time.time())


@app.get("/api/playlist")
def read_playlist() -> dict[str, Any]:
    clips = _clips()
    if not clips:
        return {"clips": [], "totalSeconds": 0}
    return {
        "clips": [
            {"id": c.id, "title": c.title, "file": c.file, "durationSeconds": c.duration_seconds}
            for c in clips
        ],
        "totalSeconds": total_duration(clips),
    }


@app.get("/api/playlist-manifest")
def read_playlist_manifest() -> dict[str, Any]:
    """Full manifest from playlist.json with whether each file exists locally."""
    all_clips = load_clips()
    items = []
    for c in all_clips:
        path = os.path.join(MEDIA_DIR, c.file)
        items.append(
            {
                "id": c.id,
                "title": c.title,
                "file": c.file,
                "durationSeconds": c.duration_seconds,
                "downloaded": os.path.isfile(path),
            }
        )
    return {"items": items, "manifestCount": len(items)}


@app.post("/api/reset-start")
def reset_start() -> dict[str, Any]:
    global STREAM_STARTED_AT
    STREAM_STARTED_AT = time.time()
    return {
        "ok": True,
        "message": "Broadcast timeline reset.",
        "startedAt": STREAM_STARTED_AT,
    }


@app.websocket("/ws/session")
async def session_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            now = time.time()
            payload = _session_payload(now)
            payload["type"] = "sync"
            await websocket.send_json(payload)
            await websocket.receive_text()
    except WebSocketDisconnect:
        return
