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
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../config/firebase';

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

function ts(item) {
  const n = new Date(item?.updatedAt || 0).getTime();
  return Number.isFinite(n) ? n : 0;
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

    // No se suben las notas MIDI a Firestore para mantener el documento en pocos KB
    // (viajan completas en el archivo .zip)
    delete base.notes;
    return stripUndefined({
      ...base,
      noteCount: tr.noteCount || tr.notes?.length || 0,
    });
  });

  return stripUndefined({
    ...song,
    tracks,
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

  // Devuelve la versión local conservando intactas las notas MIDI en memoria
  return {
    song: {
      ...song,
      updatedAt: cloudDoc.updatedAt,
      syncedAt: cloudDoc.syncedAt,
    },
  };
}

export async function syncAllWithCloud({
  uid,
  localSongs = [],
  localSetlists = [],
  clickSettings,
  onProgress,
}) {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase no está configurado.');
  }

  onProgress?.({ label: 'Leyendo metadatos de Firestore...', percent: 15 });

  const [songsSnap, setlistsSnap, clickSnap] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'songs')),
    getDocs(collection(db, 'users', uid, 'setlists')),
    getDoc(doc(db, 'users', uid, 'settings', 'click')),
  ]);

  const remoteSongs = songsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const remoteSetlists = setlistsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const remoteClick = clickSnap.exists() ? clickSnap.data() : null;

  const localSongMap = new Map(localSongs.map((s) => [s.id, s]));
  const remoteSongMap = new Map(remoteSongs.map((s) => [s.id, s]));
  const allSongIds = new Set([...localSongMap.keys(), ...remoteSongMap.keys()]);

  const mergedSongs = [];
  const songsToPush = [];
  let pulledSongs = 0;

  allSongIds.forEach((id) => {
    const loc = localSongMap.get(id);
    const rem = remoteSongMap.get(id);

    if (loc && !rem) {
      mergedSongs.push(loc);
      songsToPush.push(loc);
    } else if (!loc && rem) {
      mergedSongs.push(rem);
      pulledSongs++;
    } else {
      const locTs = ts(loc);
      const remTs = ts(rem);
      if (locTs > remTs) {
        mergedSongs.push(loc);
        songsToPush.push(loc);
      } else if (remTs > locTs) {
        mergedSongs.push({
          ...rem,
          tracks: mergeTracksPreservingLocalMidi(loc.tracks, rem.tracks),
        });
        pulledSongs++;
      } else {
        mergedSongs.push({
          ...loc,
          tracks: mergeTracksPreservingLocalMidi(loc.tracks, rem.tracks),
          syncedAt: rem.syncedAt || loc.syncedAt,
        });
      }
    }
  });

  const errors = [];
  let pushedSongs = 0;
  for (let i = 0; i < songsToPush.length; i++) {
    const s = songsToPush[i];
    onProgress?.({
      label: `Subiendo metadatos (${i + 1}/${songsToPush.length}): ${s.title}`,
      percent: 25 + Math.round((i / Math.max(1, songsToPush.length)) * 50),
    });
    try {
      const res = await uploadSongToCloud(uid, s);
      const idx = mergedSongs.findIndex((m) => m.id === s.id);
      if (idx !== -1) mergedSongs[idx] = res.song;
      pushedSongs++;
    } catch {
      errors.push(`Error al sincronizar "${s.title}"`);
    }
  }

  // Listas (solo texto/orden)
  onProgress?.({ label: 'Sincronizando listas...', percent: 82 });
  const localSlMap = new Map(localSetlists.map((sl) => [sl.id, sl]));
  const remoteSlMap = new Map(remoteSetlists.map((sl) => [sl.id, sl]));
  const allSlIds = new Set([...localSlMap.keys(), ...remoteSlMap.keys()]);
  const mergedSetlists = [];

  for (const id of allSlIds) {
    const loc = localSlMap.get(id);
    const rem = remoteSlMap.get(id);
    if (loc && !rem) {
      const payload = stripUndefined({
        ...loc,
        updatedAt: loc.updatedAt || new Date().toISOString(),
      });
      mergedSetlists.push(payload);
      await setDoc(doc(db, 'users', uid, 'setlists', id), payload);
    } else if (!loc && rem) {
      mergedSetlists.push(rem);
    } else if (ts(loc) > ts(rem)) {
      mergedSetlists.push(loc);
      await setDoc(doc(db, 'users', uid, 'setlists', id), stripUndefined(loc));
    } else if (ts(rem) > ts(loc)) {
      mergedSetlists.push(rem);
    } else {
      mergedSetlists.push(loc);
    }
  }

  // Configuración del metrónomo (solo escribe si no existe en nube o si local es más reciente)
  let nextClickSettings = clickSettings || remoteClick || null;
  if (clickSettings && (!remoteClick || ts(clickSettings) > ts(remoteClick))) {
    const clickPayload = stripUndefined({
      volume: clickSettings.volume,
      pan: clickSettings.pan,
      updatedAt: clickSettings.updatedAt || new Date().toISOString(),
    });
    await setDoc(doc(db, 'users', uid, 'settings', 'click'), clickPayload);
    nextClickSettings = clickPayload;
  } else if (remoteClick && ts(remoteClick) > ts(clickSettings)) {
    nextClickSettings = remoteClick;
  }

  onProgress?.({ label: 'Sincronización lista', percent: 100 });

  return {
    songs: mergedSongs,
    setlists: mergedSetlists,
    clickSettings: nextClickSettings,
    pushedSongs,
    pulledSongs,
    errors,
  };
}

export async function deleteSongFromCloud(uid, songOrId) {
  const id = typeof songOrId === 'string' ? songOrId : songOrId?.id;
  if (!isFirebaseConfigured || !db || !uid || !id) return;
  await deleteDoc(doc(db, 'users', uid, 'songs', id));
}

export async function deleteSetlistFromCloud(uid, setlistId) {
  if (!isFirebaseConfigured || !db || !uid || !setlistId) return;
  await deleteDoc(doc(db, 'users', uid, 'setlists', setlistId));
}
