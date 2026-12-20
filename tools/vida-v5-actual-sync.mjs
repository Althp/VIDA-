// Only loaded by the allowlisted loopback shell. No production storage or token persistence.
import {createHomologationDrive,requestLabToken} from './vida-v5-oauth.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {createV5AutoSync} from '../www/js/vida-v5-auto.mjs';
import {rememberVerifiedFolder,readVerifiedFolder} from './vida-v5-offline.mjs';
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
  const $=id=>doc.getElementById(id),setup=$('actual-oauth-setup');
  const remembered=readVerifiedFolder(storage);
  let selected=null,resolveConnected;
  const whenConnected=new Promise(resolve=>{resolveConnected=resolve});
  return new Promise(resolve=>{
    if(remembered){
      const offline=doc.createElement('button');offline.type='button';offline.className='btn ghost block';offline.textContent='Abrir base local verificada (sem Drive)';
      setup.append(offline);
      offline.onclick=()=>{
        if(selected||$('actual-oauth-connect').disabled)return;
        const info=readVerifiedFolder(storage);if(!info||info.folder!==remembered.folder||info.device!==remembered.device){$('actual-oauth-message').textContent='Base local não verificada';return;}
        const identity=actualOAuthStorage(storage,info.folder);
        if(identity.device!==info.device){$('actual-oauth-message').textContent='Identidade alterada; reconecte online';return;}
        selected=info;offline.disabled=true;$('actual-oauth-folder').value=info.folder;$('actual-oauth-folder').readOnly=true;
        $('actual-oauth-message').textContent='Modo local: nenhuma autorização Drive ativa. Reconecte a mesma pasta quando houver rede.';
        resolve({...identity,folder:info.folder,transport:null,valid:()=>false,whenConnected});
      };
    }
    $('actual-oauth-connect').onclick=async()=>{
      const button=$('actual-oauth-connect'),message=$('actual-oauth-message');
      if(button.disabled)return;
      button.disabled=true;
      try{
        const client=$('actual-oauth-client').value.trim(),requested=$('actual-oauth-folder').value.trim();
        need(!selected||requested===selected.folder,'Reconecte somente a pasta local selecionada');
        need(!requested||folderPattern.test(requested),'ID da pasta inválido');
        const auth=await requestLabToken(client);
        const session=createHomologationDrive(auth);
        const folder=requested?await session.verify(requested):await session.createFolder();
        const identity=actualOAuthStorage(storage,folder);
        need(!selected||identity.device===selected.device,'Identidade local alterada');
        rememberVerifiedFolder(storage,folder,identity.device);
        $('actual-oauth-folder').value=folder;
        $('actual-oauth-folder').readOnly=true;$('actual-oauth-client').readOnly=true;
        $('actual-oauth-disconnect').hidden=false;$('actual-oauth-disconnect').onclick=()=>doc.defaultView.location.reload();
        message.textContent='Pasta de homologação verificada. Guarde o ID para reconectar. Cada navegador recebe identidade própria.';
        const connection={...identity,folder,transport:session.transport(folder,identity.device),valid:session.valid};
        if(selected)resolveConnected(connection);else resolve(connection);
      }catch(e){message.textContent=e.message;button.disabled=false}
    };
  });
}
// Manual and automatic synchronization share the UI adapter and runtime lock.
// An interrupted publish may have committed a merged local candidate: always
// reread the envelope and update the UI revision, including on failure.
export function createActualSync({runtime,adapter,connection,ready,report=()=>{},setBusy=()=>{},schedule,cancel}){
  const routes=createV5OperationalRoutes(runtime,connection.transport);
  async function sync(automatic=false,review={}){
    need(ready({manual:!automatic})&&!adapter.busy(),'Feche revisões e rascunhos antes de sincronizar');
    need(connection.valid(),'Autorização expirada; reconecte a homologação');
    return adapter.synchronize(async()=>{
      setBusy(true);
      try{return automatic?await routes.syncAutomatic(true):await routes.sync({retryCausal:true,...review})}
      finally{setBusy(false)}
    },()=>runtime.get());
  }
  const auto=createV5AutoSync({routes:{syncAutomatic:()=>sync(true)},eligible:()=>ready()&&!adapter.busy(),report,schedule,cancel});
  return {
    auto,
    async manual(review={}){
      need(!auto.state().busy,'Sincronização automática em andamento');
      try{const result=await sync(false,review);if(result.status==='synced')auto.resumeAfterReview();else auto.pause();report(result);return result}
      catch(e){auto.pause();const result={status:'paused',message:e.message};report(result);return result}
    }
  };
}
// Only per-record conflicts can be explicitly reviewed here. Structural,
// card/allocation invariant and legacy conflicts remain protected.
export function buildDriveReview(state){
  const rows=[],digests={};
  if(!state.quarantine.length)return null;
  for(const q of state.quarantine){
    if(!q.conflicts.length||!q.conflicts.every(c=>typeof c.device==='string'&&c.path.startsWith('record:')&&c.local&&c.remote))return null;
    for(const c of q.conflicts){
      if(digests[c.device]&&digests[c.device]!==q.digest)return null;
      digests[c.device]=q.digest;
      const key=c.device+':'+c.path;
      if(rows.some(r=>r.key===key))return null;
      rows.push({key,path:c.path,local:c.local,remote:c.remote});
    }
  }
  return {rows,digests,revision:state.revision};
}

export function mountActualSync(doc,{runtime,adapter,connection,canRefresh,refresh}){
  const $=id=>doc.getElementById(id),app=$('app'),status=$('actual-sync-status'),toggle=$('actual-sync-auto'),manual=$('actual-sync-now');
  const stamp=()=>{const last=runtime.get().lastSync,label=last?'Último envio confirmado: '+new Date(last).toLocaleString('pt-BR'):'Nenhum envio confirmado neste aparelho';$('actual-sync-last').textContent=label;if($('home-sync-last'))$('home-sync-last').textContent=label;};
  const reviewButton=doc.createElement('button'),dialog=doc.createElement('dialog');
  reviewButton.type='button';reviewButton.className='btn ghost';reviewButton.textContent='Revisar conflito de sincronização';reviewButton.hidden=true;
  manual.insertAdjacentElement('afterend',reviewButton);
  dialog.style.cssText='width:min(90vw,440px);max-height:85vh;padding:20px;border-radius:16px;overflow:auto';
  dialog.setAttribute('aria-label','Revisar conflito de sincronização');doc.body.append(dialog);
  const ready=options=>doc.visibilityState==='visible'&&doc.defaultView.navigator.onLine&&!app.inert&&!dialog.open&&canRefresh(options);
  const showAvailable=()=>{reviewButton.hidden=!buildDriveReview(runtime.get());};
  let lastRevision=adapter.revision();
  const report=r=>{
    if(adapter.revision()!==lastRevision){lastRevision=adapter.revision();refresh()}
    stamp();showAvailable();
    status.textContent=r.status==='synced'?(r.uploaded===false?'Revisado: nenhum envio necessário.':'Envio confirmado ao Drive de teste.'):r.status==='quarantined'?'Conflito em quarentena. Revise os registros ou exporte na Central de segurança.':'Sincronização pausada: '+(r.message||r.status);
    if(r.status!=='synced'){toggle.checked=false;controller.auto.stop()}
  };
  const controller=createActualSync({runtime,adapter,connection,ready,report,setBusy:value=>{app.inert=value;manual.disabled=value;reviewButton.disabled=value;$('actual-oauth-disconnect').disabled=value;status.textContent=value?'Sincronizando…':status.textContent}});
  $('actual-sync-controls').hidden=false;stamp();showAvailable();
  manual.onclick=()=>controller.manual().catch(e=>{status.textContent=e.message;});
  reviewButton.onclick=()=>{
    if(!ready({manual:true})||adapter.busy()){status.textContent='Feche revisões e rascunhos antes de revisar o conflito.';return;}
    const plan=buildDriveReview(runtime.get());if(!plan)return;
    dialog.replaceChildren();const el=(tag,value)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;return node;};
    dialog.append(el('h2','Revisar conflito'),el('p','Escolha a versão de cada registro. A versão não escolhida permanece no histórico de quarentena. Nenhuma escolha é automática.'));
    const selections=[];
    for(const row of plan.rows){
      const section=el('section'),title=el('h3',row.path.slice(7)),details=el('details');
      details.append(el('summary','Comparar versões'),el('pre','Local:\n'+JSON.stringify(row.local,null,2)+'\n\nDrive:\n'+JSON.stringify(row.remote,null,2)));
      const select=el('select');select.className='input';select.setAttribute('aria-label','Escolha para '+row.path.slice(7));
      for(const [value,label] of [['','Selecione a versão'],['local','Manter local'],['remote','Usar versão do Drive']]){const option=el('option',label);option.value=value;select.append(option);}
      section.append(title,details,select);dialog.append(section);selections.push([row.key,select]);
    }
    dialog.querySelectorAll('pre').forEach(pre=>{pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';});
    const cancel=el('button','Cancelar'),confirm=el('button','Confirmar e sincronizar');
    cancel.type=confirm.type='button';cancel.className='btn ghost';confirm.className='btn primary';confirm.disabled=true;
    const update=()=>{confirm.disabled=selections.some(([,select])=>!select.value);};
    selections.forEach(([,select])=>select.onchange=update);cancel.onclick=()=>dialog.close();
    confirm.onclick=()=>{
      if(confirm.disabled)return;
      const choices=Object.fromEntries(selections.map(([key,select])=>[key,select.value]));
      dialog.close();if(runtime.get().revision!==plan.revision){status.textContent='Revisão alterada; reabra o conflito.';return;}
      void controller.manual({choices,reviewDigests:plan.digests,reviewRevision:plan.revision}).catch(e=>{status.textContent=e.message;});
    };
    dialog.append(cancel,confirm);dialog.showModal();
  };
  toggle.onchange=()=>{
    if(toggle.checked){
      if(!connection.valid()){toggle.checked=false;status.textContent='Autorização expirada; reconecte.';return}
      controller.auto.resumeAfterReview();controller.auto.start();status.textContent='Automática a cada minuto, em primeiro plano, sem rascunhos abertos.';
    }else{controller.auto.stop();status.textContent='Automática desativada.'}
  };
  doc.defaultView.addEventListener('offline',()=>{status.textContent='Sem rede; sincronização aguardando conexão.'});
  doc.defaultView.addEventListener('online',()=>{status.textContent='Rede disponível; sincronize manualmente ou aguarde o próximo ciclo.';if(toggle.checked&&connection.valid())void controller.auto.tick()});
  doc.defaultView.addEventListener('pagehide',()=>{controller.auto.stop();toggle.checked=false});
  return controller;
}
