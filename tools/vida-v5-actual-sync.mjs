// Only loaded by the allowlisted loopback shell. No production storage or token persistence.
import {createHomologationDrive,requestLabToken} from './vida-v5-oauth.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {createV5AutoSync} from '../www/js/vida-v5-auto.mjs';
import {LAB_PREFIX} from '../www/js/vida-v5-runtime.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const folderPattern=/^[A-Za-z0-9_-]{1,80}$/;
export function actualOAuthStorage(storage,folder,cryptoProvider=globalThis.crypto){
  need(folderPattern.test(folder),'Pasta de teste inválida');
  const root='vidaplus.oauth-homologacao.actual.'+folder+'.';
  let device=storage.getItem(root+'device');
  if(!device){device='ui-'+cryptoProvider.randomUUID();storage.setItem(root+'device',device);need(storage.getItem(root+'device')===device,'Identidade não persistida')}
  need(/^ui-[A-Fa-f0-9-]{36}$/.test(device),'Identidade do aparelho inválida');
  const key=k=>{need(typeof k==='string'&&k.startsWith(LAB_PREFIX+device+'.'),'Chave fora do aparelho de homologação');return root+k};
  return {device,storage:{getItem:k=>storage.getItem(key(k)),setItem:(k,v)=>storage.setItem(key(k),v),removeItem:k=>storage.removeItem(key(k))}};
}
export function prepareActualOAuth(doc,storage){
  const $=id=>doc.getElementById(id);
  return new Promise(resolve=>{
    $('actual-oauth-connect').onclick=async()=>{
      const button=$('actual-oauth-connect'),message=$('actual-oauth-message');
      if(button.disabled)return;
      button.disabled=true;
      try{
        const client=$('actual-oauth-client').value.trim(),requested=$('actual-oauth-folder').value.trim();
        need(!requested||folderPattern.test(requested),'ID da pasta inválido');
        const auth=await requestLabToken(client);
        const session=createHomologationDrive(auth);
        const folder=requested?await session.verify(requested):await session.createFolder();
        const identity=actualOAuthStorage(storage,folder);
        $('actual-oauth-folder').value=folder;
        $('actual-oauth-folder').readOnly=true;$('actual-oauth-client').readOnly=true;
        $('actual-oauth-disconnect').hidden=false;$('actual-oauth-disconnect').onclick=()=>doc.defaultView.location.reload();
        message.textContent='Pasta de homologação verificada. Guarde o ID para reconectar. Cada navegador recebe identidade própria.';
        resolve({...identity,folder,transport:session.transport(folder,identity.device),valid:session.valid});
      }catch(e){message.textContent=e.message;button.disabled=false}
    };
  });
}
// Manual and automatic synchronization share the UI adapter and runtime lock.
// An interrupted publish may have committed a merged local candidate: always
// reread the envelope and update the UI revision, including on failure.
export function createActualSync({runtime,adapter,connection,ready,report=()=>{},setBusy=()=>{},schedule,cancel}){
  const routes=createV5OperationalRoutes(runtime,connection.transport);
  async function sync(automatic=false){
    need(ready({manual:!automatic})&&!adapter.busy(),'Feche revisões e rascunhos antes de sincronizar');
    need(connection.valid(),'Autorização expirada; reconecte a homologação');
    return adapter.synchronize(async()=>{
      setBusy(true);
      try{return automatic?await routes.syncAutomatic(true):await routes.sync()}
      finally{setBusy(false)}
    },()=>runtime.get());
  }
  const auto=createV5AutoSync({routes:{syncAutomatic:()=>sync(true)},eligible:()=>ready()&&!adapter.busy(),report,schedule,cancel});
  return {
    auto,
    async manual(){
      need(!auto.state().busy,'Sincronização automática em andamento');
      try{const result=await sync();if(result.status==='synced')auto.resumeAfterReview();else auto.pause();report(result);return result}
      catch(e){auto.pause();const result={status:'paused',message:e.message};report(result);return result}
    }
  };
}
export function mountActualSync(doc,{runtime,adapter,connection,canRefresh,refresh}){
  const $=id=>doc.getElementById(id),app=$('app'),status=$('actual-sync-status'),toggle=$('actual-sync-auto'),manual=$('actual-sync-now');
  const stamp=()=>{const last=runtime.get().lastSync;$('actual-sync-last').textContent=last?'Último envio confirmado: '+new Date(last).toLocaleString('pt-BR'):'Nenhum envio confirmado neste aparelho';};
  const ready=options=>doc.visibilityState==='visible'&&doc.defaultView.navigator.onLine&&!app.inert&&canRefresh(options);
  let lastRevision=adapter.revision();
  const report=r=>{
    if(adapter.revision()!==lastRevision){lastRevision=adapter.revision();refresh()}
    stamp();
    status.textContent=r.status==='synced'?(r.uploaded===false?'Revisado: nenhum envio necessário.':'Envio confirmado ao Drive de teste.'):r.status==='quarantined'?'Conflito em quarentena. Exporte e revise na Central de segurança.':'Sincronização pausada: '+(r.message||r.status);
    if(r.status!=='synced'){toggle.checked=false;controller.auto.stop()}
  };
  const controller=createActualSync({runtime,adapter,connection,ready,report,setBusy:value=>{app.inert=value;$('actual-oauth-disconnect').disabled=value;status.textContent=value?'Sincronizando…':status.textContent}});
  $('actual-sync-controls').hidden=false;stamp();
  manual.onclick=()=>controller.manual();
  toggle.onchange=()=>{
    if(toggle.checked){
      if(!connection.valid()){toggle.checked=false;status.textContent='Autorização expirada; reconecte.';return}
      controller.auto.resumeAfterReview();controller.auto.start();status.textContent='Automática a cada minuto, em primeiro plano, sem rascunhos abertos.';
    }else{controller.auto.stop();status.textContent='Automática desativada.'}
  };
  doc.defaultView.addEventListener('offline',()=>{status.textContent='Sem rede; sincronização aguardando conexão.'});
  doc.defaultView.addEventListener('online',()=>{status.textContent='Rede disponível; sincronize manualmente ou aguarde o próximo ciclo.'});
  doc.defaultView.addEventListener('pagehide',()=>{controller.auto.stop();toggle.checked=false});
  return controller;
}
