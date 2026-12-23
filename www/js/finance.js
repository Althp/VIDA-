'use strict';

/* ============================================================
   Finanças: visão geral, transações, orçamentos, metas,
   contas, recorrências e formulários
   ============================================================ */

function commitRuleAndOccurrences(id,fields,edit=false) {
  try { return commitOperationalPlan(VidaOperationalPlan.ruleAndOccurrences(db,id,fields,{edit,today:todayISO(),uid})); }
  catch(e) { toast(e.message); return false; }
}

function performRuleAndOccurrences(id,fields,edit,success) {
  try { return performOperationalPlan(VidaOperationalPlan.ruleAndOccurrences(db,id,fields,{edit,today:todayISO(),uid,deterministic:ISOLATED_V5_APP}),success); }
  catch(e) { toast(e.message); }
}

/* 1.10.19 — Contas avulsas a pagar/receber (coleção própria, sem lançamento automático). */
function billStatusLabel(bill){
  if(bill.status==='settled')return 'Baixada';
  if(bill.status==='cancelled')return 'Cancelada';
  return bill.dueDate<todayISO()?'Em atraso':'Pendente';
}
function billsCenterHTML(){
  const summary=VidaBillV4.summary(db,todayISO());
  const bills=[...db.bills].sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate))||String(a.id).localeCompare(String(b.id)));
  const row=b=>{
    const status=billStatusLabel(b), cls=status==='Em atraso'?'late':status==='Pendente'?'pending':status==='Baixada'?'settled':'cancelled';
    const kind=b.kind==='receivable'?'A receber':'A pagar', amountSign=b.kind==='receivable'?'+':'−';
    return `<div class="recurring-row bill-row" data-bill-id="${esc(b.id)}">
      <div><strong>${esc(b.description)}</strong><small>${kind} · ${esc(fmtMoney(b.amount))} · vence ${esc(displayDateBR(b.dueDate))} · ${esc(accountLabel(b.accountId))}</small><small><span class="bill-status ${cls}">${esc(status)}</span>${b.status==='settled'&&b.settledDate?` · baixa em ${esc(displayDateBR(b.settledDate))}`:''}</small></div>
      <div class="bill-actions">
        <button class="btn small ghost" type="button" data-bill-edit="${esc(b.id)}">Editar</button>
        ${b.status==='pending'?`<button class="btn small primary" type="button" data-bill-settle="${esc(b.id)}" aria-label="Baixar ${esc(b.description)}">${b.kind==='receivable'?'Receber':'Pagar'}</button><button class="btn small ghost" type="button" data-bill-cancel="${esc(b.id)}">Cancelar</button>`:''}
        ${b.status!=='pending'?`<button class="btn small ghost" type="button" data-bill-reopen="${esc(b.id)}" aria-label="Reabrir ${esc(b.description)}">Reabrir</button>`:''}
        <button class="btn small danger" type="button" data-bill-delete="${esc(b.id)}" aria-label="Excluir ${esc(b.description)}">Excluir</button>
      </div>
    </div>`;
  };
  return `<section aria-label="Contas avulsas a pagar e receber">
    <div class="card tiles recurring-metrics">
      <div class="tile down"><span class="tile-label">A pagar pendente (no prazo)</span><strong class="tile-value">${esc(fmtMoney(summary.open.payable))}</strong></div>
      <div class="tile"><span class="tile-label">A receber pendente (no prazo)</span><strong class="tile-value">${esc(fmtMoney(summary.open.receivable))}</strong></div>
      <div class="tile down"><span class="tile-label">Em atraso a pagar</span><strong class="tile-value">${esc(fmtMoney(summary.late.payable))}</strong></div>
      <div class="tile"><span class="tile-label">Em atraso a receber</span><strong class="tile-value">${esc(fmtMoney(summary.late.receivable))}</strong></div>
    </div>
    <p class="hint">Contas avulsas ficam separadas dos lançamentos efetivos: saldos, relatórios e projeções não são alterados automaticamente. Baixar registra apenas a situação da conta; se o pagamento ou recebimento já ocorreu, lance a movimentação no extrato.</p>
    <div class="recurring-toolbar"><button class="btn primary" type="button" data-bill-new="payable">${icon('plus')}Nova conta avulsa</button><span class="hint" role="status">${summary.pending} pendente(s) · ${summary.lateCount} em atraso</span></div>
    <div class="card">${bills.length?bills.map(row).join(''):'<div class="empty compact"><p>Nenhuma conta avulsa a pagar ou receber. Ela não gera lançamento nem altera saldos ao ser baixada.</p></div>'}</div>
  </section>`;
}
function openBillSheet(id){
  const existing=id?db.bills.find(b=>b.id===id):null;
  const today=todayISO();
  openSheet(`${sheetHead(existing?'Editar conta avulsa':'Nova conta avulsa')}
    <p class="sheet-lead">Fica separada de lançamentos efetivos. Não altera saldos, relatórios nem projeções.</p>
    <div class="form-row"><label class="field-label" for="bill-kind">Tipo</label><select class="input" id="bill-kind" ${existing&&['settled','cancelled'].includes(existing.status)?'disabled':''}><option value="payable" ${(existing?.kind||'payable')==='payable'?'selected':''}>Conta a pagar</option><option value="receivable" ${existing?.kind==='receivable'?'selected':''}>Conta a receber</option></select></div>
    <div class="form-row"><label class="field-label" for="bill-description">Descrição</label><input class="input" id="bill-description" maxlength="80" autocomplete="off" value="${esc(existing?.description||'')}"></div>
    <div class="form-row two"><div><label class="field-label" for="bill-amount">Valor (R$)</label><input class="input" id="bill-amount" inputmode="decimal" autocomplete="off" value="${existing?esc(amountToInput(existing.amount)):''}"></div><div><label class="field-label" for="bill-due">Vencimento</label><input class="input" id="bill-due" type="date" value="${esc(existing?.dueDate||today)}"></div></div>
    <div class="form-row"><label class="field-label" for="bill-account">Conta</label><select class="input" id="bill-account">${accountOptionsHTML(existing?.accountId||quickEntryDefaults().accountId||db.accounts[0]?.id)}</select></div>
    ${existing?`<p class="hint">Situação atual: ${esc(billStatusLabel(existing))}. Para baixar, use o botão na lista.</p>`:''}
    <div class="form-actions"><button class="btn ghost" type="button" data-close="1">Cancelar</button><button class="btn primary" type="button" id="bill-save">Salvar</button></div>`,{onMount(sh){
      const q=sel=>sh.querySelector('#'+sel);
      q('bill-save').onclick=()=>{
        try{
          const fields={description:q('bill-description').value.trim(),kind:q('bill-kind').value,amount:parseMoneyField(q('bill-amount').value),dueDate:q('bill-due').value,accountId:q('bill-account').value,status:existing?existing.status:'pending',settledDate:existing?existing.settledDate:null};
          if(existing&&['settled','cancelled'].includes(existing.status))fields.kind=existing.kind;
          const cmds=existing?VidaBillV4.edit(db,existing.id,fields):VidaBillV4.create(db,uid(),fields);
          performOperationalPlan(cmds,()=>{closeSheet(true);refresh();toast(existing?'Conta avulsa atualizada':'Conta avulsa salva');});
        }catch(e){toast(e.message);}
      };
    }});
}
function openBillSettleSheet(id,forCancel=false){
  const bill=db.bills.find(b=>b.id===id);if(!bill){toast('Conta avulsa não encontrada');return;}
  if(forCancel){
    confirmSheet({title:'Cancelar conta avulsa',message:`Cancelar "${bill.description}"? Nenhum lançamento efetivo será alterado.`,confirmLabel:'Cancelar conta',danger:true,onConfirm(){try{performOperationalPlan(VidaBillV4.cancel(db,bill.id),()=>{refresh();toast('Conta avulsa cancelada');});}catch(e){toast(e.message);}}});
    return;
  }
  const label=bill.kind==='receivable'?'Receber':'Pagar';
  openSheet(`${sheetHead(label+' conta avulsa')}
    <p>${esc(bill.description)} · ${esc(fmtMoney(bill.amount))} · vence ${esc(displayDateBR(bill.dueDate))}</p>
    <div class="form-row"><label class="field-label" for="bill-settle-date">Data da baixa</label><input class="input" id="bill-settle-date" type="date" value="${todayISO()}"></div>
    <p class="hint">A baixa registra apenas a situação da conta avulsa. Nenhum lançamento efetivo é criado e o saldo da conta não muda. Se o movimento já ocorreu, registre-o separadamente no extrato.</p>
    <p class="hint"><button class="link-btn" type="button" data-bill-quick="${bill.kind==='receivable'?'income':'expense'}">Já ocorreu? Lançar movimentação no extrato ${icon('chevron-right')}</button></p>
    <div class="form-actions"><button class="btn ghost" type="button" data-close="1">Cancelar</button><button class="btn primary" type="button" id="bill-settle-save">${label} (marcar baixada)</button></div>`,{onMount(sh){
      sh.querySelector('#bill-settle-save').onclick=()=>{try{performOperationalPlan(VidaBillV4.settle(db,bill.id,sh.querySelector('#bill-settle-date').value),()=>{closeSheet(true);state.billSuccess={label:'Baixa da conta avulsa',kind:bill.kind};refresh();});}catch(e){toast(e.message);}};
    }});
}
function handleBillsClick(e){
  if(ISOLATED_V5_APP)return false;
  if(e.target.closest('[data-bill-new]')){openBillSheet();return true;}
  const edit=e.target.closest('[data-bill-edit]');if(edit){openBillSheet(edit.dataset.billEdit);return true;}
  const settle=e.target.closest('[data-bill-settle]');if(settle){openBillSettleSheet(settle.dataset.billSettle);return true;}
  const cancel=e.target.closest('[data-bill-cancel]');if(cancel){openBillSettleSheet(cancel.dataset.billCancel,true);return true;}
  const reopen=e.target.closest('[data-bill-reopen]');if(reopen){try{performOperationalPlan(VidaBillV4.reopen(db,reopen.dataset.billReopen),()=>{refresh();toast('Conta avulsa reaberta');});}catch(err){toast(err.message);}return true;}
  const del=e.target.closest('[data-bill-delete]');if(del){const bill=db.bills.find(b=>b.id===del.dataset.billDelete);if(!bill)return true;confirmSheet({title:'Excluir conta avulsa',message:`Excluir "${bill.description}"? Nenhum lançamento efetivo será alterado.`,confirmLabel:'Excluir',danger:true,onConfirm(){try{performOperationalPlan(VidaOperationalPlan.remove(db,'bills',bill.id),()=>{refresh();toast('Conta avulsa excluída');});}catch(err){toast(err.message);}}});return true;}
  return false;
}

function pendingRecurringHTML() {
  try { const n=VidaOperationalPlan.recurring(db,todayISO(),{deterministic:true}).length;
    return n ? `<button class="btn ghost block" type="button" data-review-recurring>Revisar ${n} lançamento(s) recorrente(s) pendente(s)</button>` : '';
  } catch(e) { return '<p class="hint">Não foi possível verificar as recorrências.</p>'; }
}
function reviewPendingRecurring() {
  if (ISOLATED_V5_APP && globalThis.VidaV5Panels?.canNavigate?.()===false) { toast('Salve ou descarte o rascunho antes de revisar recorrências'); return; }
  try { const commands=VidaOperationalPlan.recurring(db,todayISO(),{deterministic:true});
    if(!commands.length){toast('Nenhuma recorrência pendente');return;}
    return performOperationalPlan(commands,()=>{refresh();toast('Recorrências registradas');});
  } catch(e) { toast(e.message); }
}

function materializeRules() {
  try {
    const commands=[...VidaOperationalPlan.recurring(db,todayISO(),{uid}),...(!ISOLATED_V5_APP?VidaRecurringV4.automatic(db,todayISO()):[])];
    if(commands.length) return commitOperationalPlan(commands);
    return true;
  } catch(e) { toast(e.message); return false; }
}

/* ---------- render ---------- */

// Detecta candidatos legados; não prova duplicidade nem reclassifica dados.
function possibleLegacyCardPayments() {
  const cards = db.accounts.filter(a=>a.type==='credit');
  if (ISOLATED_V5_APP && !cards.length) return [];
  return db.transactions.filter(t=>{
    if (t.type !== 'expense' || getAccount(t.accountId)?.type === 'credit') return false;
    const note = normalizeText(t.note);
    return /\bfaturas?\b/.test(note) && (/\b(cartao|cartoes|credito)\b/.test(note) || assistantAccountMatches(note,cards).length > 0);
  }).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
}

// Filtros efêmeros: a central não cria configuração nem modifica lançamentos.
const financeReviewView = { filter: 'all', limit: 40 };
const financeReviewLabels = {
  invalidAmount: 'Valor inválido', invalidDate: 'Data inválida', invalidAccount: 'Conta inválida',
  invalidCategory: 'Categoria incompatível', invalidType: 'Tipo inválido',
  duplicateId: 'Identificador ausente ou repetido', invalidRefund: 'Devolução vinculada inconsistente', legacy: 'Possível pagamento de fatura'
};
function financialReviewReport() {
  const {counts, rows} = financeIntegrityReport(true);
  const legacy = new Set(possibleLegacyCardPayments());
  const candidates = rows.map(row => ({...row, issues: legacy.has(row.tx) ? [...row.issues, 'legacy'] : row.issues}))
    .filter(row => row.issues.length);
  return { counts: {...counts, legacy: legacy.size}, rows: candidates };
}
function finReviewHTML() {
  const report = financialReviewReport();
  const filter = financeReviewView.filter;
  const rows = report.rows.filter(row => filter === 'all' || row.issues.includes(filter));
  const shown = rows.slice(0, financeReviewView.limit);
  return `<section class="card financial-review">
    <h2>Revisão financeira</h2>
    <p class="hint">Confira os registros sinalizados. Nenhuma correção é automática. Possíveis pagamentos de fatura são indícios, não duplicidades comprovadas.</p>
    <p role="status"><strong>${report.rows.length}</strong> lançamento(s) para revisar de ${db.transactions.length}.</p>
    <div class="chips" aria-label="Filtrar diagnóstico">
      ${[['all','Todos'],...Object.entries(financeReviewLabels)].map(([key,label])=>`<button type="button" class="chip ${filter===key?'active':''}" data-fin-review-filter="${key}" aria-pressed="${filter===key}">${esc(label)} · ${key==='all'?report.rows.length:report.rows.filter(row=>row.issues.includes(key)).length}</button>`).join('')}
    </div>
    <p class="hint">IDs repetidos: todos os registros envolvidos aparecem; não é seguro abrir um deles por identificador. Faça backup e confira a origem antes de corrigir.</p>
    ${shown.map(({tx,issues,editable})=>`<div class="list-row">
        <div class="list-row-main">
          <strong class="list-row-title">${esc(String(tx.note || 'Sem descrição'))}</strong>
          <span class="list-row-sub">${esc(String(tx.date ?? 'Sem data'))} · ${Number.isSafeInteger(Number(tx.amount))?esc(fmtMoney(Number(tx.amount))):esc(String(tx.amount ?? 'Sem valor'))}</span>
          <span class="list-row-sub">Conta: ${esc(String(getAccount(tx.accountId)?.name || tx.accountId || 'Ausente'))} · ID: ${esc(String(tx.id ?? 'Ausente'))}</span>
          <span class="list-row-sub">${issues.map(key=>esc(financeReviewLabels[key])).join(' · ')}</span>
          ${editable?`<button class="btn ghost" type="button" data-fin-review-edit="${esc(tx.id)}">Abrir lançamento</button>`:'<span class="hint">Edição direta bloqueada por ID ambíguo.</span>'}
        </div>
      </div>`).join('') || '<p class="hint">Nenhum lançamento sinalizado neste filtro.</p>'}
    ${rows.length>shown.length?`<button class="btn ghost block" type="button" data-fin-review-more>Ver mais (${rows.length-shown.length})</button>`:''}
  </section>`;
}
// V4: the daily workflow stays visible; secondary sections keep their original route.
const FIN_PRIMARY_SECTIONS = [['resumo','Resumo','Resumo'],['transacoes','Transações','Extrato'],['recorrencias','Recorrências','Fixas'],['fechamentos','Fechamentos','Fechar']];
function financeSecondarySections(){
  return [
    ['Acompanhamento',[['contas','Contas avulsas','list']]],
    ['Planejamento',[['orcamentos','Orçamentos','wallet'],['metas','Metas','target'],['projecao','Projeção','chart']]],
    ['Análise', [...(typeof finIntelligenceHTML==='function'?[['inteligencia','Inteligência','chart']]:[]),['revisao','Revisão','check']]]
  ];
}
function openFinanceSectionsSheet(trigger){
  if(ISOLATED_V5_APP)return;
  const groups=financeSecondarySections();
  trigger?.focus();
  openSheet(`${sheetHead('Mais em Finanças')}
    <div class="fin-section-menu">
      ${groups.map(([label,items])=>`<section><h3>${esc(label)}</h3>${items.map(([key,name,ic])=>`<button type="button" class="list-row-btn fin-section-choice" data-fin-section="${key}" ${state.finTab===key?'aria-current="page"':''}>${icon(ic)}<span>${esc(name)}</span>${icon(state.finTab===key?'check':'chevron-right')}</button>`).join('')}</section>`).join('')}
      <section><h3>Configurações</h3><button type="button" class="list-row-btn fin-section-choice" data-fin-section="settings">${icon('settings')}<span>Ajustes</span>${icon('chevron-right')}</button></section>
    </div>`,{onMount(sh){
      sh.addEventListener('click',e=>{
        const b=e.target.closest('[data-fin-section]');if(!b)return;
        const key=b.dataset.finSection;
        if(key==='settings'){closeSheet(true);openSettingsSheet();return;}
        if(!groups.some(([,items])=>items.some(([id])=>id===key)))return;
        closeSheet(true);state.finTab=key;renderFinance();
        document.getElementById('fin-tab-'+key)?.focus();
      });
    }});
}
function renderFinance() {
  const el = document.getElementById('view-finance');
  if (!el) return;
  const integrity = financeIntegrityReport();
  const hasIssues = Object.values(integrity).some((count) => count > 0);
  const reviewLink = !ISOLATED_V5_APP ? '<button class="btn ghost block" type="button" data-fintab="revisao">Abrir revisão financeira</button>' : '';
  const warning = hasIssues && state.finTab !== 'revisao' ? '<div class="card finance-integrity" role="status"><strong>Há lançamentos que precisam de revisão.</strong><p>Verifique valores, datas, contas e categorias. Nenhum histórico foi alterado automaticamente. Saldos e projeções podem estar incompletos.</p>'+reviewLink+'</div>' : '';
  const legacy = possibleLegacyCardPayments();
  const legacyWarning = legacy.length && state.finTab !== 'revisao' ? `<div class="card finance-integrity" role="status"><strong>${legacy.length} possível(is) pagamento(s) de cartão registrado(s) como despesa</strong><p>Confira os candidatos antes de corrigir. O texto não comprova duplicidade e nenhum registro foi modificado.</p>
    ${!ISOLATED_V5_APP ? reviewLink : legacy.slice(0,5).map(t=>`<button class="list-row-btn" type="button" data-tx-id="${esc(t.id)}"><span class="list-row-main"><span class="list-row-title">${esc(t.note || 'Pagamento')}</span><span class="list-row-sub">${esc(humanDate(t.date))} · ${esc(fmtMoney(t.amount))}</span></span>${icon('chevron-right')}</button>`).join('')}
    ${ISOLATED_V5_APP && legacy.length>5 ? '<p>Há outros candidatos no histórico de transações.</p>' : ''}</div>` : '';
  const tabs = [['resumo', 'Resumo'], ['transacoes', 'Transações'], ['orcamentos', 'Orçamentos'], ['metas', 'Metas'], ['fechamentos', 'Fechamentos'], ['projecao', 'Projeção']];
  if (!ISOLATED_V5_APP) tabs.push(['recorrencias','Recorrências']);
  if (!ISOLATED_V5_APP && typeof finIntelligenceHTML === 'function') tabs.splice(1,0,['inteligencia','Inteligência']);
  if (!ISOLATED_V5_APP) tabs.splice(tabs.length-1,0,['recorrencias','Recorrências'],['revisao','Revisão']);
  if (ISOLATED_V5_APP) tabs.push(['cartoes','Cartões'],['faturas','Faturas']);
  const secondaryItems=financeSecondarySections().flatMap(([,items])=>items);
  const secondaryIds=secondaryItems.map(([id])=>id);
  if(!ISOLATED_V5_APP&&!tabs.some(([id])=>id===state.finTab)&&!secondaryIds.includes(state.finTab))state.finTab='resumo';
  else if(ISOLATED_V5_APP&&!tabs.some(([id])=>id===state.finTab))state.finTab='resumo';
  const activeSecondary=!ISOLATED_V5_APP&&!FIN_PRIMARY_SECTIONS.some(([id])=>id===state.finTab)?(tabs.find(([id])=>id===state.finTab)||(secondaryIds.includes(state.finTab)?[state.finTab,financeSecondarySections().flatMap(([,items])=>items).find(([id])=>id===state.finTab)?.[1]||state.finTab]:null)):null;
  const visibleTabs=ISOLATED_V5_APP?tabs:[...FIN_PRIMARY_SECTIONS,...(activeSecondary?[activeSecondary]:[])];
  el.innerHTML = `
    <div class="page-head">
      <div>
        <p class="eyebrow">${icon('wallet')} Finanças</p>
        <h1>Seu dinheiro</h1>
      </div>
      <button class="icon-btn" type="button" data-fin-act="settings" aria-label="Ajustes">${icon('settings')}</button>
    </div>
    ${warning}
    ${legacyWarning}
    ${ISOLATED_V5_APP && !['cartoes','faturas'].includes(state.finTab) ? pendingRecurringHTML() : ''}
    ${!ISOLATED_V5_APP?'<div class="fin-compact-nav">':''}
    <div class="seg" id="fin-seg" role="tablist" aria-label="Seções financeiras">
      ${visibleTabs.map(([k,l,short])=>`<button class="seg-btn ${state.finTab===k?'active':''} ${activeSecondary?.[0]===k?'fin-secondary-tab':''}" id="fin-tab-${k}" role="tab" aria-label="${esc(l)}" aria-selected="${state.finTab===k}" aria-controls="fin-body" tabindex="${state.finTab===k?'0':'-1'}" type="button" data-fintab="${k}">${short?`<span class="fin-tab-full">${l}</span><span class="fin-tab-short" aria-hidden="true">${short}</span>`:l}</button>`).join('')}
    </div>
    ${!ISOLATED_V5_APP?`<button class="btn ghost fin-more-btn ${activeSecondary?'active':''}" type="button" data-fin-more aria-haspopup="dialog" aria-label="Mais opções financeiras">Mais ${icon('chevron-down')}</button></div>`:''}
    <div id="fin-body" role="tabpanel" aria-labelledby="fin-tab-${state.finTab}" tabindex="0"></div>`;
  el.onclick = onFinanceClick;
  el.oninput = onFinanceInput;
  el.onchange = onFinanceInput;
  el.onkeydown = onFinanceKeydown;
  renderFinBody();
  const selected = el.querySelector('[role="tab"][aria-selected="true"]');
  const seg = el.querySelector('#fin-seg');
  if (selected && seg) {
    const bounds = seg.getBoundingClientRect(), tab = selected.getBoundingClientRect();
    if (tab.left < bounds.left) seg.scrollLeft += tab.left - bounds.left;
    else if (tab.right > bounds.right) seg.scrollLeft += tab.right - bounds.right;
  }
}

function onFinanceKeydown(e) {
  const tab = e.target.closest('[role="tab"][data-fintab]');
  if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = $$('#fin-seg [role="tab"]');
  const index = tabs.indexOf(tab);
  const next = e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs[tabs.length - 1]
    : tabs[(index + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  e.preventDefault();
  if (ISOLATED_V5_APP && globalThis.VidaV5Panels?.canNavigate?.()===false) { toast('Salve ou descarte o rascunho primeiro'); return; }
  state.finTab = next.dataset.fintab;
  renderFinance();
  $(`#fin-tab-${state.finTab}`)?.focus();
}

function renderFinBody() {
  const body = document.getElementById('fin-body');
  if (!body) return;
  if (ISOLATED_V5_APP && ['cartoes','faturas'].includes(state.finTab)) { globalThis.VidaV5Panels.mount(body,state.finTab); return; }
  if (state.finTab === 'resumo') body.innerHTML = finResumoHTML();
  else if (state.finTab === 'inteligencia' && !ISOLATED_V5_APP && typeof finIntelligenceHTML === 'function') body.innerHTML = finIntelligenceHTML();
  else if (state.finTab === 'revisao' && !ISOLATED_V5_APP) body.innerHTML = finReviewHTML();
  else if (state.finTab === 'recorrencias' && !ISOLATED_V5_APP) body.innerHTML = recurringCenterHTML();
  else if (state.finTab === 'contas' && !ISOLATED_V5_APP) body.innerHTML = billsCenterHTML();
  else if (state.finTab === 'transacoes') body.innerHTML = finTransacoesHTML();
  else if (state.finTab === 'orcamentos') body.innerHTML = finOrcamentosHTML();
  else if (state.finTab === 'metas') body.innerHTML = finMetasHTML();
  else if (state.finTab === 'projecao') body.innerHTML = finCashProjectionHTML();
  else { body.innerHTML = finClosingsHTML(); if(!ISOLATED_V5_APP)applyClosingFilter(); }
}

function onFinanceClick(e) {
  const moreBtn = e.target.closest('[data-fin-more]');
  if(moreBtn&&!ISOLATED_V5_APP){openFinanceSectionsSheet(moreBtn);return;}
  if (!ISOLATED_V5_APP && e.target.closest('[data-bill-quick]')) { openTransactionSheet({ type: e.target.closest('[data-bill-quick]').dataset.billQuick }); return; }
  if (!ISOLATED_V5_APP && handleBillsClick(e)) return;
  if (!ISOLATED_V5_APP && handleRecurringClick(e)) return;
  if (!ISOLATED_V5_APP && state.finTab === 'revisao') {
    const filter = e.target.closest('[data-fin-review-filter]');
    if (filter) {
      const key = filter.dataset.finReviewFilter;
      if (key === 'all' || Object.hasOwn(financeReviewLabels,key)) {
        financeReviewView.filter = key; financeReviewView.limit = 40; renderFinBody();
        [...document.querySelectorAll('[data-fin-review-filter]')].find(b=>b.dataset.finReviewFilter===key)?.focus();
      }
      return;
    }
    if (e.target.closest('[data-fin-review-more]')) { financeReviewView.limit += 40; renderFinBody(); return; }
    const edit = e.target.closest('[data-fin-review-edit]');
    if (edit) {
      const id = edit.dataset.finReviewEdit;
      if (financialReviewReport().rows.some(row=>row.editable && row.tx.id===id)) openTransactionSheet({id});
      else { toast('Registro ambíguo ou não encontrado. Atualize a revisão.'); renderFinBody(); }
      return;
    }
  }
  if (!ISOLATED_V5_APP && typeof insightFinanceClick === 'function' && insightFinanceClick(e)) return;
  if (ISOLATED_V5_APP && e.target.closest('[data-review-recurring]')) { reviewPendingRecurring(); return; }
  if (ISOLATED_V5_APP && e.target.closest('#cards-lab,#invoices-lab')) return;
  const tabBtn = e.target.closest('[data-fintab]');
  if (tabBtn) { if (ISOLATED_V5_APP && globalThis.VidaV5Panels?.canNavigate?.()===false) { toast('Salve ou descarte o rascunho primeiro'); return; } const keyboardTab=tabBtn.getAttribute('role')==='tab';state.finTab = tabBtn.dataset.fintab; renderFinance(); if(keyboardTab&&!ISOLATED_V5_APP)document.getElementById('fin-tab-'+state.finTab)?.focus();return; }
  if(!ISOLATED_V5_APP && e.target.closest('[data-close-preferences]')) { openClosingPreferences(); return; }
  if(!ISOLATED_V5_APP && e.target.closest('[data-close-history]')) { openClosingHistory(); return; }
  const closeSave = e.target.closest('[data-close-save]');
  if (closeSave) { saveDailyClosing(); return; }

  if(!ISOLATED_V5_APP&&e.target.closest('[data-projection-installments]')){openFutureInstallmentsSheet();return;}
  const horizon = e.target.closest('[data-projection-days]');
  if (horizon) {
    state.projectionDays = Number(horizon.dataset.projectionDays) === 90 ? 90 : 30;
    renderFinBody();
    return;
  }

  if (!ISOLATED_V5_APP && state.finTab === 'transacoes') {
    const reconcile=e.target.closest('[data-txn-reconcile]');
    if(reconcile){openTxnReconciliation(reconcile.dataset.txnReconcile);return;}
    if(e.target.closest('[data-txn-daily-balance-toggle]')){toggleTxnDailyBalance();renderFinBody();$('[data-txn-daily-balance-toggle]')?.focus();return;}
    if(e.target.closest('[data-txn-empty-days]')){state.txnShowEmptyDays=!state.txnShowEmptyDays;state.txnDayLimit=31;renderFinBody();$('[data-txn-empty-days]')?.focus();return;}
    if(e.target.closest('[data-txn-more-days]')){state.txnDayLimit=(state.txnDayLimit||31)+31;renderTxnResults();$('[data-txn-more-days]')?.focus();return;}

    if (e.target.closest('[data-txn-period-apply]')) {
      const from = $('#txn-from')?.value, to = $('#txn-to')?.value;
      if (!isValidDateISO(from) || !isValidDateISO(to) || from > to) {
        $('#txn-period-error').textContent = 'Informe um período válido: a data inicial não pode ser posterior à final.';
        return;
      }
      state.txnFrom = from; state.txnTo = to; state.txnVisibleLimit = 60;state.txnDayLimit=31;
      renderFinBody(); $('[data-txn-period-apply]')?.focus(); return;
    }
    if (e.target.closest('[data-txn-period-reset]')) {
      resetTxnPeriod(); state.txnVisibleLimit = 60; renderFinBody(); $('#txn-from')?.focus(); return;
    }
    if (e.target.closest('[data-txn-bulk]')) {openBulkEditSheet();return;}
    if (e.target.closest('[data-txn-favorites]')) {openFavoriteFiltersSheet();return;}
    if (e.target.closest('[data-txn-export-filtered]')) { exportFilteredTransactionsCSV(); return; }
  }
  const more = e.target.closest('[data-txn-more]');
  if (more && !ISOLATED_V5_APP) {
    const previous = state.txnVisibleLimit || 60;
    state.txnVisibleLimit = previous + 60;
    renderTxnResults();
    $$('#txn-list .txn-row')[previous]?.focus({preventScroll: false});
    return;
  }
  const clear = e.target.closest('[data-txn-clear]');
  if (clear && !ISOLATED_V5_APP) {
    state.txnFilter = 'all'; state.txnSearch = ''; state.txnAccount = ''; state.txnCategory = ''; resetTxnPeriod(); state.txnVisibleLimit = 60;
    renderFinBody();
    $('#txn-search')?.focus({preventScroll: true});
    return;
  }
  const filterBtn = e.target.closest('[data-txn-filter]');
  if (filterBtn) {
    state.txnFilter = filterBtn.dataset.txnFilter;
    state.txnVisibleLimit = 60;
    $$('#txn-filters .chip').forEach((c) => {
      c.classList.toggle('active', c === filterBtn);
      if (!ISOLATED_V5_APP) c.setAttribute('aria-pressed', String(c === filterBtn));
    });
    renderTxnResults();
    return;
  }

  const txBtn = e.target.closest('[data-tx-id]');
  if (txBtn) { openTransactionSheet({ id: txBtn.dataset.txId }); return; }

  const catBtn = e.target.closest('[data-budget-cat]');
  if (catBtn) { openBudgetSheet(catBtn.dataset.budgetCat); return; }

  const depBtn = e.target.closest('[data-goal-deposit]');
  if (depBtn) { openDepositSheet(depBtn.dataset.goalDeposit); return; }

  const goalBtn = e.target.closest('[data-goal-edit]');
  if (goalBtn) { openGoalSheet(goalBtn.dataset.goalEdit); return; }

  const accBtn = e.target.closest('[data-acc-edit]');
  if (accBtn) { openAccountSheet(accBtn.dataset.accEdit); return; }

  const templateUse = e.target.closest('[data-template-use]');
  if (templateUse) {
    const templateId = templateUse.dataset.templateUse;
    closeSheet(true);
    openTransactionSheet({ templateId });
    return;
  }
  const templateEdit = e.target.closest('[data-template-edit]');
  if (templateEdit) { openTransactionTemplateSheet(templateEdit.dataset.templateEdit); return; }
  const templateDelete = e.target.closest('[data-template-delete]');
  if (templateDelete) { deleteTransactionTemplate(templateDelete.dataset.templateDelete); return; }

  const actBtn = e.target.closest('[data-fin-act]');
  if (!actBtn) return;
  const act = actBtn.dataset.finAct;
  if (act === 'settings') { if (ISOLATED_V5_APP && globalThis.VidaV5Panels?.canNavigate?.()===false) { toast('Salve ou descarte o rascunho primeiro'); return; } openSettingsSheet(); }
  else if (act === 'categories' && ISOLATED_V5_APP) openSettingsSheet();
  else if (act === 'month-prev') { state.finMonth = monthAdd(state.finMonth, -1); resetTxnPeriod(); state.txnVisibleLimit = 60; renderFinance(); }
  else if (act === 'month-next') { state.finMonth = monthAdd(state.finMonth, 1); resetTxnPeriod(); state.txnVisibleLimit = 60; renderFinance(); }
  else if (act === 'month-today') { state.finMonth = currentMonth(); resetTxnPeriod(); state.txnVisibleLimit = 60; renderFinance(); }
  else if (act === 'accounts') openAccountsSheet();
  else if (act === 'rules') { if(ISOLATED_V5_APP)openRulesSheet();else {state.finTab='recorrencias';renderFinance();} }
  else if (act === 'batch') openBatchSheet();
  else if (act === 'templates') openTransactionTemplatesSheet();
  else if (act === 'new-tx') openTransactionSheet({ type: actBtn.dataset.type || 'expense', date: !ISOLATED_V5_APP && state.finTab === 'transacoes' && txnCustomPeriod() ? (todayISO() >= state.txnFrom && todayISO() <= state.txnTo ? todayISO() : state.txnFrom) : state.finMonth === currentMonth() ? undefined : `${state.finMonth}-01` });
  else if (act === 'new-goal') openGoalSheet();
  else if (act === 'see-tx') { state.finTab = 'transacoes'; renderFinance(); }
  else if (act === 'add-account') openAccountSheet();
  else if (act === 'export-csv') exportTransactionsCSV();
}

function onFinanceInput(e) {
  if (!ISOLATED_V5_APP && typeof insightFinanceInput === 'function' && insightFinanceInput(e)) return;
  if (!ISOLATED_V5_APP && e.target?.id === 'close-filter') { applyClosingFilter(); return; }
  if (e.target && e.target.id === 'fin-close-date') {
    if (!isValidDateISO(e.target.value) || e.target.value > todayISO()) return;
    state.finCloseDate = e.target.value;
    renderFinBody();
    return;
  }
  if (e.target && e.target.matches('[data-close-account]')) {
    updateClosingDifference(e.target);
    return;
  }
  if (e.target && e.target.id === 'txn-search') {
    state.txnSearch = e.target.value;
    state.txnVisibleLimit = 60;
    renderTxnResults();
  } else if (!ISOLATED_V5_APP && e.target?.id === 'txn-account' && e.type === 'change') {
    state.txnAccount = e.target.value;
    state.txnVisibleLimit = 60;
    renderTxnResults();
  } else if (!ISOLATED_V5_APP && e.target?.id === 'txn-category' && e.type === 'change') {
    state.txnCategory = e.target.value; state.txnVisibleLimit = 60; renderTxnResults();
  }
}

function renderTxnResults() {
  const list = document.getElementById('txn-list');
  if (list) list.innerHTML = txnListHTML();
}


// Preferências locais: não integram as coleções V4 nem alteram conferências.
const closingPreferenceKey='vidaplus.closing-preferences.v1';
const closingFrequencies={daily:'Diária',weekly:'Semanal',monthly:'Mensal',manual:'Manual'};
const closingWeekdays=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
function closingPreference(raw){
  const frequency=Object.hasOwn(closingFrequencies,raw?.frequency)?raw.frequency:'daily';
  return {frequency,weekday:Number.isInteger(raw?.weekday)&&raw.weekday>=0&&raw.weekday<=6?raw.weekday:1,
    monthday:Number.isInteger(raw?.monthday)&&raw.monthday>=1&&raw.monthday<=31?raw.monthday:31};
}
function readClosingPreferences(){
  try{const rows=JSON.parse(localStorage.getItem(closingPreferenceKey)||'[]');
    return new Map(Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&typeof r[0]==='string').map(([id,p])=>[id,closingPreference(p)]):[]);
  }catch(_){return new Map();}
}
function closingDue(date,p){
  if(!isValidDateISO(date))return false;
  const d=new Date(date+'T00:00:00Z');
  if(p.frequency==='daily')return true;
  if(p.frequency==='weekly')return d.getUTCDay()===p.weekday;
  if(p.frequency==='monthly')return d.getUTCDate()===Math.min(p.monthday,daysInMonth(date.slice(0,7)));
  return false;
}
function closingFrequencyLabel(p){
  return closingFrequencies[p.frequency]+(p.frequency==='weekly'?' · '+closingWeekdays[p.weekday]:p.frequency==='monthly'?' · '+(p.monthday===31?'fim do mês':'dia '+p.monthday):'');
}
function applyClosingFilter(){
  const filter=$('#close-filter');if(!filter)return;
  const date=state.finCloseDate||todayISO(), prefs=readClosingPreferences(), balances=accountBalancesAt(date);
  const records=new Map(db.accountClosings.map(r=>[r.id,r]));
  let visible=0, due=0, dueRecorded=0;
  for(const row of $$('[data-close-status]')){
    const id=row.dataset.accountId, p=closingPreference(prefs.get(id)), record=records.get('close:'+date+':'+id);
    const scheduled=closingDue(date,p), mismatch=!!record&&Number(record.balance)!==balances.get(id);
    if(scheduled){due++;if(record)dueRecorded++;}
    row.querySelector('[data-close-frequency]').textContent=closingFrequencyLabel(p)+(scheduled?' · prevista na data':' · fora da programação');
    row.hidden=!(filter.value==='all'||filter.value==='pending'&&scheduled&&!record||filter.value==='recorded'&&!!record||filter.value==='mismatch'&&mismatch||filter.value==='unscheduled'&&!scheduled&&!record);
    if(!row.hidden)visible++;
  }
  $('#close-filter-status').textContent=dueRecorded+' de '+due+' contas previstas registradas · '+visible+' exibida(s).'+(!visible?' Nenhuma conta neste filtro.':'');
}
function openClosingPreferences(){
  const prefs=readClosingPreferences();
  openSheet(`${sheetHead('Frequência de conferência')}
    <p class="hint">Preferências deste dispositivo, aplicadas à data selecionada. Contas novas são diárias; manual não gera pendência. Dias 29–31 são ajustados ao fim de meses mais curtos. Nenhuma conta é fechada automaticamente.</p>
    <div class="close-account-list">${db.accounts.map(a=>{const p=closingPreference(prefs.get(a.id));return `<div class="close-account" data-close-pref="${esc(a.id)}">
      <strong>${esc(a.name)}</strong><label class="field-label">Frequência<select class="input" data-pref-frequency>${Object.entries(closingFrequencies).map(([v,l])=>`<option value="${v}" ${p.frequency===v?'selected':''}>${l}</option>`).join('')}</select></label>
      <label class="field-label" data-pref-week ${p.frequency==='weekly'?'':'hidden'}>Dia da semana<select class="input" data-pref-weekday>${closingWeekdays.map((l,i)=>`<option value="${i}" ${p.weekday===i?'selected':''}>${l}</option>`).join('')}</select></label>
      <label class="field-label" data-pref-month ${p.frequency==='monthly'?'':'hidden'}>Dia do mês<select class="input" data-pref-monthday>${Array.from({length:31},(_,i)=>`<option value="${i+1}" ${p.monthday===i+1?'selected':''}>${i===30?'Fim do mês':i+1}</option>`).join('')}</select></label></div>`;}).join('')}</div>
    <button class="btn primary block" type="button" id="close-pref-save">Salvar preferências</button>`,{onMount(sh){
    sh.addEventListener('change',e=>{if(!e.target.matches('[data-pref-frequency]'))return;const row=e.target.closest('[data-close-pref]');row.querySelector('[data-pref-week]').hidden=e.target.value!=='weekly';row.querySelector('[data-pref-month]').hidden=e.target.value!=='monthly';});
    sh.querySelector('#close-pref-save').onclick=()=>{
      const rows=$$('[data-close-pref]',sh).map(row=>[row.dataset.closePref,closingPreference({frequency:row.querySelector('[data-pref-frequency]').value,weekday:Number(row.querySelector('[data-pref-weekday]').value),monthday:Number(row.querySelector('[data-pref-monthday]').value)})]);
      if(rows.length!==db.accounts.length||rows.some(([id])=>!getAccount(id))){toast('Contas alteradas. Reabra as preferências.');return;}
      try{localStorage.setItem(closingPreferenceKey,JSON.stringify(rows));}catch(_){toast('Não foi possível salvar neste dispositivo.');return;}
      closeSheet(true);applyClosingFilter();toast('Preferências salvas neste dispositivo');
    };
  }});
}
function openClosingHistory(){
  const month=(state.finCloseDate||todayISO()).slice(0,7);
  openSheet(`${sheetHead('Histórico de conferências')}
    <p class="hint">Saldos registrados por data. O saldo calculado e a diferença refletem os lançamentos atuais, não uma fotografia antiga.</p>
    <label class="field-label">Mês<input class="input" type="month" id="close-history-month" value="${esc(month)}"></label>
    <label class="field-label">Conta<select class="input" id="close-history-account"><option value="">Todas</option>${db.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label>
    <div id="close-history-rows"></div><button class="btn ghost block" type="button" id="close-history-more" hidden>Ver mais</button>`,{onMount(sh){
    let limit=30;
    const render=()=>{
      const mk=sh.querySelector('#close-history-month').value,id=sh.querySelector('#close-history-account').value;
      const rows=db.accountClosings.filter(r=>isValidDateISO(r.date)&&r.date.slice(0,7)===mk&&(!id||r.accountId===id)).sort((a,b)=>b.date.localeCompare(a.date)||String(a.accountId).localeCompare(String(b.accountId)));
      sh.querySelector('#close-history-rows').innerHTML=rows.slice(0,limit).map(r=>{const a=getAccount(r.accountId),expected=a?accountBalanceAt(a,r.date):null;return `<div class="list-row"><div><strong>${esc(a?.name||'Conta removida')}</strong><div class="row-sub">${esc(displayDateBR(r.date))} · ${expected===null?'Calculado indisponível':Number(r.balance)===expected?'Conferido':'Diferença: '+esc(fmtMoney(Number(r.balance)-expected))}</div></div><div><b>${esc(fmtMoney(Number(r.balance)))}</b>${expected===null?'':`<div class="row-sub">Calculado: ${esc(fmtMoney(expected))}</div>`}</div></div>`;}).join('')||'<p class="hint">Nenhuma conferência registrada neste período.</p>';
      sh.querySelector('#close-history-more').hidden=rows.length<=limit;
    };
    sh.addEventListener('change',e=>{if(e.target.matches('#close-history-month,#close-history-account')){limit=30;render();}});
    sh.querySelector('#close-history-more').onclick=()=>{limit+=30;render();};render();
  }});
}

function finClosingsHTML() {
  const date = state.finCloseDate || todayISO();
  const mk = state.finMonth || currentMonth();
  const balances = accountBalancesAt(date);
  const closings = new Map(db.accountClosings.map((record) => [record.id, record]));
  const prefs = !ISOLATED_V5_APP?readClosingPreferences():new Map();
  const recordedCount = db.accounts.filter(a => closings.has('close:'+date+':'+a.id)).length;
  return `<section class="card close-card daily-close">
    <div class="section-head"><div><p class="eyebrow">Conferência por banco</p><h2>Fechamento diário</h2></div></div>
    <p class="hint">${ISOLATED_V5_APP?'Informe o saldo real de cada conta no fim do dia. Compare com o saldo calculado pelos lançamentos até essa data.':'Preencha somente as contas que deseja conferir hoje. Deixe as demais em branco. Informe 0,00 apenas se o saldo realmente for zero.'}</p>
    ${!ISOLATED_V5_APP?`<p class="hint" role="status">${recordedCount} de ${db.accounts.length} contas com saldo registrado nesta data · ${recordedCount===db.accounts.length&&db.accounts.length?'Completo':recordedCount?'Parcial':'Pendente'}</p>`:''}
    <label class="field-label" for="fin-close-date">Data da conferência · ${esc(displayDateBR(date))}</label>
    <input class="input" id="fin-close-date" lang="pt-BR" type="date" value="${esc(date)}" max="${todayISO()}">
    ${!ISOLATED_V5_APP?`<div class="close-toolbar"><label class="field-label">Exibir<select class="input" id="close-filter"><option value="all">Todas as contas</option><option value="pending">Pendentes previstas</option><option value="recorded">Registradas</option><option value="mismatch">Divergentes</option><option value="unscheduled">Fora da programação</option></select></label><button class="btn ghost" type="button" data-close-preferences>Frequência</button><button class="btn ghost" type="button" data-close-history>Histórico</button></div><p class="hint" id="close-filter-status" role="status"></p>`:''}
    <div class="close-account-list">${db.accounts.map((a) => {
      const id = `close:${date}:${a.id}`;
      const record = closings.get(id);
      const expected = balances.get(a.id);
      const actual = record ? Number(record.balance) : null;
      const diff = actual == null ? null : actual - expected;
      return `<div class="close-account" data-account-id="${esc(a.id)}" ${!ISOLATED_V5_APP?'data-close-status':''}>
        <div class="close-account-head"><strong>${esc(a.name)}</strong><span class="row-sub">${esc(accountTypeLabel(a.type))}${!ISOLATED_V5_APP?' · <span data-close-frequency>'+esc(closingFrequencyLabel(closingPreference(prefs.get(a.id))))+'</span>':''}</span></div>
        <label class="field-label" for="close-balance-${esc(a.id)}">Saldo real no dia</label>
        <input class="input" id="close-balance-${esc(a.id)}" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${record ? esc(amountToInput(actual)) : ''}" data-close-account="${esc(a.id)}" aria-describedby="close-diff-${esc(a.id)}">
        <div class="close-compare"><span>Saldo calculado: <b>${esc(fmtMoney(expected))}</b></span><span id="close-diff-${esc(a.id)}" aria-live="polite" class="close-diff ${diff == null ? '' : diff === 0 ? 'match' : 'mismatch'}">${diff == null ? (ISOLATED_V5_APP?'Informe o saldo para comparar':'Não conferida') : diff === 0 ? 'Conferido' : `Diferença: ${esc(fmtMoney(diff))}`}</span></div>
      </div>`;
    }).join('')}</div>
    <button class="btn primary block" type="button" data-close-save>${ISOLATED_V5_APP?'Salvar fechamento do dia':'Salvar saldos informados'}</button>
    ${!ISOLATED_V5_APP?'<p class="hint">Campos vazios preservam os saldos anteriores. Salvar inclui os campos preenchidos em todos os filtros, inclusive os ocultos.</p>':''}
    <p class="hint close-note">Uma diferença aponta a conta e o valor a revisar. O app não identifica qual lançamento está faltando sem importar o extrato; nenhum lançamento será criado automaticamente.</p>
  </section>
  <section class="card close-card monthly-close">
    <div class="section-head"><div><p class="eyebrow">Visão comparativa</p><h2>Fechamento mensal</h2></div></div>
    ${finMonthNavHTML()}
    ${monthlyComparisonHTML(mk)}
  </section>`;
}

function projectionOpeningBalance(account, today, calculated) {
  const latest = db.accountClosings
    .filter((c) => c.accountId === account.id && c.date && c.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!latest) return calculated?.get(account.id) ?? accountBalanceAt(account, today);
  let balance = Number(latest.balance) || 0;
  for (const tx of db.transactions) {
    if (!tx.date || tx.date <= latest.date || tx.date > today) continue;
    const amount = Number(tx.amount);
    if (!Number.isSafeInteger(amount)) continue;
    if (tx.type === 'income' && tx.accountId === account.id) balance += amount;
    else if (tx.type === 'expense' && tx.accountId === account.id) balance -= amount;
    else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) balance -= amount;
      if (tx.toAccountId === account.id) balance += amount;
    }
  }
  return balance;
}

function projectionEvents(startDate, endDate) {
  const events = [];
  const accounts = new Set(db.accounts.map((account) => account.id));
  const scheduled = new Set();
  for (const tx of db.transactions) {
    if (tx.ruleId) scheduled.add(JSON.stringify([tx.ruleId, monthKey(tx.date)]));
    if (!accounts.has(tx.accountId) || (tx.type === 'transfer' && (!accounts.has(tx.toAccountId) || tx.accountId === tx.toAccountId))) continue;
    if (!Number.isSafeInteger(Number(tx.amount)) || Number(tx.amount) <= 0) continue;
    if (!isValidDateISO(tx.date) || tx.date <= startDate || tx.date > endDate) continue;
    if (tx.type === 'transfer') {
      events.push({ id: `tx:${tx.id}`, date: tx.date, type: 'transfer', amount: Number(tx.amount) || 0, accountId: tx.accountId, toAccountId: tx.toAccountId, description: tx.note || 'Transferência', source: 'Lançamento futuro' });
    } else if (tx.type === 'income' || tx.type === 'expense') {
      events.push({ id: `tx:${tx.id}`, date: tx.date, type: tx.type, amount: Number(tx.amount) || 0, accountId: tx.accountId, description: tx.note || catDisplay(tx.categoryId, tx.type).name, source: 'Lançamento futuro' });
    }
  }

  for (const rule of db.rules) {
    if (!ISOLATED_V5_APP && VidaRecurringV4.config(rule)) {
      if(accounts.has(rule.accountId))for(const date of VidaRecurringV4.dates(rule,addDays(startDate,1),endDate)){const st=VidaRecurringV4.status(db,rule,date,startDate);if(st.remaining>0)events.push({id:VidaRecurringV4.occurrenceId(rule,date),date,type:rule.type,amount:st.remaining,accountId:rule.accountId,description:rule.description||'Recorrência',source:'Recorrência prevista'});}
      continue;
    }
    if (!rule.active || !accounts.has(rule.accountId) || !Number.isSafeInteger(Number(rule.amount)) || Number(rule.amount) <= 0) continue;
    const firstMonth = monthKey(addDays(startDate, 1));
    const lastMonth = monthKey(endDate);
    let month = firstMonth;
    while (month <= lastMonth) {
      const day = Math.min(31, Math.max(1, Number(rule.day) || 1));
      const date = clampDay(month, day);
      const materialized = scheduled.has(JSON.stringify([rule.id, month]));
      if (date > startDate && date <= endDate && !materialized) {
        events.push({ id: `rule:${rule.id}:${month}`, date, type: rule.type === 'income' ? 'income' : 'expense', amount: Number(rule.amount) || 0, accountId: rule.accountId, description: rule.description || 'Recorrência', source: 'Conta fixa prevista' });
      }
      month = monthAdd(month, 1);
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description, 'pt-BR'));
}

function cashProjection(days) {
  const startDate = todayISO();
  const endDate = addDays(startDate, days);
  const calculated = accountBalancesAt(startDate);
  const balances = Object.fromEntries(db.accounts.map((account) => [account.id, projectionOpeningBalance(account, startDate, calculated)]));
  const startBalances = { ...balances };
  const events = projectionEvents(startDate, endDate);
  const eventsByDate = new Map();
  for (const event of events) {
    if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
    eventsByDate.get(event.date).push(event);
  }
  const total = () => Object.values(balances).reduce((sum, amount) => sum + amount, 0);
  const points = [{ date: startDate, total: total() }];
  let lowest = { date: startDate, total: total() };
  for (let offset = 1; offset <= days; offset++) {
    const date = addDays(startDate, offset);
    for (const event of eventsByDate.get(date) || []) {
      const amount = Math.abs(event.amount);
      if (event.type === 'income') balances[event.accountId] = (balances[event.accountId] || 0) + amount;
      else if (event.type === 'expense') balances[event.accountId] = (balances[event.accountId] || 0) - amount;
      else if (event.type === 'transfer') {
        balances[event.accountId] = (balances[event.accountId] || 0) - amount;
        balances[event.toAccountId] = (balances[event.toAccountId] || 0) + amount;
      }
    }
    const point = { date, total: total() };
    points.push(point);
    if (point.total < lowest.total) lowest = point;
  }
  return { startDate, endDate, days, events, points, startBalances, endBalances: balances, startingTotal: points[0].total, endingTotal: points[points.length - 1].total, lowest };
}

function projectionChart(data) {
  const width = 320, height = 116, pad = 5;
  const values = data.points.map(point => point.total);
  // Include zero as a reference to avoid visually exaggerating small changes.
  let min = Math.min(0, ...values), max = Math.max(0, ...values);
  if (min === max) max = 100;
  const span = max - min;
  const y = value => height - pad - (value - min) / span * (height - pad * 2);
  const points = values.map((value, index) =>
    `${(pad + index / Math.max(1, values.length - 1) * (width - pad * 2)).toFixed(1)},${y(value).toFixed(1)}`);
  const ticks = [max, (min + max) / 2, min];
  return `<div class="projection-plot">
    <div class="projection-scale" aria-hidden="true">${ticks.map(t => `<span>${esc(fmtMoney(Math.round(t)))}</span>`).join('')}</div>
    <svg class="projection-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Projeção do saldo total nos próximos ${data.days} dias, escala de ${esc(fmtMoney(min))} a ${esc(fmtMoney(max))}">
      ${ticks.map(t => `<line x1="${pad}" y1="${y(t)}" x2="${width-pad}" y2="${y(t)}" class="projection-axis"></line>`).join('')}
      ${min < 0 && max > 0 && !ticks.includes(0) ? `<line x1="${pad}" y1="${y(0)}" x2="${width-pad}" y2="${y(0)}" class="projection-zero"></line>` : ''}
      <polyline points="${points.join(' ')}" class="projection-line"></polyline>
    </svg>
    <div class="projection-chart-labels"><span>Hoje</span><span>${esc(displayDateBR(data.endDate))}</span></div>
  </div>`;
}


function openFutureInstallmentsSheet(){
  if(ISOLATED_V5_APP)return;
  openSheet(`${sheetHead('Parcelas futuras')}
    <p class="hint">A partir de amanhã, apenas parcelas já cadastradas. A data é a do lançamento, não necessariamente vencimento de fatura nem pagamento confirmado. Valores já incluídos na projeção; não somar novamente.</p>
    <label class="field-label">Conta<select class="input" id="installment-account"><option value="">Todas as contas</option>${accountOptionsHTML('')}</select></label>
    <div id="installment-summary"></div>
    <label class="field-label">Mês do detalhamento<select class="input" id="installment-month"></select></label>
    <div id="installment-rows"></div>
    <button type="button" class="btn ghost block" id="installment-more" hidden>Ver mais parcelas</button>`,{onMount(sh){
      const q=id=>sh.querySelector(id);
      let report,limit=50;
      const drawRows=()=>{
        const month=q('#installment-month').value;
        const rows=report.rows.filter(t=>!month||t.date.slice(0,7)===month);
        q('#installment-rows').innerHTML=rows.slice(0,limit).map(t=>`<button type="button" class="intel-detail-row" data-installment-open="${esc(t.id)}"><span><strong>${esc(t.note||catDisplay(t.categoryId,t.type).name)}</strong><small>${esc(displayDateBR(t.date))} · ${esc(accountLabel(t.accountId))} · Parcela ${t.installment.index}/${t.installment.total}</small></span><b class="${t.type==='expense'?'neg':'pos'}">${esc(fmtMoney(t.amount))}</b></button>`).join('')||'<p class="hint">Nenhuma parcela futura neste filtro.</p>';
        q('#installment-more').hidden=rows.length<=limit;
      };
      const redraw=()=>{
        try {
          report=VidaInstallmentsReportV4.report(db,todayISO(),q('#installment-account').value);
          const r=report,old=q('#installment-month').value;
          q('#installment-summary').innerHTML=`<div class="intel-metrics"><div class="intel-metric"><small>Parcelas a pagar</small><b>${esc(fmtMoney(r.summary.expense))}</b></div><div class="intel-metric"><small>Parcelas a receber</small><b>${esc(fmtMoney(r.summary.income))}</b></div><div class="intel-metric"><small>Compras em cartão</small><b>${esc(fmtMoney(r.summary.creditExpense))}</b></div><div class="intel-metric"><small>Demais contas</small><b>${esc(fmtMoney(r.summary.otherExpense))}</b></div></div>
          <p class="hint">${r.summary.count} parcela(s) futura(s).${r.excluded?' '+r.excluded+' registro(s) inconsistente(s) excluído(s); revise o histórico.':''}</p>
          <details class="intel-patterns" open><summary>Comprometimento mensal</summary><div class="installment-month-list">${r.months.map(m=>`<div class="list-row"><div><strong>${esc(monthLabel(m.month))}</strong><div class="row-sub">${m.count} parcela(s) · A receber: ${esc(fmtMoney(m.income))}</div></div><b class="neg">${esc(fmtMoney(m.expense))}</b></div>`).join('')||'<p class="hint">Nenhuma parcela futura registrada.</p>'}</div></details>`;
          q('#installment-month').innerHTML='<option value="">Todos os meses</option>'+r.months.map(m=>`<option value="${esc(m.month)}">${esc(monthLabel(m.month))}</option>`).join('');
          q('#installment-month').value=r.months.some(m=>m.month===old)?old:'';limit=50;drawRows();
        }catch(e){q('#installment-summary').textContent=e.message;q('#installment-month').innerHTML='';q('#installment-rows').innerHTML='';q('#installment-more').hidden=true;report=null;}
      };
      sh.addEventListener('change',e=>{if(e.target.id==='installment-account')redraw();if(e.target.id==='installment-month'&&report){limit=50;drawRows();}});
      q('#installment-more').onclick=()=>{if(report){limit+=50;drawRows();}};
      sh.addEventListener('click',e=>{const b=e.target.closest('[data-installment-open]');if(!b||!report)return;
        if(!report.rows.some(t=>t.id===b.dataset.installmentOpen)||db.transactions.filter(t=>t.id===b.dataset.installmentOpen).length!==1){toast('Parcela alterada. Reabra o painel.');return;}
        closeSheet(true);openTransactionSheet({id:b.dataset.installmentOpen});
      });redraw();
    }});
}

function finCashProjectionHTML() {
  const days = state.projectionDays === 90 ? 90 : 30;
  const data = cashProjection(days);
  const accountRows = db.accounts.map((account) => {
    const start = data.startBalances[account.id] || 0;
    const end = data.endBalances[account.id] || 0;
    const diff = end - start;
    return `<div class="projection-account">
      <span class="acc-dot" style="background:${esc(account.color)}"></span>
      <span class="projection-account-name">${esc(account.name)}</span>
      <span class="projection-account-values"><b>${esc(fmtMoney(end))}</b><small>${diff >= 0 ? '+' : '−'} ${esc(fmtMoney(Math.abs(diff)))}</small></span>
    </div>`;
  }).join('');
  const eventRows = data.events.map((event) => {
    const isIncome = event.type === 'income';
    const isTransfer = event.type === 'transfer';
    const className = isIncome ? 'in' : isTransfer ? 'transfer' : 'out';
    const detail = isTransfer ? `${accountLabel(event.accountId)} → ${accountLabel(event.toAccountId)}` : `${accountLabel(event.accountId)} · ${event.source}`;
    const amount = isTransfer ? fmtMoney(event.amount) : `${isIncome ? '+' : '−'} ${fmtMoney(event.amount)}`;
    return `<div class="projection-event">
      <span class="projection-event-icon ${className}">${icon(isIncome ? 'trending-up' : isTransfer ? 'repeat' : 'trending-down')}</span>
      <span class="projection-event-main"><b>${esc(event.description)}</b><small>${esc(humanDate(event.date))} · ${esc(detail)}</small></span>
      <strong class="${className}">${esc(amount)}</strong>
    </div>`;
  }).join('');
  const delta = data.endingTotal - data.startingTotal;
  return `<section class="card projection-hero">
      <div class="section-head"><div><p class="eyebrow">Estimativa de caixa</p><h2>Projeção financeira</h2></div>${icon('trending-up')}</div>
      <p class="hint">Simulação de lançamentos futuros cadastrados e contas fixas ativas previstas; não cria nem altera lançamentos.</p>
      <div class="chips projection-horizons" role="group" aria-label="Período da projeção">
        <button class="chip ${days === 30 ? 'active' : ''}" type="button" data-projection-days="30" aria-pressed="${days === 30}">30 dias</button>
        <button class="chip ${days === 90 ? 'active' : ''}" type="button" data-projection-days="90" aria-pressed="${days === 90}">90 dias</button>
      </div>
      <div class="projection-metrics">
        <div><span>Saldo atual</span><b>${esc(fmtMoney(data.startingTotal))}</b></div>
        <div><span>Saldo em ${days} dias</span><b class="${delta < 0 ? 'neg' : 'pos'}">${esc(fmtMoney(data.endingTotal))}</b></div>
        <div><span>Menor saldo previsto</span><b class="${data.lowest.total < 0 ? 'neg' : ''}">${esc(fmtMoney(data.lowest.total))}</b><small>${esc(humanDate(data.lowest.date))}</small></div>
      </div>
      ${projectionChart(data)}
      ${!ISOLATED_V5_APP?'<button type="button" class="btn ghost block" data-projection-installments>Parcelas futuras</button>':''}
    </section>
    <section class="card projection-accounts-card">
      <div class="section-head"><h3 class="section-title">${icon('wallet')}Saldo estimado por conta</h3></div>
      <p class="hint">Saldo atual → saldo estimado ao final do período.</p>
      <div class="projection-account-list">${accountRows}</div>
    </section>
    <section class="card projection-events-card">
      <div class="section-head"><h3 class="section-title">${icon('calendar')}Movimentos considerados</h3><span class="badge">${data.events.length}</span></div>
      <p class="hint">Lançamentos futuros e recorrências previstas até ${esc(humanDate(data.endDate))}.</p>
      ${eventRows ? `<div class="projection-event-list">${eventRows}</div>` : `<div class="empty compact">${icon('calendar')}<p>Nenhum movimento previsto nesse período. Cadastre lançamentos futuros ou contas fixas para alimentar a projeção.</p></div>`}
    </section>`;
}

function updateClosingDifference(input) {
  const date = $('#fin-close-date')?.value || todayISO();
  const account = getAccount(input.dataset.closeAccount);
  const out = document.getElementById(`close-diff-${input.dataset.closeAccount}`);
  if (!account || !out) return;
  const expected = accountBalanceAt(account, date);
  if (!input.value.trim()) { input.removeAttribute('aria-invalid'); out.textContent = ISOLATED_V5_APP?'Informe o saldo para comparar':db.accountClosings.some(c=>c.date===date&&c.accountId===account.id)?'Saldo anterior preservado':'Não conferida'; out.className = 'close-diff'; return; }
  const parsed = parseMoneyField(input.value);
  input.setAttribute('aria-invalid', String(parsed === null));
  if (parsed === null) { out.textContent = 'Saldo inválido'; out.className = 'close-diff mismatch'; return; }
  const diff = parsed - expected;
  out.textContent = diff === 0 ? 'Conferido' : `Diferença: ${fmtMoney(diff)}`;
  out.className = `close-diff ${diff === 0 ? 'match' : 'mismatch'}`;
}

function saveDailyClosing() {
  const date = $('#fin-close-date')?.value || '';
  if (!isValidDateISO(date) || date > todayISO()) { toast('Escolha uma data válida até hoje.'); return; }
  const inputs = $$('[data-close-account]');
  const ids = new Set(inputs.map(input=>input.dataset.closeAccount));
  if (inputs.length !== db.accounts.length || ids.size !== db.accounts.length || db.accounts.some((account) => !ids.has(account.id))) {
    toast('A lista de contas mudou. Abra o fechamento novamente.'); return;
  }
  if (ISOLATED_V5_APP && inputs.some(input=>!input.value.trim())) {toast('Preencha o saldo de todas as contas.');return;}
  const entries=inputs.filter(input=>input.value.trim()).map(input=>({input,accountId:input.dataset.closeAccount,balance:parseMoneyField(input.value)}));
  if(!entries.length){toast('Informe o saldo de pelo menos uma conta.');return;}
  const invalid = entries.find((entry) => entry.balance === null);
  if (invalid) { if(!ISOLATED_V5_APP&&$('#close-filter')){$('#close-filter').value='all';applyClosingFilter();} updateClosingDifference(invalid.input); invalid.input.focus(); toast('Informe um saldo válido nos campos preenchidos.'); return; }
  try {
    const commands=ISOLATED_V5_APP?VidaOperationalPlan.closing(db,date,entries,{today:todayISO(),now:Date.now()}):
      VidaLedgerV4.closingCommands(db,date,todayISO(),entries).filter(c=>c.action==='create'||db.accountClosings.find(old=>old.id===c.id)?.balance!==c.record.balance);
    if(!commands.length){toast('Nenhuma alteração nos saldos informados.');return;}
    performOperationalPlan(commands, () => {
      toast(ISOLATED_V5_APP?'Fechamento diário salvo.':commands.length+' saldo(s) registrado(s). As demais contas foram preservadas.');
      renderFinance();
    });
  } catch(e){toast(e.message);return;}
}

function monthlyPeriodTotals(mk, cutoffDay = daysInMonth(mk)) {
  let income = 0;
  let expense = 0;
  for (const t of db.transactions) {
    if (monthKey(t.date) !== mk || Number(t.date.slice(8, 10)) > cutoffDay) continue;
    const amount = Number(t.amount);
    if (!Number.isSafeInteger(amount)) continue;
    if (t.type === 'income') income += amount;
    else if (t.type === 'expense') expense += amount;
  }
  return { income, expense, net: income - expense };
}

function monthlyComparisonHTML(mk) {
  const current = mk === currentMonth();
  const cutoff = current ? Number(todayISO().slice(8, 10)) : daysInMonth(mk);
  const priorMk = monthAdd(mk, -1);
  const now = monthlyPeriodTotals(mk, cutoff);
  const before = monthlyPeriodTotals(priorMk, current ? Math.min(cutoff, daysInMonth(priorMk)) : daysInMonth(priorMk));
  const delta = (a, b) => a - b;
  const metric = (label, a, b, expense = false) => {
    const change = delta(a, b);
    const tone = change === 0 ? 'neutral' : (expense ? change < 0 : change > 0) ? 'pos' : 'neg';
    return `<div class="comparison-row"><span>${label}</span><b>${esc(fmtMoney(a))}</b><span class="comparison-prev">${esc(fmtMoney(b))} no período anterior</span><strong class="${tone}">${change > 0 ? '+' : ''}${esc(fmtMoney(change))}</strong></div>`;
  };
  const endDate = `${mk}-${pad2(cutoff)}`;
  const balances = accountBalancesAt(endDate);
  return `<p class="hint">${current ? `Comparando os dias 1 a ${cutoff} com o mesmo período do mês anterior.` : 'Comparando o mês completo com o mês anterior.'}</p>
    <div class="comparison-list">${metric('Receitas', now.income, before.income)}${metric('Despesas', now.expense, before.expense, true)}${metric('Resultado', now.net, before.net)}</div>
    <div class="comparison-balance"><strong>Saldos calculados em ${esc(displayDateBR(endDate))}</strong>${db.accounts.map((a) => `<div class="list-row"><span>${esc(a.name)}</span><b>${esc(fmtMoney(balances.get(a.id)))}</b></div>`).join('')}</div>`;
}

function finMonthNavHTML() {
  const mk = state.finMonth;
  const isCur = mk === currentMonth();
  return `<div class="month-nav">
    <button class="mn-btn" type="button" data-fin-act="month-prev" aria-label="Mês anterior">${icon('chevron-left')}</button>
    <div class="label">${esc(monthLabel(mk))}${isCur ? '' : `<button class="month-today" type="button" data-fin-act="month-today">Hoje</button>`}</div>
    <button class="mn-btn" type="button" data-fin-act="month-next" aria-label="Próximo mês">${icon('chevron-right')}</button>
  </div>`;
}

function donutSVG(rows, total) {
  const size = 136;
  const r = 52;
  const sw = 18;
  const cx = 68;
  const cy = 68;
  const C = 2 * Math.PI * r;
  const top = topCategories(rows, 5);
  let acc = 0;
  const segs = top.map((row) => {
    const frac = total > 0 ? row.total / total : 0;
    const len = Math.max(frac * C - 2, 0.5);
    const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${row.cat.color || '#8e8e93'}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-acc * C).toFixed(2)}"/>`;
    acc += frac;
    return seg;
  }).join('');
  return `<svg class="donut-svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <g transform="rotate(-90 ${cx} ${cy})">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--fill)" stroke-width="${sw}"/>
      ${segs}
    </g>
    <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--muted)" letter-spacing="0.5">GASTOS</text>
    <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="12" font-weight="800" fill="var(--text)">${esc(fmtMoneyCompact(total))}</text>
  </svg>`;
}

function topCategories(rows, max = 5) {
  const top = rows.slice(0, max).map((r) => ({ ...r }));
  const rest = rows.slice(max);
  if (rest.length) {
    const sum = rest.reduce((s, r) => s + r.total, 0);
    top.push({ cat: { name: 'Outras categorias', color: '#8e8e93' }, total: sum, pct: 0 });
  }
  return top;
}

function barsSVG(months) {
  const W = 320;
  const H = 150;
  const padL = 8;
  const padR = 8;
  const padT = 12;
  const padB = 24;
  const max = Math.max(1, ...months.map((m) => Math.max(m.income, m.expense)));
  const groupW = (W - padL - padR) / months.length;
  const barW = Math.min(14, groupW / 3);
  const chartH = H - padT - padB;
  let bars = `<line x1="${padL}" x2="${W-padR}" y1="${padT+chartH}" y2="${padT+chartH}" stroke="var(--line)" stroke-width="1"/>`;
  months.forEach((m, i) => {
    const xc = padL + groupW * i + groupW / 2;
    if (m.income > 0) {
      const hi = Math.max(2, (m.income / max) * chartH);
      bars += `<rect x="${(xc - barW - 1.5).toFixed(1)}" y="${(padT + chartH - hi).toFixed(1)}" width="${barW.toFixed(1)}" height="${hi.toFixed(1)}" rx="${Math.min(4, barW / 2).toFixed(1)}" fill="var(--green)"/>`;
    }
    if (m.expense > 0) {
      const he = Math.max(2, (m.expense / max) * chartH);
      bars += `<rect x="${(xc + 1.5).toFixed(1)}" y="${(padT + chartH - he).toFixed(1)}" width="${barW.toFixed(1)}" height="${he.toFixed(1)}" rx="${Math.min(4, barW / 2).toFixed(1)}" fill="var(--red)" opacity="0.85"/>`;
    }
    if (m.income === 0 && m.expense === 0) {
      bars += `<text class="chart-zero-label" x="${xc.toFixed(1)}" y="${padT+chartH-5}" text-anchor="middle" font-size="9" fill="var(--muted)">0</text>`;
    }
    const label = MONTHS_SHORT[Number(m.mk.slice(5, 7)) - 1];
    bars += `<text class="chart-month-label" x="${xc.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--muted)">${label}</text>`;
  });
  return `<svg class="bars-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Receitas e despesas dos últimos 6 meses">${bars}</svg>`;
}

function finResumoHTML() {
  const mk = state.finMonth;
  const t = monthTotals(mk);
  const byCat = expensesByCategory(mk);
  const recent = txByMonth(mk).slice(0, 5);
  const rules = db.rules.filter((r) => ISOLATED_V5_APP?r.active:VidaRecurringV4.enabled(r)).sort((a, b) => (Number(a.day) || 1) - (Number(b.day) || 1));
  const months = lastMonths(6, mk);
  const hasBars = months.some((m) => m.income > 0 || m.expense > 0);

  const balances = accountBalancesAt();
  const accounts = db.accounts.map((a) => {
    const bal = balances.get(a.id);
    return `<button class="acc-card" type="button" data-acc-edit="${a.id}">
      <div class="acc-name"><span class="acc-dot" style="background:${a.color}"></span>${esc(a.name)}</div>
      <div class="acc-type">${esc(accountTypeLabel(a.type))}</div>
      <div class="acc-bal ${bal < 0 ? 'neg' : ''}">${esc(fmtMoney(bal))}</div>
    </button>`;
  }).join('');

  const legend = byCat.rows.length ? topCategories(byCat.rows, 5).map((r) => `
    <div class="legend-row">
      <span class="legend-dot" style="background:${r.cat.color || '#8e8e93'}"></span>
      <span class="legend-name">${esc(r.cat.name)}</span>
      <span class="legend-val">${esc(fmtMoneyCompact(r.total))}</span>
      <span class="legend-pct">${byCat.total > 0 ? Math.round((r.total / byCat.total) * 100) : 0}%</span>
    </div>`).join('') : '';

  const rulesHTML = rules.length ? rules.slice(0, 3).map((r) => {
    const cat = catDisplay(r.categoryId, r.type);
    const enhanced=!ISOLATED_V5_APP&&VidaRecurringV4.config(r);
    const next=enhanced?VidaRecurringV4.dates(r,todayISO(),addDays(todayISO(),366))[0]:ruleOccurrence(r,currentMonth())>=todayISO()?ruleOccurrence(r,currentMonth()):ruleOccurrence(r,monthAdd(currentMonth(),1));
    return `<button class="list-row-btn" type="button" data-fin-act="rules">
      <span class="list-row-ic" style="background:${hexToRgba(cat.color, 0.16)};color:${cat.color}">${icon('repeat')}</span>
      <span class="list-row-main">
        <span class="list-row-title">${esc(r.description || cat.name)}</span>
        <span class="list-row-sub">${enhanced?recurringFrequency[r.schedule.frequency]:'Todo dia '+Math.min(Number(r.day)||1,31)} · ${next?'próxima em '+esc(humanDate(next)):'sem próxima data'}</span>
      </span>
      <span class="list-row-side">${r.type === 'income' ? '+' : '−'} ${esc(fmtMoney(r.amount))}</span>
    </button>`;
  }).join('') : '';

  return `
    ${finMonthNavHTML()}
    <div class="tiles">
      <div class="tile up">
        <div class="tile-label">${icon('arrow-down-left')}Receitas</div>
        <div class="tile-value">${esc(fmtMoney(t.income))}</div>
      </div>
      <div class="tile down">
        <div class="tile-label">${icon('arrow-up-right')}Despesas</div>
        <div class="tile-value">${esc(fmtMoney(t.expense))}</div>
      </div>
    </div>
    <div class="net-row">
      <span>Saldo do mês</span>
      <b class="${t.net >= 0 ? 'pos' : 'neg'}">${t.net >= 0 ? '+' : ''}${esc(fmtMoney(t.net))}</b>
    </div>

    <div class="section">
      <div class="section-head">
        <h3 class="section-title">${icon('card')}Contas</h3>
        <button class="link-btn" type="button" data-fin-act="accounts">Gerenciar ${icon('chevron-right')}</button>
      </div>
      <div class="accounts-scroll no-scrollbar">
        ${accounts}
        <button class="acc-card acc-add" type="button" data-fin-act="add-account">${icon('plus')}<span>Nova conta</span></button>
      </div>
    </div>

    <div class="section${byCat.rows.length && hasBars ? ' summary-paired' : ''}" data-summary-panel="categories">
      <div class="section-head">
        <h3 class="section-title">${icon('chart')}Gastos por categoria</h3>
      </div>
      <div class="card">
        ${byCat.rows.length ? `<div class="donut-wrap">${donutSVG(byCat.rows, byCat.total)}<div class="legend">${legend}</div></div>`
          : `<div class="empty compact">${icon('chart')}<p>Sem despesas neste mês. Adicione um lançamento para ver o gráfico.</p></div>`}
      </div>
    </div>

    <div class="section${byCat.rows.length && hasBars ? ' summary-paired' : ''}" data-summary-panel="history">
      <div class="section-head">
        <h3 class="section-title">${icon('activity')}Receitas x despesas</h3>
        <span class="sub">últimos 6 meses</span>
      </div>
      <div class="card">
        ${hasBars ? barsSVG(months) : `<div class="empty compact">${icon('activity')}<p>Os comparativos aparecem quando houver lançamentos.</p></div>`}
        ${hasBars ? '<div class="chart-legend"><span><i style="background:var(--green)"></i>Receitas</span><span><i style="background:var(--red)"></i>Despesas</span></div>' : ''}
      </div>
    </div>

    <div class="section" data-summary-panel="rules">
      <div class="section-head">
        <h3 class="section-title">${icon('repeat')}Contas fixas</h3>
        <button class="link-btn" type="button" data-fin-act="rules">Gerenciar ${icon('chevron-right')}</button>
      </div>
      <div class="card">
        ${rules.length ? rulesHTML : `<div class="empty compact">${icon('repeat')}<p>Nenhuma recorrência ativa. Cadastre contas fixas para serem lançadas automaticamente.</p></div>`}
      </div>
    </div>

    <div class="section" data-summary-panel="recent">
      <div class="section-head">
        <h3 class="section-title">${icon('list')}Últimos lançamentos</h3>
        ${recent.length ? `<button class="link-btn" type="button" data-fin-act="see-tx">Ver todas ${icon('chevron-right')}</button>` : ''}
      </div>
      ${recent.length ? `<div class="txn-list-card">${recent.map(txnRowHTML).join('')}</div>`
        : `<div class="card"><div class="empty compact">${icon('wallet')}<p>Nenhum lançamento neste mês.</p><button class="btn primary small" type="button" data-fin-act="new-tx" data-type="expense">${icon('plus')}Adicionar lançamento</button></div></div>`}
    </div>`;
}

function txnRowHTML(t,ledgerAfter=null) {
  const balanceHTML=ledgerAfter?.valid&&ledgerAfter.accounts.length?`<small class="txn-running-balance">Saldo após: ${ledgerAfter.accounts.map(a=>esc(accountLabel(a.id))+': '+esc(fmtMoney(a.balance))).join(' · ')}</small>`:'';

  if (t.type === 'transfer') {
    return `<button class="txn-row" type="button" data-tx-id="${esc(t.id)}">
      <span class="txn-ic" style="background:var(--blue-soft);color:var(--blue)">${icon('repeat')}</span>
      <span class="txn-main">
        <span class="txn-title">${esc(t.note || 'Transferência')}</span>
        <span class="txn-sub">${esc(accountLabel(t.accountId))} → ${esc(accountLabel(t.toAccountId))}</span>${balanceHTML}
      </span>
      <span class="txn-amt transfer">${esc(fmtMoney(t.amount))}</span>
    </button>`;
  }
  const cat = catDisplay(t.categoryId, t.type);
  const income = t.type === 'income';
  const title = stripInstallmentSuffix(t.note, t) || cat.name;
  const inst = t.installment && t.installment.total > 1 ? ` · Parcela ${t.installment.index}/${t.installment.total}` : '';
  return `<button class="txn-row" type="button" data-tx-id="${esc(t.id)}">
    <span class="txn-ic" style="background:${hexToRgba(cat.color, 0.16)};color:${cat.color}">${icon(cat.icon || 'layers')}</span>
    <span class="txn-main">
      <span class="txn-title">${esc(title)}</span>
      <span class="txn-sub">${esc(cat.name)} · ${esc(accountLabel(t.accountId))}${esc(inst)}${!ISOLATED_V5_APP&&t.refundOf?' · Devolução vinculada':''}</span>${balanceHTML}
    </span>
    <span class="txn-amt ${income ? 'in' : 'out'}">${income ? '+' : '−'} ${esc(fmtMoney(t.amount))}</span>
  </button>`;
}

function txnHaystack(t) {
  const cat = t.categoryId ? catDisplay(t.categoryId, t.type) : null;
  const parts = [t.note || '', cat ? cat.name : '', fmtMoney(t.amount)];
  if (!ISOLATED_V5_APP) parts.push(t.date, humanDate(t.date));
  if (t.type === 'transfer') parts.push('transferencia', accountLabel(t.accountId), accountLabel(t.toAccountId));
  else parts.push(accountLabel(t.accountId), t.type === 'income' ? 'receita' : 'despesa');
  return normalizeText(parts.join(' '));
}

function groupByDate(list) {
  const groups = [];
  const map = new Map();
  for (const t of list) {
    let g = map.get(t.date);
    if (!g) { g = { date: t.date, items: [] }; map.set(t.date, g); groups.push(g); }
    g.items.push(t);
  }
  return groups;
}

// Estado de consulta efêmero: os filtros não alteram DB, backup ou sync.
function resetTxnPeriod() { state.txnFrom = ''; state.txnTo = ''; state.txnDayLimit=31; }
function txnCustomPeriod() {
  return !ISOLATED_V5_APP && isValidDateISO(state.txnFrom) && isValidDateISO(state.txnTo) && state.txnFrom <= state.txnTo;
}
function txnFilteredRows() {
  const custom = txnCustomPeriod();
  let list = custom ? db.transactions.filter(t => isValidDateISO(t.date) && t.date >= state.txnFrom && t.date <= state.txnTo)
    .sort((a,b)=>String(b.date).localeCompare(String(a.date)) || (Number(b.createdAt)||0)-(Number(a.createdAt)||0)) : txByMonth(state.finMonth);
  const f = state.txnFilter || 'all';
  if (f !== 'all') list = list.filter(t => t.type === f);
  const q = normalizeText(state.txnSearch || '');
  const account = !ISOLATED_V5_APP && db.accounts.some(a => a.id === state.txnAccount) ? state.txnAccount : '';
  const category = !ISOLATED_V5_APP && db.categories.some(c=>c.id===state.txnCategory) ? state.txnCategory : '';
  if (account) list = list.filter(t => t.accountId === account || (t.type === 'transfer' && t.toAccountId === account));
  if (category) list = list.filter(t => t.type !== 'transfer' && t.categoryId === category);
  if (q) list = list.filter(t => {
    const haystack = txnHaystack(t);
    return ISOLATED_V5_APP ? haystack.includes(q) : q.split(' ').every(term => haystack.includes(term));
  });
  return list;
}
function txnReportTotals(rows) {
  let inc=0, exp=0, transfers=0, valid=true;
  for (const t of rows) {
    const n=Number(t.amount);
    if (ISOLATED_V5_APP) {
      if (t.type==='income') inc+=t.amount;
      else if (t.type==='expense') exp+=t.amount;
      continue;
    }
    if (!Number.isSafeInteger(n) || n<=0 || !['income','expense','transfer'].includes(t.type)) { valid=false; continue; }
    if (t.type==='income') inc+=n;
    else if (t.type==='expense') exp+=n;
    else transfers++;
    if (!Number.isSafeInteger(inc) || !Number.isSafeInteger(exp)) valid=false;
  }
  return {inc,exp,transfers,valid};
}
// Preferência visual local, independente dos filtros e das coleções financeiras.
const txnDailyBalanceKey='vidaplus.show-daily-balance.v1';
let txnDailyBalanceMemory=null;
function showTxnDailyBalance(){
  if(ISOLATED_V5_APP)return false;
  if(txnDailyBalanceMemory!==null)return txnDailyBalanceMemory;
  try{return localStorage.getItem(txnDailyBalanceKey)!=='false';}catch(_){return true;}
}
function toggleTxnDailyBalance(){
  if(ISOLATED_V5_APP)return;
  const next=!showTxnDailyBalance();
  txnDailyBalanceMemory=next;
  try{localStorage.setItem(txnDailyBalanceKey,String(next));txnDailyBalanceMemory=null;}
  catch(_){toast('Preferência aplicada nesta sessão; não foi possível salvá-la no dispositivo.');}
}
function txnListHTML() {
  const list = txnFilteredRows();
  const showDailyBalance=showTxnDailyBalance();
  if(!ISOLATED_V5_APP)list.sort((a,b)=>VidaLedgerV4.chronological(b,a));
  const custom = txnCustomPeriod();
  const filtered = state.txnSearch || (state.txnFilter || 'all') !== 'all' || (!ISOLATED_V5_APP && (state.txnAccount || state.txnCategory || custom));
  if (!list.length && ISOLATED_V5_APP) {
    return `<div class="card"><div class="empty compact">${icon('search')}<p>${filtered ? 'Nenhum lançamento corresponde aos filtros.' : 'Nenhum lançamento neste mês.'}</p>${filtered && !ISOLATED_V5_APP ? '<button class="btn ghost small" type="button" data-txn-clear>Limpar filtros</button>' : `<button class="btn primary small" type="button" data-fin-act="new-tx" data-type="expense">${icon('plus')}Novo lançamento</button>`}</div></div>`;
  }
  const {exp,inc,transfers,valid} = txnReportTotals(list);
  const summary = `<div class="txn-summary" role="status">${list.length} ${list.length === 1 ? 'lançamento' : 'lançamentos'} · ${valid ? esc(fmtMoney(exp)) + ' em despesas' + (inc ? ' · ' + esc(fmtMoney(inc)) + ' em receitas' : '') + (transfers ? ' · ' + transfers + ' transferência(s), neutras nos totais' : '') : 'Totais indisponíveis: revise valores ou tipos inválidos.'}</div>`;
  const visible = ISOLATED_V5_APP ? list : list.slice(0, state.txnVisibleLimit || 60);
  const groups = groupByDate(visible);
  let ledger=null,periodHTML='',moreDays='';
  if(!ISOLATED_V5_APP){
    const from=custom?state.txnFrom:state.finMonth+'-01',to=custom?state.txnTo:clampDay(state.finMonth,31),scope=db.accounts.some(a=>a.id===state.txnAccount)?state.txnAccount:'';
    const dates=new Set(groups.map(g=>g.date));
    if(state.txnShowEmptyDays){
      const hasActivity=new Set(db.transactions.filter(t=>!scope||t.accountId===scope||t.type==='transfer'&&t.toAccountId===scope).map(t=>t.date));
      const n=state.txnDayLimit||31;let d=to,j=0;
      for(;d>=from&&j<n;d=VidaLedgerV4.addDay(d,-1),j++)if(!hasActivity.has(d)&&!dates.has(d)){groups.push({date:d,items:[]});dates.add(d);}
      if(d>=from)moreDays='<button class="btn ghost block" type="button" data-txn-more-days>Mostrar mais dias sem movimentação</button>';
      groups.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    }
    const pre=VidaLedgerV4.addDay(from,-1);
    ledger=VidaLedgerV4.calculate(db,[...dates,pre,to],scope);
    periodHTML=txnLedgerPeriodHTML(ledger,pre,to,scope,from);
  }
  const html = groups.map((g) => {
    const {exp:ge,inc:gi,valid:groupValid} = txnReportTotals(g.items);
    const parts = [];
    if (!groupValid) parts.push('Subtotal indisponível');
    else {
      if (ge) parts.push('− ' + fmtMoney(ge));
      if (gi) parts.push('+ ' + fmtMoney(gi));
    }
    return `<div class="txn-day">
      <div class="txn-day-head"><b>${esc(humanDate(g.date))}</b><span>${esc(parts.join(' · '))}${visible.length < list.length && visible.at(-1)?.date === g.date && list[visible.length]?.date === g.date ? ' · exibidos' : ''}</span></div>
      ${ledger&&showDailyBalance?txnLedgerDayHTML(g.date,ledger.daily.get(g.date),state.txnAccount):''}
      ${g.items.length?`<div class="txn-list-card">${g.items.map(t=>txnRowHTML(t,ledger?.after.get(t.id))).join('')}</div>`:'<p class="hint txn-no-movement">Sem movimentação registrada.</p>'}
    </div>`;
  }).join('');
  return periodHTML + summary + (html||('<div class="card"><p class="hint">Nenhum lançamento corresponde aos filtros.</p>'+(filtered?'<button class="btn ghost small" type="button" data-txn-clear>Limpar filtros</button>':'')+'</div>')) + moreDays + (visible.length < list.length ? `<div class="txn-more"><p class="hint" role="status">Exibindo ${visible.length} de ${list.length}</p><button class="btn ghost block" type="button" data-txn-more>Mostrar mais lançamentos</button></div>` : '');
}

function txnPeriodHTML() {
  const custom=txnCustomPeriod(), mk=state.finMonth;
  const from=custom?state.txnFrom:mk+'-01', to=custom?state.txnTo:mk+'-'+pad2(daysInMonth(mk));
  return `${custom ? `<div class="month-nav txn-custom-period"><strong>${esc(humanDate(from))} a ${esc(humanDate(to))}</strong><button type="button" class="btn ghost small" data-txn-period-reset>Voltar ao mês</button></div>` : finMonthNavHTML()}
    <section class="card txn-period-controls">
      <div class="txn-period-fields">
        <label class="field-label" for="txn-from">Data inicial<input lang="pt-BR" class="input" id="txn-from" type="date" value="${esc(from)}"></label>
        <label class="field-label" for="txn-to">Data final<input lang="pt-BR" class="input" id="txn-to" type="date" value="${esc(to)}"></label>
        <button class="btn ghost" type="button" data-txn-period-apply>Aplicar período</button>
      </div>
      <p class="hint" role="status" id="txn-period-error"></p>
    </section>`;
}
const favoriteFilterKey='vidaplus.favorite-txn-filters.v1';
function normalizeFavoriteFilter(f) {
  if (!f || typeof f !== 'object' || typeof f.name !== 'string' || !f.name.trim() || f.name.trim().length>40 ||
      !['all','expense','income','transfer'].includes(f.type) || typeof f.search !== 'string' || f.search.length>200 ||
      typeof f.accountId!=='string' || typeof f.categoryId!=='string' || typeof f.from!=='string'||typeof f.to!=='string') return null;
  if ((f.from||f.to)&&(!isValidDateISO(f.from)||!isValidDateISO(f.to)||f.from>f.to)) return null;
  return {name:f.name.trim(),type:f.type,search:f.search,accountId:f.accountId,categoryId:f.categoryId,from:f.from,to:f.to,emptyDays:f.emptyDays===true};
}
function readFavoriteFilters(){
  if(ISOLATED_V5_APP)return [];
  try{const rows=JSON.parse(localStorage.getItem(favoriteFilterKey)||'[]');return Array.isArray(rows)?rows.map(normalizeFavoriteFilter).filter(Boolean).slice(0,20):[];}catch(_){return [];}
}
function persistFavoriteFilters(rows){
  if(ISOLATED_V5_APP)return false;
  try{localStorage.setItem(favoriteFilterKey,JSON.stringify(rows));return true;}
  catch(_){toast('Não foi possível salvar os filtros neste dispositivo');return false;}
}
function currentFavoriteFilter(name){
  return normalizeFavoriteFilter({name,type:state.txnFilter||'all',search:state.txnSearch||'',accountId:state.txnAccount||'',categoryId:state.txnCategory||'',
    from:txnCustomPeriod()?state.txnFrom:'',to:txnCustomPeriod()?state.txnTo:'',emptyDays:!!state.txnShowEmptyDays});
}
function applyFavoriteFilter(raw){
  const f=normalizeFavoriteFilter(raw);
  if(ISOLATED_V5_APP||!f)return false;
  if(f.accountId&&!getAccount(f.accountId)||f.categoryId&&!getCategory(f.categoryId)){toast('Conta ou categoria do filtro não existe mais. Crie outro filtro.');return false;}
  Object.assign(state,{txnFilter:f.type,txnSearch:f.search,txnAccount:f.accountId,txnCategory:f.categoryId,txnFrom:f.from,txnTo:f.to,txnShowEmptyDays:f.emptyDays,txnVisibleLimit:60,txnDayLimit:31});
  return true;
}
function openFavoriteFiltersSheet(){
  if(ISOLATED_V5_APP)return;
  const rows=readFavoriteFilters(),labels={all:'Todos os tipos',expense:'Despesas',income:'Receitas',transfer:'Transferências'};
  openSheet(`${sheetHead('Filtros salvos')}
    <p class="hint">Salve os filtros atuais para reutilizar neste dispositivo. Períodos personalizados mantêm as datas; filtros mensais acompanham o mês em exibição.</p>
    <div class="form-row"><label class="field-label" for="favorite-filter-name">Nome do filtro</label><input class="input" id="favorite-filter-name" maxlength="40" placeholder="Ex.: Despesas do banco"></div>
    <button class="btn primary block" type="button" id="favorite-filter-save">Salvar filtro atual</button>
    <div class="list-card">${rows.map((f,i)=>`<div class="row-btn"><button class="row-main" type="button" data-favorite-filter-use="${i}"><span class="row-title">${esc(f.name)}</span><span class="row-sub">${esc([labels[f.type],f.accountId?(getAccount(f.accountId)?.name||'Conta indisponível'):'Todas as contas',f.categoryId?(getCategory(f.categoryId)?.name||'Categoria indisponível'):'Todas as categorias',f.from?humanDate(f.from)+' a '+humanDate(f.to):'Mês em exibição',f.search?'Busca: '+f.search:''].filter(Boolean).join(' · '))}</span></button><button class="icon-btn template-action" type="button" data-favorite-filter-remove="${i}" aria-label="Excluir filtro ${esc(f.name)}">${icon('trash')}</button></div>`).join('')||'<p class="hint">Nenhum filtro salvo.</p>'}</div>`,{onMount(sh){
      sh.querySelector('#favorite-filter-save').onclick=()=>{
        const f=currentFavoriteFilter(sh.querySelector('#favorite-filter-name').value);
        if(!f){toast('Informe um nome de até 40 caracteres e uma busca de até 200 caracteres');return;}
        const live=readFavoriteFilters();
        if(live.length>=20){toast('Limite de 20 filtros salvos');return;}
        if(live.some(x=>x.name.toLocaleLowerCase('pt-BR')===f.name.toLocaleLowerCase('pt-BR'))){toast('Já existe um filtro com esse nome');return;}
        if(persistFavoriteFilters([...live,f]))openFavoriteFiltersSheet();
      };
      sh.addEventListener('click',e=>{
        const use=e.target.closest('[data-favorite-filter-use]'),remove=e.target.closest('[data-favorite-filter-remove]');
        if(use){const f=rows[Number(use.dataset.favoriteFilterUse)];if(applyFavoriteFilter(f)){closeSheet(true);renderFinance();}return;}
        if(remove){const f=rows[Number(remove.dataset.favoriteFilterRemove)],live=readFavoriteFilters();if(f&&persistFavoriteFilters(live.filter(x=>JSON.stringify(x)!==JSON.stringify(f))))openFavoriteFiltersSheet();}
      });
    }});
}

function openBulkEditSheet(){
  if(ISOLATED_V5_APP)return;
  const filtered=txnFilteredRows().sort((a,b)=>VidaLedgerV4.chronological(b,a));
  const eligible=filtered.filter(t=>VidaBulkEditV4.eligible(db,t));
  const rows=JSON.parse(JSON.stringify(eligible.slice(0,100)));
  const accounts=db.accounts.filter(a=>a.type!=='credit');
  const label=(key,id)=>key==='accountId'?getAccount(id)?.name||id:key==='categoryId'?getCategory(id)?.name||id:displayDateBR(id);
  const fields={accountId:'Conta',categoryId:'Categoria',date:'Data'};
  openSheet(`${sheetHead('Editar em lote')}
    <p class="hint">${eligible.length} lançamento(s) simples elegível(is) nos filtros atuais; ${filtered.length-eligible.length} protegido(s) ou inválido(s). Até 100 por operação. Parcelas, recorrências, transferências e cartões não são editados aqui.</p>
    <div class="bulk-selection"><button type="button" class="btn ghost small" id="bulk-select-all">Selecionar exibidos</button><button type="button" class="btn ghost small" id="bulk-clear">Limpar seleção</button></div>
    <div class="bulk-rows">${rows.map((t,i)=>`<label class="bulk-row"><input type="checkbox" data-bulk-index="${i}"><span><strong>${esc(t.note||getCategory(t.categoryId)?.name||'Sem descrição')}</strong><small>${esc(displayDateBR(t.date))} · ${esc(getAccount(t.accountId)?.name||'')} · ${esc(getCategory(t.categoryId)?.name||'')}</small></span><b>${esc(fmtMoney(t.amount))}</b></label>`).join('')||'<p class="hint">Nenhum lançamento elegível. Ajuste os filtros.</p>'}</div>
    <p class="hint" id="bulk-count" role="status">0 selecionados</p>
    <label class="field-label">Nova conta<select class="input" id="bulk-account"><option value="">Manter atual</option>${accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label>
    <label class="field-label">Nova categoria<select class="input" id="bulk-category"><option value="">Manter atual</option>${db.categories.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} · ${c.type==='income'?'Receita':'Despesa'}</option>`).join('')}</select></label>
    <label class="field-label">Nova data (vazia mantém a atual)<input class="input" type="date" id="bulk-date"></label>
    <button class="btn ghost block" type="button" id="bulk-review" ${rows.length?'':'disabled'}>Revisar alterações</button>
    <div id="bulk-preview" aria-live="polite"></div>
    <button class="btn primary block" type="button" id="bulk-confirm" disabled>Confirmar alterações</button>`,{onMount(sh){
      const q=id=>sh.querySelector(id),checks=$$('[data-bulk-index]',sh);
      let reviewed=null;
      const selected=()=>checks.filter(c=>c.checked).map(c=>rows[Number(c.dataset.bulkIndex)]);
      const patch=()=>Object.fromEntries([['accountId',q('#bulk-account').value],['categoryId',q('#bulk-category').value],['date',q('#bulk-date').value]].filter(([,v])=>v));
      const reset=()=>{reviewed=null;q('#bulk-confirm').disabled=true;q('#bulk-preview').innerHTML='';q('#bulk-count').textContent=selected().length+' selecionado(s)';};
      sh.addEventListener('input',e=>{if(e.target.matches('[data-bulk-index],#bulk-account,#bulk-category,#bulk-date'))reset();});
      sh.addEventListener('change',e=>{if(e.target.matches('[data-bulk-index],#bulk-account,#bulk-category,#bulk-date'))reset();});
      q('#bulk-select-all').onclick=()=>{checks.forEach(c=>c.checked=true);reset();};
      q('#bulk-clear').onclick=()=>{checks.forEach(c=>c.checked=false);reset();};
      const prepare=()=>VidaBulkEditV4.plan(db,selected(),patch());
      const preview=commands=>commands.map(c=>{const old=rows.find(t=>t.id===c.id);return {id:c.id,description:old.note||getCategory(old.categoryId)?.name||'Sem descrição',changes:Object.keys(fields).filter(k=>old[k]!==c.record[k]).map(k=>fields[k]+': '+label(k,old[k])+' → '+label(k,c.record[k]))};});
      q('#bulk-review').onclick=()=>{
        reset();
        try{const commands=prepare(), viewed=preview(commands);reviewed=JSON.stringify({commands,viewed});
          q('#bulk-preview').innerHTML=`<p class="hint"><strong>${commands.length} lançamento(s) serão alterados.</strong> Valores e descrições preservados; saldos e conferências podem mudar conforme a conta ou data.</p><div class="bulk-rows">${viewed.map(v=>`<div class="bulk-preview-row"><strong>${esc(v.description)}</strong><small>${esc(v.changes.join(' · '))}</small></div>`).join('')}</div>`;q('#bulk-confirm').disabled=false;
        }catch(e){q('#bulk-preview').textContent=e.message;}
      };
      q('#bulk-confirm').onclick=()=>{
        if(!reviewed)return;
        try{const commands=prepare();if(JSON.stringify({commands,viewed:preview(commands)})!==reviewed)throw Error('A prévia mudou. Revise novamente.');
          if(commitOperationalPlan(commands)){closeSheet(true);refresh();toast(commands.length+' lançamento(s) alterado(s)');}
        }catch(e){reset();q('#bulk-preview').textContent=e.message;}
      };
    }});
}

function finTransacoesHTML() {
  const filters = [['all', 'Todas'], ['expense', 'Despesas'], ['income', 'Receitas'], ['transfer', 'Transferências']];
  if (!ISOLATED_V5_APP && !db.accounts.some(a => a.id === state.txnAccount)) state.txnAccount = '';
  if (!ISOLATED_V5_APP && !db.categories.some(c=>c.id===state.txnCategory)) state.txnCategory='';
  return `${ISOLATED_V5_APP ? finMonthNavHTML() : txnPeriodHTML()}
    ${!ISOLATED_V5_APP ? `<div class="txn-quick-actions" role="group" aria-label="Novo lançamento">
      <button class="btn ghost" type="button" data-fin-act="new-tx" data-type="expense">${icon('arrow-up-right')}Despesa</button>
      <button class="btn ghost" type="button" data-fin-act="new-tx" data-type="income">${icon('arrow-down-left')}Receita</button>
      <button class="btn ghost" type="button" data-fin-act="new-tx" data-type="transfer">${icon('repeat')}Transferir</button>
    </div>` : ''}
    <div class="search-box">${icon('search')}<input id="txn-search" type="search" aria-label="Buscar lançamento" placeholder="Buscar lançamento..." value="${esc(state.txnSearch || '')}" autocomplete="off" autocorrect="off" autocapitalize="off"></div>
    <div class="chips no-scrollbar" id="txn-filters">
      ${filters.map(([k, l]) => `<button class="chip ${state.txnFilter === k ? 'active' : ''}" type="button" data-txn-filter="${k}" aria-pressed="${state.txnFilter === k}">${l}</button>`).join('')}
    </div>
    ${!ISOLATED_V5_APP ? `<div class="txn-account-filter"><div class="txn-filter-field"><label class="field-label" for="txn-account">Conta</label><div class="txn-filter-controls"><select class="input" id="txn-account"><option value="">Todas as contas</option>${db.accounts.map(a => `<option value="${esc(a.id)}" ${state.txnAccount === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select><button class="btn ghost small" type="button" data-txn-clear>Limpar filtros</button></div></div><div class="txn-filter-field"><label class="field-label" for="txn-category">Categoria</label><select class="input" id="txn-category"><option value="">Todas as categorias</option>${db.categories.map(c=>`<option value="${esc(c.id)}" ${state.txnCategory===c.id?'selected':''}>${esc(c.name)} · ${c.type==='income'?'Receita':'Despesa'}</option>`).join('')}</select></div></div>` : ''}
    <div class="txn-tools">${!ISOLATED_V5_APP?`<button class="link-btn" type="button" data-txn-daily-balance-toggle aria-label="Exibir saldo diário" aria-pressed="${showTxnDailyBalance()}">Saldo diário: ${showTxnDailyBalance()?'visível':'oculto'}</button>`:''}${!ISOLATED_V5_APP?'<button class="link-btn" type="button" data-txn-favorites>Filtros salvos</button>':''}${!ISOLATED_V5_APP?`<button class="link-btn" type="button" data-txn-empty-days aria-pressed="${!!state.txnShowEmptyDays}">${state.txnShowEmptyDays?'Ocultar dias sem movimento':'Mostrar dias sem movimento'}</button>`:''}${!ISOLATED_V5_APP?'<button class="link-btn" type="button" data-fin-act="batch">Lançar em lote</button><button class="link-btn" type="button" data-txn-bulk>Editar em lote</button>':''}<button class="link-btn" type="button" data-fin-act="templates">${icon('layers')}Modelos</button><button class="link-btn" type="button" data-fin-act="export-csv">${icon('download')}${ISOLATED_V5_APP?'Exportar CSV':'Exportar tudo'}</button>${!ISOLATED_V5_APP?'<button class="link-btn" type="button" data-txn-export-filtered>Exportar filtrados</button>':''}</div>
    <div id="txn-list">${txnListHTML()}</div>`;
}

function finOrcamentosHTML() {
  const mk = state.finMonth;
  const sum = budgetSummary(mk);
  const rows = budgetStatus(mk);
  const cls = sum.pct > 100 ? 'over' : sum.pct >= 80 ? 'warn' : 'ok';

  const rowsHtml = rows.map((r) => {
    const cat = r.cat;
    const ic = `<span class="budget-ic" style="background:${hexToRgba(cat.color, 0.16)};color:${cat.color}">${icon(cat.icon)}</span>`;
    if (r.budget > 0) {
      const pcls = r.status === 'over' ? 'over' : r.status === 'warn' ? 'warn' : 'ok';
      return `<button class="budget-row" type="button" data-budget-cat="${cat.id}">
        <div class="budget-top">${ic}<div class="budget-name">${esc(cat.name)}<small>${esc(fmtMoney(r.spent))} de ${esc(fmtMoney(r.budget))}</small></div><span class="budget-val ${r.status === 'over' ? 'over' : ''}">${r.pct}%</span></div>
        <div class="progress"><span class="${pcls}" style="width:${Math.min(100, r.pct)}%"></span></div>
      </button>`;
    }
    return `<button class="budget-row" type="button" data-budget-cat="${cat.id}">
      <div class="budget-top">${ic}<div class="budget-name">${esc(cat.name)}<small>${r.spent > 0 ? 'Gasto: ' + esc(fmtMoney(r.spent)) + ' · ' : ''}Sem orçamento definido</small></div><span class="budget-val" style="color:var(--accent)">Definir</span></div>
    </button>`;
  }).join('');

  return `${finMonthNavHTML()}
    <div class="card">
      <div class="budget-total-top"><b>${esc(fmtMoney(sum.spent))}</b><span>de ${esc(fmtMoney(sum.budget))} orçados</span></div>
      <div class="progress"><span class="${cls}" style="width:${Math.min(100, sum.pct)}%"></span></div>
      <div class="budget-total-info">
        <span>${sum.budget > 0 ? (sum.remaining >= 0 ? 'Restam <b>' + esc(fmtMoney(sum.remaining)) + '</b>' : '<b class="over">Excedeu ' + esc(fmtMoney(-sum.remaining)) + '</b>') : 'Nenhum orçamento definido ainda'}</span>
        <span><b>${sum.rows.length}</b> ${sum.rows.length === 1 ? 'categoria' : 'categorias'} com limite</span>
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h3 class="section-title">${icon('target')}Limites por categoria</h3></div>
      <div class="card">${rowsHtml}</div>
      <p class="hint">Toque em uma categoria para definir ou alterar o limite mensal. O limite vale para todos os meses.</p>
    </div>`;
}

function goalCardHTML(g) {
  const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
  const remaining = Math.max(0, g.target - g.saved);
  let deadlineInfo = '';
  if (g.deadline) {
    const d = dayDiff(g.deadline, todayISO());
    deadlineInfo = `<div class="goal-amounts"><span>Prazo: ${esc(humanDate(g.deadline))}</span><span>${d >= 0 ? d + ' dias restantes' : 'prazo vencido'}</span></div>`;
  }
  return `<div class="goal-card">
    <div class="goal-head">
      <span class="goal-ic" style="background:${hexToRgba(g.color, 0.16)};color:${g.color}">${icon('target')}</span>
      <span class="goal-title">${esc(g.name)}</span>
      <span class="goal-pct">${pct}%</span>
    </div>
    <div class="progress"><span class="${pct >= 100 ? 'ok' : ''}" style="width:${pct}%"></span></div>
    <div class="goal-amounts"><span><b>${esc(fmtMoney(g.saved))}</b> de ${esc(fmtMoney(g.target))}</span><span>${remaining > 0 ? 'Faltam ' + esc(fmtMoney(remaining)) : 'Meta concluída'}</span></div>
    ${deadlineInfo}
    <div class="goal-actions">
      <button class="btn small primary" type="button" data-goal-deposit="${g.id}">${icon('plus')}Guardar</button>
      <button class="btn small ghost" type="button" data-goal-edit="${g.id}">${icon('edit')}Editar</button>
    </div>
  </div>`;
}

function finMetasHTML() {
  const goals = db.goals;
  if (!goals.length) {
    return `<div class="card"><div class="empty">${icon('target')}<p>Nenhuma meta ainda. Crie objetivos de economia e acompanhe o progresso.</p><button class="btn primary" type="button" data-fin-act="new-goal">${icon('plus')}Nova meta</button></div></div>`;
  }
  const totalSaved = goals.reduce((s, g) => s + (Number(g.saved) || 0), 0);
  const totalTarget = goals.reduce((s, g) => s + (Number(g.target) || 0), 0);
  const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
  return `<div class="card">
      <div class="budget-total-top"><b>${esc(fmtMoney(totalSaved))}</b><span>de ${esc(fmtMoney(totalTarget))} em metas</span></div>
      <div class="progress"><span style="width:${pct}%"></span></div>
      <div class="budget-total-info"><span>${goals.length} ${goals.length === 1 ? 'meta ativa' : 'metas ativas'}</span><span><b>${pct}%</b> concluído</span></div>
    </div>
    <div class="section">
      <div class="section-head"><h3 class="section-title">${icon('flag')}Suas metas</h3></div>
      ${goals.map(goalCardHTML).join('')}
      <button class="btn ghost block" type="button" data-fin-act="new-goal" style="margin-top:12px">${icon('plus')}Nova meta</button>
    </div>`;
}

/* ---------- formulário de lançamento ---------- */

function accountOptionsHTML(selectedId) {
  return db.accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}

function catOptionsHTML(type, activeId) {
  return db.categories.filter((c) => c.type === type).map((c) => `<button class="cat-opt ${c.id === activeId ? 'active' : ''}" type="button" data-cat-id="${c.id}">
      <span class="cat-ic" style="background:${hexToRgba(c.color, 0.16)};color:${c.color}">${icon(c.icon)}</span>
      <span class="cat-name">${esc(c.name)}</span>
    </button>`).join('');
}

function installmentGroup(t) {
  if (!t || !t.installment || !t.installment.group) return t ? [t] : [];
  const list = db.transactions.filter((x) => x.installment && x.installment.group === t.installment.group);
  if (!list.length) return [t];
  return list.sort((a, b) => (a.installment.index || 0) - (b.installment.index || 0));
}

function stripInstallmentSuffix(note, t) {
  let s = String(note || '');
  if (t && t.installment) s = s.replace(/\s*\(\d+\/\d+\)\s*$/, '');
  return s.trim();
}

// Sugestões locais: frequência por par válido, sem alterações na base.
function suggestTransaction(note, type) {
  if (!['expense', 'income'].includes(type)) return null;
  const key = (value) => normalizeText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const query = key(note);
  if (query.length < 3) return null;
  const tokens = new Set(query.split(' '));
  const matches = [];
  const groups = new Set();
  for (const tx of db.transactions) {
    if (tx.refundOf || tx.type !== type || !getAccount(tx.accountId) || getCategory(tx.categoryId)?.type !== type) continue;
    const description = key(stripInstallmentSuffix(tx.note, tx));
    if (!description) continue;
    const words = new Set(description.split(' '));
    const overlap = [...tokens].filter((word) => words.has(word)).length;
    const exact = description === query;
    // Similaridade apenas com duas ou mais palavras em comum e maioria dos termos.
    if (!exact && (overlap < 2 || overlap / new Set([...tokens, ...words]).size < 0.6)) continue;
    const group = tx.installment?.group;
    if (group && groups.has(group)) continue;
    if (group) groups.add(group);
    matches.push({ tx, exact });
  }
  const exactOnly = matches.some((match) => match.exact);
  const counts = new Map();
  for (const { tx, exact } of matches) {
    if (exactOnly && !exact) continue;
    const id = JSON.stringify([tx.categoryId, tx.accountId]);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || (ranked[1] && ranked[0][1] === ranked[1][1])) return null;
  const [categoryId, accountId] = JSON.parse(ranked[0][0]);
  return { categoryId, accountId };
}

// Se a gravação falhar, restaurar também os carimbos e tombstones em memória.
// Todos os valores em centavos; a soma das parcelas deve ser exata.
function splitInstallmentAmounts(amount, count, totalMode = false) {
  return VidaTransactionPlan.split(amount,count,totalMode);
}

function saveFinanceChange(before) {
  if (saveDB()) return true;
  db = JSON.parse(before);
  return false;
}

let quickEntryMemory={};
function quickEntryDefaults(){
  if(ISOLATED_V5_APP)return {};
  try { const value=JSON.parse(localStorage.getItem('vidaplus.quick-entry.v1')||'{}');return {...value,...quickEntryMemory}; }catch(_){return quickEntryMemory;}
}
function rememberQuickEntry(date,accountId){
  if(ISOLATED_V5_APP)return;
  quickEntryMemory={date,accountId};try{localStorage.setItem('vidaplus.quick-entry.v1',JSON.stringify(quickEntryMemory));}catch(_){}
}
function duplicateTransactionSource(id) {
  if (ISOLATED_V5_APP || !id) return null;
  const matches = db.transactions.filter(t => t.id === id);
  const t = matches.length === 1 ? matches[0] : null;
  if (!t || !['expense','income'].includes(t.type) || t.installment || t.ruleId || t.occurrenceDate || t.refundOf || db.transactions.some(r=>r.refundOf===t.id) ||
      !getAccount(t.accountId) || getAccount(t.accountId).type === 'credit' ||
      getCategory(t.categoryId)?.type !== t.type || !Number.isSafeInteger(t.amount) || t.amount <= 0) return null;
  return {type:t.type, accountId:t.accountId, categoryId:t.categoryId, amount:t.amount, description:String(t.note || '').slice(0,60)};
}
const favoriteTemplateKey = 'vidaplus.favorite-templates.v1';
function favoriteTemplateIds() {
  if (ISOLATED_V5_APP) return [];
  try {
    const ids = JSON.parse(localStorage.getItem(favoriteTemplateKey) || '[]');
    return Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === 'string' && db.transactionTemplates.some(t=>t.id===id)))].slice(0,50) : [];
  } catch (_) { return []; }
}
function toggleFavoriteTemplate(id) {
  if (ISOLATED_V5_APP || !db.transactionTemplates.some(t=>t.id===id)) return false;
  const ids = favoriteTemplateIds();
  const next = ids.includes(id) ? ids.filter(x=>x!==id) : [...ids,id];
  if (next.length > 50) { toast('Limite de 50 modelos favoritos'); return false; }
  try { localStorage.setItem(favoriteTemplateKey,JSON.stringify(next)); return true; }
  catch (_) { toast('Não foi possível salvar favoritos neste dispositivo'); return false; }
}

// P24.4: rascunho local do formulário de novo lançamento. Nunca entra na base
// financeira, nos backups/sincronização nem cria movimentações.
const transactionDraftKey = 'vidaplus.transaction-draft.v1';
function normalizeTransactionDraft(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !['expense', 'income', 'transfer'].includes(raw.type)) return null;
  const updatedAt = Number.isFinite(raw.updatedAt) ? Math.floor(raw.updatedAt) : 0;
  if (updatedAt <= 0) return null;
  const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
  const id = (value) => value === null || value === '' ? null : text(value, 100) || null;
  return {
    type: raw.type,
    amount: text(raw.amount, 24),
    categoryId: id(raw.categoryId),
    accountId: text(raw.accountId, 100),
    toAccountId: text(raw.toAccountId, 100),
    date: text(raw.date, 10),
    note: text(raw.note, 60),
    parts: Number.isInteger(raw.parts) && raw.parts >= 1 && raw.parts <= 24 ? raw.parts : 1,
    amountMode: raw.amountMode === 'total' ? 'total' : 'unit',
    updatedAt,
  };
}
function readTransactionDraft() {
  if (ISOLATED_V5_APP) return null;
  try {
    const raw = localStorage.getItem(transactionDraftKey);
    return raw ? normalizeTransactionDraft(JSON.parse(raw)) : null;
  } catch (_) { return null; }
}
function saveTransactionDraft(fields, now = Date.now()) {
  if (ISOLATED_V5_APP) return false;
  const draft = normalizeTransactionDraft({ ...fields, updatedAt: now });
  if (!draft) return false;
  try {
    const serialized = JSON.stringify(draft);
    localStorage.setItem(transactionDraftKey, serialized);
    return localStorage.getItem(transactionDraftKey) === serialized;
  } catch (_) { return false; }
}
function clearTransactionDraft() {
  if (ISOLATED_V5_APP) return false;
  try {
    localStorage.removeItem(transactionDraftKey);
    return localStorage.getItem(transactionDraftKey) == null;
  } catch (_) { return false; }
}
// Revalida o rascunho contra a base atual antes de preencher o formulário:
// referências removidas/ambíguas não são aplicadas silenciosamente.
function transactionDraftValues(draft) {
  const normalized = normalizeTransactionDraft(draft);
  if (!normalized) return null;
  const accounts = db.accounts || [], categories = db.categories || [];
  const validAccount = (accountId) => accounts.filter((a) => a.id === accountId).length === 1;
  const accountId = validAccount(normalized.accountId) ? normalized.accountId : '';
  const toAccountId = normalized.type === 'transfer' && validAccount(normalized.toAccountId) && normalized.toAccountId !== accountId ? normalized.toAccountId : '';
  let categoryId = null;
  if (normalized.type !== 'transfer' && normalized.categoryId) {
    const matches = categories.filter((c) => c.id === normalized.categoryId);
    if (matches.length === 1 && matches[0].type === normalized.type) categoryId = matches[0].id;
  }
  const validDate = typeof normalized.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(normalized.date) &&
    Number.isFinite(Date.parse(normalized.date)) && new Date(normalized.date).toISOString().slice(0, 10) === normalized.date;
  return {
    type: normalized.type,
    amount: normalized.amount,
    categoryId,
    accountId,
    toAccountId,
    date: validDate ? normalized.date : '',
    note: normalized.note,
    parts: normalized.parts,
    amountMode: normalized.amountMode,
  };
}

function openRefundSheet(sourceId,refundId=null){
  if(ISOLATED_V5_APP)return;
  const unique=id=>{const rows=db.transactions.filter(t=>t.id===id);return rows.length===1?rows[0]:null;};
  const source=unique(sourceId),existing=refundId?unique(refundId):null;
  const validSource=VidaRefundV4.eligible(db,source,todayISO());
  const sourceCopy=source?JSON.parse(JSON.stringify(source)):null,existingCopy=existing?JSON.parse(JSON.stringify(existing)):null;
  const canSave=validSource&&(!refundId||existing?.refundOf===sourceId)&&(!existing||existing.id===VidaRefundV4.idFor(sourceId)&&existing.type==='income'&&!existing.installment&&!existing.ruleId&&!existing.occurrenceDate&&!existing.toAccountId);
  const categories=db.categories.filter(c=>c.type==='income');
  const category=existing?.categoryId||categories.find(c=>c.id==='cat-other-in')?.id||categories[0]?.id||'';
  if(!canSave&&!existing){toast('Despesa indisponível para devolução vinculada.');return;}
  openSheet(`${sheetHead(existing?'Devolução vinculada':'Registrar estorno ou reembolso')}
    <p class="hint">Registre somente uma devolução efetivamente recebida. A despesa original permanece no histórico; a devolução entra como crédito (receita) na mesma conta. Esta versão aceita uma devolução integral ou parcial por despesa simples, sem cartão, parcela ou recorrência.</p>
    ${source?`<div class="close-account"><strong>${esc(source.note||'Despesa original')}</strong><div class="row-sub">${esc(displayDateBR(source.date))} · ${esc(accountLabel(source.accountId))}</div><b>${esc(fmtMoney(source.amount))}</b></div>`:'<p role="alert" class="intel-warning">Despesa original indisponível. Confira o histórico e o dispositivo de origem.</p>'}
    ${canSave?`<label class="field-label">Valor devolvido<input class="input" id="refund-amount" inputmode="decimal" value="${esc(amountToInput(existing?.amount??source.amount))}"></label>
    <label class="field-label">Data da devolução<input class="input" id="refund-date" type="date" min="${esc(source.date)}" max="${todayISO()}" value="${esc(existing?.date||todayISO())}"></label>
    <label class="field-label">Categoria da receita<select class="input" id="refund-category">${categories.map(c=>`<option value="${esc(c.id)}" ${c.id===category?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field-label">Descrição<input class="input" id="refund-note" maxlength="60" value="${esc(existing?.note||('Reembolso: '+(source.note||'Despesa')).slice(0,60))}"></label>
    <p class="hint" id="refund-preview" aria-live="polite"></p><button type="button" class="btn primary block" id="refund-save">Confirmar devolução recebida</button>`:'<p class="hint">Vínculo inconsistente. Edição bloqueada; é possível excluir o registro incorreto mediante confirmação.</p>'}
    ${existing?`<button type="button" class="btn danger block" id="refund-remove">Excluir somente devolução</button>`:''}`,{onMount(sh){
      const q=id=>sh.querySelector(id);
      if(canSave){
        const update=()=>{const amount=parseMoneyField(q('#refund-amount').value);q('#refund-preview').textContent=amount!==null&&amount>0&&amount<=source.amount?'Despesa não reembolsada: '+fmtMoney(source.amount-amount):'Informe um valor entre R$ 0,01 e '+fmtMoney(source.amount);};
        q('#refund-amount').addEventListener('input',update);update();
        q('#refund-save').onclick=()=>{
          try{const commands=VidaRefundV4.plan(db,sourceCopy,{amount:parseMoneyField(q('#refund-amount').value),date:q('#refund-date').value,categoryId:q('#refund-category').value,note:q('#refund-note').value.trim()},{today:todayISO(),existing:existingCopy});
            if(commitOperationalPlan(commands)){closeSheet(true);refresh();toast('Devolução registrada sem modificar a despesa original');}
          }catch(e){toast(e.message);}
        };
      }
      if(existing)q('#refund-remove').onclick=()=>confirmSheet({title:'Excluir devolução?',message:'Somente este crédito será excluído. A despesa original permanece e o saldo será recalculado.',confirmLabel:'Excluir devolução',danger:true,onConfirm(){
        try{if(commitOperationalPlan(VidaRefundV4.remove(db,existingCopy))){closeSheet(true);refresh();toast('Devolução excluída');}}
        catch(e){toast(e.message);}
      }});
    }});
}
function openRefundSourceSheet(source,links){
  openSheet(`${sheetHead('Despesa com devolução')}
    <p class="hint">A despesa não pode ser editada ou excluída enquanto houver devolução vinculada. Corrija ou exclua a devolução primeiro, se necessário.</p>
    <div class="close-account"><strong>${esc(source.note||'Despesa original')}</strong><div class="row-sub">${esc(displayDateBR(source.date))} · ${esc(accountLabel(source.accountId))}</div><b>${esc(fmtMoney(source.amount))}</b></div>
    ${links.map(t=>`<button type="button" class="btn ghost block" data-refund-linked="${esc(t.id)}">Abrir devolução · ${esc(fmtMoney(t.amount))}</button>`).join('')}`,{onMount(sh){
      sh.addEventListener('click',e=>{const b=e.target.closest('[data-refund-linked]');if(b)openRefundSheet(source.id,b.dataset.refundLinked);});
    }});
}

function openTransactionSheet(opts = {}) {
  const memory=quickEntryDefaults();
  const existing = opts.id ? db.transactions.find((t) => t.id === opts.id) : null;
  if(!ISOLATED_V5_APP&&existing){
    if(existing.refundOf){openRefundSheet(existing.refundOf,existing.id);return;}
    const linked=VidaRefundV4.linked(db,existing.id);
    if(linked.length){openRefundSourceSheet(existing,linked);return;}
  }

  const duplicate = !existing && opts.duplicateId ? duplicateTransactionSource(opts.duplicateId) : null;
  if (opts.duplicateId && !duplicate) { toast('Lançamento indisponível para duplicação'); return; }
  const template = duplicate || (!existing && opts.templateId ? db.transactionTemplates.find((t) => t.id === opts.templateId) : null);
  const draftEnabled = !ISOLATED_V5_APP && !existing && !opts.id && !opts.duplicateId && !opts.templateId;
  const pendingDraft = draftEnabled ? readTransactionDraft() : null;
  const draftSavedLabel = pendingDraft ? (() => {
    const d = new Date(pendingDraft.updatedAt);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  })() : '';
  const form = {
    type: existing ? existing.type : (template ? template.type : (opts.type || 'expense')),
    categoryId: null,
    accountId: existing ? existing.accountId : (template ? template.accountId : (getAccount(memory.accountId)?.id || db.accounts[0]?.id || '')),
    toAccountId: existing ? (existing.toAccountId || (db.accounts[1] ? db.accounts[1].id : '')) : (db.accounts[1] ? db.accounts[1].id : (db.accounts[0] ? db.accounts[0].id : '')),
    date: existing ? existing.date : duplicate ? todayISO() : (opts.date && isValidDateISO(opts.date) ? opts.date : isValidDateISO(memory.date)?memory.date:todayISO()),
  };
  if (form.type !== 'transfer') {
    const categoryId = existing ? existing.categoryId : (template ? template.categoryId : null);
    const cur = categoryId ? getCategory(categoryId) : null;
    const fb = fallbackCategory(form.type);
    form.categoryId = cur && cur.type === form.type ? cur.id : (fb ? fb.id : null);
  }

  const instInfo = existing && existing.installment ? existing.installment : null;

  const sheet = openSheet(`
    ${sheetHead(existing ? (instInfo ? `Editar parcela ${instInfo.index}/${instInfo.total}` : 'Editar lançamento') : duplicate ? 'Duplicar lançamento' : template ? 'Usar modelo de lançamento' : 'Novo lançamento')}
    ${duplicate ? '<p class="hint">Novo lançamento com a data de hoje. Confira antes de salvar; o original não será alterado.</p>' : template ? '<p class="hint">Confira e ajuste os dados antes de salvar. O modelo continuará disponível.</p>' : ''}
    ${pendingDraft ? `<div class="tx-draft" id="tx-draft" role="status">
      <p>Rascunho local salvo${draftSavedLabel ? ' em ' + esc(draftSavedLabel) : ''}. Nada foi gravado no histórico; recupere ou descarte.</p>
      <div class="tx-draft-actions">
        <button class="btn small primary" type="button" id="tx-draft-recover">Recuperar rascunho</button>
        <button class="btn small ghost" type="button" id="tx-draft-discard">Descartar</button>
      </div>
    </div>` : ''}
    ${instInfo ? `<p class="hint" id="tx-inst-hint" style="margin:-4px 2px 10px">Alterações e exclusão valem para todas as ${instInfo.total} parcelas da compra. Mantenha o valor para preservar a divisão original; alterar o valor aplica o novo valor a todas.</p>` : ''}
    <div class="type-seg" id="tx-type">
      <button class="type-btn ${form.type === 'expense' ? 'active' : ''}" type="button" data-type="expense">Despesa</button>
      <button class="type-btn ${form.type === 'income' ? 'active' : ''}" type="button" data-type="income">Receita</button>
      <button class="type-btn ${form.type === 'transfer' ? 'active' : ''}" type="button" data-type="transfer">Transferir</button>
    </div>
    <div class="amount-field ${form.type}" id="tx-amount-wrap">
      <span class="cur">R$</span>
      <input id="tx-amount" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${existing ? esc(amountToInput(existing.amount)) : template ? esc(amountToInput(template.amount)) : ''}">
    </div>
    <div class="form-row" id="tx-cat-row">
      <span class="field-label">Categoria</span>
      <div class="cat-grid" id="tx-exp">${catOptionsHTML('expense', form.type === 'expense' ? form.categoryId : null)}</div>
      <div class="cat-grid" id="tx-inc" style="display:none">${catOptionsHTML('income', form.type === 'income' ? form.categoryId : null)}</div>
    </div>
    <div class="form-row">
      <label class="field-label" for="tx-acc" id="tx-acc-label">${form.type === 'transfer' ? 'De' : 'Conta'}</label>
      <div class="select-wrap"><select class="input" id="tx-acc">${accountOptionsHTML(form.accountId)}</select></div>
    </div>
    <div class="form-row" id="tx-to-row" style="${form.type === 'transfer' ? '' : 'display:none'}">
      <label class="field-label" for="tx-toacc">Para</label>
      <div class="select-wrap"><select class="input" id="tx-toacc">${accountOptionsHTML(form.toAccountId)}</select></div>
    </div>
    <div class="form-row">
      <div class="entry-date-label"><label class="field-label" for="tx-date">Data</label>${!ISOLATED_V5_APP?'<button class="link-btn" id="tx-today" type="button">Hoje</button>':''}</div>
      <input class="input" id="tx-date" lang="pt-BR" type="date" value="${esc(form.date)}">
    </div>
    <div class="form-row" id="tx-inst-row" style="${existing || form.type === 'transfer' ? 'display:none' : ''}">
      <label class="field-label" for="tx-inst">Parcelas</label>
      <div class="select-wrap"><select class="input" id="tx-inst">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((n) => `<option value="${n}">${n === 1 ? 'À vista' : n + 'x'}</option>`).join('')}
      </select></div>
      <div id="tx-inst-mode-row" hidden>
        <label class="field-label" for="tx-inst-mode">O valor informado é</label>
        <select class="input" id="tx-inst-mode"><option value="unit">Valor de cada parcela</option><option value="total">Total da compra</option></select>
        <p class="hint" id="tx-inst-preview" aria-live="polite"></p>
      </div>
    </div>
    <div class="form-row">
      <label class="field-label" for="tx-note">Descrição</label>
      <input class="input" id="tx-note" placeholder="Opcional" maxlength="60" list="tx-history" value="${existing ? esc(stripInstallmentSuffix(existing.note, existing) || '') : template ? esc(template.description || '') : ''}" autocomplete="off">
    </div>
    ${!ISOLATED_V5_APP&&!existing?`<datalist id="tx-history">${[...new Set(db.transactions.map(t=>stripInstallmentSuffix(t.note,t)).filter(Boolean))].slice(-100).reverse().map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist>`:''}
    ${!existing && !template ? '<div id="tx-suggestion" class="tx-suggestion" hidden><p id="tx-suggestion-label" aria-live="polite"></p><button type="button" class="btn small ghost" id="tx-suggestion-use">Usar sugestão</button></div>' : ''}
    ${!ISOLATED_V5_APP&&existing&&VidaRefundV4.eligible(db,existing,todayISO())?'<button class="btn ghost block" type="button" id="tx-refund">Registrar estorno ou reembolso</button>':''}
    ${existing && duplicateTransactionSource(existing.id) ? '<button class="btn ghost block" type="button" id="tx-duplicate">Duplicar lançamento original</button>' : ''}
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="tx-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="tx-save">Salvar</button>
      ${!existing&&!ISOLATED_V5_APP?'<button class="btn ghost" type="button" id="tx-save-next">Salvar e lançar outro</button>':''}
    </div>`, {
    onMount(sh) {
      const suggestionBox = sh.querySelector('#tx-suggestion');
      let suggestion = null;
      const updateSuggestion = () => {
        if (!suggestionBox) return;
        suggestion = suggestTransaction(sh.querySelector('#tx-note').value, form.type);
        suggestionBox.hidden = !suggestion;
        if (suggestion) sh.querySelector('#tx-suggestion-label').textContent =
          'Sugestão pelo histórico: ' + getCategory(suggestion.categoryId).name + ' · ' + getAccount(suggestion.accountId).name;
      };
      if (suggestionBox) {
        sh.querySelector('#tx-note').addEventListener('input', updateSuggestion);
        sh.querySelector('#tx-suggestion-use').addEventListener('click', () => {
          // Revalidar no momento da ação; aplicar somente ao formulário.
          updateSuggestion();
          if (!suggestion) return;
          form.categoryId = suggestion.categoryId;
          sh.querySelector('#tx-acc').value = suggestion.accountId;
          const grid = sh.querySelector(form.type === 'expense' ? '#tx-exp' : '#tx-inc');
          $$('.cat-opt', grid).forEach((o) => o.classList.toggle('active', o.dataset.catId === form.categoryId));
          suggestionBox.hidden = true;
        });
      }
      const updateInstallmentPreview = () => {
        const count = Number(sh.querySelector('#tx-inst').value), mode = sh.querySelector('#tx-inst-mode').value;
        const visible = !existing && form.type !== 'transfer' && count > 1;
        sh.querySelector('#tx-inst-mode-row').hidden = !visible;
        if (!visible) return;
        const amounts = splitInstallmentAmounts(parseMoneyField(sh.querySelector('#tx-amount').value),count,mode==='total');
        sh.querySelector('#tx-inst-preview').textContent = amounts ? 'Total: ' + fmtMoney(amounts.reduce((sum,a)=>sum+a,0)) + ' · Parcelas: ' + amounts.map(fmtMoney).join(' / ') : 'Informe um valor válido.';
      };
      sh.querySelector('#tx-inst').addEventListener('change', updateInstallmentPreview);
      sh.querySelector('#tx-inst-mode').addEventListener('change', updateInstallmentPreview);
      sh.querySelector('#tx-amount').addEventListener('input', updateInstallmentPreview);
      const setType = (type) => {
        form.type = type;
        $$('#tx-type .type-btn', sh).forEach((b) => b.classList.toggle('active', b.dataset.type === type));
        const wrap = sh.querySelector('#tx-amount-wrap');
        wrap.classList.remove('expense', 'income', 'transfer');
        wrap.classList.add(type);
        const isTransfer = type === 'transfer';
        sh.querySelector('#tx-cat-row').style.display = isTransfer ? 'none' : '';
        sh.querySelector('#tx-to-row').style.display = isTransfer ? '' : 'none';
        sh.querySelector('#tx-acc-label').textContent = isTransfer ? 'De' : 'Conta';
        sh.querySelector('#tx-exp').style.display = type === 'expense' ? '' : 'none';
        sh.querySelector('#tx-inc').style.display = type === 'income' ? '' : 'none';
        const instRow = sh.querySelector('#tx-inst-row');
        if (instRow) instRow.style.display = (!existing && !isTransfer) ? '' : 'none';
        if (!isTransfer) {
          const c = form.categoryId ? getCategory(form.categoryId) : null;
          if (!c || c.type !== type) {
            const fb = fallbackCategory(type);
            form.categoryId = fb ? fb.id : null;
          }
          const grid = sh.querySelector(type === 'expense' ? '#tx-exp' : '#tx-inc');
          $$('.cat-opt', grid).forEach((o) => o.classList.toggle('active', o.dataset.catId === form.categoryId));
        }
        updateSuggestion();
        updateInstallmentPreview();
      };
      setType(form.type);
      sh.querySelector('#tx-type').addEventListener('click', (e) => {
        const b = e.target.closest('[data-type]');
        if (b) setType(b.dataset.type);
      });
      sh.querySelector('#tx-cat-row').addEventListener('click', (e) => {
        const b = e.target.closest('.cat-opt');
        if (!b) return;
        form.categoryId = b.dataset.catId;
        const grid = b.closest('.cat-grid');
        $$('.cat-opt', grid).forEach((o) => o.classList.toggle('active', o === b));
      });
      // P24.4: salva somente campos do formulário em chave local separada.
      let draftDirty = false;
      const draftFields = () => ({
        type: form.type,
        amount: sh.querySelector('#tx-amount').value,
        categoryId: form.type === 'transfer' ? null : form.categoryId,
        accountId: sh.querySelector('#tx-acc').value,
        toAccountId: form.type === 'transfer' ? (sh.querySelector('#tx-toacc')?.value || '') : '',
        date: sh.querySelector('#tx-date').value,
        note: sh.querySelector('#tx-note').value.slice(0, 60),
        parts: Math.min(24, Math.max(1, parseInt(sh.querySelector('#tx-inst')?.value, 10) || 1)),
        amountMode: sh.querySelector('#tx-inst-mode')?.value === 'total' ? 'total' : 'unit',
      });
      const hasDraftContent = () => {
        const fields = draftFields();
        return !!(fields.amount.trim() || fields.note.trim() || fields.type !== 'expense');
      };
      const persistDraft = (force = false) => {
        if (!draftEnabled || (!draftDirty && !force)) return false;
        return saveTransactionDraft(draftFields());
      };
      const applyDraft = (values) => {
        if (!values) return;
        setType(values.type);
        const cat = values.type !== 'transfer' && values.categoryId ? getCategory(values.categoryId) : null;
        if (cat && cat.type === values.type) {
          form.categoryId = cat.id;
          const grid = sh.querySelector(values.type === 'expense' ? '#tx-exp' : '#tx-inc');
          $$('.cat-opt', grid).forEach((o) => o.classList.toggle('active', o.dataset.catId === form.categoryId));
        }
        const accSel = sh.querySelector('#tx-acc');
        if (values.accountId && [...accSel.options].some((o) => o.value === values.accountId)) accSel.value = values.accountId;
        const toSel = sh.querySelector('#tx-toacc');
        if (toSel && values.toAccountId && [...toSel.options].some((o) => o.value === values.toAccountId)) toSel.value = values.toAccountId;
        sh.querySelector('#tx-date').value = values.date || todayISO();
        sh.querySelector('#tx-note').value = values.note;
        sh.querySelector('#tx-amount').value = values.amount;
        const instSel = sh.querySelector('#tx-inst');
        if (instSel) instSel.value = String(values.parts);
        const modeSel = sh.querySelector('#tx-inst-mode');
        if (modeSel) modeSel.value = values.amountMode;
        updateSuggestion();
        updateInstallmentPreview();
      };
      if (draftEnabled) {
        const draftBox = sh.querySelector('#tx-draft');
        if (draftBox) {
          sh.querySelector('#tx-draft-recover').addEventListener('click', () => {
            const values = transactionDraftValues(readTransactionDraft() || pendingDraft);
            if (!values) {
              clearTransactionDraft();
              draftBox.remove();
              toast('Rascunho local indisponível ou corrompido');
              return;
            }
            applyDraft(values);
            draftDirty = true;
            draftBox.remove();
            toast('Rascunho recuperado; nada foi gravado');
          });
          sh.querySelector('#tx-draft-discard').addEventListener('click', () => {
            clearTransactionDraft();
            draftDirty = false;
            draftBox.remove();
            toast('Rascunho descartado');
          });
        }
        const markDraftDirty = () => { draftDirty = true; persistDraft(); };
        sh.addEventListener('input', markDraftDirty);
        sh.addEventListener('change', markDraftDirty);
        sh.addEventListener('click', (e) => {
          if (e.target.closest('#tx-type [data-type], .cat-grid .cat-opt')) markDraftDirty();
        });
        sh.querySelector('#tx-suggestion-use')?.addEventListener('click', markDraftDirty);
      }
      sh.querySelector('#tx-refund')?.addEventListener('click',()=>openRefundSheet(existing.id));
      sh.querySelector('#tx-duplicate')?.addEventListener('click',()=>openTransactionSheet({duplicateId:existing.id}));
      let saveNext=false,duplicateAcknowledged='';
      sh.querySelector('#tx-today')?.addEventListener('click',()=>{sh.querySelector('#tx-date').value=todayISO();if(draftEnabled){draftDirty=true;persistDraft();}});
      sh.querySelector('#tx-save-next')?.addEventListener('click',()=>{saveNext=true;sh.querySelector('#tx-save').click();saveNext=false;});
      sh.querySelector('#tx-save').addEventListener('click', () => {
        if (sh.querySelector('#tx-save').disabled) return;
        if (draftEnabled && (draftDirty || hasDraftContent())) persistDraft(true);
        const amount = parseMoneyField(sh.querySelector('#tx-amount').value);
        if (amount === null || amount <= 0) { toast('Informe um valor maior que zero'); sh.querySelector('#tx-amount').focus(); return; }
        const dateVal = sh.querySelector('#tx-date').value;
        if (!isValidDateISO(dateVal)) { toast('Informe uma data válida'); sh.querySelector('#tx-date').focus(); return; }
        const date = dateVal;
        const note = sh.querySelector('#tx-note').value.trim();
        const accountId = sh.querySelector('#tx-acc').value;
        if (!accountId || !getAccount(accountId)) { toast('Escolha uma conta'); return; }
        if (ISOLATED_V5_APP && [accountId,form.type==='transfer'?sh.querySelector('#tx-toacc').value:null].some(id=>getAccount(id)?.type==='credit'&&!db.cardProfiles.some(p=>p.accountId===id))) { toast('Selecione um cartão cadastrado'); return; }
        let data;
        if (form.type === 'transfer') {
          const toAccountId = sh.querySelector('#tx-toacc').value;
          if (!toAccountId || !getAccount(toAccountId)) { toast('Escolha a conta de destino'); return; }
          if (toAccountId === accountId) { toast('Escolha contas diferentes'); return; }
          if (!existing && getAccount(accountId).type !== 'credit' && getAccount(toAccountId).type === 'credit' && date <= todayISO()) {
            if (draftEnabled) clearTransactionDraft();
            closeSheet(true);
            openAssistantFinanceReview({ id:uid(), kind:'payment', date, accountId,toAccountId,amount,note:note || 'Pagamento de cartão',parts:1 },false);
            return;
          }
          data = { type: 'transfer', amount, categoryId: null, accountId, toAccountId, date, note: note || 'Transferência' };
        } else {
          if (!form.categoryId || !getCategory(form.categoryId)) {
            const fb = fallbackCategory(form.type);
            form.categoryId = fb ? fb.id : null;
          }
          data = { type: form.type, amount, categoryId: form.categoryId, accountId, toAccountId: null, date, note };
        }
        if (existing) {
          let plan;
          try { plan=VidaTransactionPlan.plan(db.transactions,{action:'edit',id:existing.id,data}); }
          catch(e){toast(e.message);return;}
          performOperationalPlan(plan.commands, () => {
            sh.querySelector('#tx-save').disabled = true;
            closeSheet();refresh();
            toast(plan.commands.length>1 ? `Parcelas atualizadas (${plan.commands.length}x)` : instInfo ? 'Parcela atualizada' : 'Lançamento atualizado');
          });
        } else {
          const nEl = sh.querySelector('#tx-inst');
          const parts = (form.type !== 'transfer' && nEl) ? Math.min(24, Math.max(1, parseInt(nEl.value, 10) || 1)) : 1;
          let plan;
          try { plan=VidaTransactionPlan.plan(db.transactions,{action:'create',data,parts,totalMode:parts>1&&sh.querySelector('#tx-inst-mode').value==='total',uid}); }
          catch(e){toast(e.message);return;}
          const amounts=plan.amounts,created=plan.commands.map(c=>c.id);
          if(!ISOLATED_V5_APP&&form.type!=='transfer'){
            const keys=new Set(db.transactions.map(VidaRecurringV4.fingerprint));
            const duplicates=plan.commands.filter(c=>keys.has(VidaRecurringV4.fingerprint(c.record)));
            const signature=JSON.stringify(plan.commands.map(c=>VidaRecurringV4.fingerprint(c.record)));
            if(duplicates.length&&duplicateAcknowledged!==signature){duplicateAcknowledged=signature;toast('Possível lançamento duplicado. Confira o extrato; toque em salvar novamente para confirmar.');return;}
          }
          performOperationalPlan(plan.commands, receipt => {
            sh.querySelector('#tx-save').disabled = true;
            if (draftEnabled) clearTransactionDraft();
            rememberQuickEntry(date,accountId);
            if(!saveNext)closeSheet();
            refresh();
            if(saveNext)openTransactionSheet({type:form.type,date});
            toast(parts > 1 ? `Compra salva em ${parts}x${amounts.every(a=>a===amounts[0]) ? ' de ' + fmtMoney(amounts[0]) : ''}, total ${fmtMoney(amounts.reduce((sum,a)=>sum+a,0))}` : 'Lançamento salvo', {
              action: {
                label: 'Desfazer',
                fn() {
                  performOperationalUndo(receipt, () => {
                    if(!ISOLATED_V5_APP&&db.transactions.some(t=>created.includes(t.refundOf))){toast('Há devolução vinculada. Exclua a devolução antes de desfazer.');return;}
                    const undoBefore = JSON.stringify(db);
                    db.transactions = db.transactions.filter((t) => !created.includes(t.id));
                    if (saveFinanceChange(undoBefore)) refresh();
                  }, refresh);
                },
              },
            });
          });
        }
      });
      const del = sh.querySelector('#tx-del');
      if (del) {
        del.addEventListener('click', () => {
          const group = existing.installment ? installmentGroup(existing) : [existing];
          const total = group.length;
          const label = stripInstallmentSuffix(existing.note, existing) || catDisplay(existing.categoryId, existing.type).name;
          confirmSheet({
            title: total > 1 ? 'Excluir compra parcelada' : 'Excluir lançamento',
            message: total > 1
              ? `Excluir as ${total} parcelas de "${label}" (total ${fmtMoney(group.reduce((sum,t)=>sum+Number(t.amount),0))})?`
              : `Excluir "${label}" de ${fmtMoney(existing.amount)}?`,
            confirmLabel: total > 1 ? `Excluir ${total} parcelas` : 'Excluir',
            danger: true,
            onConfirm() {
              let plan;
              try { plan=VidaTransactionPlan.plan(db.transactions,{action:'delete',id:existing.id}); }
              catch(e){toast(e.message);return;}
              if(plan.commands.length!==group.length||plan.commands.some(c=>!group.some(t=>t.id===c.id))){toast('Lançamento alterado; reabra para confirmar');return;}
              const snapshot=plan.snapshot;
              performOperationalPlan(plan.commands, receipt => {
                closeSheet(true);
                refresh();
                toast(total > 1 ? 'Compra parcelada excluída' : 'Lançamento excluído', {
                  action: {
                    label: 'Desfazer',
                    fn() {
                      performOperationalUndo(receipt, () => {
                        const beforeUndo = JSON.stringify(db);
                        db.transactions.push(...snapshot);
                        if (saveFinanceChange(beforeUndo)) refresh();
                      }, refresh);
                    },
                  },
                });
              });
            },
          });
        });
      }
    },
  });
  return sheet;
}

function csvCell(value) {
  return `"${String(value == null ? '' : value).replace(/"/g, '""')}"`;
}

function transactionsCSV() {
  const typeLabel = { expense: 'Despesa', income: 'Receita', transfer: 'Transferência' };
  const rows = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Conta', 'Valor (R$)', 'Parcela']];
  const list = db.transactions.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.createdAt || 0) - (b.createdAt || 0));
  for (const t of list) {
    const cat = t.categoryId ? catDisplay(t.categoryId, t.type).name : (t.type === 'transfer' ? 'Transferência' : 'Outros');
    const contas = t.type === 'transfer' ? `${accountLabel(t.accountId)} -> ${accountLabel(t.toAccountId)}` : accountLabel(t.accountId);
    const valor = (t.type === 'income' ? '' : '-') + amountToInput(t.amount);
    const parcela = t.installment ? `${t.installment.index}/${t.installment.total}` : '';
    rows.push([t.date, typeLabel[t.type] || t.type, cat, t.type === 'transfer' ? (t.note || '') : stripInstallmentSuffix(t.note, t), contas, valor, parcela]);
  }
  return '\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

// Exportação específica: mesma seleção da lista, sem limite de paginação.
function transactionsFilteredCSV() {
  const safe=value=>{
    const text=String(value??'');
    return /^[\s\u0000-\u001f]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text;
  };
  const labels={expense:'Despesa',income:'Receita',transfer:'Transferência'};
  const rows=[['Data','Tipo','Categoria','Descrição','Conta de origem','Conta de destino','Valor registrado (R$)','Parcela','ID']];
  for(const t of txnFilteredRows()){
    const n=Number(t.amount), valid=Number.isSafeInteger(n)&&n>0;
    const value=valid ? String(Math.trunc(n/100))+','+String(n%100).padStart(2,'0') : 'Inválido: '+String(t.amount??'');
    rows.push([safe(t.date),safe(labels[t.type]||t.type),safe(t.type==='transfer'?'':(getCategory(t.categoryId)?.name||t.categoryId||'')),
      safe(t.note),safe(accountLabel(t.accountId)),safe(t.type==='transfer'?accountLabel(t.toAccountId):''),
      value,safe(t.installment?t.installment.index+'/'+t.installment.total:''),safe(t.id)]);
  }
  return '\ufeff'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
}
function exportFilteredTransactionsCSV() {
  if (ISOLATED_V5_APP) return;
  try {
    const csv=transactionsFilteredCSV();
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='vidaplus-extrato-filtrado-'+todayISO()+'.csv';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    toast('CSV dos lançamentos filtrados exportado');
  } catch(e) { toast('Não foi possível exportar os lançamentos filtrados.'); }
}

function exportTransactionsCSV() {
  const csv = transactionsCSV();
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vidaplus-lancamentos-${todayISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('CSV exportado');
}

/* ---------- orçamento por categoria ---------- */

function openBudgetSheet(catId) {
  const cat = getCategory(catId);
  if (!cat) return;
  openSheet(`
    ${sheetHead('Orçamento')}
    <div class="profile-row">
      <div class="row-ic" style="width:44px;height:44px;border-radius:14px;background:${hexToRgba(cat.color, 0.16)};color:${cat.color}">${icon(cat.icon)}</div>
      <div>
        <div style="font-weight:700;font-size:16px">${esc(cat.name)}</div>
        <div class="sub">Limite mensal de gastos</div>
      </div>
    </div>
    <div class="amount-field">
      <span class="cur">R$</span>
      <input id="bd-amount" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${cat.budget ? esc(amountToInput(cat.budget)) : ''}">
    </div>
    <div class="form-actions">
      ${cat.budget ? `<button class="btn danger" type="button" id="bd-clear">Remover</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="bd-save">Salvar</button>
    </div>
    <p class="hint">Deixe em branco ou zero para ficar sem limite. O valor vale para todos os meses.</p>`, {
    onMount(sh) {
      const input = sh.querySelector('#bd-amount');
      sh.querySelector('#bd-save').addEventListener('click', () => {
        const budget = parseMoneyField(input.value, true);
        if (budget === null || budget < 0) { toast('Informe um limite válido'); input.focus(); return; }
        performOperationalRecord('categories',cat.id,{budget},true, () => {
          closeSheet();
          refresh();
          toast(budget > 0 ? `Orçamento de ${cat.name} salvo` : 'Orçamento removido');
        });
      });
      const clear = sh.querySelector('#bd-clear');
      if (clear) {
        clear.addEventListener('click', () => {
          performOperationalRecord('categories',cat.id,{budget:0},true, () => {
            closeSheet();
            refresh();
            toast('Orçamento removido');
          });
        });
      }
    },
  });
}

/* ---------- contas ---------- */

function openAccountsSheet() {
  const balances = accountBalancesAt();
  openSheet(`
    ${sheetHead('Contas')}
    <div class="list-card">
      ${db.accounts.map((a) => `<button class="row-btn" type="button" data-acc-edit="${a.id}">
        <span class="row-ic" style="background:${hexToRgba(a.color, 0.16)};color:${a.color}">${icon('card')}</span>
        <span class="row-main">
          <span class="row-title">${esc(a.name)}</span>
          <span class="row-sub">${esc(accountTypeLabel(a.type))} · ${esc(fmtMoney(balances.get(a.id)))}</span>
        </span>
        ${icon('chevron-right', 'chev')}
      </button>`).join('')}
    </div>
    ${db.accounts.some(a=>a.type==='credit') ? '<button class="btn primary block" type="button" data-card-payment>Registrar pagamento de cartão</button>' : ''}
    <button class="btn ghost block" type="button" data-acc-edit="__new">${icon('plus')}Nova conta</button>
    <p class="hint">O saldo de cada conta inclui todos os lançamentos, inclusive futuros. Transferências saem da origem e entram no destino.</p>`, {
    onMount(sh) {
      sh.addEventListener('click', (e) => {
        if (e.target.closest('[data-card-payment]')) { closeSheet(true); openCardPaymentSheet(); return; }
        const b = e.target.closest('[data-acc-edit]');
        if (!b) return;
        const id = b.getAttribute('data-acc-edit');
        if (id === '__new') openAccountSheet();
        else openAccountSheet(id);
      });
    },
  });
}

function openAccountSheet(id) {
  const existing = id ? getAccount(id) : null;
  if (ISOLATED_V5_APP && existing?.type==='credit') { closeSheet(true); state.finTab='cartoes'; renderFinance(); return; }
  const form = {
    type: existing ? existing.type : 'checking',
    color: existing ? existing.color : '#007aff',
  };
  const TYPES = [['checking', 'Conta corrente'], ['savings', 'Poupança'], ['cash', 'Dinheiro'], ['credit', 'Cartão de crédito'], ['invest', 'Investimentos']].filter(([type])=>!ISOLATED_V5_APP||type!=='credit');
  const COLORS = ['#007aff', '#34c759', '#5856d6', '#ff9500', '#ff2d55', '#30b0c7', '#8e8e93', '#6366f1'];
  openSheet(`
    ${sheetHead(existing ? 'Editar conta' : 'Nova conta')}
    <div class="form-row">
      <label class="field-label" for="acc-name">Nome</label>
      <input class="input" id="acc-name" placeholder="Ex.: Nubank, Carteira" maxlength="30" value="${existing ? esc(existing.name) : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <label class="field-label" for="acc-type">Tipo</label>
      <div class="select-wrap"><select class="input" id="acc-type">
        ${TYPES.map(([v, l]) => `<option value="${v}" ${form.type === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></div>
    </div>
    <div class="form-row">
      <label class="field-label" for="acc-initial">Saldo inicial (opcional)</label>
      <div class="amount-field" style="margin-bottom:0">
        <span class="cur">R$</span>
        <input id="acc-initial" inputmode="decimal" placeholder="0,00" value="${existing && existing.initial ? esc(amountToInput(existing.initial)) : ''}" autocomplete="off" style="font-size:24px">
      </div>
    </div>
    <div class="form-row">
      <span class="field-label">Cor</span>
      <div class="color-row" id="acc-colors">
        ${COLORS.map((c) => `<button class="color-dot ${form.color === c ? 'active' : ''}" type="button" data-color="${c}" style="background:${c}" aria-label="Cor"></button>`).join('')}
      </div>
    </div>
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="acc-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="acc-save">Salvar</button>
    </div>`, {
    onMount(sh) {
      sh.querySelector('#acc-colors').addEventListener('click', (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        form.color = b.dataset.color;
        $$('#acc-colors .color-dot', sh).forEach((x) => x.classList.toggle('active', x === b));
      });
      sh.querySelector('#acc-save').addEventListener('click', () => {
        const name = sh.querySelector('#acc-name').value.trim();
        if (!name) { toast('Digite um nome para a conta'); return; }
        const initial = parseMoneyField(sh.querySelector('#acc-initial').value, true);
        if (initial === null) { toast('Informe um saldo inicial válido'); sh.querySelector('#acc-initial').focus(); return; }
        const data = {
          name,
          type: sh.querySelector('#acc-type').value,
          initial,
          color: form.color,
        };
        if (ISOLATED_V5_APP && data.type==='credit') { toast('Use o laboratório de cartões'); return; }
        if (existing) {
          performOperationalRecord('accounts',existing.id,data,true, () => {
            closeSheet(true);
            refresh();
            toast('Conta atualizada');
          });
        } else {
          performOperationalRecord('accounts',uid(),data,false, () => {
            closeSheet(true);
            refresh();
            toast('Conta criada');
          });
        }
      });
      const del = sh.querySelector('#acc-del');
      if (del) {
        del.addEventListener('click', () => {
          if (db.accounts.length <= 1) { toast('Mantenha pelo menos uma conta'); return; }
          const used = db.transactions.some((t) => t.accountId === existing.id || t.toAccountId === existing.id)
            || db.rules.some((r) => r.accountId === existing.id)
            || db.transactionTemplates.some((t) => t.accountId === existing.id)
            || db.accountClosings.some((c) => c.accountId === existing.id);
          if (used) { toast('Conta vinculada a lançamentos, modelos ou fechamentos — não é possível excluir'); return; }
          confirmSheet({
            title: 'Excluir conta',
            message: `Excluir "${existing.name}"?`,
            confirmLabel: 'Excluir',
            danger: true,
            onConfirm() {
              performRemoveOperationalRecord('accounts',existing.id, () => {
                closeSheet(true);
                refresh();
                toast('Conta excluída');
              });
            },
          });
        });
      }
    },
  });
}

/* ---------- recorrências ---------- */

function openTransactionTemplatesSheet() {
  const favorites = new Set(favoriteTemplateIds());
  const templates = db.transactionTemplates.slice().sort((a, b) => Number(favorites.has(b.id))-Number(favorites.has(a.id)) || String(a.description || '').localeCompare(String(b.description || ''), 'pt-BR'));
  const rows = templates.map((template) => {
    const category = catDisplay(template.categoryId, template.type);
    const title = template.description || category.name;
    return `<div class="row-btn template-row">
      <span class="row-ic" style="background:${hexToRgba(category.color, 0.16)};color:${category.color}">${icon(category.icon || 'layers')}</span>
      <button class="row-main" type="button" data-template-use="${esc(template.id)}" style="text-align:left">
        <span class="row-title">${esc(title)}</span>
        <span class="row-sub">${template.type === 'income' ? 'Receita' : 'Despesa'} · ${esc(category.name)} · ${esc(accountLabel(template.accountId))} · ${esc(fmtMoney(template.amount))}</span>
      </button>
      ${!ISOLATED_V5_APP ? `<button class="icon-btn template-action" type="button" data-template-favorite="${esc(template.id)}" aria-pressed="${favorites.has(template.id)}" aria-label="${favorites.has(template.id)?'Desfavoritar':'Favoritar'} modelo ${esc(title)}">${favorites.has(template.id)?'★':'☆'}</button>` : ''}
      <button class="icon-btn template-action" type="button" data-template-edit="${esc(template.id)}" aria-label="Editar modelo ${esc(title)}">${icon('edit')}</button>
      <button class="icon-btn template-action danger" type="button" data-template-delete="${esc(template.id)}" aria-label="Excluir modelo ${esc(title)}">${icon('trash')}</button>
    </div>`;
  }).join('');

  openSheet(`
    ${sheetHead('Modelos de lançamento')}
    <p class="sheet-lead">Use um modelo para preencher um novo lançamento. Confira os dados e confirme antes de salvar.</p>
    ${rows ? `<div class="list-card">${rows}</div>` : `<div class="empty compact">${icon('layers')}<p>Nenhum modelo salvo. Crie um para agilizar despesas ou receitas frequentes.</p></div>`}
    <button class="btn primary block" type="button" id="template-new">${icon('plus')}Criar modelo</button>
    <p class="hint">Modelos apenas preenchem o formulário. Eles não lançam valores automaticamente.</p>`, {
    onMount(sh) {
      sh.addEventListener('click', (e) => {
        const use = e.target.closest('[data-template-use]');
        if (use) {
          const templateId = use.dataset.templateUse;
          closeSheet(true);
          openTransactionSheet({ templateId });
          return;
        }
        const favorite = e.target.closest('[data-template-favorite]');
        if (favorite) { if (toggleFavoriteTemplate(favorite.dataset.templateFavorite)) openTransactionTemplatesSheet(); return; }
        const edit = e.target.closest('[data-template-edit]');
        if (edit) { openTransactionTemplateSheet(edit.dataset.templateEdit); return; }
        const remove = e.target.closest('[data-template-delete]');
        if (remove) { deleteTransactionTemplate(remove.dataset.templateDelete); return; }
        if (e.target.closest('#template-new')) openTransactionTemplateSheet();
      });
    },
  });
}

function openTransactionTemplateSheet(id) {
  const existing = id ? db.transactionTemplates.find((template) => template.id === id) : null;
  const form = {
    type: existing && existing.type === 'income' ? 'income' : 'expense',
    categoryId: existing ? existing.categoryId : null,
  };
  const fallback = fallbackCategory(form.type);
  const selectedCategory = form.categoryId ? getCategory(form.categoryId) : null;
  form.categoryId = selectedCategory && selectedCategory.type === form.type ? selectedCategory.id : (fallback ? fallback.id : '');
  const categoryOptions = (type, selectedId) => db.categories.filter((category) => category.type === type)
    .map((category) => `<option value="${esc(category.id)}" ${category.id === selectedId ? 'selected' : ''}>${esc(category.name)}</option>`).join('');
  const accountId = existing && getAccount(existing.accountId) ? existing.accountId : (db.accounts[0] ? db.accounts[0].id : '');

  openSheet(`
    ${sheetHead(existing ? 'Editar modelo' : 'Novo modelo')}
    <p class="sheet-lead">Salve uma descrição, valor, categoria e conta como sugestão reutilizável.</p>
    <div class="type-seg" id="template-type">
      <button class="type-btn ${form.type === 'expense' ? 'active' : ''}" type="button" data-type="expense">Despesa</button>
      <button class="type-btn ${form.type === 'income' ? 'active' : ''}" type="button" data-type="income">Receita</button>
    </div>
    <div class="amount-field ${form.type}" id="template-amount-wrap">
      <span class="cur">R$</span>
      <input id="template-amount" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${existing ? esc(amountToInput(existing.amount)) : ''}">
    </div>
    <div class="form-row">
      <label class="field-label" for="template-description">Descrição sugerida</label>
      <input class="input" id="template-description" maxlength="60" placeholder="Ex.: Mercado, salário, internet" value="${existing ? esc(existing.description || '') : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <label class="field-label" for="template-category">Categoria</label>
      <div class="select-wrap"><select class="input" id="template-category">${categoryOptions(form.type, form.categoryId)}</select></div>
    </div>
    <div class="form-row">
      <label class="field-label" for="template-account">Conta</label>
      <div class="select-wrap"><select class="input" id="template-account">${accountOptionsHTML(accountId)}</select></div>
    </div>
    <div class="form-actions">
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="template-save">Salvar modelo</button>
    </div>`, {
    onMount(sh) {
      const categorySelect = sh.querySelector('#template-category');
      sh.querySelector('#template-type').addEventListener('click', (e) => {
        const button = e.target.closest('[data-type]');
        if (!button) return;
        form.type = button.dataset.type === 'income' ? 'income' : 'expense';
        $$('#template-type .type-btn', sh).forEach((candidate) => candidate.classList.toggle('active', candidate === button));
        const wrap = sh.querySelector('#template-amount-wrap');
        wrap.classList.remove('expense', 'income');
        wrap.classList.add(form.type);
        const defaultCategory = fallbackCategory(form.type);
        form.categoryId = defaultCategory ? defaultCategory.id : '';
        categorySelect.innerHTML = categoryOptions(form.type, form.categoryId);
      });
      sh.querySelector('#template-save').addEventListener('click', () => {
        const amount = parseMoneyField(sh.querySelector('#template-amount').value);
        if (amount <= 0) { toast('Informe um valor maior que zero'); sh.querySelector('#template-amount').focus(); return; }
        const description = sh.querySelector('#template-description').value.trim();
        const category = getCategory(categorySelect.value);
        if (!category || category.type !== form.type) { toast('Escolha uma categoria válida'); return; }
        const selectedAccount = sh.querySelector('#template-account').value;
        if (!selectedAccount || !getAccount(selectedAccount)) { toast('Escolha uma conta'); return; }
        const data = { type: form.type, amount, description, categoryId: category.id, accountId: selectedAccount, updatedAt: Date.now() };
        performOperationalRecord('transactionTemplates',existing?.id||uid(),{...data,...(!existing?{createdAt:Date.now()}:{})},!!existing, () => {
          closeSheet(true);
          refresh();
          openTransactionTemplatesSheet();
          toast(existing ? 'Modelo atualizado' : 'Modelo salvo');
        });
      });
    },
  });
}

function deleteTransactionTemplate(id) {
  const template = db.transactionTemplates.find((item) => item.id === id);
  if (!template) return;
  const title = template.description || catDisplay(template.categoryId, template.type).name;
  confirmSheet({
    title: 'Excluir modelo',
    message: `Excluir o modelo "${title}"? Os lançamentos já criados permanecem no histórico.`,
    confirmLabel: 'Excluir modelo',
    danger: true,
    onConfirm() {
      performRemoveOperationalRecord('transactionTemplates',id, () => {
        closeSheet(true);
        refresh();
        openTransactionTemplatesSheet();
        toast('Modelo excluído');
      });
    },
  });
}

function openRulesSheet() {
  if(!ISOLATED_V5_APP){closeSheet(true);state.finTab='recorrencias';switchTab('finance');return;}
  const rules = db.rules.slice().sort((a, b) => (Number(a.day) || 1) - (Number(b.day) || 1));
  openSheet(`
    ${sheetHead('Contas fixas e recorrentes')}
    <p class="sheet-lead">Lançamentos recorrentes são criados automaticamente todo mês no dia escolhido.</p>
    ${rules.length ? `<div class="list-card">
      ${rules.map((r) => {
        const cat = catDisplay(r.categoryId, r.type);
        return `<div class="row-btn">
          <span class="row-ic" style="background:${hexToRgba(cat.color, 0.16)};color:${cat.color}">${icon('repeat')}</span>
          <button class="row-main" type="button" data-rule-edit="${r.id}" style="text-align:left">
            <span class="row-title">${esc(r.description || cat.name)}</span>
            <span class="row-sub">${r.type === 'income' ? '+' : '−'} ${esc(fmtMoney(r.amount))} · todo dia ${Math.min(Number(r.day) || 1, 31)}${r.active ? '' : ' · pausada'}</span>
          </button>
          <label class="switch"><input type="checkbox" data-rule-toggle="${r.id}" ${r.active ? 'checked' : ''} aria-label="Ativar recorrência"><span></span></label>
        </div>`;
      }).join('')}
    </div>` : `<div class="empty compact">${icon('repeat')}<p>Nenhuma recorrência. Cadastre contas fixas como aluguel, internet ou assinaturas.</p></div>`}
    <button class="btn ghost block" type="button" id="rule-new">${icon('plus')}Nova recorrência</button>`, {
    onMount(sh) {
      sh.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rule-edit]');
        if (b) { openRuleSheet(b.dataset.ruleEdit); return; }
        if (e.target.closest('#rule-new')) openRuleSheet();
      });
      sh.addEventListener('change', (e) => {
        const c = e.target.closest('[data-rule-toggle]');
        if (!c) return;
        const r = db.rules.find((x) => x.id === c.getAttribute('data-rule-toggle'));
        if (!r) return;
        const active=c.checked;
        if (ISOLATED_V5_APP) c.checked=r.active;
        performRuleAndOccurrences(r.id,{active},true, () => {
          toast(active ? 'Recorrência ativada' : 'Recorrência pausada');
          refresh();
          openRulesSheet();
        });
      });
    },
  });
}

function openRuleSheet(id) {
  if(!ISOLATED_V5_APP&&id&&VidaRecurringV4.config(db.rules.find(r=>r.id===id)||{})){openEnhancedRuleSheet({id});return;}
  const existing = id ? db.rules.find((r) => r.id === id) : null;
  const form = {
    type: existing ? (existing.type === 'income' ? 'income' : 'expense') : 'expense',
    categoryId: existing ? existing.categoryId : null,
    accountId: existing ? existing.accountId : (db.accounts[0] ? db.accounts[0].id : ''),
  };
  if (form.type === 'expense' || form.type === 'income') {
    const cur = form.categoryId ? getCategory(form.categoryId) : null;
    const fb = fallbackCategory(form.type);
    form.categoryId = cur && cur.type === form.type ? cur.id : (fb ? fb.id : null);
  }
  const catOptions = (type, activeId) => db.categories.filter((c) => c.type === type)
    .map((c) => `<option value="${esc(c.id)}" ${c.id === activeId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

  openSheet(`
    ${sheetHead(existing ? 'Editar recorrência' : 'Nova recorrência')}
    <div class="type-seg" id="rule-type">
      <button class="type-btn ${form.type === 'expense' ? 'active' : ''}" type="button" data-type="expense">Despesa</button>
      <button class="type-btn ${form.type === 'income' ? 'active' : ''}" type="button" data-type="income">Receita</button>
    </div>
    <div class="amount-field ${form.type}" id="rule-amount-wrap">
      <span class="cur">R$</span>
      <input id="rule-amount" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${existing ? esc(amountToInput(existing.amount)) : ''}">
    </div>
    <div class="form-row">
      <label class="field-label" for="rule-desc">Descrição</label>
      <input class="input" id="rule-desc" placeholder="Ex.: Aluguel, Streaming, Salário" maxlength="50" value="${existing ? esc(existing.description || '') : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <label class="field-label" for="rule-cat">Categoria</label>
      <div class="select-wrap"><select class="input" id="rule-cat">${catOptions(form.type, form.categoryId)}</select></div>
    </div>
    <div class="form-row two">
      <div>
        <label class="field-label" for="rule-acc">Conta</label>
        <div class="select-wrap"><select class="input" id="rule-acc">${accountOptionsHTML(form.accountId)}</select></div>
      </div>
      <div>
        <label class="field-label" for="rule-day">Dia do mês</label>
        <input class="input" id="rule-day" type="number" inputmode="numeric" min="1" max="31" value="${existing ? Math.min(31, Math.max(1, Number(existing.day) || 1)) : 1}">
      </div>
    </div>
    <div class="setting-row" style="margin-bottom:4px">
      <span class="row-l">${icon('repeat')}<span>Ativa<small>Lança automaticamente todo mês</small></span></span>
      <label class="switch"><input type="checkbox" id="rule-active" ${!existing || existing.active ? 'checked' : ''} aria-label="Ativa"><span></span></label>
    </div>
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="rule-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="rule-save">Salvar</button>
    </div>
    <p class="hint">Se o dia escolhido não existir no mês (ex.: 31 em fevereiro), será usado o último dia do mês.</p>`, {
    onMount(sh) {
      const catSel = sh.querySelector('#rule-cat');
      const setType = (type) => {
        form.type = type;
        $$('#rule-type .type-btn', sh).forEach((b) => b.classList.toggle('active', b.dataset.type === type));
        const wrap = sh.querySelector('#rule-amount-wrap');
        wrap.classList.remove('expense', 'income');
        wrap.classList.add(type);
        const fb = fallbackCategory(type);
        catSel.innerHTML = catOptions(type, fb ? fb.id : null);
      };
      sh.querySelector('#rule-type').addEventListener('click', (e) => {
        const b = e.target.closest('[data-type]');
        if (b) setType(b.dataset.type);
      });
      sh.querySelector('#rule-save').addEventListener('click', () => {
        const amount = parseMoneyField(sh.querySelector('#rule-amount').value);
        if (amount <= 0) { toast('Informe um valor maior que zero'); return; }
        const categoryId = catSel.value;
        const cat = getCategory(categoryId);
        const accountId = sh.querySelector('#rule-acc').value;
        if (!accountId || !getAccount(accountId)) { toast('Escolha uma conta'); return; }
        const dayRaw = parseInt(sh.querySelector('#rule-day').value, 10);
        const day = Math.min(31, Math.max(1, isFinite(dayRaw) ? dayRaw : 1));
        const data = {
          description: sh.querySelector('#rule-desc').value.trim() || (cat ? cat.name : 'Recorrente'),
          amount, type: form.type, categoryId, accountId, day,
          active: sh.querySelector('#rule-active').checked,
        };
        performRuleAndOccurrences(existing?.id||uid(),data,!!existing, () => {
          closeSheet(true);
          refresh();
          toast(existing ? 'Recorrência atualizada' : 'Recorrência criada');
        });
      });
      const del = sh.querySelector('#rule-del');
      if (del) {
        del.addEventListener('click', () => {
          confirmSheet({
            title: 'Excluir recorrência',
            message: 'A recorrência será excluída. Os lançamentos já criados por ela serão mantidos.',
            confirmLabel: 'Excluir',
            danger: true,
            onConfirm() {
              performRemoveOperationalRecord('rules',existing.id, () => {
                closeSheet(true);
                refresh();
                toast('Recorrência excluída');
              });
            },
          });
        });
      }
    },
  });
}

/* ---------- metas ---------- */

function openGoalSheet(id) {
  const existing = id ? db.goals.find((g) => g.id === id) : null;
  const form = { color: existing ? existing.color : '#6366f1' };
  const COLORS = ['#6366f1', '#34c759', '#007aff', '#ff9500', '#af52de', '#ff2d55'];
  openSheet(`
    ${sheetHead(existing ? 'Editar meta' : 'Nova meta')}
    <div class="form-row">
      <label class="field-label" for="goal-name">Nome da meta</label>
      <input class="input" id="goal-name" placeholder="Ex.: Reserva de emergência" maxlength="40" value="${existing ? esc(existing.name) : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <label class="field-label" for="goal-target">Valor da meta</label>
      <div style="display:flex;gap:8px;align-items:center;min-width:0">
        <div class="amount-field" style="margin-bottom:0;flex:1">
          <span class="cur">R$</span>
          <input id="goal-target" inputmode="decimal" placeholder="0,00" value="${existing ? esc(amountToInput(existing.target)) : ''}" autocomplete="off" style="font-size:24px">
        </div>
      </div>
    </div>
    <div class="form-row">
      <label class="field-label" for="goal-saved">Já guardado (opcional)</label>
      <div class="amount-field" style="margin-bottom:0">
        <span class="cur">R$</span>
        <input id="goal-saved" inputmode="decimal" placeholder="0,00" value="${existing && existing.saved ? esc(amountToInput(existing.saved)) : ''}" autocomplete="off" style="font-size:24px">
      </div>
    </div>
    <div class="form-row">
      <label class="field-label" for="goal-deadline">Prazo (opcional)</label>
      <input class="input" id="goal-deadline" type="date" value="${existing && existing.deadline ? esc(existing.deadline) : ''}">
    </div>
    <div class="form-row">
      <span class="field-label">Cor</span>
      <div class="color-row" id="goal-colors">
        ${COLORS.map((c) => `<button class="color-dot ${form.color === c ? 'active' : ''}" type="button" data-color="${c}" style="background:${c}" aria-label="Cor"></button>`).join('')}
      </div>
    </div>
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="goal-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="goal-save">Salvar</button>
    </div>`, {
    onMount(sh) {
      sh.querySelector('#goal-colors').addEventListener('click', (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        form.color = b.dataset.color;
        $$('#goal-colors .color-dot', sh).forEach((x) => x.classList.toggle('active', x === b));
      });
      sh.querySelector('#goal-save').addEventListener('click', () => {
        const name = sh.querySelector('#goal-name').value.trim();
        if (!name) { toast('Digite um nome para a meta'); return; }
        const target = parseMoneyField(sh.querySelector('#goal-target').value);
        if (target <= 0) { toast('Informe o valor da meta'); return; }
        const saved = parseMoneyField(sh.querySelector('#goal-saved').value, true);
        if (saved === null || saved < 0) { toast('Informe um valor guardado válido'); return; }
        const deadlineRaw = sh.querySelector('#goal-deadline').value;
        const data = {
          name, target, saved,
          deadline: isValidDateISO(deadlineRaw) ? deadlineRaw : '',
          color: form.color,
        };
        if (existing) {
          performOperationalRecord('goals',existing.id,data,true, () => {
            closeSheet(true);
            refresh();
            toast('Meta atualizada');
          });
        } else {
          performOperationalRecord('goals',uid(),data,false, () => {
            closeSheet(true);
            refresh();
            toast('Meta criada');
          });
        }
      });
      const del = sh.querySelector('#goal-del');
      if (del) {
        del.addEventListener('click', () => {
          confirmSheet({
            title: 'Excluir meta',
            message: `Excluir a meta "${existing.name}"?`,
            confirmLabel: 'Excluir',
            danger: true,
            onConfirm() {
              performRemoveOperationalRecord('goals',existing.id, () => {
                closeSheet(true);
                refresh();
                toast('Meta excluída');
              });
            },
          });
        });
      }
    },
  });
}

function openDepositSheet(goalId) {
  const g = db.goals.find((x) => x.id === goalId);
  if (!g) return;
  const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
  openSheet(`
    ${sheetHead('Guardar valor')}
    <div class="profile-row">
      <div class="row-ic" style="width:44px;height:44px;border-radius:14px;background:${hexToRgba(g.color, 0.16)};color:${g.color}">${icon('target')}</div>
      <div>
        <div style="font-weight:700;font-size:16px">${esc(g.name)}</div>
        <div class="sub">${esc(fmtMoney(g.saved))} de ${esc(fmtMoney(g.target))} · ${pct}%</div>
      </div>
    </div>
    <div class="amount-field">
      <span class="cur">R$</span>
      <input id="dep-amount" inputmode="decimal" placeholder="0,00" autocomplete="off">
    </div>
    <div class="form-actions">
      <button class="btn ghost" type="button" id="dep-remove">Resgatar</button>
      <button class="btn primary" type="button" id="dep-add">${icon('plus')}Guardar</button>
    </div>
    <p class="hint">Guardar e resgatar apenas atualizam o valor da meta; não movem dinheiro entre contas.</p>`, {
    onMount(sh) {
      const input = sh.querySelector('#dep-amount');
      const apply = (sign) => {
        const cents = parseMoneyField(input.value);
        if (cents <= 0) { toast('Informe um valor maior que zero'); return; }
        if (sign < 0 && g.saved <= 0) { toast('Essa meta ainda não tem valor guardado'); return; }
        try { performOperationalPlan(VidaOperationalPlan.deposit(db,g.id,cents,sign), () => {
          closeSheet(true);
          refresh();
          toast(sign > 0 ? 'Valor guardado na meta' : 'Valor resgatado da meta');
        }); } catch(e){toast(e.message);}
      };
      sh.querySelector('#dep-add').addEventListener('click', () => apply(1));
      sh.querySelector('#dep-remove').addEventListener('click', () => apply(-1));
    },
  });
}

/* ---------- Central V4 de recorrências / lançamento rápido ---------- */
const recurringView={type:'all'};
const recurringLabels={paid:'Liquidado',partial:'Parcial',overdue:'Vencido',pending:'Pendente',excess:'Excesso — revisar'};
const recurringFrequency={monthly:'Mensal',weekly:'Semanal',fortnightly:'Quinzenal (14 dias)',annual:'Anual'};
function recurringCenterHTML(){
  const mk=state.finMonth||currentMonth(),from=mk+'-01',to=clampDay(mk,31),today=todayISO();
  const rows=db.rules.flatMap(r=>[...new Set([...VidaRecurringV4.dates(r,from,to),...db.transactions.filter(t=>t.ruleId===r.id&&t.occurrenceDate>=from&&t.occurrenceDate<=to).map(t=>t.occurrenceDate)])].map(date=>({r,date,...VidaRecurringV4.status(db,r,date,today)}))).sort((a,b)=>a.date.localeCompare(b.date)||String(a.r.description||'').localeCompare(String(b.r.description||'')));
  const totals=type=>rows.filter(x=>x.r.type===type).reduce((a,x)=>({planned:a.planned+x.planned,actual:a.actual+x.paid}),{planned:0,actual:0});
  const inc=totals('income'),exp=totals('expense');
  const filtered=rows.filter(x=>recurringView.type==='all'||x.r.type===recurringView.type);
  const days=Array.from({length:daysInMonth(mk)},(_,i)=>mk+'-'+pad2(i+1));
  const duplicates=VidaRecurringV4.duplicates(db.transactions.filter(t=>monthKey(t.date||'')===mk));
  const suggestions=VidaRecurringV4.suggestions(db);
  return `${finMonthNavHTML()}
    <div class="recurring-metrics tiles">
      <div class="tile"><span class="tile-label">Receitas previstas / realizadas</span><b class="tile-value">${fmtMoney(inc.planned)}</b><p class="hint">${fmtMoney(inc.actual)} recebido</p></div>
      <div class="tile"><span class="tile-label">Despesas previstas / realizadas</span><b class="tile-value">${fmtMoney(exp.planned)}</b><p class="hint">${fmtMoney(exp.actual)} pago</p></div>
      <div class="tile"><span class="tile-label">Saldo previsto das recorrências</span><b class="tile-value">${fmtMoney(inc.planned-exp.planned)}</b></div>
      <div class="tile"><span class="tile-label">Saldo realizado das recorrências</span><b class="tile-value">${fmtMoney(inc.actual-exp.actual)}</b></div>
    </div>
    <div class="recurring-toolbar"><button class="btn primary" type="button" data-rec-new="expense">+ Despesa fixa</button><button class="btn ghost" type="button" data-rec-new="income">+ Receita fixa</button></div>
    <section class="card"><h3>Calendário financeiro</h3><div class="recurring-calendar">${days.map(d=>{const due=rows.filter(x=>x.date===d);return `<button class="btn ghost small ${d===today?'rec-today':''}" type="button" data-rec-day="${d}" aria-label="${esc(humanDate(d))} · ${due.length} compromisso(s)">${+d.slice(8)}${due.length?`<small>${due.length}</small>`:''}</button>`}).join('')}</div></section>
    <section class="card"><h3>Compromissos do mês</h3><div class="chips">${[['all','Todos'],['expense','Despesas'],['income','Receitas']].map(([k,l])=>`<button class="chip ${recurringView.type===k?'active':''}" type="button" data-rec-filter="${k}">${l}</button>`).join('')}</div>
    ${filtered.map(x=>`<div class="recurring-row" data-rec-row-date="${x.date}"><div><strong>${esc(x.r.description||'Recorrência')}</strong><small>${esc(humanDate(x.date))} · ${esc(accountLabel(x.r.accountId))} · ${x.r.type==='income'?'Receita':'Despesa'}</small></div><div><b>${fmtMoney(x.expected)}</b><small>${recurringLabels[x.state]} · ${fmtMoney(x.paid)} realizado</small></div>${VidaRecurringV4.config(x.r)&&VidaRecurringV4.enabled(x.r)&&x.remaining>0?`<button class="btn small ghost" type="button" data-rec-pay="${esc(x.r.id)}" data-rec-date="${x.date}">${x.r.type==='income'?'Receber':'Pagar'}</button>`:''}</div>`).join('')||'<p class="hint">Nenhum compromisso neste mês.</p>'}</section>
    <section class="card"><h3>Cadastros</h3>${db.rules.map(r=>`<button class="list-row-btn" type="button" data-rec-edit="${esc(r.id)}"><span class="list-row-main"><b>${esc(r.description||'Recorrência')}</b><small>${r.type==='income'?'Receita':'Despesa'} · ${VidaRecurringV4.config(r)?recurringFrequency[r.schedule.frequency]:'Mensal (legado)'} · ${VidaRecurringV4.enabled(r)?'Ativa':'Pausada'}</small></span><b>${fmtMoney(r.amount)}</b>${icon('chevron-right')}</button>`).join('')||'<p class="hint">Cadastre seus compromissos fixos.</p>'}</section>
    <section class="card"><h3>Possíveis duplicidades</h3><p class="hint">Coincidências de conta, categoria, tipo, data, valor e descrição; confira antes de excluir.</p>${duplicates.map(g=>`<div class="recurring-row"><div><b>${esc(g[0].note||'Sem descrição')}</b><small>${esc(humanDate(g[0].date))} · ${fmtMoney(g[0].amount)} · ${g.length} registros</small></div><div>${g.map(t=>`<button class="btn small ghost" type="button" data-tx-id="${esc(t.id)}">Ver</button>`).join(' ')}</div></div>`).join('')||'<p class="hint">Nenhuma coincidência no mês.</p>'}</section>
    <section class="card"><h3>Sugestões pelo histórico</h3><p class="hint">Movimentos semelhantes em pelo menos dois meses; nada é cadastrado automaticamente.</p>${suggestions.map(t=>`<button class="list-row-btn" type="button" data-rec-suggest="${esc(t.id)}"><span class="list-row-main"><b>${esc(t.note)}</b><small>${esc(accountLabel(t.accountId))} · ${fmtMoney(t.amount)}</small></span>Revisar</button>`).join('')||'<p class="hint">Sem sugestões no momento.</p>'}</section>`;
}
function handleRecurringClick(e){
  const b=e.target.closest('[data-rec-new],[data-rec-edit],[data-rec-pay],[data-rec-filter],[data-rec-suggest],[data-rec-day]');
  if(!b)return false;
  if(b.dataset.recNew)openEnhancedRuleSheet({type:b.dataset.recNew});
  else if(b.dataset.recEdit){const r=db.rules.find(r=>r.id===b.dataset.recEdit);if(r)VidaRecurringV4.config(r)?openEnhancedRuleSheet({id:r.id}):openRuleSheet(r.id);}
  else if(b.dataset.recPay)openRecurringPayment(b.dataset.recPay,b.dataset.recDate);
  else if(b.dataset.recFilter){recurringView.type=b.dataset.recFilter;renderFinBody();}
  else if(b.dataset.recSuggest){const t=db.transactions.find(t=>t.id===b.dataset.recSuggest);if(t)openEnhancedRuleSheet({type:t.type,template:t});}
  else if(b.dataset.recDay){recurringView.type='all';renderFinBody();document.querySelector('[data-rec-row-date="'+b.dataset.recDay+'"]')?.scrollIntoView?.({block:'center'});}
  return true;
}
function openEnhancedRuleSheet(opts={}){
  const r=opts.id?db.rules.find(r=>r.id===opts.id):null,t=opts.template||{},s=r?.schedule||{};
  let type=r?.type||opts.type||'expense';
  const linked=!!r&&db.transactions.some(t=>t.ruleId===r.id);
  const cats=()=>db.categories.filter(c=>c.type===type).map(c=>`<option value="${esc(c.id)}" ${c.id===(r?.categoryId||t.categoryId)?'selected':''}>${esc(c.name)}</option>`).join('');
  openSheet(`${sheetHead(r?'Editar compromisso':'Nova recorrência')}
    <div class="form-row"><label class="field-label" for="rec-type">Tipo</label><select class="input" id="rec-type" ${linked?'disabled':''}><option value="expense" ${type==='expense'?'selected':''}>Despesa fixa</option><option value="income" ${type==='income'?'selected':''}>Receita fixa</option></select></div>
    <div class="form-row"><label class="field-label" for="rec-name">Descrição</label><input class="input" id="rec-name" maxlength="60" value="${esc(r?.description||t.note||'')}"></div>
    <div class="form-row"><label class="field-label" for="rec-value">Valor previsto (R$)</label><input class="input" id="rec-value" inputmode="decimal" value="${r||t.amount?esc(amountToInput(r?.amount||t.amount)):''}"></div>
    <div class="form-row two"><div><label class="field-label" for="rec-cat">Categoria</label><select class="input" id="rec-cat">${cats()}</select></div><div><label class="field-label" for="rec-acc">Conta</label><select class="input" id="rec-acc">${accountOptionsHTML(r?.accountId||t.accountId||quickEntryDefaults().accountId||db.accounts[0]?.id)}</select></div></div>
    <div class="form-row"><label class="field-label" for="rec-frequency">Frequência</label><select class="input" id="rec-frequency" ${linked?'disabled':''}>${Object.entries(recurringFrequency).map(([k,l])=>`<option value="${k}" ${(s.frequency||'monthly')===k?'selected':''}>${l}</option>`).join('')}</select></div>
    <div class="form-row two"><div><label class="field-label" for="rec-start">Primeiro vencimento</label><input class="input" id="rec-start" type="date" value="${esc(s.start||todayISO())}" ${linked?'disabled':''}></div><div><label class="field-label" for="rec-end">Terminar em (opcional)</label><input class="input" id="rec-end" type="date" value="${esc(s.end||'')}"></div></div>
    <label class="setting-row"><span>Valor variável (confirmar valor efetivo)</span><input id="rec-variable" type="checkbox" ${s.variable?'checked':''}></label>
    <div class="form-row"><label class="field-label" for="rec-mode">Registro</label><select class="input" id="rec-mode"><option value="manual" ${s.mode!=='auto'?'selected':''}>Confirmar pagamento ou recebimento</option><option value="auto" ${s.mode==='auto'?'selected':''}>Automático no vencimento (ao abrir o app)</option></select></div>
    <label class="setting-row"><span>Recorrência ativa</span><input id="rec-enabled" type="checkbox" ${s.enabled===false?'':'checked'}></label>
    <p class="hint">Valores variáveis exigem confirmação. Dias inexistentes no mês usam o último dia. Lançamentos já realizados são preservados; o automático não retroage a meses anteriores.</p>
    <div class="form-actions">${r?'<button class="btn danger" id="rec-delete" type="button">Excluir</button>':''}<button class="btn ghost" data-close="1" type="button">Cancelar</button><button class="btn primary" id="rec-save" type="button">Salvar</button></div>`,{onMount(sh){
      const q=id=>sh.querySelector('#'+id);
      const variable=()=>{if(q('rec-variable').checked)q('rec-mode').value='manual';q('rec-mode').disabled=q('rec-variable').checked;};variable();
      q('rec-variable').onchange=variable;q('rec-type').onchange=()=>{type=q('rec-type').value;q('rec-cat').innerHTML=cats();};
      q('rec-save').onclick=()=>{
        const amount=parseMoneyField(q('rec-value').value),start=q('rec-start').value,end=q('rec-end').value,accountId=q('rec-acc').value,categoryId=q('rec-cat').value,description=q('rec-name').value.trim();
        if(!Number.isSafeInteger(amount)||amount<=0||!description||!isValidDateISO(start)||end&&(!isValidDateISO(end)||end<start)||!getAccount(accountId)||getCategory(categoryId)?.type!==type){toast('Confira todos os campos e datas');return;}
        if(linked&&end&&db.transactions.some(t=>t.ruleId===r.id&&t.occurrenceDate>end)){toast('O término deve preservar os compromissos já realizados');return;}
        const data={description,amount,type,accountId,categoryId,day:+start.slice(8),active:false,schedule:{version:1,enabled:q('rec-enabled').checked,frequency:q('rec-frequency').value,start,end:end||null,variable:q('rec-variable').checked,mode:q('rec-mode').value}};
        try{const cmds=VidaOperationalPlan.upsert(db,'rules',r?.id||uid(),data,{edit:!!r});const next=VidaOperationalPlan.apply(db,cmds);if(commitOperationalPlan([...cmds,...VidaRecurringV4.automatic(next,todayISO())])){closeSheet(true);refresh();toast('Recorrência salva');}}catch(e){toast(e.message);}
      };
      if(r)q('rec-delete').onclick=()=>confirmSheet({title:'Excluir recorrência',message:'Os lançamentos já realizados serão mantidos.',confirmLabel:'Excluir',danger:true,onConfirm(){if(removeOperationalRecord('rules',r.id)){closeSheet(true);refresh();}}});
    }});
}
function openRecurringPayment(id,due){
  const r=db.rules.find(r=>r.id===id);if(!r)return;
  const st=VidaRecurringV4.status(db,r,due,todayISO());if(st.remaining<=0){toast('Compromisso já realizado');return;}
  openSheet(`${sheetHead(r.type==='income'?'Confirmar recebimento':'Confirmar pagamento')}<p>${esc(r.description)} · ${esc(humanDate(due))}</p>
    <div class="form-row"><label class="field-label" for="rec-pay-total">Valor total da ocorrência (R$)</label><input class="input" id="rec-pay-total" inputmode="decimal" value="${esc(amountToInput(st.expected))}" ${!r.schedule.variable||st.rows.length?'readonly':''}></div>
    <div class="form-row"><label class="field-label" for="rec-pay-amount">Valor realizado agora (R$)</label><input class="input" id="rec-pay-amount" inputmode="decimal" value="${esc(amountToInput(st.remaining))}"></div>
    <div class="form-row"><label class="field-label" for="rec-pay-date">Data real</label><input class="input" id="rec-pay-date" type="date" value="${todayISO()}"></div>
    <p class="hint">Valor parcial mantém o restante pendente. Confira se já lançou o movimento no extrato.</p><button class="btn primary block" id="rec-pay-save" type="button">Confirmar</button>`,{onMount(sh){
      let duplicateAck='';
      sh.querySelector('#rec-pay-save').onclick=()=>{try{
        const live=db.rules.find(x=>x.id===id);if(!live)throw Error('Recorrência não encontrada');
        const amount=parseMoneyField(sh.querySelector('#rec-pay-amount').value),expected=parseMoneyField(sh.querySelector('#rec-pay-total').value),date=sh.querySelector('#rec-pay-date').value,signature=JSON.stringify([amount,expected,date]);
        let cmds;try{cmds=VidaRecurringV4.pay(db,live,due,{amount,expected,date,today:todayISO(),id:uid(),allowDuplicate:duplicateAck===signature});}catch(e){if(e.message.startsWith('Possível duplicidade'))duplicateAck=signature;throw e;}
        if(commitOperationalPlan(cmds)){closeSheet(true);refresh();toast('Movimento registrado');}
      }catch(e){toast(e.message);}};
    }});
}
function openBatchSheet(){
  const mem=quickEntryDefaults(),date=isValidDateISO(mem.date)?mem.date:todayISO();
  const row=()=>`<div class="batch-row card"><div class="form-row two"><div><label class="field-label">Tipo</label><select class="input batch-type"><option value="expense">Despesa</option><option value="income">Receita</option></select></div><div><label class="field-label">Valor (R$)</label><input class="input batch-value" inputmode="decimal"></div></div><div class="form-row"><label class="field-label">Descrição</label><input class="input batch-note" maxlength="60"></div><div class="form-row two"><div><label class="field-label">Categoria</label><select class="input batch-cat">${db.categories.filter(c=>c.type==='expense').map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div><div><label class="field-label">Conta</label><select class="input batch-account">${accountOptionsHTML(mem.accountId||db.accounts[0]?.id)}</select></div></div><div class="form-row"><label class="field-label">Data</label><input class="input batch-date" type="date" value="${date}"></div><button class="btn small ghost batch-remove" type="button">Remover linha</button></div>`;
  openSheet(`${sheetHead('Lançamento em lote')}<p class="hint">Preencha as linhas e confirme o lote inteiro. Nenhum registro será salvo parcialmente.</p><div id="batch-rows">${row()}</div><div class="form-actions"><button class="btn ghost" id="batch-add" type="button">+ Linha</button><button class="btn primary" id="batch-save" type="button">Salvar lote</button></div>`,{onMount(sh){
    let ack='';const rows=sh.querySelector('#batch-rows');sh.querySelector('#batch-add').onclick=()=>{if(rows.children.length<50)rows.insertAdjacentHTML('beforeend',row());};
    rows.addEventListener('change',e=>{if(e.target.matches('.batch-type'))e.target.closest('.batch-row').querySelector('.batch-cat').innerHTML=db.categories.filter(c=>c.type===e.target.value).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');});
    rows.addEventListener('click',e=>{if(e.target.closest('.batch-remove')&&rows.children.length>1)e.target.closest('.batch-row').remove();});
    sh.querySelector('#batch-save').onclick=()=>{try{const entries=[...rows.children].map((el,i)=>{const v=c=>el.querySelector('.batch-'+c).value,type=v('type'),amount=parseMoneyField(v('value')),accountId=v('account'),categoryId=v('cat'),date=v('date');if(!Number.isSafeInteger(amount)||amount<=0||!getAccount(accountId)||getCategory(categoryId)?.type!==type||!isValidDateISO(date))throw Error('Confira a linha '+(i+1));return {type,amount,accountId,categoryId,date,note:v('note').trim(),toAccountId:null};});
      const keys=new Set(db.transactions.map(VidaRecurringV4.fingerprint));let duplicate=false;for(const x of entries){const k=VidaRecurringV4.fingerprint(x);if(keys.has(k))duplicate=true;keys.add(k);}
      const signature=JSON.stringify(entries);if(duplicate&&ack!==signature){ack=signature;toast('Possível duplicidade. Revise as linhas e toque novamente para confirmar.');return;}
      const cmds=entries.flatMap(data=>VidaTransactionPlan.plan(db.transactions,{action:'create',data,parts:1,uid}).commands);
      if(commitOperationalPlan(cmds)){const last=entries.at(-1);rememberQuickEntry(last.date,last.accountId);closeSheet(true);refresh();toast(entries.length+' lançamentos salvos');}
    }catch(e){toast(e.message);}};
  }});
}

/* 1.10.9 — Saldos do extrato V4, sem modificar o histórico. */
function txnMoney(value){return esc(fmtMoney(value));}
function txnLedgerPeriodHTML(ledger,pre,to,scope,from){
  const start=ledger.daily.get(pre),end=ledger.daily.get(to);
  const selected=ledger.accounts[0];
  const format=x=>x?.valid?txnMoney(x.net):'Indisponível';
  const label=scope?selected?.name||'Conta':'Todas as contas · saldo líquido';
  return `<section class="card txn-ledger-period" aria-label="Saldos do período">
    <div class="section-head"><h3 class="section-title">${esc(label)}</h3></div>
    <div class="txn-ledger-totals"><div><span>Saldo inicial em ${esc(humanDate(from))}</span><strong data-txn-balance-start>${format(start)}</strong></div><div><span>Saldo final em ${esc(humanDate(to))}</span><strong data-txn-balance-end>${format(end)}</strong></div></div>
    ${!scope&&end?.valid?`<p class="hint">Saldo em contas sem cartão: ${txnMoney(end.cash)} · Saldo dos cartões: ${txnMoney(end.credit)}</p>`:''}
    <p class="hint">Saldos calculados pelo histórico completo, incluindo lançamentos não exibidos pelos filtros. ${to>todayISO()?'O período inclui datas futuras; valores posteriores a hoje são previstos pelos registros. ':''}A ordem intradiária usa a data de registro, não o horário bancário.</p>
  </section>`;
}
function txnLedgerDayHTML(date,day,scope){
  if(!day?.valid)return '<div class="txn-ledger-day"><span class="hint">Saldo indisponível: revise registros ou valores inconsistentes.</span></div>';
  const future=date>todayISO(),labels={matched:'Conferido',mismatch:'Divergência',partial:'Conferência parcial',pending:'Não conferido'};
  const status=future?'Data futura':labels[day.status]||'Revisar';
  return `<div class="txn-ledger-day">
    <div class="txn-ledger-head"><div><small>${scope?'Saldo final da conta':'Saldo líquido final'}${future?' · previsto':''}</small><strong data-txn-day-balance="${esc(date)}">${txnMoney(day.net)}</strong></div><div class="txn-ledger-status"><span class="close-diff ${day.status==='matched'&&!future?'match':day.status==='mismatch'&&!future?'mismatch':''}">${esc(status)}</span>${!future?`<button type="button" class="btn ghost small" data-txn-reconcile="${esc(date)}">Conferir</button>`:''}</div></div>
    ${!scope?`<p class="hint txn-ledger-split">Contas sem cartão: ${txnMoney(day.cash)} · Cartões: ${txnMoney(day.credit)}</p>`:''}
    <details class="txn-ledger-breakdown" ${scope?'open':''}><summary>${scope?'Conferência da conta':'Saldos por conta'}</summary><div>${day.details.map(a=>`<div class="txn-ledger-account"><span>${esc(a.name)}${a.type==='credit'?' (cartão)':''}</span><b>${txnMoney(a.balance)}</b>${a.actual!==null&&!future?`<small>Real: ${txnMoney(a.actual)} · ${a.diff===0?'Conferido':'Diferença: '+txnMoney(a.diff)}</small>`:''}</div>`).join('')}</div></details>
  </div>`;
}
function openTxnReconciliation(date){
  if(!isValidDateISO(date)||date>todayISO())return;
  const scope=db.accounts.some(a=>a.id===state.txnAccount)?state.txnAccount:'';
  const ledger=VidaLedgerV4.calculate(db,[date],scope),day=ledger.daily.get(date);
  if(!day?.valid){toast('Revise os dados financeiros antes da conferência');return;}
  openSheet(`${sheetHead('Conferir saldo diário')}<p class="sheet-lead">${esc(humanDate(date))} · Informe o saldo real no fim do dia. A conferência não cria movimentações nem altera o saldo calculado.</p>
    <div class="close-account-list">${day.details.map(a=>`<div class="close-account" data-ledger-account="${esc(a.id)}"><strong>${esc(a.name)}</strong><label class="field-label" for="ledger-real-${esc(a.id)}">Saldo real (R$)</label><input class="input" id="ledger-real-${esc(a.id)}" type="text" inputmode="decimal" autocomplete="off" data-ledger-real="${esc(a.id)}" value="${a.actual===null?'':esc(amountToInput(a.actual))}"><small>Calculado: ${txnMoney(a.balance)}</small><span class="close-diff" data-ledger-diff aria-live="polite"></span></div>`).join('')}</div>
    <p class="hint">Preencha apenas as contas conferidas. Campos vazios não excluem conferências existentes.</p>
    <div class="form-actions"><button type="button" class="btn ghost" data-close="1">Cancelar</button><button type="button" class="btn primary" id="ledger-save">Salvar conferência</button></div>`,{onMount(sh){
      const inputs=$$('[data-ledger-real]',sh);
      const compare=input=>{
        const a=day.details.find(a=>a.id===input.dataset.ledgerReal),n=parseMoneyField(input.value),out=input.closest('[data-ledger-account]').querySelector('[data-ledger-diff]');
        out.textContent=!input.value.trim()?'Não conferida':n===null?'Informe um valor válido':n===a.balance?'Conferido':'Diferença: '+fmtMoney(n-a.balance);
        out.className='close-diff '+(n===null?'':n===a.balance?'match':'mismatch');
      };
      inputs.forEach(i=>{i.addEventListener('input',()=>compare(i));compare(i);});
      sh.querySelector('#ledger-save').onclick=()=>{
        try{
          const entries=inputs.filter(i=>i.value.trim()).map(i=>({accountId:i.dataset.ledgerReal,balance:parseMoneyField(i.value)}));
          const live=VidaLedgerV4.calculate(db,[date],scope).daily.get(date);
          if(!live?.valid)throw Error('Dados alterados ou inconsistentes; confira novamente');
          if(entries.some(e=>live.details.find(a=>a.id===e.accountId)?.balance!==day.details.find(a=>a.id===e.accountId)?.balance))throw Error('O saldo calculado mudou. Feche e reabra a conferência.');
          const commands=VidaLedgerV4.closingCommands(db,date,todayISO(),entries);
          if(commitOperationalPlan(commands)){closeSheet(true);refresh();toast('Conferência salva');}
        }catch(e){toast(e.message);}
      };
    }});
}
