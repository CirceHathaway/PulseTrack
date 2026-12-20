import { useRef, useState } from 'react';
import { formatBytes } from '../utils/textUtils';
import { ConfirmModal } from '../components/ConfirmModal';

export function SyncView({
  songs,
  setlists,
  offlineSummary,
  storageInfo,
  isOnline,
  firebaseReady,
  cloudUser,
  cloudBusy,
  cloudProgress,
  cloudMeta,
  onRequestPersist,
  onToggleAutoSync,
  onSignInGoogle,
  onSignInEmail,
  onSignUpEmail,
  onSignOut,
  onSyncNow,
  onExportAllZip,
  onImportZip,
}) {
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [importMode, setImportMode] = useState('merge');
  const [pendingReplaceFile, setPendingReplaceFile] = useState(null);
  const fileInputRef = useRef(null);

  const handleAuthSubmit = (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    if (authMode === 'login') onSignInEmail(email, password);
    else onSignUpEmail(email, password);
  };

  const handleFileSelected = (file) => {
    if (!file) return;
    if (importMode === 'replace') {
      setPendingReplaceFile(file);
    } else {
      onImportZip(file, 'merge');
    }
  };

  const lastSyncLabel = cloudMeta?.lastSyncAt
    ? new Date(cloudMeta.lastSyncAt).toLocaleString('es-AR')
    : 'Nunca';

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>Nube y Respaldo</h1>
          <small className="muted">
            Metadatos en Firestore (liviano) · Audios y MIDI por archivo `.zip`
          </small>
        </div>
        <span className={`pill ${isOnline ? 'audio' : 'warn-pill'}`}>
          {isOnline ? '● Online' : '○ Sin conexión'}
        </span>
      </div>

      {cloudBusy && (
        <div className="panel progress-panel">
          <div className="panel-head-row">
            <strong>{cloudProgress?.label || 'Procesando...'}</strong>
            <span className="cyan-text">{cloudProgress?.percent ?? 0}%</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, cloudProgress?.percent ?? 0))}%` }}
            />
          </div>
        </div>
      )}

      {/* 1) Estado Local y storage.persist() */}
      <div className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Almacenamiento en este dispositivo</h2>
            <small className="muted">
              Las pistas se guardan en <code>IndexedDB</code> para reproducirse sin latencia ni internet.
            </small>
          </div>
          {!storageInfo.persisted && storageInfo.supported && (
            <button className="btn-outline sm" onClick={onRequestPersist}>
              Activar persistencia
            </button>
          )}
        </div>

        <div className="stats-row">
          <div className="stat-card">
            <strong className={storageInfo.persisted ? 'ok-text' : 'amber-text'}>
              {storageInfo.persisted ? 'Protegido' : 'Estándar'}
            </strong>
            <span>storage.persist()</span>
          </div>
          <div className="stat-card">
            <strong>{offlineSummary.readyCount} / {songs.length}</strong>
            <span>Con pistas locales</span>
          </div>
          <div className="stat-card">
            <strong className={offlineSummary.pendingCount > 0 ? 'amber-text' : ''}>
              {offlineSummary.pendingCount}
            </strong>
            <span>Falta importar .zip</span>
          </div>
          <div className="stat-card">
            <strong>{formatBytes(storageInfo.usage)}</strong>
            <span>Usado ({storageInfo.quota ? `de ${formatBytes(storageInfo.quota)}` : 'estimado'})</span>
          </div>
        </div>
      </div>

      {/* 2) Metadatos en la Nube (Auth + Firestore) */}
      <div className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Metadatos en la nube (Firestore)</h2>
            <small className="muted">
              Solo texto y ajustes (títulos, tonos, capo, BPM, metrónomo, notas y listas) · Última sync: {lastSyncLabel}
            </small>
          </div>
        </div>

        {!firebaseReady ? (
          <div className="info-box">
            <p>
              <strong>Faltan las claves de Firebase en <code>.env</code>.</strong> Mientras tanto,
              <strong> Local + Respaldo .zip + storage.persist()</strong> ya funciona completo.
            </p>
            <small className="muted">
              Definí <code>VITE_FIREBASE_API_KEY</code>, <code>VITE_FIREBASE_AUTH_DOMAIN</code>,{' '}
              <code>VITE_FIREBASE_PROJECT_ID</code> y <code>VITE_FIREBASE_APP_ID</code> en tu <code>.env</code> y
              en Netlify. No necesitás <code>STORAGE_BUCKET</code>.
            </small>
          </div>
        ) : !cloudUser ? (
          <div className="cloud-auth-grid">
            <div className="auth-col">
              <p className="muted">
                Iniciá sesión para mantener sincronizados los datos de tus canciones y listas entre PC y
                celular sin ocupar espacio con audios.
              </p>
              <button
                className="btn-primary lg"
                onClick={onSignInGoogle}
                disabled={cloudBusy || !isOnline}
              >
                Entrar con Google
              </button>
            </div>

            <form className="auth-col auth-form" onSubmit={handleAuthSubmit}>
              <div className="inline-input">
                <button
                  type="button"
                  className={`btn-outline sm ${authMode === 'login' ? 'active-chip' : ''}`}
                  onClick={() => setAuthMode('login')}
                >
                  Ingresar
                </button>
                <button
                  type="button"
                  className={`btn-outline sm ${authMode === 'register' ? 'active-chip' : ''}`}
                  onClick={() => setAuthMode('register')}
                >
                  Crear cuenta
                </button>
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Tu correo"
                required
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Contraseña (mín. 6 caracteres)"
                minLength={6}
                required
              />
              <button
                type="submit"
                className="btn-outline"
                disabled={cloudBusy || !isOnline}
              >
                {authMode === 'login' ? 'Iniciar sesión' : 'Registrarme'}
              </button>
            </form>
          </div>
        ) : (
          <div className="cloud-signed-box">
            <div className="panel-head-row">
              <div>
                <strong>Sesión activa: {cloudUser.email}</strong>
                <small className="muted block">
                  {songs.length} canciones · {setlists.length} listas · 0 audios subidos a Firestore
                </small>
              </div>
              <button className="btn-ghost sm" onClick={onSignOut} disabled={cloudBusy}>
                Cerrar sesión
              </button>
            </div>

            <div className="cloud-actions-row">
              <button
                className="btn-primary lg"
                onClick={onSyncNow}
                disabled={cloudBusy || !isOnline}
              >
                ↻ Sincronizar metadatos
              </button>
            </div>

            <label className="check-chip sync-toggle">
              <input
                type="checkbox"
                checked={Boolean(cloudMeta?.autoSync)}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
              />
              Sincronizar metadatos automáticamente al abrir la app o volver internet (sin audios ni notas MIDI)
            </label>
          </div>
        )}
      </div>

      {/* 3) Respaldo portátil .zip */}
      <div className="panel">
        <h2>Audios y notas MIDI (`.zip`)</h2>
        <p className="muted">
          Los archivos de audio y las pistas MIDI no se suben a Firestore. Exportalos en un `.zip` y
          cargalos manualmente en cada dispositivo donde quieras reproducirlos.
        </p>

        <div className="backup-grid">
          <div className="backup-card">
            <strong>Exportar biblioteca completa</strong>
            <small className="muted">
              Empaqueta metadatos, notas MIDI, listas y todos los audios locales en un único archivo.
            </small>
            <button
              className="btn-primary"
              onClick={onExportAllZip}
              disabled={cloudBusy || songs.length === 0}
            >
              Exportar todo (.zip)
            </button>
          </div>

          <div className="backup-card">
            <strong>Importar respaldo (.zip)</strong>
            <div className="inline-input wrap">
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value)}
                aria-label="Modo de importación"
              >
                <option value="merge">Fusionar (conserva datos nuevos)</option>
                <option value="replace">Reemplazar toda la biblioteca</option>
              </select>
              <button
                className="btn-outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={cloudBusy}
              >
                Elegir archivo .zip
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(pendingReplaceFile)}
        title="Reemplazar biblioteca"
        message="Esta acción borra las canciones y audios locales actuales antes de importar el respaldo .zip. ¿Querés continuar?"
        confirmLabel="Sí, reemplazar"
        danger
        onCancel={() => setPendingReplaceFile(null)}
        onConfirm={() => {
          const f = pendingReplaceFile;
          setPendingReplaceFile(null);
          onImportZip(f, 'replace');
        }}
      />
    </section>
  );
}
