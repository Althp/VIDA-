import {createMigrationRehearsal,RC2_PREFIX} from '../www/js/migration-rc2.mjs';
// Separate coordinator, separate keys, no access to runtime/Drive/OAuth.
export function mountRC2Panel(root,{storage,exclusive,download,cryptoProvider=globalThis.crypto}){
  root.innerHTML='<h3>Ensaio controlado RC2</h3><p class="hint">Dois aparelhos simulados, dados gerados pelo ensaio. Não usa seus lançamentos nem envia arquivos ao Drive. O bloqueio é local; não prova congelamento global.</p><label class="field-label">Ensaio anterior<select class="input" data-rc2="list"></select></label><div class="form-actions"><button type="button" class="btn ghost" data-rc2="new">Novo ensaio</button><button type="button" class="btn primary" data-rc2="auto">Ensaio completo e reversão</button></div><p data-rc2="status" role="status" aria-live="polite"></p><div data-rc2="details"></div><div data-rc2="actions"></div><div data-rc2="review"></div>';
  const doc=root.ownerDocument;
  const option=(label,value)=>{const o=doc.createElement('option');o.textContent=label;o.value=value;return o;};
  const el=n=>root.querySelector('[data-rc2="'+n+'"]');
  const labels={V4:'V4 inicial',FROZEN:'Escritores congelados',PREVIEW:'Prévia e backup verificados',COMMIT_PENDING:'Commit pendente (retomável)',V5_CONFIRMED:'V5 fictício confirmado',PAUSED:'Pausado — revisão necessária',ROLLED_BACK:'V4 preservado / ensaio encerrado'};
  let engine=null,state=null,busy=false;
  function choices(){
    const select=el('list');select.replaceChildren(option('Selecione um ensaio',''));
    for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(RC2_PREFIX)&&k.endsWith('.state')){const id=k.slice(RC2_PREFIX.length,-6);select.add(option(id,id));}}
    if(state)select.value=state.scenarioId;
  }
  const make=id=>createMigrationRehearsal({storage,exclusive,scenarioId:id,cryptoProvider});
  async function perform(fn){
    if(busy)return;busy=true;root.querySelectorAll('button,select,input').forEach(x=>x.disabled=true);
    try{const result=await fn();if(engine)state=await engine.status();if(result!==false)render();}
    catch(e){el('status').textContent='Operação bloqueada: '+e.message;try{if(engine){state=await engine.status();render(false);}}catch(_){/* keep original diagnostic */}}
    finally{busy=false;root.querySelectorAll('button,select,input').forEach(x=>x.disabled=false);choices();}
  }
  function button(label,fn,container=el('actions')){
    const b=doc.createElement('button');b.type='button';b.className='btn ghost block';b.textContent=label;b.onclick=()=>perform(fn);container.append(b);return b;
  }
  async function start(){const id=cryptoProvider.randomUUID();engine=make(id);state=await engine.initialize();}
  function render(message=true){
    if(!state)return;const s=state;el('details').replaceChildren();el('actions').replaceChildren();el('review').replaceChildren();
    if(message)el('status').textContent=labels[s.phase]+' · revisão '+s.revision;
    const text=doc.createElement('p');text.textContent=s.devices.map(d=>d.id+': '+d.version+(d.online?' · online':' · offline')+(d.frozen?' · congelado':'')).join(' | ')+' | '+s.quarantine.filter(q=>!q.reviewed).length+' divergência(s) pendente(s)';el('details').append(text);if(s.unknownWriter){const p=doc.createElement('p');p.textContent='Aparelho não inventariado: retomada bloqueada; preserve as evidências e inicie novo ensaio após conciliação.';el('details').append(p);}
    if(s.financial){const p=doc.createElement('p');p.textContent='Saldo fictício conservado: '+(s.financial.balance/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' · backup SHA-256 confirmado';el('details').append(p);}
    const rev=s.revision,act=(label,method,...args)=>button(label,()=>engine[method](rev,...args));
    if(s.phase==='V4'){act('Simular PC offline','reportDevice','pc-ficticio','offline');act('Simular PC antigo','reportDevice','pc-ficticio','old');act('Confirmar PC RC2 reconciliado','reportDevice','pc-ficticio','ready');act('Simular gravação V4 antes do congelamento','attemptLegacyWrite','pc-ficticio');act('Congelar escritores','freeze');}
    if(s.phase==='FROZEN')act('Preparar prévia e backup','preview');
    if(s.phase==='PREVIEW')act('Registrar commit pendente','beginCommit',true);
    if(s.phase==='COMMIT_PENDING')act('Retomar e confirmar V5 fictício','finishCommit');
    if(['FROZEN','PREVIEW','COMMIT_PENDING','V5_CONFIRMED','PAUSED'].includes(s.phase)){act('Simular retorno de cliente V4 antigo','oldWriterReturns');act('Simular aparelho não inventariado','oldWriterReturns',true);}
    if(s.phase==='PAUSED'){act('Confirmar PC RC2 reconciliado','reportDevice','pc-ficticio','ready');act('Retomar com todos congelados','resume');}
    if(['FROZEN','PREVIEW','COMMIT_PENDING','PAUSED'].includes(s.phase))act('Abortar preservando V4','abort',true);
    if(s.phase==='V5_CONFIRMED'){act('Simular nova edição V5','simulateActivity','write');act('Simular envio V5 (nenhuma rede)','simulateActivity','upload');act('Ensaiar reversão segura','rollback',true);}
    if(['V4','PAUSED'].includes(s.phase))s.quarantine.forEach((q,i)=>{if(!q.reviewed)button('Examinar divergência '+(i+1),async()=>{
      const p=await engine.inspectQuarantine(i),review=el('review');review.replaceChildren();
      const heading=doc.createElement('p');heading.textContent='Manter a fonte fictícia somente após conferir cada registro divergente. O original remoto permanece arquivado.';review.append(heading);
      const checks=p.changes.map(c=>{const label=doc.createElement('label'),input=doc.createElement('input');input.type='checkbox';label.append(input,doc.createTextNode(' '+c.kind+': '+c.path+' — '+JSON.stringify(c.remote)));review.append(label,doc.createElement('br'));return input;});
      button('Confirmar diferenças selecionadas',async()=>{if(!checks.every(x=>x.checked))throw Error('Confirme cada diferença');await engine.reviewQuarantine(p.revision,i,p.digest,p.changes.map(c=>c.path));},review);return false;
    });});
    button('Exportar evidências fictícias',async()=>download('vida-rc2-ensaio-'+s.scenarioId+'.json',await engine.exportEvidence()));
  }
  el('new').onclick=()=>perform(start);
  el('auto').onclick=()=>perform(async()=>{await start();state=await engine.freeze(state.revision);state=await engine.preview(state.revision);state=await engine.beginCommit(state.revision,true);state=await engine.finishCommit(state.revision);state=await engine.finishCommit(state.revision);state=await engine.rollback(state.revision,true);});
  el('list').onchange=()=>{const id=el('list').value;if(id)perform(async()=>{engine=make(id);state=await engine.status();});};
  choices();
}
