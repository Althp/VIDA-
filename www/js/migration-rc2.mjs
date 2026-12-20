// RC2: rehearsal only. This module is not loaded by the production V4 shell.
// The coordinator models a known set of writers; it is NOT a distributed lock.
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,LEGACY_COLLECTIONS,canonical,digest,readSchema,inventory,
  auditFinancialSnapshot,validatePersistedLegacy,prepareMigration,prepareRollback,previewLegacyChanges} from './schema-v5.mjs';

export const RC2_PREFIX='vidaplus.homologacao.v5.migration-rc2.';
export const RC2_PHASES=Object.freeze(['V4','FROZEN','PREVIEW','COMMIT_PENDING','V5_CONFIRMED','PAUSED','ROLLED_BACK']);
const devices=['iphone-ficticio','pc-ficticio'];
const need=(condition,message)=>{if(!condition)throw Error(message)};
const copy=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>canonical(a)===canonical(b);
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const updated=v=>v==='1.9.0-rc.2';

// No arbitrary imports or production namespaces: all source bytes originate here.
export function syntheticMigrationV4(){
  const d={version:4,settings:{name:'Ensaio RC2 fictício',theme:'auto',onboarded:true},meta:{createdAt:0,sync:{
    device:'origem-ficticia',clock:1,tombstones:Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,{}]))}},...Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,[]]))};
  d.accounts=[{id:'bank',name:'Banco fictício',type:'checking',initial:100000},{id:'cash',name:'Carteira fictícia',type:'cash',initial:5000}];
  d.categories=[{id:'income',name:'Receita fictícia',type:'income'},{id:'expense',name:'Despesa fictícia',type:'expense'}];
  d.transactions=[{id:'income-1',type:'income',accountId:'bank',categoryId:'income',amount:25000,date:'2026-12-20'},
    {id:'expense-1',type:'expense',accountId:'bank',categoryId:'expense',amount:7000,date:'2026-12-20'},
    {id:'transfer-1',type:'transfer',accountId:'bank',toAccountId:'cash',amount:3000,date:'2026-12-20'}];
  d.tasks=[{id:'task-1',title:'Tarefa fictícia'}];d.events=[{id:'event-1',title:'Agenda fictícia',date:'2026-12-20'}];
  d.goals=[{id:'goal-1',title:'Meta fictícia',target:10000,saved:1000}];
  d.meta.sync.tombstones.tasks['deleted-task']={at:1,device:'origem-ficticia',seed:false};
  return JSON.stringify(d);
}
const changedLegacy=()=>{const d=JSON.parse(syntheticMigrationV4());d.tasks.push({id:'offline-task',title:'Tarefa antiga fictícia'});return JSON.stringify(d)};
const checkV4=raw=>{const d=readSchema(raw);need(d.version===4,'Esperado V4');inventory(d);validatePersistedLegacy(d);return d};
const checkV5=raw=>{const d=readSchema(raw);need(d.version===5,'Esperado V5');inventory(d);validatePersistedLegacy(d);return d};

/** Uses one local exclusive coordinator and a revision fence; all objects are
 * immutable and content addressed. No network, no uploads, no production data.
 * A native old client outside this coordinator is deliberately untrusted. */
export function createMigrationRehearsal({storage,exclusive,scenarioId,cryptoProvider=globalThis.crypto,now=()=>new Date().toISOString()}){
  need(!V5_ACTIVATION_ENABLED&&ACTIVE_SCHEMA===4&&validId(scenarioId)&&storage&&typeof exclusive==='function','Ensaio indisponível');
  const root=RC2_PREFIX+scenarioId+'.',stateKey=root+'state',stageKey=root+'v5-staging';
  const hash=raw=>digest(raw,cryptoProvider);
  const lock=fn=>exclusive(root+'lock',fn);
  const expected=(s,revision)=>need(Number.isSafeInteger(revision)&&s.revision===revision,'Revisão desatualizada; atualize o ensaio');
  const phase=(s,...allowed)=>need(allowed.includes(s.phase),'Etapa incompatível: '+s.phase);
  const put=async(kind,raw)=>{
    const sha=await hash(raw),key=root+kind+'.'+sha,existing=storage.getItem(key);
    if(existing===null)storage.setItem(key,raw);
    need(storage.getItem(key)===raw,'Cópia imutável não confirmada');
    return {key,digest:sha};
  };
  const read=async(ref,kind)=>{
    need(ref&&typeof ref.digest==='string'&&/^[a-f0-9]{64}$/.test(ref.digest)&&ref.key===root+kind+'.'+ref.digest,'Referência inválida');
    const raw=storage.getItem(ref.key);need(typeof raw==='string'&&await hash(raw)===ref.digest,'Cópia ausente ou corrompida');
    return raw;
  };
  function readState(){
    const raw=storage.getItem(stateKey);need(typeof raw==='string','Ensaio não inicializado');
    const s=JSON.parse(raw);
    need(s.format==='vida-rc2-rehearsal-1'&&s.scenarioId===scenarioId&&RC2_PHASES.includes(s.phase)&&Number.isSafeInteger(s.revision)&&s.revision>=0&&
      Array.isArray(s.events)&&s.events.length===s.revision+1&&Array.isArray(s.quarantine)&&Array.isArray(s.devices)&&
      same(s.devices.map(d=>d.id),devices),'Diário de ensaio inválido');
    need(s.events.every((e,i)=>e.revision===i)&&s.events.at(-1).phase===s.phase,'Sequência de auditoria inválida');
    return {raw,s};
  }
  async function verified(s){
    const source=await read(s.source,'source');need(source===syntheticMigrationV4(),'Origem fictícia alterada');checkV4(source);
    for(const e of s.events)for(const x of e.refs||[])await read(x.ref,x.kind);
    for(const d of s.devices){need(typeof d.online==='boolean'&&typeof d.version==='string'&&typeof d.frozen==='boolean','Aparelho inválido');const replica=await read(d.replica,'replica');need(replica===source||replica===changedLegacy(),'Réplica fora do ensaio');}
    for(const q of s.quarantine){const raw=await read(q.ref,'quarantine');checkV4(raw);need(raw===changedLegacy(),'Quarentena fora do ensaio');need(q.reviewed===false||q.reviewed===true,'Revisão inválida');}
    if(s.backup){const b=JSON.parse(await read(s.backup,'backup'));need(b.raw===source&&b.digest===s.source.digest&&same(b.inventory,inventory(checkV4(source))),'Backup divergente');}
    if(s.candidate){
      const raw=await read(s.candidate,'candidate'),c=checkV5(raw);
      const plan=await prepareMigration(source,{reconciledSnapshots:devices.map(fileId=>({fileId,raw:source})),cryptoProvider});
      need(same(c,plan.db)&&c.meta.schemaMigration.sourceDigest===s.source.digest&&same(inventory(c),inventory(checkV4(source))),'Candidato divergente');
      if(s.phase==='V5_CONFIRMED'||s.resumePhase==='V5_CONFIRMED')need(storage.getItem(stageKey)===raw,'Preparação V5 divergente; escrita bloqueada');
    }
    if(s.current){
      const current=checkV5(await read(s.current,'current')),candidate=checkV5(await read(s.candidate,'candidate'));
      const after=copy(candidate);after.tasks.push({id:'v5-new-task',title:'Alteração fictícia V5'});
      need(same(current,candidate)||same(current,after),'V5 atual divergente');
    }
    return source;
  }
  function save(raw,s,type,patch={}){
    const next={...s,...patch,revision:s.revision+1};
    next.events=[...s.events,{revision:next.revision,phase:next.phase,type,at:now(),refs:[...next.devices.map(d=>({kind:'replica',ref:d.replica})),...(next.current?[{kind:'current',ref:next.current}]:[])]}];
    const text=JSON.stringify(next);
    need(storage.getItem(stateKey)===raw,'Outro escritor alterou o diário');
    storage.setItem(stateKey,text);need(storage.getItem(stateKey)===text,'Diário não confirmado');
    return copy(next);
  }
  async function transact(revision,fn){return lock(async()=>{const {raw,s}=readState();expected(s,revision);const source=await verified(s);
    need(storage.getItem(stateKey)===raw,'Outro escritor alterou o diário');return fn(raw,s,source);});}
  const allReady=s=>s.devices.every(d=>d.online&&updated(d.version)&&d.replica.digest===s.source.digest);
  const noDivergence=s=>s.quarantine.every(q=>q.reviewed);
  const fenced=s=>need(!s.unknownWriter&&allReady(s)&&s.devices.every(d=>d.frozen)&&noDivergence(s),'Escritores não congelados, réplica antiga ou divergência pendente');
  async function initialize(){return lock(async()=>{
    if(storage.getItem(stateKey)!==null){const {s}=readState();await verified(s);return copy(s);}
    const source=syntheticMigrationV4(),ref=await put('source',source),replica=await put('replica',source);
    const s={format:'vida-rc2-rehearsal-1',scenarioId,phase:'V4',revision:0,source:ref,
      devices:devices.map(id=>({id,version:'1.9.0-rc.2',online:true,frozen:false,replica})),quarantine:[],
      backup:null,candidate:null,current:null,uploaded:false,resumePhase:null,events:[{revision:0,phase:'V4',type:'initialize',at:now()}]};
    need(storage.getItem(stateKey)===null,'Ensaio criado por outro escritor');
    const text=JSON.stringify(s);storage.setItem(stateKey,text);need(storage.getItem(stateKey)===text,'Inicialização não confirmada');return copy(s);
  });}
  const status=async()=>{const {raw,s}=readState();await verified(s);need(storage.getItem(stateKey)===raw,'Diário alterado; atualize');return copy(s)};
  async function reportDevice(revision,id,mode){return transact(revision,async(raw,s,source)=>{
    phase(s,'V4','PAUSED','FROZEN');need(devices.includes(id)&&['ready','offline','old'].includes(mode),'Aparelho inválido');
    const next=copy(s.devices),d=next.find(x=>x.id===id);
    d.online=mode!=='offline';d.version=mode==='old'?'1.8.18':'1.9.0-rc.2';d.frozen=mode==='ready'&&s.phase!=='V4';
    const legacy=mode==='old'?changedLegacy():source;d.replica=await put('replica',legacy);
    const quarantine=copy(s.quarantine);
    if(mode==='old'){
      const ref=await put('quarantine',legacy);
      if(!quarantine.some(q=>q.device===id&&q.ref.digest===ref.digest))quarantine.push({device:id,ref,reviewed:false});
      else quarantine.find(q=>q.device===id&&q.ref.digest===ref.digest).reviewed=false;
    }
    const paused=s.phase==='FROZEN'&&mode!=='ready';
    return save(raw,s,'device-'+mode,{devices:next,quarantine,...(paused?{phase:'PAUSED',resumePhase:'FROZEN'}:{})});
  });}
  async function freeze(revision){return transact(revision,(raw,s)=>{
    phase(s,'V4');need(allReady(s)&&noDivergence(s),'Aparelho antigo/offline ou divergência; não congelar');
    return save(raw,s,'freeze',{phase:'FROZEN',devices:s.devices.map(d=>({...d,frozen:true}))});
  });}
  async function preview(revision){return transact(revision,async(raw,s,source)=>{
    phase(s,'FROZEN');fenced(s);
    const replicas=await Promise.all(s.devices.map(async d=>({fileId:d.id,raw:await read(d.replica,'replica')})));
    const plan=await prepareMigration(source,{reconciledSnapshots:replicas,cryptoProvider});need(plan.status==='prepared','Prévia inválida');
    const financial=auditFinancialSnapshot(checkV4(source));need(financial.categoryReview===0&&financial.conserved,'Conciliação financeira pendente');
    const candidate=await put('candidate',JSON.stringify(plan.db));
    const backup=await put('backup',JSON.stringify({version:4,raw:source,digest:s.source.digest,inventory:plan.inventory,at:now()}));
    await read(candidate,'candidate');await read(backup,'backup');
    return save(raw,s,'preview-verified',{phase:'PREVIEW',candidate,backup,financial});
  });}
  async function beginCommit(revision,confirmed){return transact(revision,(raw,s)=>{
    phase(s,'PREVIEW');fenced(s);need(confirmed===true&&s.backup&&s.candidate,'Confirmação e backup exigidos');
    need(storage.getItem(stageKey)===null,'Área de preparação já ocupada; recuperação necessária');
    return save(raw,s,'commit-pending',{phase:'COMMIT_PENDING'});
  });}
  async function finishCommit(revision){return transact(revision,async(raw,s,source)=>{
    if(s.phase==='V5_CONFIRMED')return copy(s); // same confirmed revision: idempotent, no duplicate
    phase(s,'COMMIT_PENDING');fenced(s);
    const candidate=await read(s.candidate,'candidate');await read(s.backup,'backup');
    need(storage.getItem(stateKey)===raw,'Diário alterado antes do commit');
    const existing=storage.getItem(stageKey);
    if(existing!==null&&existing!==candidate)return save(raw,s,'stage-conflict',{phase:'PAUSED',resumePhase:'COMMIT_PENDING',conflict:true});
    if(existing===null)storage.setItem(stageKey,candidate);
    need(storage.getItem(stageKey)===candidate,'Persistência V5 não confirmada; retome o commit');
    const current=await put('current',candidate);
    need(await read(s.source,'source')===source&&storage.getItem(stageKey)===candidate,'Fonte ou preparação alterada');
    return save(raw,s,'v5-confirmed',{phase:'V5_CONFIRMED',current});
  });}
  // Model the return of a pre-RC1 writer; it cannot write into the V5 stage.
  async function oldWriterReturns(revision,unknown=false){return transact(revision,async(raw,s)=>{
    phase(s,'FROZEN','PREVIEW','COMMIT_PENDING','V5_CONFIRMED','PAUSED');
    const ref=await put('quarantine',changedLegacy()),quarantine=copy(s.quarantine);
    const device=unknown?'nao-inventariado-ficticio':'pc-ficticio';
    const old=quarantine.find(q=>q.device===device&&q.ref.digest===ref.digest);
    if(old)old.reviewed=false;else quarantine.push({device,ref,reviewed:false});
    const replica=await put('replica',changedLegacy());
    return save(raw,s,'legacy-quarantined',{phase:'PAUSED',resumePhase:s.phase==='PAUSED'?s.resumePhase:s.phase,
      quarantine,unknownWriter:s.unknownWriter||unknown,devices:s.devices.map(d=>!unknown&&d.id==='pc-ficticio'?{...d,version:'1.8.18',frozen:false,online:true,replica}:d)});
  });}
  async function inspectQuarantine(index){const {raw,s}=readState();await verified(s);const q=s.quarantine[index];need(q,'Quarentena ausente');
    const source=checkV4(await read(s.source,'source')),plan=await prepareMigration(JSON.stringify(source),{cryptoProvider});
    const remote=await read(q.ref,'quarantine'),changes=previewLegacyChanges(plan.db,remote);
    need(storage.getItem(stateKey)===raw,'Revisão alterada');
    return {revision:s.revision,index,digest:q.ref.digest,changes:changes.records.map(c=>({path:JSON.stringify([c.key,c.id]),kind:c.kind,before:c.before,remote:c.remote??c.stamp})),settingsChanged:changes.settingsChanged};
  }
  async function reviewQuarantine(revision,index,reviewDigest,keepSource){return transact(revision,async(raw,s)=>{
    phase(s,'V4','PAUSED');const p=await inspectQuarantine(index);
    need(p.revision===revision&&p.digest===reviewDigest&&Array.isArray(keepSource)&&same([...keepSource].sort(),p.changes.map(c=>c.path).sort())&&!p.settingsChanged,
      'Confirme cada diferença exata; não houve reconciliação');
    const quarantine=copy(s.quarantine);quarantine[index]={...quarantine[index],reviewed:true,decision:'keep-source',paths:keepSource};
    return save(raw,s,'quarantine-reviewed',{quarantine});
  });}
  async function attemptLegacyWrite(revision,id){return transact(revision,async(raw,s)=>{
    need(devices.includes(id),'Aparelho não inventariado');
    phase(s,'V4');
    const replica=await put('replica',changedLegacy());
    const next=s.devices.map(d=>d.id===id?{...d,replica}:d);
    const ref=await put('quarantine',changedLegacy()),quarantine=copy(s.quarantine);
    const prior=quarantine.find(q=>q.device===id&&q.ref.digest===ref.digest);
    if(prior)prior.reviewed=false;else quarantine.push({device:id,ref,reviewed:false});
    return save(raw,s,'v4-write-simulated',{devices:next,quarantine});
  });}
  async function resume(revision){return transact(revision,(raw,s)=>{
    phase(s,'PAUSED');need(!s.conflict,'Preparação divergente: preserve os arquivos; não sobrescrever');
    fenced(s);need(['FROZEN','PREVIEW','COMMIT_PENDING','V5_CONFIRMED'].includes(s.resumePhase),'Retomada inválida');
    return save(raw,s,'resume',{phase:s.resumePhase,resumePhase:null});
  });}
  async function abort(revision,confirmed){return transact(revision,(raw,s)=>{
    phase(s,'FROZEN','PREVIEW','COMMIT_PENDING','PAUSED');need(confirmed===true,'Confirmação obrigatória');
    need(s.resumePhase!=='V5_CONFIRMED'&&!s.current&&!s.conflict&&storage.getItem(stageKey)===null,'V5 ou preparação existente; preserve e recupere, não aborte');
    return save(raw,s,'abort-preserve-v4',{phase:'ROLLED_BACK',resumePhase:null});
  });}
  async function simulateActivity(revision,kind){return transact(revision,async(raw,s)=>{
    phase(s,'V5_CONFIRMED');fenced(s);need(['write','upload'].includes(kind),'Operação desconhecida');
    let current=s.current;
    if(kind==='write'){
      const db=checkV5(await read(s.current,'current'));
      if(!db.tasks.some(t=>t.id==='v5-new-task'))db.tasks.push({id:'v5-new-task',title:'Alteração fictícia V5'});
      validatePersistedLegacy(db);inventory(db);current=await put('current',JSON.stringify(db));
    }
    return save(raw,s,'simulated-'+kind,{current,uploaded:s.uploaded||kind==='upload'});
  });}
  async function rollback(revision,confirmed){return transact(revision,async(raw,s)=>{
    phase(s,'V5_CONFIRMED');fenced(s);need(confirmed===true,'Confirme reversão do ensaio');
    const current=await read(s.current,'current'),candidate=await read(s.candidate,'candidate');
    need(!s.uploaded&&current===candidate&&storage.getItem(stageKey)===candidate,'V5 alterado/enviado ou preparação divergente; downgrade bloqueado');
    const pair=await prepareRollback(current,await read(s.backup,'backup'),cryptoProvider);
    need(pair.v4Backup===await read(s.source,'source'),'Original divergente');
    // The state changes, neither V4 nor V5 bytes are overwritten/deleted.
    return save(raw,s,'rollback-preserve-both',{phase:'ROLLED_BACK'});
  });}
  async function exportEvidence(){const {raw,s}=readState();const source=await verified(s);const refs=[];
    const add=async(kind,ref)=>{if(ref&&!refs.some(x=>x.key===ref.key))refs.push({...ref,kind,raw:await read(ref,kind)});};
    await add('source',s.source);await add('backup',s.backup);await add('candidate',s.candidate);await add('current',s.current);
    for(const event of s.events)for(const x of event.refs||[])await add(x.kind,x.ref);
    for(const d of s.devices)await add('replica',d.replica);for(const q of s.quarantine)await add('quarantine',q.ref);
    const staged=storage.getItem(stageKey);
    need(storage.getItem(stateKey)===raw,'Diário alterado durante exportação');
    return JSON.stringify({format:'vida-rc2-rehearsal-evidence-1',fictional:true,activationEnabled:false,state:s,sourceDigest:await hash(source),refs,stage:staged,stageDigest:staged===null?null:await hash(staged)});
  }
  return Object.freeze({initialize,status,reportDevice,freeze,preview,beginCommit,finishCommit,oldWriterReturns,attemptLegacyWrite,inspectQuarantine,reviewQuarantine,resume,abort,simulateActivity,rollback,exportEvidence});
}
