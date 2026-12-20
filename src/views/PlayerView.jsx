import { useEffect, useMemo, useState } from 'react';
import { MIX_PRESETS, TIME_SIGNATURES, getTransposedKey } from '../constants/studioConstants';
import { formatTime } from '../utils/textUtils';
import { WaveformCanvas } from '../components/WaveformCanvas';
import { TrackStrip } from '../components/TrackStrip';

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
  onLogGesture,
}) {
  const [presetMsg, setPresetMsg] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        engine.togglePlay();
        onLogGesture?.('virtual', 'Tecla Espacio', 'Play / Pausa');
      } else if (e.code === 'ArrowRight') {
        engine.seek(engine.currentTime + 5);
        onLogGesture?.('virtual', 'Flecha derecha', 'Adelantar +5s');
      } else if (e.code === 'ArrowLeft') {
        engine.seek(engine.currentTime - 5);
        onLogGesture?.('virtual', 'Flecha izquierda', 'Retroceder -5s');
      } else if (e.key.toLowerCase() === 'l') {
        engine.setLoopEnabled((v) => !v);
        onLogGesture?.('virtual', 'Tecla L', 'Alternar Loop A-B');
      } else if (e.key.toLowerCase() === 'c') {
        engine.setClickEnabled((v) => !v);
        onLogGesture?.('virtual', 'Tecla C', 'Alternar metrónomo');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, onLogGesture]);

  const anySolo = useMemo(() => engine.tracks.some((t) => t.solo), [engine.tracks]);
  const realKey = getTransposedKey(song?.musicalKey, engine.transpose);

  const halfBarMs = useMemo(() => {
    const [numStr, denStr] = String(engine.timeSignature || '4/4').split('/');
    const bpb = Math.max(1, parseInt(numStr, 10) || 4);
    const den = Math.max(1, parseInt(denStr, 10) || 4);
    const beatSec = (60 / Math.max(30, engine.bpm || 120)) * (4 / den);
    return Math.max(250, Math.round((beatSec * bpb * 1000) / 2));
  }, [engine.bpm, engine.timeSignature]);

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

  return (
    <section className="view-stack">
      <div className="player-header panel">
        <div className="player-title-row">
          <button className="btn-ghost sm" onClick={onBack}>← Volver</button>
          <div className="player-title-info">
            <h1>{song.title}</h1>
            <small>
              {song.artist || 'Sin artista'} · Tono: <strong>{realKey}</strong>
              {engine.transpose !== 0 && ` (orig. ${song.musicalKey})`}
              {song.capo > 0 && ` · Capo ${song.capo}`} · {engine.bpm} BPM · {engine.timeSignature}
            </small>
          </div>
          <div className="song-row-actions">
            <button
              className={`btn-outline sm ${engine.wakeLockActive ? 'active-chip' : ''}`}
              onClick={engine.toggleWakeLock}
            >
              {engine.wakeLockActive ? 'Pantalla fija' : 'Mantener pantalla'}
            </button>
            <button className="btn-outline sm" onClick={onToggleMixerLayout}>
              {mixerLayout === 'horizontal' ? 'Vista consola' : 'Vista filas'}
            </button>
            <button className="btn-outline sm" onClick={() => onEditSong(song.id)}>Editar</button>
          </div>
        </div>

        {activeSetlist && (
          <div className="setlist-bar">
            <span>Lista: <strong>{activeSetlist.name}</strong> ({currentIdx + 1}/{setlistSongs.length})</span>
            <div className="song-row-actions">
              <button className="btn-ghost sm" disabled={!prevSong} onClick={() => onSelectSong(prevSong.id)}>
                ← Anterior
              </button>
              <button className="btn-ghost sm" disabled={!nextSong} onClick={() => onSelectSong(nextSong.id)}>
                Siguiente →
              </button>
            </div>
          </div>
        )}
      </div>

      {engine.loadingSong && <div className="panel">Decodificando pistas locales...</div>}
      {engine.engineError && <div className="panel error-banner">{engine.engineError}</div>}

      <div className="panel transport-panel">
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
            <button className="btn-ghost" onClick={() => engine.seek(0)}>⏮</button>
            <button className={`btn-play-main ${engine.isPlaying ? 'playing' : ''}`} onClick={engine.togglePlay}>
              {engine.isPlaying || engine.isCountingIn ? '⏸ Pausa' : '▶ Play'}
            </button>
            <button className="btn-ghost" onClick={engine.stop}>⏹ Stop</button>
            <button
              className="btn-outline"
              onClick={() => engine.startWithOptionalCountIn(engine.currentTime, true)}
              title="Reproducir con 1 compás de conteo exacto"
            >
              1-2-3-4
            </button>
          </div>

          <div className="vu-meter-box">
            <small>Master Pistas {Math.round(engine.masterVolume * 100)}%</small>
            <div className="vu-track">
              <div className="vu-fill" style={{ width: `${Math.round(engine.vuLevel * 100)}%` }} />
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={engine.masterVolume}
              onDoubleClick={() => engine.setMasterVolume(1)}
              onChange={(e) => engine.setMasterVolume(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="transport-extra-grid">
          <div className="ctrl-card">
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

          <div className="ctrl-card">
            <span>Tono MIDI: <strong>{engine.transpose > 0 ? `+${engine.transpose}` : engine.transpose} st</strong></span>
            <div className="inline-input">
              <button className="btn-ghost sm" onClick={() => engine.setTranspose((v) => Math.max(-12, v - 1))}>-1</button>
              <button className="btn-ghost sm" onClick={() => engine.setTranspose(0)}>0</button>
              <button className="btn-ghost sm" onClick={() => engine.setTranspose((v) => Math.min(12, v + 1))}>+1</button>
            </div>
          </div>

          <div className="ctrl-card">
            <span>Loop A–B ({formatTime(engine.loopA)} – {formatTime(engine.loopB)})</span>
            <div className="inline-input">
              <button className="btn-ghost sm" onClick={() => engine.setLoopA(engine.currentTime)}>A</button>
              <button className="btn-ghost sm" onClick={() => engine.setLoopB(engine.currentTime)}>B</button>
              <button
                className={`btn-outline sm ${engine.loopEnabled ? 'active-chip' : ''}`}
                onClick={() => engine.setLoopEnabled((v) => !v)}
              >
                {engine.loopEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="ctrl-card">
            <span>Auto-conteo al inicio</span>
            <div className="inline-input wrap">
              <button
                className={`btn-outline sm ${engine.countInEnabled ? 'active-chip' : ''}`}
                onClick={() => engine.setCountInEnabled((v) => !v)}
              >
                Conteo {engine.countInEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="panel click-channel">
        <div className="click-channel-head">
          <div className="track-meta">
            <span className="track-badge" style={{ borderColor: '#f59e0b', color: '#f59e0b' }}>CLICK</span>
            <div>
              <strong>Metrónomo ({engine.bpm} BPM · {engine.timeSignature})</strong>
              <span className="independent-badge">Independiente del Master · Sincronizado al tiempo del tema</span>
            </div>
          </div>

          <div className="beat-leds" aria-label={`Pulso actual ${activeBeat} de ${engine.beatsPerBar}`}>
            {Array.from({ length: engine.beatsPerBar }, (_, i) => {
              const num = i + 1;
              const isActive = (engine.isPlaying || engine.isCountingIn) && activeBeat === num;
              return (
                <span
                  key={num}
                  className={`beat-dot ${num === 1 ? 'accent' : ''} ${isActive ? 'lit' : ''}`}
                >
                  {num}
                </span>
              );
            })}
          </div>

          <button
            className={`btn-outline sm ${engine.clickEnabled ? 'active-click' : ''}`}
            onClick={() => engine.setClickEnabled((v) => !v)}
          >
            {engine.clickEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="click-sync-row">
          <div className="inline-input">
            <button className="btn-ghost sm" onClick={() => handleBpmChange(engine.bpm - 1)}>-</button>
            <input
              type="number"
              className="bpm-mini-input"
              min={30}
              max={260}
              value={engine.bpm}
              onChange={(e) => handleBpmChange(e.target.value)}
              aria-label="BPM del metrónomo"
            />
            <button className="btn-ghost sm" onClick={() => handleBpmChange(engine.bpm + 1)}>+</button>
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
            className="btn-outline sm"
            onClick={handleAlignDownbeat}
            title="Convierte el instante actual de la pista en el Tiempo 1 del compás"
          >
            Fijar 1 acá
          </button>
        </div>

        <div className="click-sliders-3">
          <label className="slider-box">
            <span>Vol. Metrónomo {Math.round(engine.clickVolume * 100)}%</span>
            <input
              type="range"
              className="click-range"
              min={0}
              max={1.5}
              step={0.01}
              value={engine.clickVolume}
              onDoubleClick={() => engine.setClickVolume(0.7)}
              onChange={(e) => engine.setClickVolume(Number(e.target.value))}
            />
          </label>

          <label className="slider-box">
            <span>
              Pan {engine.clickPan === 0 ? 'C' : engine.clickPan < 0 ? `L${Math.round(-engine.clickPan * 100)}` : `R${Math.round(engine.clickPan * 100)}`}
            </span>
            <input
              type="range"
              className="click-range"
              min={-1}
              max={1}
              step={0.05}
              value={engine.clickPan}
              onDoubleClick={() => engine.setClickPan(0)}
              onChange={(e) => engine.setClickPan(Number(e.target.value))}
            />
          </label>

          <label className="slider-box">
            <span>
              Alinear {engine.clickOffsetMs > 0 ? `+${engine.clickOffsetMs}` : engine.clickOffsetMs} ms
            </span>
            <input
              type="range"
              className="click-range"
              min={-halfBarMs}
              max={halfBarMs}
              step={5}
              value={Math.max(-halfBarMs, Math.min(halfBarMs, engine.clickOffsetMs))}
              onDoubleClick={() => handleOffsetChange(0)}
              onChange={(e) => handleOffsetChange(Number(e.target.value))}
            />
          </label>
        </div>
      </div>

      <div className="panel preset-strip">
        <span className="muted">Presets rápidos:</span>
        {MIX_PRESETS.map((p) => (
          <button key={p.id} className="btn-outline sm" onClick={() => runPreset(p.id, p.label)}>
            {p.label}
          </button>
        ))}
        {presetMsg && <small className="cyan-text">Aplicado: {presetMsg}</small>}
      </div>

      <div className={`mixer-container ${mixerLayout === 'vertical' ? 'vertical-grid' : 'horizontal-stack'}`}>
        {engine.tracks.map((tr) => (
          <TrackStrip
            key={tr.id}
            track={tr}
            anySolo={anySolo}
            vertical={mixerLayout === 'vertical'}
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
    </section>
  );
}
