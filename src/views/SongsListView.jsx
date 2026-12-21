import { useMemo, useState } from 'react';
import { MUSICAL_KEYS } from '../constants/studioConstants';
import { formatTime, getInitialLetter, matchesQuery, sortSongsAlpha } from '../utils/textUtils';
import { ConfirmModal } from '../components/ConfirmModal';

export function SongsListView({
  songs,
  offlineStatusMap,
  cloudUser,
  isOnline,
  onOpenSong,
  onEditSong,
  onDeleteSong,
  onQuickAddToSetlist,
  onGoToSync,
  onExportSongZip,
  onCreate,
}) {
  const [query, setQuery] = useState('');
  const [sortDir, setSortDir] = useState('asc');
  const [formatFilter, setFormatFilter] = useState('all');
  const [keyFilter, setKeyFilter] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);

  const filtered = useMemo(() => {
    const list = songs.filter((s) => {
      if (!matchesQuery(`${s.title} ${s.artist} ${s.musicalKey} ${(s.tags || []).join(' ')}`, query)) {
        return false;
      }
      if (keyFilter && s.musicalKey !== keyFilter) return false;
      if (formatFilter === 'audio') return s.tracks.some((t) => t.type === 'audio');
      if (formatFilter === 'midi') return s.tracks.some((t) => t.type === 'midi');
      if (formatFilter === 'pending') return !offlineStatusMap?.[s.id]?.isFullyOffline;
      return true;
    });
    return sortSongsAlpha(list, sortDir);
  }, [songs, query, keyFilter, formatFilter, sortDir, offlineStatusMap]);

  const letters = useMemo(() => {
    const set = new Set(filtered.map((s) => getInitialLetter(s.title)));
    return Array.from(set).sort();
  }, [filtered]);

  const jumpToLetter = (letter) => {
    const el = document.querySelector(`[data-song-letter="${letter}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const seenLetters = new Set();

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>Canciones ({filtered.length})</h1>
          <small className="muted">Ordenadas alfabéticamente, una debajo de la otra</small>
        </div>
        <button className="btn-primary" onClick={onCreate}>+ Crear</button>
      </div>

      <div className="panel toolbar-grid">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar canción (sin importar mayúscula, minúscula o tilde)..."
        />

        <div className="filter-row">
          <select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)}>
            <option value="all">Todos los formatos</option>
            <option value="audio">Con audio (MP3/WAV/OGG)</option>
            <option value="midi">Con MIDI (.mid)</option>
            <option value="pending">Faltan archivos locales (.zip)</option>
          </select>

          <select value={keyFilter} onChange={(e) => setKeyFilter(e.target.value)}>
            <option value="">Todas las tonalidades</option>
            {MUSICAL_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>

          <button className="btn-outline" onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
            {sortDir === 'asc' ? 'A → Z' : 'Z → A'}
          </button>
        </div>

        {letters.length > 1 && (
          <div className="letter-jump">
            {letters.map((l) => (
              <button key={l} className="letter-pill" onClick={() => jumpToLetter(l)}>{l}</button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="panel empty-box">
          <p>{songs.length ? 'Ninguna canción coincide con los filtros.' : 'Todavía no cargaste canciones.'}</p>
        </div>
      ) : (
        <div className="song-list-stack">
          {filtered.map((song) => {
            const letter = getInitialLetter(song.title);
            const isAnchor = !seenLetters.has(letter);
            seenLetters.add(letter);
            const hasMidi = song.tracks.some((t) => t.type === 'midi');
            const hasAudio = song.tracks.some((t) => t.type === 'audio');
            const status = offlineStatusMap?.[song.id];
            const isOfflineReady = status ? status.isFullyOffline : true;

            return (
              <article
                key={song.id}
                className="song-row detailed"
                data-song-letter={isAnchor ? letter : undefined}
              >
                <div className="song-row-main" onClick={() => onOpenSong(song.id)}>
                  <div className="song-title-line">
                    <strong>{song.title}</strong>
                    {hasAudio && <span className="pill audio">AUDIO</span>}
                    {hasMidi && <span className="pill midi">MIDI</span>}
                    <span className={`pill ${isOfflineReady ? 'ok-pill' : 'warn-pill'}`}>
                      {isOfflineReady ? 'Offline ✓' : 'Falta .zip'}
                    </span>
                    {song.driveFileId
                      ? <span className="pill">☁ Drive</span>
                      : song.syncedAt && <span className="pill">☁ Datos</span>}
                  </div>
                  <small>
                    {song.artist || 'Sin artista'} · {song.musicalKey}
                    {song.capo > 0 ? ` (Capo ${song.capo})` : ''} · {song.bpm} BPM · {song.timeSignature} ·{' '}
                    {song.tracks.length} pistas · {formatTime(song.duration)}
                  </small>
                </div>

                <div className="song-row-actions">
                  <button className="btn-primary sm" onClick={() => onOpenSong(song.id)}>▶ Abrir</button>
                  <button
                    className="btn-plus-sm"
                    title="Agregar a lista o crear lista"
                    aria-label={`Agregar ${song.title} a una lista`}
                    onClick={() => onQuickAddToSetlist(song)}
                  >
                    +
                  </button>
                  {!isOfflineReady && (
                    <button
                      className="btn-outline sm"
                      onClick={onGoToSync}
                      title="Importar el archivo .zip con los audios y notas MIDI"
                    >
                      ↑ .zip
                    </button>
                  )}
                  <button
                    className="btn-ghost sm"
                    onClick={() => onExportSongZip(song)}
                    title="Exportar esta canción en .zip"
                  >
                    .zip
                  </button>
                  <button className="btn-outline sm" onClick={() => onEditSong(song.id)}>Editar</button>
                  <button className="btn-remove-sm" onClick={() => setPendingDelete(song)} title="Eliminar">✕</button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Eliminar canción"
        message={
          pendingDelete
            ? `¿Seguro que querés eliminar "${pendingDelete.title}"? ${
                cloudUser
                  ? 'Con el modo espejo también se quitará de la nube, de las listas y del otro dispositivo al sincronizar (el .zip va a la papelera de Drive por 30 días).'
                  : 'Se borrará de este dispositivo.'
              }`
            : ''
        }
        confirmLabel="Eliminar"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          onDeleteSong(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </section>
  );
}
