import { useEffect } from 'react';

export function AddToSetlistModal({
  song,
  setlists,
  onAdd,
  onRemove,
  onCreateNewWithSong,
  onClose,
}) {
  useEffect(() => {
    if (!song) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [song]);

  if (!song) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card compact">
        <header className="modal-header">
          <div>
            <h3>Agregar a una lista</h3>
            <small className="muted">{song.title}</small>
          </div>
          <button className="btn-icon-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </header>

        {setlists.length === 0 ? (
          <p className="modal-text">Todavía no tenés listas armadas. Creá una con esta canción incluida.</p>
        ) : (
          <div className="setlist-pick-list">
            {setlists.map((sl) => {
              const inList = (sl.songIds || []).includes(song.id);
              return (
                <div key={sl.id} className={`setlist-pick-row ${inList ? 'included' : ''}`}>
                  <div className="setlist-pick-info">
                    <strong>{sl.name}</strong>
                    <small>{(sl.songIds || []).length} canciones</small>
                  </div>
                  {inList ? (
                    <button className="btn-ghost sm" onClick={() => onRemove(sl.id, song.id)}>
                      ✓ Quitar
                    </button>
                  ) : (
                    <button className="btn-outline sm" onClick={() => onAdd(sl.id, song.id)}>
                      + Agregar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <footer className="modal-footer modal-footer-split">
          <button className="btn-primary" onClick={() => onCreateNewWithSong(song.id)}>
            + Crear nueva lista
          </button>
          <button className="btn-ghost" onClick={onClose}>Cerrar</button>
        </footer>
      </div>
    </div>
  );
}
