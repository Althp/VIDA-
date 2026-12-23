'use strict';

/* V4: derived, read-only reports. The financial ledger and synchronizer remain
   the exclusive source of truth; view preferences are intentionally in memory. */
const financialInsightView = { month: '', account: '', category: '', alert: 'all', limit: 50 };
const FIN_INSIGHT_ALERTS = ['all', 'budget', 'variation', 'cash', 'upcoming'];

function insightSum(values) {
  let total = 0;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total + value)) throw Error('Total fora do limite seguro de centavos');
    total += value;
  }
  return total;
}

function insightPeriod(month, today = todayISO()) {
  const current = monthKey(today);
  const mk = typeof month === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) && month <= current ? month : current;
  const partial = mk === current;
  const cutoff = partial ? Number(today.slice(8,10)) : daysInMonth(mk);
  const prev = monthAdd(mk, -1);
  return { month: mk, from: mk+'-01', to: mk+'-'+pad2(cutoff),
    prevFrom: prev+'-01', prevTo: prev+'-'+pad2(partial ? Math.min(cutoff, daysInMonth(prev)) : daysInMonth(prev)), partial };
}
function insightFilter(input = {}, today = todayISO()) {
  return { ...insightPeriod(input.month, today),
    account: db.accounts.some(a => a.id === input.account) ? input.account : '',
    category: db.categories.some(c => c.id === input.category) ? input.category : '' };
}
function insightValidTx(t) {
  return !!t && isValidDateISO(t.date) && Number.isSafeInteger(Number(t.amount)) && Number(t.amount) > 0 &&
    ['income','expense','transfer'].includes(t.type);
}
function insightMatches(t, filter) {
  return (!filter.account || t.accountId === filter.account || (t.type === 'transfer' && t.toAccountId === filter.account)) &&
    (!filter.category || (t.type !== 'transfer' && t.categoryId === filter.category));
}
function insightRows(from, to, filter) {
  return db.transactions.filter(t => insightValidTx(t) && t.date >= from && t.date <= to && insightMatches(t, filter))
    .slice().sort((a,b) => b.date.localeCompare(a.date) || (Number(b.createdAt)||0)-(Number(a.createdAt)||0) || String(a.id).localeCompare(String(b.id)));
}
function insightTotals(rows) {
  const income = insightSum(rows.filter(t=>t.type==='income').map(t=>Number(t.amount)));
  const expense = insightSum(rows.filter(t=>t.type==='expense').map(t=>Number(t.amount)));
  const refundIncome=insightSum(rows.filter(t=>t.type==='income'&&t.refundOf).map(t=>Number(t.amount)));
  return { income, expense, refundIncome, net: insightSum([income,-expense]), transactions: rows.length,
    expenses: rows.filter(t=>t.type==='expense').length, transfers: rows.filter(t=>t.type==='transfer').length };
}
function insightChange(current, previous) {
  return { delta: insightSum([current,-previous]), percent: previous > 0 ? Math.round((current-previous)/previous*100) : null };
}
function insightCategoryName(id, type = 'expense') {
  const c = getCategory(id);
  return c && c.type === type ? c.name : 'Categoria sem vínculo válido';
}
function insightCategories(rows, previous) {
  const buckets = new Map();
  const add = (t, key) => {
    if (t.type !== 'expense') return;
    const id = t.categoryId || '';
    if (!buckets.has(id)) buckets.set(id,{id,name:insightCategoryName(id),current:0,previous:0,currentCount:0,previousCount:0});
    const b = buckets.get(id);
    b[key]=insightSum([b[key],Number(t.amount)]);
    b[key+'Count']++;
  };
  rows.forEach(t=>add(t,'current')); previous.forEach(t=>add(t,'previous'));
  return [...buckets.values()].map(b=>({...b,...insightChange(b.current,b.previous)}))
    .sort((a,b)=>b.current-a.current || b.previous-a.previous || a.name.localeCompare(b.name,'pt-BR'));
}

// Reuse the ledger's balance computation and distinguish debt from cash/credit.
// Category classification cannot be used to partition a balance; account can.
function insightBalances(date, account = '') {
  const accounts = db.accounts.filter(a=>!account || a.id===account);
  if (!accounts.length) return null;
  const balances = accountBalancesAt(date, accounts);
  const values = accounts.map(a=>({id:a.id,name:a.name,type:a.type,value:balances.get(a.id)}));
  const sum = predicate => insightSum(values.filter(predicate).map(a=>a.value));
  const cash=sum(a=>a.type!=='credit' && a.type!=='invest');
  const investments=sum(a=>a.type==='invest');
  const debt=insightSum(values.filter(a=>a.type==='credit'&&a.value<0).map(a=>-a.value));
  const cardCredit=sum(a=>a.type==='credit'&&a.value>0);
  return { cash,investments,debt,cardCredit,net:insightSum([cash,investments,-debt,cardCredit]),accounts:values };
}

function insightRecurring(filter) {
  const from = addDays(filter.to,-179);
  const rows = insightRows(from,filter.to,filter);
  const groups = new Map();
  for (const t of rows) {
    if (t.type!=='expense' || t.ruleId || t.installment || !getAccount(t.accountId) || !getCategory(t.categoryId)) continue;
    const keyText=normalizeText(t.note).replace(/[.,;:!?]+/g,' ').replace(/\s+/g,' ').trim();
    if (keyText.length<3 || ['compra','gasto','despesa','outros','pagamento'].includes(keyText)) continue;
    const key=JSON.stringify([t.accountId,t.categoryId,keyText]);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(t);
  }
  const candidates=[];
  for (const list of groups.values()) {
    if (list.length<3) continue;
    // Evaluate the most recent observations, reject ambiguous same-day repeats.
    const recent=list.slice(0,6).reverse();
    if (new Set(recent.map(t=>t.date)).size!==recent.length) continue;
    const gaps=recent.slice(1).map((t,i)=>dayDiff(t.date,recent[i].date));
    const cadence=gaps.every(d=>d>=5&&d<=9)?'Semanal':gaps.every(d=>d>=21&&d<=40)?'Mensal':null;
    if (!cadence) continue;
    const amounts=recent.map(t=>Number(t.amount)).sort((a,b)=>a-b);
    const median=amounts[Math.floor(amounts.length/2)];
    if ((amounts[amounts.length-1]-amounts[0])/median>0.20) continue;
    const last=recent[recent.length-1];
    candidates.push({description:String(last.note||''),accountId:last.accountId,categoryId:last.categoryId,cadence,median,
      count:recent.length,first:recent[0].date,last:last.date,ids:recent.map(t=>t.id)});
  }
  candidates.sort((a,b)=>b.last.localeCompare(a.last)||a.description.localeCompare(b.description,'pt-BR'));
  const configured=db.rules.filter(r=>r.active&&r.type==='expense'&&
    (!filter.account||r.accountId===filter.account)&&(!filter.category||r.categoryId===filter.category));
  return {from,to:filter.to,configured,candidates};
}

// Cash pressure uses the existing V4 projection (including closing anchors and
// scheduled occurrences), but sums only actual cash accounts, not card limits/debt.
function insightCashPressure(filter, today) {
  if (filter.month!==monthKey(today)||filter.category) return null;
  const accounts=db.accounts.filter(a=>a.type!=='credit'&&a.type!=='invest'&&(!filter.account||a.id===filter.account));
  if (!accounts.length) return null;
  const eligible=new Set(accounts.map(a=>a.id));
  const calculated=accountBalancesAt(today);
  let total=insightSum(accounts.map(a=>projectionOpeningBalance(a,today,calculated)));
  const start=total, end=addDays(today,30);
  const events=projectionEvents(today,end);
  let lowest={date:today,total}, firstCritical=total<0?{date:today,total}:null;
  // Aggregate by day: no artificial dip caused solely by ordering same-day events.
  const changes=new Map();
  for (const e of events) {
    let change=0;
    if (e.type==='income'&&eligible.has(e.accountId)) change=e.amount;
    else if (e.type==='expense'&&eligible.has(e.accountId)) change=-e.amount;
    else if (e.type==='transfer') change=(eligible.has(e.toAccountId)?e.amount:0)-(eligible.has(e.accountId)?e.amount:0);
    if (change) changes.set(e.date,insightSum([changes.get(e.date)||0,change]));
  }
  for (const [date,change] of [...changes.entries()].sort((a,b)=>a[0].localeCompare(b[0]))) {
    total=insightSum([total,change]);
    if (total<lowest.total) lowest={date,total};
    if(!firstCritical&&total<0)firstCritical={date,total};
  }
  const upcoming=events.filter(e=>e.date<=addDays(today,7)&&
    ((e.type==='expense'&&eligible.has(e.accountId)) ||
      (e.type==='transfer'&&eligible.has(e.accountId)&&!eligible.has(e.toAccountId))));
  return {start,end:total,lowest,firstCritical,upcoming,from:today,to:end};
}

function insightAlerts(filter, categories, rows, current, previous, today, quality) {
  const alerts=[];
  if (quality) return {alerts,pressure:null,suppressed:true};
  if (filter.month===monthKey(today)&&!filter.account) {
    for(const c of db.categories.filter(c=>c.type==='expense'&&Number.isSafeInteger(Number(c.budget))&&Number(c.budget)>0&&(!filter.category||filter.category===c.id))) {
      const spent=insightSum(rows.filter(t=>t.type==='expense'&&t.categoryId===c.id).map(t=>Number(t.amount)));
      const pct=Math.round(spent/Number(c.budget)*100);
      if (spent/Number(c.budget)>=0.8) alerts.push({kind:'budget',title:spent>c.budget?'Orçamento ultrapassado':'Orçamento próximo do limite',
        description:c.name+' · '+fmtMoney(spent)+' de '+fmtMoney(c.budget)+' ('+pct+'%).',category:c.id,
        recommendation:'Revise os lançamentos desta categoria e o limite cadastrado.'});
    }
  }
  for(const c of categories) {
    // Conservative comparative rule; no anomaly inferred from a zero/single-entry baseline.
    if (c.previousCount>=2 && c.currentCount>0 && c.previous>0 && c.delta>=5000 && c.delta/c.previous>=0.30) {
      alerts.push({kind:'variation',title:'Aumento de despesas',description:c.name+' · '+fmtMoney(c.delta)+' a mais ('+c.percent+'%) frente ao período anterior.',
        category:c.id,recommendation:'Confira quais lançamentos explicam a diferença.'});
    }
  }
  if (current.expenses>0 && current.income>0 && current.net<0) alerts.push({kind:'variation',title:'Despesas acima das receitas',
    description:'Resultado registrado de '+fmtMoney(current.net)+' no período.',recommendation:'Confira se receitas e despesas do período estão completas.'});
  const pressure=insightCashPressure(filter,today);
  if (pressure) {
    if (pressure.lowest.total<0) alerts.push({kind:'cash',title:'Possível pressão de caixa em 30 dias',description:'Primeiro caixa negativo previsto: '+humanDate(pressure.firstCritical.date)+' ('+fmtMoney(pressure.firstCritical.total)+'). Mínimo: '+fmtMoney(pressure.lowest.total)+' em '+humanDate(pressure.lowest.date)+'.',
      recommendation:'Revise os compromissos cadastrados e a projeção; não é saldo bancário ao vivo.'});
    if (pressure.upcoming.length) alerts.push({kind:'upcoming',title:'Saídas previstas nos próximos 7 dias',
      description:pressure.upcoming.length+' registro(s), total de '+fmtMoney(insightSum(pressure.upcoming.map(e=>e.amount)))+'.',
      recommendation:'Confira as datas e os valores na Projeção; nenhuma fatura é inferida.'});
  }
  return {alerts,pressure,suppressed:false};
}

function financialInsightReport(input = {}, today = todayISO()) {
  if (db.version!==4 || ISOLATED_V5_APP) throw Error('Inteligência disponível somente na base V4');
  const filter=insightFilter(input,today);
  const rows=insightRows(filter.from,filter.to,filter), priorRows=insightRows(filter.prevFrom,filter.prevTo,filter);
  const current=insightTotals(rows), previous=insightTotals(priorRows);
  const categories=insightCategories(rows,priorRows);
  const quality=Object.values(financeIntegrityReport()).some(n=>n>0) || (typeof possibleLegacyCardPayments==='function' && possibleLegacyCardPayments().length>0);
  const balances=insightBalances(filter.to,filter.account);
  const before=insightBalances(addDays(filter.from,-1),filter.account);
  const history=Array.from({length:6},(_,i)=>{
    const mk=monthAdd(filter.month,i-5);
    const date=mk===filter.month?filter.to:mk+'-'+pad2(daysInMonth(mk));
    const periodRows=insightRows(mk+'-01',date,filter);
    return {month:mk,date,balances:insightBalances(date,filter.account),...insightTotals(periodRows)};
  });
  const recurring=insightRecurring(filter);
  const {alerts,pressure,suppressed}=insightAlerts(filter,categories,rows,current,previous,today,quality);
  return {filter,current,previous,rows,priorRows,categories,balances,before,history,recurring,alerts,pressure,suppressed,quality,
    change:insightChange(current.expense,previous.expense),calculatedAt:today};
}

function insightCSV(report) {
  // Spreadsheet cells with untrusted descriptions cannot become formulas.
  const safeText = value => {
    const text=String(value??'');
    return /^[\s\u0000-\u001f]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text;
  };
  const typeLabel={income:'Receita',expense:'Despesa',transfer:'Transferência'};
  const rows=[['Data','Tipo','Categoria','Descrição','Conta de origem','Conta de destino','Valor (R$)','Parcela']];
  for(const t of report.rows.slice().reverse()) rows.push([t.date,typeLabel[t.type],t.type==='transfer'?'':safeText(insightCategoryName(t.categoryId,t.type)),
    safeText(t.note),safeText(accountLabel(t.accountId)),t.type==='transfer'?safeText(accountLabel(t.toAccountId)):'',amountToInput(Number(t.amount)),
    t.installment?safeText(t.installment.index+'/'+t.installment.total):'']);
  return '\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
}
function exportFinancialInsightCSV() {
  try {
    const report=financialInsightReport(financialInsightView);
    const url=URL.createObjectURL(new Blob([insightCSV(report)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='vidaplus-inteligencia-'+report.filter.month+'.csv';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    toast('Relatório CSV exportado');
  } catch(e){toast('Não foi possível exportar o relatório.');}
}

function insightSignedMoney(value) { return (value>0?'+':'')+fmtMoney(value); }
function insightMetric(label,value,sub='') {
  return '<div class="intel-metric"><small>'+esc(label)+'</small><b>'+esc(value)+'</b>'+(sub?'<span>'+esc(sub)+'</span>':'')+'</div>';
}
function insightSelect(id,label,options,value) {
  return '<label class="intel-field" for="'+id+'"><span>'+esc(label)+'</span><select id="'+id+'">'+options.map(([key,name])=>'<option value="'+esc(key)+'"'+(key===value?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
}
function insightChart(history) {
  const valid=history.filter(h=>h.balances);
  if (!valid.length) return '<p class="hint">Cadastre uma conta para calcular saldos registrados.</p>';
  const max=Math.max(1,...valid.map(h=>Math.abs(h.balances.net)));
  return '<div class="intel-history">'+valid.map(h=>{
    const value=h.balances.net;
    const width=Math.abs(value)/max*50;
    return '<div class="intel-history-row"><span>'+esc(monthShortLabel(h.month))+'</span><div class="intel-axis" aria-hidden="true"><i class="'+(value<0?'negative':'positive')+'" style="width:'+width.toFixed(2)+'%;'+(value<0?'right:50%':'left:50%')+'"></i></div><b>'+esc(fmtMoney(value))+'</b></div>';
  }).join('')+'</div>';
}
function insightCategoryHTML(report) {
  if(!report.categories.length)return '<p class="hint">Nenhuma despesa registrada nos dois períodos com estes filtros.</p>';
  const max=Math.max(1,...report.categories.flatMap(c=>[c.current,c.previous]));
  return '<div class="intel-categories">'+report.categories.map(c=>{
    const delta=insightSignedMoney(c.delta),pct=c.percent===null?'Base anterior zero':((c.percent>0?'+':'')+c.percent+'%');
    const filterable=getCategory(c.id)?.type==='expense';
    return '<div class="intel-category"><div class="intel-category-head"><strong>'+esc(c.name)+'</strong><span>'+esc(delta)+' · '+esc(pct)+'</span></div>'+
      '<div class="intel-bar-row"><div class="intel-track"><i style="width:'+(c.current/max*100).toFixed(2)+'%"></i></div><b>'+esc(fmtMoney(c.current))+'</b></div>'+
      '<div class="intel-bar-row"><div class="intel-track prior"><i style="width:'+(c.previous/max*100).toFixed(2)+'%"></i></div><b>'+esc(fmtMoney(c.previous))+'</b></div>'+
      (filterable?'<button type="button" class="link-btn" data-intel-category="'+esc(c.id)+'">Ver lançamentos desta categoria</button>':'')+'</div>';
  }).join('')+'</div>';
}
function insightDetailHTML(report) {
  const list=report.rows;
  if (!list.length) return '<p class="hint">Nenhum registro neste período e filtro.</p>';
  const visible=list.slice(0,financialInsightView.limit);
  return '<p class="hint" id="intel-detail-count">'+visible.length+' de '+list.length+' registros · '+report.current.transfers+' transferência(s), neutras nos totais de receitas/despesas.</p>'+
    '<div class="intel-detail">'+visible.map(t=>{
      const category=t.type==='transfer'?'Transferência':insightCategoryName(t.categoryId,t.type);
      const title=t.note||category;
      const description=displayDateBR(t.date)+' · '+category+' · '+accountLabel(t.accountId)+(t.type==='transfer'?' → '+accountLabel(t.toAccountId):'')+
        (t.installment?' · Parcela '+t.installment.index+'/'+t.installment.total:'');
      return '<button type="button" class="intel-detail-row" data-tx-id="'+esc(t.id)+'"><span><strong>'+esc(title)+'</strong><small>'+esc(description)+'</small></span><b class="'+(t.type==='expense'?'neg':t.type==='income'?'pos':'')+'">'+esc((t.type==='expense'?'− ':t.type==='income'?'+ ':'')+fmtMoney(t.amount))+'</b></button>';
    }).join('')+'</div>'+(list.length>visible.length?'<button type="button" class="btn ghost block" data-intel-more>Ver mais '+Math.min(50,list.length-visible.length)+' registros</button>':'');
}
function insightRecurringHTML(report) {
  const r=report.recurring;
  return '<h3>Regras cadastradas atualmente</h3>'+(r.configured.length?'<div class="intel-list">'+r.configured.map(rule=>'<div><strong>'+esc(rule.description||'Conta fixa')+'</strong><small>Dia '+esc(rule.day)+' · '+esc(accountLabel(rule.accountId))+'</small><b>'+esc(fmtMoney(rule.amount))+'</b></div>').join('')+'</div>':'<p class="hint">Nenhuma regra de despesa ativa neste filtro.</p>')+
    '<h3>Padrões possíveis</h3><p class="hint">Histórico de '+esc(displayDateBR(r.from))+' a '+esc(displayDateBR(r.to))+'. Pelo menos 3 datas, intervalos de 5–9 ou 21–40 dias e valores próximos (variação até 20% da mediana). Exclui regras registradas e parcelas. Não cria recorrências.</p>'+
    (r.candidates.length?'<div class="intel-list">'+r.candidates.map((c,i)=>'<div><strong>'+esc(c.description)+'</strong><small>'+esc(c.cadence)+' · '+c.count+' registros · '+esc(accountLabel(c.accountId))+' · '+esc(insightCategoryName(c.categoryId))+'</small><b>'+esc(fmtMoney(c.median))+'</b><small>Mediana observada · '+esc(displayDateBR(c.first))+' a '+esc(displayDateBR(c.last))+'</small><details><summary>Ver registros</summary>'+c.ids.map(id=>{const t=db.transactions.find(x=>x.id===id);return t?'<button type="button" class="link-btn" data-tx-id="'+esc(id)+'">'+esc(displayDateBR(t.date))+' · '+esc(fmtMoney(t.amount))+'</button>':''}).join('')+'</details></div>').join('')+'</div>':'<p class="hint">Nenhum padrão suficientemente consistente identificado.</p>');
}
function insightAlertHTML(report) {
  if(report.suppressed)return '<p class="hint">Os alertas foram suspensos: revise a integridade indicada no topo antes de interpretar os dados.</p>';
  const selected=financialInsightView.alert;
  const list=report.alerts.filter(a=>selected==='all'||a.kind===selected);
  const pressure=report.pressure;
  return insightSelect('intel-alert','Exibir alertas',[['all','Todos'],['budget','Orçamento'],['variation','Variação'],['cash','Caixa'],['upcoming','Próximas saídas']],selected)+
    '<p class="hint">Variação: pelo menos 2 despesas no período anterior e aumento de 30% e R$ 50 ou mais. Orçamentos: a partir de 80% do limite, no mês atual sem filtro de conta. Caixa: projeção V4 até 30 dias, sem filtro de categoria. Não é previsão bancária.</p>'+
    (list.length?'<div class="intel-alert-list">'+list.map(a=>'<article><strong>'+esc(a.title)+'</strong><p>'+esc(a.description)+'</p><small>'+esc(a.recommendation)+'</small>'+(a.category&&getCategory(a.category)?'<button type="button" class="link-btn" data-intel-category="'+esc(a.category)+'">Ver categoria</button>':'')+'</article>').join('')+'</div>':'<p class="hint">Nenhum alerta deste tipo com os registros disponíveis. Isso não confirma ausência de riscos.</p>')+
    (pressure?'<div class="intel-cash">'+insightMetric('Caixa projetado em 30 dias',fmtMoney(pressure.end),'Somente contas não crédito/investimento')+insightMetric('Menor caixa previsto',fmtMoney(pressure.lowest.total),displayDateBR(pressure.lowest.date))+insightMetric('Primeiro saldo negativo',pressure.firstCritical?displayDateBR(pressure.firstCritical.date):'Não identificado',pressure.firstCritical?fmtMoney(pressure.firstCritical.total):'No horizonte de 30 dias')+'</div>'+
      ((selected==='all'||selected==='upcoming')&&pressure.upcoming.length?'<h3>Saídas previstas · próximos 7 dias</h3><div class="intel-list">'+pressure.upcoming.slice(0,10).map(e=>'<div><strong>'+esc(e.description)+'</strong><small>'+esc(displayDateBR(e.date))+' · '+esc(accountLabel(e.accountId))+' · '+esc(e.source)+'</small><b>'+esc(fmtMoney(e.amount))+'</b>'+(e.id.startsWith('tx:')?'<button class="link-btn" type="button" data-tx-id="'+esc(e.id.slice(3))+'">Ver registro</button>':'')+'</div>').join('')+'</div>'+(pressure.upcoming.length>10?'<p class="hint">Outros '+(pressure.upcoming.length-10)+' registros na projeção completa.</p>':''):'')+
      '<button type="button" class="btn ghost block" data-fintab="projecao">Abrir projeção completa</button>':'');
}


// P24.6: padrões exatos de descrição no mesmo tipo/conta, apenas lançamentos simples.
// O histórico anterior não é alterado nem utilizado quando há categorias conflitantes.
function reclassificationDescription(note){
  const key=normalizeText(note).replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
  return key.length>=4&&/\p{L}/u.test(key)&&!['compra','gasto','despesa','outros','pagamento','receita','pix','transferencia','deposito','saque','sem descricao'].includes(key)?key:'';
}
function reclassificationCandidates(targets){
  if(ISOLATED_V5_APP||db.version!==4)return [];
  const eligible=db.transactions.filter(t=>VidaBulkEditV4.eligible(db,t));
  const groups=new Map();
  const key=t=>{const description=reclassificationDescription(t.note);return description?JSON.stringify([t.type,t.accountId,description]):'';};
  for(const t of eligible){const k=key(t);if(k){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}}
  const ids=new Set(eligible.map(t=>t.id)),out=[];
  for(const t of targets){
    if(!ids.has(t.id)||!key(t)||!isValidDateISO(t.date))continue;
    const start=addDays(t.date,-180);
    const evidence=(groups.get(key(t))||[]).filter(h=>h.date>=start&&h.date<t.date);
    const dates=new Set(evidence.map(h=>h.date)),categories=new Set(evidence.map(h=>h.categoryId));
    if(dates.size<3||categories.size!==1)continue;
    const next=evidence[0].categoryId;
    if(next===t.categoryId||getCategory(next)?.type!==t.type)continue;
    const proof=evidence.map(h=>({id:h.id,date:h.date,categoryId:h.categoryId})).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
    out.push({snapshot:JSON.parse(JSON.stringify(t)),categoryId:next,count:dates.size,proof});
  }
  return out;
}
function openReclassificationSheet(){
  if(ISOLATED_V5_APP)return;
  let report, candidates;
  try{report=financialInsightReport(financialInsightView);candidates=reclassificationCandidates(report.rows);}catch(e){toast(e.message);return;}
  const rows=candidates.slice(0,50);
  openSheet(`${sheetHead('Reclassificação inteligente')}
    <p class="hint">${candidates.length} possível(is) correção(ões) nos filtros atuais. Até 50 por revisão. Evidência: mesma descrição normalizada, tipo e conta, em pelo menos três datas anteriores distintas nos últimos 180 dias, todas com a mesma categoria. Não é certeza; revise cada sugestão.</p>
    <div class="bulk-rows">${rows.map((r,i)=>`<label class="bulk-row"><input type="checkbox" data-reclass-index="${i}"><span><strong>${esc(r.snapshot.note)}</strong><small>${esc(displayDateBR(r.snapshot.date))} · ${esc(accountLabel(r.snapshot.accountId))}</small><small>${esc(insightCategoryName(r.snapshot.categoryId,r.snapshot.type))} → ${esc(insightCategoryName(r.categoryId,r.snapshot.type))}</small><small>${r.count} datas anteriores · ${esc(displayDateBR(r.proof[0].date))} a ${esc(displayDateBR(r.proof.at(-1).date))}</small></span><b>${esc(fmtMoney(r.snapshot.amount))}</b></label>`).join('')||'<p class="hint">Nenhuma sugestão suficientemente consistente neste período.</p>'}</div>
    <p class="hint" id="reclass-count" role="status">0 selecionadas. Valores, datas, contas e descrições permanecem iguais.</p>
    <button class="btn primary block" type="button" id="reclass-confirm" disabled>Aplicar categorias selecionadas</button>`,{onMount(sh){
      const inputs=$$('[data-reclass-index]',sh),confirm=sh.querySelector('#reclass-confirm'),status=sh.querySelector('#reclass-count');
      const selected=()=>inputs.filter(c=>c.checked).map(c=>rows[Number(c.dataset.reclassIndex)]);
      const update=()=>{confirm.disabled=!selected().length;status.textContent=selected().length+' selecionada(s). Somente a categoria será alterada.';};
      sh.addEventListener('change',e=>{if(e.target.matches('[data-reclass-index]'))update();});
      confirm.onclick=()=>{
        if(!selected().length)return;
        try{
          const live=reclassificationCandidates(financialInsightReport(financialInsightView).rows);
          const commands=selected().flatMap(r=>{
            const exists=live.find(x=>x.snapshot.id===r.snapshot.id);
            if(!exists||JSON.stringify(exists)!==JSON.stringify(r))throw Error('Histórico ou sugestão alterados. Reabra a revisão.');
            return VidaBulkEditV4.plan(db,[r.snapshot],{categoryId:r.categoryId});
          });
          if(commitOperationalPlan(commands)){closeSheet(true);refresh();toast(commands.length+' categoria(s) atualizada(s)');}
        }catch(e){status.textContent=e.message;confirm.disabled=true;}
      };
    }});
}
// P26: agregações de despesas registradas no filtro atual, não estimativas.
function insightSpendingPatterns(rows){
  const days=Array.from({length:7},(_,i)=>({day:i,total:0,count:0})),groups=new Map();
  let unnamed=0;
  for(const t of rows){
    if(t.type!=='expense')continue;
    const day=new Date(t.date+'T00:00:00Z').getUTCDay(),bucket=days[day];
    bucket.total=insightSum([bucket.total,Number(t.amount)]);bucket.count++;
    const key=reclassificationDescription(t.note);
    if(!key){unnamed=insightSum([unnamed,Number(t.amount)]);continue;}
    const group=groups.get(key)||{name:String(t.note),key,total:0,count:0};
    group.total=insightSum([group.total,Number(t.amount)]);group.count++;groups.set(key,group);
  }
  return {days,ranked:[...groups.values()].sort((a,b)=>b.total-a.total||a.key.localeCompare(b.key,'pt-BR')),unnamed};
}
function insightSpendingPatternsHTML(report){
  if(report.quality)return '<p class="hint">Revise os dados financeiros antes de interpretar padrões de gasto.</p>';
  const patterns=insightSpendingPatterns(report.rows),labels=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  if(!report.current.expenses)return '<p class="hint">Nenhuma despesa registrada no filtro atual.</p>';
  const max=Math.max(1,...patterns.days.map(d=>d.total));
  return `<details class="intel-patterns"><summary>Gastos por dia da semana</summary><p class="hint">Soma das despesas registradas, não média diária.</p>${[1,2,3,4,5,6,0].map(i=>{const d=patterns.days[i];return `<div class="intel-pattern-row"><span>${labels[i]}</span><div class="intel-track" aria-hidden="true"><i style="width:${(d.total/max*100).toFixed(2)}%"></i></div><b>${esc(fmtMoney(d.total))}</b></div>`;}).join('')}</details>
    <details class="intel-patterns"><summary>Maiores gastos por descrição</summary><p class="hint">Agrupados pela descrição normalizada, não por identificação bancária do estabelecimento. Até 10 grupos; descrições genéricas ou ausentes: ${esc(fmtMoney(patterns.unnamed))}.</p><div class="intel-list">${patterns.ranked.slice(0,10).map(g=>`<div><strong>${esc(g.name)}</strong><small>${g.count} lançamento(s)</small><b>${esc(fmtMoney(g.total))}</b></div>`).join('')||'<p class="hint">Nenhuma descrição específica disponível.</p>'}</div></details>`;
}


// P26.2: intervalos inclusivos de igual duração, sem inferir valores fora dos registros.
function insightComparePeriods(input,today=todayISO()){
  const {from,to,previousFrom}=input;
  if(![from,to,previousFrom,today].every(isValidDateISO)||from>to||to>today)throw Error('Informe datas válidas até hoje.');
  const duration=dayDiff(to,from)+1;
  if(!Number.isInteger(duration)||duration<1||duration>366)throw Error('Escolha um intervalo de 1 a 366 dias.');
  const previousTo=addDays(previousFrom,duration-1);
  if(!isValidDateISO(previousTo)||previousTo>=from)throw Error('O período comparado deve terminar antes do período principal.');
  const f=insightFilter(input,today);
  const current=insightTotals(insightRows(from,to,f)),previous=insightTotals(insightRows(previousFrom,previousTo,f));
  const metrics=['income','expense','net'].map(key=>({key,current:current[key],previous:previous[key],...insightChange(current[key],previous[key])}));
  return {from,to,previousFrom,previousTo,duration,current,previous,metrics,account:f.account,category:f.category,
    quality:Object.values(financeIntegrityReport()).some(n=>n>0)||possibleLegacyCardPayments().length>0};
}
function openInsightPeriodComparison(){
  if(ISOLATED_V5_APP)return;
  const f=insightFilter(financialInsightView),duration=dayDiff(f.to,f.from)+1,defaultStart=addDays(f.from,-duration);
  openSheet(`${sheetHead('Comparar períodos')}
    <p class="hint">Compare dois períodos anteriores ou atuais de igual duração (1–366 dias), sem sobreposição. Filtros de conta/categoria do painel permanecem aplicados. Transferências não compõem receitas ou despesas.</p>
    <label class="field-label">Início do período principal<input class="input" id="intel-compare-from" type="date" value="${esc(f.from)}" max="${todayISO()}"></label>
    <label class="field-label">Fim do período principal<input class="input" id="intel-compare-to" type="date" value="${esc(f.to)}" max="${todayISO()}"></label>
    <label class="field-label">Início do período anterior equivalente<input class="input" id="intel-compare-prior" type="date" value="${esc(defaultStart)}"></label>
    <button class="btn primary block" type="button" id="intel-compare-apply">Comparar</button>
    <div id="intel-compare-result" aria-live="polite"></div>`,{onMount(sh){
      const q=id=>sh.querySelector(id),labels={income:'Receitas',expense:'Despesas',net:'Resultado'};
      const render=()=>{
        try{
          const r=insightComparePeriods({...financialInsightView,from:q('#intel-compare-from').value,to:q('#intel-compare-to').value,previousFrom:q('#intel-compare-prior').value});
          q('#intel-compare-result').innerHTML=`<p class="hint">${r.duration} dia(s) por período · ${esc(displayDateBR(r.from))} a ${esc(displayDateBR(r.to))} ↔ ${esc(displayDateBR(r.previousFrom))} a ${esc(displayDateBR(r.previousTo))}</p>
            ${r.quality?'<p class="intel-warning">Há registros inconsistentes ou possíveis duplicidades de fatura; resultados podem estar incompletos.</p>':''}
            <div class="intel-list">${r.metrics.map(m=>`<div><strong>${labels[m.key]}</strong><b>${esc(fmtMoney(m.current))}</b><small>Anterior: ${esc(fmtMoney(m.previous))}</small><small>Diferença: ${esc(insightSignedMoney(m.delta))}${m.percent===null||m.key==='net'?'':' · '+(m.percent>0?'+':'')+m.percent+'%'}</small></div>`).join('')}</div>`;
        }catch(e){q('#intel-compare-result').textContent=e.message;}
      };
      sh.addEventListener('input',e=>{if(e.target.matches('#intel-compare-from,#intel-compare-to,#intel-compare-prior'))q('#intel-compare-result').textContent='Aplique as datas para recalcular.';});
      q('#intel-compare-apply').onclick=render;render();
    }});
}

function finIntelligenceHTML() {
  try {
    const r=financialInsightReport(financialInsightView), f=r.filter, b=r.balances;
    financialInsightView.month=f.month;financialInsightView.account=f.account;financialInsightView.category=f.category;
    const filters='<div class="intel-filters"><label class="intel-field" for="intel-month"><span>Período · '+esc(monthLabel(f.month))+'</span><input id="intel-month" lang="pt-BR" type="month" value="'+esc(f.month)+'" max="'+esc(currentMonth())+'"></label>'+
      insightSelect('intel-account','Conta',[['','Todas as contas'],...db.accounts.map(a=>[a.id,a.name])],f.account)+
      insightSelect('intel-category','Categoria',[['','Todas as categorias'],...db.categories.map(c=>[c.id,c.name+(c.type==='income'?' · Receita':' · Despesa')])],f.category)+'</div>'+
      '<div class="intel-actions"><button type="button" class="btn ghost small" data-intel-month="-1">Mês anterior</button><button type="button" class="btn ghost small" data-intel-month="1"'+(f.month===currentMonth()?' disabled':'')+'>Próximo mês</button><button type="button" class="btn ghost small" data-intel-reset>Limpar filtros</button><button type="button" class="btn ghost small" data-intel-compare>Comparar períodos</button></div>';
    const info='Período: '+displayDateBR(f.from)+' a '+displayDateBR(f.to)+' · anterior: '+displayDateBR(f.prevFrom)+' a '+displayDateBR(f.prevTo)+'.';
    const value=b?fmtMoney(b.net):'Indisponível';
    const delta=b&&r.before?insightSignedMoney(insightSum([b.net,-r.before.net])):'Não disponível';
    const sync=typeof driveLastSyncLabel==='function'?driveLastSyncLabel():'Registros locais';
    return '<div class="intel-dashboard"><section class="card intel-head"><h2>Inteligência financeira</h2><p class="hint">Calculado dos registros deste aparelho em '+esc(displayDateBR(r.calculatedAt))+' · '+esc(sync)+'.</p>'+filters+'<p class="hint" id="intel-period">'+esc(info)+'</p>'+
      (r.quality?'<p role="status" class="intel-warning">Há registros que precisam de revisão; os indicadores podem divergir do extrato. Nenhum dado foi corrigido.</p><button class="btn ghost block" type="button" data-fintab="revisao">Abrir revisão financeira</button>':'')+
      '<div class="intel-metrics">'+insightMetric('Receitas',fmtMoney(r.current.income))+insightMetric('Despesas',fmtMoney(r.current.expense))+insightMetric('Resultado',fmtMoney(r.current.net))+insightMetric('Despesas vs. anterior',insightSignedMoney(r.change.delta),r.change.percent===null?'Sem base percentual':r.change.percent+'%')+'</div>'+
      '<p class="hint">Transferências não contam como receita ou despesa; devoluções vinculadas integram as receitas registradas, sem reduzir a despesa original duas vezes. '+(r.current.refundIncome?'Devoluções no período: '+esc(fmtMoney(r.current.refundIncome))+'. ':'')+'Futuro excluído do mês atual.</p></section>'+
      '<section class="card intel-assets"><h2>Patrimônio financeiro registrado</h2><p class="hint">Saldos calculados até '+esc(displayDateBR(f.to))+', considerando os saldos iniciais e o histórico de lançamentos. Filtro de conta aplicado; categoria não altera saldo. Não é avaliação patrimonial nem saldo bancário ao vivo.</p>'+
      '<div class="intel-net"><span>Saldo líquido registrado</span><strong>'+esc(value)+'</strong><small>Variação no período: '+esc(delta)+'</small></div>'+
      (b?'<div class="intel-metrics">'+insightMetric('Caixa registrado',fmtMoney(b.cash),'Bancos, carteiras e poupanças')+insightMetric('Investimentos registrados',fmtMoney(b.investments))+insightMetric('Dívida de cartões',fmtMoney(b.debt),'Saldo negativo dos cartões')+insightMetric('Crédito nos cartões',fmtMoney(b.cardCredit),'Não é limite disponível')+'</div>':'<p class="hint">Nenhuma conta cadastrada.</p>')+
      '<h3>Evolução dos últimos seis meses</h3>'+insightChart(r.history)+'</section>'+
      '<section class="card intel-comparison"><h2>Despesas por categoria</h2><div class="intel-legend"><span>Período selecionado</span><span>Período anterior</span></div>'+insightCategoryHTML(r)+insightSpendingPatternsHTML(r)+'<button type="button" class="btn ghost block" data-intel-reclass>Revisar sugestões de categoria</button></section>'+ 
      '<section class="card intel-recurring"><h2>Gastos recorrentes</h2>'+insightRecurringHTML(r)+'</section>'+
      '<section class="card intel-alerts"><h2>Alertas financeiros</h2>'+insightAlertHTML(r)+'</section>'+
      '<section class="card intel-records" id="intel-records"><div class="intel-record-head"><h2>Registros do relatório</h2><button type="button" class="btn ghost small" data-intel-export>Exportar CSV</button></div>'+insightDetailHTML(r)+'</section></div>';
  }catch(e){return '<section class="card"><h2>Inteligência financeira</h2><p role="alert">Não foi possível calcular os indicadores com segurança. Revise os registros e tente novamente. Nenhum dado foi alterado.</p><button type="button" class="btn ghost" data-intel-reset>Redefinir filtros</button></section>';}
}
function insightFinanceClick(event) {
  if(ISOLATED_V5_APP||state.finTab!=='inteligencia')return false;
  const target=event.target.closest('[data-intel-month],[data-intel-category],[data-intel-more],[data-intel-reset],[data-intel-export],[data-intel-reclass],[data-intel-compare]');
  if(!target)return false;
  if(target.hasAttribute('data-intel-compare')){openInsightPeriodComparison();return true;}
  if(target.hasAttribute('data-intel-reclass')){openReclassificationSheet();return true;}
  if(target.hasAttribute('data-intel-export')){exportFinancialInsightCSV();return true;}
  if(target.hasAttribute('data-intel-more')) {
    const old=financialInsightView.limit;financialInsightView.limit+=50;renderFinBody();
    document.querySelectorAll('.intel-detail-row')[old]?.focus();return true;
  }
  if(target.hasAttribute('data-intel-reset'))Object.assign(financialInsightView,{month:'',account:'',category:'',alert:'all',limit:50});
  if(target.hasAttribute('data-intel-month'))financialInsightView.month=monthAdd(financialInsightView.month,Number(target.dataset.intelMonth));
  if(target.hasAttribute('data-intel-category'))financialInsightView.category=target.dataset.intelCategory;
  financialInsightView.limit=50;
  renderFinBody();
  if(target.hasAttribute('data-intel-category'))document.querySelector('#intel-records button')?.focus({preventScroll:false});
  else document.querySelector('#intel-month')?.focus({preventScroll:true});
  return true;
}
function insightFinanceInput(event) {
  if(ISOLATED_V5_APP||state.finTab!=='inteligencia'||event.type!=='change')return false;
  const fields={'intel-month':'month','intel-account':'account','intel-category':'category','intel-alert':'alert'};
  const key=fields[event.target.id];if(!key)return false;
  const value=event.target.value;
  if(key==='alert'&&!FIN_INSIGHT_ALERTS.includes(value))return true;
  financialInsightView[key]=value;
  if(key!=='alert')financialInsightView.limit=50;
  renderFinBody();document.getElementById(event.target.id)?.focus({preventScroll:true});
  return true;
}

// Narrow, read-only questions; do not intercept requests to record/edit data.
function insightAssistantAnswer(q,raw) {
  if(ISOLATED_V5_APP)return null;
  const topic=/\b(patrimonio|evolucao patrimonial|inteligencia financeira|relatorio financeiro|alertas financeiros|saude financeira|gastos recorrentes|padroes de gastos|comparar despesas|comparacao de despesas|comparacao financeira|recomendacoes financeiras)\b/.test(q);
  if(!topic||(!isQuestion(q)&&! /^(inteligencia financeira|relatorio financeiro|alertas financeiros|saude financeira|gastos recorrentes|comparar despesas|recomendacoes financeiras)$/.test(q)))return null;
  if(/\b(registre|registra|registrar|lance|lancar|apague|apaga|apagar|excluir|exclua|remover|remova|adicione|crie|pague|transfira|comprei|recebi|paguei)\b/.test(q))return null;
  const today=todayISO();let month=currentMonth();
  const monthHelp='A inteligência financeira compara meses. Escolha este mês, mês passado ou um mês específico no painel Finanças → Inteligência.';
  const explicitISO=q.match(/\b([1-9]\d{3})-(0[1-9]|1[0-2])\b/);
  const year=q.match(/\b(19\d{2}|20\d{2})\b/);
  const nameIndex=monthNameIndex(' '+q+' ');
  const historyRequest=/\b(evolucao patrimonial|patrimonio)\b/.test(q)&&/\bultimos? (?:6|seis) meses\b/.test(q);
  if(explicitISO)month=explicitISO[1]+'-'+explicitISO[2];
  else if(year&&nameIndex>=0)month=year[1]+'-'+pad2(nameIndex+1);
  else if(year||(/\bultimos? (?:\d+|seis|doze) meses\b/.test(q)&&!historyRequest))return monthHelp;
  else {
    const period=parsePeriod(raw);
    if(period){
      const mk=monthKey(period.from);
      if(period.from!==mk+'-01'||monthKey(period.to)!==mk||period.to!==mk+'-'+pad2(daysInMonth(mk))||mk>currentMonth())return monthHelp;
      month=mk;
    }
  }
  if(month>currentMonth())return monthHelp;
  try{
    const normalized=' '+q.replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim()+' ';
    const named = name => {const n=normalizeText(name).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();return n.length>2&&normalized.includes(' '+n+' ');};
    const explicitAccount=db.accounts.filter(a=>named(a.name));
    const explicitCategory=db.categories.filter(c=>named(c.name));
    if(explicitAccount.length>1||explicitCategory.length>1)return 'Para comparar contas ou categorias específicas, selecione um filtro no painel Finanças → Inteligência.';
    const r=financialInsightReport({month,account:explicitAccount[0]?.id||'',category:explicitCategory[0]?.id||''},today),f=r.filter;
    const lines=['**Inteligência financeira** · '+monthLabel(f.month)+' ('+displayDateBR(f.from)+' a '+displayDateBR(f.to)+')'+(f.account?' · '+accountLabel(f.account):'')+(f.category?' · '+getCategory(f.category)?.name:'')+'.'];
    if(r.quality)lines.push('Há registros que precisam de revisão; os alertas foram suspensos.');
    if(/\b(patrimonio|evolucao patrimonial)\b/.test(q)){
      if(r.balances){
        lines.push('Saldo líquido registrado: **'+fmtMoney(r.balances.net)+'**. Caixa: '+fmtMoney(r.balances.cash)+'; investimentos registrados: '+fmtMoney(r.balances.investments)+'; dívida de cartões: '+fmtMoney(r.balances.debt)+'; crédito em cartões: '+fmtMoney(r.balances.cardCredit)+'.');
        if(r.before)lines.push('Variação no período: '+insightSignedMoney(r.balances.net-r.before.net)+'.');
      }else lines.push('Nenhuma conta registrada para calcular o saldo.');
      if(historyRequest||/\bevolucao patrimonial\b/.test(q))for(const h of r.history)if(h.balances)lines.push('- '+monthShortLabel(h.month)+': '+fmtMoney(h.balances.net)+'.');
      lines.push('Base: saldos iniciais e lançamentos V4, sem avaliação de mercado ou limite bancário.');
    }else if(/\b(gastos recorrentes|padroes de gastos)\b/.test(q)){
      lines.push(r.recurring.configured.length+' regra(s) de despesa ativa(s) atualmente e '+r.recurring.candidates.length+' padrão(ões) possível(is) em 180 dias.');
      for(const c of r.recurring.candidates.slice(0,5))lines.push('- '+c.description+' · '+c.cadence+' · mediana '+fmtMoney(c.median)+' em '+c.count+' registros.');
      lines.push('Padrões são sugestões: confirme os registros antes de cadastrar uma regra.');
    }else {
      lines.push('Receitas: '+fmtMoney(r.current.income)+'; despesas: '+fmtMoney(r.current.expense)+'; resultado: **'+fmtMoney(r.current.net)+'**.');
      lines.push('Despesas vs. '+f.prevFrom+' a '+f.prevTo+': '+insightSignedMoney(r.change.delta)+(r.change.percent===null?' (base anterior zero).':' ('+r.change.percent+'%).'));
      const wantAlerts=/\b(alertas financeiros|recomendacoes financeiras|saude financeira|inteligencia financeira)\b/.test(q);
      if(wantAlerts&&!r.suppressed){
        if(!r.alerts.length)lines.push('Nenhum alerta atingiu os critérios com os registros disponíveis; revise se a base está completa.');
        for(const a of r.alerts.slice(0,5))lines.push('- '+a.title+': '+a.description+' '+a.recommendation);
      }else for(const c of r.categories.slice(0,5))lines.push('- '+c.name+': '+fmtMoney(c.current)+' vs. '+fmtMoney(c.previous)+'.');
    }
    lines.push('Fonte: somente registros locais. Confira os filtros, critérios e lançamentos em Finanças → Inteligência.');
    return lines.join('\n');
  }catch(e){return 'Não foi possível calcular os indicadores com segurança. Revise os dados em Finanças; nenhum lançamento foi alterado.';}
}
