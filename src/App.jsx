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
import { exportLibraryZip, exportSingleSongZip, importBackupZip } from './utils/backupZip';
import {
  deleteSetlistFromCloud,
  deleteSongFromCloud,
  loginWithEmail,
  loginWithGoogle,
  logoutCloud,
  registerWithEmail,
  subscribeAuth,
  syncAllWithCloud,
  uploadSongToCloud,
} from './utils/cloudSync';
import { makeId } from './utils/textUtils';
import { SidebarNav } from './components/SidebarNav';
import { SetlistModal } from './components/SetlistModal';
import { AddToSetlistModal } from './components/AddToSetlistModal';
import { ToastNotice } from './components/ToastNotice';
import { IosInstallModal } from './components/IosInstallModal';
import { LobbyView } from './views/LobbyView';
import { CreatorView } from './views/CreatorView';
import { SongsListView } from './views/SongsListView';
import { SetlistsView } from './views/SetlistsView';
import { PlayerView } from './views/PlayerView';
import { SyncView } from './views/SyncView';
import { formatBytes, makeId } from './utils/textUtils';
import { BackupResultModal } from './components/BackupResultModal';

export default function App() {
  const [songs, setSongs] = useState(() => loadJSON(STORAGE_KEYS.SONGS, []));
  const [setlists, setSetlists] = useState(() => loadJSON(STORAGE_KEYS.SETLISTS, []));
  const [draft, setDraft] = useState(() => loadJSON(STORAGE_KEYS.DRAFT, DEFAULT_DRAFT));
  const [cloudMeta, setCloudMeta] = useState(() => ({
    lastSyncAt: null,
    autoSync: true,
    ...loadJSON(STORAGE_KEYS.CLOUD, {}),
  }));
  const [session, setSession] = useState(() => {
    const saved = loadJSON(STORAGE_KEYS.SESSION, {});
    const safeView =
      saved?.activeView && saved.activeView !== 'gestures' ? saved.activeView : 'lobby';
    return {
      activeView: 'lobby',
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
  const [storageInfo, setStorageInfo] = useState({
    supported: false,
    persisted: false,
    usage: 0,
    quota: 0,
    percent: 0,
  });
  const [offlineStatusMap, setOfflineStatusMap] = useState({});

  const [setlistModalOpen, setSetlistModalOpen] = useState(false);
  const [editingSetlist, setEditingSetlist] = useState(null);
  const [quickAddSong, setQuickAddSong] = useState(null);
  const [iosInstallOpen, setIosInstallOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const loadedSongKeyRef = useRef('');
  const autoSyncRanRef = useRef(false);
  const songsRef = useRef(songs);
  const setlistsRef = useRef(setlists);
  const backHandlerRef = useRef(null);

  const install = useInstallPrompt();

  useEffect(() => { songsRef.current = songs; }, [songs]);
  useEffect(() => { setlistsRef.current = setlists; }, [setlists]);

  const notify = useCallback((text, kind = 'info') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 3000);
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
    const keys = new Set(await listAudioKeys());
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

  const offlineSummary = useMemo(() => {
    const readyCount = songs.filter((s) => offlineStatusMap[s.id]?.isFullyOffline).length;
    return {
      readyCount,
      pendingCount: Math.max(0, songs.length - readyCount),
    };
  }, [songs, offlineStatusMap]);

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

  // Mantiene soporte para el botón/gesto Atrás del celular sin registrar gestos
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

  const handleSyncNow = useCallback(async ({ silent = false } = {}) => {
    if (!cloudUser || !isOnline || !isFirebaseConfigured) {
      if (!silent) notify('Iniciá sesión y conectate a internet para sincronizar.', 'error');
      return;
    }
    setCloudBusy(true);
    setCloudProgress({ label: 'Iniciando sincronización...', percent: 5 });
    try {
      const clickSettings = loadJSON(STORAGE_KEYS.CLICK, { volume: 0.7, pan: 0 });
      const res = await syncAllWithCloud({
        uid: cloudUser.uid,
        localSongs: songsRef.current,
        localSetlists: setlistsRef.current,
        clickSettings,
        onProgress: setCloudProgress,
      });
      setSongs(res.songs);
      setSetlists(res.setlists);
      if (res.clickSettings) saveJSON(STORAGE_KEYS.CLICK, res.clickSettings);
      setCloudMeta((prev) => ({ ...prev, lastSyncAt: new Date().toISOString() }));
      await refreshOfflineMap(res.songs);
      if (res.errors.length) {
        notify(`Sync parcial: ${res.errors[0]}`, 'error');
      } else if (!silent) {
        notify(`Metadatos sincronizados (↑ ${res.pushedSongs} subidas, ↓ ${res.pulledSongs} actualizadas).`);
      }
    } catch (err) {
      if (!silent) notify(err?.message || 'Error al sincronizar con Firestore.', 'error');
    } finally {
      setCloudBusy(false);
    }
  }, [cloudUser, isOnline, notify, refreshOfflineMap]);

  useEffect(() => {
    if (!cloudUser || !isOnline || !cloudMeta.autoSync || !isFirebaseConfigured) {
      autoSyncRanRef.current = false;
      return;
    }
    if (autoSyncRanRef.current) return;
    autoSyncRanRef.current = true;
    handleSyncNow({ silent: true });
  }, [cloudUser, isOnline, cloudMeta.autoSync, handleSyncNow]);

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
        note: 'Los archivos pesados quedan guardados en IndexedDB y no consumen espacio en Firestore.',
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
    setSongs((prev) => {
      const exists = prev.some((s) => s.id === savedSong.id);
      return exists ? prev.map((s) => (s.id === savedSong.id ? savedSong : s)) : [...prev, savedSong];
    });
    setDraft(DEFAULT_DRAFT);
    loadedSongKeyRef.current = '';
    notify('Canción guardada en este dispositivo.');
    navigate('player', { activeSongId: savedSong.id, activeSetlistId: null, playbackPosition: 0 });
    refreshStorageInfo();

    if (cloudUser && isOnline && cloudMeta.autoSync && isFirebaseConfigured) {
      uploadSongToCloud(cloudUser.uid, savedSong)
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
    const target = songs.find((s) => s.id === songId);
    if (target) {
      const blobKeys = (target.tracks || []).filter((t) => t.type === 'audio').map((t) => t.storageKey || t.id);
      await deleteAudioBlobs(blobKeys);
      if (cloudUser && isOnline && isFirebaseConfigured) {
        deleteSongFromCloud(cloudUser.uid, songId).catch(() => {});
      }
    }
    setSongs((prev) => prev.filter((s) => s.id !== songId));
    setSetlists((prev) =>
      prev.map((sl) => ({
        ...sl,
        songIds: sl.songIds.filter((id) => id !== songId),
        updatedAt: new Date().toISOString(),
      }))
    );
    if (session.activeSongId === songId) {
      engine.stop();
      loadedSongKeyRef.current = '';
      setSession((prev) => ({ ...prev, activeSongId: null, playbackPosition: 0, activeView: 'songs' }));
    }
    await refreshStorageInfo();
    notify('Canción eliminada.');
  };

  const handleSaveSetlist = (payload) => {
    const record = { ...payload, id: payload.id || makeId('sl'), updatedAt: new Date().toISOString() };
    setSetlists((prev) => {
      const exists = prev.some((sl) => sl.id === record.id);
      return exists ? prev.map((sl) => (sl.id === record.id ? record : sl)) : [...prev, record];
    });
    setSetlistModalOpen(false);
    setEditingSetlist(null);
    notify('Lista guardada.');
    navigate('setlists');
  };

  const handleDeleteSetlist = (id) => {
    setSetlists((prev) => prev.filter((sl) => sl.id !== id));
    if (cloudUser && isOnline && isFirebaseConfigured) {
      deleteSetlistFromCloud(cloudUser.uid, id).catch(() => {});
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
        pendingOfflineCount={offlineSummary.pendingCount}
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
            onRequestPersist={handleRequestPersist}
            onToggleAutoSync={(val) => setCloudMeta((prev) => ({ ...prev, autoSync: val }))}
            onSignInGoogle={() => wrapAuth(loginWithGoogle, 'Sesión iniciada con Google.')}
            onSignInEmail={(e, p) => wrapAuth(() => loginWithEmail(e, p), 'Sesión iniciada.')}
            onSignUpEmail={(e, p) => wrapAuth(() => registerWithEmail(e, p), 'Cuenta creada e iniciada.')}
            onSignOut={() => wrapAuth(logoutCloud, 'Sesión cerrada.')}
            onSyncNow={() => handleSyncNow({ silent: false })}
            onExportAllZip={handleExportAllZip}
            onImportZip={handleImportZip}
          />
        )}

        {session.activeView === 'player' && (
          <>
            {activeSongStatus && !activeSongStatus.isFullyOffline && (
              <div className="panel download-banner">
                <div className="panel-head-row">
                  <span>Faltan archivos locales de audio o MIDI para esta canción. Importá tu respaldo .zip.</span>
                  <button
                    className="btn-outline sm"
                    onClick={() => { engine.pause(); navigate('sync'); }}
                  >
                    Ir a Respaldo .zip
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
