import { useState } from 'react';

function detectTrackIconKind(track) {
  const name = String(track?.name || '').toLowerCase();

  if (
    track?.isPercussion ||
    /drum|bater[ií]a|perc|snare|kick|bombo|caja|tom|hi[- ]?hat|cymbal|plato|shaker|tamb|caj[oó]n/i.test(name)
  ) {
    return 'drums';
  }
  if (/click|metr[oó]nom|gu[ií]a|guide|cue/i.test(name)) {
    return 'click';
  }
  if (
    track?.isVocal ||
    /\b(voz|voces|vocal|vocals|coro|coros|voice|voices|cantante|canto|choir|bgv|bgvs|voc)\b|vocal|coro/i.test(name)
  ) {
    return 'vocals';
  }
  if (/bass|bajo|sub/i.test(name)) {
    return 'bass';
  }
  if (/guitar|guitarra|gtr|\beg\b|\bag\b|\bac[uú]stica\b|\bel[eé]ctrica\b|ukulele|charango|cuatro/i.test(name)) {
    return 'guitar';
  }
  if (/piano|key|teclad|organ|[oó]rgan|synth|sinte|pad|rhodes|clav|\bep\b/i.test(name)) {
    return 'keys';
  }
  return 'default';
}

function TrackInstrumentIcon({ kind }) {
  switch (kind) {
    case 'vocals':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="9" y="2" width="6" height="11" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0" />
          <path d="M12 17v5M8 22h8" />
        </svg>
      );
    case 'drums':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <ellipse cx="12" cy="9" rx="8" ry="3" />
          <path d="M4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9" />
          <path d="M7.5 11.5l1.2 6.5M16.5 11.5l-1.2 6.5M12 12v7" />
          <path d="M6 4l5 4M18 4l-5 4" />
        </svg>
      );
    case 'bass':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="3" width="16" height="18" rx="2.5" />
          <circle cx="12" cy="14" r="4" />
          <circle cx="12" cy="7.2" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'guitar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <g transform="rotate(-45 12 12)">
            <path d="M12.5 10.2C11.4 9.2 9.4 9.4 8.6 10.4 7.3 8.2 3.2 8.4 3.2 12s4.1 3.8 5.4 1.6c.8 1 2.8 1.2 3.9.2Z" />
            <circle cx="8.2" cy="12" r="1.2" fill="currentColor" stroke="none" />
            <path d="M12.5 12H20" />
            <path d="M20 10.5v3" />
          </g>
        </svg>
      );
    case 'keys':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2.5" y="5" width="19" height="14" rx="2" />
          <path d="M7.25 13v6M12 13v6M16.75 13v6" />
          <rect x="6" y="5" width="2.5" height="8" rx="0.5" fill="currentColor" stroke="none" />
          <rect x="10.75" y="5" width="2.5" height="8" rx="0.5" fill="currentColor" stroke="none" />
          <rect x="15.5" y="5" width="2.5" height="8" rx="0.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'click':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 20h12L14.5 4h-5L6 20Z" />
          <path d="M12 16l6-8" />
          <circle cx="16.5" cy="10" r="1.3" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );
  }
}

function SpeakerIcon({ muted }) {
  if (muted) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
        <path d="m22 9-6 6" />
        <path d="m16 9 6 6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.8 5.5a9.5 9.5 0 0 1 0 13" />
    </svg>
  );
}

function ResetArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function VolumeSliderRow({
  value,
  defaultValue = 0.9,
  max = 1.5,
  step = 0.01,
  muted = false,
  ariaLabel = 'Volumen',
  onChange,
}) {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : defaultValue;
  const fillPct = (safeValue / Math.max(0.01, max)) * 100;
  const displayPct = Math.round(safeValue * 100);
  const defaultPct = Math.round(defaultValue * 100);
  const isModified = Math.abs(safeValue - defaultValue) >= 0.005;
  const showMuted = muted || safeValue <= 0.001;
  const unityPct = max > 1 ? (1 / max) * 100 : null;

  return (
    <div className={`mixer-control-row is-vol ${showMuted ? 'is-muted' : ''}`}>
      <span className="mixer-vol-icon" aria-hidden="true">
        <SpeakerIcon muted={showMuted} />
      </span>

      <div className="studio-range-wrap">
        <div className="studio-range-track is-vol" aria-hidden="true">
          <div className="studio-range-fill" style={{ width: `${fillPct}%` }} />
          {unityPct !== null && (
            <span className="studio-range-tick is-unity" style={{ left: `${unityPct}%` }} />
          )}
        </div>
        <input
          type="range"
          className="studio-range-input"
          min={0}
          max={max}
          step={step}
          value={safeValue}
          aria-label={ariaLabel}
          onDoubleClick={() => onChange(defaultValue)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>

      <span className="mixer-val-readout">{displayPct}%</span>

      <button
        type="button"
        className={`mixer-reset-btn ${isModified ? 'is-modified' : ''}`}
        onClick={() => onChange(defaultValue)}
        title={`Restablecer volumen a ${defaultPct}%`}
        aria-label={`Restablecer ${ariaLabel.toLowerCase()} a ${defaultPct}%`}
      >
        <ResetArrowIcon />
      </button>
    </div>
  );
}

export function PanSliderRow({
  value = 0,
  defaultValue = 0,
  step = 0.05,
  ariaLabel = 'Paneo',
  onChange,
}) {
  const raw = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  const safeValue = Math.abs(raw) < 0.005 ? 0 : raw;
  const ratio = (safeValue + 1) / 2;
  const fillLeft = safeValue < 0 ? ratio * 100 : 50;
  const fillWidth = Math.abs(ratio - 0.5) * 100;
  const isModified = Math.abs(safeValue - defaultValue) >= 0.005;

  const panLabel = safeValue === 0
    ? 'C'
    : safeValue < 0
      ? `L${Math.round(-safeValue * 100)}`
      : `R${Math.round(safeValue * 100)}`;

  return (
    <div className="mixer-control-row is-pan" title={`Paneo: ${panLabel}`}>
      <span className={`mixer-row-tag ${safeValue !== 0 ? 'is-active' : ''}`}>
        {safeValue === 0 ? 'PAN' : panLabel}
      </span>

      <span className={`mixer-pan-end ${safeValue < 0 ? 'is-active' : ''}`} aria-hidden="true">
        L
      </span>

      <div className="studio-range-wrap">
        <div className="studio-range-track is-bipolar" aria-hidden="true">
          <span className="studio-range-tick is-center" style={{ left: '50%' }} />
          {fillWidth > 0 && (
            <div
              className="studio-range-fill"
              style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
            />
          )}
        </div>
        <input
          type="range"
          className="studio-range-input"
          min={-1}
          max={1}
          step={step}
          value={safeValue}
          aria-label={ariaLabel}
          onDoubleClick={() => onChange(defaultValue)}
          onChange={(e) => {
            const next = Number(e.target.value);
            onChange(Math.abs(next) < 0.005 ? 0 : next);
          }}
        />
      </div>

      <span className={`mixer-pan-end ${safeValue > 0 ? 'is-active' : ''}`} aria-hidden="true">
        R
      </span>

      <button
        type="button"
        className={`mixer-reset-btn is-center-label ${isModified ? 'is-modified' : ''}`}
        onClick={() => onChange(defaultValue)}
        title="Centrar paneo (C)"
        aria-label={`Centrar ${ariaLabel.toLowerCase()}`}
      >
        C
      </button>
    </div>
  );
}

export function OffsetSliderRow({
  label = 'SYNC',
  value = 0,
  defaultValue = 0,
  min = -250,
  max = 250,
  step = 5,
  ariaLabel = 'Sincronización',
  onChange,
}) {
  const raw = Number.isFinite(value) ? value : 0;
  const clamped = Math.max(min, Math.min(max, raw));
  const span = Math.max(1, max - min);
  const ratio = (clamped - min) / span;
  const centerRatio = (0 - min) / span;
  const fillLeft = Math.min(ratio, centerRatio) * 100;
  const fillWidth = Math.abs(ratio - centerRatio) * 100;
  const isModified = raw !== defaultValue;
  const displayText = `${raw > 0 ? `+${raw}` : raw} ms`;

  return (
    <div className="mixer-control-row is-offset">
      <span className={`mixer-row-tag ${isModified ? 'is-active' : ''}`}>{label}</span>

      <div className="studio-range-wrap">
        <div className="studio-range-track is-bipolar" aria-hidden="true">
          <span
            className="studio-range-tick is-center"
            style={{ left: `${centerRatio * 100}%` }}
          />
          {fillWidth > 0 && (
            <div
              className="studio-range-fill"
              style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
            />
          )}
        </div>
        <input
          type="range"
          className="studio-range-input"
          min={min}
          max={max}
          step={step}
          value={clamped}
          aria-label={ariaLabel}
          onDoubleClick={() => onChange(defaultValue)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>

      <span className="mixer-val-readout is-ms">{displayText}</span>

      <button
        type="button"
        className={`mixer-reset-btn ${isModified ? 'is-modified' : ''}`}
        onClick={() => onChange(defaultValue)}
        title={`Restablecer a ${defaultValue} ms`}
        aria-label={`Restablecer ${ariaLabel.toLowerCase()} a ${defaultValue} ms`}
      >
        <ResetArrowIcon />
      </button>
    </div>
  );
}

/* Canal individual: Mute, Solo, Volumen, Pan L/R y Offset (contraíble) */
export function TrackStrip({
  track,
  anySolo,
  vertical = false,
  collapsed: controlledCollapsed,
  onToggleCollapse,
  onUpdate,
}) {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isControlled = typeof controlledCollapsed === 'boolean';
  const collapsed = isControlled ? controlledCollapsed : localCollapsed;

  const handleToggleCollapse = () => {
    if (onToggleCollapse) onToggleCollapse(track.id);
    if (!isControlled) setLocalCollapsed((prev) => !prev);
  };

  const handleExpand = () => {
    if (collapsed) handleToggleCollapse();
  };

  const isSilenced = anySolo ? !track.solo || track.muted : track.muted;
  const iconKind = detectTrackIconKind(track);
  const badge = track.type === 'audio'
    ? (track.ext || 'AUDIO').toUpperCase()
    : track.isPercussion ? 'MIDI DRUM' : 'MIDI';

  // Mismos valores iniciales que al crear pistas en CreatorView (cambiá a 1 si preferís 100%)
  const defaultVolume = track.type === 'midi' ? 0.85 : 0.9;
  const volumeValue = Number.isFinite(track.volume) ? track.volume : defaultVolume;
  const panValue = Number.isFinite(track.pan) ? track.pan : 0;
  const offsetValue = Number.isFinite(track.offsetMs) ? track.offsetMs : 0;

  return (
    <article
      className={`track-strip ${vertical ? 'vertical' : 'horizontal'} ${isSilenced ? 'silenced' : ''} ${collapsed ? 'is-collapsed' : ''}`}
    >
      <div className="track-strip-head">
        <div className="track-meta">
          <span
            className="track-instrument-icon"
            style={{ borderColor: track.color, color: track.color }}
            title={track.missing ? `${track.name} (audio local no disponible)` : track.name}
            aria-hidden="true"
          >
            <TrackInstrumentIcon kind={iconKind} />
          </span>

          {!collapsed && (
            <span className="track-badge" style={{ borderColor: track.color, color: track.color }}>
              {badge}
            </span>
          )}

          {collapsed ? (
            <button
              type="button"
              className="track-name-collapsed"
              onClick={handleExpand}
              title={`${track.name} — tocá para expandir`}
            >
              {track.name}
            </button>
          ) : (
            <input
              className="track-name-input"
              value={track.name}
              onChange={(e) => onUpdate(track.id, { name: e.target.value })}
              aria-label="Nombre de pista"
            />
          )}
        </div>

        <div className="track-ms-group">
          <button
            type="button"
            className={`btn-ms mute ${track.muted ? 'on' : ''}`}
            onClick={() => onUpdate(track.id, { muted: !track.muted })}
            title="Mutear"
          >
            M
          </button>
          <button
            type="button"
            className={`btn-ms solo ${track.solo ? 'on' : ''}`}
            onClick={() => onUpdate(track.id, { solo: !track.solo })}
            title="Solo"
          >
            S
          </button>
          <button
            type="button"
            className="track-collapse-btn"
            onClick={handleToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? `Expandir ${track.name}` : `Contraer ${track.name}`}
            title={collapsed ? 'Expandir controles de pista' : 'Contraer controles de pista'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>

      {!collapsed && track.missing && (
        <small className="track-warning">Audio local no disponible en este navegador.</small>
      )}

      {!collapsed && (
        <div className="track-controls-grid">
          <VolumeSliderRow
            value={volumeValue}
            defaultValue={defaultVolume}
            max={1.5}
            step={0.01}
            muted={Boolean(track.muted)}
            ariaLabel={`Volumen de ${track.name}`}
            onChange={(val) => onUpdate(track.id, { volume: val })}
          />

          <PanSliderRow
            value={panValue}
            defaultValue={0}
            step={0.05}
            ariaLabel={`Paneo de ${track.name}`}
            onChange={(val) => onUpdate(track.id, { pan: val })}
          />

          <OffsetSliderRow
            label="SYNC"
            value={offsetValue}
            defaultValue={0}
            min={-250}
            max={250}
            step={5}
            ariaLabel={`Sincronización de ${track.name}`}
            onChange={(val) => onUpdate(track.id, { offsetMs: val })}
          />
        </div>
      )}
    </article>
  );
}
