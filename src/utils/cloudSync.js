import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../config/firebase';
import {
  buildSingleSongZipBlob,
  computeTracksSignature,
  importSingleSongZipBlob,
} from './backupZip';
import {
  downloadZipFromDrive,
  trashDriveFile,
  uploadZipToDrive,
} from './googleDrive';
import { deleteAudioBlobs, listAudioKeys } from './storage';

function stripUndefined(obj) {
  if (Array.isArray(obj)) return obj.map(stripUndefined);
  if (obj && typeof obj === 'object') {
    const clean = {};
    Object.entries(obj).forEach(([k, v]) => {
      if (v !== undefined) clean[k] = stripUndefined(v);
    });
    return clean;
  }
  return obj;
}

function ts(itemOrIso) {
  const raw = typeof itemOrIso === 'string'
    ? itemOrIso
    : (itemOrIso?.updatedAt || 0);
  const n = new Date(raw || 0).getTime();
  return Number.isFinite(n) ? n : 0;
}

function hasAllLocalMedia(song, audioKeySet) {
  const tracks = song?.tracks || [];
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    if (tr.type === 'audio') {
      const key = tr.storageKey || tr.id;
      if (!audioKeySet.has(key)) return false;
    } else if (tr.type === 'midi') {
      const expected = Number(tr.noteCount) || 0;
      if (expected > 0 && !(Array.isArray(tr.notes) && tr.notes.length > 0)) {
        return false;
      }
    }
  }
  return true;
}

export function subscribeAuth(callback) {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function loginWithGoogle() {
  if (!auth) throw new Error('Firebase no está configurado.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function loginWithEmail(email, password) {
  if (!auth) throw new Error('Firebase no está configurado.');
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email, password) {
  if (!auth) throw new Error('Firebase no está configurado.');
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logoutCloud() {
  if (!auth) return;
  await signOut(auth);
}

/**
 * Escucha cambios en Firestore en tiempo real (sin descargar ningún .zip).
 * Entrega rawSongs y rawSetlists incluyendo marcas deleted:true para el modo espejo.
 */
export function subscribeCloudState(uid, { onUpdate, onError }) {
  if (!isFirebaseConfigured || !db || !uid) {
    onUpdate?.({ rawSongs: [], rawSetlists: [], clickSettings: null, loaded: false });
    return () => {};
  }

  let songsReady = false;
  let setlistsReady = false;
  let clickReady = false;

  let rawSongs = [];
  let rawSetlists = [];
  let clickSettings = null;

  const emit = () => {
    onUpdate?.({
      rawSongs,
      rawSetlists,
      clickSettings,
      loaded: songsReady && setlistsReady && clickReady,
    });
  };

  const unsubSongs = onSnapshot(
    collection(db, 'users', uid, 'songs'),
    (snap) => {
      rawSongs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      songsReady = true;
      emit();
    },
    (err) => onError?.(err)
  );

  const unsubSetlists = onSnapshot(
    collection(db, 'users', uid, 'setlists'),
    (snap) => {
      rawSetlists = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setlistsReady = true;
      emit();
    },
    (err) => onError?.(err)
  );

  const unsubClick = onSnapshot(
    doc(db, 'users', uid, 'settings', 'click'),
    (snap) => {
      clickSettings = snap.exists() ? snap.data() : null;
      clickReady = true;
      emit();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsubSongs();
    unsubSetlists();
    unsubClick();
  };
}

function serializeSongMetadata(song) {
  const nowIso = new Date().toISOString();
  const tracks = (song.tracks || []).map((tr) => {
    const base = { ...tr };
    delete base.missing;
    delete base.audioPath;
    delete base.midiPath;

    if (tr.type === 'audio') {
      return stripUndefined({
        ...base,
        storageKey: tr.storageKey || tr.id,
      });
    }

    // Las notas MIDI completas viajan dentro del .zip en Google Drive
    delete base.notes;
    return stripUndefined({
      ...base,
      noteCount: tr.noteCount || tr.notes?.length || 0,
    });
  });

  return stripUndefined({
    ...song,
    deleted: false,
    tracks,
    tracksSignature: song.tracksSignature || computeTracksSignature(song.tracks),
    updatedAt: song.updatedAt || nowIso,
    syncedAt: nowIso,
  });
}

function mergeTracksPreservingLocalMidi(localTracks = [], remoteTracks = []) {
  const localById = new Map(localTracks.map((t) => [t.id, t]));
  return remoteTracks.map((rt) => {
    const lt = localById.get(rt.id);
    if (rt.type === 'midi' && !(Array.isArray(rt.notes) && rt.notes.length > 0) && lt?.notes?.length) {
      return { ...rt, notes: lt.notes, noteCount: lt.notes.length };
    }
    return rt;
  });
}

export async function uploadSongToCloud(uid, song) {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase no está configurado.');
  }

  const cloudDoc = serializeSongMetadata(song);
  await setDoc(doc(db, 'users', uid, 'songs', song.id), cloudDoc, { merge: false });

  return {
    song: {
      ...song,
      deleted: false,
      tracksSignature: cloudDoc.tracksSignature,
      updatedAt: cloudDoc.updatedAt,
      syncedAt: cloudDoc.syncedAt,
    },
  };
}

export function computeSyncPlan({
  localSongs = [],
  localSetlists = [],
  localClickSettings = null,
  remoteSongs = [],
  remoteSetlists = [],
  remoteClick = null,
  pendingDeletedSongIds = [],
  pendingDeletedSetlistIds = [],
  audioKeys = [],
}) {
  const audioKeySet = new Set(audioKeys);
  const pendingDelSongs = new Set(pendingDeletedSongIds);
  const pendingDelSetlists = new Set(pendingDeletedSetlistIds);

  const localSongMap = new Map(localSongs.map((s) => [s.id, s]));
  const remoteSongMap = new Map(remoteSongs.map((s) => [s.id, s]));
  const allSongIds = new Set([
    ...localSongMap.keys(),
    ...remoteSongMap.keys(),
    ...pendingDelSongs,
  ]);

  const songsToUploadZip = [];
  const songsToPushMeta = [];
  const songsToDownloadZip = [];
  const songsToPullMeta = [];
  const songsToDeleteLocally = [];
  const songsToPushDelete = [];
  const driveFilesToTrash = [];
  const songsMissingMediaEverywhere = [];

  allSongIds.forEach((id) => {
    const loc = localSongMap.get(id);
    const rem = remoteSongMap.get(id);
    const locallyDeleted = pendingDelSongs.has(id);

    // 1. Borrado local pendiente de subir a la nube
    if (locallyDeleted) {
      if (!rem || !rem.deleted) {
        songsToPushDelete.push({ id, rem: rem || null });
      } else if (rem.driveFileId && !rem.driveTrashed) {
        driveFilesToTrash.push({ id, driveFileId: rem.driveFileId, rem });
      }
      return;
    }

    // 2. Marca de borrado llegada desde la nube (modo espejo)
    if (rem?.deleted) {
      if (loc) songsToDeleteLocally.push(loc);
      if (rem.driveFileId && !rem.driveTrashed) {
        driveFilesToTrash.push({ id, driveFileId: rem.driveFileId, rem });
      }
      return;
    }

    // 3. Solo existe en este dispositivo
    if (loc && !rem) {
      if (hasAllLocalMedia(loc, audioKeySet)) {
        songsToUploadZip.push({ song: loc, existingFileId: loc.driveFileId || null });
      } else {
        songsToPushMeta.push(loc);
        songsMissingMediaEverywhere.push(loc.title);
      }
      return;
    }

    // 4. Solo existe en la nube
    if (!loc && rem) {
      if (rem.driveFileId) {
        songsToDownloadZip.push({ remoteSong: rem, localSong: null });
      } else {
        songsToPullMeta.push({ remoteSong: rem, localSong: null });
        songsMissingMediaEverywhere.push(rem.title);
      }
      return;
    }

    // 5. Existe en ambos lados: comparamos firma de audio/MIDI + timestamps
    const locSig = loc.tracksSignature || computeTracksSignature(loc.tracks);
    const remSig = rem.tracksSignature || computeTracksSignature(rem.tracks);
    const locHasMedia = hasAllLocalMedia(loc, audioKeySet);
    const remHasZip = Boolean(rem.driveFileId);
    const locTs = ts(loc);
    const remTs = ts(rem);
    const locDriveTs = ts(loc.driveUpdatedAt);
    const remDriveTs = ts(rem.driveUpdatedAt);

    if (!remHasZip) {
      if (locHasMedia) {
        songsToUploadZip.push({ song: loc, existingFileId: loc.driveFileId || null });
      } else {
        if (remTs > locTs) songsToPullMeta.push({ remoteSong: rem, localSong: loc });
        else if (locTs > remTs) songsToPushMeta.push(loc);
        songsMissingMediaEverywhere.push(loc.title);
      }
      return;
    }

    // La nube tiene .zip, pero este dispositivo no tiene los audios/MIDI locales
    if (!locHasMedia) {
      songsToDownloadZip.push({ remoteSong: rem, localSong: loc });
      return;
    }

    // Cambiaron las pistas de audio/MIDI entre dispositivos
    if (locSig !== remSig) {
      if (locTs >= remTs) {
        songsToUploadZip.push({ song: loc, existingFileId: rem.driveFileId });
      } else {
        songsToDownloadZip.push({ remoteSong: rem, localSong: loc });
      }
      return;
    }

    // Hay una versión más reciente del .zip en Drive con la misma firma
    if (remDriveTs > locDriveTs && remTs >= locTs) {
      songsToDownloadZip.push({ remoteSong: rem, localSong: loc });
      return;
    }

    // Solo metadatos (título, tono, BPM, compás, notas, secciones, volumen/pan/offset)
    if (locTs > remTs) {
      songsToPushMeta.push({
        ...loc,
        driveFileId: rem.driveFileId,
        driveZipName: rem.driveZipName || loc.driveZipName,
        driveUpdatedAt: rem.driveUpdatedAt || loc.driveUpdatedAt,
        tracksSignature: locSig,
      });
    } else if (remTs > locTs) {
      songsToPullMeta.push({ remoteSong: rem, localSong: loc });
    }
  });

  // Listas (setlists) con modo espejo
  const localSlMap = new Map(localSetlists.map((sl) => [sl.id, sl]));
  const remoteSlMap = new Map(remoteSetlists.map((sl) => [sl.id, sl]));
  const allSlIds = new Set([
    ...localSlMap.keys(),
    ...remoteSlMap.keys(),
    ...pendingDelSetlists,
  ]);

  const setlistsToPush = [];
  const setlistsToPull = [];
  const setlistsToDeleteLocally = [];
  const setlistsToPushDelete = [];

  allSlIds.forEach((id) => {
    const loc = localSlMap.get(id);
    const rem = remoteSlMap.get(id);

    if (pendingDelSetlists.has(id)) {
      if (!rem || !rem.deleted) setlistsToPushDelete.push(id);
      return;
    }
    if (rem?.deleted) {
      if (loc) setlistsToDeleteLocally.push(loc);
      return;
    }
    if (loc && !rem) {
      setlistsToPush.push(loc);
    } else if (!loc && rem) {
      setlistsToPull.push(rem);
    } else if (ts(loc) > ts(rem)) {
      setlistsToPush.push(loc);
    } else if (ts(rem) > ts(loc)) {
      setlistsToPull.push(rem);
    }
  });

  let clickAction = null;
  if (localClickSettings && (!remoteClick || ts(localClickSettings) > ts(remoteClick))) {
    clickAction = 'push';
  } else if (remoteClick && ts(remoteClick) > ts(localClickSettings)) {
    clickAction = 'pull';
  }

  const uploadCount = songsToUploadZip.length;
  const downloadCount = songsToDownloadZip.length;
  const deleteCount = songsToDeleteLocally.length + songsToPushDelete.length;
  const metaCount =
    songsToPushMeta.length +
    songsToPullMeta.length +
    setlistsToPush.length +
    setlistsToPull.length +
    setlistsToDeleteLocally.length +
    setlistsToPushDelete.length +
    (clickAction ? 1 : 0);

  const pendingTotal = uploadCount + downloadCount + deleteCount + metaCount;
  const needsDriveAuth = Boolean(
    songsToUploadZip.length > 0 ||
    songsToDownloadZip.length > 0 ||
    driveFilesToTrash.length > 0
  );

  return {
    songsToUploadZip,
    songsToPushMeta,
    songsToDownloadZip,
    songsToPullMeta,
    songsToDeleteLocally,
    songsToPushDelete,
    driveFilesToTrash,
    songsMissingMediaEverywhere,
    setlistsToPush,
    setlistsToPull,
    setlistsToDeleteLocally,
    setlistsToPushDelete,
    clickAction,
    uploadCount,
    downloadCount,
    deleteCount,
    metaCount,
    pendingTotal,
    needsDriveAuth,
  };
}

export async function syncAllWithCloud({
  uid,
  accessToken = null,
  localSongs = [],
  localSetlists = [],
  clickSettings = null,
  pendingDeletedSongIds = [],
  pendingDeletedSetlistIds = [],
  onProgress,
}) {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase no está configurado.');
  }

  onProgress?.({ label: 'Comparando biblioteca local y nube...', percent: 5 });

  const [songsSnap, setlistsSnap, clickSnap, audioKeys] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'songs')),
    getDocs(collection(db, 'users', uid, 'setlists')),
    getDoc(doc(db, 'users', uid, 'settings', 'click')),
    listAudioKeys(),
  ]);

  const remoteSongs = songsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const remoteSetlists = setlistsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const remoteClick = clickSnap.exists() ? clickSnap.data() : null;

  const plan = computeSyncPlan({
    localSongs,
    localSetlists,
    localClickSettings: clickSettings,
    remoteSongs,
    remoteSetlists,
    remoteClick,
    pendingDeletedSongIds,
    pendingDeletedSetlistIds,
    audioKeys,
  });

  const songMap = new Map(localSongs.map((s) => [s.id, s]));
  const slMap = new Map(localSetlists.map((sl) => [sl.id, sl]));
  const clearedDeletedSongIds = [];
  const clearedDeletedSetlistIds = [];
  const removedSongsForCleanup = [];
  const errors = [];

  let uploadedSongs = 0;
  let downloadedSongs = 0;
  let metaPushed = 0;
  let metaPulled = 0;
  let deletedLocalSongs = 0;
  let deletedRemoteSongs = 0;
  let trashedDriveFiles = 0;
  let authExpired = false;

  const totalSteps = Math.max(
    1,
    plan.songsToPushDelete.length +
    plan.driveFilesToTrash.length +
    plan.songsToDownloadZip.length +
    plan.songsToUploadZip.length +
    plan.songsToPushMeta.length +
    plan.songsToPullMeta.length
  );
  let doneSteps = 0;
  const report = (label, fraction = 0) => {
    const pct = 10 + Math.round(((doneSteps + fraction) / totalSteps) * 84);
    onProgress?.({ label, percent: Math.min(95, pct) });
  };

  const handleAuthErr = (err) => {
    if (err?.code === 'DRIVE_AUTH_EXPIRED') {
      authExpired = true;
      errors.push('El permiso de Google Drive venció durante el proceso. Tocá "Sincronizar" para retomar.');
      return true;
    }
    return false;
  };

  // 1. Borrados locales en modo espejo
  plan.songsToDeleteLocally.forEach((loc) => {
    songMap.delete(loc.id);
    removedSongsForCleanup.push(loc);
    deletedLocalSongs++;
  });

  // 2. Empujar borrados locales pendientes + papelera de Drive
  for (const item of plan.songsToPushDelete) {
    report(`Quitando de la nube (${item.rem?.title || item.id})...`);
    const nowIso = new Date().toISOString();
    let trashed = Boolean(item.rem?.driveTrashed);
    const driveFileId = item.rem?.driveFileId || null;

    if (driveFileId && !trashed && accessToken && !authExpired) {
      try {
        await trashDriveFile({ accessToken, fileId: driveFileId });
        trashed = true;
        trashedDriveFiles++;
      } catch (err) {
        if (!handleAuthErr(err)) {
          errors.push(`No se pudo mover a la papelera de Drive el .zip de "${item.rem?.title || item.id}".`);
        }
      }
    }

    try {
      await setDoc(doc(db, 'users', uid, 'songs', item.id), stripUndefined({
        id: item.id,
        title: item.rem?.title || 'Canción eliminada',
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
        driveFileId,
        driveTrashed: trashed,
      }), { merge: false });
      clearedDeletedSongIds.push(item.id);
      deletedRemoteSongs++;
    } catch {
      errors.push(`No se pudo marcar como eliminada la canción "${item.rem?.title || item.id}".`);
    }
    doneSteps++;
  }

  // 3. Limpiar en Drive .zip de canciones ya borradas antes sin token
  for (const item of plan.driveFilesToTrash) {
    if (!accessToken || authExpired) break;
    report(`Limpiando papelera en Drive (${item.rem?.title || item.id})...`);
    try {
      await trashDriveFile({ accessToken, fileId: item.driveFileId });
      await setDoc(doc(db, 'users', uid, 'songs', item.id), {
        driveTrashed: true,
      }, { merge: true });
      trashedDriveFiles++;
    } catch (err) {
      if (!handleAuthErr(err)) {
        errors.push(`No se pudo enviar a la papelera el .zip de "${item.rem?.title || item.id}".`);
      }
    }
    doneSteps++;
  }

  // 4. Descargar .zip desde Drive (1 por canción)
  for (let i = 0; i < plan.songsToDownloadZip.length; i++) {
    const { remoteSong, localSong } = plan.songsToDownloadZip[i];
    if (!accessToken || authExpired) {
      if (!authExpired) {
        errors.push(`Falta autorizar Google Drive para bajar "${remoteSong.title}".`);
      }
      break;
    }

    try {
      report(`Descargando (${i + 1}/${plan.songsToDownloadZip.length}): ${remoteSong.title}`);
      const zipBlob = await downloadZipFromDrive({
        accessToken,
        fileId: remoteSong.driveFileId,
        onDownloadProgress: (p) => report(
          `Descargando (${i + 1}/${plan.songsToDownloadZip.length}): ${remoteSong.title}`,
          p * 0.6
        ),
      });

      const { song: restored } = await importSingleSongZipBlob({
        blob: zipBlob,
        remoteSong,
        localSong,
        onProgress: ({ percent }) => report(
          `Instalando (${i + 1}/${plan.songsToDownloadZip.length}): ${remoteSong.title}`,
          0.6 + (percent / 100) * 0.4
        ),
      });

      songMap.set(restored.id, restored);
      downloadedSongs++;
    } catch (err) {
      if (handleAuthErr(err)) break;
      errors.push(`Error al bajar "${remoteSong.title}": ${err?.message || 'error desconocido'}`);
    }
    doneSteps++;
  }

  // 5. Traer metadatos livianos desde Firestore
  for (const { remoteSong, localSong } of plan.songsToPullMeta) {
    songMap.set(remoteSong.id, {
      ...remoteSong,
      deleted: false,
      tracks: mergeTracksPreservingLocalMidi(localSong?.tracks || [], remoteSong.tracks || []),
    });
    metaPulled++;
    doneSteps++;
  }

  // 6. Subir .zip a Drive (1 por canción)
  for (let i = 0; i < plan.songsToUploadZip.length; i++) {
    const { song, existingFileId } = plan.songsToUploadZip[i];
    if (!accessToken || authExpired) {
      if (!authExpired) {
        errors.push(`Falta autorizar Google Drive para subir "${song.title}".`);
      }
      break;
    }

    try {
      report(`Empaquetando (${i + 1}/${plan.songsToUploadZip.length}): ${song.title}`);
      const { zipBlob, missingAudio, fileName } = await buildSingleSongZipBlob({
        song,
        onProgress: ({ percent }) => report(
          `Empaquetando (${i + 1}/${plan.songsToUploadZip.length}): ${song.title}`,
          (percent / 100) * 0.35
        ),
      });

      if (missingAudio.length > 0) {
        errors.push(`No se subió "${song.title}" porque faltan audios locales (${missingAudio.join(', ')}).`);
        doneSteps++;
        continue;
      }

      const uploaded = await uploadZipToDrive({
        accessToken,
        blob: zipBlob,
        fileName,
        existingFileId,
        onUploadProgress: (p) => report(
          `Subiendo (${i + 1}/${plan.songsToUploadZip.length}): ${song.title}`,
          0.35 + p * 0.65
        ),
      });

      const nowIso = new Date().toISOString();
      const tracksSignature = computeTracksSignature(song.tracks);
      const updatedSong = {
        ...song,
        deleted: false,
        driveFileId: uploaded.id,
        driveZipName: uploaded.name || fileName,
        driveUpdatedAt: nowIso,
        tracksSignature,
        updatedAt: song.updatedAt || nowIso,
      };

      const res = await uploadSongToCloud(uid, updatedSong);
      songMap.set(song.id, res.song);
      uploadedSongs++;
    } catch (err) {
      if (handleAuthErr(err)) break;
      errors.push(`Error al subir "${song.title}": ${err?.message || 'error desconocido'}`);
    }
    doneSteps++;
  }

  // 7. Subir solo metadatos livianos a Firestore
  for (const song of plan.songsToPushMeta) {
    report(`Actualizando datos: ${song.title}`);
    try {
      const res = await uploadSongToCloud(uid, song);
      songMap.set(song.id, res.song);
      metaPushed++;
    } catch {
      errors.push(`Error al actualizar los datos de "${song.title}".`);
    }
    doneSteps++;
  }

  // 8. Listas (setlists) con modo espejo y limpieza de referencias a canciones eliminadas
  onProgress?.({ label: 'Sincronizando listas...', percent: 94 });
  const activeSongs = Array.from(songMap.values()).filter((s) => !s.deleted);
  const activeSongIds = new Set(activeSongs.map((s) => s.id));
  const deletedSongIdsNow = new Set([
    ...plan.songsToDeleteLocally.map((s) => s.id),
    ...plan.songsToPushDelete.map((x) => x.id),
  ]);

  plan.setlistsToDeleteLocally.forEach((sl) => slMap.delete(sl.id));

  for (const slId of plan.setlistsToPushDelete) {
    const nowIso = new Date().toISOString();
    try {
      await setDoc(doc(db, 'users', uid, 'setlists', slId), {
        id: slId,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      }, { merge: false });
      clearedDeletedSetlistIds.push(slId);
    } catch {
      errors.push('No se pudo eliminar una lista en la nube.');
    }
  }

  for (const sl of plan.setlistsToPull) {
    slMap.set(sl.id, sl);
  }

  for (const sl of plan.setlistsToPush) {
    const payload = stripUndefined({
      ...sl,
      deleted: false,
      updatedAt: sl.updatedAt || new Date().toISOString(),
    });
    slMap.set(sl.id, payload);
    try {
      await setDoc(doc(db, 'users', uid, 'setlists', sl.id), payload, { merge: false });
    } catch {
      errors.push(`Error al sincronizar la lista "${sl.name}".`);
    }
  }

  // Quitar referencias a canciones borradas de las listas activas
  const activeSetlists = [];
  for (const sl of slMap.values()) {
    if (sl.deleted) continue;
    const oldIds = sl.songIds || [];
    const cleanedIds = oldIds.filter((id) => !deletedSongIdsNow.has(id) || activeSongIds.has(id));
    if (cleanedIds.length !== oldIds.length) {
      const cleaned = {
        ...sl,
        songIds: cleanedIds,
        updatedAt: new Date().toISOString(),
      };
      activeSetlists.push(cleaned);
      try {
        await setDoc(doc(db, 'users', uid, 'setlists', sl.id), stripUndefined(cleaned), { merge: false });
      } catch {
        // Sin bloqueo
      }
    } else {
      activeSetlists.push(sl);
    }
  }

  // 9. Limpiar audios locales huérfanos de canciones borradas por modo espejo
  if (removedSongsForCleanup.length > 0) {
    const stillUsedKeys = new Set();
    activeSongs.forEach((s) => {
      (s.tracks || []).forEach((tr) => {
        if (tr.type === 'audio') stillUsedKeys.add(tr.storageKey || tr.id);
      });
    });

    const keysToDelete = [];
    removedSongsForCleanup.forEach((s) => {
      (s.tracks || []).forEach((tr) => {
        if (tr.type === 'audio') {
          const k = tr.storageKey || tr.id;
          if (k && !stillUsedKeys.has(k)) keysToDelete.push(k);
        }
      });
    });
    if (keysToDelete.length) await deleteAudioBlobs(keysToDelete);
  }

  // 10. Configuración del metrónomo
  let nextClickSettings = clickSettings || remoteClick || null;
  if (plan.clickAction === 'push' && clickSettings) {
    const clickPayload = stripUndefined({
      volume: clickSettings.volume,
      pan: clickSettings.pan,
      updatedAt: clickSettings.updatedAt || new Date().toISOString(),
    });
    await setDoc(doc(db, 'users', uid, 'settings', 'click'), clickPayload);
    nextClickSettings = clickPayload;
  } else if (plan.clickAction === 'pull' && remoteClick) {
    nextClickSettings = remoteClick;
  }

  onProgress?.({ label: authExpired ? 'Sincronización pausada' : 'Sincronización lista', percent: 100 });

  return {
    songs: activeSongs,
    setlists: activeSetlists,
    clickSettings: nextClickSettings,
    clearedDeletedSongIds,
    clearedDeletedSetlistIds,
    uploadedSongs,
    downloadedSongs,
    metaPushed,
    metaPulled,
    deletedLocalSongs,
    deletedRemoteSongs,
    trashedDriveFiles,
    missingMediaWarnings: plan.songsMissingMediaEverywhere,
    errors,
    authExpired,
  };
}

/**
 * Marca una canción como eliminada en Firestore (lápida espejo) y si hay token activo
 * de Drive mueve el .zip a la papelera de inmediato.
 */
export async function deleteSongFromCloud(uid, songOrId, { accessToken = null } = {}) {
  const id = typeof songOrId === 'string' ? songOrId : songOrId?.id;
  if (!isFirebaseConfigured || !db || !uid || !id) return { driveTrashed: false };

  const song = typeof songOrId === 'object' ? songOrId : null;
  const driveFileId = song?.driveFileId || null;
  let driveTrashed = false;

  if (driveFileId && accessToken) {
    try {
      await trashDriveFile({ accessToken, fileId: driveFileId });
      driveTrashed = true;
    } catch {
      // Queda driveTrashed: false y el próximo "Sincronizar" lo manda a la papelera
    }
  }

  const nowIso = new Date().toISOString();
  await setDoc(doc(db, 'users', uid, 'songs', id), stripUndefined({
    id,
    title: song?.title || 'Canción eliminada',
    deleted: true,
    deletedAt: nowIso,
    updatedAt: nowIso,
    driveFileId,
    driveTrashed,
  }), { merge: false });

  return { driveTrashed };
}

export async function deleteSetlistFromCloud(uid, setlistId) {
  if (!isFirebaseConfigured || !db || !uid || !setlistId) return;
  const nowIso = new Date().toISOString();
  await setDoc(doc(db, 'users', uid, 'setlists', setlistId), {
    id: setlistId,
    deleted: true,
    deletedAt: nowIso,
    updatedAt: nowIso,
  }, { merge: false });
}
