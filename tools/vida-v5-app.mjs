import {createDraftJournal,mountDraftJournal,mountPWA} from './vida-v5-offline.mjs';
import {mountActualSync,prepareActualOAuth} from './vida-v5-actual-sync.mjs';
import {mountRC3Panel} from './vida-v5-rc3-panel.mjs';
import {mountRC2Panel} from './vida-v5-rc2-panel.mjs';
import {mountSecurityPanel} from './vida-v5-security.mjs';
import {V5_SNAPSHOT_LIMIT,V5_SNAPSHOT_WARNING} from '../www/js/drive-v5.mjs';
import {mountCardsLab} from './cards-lab.mjs';
import {mountInvoicesLab} from './invoices-lab.mjs';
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
export function createUIAdapter(forms,initial,review,onState=()=>{},onFinish=()=>{},specialConfirm=null,backupConfirm=null){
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
    undo:receipt=>execute(()=>forms.previewUndo(receipt),null),
    revision:()=>revision,
    busy:()=>busy,
    synchronize:async (operation,readState)=>{
      if(busy)throw Error('Outra revisão está em andamento');
      busy=true;
      try{return await operation()}
      finally{try{const state=readState();if(state.revision!==revision){revision=state.revision;onState(state)}}finally{busy=false}}
    },
    backup:async expectedRevision=>{
      if(busy)throw Error('Outra revisão está em andamento');
      if(!backupConfirm||expectedRevision!==revision)throw Error('Revisão de backup desatualizada');
      busy=true;
      try{const state=await backupConfirm(revision);revision=state.revision;onState(state);return state;}
      finally{busy=false;onFinish();}
    },
    special:async(kind,preview,expectedRevision)=>{
      if(busy)throw Error('Outra revisão está em andamento');
      if(!specialConfirm||!['card','invoice','assistant'].includes(kind)||expectedRevision!==revision)throw Error('Prévia especial desatualizada ou indisponível');
      busy=true;
      try{
        const state=await specialConfirm({kind,revision,preview},true);
        revision=state.revision;onState(state);return state;
      }finally{busy=false;onFinish()}
    }
  };
}

// Only a refresh of the active view can discard an inline edit. Navigation
// controls and saved values are not drafts; hidden views are not refreshed.
export function canRefreshActualUI(doc,tab,{manual=false}={}){
  if(doc.getElementById('actual-ui-review')?.open||doc.getElementById('sheet-root')?.firstChild)return false;
  const view=doc.getElementById('view-'+tab);
  if(!view)return false;
  if(view.querySelector('[data-sync-draft="true"]'))return false;
  if([...view.querySelectorAll('#quick-task-input,#chat-input')].some(el=>el.value!==''))return false;
  if([...view.querySelectorAll('[data-close-account]')].some(el=>el.value!==el.defaultValue))return false;
  // An explicit manual request may refresh clean controls even on Safari,
  // where clicking a button does not necessarily move focus.
  if(manual)return true;
  // The timer must not remove a focused editor/keyboard even when empty.
  const active=doc.activeElement;
  return !(view.contains(active)&&active.matches('input:not([type=search]),textarea,select,[contenteditable=true]'));
}

async function boot(){
  if(!ISOLATED_V5_APP)throw Error('Acesso restrito à homologação local');
  const status=document.getElementById('actual-ui-status');
  const dialog=document.getElementById('actual-ui-review');
  const oauth=document.body.dataset.actualOauth==='true';
  let connection=oauth?await prepareActualOAuth(document,localStorage):null;
  const storage=connection?.storage||isolatedStorage(localStorage),device=connection?.device||'actual-ui';
  const runtime=createV5LabRuntime({storage,device,exclusive:webLockProvider(navigator.locks)});
  const layoutKey=LAB_PREFIX+device+'.home-layout';
  const seed=defaultDB('Homologação');
  if(oauth)seed.meta.createdAt=0; // identical V4 ancestry across all new test devices
  seed.settings.onboarded=true;
  seed.settings.haptics=false;
  seed.meta.sync={device:'actual-ui',clock:0,tombstones:Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,{}]))};
  // Fictitious bank account; additional non-credit accounts use the reviewed real form.
  seed.accounts=[{id:'demo-bank',name:'Banco fictício',type:'checking',initial:0,color:'#007aff'}];
  let initial=connection&&!connection.transport?runtime.get():await runtime.initialize(JSON.stringify(seed));
  if(connection&&!connection.transport&&(initial.db.version!==5||initial.db.meta.sync.device!==device))throw Error("Base offline não corresponde ao aparelho verificado");
  if(initial.db.version===4)initial=await runtime.migrate(initial.revision,true);
  const journal=createDraftJournal(storage,LAB_PREFIX+device+'.drafts-v1');
  const update=s=>{db=s.db;applyTheme();status.textContent='V5 fictício · revisão '+s.revision+' · '+s.backupCount+' backup(s)'};
  const review=(proposal,commands)=>new Promise(resolve=>{
    const list=dialog.querySelector('ul');
    list.replaceChildren();
    const actions={create:'Criar',edit:'Editar',delete:'Excluir'};
    const labels={tasks:'tarefa',events:'evento',transactions:'lançamento',accounts:'conta',categories:'categoria/orçamento',goals:'meta',rules:'recorrência',transactionTemplates:'modelo',accountClosings:'fechamento',bills:'conta avulsa',settings:'configuração',chat:'mensagem'};
    const amountFields=new Set(['amount','initial','budget','target','saved','balance']);
    const typeLabels={expense:'Despesa',income:'Receita',transfer:'Transferência',checking:'Conta corrente',savings:'Poupança',cash:'Dinheiro',invest:'Investimentos'};
    const fieldLabels={text:'Mensagem',role:'Autor',title:'Título',name:'Nome',note:'Descrição',description:'Descrição',type:'Tipo',date:'Data',due:'Prazo',time:'Hora',start:'Início',end:'Fim',location:'Local',notes:'Notas',priority:'Prioridade',done:'Concluída',active:'Ativa',accountId:'Conta',toAccountId:'Destino',categoryId:'Categoria',amount:'Valor',initial:'Saldo inicial',budget:'Limite',target:'Objetivo',saved:'Guardado',balance:'Saldo informado',deadline:'Prazo',day:'Dia',installment:'Parcela',color:'Cor',icon:'Ícone',reminder:'Lembrete',ruleId:'Recorrência vinculada',theme:'Tema',notifications:'Lembretes',haptics:'Vibração'};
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
  const adapter=createUIAdapter(createV5FormController(runtime),initial,review,update,()=>{if(dialog.open)dialog.close()},(p,approved)=>runtime.confirm(p,approved),revision=>runtime.backup(revision));
  bindOperationalLab(adapter,initial);
  globalThis.VidaV5Panels={
    canNavigate:()=>!adapter.busy()&&canRefreshActualUI(document,state.tab,{manual:true}),
    readLayout:()=>storage.getItem(layoutKey),
    writeLayout:raw=>{storage.setItem(layoutKey,raw);if(storage.getItem(layoutKey)!==raw)throw Error('Preferências não persistidas');},
    readIndicators:()=>storage.getItem(LAB_PREFIX+device+'.home-indicators'),
    writeIndicators:raw=>{const key=LAB_PREFIX+device+'.home-indicators';storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('Indicadores não persistidos');},
    syncLabel:()=>{const last=runtime.get().lastSync;return last?'Último envio confirmado: '+new Date(last).toLocaleString('pt-BR'):'Nenhum envio confirmado neste aparelho';},
    sync:()=>{if(connection?.transport)document.getElementById('actual-sync-now').click();else toast('Conecte o Drive no ambiente HTTPS de homologação');},
    security:()=>openSecurity(),
    mount(body,tab){
    const cards=tab==='cartoes',key=cards?'cards':'invoices',kind=cards?'card':'invoice';
    body.replaceChildren(document.getElementById('tpl-'+key).content.cloneNode(true));
    const root=body.querySelector('#'+key+'-lab');
    let revision=adapter.revision();
    const onCommit=async preview=>{
      const app=document.getElementById('app');
      app.inert=true;
      try{
        const next=await adapter.special(kind,preview,revision);
        revision=next.revision;return next.db;
      }finally{app.inert=false;}
    };
    const panel=cards?mountCardsLab(root,{initial:db,asOf:todayISO(),uid:()=>crypto.randomUUID(),onCommit}):
      mountInvoicesLab(root,{initial:db,referenceDate:todayISO(),onCommit});
    const discard=document.createElement('button');
    discard.type='button';discard.className='btn ghost';discard.textContent='Descartar rascunho do painel';
    discard.hidden=true;root.append(discard);
    const markDraft=()=>{const dirty=panel.hasDraft();root.dataset.syncDraft=String(dirty);discard.hidden=!dirty;};
    root.addEventListener('input',markDraft);root.addEventListener('change',markDraft);
    root.addEventListener('click',markDraft);
    root.addEventListener('submit',markDraft);
    root.addEventListener('vida-draft-state',markDraft);
    discard.onclick=()=>{if(!adapter.busy())refresh();};
    markDraft();
  }};
  globalThis.VidaV5Panels.associate=()=>{
    const transfers=db.transactions.filter(t=>t.type==='transfer'&&db.cardProfiles.some(p=>p.accountId===t.toAccountId));
    const invoices=db.cardInvoices;
    if(!transfers.length||!invoices.length){toast('Registre uma transferência e gere a fatura antes de associar');return;}
    const revision=adapter.revision();
    openSheet(`${sheetHead('Associar pagamento à fatura')}
      <p class="hint">Selecione uma transferência já registrada, a fatura e o valor. Nenhum pagamento ou lançamento novo será feito.</p>
      <div class="form-row"><label for="as-link-tx">Transferência</label><select class="input" id="as-link-tx">${transfers.map(t=>`<option value="${esc(t.id)}">${esc(t.note||'Transferência')} · ${esc(fmtMoney(t.amount))} · ${esc(t.date)}</option>`).join('')}</select></div>
      <div class="form-row"><label for="as-link-invoice">Fatura</label><select class="input" id="as-link-invoice">${invoices.map(f=>`<option value="${esc(f.id)}">${esc(getAccount(db.cardProfiles.find(p=>p.id===f.cardId)?.accountId)?.name||f.cardId)} · ${esc(f.competence)}</option>`).join('')}</select></div>
      <div class="form-row"><label for="as-link-amount">Valor a alocar (R$)</label><input class="input" id="as-link-amount" inputmode="decimal"></div>
      <p id="as-link-summary" role="status"></p>
      <div class="form-actions"><button class="btn ghost" type="button" id="as-link-preview">Revisar</button><button class="btn primary" type="button" id="as-link-confirm" disabled>Confirmar vínculo</button></div>`,{onMount(sh){
      const local=id=>sh.querySelector('#as-link-'+id),confirm=local('confirm');
      let proposal=null,busy=false;
      const discard=()=>{proposal=null;confirm.disabled=true;local('summary').textContent='';};
      sh.addEventListener('input',discard);sh.addEventListener('change',discard);
      local('preview').onclick=()=>{
        discard();
        try{
          if(adapter.revision()!==revision)throw Error('Base alterada; reabra a associação');
          const p=runtime.preview('assistant',{transactionId:local('tx').value,invoiceId:local('invoice').value,amount:parseMoneyField(local('amount').value)},todayISO());
          if(p.revision!==revision)throw Error('Base alterada; reabra a associação');
          proposal=p;
          local('summary').textContent='Total '+fmtMoney(p.preview.summary.total)+' · Pago '+fmtMoney(p.preview.summary.paid)+' · Restante '+fmtMoney(p.preview.summary.remaining)+' · Nenhuma transferência nova.';
          confirm.disabled=false;
        }catch(e){local('summary').textContent=e.message;}
      };
      confirm.onclick=async()=>{
        if(!proposal||busy)return;
        busy=true;const p=proposal;proposal=null;
        const controls=[...sh.querySelectorAll('button,input,select')];controls.forEach(b=>b.disabled=true);
        document.getElementById('app').inert=true;
        try{await adapter.special('assistant',p.preview,revision);closeSheet(true);refresh();toast('Pagamento associado à fatura');}
        catch(e){local('summary').textContent=e.message;}
        finally{document.getElementById('app').inert=false;busy=false;controls.forEach(b=>b.disabled=false);confirm.disabled=true;}
      };
    }});
  };
  const openSecurity=()=>openSheet(`${sheetHead('Central de segurança')}
    <div id="actual-security">
      <p class="hint">Somente arquivos fictícios. Nenhuma migração, exclusão de snapshots ou substituição integral da base.</p>
      <section class="card"><h3>Compatibilidade V4/V5</h3><p>V4: operação legada preservada. V5: somente homologação fictícia; escrita V4 bloqueada. Migração produtiva desativada.</p><p>Seleção do schema: V4 fictício: ${inspectSchemaMode({version:4})==='legacy'?'compatível':'bloqueado'}; V5: ${inspectSchemaMode({version:5})==='v5-protected'?'protegido':'incompatível'}. Formatos desconhecidos são bloqueados.</p></section>
      <section class="card" id="sec-rc3"></section>
      <section class="card" id="sec-rc2"></section>
      <p id="sec-message" role="status" aria-live="polite"></p>
      <section class="card"><h3>Backups e retenção</h3><p id="sec-retention">Verificando…</p>
        <div class="form-actions"><button class="btn ghost" id="sec-refresh" type="button">Verificar</button><button class="btn primary" id="sec-backup" type="button">Criar backup</button></div>
        <button class="btn ghost block" id="sec-current" type="button">Exportar V5 atual</button>
        <button class="btn ghost block" id="sec-archive" type="button">Exportar snapshots referenciados verificados</button>
        <button class="btn ghost block" id="sec-rollback" type="button">Exportar V4 original (sem downgrade)</button>
        <details><summary>Integridade dos snapshots</summary><ul id="sec-snapshots"></ul></details>
        <button class="btn ghost block" id="sec-drive-retention" type="button" ${connection?.transport?'':'disabled'}>Consultar retenção do Drive</button><p id="sec-drive-result" role="status"></p><button class="btn ghost block" id="sec-drive-checkpoint" type="button" ${connection?.transport?'':'disabled'}>Exportar checkpoint verificado do Drive</button><p class="hint">Política remota: alerta em ${V5_SNAPSHOT_WARNING} snapshots, novos envios bloqueados em ${V5_SNAPSHOT_LIMIT}; histórico preservado integralmente; checkpoint não autoriza exclusões.</p>
      </section>
      <section class="card"><h3>Ensaio de migração e recuperação</h3>
        <p class="hint">Verificação offline, sem substituir a base. Use somente dados fictícios.</p>
        <label class="field-label" for="sec-audit-file">Arquivo V4, arquivo de recuperação ou checkpoint Drive (até 32 MiB)</label><input class="input" id="sec-audit-file" type="file" accept=".json,application/json">
        <button class="btn primary block" id="sec-audit" type="button">Verificar arquivo</button>
        <p id="sec-audit-result" role="status"></p>
        <button class="btn ghost block" id="sec-recovered-v5" type="button" hidden>Exportar V5 recuperado do ensaio</button>
        <button class="btn ghost block" id="sec-recovered-v4" type="button" hidden>Exportar V4 original do ensaio</button>
      </section>
      <section class="card"><h3>Importação e recuperação seletiva</h3>
        <label class="field-label" for="sec-file">Arquivo JSON V4 ou V5 fictício (até 5 MiB)</label><input class="input" id="sec-file" type="file" accept=".json,application/json">
        <button class="btn primary block" id="sec-inspect-file" type="button">Inspecionar arquivo</button>
        <label class="field-label" for="sec-backup-list">Backup local</label><select class="input" id="sec-backup-list"></select>
        <div class="form-actions"><button class="btn ghost" id="sec-export-backup" type="button">Exportar</button><button class="btn primary" id="sec-inspect-backup" type="button">Inspecionar backup</button></div>
        <label class="field-label" for="sec-quarantine-list">Quarentena (sem remoção)</label><select class="input" id="sec-quarantine-list"></select>
        <div class="form-actions"><button class="btn ghost" id="sec-export-quarantine" type="button">Exportar</button><button class="btn ghost" id="sec-inspect-quarantine" type="button">Inspecionar</button></div>
        <button class="btn ghost block" type="button" id="sec-preview-legacy">Revisar snapshot V4 em quarentena</button>
        <div id="sec-legacy-review" hidden><p id="sec-legacy-summary"></p><div id="sec-legacy-rows"></div><button class="btn primary block" type="button" id="sec-ack-legacy" disabled>Confirmar revisão V4 (sem downgrade)</button></div>
      </section>
      <section class="card" id="sec-selection" hidden><h3>Selecionar registros</h3><p id="sec-summary"></p>
        <label class="field-label" for="sec-filter">Coleção</label><select class="input" id="sec-filter"></select>
        <div class="form-actions"><button class="btn ghost" id="sec-previous" type="button">Anterior</button><button class="btn ghost" id="sec-next" type="button">Próxima</button></div><p id="sec-page" aria-live="polite"></p>
        <div id="sec-rows"></div><button class="btn primary block" id="sec-apply" type="button" disabled>Revisar seleção</button>
      </section>
    </div>`,{onMount(sh){
      const retention=sh.querySelector('#sec-drive-retention');
      retention.onclick=async()=>{
        if(!connection?.transport||retention.disabled)return;
        retention.disabled=true;
        const result=sh.querySelector('#sec-drive-result');
        try{const r=await connection.transport.retention();result.textContent=r.count+' / '+r.limit+' snapshots · '+(r.blocked?'Envios bloqueados':r.warning?'Atenção ao limite':'Retenção integral')+' · nenhuma exclusão';}
        catch(e){result.textContent=e.message}finally{retention.disabled=false}
      };
      const download=(name,text)=>{
        const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');
        a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      };
      const checkpoint=sh.querySelector('#sec-drive-checkpoint');
      checkpoint.onclick=async()=>{
        if(!connection?.transport||checkpoint.disabled||retention.disabled)return;
        checkpoint.disabled=true;retention.disabled=true;const result=sh.querySelector('#sec-drive-result');
        try{result.textContent='Verificando histórico em duas leituras…';const raw=await connection.transport.exportCheckpoint();if(sh.isConnected){download('vida-ficticio-drive-checkpoint.json',raw);result.textContent='Checkpoint verificado. Guarde a cópia e valide-a pela Central. Nenhum arquivo removido.';}}
        catch(e){result.textContent=e.message}finally{checkpoint.disabled=false;retention.disabled=false}
      };
      mountRC3Panel(sh.querySelector('#sec-rc3'),{runtime,journal,download,environment:()=>({secure:isSecureContext,locks:!!navigator.locks?.request,crypto:!!globalThis.crypto?.subtle,workerControlled:!!navigator.serviceWorker?.controller})});
      mountRC2Panel(sh.querySelector('#sec-rc2'),{storage:localStorage,exclusive:webLockProvider(navigator.locks),download});
      mountSecurityPanel(sh.querySelector('#actual-security'),{runtime,adapter,onCommitted:refresh,download});
    }});
  document.getElementById('actual-ui-security').addEventListener('click',()=>{if(globalThis.VidaV5Panels.canNavigate())openSecurity();else toast('Salve ou descarte o rascunho primeiro');});
  update(initial);
  applyTheme();
  document.getElementById('tabbar').addEventListener('click',e=>{
    const button=e.target.closest('[data-tab]');if(button)switchTab(button.dataset.tab);
  });
  document.getElementById('fab').addEventListener('click',()=>{if(globalThis.VidaV5Panels.canNavigate())openAddSheet();else toast('Salve ou descarte o rascunho primeiro');});
  document.getElementById('app').inert=false;
  switchTab('home');
  const shown=new Set();
  const remind=()=>{
    if(document.visibilityState!=='visible'||adapter.busy()||!db.settings.notifications)return;
    for(const ev of db.events){
      const at=eventReminderDate(ev),start=eventStartDate(ev),key=JSON.stringify([ev.id,ev.date,ev.start,ev.reminder]);
      if(ev.notified||!at||!start||!Number.isFinite(at.getTime())||!Number.isFinite(start.getTime())||at.getTime()>Date.now()||start.getTime()+3600000<=Date.now()||shown.has(key))continue;
      shown.add(key);toast('Lembrete: '+ev.title+(ev.start?' às '+ev.start:''),{duration:6000});
    }
  };
  remind();const reminderTimer=setInterval(remind,30000);
  document.addEventListener('visibilitychange',remind);
  window.addEventListener('pagehide',()=>{clearInterval(reminderTimer);document.removeEventListener('visibilitychange',remind)},{once:true});
  const attach=live=>{
    connection=live;
    mountActualSync(document,{runtime,adapter,connection,canRefresh:options=>canRefreshActualUI(document,state.tab,options),refresh});
    document.getElementById('actual-oauth-disconnect').onclick=()=>{
      if(!globalThis.VidaV5Panels.canNavigate()){toast('Salve ou descarte os rascunhos primeiro');return;}
      location.reload();
    };
  };
  if(connection?.transport)attach(connection);
  else if(connection?.whenConnected)connection.whenConnected.then(attach).catch(e=>toast(e.message));
  const draftStatus=document.createElement('p');draftStatus.setAttribute('role','status');draftStatus.className='hint';status.insertAdjacentElement('afterend',draftStatus);
  const draftsButton=document.createElement('button');draftsButton.type='button';draftsButton.className='btn small ghost';draftsButton.textContent='Rascunhos salvos';draftStatus.insertAdjacentElement('afterend',draftsButton);
  draftsButton.onclick=()=>{
    if(!globalThis.VidaV5Panels.canNavigate()){toast('Salve ou descarte o rascunho primeiro');return;}
    try{
      const rows=journal.list();
      openSheet(`${sheetHead('Rascunhos locais')}<p class="hint">Cópias de campos para recuperação manual. Nenhuma alteração será aplicada à base. Descarte os que já foram concluídos.</p><div id="saved-drafts"></div>`,{onMount(sh){
        const root=sh.querySelector('#saved-drafts');
        if(!rows.length)root.textContent='Nenhum rascunho local.';
        for(const row of rows.slice().reverse()){
          const section=document.createElement('section'),title=document.createElement('h3'),pre=document.createElement('pre'),remove=document.createElement('button');
          title.textContent=row.context+' · revisão '+row.revision+' · '+new Date(row.at).toLocaleString('pt-BR');
          pre.textContent=row.fields.map(f=>f.field+': '+String(f.value)).join('\n');pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';
          remove.type='button';remove.className='btn ghost';remove.textContent='Descartar cópia';remove.onclick=()=>{try{journal.discard(row.id);section.remove()}catch(e){toast(e.message)}};
          section.append(title,pre,remove);root.append(section);
        }
      }});
    }catch(e){toast(e.message)}
  };
  mountDraftJournal(document,{journal,revision:adapter.revision,tab:()=>state.tab,report:message=>{draftStatus.textContent=message}});
  const pwaStatus=document.getElementById('actual-pwa-status');
  if(pwaStatus)mountPWA(document,{canUpdate:()=>globalThis.VidaV5Panels.canNavigate(),report:message=>{pwaStatus.textContent=message}});

}
if(typeof document!=='undefined')boot().catch(e=>{
  document.getElementById('actual-ui-status').textContent='Bloqueado: '+e.message;
});
