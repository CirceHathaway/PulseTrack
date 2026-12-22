import { useEffect, useMemo, useState } from 'react';
import { MIX_PRESETS, TIME_SIGNATURES, getTransposedKey } from '../constants/studioConstants';
import { formatTime } from '../utils/textUtils';
import { WaveformCanvas } from '../components/WaveformCanvas';
import {
  OffsetSliderRow,
  PanSliderRow,
  TrackStrip,
  VolumeSliderRow,
} from '../components/TrackStrip';

export function PlayerView({
  song,
  activeSetlist,
  setlistSongs,
  engine,
  mixerLayout,
  onToggleMixerLayout,
  onBack,
  onEditSong,
  onUpdateSongMeta,
  onSelectSong,
}) {
  const [presetMsg, setPresetMsg] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [extrasExpanded, setExtrasExpanded] = useState(false);
  const [presetsExpanded, setPresetsExpanded] = useState(false);
  const [clickExpanded, setClickExpanded] = useState(false);
  const [collapsedTracks, setCollapsedTracks] = useState({});

  // Al cambiar de canción se resetea el estado contraído de las pistas
  useEffect(() => {
    setCollapsedTracks({});
  }, [song?.id]);

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        engine.togglePlay();
      } else if (e.code === 'ArrowRight') {
        engine.seek(engine.currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        engine.seek(engine.currentTime - 5);
      } else if (e.key.toLowerCase() === 'l') {
        engine.setLoopEnabled((v) => !v);
      } else if (e.key.toLowerCase() === 'c') {
        engine.setClickEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine]);

  // Bloquea el scroll de fondo mientras el modal de configuraciones está abierto
  useEffect(() => {
    if (!settingsOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [settingsOpen]);

  const anySolo = useMemo(() => engine.tracks.some((t) => t.solo), [engine.tracks]);
  const realKey = getTransposedKey(song?.musicalKey, engine.transpose);

  const collapsedCount = useMemo(
    () => engine.tracks.reduce((acc, t) => acc + (collapsedTracks[t.id] ? 1 : 0), 0),
    [engine.tracks, collapsedTracks]
  );

  const allTracksCollapsed = engine.tracks.length > 0 && collapsedCount === engine.tracks.length;

  const toggleTrackCollapse = (trackId) => {
    setCollapsedTracks((prev) => ({ ...prev, [trackId]: !prev[trackId] }));
  };

  const handleToggleAllTracks = () => {
    if (allTracksCollapsed) {
      setCollapsedTracks({});
    } else {
      const next = {};
      engine.tracks.forEach((t) => {
        next[t.id] = true;
      });
      setCollapsedTracks(next);
    }
  };

  const halfBarMs = useMemo(() => {
    const [numStr, denStr] = String(engine.timeSignature || '4/4').split('/');
    const bpb = Math.max(1, parseInt(numStr, 10) || 4);
    const den = Math.max(1, parseInt(denStr, 10) || 4);
    const beatSec = (60 / Math.max(30, engine.bpm || 120)) * (4 / den);
    return Math.max(250, Math.round((beatSec * bpb * 1000) / 2));
  }, [engine.bpm, engine.timeSignature]);

  const sortedSections = useMemo(() => {
    return (song?.sections || [])
      .map((s) => {
        const rawTime = Number(s?.time ?? s?.timeSec ?? s?.start ?? 0);
        return {
          ...s,
          time: Number.isFinite(rawTime) ? Math.max(0, rawTime) : 0,
          label: s?.label ?? s?.name ?? s?.title ?? 'Sección',
        };
      })
      .sort((a, b) => a.time - b.time);
  }, [song?.sections]);

  const activeSectionIdx = useMemo(() => {
    if (!sortedSections.length) return -1;
    let idx = -1;
    for (let i = 0; i < sortedSections.length; i++) {
      if (sortedSections[i].time <= engine.currentTime + 0.15) idx = i;
      else break;
    }
    return idx;
  }, [sortedSections, engine.currentTime]);

  const prevSection = activeSectionIdx > 0 ? sortedSections[activeSectionIdx - 1] : null;
  const currentSection = activeSectionIdx >= 0 ? sortedSections[activeSectionIdx] : null;
  const nextSection = sortedSections[activeSectionIdx + 1] || null;

  const currentIdx = setlistSongs?.findIndex((s) => s.id === song?.id) ?? -1;
  const prevSong = currentIdx > 0 ? setlistSongs[currentIdx - 1] : null;
  const nextSong = currentIdx >= 0 && currentIdx < (setlistSongs?.length || 0) - 1
    ? setlistSongs[currentIdx + 1] : null;

  if (!song) {
    return (
      <section className="panel empty-box">
        <p>Seleccioná una canción para abrir el reproductor.</p>
        <button className="btn-primary" onClick={onBack}>Volver</button>
      </section>
    );
  }

  const runPreset = (id, label) => {
    engine.applyMixPreset(id);
    setPresetMsg(label);
    setTimeout(() => setPresetMsg(''), 1800);
  };

  const handleBpmChange = (val) => {
    const nextBpm = engine.setBpm(val);
    onUpdateSongMeta?.(song.id, { bpm: nextBpm });
  };

  const handleSigChange = (nextSig) => {
    engine.setTimeSignature(nextSig);
    onUpdateSongMeta?.(song.id, { timeSignature: nextSig });
  };

  const handleOffsetChange = (val) => {
    const nextOff = engine.setClickOffsetMs(val);
    onUpdateSongMeta?.(song.id, { clickOffsetMs: nextOff });
  };

  const handleAlignDownbeat = () => {
    const nextOff = engine.alignDownbeatToNow();
    onUpdateSongMeta?.(song.id, { clickOffsetMs: nextOff });
  };

  const activeBeat = engine.isCountingIn ? engine.countInBeat : engine.currentBeat;
  const isTransportActive = engine.isPlaying || engine.isCountingIn;

  const renderBeatLeds = (extraClass = '') => (
    <span
      className={`beat-leds ${extraClass}`.trim()}
      aria-label={`Pulso actual ${activeBeat} de ${engine.beatsPerBar}`}
    >
      {Array.from({ length: engine.beatsPerBar }, (_, i) => {
        const num = i + 1;
        const isActive = isTransportActive && activeBeat === num;
        return (
          <span
            key={num}
            className={`beat-dot ${num === 1 ? 'accent' : ''} ${isActive ? 'lit' : ''}`}
          >
            {num}
          </span>
        );
      })}
    </span>
  );

  const extraControlsMarkup = (
    <>
      <div className="ctrl-card ctrl-speed">
        <span>Velocidad: <strong>{engine.playbackRate.toFixed(2)}x</strong></span>
        <input
          type="range"
          min={0.5}
          max={1.5}
          step={0.05}
          value={engine.playbackRate}
          onChange={(e) => engine.changeRate(Number(e.target.value))}
        />
      </div>

      <div className="ctrl-card ctrl-pitch">
        <span>Tono MIDI: <strong>{engine.transpose > 0 ? `+${engine.transpose}` : engine.transpose} st</strong></span>
        <div className="inline-input">
          <button type="button" className="btn-ghost sm" onClick={() => engine.setTranspose((v) => Math.max(-12, v - 1))}>-1</button>
          <button type="button" className="btn-ghost sm" onClick={() => engine.setTranspose(0)}>0</button>
          <button type="button" className="btn-ghost sm" onClick={() => engine.setTranspose((v) => Math.min(12, v + 1))}>+1</button>
        </div>
      </div>

      <div className="ctrl-card ctrl-loop">
        <span>Loop A–B ({formatTime(engine.loopA)} – {formatTime(engine.loopB)})</span>
        <div className="inline-input">
          <button type="button" className="btn-ghost sm" onClick={() => engine.setLoopA(engine.currentTime)}>A</button>
          <button type="button" className="btn-ghost sm" onClick={() => engine.setLoopB(engine.currentTime)}>B</button>
          <button
            type="button"
            className={`btn-outline sm ${engine.loopEnabled ? 'active-chip' : ''}`}
            onClick={() => engine.setLoopEnabled((v) => !v)}
          >
            {engine.loopEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div className="ctrl-card ctrl-countin">
        <span>Auto-conteo al inicio</span>
        <div className="inline-input wrap">
          <button
            type="button"
            className={`btn-outline sm ${engine.countInEnabled ? 'active-chip' : ''}`}
            onClick={() => engine.setCountInEnabled((v) => !v)}
          >
            Conteo {engine.countInEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </>
  );

  return (
    <section className="view-stack">
      <div className="player-header panel">
        <div className="player-header-actions">
          <button type="button" className="btn-ghost sm" onClick={onBack}>← Volver</button>
          <div className="song-row-actions">
            <button
              type="button"
              className={`btn-outline sm ${engine.wakeLockActive ? 'active-chip' : ''}`}
              onClick={engine.toggleWakeLock}
            >
              {engine.wakeLockActive ? 'Pantalla fija' : 'Mantener pantalla'}
            </button>
            <button type="button" className="btn-outline sm" onClick={onToggleMixerLayout}>
              {mixerLayout === 'horizontal' ? 'Consola' : 'Filas'}
            </button>
            <button type="button" className="btn-outline sm" onClick={() => onEditSong(song.id)}>Editar</button>
            <button
              type="button"
              className="btn-outline sm mobile-settings-btn"
              aria-label="Configuraciones"
              title="Configuraciones"
              onClick={() => setSettingsOpen(true)}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>

        <div className="player-title-info">
          <h1>{song.title}</h1>
          <small>
            {song.artist || 'Sin artista'} · Tono: <strong>{realKey}</strong>
            {engine.transpose !== 0 && ` (orig. ${song.musicalKey})`}
            {song.capo > 0 && ` · Capo ${song.capo}`} · {engine.bpm} BPM · {engine.timeSignature}
          </small>
        </div>

        {activeSetlist && (
          <div className="setlist-bar">
            <span>Lista: <strong>{activeSetlist.name}</strong> ({currentIdx + 1}/{setlistSongs.length})</span>
            <div className="song-row-actions">
              <button type="button" className="btn-ghost sm" disabled={!prevSong} onClick={() => onSelectSong(prevSong.id)}>
                ← Anterior
              </button>
              <button type="button" className="btn-ghost sm" disabled={!nextSong} onClick={() => onSelectSong(nextSong.id)}>
                Siguiente →
              </button>
            </div>
          </div>
        )}
      </div>

      {engine.loadingSong && <div className="panel">Decodificando pistas locales...</div>}
      {engine.engineError && <div className="panel error-banner">{engine.engineError}</div>}

      <div className="panel transport-panel">
        {sortedSections.length > 0 && (
          <div className="mobile-section-tracker">
            {prevSection && (
              <button
                type="button"
                className="tracker-pill is-prev"
                onClick={() => engine.seek(prevSection.time)}
              >
                ‹ {prevSection.label}
              </button>
            )}
            <button
              type="button"
              className="tracker-pill is-current"
              onClick={() => engine.seek(currentSection ? currentSection.time : 0)}
            >
              {currentSection ? currentSection.label : 'Inicio'}
            </button>
            {nextSection && (
              <button
                type="button"
                className="tracker-pill is-next"
                onClick={() => engine.seek(nextSection.time)}
              >
                {nextSection.label} ›
              </button>
            )}
            <span className="tracker-count">
              {Math.max(0, activeSectionIdx + 1)}/{sortedSections.length}
            </span>
          </div>
        )}

        <WaveformCanvas
          peaks={engine.waveformPeaks}
          duration={engine.duration}
          currentTime={engine.currentTime}
          loopEnabled={engine.loopEnabled}
          loopA={engine.loopA}
          loopB={engine.loopB}
          sections={song.sections || []}
          onSeek={engine.seek}
        />

        {engine.isCountingIn && (
          <div className="countin-overlay">Conteo: {engine.countInBeat}</div>
        )}

        <div className="transport-main-row">
          <div className="transport-btns">
            <button type="button" className="btn-ghost" onClick={() => engine.seek(0)} aria-label="Ir al inicio">
              <span className="icon-desktop-only">⏮</span>
              <span className="icon-mobile-only">
                <svg className="transport-svg-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="4.5" y="5" width="2.6" height="14" rx="1.2" />
                  <path d="M19 5.5v13L8.8 12z" />
                </svg>
              </span>
            </button>

            <button type="button" className={`btn-play-main ${engine.isPlaying ? 'playing' : ''}`} onClick={engine.togglePlay}>
              <span className="icon-desktop-only">
                {isTransportActive ? '⏸ Pausa' : '▶ Play'}
              </span>
              <span className="icon-mobile-only">
                {isTransportActive ? (
                  <svg className="transport-svg-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="4.5" width="4.2" height="15" rx="1.4" />
                    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" />
                  </svg>
                ) : (
                  <svg className="transport-svg-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 4.6v14.8L19.2 12z" />
                  </svg>
                )}
                <span>{isTransportActive ? 'Pausa' : 'Play'}</span>
              </span>
            </button>

            <button type="button" className="btn-ghost" onClick={engine.stop} aria-label="Detener">
              <span className="icon-desktop-only">⏹</span>
              <span className="icon-mobile-only">
                <svg className="transport-svg-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="5.5" y="5.5" width="13" height="13" rx="2.4" />
                </svg>
              </span>
            </button>

            <button
              type="button"
              className="btn-outline"
              onClick={() => engine.startWithOptionalCountIn(engine.currentTime, true)}
              title="Reproducir con 1 compás de conteo exacto"
            >
              1-2-3-4
            </button>
          </div>

          <div className="vu-meter-box">
            <small>Master Pistas</small>
            <div className="vu-track">
              <div className="vu-fill" style={{ width: `${Math.round(engine.vuLevel * 100)}%` }} />
            </div>
            <VolumeSliderRow
              value={engine.masterVolume}
              defaultValue={1}
              max={1.5}
              step={0.01}
              ariaLabel="Volumen Master de pistas"
              onChange={(val) => engine.setMasterVolume(val)}
            />
          </div>
        </div>

        <div className={`transport-extras-collapsible hide-on-mobile ${extrasExpanded ? '' : 'is-collapsed'}`}>
          <div className="transport-extras-head">
            <button
              type="button"
              className="collapse-head-trigger"
              aria-expanded={extrasExpanded}
              onClick={() => setExtrasExpanded((v) => !v)}
            >
              <span className="extras-title-label">Ajustes de reproducción</span>
              <span className="extras-summary-pills">
                <span className="extras-pill is-speed">{engine.playbackRate.toFixed(2)}x</span>
                <span className={`extras-pill is-pitch ${engine.transpose !== 0 ? 'is-on' : ''}`}>
                  {engine.transpose > 0 ? `+${engine.transpose}` : engine.transpose} st
                </span>
                <span className={`extras-pill is-loop ${engine.loopEnabled ? 'is-on' : ''}`}>
                  Loop {engine.loopEnabled ? 'ON' : 'OFF'}
                </span>
                <span className={`extras-pill is-countin ${engine.countInEnabled ? 'is-on' : ''}`}>
                  Conteo {engine.countInEnabled ? 'ON' : 'OFF'}
                </span>
              </span>
            </button>

            <button
              type="button"
              className="section-collapse-btn is-cyan"
              aria-expanded={extrasExpanded}
              aria-label={extrasExpanded ? 'Contraer ajustes de reproducción' : 'Expandir ajustes de reproducción'}
              onClick={() => setExtrasExpanded((v) => !v)}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>

          <div className="transport-extras-body">
            <div className="transport-extra-grid">
              {extraControlsMarkup}
            </div>
          </div>
        </div>
      </div>

      <div className={`panel preset-strip ${presetsExpanded ? '' : 'is-collapsed'}`}>
        <div className="preset-strip-head">
          <button
            type="button"
            className="collapse-head-trigger preset-head-trigger"
            aria-expanded={presetsExpanded}
            onClick={() => setPresetsExpanded((v) => !v)}
          >
            <span className="track-badge preset-badge">MIX</span>
            <strong>Presets</strong>
            {presetMsg && <small className="preset-applied-pill">Aplicado: {presetMsg}</small>}
          </button>

          <button
            type="button"
            className="section-collapse-btn is-violet"
            aria-expanded={presetsExpanded}
            aria-label={presetsExpanded ? 'Contraer presets' : 'Expandir presets'}
            onClick={() => setPresetsExpanded((v) => !v)}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>

        <div className="preset-strip-body">
          {MIX_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn-outline sm"
              onClick={() => runPreset(p.id, p.label)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`panel click-channel ${clickExpanded ? '' : 'is-collapsed'}`}>
        <div className="click-channel-head">
          <button
            type="button"
            className="collapse-head-trigger click-meta-trigger"
            aria-expanded={clickExpanded}
            onClick={() => setClickExpanded((v) => !v)}
          >
            <span className="track-badge" style={{ borderColor: '#f59e0b', color: '#f59e0b' }}>CLICK</span>
            <span className="click-meta-text">
              <strong>Metrónomo ({engine.bpm} BPM · {engine.timeSignature})</strong>
              <span className="independent-badge">Independiente del Master · Sincronizado al tiempo del tema</span>
              {renderBeatLeds('collapsed-beat-leds')}
            </span>
          </button>

          <div className="click-head-right">
            <button
              type="button"
              className={`btn-outline sm ${engine.clickEnabled ? 'active-click' : ''}`}
              onClick={() => engine.setClickEnabled((v) => !v)}
            >
              {engine.clickEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              className="click-collapse-btn"
              aria-expanded={clickExpanded}
              aria-label={clickExpanded ? 'Contraer metrónomo' : 'Expandir metrónomo'}
              onClick={() => setClickExpanded((v) => !v)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>
        </div>

        <div className="click-collapsible-body">
          {renderBeatLeds()}

          <div className="click-sync-row">
            <div className="inline-input">
              <button type="button" className="btn-ghost sm" onClick={() => handleBpmChange(engine.bpm - 1)}>-</button>
              <input
                type="number"
                className="bpm-mini-input"
                min={30}
                max={260}
                value={engine.bpm}
                onChange={(e) => handleBpmChange(e.target.value)}
                aria-label="BPM del metrónomo"
              />
              <button type="button" className="btn-ghost sm" onClick={() => handleBpmChange(engine.bpm + 1)}>+</button>
            </div>

            <select
              className="sig-mini-select"
              value={engine.timeSignature}
              onChange={(e) => handleSigChange(e.target.value)}
              aria-label="Compás"
            >
              {TIME_SIGNATURES.map((ts) => <option key={ts} value={ts}>{ts}</option>)}
            </select>

            <button
              type="button"
              className="btn-outline sm align-btn"
              onClick={handleAlignDownbeat}
              title="Convierte el instante actual de la pista en el Tiempo 1 del compás"
            >
              Fijar 1 acá
            </button>
          </div>

          <div className="click-sliders-3">
            <VolumeSliderRow
              value={engine.clickVolume}
              defaultValue={0.7}
              max={1.5}
              step={0.01}
              ariaLabel="Volumen del metrónomo"
              onChange={(val) => engine.setClickVolume(val)}
            />

            <PanSliderRow
              value={engine.clickPan}
              defaultValue={0}
              step={0.05}
              ariaLabel="Paneo del metrónomo"
              onChange={(val) => engine.setClickPan(val)}
            />

            <OffsetSliderRow
              label="ALIN."
              value={engine.clickOffsetMs}
              defaultValue={0}
              min={-halfBarMs}
              max={halfBarMs}
              step={5}
              ariaLabel="Alineación del metrónomo"
              onChange={handleOffsetChange}
            />
          </div>
        </div>
      </div>

      {engine.tracks.length > 0 && (
        <div className="mixer-toolbar">
          <div className="mixer-toolbar-info">
            <strong>Pistas ({engine.tracks.length})</strong>
            {collapsedCount > 0 && !allTracksCollapsed && (
              <span className="muted">{collapsedCount} contraídas</span>
            )}
          </div>

          <button
            type="button"
            className="mixer-collapse-all-btn"
            onClick={handleToggleAllTracks}
            aria-label={allTracksCollapsed ? 'Expandir todas las pistas' : 'Contraer todas las pistas'}
            title={allTracksCollapsed ? 'Expandir todas las pistas' : 'Contraer todas las pistas'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {allTracksCollapsed ? (
                <>
                  <path d="m7 9 5-5 5 5" />
                  <path d="m7 15 5 5 5-5" />
                </>
              ) : (
                <>
                  <path d="m7 4 5 5 5-5" />
                  <path d="m7 20 5-5 5 5" />
                </>
              )}
            </svg>
            <span>{allTracksCollapsed ? 'Expandir todas' : 'Contraer todas'}</span>
          </button>
        </div>
      )}

      <div className={`mixer-container ${mixerLayout === 'vertical' ? 'vertical-grid' : 'horizontal-stack'}`}>
        {engine.tracks.map((tr) => (
          <TrackStrip
            key={tr.id}
            track={tr}
            anySolo={anySolo}
            vertical={mixerLayout === 'vertical'}
            collapsed={Boolean(collapsedTracks[tr.id])}
            onToggleCollapse={toggleTrackCollapse}
            onUpdate={engine.updateTrack}
          />
        ))}
      </div>

      {song.notes && (
        <div className="panel notes-card">
          <h3>Notas y acordes</h3>
          <p>{song.notes}</p>
        </div>
      )}

      {settingsOpen && (
        <div className="modal-backdrop">
          <div className="modal-card compact" role="dialog" aria-modal="true" aria-label="Configuraciones">
            <div className="modal-header">
              <h3>Configuraciones</h3>
              <button
                type="button"
                className="btn-icon-close"
                aria-label="Cerrar configuraciones"
                onClick={() => setSettingsOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="settings-modal-grid">
              {extraControlsMarkup}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-primary sm"
                onClick={() => setSettingsOpen(false)}
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
