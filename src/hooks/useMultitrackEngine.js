import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS } from '../constants/studioConstants';
import { getAudioBlob, loadJSON, saveJSON } from '../utils/storage';

const WAVE_BARS = 180;

function midiToFreq(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function getGridParams(bpmVal, timeSigVal, offsetMsVal = 0) {
  const [numStr, denStr] = String(timeSigVal || '4/4').split('/');
  const beatsPerBar = Math.max(1, parseInt(numStr, 10) || 4);
  const den = Math.max(1, parseInt(denStr, 10) || 4);
  const safeBpm = Math.max(30, Math.min(260, Number(bpmVal) || 120));
  const beatSec = (60 / safeBpm) * (4 / den);
  const barSec = beatSec * beatsPerBar;
  const offsetSec = (Number(offsetMsVal) || 0) / 1000;
  return { beatsPerBar, den, beatSec, barSec, offsetSec };
}

function getBeatInBar(songTime, bpmVal, timeSigVal, offsetMsVal = 0) {
  const { beatsPerBar, beatSec, offsetSec } = getGridParams(bpmVal, timeSigVal, offsetMsVal);
  const rawIdx = Math.floor((songTime - offsetSec) / beatSec + 1e-6);
  return (((rawIdx % beatsPerBar) + beatsPerBar) % beatsPerBar) + 1;
}

function buildCompositePeaks(audioBuffers, midiTracks, duration) {
  const peaks = new Array(WAVE_BARS).fill(0.06);
  if (!duration || duration <= 0) return peaks;

  audioBuffers.forEach(({ buffer, offsetSec = 0 }) => {
    const ch0 = buffer.getChannelData(0);
    const totalSamples = ch0.length;
    for (let i = 0; i < WAVE_BARS; i++) {
      const t0 = (i / WAVE_BARS) * duration - offsetSec;
      const t1 = ((i + 1) / WAVE_BARS) * duration - offsetSec;
      if (t1 < 0 || t0 > buffer.duration) continue;
      const s0 = Math.max(0, Math.floor((t0 / buffer.duration) * totalSamples));
      const s1 = Math.min(totalSamples, Math.floor((t1 / buffer.duration) * totalSamples));
      const step = Math.max(1, Math.floor((s1 - s0) / 36));
      let maxVal = 0;
      for (let s = s0; s < s1; s += step) {
        const v = Math.abs(ch0[s]);
        if (v > maxVal) maxVal = v;
      }
      peaks[i] = Math.max(peaks[i], maxVal);
    }
  });

  midiTracks.forEach((tr) => {
    const off = (tr.offsetMs || 0) / 1000;
    (tr.notes || []).forEach((n) => {
      const idx = Math.floor(((n.time + off) / duration) * WAVE_BARS);
      if (idx >= 0 && idx < WAVE_BARS) {
        peaks[idx] = Math.max(peaks[idx], Math.min(0.95, 0.25 + (n.velocity || 0.7) * 0.65));
      }
    });
  });

  const maxPeak = Math.max(...peaks, 0.2);
  return peaks.map((p) => Math.min(1, p / maxPeak));
}

export function useMultitrackEngine({ onPositionPersist } = {}) {
  const savedClick = loadJSON(STORAGE_KEYS.CLICK, null);

  const [tracks, setTracks] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [countInBeat, setCountInBeat] = useState(0);
  const [currentBeat, setCurrentBeat] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [waveformPeaks, setWaveformPeaks] = useState([]);
  const [loadingSong, setLoadingSong] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [vuLevel, setVuLevel] = useState(0);

  const [masterVolume, setMasterVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [transpose, setTranspose] = useState(0);

  const [bpm, setBpmState] = useState(120);
  const [timeSignature, setTimeSignatureState] = useState('4/4');
  const [clickOffsetMs, setClickOffsetMsState] = useState(0);
  const [clickEnabled, setClickEnabledState] = useState(false);
  const [clickVolume, setClickVolume] = useState(
    typeof savedClick?.volume === 'number' ? savedClick.volume : 0.7
  );
  const [clickPan, setClickPan] = useState(
    typeof savedClick?.pan === 'number' ? savedClick.pan : 0
  );
  const [countInEnabled, setCountInEnabled] = useState(false);

  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopA, setLoopA] = useState(0);
  const [loopB, setLoopB] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const ctxRef = useRef(null);
  const masterGainRef = useRef(null);
  const analyserRef = useRef(null);
  const clickGainRef = useRef(null);
  const countInGainRef = useRef(null);
  const clickPannerRef = useRef(null);
  const nodesRef = useRef(new Map());
  const buffersRef = useRef(new Map());
  const activeSourcesRef = useRef(new Set());
  const noiseRef = useRef(null);
  const wakeLockRef = useRef(null);

  const tracksRef = useRef([]);
  const isPlayingRef = useRef(false);
  const offsetRef = useRef(0);
  const startTimeRef = useRef(0);
  const lastSchedRef = useRef(0);
  const nextClickBeatRef = useRef(0);
  const gridKeyRef = useRef('120|4/4|0');
  const lastBeatShownRef = useRef(1);
  const rateRef = useRef(1);
  const transposeRef = useRef(0);
  const bpmRef = useRef(120);
  const timeSigRef = useRef('4/4');
  const clickOffRef = useRef(0);
  const clickOnRef = useRef(false);
  const clickVolRef = useRef(clickVolume);
  const clickPanRef = useRef(clickPan);
  const masterVolRef = useRef(1);
  const loopOnRef = useRef(false);
  const loopARef = useRef(0);
  const loopBRef = useRef(0);
  const schedTimerRef = useRef(null);
  const rafRef = useRef(null);
  const countTimersRef = useRef([]);
  const lastPersistRef = useRef(0);
  const durationRef = useRef(0);

  const beatsPerBar = Math.max(1, parseInt(String(timeSignature || '4/4').split('/')[0], 10) || 4);

  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { transposeRef.current = transpose; }, [transpose]);
  useEffect(() => { loopOnRef.current = loopEnabled; }, [loopEnabled]);
  useEffect(() => { loopARef.current = loopA; }, [loopA]);
  useEffect(() => { loopBRef.current = loopB; }, [loopB]);
  useEffect(() => { durationRef.current = duration; }, [duration]);

  const getLogicalTime = useCallback(() => {
    const ctx = ctxRef.current;
    if (!isPlayingRef.current || !ctx || ctx.state === 'closed') return offsetRef.current;
    return offsetRef.current + Math.max(0, ctx.currentTime - startTimeRef.current) * rateRef.current;
  }, []);

  const syncBeatIndicator = useCallback((songTime) => {
    const beat = getBeatInBar(songTime, bpmRef.current, timeSigRef.current, clickOffRef.current);
    if (beat !== lastBeatShownRef.current) {
      lastBeatShownRef.current = beat;
      setCurrentBeat(beat);
    }
  }, []);

  const resyncClickCursor = useCallback((songTime) => {
    const { beatSec, offsetSec } = getGridParams(bpmRef.current, timeSigRef.current, clickOffRef.current);
    nextClickBeatRef.current = Math.ceil((songTime - offsetSec) / beatSec - 1e-6);
    gridKeyRef.current = `${bpmRef.current}|${timeSigRef.current}|${clickOffRef.current}`;
    syncBeatIndicator(songTime);
  }, [syncBeatIndicator]);

  const setClickEnabled = useCallback((valueOrUpdater) => {
    const next = typeof valueOrUpdater === 'function'
      ? Boolean(valueOrUpdater(clickOnRef.current))
      : Boolean(valueOrUpdater);
    clickOnRef.current = next;
    if (ctxRef.current && ctxRef.current.state !== 'closed' && clickGainRef.current) {
      clickGainRef.current.gain.setTargetAtTime(
        next ? clickVolRef.current : 0,
        ctxRef.current.currentTime,
        0.005
      );
    }
    setClickEnabledState(next);
  }, []);

  const setBpm = useCallback((valueOrUpdater) => {
    const raw = typeof valueOrUpdater === 'function' ? valueOrUpdater(bpmRef.current) : valueOrUpdater;
    const safe = Math.max(30, Math.min(260, Math.round(Number(raw) || 120)));
    bpmRef.current = safe;
    setBpmState(safe);
    resyncClickCursor(getLogicalTime());
    return safe;
  }, [getLogicalTime, resyncClickCursor]);

  const setTimeSignature = useCallback((nextSig) => {
    const sig = nextSig || '4/4';
    timeSigRef.current = sig;
    setTimeSignatureState(sig);
    resyncClickCursor(getLogicalTime());
  }, [getLogicalTime, resyncClickCursor]);

  const setClickOffsetMs = useCallback((valueOrUpdater) => {
    const raw = typeof valueOrUpdater === 'function' ? valueOrUpdater(clickOffRef.current) : valueOrUpdater;
    const safe = Math.round(Number(raw) || 0);
    clickOffRef.current = safe;
    setClickOffsetMsState(safe);
    resyncClickCursor(getLogicalTime());
    return safe;
  }, [getLogicalTime, resyncClickCursor]);

  const alignDownbeatToNow = useCallback(() => {
    const pos = getLogicalTime();
    const { barSec } = getGridParams(bpmRef.current, timeSigRef.current, 0);
    let rem = pos % barSec;
    if (rem > barSec / 2) rem -= barSec;
    const nextMs = Math.round(rem * 1000);
    clickOffRef.current = nextMs;
    setClickOffsetMsState(nextMs);
    resyncClickCursor(pos);
    return nextMs;
  }, [getLogicalTime, resyncClickCursor]);

  const getCtx = useCallback(() => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();

      // Bus Master solo para pistas de audio y MIDI
      const master = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      master.gain.value = masterVolRef.current;
      master.connect(analyser);
      analyser.connect(ctx.destination);

      // Bus independiente para metrónomo y conteo (no pasa por masterGain)
      const cGain = ctx.createGain();
      const cInGain = ctx.createGain();
      const cPan = ctx.createStereoPanner();
      cGain.gain.value = clickOnRef.current ? clickVolRef.current : 0;
      cInGain.gain.value = clickVolRef.current;
      cPan.pan.value = clickPanRef.current;
      cGain.connect(cPan);
      cInGain.connect(cPan);
      cPan.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.2);
      const nb = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = nb.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      ctxRef.current = ctx;
      masterGainRef.current = master;
      analyserRef.current = analyser;
      clickGainRef.current = cGain;
      countInGainRef.current = cInGain;
      clickPannerRef.current = cPan;
      noiseRef.current = nb;
      nodesRef.current.clear();
    }
    if (ctxRef.current.state === 'suspended') {
      ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }, []);

  const ensureTrackNodes = useCallback((trackId) => {
    const ctx = getCtx();
    let entry = nodesRef.current.get(trackId);
    if (!entry) {
      const gainNode = ctx.createGain();
      const pannerNode = ctx.createStereoPanner();
      gainNode.connect(pannerNode);
      pannerNode.connect(masterGainRef.current);
      entry = { gainNode, pannerNode };
      nodesRef.current.set(trackId, entry);
    }
    return entry;
  }, [getCtx]);

  const applyMix = useCallback((list = tracksRef.current) => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const hasSolo = list.some((t) => t.solo);
    list.forEach((t) => {
      const entry = ensureTrackNodes(t.id);
      const audible = hasSolo ? t.solo && !t.muted : !t.muted;
      entry.gainNode.gain.setTargetAtTime(audible ? t.volume : 0, now, 0.015);
      entry.pannerNode.pan.setTargetAtTime(t.pan || 0, now, 0.015);
    });
  }, [ensureTrackNodes]);

  useEffect(() => {
    masterVolRef.current = masterVolume;
    if (masterGainRef.current && ctxRef.current && ctxRef.current.state !== 'closed') {
      masterGainRef.current.gain.setTargetAtTime(masterVolume, ctxRef.current.currentTime, 0.015);
    }
  }, [masterVolume]);

  useEffect(() => {
    clickVolRef.current = clickVolume;
    clickPanRef.current = clickPan;
    if (ctxRef.current && ctxRef.current.state !== 'closed' && clickGainRef.current && clickPannerRef.current) {
      const now = ctxRef.current.currentTime;
      clickGainRef.current.gain.setTargetAtTime(clickOnRef.current ? clickVolume : 0, now, 0.01);
      clickPannerRef.current.pan.setTargetAtTime(clickPan, now, 0.01);
      if (countInGainRef.current) {
        countInGainRef.current.gain.setTargetAtTime(clickVolume, now, 0.01);
      }
    }
    saveJSON(STORAGE_KEYS.CLICK, { volume: clickVolume, pan: clickPan });
  }, [clickVolume, clickPan]);

  useEffect(() => {
    if (ctxRef.current && ctxRef.current.state !== 'closed') applyMix(tracks);
  }, [tracks, applyMix]);

  const clearCountIn = useCallback(() => {
    countTimersRef.current.forEach(clearTimeout);
    countTimersRef.current = [];
    setIsCountingIn(false);
    setCountInBeat(0);
  }, []);

  const stopSources = useCallback(() => {
    clearCountIn();
    if (schedTimerRef.current) {
      clearInterval(schedTimerRef.current);
      schedTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Nodo ya finalizado
      }
    });
    activeSourcesRef.current.clear();
  }, [clearCountIn]);

  const scheduleClickHit = useCallback((ctx, when, accent, forceDirect = false) => {
    const t = Math.max(ctx.currentTime, when);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1200 : 780, t);
    env.gain.setValueAtTime(accent ? 0.55 : 0.34, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(env);
    env.connect(forceDirect ? countInGainRef.current : clickGainRef.current);
    osc.start(t);
    osc.stop(t + 0.065);
    activeSourcesRef.current.add(osc);
    osc.onended = () => activeSourcesRef.current.delete(osc);
  }, []);

  const scheduleMidiNote = useCallback((ctx, entry, isPerc, note, when, durSec) => {
    const safeWhen = Math.max(ctx.currentTime, when);
    const vel = Math.max(0.05, Math.min(1, note.velocity ?? 0.7));

    if (isPerc) {
      if (note.midi === 35 || note.midi === 36) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, safeWhen);
        osc.frequency.exponentialRampToValueAtTime(42, safeWhen + 0.12);
        env.gain.setValueAtTime(0.45 * vel, safeWhen);
        env.gain.exponentialRampToValueAtTime(0.001, safeWhen + 0.16);
        osc.connect(env);
        env.connect(entry.gainNode);
        osc.start(safeWhen);
        osc.stop(safeWhen + 0.17);
        activeSourcesRef.current.add(osc);
        osc.onended = () => activeSourcesRef.current.delete(osc);
      } else if (noiseRef.current) {
        const src = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const env = ctx.createGain();
        src.buffer = noiseRef.current;
        filter.type = note.midi >= 42 ? 'highpass' : 'bandpass';
        filter.frequency.value = note.midi >= 42 ? 6500 : 1800;
        const len = note.midi === 42 || note.midi === 44 ? 0.055 : 0.13;
        env.gain.setValueAtTime(0.22 * vel, safeWhen);
        env.gain.exponentialRampToValueAtTime(0.001, safeWhen + len);
        src.connect(filter);
        filter.connect(env);
        env.connect(entry.gainNode);
        src.start(safeWhen);
        src.stop(safeWhen + len + 0.01);
        activeSourcesRef.current.add(src);
        src.onended = () => activeSourcesRef.current.delete(src);
      }
      return;
    }

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const midiNote = note.midi + transposeRef.current;
    osc.type = midiNote < 48 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midiNote), safeWhen);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(midiNote < 48 ? 900 : 2500, safeWhen);

    const endAt = safeWhen + Math.max(0.05, durSec);
    const peak = 0.16 * vel;
    env.gain.setValueAtTime(0.0001, safeWhen);
    env.gain.linearRampToValueAtTime(peak, safeWhen + 0.012);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.65), Math.min(endAt, safeWhen + 0.08));
    env.gain.exponentialRampToValueAtTime(0.0001, endAt + 0.04);

    osc.connect(filter);
    filter.connect(env);
    env.connect(entry.gainNode);
    osc.start(safeWhen);
    osc.stop(endAt + 0.05);
    activeSourcesRef.current.add(osc);
    osc.onended = () => activeSourcesRef.current.delete(osc);
  }, []);

  const stop = useCallback(() => {
    stopSources();
    isPlayingRef.current = false;
    offsetRef.current = 0;
    lastSchedRef.current = 0;
    resyncClickCursor(0);
    setIsPlaying(false);
    setCurrentTime(0);
    setVuLevel(0);
    onPositionPersist?.(0);
  }, [onPositionPersist, resyncClickCursor, stopSources]);

  const pause = useCallback(() => {
    const pos = getLogicalTime();
    stopSources();
    isPlayingRef.current = false;
    offsetRef.current = pos;
    syncBeatIndicator(pos);
    setIsPlaying(false);
    setCurrentTime(pos);
    setVuLevel(0);
    onPositionPersist?.(pos);
  }, [getLogicalTime, onPositionPersist, stopSources, syncBeatIndicator]);

  const playFrom = useCallback((fromSec, countInBeats = 0) => {
    const list = tracksRef.current;
    if (!list.length && !clickOnRef.current) return;

    const ctx = getCtx();
    stopSources();
    applyMix(list);

    const maxDur = durationRef.current || 1;
    const clampedFrom = Math.max(0, Math.min(fromSec, maxDur));
    const { beatsPerBar: bpb, beatSec, offsetSec } = getGridParams(
      bpmRef.current,
      timeSigRef.current,
      clickOffRef.current
    );

    // Conteo y pistas comparten el mismo reloj de hardware AudioContext.currentTime
    const countInDur = countInBeats > 0 ? (countInBeats * beatSec) / rateRef.current : 0;
    const leadStart = ctx.currentTime + 0.05;
    const startAt = leadStart + countInDur;

    offsetRef.current = clampedFrom;
    startTimeRef.current = startAt;
    lastSchedRef.current = clampedFrom;
    nextClickBeatRef.current = Math.ceil((clampedFrom - offsetSec) / beatSec - 1e-6);
    gridKeyRef.current = `${bpmRef.current}|${timeSigRef.current}|${clickOffRef.current}`;
    syncBeatIndicator(clampedFrom);
    isPlayingRef.current = true;
    setIsPlaying(true);

    if (countInBeats > 0) {
      setIsCountingIn(true);
      setCountInBeat(1);
      for (let i = 0; i < countInBeats; i++) {
        const hitWhen = leadStart + (i * beatSec) / rateRef.current;
        scheduleClickHit(ctx, hitWhen, i === 0, true);
        if (i > 0) {
          countTimersRef.current.push(
            setTimeout(() => setCountInBeat(i + 1), Math.max(0, (hitWhen - ctx.currentTime) * 1000))
          );
        }
      }
      countTimersRef.current.push(
        setTimeout(() => clearCountIn(), Math.max(0, (startAt - ctx.currentTime) * 1000))
      );
    }

    list.forEach((track) => {
      if (track.type !== 'audio') return;
      const buf = buffersRef.current.get(track.id);
      if (!buf) return;
      const offSec = (track.offsetMs || 0) / 1000;
      const bufStart = clampedFrom - offSec;
      if (bufStart >= buf.duration) return;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rateRef.current;
      const entry = ensureTrackNodes(track.id);
      src.connect(entry.gainNode);

      if (bufStart >= 0) src.start(startAt, bufStart);
      else src.start(startAt + (-bufStart) / rateRef.current, 0);

      activeSourcesRef.current.add(src);
      src.onended = () => activeSourcesRef.current.delete(src);
    });

    const meterData = new Uint8Array(analyserRef.current?.frequencyBinCount || 64);

    const lookahead = () => {
      if (!isPlayingRef.current) return;
      const nowSong = Math.max(offsetRef.current, getLogicalTime());
      const windowEnd = nowSong + 0.14 * rateRef.current;
      const prev = lastSchedRef.current;

      // 1) Programación MIDI
      tracksRef.current.forEach((track) => {
        if (track.type !== 'midi' || !track.notes?.length) return;
        const entry = ensureTrackNodes(track.id);
        const offSec = (track.offsetMs || 0) / 1000;
        for (let i = 0; i < track.notes.length; i++) {
          const n = track.notes[i];
          const shifted = n.time + offSec;
          if (shifted < prev) continue;
          if (shifted >= windowEnd) break;
          const when = startTimeRef.current + (shifted - offsetRef.current) / rateRef.current;
          if (when < ctx.currentTime - 0.01) continue;
          scheduleMidiNote(ctx, entry, track.isPercussion, n, when, n.duration / rateRef.current);
        }
      });
      lastSchedRef.current = windowEnd;

      // 2) Programación continua del metrónomo sobre la grilla exacta del tema
      // (Siempre corre hacia clickGainRef; al activar ON suena en el pulso exacto sin saltos)
      const currentKey = `${bpmRef.current}|${timeSigRef.current}|${clickOffRef.current}`;
      const grid = getGridParams(bpmRef.current, timeSigRef.current, clickOffRef.current);
      if (currentKey !== gridKeyRef.current) {
        nextClickBeatRef.current = Math.ceil((nowSong - grid.offsetSec) / grid.beatSec - 1e-6);
        gridKeyRef.current = currentKey;
      }

      let guard = 0;
      while (guard < 64) {
        guard++;
        const beatIdx = nextClickBeatRef.current;
        const beatTime = grid.offsetSec + beatIdx * grid.beatSec;
        if (beatTime >= windowEnd) break;
        if (beatTime >= 0 && beatTime <= maxDur) {
          const when = startTimeRef.current + (beatTime - offsetRef.current) / rateRef.current;
          if (when >= ctx.currentTime - 0.015) {
            const isDownbeat = (((beatIdx % (grid.beatsPerBar || bpb)) + grid.beatsPerBar) % grid.beatsPerBar) === 0;
            scheduleClickHit(ctx, when, isDownbeat);
          }
        }
        nextClickBeatRef.current = beatIdx + 1;
      }
    };

    lookahead();
    schedTimerRef.current = setInterval(lookahead, 25);

    const tick = () => {
      if (!isPlayingRef.current) return;
      const pos = getLogicalTime();

      if (loopOnRef.current && loopBRef.current > loopARef.current + 0.3 && pos >= loopBRef.current) {
        playFrom(loopARef.current, 0);
        return;
      }

      if (maxDur > 0 && pos >= maxDur) {
        stop();
        return;
      }

      setCurrentTime(pos);
      syncBeatIndicator(pos);

      if (analyserRef.current) {
        analyserRef.current.getByteTimeDomainData(meterData);
        let sum = 0;
        for (let i = 0; i < meterData.length; i++) {
          const v = (meterData[i] - 128) / 128;
          sum += v * v;
        }
        setVuLevel(Math.min(1, Math.sqrt(sum / meterData.length) * 3.1));
      }

      if (performance.now() - lastPersistRef.current > 2000) {
        lastPersistRef.current = performance.now();
        onPositionPersist?.(pos);
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [
    applyMix,
    clearCountIn,
    ensureTrackNodes,
    getCtx,
    getLogicalTime,
    onPositionPersist,
    scheduleClickHit,
    scheduleMidiNote,
    stop,
    stopSources,
    syncBeatIndicator,
  ]);

  const startWithOptionalCountIn = useCallback((fromSec = offsetRef.current, forceCountIn = false) => {
    const shouldCount = forceCountIn || (countInEnabled && fromSec < 0.2);
    const { beatsPerBar: bpb } = getGridParams(bpmRef.current, timeSigRef.current, clickOffRef.current);
    playFrom(fromSec, shouldCount ? bpb : 0);
  }, [countInEnabled, playFrom]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current || countTimersRef.current.length) pause();
    else startWithOptionalCountIn(offsetRef.current);
  }, [pause, startWithOptionalCountIn]);

  const seek = useCallback((sec) => {
    const clamped = Math.max(0, Math.min(sec, durationRef.current || 0));
    if (isPlayingRef.current) {
      playFrom(clamped, 0);
    } else {
      offsetRef.current = clamped;
      setCurrentTime(clamped);
      resyncClickCursor(clamped);
      onPositionPersist?.(clamped);
    }
  }, [onPositionPersist, playFrom, resyncClickCursor]);

  const changeRate = useCallback((newRate) => {
    const safe = Math.max(0.5, Math.min(1.5, newRate));
    rateRef.current = safe;
    setPlaybackRate(safe);
    if (isPlayingRef.current) playFrom(getLogicalTime(), 0);
  }, [getLogicalTime, playFrom]);

  const updateTrack = useCallback((id, patch) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const applyMixPreset = useCallback((presetId) => {
    if (presetId === 'balanced') {
      setTracks((prev) => prev.map((t) => ({ ...t, muted: false, solo: false, pan: 0, volume: 0.9 })));
      setClickEnabled(false);
    } else if (presetId === 'clickLeft') {
      setTracks((prev) => prev.map((t) => ({ ...t, muted: false, solo: false, pan: 0.85 })));
      setClickEnabled(true);
      setClickPan(-1);
    } else if (presetId === 'noVocals') {
      setTracks((prev) =>
        prev.map((t) => {
          const vocalLike = Boolean(t.isVocal || /voz|vocal|coro|voice|cant/i.test(t.name));
          return { ...t, muted: vocalLike, solo: false };
        })
      );
    } else if (presetId === 'onlyClick') {
      setTracks((prev) => prev.map((t) => ({ ...t, muted: true, solo: false })));
      setClickEnabled(true);
      setClickPan(0);
    }
  }, [setClickEnabled]);

  const loadSong = useCallback(async (song, initialPos = 0) => {
    stopSources();
    isPlayingRef.current = false;
    setIsPlaying(false);
    setVuLevel(0);
    setEngineError('');

    if (!song) {
      setTracks([]);
      buffersRef.current.clear();
      setDuration(0);
      setWaveformPeaks([]);
      setCurrentTime(0);
      offsetRef.current = 0;
      return;
    }

    setLoadingSong(true);
    buffersRef.current.clear();
    nodesRef.current.forEach((entry) => {
      try {
        entry.gainNode.disconnect();
        entry.pannerNode.disconnect();
      } catch {
        // Ignora
      }
    });
    nodesRef.current.clear();

    try {
      const ctx = getCtx();
      const loadedAudioMeta = [];
      let maxDur = Number(song.duration) || 0;
      const missingTracks = [];

      const nextTracks = await Promise.all(
        (song.tracks || []).map(async (tr) => {
          if (tr.type === 'audio') {
            const blob = await getAudioBlob(tr.storageKey || tr.id);
            if (!blob) {
              missingTracks.push(tr.name);
              return { ...tr, missing: true };
            }
            const ab = await blob.arrayBuffer();
            const audioBuffer = await ctx.decodeAudioData(ab);
            buffersRef.current.set(tr.id, audioBuffer);
            const dur = audioBuffer.duration + Math.max(0, (tr.offsetMs || 0) / 1000);
            maxDur = Math.max(maxDur, dur);
            loadedAudioMeta.push({ buffer: audioBuffer, offsetSec: (tr.offsetMs || 0) / 1000 });
            return { ...tr, duration: audioBuffer.duration, missing: false };
          }
          maxDur = Math.max(maxDur, tr.duration || 0);
          return { ...tr, missing: false };
        })
      );

      if (missingTracks.length) {
        setEngineError(`No se encontraron los archivos locales de: ${missingTracks.join(', ')}`);
      }

      const safeDur = Math.max(1, maxDur);
      const safePos = Math.max(0, Math.min(initialPos, safeDur));
      const midiList = nextTracks.filter((t) => t.type === 'midi');
      const nextBpm = song.bpm || 120;
      const nextSig = song.timeSignature || '4/4';
      const nextOff = Number(song.clickOffsetMs) || 0;

      bpmRef.current = nextBpm;
      timeSigRef.current = nextSig;
      clickOffRef.current = nextOff;

      setTracks(nextTracks);
      setBpmState(nextBpm);
      setTimeSignatureState(nextSig);
      setClickOffsetMsState(nextOff);
      setTranspose(0);
      setPlaybackRate(1);
      rateRef.current = 1;
      setDuration(safeDur);
      setLoopA(0);
      setLoopB(safeDur);
      setLoopEnabled(false);
      setWaveformPeaks(buildCompositePeaks(loadedAudioMeta, midiList, safeDur));
      offsetRef.current = safePos;
      setCurrentTime(safePos);
      resyncClickCursor(safePos);
    } catch {
      setEngineError('Ocurrió un error al cargar las pistas de la canción.');
    } finally {
      setLoadingSong(false);
    }
  }, [getCtx, resyncClickCursor, stopSources]);

  const toggleWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return false;
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeLockActive(false);
      } else {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => setWakeLockActive(false));
        setWakeLockActive(true);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopSources();
      if (wakeLockRef.current) wakeLockRef.current.release().catch(() => {});
      if (ctxRef.current && ctxRef.current.state !== 'closed') ctxRef.current.close().catch(() => {});
    };
  }, [stopSources]);

  return {
    tracks, isPlaying, isCountingIn, countInBeat, currentBeat, beatsPerBar,
    currentTime, duration, waveformPeaks, loadingSong, engineError, vuLevel,
    masterVolume, setMasterVolume, playbackRate, changeRate,
    transpose, setTranspose,
    bpm, setBpm, timeSignature, setTimeSignature,
    clickOffsetMs, setClickOffsetMs, alignDownbeatToNow,
    clickEnabled, setClickEnabled, clickVolume, setClickVolume, clickPan, setClickPan,
    countInEnabled, setCountInEnabled,
    loopEnabled, setLoopEnabled, loopA, setLoopA, loopB, setLoopB,
    wakeLockActive, toggleWakeLock,
    togglePlay, stop, pause, seek, startWithOptionalCountIn,
    updateTrack, applyMixPreset, loadSong,
  };
}
