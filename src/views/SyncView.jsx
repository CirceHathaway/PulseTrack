import { useRef, useState } from 'react';
import { formatBytes } from '../utils/textUtils';
import { ConfirmModal } from '../components/ConfirmModal';

function buildPendingParts(syncPlan) {
  const parts = [];
  if (syncPlan?.downloadCount > 0) parts.push(`${syncPlan.downloadCount} para bajar`);
  if (syncPlan?.uploadCount > 0) parts.push(`${syncPlan.uploadCount} para subir`);
  if (syncPlan?.deleteCount > 0) parts.push(`${syncPlan.deleteCount} para borrar`);
  if (syncPlan?.metaCount > 0) {
    parts.push(`${syncPlan.metaCount} ${syncPlan.metaCount === 1 ? 'cambio de datos' : 'cambios de datos'}`);
  }
  return parts;
}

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
  cloudStateLoaded,
  syncPlan,
  driveStatus,
  onRequestPersist,
  onToggleAutoSync,
  onSignInGoogle,
  onSignInEmail,
  onSignUpEmail,
  onSignOut,
  onSyncNow,
  onChangeDriveAccount,
  onUnlinkDrive,
  onPickDriveZip,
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

  const pendingParts = buildPendingParts(syncPlan);
  const hasPending = Boolean(syncPlan?.pendingTotal > 0);

  let driveHintText = '';
  let driveHintClass = 'muted';
  if (cloudUser) {
    if (!driveStatus?.configured) {
      driveHintText = 'Falta configurar VITE_GOOGLE_CLIENT_ID para habilitar Google Drive (podés sincronizar solo metadatos).';
      driveHintClass = 'amber-text';
    } else if (!driveStatus.linked) {
      driveHintText = 'Al tocar Sincronizar, se vinculará tu Google Drive.';
      driveHintClass = 'amber-text';
    } else if (!driveStatus.tokenActive && syncPlan?.needsDriveAuth) {
      driveHintText = `Drive vinculado (${driveStatus.email}) · Te pedirá confirmar tu cuenta de Google.`;
      driveHintClass = 'amber-text';
    } else if (!driveStatus.tokenActive) {
      driveHintText = `Drive vinculado (${driveStatus.email}) · Solo te pedirá confirmar si hay archivos .zip.`;
      driveHintClass = 'muted';
    } else {
      driveHintText = `Google Drive conectado (${driveStatus.email}).`;
      driveHintClass = 'ok-text';
    }
  }

  return (
    <section className="view-stack">
      <div className="view-header">
        <div>
          <h1>Nube y Respaldo</h1>
          <small className="muted">
            Audios y MIDI en Google Drive (.zip) · Índice y datos en Firestore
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
            <span>Sin audio local</span>
          </div>
          <div className="stat-card">
            <strong>{formatBytes(storageInfo.usage)}</strong>
            <span>Usado ({storageInfo.quota ? `de ${formatBytes(storageInfo.quota)}` : 'estimado'})</span>
          </div>
        </div>
      </div>

      {/* 2) Nube y Sincronización (Firestore + Google Drive) */}
      <div className="panel">
        <div className="panel-head-row">
          <div>
            <h2>Sincronización en la nube</h2>
            <small className="muted">
              Última sync: {lastSyncLabel} · Modo espejo (los borrados van a la papelera de Drive por 30 días)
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
              Definí las variables de Firebase y Google Drive en tu <code>.env</code> y en Netlify.
            </small>
          </div>
        ) : !cloudUser ? (
          <div className="cloud-auth-grid">
            <div className="auth-col">
              <p className="muted">
                Iniciá sesión para detectar cambios en tiempo real y habilitar el botón de sincronización con Google Drive.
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
                  {songs.length} canciones · {setlists.length} listas
                </small>
              </div>
              <button className="btn-ghost sm" onClick={onSignOut} disabled={cloudBusy}>
                Cerrar sesión
              </button>
            </div>

            <div className={`sync-available-box ${!isOnline ? 'is-offline' : hasPending ? 'is-pending' : cloudStateLoaded ? 'is-ok' : ''}`}>
              {!isOnline ? (
                <span>Sin conexión. Seguís tocando 100 % offline; al volver internet vas a ver si hay cambios.</span>
              ) : !cloudStateLoaded ? (
                <span>Verificando cambios disponibles en la nube...</span>
              ) : hasPending ? (
                <>
                  <strong>Sincronización disponible</strong>
                  <span>{pendingParts.join(' · ')}</span>
                </>
              ) : (
                <strong>Todo sincronizado entre tus dispositivos</strong>
              )}
            </div>

            <div className="cloud-actions-row">
              <button
                className="btn-primary lg"
                onClick={onSyncNow}
                disabled={cloudBusy || !isOnline}
              >
                {hasPending ? `↻ Sincronizar (${syncPlan.pendingTotal})` : '↻ Sincronizar'}
              </button>
            </div>

            {driveHintText && (
              <small className={`drive-helper-text ${driveHintClass}`}>
                {driveHintText}
              </small>
            )}

            <div className="cloud-drive-links">
              {driveStatus?.pickerConfigured && (
                <button
                  type="button"
                  className="btn-outline sm"
                  onClick={onPickDriveZip}
                  disabled={cloudBusy || !isOnline}
                >
                  Traer .zip desde Drive
                </button>
              )}

              {driveStatus?.linked && (
                <>
                  <button
                    type="button"
                    className="btn-ghost sm"
                    onClick={onChangeDriveAccount}
                    disabled={cloudBusy || !isOnline}
                  >
                    Cambiar cuenta de Drive
                  </button>
                  <button
                    type="button"
                    className="btn-ghost sm"
                    onClick={onUnlinkDrive}
                    disabled={cloudBusy}
                  >
                    Desvincular Drive
                  </button>
                </>
              )}
            </div>

            <small className="muted">
              Usá la misma cuenta de Google Drive en los 2 dispositivos para ver y bajar todos los .zip subidos desde la app.
            </small>

            <label className="check-chip sync-toggle">
              <input
                type="checkbox"
                checked={Boolean(cloudMeta?.autoSync)}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
              />
              Subir al instante los cambios de datos (BPM, tono, notas) cuando la canción ya tiene su .zip en Drive
            </label>
          </div>
        )}
      </div>

      {/* 3) Respaldo manual .zip */}
      <div className="panel">
        <h2>Respaldo manual (.zip)</h2>
        <p className="muted">
          Útil para guardar una copia en la compu o pasar una canción sin internet por WhatsApp o pendrive.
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
