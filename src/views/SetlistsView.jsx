import { useMemo, useState } from 'react';
import { formatTime } from '../utils/textUtils';
import { ConfirmModal } from '../components/ConfirmModal';

export function SetlistsView({ setlists, songs, onCreateSetlist, onEditSetlist, onDeleteSetlist, onPlayFromSetlist }) {
  const [pendingDelete, setPendingDelete] = useState(null);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>Listas de canciones ({setlists.length})</h1>
          <small className="muted">Armá tu repertorio para ensayos o tocar en vivo</small>
        </div>
        <button className="btn-primary" onClick={onCreateSetlist}>+ Armar lista</button>
      </div>

      {setlists.length === 0 ? (
        <div className="panel empty-box">
          <p>Todavía no armaste ninguna lista.</p>
          <button className="btn-primary" onClick={onCreateSetlist}>Crear mi primera lista</button>
        </div>
      ) : (
        <div className="setlist-grid">
          {setlists.map((sl) => {
            const validSongs = (sl.songIds || []).map((id) => songMap.get(id)).filter(Boolean);
            const totalDur = validSongs.reduce((acc, s) => acc + (s.duration || 0), 0);

            return (
              <article key={sl.id} className="panel setlist-card">
                <div className="panel-head-row">
                  <div>
                    <h2>{sl.name}</h2>
                    <small className="muted">
                      {validSongs.length} canciones · {formatTime(totalDur)} total
                      {sl.notes ? ` · ${sl.notes}` : ''}
                    </small>
                  </div>
                  <div className="song-row-actions">
                    {validSongs.length > 0 && (
                      <button className="btn-primary sm" onClick={() => onPlayFromSetlist(sl.id, validSongs[0].id)}>
                        ▶ Iniciar
                      </button>
                    )}
                    <button className="btn-outline sm" onClick={() => onEditSetlist(sl)}>Editar</button>
                    <button className="btn-remove-sm" onClick={() => setPendingDelete(sl)}>✕</button>
                  </div>
                </div>

                {validSongs.length === 0 ? (
                  <p className="muted">Sin canciones asignadas todavía.</p>
                ) : (
                  <ol className="setlist-items">
                    {validSongs.map((s) => (
                      <li key={s.id} onClick={() => onPlayFromSetlist(sl.id, s.id)}>
                        <span>{s.title}</span>
                        <small>{s.musicalKey} · {s.bpm} BPM · {formatTime(s.duration)}</small>
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Eliminar lista"
        message={pendingDelete ? `¿Querés eliminar la lista "${pendingDelete.name}"? Las canciones no se borran.` : ''}
        confirmLabel="Eliminar"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          onDeleteSetlist(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </section>
  );
}
