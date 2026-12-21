import JSZip from 'jszip';
import {
  clearAllAudioBlobs,
  getAudioBlob,
  saveAudioBlob,
} from './storage';
import { slugify } from './textUtils';

const EXT_MIME = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
};

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getSafeExt(track) {
  const raw = String(track?.ext || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '');
  return raw || 'mp3';
}

function getMimeFromExt(ext, fallbackType) {
  if (fallbackType) return fallbackType;
  return EXT_MIME[ext] || 'audio/mpeg';
}

function timestampOf(item) {
  const t = new Date(item?.updatedAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function restoreMissingMidiNotes(targetTracks = [], sourceTracks = []) {
  const srcById = new Map(sourceTracks.map((t) => [t.id, t]));
  let restoredAny = false;
  const tracks = targetTracks.map((tt) => {
    if (tt.type === 'midi' && !(Array.isArray(tt.notes) && tt.notes.length > 0)) {
      const st = srcById.get(tt.id);
      if (st && Array.isArray(st.notes) && st.notes.length > 0) {
        restoredAny = true;
        return { ...tt, notes: st.notes, noteCount: st.noteCount || st.notes.length };
      }
    }
    return tt;
  });
  return { tracks, restoredAny };
}

function cleanSongForManifest(song) {
  return {
    ...song,
    tracks: (song.tracks || []).map((tr) => {
      const copy = { ...tr };
      delete copy.missing;
      delete copy.audioPath;
      delete copy.midiPath;
      return copy;
    }),
  };
}

/**
 * Firma determinística solo de la estructura física de audio/MIDI.
 * No cambia si editás título, notas, BPM, volumen, pan, mute/solo u offsetMs.
 */
export function computeTracksSignature(tracks = []) {
  return [...tracks]
    .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
    .map((tr) => {
      const dur = Math.round((Number(tr.duration) || 0) * 10);
      if (tr.type === 'audio') {
        return `a:${tr.storageKey || tr.id}:${getSafeExt(tr)}:${dur}`;
      }
      const noteCount = tr.noteCount || tr.notes?.length || 0;
      return `m:${tr.id}:${noteCount}:${dur}`;
    })
    .join('|');
}

export async function exportLibraryZip({ songs, setlists, clickSettings, onProgress }) {
  const zip = new JSZip();
  const audioFiles = {};
  const missingAudio = [];

  const audioTargets = [];
  const seenKeys = new Set();
  (songs || []).forEach((song) => {
    (song.tracks || []).forEach((tr) => {
      if (tr.type !== 'audio') return;
      const key = tr.storageKey || tr.id;
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      audioTargets.push({ key, ext: getSafeExt(tr), name: tr.name });
    });
  });

  for (let i = 0; i < audioTargets.length; i++) {
    const target = audioTargets[i];
    onProgress?.({
      label: `Empaquetando ${target.name} (${i + 1}/${audioTargets.length})`,
      percent: Math.round((i / Math.max(1, audioTargets.length)) * 75),
    });

    const blob = await getAudioBlob(target.key);
    if (!blob) {
      missingAudio.push(target.name);
      continue;
    }

    const path = `audio/${target.key}.${target.ext}`;
    audioFiles[target.key] = {
      path,
      type: getMimeFromExt(target.ext, blob.type),
      ext: target.ext,
    };
    zip.file(path, blob, { compression: 'STORE' });
  }

  const manifest = {
    app: 'PulseTrack Studio',
    version: 1,
    scope: 'library',
    exportedAt: new Date().toISOString(),
    songs: (songs || []).map(cleanSongForManifest),
    setlists: setlists || [],
    clickSettings: clickSettings || { volume: 0.7, pan: 0 },
    audioFiles,
  };

  zip.file('manifest.json', JSON.stringify(manifest), { compression: 'DEFLATE' });

  onProgress?.({ label: 'Generando archivo .zip...', percent: 85 });
  const zipBlob = await zip.generateAsync(
    { type: 'blob' },
    (meta) => onProgress?.({ label: 'Comprimiendo respaldo...', percent: 85 + Math.round(meta.percent * 0.15) })
  );

  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(`pulsetrack-backup-${stamp}.zip`, zipBlob);
  onProgress?.({ label: 'Respaldo listo', percent: 100 });

  return { missingAudio, sizeBytes: zipBlob.size };
}

export async function buildSingleSongZipBlob({ song, onProgress }) {
  const zip = new JSZip();
  const audioFiles = {};
  const missingAudio = [];

  const audioTracks = (song.tracks || []).filter((t) => t.type === 'audio');
  for (let i = 0; i < audioTracks.length; i++) {
    const tr = audioTracks[i];
    const key = tr.storageKey || tr.id;
    const ext = getSafeExt(tr);
    onProgress?.({
      label: `Empaquetando ${tr.name} (${i + 1}/${audioTracks.length})`,
      percent: Math.round((i / Math.max(1, audioTracks.length)) * 70),
    });

    const blob = await getAudioBlob(key);
    if (!blob) {
      missingAudio.push(tr.name);
      continue;
    }

    const path = `audio/${key}.${ext}`;
    audioFiles[key] = {
      path,
      type: getMimeFromExt(ext, blob.type),
      ext,
    };
    zip.file(path, blob, { compression: 'STORE' });
  }

  const manifest = {
    app: 'PulseTrack Studio',
    version: 1,
    scope: 'single',
    exportedAt: new Date().toISOString(),
    songs: [cleanSongForManifest(song)],
    setlists: [],
    audioFiles,
  };

  zip.file('manifest.json', JSON.stringify(manifest), { compression: 'DEFLATE' });

  const zipBlob = await zip.generateAsync(
    { type: 'blob' },
    (meta) => onProgress?.({
      label: `Comprimiendo "${song.title}"...`,
      percent: 70 + Math.round(meta.percent * 0.3),
    })
  );

  return {
    zipBlob,
    missingAudio,
    sizeBytes: zipBlob.size,
    fileName: `pulsetrack-${slugify(song.title)}-${song.id}.zip`,
  };
}

export async function exportSingleSongZip({ song, onProgress }) {
  const { zipBlob, missingAudio, sizeBytes } = await buildSingleSongZipBlob({ song, onProgress });
  downloadBlob(`pulsetrack-${slugify(song.title)}.zip`, zipBlob);
  return { missingAudio, sizeBytes };
}

export async function importSingleSongZipBlob({ blob, remoteSong, localSong = null, onProgress }) {
  onProgress?.({ label: `Leyendo "${remoteSong.title}"...`, percent: 15 });
  const zip = await JSZip.loadAsync(blob);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error(`El archivo de "${remoteSong.title}" en Drive no tiene manifest.json.`);
  }

  const manifest = JSON.parse(await manifestFile.async('string'));
  if (!Array.isArray(manifest.songs) || !manifest.songs.length) {
    throw new Error(`El respaldo de "${remoteSong.title}" en Drive no contiene datos válidos.`);
  }

  const audioEntries = Object.entries(manifest.audioFiles || {});
  let audioRestored = 0;
  for (let i = 0; i < audioEntries.length; i++) {
    const [storageKey, meta] = audioEntries[i];
    const path = typeof meta === 'string' ? meta : meta?.path;
    const entry = path ? zip.file(path) : null;
    if (!entry) continue;

    onProgress?.({
      label: `Guardando audio ${i + 1}/${audioEntries.length}: ${remoteSong.title}`,
      percent: 20 + Math.round((i / Math.max(1, audioEntries.length)) * 75),
    });

    const rawBlob = await entry.async('blob');
    const mime = getMimeFromExt(meta?.ext, meta?.type || rawBlob.type);
    const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mime });
    await saveAudioBlob(storageKey, typedBlob);
    audioRestored++;
  }

  const zipSong = manifest.songs.find((s) => s.id === remoteSong.id) || manifest.songs[0];
  const baseTracks = remoteSong.tracks?.length ? remoteSong.tracks : (zipSong.tracks || []);
  let { tracks } = restoreMissingMidiNotes(baseTracks, zipSong.tracks || []);
  if (localSong?.tracks?.length) {
    tracks = restoreMissingMidiNotes(tracks, localSong.tracks).tracks;
  }

  const mergedSong = {
    ...zipSong,
    ...remoteSong,
    deleted: false,
    tracks,
    tracksSignature: remoteSong.tracksSignature || computeTracksSignature(tracks),
    syncedAt: new Date().toISOString(),
  };

  onProgress?.({ label: `"${remoteSong.title}" lista offline`, percent: 100 });
  return { song: mergedSong, audioRestored };
}

export async function importBackupZip({
  file,
  mode = 'merge',
  currentSongs = [],
  currentSetlists = [],
  pickedDriveFile = null,
  onProgress,
}) {
  onProgress?.({ label: 'Leyendo archivo .zip...', percent: 10 });
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('El archivo no es un respaldo válido de PulseTrack Studio (falta manifest.json).');
  }

  const manifest = JSON.parse(await manifestFile.async('string'));
  if (!Array.isArray(manifest.songs)) {
    throw new Error('El respaldo no contiene canciones válidas.');
  }

  if (mode === 'replace' && manifest.scope !== 'single') {
    await clearAllAudioBlobs();
  }

  const audioEntries = Object.entries(manifest.audioFiles || {});
  let audioRestored = 0;
  for (let i = 0; i < audioEntries.length; i++) {
    const [storageKey, meta] = audioEntries[i];
    const path = typeof meta === 'string' ? meta : meta?.path;
    const entry = path ? zip.file(path) : null;
    if (!entry) continue;

    onProgress?.({
      label: `Restaurando audio ${i + 1}/${audioEntries.length}`,
      percent: 15 + Math.round((i / Math.max(1, audioEntries.length)) * 75),
    });

    const rawBlob = await entry.async('blob');
    const mime = getMimeFromExt(meta?.ext, meta?.type || rawBlob.type);
    const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mime });
    await saveAudioBlob(storageKey, typedBlob);
    audioRestored++;
  }

  const attachDrive = pickedDriveFile && manifest.scope === 'single' && manifest.songs.length === 1;
  const incomingSongs = manifest.songs.map((s) => {
    if (!attachDrive) return s;
    const nowIso = new Date().toISOString();
    return {
      ...s,
      deleted: false,
      driveFileId: pickedDriveFile.id,
      driveZipName: pickedDriveFile.name,
      driveUpdatedAt: pickedDriveFile.modifiedTime || nowIso,
      tracksSignature: computeTracksSignature(s.tracks),
      updatedAt: nowIso,
    };
  });

  const incomingSetlists = Array.isArray(manifest.setlists) ? manifest.setlists : [];
  let addedSongs = 0;
  let updatedSongs = 0;
  let nextSongs = [];
  let nextSetlists = [];

  if (mode === 'replace' && manifest.scope !== 'single') {
    nextSongs = incomingSongs;
    nextSetlists = incomingSetlists;
    addedSongs = incomingSongs.length;
  } else {
    const songMap = new Map(currentSongs.map((s) => [s.id, s]));
    incomingSongs.forEach((inc) => {
      const existing = songMap.get(inc.id);
      if (!existing) {
        songMap.set(inc.id, inc);
        addedSongs++;
      } else if (attachDrive || timestampOf(inc) >= timestampOf(existing)) {
        const { tracks } = restoreMissingMidiNotes(inc.tracks, existing.tracks);
        songMap.set(inc.id, {
          ...inc,
          tracks,
          syncedAt: existing.syncedAt || inc.syncedAt,
        });
        updatedSongs++;
      } else {
        const { tracks, restoredAny } = restoreMissingMidiNotes(existing.tracks, inc.tracks);
        if (restoredAny) {
          songMap.set(inc.id, { ...existing, tracks });
          updatedSongs++;
        }
      }
    });
    nextSongs = Array.from(songMap.values());

    const slMap = new Map(currentSetlists.map((sl) => [sl.id, sl]));
    incomingSetlists.forEach((inc) => {
      const existing = slMap.get(inc.id);
      if (!existing || timestampOf(inc) >= timestampOf(existing)) {
        slMap.set(inc.id, inc);
      }
    });
    nextSetlists = Array.from(slMap.values());
  }

  onProgress?.({ label: 'Importación completada', percent: 100 });

  return {
    songs: nextSongs,
    setlists: nextSetlists,
    clickSettings: manifest.clickSettings || null,
    addedSongs,
    updatedSongs,
    audioRestored,
    scope: manifest.scope || 'library',
  };
}
