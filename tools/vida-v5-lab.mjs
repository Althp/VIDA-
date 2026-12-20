import '../www/js/transaction-form-plan.js';
import {mountOperationalLab} from './operational-lab.mjs';
import {syntheticInvoices,mountInvoicesLab} from './invoices-lab.mjs';
import {mountCardsLab} from './cards-lab.mjs';
import {CARD_COLLECTIONS,readSchema,previewLegacyChanges} from '../www/js/schema-v5.mjs';
import {parseCardMoney} from '../www/js/cards-v5.mjs';
import {createV5LabRuntime,webLockProvider} from '../www/js/vida-v5-runtime.mjs';
import {createV5FormController} from '../www/js/vida-v5-forms.mjs';
import {createV5AutoSync} from '../www/js/vida-v5-auto.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {requestLabToken,createHomologationDrive} from './vida-v5-oauth.mjs';
import {createLabTransport} from './vida-v5-transport.mjs';
export function syntheticV4(){
  const db=syntheticInvoices();db.version=4;
  for(const k of CARD_COLLECTIONS){delete db[k];delete db.meta.sync.tombstones[k];}
  return db;
}
export async function mountIntegratedLab(doc,{storage,exclusive,cryptoProvider=globalThis.crypto,now=()=>new Date().toISOString(),driveTransport=null,driveFactory=null,driveEligible=()=>false}={}){
  const $=id=>doc.getElementById(id),stage=$('stage'),asOf='2026-12-18';
  let runtime,routes,forms,auto,device='a',tab='cards',busy=false,undo=null,transport=createLabTransport(storage),legacyTransport=null;
  const raw=JSON.stringify(syntheticV4()),status=s=>{$('lab-status').textContent=s};
  const el=(tag,txt)=>{const n=doc.createElement(tag);n.textContent=txt;return n};
  const button=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=()=>run(fn);return b};
  const option=(id,label)=>{const o=el('option',label);o.value=id;return o};
  const local=id=>stage.querySelector('#'+id);
  async function run(fn){
    if(busy||auto?.state().busy)return;busy=true;$('device').disabled=true;$('start').disabled=true;$('sync').disabled=true;
    try{await fn()}catch(e){status(e.message)}finally{busy=false;$('device').disabled=false;controls()}
  }
  function controls(){const s=runtime.get();$('start').disabled=busy||s.db.version===5;$('sync').disabled=busy||s.db.version!==5;
    for(const k of ['cards','invoices','ledger','operational','assistant','security']){$('nav-'+k).disabled=busy||s.db.version!==5;$('nav-'+k).setAttribute('aria-pressed',String(tab===k))}}
  async function openDevice(){
    auto?.stop();$('auto-sync').checked=false;undo=null;if(driveFactory)driveTransport=driveFactory(device);runtime=createV5LabRuntime({storage,device,exclusive,cryptoProvider,now});routes=createV5OperationalRoutes(runtime,driveTransport);forms=createV5FormController(runtime);
    auto=createV5AutoSync({routes,eligible:()=>Boolean(driveTransport)&&driveEligible()===true&&!busy&&tab==='security'&&!doc.getElementById('import-file')?.files?.length&&doc.visibilityState==='visible'&&doc.defaultView.navigator.onLine&&runtime.get().db.version===5,
      report:r=>{render();status(r.status==='synced'?'Sincronização automática confirmada no ambiente de teste.':'Sincronização automática pausada: '+(r.message||r.status))}});
    await runtime.initialize(raw);render();
  }
  async function sync(options={}){
    const result=driveTransport?await routes.sync(options):await runtime.sync(legacyTransport||transport,options);
    render();status(result.status==='synced'?(driveTransport?'Envio V5 confirmado no transporte injetado.':'Sincronização simulada confirmada.'):
      result.status==='known-v4'?'V4 reconhecido; nenhum envio.':'Quarentena: sincronização interrompida.');
  }
  function download(name,text){
    const blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a','');a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function render(){
    const s=runtime.get();controls();stage.replaceChildren();
    status('Dispositivo '+device.toUpperCase()+' · Schema '+s.db.version+' · Revisão '+s.revision+' · Backups '+s.backupCount+' · Quarentena '+s.quarantine.length);
    if(s.db.version===4){stage.append(el('p','Confirme a migração da amostra fictícia para abrir cartões, faturas e Assessor.'));return;}
    stage.append($('tpl-'+tab).content.cloneNode(true));
    if(tab==='cards'||tab==='invoices'){
      let revision=s.revision;const activeRuntime=runtime,kind=tab==='cards'?'card':'invoice';
      const onCommit=async p=>{
        if(busy||runtime!==activeRuntime)throw Error('Outra operação está em andamento');
        busy=true;$('device').disabled=true;controls();
        try{const result=await routes.confirmSpecial({kind,revision,preview:p},true);revision=result.revision;
          status('Gravação confirmada · revisão '+revision+' · backups '+result.backupCount);return result.db;
        }finally{busy=false;$('device').disabled=false;controls()}
      };
      if(tab==='cards')mountCardsLab(local('cards-lab'),{initial:s.db,now,onCommit});
      else mountInvoicesLab(local('invoices-lab'),{initial:s.db,now,onCommit});
    }else if(tab==='ledger'){
      let proposal=null;
      const record=local('ledger-record'),action=local('ledger-action'),account=local('ledger-account'),target=local('ledger-target'),category=local('ledger-category');
      record.replaceChildren(...s.db.transactions.map(t=>option(t.id,t.id+' · '+(t.amount/100).toFixed(2))));
      account.replaceChildren(...s.db.accounts.map(a=>option(a.id,a.name)));
      target.replaceChildren(...s.db.accounts.filter(a=>a.id!==account.value).map(a=>option(a.id,a.name)));
      category.replaceChildren(option('','Sem categoria'),...s.db.categories.map(c=>option(c.id,c.name)));
      const review=local('ledger-review'),message=local('ledger-message'),undoButton=local('ledger-undo');
      undoButton.disabled=!undo||undo.revision!==s.revision;
      const discard=()=>{proposal=null;review.hidden=true};
      local('ledger-form').oninput=discard;record.onchange=discard;action.onchange=discard;
      account.onchange=()=>{const previous=target.value;target.replaceChildren(...s.db.accounts.filter(a=>a.id!==account.value).map(a=>option(a.id,a.name)));
        if([...target.options].some(o=>o.value===previous))target.value=previous;discard()};
      local('ledger-form').onsubmit=e=>{
        e.preventDefault();discard();
        try{
          const type=local('ledger-type').value,kind=action.value,id=kind==='create'?null:record.value;
          const before=s.db.transactions.find(t=>t.id===id)||null;
          if(kind!=='create'&&!before)throw Error('Selecione um lançamento existente');
          let item=null;
          if(kind!=='delete'){
            const amount=parseCardMoney(local('ledger-amount').value),date=local('ledger-date').value;
            if(!Number.isSafeInteger(amount)||amount<=0||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Valor ou data inválidos');
            if(type==='transfer'&&account.value===target.value)throw Error('Escolha contas diferentes');
            item={...(before||{}),id:before?.id||'lab-'+cryptoProvider.randomUUID(),type,accountId:account.value,
              amount,date,note:local('ledger-description').value.trim()};
            delete item.toAccountId;delete item.categoryId;
            if(type==='transfer')item.toAccountId=target.value;
            else if(category.value)item.categoryId=category.value;
          }
          const data=item&&{type:item.type,amount:item.amount,note:item.note,date:item.date,accountId:item.accountId,toAccountId:item.toAccountId||null,categoryId:item.categoryId||null};
          const plan=globalThis.VidaTransactionPlan.plan(s.db.transactions,{action:kind,id,data,uid:()=> 'lab-'+cryptoProvider.randomUUID(),now:()=>Date.parse(now())});
          const preview=forms.preview(s.revision,plan.commands);
          proposal=preview;
          local('ledger-preview').textContent=kind+' · '+plan.commands.map(c=>c.id).join(', ')+' · '+(item?.amount??before?.amount)/100+'\nRevisão '+preview.revision+' · Confirme antes de gravar.';
          review.hidden=false;message.textContent='';
        }catch(error){message.textContent=error.message}
      };
      local('ledger-cancel').onclick=()=>{discard();message.textContent='Cancelado'};
      local('ledger-confirm').onclick=()=>run(async()=>{
        if(!proposal)throw Error('Prévia ausente');
        const result=await forms.confirm(proposal,true);
        undo=result.receipt;render();status('Lançamento fictício gravado com backup e guard V5.');
      });
      undoButton.onclick=()=>run(async()=>{
        if(!undo||runtime.get().revision!==undo.revision)throw Error('Base alterada; desfazer exige nova revisão');
        const p=forms.previewUndo(undo);
        await forms.confirm(p,true);undo=null;render();status('Alteração desfeita no candidato.');
      });
    }else if(tab==='operational'){
      mountOperationalLab(local('operational-lab'),{state:s,forms,asOf,now,cryptoProvider,run,onCommitted:result=>{undo=result.receipt;render();status('Operação fictícia gravada com backup V5.')}});
      local('op-undo').disabled=!undo||undo.revision!==s.revision;
      local('op-undo').onclick=()=>run(async()=>{await forms.confirm(forms.previewUndo(undo),true);undo=null;render();status('Operação desfeita no candidato.');});
    }else if(tab==='assistant'){
      let payment=null;
      local('as-pay-origin').replaceChildren(...s.db.accounts.filter(a=>a.type!=='credit').map(a=>option(a.id,a.name)));
      local('as-pay-dest').replaceChildren(...s.db.accounts.filter(a=>a.type==='credit').map(a=>option(a.id,a.name)));
      const clearPayment=()=>{payment=null;local('as-pay-confirm').disabled=true;local('as-pay-preview').textContent=''};
      local('as-payment-form').oninput=clearPayment;
      local('as-payment-form').onsubmit=e=>{
        e.preventDefault();clearPayment();
        try{
          const draft={id:'lab-as-'+cryptoProvider.randomUUID(),kind:'payment',accountId:local('as-pay-origin').value,toAccountId:local('as-pay-dest').value,amount:parseCardMoney(local('as-pay-amount').value),date:local('as-pay-date').value};
          const result=globalThis.VidaTransactionPlan.assistantRows(s.db,draft,{today:asOf,validDate:d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d});
          if(result.error)throw Error(result.error);
          payment=forms.preview(s.revision,result.rows.map(record=>({collection:'transactions',action:'create',id:record.id,record:{...record,createdAt:Date.parse(now())}})));
          local('as-pay-preview').textContent='Transferência de '+(result.total/100).toFixed(2)+' · não cria despesa nem quita fatura automaticamente.';
          local('as-pay-confirm').disabled=false;
        }catch(error){local('as-pay-preview').textContent=error.message}
      };
      local('as-pay-confirm').onclick=()=>run(async()=>{if(!payment)throw Error('Revise antes de confirmar');await forms.confirm(payment,true);render();status('Pagamento fictício registrado como transferência. Associe à fatura separadamente.')});
      let p=null;const transfers=s.db.transactions.filter(t=>t.type==='transfer');
      local('as-transfer').replaceChildren(...transfers.map(t=>option(t.id,t.id+' · '+(t.amount/100).toFixed(2))));
      local('as-invoice').replaceChildren(...s.db.cardInvoices.map(f=>option(f.id,f.competence+' · '+f.cardId)));
      local('assistant-form').oninput=()=>{p=null;local('as-confirm').disabled=true;local('as-preview').textContent=''};
      local('assistant-form').onsubmit=e=>{e.preventDefault();try{p=routes.previewAssistant({transactionId:local('as-transfer').value,invoiceId:local('as-invoice').value,amount:parseCardMoney(local('as-amount').value)},asOf);local('as-preview').textContent='Pago '+p.preview.summary.paid/100+' · Restante '+p.preview.summary.remaining/100+' · Nenhuma nova transferência';local('as-confirm').disabled=false;}catch(e){status(e.message)}};
      local('as-confirm').onclick=()=>run(async()=>{await routes.confirmSpecial(p,true);render();status('Associação confirmada na base fictícia.')});
    }else{
      const list=local('backup-list');
      let imported=null;
      local('import-file').onchange=()=>{imported=null;local('import-confirm').disabled=true;local('import-summary').textContent=''};
      local('import-preview').onclick=()=>run(async()=>{
        imported=null;local('import-confirm').disabled=true;
        const file=local('import-file').files[0];if(!file||file.size>5*1024*1024)throw Error('Selecione JSON fictício de até 5 MB');
        const candidate=readSchema(await file.text());
        const p=routes.previewImport(JSON.stringify(candidate));
        if(p.revision!==s.revision)throw Error('Base alterada; reabra a Central');
        imported=p;
        local('import-summary').textContent='Revisão '+p.revision+' · '+candidate.transactions.length+' lançamentos · '+candidate.tasks.length+' tarefas. Importação genérica não substitui metadados, cartões ou faturas.';
        local('import-confirm').disabled=false;
      });
      local('import-confirm').onclick=()=>run(async()=>{if(!imported)throw Error('Prévia ausente');await routes.confirm(imported,true);render();status('Importação fictícia confirmada com backup.')});
      local('retention-info').disabled=!driveTransport?.retention;
      local('retention-info').onclick=()=>run(async()=>{const r=await driveTransport.retention();local('retention-result').textContent=r.count+' / '+r.limit+' snapshots · '+(r.blocked?'Novos envios bloqueados':r.warning?'Atenção: próximo ao limite':'Retenção integral')+' · nenhum arquivo apagado.'});
      for(const b of runtime.backupList()){
        const row=el('div','');row.append(el('p','V'+b.version+' · SHA-256 '+b.digest.slice(0,12)+'…'),button('Exportar backup',async()=>download('vida-lab-backup.json',await runtime.readBackup(b.key))));
        if(b.version===5){
          row.append(button('Revisar recuperação seletiva',async()=>{
            const old=readSchema(await runtime.readBackup(b.key));const select=el('select','');
            const candidates=old.tasks.map(r=>option(r.id,r.title||r.id));select.replaceChildren(...candidates);
            const area=local('security-message');area.replaceChildren(el('p','Selecione tarefa de exemplo para recuperar.'),select,button('Confirmar recuperação',async()=>{
              const p=await routes.restore(b.key,[{key:'tasks',id:select.value}]);await routes.confirm(p,true);render();status('Recuperação seletiva confirmada.');
            }));
          }));
        }
        list.append(row);
      }
      for(const q of s.quarantine){
        const row=el('div','');row.append(el('p',q.fileId+' · '+q.digest.slice(0,12)),el('pre',JSON.stringify(q.conflicts,null,2)),button('Exportar cópia em quarentena',async()=>download('vida-lab-quarentena.json',await runtime.exportQuarantine(q.key))));
        let old=null;try{old=readSchema(awaitSafe(q,storage))}catch{} // verified again by action before any recovery
        if(old?.version===4){
          const selected=[];
          for(const change of previewLegacyChanges(s.db,awaitSafe(q,storage)).records){
            const label=el('label',change.kind+' · '+change.key+' · '+change.id),check=el('input','');check.type='checkbox';label.className='check';label.prepend(check);row.append(label);
            selected.push({check,key:change.key,id:change.id,kind:change.kind});
          }
          row.append(button('Confirmar recuperação dos selecionados',async()=>{
            const chosen=selected.filter(x=>x.check.checked).map(({key,id,kind})=>({key,id,kind}));const p=await runtime.previewLegacyRecovery(q.key,chosen);await runtime.saveLedger(p,true);render();status('Registros selecionados recuperados; revise e reconheça o snapshot.');
          }));
          row.append(button('Reconhecer V4 após revisão',async()=>{await runtime.acknowledgeLegacy(q.key,runtime.get().revision,true);legacyTransport=null;render();status('Snapshot antigo arquivado sem enviar dados.')}));
        }else{
          const choices={};
          for(const c of q.conflicts.filter(c=>c.path?.startsWith('record:')||c.path?.startsWith('settings:')||c.path?.startsWith('meta:')||c.path?.startsWith('db:')||c.path?.startsWith('sync:'))){
            const select=el('select','');select.replaceChildren(option('','Escolher '+c.path),option('local','Manter local'),option('remote','Usar remoto'));select.onchange=()=>{choices[c.path]=select.value};row.append(select);
          }
          row.append(button('Revisar e confirmar resolução',()=>sync(driveTransport?
            {choices:Object.fromEntries(Object.entries(choices).map(([k,v])=>[q.conflicts[0]?.device+':'+k,v])),reviewDigests:{[q.conflicts[0]?.device]:q.digest}}:
            {choices,reviewDigest:q.digest})));
        }
        local('quarantine-list').append(row);
      }
      local('manual-backup').onclick=()=>run(async()=>{await routes.backup();render();status('Backup confirmado.')});
      local('rollback-export').onclick=()=>run(async()=>{const p=await runtime.rollbackExport();download('vida-lab-v5.json',p.v5Export);download('vida-lab-v4.json',p.v4Backup);status('Exportações preparadas; nenhum downgrade executado.')});
      local('legacy-sim').disabled=Boolean(driveTransport);local('legacy-sim').onclick=()=>run(async()=>{const old=syntheticV4();old.tasks.push({id:'offline-lab',title:'Tarefa criada offline'});legacyTransport=createLabTransport(storage,{channel:'old'});await exclusive('vidaplus.homologacao.v5.exclusive',()=>legacyTransport.initialize(JSON.stringify(old)));await sync()});
    }
  }
  function awaitSafe(q,store){try{return store.getItem(q.key)||''}catch{return ''}}
  $('auto-sync').disabled=!driveTransport&&!driveFactory;
  $('auto-sync').onchange=()=>{if($('auto-sync').checked){auto.resumeAfterReview();auto.start()}else auto.stop()};
  $('device').onchange=()=>{if(auto?.state().busy){$('device').value=device;return}return run(async()=>{device=$('device').value;legacyTransport=null;await openDevice()})};
  $('start').onclick=()=>run(async()=>{
    const s=runtime.get();await runtime.migrate(s.revision,true,{confirmedAccountIds:['demo-card']});
    await exclusive('vidaplus.homologacao.v5.exclusive',()=>transport.initialize(JSON.stringify(runtime.get().db)));render();status('Migração fictícia concluída; configure as regras do cartão.');
  });
  $('sync').onclick=()=>run(()=>sync());
  for(const k of ['cards','invoices','ledger','operational','assistant','security'])$('nav-'+k).onclick=()=>{if(!busy&&!auto?.state().busy){tab=k;render()}};
  await openDevice();return {get:()=>runtime.get(),dispose:()=>auto?.stop()};
}
if(typeof document!=='undefined'&&document.getElementById('stage')&&document.body.dataset.oauthLab==='true'){
  const $=id=>document.getElementById(id);
  $('oauth-setup').hidden=false;document.querySelector('.notice').textContent='Base fictícia isolada; Drive real somente na pasta de homologação verificada. Nunca use os dados ou a pasta Vida+ de produção.';$('device').disabled=true;$('start').disabled=true;$('sync').disabled=true;
  for(const k of ['cards','invoices','ledger','operational','assistant','security'])$('nav-'+k).disabled=true;
  $('oauth-connect').onclick=async()=>{
    $('oauth-connect').disabled=true;
    try{
      const auth=await requestLabToken($('oauth-client').value.trim());
      const session=createHomologationDrive(auth);
      const existing=$('oauth-folder').value.trim(),folder=existing?await session.verify(existing):await session.createFolder();
      $('oauth-folder').value=folder;
      $('oauth-message').textContent='Pasta exclusiva verificada. Para testar outro aparelho, use o mesmo ID e Client ID de teste. Recarregue para renovar autorização.';
      // Separate the synthetic remote session from the simulated lab and
      // from every other folder. Never access the V4 production storage.
      const prefix='vidaplus.oauth-homologacao.'+folder+'.';
      const storage={getItem:k=>localStorage.getItem(prefix+k),setItem:(k,v)=>localStorage.setItem(prefix+k,v),removeItem:k=>localStorage.removeItem(prefix+k)};
      await mountIntegratedLab(document,{storage,exclusive:webLockProvider(navigator.locks),
        driveFactory:device=>session.transport(folder,device),driveEligible:session.valid});
      $('device').disabled=false;
    }catch(error){$('oauth-message').textContent=error.message;$('oauth-connect').disabled=false}
  };
}else if(typeof document!=='undefined'&&document.getElementById('stage')){
  try{mountIntegratedLab(document,{storage:localStorage,exclusive:webLockProvider(navigator.locks)}).catch(e=>document.getElementById('lab-status').textContent=e.message)}
  catch(e){document.getElementById('lab-status').textContent=e.message;}
}
