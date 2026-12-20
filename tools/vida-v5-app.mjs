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
  // Fictitious bank account; additional non-credit accounts use the reviewed real form.
  seed.accounts=[{id:'demo-bank',name:'Banco fictício',type:'checking',initial:0,color:'#007aff'}];
  let initial=await runtime.initialize(JSON.stringify(seed));
  if(initial.db.version===4)initial=await runtime.migrate(initial.revision,true);
  const update=s=>{status.textContent='V5 fictício · revisão '+s.revision+' · '+s.backupCount+' backup(s)'};
  const review=(proposal,commands)=>new Promise(resolve=>{
    const list=dialog.querySelector('ul');
    list.replaceChildren();
    const actions={create:'Criar',edit:'Editar',delete:'Excluir'};
    const labels={tasks:'tarefa',events:'evento',transactions:'lançamento',accounts:'conta',categories:'categoria/orçamento',goals:'meta',rules:'recorrência',transactionTemplates:'modelo',accountClosings:'fechamento',settings:'configuração'};
    const amountFields=new Set(['amount','initial','budget','target','saved','balance']);
    const typeLabels={expense:'Despesa',income:'Receita',transfer:'Transferência',checking:'Conta corrente',savings:'Poupança',cash:'Dinheiro',invest:'Investimentos'};
    const fieldLabels={title:'Título',name:'Nome',note:'Descrição',description:'Descrição',type:'Tipo',date:'Data',due:'Prazo',time:'Hora',start:'Início',end:'Fim',location:'Local',notes:'Notas',priority:'Prioridade',done:'Concluída',active:'Ativa',accountId:'Conta',toAccountId:'Destino',categoryId:'Categoria',amount:'Valor',initial:'Saldo inicial',budget:'Limite',target:'Objetivo',saved:'Guardado',balance:'Saldo informado',deadline:'Prazo',day:'Dia',installment:'Parcela',color:'Cor',icon:'Ícone',reminder:'Lembrete',ruleId:'Recorrência vinculada'};
    const display=(key,value)=>{
      if(value==null||value==='')return '—';
      if(amountFields.has(key))return fmtMoney(value);
      if(key==='accountId'||key==='toAccountId')return getAccount(value)?.name||value;
      if(key==='categoryId')return getCategory(value)?.name||value;
      if(key==='installment')return value.index+'/'+value.total;
      if(key==='type')return typeLabels[value]||value;
      if(typeof value==='boolean')return value?'Sim':'Não';
      return String(value);
    };
    for(const item of proposal.changes){
      const li=document.createElement('li'),before=item.before||{},after=item.after||{};
      const record=item.after||item.before||{};
      li.textContent=actions[item.action]+' '+(labels[item.collection]||item.collection)+' — '+(record.title||record.name||record.note||record.description||item.id);
      for(const key of Object.keys(fieldLabels)){
        if(!(key in before)&&!(key in after))continue;
        if(item.action==='edit'&&JSON.stringify(before[key])===JSON.stringify(after[key]))continue;
        const detail=document.createElement('div');
        detail.textContent=fieldLabels[key]+': '+(item.action==='edit'?display(key,before[key])+' → '+display(key,after[key]):display(key,record[key]));
        li.append(detail);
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
    if(state.tab==='agenda')openEventSheet({date:state.agDay});else if(state.tab==='finance')openTransactionSheet({type:'expense',date:state.finMonth===currentMonth()?todayISO():state.finMonth+'-01'});else openTaskSheet();
  });
  document.getElementById('app').inert=false;
  switchTab('tasks');
}
if(typeof document!=='undefined')boot().catch(e=>{
  document.getElementById('actual-ui-status').textContent='Bloqueado: '+e.message;
});
