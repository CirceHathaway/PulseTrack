import { useEffect } from 'react';

export function BackupResultModal({ notice, onClose }) {
  useEffect(() => {
    if (!notice) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [notice]);

  if (!notice) return null;

  const hasMissing = Array.isArray(notice.missingAudio) && notice.missingAudio.length > 0;
  const isWarning = notice.variant === 'warning' || hasMissing;
  const timeLabel = notice.timestamp
    ? new Date(notice.timestamp).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div
      className="modal-backdrop backup-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-result-title"
    >
      <div className={`modal-card backup-result-card ${isWarning ? 'is-warning' : 'is-success'}`}>
        <div className="backup-result-top">
          <div className={`backup-result-icon ${isWarning ? 'warn' : 'ok'}`} aria-hidden="true">
            {isWarning ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 9v4" />
                <path d="M12 17h.01" />
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            )}
          </div>

          <button
            type="button"
            className="btn-ghost sm icon-btn"
            onClick={onClose}
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>

        <div className="backup-result-body">
          <span className={`pill ${isWarning ? 'warn-pill' : 'audio'}`}>
            {notice.badge || (notice.kind === 'import' ? 'Importación' : 'Exportación')}
            {timeLabel ? ` · ${timeLabel}` : ''}
          </span>
          <h2 id="backup-result-title">{notice.title}</h2>
          {notice.subtitle && <p className="muted">{notice.subtitle}</p>}
        </div>

        {Array.isArray(notice.stats) && notice.stats.length > 0 && (
          <div className="backup-result-stats">
            {notice.stats.map((item) => (
              <div key={item.label} className="backup-stat-box">
                <strong>{item.value}</strong>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        )}

        {hasMissing && (
          <div className="backup-missing-box">
            <strong>Faltaron audios locales:</strong>
            <p>{notice.missingAudio.join(', ')}</p>
          </div>
        )}

        {notice.note && <small className="muted backup-result-note">{notice.note}</small>}

        <div className="modal-actions backup-result-actions">
          <button type="button" className="btn-primary lg" onClick={onClose}>
            {notice.buttonLabel || 'Entendido'}
          </button>
        </div>
      </div>
    </div>
  );
}
