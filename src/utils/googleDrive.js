const GIS_SRC = 'https://accounts.google.com/gsi/client';
const GAPI_SRC = 'https://apis.google.com/js/api.js';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_FOLDER_NAME = 'PulseTrack';
const DRIVE_LINK_KEY = 'pulsetrack_drive_link';
const TOKEN_MARGIN_MS = 60_000;

let memoryToken = { accessToken: null, expiresAt: 0 };
let tokenClient = null;
let tokenClientId = '';
let pendingToken = null;
let scriptPromises = new Map();
let pickerApiReady = false;

function readLinkStorage() {
  try {
    const raw = localStorage.getItem(DRIVE_LINK_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLinkStorage(data) {
  try {
    if (!data) {
      localStorage.removeItem(DRIVE_LINK_KEY);
    } else {
      localStorage.setItem(DRIVE_LINK_KEY, JSON.stringify(data));
    }
  } catch {
    // Sin espacio o modo restringido
  }
}

export function getDriveConfig() {
  return {
    clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim(),
    apiKey: (import.meta.env.VITE_GOOGLE_API_KEY || '').trim(),
    // Número de proyecto tomado de firebaseConfig.appId (pulsetrack-fd648)
    appId: (import.meta.env.VITE_GOOGLE_APP_ID || '369154112582').trim(),
  };
}

export function isDriveConfigured() {
  return Boolean(getDriveConfig().clientId);
}

export function isPickerConfigured() {
  const { clientId, apiKey } = getDriveConfig();
  return Boolean(clientId && apiKey);
}

export function getDriveLinkInfo() {
  return readLinkStorage();
}

export function hasValidDriveToken() {
  return Boolean(memoryToken.accessToken && Date.now() < memoryToken.expiresAt - TOKEN_MARGIN_MS);
}

export function getDriveStatus() {
  const info = readLinkStorage();
  return {
    configured: isDriveConfigured(),
    pickerConfigured: isPickerConfigured(),
    linked: Boolean(info?.email),
    email: info?.email || '',
    tokenActive: hasValidDriveToken(),
  };
}

function clearMemoryToken() {
  memoryToken = { accessToken: null, expiresAt: 0 };
}

function createAuthExpiredError(message = 'El permiso de Google Drive venció. Tocá "Sincronizar" de nuevo.') {
  const err = new Error(message);
  err.code = 'DRIVE_AUTH_EXPIRED';
  return err;
}

function loadScriptOnce(src) {
  if (scriptPromises.has(src)) return scriptPromises.get(src);

  const existing = document.querySelector(`script[src="${src}"]`);
  if (existing && existing.dataset.loaded === 'true') {
    const ok = Promise.resolve();
    scriptPromises.set(src, ok);
    return ok;
  }

  const p = new Promise((resolve, reject) => {
    const script = existing || document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;

    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    }, { once: true });

    script.addEventListener('error', () => {
      scriptPromises.delete(src);
      reject(new Error('No se pudo cargar la librería de Google. Revisá tu conexión.'));
    }, { once: true });

    if (!existing) document.head.appendChild(script);
  });

  scriptPromises.set(src, p);
  return p;
}

function initTokenClientIfPossible() {
  const { clientId } = getDriveConfig();
  if (!clientId || !window.google?.accounts?.oauth2) return null;
  if (tokenClient && tokenClientId === clientId) return tokenClient;

  tokenClientId = clientId;
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: DRIVE_SCOPE,
    callback: (resp) => {
      const current = pendingToken;
      pendingToken = null;
      if (!current) return;

      if (resp?.error) {
        current.reject(new Error(resp.error_description || 'No se pudo autorizar Google Drive.'));
        return;
      }

      const expiresInSec = Number(resp.expires_in) || 3500;
      memoryToken = {
        accessToken: resp.access_token,
        expiresAt: Date.now() + expiresInSec * 1000,
      };
      current.resolve({
        accessToken: resp.access_token,
        accountSwitched: current.selectAccount,
      });
    },
    error_callback: (err) => {
      const current = pendingToken;
      pendingToken = null;
      if (!current) return;

      if (err?.type === 'popup_closed') {
        current.reject(new Error('Se canceló la vinculación con Google Drive.'));
      } else if (err?.type === 'popup_failed_to_open') {
        current.reject(new Error('El navegador bloqueó la ventana de Google. Permití ventanas emergentes e intentá de nuevo.'));
      } else {
        current.reject(new Error('Error al abrir la autorización de Google Drive.'));
      }
    },
  });

  return tokenClient;
}

export function preloadGoogleApis() {
  if (!isDriveConfigured()) return;
  loadScriptOnce(GIS_SRC)
    .then(() => initTokenClientIfPossible())
    .catch(() => {});

  if (isPickerConfigured()) {
    loadScriptOnce(GAPI_SRC)
      .then(() => {
        if (!pickerApiReady && window.gapi?.load) {
          window.gapi.load('picker', () => {
            pickerApiReady = true;
          });
        }
      })
      .catch(() => {});
  }
}

async function parseDriveError(res, fallbackMsg) {
  if (res.status === 401) {
    clearMemoryToken();
    return createAuthExpiredError();
  }
  try {
    const body = await res.json();
    const reason = body?.error?.errors?.[0]?.reason || '';
    if (reason === 'storageQuotaExceeded') {
      return new Error('Tu Google Drive no tiene espacio disponible.');
    }
    if (body?.error?.message) {
      return new Error(body.error.message);
    }
  } catch {
    // Respuesta sin JSON
  }
  return new Error(fallbackMsg);
}

async function fetchDriveAccountEmail(accessToken) {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return '';
    const data = await res.json();
    return data?.user?.emailAddress || '';
  } catch {
    return '';
  }
}

/**
 * Llamar directamente desde el onClick del botón "Sincronizar" sin hacer awaits previos,
 * así el navegador móvil no bloquea la ventana emergente de Google.
 */
export function requestDriveToken({ selectAccount = false } = {}) {
  if (!isDriveConfigured()) {
    return Promise.reject(new Error('Falta configurar VITE_GOOGLE_CLIENT_ID en las variables de entorno.'));
  }

  if (!selectAccount && hasValidDriveToken()) {
    return Promise.resolve(memoryToken.accessToken);
  }

  if (pendingToken) return pendingToken.promise;

  const existingInfo = readLinkStorage();
  const promptMode = selectAccount || !existingInfo?.email ? 'select_account' : '';
  const hintEmail = !selectAccount && existingInfo?.email ? existingInfo.email : undefined;

  const readyClient = initTokenClientIfPossible();
  const launch = (client) => new Promise((resolve, reject) => {
    pendingToken = { resolve, reject, selectAccount };
    try {
      client.requestAccessToken({
        prompt: promptMode,
        ...(hintEmail ? { hint: hintEmail } : {}),
      });
    } catch (e) {
      pendingToken = null;
      reject(e);
    }
  }).then(async ({ accessToken, accountSwitched }) => {
    const email = await fetchDriveAccountEmail(accessToken);
    const prev = readLinkStorage();
    const changedAccount = accountSwitched || (email && prev?.email && email !== prev.email);
    writeLinkStorage({
      email: email || prev?.email || 'Cuenta vinculada',
      folderId: changedAccount ? null : (prev?.folderId || null),
      linkedAt: new Date().toISOString(),
    });
    return accessToken;
  });

  if (readyClient) {
    // Disparo inmediato dentro del gesto del usuario
    const p = launch(readyClient);
    return p;
  }

  // Respaldo por si el usuario tocó antes de que terminara de bajar el script
  return loadScriptOnce(GIS_SRC).then(() => {
    const client = initTokenClientIfPossible();
    if (!client) throw new Error('No se pudo inicializar Google Drive.');
    return launch(client);
  });
}

export function unlinkDrive({ revoke = false } = {}) {
  const token = memoryToken.accessToken;
  clearMemoryToken();
  writeLinkStorage(null);
  if (revoke && token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {
      // Sin acción extra
    }
  }
}

export async function ensurePulseTrackFolder(accessToken) {
  const info = readLinkStorage();
  if (info?.folderId) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(info.folderId)}?fields=id,trashed,mimeType`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (check.status === 401) {
      clearMemoryToken();
      throw createAuthExpiredError();
    }
    if (check.ok) {
      const meta = await check.json();
      if (meta?.id && !meta.trashed && meta.mimeType === 'application/vnd.google-apps.folder') {
        return meta.id;
      }
    }
  }

  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive&pageSize=5`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) {
    throw await parseDriveError(searchRes, 'No se pudo buscar la carpeta PulseTrack en Drive.');
  }

  const searchData = await searchRes.json();
  let folderId = searchData?.files?.[0]?.id || null;

  if (!folderId) {
    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );
    if (!createRes.ok) {
      throw await parseDriveError(createRes, 'No se pudo crear la carpeta PulseTrack en Drive.');
    }
    const created = await createRes.json();
    folderId = created.id;
  }

  writeLinkStorage({
    ...(info || {}),
    folderId,
  });

  return folderId;
}

async function startResumableUpload({ accessToken, blob, fileName, existingFileId }) {
  const isUpdate = Boolean(existingFileId);
  const url = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=resumable&fields=id,name,size,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,modifiedTime';

  const metadata = { name: fileName, mimeType: 'application/zip' };
  if (!isUpdate) {
    metadata.parents = [await ensurePulseTrackFolder(accessToken)];
  }

  const res = await fetch(url, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'application/zip',
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify(metadata),
  });

  if (isUpdate && res.status === 404) {
    // El archivo viejo fue eliminado definitivamente desde Drive: creamos uno nuevo
    return startResumableUpload({ accessToken, blob, fileName, existingFileId: null });
  }

  if (!res.ok) {
    throw await parseDriveError(res, 'No se pudo iniciar la subida a Google Drive.');
  }

  const uploadUrl = res.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive no devolvió una dirección de subida válida.');
  }
  return uploadUrl;
}

export async function uploadZipToDrive({
  accessToken,
  blob,
  fileName,
  existingFileId = null,
  onUploadProgress,
}) {
  const uploadUrl = await startResumableUpload({ accessToken, blob, fileName, existingFileId });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', 'application/zip');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onUploadProgress?.(ev.loaded / ev.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        clearMemoryToken();
        reject(createAuthExpiredError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          resolve(data);
        } catch {
          reject(new Error('Respuesta inesperada de Google Drive tras subir el archivo.'));
        }
        return;
      }
      reject(new Error(`Error al subir el .zip a Drive (HTTP ${xhr.status}).`));
    };

    xhr.onerror = () => reject(new Error('Se cortó la conexión mientras se subía el .zip a Drive.'));
    xhr.send(blob);
  });
}

export async function downloadZipFromDrive({ accessToken, fileId, onDownloadProgress }) {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!res.ok) {
    throw await parseDriveError(res, 'No se pudo descargar el .zip desde Google Drive.');
  }

  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body?.getReader || !total) {
    const blob = await res.blob();
    onDownloadProgress?.(1);
    return blob.type ? blob : new Blob([blob], { type: 'application/zip' });
  }

  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onDownloadProgress?.(Math.min(1, loaded / total));
  }

  return new Blob(chunks, { type: 'application/zip' });
}

export async function trashDriveFile({ accessToken, fileId }) {
  if (!fileId) return true;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (res.status === 404) return true;
  if (!res.ok) {
    throw await parseDriveError(res, 'No se pudo enviar el .zip a la papelera de Drive.');
  }
  return true;
}

export async function pickZipFromDrive({ accessToken }) {
  const { apiKey, appId } = getDriveConfig();
  if (!apiKey) {
    throw new Error('Falta configurar VITE_GOOGLE_API_KEY para abrir el selector de Drive.');
  }

  await loadScriptOnce(GAPI_SRC);
  if (!pickerApiReady) {
    await new Promise((resolve, reject) => {
      if (!window.gapi?.load) {
        reject(new Error('No se pudo cargar Google Picker.'));
        return;
      }
      window.gapi.load('picker', {
        callback: () => {
          pickerApiReady = true;
          resolve();
        },
        onerror: () => reject(new Error('Error al inicializar Google Picker.')),
      });
    });
  }

  return new Promise((resolve) => {
    const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS)
      .setIncludeFolders(true)
      .setMimeTypes('application/zip,application/x-zip-compressed,multipart/x-zip');

    const picker = new window.google.picker.PickerBuilder()
      .setTitle('Elegí un respaldo .zip de PulseTrack')
      .setLocale('es')
      .setOAuthToken(accessToken)
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .addView(view)
      .setCallback((data) => {
        if (data.action === window.google.picker.Action.PICKED) {
          const doc = data.docs?.[0];
          resolve(doc ? {
            id: doc.id,
            name: doc.name || 'respaldo.zip',
            mimeType: doc.mimeType || 'application/zip',
            sizeBytes: Number(doc.sizeBytes) || 0,
            modifiedTime: doc.lastEditedUtc
              ? new Date(doc.lastEditedUtc).toISOString()
              : new Date().toISOString(),
          } : null);
        } else if (data.action === window.google.picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
