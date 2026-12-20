import { useEffect, useRef, useState } from 'react';
import {
  AUDIO_COLORS,
  MIDI_COLORS,
  MUSICAL_KEYS,
  SECTION_TYPES,
  TIME_SIGNATURES,
} from '../constants/studioConstants';
import { parseMidiFile } from '../utils/midiParser';
import { deleteAudioBlob, getAudioBlob, saveAudioBlob } from '../utils/storage';
import { formatTime, makeId, parseTimeToSec } from '../utils/textUtils';
import { ConfirmModal } from '../components/ConfirmModal';

export function CreatorView({ draft, onDraftChange, onSaveSong, onDiscardDraft, onNotify }) {
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [secLabel, setSecLabel] = useState('Intro');
  const [secTime, setSecTime] = useState('0:00');
  const [previewId, setPreviewId] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const fileInputRef = useRef(null);
  const decodeCtxRef = useRef(null);
  const previewAudioRef = useRef(null);
  const previewUrlRef = useRef(null);
  const tapsRef = useRef([]);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewId(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
      if (decodeCtxRef.current && decodeCtxRef.current.state !== 'closed') {
        decodeCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const getDecodeCtx = () => {
    if (!decodeCtxRef.current || decodeCtxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      decodeCtxRef.current = new AudioCtx();
    }
    return decodeCtxRef.current;
  };

  const setField = (patch) => onDraftChange((prev) => ({ ...prev, ...patch }));

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusy(true);
    const added = [];
    let suggestedBpm = null;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const lower = file.name.toLowerCase();
        const ext = lower.split('.').pop();

        if (ext === 'mid' || ext === 'midi') {
          const buf = await file.arrayBuffer();
          const parsed = parseMidiFile(buf);
          if (!suggestedBpm) suggestedBpm = parsed.bpm;
          parsed.tracks.forEach((tr, idx) => {
            added.push({
              id: makeId('mid'),
              name: tr.name,
              type: 'midi',
              ext: 'MID',
              isPercussion: tr.isPercussion,
              isVocal: /voz|vocal|coro|voice/i.test(tr.name),
              notes: tr.notes,
              noteCount: tr.notes.length,
              duration: parsed.duration,
              volume: 0.85,
              pan: 0,
              muted: false,
              solo: false,
              offsetMs: 0,
              color: MIDI_COLORS[(draft.tracks.length + added.length + idx) % MIDI_COLORS.length],
            });
          });
        } else if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
          const id = makeId('aud');
          await saveAudioBlob(id, file);
          const ab = await file.arrayBuffer();
          const audioBuf = await getDecodeCtx().decodeAudioData(ab);
          const cleanName = file.name.replace(/\.[^.]+$/, '');
          added.push({
            id,
            storageKey: id,
            name: cleanName,
            type: 'audio',
            ext: ext.toUpperCase(),
            isVocal: /voz|vocal|coro|voice|cant/i.test(cleanName),
            duration: audioBuf.duration,
            volume: 0.9,
            pan: 0,
            muted: false,
            solo: false,
            offsetMs: 0,
            color: AUDIO_COLORS[(draft.tracks.length + added.length) % AUDIO_COLORS.length],
          });
        }
      }

      if (added.length) {
        onDraftChange((prev) => ({
          ...prev,
          bpm: prev.tracks.length === 0 && suggestedBpm ? suggestedBpm : prev.bpm,
          tracks: [...prev.tracks, ...added],
        }));
        onNotify?.(`Se cargaron ${added.length} pista${added.length === 1 ? '' : 's'}.`);
      } else {
        onNotify?.('Usá archivos .mp3, .wav, .ogg o .mid.', 'error');
      }
    } catch (err) {
      onNotify?.(err?.message || 'Error al procesar uno de los archivos.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapsRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapsRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avg = sum / (recent.length - 1);
      const nextBpm = Math.max(40, Math.min(240, Math.round(60000 / avg)));
      setField({ bpm: nextBpm });
    }
  };

  const addSection = () => {
    const sec = { id: makeId('sec'), label: secLabel, time: parseTimeToSec(secTime) };
    onDraftChange((prev) => ({
      ...prev,
      sections: [...prev.sections, sec].sort((a, b) => a.time - b.time),
    }));
  };

  const removeSection = (id) => {
    onDraftChange((prev) => ({ ...prev, sections: prev.sections.filter((s) => s.id !== id) }));
  };

  const updateStagedTrack = (id, patch) => {
    onDraftChange((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const removeStagedTrack = async (track) => {
    if (previewId === track.id) stopPreview();
    if (!draft.id && track.storageKey) {
      await deleteAudioBlob(track.storageKey);
    }
    onDraftChange((prev) => ({ ...prev, tracks: prev.tracks.filter((t) => t.id !== track.id) }));
  };

  const togglePreview = async (track) => {
    if (track.type !== 'audio') return;
    if (previewId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const blob = await getAudioBlob(track.storageKey || track.id);
    if (!blob) {
      onNotify?.('No se encontró el archivo de audio local.', 'error');
      return;
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = Math.min(1, track.volume ?? 0.9);
    audio.onended = stopPreview;
    previewUrlRef.current = url;
    previewAudioRef.current = audio;
    setPreviewId(track.id);
    audio.play().catch(stopPreview);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      onNotify?.('Poné un nombre para la canción.', 'error');
      return;
    }
    if (!draft.tracks.length) {
      onNotify?.('Subí al menos una pista (MP3, WAV, OGG o MID).', 'error');
      return;
    }
    stopPreview();
    const duration = draft.tracks.reduce(
      (acc, t) => Math.max(acc, (t.duration || 0) + Math.max(0, (t.offsetMs || 0) / 1000)),
      0
    );
    const nowIso = new Date().toISOString();
    onSaveSong({
      id: draft.id || makeId('song'),
      title: draft.title.trim(),
      artist: draft.artist.trim(),
      musicalKey: draft.musicalKey,
      capo: Number(draft.capo) || 0,
      bpm: Number(draft.bpm) || 120,
      timeSignature: draft.timeSignature,
      tags: typeof draft.tags === 'string'
        ? draft.tags.split(',').map((s) => s.trim()).filter(Boolean)
        : (draft.tags || []),
      notes: draft.notes.trim(),
      sections: draft.sections,
      tracks: draft.tracks,
      duration: Math.max(1, duration),
      tracksUpdatedAt: nowIso,
      updatedAt: nowIso,
    });
  };

  const totalDur = draft.tracks.reduce((acc, t) => Math.max(acc, t.duration || 0), 0);

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>{draft.id ? 'Editar canción' : 'Crear canción'}</h1>
          <small className="muted">Borrador guardado automáticamente en este dispositivo</small>
        </div>
        <button className="btn-ghost" onClick={() => setConfirmClear(true)}>Limpiar borrador</button>
      </div>

      <form className="panel form-grid" onSubmit={handleSubmit}>
        <label className="field span-2">
          <span>Nombre de la canción *</span>
          <input
            value={draft.title}
            onChange={(e) => setField({ title: e.target.value })}
            placeholder="Ej: Mi canción acústica"
          />
        </label>

        <label className="field span-2">
          <span>Artista / Proyecto</span>
          <input
            value={draft.artist}
            onChange={(e) => setField({ artist: e.target.value })}
            placeholder="Opcional"
          />
        </label>

        <label className="field">
          <span>Tonalidad</span>
          <select value={draft.musicalKey} onChange={(e) => setField({ musicalKey: e.target.value })}>
            {MUSICAL_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>

        <label className="field">
          <span>Cejilla / Capo</span>
          <select value={draft.capo} onChange={(e) => setField({ capo: Number(e.target.value) })}>
            {Array.from({ length: 13 }, (_, i) => (
              <option key={i} value={i}>{i === 0 ? 'Sin capo' : `Traste ${i}`}</option>
            ))}
          </select>
        </label>

        <div className="field">
          <span>BPM</span>
          <div className="inline-input">
            <input
              type="number"
              min={40}
              max={240}
              value={draft.bpm}
              onChange={(e) => setField({ bpm: Number(e.target.value) || 120 })}
            />
            <button type="button" className="btn-outline" onClick={handleTapTempo}>Tap</button>
          </div>
        </div>

        <label className="field">
          <span>Compás</span>
          <select value={draft.timeSignature} onChange={(e) => setField({ timeSignature: e.target.value })}>
            {TIME_SIGNATURES.map((ts) => <option key={ts} value={ts}>{ts}</option>)}
          </select>
        </label>

        <label className="field span-2">
          <span>Etiquetas (separadas por coma)</span>
          <input
            value={Array.isArray(draft.tags) ? draft.tags.join(', ') : draft.tags}
            onChange={(e) => setField({ tags: e.target.value })}
            placeholder="ensayo, acústico, lenta"
          />
        </label>

        <label className="field span-2">
          <span>Notas / progresión de acordes</span>
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) => setField({ notes: e.target.value })}
            placeholder="Ej: Intro Bm - G - D - A | Subir dinámica en Coro 2"
          />
        </label>

        <div
          className={`dropzone span-full ${dragOver ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <p>
            Arrastrá o seleccioná tus pistas en <strong>.mp3</strong>, <strong>.wav</strong>,{' '}
            <strong>.ogg</strong> o <strong>.mid</strong>
          </p>
          <button type="button" className="btn-outline" onClick={() => fileInputRef.current?.click()} disabled={busy}>
            {busy ? 'Procesando archivos...' : '+ Agregar pistas'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept=".mp3,.wav,.ogg,.m4a,.mid,.midi,audio/*"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <div className="span-full staged-box">
          <div className="panel-head-row">
            <h3>Pistas ({draft.tracks.length})</h3>
            <small className="muted">Duración máx: {formatTime(totalDur)}</small>
          </div>
          {draft.tracks.length === 0 ? (
            <p className="muted">Todavía no agregaste pistas.</p>
          ) : (
            <div className="staged-list">
              {draft.tracks.map((tr) => (
                <div key={tr.id} className="staged-row">
                  <span className="track-badge" style={{ borderColor: tr.color, color: tr.color }}>
                    {tr.ext || tr.type.toUpperCase()}
                  </span>
                  <input
                    value={tr.name}
                    onChange={(e) => updateStagedTrack(tr.id, { name: e.target.value })}
                    aria-label="Nombre de pista"
                  />
                  <label className="check-chip">
                    <input
                      type="checkbox"
                      checked={Boolean(tr.isVocal)}
                      onChange={(e) => updateStagedTrack(tr.id, { isVocal: e.target.checked })}
                    />
                    Voz
                  </label>
                  <small className="muted">
                    {tr.type === 'midi' ? `${tr.noteCount} notas` : formatTime(tr.duration)}
                  </small>
                  {tr.type === 'audio' && (
                    <button type="button" className="btn-ghost sm" onClick={() => togglePreview(tr)}>
                      {previewId === tr.id ? '⏹' : '▶'}
                    </button>
                  )}
                  <button type="button" className="btn-remove-sm" onClick={() => removeStagedTrack(tr)}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="span-full sections-editor">
          <h3>Marcadores de sección</h3>
          <div className="inline-input wrap">
            <select value={secLabel} onChange={(e) => setSecLabel(e.target.value)}>
              {SECTION_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input
              value={secTime}
              onChange={(e) => setSecTime(e.target.value)}
              placeholder="0:00"
              style={{ maxWidth: 110 }}
            />
            <button type="button" className="btn-outline" onClick={addSection}>+ Marcar</button>
          </div>

          {draft.sections.length > 0 && (
            <div className="marker-chips">
              {draft.sections.map((sec) => (
                <span key={sec.id} className="pill">
                  {sec.label} · {formatTime(sec.time)}
                  <button type="button" className="chip-x" onClick={() => removeSection(sec.id)}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="span-full form-submit-row">
          <button type="submit" className="btn-primary lg" disabled={busy}>
            {draft.id ? 'Guardar cambios' : 'Guardar y abrir reproductor'}
          </button>
        </div>
      </form>

      <ConfirmModal
        open={confirmClear}
        title="Limpiar borrador"
        message="¿Querés vaciar todos los campos y pistas de este borrador?"
        confirmLabel="Limpiar"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          stopPreview();
          setConfirmClear(false);
          onDiscardDraft();
        }}
      />
    </section>
  );
}
