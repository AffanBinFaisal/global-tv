# Global TV (FastAPI + React)

Synchronized “broadcast” channel: one shared timeline for every viewer, no seek, rewind, or fast-forward. Optional **playlist** of many videos that play in order and loop as a whole.

## Features

- **Single timeline** via server clock + WebSocket sync
- **Playlist** (13 clips in `backend/app/playlist.json`): only files present under `backend/media/` are included; add more by editing the manifest and downloading files
- **Full manifest** (`GET /api/playlist-manifest`) shows all rows with `downloaded: true/false`
- **Cache-busted** media URLs (`?v=file_mtime`) so browsers do not stick to an old MP4 after replacement
- **Admin reset**: `POST /api/reset-start` restarts the broadcast timeline for everyone

## Project layout

```
backend/
  app/
    main.py          # API + WebSocket
    playlist.json    # 13 clips (title, file, duration_seconds, url)
    playlist.py
  media/             # MP4s (gitignored); run download script
  scripts/
    download_media.py
frontend/            # Vite + React player + playlist sidebar
```

## 1) Download playlist media (recommended)

From the **backend** folder:

```bash
cd backend
python scripts/download_media.py
```

This pulls every MP4 listed in `app/playlist.json` into `media/`. Failed URLs are skipped and reported; re-run after fixing the network.

## 2) Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Environment:

- `PUBLIC_ORIGIN` — base URL for media links (default `http://127.0.0.1:8001`)
- `CHANNEL_NAME` — display name
- `MOVIE_URL` — only used when **no** playlist files exist; legacy single-file mode uses `media/test.mp4` (optional)

### API

| Method | Path | Purpose |
|--------|------|--------|
| GET | `/api/session` | Current sync payload (movie URL, position in clip, playlist fields) |
| GET | `/api/playlist` | Clips that exist on disk (playback order) |
| GET | `/api/playlist-manifest` | Full manifest + `downloaded` per file |
| POST | `/api/reset-start` | Reset global start time |

Example:

```bash
curl -X POST http://127.0.0.1:8001/api/reset-start
```

## 3) Frontend

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5175
```

Open `http://127.0.0.1:5175/`. Vite proxies `/api` and `/ws` to port `8001` (see `vite.config.js`).

If the playlist folder is empty but `test.mp4` exists, the app runs in **single-file** mode until you add playlist files.

## Editing the playlist

1. Edit `backend/app/playlist.json` (add `id`, `title`, `file`, `duration_seconds`, `url`).
2. Run `python scripts/download_media.py` (or copy files into `media/` with matching names).
3. Durations should match the real files (rough values are OK for demos; exact values keep transitions aligned).

## License / content

Sample URLs point to public Blender trailers and other sample hosts. Use only content you have rights to redistribute in production.
