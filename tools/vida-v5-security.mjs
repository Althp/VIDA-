// Selective import/recovery for the real V5 homologation shell. Never replace
// an envelope, settings, metadata, tombstones or specialized card collections.
import {canonical,readSchema,inventory,LEGACY_COLLECTIONS,CARD_COLLECTIONS,auditMigration} from '../www/js/schema-v5.mjs';
import {rehearseArchiveRecovery} from '../www/js/vida-v5-runtime.mjs';
import {verifyDriveCheckpoint,CHECKPOINT_MAX_BYTES} from '../www/js/drive-v5.mjs';
const need=(condition,message)=>{if(!condition)throw Error(message)};
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object||{},key);
const copy=v=>JSON.parse(JSON.stringify(v));
const content=r=>{if(!r)return null;const {_sync,...fields}=r;return fields;};
const pair=(collection,id)=>JSON.stringify([collection,id]);
const MAX=5*1024*1024;
export function inspectSelectiveSource(current,raw){
  need(current?.version===5,'Candidato V5 indisponível');
  need(typeof raw==='string'&&new TextEncoder().encode(raw).length<=MAX,'JSON de até 5 MiB');
  const source=readSchema(raw);inventory(source);
  if(source.version===4)need(!CARD_COLLECTIONS.some(k=>own(source,k))&&!own(source.meta,'schemaMigration'),'V4 contém estruturas V5; origem incompatível');
  const rows=[],protectedCount=CARD_COLLECTIONS.reduce((n,k)=>n+(source[k]?.length||0),0);
  let localOnly=0,identical=0;
  const credit=new Set([...current.accounts,...source.accounts].filter(a=>a.type==='credit').map(a=>a.id));
  const linked=new Set([current,source].flatMap(d=>[...(d.cardInvoiceItems||[]).map(r=>r.transactionId),...(d.cardPaymentAllocations||[]).map(r=>r.transferId)]));
  for(const collection of LEGACY_COLLECTIONS){
    const local=new Map(current[collection].map(r=>[r.id,r])),incoming=new Set(source[collection].map(r=>r.id));
    localOnly+=current[collection].filter(r=>!incoming.has(r.id)).length;
    for(const record of source[collection]){
      const old=local.get(record.id)||null;
      if(canonical(content(old))===canonical(content(record))){identical++;continue;}
      let blocked='';
      if(collection==='accounts'&&credit.has(record.id))blocked='Conta de crédito: use revisão especializada';
      if(collection==='transactions'){
        if(linked.has(record.id)||[record.accountId,record.toAccountId,old?.accountId,old?.toAccountId].some(id=>credit.has(id)))blocked='Lançamento de cartão/vinculado: use a rota de faturas';
        else if(!Number.isSafeInteger(record.amount)||record.amount<=0)blocked='Valor inválido';
        else if(old?.installment?.group&&old.installment.group!==record.installment?.group)blocked='Alteração de identidade parcelada';
      }
      if(['rules','transactionTemplates','accountClosings','bills'].includes(collection)&&[record.accountId,old?.accountId].some(id=>credit.has(id)))blocked='Registro de cartão: revisão especializada';
      // A restored executable chat undo must not accidentally match a future
      // local revision or act on another record with the same ID.
      if(collection==='chat'&&(record.action||old?.action))blocked='Mensagem com ação vinculada: exporte o histórico; não reimporte a ação';
      const kind=old?'alteração':own(current.meta.sync.tombstones[collection],record.id)?'recuperar exclusão':'novo';
      rows.push({key:pair(collection,record.id),collection,id:record.id,kind,before:content(old),after:content(record),blocked});
    }
  }
  return {version:source.version,rows,localOnly,identical,protectedCount,source};
}
export function selectiveCommands(current,inspection,selected){
  need(Array.isArray(selected)&&selected.length&&new Set(selected).size===selected.length,'Selecione registros distintos');
  const chosen=new Set(selected),rows=inspection.rows.filter(r=>chosen.has(r.key));
  need(rows.length===chosen.size&&rows.every(r=>!r.blocked),'Seleção inválida ou protegida');
  for(const r of rows){
    const old=current[r.collection].find(x=>x.id===r.id)||null;
    need(canonical(content(old))===canonical(r.before),'Base alterada na seleção');
    if(r.collection==='transactions'&&r.after.installment?.group){
      const inst=r.after.installment,group=inspection.source.transactions.filter(t=>t.installment?.group===inst.group);
      const n=inst.total;
      need(Number.isInteger(n)&&n>=2&&group.length===n&&new Set(group.map(t=>t.installment.index)).size===n&&group.every(t=>t.installment.total===n&&Number.isInteger(t.installment.index)&&t.installment.index>=1&&t.installment.index<=n),'Grupo parcelado incompleto');
      need(current.transactions.filter(t=>t.installment?.group===inst.group).every(t=>group.some(g=>g.id===t.id)),'Grupo local divergente; não substituir parcialmente');
      for(const member of group){
        const diff=inspection.rows.find(x=>x.key===pair('transactions',member.id));
        need(!diff||chosen.has(diff.key),'Selecione todas as parcelas alteradas do grupo');
      }
    }
  }
  return rows.map(r=>({collection:r.collection,action:r.before?'edit':'create',id:r.id,record:copy(r.after)}));
}

const collectionLabels={accounts:'Contas',categories:'Categorias',transactions:'Lançamentos',events:'Agenda',tasks:'Tarefas',goals:'Metas',rules:'Recorrências',transactionTemplates:'Modelos',chat:'Histórico',accountClosings:'Fechamentos',bills:'Contas avulsas'};
const title=r=>r.title||r.name||r.note||r.description||r.text||r.id;
const size=n=>(n/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})+' KiB';
export function mountSecurityPanel(root,{runtime,adapter,download,onCommitted=()=>{}}){
  const doc=root.ownerDocument,$=id=>root.querySelector('#sec-'+id);
  const el=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  let rendered=adapter.revision(),busy=false,inspection=null,selected=new Set(),page=0,filter='all';
  const say=text=>{$('message').textContent=text};
  const option=(id,text)=>{const node=el('option',text);node.value=id;return node};
  const checkRevision=()=>need(runtime.get().revision===rendered&&adapter.revision()===rendered,'Base alterada; feche e reabra a Central');
  const run=async fn=>{
    if(busy)return;
    busy=true;
    root.inert=true;
    try{await fn()}catch(e){say(e.message)}
    finally{busy=false;root.inert=false;if(root.isConnected)drawSelection();}
  };
  function discard(){
    inspection=null;selected=new Set();page=0;filter='all';$('selection').hidden=true;$('rows').replaceChildren();$('apply').disabled=true;
  }
  function drawSelection(){
    if(!inspection)return;
    const filtered=inspection.rows.filter(r=>filter==='all'||r.collection===filter),total=Math.max(1,Math.ceil(filtered.length/25));
    page=Math.min(page,total-1);
    $('page').textContent=(page+1)+' / '+total+' · '+filtered.length+' diferenças · '+selected.size+' selecionadas';
    $('previous').disabled=busy||page===0;$('next').disabled=busy||page>=total-1;$('apply').disabled=busy||!selected.size;
    const rows=$('rows');rows.replaceChildren();
    for(const row of filtered.slice(page*25,page*25+25)){
      const details=el('details'),summary=el('summary'),label=el('label'),cb=el('input');
      cb.type='checkbox';cb.checked=selected.has(row.key);cb.disabled=busy||Boolean(row.blocked);cb.dataset.secKey=row.key;
      cb.onchange=()=>{if(cb.checked)selected.add(row.key);else selected.delete(row.key);$('apply').disabled=busy||!selected.size;$('page').textContent=(page+1)+' / '+total+' · '+filtered.length+' diferenças · '+selected.size+' selecionadas';};
      label.append(cb,el('span',collectionLabels[row.collection]+' · '+row.kind+' · '+title(row.after).slice(0,100)));
      // Keep the checkbox separate from disclosure to avoid accidental toggle.
      summary.textContent='Ver registro e diferenças';
      details.append(summary,el('pre','Atual:\n'+JSON.stringify(row.before,null,2)+'\n\nProposto:\n'+JSON.stringify(row.after,null,2)));
      const item=el('div');item.className='security-record';item.append(label);
      if(row.blocked)item.append(el('p',row.blocked));
      item.append(details);rows.append(item);
    }
  }
  function inspect(raw,description){
    checkRevision();
    const candidate=inspectSelectiveSource(runtime.get().db,raw);
    discard();inspection=candidate;
    $('summary').textContent=description+' · schema '+candidate.version+' · '+candidate.rows.length+' diferenças ('+candidate.rows.filter(r=>r.blocked).length+' protegidas) · '+candidate.identical+' iguais · '+candidate.localOnly+' registros existentes preservados · '+candidate.protectedCount+' itens de cartão/fatura fora da importação. Configurações, metadados, tombstones e ausências não são importados.';
    $('filter').replaceChildren(option('all','Todas'),...LEGACY_COLLECTIONS.map(k=>option(k,collectionLabels[k])));
    $('selection').hidden=false;drawSelection();say('Selecione apenas os registros a importar ou recuperar. Nada foi gravado.');
  }
  async function renderRetention(){
    checkRevision();
    const report=await runtime.retention();checkRevision();
    $('retention').textContent='Revisão '+report.revision+' · '+report.snapshots.length+' snapshots distintos · '+size(report.estimatedBytes)+' estimados (UTF-16; não é a quota disponível). '+(report.invalid?report.invalid+' ausentes/corrompidos; arquivo integral bloqueado.':report.warning?'Alerta de espaço; exporte antes de continuar.':'Referências verificadas por SHA-256.')+' Nenhum snapshot é eliminado automaticamente.';
    $('archive').disabled=report.invalid>0;
    const list=$('snapshots');list.replaceChildren();
    for(const snap of report.snapshots){
      const item=el('li',snap.kinds.join(' / ')+' · '+size(snap.estimatedBytes)+' · '+(snap.valid?'Verificado':'Falha de integridade'));
      const details=el('details');details.append(el('summary','SHA-256 e referência'),el('pre',snap.digest+'\n'+snap.key));item.append(details);list.append(item);
    }
    $('backup-list').replaceChildren(...runtime.backupList().map(b=>option(b.key,'V'+b.version+' · '+b.at+' · '+b.digest.slice(0,12))));
    $('quarantine-list').replaceChildren(...runtime.get().quarantine.map(q=>option(q.key,q.at+' · '+q.digest.slice(0,12))));
  }
  // Read-only file audit is separate from selective import and current storage.
  if($('audit')){
    let recovered=null;
    const clear=()=>{recovered=null;$('recovered-v5').hidden=true;$('recovered-v4').hidden=true;};
    $('audit-file').onchange=()=>{clear();$('audit-result').textContent='Arquivo selecionado; verifique antes de recuperar.';};
    $('audit').onclick=()=>run(async()=>{
      clear();$('audit-result').textContent='Verificando…';
      try{
        const file=$('audit-file').files?.[0];need(file&&file.size<=CHECKPOINT_MAX_BYTES,'Selecione arquivo de até 32 MiB');
        const raw=await file.text(),header=JSON.parse(raw);
        if(header.format==='vida-v5-retained-archive-1'){
          recovered=await rehearseArchiveRecovery(raw);
          $('audit-result').textContent='Recuperação reproduzida em memória: revisão '+recovered.revision+', '+recovered.snapshotCount+' snapshots e '+Object.values(recovered.collectionCounts).reduce((a,b)=>a+b,0)+' registros. Base ativa intocada.';
          $('recovered-v5').hidden=$('recovered-v4').hidden=false;
        }else if(header.format==='vida-v5-drive-checkpoint-1'){
          const result=await verifyDriveCheckpoint(raw);$('audit-result').textContent='Checkpoint íntegro: '+result.snapshotCount+' snapshots V5, '+result.legacyCount+' V4, '+result.deviceCount+' aparelhos. Não autoriza exclusão.';
        }else{
          const result=await auditMigration(raw);$('audit-result').textContent='Ensaio V4 → V5 preservou '+Object.values(result.inventory.counts).reduce((a,b)=>a+b,0)+' registros, saldos e campos. Conservação financeira comprovada; '+result.financial.categoryReview+' lançamento(s) para revisar categoria. Réplicas verificadas: '+result.replicasChecked+'. Liberação bloqueada até auditoria física e autorização.';
        }
      }catch(e){$('audit-result').textContent='Bloqueado: '+e.message;clear();}
    });
    $('recovered-v5').onclick=()=>{if(recovered)download('vida-ficticio-v5-recuperado.json',recovered.v5Export);};
    $('recovered-v4').onclick=()=>{if(recovered)download('vida-ficticio-v4-original-recuperado.json',recovered.v4Export);};
  }
  if($('preview-legacy')){
    let legacyPlan=null;
    const clear=()=>{legacyPlan=null;$('legacy-review').hidden=true;$('ack-legacy').disabled=true;$('legacy-rows').replaceChildren();};
    $('quarantine-list').addEventListener('change',clear);
    $('preview-legacy').onclick=()=>run(async()=>{
      clear();checkRevision();need($('quarantine-list').value,'Selecione um snapshot V4');
      legacyPlan=await runtime.previewLegacyAcknowledgement($('quarantine-list').value);
      const rows=$('legacy-rows');$('legacy-review').hidden=false;
      $('legacy-summary').textContent=legacyPlan.changes.length+' diferenças. Recuperar registros necessários pelo importador seletivo ou confirmar explicitamente manter a versão local. O arquivo V4 fica arquivado.';
      for(const change of legacyPlan.changes){
        const label=el('label'),box=el('input');box.type='checkbox';box.dataset.path=change.path;
        label.append(box,el('span','Manter local — '+change.path));const detail=el('details');detail.append(el('summary','Comparar V4 e V5'),el('pre',JSON.stringify({local:change.local,remote:change.remote},null,2)));
        const row=el('div');row.append(label,detail);rows.append(row);
        box.onchange=()=>{$('ack-legacy').disabled=[...rows.querySelectorAll('input')].some(b=>!b.checked);};
      }
      $('ack-legacy').disabled=legacyPlan.changes.length>0;
    });
    $('ack-legacy').onclick=()=>run(async()=>{
      checkRevision();need(legacyPlan&&legacyPlan.key===$('quarantine-list').value,'Revise o snapshot');
      const keepLocal=[...$('legacy-rows').querySelectorAll('input:checked')].map(b=>b.dataset.path);
      const next=await adapter.synchronize(()=>runtime.acknowledgeLegacy(legacyPlan.key,legacyPlan.revision,true,{reviewDigest:legacyPlan.digest,keepLocal}),()=>runtime.get());
      rendered=next.revision;clear();onCommitted();await renderRetention();say('Snapshot V4 revisado, arquivado e reconhecido. Nenhum downgrade ou gravação no V4.');
    });
  }
  $('refresh').onclick=()=>run(renderRetention);
  $('backup').onclick=()=>run(async()=>{
    checkRevision();
    const next=await adapter.backup(rendered);rendered=next.revision;discard();onCommitted();
    await renderRetention();say('Backup confirmado. Cópias idênticas são deduplicadas.');
  });
  $('current').onclick=()=>run(async()=>{
    checkRevision();const state=runtime.get();download('vida-ficticio-v5-r'+state.revision+'.json',JSON.stringify(state.db,null,2));say('Exportação V5 preparada. Guarde a cópia fora do navegador.');
  });
  $('archive').onclick=()=>run(async()=>{checkRevision();const raw=await runtime.exportArchive();checkRevision();download('vida-ficticio-arquivo-r'+rendered+'.json',raw);say('Arquivo de snapshots referenciados verificado e preparado; nenhuma cópia local apagada. Não é importável diretamente.');});
  $('rollback').onclick=()=>run(async()=>{checkRevision();const pair=await runtime.rollbackExport();checkRevision();download('vida-ficticio-v4-original.json',pair.v4Backup);say('V4 original verificado preparado; não houve downgrade. Exporte também a base V5 atual.');});
  $('file').onchange=()=>{discard();say('Arquivo selecionado; revise antes de aplicar.');};
  $('inspect-file').onclick=()=>run(async()=>{
    discard();const file=$('file').files?.[0];need(file&&file.size<=MAX,'Selecione JSON fictício de até 5 MiB');inspect(await file.text(),'Arquivo selecionado');
  });
  $('inspect-backup').onclick=()=>run(async()=>{discard();need($('backup-list').value,'Escolha um backup');inspect(await runtime.readBackup($('backup-list').value),'Backup verificado');});
  $('export-backup').onclick=()=>run(async()=>{checkRevision();need($('backup-list').value,'Escolha um backup');const raw=await runtime.readBackup($('backup-list').value);download('vida-ficticio-backup.json',raw);say('Backup verificado preparado.');});
  $('inspect-quarantine').onclick=()=>run(async()=>{discard();need($('quarantine-list').value,'Nenhum snapshot em quarentena');inspect(await runtime.exportQuarantine($('quarantine-list').value),'Quarentena verificada; original permanece preservado');});
  $('export-quarantine').onclick=()=>run(async()=>{checkRevision();need($('quarantine-list').value,'Nenhum snapshot em quarentena');download('vida-ficticio-quarentena.json',await runtime.exportQuarantine($('quarantine-list').value));say('Quarentena exportada; não reconhecida nem removida.');});
  $('backup-list').onchange=discard;$('quarantine-list').onchange=discard;
  $('filter').onchange=()=>{filter=$('filter').value;page=0;drawSelection();};
  $('previous').onclick=()=>{page--;drawSelection();};$('next').onclick=()=>{page++;drawSelection();};
  $('apply').onclick=()=>run(async()=>{
    checkRevision();need(inspection,'Revise a origem');
    const commands=selectiveCommands(runtime.get().db,inspection,[...selected]);
    const result=await adapter.commit(commands);
    if(!result){say('Cancelado; nenhuma gravação.');return;}
    rendered=result.state.revision;discard();onCommitted();await renderRetention();
    say('Seleção confirmada com backup; registros não escolhidos preservados.');
  });
  discard();return run(renderRetention);
}
