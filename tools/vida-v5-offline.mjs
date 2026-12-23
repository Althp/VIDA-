// Local-only recovery metadata; never holds OAuth credentials or mutates V5 records.
export const VERIFIED_FOLDER_KEY='vidaplus.oauth-homologacao.actual.last-verified.v1';
const validFolder=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const validDevice=v=>typeof v==='string'&&/^ui-[A-Fa-f0-9-]{36}$/.test(v);
export function rememberVerifiedFolder(storage,folder,device){
  if(!validFolder(folder)||!validDevice(device))throw Error('Identidade de homologação inválida');
  const raw=JSON.stringify({folder,device});storage.setItem(VERIFIED_FOLDER_KEY,raw);
  if(storage.getItem(VERIFIED_FOLDER_KEY)!==raw)throw Error('Pasta offline não persistida');
}
export function readVerifiedFolder(storage){
  try{
    const info=JSON.parse(storage.getItem(VERIFIED_FOLDER_KEY));
    if(!validFolder(info?.folder)||!validDevice(info?.device))return null;
    const prefix='vidaplus.oauth-homologacao.actual.'+info.folder+'.';
    if(storage.getItem(prefix+'device')!==info.device)return null;
    const e=JSON.parse(storage.getItem(prefix+'vidaplus.homologacao.v5.'+info.device+'.state'));
    if(!Number.isSafeInteger(e?.revision)||e.revision<1||JSON.parse(e.raw).version!==5)return null;
    return info;
  }catch{return null}
}
// Drafts are recovery evidence, not executable commands. Never apply to the ledger.
export function createDraftJournal(storage,key,{now=()=>new Date().toISOString(),max=30}={}){
  const validField=f=>f&&typeof f.field==='string'&&['string','boolean'].includes(typeof f.value)&&(f.type===undefined||typeof f.type==='string');
  const validRow=r=>r&&typeof r.id==='string'&&Number.isSafeInteger(r.revision)&&r.revision>=0&&typeof r.context==='string'&&Array.isArray(r.fields)&&r.fields.every(validField);
  function read(){const raw=storage.getItem(key);if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows)||rows.length>max||!rows.every(validRow)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Arquivo de rascunhos inválido; preserve o original');return rows}
  function write(rows){const raw=JSON.stringify(rows);if(raw.length>256000)throw Error('Limite dos rascunhos atingido');storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('Rascunho não confirmado')}
  return {
    list:read,
    save({id,revision,context,fields}){
      if(!validRow({id,revision,context,fields}))throw Error('Rascunho inválido');
      const rows=read(),next={id,revision,context,fields,at:now()},i=rows.findIndex(r=>r.id===id);
      if(i<0&&rows.length>=max)throw Error('Limite dos rascunhos; revise os anteriores');
      if(i<0)rows.push(next);else rows[i]=next;write(rows);return next;
    },
    discard(id){write(read().filter(r=>r.id!==id))}
  }
}
// Only application controls; no file, password, OAuth, search or security fields.
export function captureDraft(root){
  return [...root.querySelectorAll('input,textarea,select')].filter(el=>{
    const type=(el.type||'').toLowerCase();
    return !el.disabled&&!['password','file','search','hidden','button','submit','reset'].includes(type)&&
      !el.closest('#actual-security,#actual-oauth-setup')&&(el.id||el.name||el.hasAttribute('data-close-account'));
  }).map(el=>({field:el.id||el.name||'saldo:'+el.getAttribute('data-close-account'),type:el.type||el.tagName.toLowerCase(),value:['checkbox','radio'].includes(el.type)?el.checked:el.value}));
}
export function mountDraftJournal(doc,{journal,revision,tab,report,uid=()=>crypto.randomUUID()}){
  const ids=new WeakMap();
  function capture(event){
    const target=event.target;
    if(!target?.matches?.('input,textarea,select')||target.closest('#actual-security,#actual-oauth-setup,#actual-sync-controls,#actual-ui-review'))return;
    const root=target.closest('.sheet')||target.closest('#cards-lab,#invoices-lab')||target.closest('#view-'+tab());
    if(!root||!captureDraft(root).some(f=>f.field===(target.id||target.name||'saldo:'+target.getAttribute('data-close-account'))))return;
    const context=root.querySelector('h2')?.textContent||tab(),rev=revision(),signature=JSON.stringify([rev,context,captureDraft(root).map(f=>f.field)]);
    const old=ids.get(root);if(!old||old.signature!==signature)ids.set(root,{signature,id:uid()});
    try{journal.save({id:ids.get(root).id,revision:rev,context,fields:captureDraft(root)});report('Rascunho local protegido; consulte Rascunhos salvos para recuperar os campos.');}
    catch(e){report('Atenção: rascunho não salvo: '+e.message);}
  }
  doc.addEventListener('input',capture);doc.addEventListener('change',capture);
  return ()=>{doc.removeEventListener('input',capture);doc.removeEventListener('change',capture)};
}
export function mountPWA(doc,{canUpdate,report}){
  const win=doc.defaultView,sw=win.navigator.serviceWorker;
  if(!sw||!win.isSecureContext){report('Instalação offline indisponível neste navegador.');return;}
  // Only the hosted homologation sets this explicit path; loopback and production never register.
  if(doc.body.dataset.v5Pwa!=='true')return;
  sw.register('/vida-v5-sw.js',{scope:'/'}).then(reg=>{
    const show=()=>{const waiting=reg.waiting;report(waiting?'Atualização pronta. Salve os rascunhos, feche todas as janelas do VIDA+ de teste e reabra.':sw.controller?'Recursos offline disponíveis.':'Primeira instalação: aguarde e reabra online antes de usar offline.');};
    show();reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',show));
    sw.ready.then(show).catch(()=>{});
    const button=doc.getElementById('actual-pwa-update');
    if(button)button.onclick=async()=>{if(!canUpdate()){report('Salve ou descarte os rascunhos antes de atualizar.');return;}try{await reg.update();show()}catch{report('Não foi possível verificar atualização; versão anterior preservada.')}};
    win.addEventListener('online',()=>reg.update().catch(()=>{}));
  }).catch(e=>report('Cache offline indisponível: '+e.message));
}
