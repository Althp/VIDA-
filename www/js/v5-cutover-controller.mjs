// Durable cutover coordinator, deliberately limited to a synthetic namespace.
// It does not alter the production shell, legacy storage or release policy.
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,canonical,digest,readSchema,inventory,validatePersistedLegacy,prepareRollback,previewLegacyChanges} from './schema-v5.mjs';
import {verifyDriveCheckpoint} from './drive-v5.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const equal=(a,b)=>canonical(a)===canonical(b);
const copy=x=>JSON.parse(JSON.stringify(x));
const LIMIT=32*1024*1024;
const phases=['PREPARED','SEED_PENDING','SEEDED','RETIRED'];
export const CUTOVER_PREFIX='vidaplus.homologacao.v5.cutover.';
export function createV5CutoverController({mode,scenarioId,storage,exclusive,checkpoint,checkpointDigest,folderId,readLegacyLocal,transport,cryptoProvider=globalThis.crypto}){
  need(mode==='simulation'&&ACTIVE_SCHEMA===4&&!V5_ACTIVATION_ENABLED,'Ativação produtiva indisponível');
  need(validId(scenarioId)&&validId(folderId)&&hash(checkpointDigest)&&storage&&typeof exclusive==='function'&&typeof readLegacyLocal==='function'&&['verify','observe','publish','exportCheckpoint'].every(k=>typeof transport?.[k]==='function'),'Configuração de ensaio incompleta');
  const pin=copy(checkpoint),root=CUTOVER_PREFIX+scenarioId+'.',key=root+'journal',lock=fn=>exclusive(root+'lock',fn);
  need(pin?.format==='vida-private-pilot-1'&&pin.state==='prepared-read-only'&&pin.activationAllowed===false&&pin.distributionAllowed===false&&pin.requiresWriterFreeze===true,'Checkpoint fora do protocolo');
  need(new Set([pin.sourceFolderId,pin.backupFolderId,pin.pilotFolderId,folderId]).size===4,'Destino não isolado');
  const sha=raw=>digest(raw,cryptoProvider);
  async function put(kind,raw){
    need(typeof raw==='string'&&new TextEncoder().encode(raw).length<=LIMIT,'Arquivo excede limite ou ilegível');
    const digest=await sha(raw),id=root+kind+'.'+digest;
    if(storage.getItem(id)===null)storage.setItem(id,raw);
    need(storage.getItem(id)===raw,'Arquivo privado não confirmado');
    return {id,digest};
  }
  async function read(ref,kind){
    need(hash(ref?.digest)&&ref.id===root+kind+'.'+ref.digest,'Referência inválida');
    const raw=storage.getItem(ref.id);
    need(typeof raw==='string'&&await sha(raw)===ref.digest,'Arquivo privado ausente ou alterado');return raw;
  }
  const backup=()=>JSON.stringify({version:4,raw:pin.reconciledRaw,digest:pin.reconciledDigest,inventory:inventory(readSchema(pin.reconciledRaw))});
  async function verifiedPin(){
    need(await sha(pin)===checkpointDigest&&await sha(pin.candidateRaw)===pin.candidateDigest&&await sha(pin.reconciledRaw)===pin.reconciledDigest,'Checkpoint alterado');
    await prepareRollback(pin.candidateRaw,backup(),cryptoProvider);
  }
  async function local(){
    const raw=await readLegacyLocal();
    const d=readSchema(raw);need(d.version===4,'Base local não é V4');validatePersistedLegacy(d);inventory(d);
    const digest=await sha(raw);
    if(digest!==pin.reconciledDigest&&!pin.legacy.some(x=>x.schema===4&&x.digest===digest)){
      await put('unreviewed-v4',raw);
      throw Error('V4 local não consta do checkpoint; cópia preservada, reconciliação obrigatória');
    }
    return raw;
  }
  async function verifyRemote(){
    const r=await transport.verify();
    need(r?.verified===true&&r.folderId===folderId&&r.activationAllowed===false&&r.writerFreezeProven===false,'Destino ou verificação diferente do checkpoint');
    return r;
  }
  async function load(){
    const raw=storage.getItem(key);need(typeof raw==='string','Preparação não inicializada');
    const e=JSON.parse(raw),s=e?.payload;
    need(s?.format==='vida-v5-cutover-journal-1'&&s.scenarioId===scenarioId&&s.checkpointDigest===checkpointDigest&&s.folderId===folderId&&phases.includes(s.phase)&&Number.isSafeInteger(s.revision)&&s.revision>=0&&Array.isArray(s.events)&&s.events.length===s.revision+1&&s.events.at(-1)===s.phase&&e.digest===await sha(s),'Diário inválido ou alterado');
    const transitions={PREPARED:['SEED_PENDING','SEEDED','RETIRED'],SEED_PENDING:['SEEDED','RETIRED'],SEEDED:['RETIRED'],RETIRED:[]};
    need(s.events[0]==='PREPARED'&&s.events.every((x,i)=>i===0||transitions[s.events[i-1]]?.includes(x)),'Sequência do diário inválida');
    await verifiedPin();
    need(await read(s.candidate,'candidate')===pin.candidateRaw&&await read(s.v4Backup,'backup')===backup(),'Artefato de migração divergente');
    await read(s.localV4,'local-v4');
    if(s.phase==='SEEDED')need(s.seed?.digest===pin.candidateDigest&&validId(s.seed.fileId),'Recibo de início inválido');
    if(s.phase==='RETIRED')await read(s.recovery,'recovery');
    return {raw,s};
  }
  async function save(expected,s){
    const value=JSON.stringify({payload:s,digest:await sha(s)});
    need(storage.getItem(key)===expected,'Diário alterado por outro escritor');
    storage.setItem(key,value);need(storage.getItem(key)===value,'Diário não confirmado');
    return publicState(s);
  }
  const publicState=s=>({phase:s.phase,revision:s.revision,folderId:s.folderId,activationAllowed:false,distributionAllowed:false,requiresWriterFreeze:true,seedConfirmed:!!s.seed});
  const advance=(raw,s,phase,extra={})=>save(raw,{...s,...extra,phase,revision:s.revision+1,events:[...s.events,phase]});
  function seedReceipt(heads){
    if(!Array.isArray(heads)||heads.length!==1)return null;
    const h=heads[0];
    return validId(h.fileId)&&h.raw===pin.candidateRaw&&h.digest===pin.candidateDigest&&h.parent===''&&!(h.observed||[]).length?{fileId:h.fileId,digest:h.digest}:null;
  }
  async function prepare(){return lock(async()=>{
    if(storage.getItem(key)!==null)return publicState((await load()).s);
    await verifiedPin();const raw=await local();await verifyRemote();
    const localV4=await put('local-v4',raw),candidate=await put('candidate',pin.candidateRaw),v4Backup=await put('backup',backup());
    need(await readLegacyLocal()===raw,'V4 local mudou durante a preparação');
    return save(null,{format:'vida-v5-cutover-journal-1',scenarioId,folderId,checkpointDigest,phase:'PREPARED',revision:0,events:['PREPARED'],localV4,candidate,v4Backup});
  })}
  async function resume(revision){return lock(async()=>{
    let {raw,s}=await load();need(s.revision===revision,'Revisão desatualizada');
    need(s.phase!=='RETIRED','Ensaio encerrado');
    need(await local()===await read(s.localV4,'local-v4'),'V4 local mudou após a preparação');
    await verifyRemote();const heads=await transport.observe();
    if(s.phase==='SEEDED'){
      // Once activity starts, the application runtime owns reconciliation.
      // Bootstrap must never replace a later V5 head with the initial seed.
      need(seedReceipt(heads)?.fileId===s.seed.fileId,'Histórico evoluiu; não reinicialize a base');
      return publicState(s);
    }
    if(heads.length){
      const seed=seedReceipt(heads);need(seed,'Destino possui histórico divergente; preserve e revise');
      await verifyRemote();need(await readLegacyLocal()===await read(s.localV4,'local-v4'),'V4 local mudou depois da observação');return advance(raw,s,'SEEDED',{seed});
    }
    // Pending with no visible remote receipt is ambiguous. Don't retry: the
    // previous upload may be delayed or inaccessible. Preserve both copies.
    need(s.phase==='PREPARED','Envio anterior sem recibo; revisão obrigatória, sem reenvio');
    await advance(raw,s,'SEED_PENDING');
    ({raw,s}=await load());need(s.phase==='SEED_PENDING','Preparação perdida');
    need(await readLegacyLocal()===await read(s.localV4,'local-v4'),'V4 local mudou antes do envio');
    await verifyRemote();const receipt=await transport.publish(pin.candidateRaw);
    need(receipt?.raw===pin.candidateRaw&&receipt.digest===pin.candidateDigest&&validId(receipt.fileId),'Recibo de envio inválido');
    await verifyRemote();const seed=seedReceipt(await transport.observe());
    need(seed?.fileId===receipt.fileId,'Leitura pós-envio divergente');
    need(await readLegacyLocal()===await read(s.localV4,'local-v4'),'V4 local mudou depois do envio');
    return advance(raw,s,'SEEDED',{seed});
  })}
  async function inspectLegacy(raw,currentV5Raw=pin.candidateRaw){return lock(async()=>{
    await load();const ref=await put('unreviewed-v4',raw);
    // Never map old/unknown schema implicitly or apply the differences.
    const remote=JSON.parse(raw),current=readSchema(currentV5Raw);
    need(current.version===5&&current.meta.schemaMigration?.sourceDigest===pin.reconciledDigest,'Base V5 diferente');
    if(remote.version!==4)return {ref,requiresNormalization:true,requiresReview:true,applied:false};
    validatePersistedLegacy(remote);inventory(remote);
    return {ref,...previewLegacyChanges(current,raw),applied:false};
  })}
  async function retire(revision,currentV5Raw){return lock(async()=>{
    const {raw,s}=await load();need(s.revision===revision&&s.phase!=='RETIRED','Revisão/etapa incompatível');
    const recovery=await prepareRollback(currentV5Raw,await read(s.v4Backup,'backup'),cryptoProvider);
    const localRaw=await read(s.localV4,'local-v4');
    const remoteArchive=await transport.exportCheckpoint();
    await verifyDriveCheckpoint(remoteArchive,cryptoProvider);
    need(JSON.parse(remoteArchive).payload.folderId===folderId,'Arquivo remoto pertence a outro destino');
    const ref=await put('recovery',JSON.stringify({...recovery,remoteArchive,localV4:localRaw,localV4Digest:s.localV4.digest,checkpointDigest,requiresManualReview:true,productionChanged:false}));
    // Verify persisted artifact before closing. Nothing is erased or downgraded.
    await read(ref,'recovery');return advance(raw,s,'RETIRED',{recovery:ref});
  })}
  async function recoveryExport(){return lock(async()=>{const {s}=await load();need(s.phase==='RETIRED','Reversão não preparada');return read(s.recovery,'recovery')})}
  return {prepare,resume,inspectLegacy,retire,recoveryExport,status:()=>lock(async()=>publicState((await load()).s))};
}
