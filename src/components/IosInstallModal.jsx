import { useEffect } from 'react';

export function IosInstallModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
      <div className="modal-card">
        <div className="panel-head-row">
          <h2 id="ios-install-title">Instalar en iPhone / iPad</h2>
          <button className="btn-ghost sm" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        <ol className="ios-steps">
          <li>Abrí esta app en <strong>Safari</strong>.</li>
          <li>Tocá el botón <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba).</li>
          <li>Elegí <strong>Agregar a pantalla de inicio</strong>.</li>
          <li>Tocá <strong>Agregar</strong> para crear el ícono de PulseTrack.</li>
        </ol>

        <small className="muted">
          Nota: en iPhone, la app instalada usa su propio almacenamiento aislado. Después de abrirla desde el
          ícono, iniciá sesión e importá tu respaldo <code>.zip</code> ahí adentro.
        </small>

        <div className="modal-actions">
          <button className="btn-primary" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
