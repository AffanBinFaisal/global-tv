import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

/** Same-origin /media/... so Vite can proxy; avoids broken loads when API returns http://127.0.0.1:8001/... */
function normalizeMediaUrl(url) {
  if (!url) return ''
  if (url.startsWith('/')) return url
  try {
    const u = new URL(url)
    if (u.pathname.startsWith('/media')) {
      return u.pathname + u.search
    }
  } catch {
    return url
  }
  return url
}

/** Legacy single-file mode sends wall-clock seconds; wrap into file duration so the player does not seek past EOF (black screen). */
function effectiveTargetTime(player, positionSeconds, playlistMode) {
  if (playlistMode) return positionSeconds
  const dur = player.duration
  if (!Number.isFinite(dur) || dur <= 0) return null
  return ((positionSeconds % dur) + dur) % dur
}

function App() {
  const [status, setStatus] = useState('Connecting...')
  const [channelName, setChannelName] = useState('Global TV')
  const [movieUrl, setMovieUrl] = useState('')
  const [positionSeconds, setPositionSeconds] = useState(0)
  const [globalPositionSeconds, setGlobalPositionSeconds] = useState(0)
  const [playlistTotalSeconds, setPlaylistTotalSeconds] = useState(null)
  const [clipIndex, setClipIndex] = useState(0)
  const [clipCount, setClipCount] = useState(1)
  const [clipTitle, setClipTitle] = useState('')
  const [clipId, setClipId] = useState('')
  const [playlistMode, setPlaylistMode] = useState(false)
  const [manifestItems, setManifestItems] = useState([])
  const [unmuted, setUnmuted] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const videoRef = useRef(null)

  const wsBase = useMemo(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
    return `${protocol}://${window.location.host}`
  }, [])

  useEffect(() => {
    fetch('/api/playlist-manifest', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.items)) setManifestItems(data.items)
      })
      .catch(() => {})
  }, [])

  function applySync(data) {
    setChannelName(data.channelName)
    setMovieUrl(normalizeMediaUrl(data.movieUrl ?? ''))
    setMediaError('')
    setPositionSeconds(data.positionSeconds ?? 0)
    setGlobalPositionSeconds(data.globalPositionSeconds ?? data.positionSeconds ?? 0)
    setPlaylistTotalSeconds(
      data.playlistTotalSeconds != null ? data.playlistTotalSeconds : null,
    )
    setClipIndex(data.clipIndex ?? 0)
    setClipCount(data.clipCount ?? 1)
    setClipTitle(data.clipTitle ?? '')
    setClipId(data.clipId ?? '')
    setPlaylistMode(Boolean(data.playlistMode))
  }

  useEffect(() => {
    let socket
    let alive = true
    let heartbeat

    async function loadSession() {
      const response = await fetch('/api/session', { cache: 'no-store' })
      const data = await response.json()
      if (!alive) return
      applySync(data)
      setStatus('Live')
    }

    function connect() {
      socket = new WebSocket(`${wsBase}/ws/session`)

      socket.onopen = () => {
        setStatus('Live')
        heartbeat = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send('ping')
          }
        }, 1000)
      }

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data)
        if (message.type !== 'sync') return
        applySync(message)
      }

      socket.onclose = () => {
        setStatus('Reconnecting...')
        if (alive) {
          window.setTimeout(connect, 1500)
        }
      }
    }

    loadSession().catch(() => setStatus('Backend offline'))
    connect()

    return () => {
      alive = false
      window.clearInterval(heartbeat)
      socket?.close()
    }
  }, [wsBase])

  useEffect(() => {
    const player = videoRef.current
    if (!player || !movieUrl) return

    const sync = () => {
      const target = effectiveTargetTime(player, positionSeconds, playlistMode)
      if (target === null) return
      const drift = Math.abs(player.currentTime - target)
      if (drift > 0.75) {
        player.currentTime = target
      }
      if (player.paused) {
        player.play().catch(() => {})
      }
    }

    player.addEventListener('loadedmetadata', sync)
    sync()
    return () => {
      player.removeEventListener('loadedmetadata', sync)
    }
  }, [movieUrl, positionSeconds, playlistMode])

  useEffect(() => {
    const player = videoRef.current
    if (!player) return

    const keepInSync = () => {
      const target = effectiveTargetTime(player, positionSeconds, playlistMode)
      if (target === null) return
      const drift = Math.abs(player.currentTime - target)
      if (drift > 0.75) {
        player.currentTime = target
      }
    }

    player.addEventListener('seeking', keepInSync)
    return () => {
      player.removeEventListener('seeking', keepInSync)
    }
  }, [positionSeconds, playlistMode])

  const globalProgress =
    playlistMode && playlistTotalSeconds > 0
      ? Math.min(1, globalPositionSeconds / playlistTotalSeconds)
      : null

  return (
    <div className="layout">
      <aside className="sidebar" aria-label="Playlist">
        <h2 className="sidebar-title">Channel playlist</h2>
        <ol className="playlist">
          {manifestItems.map((c, i) => {
            const active = playlistMode && clipId && c.id === clipId
            const missing = c.downloaded === false
            const itemClass = [
              'playlist-item',
              active ? 'active' : '',
              missing ? 'missing' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <li key={c.id || c.file} className={itemClass}>
                <span className="idx">{i + 1}</span>
                <span className="ptitle">{c.title}</span>
                {missing && <span className="badge">pending</span>}
              </li>
            )
          })}
        </ol>
        {manifestItems.length === 0 && (
          <p className="sidebar-empty">No manifest. Add backend/app/playlist.json</p>
        )}
        {manifestItems.length > 0 && !playlistMode && (
          <p className="sidebar-note">
            Single-file mode: place files in <code>backend/media</code> or run{' '}
            <code>python scripts/download_media.py</code> for the full playlist.
          </p>
        )}
      </aside>

      <main className="page">
        <header className="topbar">
          <h1>{channelName}</h1>
          <p className="subtitle">
            {status}
            {clipTitle ? ` · ${clipTitle}` : ''}
            {playlistMode ? ` · clip ${clipIndex + 1} / ${clipCount}` : ''}
          </p>
          {globalProgress != null && (
            <div className="global-bar" role="progressbar" aria-valuenow={globalProgress}>
              <div className="global-bar-fill" style={{ width: `${globalProgress * 100}%` }} />
            </div>
          )}
        </header>

        <section className="screen-wrap">
          <div className="screen-stack">
            <video
              key={movieUrl || 'pending'}
              ref={videoRef}
              className="screen"
              src={movieUrl || undefined}
              autoPlay
              playsInline
              preload="auto"
              muted={!unmuted}
              disablePictureInPicture
              controls={false}
              controlsList="nodownload nofullscreen noplaybackrate noremoteplayback"
              onCanPlay={() => setMediaError('')}
              onError={() => {
                const el = videoRef.current
                const code = el?.error?.code
                const msg =
                  code === 4
                    ? 'Video format not supported or file missing (check backend/media and API on port 8001).'
                    : 'Could not load video. Start the API (uvicorn port 8001) and open the app via the Vite dev server so /media is proxied.'
                setMediaError(msg)
              }}
            />
            {!movieUrl && (
              <div className="video-placeholder" role="status">
                <p>
                  {status === 'Backend offline'
                    ? 'No video URL: start the API (e.g. uvicorn on port 8001) so /api/session can load.'
                    : 'Loading…'}
                </p>
              </div>
            )}
            {movieUrl && mediaError && (
              <div className="video-placeholder video-placeholder--error" role="alert">
                <p>{mediaError}</p>
              </div>
            )}
          </div>
        </section>

        <footer className="footer">
          <button type="button" className="mute-btn" onClick={() => setUnmuted((v) => !v)}>
            {unmuted ? 'Mute' : 'Unmute'}
          </button>
          <p className="hint">
            Live broadcast: one shared timeline. No rewind, fast-forward, pause, or seek.
            {playlistMode && ' Playlist loops continuously for everyone.'}
          </p>
        </footer>
      </main>
    </div>
  )
}

export default App
