// 7D integration runtime. Only isolated homologation namespaces; no production
// activation, real Drive credentials, account or storage access.
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,ALL_COLLECTIONS,LEGACY_COLLECTIONS,CARD_COLLECTIONS,canonical,digest,readSchema,validateV5,inventory,prepareMigration,prepareRollback,previewLegacyChanges,validatePersistedLegacy} from './schema-v5.mjs';
import {assertOperationalTransition} from './operational-invariants.mjs';
import {previewCardChange,confirmCardChange} from './cards-v5.mjs';
import {previewInvoiceChange,confirmInvoiceChange,previewAssistantInvoiceLink,assertInvoiceLedgerChange} from './invoices-v5.mjs';
export const RELEASE_CANDIDATE='1.9.0-rc.3';
export const LAB_PREFIX='vidaplus.homologacao.v5.';
export const PRODUCTION_ENABLED=V5_ACTIVATION_ENABLED;
const copy=x=>JSON.parse(JSON.stringify(x));
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const same=(a,b)=>canonical(a)===canonical(b);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(s);
const content=r=>{if(!r)return r;const {_sync,...v}=r;return v};
const sameRecord=(a,b)=>same(content(a),content(b));
const allowed=new Set(ALL_COLLECTIONS);
function strict(raw,version=5){const d=readSchema(raw);need(d.version===version,'Schema incompatível; downgrade bloqueado');inventory(d);return d}
const rawDB=d=>JSON.stringify(d);
function preserveExtra(before,after){
  const excluded=new Set([...LEGACY_COLLECTIONS,'settings','meta']);
  const extras=d=>Object.fromEntries(Object.entries(d).filter(([k])=>!excluded.has(k)));
  need(same(extras(before),extras(after)),'Campos não financeiros protegidos');
}
function protectedLedger(before,after){
  const linked=[...before.cardInvoiceItems.map(r=>r.transactionId),...before.cardPaymentAllocations.map(r=>r.transferId)];
  for(const id of linked)need(sameRecord(before.transactions.find(r=>r.id===id),after.transactions.find(r=>r.id===id)),'Conflito de lançamento vinculado; revisão obrigatória');
  for(const f of before.cardInvoices.filter(f=>f.status==='closed')){
    const next=after.cardInvoices.find(r=>r.id===f.id);
    need(next?.status==='closed'&&next.closedSnapshot===f.closedSnapshot&&next.closedTotal===f.closedTotal,'Conflito de fechamento protegido');
  }
}
function recordState(db,key,rid){
  return {record:db[key].find(r=>r.id===rid)??null,tomb:db.meta.sync.tombstones[key]?.[rid]??null};
}
// Three-way merge against a verified common ancestor from the transport.
// No timestamp winner. Explicit per-record selection is allowed only for
// competing values; semantic inconsistencies remain blocked by validation.
export function mergeV5(base,left,right,{choices={}}={}){
  for(const d of [base,left,right]){validateV5(d);inventory(d);}
  const conflicts=[],used=new Set();
  function pick(path,b,l,r){
    if(same(l,r))return copy(l);
    if(same(l,b))return copy(r);
    if(same(r,b))return copy(l);
    const choice=own(choices,path)?choices[path]:null;
    if(['local','remote'].includes(choice)){used.add(path);return copy(choice==='local'?l:r);}
    conflicts.push({path,base:copy(b),local:copy(l),remote:copy(r)});return copy(l);
  }
  const field=(obj,key)=>own(obj,key)?{present:true,value:obj[key]}:{present:false};
  const mapFields=(path,b,l,r,skip=[])=>{
    const out={};
    for(const k of [...new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])].sort()){
      if(skip.includes(k))continue;
      const v=pick(path+':'+JSON.stringify(k),field(b,k),field(l,k),field(r,k));
      if(v.present)Object.defineProperty(out,k,{value:v.value,enumerable:true,writable:true,configurable:true});
    }return out;
  };
  const merged=mapFields('db',base,left,right,[...ALL_COLLECTIONS,'version','settings','meta']);
  merged.version=5;merged.settings=mapFields('settings',base.settings,left.settings,right.settings);
  merged.meta=mapFields('meta',base.meta,left.meta,right.meta,['sync']);
  const sync=mapFields('sync',base.meta.sync,left.meta.sync,right.meta.sync,['device','clock','tombstones']);
  sync.device=left.meta.sync.device;sync.clock=Math.max(Number(left.meta.sync.clock)||0,Number(right.meta.sync.clock)||0);
  sync.tombstones=mapFields('tombstones',base.meta.sync.tombstones,left.meta.sync.tombstones,right.meta.sync.tombstones,ALL_COLLECTIONS);
  merged.meta.sync=sync;
  for(const key of ALL_COLLECTIONS){
    const ids=new Set();
    for(const d of [base,left,right]){for(const r of d[key])ids.add(r.id);for(const rid of Object.keys(d.meta.sync.tombstones[key]||{}))ids.add(rid);}
    merged[key]=[];sync.tombstones[key]={};
    for(const rid of ids){
      const p=pick('record:'+JSON.stringify([key,rid]),recordState(base,key,rid),recordState(left,key,rid),recordState(right,key,rid));
      if(p.record)merged[key].push(p.record);
      if(p.tomb)Object.defineProperty(sync.tombstones[key],rid,{value:p.tomb,enumerable:true,writable:true,configurable:true});
    }
  }
  if(conflicts.length)return {status:'conflict',conflicts};
  need(Object.keys(choices).every(k=>used.has(k)),'Escolha de conflito desatualizada');
  try{validateV5(merged);validatePersistedLegacy(merged);inventory(merged);assertOperationalTransition(base,merged);protectedLedger(left,merged);protectedLedger(right,merged);}
  catch(e){return {status:'semantic-conflict',conflicts:[{path:'invariants',message:e.message}]};}
  return {status:'merged',db:merged};
}
// A stamped record/tombstone is a version identity, not a clock comparison.
// Only exact observed versions in immutable history can establish causality.
// An unstamped/absent record is never evidence of a later deletion.
const recordVersion=s=>Boolean((s?.record?._sync||s?.tomb)?.seed===false);
const refKey=h=>h.device+':'+h.fileId;
async function driveCausalGraph(heads,cryptoProvider){
  const nodes=new Map(),dbs=new Map();
  for(const h of heads)for(const entry of [h,...(h.history||[])]){
    need(id(entry.device)&&typeof entry.fileId==='string'&&typeof entry.raw==='string','Evidência causal inválida');
    const key=refKey(entry),existing=nodes.get(key);
    if(existing){need(existing.digest===entry.digest&&existing.raw===entry.raw,'Evidência causal divergente');continue;}
    need(entry.digest===await digest(entry.raw,cryptoProvider),'Evidência causal inválida');
    nodes.set(key,entry);
  }
  function ancestors(starts){
    const result=new Set(),stack=[...starts];
    while(stack.length){
      const key=stack.pop();if(result.has(key))continue;
      const node=nodes.get(key);if(!node)continue;result.add(key);
      if(node.parent)stack.push(node.parent);
      // Drive transport verifies these exact references and their receipt digest.
      for(const ref of node.observed||[]){const k=refKey(ref);if(nodes.get(k)?.digest===ref.digest)stack.push(k);}
    }
    return result;
  }
  const hasVersion=(keys,collection,rid,state,sourceDigest)=>{
    if(!recordVersion(state))return false;
    for(const key of keys){
      if(!dbs.has(key))dbs.set(key,strict(nodes.get(key).raw));
      const db=dbs.get(key);
      if(db.meta.schemaMigration?.sourceDigest===sourceDigest&&same(recordState(db,collection,rid),state))return true;
    }
    return false;
  };
  return {nodes,ancestors,hasVersion};
}
function causalRecordChoices(conflicts,graph,localKeys,remoteKeys,sourceDigest){
  const proved={};
  for(const c of conflicts){
    if(!c.path.startsWith('record:'))continue;
    const [collection,rid]=JSON.parse(c.path.slice(7));
    if(!allowed.has(collection))continue;
    const remoteSawLocal=graph.hasVersion(remoteKeys,collection,rid,c.local,sourceDigest);
    const localSawRemote=graph.hasVersion(localKeys,collection,rid,c.remote,sourceDigest);
    if(remoteSawLocal!==localSawRemote)proved[c.path]=remoteSawLocal?'remote':'local';
  }
  return proved;
}

// Reconstruct a retained archive in entirely private volatile storage. No
// caller can pass live storage or a transport; even the original device ID
// cannot acquire a real session or replace the current base.
export async function rehearseArchiveRecovery(raw,cryptoProvider=globalThis.crypto){
  const a=JSON.parse(raw);
  need(a?.format==='vida-v5-retained-archive-1'&&typeof a.envelope==='string'&&Array.isArray(a.snapshots)&&
    a.envelopeDigest===await digest(a.envelope,cryptoProvider),'Arquivo de recuperação inválido ou adulterado');
  const e=JSON.parse(a.envelope);
  need(Number.isSafeInteger(e.revision)&&e.revision>=0&&e.revision===a.revision&&Array.isArray(e.backups)&&Array.isArray(e.quarantine)&&e.migrationBackup,'Envelope de recuperação inválido');
  const current=strict(e.raw);validatePersistedLegacy(current);const device=current.meta.sync.device,source=current.meta.schemaMigration?.sourceDigest;
  need(id(device)&&/^[a-f0-9]{64}$/.test(source),'Identidade de recuperação inválida');
  const root=LAB_PREFIX+device+'.',refs=new Map();
  for(const [kind,list] of [['backup',e.backups],['migration',[e.migrationBackup]],['quarantine',e.quarantine],['reviewed-legacy',e.reviewedLegacy||[]],['reviewed-drive',e.reviewedDrive||[]]]){
    need(Array.isArray(list),'Referência de recuperação inválida');
    for(const ref of list){
      const prefix=kind==='backup'?'backup':kind==='migration'?'migration':'quarantine';
      need(ref?.key===root+prefix+'.'+ref.digest&&/^[a-f0-9]{64}$/.test(ref.digest),'Referência fora da homologação');
      const prev=refs.get(ref.key);
      if(prev){need(prev.digest===ref.digest,'Referência divergente');prev.kinds.add(kind);}
      else refs.set(ref.key,{digest:ref.digest,kinds:new Set([kind])});
    }
  }
  const memory=new Map();
  for(const item of a.snapshots){
    const ref=refs.get(item?.key);
    need(ref&&!memory.has(item.key)&&item.digest===ref.digest&&typeof item.raw==='string'&&
      Array.isArray(item.kinds)&&same([...ref.kinds].sort(),[...item.kinds].sort())&&await digest(item.raw,cryptoProvider)===ref.digest,'Snapshot de recuperação ausente, extra ou adulterado');
    if(ref.kinds.has('backup')){const db=readSchema(item.raw);inventory(db);validatePersistedLegacy(db);}
    if(ref.kinds.has('reviewed-legacy'))strict(item.raw,4);
    if(ref.kinds.has('reviewed-drive'))strict(item.raw);
    memory.set(item.key,item.raw);
  }
  need(memory.size===refs.size,'Arquivo de recuperação incompleto');
  for(const peer of Object.values(e.drivePeers||{})){
    need(typeof peer.raw==='string'&&typeof peer.fileId==='string'&&await digest(peer.raw,cryptoProvider)===peer.digest&&strict(peer.raw).meta.schemaMigration?.sourceDigest===source,'Histórico remoto de recuperação inválido');
  }
  need(typeof e.remoteBase==='string'&&strict(e.remoteBase).meta.schemaMigration?.sourceDigest===source,'Ancestral de recuperação inválido');
  const storage={getItem:k=>memory.get(k)??null,setItem:k=>{throw Error('Ensaio de recuperação é somente leitura')},removeItem:k=>{throw Error('Ensaio de recuperação é somente leitura')}};
  memory.set(root+'state',a.envelope);
  const runtime=createV5LabRuntime({storage,device,exclusive:async(_,fn)=>fn(),cryptoProvider});
  const restored=runtime.get(),pair=await runtime.rollbackExport(),report=await runtime.retention();
  need(report.invalid===0&&restored.revision===e.revision&&same(restored.db,current),'Ensaio não reproduziu a base');
  const original=readSchema(pair.v4Backup);
  return {revision:e.revision,snapshotCount:refs.size,originalInventory:inventory(original),currentInventory:inventory(restored.db),
    collectionCounts:Object.fromEntries(ALL_COLLECTIONS.map(k=>[k,restored.db[k].length])),
    v5Export:pair.v5Export,v4Export:pair.v4Backup,validated:true,activationEnabled:false};
}

export function webLockProvider(locks) {
  need(locks&&typeof locks.request==='function','Web Locks indisponível: escrita bloqueada');
  return (key,fn)=>locks.request(key,{mode:'exclusive',ifAvailable:true},lock=>{need(lock,'Outra operação está em andamento');return fn()});
}
// All writes share one exclusive lock; raw envelope compare-and-replace plus
// verified immutable backup. Inject transport (CAS) for synthetic testing.
export function createV5LabRuntime({storage,device,exclusive,cryptoProvider=globalThis.crypto,now=()=>new Date().toISOString()}){
  need(id(device)&&storage&&typeof exclusive==='function'&&!PRODUCTION_ENABLED&&ACTIVE_SCHEMA===4,'Runtime de homologação indisponível');
  const root=LAB_PREFIX+device+'.',stateKey=root+'state',lockKey=LAB_PREFIX+'exclusive';
  const lock=fn=>exclusive(lockKey,fn);
  function readEnvelope(){const r=storage.getItem(stateKey);need(typeof r==='string','Base de homologação não inicializada');const e=JSON.parse(r);need(Number.isSafeInteger(e.revision)&&e.revision>=0&&typeof e.raw==='string'&&Array.isArray(e.backups)&&Array.isArray(e.quarantine),'Envelope inválido');return {r,e}}
  const get=()=>{const {e}=readEnvelope(),db=readSchema(e.raw);inventory(db);validatePersistedLegacy(db);return {revision:e.revision,db,backupCount:e.backups.length,quarantine:copy(e.quarantine),lastSync:e.lastSync??null,remoteRevision:e.remoteRevision??null}};
  function saveEnvelope(expected,next){
    const text=JSON.stringify(next);
    need(storage.getItem(stateKey)===expected,'Base alterada em outra aba');
    try{storage.setItem(stateKey,text);need(storage.getItem(stateKey)===text,'Persistência não confirmada');}
    catch(e){try{if(storage.getItem(stateKey)===text){if(expected===null)storage.removeItem(stateKey);else storage.setItem(stateKey,expected)}}catch{/* prior backup retained */}throw e;}
  }
  async function immutable(kind,raw){
    const sha=await digest(raw,cryptoProvider),key=root+kind+'.'+sha;
    const existing=storage.getItem(key);
    if(existing===null)storage.setItem(key,raw);
    need(storage.getItem(key)===raw,'Backup/quarentena não confirmado');
    return {key,digest:sha};
  }
  async function backed(e){
    const ref=await immutable('backup',e.raw);
    const entry={...ref,version:readSchema(e.raw).version,at:now()};
    return e.backups.some(b=>b.key===ref.key)?e.backups:[...e.backups,entry];
  }
  async function commit(r,e,db,extra={}){
    validateV5(db);validatePersistedLegacy(db);inventory(db);
    const backups=await backed(e);
    const next={...e,...extra,raw:rawDB(db),revision:e.revision+1,backups};saveEnvelope(r,next);return get();
  }
  function expected(e,rev){need(e.revision===rev,'Prévia desatualizada; recarregue a base')}
  async function initialize(raw){
    return lock(async()=>{strict(raw,4);if(storage.getItem(stateKey)===null){
      saveEnvelope(null,{revision:0,raw,backups:[],quarantine:[],remoteRevision:null,remoteBase:null,lastSync:null});
    }return get();});
  }
  async function migrate(revision,confirm,{confirmedAccountIds=[],reconciledSnapshots=[]}={}){
    return lock(async()=>{
      const {r,e}=readEnvelope();expected(e,revision);
      need(confirm===true,'Confirme migração apenas da base fictícia');
      const p=await prepareMigration(e.raw,{confirmedAccountIds,reconciledSnapshots,cryptoProvider});
      if(p.status==='already-v5')return get();
      // Backup format is the original raw V4; preserve before mapping device.
      const db=p.db;db.meta.sync.device=device;
      const backups=await backed(e);
      const migrationBackup=JSON.stringify({version:4,raw:e.raw,digest:p.sourceDigest,inventory:p.inventory,at:now()});
      const ref=await immutable('migration',migrationBackup);
      saveEnvelope(r,{...e,raw:rawDB(db),revision:e.revision+1,backups,migrationBackup:ref,remoteBase:rawDB(db)});
      return get();
    });
  }
  function preview(kind,op,asOf){
    const {e}=readEnvelope();const db=strict(e.raw);
    const p=kind==='card'?previewCardChange(db,op,{asOf,now:now()}):kind==='invoice'?previewInvoiceChange(db,op,{asOf,now:now()}):kind==='assistant'?previewAssistantInvoiceLink(db,op,{asOf,now:now()}):null;
    need(p,'Operação desconhecida');return {kind,revision:e.revision,preview:p};
  }
  async function confirm(p,approved){
    return lock(async()=>{const {r,e}=readEnvelope();expected(e,p.revision);need(approved===true,'Confirmação obrigatória');const db=strict(e.raw);
      const next=p.kind==='card'?confirmCardChange(db,p.preview,{confirmed:true}):['invoice','assistant'].includes(p.kind)?confirmInvoiceChange(db,p.preview,{confirmed:true}):null;
      need(next,'Operação desconhecida');return commit(r,e,next);
    });
  }
  // Generic V5 ledger boundary, covers edit/delete/undo/import/restore; no direct
  // save bypass. Only explicit confirmed candidate, not an arbitrary mutation.
  function previewLedger(candidate){
    const {e}=readEnvelope();const before=strict(e.raw),after=copy(candidate);
    assertInvoiceLedgerChange(before,after);assertOperationalTransition(before,after);preserveExtra(before,after);
    need(same(before.meta,after.meta),'Metadados não podem ser substituídos por uma edição genérica');
    return {revision:e.revision,raw:rawDB(after),canonical:canonical(after)};
  }
  async function saveLedger(p,approved){
    return lock(async()=>{const {r,e}=readEnvelope();expected(e,p.revision);need(approved===true,'Confirmação obrigatória');
      const before=strict(e.raw),after=strict(p.raw);need(canonical(after)===p.canonical,'Prévia alterada');
      assertInvoiceLedgerChange(before,after);assertOperationalTransition(before,after);preserveExtra(before,after);need(same(before.meta,after.meta),'Metadados protegidos');
      // Stamp each actual change and preserve deletion evidence; never resurrect
      // via generic restore without explicit validation of the ledger.
      let clock=Number(after.meta.sync.clock)||0; const tick=()=>{clock=Math.max(clock+1,Date.parse(now()));need(Number.isSafeInteger(clock),'Relógio inválido');return {at:clock,device,seed:false}};
      for(const key of LEGACY_COLLECTIONS){
        const old=new Map(before[key].map(x=>[x.id,x])); const cur=new Set(after[key].map(x=>x.id));
        after.meta.sync.tombstones[key]??={};
        for(const row of after[key]){
          const previous=old.get(row.id);
          if(!sameRecord(row,previous)){row._sync=tick();delete after.meta.sync.tombstones[key][row.id];}
          else if(previous?._sync)row._sync=copy(previous._sync);
          else delete row._sync;
        }
        for(const rid of old.keys())if(!cur.has(rid))Object.defineProperty(after.meta.sync.tombstones[key],rid,{value:tick(),writable:true,enumerable:true,configurable:true});
      }
      if(!same(before.settings,after.settings))after.meta.sync.settings=tick();
      after.meta.sync.clock=clock;return commit(r,e,after);
    });
  }
  async function backup(revision){return lock(async()=>{const {r,e}=readEnvelope();if(revision!==undefined)expected(e,revision);const backups=await backed(e);saveEnvelope(r,{...e,backups,revision:e.revision+1});return get()})}
  // No garbage collection: all referenced immutable bytes are kept. Verify
  // every reference, including migration evidence and archived legacy copies.
  async function inspectArchive({includeRaw=false}={}){
    const {r,e}=readEnvelope();
    const refs=[...e.backups.map(b=>({...b,kind:'backup'})),...(e.migrationBackup?[{...e.migrationBackup,kind:'migration'}]:[]),
      ...e.quarantine.map(b=>({...b,kind:'quarantine'})),...(e.reviewedLegacy||[]).map(b=>({...b,kind:'reviewed-legacy'})),...(e.reviewedDrive||[]).map(b=>({...b,kind:'reviewed-drive'}))];
    const unique=new Map();
    for(const ref of refs){
      need(typeof ref.key==='string'&&ref.key.startsWith(root)&&typeof ref.digest==='string','Referência de snapshot inválida');
      const prior=unique.get(ref.key);
      need(!prior||prior.digest===ref.digest,'Referências de snapshot divergentes');
      if(!prior)unique.set(ref.key,{...ref,kinds:[ref.kind]});else if(!prior.kinds.includes(ref.kind))prior.kinds.push(ref.kind);
    }
    // Estimate UTF-16 storage, not browser-specific quota or free space.
    let estimatedBytes=2*(stateKey.length+r.length);
    const snapshots=[];
    for(const ref of unique.values()){
      const raw=storage.getItem(ref.key);
      const valid=typeof raw==='string'&&await digest(raw,cryptoProvider)===ref.digest;
      if(typeof raw==='string')estimatedBytes+=2*(ref.key.length+raw.length);
      snapshots.push({...ref,valid,estimatedBytes:typeof raw==='string'?2*(ref.key.length+raw.length):0,...(includeRaw&&valid?{raw}:{})});
    }
    need(storage.getItem(stateKey)===r,'Base alterada durante verificação; repita');
    const invalid=snapshots.filter(x=>!x.valid).length;
    return {revision:e.revision,policy:'retain-all',estimatedBytes,warning:estimatedBytes>=3*1024*1024,invalid,snapshots,
      ...(includeRaw?{envelope:r}:{})};
  }
  async function retention(){return inspectArchive();}
  async function exportArchive(){
    const report=await inspectArchive({includeRaw:true});
    need(report.invalid===0,'Arquivo incompleto: há snapshot ausente ou corrompido');
    const envelope=JSON.parse(report.envelope);strict(envelope.raw);
    const archive=JSON.stringify({format:'vida-v5-retained-archive-1',revision:report.revision,envelope:report.envelope,
      envelopeDigest:await digest(report.envelope,cryptoProvider),snapshots:report.snapshots.map(({key,digest,raw,kinds})=>({key,digest,raw,kinds}))});
    await rehearseArchiveRecovery(archive,cryptoProvider);
    return archive;
  }
  async function readBackup(key){const {e}=readEnvelope();const b=e.backups.find(b=>b.key===key);need(b,'Backup não encontrado');const raw=storage.getItem(b.key);need(typeof raw==='string'&&await digest(raw,cryptoProvider)===b.digest,'Backup corrompido');return raw}
  async function previewRecovery(key,selection){
    const {e}=readEnvelope(),current=strict(e.raw),remote=strict(await readBackup(key));
    need(Array.isArray(selection)&&selection.length>0,'Selecione registros para recuperação');
    const after=copy(current),seen=new Set();
    for(const item of selection){
      need(LEGACY_COLLECTIONS.includes(item.key)&&typeof item.id==='string','Recuperação seletiva restrita a registros legados');
      const k=JSON.stringify([item.key,item.id]);need(!seen.has(k),'Seleção duplicada');seen.add(k);
      const record=remote[item.key].find(r=>r.id===item.id);need(record,'Registro ausente no backup');
      const i=after[item.key].findIndex(r=>r.id===item.id);if(i<0)after[item.key].push(copy(record));else after[item.key][i]=copy(record);
    }
    const p=previewLedger(after);need(p.revision===e.revision,'Base alterada na recuperação');return p;
  }
  async function previewLegacyRecovery(key,selection){
    const {e}=readEnvelope(),local=strict(e.raw);
    const entry=e.quarantine.find(q=>q.key===key);need(entry,'Quarentena ausente');
    const raw=await exportQuarantine(key),remote=readSchema(raw);need(remote.version===4,'Esperado V4 em quarentena');
    const changes=previewLegacyChanges(local,raw).records,after=copy(local);
    need(Array.isArray(selection)&&selection.length>0,'Seleção vazia');
    const seen=new Set();
    for(const choice of selection){
      const path=JSON.stringify([choice.key,choice.id]);need(!seen.has(path),'Seleção duplicada');seen.add(path);
      const change=changes.find(r=>r.key===choice.key&&r.id===choice.id&&r.kind===choice.kind);
      need(change,'Candidato alterado ou inválido');
      const rows=after[choice.key],i=rows.findIndex(r=>r.id===choice.id);
      if(choice.kind==='deletion-candidate'){need(i>=0,'Registro ausente');rows.splice(i,1);}
      else if(i<0)rows.push(copy(change.remote));else rows[i]=copy(change.remote);
    }
    const p=previewLedger(after);need(p.revision===e.revision,'Base alterada');return p;
  }
  // After explicit review (and optional selective restoration), acknowledge the
  // exact old snapshot. Archive its immutable bytes; never write to that file.
  async function previewLegacyAcknowledgement(key){
    const {e}=readEnvelope(),entry=e.quarantine.find(q=>q.key===key);
    need(entry,'Quarentena ausente');const raw=await exportQuarantine(key),remote=strict(raw,4),local=strict(e.raw);
    validatePersistedLegacy(remote);
    const changes=previewLegacyChanges(local,raw).records
      .filter(c=>c.kind==='deletion-candidate'||!sameRecord(c.before,c.remote))
      .map(c=>({path:JSON.stringify([c.key,c.id]),kind:c.kind,local:c.before,remote:c.remote??c.stamp}));
    const extras=d=>Object.fromEntries(Object.entries(d).filter(([k])=>!['version','settings','meta',...ALL_COLLECTIONS].includes(k)));
    const meta=d=>Object.fromEntries(Object.entries(d.meta).filter(([k])=>!['sync','schemaMigration'].includes(k)));
    for(const [path,l,r] of [['settings',local.settings,remote.settings],['metadata',meta(local),meta(remote)],['extensions',extras(local),extras(remote)]]){
      if(!same(l,r))changes.push({path,kind:'protected',local:l,remote:r});
    }
    return {key,revision:e.revision,digest:entry.digest,changes};
  }
  async function acknowledgeLegacy(key,revision,confirmed,{reviewDigest,keepLocal=[]}={}){
    return lock(async()=>{const {r,e}=readEnvelope();expected(e,revision);need(confirmed===true,'Confirmação obrigatória');
      const plan=await previewLegacyAcknowledgement(key);need(plan.revision===revision,'Prévia desatualizada');
      const entry=e.quarantine.find(q=>q.key===key);
      if(plan.changes.length)need(reviewDigest===plan.digest&&Array.isArray(keepLocal)&&new Set(keepLocal).size===keepLocal.length&&
        same([...keepLocal].sort(),plan.changes.map(c=>c.path).sort()),'Snapshot V4 divergente; recupere ou confirme cada diferença explicitamente');
      const backups=await backed(e);
      saveEnvelope(r,{...e,backups,revision:e.revision+1,reviewedLegacy:[...(e.reviewedLegacy||[]),{...entry,review:{keptLocal:keepLocal,revision}}],quarantine:e.quarantine.filter(q=>q.key!==key)});
      return get();
    });
  }
  async function rollbackExport(){const {e}=readEnvelope();need(e.migrationBackup,'Backup de migração indisponível');const raw=storage.getItem(e.migrationBackup.key);need(typeof raw==='string'&&await digest(raw,cryptoProvider)===e.migrationBackup.digest,'Backup de migração corrompido');return prepareRollback(e.raw,raw,cryptoProvider);}
  async function quarantine(r,e,snapshot,conflicts){
    const q=await immutable('quarantine',snapshot.raw);
    const entry={...q,fileId:snapshot.fileId,remoteRevision:snapshot.revision??null,at:now(),conflicts:copy(conflicts)};
    const prior=e.quarantine.filter(x=>x.fileId!==entry.fileId||x.digest!==entry.digest);
    saveEnvelope(r,{...e,quarantine:[...prior,entry],revision:e.revision+1});return {status:'quarantined',conflicts:entry.conflicts};
  }
  // Transport must implement read() and publish(expectedRevision, raw) atomically.
  // Unknown V4 snapshots and any semantically inconsistent V5 are quarantined.
  async function sync(transport,{choices={},reviewDigest=null}={}){
    return lock(async()=>{
      const {r,e}=readEnvelope(),local=strict(e.raw);
      need(transport&&typeof transport.read==='function'&&typeof transport.publish==='function','Transporte inválido');
      const remote=await transport.read();
      need(remote&&typeof remote.fileId==='string'&&typeof remote.raw==='string'&&typeof remote.revision==='string','Snapshot remoto inválido');
      let candidate;
      let remoteDB;
      try{remoteDB=readSchema(remote.raw);}catch(error){return quarantine(r,e,remote,[{path:'invalid',message:error.message}]);}
      if(remoteDB.version===4){
        const hash=await digest(remote.raw,cryptoProvider),known=local.meta.schemaMigration?.reconciledSnapshots?.some(s=>s.fileId===remote.fileId&&s.digest===hash);
        if(known||e.reviewedLegacy?.some(x=>x.fileId===remote.fileId&&x.digest===hash))return {status:'known-v4',uploaded:false}; // never overwrite legacy file
        return quarantine(r,e,remote,previewLegacyChanges(local,remote.raw).records.map(x=>({path:JSON.stringify([x.key,x.id]),kind:x.kind})));
      }
      if(e.quarantine.length){
        const hash=await digest(remote.raw,cryptoProvider);
        need(reviewDigest===hash&&e.quarantine.every(q=>q.fileId===remote.fileId&&q.digest===hash),'Quarentena pendente; nenhuma publicação');
      }
      if(Object.keys(choices).length){need(reviewDigest===await digest(remote.raw,cryptoProvider),'Revisão remota alterada');}
      try{
        strict(remote.raw);need(e.remoteBase,'Base comum ausente');
        // Transport must prove ancestry against the last observed revision or
        // known genesis. In homologation a CAS server tracks ancestry.
        need(typeof transport.hasAncestor==='function'&&await transport.hasAncestor({revision:e.remoteRevision,raw:e.remoteBase},remote.revision),'Ancestral comum não comprovado');
        const merged=mergeV5(strict(e.remoteBase),local,remoteDB,{choices});
        if(merged.status!=='merged')return quarantine(r,e,remote,merged.conflicts);
        candidate=merged.db;
      }catch(error){return quarantine(r,e,remote,[{path:'validation',message:error.message}]);}
      // Commit local candidate with backup first; CAS failure leaves unsynced
      // candidate and old remote base, so retry re-merges instead of losing data.
      const backups=await backed(e),candidateRaw=rawDB(candidate);
      const pending={...e,raw:candidateRaw,revision:e.revision+1,backups};
      saveEnvelope(r,pending);
      const receipt=await transport.publish(remote.revision,candidateRaw);
      need(receipt&&typeof receipt.revision==='string'&&receipt.raw===candidateRaw,'Envio remoto não confirmado');
      const current=readEnvelope();need(same(current.e,pending),'Base mudou durante envio');
      saveEnvelope(current.r,{...pending,revision:pending.revision+1,remoteBase:candidateRaw,remoteRevision:receipt.revision,lastSync:now(),quarantine:[]});
      return {status:'synced',state:get()};
    });
  }
  // Drive has no global CAS for a folder of per-device files. Each device
  // appends immutable snapshots; a later observation merges divergent heads.
  // Never declare a global all-device sync: lastSync confirms our own upload.
  async function syncDrive(transport,{choices={},reviewDigests={},retryCausal=false,reviewRevision}={}){
    return lock(async()=>{
      const {r,e}=readEnvelope(),local=strict(e.raw);
      if(reviewRevision!==undefined)expected(e,reviewRevision);
      need(transport&&typeof transport.observe==='function'&&typeof transport.observeLegacy==='function'&&typeof transport.publish==='function','Transporte V5 inválido');
      async function inspectLegacy(){
        const snapshots=await transport.observeLegacy(),ids=new Set(),refs=[];
        need(Array.isArray(snapshots),'Lista de réplicas V4 inválida');
        for(const legacy of snapshots){
          need(id(legacy.fileId)&&!ids.has(legacy.fileId)&&typeof legacy.raw==='string'&&legacy.digest===await digest(legacy.raw,cryptoProvider),'Réplica V4 inválida ou duplicada');
          ids.add(legacy.fileId);strict(legacy.raw,4);
          const known=local.meta.schemaMigration?.reconciledSnapshots?.some(s=>s.fileId===legacy.fileId&&s.digest===legacy.digest)||
            e.reviewedLegacy?.some(s=>s.fileId===legacy.fileId&&s.digest===legacy.digest);
          if(!known)return {result:await quarantine(r,e,{...legacy,revision:legacy.digest},
            previewLegacyChanges(local,legacy.raw).records.map(x=>({path:JSON.stringify([x.key,x.id]),kind:x.kind})))};
          refs.push([legacy.fileId,legacy.digest]);
        }
        return {refs:refs.sort((a,b)=>a[0].localeCompare(b[0]))};
      }
      const initialLegacy=await inspectLegacy();
      if(initialLegacy.result)return initialLegacy.result;
      const heads=await transport.observe();
      need(Array.isArray(heads),'Lista de aparelhos inválida');
      need(new Set(heads.map(h=>h.device)).size===heads.length,'Mais de uma revisão por aparelho; envio bloqueado');
      const automaticReview=e.quarantine.filter(q=>!heads.some(h=>h.fileId===q.fileId&&h.digest===q.digest&&reviewDigests[h.device]===h.digest));
      if(automaticReview.length)need(retryCausal===true&&automaticReview.every(q=>heads.some(h=>h.fileId===q.fileId&&h.digest===q.digest)&&q.conflicts.length&&q.conflicts.every(c=>c.path.startsWith('record:'))),
        'Quarentena pendente ou revisão remota alterada');
      const rechecked=new Set();
      const peers=e.drivePeers||{},nextPeers=copy(peers);
      // A previously observed history cannot disappear or be replaced by an
      // unrelated chain. Drive transport returns the verified ancestry.
      for(const [owner,previous] of Object.entries(peers)){
        const head=heads.find(h=>h.device===owner);
        need(head,'Histórico remoto anteriormente confirmado ausente; revisão obrigatória');
        if(Array.isArray(head.ancestry))need(head.ancestry.some(a=>a.fileId===previous.fileId&&a.digest===previous.digest),'Ancestral remoto anteriormente confirmado ausente; revisão obrigatória');
      }
      const graph=await driveCausalGraph(heads,cryptoProvider);
      // Only snapshots already integrated by this device (or integrated in this
      // same pass) may serve as causal evidence for its local state.
      const known=new Set(Object.entries(peers).filter(([owner,p])=>graph.nodes.get(owner+':'+p.fileId)?.digest===p.digest).map(([owner,p])=>owner+':'+p.fileId));
      let candidate=local;
      for(const head of heads){
        need(id(head.device)&&typeof head.raw==='string'&&typeof head.digest==='string'&&
          head.digest===await digest(head.raw,cryptoProvider),'Aparelho V5 inválido');
        if(peers[head.device]?.fileId===head.fileId&&peers[head.device]?.digest===head.digest)continue;
        let remote;
        try{remote=strict(head.raw);}catch(error){return quarantine(r,e,{...head,revision:head.digest},[{path:'schema',message:error.message}]);}
        const baseRaw=peers[head.device]?.raw||e.remoteBase;
        need(typeof baseRaw==='string','Ancestral V5 indisponível');
        const base=strict(baseRaw);
        // Distinct migration sources cannot be silently treated as a common
        // ancestor even if their schema is identical.
        if(!peers[head.device] &&
          base.meta.schemaMigration?.sourceDigest!==remote.meta.schemaMigration?.sourceDigest){
          return quarantine(r,e,{...head,revision:head.digest},[{path:'migration',message:'Bases V4 de origem diferente; reconciliação obrigatória'}]);
        }
        const pref=Object.fromEntries(Object.entries(choices).filter(([k])=>k.startsWith(head.device+':')).map(([k,v])=>[k.slice(head.device.length+1),v]));
        if(Object.keys(pref).length){
          need(reviewDigests[head.device]===head.digest,'Prévia remota alterada');
          const reviewed=e.quarantine.find(q=>q.fileId===head.fileId&&q.digest===head.digest);
          const fresh=mergeV5(base,candidate,remote);
          need(reviewed&&fresh.status==='conflict'&&Object.keys(pref).every(path=>{
            const before=reviewed.conflicts.find(c=>c.path===path),after=fresh.conflicts.find(c=>c.path===path);
            return before&&after&&same(before.local,after.local)&&same(before.remote,after.remote);
          }),'Conflito local ou remoto alterado; revise novamente');
        }
        let merged=mergeV5(base,candidate,remote,{choices:pref});
        const localHistory=graph.ancestors(known),remoteHistory=graph.ancestors([refKey(head)]);
        remoteHistory.delete(refKey(head));
        const causal=merged.status==='conflict'?causalRecordChoices(merged.conflicts,graph,localHistory,remoteHistory,base.meta.schemaMigration?.sourceDigest):{};
        // Existing quarantine can only clear without a human choice if the
        // very same saved conflict is now causally proved. Changed previews
        // and semantic conflicts remain blocked; no last-write-wins rule.
        for(const q of automaticReview.filter(q=>q.fileId===head.fileId&&q.digest===head.digest)){
          need(q.conflicts.every(c=>causal[c.path]&&merged.conflicts?.some(x=>x.path===c.path&&same(x.local,c.local)&&same(x.remote,c.remote))),
            'Quarentena pendente; conflito real requer revisão explícita');
          rechecked.add(q.fileId+':'+q.digest);
        }
        if(Object.keys(causal).length)merged=mergeV5(base,candidate,remote,{choices:{...pref,...causal}});
        if(merged.status!=='merged')return quarantine(r,e,{...head,revision:head.digest},merged.conflicts.map(c=>({...c,device:head.device})));
        candidate=merged.db;known.add(refKey(head));
        nextPeers[head.device]={digest:head.digest,raw:head.raw,fileId:head.fileId};
      }
      need(automaticReview.every(q=>rechecked.has(q.fileId+':'+q.digest)),'Quarentena pendente; revisão obrigatória');
      const own=heads.find(h=>h.device===device);
      const candidateRaw=rawDB(candidate);
      // Repeat the V4 observation immediately before accepting or publishing.
      // This is a race detector, NOT a global distributed lock.
      const finalLegacy=await inspectLegacy();
      if(finalLegacy.result)return finalLegacy.result;
      need(same(initialLegacy.refs,finalLegacy.refs),'Réplicas V4 mudaram durante a revisão; sincronização pausada');
      if(own&&same(strict(own.raw),candidate)&&!e.quarantine.length){
        // Acknowledging an unchanged peer does not create another snapshot.
        // Its exact reference is persisted and included with a later upload.
        if(!same(peers,nextPeers)||e.raw!==candidateRaw){
          const backups=await backed(e);saveEnvelope(r,{...e,raw:candidateRaw,revision:e.revision+1,backups,drivePeers:nextPeers});
        }
        return {status:'synced',state:get(),observedDevices:heads.length,uploaded:false};
      }
      const backups=await backed(e);
      const pending={...e,raw:candidateRaw,revision:e.revision+1,backups};
      saveEnvelope(r,pending);
      // On a failed upload the local merged candidate is retained with its
      // previous peer baselines. Retrying performs a fresh three-way merge.
      const observed=heads.filter(h=>h.device!==device).map(({device,fileId,digest})=>({device,fileId,digest}));
      const receipt=await transport.publish(candidateRaw,own?device+':'+own.fileId:'',observed);
      need(receipt.raw===candidateRaw&&receipt.device===device&&receipt.digest===await digest(candidateRaw,cryptoProvider),
        'Envio V5 não confirmado');
      const current=readEnvelope();need(same(current.e,pending),'Base local alterada durante envio');
      nextPeers[device]={digest:receipt.digest,raw:receipt.raw,fileId:receipt.fileId};
      saveEnvelope(current.r,{...pending,revision:pending.revision+1,drivePeers:nextPeers,lastSync:now(),quarantine:[],reviewedDrive:[...(pending.reviewedDrive||[]),...pending.quarantine]});
      return {status:'synced',state:get(),observedDevices:heads.length};
    });
  }
  const backupList=()=>copy(readEnvelope().e.backups);
  async function exportQuarantine(key){const q=readEnvelope().e.quarantine.find(x=>x.key===key);need(q,'Quarentena ausente');const raw=storage.getItem(q.key);need(typeof raw==='string'&&await digest(raw,cryptoProvider)===q.digest,'Quarentena corrompida');return raw;}
  return {initialize,migrate,get,preview,confirm,previewLedger,saveLedger,backup,backupList,readBackup,retention,exportArchive,previewRecovery,previewLegacyRecovery,previewLegacyAcknowledgement,acknowledgeLegacy,rollbackExport,sync,syncDrive,exportQuarantine};
}
