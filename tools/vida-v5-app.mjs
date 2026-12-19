import {LEGACY_COLLECTIONS} from '../www/js/schema-v5.mjs';
import {createV5LabRuntime,webLockProvider,LAB_PREFIX} from '../www/js/vida-v5-runtime.mjs';
import {createV5FormController} from '../www/js/vida-v5-forms.mjs';

// Only the actual UI's synthetic namespace is accessible through this adapter.
export function isolatedStorage(storage){
  const key=k=>{
    if(typeof k!=='string'||!k.startsWith(LAB_PREFIX+'actual-ui.'))throw Error('Chave fora da homologação');
    return k;
  };
  return {getItem:k=>storage.getItem(key(k)),setItem:(k,v)=>storage.setItem(key(k),v),removeItem:k=>storage.removeItem(key(k))};
}
export function createUIAdapter(forms,initial,review,onState=()=>{},onFinish=()=>{}){
  let revision=initial.revision,busy=false;
  async function execute(makeProposal,details){
    if(busy)throw Error('Outra revisão está em andamento');
    busy=true;
    try{
      const proposal=makeProposal();
      if(await review(proposal,details)!==true)return null;
      const result=await forms.confirm(proposal,true);
      revision=result.state.revision;
      onState(result.state);
      return result;
    }finally{busy=false;onFinish()}
  }
  return {
    commit:commands=>execute(()=>forms.preview(revision,commands),commands),
    undo:receipt=>execute(()=>forms.previewUndo(receipt),null)
  };
}

async function boot(){
  if(!ISOLATED_V5_APP)throw Error('Acesso restrito à homologação local');
  const status=document.getElementById('actual-ui-status');
  const dialog=document.getElementById('actual-ui-review');
  const runtime=createV5LabRuntime({storage:isolatedStorage(localStorage),device:'actual-ui',exclusive:webLockProvider(navigator.locks)});
  const seed=defaultDB('Homologação');
  seed.settings.onboarded=true;
  seed.settings.haptics=false;
  seed.meta.sync={device:'actual-ui',clock:0,tombstones:Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,{}]))};
  // A single fictitious account; no card migration or copy of production.
  seed.accounts=[{id:'demo-bank',name:'Banco fictício',type:'checking',initial:0}];
  let initial=await runtime.initialize(JSON.stringify(seed));
  if(initial.db.version===4)initial=await runtime.migrate(initial.revision,true);
  const update=s=>{status.textContent='V5 fictício · revisão '+s.revision+' · '+s.backupCount+' backup(s)'};
  const review=(proposal,commands)=>new Promise(resolve=>{
    const list=dialog.querySelector('ul');
    list.replaceChildren();
    const actions={create:'Criar',edit:'Editar',delete:'Excluir'};
    for(const item of proposal.changes){
      const li=document.createElement('li');
      const record=commands?.find(c=>c.id===item.id&&c.collection===item.collection)?.record;
      li.textContent=actions[item.action]+' '+(item.collection==='tasks'?'tarefa':'evento')+' — '+(record?.title||item.id);
      if(record){
        const fields=[record.due||record.date,record.time||record.start,record.end,record.priority,record.location,record.notes,typeof record.done==='boolean'?(record.done?'Concluída':'Aberta'):''].filter(Boolean);
        if(fields.length){const detail=document.createElement('div');detail.textContent=fields.join(' · ');li.append(detail);}
      }
      list.append(li);
    }
    dialog.querySelector('p').textContent='Revisão '+proposal.revision+' — '+(commands?'confirme a alteração.':'confirme o desfazer da revisão.');
    const yes=dialog.querySelector('[data-lab-approve]'),no=dialog.querySelector('[data-lab-cancel]');
    yes.disabled=false;no.disabled=false;
    const finish=approved=>{yes.onclick=null;no.onclick=null;yes.disabled=true;no.disabled=true;dialog.oncancel=e=>e.preventDefault();resolve(approved)};
    yes.onclick=()=>finish(true);no.onclick=()=>finish(false);
    dialog.oncancel=e=>{e.preventDefault();finish(false)};
    dialog.showModal();
  });
  bindOperationalLab(createUIAdapter(createV5FormController(runtime),initial,review,update,()=>{if(dialog.open)dialog.close()}),initial);
  update(initial);
  applyTheme();
  document.getElementById('tabbar').addEventListener('click',e=>{
    const button=e.target.closest('[data-tab]');if(button)switchTab(button.dataset.tab);
  });
  document.getElementById('fab').addEventListener('click',()=>{
    if(state.tab==='agenda')openEventSheet({date:state.agDay});else openTaskSheet();
  });
  document.getElementById('app').inert=false;
  switchTab('tasks');
}
if(typeof document!=='undefined')boot().catch(e=>{
  document.getElementById('actual-ui-status').textContent='Bloqueado: '+e.message;
});
