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
const DRIVE_TEMP_PREFIX = DRIVE_FILE_PREFIX + 'temp-';
const DRIVE_SESSION_KEY = 'vidaplus.drive.session.v1';
const DRIVE_TEMP_ARCHIVE_AGE = 24*60*60*1000;
// This preference is deliberately not synced or stored in the V4 database.
// Private windows cannot reliably be detected. Each temporary session has its own writer.
let driveSession = null;
function driveSessionState() {
  if (driveSession) return driveSession;
  try {
    const value=JSON.parse(sessionStorage.getItem(DRIVE_SESSION_KEY)||'null');
    if(value?.temporary===true && /^[a-zA-Z0-9_-]{1,80}$/.test(value.id)) return driveSession=value;
  } catch(e) { /* storage may be unavailable */ }
  return driveSession={temporary:false,id:''};
}
function driveSetTemporary(enabled) {
  if(driveSyncBusy||driveAuthBusy||driveRecoveryBusy)return false;
  const prior=driveSessionState();
  const next=enabled?{temporary:true,id:prior.temporary?prior.id:uid()}:{temporary:false,id:''};
  try{sessionStorage.setItem(DRIVE_SESSION_KEY,JSON.stringify(next));}catch(e){/* retain for current page */}
  driveSession=next;driveRenderSecurity();return true;
}
function driveCurrentFileName() {
  const session=driveSessionState();
  return (session.temporary?DRIVE_TEMP_PREFIX+session.id:DRIVE_FILE_PREFIX+driveDeviceId())+DRIVE_FILE_SUFFIX;
}
function driveFileKind(file,snapshot) {
  const archived=file.appProperties?.vidaArchivedAt;
  const generated=snapshot?.meta?.driveSnapshot?.generatedAt;
  // A device that writes again is active, including older V4 clients.
  if(archived && (!generated || generated<=archived))return 'archived';
  return String(file.name||'').startsWith(DRIVE_TEMP_PREFIX)?'temporary':'permanent';
}
function driveSyncStateFingerprint(value) {
  const copy=normalizeDB(JSON.parse(JSON.stringify(value))), meta=syncMeta(copy);
  const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
  return JSON.stringify(stable([copy.settings,meta.clock,meta.settings,meta.tombstones,
    ...SYNC_COLLECTIONS.map(k=>(copy[k]||[]).slice().sort((a,b)=>String(a.id).localeCompare(String(b.id))))]));
}
function driveLabel(value) {
  return typeof value==='string'?Array.from(value.trim()).slice(0,24).join(''):'';
}
async function driveSetFileProperties(file,token,properties) {
  const updated=await driveApi('/files/'+encodeURIComponent(file.id)+'?fields=id,name,appProperties',token,{
    method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:properties})
  });
  if(updated?.id!==file.id||Object.entries(properties).some(([k,v])=>updated.appProperties?.[k]!==v))
    throw new Error('Alteração dos metadados do Drive não confirmada.');
  return updated;
}
async function driveRenameDevice(id,label,token) {
  if(driveSyncBusy||driveAuthBusy||driveRecoveryBusy)throw new Error('Aguarde a sincronização.');
  driveSyncBusy=true;
  try{
    driveAssertCurrentLocal();
    const folder=await driveEnsureFolder(token);
    const files=await driveListFiles(`'${folder}' in parents and name contains '${DRIVE_FILE_PREFIX}' and trashed = false`,token);
    const file=files.find(f=>f.id===id);
    if(!file)throw new Error('Dispositivo não localizado na pasta Vida+.');
    const value=driveLabel(label);
    if(!value)throw new Error('Informe um nome.');
    await driveSetFileProperties(file,token,{vidaLabel:value});
    const security=driveSecurityState();
    if(Array.isArray(security.devices)){
      security.devices=security.devices.map(d=>d.id===id?{...d,label:value}:d);
      driveWriteLocal(DRIVE_SECURITY_KEY,security);
    }
  }finally{driveSyncBusy=false;driveRenderSecurity();}
}

let driveSyncBusy = false;
let driveSyncTokenClient = null;
let driveGisPromise = null;

/* ---------- Central de segurança: somente metadados locais, sem tokens ---------- */
const DRIVE_SECURITY_KEY = 'vidaplus.drive.security.v1';
const DRIVE_RECOVERY_KEY = 'vidaplus.drive.recovery.v1';
const DRIVE_AUTO_KEY = 'vidaplus.drive.auto.v1';
const DRIVE_HISTORY_LIMIT = 30;
const DRIVE_RECOVERY_LIMIT = 3;
const DRIVE_INTERVAL = 60000;
const DRIVE_COLLECTION_LABELS = { accounts:'Contas', categories:'Categorias', transactions:'Lançamentos', events:'Eventos', tasks:'Tarefas', goals:'Metas', rules:'Contas fixas', transactionTemplates:'Modelos', chat:'Assessor', accountClosings:'Fechamentos', bills:'Contas avulsas' };
let driveAccess = null;
let driveAuthBusy = false;
let driveRecoveryBusy = false;
let driveAutoTimer = null;
let driveDiagnosticsError = '';
let driveStatusText = '';
let driveStatusError = false;
let driveAutoBlocked = false;

function driveReadLocal(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { driveDiagnosticsError = 'Não foi possível ler o histórico ou as preferências locais.'; return fallback; }
}
function driveWriteLocal(key, value) {
  const raw = JSON.stringify(value);
  localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw) throw new Error('Armazenamento local não confirmado.');
}
function driveSecurityState() {
  const s = driveReadLocal(DRIVE_SECURITY_KEY, {});
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}
function driveHistory(entry, devices, uploadedClock) {
  try {
    const s = driveSecurityState();
    s.history = [entry, ...(Array.isArray(s.history) ? s.history : [])].slice(0, DRIVE_HISTORY_LIMIT);
    if (devices) s.devices = devices;
    if (uploadedClock != null) s.uploadedClock = uploadedClock;
    driveWriteLocal(DRIVE_SECURITY_KEY, s);
  } catch (e) { driveDiagnosticsError = 'O histórico local não pôde ser gravado; exporte um backup.'; }
  driveRenderSecurity();
}
function driveAutoEnabled() { return driveReadLocal(DRIVE_AUTO_KEY, false) === true; }
function driveSetAutoEnabled(enabled) {
  try { driveWriteLocal(DRIVE_AUTO_KEY, !!enabled); }
  catch (e) { driveDiagnosticsError = 'Não foi possível salvar a preferência de sincronização automática.'; }
  driveRenderSecurity();
}
function driveTokenValid() { return !!(driveAccess && driveAccess.token && driveAccess.expiresAt > Date.now() + 5000); }
function driveRememberToken(response) {
  const seconds = Number(response.expires_in);
  driveAccess = Number.isFinite(seconds) && seconds > 0 ? {token: response.access_token, expiresAt: Date.now() + seconds * 1000} : null;
}
function driveForgetAuthorization() { driveAccess = null; driveRenderSecurity(); }
function driveAutoState() {
  if (!driveAutoEnabled()) return 'Desativada';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Aguardando internet';
  if (!driveTokenValid()) return 'Aguardando autorização Google';
  if (driveAutoBlocked) return 'Pausada por falha de integridade; sincronize manualmente após revisão';
  if (typeof document !== 'undefined' && document.hidden) return 'Pausada: app em segundo plano';
  if (driveSyncBusy || driveAuthBusy || driveRecoveryBusy) return 'Operação em andamento';
  return 'Ativa enquanto o app está aberto';
}
function driveInitAutomatic() {
  if (driveAutoTimer !== null) return;
  driveAutoTimer = setInterval(() => { driveRenderSecurity(); void driveAutoTick(); }, DRIVE_INTERVAL);
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',driveRenderSecurity);
  if(typeof window!=='undefined'){window.addEventListener('online',driveRenderSecurity);window.addEventListener('offline',driveRenderSecurity);}
}
async function driveAutoTick() {
  if (!driveAutoEnabled() || !driveTokenValid() || driveAutoBlocked || driveSyncBusy || driveAuthBusy || driveRecoveryBusy) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  // Não fechar nem alterar formulários/importações/recuperações em andamento.
  if (typeof document !== 'undefined' && document.querySelector('.sheet') && !document.getElementById('drive-security-panel')) return false;
  if(typeof document!=='undefined' && (document.activeElement?.matches?.('[data-drive-label]')||document.querySelector('[data-drive-archive]:checked')))return false;
  try {
    await driveSyncWithToken(driveAccess.token, 'automatic');
    driveSetStatus('Sincronização automática concluída.');
    return true;
  } catch (e) {
    if(e.code==='DRIVE_REMOVED_SEED'||/mais recente|backup|mesclagem com segurança|outra aba|armazenamento/i.test(e.message||''))driveAutoBlocked=true;
    driveSetStatus(e.message || 'Falha na sincronização automática.', true);
    return false;
  }
}
function driveRecoveryList() {
  const entries=driveReadLocal(DRIVE_RECOVERY_KEY, []);
  return Array.isArray(entries) ? entries.filter(e => e && typeof e.id==='string' && typeof e.raw==='string') : [];
}
function driveSnapshotFingerprint(value) {
  return JSON.stringify([syncCanonicalRecord(value.settings||{}),...SYNC_COLLECTIONS.map(key => [key, (value[key] || []).map(r => syncCanonicalRecord(r)).sort()])]);
}
function driveSaveRecovery(value, reason) {
  assertWritableLegacyStorage(); assertCompatibleDB(value);
  const raw=JSON.stringify(value);
  const stored=localStorage.getItem(DRIVE_RECOVERY_KEY);
  if(stored && !Array.isArray(JSON.parse(stored)))throw new Error('Histórico de backups inválido; preserve os arquivos antes de continuar.');
  const list=driveRecoveryList();
  // Backups idênticos não consomem uma nova vaga a cada minuto.
  const newest=list[0];
  if (newest && newest.raw===raw) return newest;
  const entry={id:uid(), at:new Date().toISOString(), reason, raw};
  driveWriteLocal(DRIVE_RECOVERY_KEY,[entry,...list].slice(0,DRIVE_RECOVERY_LIMIT));
  return entry;
}
function driveRecoveryEntries() {
  const list=driveRecoveryList();
  const raw=getRawAutoBackup();
  if (raw && !list.some(e=>e.raw===raw)) list.push({id:'automatic',at:'',reason:'Backup automático anterior',raw});
  return list;
}
function driveParseRecovery(entry) {
  if (!entry) throw new Error('Backup não encontrado.');
  const data=JSON.parse(entry.raw);
  if (!data || typeof data!=='object' || !Array.isArray(data.accounts) || !Array.isArray(data.categories) || !Array.isArray(data.transactions)) throw new Error('Backup inválido.');
  assertCompatibleDB(data);
  // Ausência de coleções em backup antigo não representa exclusão.
  return data;
}
function driveRecoveryCandidates(entry) {
  const backup=driveParseRecovery(entry);
  const result=[];
  for(const key of SYNC_COLLECTIONS) {
    const live=new Map((db[key]||[]).map(r=>[String(r.id),r]));
    for(const record of Array.isArray(backup[key]) ? backup[key] : []) {
      if (!record || record.id==null) continue;
      const current=live.get(String(record.id));
      if (!current || syncCanonicalRecord(current)!==syncCanonicalRecord(record)) result.push({key,id:String(record.id),current,record});
    }
  }
  return result;
}
function driveCheckRecoveryReferences(next, chosen) {
  const accounts=new Set(next.accounts.map(a=>a.id)), categories=new Set(next.categories.map(c=>c.id));
  for(const item of chosen) {
    const r=item.record;
    if ((r.accountId && !accounts.has(r.accountId)) || (r.toAccountId && !accounts.has(r.toAccountId)) || (r.categoryId && !categories.has(r.categoryId))) {
      throw new Error('O registro escolhido depende de uma conta ou categoria ausente. Selecione também a dependência ou recrie-a antes de restaurar.');
    }
  }
}
function driveRestoreSelected(entryId, selection, expected, sourceRaw) {
  if (driveSyncBusy || driveAuthBusy || driveRecoveryBusy) throw new Error('Aguarde a operação de sincronização ou recuperação.');
  if (expected !== JSON.stringify(db)) throw new Error('Os dados mudaram desde a prévia. Abra o backup novamente.');
  const entry=driveRecoveryEntries().find(e=>e.id===entryId);
  if (!entry || (sourceRaw!=null && entry.raw!==sourceRaw)) throw new Error('O backup mudou desde a prévia. Abra-o novamente.');
  const candidates=driveRecoveryCandidates(entry);
  const chosen=candidates.filter(c => selection.some(s=>s.key===c.key && String(s.id)===c.id));
  if (!chosen.length || chosen.length!==selection.length) throw new Error('Seleção vazia ou inválida.');
  const previous=db;
  driveRecoveryBusy=true;
  try {
    driveAssertCurrentLocal();
    const next=JSON.parse(JSON.stringify(db));
    for(const item of chosen) {
      const record=JSON.parse(JSON.stringify(item.record)); delete record._sync;
      const i=next[item.key].findIndex(r=>String(r.id)===item.id);
      if(i===-1) next[item.key].push(record); else next[item.key][i]=record;
    }
    driveCheckRecoveryReferences(next,chosen);
    // Estado anterior precisa ser verificável antes da alteração.
    driveSaveRecovery(previous,'Antes da recuperação seletiva');
    const raw=JSON.stringify(previous);
    localStorage.setItem(AUTOBACKUP_KEY,raw);
    if(localStorage.getItem(AUTOBACKUP_KEY)!==raw) throw new Error('Backup anterior não confirmado.');
    db=next;
    // Não restaurar carimbos antigos: as alterações são intencionais e
    // serão estampadas pelo mecanismo normal de saveDB.
    if(!saveDB()) throw new Error('Não foi possível salvar a recuperação.');
    try { if(typeof refresh==='function') refresh(); } catch(e) { /* dados já persistidos */ }
    driveHistory({at:new Date().toISOString(), mode:'recovery', status:'success', restored:chosen.length});
    return chosen.length;
  } catch(e) {db=previous; throw e;}
  finally {driveRecoveryBusy=false;driveRenderSecurity();}
}
function driveDiff(before, after) {
  const counts={added:0,updated:0,deleted:0}, collections={};
  for(const key of SYNC_COLLECTIONS) {
    const left=new Map((before?.[key]||[]).map(r=>[String(r.id),r]));
    const right=new Map((after?.[key]||[]).map(r=>[String(r.id),r]));
    const c={added:0,updated:0,deleted:0};
    for(const [id,r] of right) {
      if(!left.has(id)) c.added++;
      else if(syncCanonicalRecord(left.get(id))!==syncCanonicalRecord(r)) c.updated++;
    }
    for(const id of left.keys()) if(!right.has(id)) c.deleted++;
    for(const k of Object.keys(counts)) counts[k]+=c[k];
    if(c.added||c.updated||c.deleted) collections[key]=c;
  }
  return {...counts,collections};
}
function driveDivergences(local, snapshots) {
  // Divergências não provam concorrência real: também podem ser cópias
  // antigas. Registrar IDs/coleções sem expor dados de conteúdo no histórico.
  const seen=new Map(), differences=new Map();
  for(const source of [local,...snapshots]) for(const key of SYNC_COLLECTIONS) {
    for(const r of source[key]||[]) {
      if(!r || r.id==null || syncIsSeed(key,r)) continue;
      const id=key+':'+r.id, value=syncCanonicalRecord(r);
      if(seen.has(id) && seen.get(id)!==value) differences.set(id,{key,id:String(r.id),kind:'Versões diferentes'});
      else if(!seen.has(id)) seen.set(id,value);
    }
    for(const id of Object.keys(source.meta?.sync?.tombstones?.[key]||{})) {
      const marker=key+':'+id;
      if(seen.has(marker)) differences.set(marker,{key,id,kind:'Registro e exclusão'});
    }
  }
  // A ordem dos snapshots não deve ocultar um tombstone encontrado primeiro.
  for(const source of [local,...snapshots]) for(const key of SYNC_COLLECTIONS) {
    for(const id of Object.keys(source.meta?.sync?.tombstones?.[key]||{})) {
      const marker=key+':'+id;
      if(seen.has(marker)) differences.set(marker,{key,id,kind:'Registro e exclusão'});
    }
  }
  return {count:differences.size,items:[...differences.values()].slice(0,30)};
}
function driveDeviceRows(files,snapshots,ownFile,uploadedAt) {
  return files.map((file,i)=>{
    const snapshot=snapshots[i], metadata=snapshot?.meta?.driveSnapshot||{};
    return {id:file.id,name:file.name,label:driveLabel(file.appProperties?.vidaLabel),kind:driveFileKind(file,snapshot),generatedAt:metadata.generatedAt||'', own:ownFile?.id===file.id, modifiedAt:file.modifiedTime||'', appVersion:metadata.appVersion||'',schema:snapshot?.version||null, observedAt:uploadedAt, history:Array.isArray(metadata.history)?metadata.history.slice(0,5):[]};
  });
}
function driveCompareVersions(a,b) {
  const parse=v=>/^(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/.exec(v||'');
  const x=parse(a),y=parse(b); if(!x||!y)return null;
  for(let i=1;i<=3;i++)if(Number(x[i])!==Number(y[i]))return Number(x[i])<Number(y[i])?-1:1;
  const rcX=x[4]===undefined?Infinity:Number(x[4]),rcY=y[4]===undefined?Infinity:Number(y[4]);
  return rcX===rcY?0:rcX<rcY?-1:1;
}
function driveAssertCurrentLocal() {
  // Mesmo sem snapshot persistido (storage apagado ou indisponível), uma
  // base de schema futuro em memória não pode iniciar sincronização V4.
  const {raw,parsed:stored}=assertWritableLegacyStorage();
  if(raw===null)return;
  // Outra aba pode ter gravado depois que esta foi aberta.
  if(driveSnapshotFingerprint(normalizeDB(stored))!==driveSnapshotFingerprint(normalizeDB(db)) || Number(stored.meta?.sync?.clock||0)!==Number(db.meta?.sync?.clock||0)) {
    throw new Error('Os dados locais foram alterados em outra aba ou ainda não foram salvos. Reabra o aplicativo antes de sincronizar.');
  }
}
function driveSafeError(error) {
  const code=error?.code;
  if(code==='DRIVE_REMOVED_SEED') return 'Conflito de vínculo: conta ou categoria excluída.';
  if(code==='DRIVE_AUTH') return 'Autorização Google expirada ou recusada.';
  if(code==='DRIVE_BUSY') return 'Outra sincronização está em andamento.';
  if(/mais recente/.test(error?.message||''))return 'Schema incompatível; atualize o app.';
  if(/backup|mesclagem com segurança|armazenamento/i.test(error?.message||''))return 'Backup/armazenamento ou mesclagem não confirmados.';
  if(/outra aba/.test(error?.message||''))return 'Alteração local concorrente: reabra o app.';
  return 'Operação não concluída. Confira conexão e autorização.';
}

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
  try { const at=new Date().toISOString();localStorage.setItem(DRIVE_LAST_SYNC_KEY,at);if(localStorage.getItem(DRIVE_LAST_SYNC_KEY)!==at)throw new Error('horário não confirmado'); } catch (e) { driveDiagnosticsError='O envio foi concluído, mas o horário local não pôde ser registrado.'; }
  if (typeof document !== 'undefined') {
    for (const id of ['set-sync-last', 'home-sync-last', 'desktop-sync-last']) {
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
  driveStatusText=message; driveStatusError=error;
  driveRenderSecurity();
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
        driveRememberToken(response);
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
    if (response.status === 401 || response.status === 403) {
      driveForgetAuthorization();
      const e = new Error(response.status===401 ? 'A autorização do Google expirou. Toque em sincronizar e entre novamente.' : 'O Google Drive recusou o acesso. Confira a autorização da conta.');
      e.code='DRIVE_AUTH'; throw e;
    }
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
    assertWritableLegacyStorage();
    const backup = JSON.stringify(db);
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
    for (const key of removedAccounts.size || removedCategories.size ? ['transactions', 'rules', 'transactionTemplates', 'accountClosings', 'bills'] : []) {
      const localIds = new Set(local[key].map(r => r.id));
      if (merged[key].some(r => localIds.has(r.id) &&
        (removedAccounts.has(r.accountId) || removedAccounts.has(r.toAccountId) || removedCategories.has(r.categoryId)))) {
        const conflict = new Error('Uma conta ou categoria usada neste aparelho foi excluída em outro. Revise os lançamentos vinculados antes de sincronizar. Nenhum dado foi substituído.');
        conflict.code = 'DRIVE_REMOVED_SEED';
        throw conflict;
      }
    }
    if (!getRawAutoBackup() || driveSnapshotFingerprint(previous)!==driveSnapshotFingerprint(merged)) {
      driveSaveRecovery(previous,'Antes da mesclagem');
      localStorage.setItem(AUTOBACKUP_KEY, backup);
      if (localStorage.getItem(AUTOBACKUP_KEY) !== backup) throw new Error('backup local não foi confirmado');
    }
    SYNC_APPLYING_REMOTE = true;
    db = merged;
    db.settings.onboarded = true;
    if (!saveDB()) throw new Error('não foi possível salvar a mesclagem local');
    try { applyTheme(); if (typeof refresh === 'function') refresh(); } catch(e) { /* dados já persistidos */ }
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
    fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,appProperties)',
  });
  const files=[];
  const visited=new Set();
  do {
    const result = await driveApi(`/files?${params.toString()}`, token);
    if (!Array.isArray(result.files)) throw new Error('Lista de arquivos do Drive inválida.');
    files.push(...result.files);
    const next=result.nextPageToken;
    if (!next) return files;
    if (visited.has(next)) throw new Error('Paginação do Drive inválida.');
    visited.add(next); params.set('pageToken',next);
  } while(true);
}

async function driveEnsureFolder(token) {
  let known = '';
  try { known = localStorage.getItem(DRIVE_FOLDER_KEY) || ''; } catch (e) { /* ignora */ }
  if (known) {
    try {
      const file = await driveApi(`/files/${encodeURIComponent(known)}?fields=id,name,mimeType,trashed`, token);
      if (file && file.mimeType === 'application/vnd.google-apps.folder' && file.name === DRIVE_FOLDER_NAME && !file.trashed) return file.id;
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

async function driveWriteSnapshot(file, folderId, token, content, fileName=driveCurrentFileName()) {
  assertWritableLegacyStorage();
  const parsed=JSON.parse(content); assertCompatibleDB(parsed);
  if (parsed?.version !== DB_VERSION) throw Error("Schema de upload incompatível");
  if (file) {
    return driveRequest(`${DRIVE_UPLOAD_API}/files/${encodeURIComponent(file.id)}?uploadType=media&fields=id,name,modifiedTime`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
  }
  const boundary = 'vida_plus_' + uid();
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  return driveRequest(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime`, token, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

async function driveSyncWithToken(token, mode='manual', archiveIds=[]) {
  if (driveSyncBusy || driveRecoveryBusy) { const e=new Error('A sincronização já está em andamento.');e.code='DRIVE_BUSY';throw e; }
  if(!Array.isArray(archiveIds)||new Set(archiveIds).size!==archiveIds.length)throw new Error('Seleção inválida.');
  const temporary=driveSessionState().temporary;
  if(temporary&&archiveIds.length)throw new Error('Consolide os dispositivos a partir de um aparelho permanente.');
  driveSyncBusy = true;
  driveRenderSecurity();
  let received=null,sent=null,divergences=null,devices=null,localApplied=false;
  const execute=async()=>{
    driveAssertCurrentLocal();
    syncMeta(db);
    const folderId = await driveEnsureFolder(token);
    const q = `'${folderId}' in parents and name contains '${DRIVE_FILE_PREFIX}' and trashed = false`;
    const files = await driveListFiles(q, token);
    const snapshots = await Promise.all(files.map((file) => driveReadSnapshot(file.id, token)));
    const deviceName = driveCurrentFileName();
    const ownIndex=files.findIndex(file=>file.name===deviceName);
    const ownFile=ownIndex>=0?files[ownIndex]:null;
    const selected=archiveIds.map(id=>files.findIndex(f=>f.id===id));
    if(selected.some(i=>i<0||i===ownIndex||driveFileKind(files[i],snapshots[i])==='archived'))
      throw new Error('A seleção mudou. Sincronize e selecione novamente.');
    // Only explicitly identified temporary writers can be auto-archived;
    // unidentified legacy devices must be selected by the owner.
    if(!temporary)for(let i=0;i<files.length;i++){
      const age=Date.now()-Date.parse(files[i].modifiedTime||snapshots[i]?.meta?.driveSnapshot?.generatedAt||'');
      if(i!==ownIndex&&!selected.includes(i)&&driveFileKind(files[i],snapshots[i])==='temporary'&&age>=DRIVE_TEMP_ARCHIVE_AGE)selected.push(i);
    }

    const firstSync = snapshots.length > 0 && !ownFile && !localStorage.getItem(DRIVE_LAST_SYNC_KEY);
    driveAssertCurrentLocal();
    const before=JSON.parse(JSON.stringify(db));
    const prepared=firstSync?syncPrepareFirstDriveDB(before):before;
    divergences=driveDivergences(prepared,snapshots);
    const observedAt=new Date().toISOString();
    devices=driveDeviceRows(files,snapshots,ownFile,observedAt);
    if (!driveApplyMerged(snapshots, firstSync)) throw new Error('Não foi possível aplicar a mesclagem com segurança. Nada foi enviado ao Drive.');
    localApplied=true;
    received=driveDiff(before,db);
    sent=driveDiff(ownIndex>=0?snapshots[ownIndex]:null,db);
    const upload=JSON.parse(JSON.stringify(db));
    upload.meta=upload.meta||{}; upload.meta.driveSnapshot={appVersion:APP_VERSION,generatedAt:new Date().toISOString(),
      history:(driveSecurityState().history||[]).slice(0,5).map(h=>({at:h.at,mode:h.mode,status:h.status,received:h.received?{added:h.received.added,updated:h.received.updated,deleted:h.received.deleted}:null,error:h.error||''}))};
    const uploadedClock=upload.meta.sync?.clock||0;
    // A temporary consultation does not need a new file if a single remote
    // snapshot already covers every synchronized record, stamp and tombstone.
    const covered=temporary?snapshots.findIndex(v=>driveSyncStateFingerprint(v)===driveSyncStateFingerprint(upload)):-1;
    const readOnly=covered>=0;
    const uploaded=readOnly?null:await driveWriteSnapshot(ownFile, folderId, token, JSON.stringify(upload),deviceName);
    // A temporary session may vanish at any moment. Confirm its actual bytes
    // before displaying success. Consolidation also requires a verified copy.
    if(readOnly){
      if(driveSyncStateFingerprint(await driveReadSnapshot(files[covered].id,token))!==driveSyncStateFingerprint(upload))throw new Error('Os dados no Drive mudaram; sincronize novamente antes de fechar a sessão.');
    }else if(temporary||selected.length){
      if(!uploaded?.id || JSON.stringify(await driveReadSnapshot(uploaded.id,token))!==JSON.stringify(upload))
        throw new Error('Leitura de confirmação do backup no Drive falhou; mantenha a sessão aberta e tente novamente.');
    }
    let archivedCount=0, archiveFailures=0;
    // Archive only metadata, never delete, exclude or rename the source.
    // Old clients and concurrent writers retain their independent snapshots.
    // A new write can reactivate a previously archived device.
    if(selected.length){
      for(const i of selected){
        try{
          const source=await driveReadSnapshot(files[i].id,token);
          if(JSON.stringify(source)!==JSON.stringify(snapshots[i]))throw new Error('Snapshot mudou durante consolidação.');
          const archiveAt=new Date().toISOString();
          await driveSetFileProperties(files[i],token,{vidaArchivedAt:archiveAt});
          devices[i].kind='archived';archivedCount++;
        }catch(e){archiveFailures++;}
      }
    }
    driveSaveLastSync();
    const now=new Date().toISOString();
    if(!readOnly){
      devices=devices.filter(d=>!d.own);
      devices.push({id:uploaded?.id||ownFile?.id,name:deviceName,label:driveLabel(ownFile?.appProperties?.vidaLabel),kind:temporary?'temporary':'permanent',own:true,modifiedAt:uploaded?.modifiedTime||'',confirmedAt:now,appVersion:APP_VERSION,schema:DB_VERSION,observedAt:now,history:upload.meta.driveSnapshot.history});
    }
    driveAutoBlocked=false;
    driveHistory({at:now,mode,status:archiveFailures?'partial':'success',received,sent:readOnly?null:sent,divergences,archivedCount,archiveFailures,readOnly},devices,uploadedClock);
    return {devices:devices.filter(d=>d.kind==='permanent').length,temporary:devices.filter(d=>d.kind==='temporary').length,archived:devices.filter(d=>d.kind==='archived').length,archivedCount,archiveFailures,readOnly,records:upload.transactions.length,received,sent,divergences};
  };
  try {
    if(typeof navigator!=='undefined' && navigator.locks?.request) return await navigator.locks.request('vidaplus-drive-sync',{ifAvailable:true},async lock=>{
      if(!lock){const e=new Error('Outra aba está sincronizando.');e.code='DRIVE_BUSY';throw e;}
      return execute();
    });
    return await execute();
  } catch(e){
    driveHistory({at:new Date().toISOString(),mode,status:'error',error:driveSafeError(e),localApplied,received,divergences},devices);
    throw e;
  } finally {
    driveSyncBusy = false;
    driveRenderSecurity();
  }
}

async function driveSyncNow() {
  if (driveSyncBusy || driveAuthBusy || driveRecoveryBusy) return;
  if (!driveClientId()) {driveSetStatus('O login Google ainda precisa ser configurado para este app.',true);return;}
  const button=typeof document!=='undefined'?document.getElementById('drive-sync-start'):null;
  driveAuthBusy=true;
  if(button)button.disabled=true;
  let syncing=false;
  try {
    driveSetStatus('Conectando à sua conta Google...');
    const token=driveTokenValid()?driveAccess.token:await driveRequestToken();
    syncing=true;
    driveSetStatus('Mesclando os dados e salvando o backup no Drive...');
    const result=await driveSyncWithToken(token);
    driveSetStatus(`Sincronização concluída. ${result.records} lançamento(s); ${result.devices} aparelho(s) permanente(s); ${result.temporary} temporário(s).`);
    toast(result.archiveFailures?'Dados sincronizados; parte dos arquivos não foi arquivada.':result.readOnly?'Dados já confirmados no Drive; nenhum arquivo novo.':'Dados sincronizados no Google Drive');
  } catch(e){
    if(!syncing)driveHistory({at:new Date().toISOString(),mode:'manual',status:'error',error:'Autorização Google não concluída.'});
    driveSetStatus(e.message||'Não foi possível sincronizar com o Drive.',true);
    try{toast(e.message||'Falha ao sincronizar com o Google Drive');}catch(e2){/* ignora */}
  } finally {
    driveAuthBusy=false;
    if(button)button.disabled=false;
    driveRenderSecurity();
  }
}

function driveFormatDate(value) {
  const d=new Date(value||'');
  return Number.isNaN(d.getTime())?'Não informado':new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(d);
}
function driveChangeText(d) {
  return d?`+${d.added} novos · ${d.updated} alterados · −${d.deleted} excluídos`:'Não apurado';
}
function driveDiffDetails(d) {
  return d && Object.keys(d.collections||{}).length
    ? Object.entries(d.collections).map(([key,c])=>`<li>${esc(DRIVE_COLLECTION_LABELS[key]||key)}: ${esc(driveChangeText(c))}</li>`).join('')
    : '<li>Nenhuma alteração de registros.</li>';
}
function driveSecurityHTML() {
  const security=driveSecurityState(), history=Array.isArray(security.history)?security.history:[];
  const devices=Array.isArray(security.devices)?security.devices:[];
  const currentClock=Number(db.meta?.sync?.clock||0);
  const pending=security.uploadedClock==null?'Ainda não apurado':currentClock>security.uploadedClock?'Alterações locais desde o último envio':'Sem novas alterações identificadas pelo carimbo local';
  const last=history[0], temporary=driveSessionState().temporary;
  const ready=!(driveSyncBusy||driveAuthBusy||driveRecoveryBusy);
  const groupKind=d=>d.kind||'permanent';
  const deviceRow=d=>{
    const cmp=driveCompareVersions(d.appVersion,APP_VERSION);
    const title=d.label||('Aparelho '+String(d.name||'').replace(DRIVE_FILE_SUFFIX,'').slice(-8));
    return `<div class="drive-security-row"><b>${esc(title)}${d.own?' · Esta sessão':''}</b><small>Arquivo atualizado: ${esc(driveFormatDate(d.modifiedAt))} · Último envio: ${esc(driveFormatDate(d.generatedAt||d.confirmedAt||d.modifiedAt))} · Versão: ${esc(d.appVersion||'Não informada')} · Schema: ${esc(String(d.schema||'Não informado'))}${cmp===-1?' · Atualização disponível':''}</small>
    ${d.id?`<div class="drive-device-actions"><label>Nome <input class="input" maxlength="24" data-drive-label value="${esc(d.label||'')}" placeholder="Ex.: meu PC"></label><button type="button" class="btn ghost small" data-drive-rename="${esc(d.id)}" ${ready?'':'disabled'}>Renomear</button></div>`:''}
    ${d.id&&!d.own&&groupKind(d)!=='archived'&&!temporary?`<label class="drive-security-toggle"><input type="checkbox" data-drive-archive="${esc(d.id)}" ${ready?'':'disabled'}> Selecionar para consolidar e arquivar</label>`:''}
    ${d.history?.length?`<details><summary>Histórico compartilhado</summary>${d.history.map(h=>`<p class="hint">${esc(driveFormatDate(h.at))} · ${esc(h.status||'')} · ${esc(h.mode||'')}${h.error?' · '+esc(h.error):''}</p>`).join('')}</details>`:''}</div>`;
  };
  const group=(kind,title)=>{const rows=devices.filter(d=>groupKind(d)===kind);return `<details class="drive-device-group" ${kind==='permanent'?'open':''}><summary><b>${title} (${rows.length})</b></summary>${rows.length?rows.map(deviceRow).join(''):'<p class="hint">Nenhum arquivo nesta categoria.</p>'}</details>`;};
  const backups=driveRecoveryEntries();
  return `
    <div class="drive-security-summary">
      <div class="drive-security-stat"><small>Última sincronização confirmada</small><b>${esc(driveLastSyncLabel().replace('Última sincronização neste aparelho: ','').replace('Ainda não sincronizado neste aparelho','Não realizado'))}</b></div>
      <div class="drive-security-stat"><small>Autorização nesta sessão</small><b>${driveTokenValid()?'Válida':'Não confirmada'}</b></div>
      <div class="drive-security-stat"><small>Dados locais</small><b>${esc(pending)}</b></div>
      <div class="drive-security-stat"><small>Última operação registrada</small><b>${last?(last.status==='success'?'Concluída':'Não concluída'):'Sem histórico'}</b></div>
    </div>
    ${driveDiagnosticsError?`<p class="hint" style="color:var(--red)">${esc(driveDiagnosticsError)}</p>`:''}
    <div class="drive-security-group">
      <h3>Sincronização automática</h3>
      <label class="drive-security-toggle"><input type="checkbox" id="drive-auto-enable" ${driveAutoEnabled()?'checked':''}> A cada minuto</label>
      <p class="hint">${esc(driveAutoState())}. Apenas com o aplicativo aberto, internet e autorização válida. Não roda em segundo plano nem solicita login automaticamente.</p>
      <button type="button" class="btn ghost small block" data-drive-stop-auth ${driveTokenValid()?'':'disabled'}>Encerrar autorização desta sessão</button>
    </div>
    <div class="drive-security-group">
      <h3>Gerenciar dispositivos</h3>
      <p class="hint">Dispositivos observados na última consulta. Arquivados e temporários não contam como permanentes; seus backups continuam protegidos e disponíveis para mesclagem.</p>
      ${group('permanent','Permanentes')}${group('temporary','Temporários')}${group('archived','Arquivados')}
      <button type="button" class="btn ghost small block" data-drive-consolidate ${ready&&!temporary?'':'disabled'}>Consolidar e arquivar selecionados</button>
      <p class="hint">A consolidação grava e verifica uma cópia completa neste aparelho permanente antes de arquivar os selecionados. Nenhum arquivo é apagado. Sessões temporárias sem atualização há 24 horas são arquivadas automaticamente ao sincronizar neste aparelho permanente. Um dispositivo pode voltar a ficar ativo.</p>
    </div>
    <div class="drive-security-group">
      <h3>Backups e recuperação</h3>
      <p class="hint">Até três versões locais rotativas, além do backup automático anterior. Restaure registros selecionados, sem apagar o restante. Exporte backups importantes para guardar fora do navegador.</p>
      <button class="btn ghost small block" type="button" data-drive-checkpoint ${driveSyncBusy||driveAuthBusy||driveRecoveryBusy?'disabled':''}>Criar backup agora</button>
      ${backups.length?backups.map(b=>`<div class="drive-security-row"><b>${esc(b.reason||'Backup')}</b><small>${esc(b.at?driveFormatDate(b.at):'Horário não registrado')} · ${Math.ceil(b.raw.length/1024)} KB aprox.</small><div class="drive-security-actions"><button class="btn ghost small" type="button" data-drive-recovery="${esc(b.id)}" ${driveSyncBusy||driveAuthBusy||driveRecoveryBusy?'disabled':''}>Visualizar e recuperar</button><button class="btn ghost small" type="button" data-drive-download="${esc(b.id)}">Exportar</button></div></div>`).join(''):'<p class="hint">Nenhum backup local disponível nesta central.</p>'}
    </div>
    <div class="drive-security-group">
      <h3>Histórico neste aparelho</h3>
      <p class="hint">Até 30 operações. Divergências são versões diferentes ou exclusões concorrentes possíveis; não comprovam edição simultânea. As regras atuais de mesclagem continuam valendo.</p>
      ${history.length?history.map(h=>`<details class="drive-security-row"><summary><b>${h.status==='success'?'Concluída':h.status==='partial'?'Parcial':'Falhou'} · ${h.mode==='automatic'?'Automática':h.mode==='recovery'?'Recuperação':h.mode==='consolidation'?'Consolidação':'Manual'}</b> <small>${esc(driveFormatDate(h.at))}</small></summary>
      ${h.error?`<p class="hint">${esc(h.error)}${h.localApplied?' Dados mesclados localmente; envio não confirmado.':''}</p>`:''}
      ${h.archivedCount>0||h.archiveFailures>0?`<p>Arquivados: ${h.archivedCount} · Não arquivados: ${h.archiveFailures||0}</p>`:''}
      ${h.restored!=null?`<p>${h.restored} registro(s) restaurado(s).</p>`:''}
      ${h.received?`<p><b>Recebidos:</b> ${esc(driveChangeText(h.received))}</p><ul>${driveDiffDetails(h.received)}</ul>`:''}
      ${h.sent?`<p><b>Alterações no arquivo deste aparelho:</b> ${esc(driveChangeText(h.sent))}</p><ul>${driveDiffDetails(h.sent)}</ul>`:''}
      ${h.divergences?`<p><b>Divergências detectadas:</b> ${Number(h.divergences.count)||0}</p>${h.divergences.items?.length?`<ul>${h.divergences.items.map(d=>`<li>${esc(DRIVE_COLLECTION_LABELS[d.key]||d.key)} · ${esc(d.id)} · ${esc(d.kind)}</li>`).join('')}</ul>`:''}`:''}
      </details>`).join(''):'<p class="hint">Nenhuma operação registrada.</p>'}
    </div>`;
}
function driveRenderSecurity() {
  if(typeof document==='undefined')return;
  const panel=document.getElementById('drive-security-panel');
  if(panel)try{
    const checked=new Set(Array.from(panel.querySelectorAll('[data-drive-archive]:checked')).map(e=>e.dataset.driveArchive));
    const opened=Array.from(panel.querySelectorAll('.drive-device-group')).map(e=>e.open);
    if(!driveSyncBusy&&!driveAuthBusy&&!driveRecoveryBusy&&document.activeElement?.matches?.('[data-drive-label]'))return;
    panel.innerHTML=driveSecurityHTML();
    if(!driveSyncBusy&&!driveAuthBusy&&!driveRecoveryBusy){
      panel.querySelectorAll('[data-drive-archive]').forEach(e=>{e.checked=checked.has(e.dataset.driveArchive);});
      if(opened.length)panel.querySelectorAll('.drive-device-group').forEach((e,i)=>{e.open=!!opened[i];});
    }
  }catch(e){panel.textContent='Não foi possível carregar o diagnóstico local.';}
  const session=document.getElementById('drive-temporary-mode');
  if(session){session.checked=driveSessionState().temporary;session.disabled=driveSyncBusy||driveAuthBusy||driveRecoveryBusy;}
  const hint=document.getElementById('drive-session-hint');
  if(hint)hint.textContent=driveSessionState().temporary?'Modo temporário ativo. Confirme a sincronização antes de fechar a guia.':'Ative antes de sincronizar na guia anônima. Não altera seus dados.';
  const status=document.getElementById('drive-sync-status');
  if(status){status.textContent=driveStatusText;status.style.color=driveStatusError?'var(--red)':'';}
  const btn=document.getElementById('drive-sync-start');
  if(btn)btn.disabled=!driveClientId()||driveSyncBusy||driveAuthBusy||driveRecoveryBusy;
}
function driveDownloadRecovery(id) {
  const entry=driveRecoveryEntries().find(b=>b.id===id);
  if(!entry){toast('Backup não encontrado');return;}
  try {
    const blob=new Blob([entry.raw],{type:'application/json'});
    const link=document.createElement('a'), url=URL.createObjectURL(blob);
    link.href=url;link.download='vidaplus-recuperacao-'+todayISO()+'-'+id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){toast('Não foi possível exportar este backup.');}
}
function driveRecordLabel(r) {return r?.name||r?.description||r?.note||r?.title||r?.date||r?.id||'Registro';}
function driveRecordPreview(r) {
  if(!r)return 'Ausente no aparelho';
  const copy={...r};delete copy._sync;
  return JSON.stringify(copy,null,2);
}
function openDriveRecoverySheet(id) {
  if(driveSyncBusy||driveAuthBusy||driveRecoveryBusy){toast('Aguarde a sincronização ou recuperação.');return;}
  try {
    const entry=driveRecoveryEntries().find(e=>e.id===id);
    const items=driveRecoveryCandidates(entry), expected=JSON.stringify(db);
    openSheet(`
      ${sheetHead('Recuperação seletiva')}
      <p class="sheet-lead">Escolha apenas os registros que deseja recuperar. Confira o conteúdo atual e o do backup antes de confirmar. Os demais registros serão mantidos.</p>
      <p class="hint">${esc(entry.reason)} · ${esc(driveFormatDate(entry.at))} · ${items.length} diferença(s)</p>
      ${items.length?items.map((c,i)=>`<div class="drive-security-row">
        <label class="drive-security-toggle"><input type="checkbox" data-drive-select="${i}"> <span><b>${esc(driveRecordLabel(c.record))}</b><small style="display:block">${esc(DRIVE_COLLECTION_LABELS[c.key])} · ${c.current?'Atualizar registro':'Recuperar registro ausente'}</small></span></label>
        <details><summary>Comparar conteúdo</summary><p class="hint">Atual</p><pre class="drive-record-preview">${esc(driveRecordPreview(c.current))}</pre><p class="hint">Backup</p><pre class="drive-record-preview">${esc(driveRecordPreview(c.record))}</pre></details></div>`).join(''):'<p>Nenhum registro diferente para recuperar.</p>'}
      <button type="button" class="btn primary block" id="drive-recovery-confirm" disabled>Confirmar seleção (0)</button>
      <button type="button" class="btn ghost block" id="drive-recovery-back">Voltar à central</button>`,{
        onMount(sheet){
          const confirm=sheet.querySelector('#drive-recovery-confirm');
          const selected=()=>Array.from(sheet.querySelectorAll('[data-drive-select]:checked')).map(el=>items[Number(el.dataset.driveSelect)]).filter(Boolean).map(c=>({key:c.key,id:c.id}));
          sheet.addEventListener('change',()=>{const count=selected().length;confirm.disabled=!count;confirm.textContent=`Confirmar seleção (${count})`;});
          sheet.querySelector('#drive-recovery-back').addEventListener('click',openDriveSyncSheet);
          confirm.addEventListener('click',()=>{
            const selection=selected();if(!selection.length)return;
            confirmSheet({title:'Recuperar registros',message:`Recuperar ${selection.length} registro(s) selecionado(s)? Será criado um backup antes de qualquer alteração; os demais registros serão mantidos.`,confirmLabel:'Recuperar',danger:true,onConfirm:async()=>{
              try {
                const apply=()=>driveRestoreSelected(id,selection,expected,entry.raw);
                const count=typeof navigator!=='undefined' && navigator.locks?.request
                  ? await navigator.locks.request('vidaplus-drive-sync',{ifAvailable:true},lock=>{if(!lock)throw new Error('Outra aba está sincronizando.');return apply();})
                  : apply();
                toast(`${count} registro(s) recuperado(s). Sincronize para enviar as alterações.`);openDriveSyncSheet();
              }catch(e){toast(e.message||'Recuperação não concluída');openDriveRecoverySheet(id);}
            }});
          });
        }
      });
  }catch(e){toast(e.message||'Não foi possível abrir o backup');}
}

function openDriveSyncSheet() {
  if(typeof document==='undefined')return;
  const configured=!!driveClientId();
  openSheet(`
    ${sheetHead('Sincronizar no Google Drive')}
    <p class="sheet-lead">Central de segurança — combine os dados dos aparelhos em uma pasta privada chamada <b>Vida+</b>.</p>
    ${configured?'':'<p class="hint" style="color:var(--red)">Falta configurar o Client ID OAuth do Google para este app. O app não solicita sua senha nem guarda o token do Google.</p>'}
    <div class="drive-session-mode"><label class="drive-security-toggle"><input type="checkbox" id="drive-temporary-mode" ${driveSessionState().temporary?'checked':''}> Usar sessão temporária (guia anônima)</label>
    <p class="hint" id="drive-session-hint"></p></div>
    <button class="btn primary block" type="button" id="drive-sync-start" ${configured&&!driveSyncBusy&&!driveAuthBusy&&!driveRecoveryBusy?'':'disabled'}>${icon('cloud')}Sincronizar agora / autorizar Google</button>
    <p class="hint" id="drive-sync-status" role="status" aria-live="polite" style="${driveStatusError?'color:var(--red)':''}">${esc(driveStatusText)}</p>
    <div id="drive-security-panel">${driveSecurityHTML()}</div>
    <p class="hint">Use a mesma conta Google em todos os aparelhos. Não compartilhe a pasta Vida+ com outras pessoas. As alterações ficam neste aparelho até confirmação de envio.</p>`,{
    onMount(sheet){
      sheet.querySelector('#drive-sync-start').addEventListener('click',driveSyncNow);
      driveRenderSecurity();
      sheet.addEventListener('change',e=>{if(e.target.id==='drive-auto-enable')driveSetAutoEnabled(e.target.checked);if(e.target.id==='drive-temporary-mode')driveSetTemporary(e.target.checked);});
      sheet.addEventListener('click',e=>{
        if(e.target.closest('[data-drive-stop-auth]'))driveForgetAuthorization();
        const rename=e.target.closest('[data-drive-rename]');
        const consolidate=e.target.closest('[data-drive-consolidate]');
        if(rename||consolidate){
          if(driveSyncBusy||driveAuthBusy||driveRecoveryBusy)return;
          const ids=consolidate?Array.from(sheet.querySelectorAll('[data-drive-archive]:checked')).map(el=>el.dataset.driveArchive):[];
          const label=rename?rename.closest('.drive-device-actions').querySelector('[data-drive-label]').value:'';
          if(consolidate&&(!ids.length||!confirm('Consolidar e arquivar '+ids.length+' dispositivo(s)? Nenhum backup será excluído.')))return;
          if(rename&&!driveLabel(label)){toast('Informe um nome.');return;}
          void (async()=>{
            try{
              // Authorization occurs before the operation acquires the sync lock.
              driveAuthBusy=true;
              const token=driveTokenValid()?driveAccess.token:await driveRequestToken();
              driveAuthBusy=false;
              if(rename){await driveRenameDevice(rename.dataset.driveRename,label,token);toast('Nome atualizado');}
              else {const r=await driveSyncWithToken(token,'consolidation',ids);toast(r.archiveFailures?'Consolidação parcial: '+r.archivedCount+' arquivado(s); repita a consulta.':r.archivedCount+' dispositivo(s) arquivado(s) com segurança');}
            }catch(err){toast(err.message||'Operação não confirmada');}
            finally{driveAuthBusy=false;driveRenderSecurity();}
          })();
          return;
        }

        const backup=e.target.closest('[data-drive-checkpoint]');
        if(backup){
          if(driveSyncBusy||driveAuthBusy||driveRecoveryBusy)return;
          try{driveAssertCurrentLocal();driveSaveRecovery(db,'Backup manual');toast('Backup local confirmado');}
          catch(err){toast('Backup não confirmado: '+err.message);}
          driveRenderSecurity();
        }
        const recovery=e.target.closest('[data-drive-recovery]');if(recovery)openDriveRecoverySheet(recovery.dataset.driveRecovery);
        const download=e.target.closest('[data-drive-download]');if(download)driveDownloadRecovery(download.dataset.driveDownload);
      });
    }
  });
}
