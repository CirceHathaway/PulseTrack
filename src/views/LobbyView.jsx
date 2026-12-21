import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTime, matchesQuery, sortSongsAlpha } from '../utils/textUtils';

export function LobbyView({
  songs,
  setlists,
  lastSong,
  lastPosition,
  isOnline,
  cloudUser,
  storagePersisted,
  offlineSummary,
  syncPendingCount = 0,
  canShowInstall,
  onInstallApp,
  onCreate,
  onOpenSetlistModal,
  onViewSongs,
  onViewSetlists,
  onOpenSync,
  onOpenSong,
  onQuickAddToSetlist,
  onResumeLast,
}) {
  const [search, setSearch] = useState('');
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let phase = 0;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(200, rect.width) * dpr;
      canvas.height = Math.max(120, rect.height) * dpr;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const drawWave = (color, amp, freq, speed, width) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        for (let x = 0; x <= w; x += 4) {
          const y = h * 0.56 + Math.sin(x * freq + phase * speed) * amp * Math.sin((x / w) * Math.PI);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawWave('rgba(34, 211, 238, 0.28)', 34, 0.012, 1.1, 2);
      drawWave('rgba(248, 250, 252, 0.14)', 22, 0.018, -0.8, 1.25);
      drawWave('rgba(56, 189, 248, 0.16)', 46, 0.008, 0.65, 1.5);

      phase += 0.025;
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const filteredSongs = useMemo(() => {
    return sortSongsAlpha(
      songs.filter((s) => matchesQuery(`${s.title} ${s.artist} ${s.musicalKey} ${(s.tags || []).join(' ')}`, search))
    );
  }, [songs, search]);

  const totalTracks = useMemo(
    () => songs.reduce((acc, s) => acc + (s.tracks?.length || 0), 0),
    [songs]
  );

  return (
    <section className="view-stack">
      <div className="hero-panel">
        <canvas ref={canvasRef} className="hero-wave-canvas" aria-hidden="true" />
        <div className="hero-content">
          <span className="hero-kicker">MULTITRACK · GOOGLE DRIVE + FIRESTORE</span>
          <h1>PulseTrack Studio</h1>
          <p>
            Reproducí stems de audio y pistas MIDI sincronizadas desde tu dispositivo, mantené los datos y
            listas en Firestore y sincronizá tus audios como archivos .zip en Google Drive.
          </p>

          <div className="hero-actions">
            {canShowInstall && (
              <button className="btn-primary lg install-cta" onClick={onInstallApp}>
                ↓ Instalar app
              </button>
            )}
            <button className="btn-primary lg" onClick={onCreate}>+ Crear</button>
            <button className="btn-outline lg" onClick={onOpenSetlistModal}>Armar lista</button>
            <button className="btn-ghost lg" onClick={onViewSongs}>Canciones</button>
            <button className="btn-ghost lg" onClick={onViewSetlists}>Listas</button>
            <button className="btn-outline lg" onClick={onOpenSync}>Nube / Backup</button>
          </div>
        </div>
      </div>

      <div className="sync-status-strip">
        <div className="sync-strip-pills">
          <span className={`pill ${isOnline ? 'audio' : 'warn-pill'}`}>
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <span className={`pill ${storagePersisted ? 'ok-pill' : 'warn-pill'}`}>
            {storagePersisted ? 'Persistencia ON' : 'Persistencia estándar'}
          </span>
          <span className={`pill ${cloudUser ? 'midi' : ''}`}>
            {cloudUser ? `Nube: ${cloudUser.email}` : 'Sin sesión en la nube'}
          </span>
          {cloudUser && syncPendingCount > 0 ? (
            <span className="pill warn-pill">
              {syncPendingCount} {syncPendingCount === 1 ? 'cambio por sincronizar' : 'cambios por sincronizar'}
            </span>
          ) : offlineSummary?.pendingCount > 0 ? (
            <span className="pill warn-pill">
              {offlineSummary.pendingCount} sin .zip local
            </span>
          ) : null}
        </div>
        <button className="btn-ghost sm" onClick={onOpenSync}>Gestionar →</button>
      </div>

      {lastSong && (
        <div className="resume-banner">
          <div>
            <small className="muted">Última sesión guardada</small>
            <strong>{lastSong.title}</strong>
            <span>{lastSong.musicalKey} · {formatTime(lastPosition)} / {formatTime(lastSong.duration)}</span>
          </div>
          <button className="btn-primary" onClick={onResumeLast}>Reanudar</button>
        </div>
      )}

      <div className="stats-row">
        <div className="stat-card"><strong>{songs.length}</strong><span>Canciones</span></div>
        <div className="stat-card"><strong>{totalTracks}</strong><span>Pistas cargadas</span></div>
        <div className="stat-card"><strong>{setlists.length}</strong><span>Listas armadas</span></div>
        <div className="stat-card">
          <strong className={offlineSummary?.pendingCount > 0 ? 'amber-text' : 'ok-text'}>
            {offlineSummary?.readyCount ?? 0} / {songs.length}
          </strong>
          <span>Listas offline</span>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head-row">
          <h2>Canciones (A → Z)</h2>
          <div className="search-wrap">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, tono o artista..."
            />
          </div>
        </div>

        {filteredSongs.length === 0 ? (
          <div className="empty-box">
            <p>{songs.length ? 'No se encontraron canciones para esa búsqueda.' : 'Todavía no armaste ninguna canción.'}</p>
            {!songs.length && <button className="btn-primary" onClick={onCreate}>Crear mi primera canción</button>}
          </div>
        ) : (
          <div className="song-list-stack">
            {filteredSongs.map((song) => (
              <div key={song.id} className="song-row" onClick={() => onOpenSong(song.id)}>
                <div className="song-row-main">
                  <strong>{song.title}</strong>
                  <small>
                    {song.artist || 'Sin artista'} · {(song.tracks || []).length} pistas · {formatTime(song.duration)}
                  </small>
                </div>
                <div className="song-row-badges">
                  <span className="pill key">{song.musicalKey}</span>
                  <span className="pill">{song.bpm} BPM</span>
                  <button
                    className="btn-play-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSong(song.id);
                    }}
                  >
                    Abrir
                  </button>
                  <button
                    className="btn-plus-sm"
                    title="Agregar a lista o crear lista"
                    aria-label={`Agregar ${song.title} a una lista`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAddToSetlist(song);
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
