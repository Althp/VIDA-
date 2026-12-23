// Ciclo 7A — foundation only. Not imported by the production application.
// All operations are local; no network calls, UI activation or automatic migration.
export const ACTIVE_SCHEMA = 4;
export const TARGET_SCHEMA = 5;
export const V5_ACTIVATION_ENABLED = false;
export const LEGACY_COLLECTIONS = Object.freeze(['accounts','categories','transactions','events','tasks','goals','rules','transactionTemplates','chat','accountClosings','bills']);
export const CARD_COLLECTIONS = Object.freeze(['cardProfiles','cardTerms','cardInvoices','cardInvoiceItems','cardPaymentAllocations','cardOpeningAssignments','cardLimitAdjustments']);
export const ALL_COLLECTIONS = Object.freeze([...LEGACY_COLLECTIONS,...CARD_COLLECTIONS]);
const clone = x => JSON.parse(JSON.stringify(x));
const own = (x,k) => Object.prototype.hasOwnProperty.call(x,k);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const id = x => typeof x === 'string' && x.length > 0;
const cents = x => Number.isSafeInteger(x);
const month = x => typeof x === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
export const cardId = accountId => 'card:'+accountId;
export const invoiceId = (card, cycle) => 'invoice:'+card+':'+cycle;
export const itemId = transactionId => 'item:'+transactionId;
export const allocationId = (transferId, invoice) => 'allocation:'+JSON.stringify([transferId,invoice]);
export const openingId = (card, invoice) => 'opening:'+JSON.stringify([card,invoice]);

// Canonical, lossless for JSON: includes unknown fields, stamps and tombstones.
export function canonical(value) {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (object(value)) return '{'+Object.keys(value).sort().map(k => JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export async function digest(value, cryptoProvider = globalThis.crypto) {
  requireThat(cryptoProvider?.subtle, 'SHA-256 indisponível');
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : canonical(value));
  return Array.from(new Uint8Array(await cryptoProvider.subtle.digest('SHA-256',bytes)), b => b.toString(16).padStart(2,'0')).join('');
}
function collection(db,key) {
  requireThat(Array.isArray(db[key]), 'Coleção ausente ou inválida: '+key);
  const map = new Map();
  for (const r of db[key]) {
    requireThat(object(r) && id(r.id) && !map.has(r.id), 'ID inválido ou duplicado: '+key);
    map.set(r.id,r);
  }
  return map;
}
export function readSchema(raw) {
  const db = JSON.parse(raw);
  requireThat(object(db) && (db.version === 4 || db.version === 5), 'Schema incompatível');
  requireThat(object(db.settings) && object(db.meta), 'Metadados inválidos');
  for (const key of LEGACY_COLLECTIONS) collection(db,key);
  if (db.version === 5) validateV5(db);
  return db;
}
// Evidence includes original transaction content, not only its amount.
const withoutStamp = record => {const { _sync, ...content } = record; return content;};
export function invoiceEvidence(db,f) {
  const items=db.cardInvoiceItems.filter(r=>r.invoiceId===f.id).sort((a,b)=>a.id.localeCompare(b.id));
  const openings=db.cardOpeningAssignments.filter(r=>r.invoiceId===f.id).sort((a,b)=>a.id.localeCompare(b.id));
  const term=db.cardTerms.find(t=>t.id===f.termId);
  const p=db.cardProfiles.find(p=>p.id===f.cardId);
  const account=db.accounts.find(a=>a.id===p?.accountId);
  return canonical({cycle:[f.id,f.cardId,f.competence,f.startDate,f.endDate,f.closeDate,f.dueDate,f.termId],
    term:term?withoutStamp(term):null,
    items:items.map(r=>[withoutStamp(r),withoutStamp(db.transactions.find(t=>t.id===r.transactionId)||{})]),
    openings:openings.map(r=>[withoutStamp(r),account?.initial,p?.baselineDate])});
}
export function validateV5(db) {
  requireThat(db.version === 5 && object(db.settings) && object(db.meta), 'Schema V5 inválido');
  const maps = Object.fromEntries(ALL_COLLECTIONS.map(k=>[k,collection(db,k)]));
  const {accounts,transactions,cardProfiles,cardTerms,cardInvoices,cardInvoiceItems,cardPaymentAllocations,cardOpeningAssignments,cardLimitAdjustments} = maps;
  const sync = db.meta.sync;
  requireThat(object(sync) && object(sync.tombstones), 'Tombstones ausentes');
  for (const key of CARD_COLLECTIONS) requireThat(object(sync.tombstones[key]), 'Tombstones inválidos: '+key);
  const live = (key,r) => {
    requireThat(!own(sync.tombstones[key] || {},r.id), 'Registro e exclusão simultâneos: '+key);
  };
  for (const key of CARD_COLLECTIONS) for (const r of maps[key].values()) live(key,r);
  for (const p of cardProfiles.values()) {
    requireThat(p.id === cardId(p.accountId) && accounts.get(p.accountId)?.type === 'credit' &&
      ['active','archived'].includes(p.status) && (p.baselineDate == null || date(p.baselineDate)), 'Perfil inválido');
  }
  const revisionKeys = new Set();
  for (const r of cardTerms.values()) {
    const key = JSON.stringify([r.cardId,r.effectiveCycle]);
    requireThat(cardProfiles.has(r.cardId) && month(r.effectiveCycle) && !revisionKeys.has(key) &&
      (r.creditLimit === null || (cents(r.creditLimit) && r.creditLimit >= 0)) &&
      [r.closeDay,r.dueDay].every(d=>Number.isInteger(d)&&d>=1&&d<=31) &&
      [0,1].includes(r.dueMonthOffset) && ['include','exclude'].includes(r.cutDayRule), 'Termos inválidos ou concorrentes');
    revisionKeys.add(key);
  }
  for (const f of cardInvoices.values()) {
    const term = cardTerms.get(f.termId);
    requireThat(cardProfiles.has(f.cardId) && month(f.competence) && f.id===invoiceId(f.cardId,f.competence) &&
      term?.cardId===f.cardId && term.effectiveCycle<=f.competence &&
      [f.startDate,f.endDate,f.closeDate,f.dueDate].every(date) && f.startDate<=f.endDate &&
      f.endDate<=f.closeDate && f.closeDate.slice(0,7)===f.competence && f.closeDate<f.dueDate &&
      ['open','closed'].includes(f.status), 'Fatura inválida');
    if (f.reportedTotal != null) requireThat(cents(f.reportedTotal), 'Total informado inválido');
    if (f.status==='closed') requireThat(id(f.closedAt) && cents(f.closedTotal) &&
      (f.engineVersion!==1 || typeof f.closedSnapshot==='string'), 'Fechamento sem fotografia');
    if (f.engineVersion===1) for (const other of cardInvoices.values()) {
      if (other.id===f.id || other.cardId!==f.cardId) continue;
      requireThat(f.endDate<other.startDate || f.startDate>other.endDate, 'Ciclos sobrepostos');
      const index = cycle => Number(cycle.slice(0,4))*12+Number(cycle.slice(5));
      if (Math.abs(index(f.competence)-index(other.competence))===1) {
        const [earlier,later]=f.competence<other.competence?[f,other]:[other,f];
        requireThat(Date.parse(later.startDate)-Date.parse(earlier.endDate)===86400000,'Lacuna entre ciclos');
      }
    }
  }
  const totals = new Map();
  const add = (m,k,n) => { const sum=(m.get(k)||0)+n; requireThat(cents(sum),'Soma fora da faixa segura'); m.set(k,sum); };
  const invoiceCard = f => cardProfiles.get(f?.cardId);
  for (const r of cardInvoiceItems.values()) {
    const t=transactions.get(r.transactionId), f=cardInvoices.get(r.invoiceId), p=invoiceCard(f);
    requireThat(r.id===itemId(r.transactionId) && p && t && t.accountId===p.accountId &&
      ['expense','income'].includes(t.type) && cents(t.amount) && t.amount>0 &&
      r.competence===f.competence && (r.purchaseDate==null || date(r.purchaseDate)), 'Item de fatura inválido');
    if (t.installment) requireThat(r.installmentGroup===t.installment.group && r.installmentIndex===t.installment.index,'Parcela divergente');
    add(totals,f.id,t.type==='expense'?t.amount:-t.amount);
  }
  const assigned = new Map();
  for (const r of cardOpeningAssignments.values()) {
    const f=cardInvoices.get(r.invoiceId), p=invoiceCard(f), a=accounts.get(p?.accountId);
    requireThat(p && r.cardId===p.id && r.id===openingId(r.cardId,r.invoiceId) && r.status==='confirmed' &&
      date(r.baselineDate) && p.baselineDate===r.baselineDate && cents(a.initial) && a.initial<0 &&
      r.confirmedInitial===a.initial && cents(r.amount) && r.amount>0,'Saldo inicial não confirmado');
    add(assigned,p.id,r.amount);
    requireThat(assigned.get(p.id)<=-a.initial,'Saldo inicial excedido');
    add(totals,f.id,r.amount);
  }
  for (const f of cardInvoices.values()) if (f.status==='closed') {
    requireThat((totals.get(f.id)||0)===f.closedTotal,'Fotografia de fechamento divergente');
    if (own(f,'closedSnapshot')) requireThat(typeof f.closedSnapshot==='string' && f.closedSnapshot===invoiceEvidence(db,f),'Conteúdo do fechamento divergente');
  }
  const allocated = new Map(), paidByInvoice = new Map();
  for (const r of cardPaymentAllocations.values()) {
    const t=transactions.get(r.transferId), f=cardInvoices.get(r.invoiceId), p=invoiceCard(f);
    const source=accounts.get(t?.accountId);
    requireThat(r.id===allocationId(r.transferId,r.invoiceId) && p && t?.type==='transfer' &&
      source && source.type!=='credit' && t.toAccountId===p.accountId && t.accountId!==t.toAccountId &&
      cents(t.amount) && cents(r.amount) && r.amount>0, 'Alocação inválida');
    add(allocated,t.id,r.amount);
    add(paidByInvoice,f.id,r.amount);
    requireThat(allocated.get(t.id)<=t.amount,'Alocações excedem pagamento');
  }
  for (const f of cardInvoices.values()) if(f.engineVersion===1) requireThat((paidByInvoice.get(f.id)||0)<=Math.max(0,totals.get(f.id)||0),'Pagamento excede total da fatura');
  for (const r of cardLimitAdjustments.values()) requireThat(cardProfiles.has(r.cardId) && date(r.date) &&
    cents(r.signedDelta) && typeof r.reason==='string' && r.reason.trim(), 'Ajuste de limite inválido');
  return true;
}
// Persisted snapshots must never have a live record and deletion marker
// together. Form previews may temporarily do so before explicit restamp.
export function validatePersistedLegacy(db){
  requireThat(object(db.meta.sync)&&object(db.meta.sync.tombstones),'Tombstones legados ausentes');
  for(const key of LEGACY_COLLECTIONS){
    const tomb=db.meta.sync.tombstones[key];
    requireThat(tomb===undefined||object(tomb),'Tombstones inválidos: '+key);
    for(const row of collection(db,key).values())requireThat(!own(tomb||{},row.id),'Registro e exclusão simultâneos: '+key);
  }
  return true;
}
export function inventory(db) {
  const counts = Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,db[k].length]));
  const sums = new Map(), balances = new Map(db.accounts.map(a=>[a.id,a.initial ?? 0]));
  const categories=new Map(db.categories.map(c=>[c.id,c]));
  // Bound all intermediate UI aggregates, not only the final balance.
  let gross=0n; const bound=()=>requireThat(gross<=BigInt(Number.MAX_SAFE_INTEGER),'Exposição financeira fora da faixa segura');
  const add = (m,k,v) => { const sum=(m.get(k)||0)+v; requireThat(cents(sum),'Valor legado inválido'); m.set(k,sum); };
  for (const a of db.accounts) {requireThat(cents(a.initial ?? 0),'Saldo inicial inválido');gross+=BigInt(Math.abs(a.initial??0));bound();}
  for (const t of db.transactions) {
    requireThat(cents(t.amount) && t.amount>0 && balances.has(t.accountId) && date(t.date) && ['income','expense','transfer'].includes(t.type),'Lançamento legado exige revisão');
    requireThat(!t.categoryId || categories.has(t.categoryId),'Categoria ausente');
    gross+=BigInt(t.amount)*(t.type==='transfer'?2n:1n);bound();
    add(sums,JSON.stringify([t.accountId,t.categoryId??null,t.date,t.type,t.toAccountId??null]),t.amount);
    add(balances,t.accountId,t.type==='income'?t.amount:-t.amount);
    if (t.type==='transfer') {
      requireThat(balances.has(t.toAccountId) && t.toAccountId!==t.accountId,'Transferência legado exige revisão');
      add(balances,t.toAccountId,t.amount);
    }
  }
  return {counts, sums:[...sums].sort(), balances:[...balances].sort()};
}
// Independent BigInt conservation check: transfers may move value but never create it.
export function auditFinancialSnapshot(db){
  const inv=inventory(db),categories=new Map(db.categories.map(c=>[c.id,c.type]));
  let initial=0n,income=0n,expense=0n,transfer=0n,categoryReview=0;
  const months=new Map();
  for(const a of db.accounts)initial+=BigInt(a.initial??0);
  for(const t of db.transactions){
    const n=BigInt(t.amount),m=t.date.slice(0,7),row=months.get(m)||{income:0n,expense:0n,transfer:0n};
    row[t.type]+=n;months.set(m,row);
    if(t.type==='income')income+=n;else if(t.type==='expense')expense+=n;else transfer+=n;
    if(t.type!=='transfer'&&categories.get(t.categoryId)!==t.type)categoryReview++;
  }
  const balance=inv.balances.reduce((sum,[,n])=>sum+BigInt(n),0n);
  requireThat(balance===initial+income-expense,'Conservação de saldo falhou');
  return {initial:Number(initial),income:Number(income),expense:Number(expense),transfer:Number(transfer),balance:Number(balance),categoryReview,months:[...months].sort(([a],[b])=>a.localeCompare(b)).map(([month,v])=>({month,income:Number(v.income),expense:Number(v.expense),transfer:Number(v.transfer),net:Number(v.income-v.expense)})),conserved:true};
}
// Device identity and the Lamport clock may differ between equivalent V4
// copies. All actual records, settings, metadata and deletion evidence must
// agree before a remote file is declared reconciled.
function legacyComparable(db){
  const comparable=clone(db);
  if(comparable.meta.sync){delete comparable.meta.sync.device;delete comparable.meta.sync.clock;}
  return canonical(comparable);
}
export async function prepareMigration(raw, {confirmedAccountIds=[], reconciledSnapshots=[], cryptoProvider=globalThis.crypto}={}) {
  const before=readSchema(raw);
  if (before.version===5) return {status:'already-v5',raw,db:before};
  for (const k of CARD_COLLECTIONS) requireThat(!own(before,k) && !own(before.meta.sync?.tombstones||{},k),'Coleção V5 já presente em V4: '+k);
  requireThat(!own(before.meta,'schemaMigration'),'Metadado de migração preexistente');
  const initial=inventory(before);validatePersistedLegacy(before);
  requireThat(object(before.meta.sync) && object(before.meta.sync.tombstones),'Reconcilie o V4 antes de migrar');
  const db=clone(before);
  db.version=5;
  for (const k of CARD_COLLECTIONS) { db[k]=[]; db.meta.sync.tombstones[k]={}; }
  const ids=new Set(confirmedAccountIds);
  for (const accountId of ids) requireThat(before.accounts.some(a=>a.id===accountId&&a.type==='credit'),'Conta de crédito não confirmada');
  db.cardProfiles=before.accounts.filter(a=>ids.has(a.id)).map(a=>({id:cardId(a.id),accountId:a.id,status:'active',baselineDate:null}));
  const sourceDigest=await digest(raw,cryptoProvider);
  const snapshots=[];
  const files=new Set();
  for (const s of reconciledSnapshots) {
    requireThat(id(s.fileId) && !files.has(s.fileId),'Snapshot reconciliado inválido');
    const replica=readSchema(s.raw);
    requireThat(replica.version===4&&legacyComparable(replica)===legacyComparable(before),'Snapshot V4 divergente; reconcilie os registros antes da migração');
    inventory(replica);
    files.add(s.fileId); snapshots.push({fileId:s.fileId,digest:await digest(s.raw,cryptoProvider)});
  }
  db.meta.schemaMigration={from:4,sourceDigest,reconciledSnapshots:snapshots};
  validateV5(db);
  const projection=clone(db);
  projection.version=4; delete projection.meta.schemaMigration;
  for (const k of CARD_COLLECTIONS) {delete projection[k]; delete projection.meta.sync.tombstones[k];}
  requireThat(canonical(projection)===canonical(before) && canonical(inventory(db))===canonical(initial),'Preservação do legado falhou');
  const candidates=before.transactions.filter(t=>before.accounts.some(a=>a.type==='credit'&&(a.id===t.accountId||a.id===t.toAccountId))).map(t=>t.id);
  return {status:'prepared',sourceRaw:raw,sourceDigest,db,inventory:initial,candidates};
}
// Dry-run audit only: proof that conversion retains all legacy content and
// accounting totals. The report is not an authorization to activate V5.
export async function auditMigration(raw,{replicas=[],cryptoProvider=globalThis.crypto}={}){
  const original=readSchema(raw);
  requireThat(original.version===4,'Selecione uma exportação V4 original');
  const prepared=await prepareMigration(raw,{cryptoProvider});
  requireThat(Array.isArray(replicas),'Lista de aparelhos inválida');
  const devices=[],seen=new Set();
  for(const replica of replicas){
    requireThat(id(replica.fileId)&&!seen.has(replica.fileId),'Aparelho duplicado ou inválido');seen.add(replica.fileId);
    const peer=readSchema(replica.raw);
    const compatible=peer.version===4&&legacyComparable(peer)===legacyComparable(original);
    devices.push({fileId:replica.fileId,version:peer.version,digest:await digest(replica.raw,cryptoProvider),compatible});
  }
  return {sourceDigest:prepared.sourceDigest,inventory:prepared.inventory,devices,readyForReconciliation:devices.length>0&&devices.every(d=>d.compatible),replicasChecked:devices.length,financial:auditFinancialSnapshot(original),releaseReady:false,
    preserved:true,activationEnabled:V5_ACTIVATION_ENABLED,requiresPhysicalReview:true,cardCandidates:prepared.candidates.length};
}
// Pure inspection; never treats an unknown V4 snapshot as migrated.
export async function classifySnapshot(local, fileId, raw, cryptoProvider=globalThis.crypto) {
  const remote=readSchema(raw);
  if (local.version===4) return remote.version===4?'legacy':'block-future';
  validateV5(local);
  if (remote.version===4) {
    const known=local.meta.schemaMigration?.reconciledSnapshots?.find(s=>s.fileId===fileId);
    return known?.digest===await digest(raw,cryptoProvider)?'ignore-known-v4':'quarantine-v4';
  }
  // Conservative until semantic resolution / V5 merge is integrated: never LWW card links.
  const cardState=d=>canonical(CARD_COLLECTIONS.map(k=>[k,d[k],d.meta.sync.tombstones[k]]));
  return cardState(local)===cardState(remote)?'review-v5-ledger':'quarantine-v5';
}
// Lab adapter only; production has no caller and the default gate is false.
// A later activation PR must supply an exclusive operation coordinated with save/Drive.
export async function commitMigration({storage,key,backupKey,expectedRaw,confirm,exclusive,activationEnabled=V5_ACTIVATION_ENABLED,...options}) {
  requireThat(activationEnabled===true && confirm?.allDevicesUpdated===true && confirm?.v4SyncConfirmed===true &&
    confirm?.privateExportConfirmed===true && typeof exclusive==='function','Ativação V5 bloqueada');
  // The override exists solely for tests. No caller can target the production namespace.
  const simulation='vidaplus.homologacao.v5.migration-simulation.';
  requireThat(typeof key==='string'&&typeof backupKey==='string'&&key.startsWith(simulation)&&backupKey.startsWith(simulation)&&key!==backupKey,'Chaves fora da simulação de migração');
  return exclusive(async()=>{
    requireThat(storage.getItem(key)===expectedRaw,'Base alterada antes da migração');
    const plan=await prepareMigration(expectedRaw,options);
    if (plan.status==='already-v5') return plan;
    const backup=JSON.stringify({version:4,raw:expectedRaw,digest:plan.sourceDigest,inventory:plan.inventory,at:new Date().toISOString()});
    const previousBackup=storage.getItem(backupKey);
    if (previousBackup!==null) {
      const saved=JSON.parse(previousBackup);
      requireThat(saved.raw===expectedRaw && saved.digest===plan.sourceDigest,'Backup anterior preservado; utilize chave exclusiva');
    } else storage.setItem(backupKey,backup);
    const verified=JSON.parse(storage.getItem(backupKey)||'null');
    requireThat(verified?.raw===expectedRaw && verified.digest===plan.sourceDigest,'Backup não confirmado');
    const next=JSON.stringify(plan.db);
    requireThat(storage.getItem(key)===expectedRaw,'Base alterada durante a migração');
    // localStorage.setItem is atomic on failure. Do not overwrite concurrent unknown data.
    try {
      storage.setItem(key,next);
      requireThat(storage.getItem(key)===next,'Gravação V5 não confirmada');
    } catch(error) {
      try { if(storage.getItem(key)===next) storage.setItem(key,expectedRaw); } catch { /* confirmed backup remains available */ }
      throw error;
    }
    return {...plan,status:'committed'};
  });
}

// Inspection only: compare a quarantined V4 snapshot against current V5 legacy
// records. Missing IDs are NOT deletions unless a tombstone exists, and no
// candidate is ever applied automatically.
export function previewLegacyChanges(local, raw) {
  validateV5(local);
  const remote=readSchema(raw);
  requireThat(remote.version===4,'Esperado snapshot V4');
  const records=[];
  for (const key of LEGACY_COLLECTIONS) {
    const left=collection(local,key), right=collection(remote,key);
    const deletes=remote.meta.sync?.tombstones?.[key]||{};
    for (const [rid,r] of right) {
      const before=left.get(rid);
      if (!before || canonical(before)!==canonical(r)) records.push({key,id:rid,kind:before?'updated':'added',before:before?clone(before):null,remote:clone(r)});
    }
    for (const [rid,stamp] of Object.entries(deletes)) {
      if (left.has(rid)) records.push({key,id:rid,kind:'deletion-candidate',before:clone(left.get(rid)),stamp:clone(stamp)});
    }
  }
  return {records,settingsChanged:canonical(local.settings)!==canonical(remote.settings),requiresReview:true};
}
// Produces private recovery artifacts but never writes or downgrades storage.
export async function prepareRollback(v5Raw, backupRaw, cryptoProvider=globalThis.crypto) {
  const current=readSchema(v5Raw), backup=JSON.parse(backupRaw);
  requireThat(current.version===5 && backup?.version===4 && typeof backup.raw==='string','Backup de reversão inválido');
  const original=readSchema(backup.raw), hash=await digest(backup.raw,cryptoProvider);
  requireThat(original.version===4 && hash===backup.digest && hash===current.meta.schemaMigration?.sourceDigest,'Backup não corresponde à migração');
  validatePersistedLegacy(original);validatePersistedLegacy(current);
  const originalInventory=inventory(original),currentInventory=inventory(current);
  requireThat(canonical(backup.inventory)===canonical(originalInventory),'Inventário do backup de reversão divergente');
  return {v5Export:v5Raw,v4Backup:backup.raw,originalInventory,currentInventory,requiresManualReview:true};
}
