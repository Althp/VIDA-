import {syntheticInvoices,mountInvoicesLab} from './invoices-lab.mjs';
import {mountCardsLab} from './cards-lab.mjs';
import {CARD_COLLECTIONS,readSchema,previewLegacyChanges} from '../www/js/schema-v5.mjs';
import {parseCardMoney} from '../www/js/cards-v5.mjs';
import {createV5LabRuntime,webLockProvider} from '../www/js/vida-v5-runtime.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {createLabTransport} from './vida-v5-transport.mjs';
export function syntheticV4(){
  const db=syntheticInvoices();db.version=4;
  for(const k of CARD_COLLECTIONS){delete db[k];delete db.meta.sync.tombstones[k];}
  return db;
}
export async function mountIntegratedLab(doc,{storage,exclusive,cryptoProvider=globalThis.crypto,now=()=>new Date().toISOString(),driveTransport=null}={}){
  const $=id=>doc.getElementById(id),stage=$('stage'),asOf='2026-12-18';
  let runtime,routes,device='a',tab='cards',busy=false,undo=null,transport=createLabTransport(storage),legacyTransport=null;
  const raw=JSON.stringify(syntheticV4()),status=s=>{$('lab-status').textContent=s};
  const el=(tag,txt)=>{const n=doc.createElement(tag);n.textContent=txt;return n};
  const button=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=()=>run(fn);return b};
  const option=(id,label)=>{const o=el('option',label);o.value=id;return o};
  const local=id=>stage.querySelector('#'+id);
  async function run(fn){
    if(busy)return;busy=true;$('device').disabled=true;$('start').disabled=true;$('sync').disabled=true;
    try{await fn()}catch(e){status(e.message)}finally{busy=false;$('device').disabled=false;controls()}
  }
  function controls(){const s=runtime.get();$('start').disabled=busy||s.db.version===5;$('sync').disabled=busy||s.db.version!==5;
    for(const k of ['cards','invoices','ledger','assistant','security']){$('nav-'+k).disabled=busy||s.db.version!==5;$('nav-'+k).setAttribute('aria-pressed',String(tab===k))}}
  async function openDevice(){
    undo=null;runtime=createV5LabRuntime({storage,device,exclusive,cryptoProvider,now});routes=createV5OperationalRoutes(runtime,driveTransport);await runtime.initialize(raw);render();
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
      let proposal=null,reverse=null;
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
              amount,date,description:local('ledger-description').value.trim()};
            delete item.toAccountId;delete item.categoryId;
            if(type==='transfer')item.toAccountId=target.value;
            else if(category.value)item.categoryId=category.value;
          }
          const preview=routes.previewChange('transactions',{action:kind,id,record:item});
          proposal=preview;
          reverse={action:kind==='create'?'delete':kind==='delete'?'undo':'edit',id:item?.id||id,record:before};
          local('ledger-preview').textContent=kind+' · '+(item?.id||id)+' · '+(item?.amount??before?.amount)/100+'\nRevisão '+preview.revision+' · Confirme antes de gravar.';
          review.hidden=false;message.textContent='';
        }catch(error){message.textContent=error.message}
      };
      local('ledger-cancel').onclick=()=>{discard();message.textContent='Cancelado'};
      local('ledger-confirm').onclick=()=>run(async()=>{
        if(!proposal)throw Error('Prévia ausente');
        const result=await routes.confirm(proposal,true);
        undo={revision:result.revision,...reverse};render();status('Lançamento fictício gravado com backup e guard V5.');
      });
      undoButton.onclick=()=>run(async()=>{
        if(!undo||runtime.get().revision!==undo.revision)throw Error('Base alterada; desfazer exige nova revisão');
        const p=routes.previewChange('transactions',{action:undo.action,id:undo.id,record:undo.record});
        await routes.confirm(p,true);undo=null;render();status('Alteração desfeita no candidato.');
      });
    }else if(tab==='assistant'){
      let p=null;const transfers=s.db.transactions.filter(t=>t.type==='transfer');
      local('as-transfer').replaceChildren(...transfers.map(t=>option(t.id,t.id+' · '+(t.amount/100).toFixed(2))));
      local('as-invoice').replaceChildren(...s.db.cardInvoices.map(f=>option(f.id,f.competence+' · '+f.cardId)));
      local('assistant-form').oninput=()=>{p=null;local('as-confirm').disabled=true;local('as-preview').textContent=''};
      local('assistant-form').onsubmit=e=>{e.preventDefault();try{p=routes.previewAssistant({transactionId:local('as-transfer').value,invoiceId:local('as-invoice').value,amount:parseCardMoney(local('as-amount').value)},asOf);local('as-preview').textContent='Pago '+p.preview.summary.paid/100+' · Restante '+p.preview.summary.remaining/100+' · Nenhuma nova transferência';local('as-confirm').disabled=false;}catch(e){status(e.message)}};
      local('as-confirm').onclick=()=>run(async()=>{await routes.confirmSpecial(p,true);render();status('Associação confirmada na base fictícia.')});
    }else{
      const list=local('backup-list');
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
      local('legacy-sim').onclick=()=>run(async()=>{const old=syntheticV4();old.tasks.push({id:'offline-lab',title:'Tarefa criada offline'});legacyTransport=createLabTransport(storage,{channel:'old'});await exclusive('vidaplus.homologacao.v5.exclusive',()=>legacyTransport.initialize(JSON.stringify(old)));await sync()});
    }
  }
  function awaitSafe(q,store){try{return store.getItem(q.key)||''}catch{return ''}}
  $('device').onchange=()=>run(async()=>{device=$('device').value;legacyTransport=null;await openDevice()});
  $('start').onclick=()=>run(async()=>{
    const s=runtime.get();await runtime.migrate(s.revision,true,{confirmedAccountIds:['demo-card']});
    await exclusive('vidaplus.homologacao.v5.exclusive',()=>transport.initialize(JSON.stringify(runtime.get().db)));render();status('Migração fictícia concluída; configure as regras do cartão.');
  });
  $('sync').onclick=()=>run(()=>sync());
  for(const k of ['cards','invoices','ledger','assistant','security'])$('nav-'+k).onclick=()=>{if(!busy){tab=k;render()}};
  await openDevice();return {get:()=>runtime.get()};
}
if(typeof document!=='undefined'&&document.getElementById('stage')){
  try{mountIntegratedLab(document,{storage:localStorage,exclusive:webLockProvider(navigator.locks)}).catch(e=>document.getElementById('lab-status').textContent=e.message)}
  catch(e){document.getElementById('lab-status').textContent=e.message;}
}
