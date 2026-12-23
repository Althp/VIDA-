'use strict';

/* ============================================================
   Vida+ — núcleo: utilitários, armazenamento, cálculos, UI base
   ============================================================ */

const APP_VERSION = '1.10.19';
const STORAGE_KEY = 'vidaplus.v2';
const DB_VERSION = 4;
const AUTOBACKUP_KEY = 'vidaplus.autobackup';
const CORRUPT_KEY = 'vidaplus.corrupt';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function icon(name, cls = '') {
  return `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}
function formatRich(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}
function capitalize(s) {
  s = String(s == null ? '' : s);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function stripAccents(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function normalizeText(s) {
  return stripAccents(String(s == null ? '' : s).toLowerCase()).replace(/\s+/g, ' ').trim();
}
function hexToRgba(hex, a) {
  const h = String(hex || '#8e8e93').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(n.slice(0, 2), 16) || 0;
  const g = parseInt(n.slice(2, 4), 16) || 0;
  const b = parseInt(n.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/* ---------- dinheiro ---------- */
const nfBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
function fmtMoney(cents) {
  return nfBRL.format((Number(cents) || 0) / 100);
}
function fmtMoneyCompact(cents) {
  const abs = Math.abs(cents) / 100;
  const sign = cents < 0 ? '-' : '';
  if (abs >= 1000000) return `${sign}R$ ${(abs / 1000000).toFixed(1).replace('.', ',')} mi`;
  if (abs >= 1000) return `${sign}R$ ${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace('.', ',')} mil`;
  return nfBRL.format(cents / 100);
}
function parseMoney(input) {
  if (typeof input === 'number') return Math.round(input * 100);
  let s = String(input == null ? '' : input).replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const neg = s.startsWith('-');
  s = s.replace(/-/g, '');
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    const parts = s.split('.');
    if (parts.length > 2) s = parts.join('');
    else if (parts.length === 2 && parts[1].length === 3) s = parts.join('');
  }
  const n = parseFloat(s);
  if (!isFinite(n)) return 0;
  return Math.round((neg ? -n : n) * 100);
}
// Validação exclusiva de campos monetários: distingue zero, vazio e erro.
function parseMoneyField(input, allowEmpty = false) {
  const text = String(input ?? '').trim();
  if (!text) return allowEmpty ? 0 : null;
  const value = text.replace(/^(-?)\s*R\$\s*/i, '$1');
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  let whole, fractional = '';
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(unsigned)) {
    [whole, fractional = ''] = unsigned.split(',');
    whole = whole.replace(/\./g, '');
  } else if (/^\d+(?:[,.]\d{1,2})?$/.test(unsigned)) {
    [whole, fractional = ''] = unsigned.split(/[,.]/);
  } else return null;
  const cents = Number(whole + fractional.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

function amountToInput(cents) {
  return ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',');
}

/* ---------- datas ---------- */
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const pad2 = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayISO = () => toISO(new Date());
function fromISO(iso) {
  const p = String(iso || '').split('-').map(Number);
  if (p.length < 3 || !p[0] || !p[1] || !p[2]) return new Date();
  return new Date(p[0], p[1] - 1, p[2]);
}
function addDays(iso, n) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function monthKey(iso) {
  return String(iso || '').slice(0, 7);
}
function currentMonth() {
  return todayISO().slice(0, 7);
}
function monthAdd(mk, delta) {
  const parts = String(mk).split('-').map(Number);
  const d = new Date(parts[0], (parts[1] - 1) + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}
function monthLabel(mk) {
  const [y, m] = String(mk).split('-').map(Number);
  return capitalize(`${MONTHS[(m || 1) - 1]} de ${y}`);
}
function monthShortLabel(mk) {
  const [y, m] = String(mk).split('-').map(Number);
  return `${MONTHS_SHORT[(m || 1) - 1]}/${String(y || 0).slice(2)}`;
}
function daysInMonth(mk) {
  const [y, m] = String(mk).split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
function dayDiff(a, b) {
  return Math.round((fromISO(a) - fromISO(b)) / 86400000);
}
function weekdayIndex(iso) {
  return fromISO(iso).getDay();
}
// Display only: keep ISO dates in storage and native input values.
function displayDateBR(iso) {
  return isValidDateISO(iso) ? iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4) : String(iso || '');
}
function humanDate(iso) {
  if (!iso) return '';
  const today = todayISO();
  const diff = dayDiff(iso, today);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  const d = fromISO(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]}${sameYear ? '' : ' de ' + d.getFullYear()}`;
}
function fmtDateLong(iso, forceYear = false) {
  if (!iso) return '';
  const d = fromISO(iso);
  const y = d.getFullYear();
  const showYear = forceYear || y !== new Date().getFullYear();
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}${showYear ? ' de ' + y : ''}`;
}
function isValidDateISO(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) && toISO(fromISO(iso)) === iso;
}
function clampDay(mk, day) {
  return `${mk}-${pad2(Math.min(Math.max(1, day || 1), daysInMonth(mk)))}`;
}

/* ============================================================
   Armazenamento
   ============================================================ */

const DEFAULT_CATEGORIES = [
  { id: 'cat-food', name: 'Alimentação', type: 'expense', icon: 'cart', color: '#ff9500', budget: 0 },
  { id: 'cat-transport', name: 'Transporte', type: 'expense', icon: 'truck', color: '#007aff', budget: 0 },
  { id: 'cat-home', name: 'Moradia', type: 'expense', icon: 'home', color: '#5856d6', budget: 0 },
  { id: 'cat-health', name: 'Saúde', type: 'expense', icon: 'heart', color: '#ff2d55', budget: 0 },
  { id: 'cat-leisure', name: 'Lazer', type: 'expense', icon: 'film', color: '#af52de', budget: 0 },
  { id: 'cat-edu', name: 'Educação', type: 'expense', icon: 'book', color: '#30b0c7', budget: 0 },
  { id: 'cat-shop', name: 'Compras', type: 'expense', icon: 'bag', color: '#ff3b30', budget: 0 },
  { id: 'cat-bills', name: 'Contas', type: 'expense', icon: 'zap', color: '#ffcc00', budget: 0 },
  { id: 'cat-other', name: 'Outros', type: 'expense', icon: 'layers', color: '#8e8e93', budget: 0 },
  { id: 'cat-salary', name: 'Salário', type: 'income', icon: 'briefcase', color: '#34c759', budget: 0 },
  { id: 'cat-freelance', name: 'Freelance', type: 'income', icon: 'award', color: '#00c7be', budget: 0 },
  { id: 'cat-invest', name: 'Investimentos', type: 'income', icon: 'chart', color: '#5856d6', budget: 0 },
  { id: 'cat-gift', name: 'Presente', type: 'income', icon: 'gift', color: '#ff2d55', budget: 0 },
  { id: 'cat-other-in', name: 'Outras receitas', type: 'income', icon: 'dollar', color: '#34c759', budget: 0 },
];

const DEFAULT_ACCOUNTS = [
  { id: 'acc-bank', name: 'Conta principal', type: 'checking', color: '#007aff', initial: 0 },
  { id: 'acc-cash', name: 'Dinheiro', type: 'cash', color: '#34c759', initial: 0 },
  { id: 'acc-save', name: 'Poupança', type: 'savings', color: '#5856d6', initial: 0 },
];

function syncSeedStamp() {
  return { at: 0, device: '', seed: true };
}

function defaultDB(name = '') {
  return {
    version: DB_VERSION,
    settings: { name: name || '', theme: 'auto', notifications: false, haptics: true, onboarded: false },
    accounts: DEFAULT_ACCOUNTS.map((a) => ({ ...a, _sync: syncSeedStamp() })),
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, _sync: syncSeedStamp() })),
    transactions: [],
    events: [],
    tasks: [],
    goals: [],
    rules: [],
    transactionTemplates: [],
    chat: [],
    accountClosings: [],
    bills: [],
    meta: { lastBriefing: '', createdAt: Date.now() },
  };
}

// RC1: recognize the source schema without transforming its bytes.
function inspectSchemaMode(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Number.isSafeInteger(raw.version) || raw.version < 1) return 'invalid';
  if (raw.version === 5) return 'v5-protected';
  if (raw.version > DB_VERSION) return 'future';
  return 'legacy';
}
function newerDBSchema(raw) {
  return raw && Number(raw.version) > DB_VERSION;
}
function assertCompatibleDB(raw) {
  if (raw == null) return;
  const mode = inspectSchemaMode(raw);
  if (mode === 'v5-protected' || mode === 'future') throw new Error('Dados de uma versão mais recente do Vida+. Atualize o aplicativo antes de continuar.');
  if (mode !== 'legacy') throw new Error('Schema desconhecido ou inválido; dados preservados.');
  if (!Array.isArray(raw.transactions) || !Array.isArray(raw.categories) ||
      ['accounts','events','tasks','goals','rules','transactionTemplates','chat','accountClosings','bills'].some(k=>k in raw && raw[k]!==undefined && !Array.isArray(raw[k]))) {
    throw new Error('Coleções incompatíveis; dados preservados.');
  }
}
function readLocalSchema() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return {mode:'empty',raw,parsed:null};
    try {
      const parsed = JSON.parse(raw);
      const mode=inspectSchemaMode(parsed);
      if(mode==='legacy') {
        try { assertCompatibleDB(parsed); } catch(_) { return {mode:'invalid',raw,parsed}; }
      }
      return {mode,raw,parsed};
    } catch (_) { return {mode:'invalid',raw,parsed:null,corrupt:true}; }
  } catch (_) { return {mode:'unavailable',raw:null,parsed:null}; }
}
function assertWritableLegacyStorage() {
  if (ISOLATED_V5_APP) throw new Error('Gravação V4 bloqueada na homologação');
  assertCompatibleDB(db);
  const state = readLocalSchema();
  if (state.mode !== 'empty' && state.mode !== 'legacy') {
    assertCompatibleDB(state.parsed);
    throw new Error('Base local indisponível ou inválida; dados preservados.');
  }
  return state;
}
function normalizeDB(raw) {
  const d = defaultDB();
  if (raw == null) return d;
  assertCompatibleDB(raw);
  const out = { ...d, ...raw };
  out.settings = { ...d.settings, ...(raw.settings || {}) };
  out.meta = { ...d.meta, ...(raw.meta || {}) };
  out.accounts = Array.isArray(raw.accounts) && raw.accounts.length ? raw.accounts.map((a) => ({ initial: 0, color: '#007aff', type: 'checking', ...a })) : d.accounts;
  out.categories = Array.isArray(raw.categories) && raw.categories.length
    ? raw.categories.map((c) => ({ budget: 0, color: '#8e8e93', icon: 'layers', type: 'expense', ...c }))
    : d.categories;
  for (const k of ['transactions', 'events', 'tasks', 'goals', 'rules', 'transactionTemplates', 'chat', 'accountClosings', 'bills']) {
    out[k] = Array.isArray(raw[k]) ? raw[k] : [];
  }
  out.version = DB_VERSION;
  return out;
}

function loadDB() {
  const state = readLocalSchema();
  if (state.mode === 'legacy') {
    if (state.parsed.version !== DB_VERSION) {
      try { if (!localStorage.getItem(AUTOBACKUP_KEY)) localStorage.setItem(AUTOBACKUP_KEY,state.raw); } catch (_) {}
    }
    return normalizeDB(state.parsed);
  }
  if (state.mode === 'v5-protected' || state.mode === 'future') return state.parsed;
  if (state.mode === 'invalid' && state.raw !== null) {
    try { if (!localStorage.getItem(CORRUPT_KEY)) localStorage.setItem(CORRUPT_KEY,state.raw); } catch (_) {}
  }
  return defaultDB();
}
function getRawAutoBackup() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(AUTOBACKUP_KEY) || '';
  } catch (e) { /* ignora */ }
  return '';
}
function restoreAutoBackup() {
  const raw = getRawAutoBackup();
  if (!raw) { toast('Nenhum backup automático disponível'); return false; }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    toast('Backup automático inválido');
    return false;
  }
  if (!parsed || typeof parsed !== 'object') { toast('Backup automático inválido'); return false; }
  const source=readLocalSchema();
  try {
    assertCompatibleDB(parsed);
    if (ISOLATED_V5_APP) throw Error('Recuperação V4 bloqueada na homologação');
    if (!source.corrupt) assertWritableLegacyStorage();
    else if (localStorage.getItem(CORRUPT_KEY)!==source.raw) throw Error('Cópia original não confirmada');
  } catch(e) { toast(e.message); return false; }
  const previous = db;
  db = normalizeDB(parsed);
  db.settings.onboarded = true;
  if (source.corrupt) {
    // Only an explicitly requested restoration of syntactically broken JSON.
    // Unknown valid schemas and V5 are never eligible.
    try {
      if (localStorage.getItem(STORAGE_KEY)!==source.raw || localStorage.getItem(CORRUPT_KEY)!==source.raw) throw Error('Original alterado');
      const restored=JSON.stringify(db);
      localStorage.setItem(STORAGE_KEY,restored);
      if(localStorage.getItem(STORAGE_KEY)!==restored) throw Error('Restauração não confirmada');
    } catch(e) { db=previous;toast(e.message);return false; }
  } else if (!saveDB()) { db = previous; return false; }
  applyTheme();
  if (typeof refresh === 'function' && !(source.corrupt && typeof document !== 'undefined' && document.getElementById('protected-export'))) refresh();
  toast('Backup automático restaurado');
  return true;
}
function backupStale() {
  const last = db.meta && db.meta.lastBackupAt;
  if (!last) return 'never';
  return dayDiff(todayISO(), last) > 7 ? 'old' : '';
}
const SYNC_COLLECTIONS = ['accounts', 'categories', 'transactions', 'events', 'tasks', 'goals', 'rules', 'transactionTemplates', 'chat', 'accountClosings', 'bills'];
let SYNC_APPLYING_REMOTE = false;

function syncMeta(dbValue) {
  dbValue.meta = dbValue.meta && typeof dbValue.meta === 'object' ? dbValue.meta : {};
  const state = dbValue.meta.sync && typeof dbValue.meta.sync === 'object' ? dbValue.meta.sync : {};
  state.device = state.device || uid();
  state.clock = Math.max(0, Number(state.clock) || 0);
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : { at: 0, device: '' };
  state.tombstones = state.tombstones && typeof state.tombstones === 'object' ? state.tombstones : {};
  for (const key of SYNC_COLLECTIONS) {
    state.tombstones[key] = state.tombstones[key] && typeof state.tombstones[key] === 'object' ? state.tombstones[key] : {};
  }
  dbValue.meta.sync = state;
  return state;
}

function syncRecordData(record) {
  const copy = { ...record };
  delete copy._sync;
  return JSON.stringify(copy);
}

// Comparar valores (não a ordem das propriedades introduzida pela normalização).
function syncCanonicalRecord(record) {
  const stable = (value) => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') return Object.fromEntries(
      Object.keys(value).sort().map((k) => [k, stable(value[k])]));
    return value;
  };
  const copy = { ...record };
  delete copy._sync;
  return JSON.stringify(stable(copy));
}

function syncIsDefaultRecord(key, item) {
  const defaults = key === 'accounts' ? DEFAULT_ACCOUNTS : key === 'categories' ? DEFAULT_CATEGORIES : [];
  const standard = defaults.find((record) => record.id === item.id);
  return !!standard && syncCanonicalRecord(item) === syncCanonicalRecord(standard);
}

function syncIsSeed(key, item) {
  return syncIsDefaultRecord(key, item) && (!item._sync || item._sync.seed === true);
}

// Versões anteriores marcavam os padrões na inicialização. Em um primeiro
// envio a uma nuvem já existente, padrões legados indistinguíveis de um
// placeholder ficam subordinados aos registros remotos. Edições da versão
// atual são marcadas explicitamente e não são rebaixadas.
function syncPrepareFirstDriveDB(value) {
  const copy = normalizeDB(JSON.parse(JSON.stringify(value)));
  for (const key of ['accounts', 'categories']) {
    for (const record of copy[key]) {
      if (syncIsDefaultRecord(key, record) && (!record._sync || record._sync.seed !== false)) {
        record._sync = syncSeedStamp();
      }
    }
  }
  return copy;
}

function syncStampLocalChanges(next, previous) {
  const state = syncMeta(next);
  const tick = () => { state.clock = Math.max(Date.now(), state.clock + 1); return { at: state.clock, device: state.device, seed: false }; };
  for (const key of SYNC_COLLECTIONS) {
    const before = new Map((Array.isArray(previous && previous[key]) ? previous[key] : []).filter((x) => x && x.id != null).map((x) => [String(x.id), x]));
    const current = new Map((Array.isArray(next[key]) ? next[key] : []).filter((x) => x && x.id != null).map((x) => [String(x.id), x]));
    for (const [id, item] of current) {
      const old = before.get(id);
      const initializing = !old && (!previous || !Array.isArray(previous[key]) || previous[key].length === 0);
      if (initializing && syncIsSeed(key, item)) item._sync = syncSeedStamp();
      else if (!old || syncCanonicalRecord(old) !== syncCanonicalRecord(item)) item._sync = tick();
      if (item._sync && !syncIsSeed(key, item) && state.tombstones[key][id]) delete state.tombstones[key][id];
    }
    for (const [id] of before) {
      if (!current.has(id)) state.tombstones[key][id] = tick();
    }
  }
  if (previous && JSON.stringify(previous.settings || {}) !== JSON.stringify(next.settings || {})) state.settings = tick();
}

function syncCompareStamp(a, b, leftData = '', rightData = '') {
  const sa = a && typeof a === 'object' ? a : {};
  const sb = b && typeof b === 'object' ? b : {};
  const ta = Number(sa.at) || 0;
  const tb = Number(sb.at) || 0;
  if (ta !== tb) return ta > tb ? 1 : -1;
  const da = String(sa.device || '');
  const db = String(sb.device || '');
  if (da !== db) return da > db ? 1 : -1;
  return String(leftData) === String(rightData) ? 0 : String(leftData) > String(rightData) ? 1 : -1;
}

function syncMergeDatabases(local, remote) {
  if (!local || !remote) throw Error('Snapshot ausente');
  assertCompatibleDB(local);
  assertCompatibleDB(remote);
  const left = normalizeDB(local);
  const right = normalizeDB(remote);
  const leftState = syncMeta(left);
  const rightState = syncMeta(right);
  const merged = { ...left, settings: { ...left.settings } };
  const state = {
    device: leftState.device,
    clock: Math.max(leftState.clock, rightState.clock),
    settings: syncCompareStamp(leftState.settings, rightState.settings, JSON.stringify(left.settings), JSON.stringify(right.settings)) >= 0 ? leftState.settings : rightState.settings,
    tombstones: {},
  };
  merged.settings = syncCompareStamp(leftState.settings, rightState.settings, JSON.stringify(left.settings), JSON.stringify(right.settings)) >= 0
    ? { ...left.settings } : { ...right.settings };
  merged.settings.onboarded = true;
  for (const key of SYNC_COLLECTIONS) {
    const tombstones = { ...leftState.tombstones[key] };
    for (const [id, stamp] of Object.entries(rightState.tombstones[key])) {
      if (!tombstones[id] || syncCompareStamp(stamp, tombstones[id]) > 0) tombstones[id] = stamp;
    }
    const records = new Map();
    for (const item of [...left[key], ...right[key]]) {
      if (!item || item.id == null) continue;
      const id = String(item.id);
      const old = records.get(id);
      const seed = syncIsSeed(key, item);
      const stamp = seed ? syncSeedStamp() : item._sync || { at: Number(item.createdAt || item.ts) || 0, device: '' };
      const candidate = { item: { ...item, ...(seed ? { _sync: stamp } : {}) }, stamp, seed };
      // Um placeholder nunca vence um registro efetivo, mesmo legado sem carimbo.
      if (!old || (old.seed !== seed ? old.seed : syncCompareStamp(stamp, old.stamp, syncRecordData(item), syncRecordData(old.item)) > 0)) {
        records.set(id, candidate);
      }
    }
    merged[key] = [];
    for (const [id, record] of records) {
      const deleted = tombstones[id];
      if (!deleted || (!record.seed && syncCompareStamp(record.stamp, deleted, syncRecordData(record.item), '') > 0)) merged[key].push(record.item);
    }
    state.tombstones[key] = tombstones;
  }
  merged.meta = { ...left.meta, lastBriefing: left.meta.lastBriefing || right.meta.lastBriefing || '', sync: state };
  return merged;
}

function saveDB() {
  if (ISOLATED_V5_APP) { toast("Gravação V4 bloqueada na homologação"); return false; }
  try {
    if (typeof localStorage !== 'undefined') {
      const state = assertWritableLegacyStorage();
      const previous = state.parsed;
      if (inspectSchemaMode(db) !== 'legacy' || db.version !== DB_VERSION) throw new Error('Schema de gravação incompatível');
      if (previous && previous.version !== DB_VERSION) {
        const existing=localStorage.getItem(AUTOBACKUP_KEY);
        const key=existing && existing!==state.raw ? 'vidaplus.rc1.legacy-original' : AUTOBACKUP_KEY;
        const saved=localStorage.getItem(key);
        if(saved && saved!==state.raw) throw Error('Já existe outra cópia legada; preserve-a antes de prosseguir');
        localStorage.setItem(key,state.raw);
        if (localStorage.getItem(key) !== state.raw) throw new Error('Backup da migração não confirmado');
      }
      if (!SYNC_APPLYING_REMOTE) syncStampLocalChanges(db, previous);
      const next = JSON.stringify(db);
      if (localStorage.getItem(STORAGE_KEY) !== state.raw) throw new Error('Base alterada por outra aba');
      localStorage.setItem(STORAGE_KEY, next);
      if (localStorage.getItem(STORAGE_KEY) !== next) throw new Error('Gravação não confirmada');
      return true;
    }
  } catch (e) {
    try { toast(e.message && e.message.includes('versão mais recente') ? e.message : 'Não foi possível salvar os dados'); } catch (e2) { /* ignora */ }
    return false;
  }
  return false;
}

// Only the loopback lab serves the opt-in boot script. Production never sets it.
const ISOLATED_V5_APP = globalThis.VIDA_REAL_UI_LAB === true &&
  typeof location !== 'undefined' && location.hostname === '127.0.0.1' &&
  ['/tools/vida-v5-app.html','/tools/vida-v5-app-oauth.html'].includes(location.pathname);
let db = ISOLATED_V5_APP ? defaultDB('Homologação') : loadDB();
let operationalAdapter = null;
function bindOperationalLab(adapter, initial) {
  if (!ISOLATED_V5_APP || operationalAdapter || initial.db.version !== 5) throw Error('Homologação indisponível');
  operationalAdapter = adapter;
  db = initial.db;
}
// Success effects are synchronous in V4, and occur only after verified commit in V5.
function performOperationalPlan(commands, success) {
  if (!ISOLATED_V5_APP) { if (commitOperationalPlan(commands)) success(null); return; }
  if (!operationalAdapter) { toast('Controlador indisponível'); return; }
  return operationalAdapter.commit(commands).then(result => {
    if (!result) return;
    db = result.state.db;
    success(result.receipt);
  }, e => toast(e.message));
}
function performOperationalRecord(collection,id,fields,edit,success) {
  try { return performOperationalPlan(VidaOperationalPlan.upsert(db,collection,id,fields,{edit}),success); }
  catch(e) { toast(e.message); }
}
function performRemoveOperationalRecord(collection,id,success) {
  try { return performOperationalPlan(VidaOperationalPlan.remove(db,collection,id),success); }
  catch(e) { toast(e.message); }
}
function performOperationalUndo(receipt, legacy, success) {
  if (!ISOLATED_V5_APP) { legacy(); return; }
  if (!operationalAdapter || !receipt) { toast('Desfazer indisponível'); return; }
  return operationalAdapter.undo(receipt).then(result => {
    if (!result) return;
    db = result.state.db;
    success();
  }, e => toast(e.message));
}

// The V4 branch keeps synchronous persistence and publishes effects only after
// a successful save. The same pure command plans are reviewed by V5 in the lab.
function commitOperationalPlan(commands) {
  if (ISOLATED_V5_APP) { toast("Fluxo ainda não integrado ao V5"); return false; }
  const before = db;
  try { db = VidaOperationalPlan.apply(db, commands); }
  catch (e) { toast(e.message); return false; }
  if (!saveDB()) { db = before; return false; }
  return true;
}
function commitOperationalRecord(collection,id,fields,edit=false) {
  try { return commitOperationalPlan(VidaOperationalPlan.upsert(db,collection,id,fields,{edit})); }
  catch(e) { toast(e.message); return false; }
}
function commitOperationalSettings(patch) {
  try { return commitOperationalPlan(VidaOperationalPlan.settings(db,patch)); }
  catch(e) { toast(e.message); return false; }
}
function removeOperationalRecord(collection,id) {
  try { return commitOperationalPlan(VidaOperationalPlan.remove(db,collection,id)); }
  catch(e) { toast(e.message); return false; }
}


/* ---------- acessos ---------- */
function getAccount(id) {
  return db.accounts.find((a) => a.id === id) || null;
}
function getCategory(id) {
  return db.categories.find((c) => c.id === id) || null;
}
function findCategoryByName(name, type) {
  const n = normalizeText(name);
  return db.categories.find((c) => (!type || c.type === type) && normalizeText(c.name) === n) || null;
}
function fallbackCategory(type) {
  return db.categories.find((c) => c.type === type && normalizeText(c.name) === (type === 'income' ? 'outras receitas' : 'outros'))
    || db.categories.find((c) => c.type === type)
    || { id: '', name: type === 'income' ? 'Outras receitas' : 'Outros', icon: 'layers', color: '#8e8e93', type };
}
function accountTypeLabel(type) {
  return ({ checking: 'Conta corrente', savings: 'Poupança', cash: 'Dinheiro', credit: 'Cartão de crédito', invest: 'Investimentos' })[type] || 'Conta';
}
function accountLabel(id) {
  const a = getAccount(id);
  return a ? a.name : 'Conta removida';
}
function catDisplay(id, type) {
  return getCategory(id) || fallbackCategory(type || 'expense');
}

/* ============================================================
   Cálculos
   ============================================================ */

// Um único percurso do histórico para todos os saldos; não altera lançamentos.
function accountBalancesAt(date = null, accounts = db.accounts) {
  const balances = new Map(accounts.map((account) => [account.id, Number(account.initial) || 0]));
  const add = (id, amount) => {
    if (balances.has(id)) balances.set(id, balances.get(id) + amount);
  };
  for (const tx of db.transactions) {
    if (date !== null && (!tx.date || tx.date > date)) continue;
    const amount = Number(tx.amount);
    if (!Number.isSafeInteger(amount)) continue;
    if (tx.type === 'income') add(tx.accountId, amount);
    else if (tx.type === 'expense') add(tx.accountId, -amount);
    else if (tx.type === 'transfer') {
      add(tx.accountId, -amount);
      add(tx.toAccountId, amount);
    }
  }
  return balances;
}
function accountBalance(acc) {
  return accountBalancesAt(null, [acc]).get(acc.id) ?? (Number(acc.initial) || 0);
}
function accountBalanceAt(acc, date) {
  return accountBalancesAt(date, [acc]).get(acc.id) ?? (Number(acc.initial) || 0);
}
// Diagnóstico somente leitura; os contadores e detalhes compartilham as mesmas regras.
function financeIntegrityReport(details = false) {
  const accountIds = new Set(db.accounts.map((a) => a.id));
  const categories = new Map(db.categories.map((c) => [c.id, c.type]));
  const seen = new Set();
  const result = { invalidAmount: 0, invalidDate: 0, invalidAccount: 0, invalidCategory: 0, invalidType: 0, duplicateId: 0, invalidRefund: 0 };
  const rows = [], occurrences = new Map();
  const invalidRefunds=typeof VidaRefundV4!=='undefined'&&!ISOLATED_V5_APP?VidaRefundV4.invalidIds(db,todayISO()):new Set();
  if (details) for (const tx of db.transactions) occurrences.set(tx.id, (occurrences.get(tx.id) || 0) + 1);
  for (const tx of db.transactions) {
    const issues = [];
    const flag = key => { result[key]++; if (details) issues.push(key); };
    if (!tx.id || seen.has(tx.id)) flag('duplicateId');
    if(invalidRefunds.has(tx.id)&&tx.refundOf)flag('invalidRefund');
    seen.add(tx.id);
    if (!Number.isSafeInteger(Number(tx.amount)) || Number(tx.amount) <= 0) flag('invalidAmount');
    if (!isValidDateISO(tx.date)) flag('invalidDate');
    if (!accountIds.has(tx.accountId) || (tx.type === 'transfer' && (!accountIds.has(tx.toAccountId) || tx.accountId === tx.toAccountId))) flag('invalidAccount');
    if (!['income', 'expense', 'transfer'].includes(tx.type)) flag('invalidType');
    if (['income', 'expense'].includes(tx.type) && categories.get(tx.categoryId) !== tx.type) flag('invalidCategory');
    if (details) {
      // Mostrar todos os envolvidos, inclusive a primeira ocorrência, sem alterar o contador histórico.
      if (occurrences.get(tx.id) > 1 && !issues.includes('duplicateId')) issues.push('duplicateId');
      rows.push({ tx, issues, editable: typeof tx.id === 'string' && !!tx.id.trim() && occurrences.get(tx.id) === 1 });
    }
  }
  return details ? { counts: result, rows } : result;
}

function totalBalance() {
  return [...accountBalancesAt().values()].reduce((sum, balance) => sum + balance, 0);
}
function monthTotals(mk) {
  let income = 0;
  let expense = 0;
  for (const t of db.transactions) {
    if (monthKey(t.date) !== mk) continue;
    const amount = Number(t.amount);
    if (!Number.isSafeInteger(amount)) continue;
    if (t.type === 'income') income += amount;
    else if (t.type === 'expense') expense += amount;
  }
  return { income, expense, net: income - expense };
}
function txByMonth(mk) {
  return db.transactions
    .filter((t) => monthKey(t.date) === mk)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
}
function expensesByCategory(mk) {
  const map = new Map();
  for (const t of db.transactions) {
    if (t.type !== 'expense' || monthKey(t.date) !== mk) continue;
    const amount = Number(t.amount);
    if (Number.isSafeInteger(amount)) map.set(t.categoryId, (map.get(t.categoryId) || 0) + amount);
  }
  let total = 0;
  for (const v of map.values()) total += v;
  const rows = Array.from(map.entries()).map(([id, sum]) => ({ cat: catDisplay(id, 'expense'), total: sum }));
  rows.sort((a, b) => b.total - a.total);
  return { rows: rows.map((r) => ({ ...r, pct: total > 0 ? Math.round((r.total / total) * 100) : 0 })), total };
}
function lastMonths(n, endMk = currentMonth()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const mk = monthAdd(endMk, -i);
    const t = monthTotals(mk);
    out.push({ mk, income: t.income, expense: t.expense });
  }
  return out;
}
function budgetStatus(mk) {
  const spentMap = new Map();
  for (const t of db.transactions) {
    const amount = Number(t.amount);
    if (t.type === 'expense' && monthKey(t.date) === mk && Number.isSafeInteger(amount)) spentMap.set(t.categoryId, (spentMap.get(t.categoryId) || 0) + amount);
  }
  return db.categories
    .filter((c) => c.type === 'expense')
    .map((cat) => {
      const spent = spentMap.get(cat.id) || 0;
      const budget = Number(cat.budget) || 0;
      const pct = budget > 0 ? Math.round((spent / budget) * 100) : null;
      let status = 'none';
      if (budget > 0) status = spent > budget ? 'over' : spent / budget >= 0.8 ? 'warn' : 'ok';
      return { cat, spent, budget, pct, status };
    })
    .sort((a, b) => {
      const ab = a.budget > 0 ? 1 : 0;
      const bb = b.budget > 0 ? 1 : 0;
      if (ab !== bb) return bb - ab;
      if (ab) return b.spent / (b.budget || 1) - a.spent / (a.budget || 1);
      return b.spent - a.spent;
    });
}
function budgetSummary(mk) {
  const rows = budgetStatus(mk).filter((r) => r.budget > 0);
  let budget = 0;
  let spent = 0;
  for (const r of rows) { budget += r.budget; spent += r.spent; }
  return { rows, budget, spent, pct: budget > 0 ? Math.round((spent / budget) * 100) : 0, remaining: budget - spent };
}

function ruleOccurrence(rule, mk) {
  return clampDay(mk, Number(rule.day) || 1);
}
function ruleOccurrencesBetween(from, to) {
  const out = [];
  if (!db.rules.length) return out;
  if(!ISOLATED_V5_APP)for(const rule of db.rules)if(VidaRecurringV4.config(rule))for(const date of VidaRecurringV4.dates(rule,from,to))out.push({date,rule});
  let mk = monthKey(from);
  const endMk = monthKey(to);
  let guard = 0;
  while (mk <= endMk && guard++ < 36) {
    for (const rule of db.rules) {
      if (!rule.active || (!ISOLATED_V5_APP&&VidaRecurringV4.config(rule))) continue;
      const d = ruleOccurrence(rule, mk);
      if (d >= from && d <= to) out.push({ date: d, rule });
    }
    mk = monthAdd(mk, 1);
  }
  return out;
}

function upcomingItems(days = 7) {
  const today = todayISO();
  const limit = addDays(today, days);
  const items = [];
  for (const ev of db.events) {
    if (ev.date >= today && ev.date <= limit) {
      items.push({ kind: 'event', date: ev.date, time: ev.start || '', title: ev.title, sub: ev.location || 'Evento', color: ev.color || '#6366f1', icon: 'calendar', ref: ev });
    }
  }
  for (const tk of db.tasks) {
    if (tk.done || !tk.due || tk.due > limit) continue;
    const late = tk.due < today;
    items.push({ kind: 'task', date: tk.due, time: tk.time || '', title: tk.title, sub: late ? 'Tarefa atrasada' : 'Tarefa', color: late ? '#ff3b30' : '#ff9500', icon: 'check-square', ref: tk, late });
  }
  for (const occ of ruleOccurrencesBetween(today, limit)) {
    const r = occ.rule;
    items.push({
      kind: 'bill', date: occ.date, time: '', title: r.description || 'Conta fixa',
      sub: `${r.type === 'income' ? 'Receita fixa' : 'Conta fixa'} · ${fmtMoney(r.amount)}`,
      color: r.type === 'income' ? '#34c759' : '#007aff', icon: 'repeat', ref: r,
    });
  }
  items.sort((a, b) => `${a.date} ${a.time || '99:99'}`.localeCompare(`${b.date} ${b.time || '99:99'}`));
  return items;
}

function insights() {
  const out = [];
  const mk = currentMonth();
  const today = todayISO();
  const t = monthTotals(mk);
  const prev = monthTotals(monthAdd(mk, -1));
  const budgets = budgetStatus(mk);
  const over = budgets.filter((b) => b.status === 'over');
  const warn = budgets.filter((b) => b.status === 'warn');
  const nextEv = db.events
    .filter((e) => e.date >= today)
    .sort((a, b) => `${a.date} ${a.start || ''}`.localeCompare(`${b.date} ${b.start || ''}`))[0];
  const late = db.tasks.filter((k) => !k.done && k.due && k.due < today).length;
  const todayTasks = db.tasks.filter((k) => !k.done && k.due === today).length;

  if (over.length) out.push({ icon: 'trending-down', text: `Orçamento de **${over[0].cat.name}** estourado: ${fmtMoney(over[0].spent)} de ${fmtMoney(over[0].budget)}.` });
  else if (warn.length) out.push({ icon: 'info', text: `Orçamento de **${warn[0].cat.name}** já está em ${warn[0].pct}% (${fmtMoney(warn[0].spent)} de ${fmtMoney(warn[0].budget)}).` });

  if (late > 0) out.push({ icon: 'flag', text: `Você tem **${late} ${late === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}**.` });

  if (nextEv && nextEv.date <= addDays(today, 1)) {
    out.push({ icon: 'calendar', text: `Próximo compromisso: **${nextEv.title}** ${nextEv.date === today ? 'hoje' : 'amanhã'}${nextEv.start ? ' às ' + nextEv.start : ''}.` });
  }

  if (prev.expense > 0 && t.expense > 0) {
    const diff = Math.round(((t.expense - prev.expense) / prev.expense) * 100);
    if (Math.abs(diff) >= 5) {
      out.push({ icon: diff > 0 ? 'trending-up' : 'trending-down', text: `Você gastou **${fmtMoney(t.expense)}** este mês, ${Math.abs(diff)}% ${diff > 0 ? 'a mais' : 'a menos'} que no mês passado.` });
    } else {
      out.push({ icon: 'chart', text: `Gastos estáveis: **${fmtMoney(t.expense)}** este mês, parecido com o mês passado.` });
    }
  } else if (t.expense > 0) {
    out.push({ icon: 'chart', text: `Gastos deste mês: **${fmtMoney(t.expense)}**${t.income > 0 ? ' de ' + fmtMoney(t.income) + ' em receitas' : ''}.` });
  }

  const byCat = expensesByCategory(mk);
  if (byCat.rows.length && byCat.rows[0].pct >= 25) {
    out.push({ icon: 'cart', text: `Maior gasto: **${byCat.rows[0].cat.name}** com ${fmtMoney(byCat.rows[0].total)} (${byCat.rows[0].pct}% do total).` });
  }
  if (todayTasks > 0 && out.length < 4) {
    out.push({ icon: 'check-square', text: `Você tem **${todayTasks} ${todayTasks === 1 ? 'tarefa' : 'tarefas'}** para hoje.` });
  }
  if (!out.length) {
    out.push({ icon: 'wallet', text: `Seu saldo total é **${fmtMoney(totalBalance())}** em ${db.accounts.length} ${db.accounts.length === 1 ? 'conta' : 'contas'}.` });
  }
  return out.slice(0, 4);
}

/* ============================================================
   UI base: toast, sheets
   ============================================================ */

function toast(msg, opts = {}) {
  const root = typeof document !== 'undefined' ? document.getElementById('toast-root') : null;
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  const txt = document.createElement('span');
  txt.textContent = msg;
  el.appendChild(txt);
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  };
  if (opts.action) {
    const b = document.createElement('button');
    b.className = 'toast-btn';
    b.type = 'button';
    b.textContent = opts.action.label;
    b.addEventListener('click', () => {
      dismiss();
      try { opts.action.fn(); } catch (e) { /* ignora */ }
    });
    el.appendChild(b);
  }
  root.appendChild(el);
  while (root.children.length > 3) root.firstChild.remove();
  timer = setTimeout(dismiss, opts.duration || 2600);
}

function sheetHead(title) {
  return `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-close="1" aria-label="Fechar">${icon('x')}</button></div>`;
}

let sheetReturnFocus = null;
let sheetBackgroundWasInert = false;

function sheetTabStops(sheet) {
  return [...sheet.querySelectorAll('button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled, input[type="hidden"]') &&
      !el.closest('[hidden], [inert], [aria-hidden="true"]') &&
      ![el, ...ancestorsWithin(el, sheet)].some(node =>
        getComputedStyle(node).display === 'none' || getComputedStyle(node).visibility === 'hidden'));
}
function ancestorsWithin(el, boundary) {
  const nodes = [];
  for (let node = el.parentElement; node && node !== boundary; node = node.parentElement) nodes.push(node);
  return nodes;
}

function openSheet(innerHtml, opts = {}) {
  const root = document.getElementById('sheet-root');
  if (!root) return null;
  const app = document.getElementById('app');
  if (!ISOLATED_V5_APP && !root.querySelector('.sheet:not([inert])')) {
    sheetReturnFocus = document.activeElement;
    sheetBackgroundWasInert = app?.hasAttribute('inert') || false;
  }
  root.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div>${innerHtml}</div>`;
  document.body.style.overflow = 'hidden';
  const sheet = root.querySelector('.sheet');
  requestAnimationFrame(() => {
    if (root.querySelector('.sheet') === sheet && !sheet.hasAttribute('inert')) root.classList.add('open');
  });
  if (!ISOLATED_V5_APP) {
    sheet.tabIndex = -1;
    const title = sheet.querySelector('h2, h1');
    if (title) {
      if (!title.id) title.id = 'vida-active-sheet-title';
      sheet.setAttribute('aria-labelledby', title.id);
    } else sheet.setAttribute('aria-label', 'Vida+');
    app?.setAttribute('inert', '');
    sheet.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) {
        e.preventDefault();
        closeSheet();
        return;
      }
      if (e.key !== 'Tab' || e.defaultPrevented) return;
      const stops = sheetTabStops(sheet), current = document.activeElement;
      const first = stops[0], last = stops[stops.length - 1];
      if (!first || !stops.includes(current) || (e.shiftKey ? current === first : current === last)) {
        e.preventDefault();
        (e.shiftKey ? last || sheet : first || sheet).focus({ preventScroll: true });
      }
    });
  }
  root.querySelector('.sheet-backdrop').addEventListener('click', () => { if (!opts.sticky) closeSheet(); });
  sheet.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { e.preventDefault(); closeSheet(); }
  });
  if (opts.onMount) opts.onMount(sheet);
  if (!ISOLATED_V5_APP && sheet.isConnected && !sheet.hasAttribute('inert') &&
      !sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
  return sheet;
}

function closeSheet(instant) {
  const root = document.getElementById('sheet-root');
  const sheet = root?.querySelector('.sheet');
  if (!sheet) return;
  root.classList.remove('open');
  document.body.style.overflow = '';
  if (!ISOLATED_V5_APP && !sheet.hasAttribute('inert')) {
    sheet.setAttribute('inert', '');
    sheet.setAttribute('aria-hidden', 'true');
    if (!sheetBackgroundWasInert) document.getElementById('app')?.removeAttribute('inert');
    const target = sheetReturnFocus;
    sheetReturnFocus = null;
    if (target?.isConnected && target !== document.body && !target.closest('[inert]')) {
      target.focus({ preventScroll: true });
    } else if (!sheetBackgroundWasInert) {
      document.querySelector('#tabbar .tab.active')?.focus({ preventScroll: true });
    }
  }
  if (instant) { root.innerHTML = ''; return; }
  setTimeout(() => {
    if (root.querySelector('.sheet') === sheet && !root.classList.contains('open')) root.innerHTML = '';
  }, 320);
}

function confirmSheet({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, onConfirm }) {
  openSheet(`
    ${sheetHead(title)}
    <p class="confirm-msg">${esc(message)}</p>
    <div class="form-actions">
      <button class="btn ghost" type="button" data-close="1">${esc(cancelLabel)}</button>
      <button class="btn ${danger ? 'danger-solid' : 'primary'}" type="button" data-confirm>${esc(confirmLabel)}</button>
    </div>`, {
    onMount(sheet) {
      sheet.querySelector('[data-confirm]').addEventListener('click', () => {
        closeSheet();
        if (onConfirm) onConfirm();
      });
    },
  });
}

async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* tenta fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

function applyTheme() {
  if (typeof document === 'undefined') return;
  const t = (db.settings && db.settings.theme) || 'auto';
  const rootEl = document.documentElement;
  if (t === 'dark') rootEl.setAttribute('data-theme', 'dark');
  else if (t === 'light') rootEl.setAttribute('data-theme', 'light');
  else rootEl.removeAttribute('data-theme');
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    if (!m.dataset.orig) m.dataset.orig = m.getAttribute('content') || '';
    if (t === 'dark') m.setAttribute('content', '#000000');
    else if (t === 'light') m.setAttribute('content', '#f2f2f7');
    else m.setAttribute('content', m.dataset.orig);
  });
}

/* ============================================================
   Notificações nativas (Capacitor) / web
   ============================================================ */

function nativeNotifications() {
  if (ISOLATED_V5_APP) return null;
  try {
    const c = window.Capacitor;
    if (c && c.Plugins && c.Plugins.LocalNotifications) return c.Plugins.LocalNotifications;
  } catch (e) { /* ignora */ }
  return null;
}
function haptic(kind) {
  if (ISOLATED_V5_APP) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(kind === 'success' ? [12, 40, 18] : 8);
  } catch (e) { /* ignora */ }
  try {
    const c = window.Capacitor;
    const h = c && c.Plugins && c.Plugins.Haptics;
    if (!h || !db.settings.haptics) return;
    if (kind === 'success' && typeof h.notification === 'function') h.notification({ type: 'SUCCESS' });
    else if (typeof h.impact === 'function') h.impact({ style: kind === 'light' ? 'LIGHT' : 'MEDIUM' });
  } catch (e) { /* ignora */ }
}
function notificationIdFor(id) {
  let h = 7;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return (h % 2000000000) + 1;
}
function reminderMinutes(value) {
  const map = { none: -1, at: 0, 10: 10, 30: 30, 60: 60, 1440: 1440 };
  return value in map ? map[value] : -1;
}
function reminderLabel(value) {
  const map = { none: 'Sem lembrete', at: 'Na hora', 10: '10 min antes', 30: '30 min antes', 60: '1 hora antes', 1440: '1 dia antes' };
  return map[value] || 'Sem lembrete';
}
function eventStartDate(ev) {
  if (!ev || !ev.date || !ev.start) return null;
  const [y, m, d] = ev.date.split('-').map(Number);
  const [hh, mm] = ev.start.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}
function eventReminderDate(ev) {
  const mins = reminderMinutes(ev.reminder);
  const start = eventStartDate(ev);
  if (mins < 0 || !start) return null;
  return new Date(start.getTime() - mins * 60000);
}
async function scheduleNativeReminder(ev) {
  const ln = nativeNotifications();
  if (!ln) return false;
  try {
    const at = eventReminderDate(ev);
    const nid = notificationIdFor(ev.id);
    await ln.cancel({ notifications: [{ id: nid }] }).catch(() => {});
    if (!at || at.getTime() <= Date.now()) return false;
    const perm = await ln.checkPermissions();
    if (!perm || perm.display !== 'granted') return false;
    await ln.schedule({
      notifications: [{
        id: nid,
        title: 'Vida+ · Lembrete',
        body: `${ev.title}${ev.start ? ' às ' + ev.start : ''}${ev.location ? ' · ' + ev.location : ''}`,
        schedule: { at, allowWhileIdle: true },
      }],
    });
    return true;
  } catch (e) {
    return false;
  }
}
async function cancelNativeReminder(evId) {
  const ln = nativeNotifications();
  if (!ln) return;
  try { await ln.cancel({ notifications: [{ id: notificationIdFor(evId) }] }); } catch (e) { /* ignora */ }
}
async function requestNotifications() {
  const native = nativeNotifications();
  try {
    if (native) {
      const res = await native.requestPermissions();
      const ok = !!(res && res.display === 'granted');
      if (!commitOperationalSettings({notifications:ok})) return false;
      toast(ok ? 'Notificações ativadas' : 'Permissão de notificação negada');
      return ok;
    }
    if (typeof Notification !== 'undefined') {
      const p = await Notification.requestPermission();
      const ok = p === 'granted';
      if (!commitOperationalSettings({notifications:ok})) return false;
      toast(ok ? 'Notificações ativadas' : 'Permissão de notificação negada');
      return ok;
    }
  } catch (e) { /* ignora */ }
  toast('Notificações não são suportadas neste ambiente');
  return false;
}

/* ============================================================
   Dados de exemplo
   ============================================================ */

function loadExampleData() {
  try { assertWritableLegacyStorage(); } catch(e) { toast(e.message); return false; }
  const keepName = (db && db.settings && db.settings.name) || '';
  const keepTheme = (db && db.settings && db.settings.theme) || 'auto';
  const d = defaultDB(keepName);
  d.settings.theme = keepTheme;
  d.settings.onboarded = true;

  const accBank = d.accounts[0].id;
  const accCash = d.accounts[1].id;
  const accSave = d.accounts[2].id;
  d.accounts[0].initial = 185000;
  d.accounts[1].initial = 12000;
  d.accounts[2].initial = 300000;

  const cats = {};
  for (const c of d.categories) cats[c.name] = c.id;
  const budgetOf = (name, cents) => { const c = d.categories.find((x) => x.name === name); if (c) c.budget = cents; };
  budgetOf('Alimentação', 90000);
  budgetOf('Transporte', 40000);
  budgetOf('Moradia', 170000);
  budgetOf('Lazer', 20000);
  budgetOf('Saúde', 25000);
  budgetOf('Contas', 25000);

  let seq = 1;
  const addTx = (date, type, catName, amount, note, accountId, toAccountId) => {
    d.transactions.push({
      id: 'ex-tx-' + seq++,
      type, amount,
      categoryId: catName ? (cats[catName] || null) : null,
      accountId, toAccountId: toAccountId || null,
      date, note,
      createdAt: Date.now() - seq * 1000,
    });
  };
  const todayD = new Date().getDate();
  const clampISO = (mk, day) => {
    const dd = mk === currentMonth() ? Math.min(day, todayD) : Math.min(day, daysInMonth(mk));
    return `${mk}-${pad2(Math.max(1, dd))}`;
  };

  const grocery = [43890, 38950, 45200];
  const rest = [8790, 6540, 9450];
  const uber = [4380, 5120, 3640];
  const fun = [6400, 7000, 4800];
  const food = [5230, 6840, 4310];
  for (const back of [2, 1, 0]) {
    const mk = monthAdd(currentMonth(), -back);
    const idx = 2 - back;
    addTx(clampISO(mk, 5), 'income', 'Salário', 420000, 'Salário mensal', accBank);
    addTx(clampISO(mk, 6), 'transfer', null, 30000, 'Aporte mensal', accBank, accSave);
    addTx(clampISO(mk, 8), 'expense', 'Moradia', 150000, 'Aluguel', accBank);
    addTx(clampISO(mk, 10), 'expense', 'Alimentação', grocery[idx], 'Supermercado', accBank);
    addTx(clampISO(mk, 12), 'expense', 'Contas', 9990, 'Internet fibra', accBank);
    addTx(clampISO(mk, 14), 'expense', 'Transporte', 15000, 'Gasolina', accBank);
    addTx(clampISO(mk, 16), 'expense', 'Alimentação', rest[idx], 'Restaurante', accBank);
    addTx(clampISO(mk, 18), 'expense', 'Saúde', 5890, 'Farmácia', accBank);
    addTx(clampISO(mk, 19), 'expense', 'Transporte', uber[idx], 'Uber', accBank);
    addTx(clampISO(mk, 21), 'expense', 'Lazer', fun[idx], 'Cinema', accBank, null);
    addTx(clampISO(mk, 22), 'expense', 'Moradia', 13780, 'Conta de luz', accBank);
    addTx(clampISO(mk, 25), 'expense', 'Alimentação', food[idx], 'iFood', accBank);
  }
  addTx(clampISO(monthAdd(currentMonth(), -1), 24), 'income', 'Freelance', 85000, 'Projeto de site', accBank);
  addTx(clampISO(currentMonth(), 9), 'income', 'Freelance', 45000, 'Consultoria', accBank);
  addTx(clampISO(currentMonth(), Math.max(1, todayD)), 'expense', 'Alimentação', 1750, 'Padaria', accCash);

  const colors = ['#6366f1', '#ff3b30', '#ff9500', '#34c759', '#af52de', '#007aff'];
  d.events.push(
    { id: 'ex-ev-1', title: 'Academia', date: todayISO(), start: '18:30', end: '19:30', location: 'Smart Fit', notes: '', color: colors[4], reminder: 10, notified: false },
    { id: 'ex-ev-2', title: 'Reunião de planejamento', date: addDays(todayISO(), 1), start: '10:00', end: '11:00', location: 'Sala 2 / online', notes: 'Levar os números do mês', color: colors[0], reminder: 30, notified: false },
    { id: 'ex-ev-3', title: 'Consulta médica', date: addDays(todayISO(), 2), start: '08:00', end: '09:00', location: 'Clínica Central', notes: '', color: colors[1], reminder: 60, notified: false },
    { id: 'ex-ev-4', title: 'Jantar com amigos', date: addDays(todayISO(), 4), start: '19:30', end: '', location: 'Restaurante do bairro', notes: '', color: colors[2], reminder: 30, notified: false },
    { id: 'ex-ev-5', title: 'Revisão do orçamento', date: addDays(todayISO(), 6), start: '15:00', end: '16:00', location: '', notes: 'Fechar os gastos da semana', color: colors[3], reminder: 1440, notified: false }
  );

  d.tasks.push(
    { id: 'ex-tk-1', title: 'Pagar fatura do cartão', notes: 'Vence no app do banco', due: addDays(todayISO(), -1), time: '', priority: 'high', done: false, createdAt: Date.now() },
    { id: 'ex-tk-2', title: 'Enviar proposta ao cliente', notes: '', due: addDays(todayISO(), 1), time: '14:00', priority: 'high', done: false, createdAt: Date.now() },
    { id: 'ex-tk-3', title: 'Renovar assinatura da revista', notes: '', due: addDays(todayISO(), 4), time: '', priority: 'med', done: false, createdAt: Date.now() },
    { id: 'ex-tk-4', title: 'Organizar documentos do imposto de renda', notes: 'Separar informes de rendimento', due: '', time: '', priority: 'low', done: false, createdAt: Date.now() },
    { id: 'ex-tk-5', title: 'Fazer compras da semana', notes: '', due: addDays(todayISO(), -2), time: '', priority: 'med', done: true, createdAt: Date.now(), doneAt: Date.now() }
  );

  d.goals.push(
    { id: 'ex-gl-1', name: 'Reserva de emergência', target: 1000000, saved: 320000, deadline: addDays(todayISO(), 240), color: '#34c759' },
    { id: 'ex-gl-2', name: 'Viagem de férias', target: 500000, saved: 120000, deadline: addDays(todayISO(), 150), color: '#007aff' },
    { id: 'ex-gl-3', name: 'Notebook novo', target: 450000, saved: 90000, deadline: '', color: '#af52de' }
  );

  d.rules.push(
    { id: 'ex-rl-1', description: 'Streaming', amount: 3990, type: 'expense', categoryId: cats['Lazer'], accountId: accBank, day: 20, active: true },
    { id: 'ex-rl-2', description: 'Academia', amount: 8990, type: 'expense', categoryId: cats['Saúde'], accountId: accBank, day: 10, active: true }
  );

  d.chat = [];
  d.meta.lastBriefing = '';
  const previous = db;
  db = d;
  if (!saveDB()) { db = previous; return false; }
  if (typeof materializeRules === 'function') materializeRules();
  return true;
}

/* ============================================================
   Exportar / importar
   ============================================================ */

function exportDBText() {
  return JSON.stringify(db, null, 2);
}
function markBackupExported() {
  try { assertWritableLegacyStorage(); } catch(e) { toast(e.message); return false; }
  const previous = db.meta.lastBackupAt;
  db.meta.lastBackupAt = todayISO();
  if (!saveDB()) { db.meta.lastBackupAt = previous; return false; }
  if (typeof refresh === 'function') refresh();
}
function importDBText(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || '').trim());
  } catch (e) {
    toast('JSON inválido — verifique o conteúdo');
    return false;
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.categories)) {
    toast('Esse arquivo não parece ser um backup do Vida+');
    return false;
  }
  let source;
  try { assertCompatibleDB(parsed); source = assertWritableLegacyStorage(); } catch(e) { toast(e.message); return false; }
  confirmSheet({
    title: 'Importar dados',
    message: 'Isso substitui todos os dados atuais pelos dados do backup. Deseja continuar?',
    confirmLabel: 'Importar',
    danger: true,
    onConfirm() {
      const previous = db;
      try {
        const current = assertWritableLegacyStorage();
        if (current.raw !== source.raw) throw new Error('Base alterada desde a prévia');
        const backup = current.raw ?? JSON.stringify(db);
        localStorage.setItem(AUTOBACKUP_KEY, backup);
        if (localStorage.getItem(AUTOBACKUP_KEY) !== backup) throw new Error('Backup não confirmado');
      } catch (e) { toast('Importação cancelada: não foi possível confirmar o backup local'); return; }
      db = normalizeDB(parsed);
      db.settings.onboarded = true;
      if (!saveDB()) { db = previous; return; }
      applyTheme();
      closeSheet(true);
      refresh();
      toast('Dados importados com sucesso');
    },
  });
  return true;
}

/* ============================================================
   Ajustes
   ============================================================ */

function openExportSheet() {
  const json = exportDBText();
  openSheet(`
    ${sheetHead('Exportar dados')}
    <p class="sheet-lead">Guarde uma cópia do seu backup. No app, use <b>Copiar</b> e salve em Notas ou Arquivos.</p>
    <textarea class="code-box" id="exp-json" readonly>${esc(json)}</textarea>
    <div class="form-actions">
      <button class="btn ghost" type="button" id="exp-copy">${icon('copy')}Copiar</button>
      <button class="btn primary" type="button" id="exp-download">${icon('download')}Baixar .json</button>
    </div>`, {
    onMount(sheet) {
      sheet.querySelector('#exp-copy').addEventListener('click', async () => {
        const ok = await copyText(json);
        if (ok) markBackupExported();
        toast(ok ? 'Backup copiado' : 'Não foi possível copiar');
      });
      sheet.querySelector('#exp-download').addEventListener('click', () => {
        try {
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `vidaplus-backup-${todayISO()}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          markBackupExported();
          toast('Arquivo gerado — se o download não abrir, use Copiar');
        } catch (e) {
          toast('Não foi possível baixar — use Copiar');
        }
      });
    },
  });
}

function openImportSheet() {
  openSheet(`
    ${sheetHead('Importar dados')}
    <p class="sheet-lead">Escolha um arquivo de backup ou cole o conteúdo JSON abaixo.</p>
    <textarea class="code-box" id="imp-text" placeholder="Cole aqui o JSON do backup..."></textarea>
    <div class="form-actions">
      <button class="btn ghost" type="button" id="imp-file">${icon('upload')}Escolher arquivo</button>
      <button class="btn primary" type="button" id="imp-confirm">Importar</button>
    </div>`, {
    onMount(sheet) {
      sheet.querySelector('#imp-file').addEventListener('click', () => {
        const inp = document.getElementById('import-file');
        if (inp) { inp.value = ''; inp.click(); }
      });
      sheet.querySelector('#imp-confirm').addEventListener('click', () => {
        const text = sheet.querySelector('#imp-text').value;
        if (!text.trim()) { toast('Cole o JSON ou escolha um arquivo'); return; }
        importDBText(text);
      });
    },
  });
}

function openCategorySheet() {
  const stateCat = { type: 'expense', icon: 'layers', color: '#6366f1' };
  const ICONS = ['cart', 'coffee', 'utensils', 'truck', 'home', 'zap', 'droplet', 'wifi', 'heart', 'film', 'music', 'book', 'bag', 'gift', 'phone', 'briefcase', 'activity', 'smile', 'layers', 'dollar', 'repeat', 'card', 'chart', 'award', 'sparkles', 'flag'];
  const COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0c7', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#8e8e93', '#6366f1'];
  openSheet(`
    ${sheetHead('Nova categoria')}
    <div class="type-seg" id="cat-type">
      <button class="type-btn active" type="button" data-type="expense">Despesa</button>
      <button class="type-btn" type="button" data-type="income">Receita</button>
    </div>
    <div class="form-row">
      <label class="field-label" for="cat-name">Nome</label>
      <input class="input" id="cat-name" placeholder="Ex.: Pets, Impostos, Bônus" maxlength="24" autocomplete="off">
    </div>
    <div class="form-row">
      <span class="field-label">Ícone</span>
      <div class="icon-pick" id="cat-icons">
        ${ICONS.map((n) => `<button class="icon-opt ${n === stateCat.icon ? 'active' : ''}" type="button" data-ic="${n}">${icon(n)}</button>`).join('')}
      </div>
    </div>
    <div class="form-row">
      <span class="field-label">Cor</span>
      <div class="color-row" id="cat-colors">
        ${COLORS.map((c) => `<button class="color-dot ${c === stateCat.color ? 'active' : ''}" type="button" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>
    </div>
    <div class="form-actions">
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="cat-save">Salvar</button>
    </div>`, {
    onMount(sheet) {
      sheet.querySelector('#cat-type').addEventListener('click', (e) => {
        const b = e.target.closest('[data-type]');
        if (!b) return;
        stateCat.type = b.dataset.type;
        $$('#cat-type .type-btn', sheet).forEach((x) => x.classList.toggle('active', x === b));
      });
      sheet.querySelector('#cat-icons').addEventListener('click', (e) => {
        const b = e.target.closest('[data-ic]');
        if (!b) return;
        stateCat.icon = b.dataset.ic;
        $$('#cat-icons .icon-opt', sheet).forEach((x) => x.classList.toggle('active', x === b));
      });
      sheet.querySelector('#cat-colors').addEventListener('click', (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        stateCat.color = b.dataset.color;
        $$('#cat-colors .color-dot', sheet).forEach((x) => x.classList.toggle('active', x === b));
      });
      sheet.querySelector('#cat-save').addEventListener('click', () => {
        const name = sheet.querySelector('#cat-name').value.trim();
        if (!name) { toast('Digite um nome para a categoria'); return; }
        if (db.categories.some((c) => c.type === stateCat.type && normalizeText(c.name) === normalizeText(name))) {
          toast('Já existe uma categoria com esse nome');
          return;
        }
        performOperationalRecord('categories','cat-'+uid(),{name,type:stateCat.type,icon:stateCat.icon,color:stateCat.color,budget:0},false, () => {
          closeSheet();
          toast('Categoria criada');
          if (ISOLATED_V5_APP) refresh();
          openSettingsSheet();
        });
      });
    },
  });
}

function deleteCategory(id) {
  const cat = getCategory(id);
  if (!cat) return;
  const used = db.transactions.some((t) => t.categoryId === id) || db.rules.some((r) => r.categoryId === id) || db.transactionTemplates.some((t) => t.categoryId === id);
  if (used) { toast('Categoria em uso — troque os lançamentos, regras ou modelos antes de excluir'); return; }
  const sameType = db.categories.filter((c) => c.type === cat.type);
  if (sameType.length <= 1) { toast('Mantenha pelo menos uma categoria deste tipo'); return; }
  confirmSheet({
    title: 'Excluir categoria',
    message: `Excluir "${cat.name}"?`,
    confirmLabel: 'Excluir',
    danger: true,
    onConfirm() {
      performRemoveOperationalRecord('categories',id, () => {
        toast('Categoria excluída');
        if (ISOLATED_V5_APP) refresh();
        openSettingsSheet();
      });
    },
  });
}

function openSettingsSheet() {
  const s = db.settings;
  const catRows = db.categories.map((c) => `
    <div class="row-btn">
      <div class="row-ic" style="background:${hexToRgba(c.color, 0.16)};color:${c.color}">${icon(c.icon)}</div>
      <div class="row-main">
        <div class="row-title">${esc(c.name)}</div>
        <div class="row-sub">${c.type === 'income' ? 'Receita' : 'Despesa'}</div>
      </div>
      <button class="task-del" type="button" data-del-cat="${c.id}" aria-label="Excluir categoria">${icon('trash')}</button>
    </div>`).join('');

  if (ISOLATED_V5_APP) {
    openSheet(`${sheetHead('Ajustes')}
      <div class="settings-group"><p class="settings-title">Perfil e aparência</p>
        <label class="field-label" for="set-name">Nome</label><input class="input" id="set-name" maxlength="40" value="${esc(s.name)}">
        <label class="field-label" for="set-theme">Tema</label><select class="input" id="set-theme">${[['auto','Automático'],['light','Claro'],['dark','Escuro']].map(([k,l])=>`<option value="${k}" ${s.theme===k?'selected':''}>${l}</option>`).join('')}</select>
        <label><input type="checkbox" id="set-notif" ${s.notifications?'checked':''}> Lembretes com aplicativo aberto</label>
        <label><input type="checkbox" id="set-haptics" ${s.haptics?'checked':''}> Preferência de vibração</label>
        <p class="hint">Notificações nativas e vibração física não são ativadas na homologação.</p>
        <button class="btn primary block" type="button" id="set-save">Revisar e salvar preferências</button>
      </div>
      <div class="settings-group"><p class="settings-title">Categorias</p><div class="list-card">${catRows}</div>
        <button class="btn ghost small block" type="button" id="set-add-cat">${icon('plus')}Nova categoria</button></div>
      <div class="settings-group"><p class="settings-title">Dados</p>
        <button class="btn ghost block" type="button" id="set-security">Central de segurança — exportar, importar e recuperar</button>
        <button class="btn ghost block" type="button" id="set-sync">Sincronizar Drive de teste</button>
        <p class="hint">Substituição integral, dados de exemplo e exclusão total não são permitidos neste ambiente.</p></div>
      <p class="hint">Vida+ · versão ${esc(APP_VERSION)}</p>`, {
      onMount(sheet) {
        const read=()=>({name:sheet.querySelector('#set-name').value.trim(),theme:sheet.querySelector('#set-theme').value,notifications:sheet.querySelector('#set-notif').checked,haptics:sheet.querySelector('#set-haptics').checked});
        const dirty=()=>Object.entries(read()).some(([k,v])=>v!==db.settings[k]);
        const leave=fn=>{if(dirty()){toast('Salve ou feche os ajustes para descartar as alterações');return;}fn();};
        sheet.querySelector('#set-save').onclick=()=>{
          if(!dirty()){toast('Nenhuma alteração');return;}
          try { performOperationalPlan(VidaOperationalPlan.settings(db,read()),()=>{closeSheet(true);applyTheme();refresh();toast('Preferências salvas');}); }
          catch(e){toast(e.message);}
        };
        sheet.querySelector('#set-add-cat').onclick=()=>leave(openCategorySheet);
        sheet.querySelector('#set-security').onclick=()=>leave(()=>globalThis.VidaV5Panels.security());
        sheet.querySelector('#set-sync').onclick=()=>leave(()=>{closeSheet(true);globalThis.VidaV5Panels.sync();});
        sheet.addEventListener('click',e=>{const b=e.target.closest('[data-del-cat]');if(b)leave(()=>deleteCategory(b.dataset.delCat));});
      },
    });
    return;
  }

  openSheet(`
    ${sheetHead('Ajustes')}
    <div class="settings-group">
      <p class="settings-title">Perfil</p>
      <div class="profile-row">
        <div class="profile-ic">${icon('user')}</div>
        <input class="input" id="set-name" placeholder="Seu nome" value="${esc(s.name)}" maxlength="40" autocomplete="off">
      </div>
    </div>
    <div class="settings-group">
      <p class="settings-title">Aparência</p>
      <div class="seg" id="set-theme">
        <button class="seg-btn ${s.theme === 'auto' ? 'active' : ''}" type="button" data-theme-opt="auto">Automático</button>
        <button class="seg-btn ${s.theme === 'light' ? 'active' : ''}" type="button" data-theme-opt="light">Claro</button>
        <button class="seg-btn ${s.theme === 'dark' ? 'active' : ''}" type="button" data-theme-opt="dark">Escuro</button>
      </div>
      <button class="setting-row" type="button" id="set-notif" style="width:100%">
        <span class="row-l">${icon('bell')}<span>Lembretes de eventos<small id="set-notif-sub">${s.notifications ? 'Ativados — toque para reativar' : 'Toque para ativar notificações'}</small></span></span>
        ${icon('chevron-right')}
      </button>
      <button class="setting-row" type="button" id="set-haptics" style="width:100%">
        <span class="row-l">${icon('zap')}<span>Vibração ao tocar<small id="set-haptics-sub">${s.haptics ? 'Ativada' : 'Desativada'}</small></span></span>
        ${icon('chevron-right')}
      </button>
    </div>
    <div class="settings-group">
      <p class="settings-title">Categorias</p>
      <div class="list-card">${catRows}</div>
      <button class="btn ghost small block" type="button" id="set-add-cat">${icon('plus')}Nova categoria</button>
    </div>
    <div class="settings-group">
      <p class="settings-title">Dados</p>
      <div class="action-grid">
        <button class="action-btn" type="button" data-data="export"><span class="quick-ic blue">${icon('download')}</span>Exportar</button>
        <button class="action-btn" type="button" data-data="import"><span class="quick-ic green">${icon('upload')}</span>Importar</button>
        <button class="action-btn" type="button" data-data="example"><span class="quick-ic amber">${icon('sparkles')}</span>Exemplo</button>
        <button class="action-btn sync-action" type="button" data-data="sync" style="grid-column:1/-1"><span class="quick-ic blue">${icon('wifi')}</span><span class="sync-action-copy"><span>Sincronizar agora</span><small id="set-sync-last">${typeof driveLastSyncLabel === 'function' ? esc(driveLastSyncLabel()) : 'Ainda não sincronizado neste aparelho'}</small></span></button>
      </div>
      <button class="action-btn block" type="button" data-data="reset" style="width:100%;margin-top:12px"><span class="quick-ic red">${icon('trash')}</span>Apagar tudo</button>
      ${getRawAutoBackup() ? `<button class="btn ghost small block" type="button" id="set-auto-restore" style="margin-top:8px">${icon('undo')}Restaurar backup automático</button>` : ''}
      <p class="hint" id="set-backup-hint">Os dados ficam neste aparelho e podem ser sincronizados manualmente com sua pasta privada Vida+ no Google Drive.${db.meta.lastBackupAt ? ` Último backup exportado: ${esc(humanDate(db.meta.lastBackupAt))}.` : ''}</p>
    </div>
    <p class="hint" style="text-align:center">Vida+ · versão ${esc(APP_VERSION)} · <button class="link-btn" type="button" id="set-update">Procurar atualização</button></p>
    <p id="set-update-status" class="hint" style="text-align:center" role="status" aria-live="polite"></p>`, {
    onMount(sheet) {
      const nameInput = sheet.querySelector('#set-name');
      nameInput.addEventListener('change', () => {
        if (!commitOperationalSettings({name:nameInput.value.trim()})) return;
        if (state.tab === 'home') renderHome();
      });
      sheet.querySelector('#set-theme').addEventListener('click', (e) => {
        const b = e.target.closest('[data-theme-opt]');
        if (!b) return;
        if (!commitOperationalSettings({theme:b.dataset.themeOpt})) return;
        applyTheme();
        $$('#set-theme .seg-btn', sheet).forEach((x) => x.classList.toggle('active', x === b));
      });
      sheet.querySelector('#set-notif').addEventListener('click', async () => {
        await requestNotifications();
        const sub = sheet.querySelector('#set-notif-sub');
        if (sub) sub.textContent = db.settings.notifications ? 'Ativados — toque para reativar' : 'Toque para ativar notificações';
      });
      sheet.querySelector('#set-haptics').addEventListener('click', () => {
        if (!commitOperationalSettings({haptics:!db.settings.haptics})) return;
        const sub = sheet.querySelector('#set-haptics-sub');
        if (sub) sub.textContent = db.settings.haptics ? 'Ativada' : 'Desativada';
        haptic('light');
      });
      const autoBtn = sheet.querySelector('#set-auto-restore');
      if (autoBtn) autoBtn.addEventListener('click', () => {
        confirmSheet({
          title: 'Restaurar backup automático',
          message: 'Isso substitui os dados atuais pelo backup guardado antes da última atualização ou importação. Deseja continuar?',
          confirmLabel: 'Restaurar',
          danger: true,
          onConfirm() {
            closeSheet(true);
            restoreAutoBackup();
          },
        });
      });
      const updBtn = sheet.querySelector('#set-update');
      if (updBtn) updBtn.addEventListener('click', () => {
        if (typeof checkForUpdates === 'function') checkForUpdates(true);
      });
      sheet.querySelector('#set-add-cat').addEventListener('click', () => openCategorySheet());
      sheet.querySelector('.list-card').addEventListener('click', (e) => {
        const b = e.target.closest('[data-del-cat]');
        if (b) deleteCategory(b.dataset.delCat);
      });
      sheet.querySelector('[data-data]').closest('.action-grid').addEventListener('click', (e) => {
        const b = e.target.closest('[data-data]');
        if (!b) return;
        const act = b.dataset.data;
        if (act === 'export') openExportSheet();
        else if (act === 'import') openImportSheet();
        else if (act === 'sync') {
          if (typeof openDriveSyncSheet === 'function') openDriveSyncSheet();
          else toast('Sincronização com o Google Drive indisponível');
        }
        else if (act === 'example') {
          confirmSheet({
            title: 'Carregar dados de exemplo',
            message: 'Isso substitui todos os dados atuais por um conjunto de exemplo com lançamentos, eventos, tarefas e metas. Deseja continuar?',
            confirmLabel: 'Carregar exemplo',
            danger: true,
            onConfirm() {
              if (!loadExampleData()) return;
              closeSheet(true);
              refresh();
              toast('Dados de exemplo carregados');
            },
          });
        } else if (act === 'reset') {
          confirmSheet({
            title: 'Apagar tudo',
            message: 'Todos os seus lançamentos, eventos, tarefas e metas serão apagados deste aparelho. Essa ação não pode ser desfeita.',
            confirmLabel: 'Apagar tudo',
            danger: true,
            onConfirm() {
              try { assertWritableLegacyStorage(); } catch(e) { toast(e.message); return; }
              const previous = db;
              db = defaultDB();
              db.settings.onboarded = true;
              if (!saveDB()) { db = previous; return; }
              applyTheme();
              closeSheet(true);
              refresh();
              toast('Tudo apagado');
            },
          });
        }
      });
    },
  });
}

/* ============================================================
   Onboarding
   ============================================================ */

function maybeOnboarding() {
  if (db.settings.onboarded) return;
  openSheet(`
    <div style="padding: 6px 2px 2px">
      <div class="profile-ic" style="width:54px;height:54px;border-radius:17px;margin-bottom:12px">${icon('sparkles')}</div>
      <h2 style="font-size:24px;font-weight:800;letter-spacing:-.02em;margin-bottom:6px">Bem-vindo ao Vida+</h2>
      <p class="sheet-lead" style="margin:0 0 12px">Finanças, agenda, tarefas e um assessor pessoal no mesmo lugar — tudo salvo no seu aparelho.</p>
      <div class="insight-item">
        <div class="quick-ic green" style="width:32px;height:32px;border-radius:10px">${icon('wallet')}</div>
        <div><b>Finanças</b><br>Contas, orçamentos, metas, contas fixas e relatórios</div>
      </div>
      <div class="insight-item">
        <div class="quick-ic blue" style="width:32px;height:32px;border-radius:10px">${icon('calendar')}</div>
        <div><b>Agenda</b><br>Compromissos com calendário e lembretes</div>
      </div>
      <div class="insight-item">
        <div class="quick-ic amber" style="width:32px;height:32px;border-radius:10px">${icon('check-square')}</div>
        <div><b>Tarefas</b><br>Lista com prazos e prioridades</div>
      </div>
      <div class="insight-item" style="margin-bottom:12px">
        <div class="quick-ic red" style="width:32px;height:32px;border-radius:10px">${icon('sparkles')}</div>
        <div><b>Assessor pessoal</b><br>Responde sobre suas finanças e agenda e registra tudo por mensagem</div>
      </div>
      <label class="field-label" for="ob-name">Como quer ser chamado?</label>
      <input class="input" id="ob-name" placeholder="Seu nome (opcional)" maxlength="40" style="margin-bottom:14px" autocomplete="off">
      <button class="btn primary block" type="button" id="ob-start">Começar</button>
      <button class="btn ghost block" type="button" id="ob-demo" style="margin-top:8px">Explorar com dados de exemplo</button>
    </div>`, {
    sticky: true,
    onMount(sheet) {
      sheet.querySelector('#ob-start').addEventListener('click', () => {
        if (!commitOperationalSettings({name:sheet.querySelector('#ob-name').value.trim(),onboarded:true})) return;
        closeSheet();
        switchTab('home');
      });
      sheet.querySelector('#ob-demo').addEventListener('click', () => {
        const name = sheet.querySelector('#ob-name').value.trim();
        if (!loadExampleData()) return;
        if (name) db.settings.name = name;
        db.settings.onboarded = true;
        saveDB();
        closeSheet();
        switchTab('home');
        toast('Dados de exemplo carregados');
      });
    },
  });
}

