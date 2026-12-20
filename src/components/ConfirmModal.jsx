import { useEffect } from 'react';

export function ConfirmModal({ open, title, message, confirmLabel = 'Confirmar', danger = false, onConfirm, onCancel }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card compact">
        <header className="modal-header">
          <h3>{title}</h3>
          <button className="btn-icon-close" onClick={onCancel} aria-label="Cerrar">✕</button>
        </header>
        <p className="modal-text">{message}</p>
        <footer className="modal-footer">
          <button className="btn-ghost" onClick={onCancel}>Cancelar</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
