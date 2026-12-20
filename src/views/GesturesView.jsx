import { useMemo, useState } from 'react';

export function GesturesView({ logs, createPadHandlers, onClear, onExport }) {
  const [filter, setFilter] = useState('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((l) => l.origin === filter);
  }, [logs, filter]);

  const physicalCount = logs.filter((l) => l.origin === 'fisico').length;
  const virtualCount = logs.filter((l) => l.origin === 'virtual').length;
  const padHandlers = useMemo(() => createPadHandlers('Pad de prueba'), [createPadHandlers]);

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>Registro de gestos</h1>
          <small className="muted">Auditoría de gestos físicos del celular y gestos virtuales en pantalla</small>
        </div>
        <div className="song-row-actions">
          <button className="btn-outline sm" onClick={() => onExport('json')} disabled={!logs.length}>Exportar JSON</button>
          <button className="btn-outline sm" onClick={() => onExport('csv')} disabled={!logs.length}>Exportar CSV</button>
          <button className="btn-ghost sm" onClick={onClear} disabled={!logs.length}>Limpiar</button>
        </div>
      </div>

      <div className="stats-row">
        <div className="stat-card"><strong>{logs.length}</strong><span>Total</span></div>
        <div className="stat-card"><strong>{physicalCount}</strong><span>Físicos / Sistema</span></div>
        <div className="stat-card"><strong>{virtualCount}</strong><span>Virtuales / Táctiles</span></div>
      </div>

      <div className="panel gesture-pad" {...padHandlers}>
        <strong>Pad de prueba de gestos</strong>
        <p>Probá deslizar (arriba/abajo/izquierda/derecha), hacer doble toque o mantener presionado acá.</p>
      </div>

      <div className="panel">
        <div className="filter-row">
          <button className={`btn-outline sm ${filter === 'all' ? 'active-chip' : ''}`} onClick={() => setFilter('all')}>
            Todos ({logs.length})
          </button>
          <button className={`btn-outline sm ${filter === 'fisico' ? 'active-chip' : ''}`} onClick={() => setFilter('fisico')}>
            Físicos ({physicalCount})
          </button>
          <button className={`btn-outline sm ${filter === 'virtual' ? 'active-chip' : ''}`} onClick={() => setFilter('virtual')}>
            Virtuales ({virtualCount})
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-box"><p>Todavía no hay gestos registrados en esta categoría.</p></div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Origen</th>
                  <th>Gesto</th>
                  <th>Vista</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id}>
                    <td>{new Date(l.ts).toLocaleTimeString('es-AR')}</td>
                    <td>
                      <span className={`pill ${l.origin === 'fisico' ? 'audio' : 'midi'}`}>
                        {l.origin === 'fisico' ? 'FÍSICO' : 'VIRTUAL'}
                      </span>
                    </td>
                    <td>{l.type}</td>
                    <td>{l.view}</td>
                    <td>{l.detail || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
