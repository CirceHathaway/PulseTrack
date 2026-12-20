import { useEffect, useMemo, useState } from 'react';
import { formatTime, matchesQuery, sortSongsAlpha } from '../utils/textUtils';

export function SetlistModal({ open, initialSetlist, songs, onSave, onClose }) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setName(initialSetlist?.name || '');
    setNotes(initialSetlist?.notes || '');
    setSelectedIds(initialSetlist?.songIds || []);
    setQuery('');
    return () => { document.body.style.overflow = prev; };
  }, [open, initialSetlist]);

  const sortedSongs = useMemo(() => {
    return sortSongsAlpha(
      songs.filter((s) => matchesQuery(`${s.title} ${s.artist} ${s.musicalKey}`, query))
    );
  }, [songs, query]);

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const totalDur = selectedIds.reduce((acc, id) => acc + (songMap.get(id)?.duration || 0), 0);

  if (!open) return null;

  const isEditing = Boolean(initialSetlist?.id);

  const toggleAdd = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const removeAt = (idx) => {
    setSelectedIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const move = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= selectedIds.length) return;
    const copy = [...selectedIds];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setSelectedIds(copy);
  };

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({
      id: initialSetlist?.id || null,
      name: name.trim(),
      notes: notes.trim(),
      songIds: selectedIds,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card wide">
        <header className="modal-header">
          <div>
            <h3>{isEditing ? 'Editar lista de canciones' : 'Armar lista de canciones'}</h3>
            <small className="muted">
              {selectedIds.length} canciones · {formatTime(totalDur)} total
            </small>
          </div>
          <button className="btn-icon-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </header>

        <div className="modal-body-grid">
          <div className="modal-col">
            <label className="field">
              <span>Nombre de la lista *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Ensayo viernes / Set acústico"
              />
            </label>

            <label className="field">
              <span>Notas (opcional)</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Orden, tono general o recordatorios"
              />
            </label>

            <div className="queue-box">
              <strong>Orden de reproducción</strong>
              {selectedIds.length === 0 ? (
                <p className="muted">Agregá canciones desde la columna derecha.</p>
              ) : (
                <div className="queue-list">
                  {selectedIds.map((id, idx) => {
                    const s = songMap.get(id);
                    if (!s) return null;
                    return (
                      <div key={`${id}-${idx}`} className="queue-row">
                        <span className="queue-num">{idx + 1}</span>
                        <div className="queue-info">
                          <strong>{s.title}</strong>
                          <small>{s.musicalKey} · {s.bpm} BPM · {formatTime(s.duration)}</small>
                        </div>
                        <div className="queue-actions">
                          <button onClick={() => move(idx, -1)} disabled={idx === 0}>↑</button>
                          <button onClick={() => move(idx, 1)} disabled={idx === selectedIds.length - 1}>↓</button>
                          <button className="btn-remove-sm" onClick={() => removeAt(idx)}>✕</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="modal-col">
            <label className="field">
              <span>Buscar canciones (sin tildes ni mayúsculas)</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar..."
              />
            </label>

            <div className="picker-list">
              {sortedSongs.length === 0 ? (
                <p className="muted">No hay canciones que coincidan.</p>
              ) : (
                sortedSongs.map((s) => {
                  const already = selectedIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      className={`picker-item ${already ? 'added' : ''}`}
                      onClick={() => toggleAdd(s.id)}
                      disabled={already}
                    >
                      <div>
                        <strong>{s.title}</strong>
                        <small>{s.musicalKey} · {s.tracks.length} pistas · {formatTime(s.duration)}</small>
                      </div>
                      <span>{already ? 'Agregada' : '+ Agregar'}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <footer className="modal-footer">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={handleSave} disabled={!name.trim()}>
            Guardar lista
          </button>
        </footer>
      </div>
    </div>
  );
}
