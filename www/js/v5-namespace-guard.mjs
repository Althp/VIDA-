// Candidate namespace isolation. Never selects a folder by name or migrates
// production. The legacy folder is observed read-only, not locked.
import {canonical,digest,readSchema,V5_ACTIVATION_ENABLED} from './schema-v5.mjs';
import {createDriveV5Transport} from './drive-v5.mjs';
const API='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const compare=(a,b)=>canonical(a)===canonical(b);
const order=xs=>[...xs].sort((a,b)=>a.fileId.localeCompare(b.fileId));
export const V5_FOLDER_NAME='Vida+ V5 - Operacional';
export const V5_FOLDER_MARKER='vida-v5-operational-1';
export function createV5NamespaceGuard({checkpoint,checkpointDigest,folderId,fetcher,token,cryptoProvider=globalThis.crypto}){
  need(typeof fetcher==='function'&&typeof token==='string'&&token.length>0,'Observador indisponível');
  // Snapshot the supplied authority; a mutable object must not change the pin.
  const pin=JSON.parse(JSON.stringify(checkpoint));
  need(pin?.format==='vida-private-pilot-1'&&pin.state==='prepared-read-only'&&pin.activationAllowed===false&&pin.distributionAllowed===false&&pin.requiresWriterFreeze===true,'Checkpoint não autorizado');
  const folders=[pin.sourceFolderId,pin.backupFolderId,pin.pilotFolderId,folderId];
  need(folders.every(validId)&&new Set(folders).size===4,'Destino V5 deve ser independente das três pastas existentes');
  need(hash(checkpointDigest)&&hash(pin.candidateDigest)&&Array.isArray(pin.legacy)&&pin.legacy.length>0&&pin.legacy.length<=500,'Checkpoint incompleto');
  need(pin.legacy.every(x=>validId(x.fileId)&&hash(x.digest)&&Number.isSafeInteger(x.bytes)&&x.bytes>=0&&x.schema>=1&&x.schema<=4)&&new Set(pin.legacy.map(x=>x.fileId)).size===pin.legacy.length,'Inventário legado inválido');
  const expected=order(pin.legacy);
  async function get(url,text=false){
    const r=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token}});
    need(r.ok,'Observação Drive indisponível (HTTP '+r.status+')');
    return text?r.text():r.json();
  }
  async function children(id){
    const files=[],pages=new Set(),ids=new Set();let page='';
    do{
      const q=new URLSearchParams({q:"'"+id+"' in parents and trashed = false",spaces:'drive',pageSize:'1000',fields:'nextPageToken,files(id,name,mimeType,parents)'});
      if(page)q.set('pageToken',page);
      const result=await get(API+'/files?'+q);
      need(Array.isArray(result.files),'Inventário Drive indisponível');
      for(const f of result.files){
        need(validId(f?.id)&&!ids.has(f.id)&&typeof f.name==='string'&&f.mimeType==='application/json'&&Array.isArray(f.parents)&&f.parents.length===1&&f.parents[0]===id,'Item inesperado ou metadados incompletos');
        ids.add(f.id);files.push(f);need(files.length<=500,'Limite de inventário atingido');
      }
      page=result.nextPageToken||'';need(!page||!pages.has(page),'Paginação inválida');if(page)pages.add(page);
    }while(page);
    return files;
  }
  async function verifyDestination(){
    const fields='id,name,mimeType,trashed,shared,permissions(type,role),appProperties,parents';
    const m=await get(API+'/files/'+folderId+'?'+new URLSearchParams({fields}));
    need(m.id===folderId&&m.name===V5_FOLDER_NAME&&m.mimeType==='application/vnd.google-apps.folder'&&m.trashed===false&&m.shared===false&&m.permissions?.length===1&&m.permissions[0].type==='user'&&m.permissions[0].role==='owner'&&m.appProperties?.vidaEnvironment===V5_FOLDER_MARKER&&m.appProperties?.vidaCheckpoint===checkpointDigest&&Array.isArray(m.parents)&&m.parents.length===1&&!folders.includes(m.parents[0]),'Destino V5 não verificado ou compartilhado');
    const files=await children(folderId);
    need(files.every(f=>/^vida-plus-v5-[A-Za-z0-9_-]+\.json$/.test(f.name)),'Destino V5 contém item legado ou desconhecido');
    return files;
  }
  async function verifyLegacy(){
    const files=await children(pin.sourceFolderId);
    need(files.length===expected.length&&files.every(f=>/^vida-plus-device-[A-Za-z0-9_-]+\.json$/.test(f.name)),'Inventário legado mudou; reconciliação obrigatória');
    const seen=[];let total=0;
    for(const f of files){
      const raw=await get(API+'/files/'+f.id+'?alt=media',true),bytes=new TextEncoder().encode(raw).length;
      total+=bytes;need(total<=32*1024*1024,'Limite legado excedido');
      const schema=JSON.parse(raw)?.version;
      seen.push({fileId:f.id,schema,bytes,digest:await digest(raw,cryptoProvider)});
    }
    need(compare(order(seen),expected),'Réplica V4 alterada; reconciliação obrigatória');
  }
  async function verify(){
    need(await digest(pin,cryptoProvider)===checkpointDigest,'Checkpoint alterado');
    need(readSchema(pin.candidateRaw).version===5&&await digest(pin.candidateRaw,cryptoProvider)===pin.candidateDigest,'Candidato alterado');
    await verifyLegacy();const dest=await verifyDestination();await verifyLegacy();
    return {verified:true,folderId,empty:dest.length===0,activationAllowed:false,writerFreezeProven:false};
  }
  return {verify,candidateDigest:pin.candidateDigest};
}
// Deliberately only usable with the injected simulation HTTP adapter in this
// release. No default fetch; production activation remains disabled.
export function createIsolatedV5SimulationTransport({mode,checkpoint,checkpointDigest,folderId,fetcher,token,device,cryptoProvider=globalThis.crypto}){
  need(mode==='simulation'&&!V5_ACTIVATION_ENABLED,'Transporte produtivo indisponível');
  const guard=createV5NamespaceGuard({checkpoint,checkpointDigest,folderId,fetcher,token,cryptoProvider});
  let blocked=false,inFlight=false,pending=null;
  const guardedFetch=async(url,options={})=>{
    const method=options.method||'GET';
    need(!blocked,'Transporte em quarentena; revisão obrigatória');
    if(method==='GET')return fetcher(url,options);
    need(method==='POST'&&url.startsWith(UPLOAD+'?'),'Operação de escrita proibida');
    // The multipart is generated by the immutable transport below, not callers.
    const before=await guard.verify();
    if(before.empty)need(pending?.digest===guard.candidateDigest&&pending.parent===''&&pending.observed===0,'Primeira gravação deve ser o candidato verificado');
    return fetcher(url,options);
  };
  const base=createDriveV5Transport({fetcher:guardedFetch,token,folderId,device,cryptoProvider});
  const anchored=async()=>{
    const heads=await base.observe(),nodes=heads.flatMap(h=>[h,...h.history]);
    const roots=nodes.filter(h=>!h.parent&&!(h.observed||[]).length);
    need(!heads.length||(roots.length>0&&roots.every(r=>r.digest===guard.candidateDigest)),'Histórico não ancorado ao candidato verificado');
    return heads;
  };
  const checked=async fn=>{need(!blocked,'Transporte em quarentena; revisão obrigatória');await guard.verify();return fn()};
  return {
    verify:()=>checked(()=>guard.verify()),
    observe:()=>checked(anchored),
    observeLegacy:()=>checked(()=>Promise.resolve([])), // Old replicas remain external; never merge silently.
    retention:()=>checked(()=>base.retention()),
    exportCheckpoint:()=>checked(async()=>{await anchored();return base.exportCheckpoint()}),
    async publish(raw,parent='',observed=[]){
      need(!inFlight&&!blocked,'Escrita concorrente ou transporte em quarentena');inFlight=true;
      try{
        const verified=await guard.verify();
        await anchored();
        pending={digest:await digest(raw,cryptoProvider),parent,observed:observed.length};
        if(verified.empty)need(parent===''&&observed.length===0&&await digest(raw,cryptoProvider)===guard.candidateDigest,'Primeira gravação deve ser o candidato verificado');
        const receipt=await base.publish(raw,parent,observed);
        try{await guard.verify();await anchored()}catch(e){blocked=true;throw Error('Envio preservado; origem/destino mudou, transporte em quarentena')}
        return receipt;
      }catch(e){
        // A failed receipt may conceal a successfully committed upload.
        // Never auto-retry on the same transport instance.
        blocked=true;throw e;
      }finally{inFlight=false;pending=null}
    }
  };
}
