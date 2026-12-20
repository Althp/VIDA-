// Candidate V5 transport. Immutable, device-scoped Drive files avoid relying on
// conditional media updates or a global atomic compare-and-swap on Drive.
import {canonical,digest,readSchema} from './schema-v5.mjs';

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
    return found.filter(f=>f.name?.startsWith(PREFIX)&&f.name?.endsWith('.json')&&f.mimeType==='application/json'&&f.parents?.includes(folderId));
  };
  async function observe(){
    const files=await list(),nodes=new Map(),byDevice=new Map();
    for(const file of files){
      const raw=await request(`${api}/files/${encodeURIComponent(file.id)}?alt=media`).then(r=>r.text());
      const item=JSON.parse(raw);
      need(item?.format==='vida-v5-immutable-1'&&safe(item.device)&&typeof item.parent==='string'&&
        typeof item.digest==='string'&&typeof item.raw==='string'&&readSchema(item.raw).version===5&&
        item.digest===await digest(item.raw,cryptoProvider),'Snapshot V5 inválido; envio bloqueado');
      if(item.observed!==undefined||item.causalDigest!==undefined){
        need(validRefs(item.observed)&&item.observed.every(r=>r.device!==item.device)&&
          item.causalDigest===await digest(canonical(receiptBody(item)),cryptoProvider),'Recibo causal V5 inválido');
      }
      const key=item.device+':'+file.id;
      need(!nodes.has(key),'Snapshot V5 duplicado; revisão manual necessária');
      nodes.set(key,{...item,fileId:file.id});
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
    const snapshots=[];
    for(const file of files.filter(f=>f.name?.startsWith('vida-plus-device-')&&f.name?.endsWith('.json')&&f.mimeType==='application/json'&&f.parents?.includes(folderId))){
      const raw=await request(`${api}/files/${encodeURIComponent(file.id)}?alt=media`).then(r=>r.text());
      need(readSchema(raw).version===4,'Arquivo legado alterado ou incompatível; revisão obrigatória');
      snapshots.push({fileId:file.id,raw,digest:await digest(raw,cryptoProvider)});
    }
    return snapshots;
  }
  async function retention(){
    const files=await list();
    return {count:files.length,warning:files.length>=V5_SNAPSHOT_WARNING,blocked:files.length>=V5_SNAPSHOT_LIMIT,limit:V5_SNAPSHOT_LIMIT,policy:'retain-all'};
  }
  async function publish(raw,expectedParent='',observed=[]){
    need(readSchema(raw).version===5,'Apenas snapshots V5');
    need(!(await retention()).blocked,'Limite de retenção V5 atingido; nenhum snapshot apagado. Exporte e revise o histórico.');
    const heads=await observe(),own=heads.find(h=>h.device===device);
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
    const boundary='vida_v5_'+uuid.replace(/-/g,'');
    const metadata=JSON.stringify({name,mimeType:'application/json',parents:[folderId]});
    const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${value}\r\n--${boundary}--`;
    const created=await json(`${upload}/files?uploadType=multipart&fields=id,name`,{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body});
    need(created?.id&&created.name===name,'Envio V5 sem recibo verificável');
    const verified=await request(`${api}/files/${encodeURIComponent(created.id)}?alt=media`).then(r=>r.text());
    need(verified===value,'Snapshot V5 enviado não confere; revise antes de repetir');
    return {fileId:created.id,device,digest:hash,parent:expectedParent,raw,observed,causalDigest:snapshot.causalDigest};
  }
  return {observe,observeLegacy,publish,retention};
}
