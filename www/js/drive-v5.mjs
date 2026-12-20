// Candidate V5 transport. Immutable, device-scoped Drive files avoid relying on
// conditional media updates or a global atomic compare-and-swap on Drive.
import {canonical,digest,readSchema,inventory,validatePersistedLegacy} from './schema-v5.mjs';

const PREFIX='vida-plus-v5-';
const need=(condition,message)=>{if(!condition)throw Error(message)};
const safe=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value);
// Conservative retention: no deletion or chain truncation. A full chain is
// still required by observe(); stop append until a verified checkpoint exists.
export const V5_SNAPSHOT_LIMIT=500;
export const V5_SNAPSHOT_WARNING=400;
// Optional causal receipts extend immutable-1 without rewriting old snapshots.
const refKey=r=>r.device+':'+r.fileId;
const receiptBody=item=>({device:item.device,parent:item.parent,digest:item.digest,observed:item.observed});
const validRefs=refs=>Array.isArray(refs)&&refs.length<=V5_SNAPSHOT_LIMIT&&refs.every(r=>r&&safe(r.device)&&typeof r.fileId==='string'&&r.fileId.length>0&&r.fileId.length<=200&&/^[a-f0-9]{64}$/.test(r.digest))&&new Set(refs.map(r=>r.device)).size===refs.length;
const api='https://www.googleapis.com/drive/v3';
const upload='https://www.googleapis.com/upload/drive/v3';

export const CHECKPOINT_MAX_BYTES=32*1024*1024;
async function verifyHistory(files,cryptoProvider){
    const nodes=new Map(),byDevice=new Map(),fileIds=new Set();
    for(const file of files){
      need(typeof file.fileId==='string'&&typeof file.bytes==='string'&&!fileIds.has(file.fileId),'Arquivo V5 duplicado ou inválido');fileIds.add(file.fileId);
      const item=JSON.parse(file.bytes);
      need(item?.format==='vida-v5-immutable-1'&&safe(item.device)&&typeof item.parent==='string'&&
        typeof item.digest==='string'&&typeof item.raw==='string'&&readSchema(item.raw).version===5&&
        item.digest===await digest(item.raw,cryptoProvider),'Snapshot V5 inválido; envio bloqueado');
      const database=readSchema(item.raw);inventory(database);validatePersistedLegacy(database);
      if(item.observed!==undefined||item.causalDigest!==undefined){
        need(validRefs(item.observed)&&item.observed.every(r=>r.device!==item.device)&&
          item.causalDigest===await digest(canonical(receiptBody(item)),cryptoProvider),'Recibo causal V5 inválido');
      }
      const key=item.device+':'+file.fileId;
      need(!nodes.has(key),'Snapshot V5 duplicado; revisão manual necessária');
      nodes.set(key,{...item,fileId:file.fileId});
      if(!byDevice.has(item.device))byDevice.set(item.device,[]);
      byDevice.get(item.device).push(key);
    }
    // Verify every causal edge against the actual immutable file, not a clock.
    for(const entry of nodes.values())for(const ref of entry.observed||[]){
      const source=nodes.get(refKey(ref));need(source&&source.digest===ref.digest,'Ancestral causal V5 ausente ou alterado');
    }
    const closure=new Map(),visiting=new Set();
    function history(key){
      if(closure.has(key))return closure.get(key);
      need(!visiting.has(key),'Ciclo no histórico causal V5');visiting.add(key);
      const entry=nodes.get(key);need(entry,'Ancestral causal V5 ausente');
      const all=new Set();
      for(const parent of [entry.parent,...(entry.observed||[]).map(refKey)].filter(Boolean)){
        all.add(parent);for(const ancestor of history(parent))all.add(ancestor);
      }
      visiting.delete(key);closure.set(key,all);return all;
    }
    const heads=[];
    for(const [owner,keys] of byDevice){
      const parents=new Set(keys.map(k=>nodes.get(k).parent).filter(Boolean));
      const tips=keys.filter(k=>!parents.has(k));
      need(tips.length===1,'Histórico V5 bifurcado; revisão manual necessária');
      let at=tips[0],depth=0;const ancestry=[];
      while(at){
        need(++depth<=keys.length,'Ciclo no histórico V5');
        const entry=nodes.get(at);need(entry&&entry.device===owner,'Ancestral V5 ausente');
        ancestry.push({fileId:entry.fileId,digest:entry.digest});at=entry.parent;
      }
      need(depth===keys.length,'Histórico V5 desconectado');
      heads.push({...nodes.get(tips[0]),ancestry,history:[...history(tips[0])].map(k=>nodes.get(k))});
    }
    return heads;
  }

const headRefs=heads=>heads.map(({device,fileId,digest})=>({device,fileId,digest})).sort((a,b)=>a.device.localeCompare(b.device));
const sortedFiles=files=>[...files].sort((a,b)=>a.fileId.localeCompare(b.fileId));
// Never silently drop a file in a reserved namespace: its unreadable or
// malformed metadata may conceal a head, a fork or a legacy writer.
function reservedFiles(files,prefix,folderId){
  const selected=[],ids=new Set();
  for(const f of files){
    need(typeof f?.name==='string','Metadados Drive incompletos; revisão obrigatória');
    if(!f.name.startsWith(prefix))continue;
    need(f.name.length>prefix.length+5&&f.name.endsWith('.json')&&f.mimeType==='application/json'&&
      Array.isArray(f.parents)&&f.parents.includes(folderId)&&typeof f.id==='string'&&f.id.length>0&&!ids.has(f.id),
      'Arquivo de namespace reservado inválido ou duplicado; revisão obrigatória');
    ids.add(f.id);selected.push(f);
  }
  return selected;
}

// Independent read-only verification of an exported checkpoint; it is never
// a Drive checkpoint that authorizes truncation or a replacement of the base.
export async function verifyDriveCheckpoint(raw,cryptoProvider=globalThis.crypto){
  need(typeof raw==='string'&&new TextEncoder().encode(raw).length<=CHECKPOINT_MAX_BYTES,'Checkpoint excede o limite de memória');
  const archive=JSON.parse(raw),p=archive?.payload;
  need(archive?.format==='vida-v5-drive-checkpoint-1'&&p&&safe(p.folderId)&&Array.isArray(p.files)&&Array.isArray(p.legacy)&&
    archive.digest===await digest(p,cryptoProvider),'Checkpoint inválido ou adulterado');
  const heads=await verifyHistory(p.files,cryptoProvider);
  need(canonical(headRefs(heads))===canonical(p.heads),'Head do checkpoint divergente');
  const ids=new Set(p.files.map(f=>f.fileId));
  for(const item of p.legacy){
    need(typeof item.fileId==='string'&&!ids.has(item.fileId)&&typeof item.raw==='string'&&item.digest===await digest(item.raw,cryptoProvider),'Snapshot V4 inválido ou duplicado');
    ids.add(item.fileId);const db=readSchema(item.raw);need(db.version===4,'Checkpoint legado incompatível');inventory(db);validatePersistedLegacy(db);
  }
  return {verified:true,snapshotCount:p.files.length,legacyCount:p.legacy.length,deviceCount:heads.length,digest:archive.digest,pruneAuthorized:false};
}

export function createDriveV5Transport({fetcher=globalThis.fetch,token,folderId,device,cryptoProvider=globalThis.crypto}) {
  need(typeof fetcher==='function'&&typeof token==='string'&&token.length>0&&safe(folderId)&&safe(device),'Configuração Drive V5 inválida');
  const request=async(url,options={})=>{
    const response=await fetcher(url,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers}});
    need(response.ok,`Falha no Drive V5 (HTTP ${response.status})`);
    return response;
  };
  const json=async(url,options)=>request(url,options).then(r=>r.json());
  const list=async()=>{
    const q=`'${folderId}' in parents and name contains '${PREFIX}' and trashed = false`;
    const found=[],pages=new Set();let page='';
    do {
      const params=new URLSearchParams({q,spaces:'drive',pageSize:'1000',fields:'nextPageToken,files(id,name,mimeType,parents)'});
      if(page)params.set('pageToken',page);
      const result=await json(`${api}/files?${params}`);
      need(Array.isArray(result.files),'Lista V5 inválida');found.push(...result.files);
      page=result.nextPageToken||'';
      need(!page||!pages.has(page),'Paginação V5 inválida');if(page)pages.add(page);
    }while(page);
    return reservedFiles(found,PREFIX,folderId);
  };
  async function readHistory(bounded=true,forPublish=false){
    const files=await list(),entries=[];let bytes=0;
    if(forPublish)need(files.length<V5_SNAPSHOT_LIMIT,'Limite de retenção V5 atingido após nova leitura; nenhum envio');
    for(const file of files){
      const raw=await request(`${api}/files/${encodeURIComponent(file.id)}?alt=media`).then(r=>r.text());
      bytes+=new TextEncoder().encode(raw).length;
      // A bounded checkpoint prevents exhausting mobile memory. No pruning.
      need(!bounded||bytes<=CHECKPOINT_MAX_BYTES,'Histórico excede o limite de memória; exportação especializada necessária');
      entries.push({fileId:file.id,bytes:raw});
    }
    const heads=await verifyHistory(entries,cryptoProvider);
    return {entries,heads};
  }
  async function observe(){return (await readHistory()).heads;}
  async function observeLegacy(){
    const q=`'${folderId}' in parents and name contains 'vida-plus-device-' and trashed = false`;
    const files=[],pages=new Set();let page='';
    do {
      const params=new URLSearchParams({q,spaces:'drive',pageSize:'1000',fields:'nextPageToken,files(id,name,mimeType,parents)'});
      if(page)params.set('pageToken',page);
      const result=await json(`${api}/files?${params}`);
      need(Array.isArray(result.files),'Lista V4 inválida');files.push(...result.files);
      page=result.nextPageToken||'';need(!page||!pages.has(page),'Paginação V4 inválida');if(page)pages.add(page);
    }while(page);
    const snapshots=[];let bytes=0;
    for(const file of reservedFiles(files,'vida-plus-device-',folderId)){
      const raw=await request(`${api}/files/${encodeURIComponent(file.id)}?alt=media`).then(r=>r.text());
      bytes+=new TextEncoder().encode(raw).length;need(bytes<=CHECKPOINT_MAX_BYTES,'Histórico V4 excede limite de memória; revisão especializada necessária');
      const db=readSchema(raw);need(db.version===4,'Arquivo legado alterado ou incompatível; revisão obrigatória');inventory(db);validatePersistedLegacy(db);
      snapshots.push({fileId:file.id,raw,digest:await digest(raw,cryptoProvider)});
    }
    return snapshots;
  }
  async function exportCheckpoint(){
    const first=await readHistory(true),legacy=await observeLegacy();
    const second=await readHistory(true),afterLegacy=await observeLegacy();
    need(canonical(sortedFiles(first.entries))===canonical(sortedFiles(second.entries))&&canonical(sortedFiles(legacy))===canonical(sortedFiles(afterLegacy)),
      'Histórico mudou durante checkpoint; repita sem excluir nada');
    const payload={folderId,files:sortedFiles(first.entries),legacy:sortedFiles(legacy),heads:headRefs(first.heads)};
    const raw=JSON.stringify({format:'vida-v5-drive-checkpoint-1',payload,digest:await digest(payload,cryptoProvider)});
    await verifyDriveCheckpoint(raw,cryptoProvider);
    return raw;
  }
  async function retention(){
    const files=await list();
    return {count:files.length,warning:files.length>=V5_SNAPSHOT_WARNING,blocked:files.length>=V5_SNAPSHOT_LIMIT,limit:V5_SNAPSHOT_LIMIT,policy:'retain-all'};
  }
  async function publish(raw,expectedParent='',observed=[]){
    need(typeof raw==='string'&&new TextEncoder().encode(raw).length<=CHECKPOINT_MAX_BYTES,'Snapshot excede limite de memória; nenhum envio');
    const candidate=readSchema(raw);need(candidate.version===5,'Apenas snapshots V5');
    inventory(candidate);validatePersistedLegacy(candidate);
    need(!(await retention()).blocked,'Limite de retenção V5 atingido; nenhum snapshot apagado. Exporte e revise o histórico.');
    const {heads,entries}=await readHistory(true,true),own=heads.find(h=>h.device===device);
    need(entries.length<V5_SNAPSHOT_LIMIT,'Limite de retenção V5 atingido após nova leitura; nenhum envio');
    need((own?device+':'+own.fileId:'')===expectedParent,'Outra aba ou aparelho alterou este histórico; sincronize novamente');
    need(validRefs(observed)&&observed.every(r=>r.device!==device),'Referências causais inválidas');
    const available=new Map(heads.flatMap(h=>[h,...h.history]).map(h=>[refKey(h),h]));
    for(const ref of observed)need(available.get(refKey(ref))?.digest===ref.digest,'Ancestral causal não confirmado');
    const hash=await digest(raw,cryptoProvider);
    // A random suffix prevents Drive's non-unique file names from overwriting
    // another snapshot. Concurrent forks are detected on the next observe().
    const uuid=cryptoProvider?.randomUUID?.();need(uuid,'Identificador seguro indisponível');
    const name=`${PREFIX}${device}-${uuid}.json`;
    const snapshot={format:'vida-v5-immutable-1',device,parent:expectedParent,digest:hash,raw,observed};
    snapshot.causalDigest=await digest(canonical(receiptBody(snapshot)),cryptoProvider);
    const value=JSON.stringify(snapshot);
    const bytes=new TextEncoder().encode(value).length+entries.reduce((sum,e)=>sum+new TextEncoder().encode(e.bytes).length,0);
    need(bytes<=CHECKPOINT_MAX_BYTES,'Envio excederia o limite de leitura do histórico; preserve e revise os arquivos');
    const boundary='vida_v5_'+uuid.replace(/-/g,'');
    const metadata=JSON.stringify({name,mimeType:'application/json',parents:[folderId]});
    const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${value}\r\n--${boundary}--`;
    const created=await json(`${upload}/files?uploadType=multipart&fields=id,name`,{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body});
    need(created?.id&&created.name===name,'Envio V5 sem recibo verificável');
    const verified=await request(`${api}/files/${encodeURIComponent(created.id)}?alt=media`).then(r=>r.text());
    need(verified===value,'Snapshot V5 enviado não confere; revise antes de repetir');
    return {fileId:created.id,device,digest:hash,parent:expectedParent,raw,observed,causalDigest:snapshot.causalDigest};
  }
  return {observe,observeLegacy,publish,retention,exportCheckpoint};
}
