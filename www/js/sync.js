'use strict';

/* ============================================================
   Sincronização do Vida+ com Google Drive.
   O token OAuth permanece apenas em memória; cada aparelho grava
   seu próprio snapshot para evitar sobrescrita entre dispositivos.
   ============================================================ */

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_FOLDER_KEY = 'vidaplus.drive.folder';
const DRIVE_LAST_SYNC_KEY = 'vidaplus.drive.lastSyncAt';
const DRIVE_FOLDER_NAME = 'Vida+';
const DRIVE_FILE_PREFIX = 'vida-plus-device-';
const DRIVE_FILE_SUFFIX = '.json';
let driveSyncBusy = false;
let driveSyncTokenClient = null;
let driveGisPromise = null;
let driveSheetObserver = null;

function driveLastSyncLabel() {
  let lastSyncAt = '';
  try { lastSyncAt = localStorage.getItem(DRIVE_LAST_SYNC_KEY) || ''; } catch (e) { /* armazenamento indisponível */ }
  if (!lastSyncAt) return 'Ainda não sincronizado neste aparelho';
  const date = new Date(lastSyncAt);
  if (Number.isNaN(date.getTime())) return 'Ainda não sincronizado neste aparelho';
  return `Última sincronização neste aparelho: ${new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date)}`;
}

function driveSaveLastSync() {
  try { localStorage.setItem(DRIVE_LAST_SYNC_KEY, new Date().toISOString()); } catch (e) { /* armazenamento indisponível */ }
  if (typeof document !== 'undefined') {
    for (const id of ['set-sync-last', 'home-sync-last']) {
      const label = document.getElementById(id);
      if (label) label.textContent = driveLastSyncLabel();
    }
  }
}

function driveClientId() {
  const cfg = typeof globalThis !== 'undefined' && globalThis.VIDA_DRIVE_CONFIG;
  return cfg && typeof cfg.clientId === 'string' ? cfg.clientId.trim() : '';
}

function driveSetStatus(message, error = false) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('drive-sync-status');
  if (!el) return;
  el.textContent = message;
  el.style.color = error ? 'var(--red)' : '';
}

function driveLoadGis() {
  if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (driveGisPromise) return driveGisPromise;
  driveGisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) resolve();
      else {
        driveGisPromise = null;
        reject(new Error('O login do Google não carregou. Verifique a internet e tente novamente.'));
      }
    };
    script.onerror = () => {
      driveGisPromise = null;
      reject(new Error('Não foi possível carregar o login do Google.'));
    };
    document.head.appendChild(script);
  });
  return driveGisPromise;
}

function driveRequestToken() {
  return driveLoadGis().then(() => new Promise((resolve, reject) => {
    driveSyncTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: driveClientId(),
      scope: DRIVE_SCOPE,
      callback(response) {
        if (!response || response.error || !response.access_token) {
          reject(new Error((response && response.error_description) || 'Não foi possível autorizar o Google Drive.'));
          return;
        }
        resolve(response.access_token);
      },
      error_callback(error) {
        reject(new Error((error && error.message) || 'O login do Google foi interrompido.'));
      },
    });
    driveSyncTokenClient.requestAccessToken({ prompt: '' });
  }));
}

async function driveRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error.message || ''; } catch (e) { /* ignora */ }
    if (response.status === 401) throw new Error('A autorização do Google expirou. Toque em sincronizar e entre novamente.');
    if (response.status === 403) throw new Error('O Google Drive recusou o acesso. Confira a autorização da conta.');
    throw new Error(detail || `Falha no Google Drive (HTTP ${response.status}).`);
  }
  if (response.status === 204) return null;
  if (String(url).includes('alt=media')) return response;
  const type = response.headers && response.headers.get ? response.headers.get('content-type') || '' : '';
  return type.includes('application/json') ? response.json() : response;
}

function driveApi(path, token, options = {}) {
  return driveRequest(DRIVE_API + path, token, options);
}

function driveApplyMerged(snapshots, firstSync) {
  if (!Array.isArray(snapshots) || newerDBSchema(db)) return false;
  const previous = db;
  try {
    const backup = JSON.stringify(db);
    localStorage.setItem(AUTOBACKUP_KEY, backup);
    if (localStorage.getItem(AUTOBACKUP_KEY) !== backup) throw new Error('backup local não foi confirmado');
    // Calcular uma única vez a partir da base local preparada. Mesclar de
    // novo com a base bruta reintroduziria os carimbos legados de inicialização.
    const local = firstSync ? syncPrepareFirstDriveDB(db) : normalizeDB(db);
    let merged = local;
    for (const snapshot of snapshots) merged = syncMergeDatabases(merged, snapshot);
    // Se um padrão já foi excluído na nuvem, não o ressuscite. Um lançamento
    // local ainda vinculado a ele precisa ser corrigido pelo usuário primeiro.
    const removedSeeds = (key) => new Set(local[key].filter(r =>
      syncIsSeed(key, r) && !merged[key].some(m => m.id === r.id)).map(r => r.id));
    const removedAccounts = removedSeeds('accounts');
    const removedCategories = removedSeeds('categories');
    for (const key of removedAccounts.size || removedCategories.size ? ['transactions', 'rules', 'transactionTemplates', 'accountClosings'] : []) {
      const localIds = new Set(local[key].map(r => r.id));
      if (merged[key].some(r => localIds.has(r.id) &&
        (removedAccounts.has(r.accountId) || removedAccounts.has(r.toAccountId) || removedCategories.has(r.categoryId)))) {
        const conflict = new Error('Uma conta ou categoria usada neste aparelho foi excluída em outro. Revise os lançamentos vinculados antes de sincronizar. Nenhum dado foi substituído.');
        conflict.code = 'DRIVE_REMOVED_SEED';
        throw conflict;
      }
    }
    SYNC_APPLYING_REMOTE = true;
    db = merged;
    db.settings.onboarded = true;
    if (!saveDB()) throw new Error('não foi possível salvar a mesclagem local');
    applyTheme();
    if (typeof refresh === 'function') refresh();
    return true;
  } catch (e) {
    db = previous;
    if (e.code === 'DRIVE_REMOVED_SEED') throw e;
    return false;
  } finally {
    SYNC_APPLYING_REMOTE = false;
  }
}

async function driveListFiles(q, token) {
  const params = new URLSearchParams({
    q,
    spaces: 'drive',
    pageSize: '1000',
    fields: 'files(id,name,mimeType,modifiedTime)',
  });
  const result = await driveApi(`/files?${params.toString()}`, token);
  return Array.isArray(result.files) ? result.files : [];
}

async function driveEnsureFolder(token) {
  let known = '';
  try { known = localStorage.getItem(DRIVE_FOLDER_KEY) || ''; } catch (e) { /* ignora */ }
  if (known) {
    try {
      const file = await driveApi(`/files/${encodeURIComponent(known)}?fields=id,name,mimeType`, token);
      if (file && file.mimeType === 'application/vnd.google-apps.folder') return file.id;
    } catch (e) { /* pasta removida ou acesso revogado; procura novamente */ }
  }
  const escapedName = DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
  const q = `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const found = await driveListFiles(q, token);
  let folder = found[0];
  if (!folder) {
    folder = await driveApi('/files?fields=id,name,mimeType', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    });
  }
  if (!folder || !folder.id) throw new Error('Não foi possível criar a pasta Vida+ no Google Drive.');
  try { localStorage.setItem(DRIVE_FOLDER_KEY, folder.id); } catch (e) { /* a próxima sincronização pode localizá-la */ }
  return folder.id;
}

function driveDeviceId() {
  const state = syncMeta(db);
  if (!state.device) state.device = uid();
  return String(state.device).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || uid();
}

async function driveReadSnapshot(fileId, token) {
  const response = await driveApi(`/files/${encodeURIComponent(fileId)}?alt=media`, token);
  const raw = await response.text();
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.categories)) {
    throw new Error('O arquivo de dados do Drive não é um backup válido do Vida+.');
  }
  assertCompatibleDB(parsed);
  return parsed;
}

async function driveWriteSnapshot(file, folderId, token, content) {
  if (file) {
    return driveRequest(`${DRIVE_UPLOAD_API}/files/${encodeURIComponent(file.id)}?uploadType=media`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
  }
  const boundary = 'vida_plus_' + uid();
  const metadata = JSON.stringify({
    name: DRIVE_FILE_PREFIX + driveDeviceId() + DRIVE_FILE_SUFFIX,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  return driveRequest(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name`, token, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

async function driveSyncWithToken(token) {
  if (driveSyncBusy) throw new Error('A sincronização já está em andamento.');
  driveSyncBusy = true;
  try {
    const localRaw = localStorage.getItem(STORAGE_KEY);
    if (localRaw) {
      let stored = null;
      try { stored = JSON.parse(localRaw); } catch (e) { /* JSON corrompido já é preservado por loadDB */ }
      assertCompatibleDB(stored);
    }
    syncMeta(db);
    const folderId = await driveEnsureFolder(token);
    const q = `'${folderId}' in parents and name contains '${DRIVE_FILE_PREFIX}' and trashed = false`;
    const files = await driveListFiles(q, token);
    const snapshots = await Promise.all(files.map((file) => driveReadSnapshot(file.id, token)));
    const deviceName = DRIVE_FILE_PREFIX + driveDeviceId() + DRIVE_FILE_SUFFIX;
    const ownFile = files.find((file) => file.name === deviceName) || null;
    const firstSync = snapshots.length > 0 && !ownFile && !localStorage.getItem(DRIVE_LAST_SYNC_KEY);
    if (!driveApplyMerged(snapshots, firstSync)) throw new Error('Não foi possível aplicar a mesclagem com segurança. Nada foi enviado ao Drive.');

    const content = JSON.stringify(db);
    await driveWriteSnapshot(ownFile, folderId, token, content);
    driveSaveLastSync();
    return { devices: Math.max(1, files.length), records: db.transactions.length };
  } finally {
    driveSyncBusy = false;
  }
}

async function driveSyncNow() {
  const clientId = driveClientId();
  if (!clientId) {
    driveSetStatus('O login Google ainda precisa ser configurado para este app.', true);
    return;
  }
  const button = typeof document !== 'undefined' ? document.getElementById('drive-sync-start') : null;
  if (button) button.disabled = true;
  driveSetStatus('Conectando à sua conta Google...');
  try {
    const token = await driveRequestToken();
    driveSetStatus('Mesclando os dados e salvando o backup no Drive...');
    const result = await driveSyncWithToken(token);
    driveSetStatus(`Sincronização concluída. ${result.records} lançamento(s); ${result.devices} aparelho(s) na pasta Vida+.`);
    toast('Dados sincronizados no Google Drive');
  } catch (e) {
    driveSetStatus((e && e.message) || 'Não foi possível sincronizar com o Drive.', true);
    try { toast((e && e.message) || 'Falha ao sincronizar com o Google Drive'); } catch (e2) { /* ignora */ }
  } finally {
    if (button) button.disabled = false;
  }
}

function openDriveSyncSheet() {
  if (typeof document === 'undefined') return;
  const configured = !!driveClientId();
  openSheet(`
    ${sheetHead('Sincronizar no Google Drive')}
    <p class="sheet-lead">Entre na sua conta Google para combinar os dados do PC e do celular. O app criará uma pasta privada chamada <b>Vida+</b> e um backup para cada aparelho.</p>
    <div class="insight-item" style="align-items:flex-start;margin:14px 0">
      <div class="quick-ic blue" style="width:34px;height:34px;border-radius:11px">${icon('cloud')}</div>
      <div><b>Como funciona</b><br>Os dados ficam na sua conta Drive. Antes de aplicar uma mesclagem, o app faz um backup local neste aparelho. A sincronização é manual: toque no botão quando quiser atualizar os aparelhos.</div>
    </div>
    ${configured ? '' : '<p class="hint" style="color:var(--red)">Falta configurar o Client ID OAuth do Google para este app. O app não solicita sua senha nem guarda o token do Google.</p>'}
    <button class="btn primary block" type="button" id="drive-sync-start" ${configured ? '' : 'disabled'}>${icon('cloud')}Entrar no Google e sincronizar</button>
    <p class="hint" id="drive-sync-status" role="status" aria-live="polite"></p>
    <p class="hint">Use a mesma conta Google no PC e no celular. O arquivo fica privado no seu Drive; não use uma pasta compartilhada com outras pessoas.</p>`, {
    onMount(sheet) {
      const button = sheet.querySelector('#drive-sync-start');
      if (button) button.addEventListener('click', driveSyncNow);
      if (button && configured) {
        button.disabled = true;
        driveSetStatus('Preparando o login Google...');
        driveLoadGis().then(() => {
          if (document.body.contains(sheet)) {
            button.disabled = false;
            driveSetStatus('');
          }
        }).catch((e) => {
          if (document.body.contains(sheet)) {
            button.disabled = false;
            driveSetStatus((e && e.message) || 'Não foi possível preparar o login Google.', true);
          }
        });
      }
      if (typeof MutationObserver !== 'undefined') {
        const rootEl = document.getElementById('sheet-root');
        if (rootEl) {
          driveSheetObserver = new MutationObserver(() => {
            if (!document.body.contains(sheet) && driveSheetObserver) {
              driveSheetObserver.disconnect();
              driveSheetObserver = null;
            }
          });
          driveSheetObserver.observe(rootEl, { childList: true });
        }
      }
    },
  });
}
