import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_DRAFT, STORAGE_KEYS } from './constants/studioConstants';
import { isFirebaseConfigured } from './config/firebase';
import { useMultitrackEngine } from './hooks/useMultitrackEngine';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import {
  deleteAudioBlobs,
  getStorageEstimate,
  listAudioKeys,
  loadJSON,
  requestPersistentStorage,
  saveJSON,
} from './utils/storage';
import {
  computeTracksSignature,
  exportLibraryZip,
  exportSingleSongZip,
  importBackupZip,
} from './utils/backupZip';
import {
  computeSyncPlan,
  deleteSetlistFromCloud,
  deleteSongFromCloud,
  loginWithEmail,
  loginWithGoogle,
  logoutCloud,
  registerWithEmail,
  subscribeAuth,
  subscribeCloudState,
  syncAllWithCloud,
  uploadSongToCloud,
} from './utils/cloudSync';
import {
  downloadZipFromDrive,
  getDriveStatus,
  hasValidDriveToken,
  isPickerConfigured,
  pickZipFromDrive,
  preloadGoogleApis,
  requestDriveToken,
  unlinkDrive,
} from './utils/googleDrive';
import { formatBytes, makeId } from './utils/textUtils';
import { SidebarNav } from './components/SidebarNav';
import { SetlistModal } from './components/SetlistModal';
import { AddToSetlistModal } from './components/AddToSetlistModal';
import { ToastNotice } from './components/ToastNotice';
import { IosInstallModal } from './components/IosInstallModal';
import { BackupResultModal } from './components/BackupResultModal';
import { LobbyView } from './views/LobbyView';
import { CreatorView } from './views/CreatorView';
import { SongsListView } from './views/SongsListView';
import { SetlistsView } from './views/SetlistsView';
import { PlayerView } from './views/PlayerView';
import { SyncView } from './views/SyncView';

const EMPTY_SYNC_PLAN = {
  songsToUploadZip: [],
  songsToPushMeta: [],
  songsToDownloadZip: [],
  songsToPullMeta: [],
  songsToDeleteLocally: [],
  songsToPushDelete: [],
  driveFilesToTrash: [],
  songsMissingMediaEverywhere: [],
  setlistsToPush: [],
  setlistsToPull: [],
  setlistsToDeleteLocally: [],
  setlistsToPushDelete: [],
  clickAction: null,
  uploadCount: 0,
  downloadCount: 0,
  deleteCount: 0,
  metaCount: 0,
  pendingTotal: 0,
  needsDriveAuth: false,
};

export default function App() {
  const [songs, setSongs] = useState(() => loadJSON(STORAGE_KEYS.SONGS, []));
  const [setlists, setSetlists] = useState(() => loadJSON(STORAGE_KEYS.SETLISTS, []));
  const [draft, setDraft] = useState(() => loadJSON(STORAGE_KEYS.DRAFT, DEFAULT_DRAFT));
  const [cloudMeta, setCloudMeta] = useState(() => ({
    lastSyncAt: null,
    autoSync: true,
    pendingDeletedSongIds: [],
    pendingDeletedSetlistIds: [],
    ...loadJSON(STORAGE_KEYS.CLOUD, {}),
  }));
  const [session, setSession] = useState(() => {
    const saved = loadJSON(STORAGE_KEYS.SESSION, {});
    const safeView =
      saved?.activeView && saved.activeView !== 'gestures' ? saved.activeView : 'lobby';
    return {
      activeSongId: null,
      activeSetlistId: null,
      playbackPosition: 0,
      themeMode: 'night',
      mixerLayout: 'horizontal',
      ...saved,
      activeView: safeView,
    };
  });

  const [backupNotice, setBackupNotice] = useState(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [cloudUser, setCloudUser] = useState(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudProgress, setCloudProgress] = useState({ label: '', percent: 0 });
  const [cloudState, setCloudState] = useState({
    rawSongs: [],
    rawSetlists: [],
    clickSettings: null,
    loaded: false,
  });
  const [driveStatus, setDriveStatus] = useState(() => getDriveStatus());
  const [storageInfo, setStorageInfo] = useState({
    supported: false,
    persisted: false,
    usage: 0,
    quota: 0,
    percent: 0,
  });
  const [audioKeys, setAudioKeys] = useState([]);
  const [offlineStatusMap, setOfflineStatusMap] = useState({});

  const [setlistModalOpen, setSetlistModalOpen] = useState(false);
  const [editingSetlist, setEditingSetlist] = useState(null);
  const [quickAddSong, setQuickAddSong] = useState(null);
  const [iosInstallOpen, setIosInstallOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const loadedSongKeyRef = useRef('');
  const songsRef = useRef(songs);
  const setlistsRef = useRef(setlists);
  const cloudMetaRef = useRef(cloudMeta);
  const activeSongIdRef = useRef(session.activeSongId);
  const backHandlerRef = useRef(null);

  const install = useInstallPrompt();

  useEffect(() => { songsRef.current = songs; }, [songs]);
  useEffect(() => { setlistsRef.current = setlists; }, [setlists]);
  useEffect(() => { cloudMetaRef.current = cloudMeta; }, [cloudMeta]);
  useEffect(() => { activeSongIdRef.current = session.activeSongId; }, [session.activeSongId]);

  const notify = useCallback((text, kind = 'info') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const handleInstallApp = async () => {
    if (install.canPromptNative) {
      const res = await install.promptInstall();
      if (res?.outcome === 'accepted') notify('App instalada en tu dispositivo.');
    } else if (install.isIos) {
      setIosInstallOpen(true);
    }
  };

  const refreshStorageInfo = useCallback(async () => {
    const info = await getStorageEstimate();
    setStorageInfo(info);
  }, []);

  const refreshOfflineMap = useCallback(async (songList = songsRef.current) => {
    const keysList = await listAudioKeys();
    setAudioKeys(keysList);
    const keys = new Set(keysList);
    const map = {};
    songList.forEach((song) => {
      let totalAudio = 0;
      let localAudio = 0;
      let totalMidi = 0;
      let localMidi = 0;
      (song.tracks || []).forEach((tr) => {
        if (tr.type === 'audio') {
          totalAudio++;
          if (keys.has(tr.storageKey || tr.id)) localAudio++;
        } else if (tr.type === 'midi') {
          totalMidi++;
          if (Array.isArray(tr.notes) && tr.notes.length > 0) localMidi++;
        }
      });
      map[song.id] = {
        totalAudio,
        localAudio,
        totalMidi,
        localMidi,
        isFullyOffline: localAudio === totalAudio && localMidi === totalMidi,
      };
    });
    setOfflineStatusMap(map);
  }, []);

  useEffect(() => {
    saveJSON(STORAGE_KEYS.SONGS, songs);
    refreshOfflineMap(songs);
  }, [songs, refreshOfflineMap]);

  useEffect(() => { saveJSON(STORAGE_KEYS.SETLISTS, setlists); }, [setlists]);
  useEffect(() => { saveJSON(STORAGE_KEYS.DRAFT, draft); }, [draft]);
  useEffect(() => { saveJSON(STORAGE_KEYS.SESSION, session); }, [session]);
  useEffect(() => { saveJSON(STORAGE_KEYS.CLOUD, cloudMeta); }, [cloudMeta]);

  useEffect(() => {
    (async () => {
      await requestPersistentStorage();
      await refreshStorageInfo();
    })();
  }, [refreshStorageInfo]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const unsubAuth = subscribeAuth((user) => setCloudUser(user || null));
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubAuth?.();
    };
  }, []);

  // Escucha en tiempo real del índice en Firestore (no descarga .zip) y precarga de Google Drive
  useEffect(() => {
    if (!cloudUser?.uid || !isFirebaseConfigured) {
      setCloudState({ rawSongs: [], rawSetlists: [], clickSettings: null, loaded: false });
      return undefined;
    }
    preloadGoogleApis();
    const unsub = subscribeCloudState(cloudUser.uid, {
      onUpdate: (data) => setCloudState(data),
      onError: () => {},
    });
    return () => unsub?.();
  }, [cloudUser?.uid]);

  // Refresca el estado visual del token temporal de Drive (~1 h) sin abrir ventanas
  useEffect(() => {
    if (!cloudUser || !driveStatus.linked) return undefined;
    const timer = setInterval(() => {
      setDriveStatus((prev) => {
        const next = getDriveStatus();
        if (
          prev.tokenActive === next.tokenActive &&
          prev.email === next.email &&
          prev.linked === next.linked &&
          prev.configured === next.configured &&
          prev.pickerConfigured === next.pickerConfigured
        ) {
          return prev;
        }
        return next;
      });
    }, 30_000);
    return () => clearInterval(timer);
  }, [cloudUser, driveStatus.linked]);

  const offlineSummary = useMemo(() => {
    const readyCount = songs.filter((s) => offlineStatusMap[s.id]?.isFullyOffline).length;
    return {
      readyCount,
      pendingCount: Math.max(0, songs.length - readyCount),
    };
  }, [songs, offlineStatusMap]);

  const syncPlan = useMemo(() => {
    if (!cloudUser || !cloudState.loaded) return EMPTY_SYNC_PLAN;
    const localClickSettings = loadJSON(STORAGE_KEYS.CLICK, { volume: 0.7, pan: 0 });
    return computeSyncPlan({
      localSongs: songs,
      localSetlists: setlists,
      localClickSettings,
      remoteSongs: cloudState.rawSongs,
      remoteSetlists: cloudState.rawSetlists,
      remoteClick: cloudState.clickSettings,
      pendingDeletedSongIds: cloudMeta.pendingDeletedSongIds || [],
      pendingDeletedSetlistIds: cloudMeta.pendingDeletedSetlistIds || [],
      audioKeys,
    });
  }, [
    cloudUser,
    cloudState,
    songs,
    setlists,
    cloudMeta.pendingDeletedSongIds,
    cloudMeta.pendingDeletedSetlistIds,
    audioKeys,
  ]);

  const navCloudBadge = cloudUser && cloudState.loaded
    ? syncPlan.pendingTotal
    : offlineSummary.pendingCount;

  const persistPosition = useCallback((pos) => {
    setSession((prev) => ({ ...prev, playbackPosition: pos }));
  }, []);

  const engine = useMultitrackEngine({ onPositionPersist: persistPosition });

  const navigate = useCallback((view, extra = {}, pushHistory = true) => {
    setSession((prev) => ({ ...prev, activeView: view, ...extra }));
    if (pushHistory && window.history?.pushState) {
      window.history.pushState({ view }, '');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Soporte para botón/gesto Atrás del celular
  useEffect(() => {
    backHandlerRef.current = () => {
      if (backupNotice) return;
      if (iosInstallOpen) {
        setIosInstallOpen(false);
        return;
      }
      if (quickAddSong) {
        setQuickAddSong(null);
        return;
      }
      if (setlistModalOpen) {
        setSetlistModalOpen(false);
        return;
      }
      if (session.activeView !== 'lobby') {
        engine.pause();
        setSession((prev) => ({ ...prev, activeView: 'lobby' }));
      }
    };
  }, [backupNotice, engine, iosInstallOpen, quickAddSong, session.activeView, setlistModalOpen]);

  useEffect(() => {
    const onPopState = () => backHandlerRef.current?.();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const activeSong = useMemo(
    () => songs.find((s) => s.id === session.activeSongId) || null,
    [songs, session.activeSongId]
  );

  const activeSetlist = useMemo(
    () => setlists.find((sl) => sl.id === session.activeSetlistId) || null,
    [setlists, session.activeSetlistId]
  );

  const setlistSongs = useMemo(() => {
    if (!activeSetlist) return [];
    const map = new Map(songs.map((s) => [s.id, s]));
    return (activeSetlist.songIds || []).map((id) => map.get(id)).filter(Boolean);
  }, [activeSetlist, songs]);

  const activeSongStatus = activeSong ? offlineStatusMap[activeSong.id] : null;

  useEffect(() => {
    if (session.activeView !== 'player' || !activeSong) return;
    const key = `${activeSong.id}-${activeSong.tracksUpdatedAt || ''}`;
    if (loadedSongKeyRef.current === key) return;
    loadedSongKeyRef.current = key;
    engine.loadSong(activeSong, session.playbackPosition || 0);
  }, [session.activeView, activeSong, session.playbackPosition, engine]);

  const runSyncWithToken = useCallback(async (accessToken) => {
    if (!cloudUser) return;
    if (engine.isPlaying) engine.pause();

    try {
      const clickSettings = loadJSON(STORAGE_KEYS.CLICK, { volume: 0.7, pan: 0 });
      const res = await syncAllWithCloud({
        uid: cloudUser.uid,
        accessToken,
        localSongs: songsRef.current,
        localSetlists: setlistsRef.current,
        clickSettings,
        pendingDeletedSongIds: cloudMetaRef.current.pendingDeletedSongIds || [],
        pendingDeletedSetlistIds: cloudMetaRef.current.pendingDeletedSetlistIds || [],
        onProgress: setCloudProgress,
      });

      loadedSongKeyRef.current = '';
      setSongs(res.songs);
      setSetlists(res.setlists);
      if (res.clickSettings) saveJSON(STORAGE_KEYS.CLICK, res.clickSettings);

      const clearedSongs = new Set(res.clearedDeletedSongIds || []);
      const clearedSetlists = new Set(res.clearedDeletedSetlistIds || []);
      setCloudMeta((prev) => ({
        ...prev,
        lastSyncAt: res.authExpired ? prev.lastSyncAt : new Date().toISOString(),
        pendingDeletedSongIds: (prev.pendingDeletedSongIds || []).filter((id) => !clearedSongs.has(id)),
        pendingDeletedSetlistIds: (prev.pendingDeletedSetlistIds || []).filter((id) => !clearedSetlists.has(id)),
      }));

      if (activeSongIdRef.current && !res.songs.some((s) => s.id === activeSongIdRef.current)) {
        engine.stop();
        loadedSongKeyRef.current = '';
        setSession((prev) => ({
          ...prev,
          activeSongId: null,
          playbackPosition: 0,
          activeView: prev.activeView === 'player' ? 'songs' : prev.activeView,
        }));
      }

      await refreshStorageInfo();
      await refreshOfflineMap(res.songs);
      setDriveStatus(getDriveStatus());

      const metaChanged = res.metaPushed + res.metaPulled;
      const deletedCount = res.deletedLocalSongs + res.deletedRemoteSongs;
      const hasAnyChange =
        res.downloadedSongs > 0 ||
        res.uploadedSongs > 0 ||
        metaChanged > 0 ||
        deletedCount > 0 ||
        res.trashedDriveFiles > 0;
      const hasIssues =
        res.authExpired ||
        res.errors.length > 0 ||
        (res.missingMediaWarnings || []).length > 0;

      if (!hasAnyChange && !hasIssues) {
        notify('Todo ya estaba sincronizado.');
        return;
      }

      const stats = [
        { label: 'Bajadas', value: String(res.downloadedSongs) },
        { label: 'Subidas', value: String(res.uploadedSongs) },
        { label: 'Datos', value: String(metaChanged) },
      ];
      if (deletedCount > 0) {
        stats.push({ label: 'Borradas', value: String(deletedCount) });
      }

      setBackupNotice({
        kind: 'sync',
        variant: hasIssues ? 'warning' : 'success',
        badge: res.authExpired
          ? 'Sincronización pausada'
          : hasIssues
            ? 'Sincronización con avisos'
            : 'Sincronización lista',
        title: res.authExpired
          ? 'El permiso de Drive venció'
          : hasIssues
            ? 'Sincronización completada con avisos'
            : '¡Todo sincronizado!',
        subtitle: res.authExpired
          ? 'Se guardó el avance. Volvé a tocar Sincronizar para renovar tu cuenta de Google y terminar.'
          : hasIssues
            ? 'Revisá el detalle abajo antes de salir a ensayar o tocar.'
            : 'Tu biblioteca y los archivos .zip quedaron actualizados y listos para usar offline.',
        stats,
        missingAudio: res.missingMediaWarnings || [],
        note: res.errors.length > 0 ? res.errors.join(' · ') : '',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      setDriveStatus(getDriveStatus());
      notify(err?.message || 'Error al sincronizar con la nube.', 'error');
    } finally {
      setCloudBusy(false);
    }
  }, [cloudUser, engine, notify, refreshOfflineMap, refreshStorageInfo]);

  // Botón único: vincula o renueva Google Drive directo dentro del clic si hace falta y luego sincroniza
  const handleSyncNow = () => {
    if (!cloudUser || !isOnline || !isFirebaseConfigured) {
      notify('Iniciá sesión y conectate a internet para sincronizar.', 'error');
      return;
    }
    if (cloudBusy) return;

    const currentDrive = getDriveStatus();
    const shouldRequestDrive =
      currentDrive.configured &&
      (!currentDrive.linked || !cloudState.loaded || syncPlan.needsDriveAuth);

    if (shouldRequestDrive && !currentDrive.tokenActive) {
      setCloudBusy(true);
      setCloudProgress({ label: 'Conectando con Google Drive...', percent: 5 });
      requestDriveToken()
        .then((token) => {
          setDriveStatus(getDriveStatus());
          return runSyncWithToken(token);
        })
        .catch((err) => {
          setDriveStatus(getDriveStatus());
          notify(err?.message || 'No se pudo vincular Google Drive.', 'error');
          setCloudBusy(false);
        });
      return;
    }

    setCloudBusy(true);
    setCloudProgress({ label: 'Iniciando sincronización...', percent: 5 });
    const tokenPromise = currentDrive.tokenActive
      ? requestDriveToken()
      : Promise.resolve(null);

    tokenPromise
      .then((token) => runSyncWithToken(token))
      .catch((err) => {
        setDriveStatus(getDriveStatus());
        notify(err?.message || 'Error al sincronizar con la nube.', 'error');
        setCloudBusy(false);
      });
  };

  const handleChangeDriveAccount = () => {
    if (!isOnline) {
      notify('Necesitás conexión a internet para cambiar la cuenta de Drive.', 'error');
      return;
    }
    if (cloudBusy) return;
    requestDriveToken({ selectAccount: true })
      .then(() => {
        const next = getDriveStatus();
        setDriveStatus(next);
        notify(`Google Drive vinculado a ${next.email || 'tu cuenta'}.`);
      })
      .catch((err) => {
        setDriveStatus(getDriveStatus());
        notify(err?.message || 'No se pudo cambiar la cuenta de Google Drive.', 'error');
      });
  };

  const handleUnlinkDrive = () => {
    unlinkDrive({ revoke: true });
    setDriveStatus(getDriveStatus());
    notify('Google Drive desvinculado de este dispositivo.');
  };

  const handlePickDriveZip = () => {
    if (!isOnline) {
      notify('Necesitás conexión a internet para abrir Google Drive.', 'error');
      return;
    }
    if (cloudBusy) return;
    if (!isPickerConfigured()) {
      notify('Falta configurar VITE_GOOGLE_API_KEY para usar el selector de Drive.', 'error');
      return;
    }
    if (engine.isPlaying) engine.pause();

    setCloudBusy(true);
    setCloudProgress({ label: 'Abriendo Google Drive...', percent: 5 });
    requestDriveToken()
      .then(async (accessToken) => {
        setDriveStatus(getDriveStatus());
        const picked = await pickZipFromDrive({ accessToken });
        if (!picked) return;

        setCloudProgress({ label: `Descargando "${picked.name}"...`, percent: 15 });
        const blob = await downloadZipFromDrive({
          accessToken,
          fileId: picked.id,
          onDownloadProgress: (p) => setCloudProgress({
            label: `Descargando "${picked.name}"...`,
            percent: 15 + Math.round(p * 45),
          }),
        });

        const file = new File([blob], picked.name, { type: 'application/zip' });
        const res = await importBackupZip({
          file,
          mode: 'merge',
          currentSongs: songsRef.current,
          currentSetlists: setlistsRef.current,
          pickedDriveFile: picked,
          onProgress: ({ label, percent }) => setCloudProgress({
            label,
            percent: 60 + Math.round(percent * 0.4),
          }),
        });

        let finalSongs = res.songs;
        if (res.scope === 'single' && cloudUser && isOnline && isFirebaseConfigured) {
          const imported = finalSongs.find((s) => s.driveFileId === picked.id);
          if (imported) {
            try {
              const up = await uploadSongToCloud(cloudUser.uid, imported);
              finalSongs = finalSongs.map((s) => (s.id === up.song.id ? up.song : s));
              setCloudMeta((prev) => ({
                ...prev,
                lastSyncAt: new Date().toISOString(),
                pendingDeletedSongIds: (prev.pendingDeletedSongIds || []).filter((id) => id !== imported.id),
              }));
            } catch {
              // Queda local pendiente para el próximo Sincronizar
            }
          }
        }

        loadedSongKeyRef.current = '';
        setSongs(finalSongs);
        setSetlists(res.setlists);
        if (res.clickSettings) saveJSON(STORAGE_KEYS.CLICK, res.clickSettings);
        await refreshStorageInfo();
        await refreshOfflineMap(finalSongs);

        setBackupNotice({
          kind: 'import',
          variant: 'success',
          badge: 'Traído desde Drive',
          title: '¡Archivo .zip importado desde Drive!',
          subtitle:
            res.scope === 'single'
              ? 'La canción quedó lista offline y vinculada en la nube para el otro dispositivo.'
              : 'Se importó el respaldo. Tocá Sincronizar si querés subir las canciones por separado a Drive.',
          stats: [
            { label: 'Nuevas', value: `+${res.addedSongs}` },
            { label: 'Actualizadas', value: String(res.updatedSongs) },
            { label: 'Audios', value: String(res.audioRestored) },
          ],
          timestamp: new Date().toISOString(),
        });
      })
      .catch((err) => {
        setDriveStatus(getDriveStatus());
        notify(err?.message || 'Error al traer el .zip desde Google Drive.', 'error');
      })
      .finally(() => {
        setCloudBusy(false);
      });
  };

  const handleExportAllZip = async () => {
    setCloudBusy(true);
    try {
      const clickSettings = loadJSON(STORAGE_KEYS.CLICK, { volume: 0.7, pan: 0 });
      const res = await exportLibraryZip({
        songs,
        setlists,
        clickSettings,
        onProgress: setCloudProgress,
      });
      const hasMissing = res.missingAudio.length > 0;
      setBackupNotice({
        kind: 'export',
        variant: hasMissing ? 'warning' : 'success',
        badge: 'Exportación completa',
        title: hasMissing ? 'Respaldo exportado con faltantes' : '¡Respaldo .zip exportado!',
        subtitle: hasMissing
          ? 'Se descargó el archivo .zip, pero algunas pistas de audio no estaban en este dispositivo.'
          : 'El archivo .zip ya se descargó y quedó listo para guardar o pasar a otro dispositivo.',
        stats: [
          { label: 'Canciones', value: String(songs.length) },
          { label: 'Listas', value: String(setlists.length) },
          { label: 'Tamaño', value: formatBytes(res.sizeBytes || 0) },
        ],
        missingAudio: res.missingAudio,
        timestamp: new Date().toISOString(),
      });
    } catch {
      notify('No se pudo generar el archivo .zip.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleExportSingleZip = async (song) => {
    setCloudBusy(true);
    try {
      const res = await exportSingleSongZip({ song, onProgress: setCloudProgress });
      const hasMissing = res.missingAudio.length > 0;
      setBackupNotice({
        kind: 'export',
        variant: hasMissing ? 'warning' : 'success',
        badge: 'Canción exportada',
        title: hasMissing
          ? `"${song.title}" exportada con faltantes`
          : `¡"${song.title}" exportada!`,
        subtitle: 'El respaldo individual .zip ya se descargó en tu dispositivo.',
        stats: [
          { label: 'Pistas', value: String((song.tracks || []).length) },
          { label: 'Tamaño', value: formatBytes(res.sizeBytes || 0) },
        ],
        missingAudio: res.missingAudio,
        timestamp: new Date().toISOString(),
      });
    } catch {
      notify('Error al exportar la canción.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleImportZip = async (file, mode) => {
    setCloudBusy(true);
    try {
      const res = await importBackupZip({
        file,
        mode,
        currentSongs: songs,
        currentSetlists: setlists,
        onProgress: setCloudProgress,
      });
      loadedSongKeyRef.current = '';
      setSongs(res.songs);
      setSetlists(res.setlists);
      if (res.clickSettings) saveJSON(STORAGE_KEYS.CLICK, res.clickSettings);
      await refreshStorageInfo();
      await refreshOfflineMap(res.songs);
      setBackupNotice({
        kind: 'import',
        variant: 'success',
        badge: mode === 'replace' && res.scope !== 'single' ? 'Biblioteca reemplazada' : 'Importación lista',
        title: '¡Archivo .zip importado!',
        subtitle:
          res.scope === 'single'
            ? 'La canción y sus archivos locales ya quedaron cargados en este dispositivo.'
            : 'Tus canciones, pistas locales y listas ya quedaron actualizadas para usar offline.',
        stats: [
          { label: 'Nuevas', value: `+${res.addedSongs}` },
          { label: 'Actualizadas', value: String(res.updatedSongs) },
          { label: 'Audios', value: String(res.audioRestored) },
        ],
        note: 'Los archivos pesados quedan guardados en IndexedDB. Si tenés sesión iniciada, tocá Sincronizar para respaldarlos en Google Drive.',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      notify(err?.message || 'Error al importar el respaldo .zip.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const openSong = (songId, setlistId = null) => {
    const startPos = songId === session.activeSongId ? session.playbackPosition || 0 : 0;
    loadedSongKeyRef.current = '';
    navigate('player', { activeSongId: songId, activeSetlistId: setlistId, playbackPosition: startPos });
  };

  const handleSaveSong = (savedSong) => {
    const existing = songsRef.current.find((s) => s.id === savedSong.id);
    const nextSig = computeTracksSignature(savedSong.tracks);
    const prevSig = existing?.tracksSignature || (existing ? computeTracksSignature(existing.tracks) : '');
    const enrichedSong = {
      ...savedSong,
      deleted: false,
      tracksSignature: nextSig,
      driveFileId: existing?.driveFileId || undefined,
      driveZipName: existing?.driveZipName || undefined,
      driveUpdatedAt: existing?.driveUpdatedAt || undefined,
      syncedAt: existing?.syncedAt || undefined,
    };

    setSongs((prev) => {
      const exists = prev.some((s) => s.id === enrichedSong.id);
      return exists ? prev.map((s) => (s.id === enrichedSong.id ? enrichedSong : s)) : [...prev, enrichedSong];
    });
    setCloudMeta((prev) => ({
      ...prev,
      pendingDeletedSongIds: (prev.pendingDeletedSongIds || []).filter((id) => id !== enrichedSong.id),
    }));
    setDraft(DEFAULT_DRAFT);
    loadedSongKeyRef.current = '';
    notify('Canción guardada en este dispositivo.');
    navigate('player', { activeSongId: enrichedSong.id, activeSetlistId: null, playbackPosition: 0 });
    refreshStorageInfo();

    // Solo sube metadatos al instante si la canción ya tiene su .zip en Drive y no cambiaron sus pistas
    if (
      cloudUser &&
      isOnline &&
      cloudMeta.autoSync &&
      isFirebaseConfigured &&
      enrichedSong.driveFileId &&
      nextSig === prevSig
    ) {
      uploadSongToCloud(cloudUser.uid, enrichedSong)
        .then((res) => {
          setSongs((prev) => prev.map((s) => (s.id === res.song.id ? res.song : s)));
          setCloudMeta((prev) => ({ ...prev, lastSyncAt: new Date().toISOString() }));
        })
        .catch(() => {});
    }
  };

  const handleEditSong = (songId) => {
    const target = songs.find((s) => s.id === songId);
    if (!target) return;
    engine.pause();
    setDraft({
      ...DEFAULT_DRAFT,
      ...target,
      tags: Array.isArray(target.tags) ? target.tags.join(', ') : (target.tags || ''),
    });
    navigate('creator');
  };

  const handleUpdateSongMeta = useCallback((songId, patch) => {
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
      )
    );
  }, []);

  const handleDeleteSong = async (songId) => {
    const target = songsRef.current.find((s) => s.id === songId);
    if (target) {
      const remainingSongs = songsRef.current.filter((s) => s.id !== songId);
      const stillUsedKeys = new Set();
      remainingSongs.forEach((s) => {
        (s.tracks || []).forEach((tr) => {
          if (tr.type === 'audio') stillUsedKeys.add(tr.storageKey || tr.id);
        });
      });

      const blobKeys = (target.tracks || [])
        .filter((t) => t.type === 'audio')
        .map((t) => t.storageKey || t.id)
        .filter((k) => k && !stillUsedKeys.has(k));

      if (blobKeys.length) await deleteAudioBlobs(blobKeys);

      if (cloudUser && isFirebaseConfigured) {
        if (isOnline) {
          try {
            const token = hasValidDriveToken() ? await requestDriveToken() : null;
            await deleteSongFromCloud(cloudUser.uid, target, { accessToken: token });
            setDriveStatus(getDriveStatus());
          } catch {
            setCloudMeta((prev) => ({
              ...prev,
              pendingDeletedSongIds: Array.from(new Set([...(prev.pendingDeletedSongIds || []), songId])),
            }));
          }
        } else {
          setCloudMeta((prev) => ({
            ...prev,
            pendingDeletedSongIds: Array.from(new Set([...(prev.pendingDeletedSongIds || []), songId])),
          }));
        }
      }
    }

    setSongs((prev) => prev.filter((s) => s.id !== songId));
    setSetlists((prev) =>
      prev.map((sl) => ({
        ...sl,
        songIds: (sl.songIds || []).filter((id) => id !== songId),
        updatedAt: new Date().toISOString(),
      }))
    );
    if (session.activeSongId === songId) {
      engine.stop();
      loadedSongKeyRef.current = '';
      setSession((prev) => ({ ...prev, activeSongId: null, playbackPosition: 0, activeView: 'songs' }));
    }
    await refreshStorageInfo();
    notify(
      cloudUser
        ? 'Canción eliminada. El cambio espejo se reflejará al sincronizar.'
        : 'Canción eliminada.'
    );
  };

  const handleSaveSetlist = (payload) => {
    const record = { ...payload, id: payload.id || makeId('sl'), updatedAt: new Date().toISOString() };
    setSetlists((prev) => {
      const exists = prev.some((sl) => sl.id === record.id);
      return exists ? prev.map((sl) => (sl.id === record.id ? record : sl)) : [...prev, record];
    });
    setCloudMeta((prev) => ({
      ...prev,
      pendingDeletedSetlistIds: (prev.pendingDeletedSetlistIds || []).filter((id) => id !== record.id),
    }));
    setSetlistModalOpen(false);
    setEditingSetlist(null);
    notify('Lista guardada.');
    navigate('setlists');
  };

  const handleDeleteSetlist = (id) => {
    setSetlists((prev) => prev.filter((sl) => sl.id !== id));
    if (cloudUser && isFirebaseConfigured) {
      if (isOnline) {
        deleteSetlistFromCloud(cloudUser.uid, id).catch(() => {
          setCloudMeta((prev) => ({
            ...prev,
            pendingDeletedSetlistIds: Array.from(new Set([...(prev.pendingDeletedSetlistIds || []), id])),
          }));
        });
      } else {
        setCloudMeta((prev) => ({
          ...prev,
          pendingDeletedSetlistIds: Array.from(new Set([...(prev.pendingDeletedSetlistIds || []), id])),
        }));
      }
    }
  };

  const handleAddToSetlist = (setlistId, songId) => {
    setSetlists((prev) =>
      prev.map((sl) =>
        sl.id === setlistId && !sl.songIds.includes(songId)
          ? { ...sl, songIds: [...sl.songIds, songId], updatedAt: new Date().toISOString() }
          : sl
      )
    );
    notify('Canción agregada a la lista.');
  };

  const handleRemoveFromSetlist = (setlistId, songId) => {
    setSetlists((prev) =>
      prev.map((sl) =>
        sl.id === setlistId
          ? { ...sl, songIds: sl.songIds.filter((id) => id !== songId), updatedAt: new Date().toISOString() }
          : sl
      )
    );
    notify('Canción quitada de la lista.');
  };

  const handleCreateSetlistWithSong = (songId) => {
    setQuickAddSong(null);
    setEditingSetlist({ id: null, name: '', notes: '', songIds: [songId] });
    setSetlistModalOpen(true);
  };

  const handleRequestPersist = async () => {
    const granted = await requestPersistentStorage();
    await refreshStorageInfo();
    notify(
      granted
        ? 'Almacenamiento persistente activado.'
        : 'El navegador no concedió persistencia automática (usá el respaldo .zip).',
      granted ? 'info' : 'error'
    );
  };

  const wrapAuth = async (fn, successMsg) => {
    setCloudBusy(true);
    try {
      await fn();
      notify(successMsg);
    } catch (err) {
      notify(err?.message || 'Error de autenticación.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  return (
    <div className={`app-shell theme-${session.themeMode}`}>
      <SidebarNav
        activeView={session.activeView}
        songCount={songs.length}
        setlistCount={setlists.length}
        pendingOfflineCount={navCloudBadge}
        themeMode={session.themeMode}
        onToggleTheme={() =>
          setSession((prev) => ({
            ...prev,
            themeMode: prev.themeMode === 'night' ? 'desktop' : 'night',
          }))
        }
        onNavigate={(view) => {
          if (view !== 'player') engine.pause();
          navigate(view);
        }}
        onNewSetlist={() => { setEditingSetlist(null); setSetlistModalOpen(true); }}
      />

      <main className="app-main">
        {session.activeView === 'lobby' && (
          <LobbyView
            songs={songs}
            setlists={setlists}
            lastSong={activeSong}
            lastPosition={session.playbackPosition}
            isOnline={isOnline}
            cloudUser={cloudUser}
            storagePersisted={storageInfo.persisted}
            offlineSummary={offlineSummary}
            syncPendingCount={cloudUser && cloudState.loaded ? syncPlan.pendingTotal : 0}
            canShowInstall={install.canShowInstall}
            onInstallApp={handleInstallApp}
            onCreate={() => navigate('creator')}
            onOpenSetlistModal={() => { setEditingSetlist(null); setSetlistModalOpen(true); }}
            onViewSongs={() => navigate('songs')}
            onViewSetlists={() => navigate('setlists')}
            onOpenSync={() => navigate('sync')}
            onOpenSong={(id) => openSong(id)}
            onQuickAddToSetlist={setQuickAddSong}
            onResumeLast={() => activeSong && openSong(activeSong.id, session.activeSetlistId)}
          />
        )}

        {session.activeView === 'creator' && (
          <CreatorView
            draft={draft}
            onDraftChange={setDraft}
            onSaveSong={handleSaveSong}
            onDiscardDraft={() => { setDraft(DEFAULT_DRAFT); notify('Borrador reiniciado.'); }}
            onNotify={notify}
          />
        )}

        {session.activeView === 'songs' && (
          <SongsListView
            songs={songs}
            offlineStatusMap={offlineStatusMap}
            cloudUser={cloudUser}
            isOnline={isOnline}
            onOpenSong={(id) => openSong(id)}
            onEditSong={handleEditSong}
            onDeleteSong={handleDeleteSong}
            onQuickAddToSetlist={setQuickAddSong}
            onGoToSync={() => navigate('sync')}
            onExportSongZip={handleExportSingleZip}
            onCreate={() => navigate('creator')}
          />
        )}

        {session.activeView === 'setlists' && (
          <SetlistsView
            setlists={setlists}
            songs={songs}
            onCreateSetlist={() => { setEditingSetlist(null); setSetlistModalOpen(true); }}
            onEditSetlist={(sl) => { setEditingSetlist(sl); setSetlistModalOpen(true); }}
            onDeleteSetlist={handleDeleteSetlist}
            onPlayFromSetlist={(slId, songId) => openSong(songId, slId)}
          />
        )}

        {session.activeView === 'sync' && (
          <SyncView
            songs={songs}
            setlists={setlists}
            offlineSummary={offlineSummary}
            storageInfo={storageInfo}
            isOnline={isOnline}
            firebaseReady={isFirebaseConfigured}
            cloudUser={cloudUser}
            cloudBusy={cloudBusy}
            cloudProgress={cloudProgress}
            cloudMeta={cloudMeta}
            cloudStateLoaded={cloudState.loaded}
            syncPlan={syncPlan}
            driveStatus={driveStatus}
            onRequestPersist={handleRequestPersist}
            onToggleAutoSync={(val) => setCloudMeta((prev) => ({ ...prev, autoSync: val }))}
            onSignInGoogle={() => wrapAuth(loginWithGoogle, 'Sesión iniciada con Google.')}
            onSignInEmail={(e, p) => wrapAuth(() => loginWithEmail(e, p), 'Sesión iniciada.')}
            onSignUpEmail={(e, p) => wrapAuth(() => registerWithEmail(e, p), 'Cuenta creada e iniciada.')}
            onSignOut={() => wrapAuth(logoutCloud, 'Sesión cerrada.')}
            onSyncNow={handleSyncNow}
            onChangeDriveAccount={handleChangeDriveAccount}
            onUnlinkDrive={handleUnlinkDrive}
            onPickDriveZip={handlePickDriveZip}
            onExportAllZip={handleExportAllZip}
            onImportZip={handleImportZip}
          />
        )}

        {session.activeView === 'player' && (
          <>
            {activeSongStatus && !activeSongStatus.isFullyOffline && (
              <div className="panel download-banner">
                <div className="panel-head-row">
                  <span>Faltan archivos locales de audio o MIDI para esta canción. Sincronizá desde Nube o importá tu .zip.</span>
                  <button
                    className="btn-outline sm"
                    onClick={() => { engine.pause(); navigate('sync'); }}
                  >
                    Ir a Nube
                  </button>
                </div>
              </div>
            )}
            <PlayerView
              song={activeSong}
              activeSetlist={activeSetlist}
              setlistSongs={setlistSongs}
              engine={engine}
              mixerLayout={session.mixerLayout}
              onToggleMixerLayout={() =>
                setSession((prev) => ({
                  ...prev,
                  mixerLayout: prev.mixerLayout === 'horizontal' ? 'vertical' : 'horizontal',
                }))
              }
              onBack={() => { engine.pause(); navigate('songs'); }}
              onEditSong={handleEditSong}
              onUpdateSongMeta={handleUpdateSongMeta}
              onSelectSong={(id) => openSong(id, session.activeSetlistId)}
            />
          </>
        )}
      </main>

      <AddToSetlistModal
        song={quickAddSong}
        setlists={setlists}
        onAdd={handleAddToSetlist}
        onRemove={handleRemoveFromSetlist}
        onCreateNewWithSong={handleCreateSetlistWithSong}
        onClose={() => setQuickAddSong(null)}
      />

      <SetlistModal
        open={setlistModalOpen}
        initialSetlist={editingSetlist}
        songs={songs}
        onSave={handleSaveSetlist}
        onClose={() => { setSetlistModalOpen(false); setEditingSetlist(null); }}
      />

      <IosInstallModal open={iosInstallOpen} onClose={() => setIosInstallOpen(false)} />
      <BackupResultModal notice={backupNotice} onClose={() => setBackupNotice(null)} />

      <ToastNotice toast={toast} />
    </div>
  );
}
