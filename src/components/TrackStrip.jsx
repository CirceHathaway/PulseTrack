/* Canal individual: Mute, Solo, Volumen, Pan L/R y Offset*/
export function TrackStrip({ track, anySolo, vertical = false, onUpdate }) {
  const isSilenced = anySolo ? !track.solo || track.muted : track.muted;
  const badge = track.type === 'audio'
    ? (track.ext || 'AUDIO').toUpperCase()
    : track.isPercussion ? 'MIDI DRUM' : 'MIDI';

  const panLabel = track.pan === 0
    ? 'C'
    : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`;

  return (
    <article className={`track-strip ${vertical ? 'vertical' : 'horizontal'} ${isSilenced ? 'silenced' : ''}`}>
      <div className="track-strip-head">
        <div className="track-meta">
          <span className="track-badge" style={{ borderColor: track.color, color: track.color }}>
            {badge}
          </span>
          <input
            className="track-name-input"
            value={track.name}
            onChange={(e) => onUpdate(track.id, { name: e.target.value })}
            aria-label="Nombre de pista"
          />
        </div>

        <div className="track-ms-group">
          <button
            className={`btn-ms mute ${track.muted ? 'on' : ''}`}
            onClick={() => onUpdate(track.id, { muted: !track.muted })}
            title="Mutear"
          >
            M
          </button>
          <button
            className={`btn-ms solo ${track.solo ? 'on' : ''}`}
            onClick={() => onUpdate(track.id, { solo: !track.solo })}
            title="Solo"
          >
            S
          </button>
        </div>
      </div>

      {track.missing && (
        <small className="track-warning">Audio local no disponible en este navegador.</small>
      )}

      <div className="track-controls-grid">
        <label className="slider-box">
          <span>Vol {Math.round((track.volume ?? 0.9) * 100)}%</span>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={track.volume ?? 0.9}
            onChange={(e) => onUpdate(track.id, { volume: Number(e.target.value) })}
          />
        </label>

        <label className="slider-box">
          <span>Pan {panLabel}</span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={track.pan ?? 0}
            onDoubleClick={() => onUpdate(track.id, { pan: 0 })}
            onChange={(e) => onUpdate(track.id, { pan: Number(e.target.value) })}
          />
        </label>

        <label className="slider-box">
          <span>Sync {track.offsetMs > 0 ? `+${track.offsetMs}` : track.offsetMs || 0} ms</span>
          <input
            type="range"
            min={-250}
            max={250}
            step={5}
            value={track.offsetMs || 0}
            onDoubleClick={() => onUpdate(track.id, { offsetMs: 0 })}
            onChange={(e) => onUpdate(track.id, { offsetMs: Number(e.target.value) })}
          />
        </label>
      </div>
    </article>
  );
}
