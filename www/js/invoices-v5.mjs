// 7C: pure V5 invoice engine, isolated from production storage/sync.
import {validateV5,inventory,canonical,invoiceEvidence,invoiceId,itemId,allocationId,openingId} from './schema-v5.mjs';
import {cardTermsAt,termDates,nextMonth,assertCardLedgerWrite} from './cards-v5.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const civil=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const month=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const integer=Number.isSafeInteger;
const sum=(a,b)=>{const v=a+b;need(integer(v),'Soma monetária fora da faixa segura');return v};
const reason=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=200;
const stamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const content=r=>{if(!r)return null;const {_sync,...fields}=r;return fields};
const same=(a,b)=>canonical(content(a))===canonical(content(b));
function shiftDate(s,n){need(civil(s),'Data civil inválida');const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);const result=d.toISOString().slice(0,10);need(civil(result),'Data fora da faixa');return result}
function previousMonth(s){need(month(s),'Competência inválida');const [y,m]=s.split('-').map(Number);const r=m===1?String(y-1).padStart(4,'0')+'-12':s.slice(0,5)+String(m-1).padStart(2,'0');need(month(r),'Competência fora da faixa');return r}
const profile=(db,id)=>{const p=db.cardProfiles.find(p=>p.id===id);need(p,'Cartão não cadastrado');return p};
const invoice=(db,id)=>{const f=db.cardInvoices.find(f=>f.id===id);need(f,'Fatura não encontrada');return f};
const tx=(db,id)=>{const t=db.transactions.find(t=>t.id===id);need(t,'Lançamento não encontrado');return t};
const open=f=>need(f.status==='open','Fatura fechada: alteração de itens bloqueada');
const termEnd=(t,cycle)=>{const {close}=termDates(t,cycle);return t.cutDayRule==='exclude'?shiftDate(close,-1):close};
export function cyclePreview(db,card,cycle) {
  validateV5(db);profile(db,card);need(month(cycle),'Competência inválida');
  const id=invoiceId(card,cycle),existing=db.cardInvoices.find(f=>f.id===id);
  if(existing)return clone(existing);
  const t=cardTermsAt(db,card,cycle);need(t,'Cartão sem regras nesta competência');
  const prev=previousMonth(cycle),priorTerms=cardTermsAt(db,card,prev);
  const prior=db.cardInvoices.find(f=>f.id===invoiceId(card,prev));
  const dates=termDates(t,cycle);
  const startDate=shiftDate(prior?.endDate??termEnd(priorTerms||t,prev),1);
  const endDate=termEnd(t,cycle);
  need(startDate<=endDate,'Transição de ciclo conflitante: revisão necessária');
  const next=db.cardInvoices.find(f=>f.id===invoiceId(card,nextMonth(cycle)));
  need(!next||shiftDate(endDate,1)===next.startDate,'Transição diverge da fatura seguinte');
  for(const f of db.cardInvoices.filter(f=>f.cardId===card))need(endDate<f.startDate||startDate>f.endDate,'Ciclos sobrepostos');
  return {id,cardId:card,competence:cycle,termId:t.id,startDate,endDate,closeDate:dates.close,dueDate:dates.due,status:'open',transition:!!priorTerms&&priorTerms.id!==t.id};
}
export function purchaseCycle(db,card,purchaseDate){
  need(civil(purchaseDate),'Data original da compra não confirmada');
  const m=purchaseDate.slice(0,7);
  for(const c of [m,nextMonth(m),previousMonth(m)]){
    if(!cardTermsAt(db,card,c))continue;
    const f=cyclePreview(db,card,c);
    if(purchaseDate>=f.startDate&&purchaseDate<=f.endDate)return c;
  }
  throw Error('Compra fora de ciclo configurado: revisão manual');
}
const itemValue=(db,r)=>{const t=tx(db,r.transactionId);return t.type==='income'?-t.amount:t.amount};
const total=(db,f)=>[...db.cardInvoiceItems.filter(r=>r.invoiceId===f.id).map(r=>itemValue(db,r)),...db.cardOpeningAssignments.filter(r=>r.invoiceId===f.id).map(r=>r.amount)].reduce(sum,0);
function paid(db,f,asOf=null){return db.cardPaymentAllocations.filter(r=>r.invoiceId===f.id&&(asOf===null||tx(db,r.transferId).date<=asOf)).map(r=>r.amount).reduce(sum,0)}
export function paymentCandidates(db,card,asOf=null){
  validateV5(db);const p=profile(db,card);
  if(asOf!==null)need(civil(asOf),'Data inválida');
  return db.transactions.filter(t=>t.type==='transfer'&&t.toAccountId===p.accountId&&t.accountId!==p.accountId&&db.accounts.some(a=>a.id===t.accountId&&a.type!=='credit')&&integer(t.amount)&&t.amount>0&&civil(t.date)&&(asOf===null||t.date<=asOf)).map(t=>{
    const allocated=db.cardPaymentAllocations.filter(r=>r.transferId===t.id).map(r=>r.amount).reduce(sum,0);
    return {id:t.id,date:t.date,accountId:t.accountId,amount:t.amount,allocated,unallocated:sum(t.amount,-allocated)};
  });
}
export function invoiceSummary(db,card,cycle,asOf){
  need(civil(asOf),'Data de referência inválida');const f=cyclePreview(db,card,cycle);
  const charge=total(db,f), payment=paid(db,f,asOf), allocatedFuture=sum(paid(db,f),-payment), remaining=Math.max(0,sum(charge,-payment));
  const structural=f.status==='closed'?'closed':asOf<f.startDate?'future':'open';
  const financial=remaining>0&&asOf>f.dueDate?'overdue':remaining===0&&(charge>0||f.status==='closed')?'paid':payment>0?'partial':'unpaid';
  const difference=f.reportedTotal==null?null:sum(f.reportedTotal,-charge);
  return {invoice:f,materialized:db.cardInvoices.some(r=>r.id===f.id),structural,financial,total:charge,paid:payment,remaining,credit:Math.max(0,sum(payment,-charge)),allocatedFuture,reportedTotal:f.reportedTotal??null,difference,reconciled:difference===0,
    items:db.cardInvoiceItems.filter(r=>r.invoiceId===f.id).map(r=>({link:clone(r),transaction:clone(tx(db,r.transactionId)),amount:itemValue(db,r)})),
    allocations:db.cardPaymentAllocations.filter(r=>r.invoiceId===f.id).map(r=>({...clone(r),date:tx(db,r.transferId).date})),
    opening:clone(db.cardOpeningAssignments.filter(r=>r.invoiceId===f.id)),unallocated:paymentCandidates(db,card,asOf).map(p=>p.unallocated).reduce(sum,0)};
}
function newRecord(db,key,r,{explicitRelink=false}={}){
  need(!db[key].some(x=>x.id===r.id),'Vínculo já existente; não duplicar');
  if(own(db.meta.sync.tombstones[key],r.id)){
    need(explicitRelink,'Registro excluído requer revisão explícita');
    delete db.meta.sync.tombstones[key][r.id];
  }
  db[key].push(r);
}
function materialize(db,card,cycle,now){
  const f=cyclePreview(db,card,cycle), existing=db.cardInvoices.find(r=>r.id===f.id);
  if(existing)return existing;
  const record={...f,createdAt:now,engineVersion:1};newRecord(db,'cardInvoices',record);return record;
}
function assertAllocationCapacity(db,f){need(paid(db,f)<=Math.max(0,total(db,f)),'Total da fatura menor que pagamentos alocados; remova a associação primeiro')}
function linkItem(db,f,t,purchaseDate,now,{legacy=false}={}){
  open(f);const p=profile(db,f.cardId);
  need(t.accountId===p.accountId&&['expense','income'].includes(t.type)&&integer(t.amount)&&t.amount>0,'Compra ou crédito não pertence ao cartão');
  if(!legacy)need(civil(purchaseDate),'Data de compra não confirmada');
  const r={id:itemId(t.id),invoiceId:f.id,transactionId:t.id,competence:f.competence,purchaseDate:purchaseDate??null,createdAt:now,legacyConfirmed:legacy};
  if(t.installment){r.installmentGroup=t.installment.group;r.installmentIndex=t.installment.index;}
  newRecord(db,'cardInvoiceItems',r,{explicitRelink:true});assertAllocationCapacity(db,f);
}
export function suggestInstallments(db,card,group,purchaseDate) {
  validateV5(db);const p=profile(db,card);
  need(typeof group==='string'&&group.length>0&&civil(purchaseDate),'Grupo e data original obrigatórios');
  const rows=db.transactions.filter(t=>t.installment?.group===group);
  const n=rows[0]?.installment?.total;
  need(Number.isInteger(n)&&n>=2&&rows.length===n&&rows.every(t=>t.accountId===p.accountId&&t.type==='expense'&&integer(t.amount)&&t.amount>0&&t.installment.total===n),'Grupo incompleto ou divergente');
  const indexes=new Set(rows.map(t=>t.installment.index));need(indexes.size===n&&Array.from({length:n},(_,i)=>i+1).every(i=>indexes.has(i)),'Índices de parcela inválidos');
  let cycle=purchaseCycle(db,card,purchaseDate);let combined=0;
  const links=rows.sort((a,b)=>a.installment.index-b.installment.index).map(t=>{
    const f=cyclePreview(db,card,cycle);const row={transactionId:t.id,index:t.installment.index,amount:t.amount,competence:cycle,invoiceId:f.id};
    combined=sum(combined,t.amount);cycle=nextMonth(cycle);return row;
  });
  return {purchaseDate,group,total:combined,links};
}
const keys=['cardProfiles','cardInvoices','cardInvoiceItems','cardPaymentAllocations','cardOpeningAssignments'];
function mark(before,after,now){
  const state=after.meta.sync;need(typeof state.device==='string'&&state.device.length>0,'Dispositivo ausente');let clock=Number(state.clock)||0;
  const tick=()=>{clock=sum(Math.max(Date.parse(now)-1,clock),1);return {at:clock,device:state.device,seed:false}};
  for(const key of keys){
    const left=new Map(before[key].map(r=>[r.id,r]));const ids=new Set(after[key].map(r=>r.id));
    for(const r of after[key])if(!same(r,left.get(r.id)))r._sync=tick();
    for(const id of left.keys())if(!ids.has(id))Object.defineProperty(state.tombstones[key],id,{value:tick(),writable:true,enumerable:true,configurable:true});
  }
  state.clock=clock;
}
function remove(db,key,id){const i=db[key].findIndex(r=>r.id===id);need(i>=0,'Vínculo não encontrado');db[key].splice(i,1)}
function apply(base,op,asOf,now){
  validateV5(base);inventory(base);need(civil(asOf)&&stamp(now),'Data inválida');
  const db=clone(base);let f;
  if(op.type==='generate')f=materialize(db,op.cardId,op.competence,now);
  else if(op.type==='link-group'){
    const suggestion=suggestInstallments(db,op.cardId,op.group,op.purchaseDate);
    for(const r of suggestion.links){const current=materialize(db,op.cardId,r.competence,now);linkItem(db,current,tx(db,r.transactionId),op.purchaseDate,now);if(!f)f=current;}
  }else{
    f=invoice(db,op.invoiceId);
    if(op.type==='link-item'){
      const t=tx(db,op.transactionId);
      if(op.legacy===true){need(op.purchaseDate==null||civil(op.purchaseDate),'Data de compra inválida');}
      else{need(!t.installment&&purchaseCycle(db,f.cardId,op.purchaseDate)===f.competence,'Use grupo de parcelas ou competência da compra confirmada');}
      linkItem(db,f,t,op.purchaseDate,now,{legacy:op.legacy===true});
    }else if(op.type==='unlink-item'){
      open(f);const r=db.cardInvoiceItems.find(r=>r.id===op.itemId&&r.invoiceId===f.id);need(r,'Item não encontrado');remove(db,'cardInvoiceItems',r.id);assertAllocationCapacity(db,f);
    }else if(op.type==='allocate'){
      const t=tx(db,op.transferId);const candidate=paymentCandidates(db,f.cardId,asOf).find(p=>p.id===t.id);
      need(candidate&&integer(op.amount)&&op.amount>0&&op.amount<=candidate.unallocated,'Pagamento inválido ou excede transferência não alocada');
      const id=allocationId(t.id,f.id);
      const existing=db.cardPaymentAllocations.find(r=>r.id===id);
      need(!existing,'Transferência já associada a esta fatura; revise a alocação existente');
      newRecord(db,'cardPaymentAllocations',{id,transferId:t.id,invoiceId:f.id,amount:op.amount,createdAt:now},{explicitRelink:true});assertAllocationCapacity(db,f);
    }else if(op.type==='revise-allocation'){
      const r=db.cardPaymentAllocations.find(r=>r.id===op.allocationId&&r.invoiceId===f.id);need(r&&reason(op.reason)&&integer(op.amount)&&op.amount>=0,'Revisão de alocação inválida');
      const candidate=paymentCandidates(db,f.cardId,asOf).find(p=>p.id===r.transferId);
      need(candidate&&op.amount<=sum(candidate.unallocated,r.amount),'Valor excede pagamento');
      f.allocationHistory=[...(f.allocationHistory||[]),{allocationId:r.id,transferId:r.transferId,previous:r.amount,next:op.amount,reason:op.reason.trim(),at:now}];
      if(op.amount===0)remove(db,'cardPaymentAllocations',r.id);else r.amount=op.amount;
      assertAllocationCapacity(db,f);
    }else if(op.type==='opening'){
      open(f);const p=profile(db,f.cardId),a=db.accounts.find(a=>a.id===p.accountId);
      need(op.confirmOpening===true&&civil(op.baselineDate)&&op.baselineDate<=asOf&&integer(a.initial)&&a.initial<0&&integer(op.amount)&&op.amount>0&&reason(op.reason),'Confirme a origem e data do saldo inicial');
      need(!p.baselineDate||p.baselineDate===op.baselineDate,'Data-base conflitante');
      p.baselineDate=op.baselineDate;
      newRecord(db,'cardOpeningAssignments',{id:openingId(p.id,f.id),cardId:p.id,invoiceId:f.id,amount:op.amount,confirmedInitial:a.initial,baselineDate:p.baselineDate,status:'confirmed',reason:op.reason.trim(),createdAt:now},{explicitRelink:true});
    }else if(op.type==='unlink-opening'){
      open(f);const r=db.cardOpeningAssignments.find(r=>r.id===op.openingId&&r.invoiceId===f.id);
      need(r&&reason(op.reason),'Selecione associação e informe motivo');
      f.openingHistory=[...(f.openingHistory||[]),{id:r.id,amount:r.amount,reason:op.reason.trim(),at:now}];
      remove(db,'cardOpeningAssignments',r.id);assertAllocationCapacity(db,f);
    }else if(op.type==='reconcile'){
      need(integer(op.reportedTotal)&&reason(op.reason),'Informe total do emissor e motivo');
      f.reconciliationHistory=[...(f.reconciliationHistory||[]),{previous:f.reportedTotal??null,reported:op.reportedTotal,calculated:total(db,f),reason:op.reason.trim(),at:now}];f.reportedTotal=op.reportedTotal;
    }else if(op.type==='due-override'){
      open(f);need(civil(op.dueDate)&&op.dueDate>f.closeDate&&reason(op.reason),'Vencimento informado deve ser posterior ao fechamento');
      f.dueHistory=[...(f.dueHistory||[]),{previous:f.dueDate,next:op.dueDate,reason:op.reason.trim(),at:now}];f.dueDate=op.dueDate;
    }else if(op.type==='close'){
      open(f);need(asOf>=f.closeDate&&(asOf>f.closeDate||op.confirmCutoffComplete===true),'Corte ainda não confirmado');
      assertAllocationCapacity(db,f);
      f.status='closed';f.closedAt=now;f.closedTotal=total(db,f);f.closedSnapshot=invoiceEvidence(db,f);
    }else throw Error('Operação de fatura desconhecida');
  }
  mark(base,db,now);validateV5(db);inventory(db);
  need(canonical(base.transactions)===canonical(db.transactions)&&canonical(base.accounts)===canonical(db.accounts),'Operação de fatura não pode modificar o caixa ou lançamentos');
  return {db,summary:invoiceSummary(db,f.cardId,f.competence,asOf)};
}
export function previewInvoiceChange(db,op,{asOf,now}){
  const operation=clone(op),result=apply(db,operation,asOf,now);
  const distribution=operation.type==='link-group'?suggestInstallments(db,operation.cardId,operation.group,operation.purchaseDate):null;
  return {before:canonical(db),after:canonical(result.db),operation,asOf,now,summary:result.summary,distribution};
}
export function confirmInvoiceChange(db,p,{confirmed=false}={}){
  need(confirmed===true&&p&&p.before===canonical(db),'Prévia desatualizada ou confirmação ausente');
  const result=apply(db,p.operation,p.asOf,p.now);need(p.after===canonical(result.db),'Prévia alterada');return result.db;
}
// Safe boundary for any future ledger route (edit, delete, assistant, undo,
// import/restore/merge). Fail closed and demand explicit unlink/revision first.
export function assertInvoiceLedgerChange(before,after){
  validateV5(before);validateV5(after);inventory(after);
  for(const key of ['cardProfiles','cardTerms','cardInvoices','cardInvoiceItems','cardPaymentAllocations','cardOpeningAssignments','cardLimitAdjustments'])
    need(canonical(before[key])===canonical(after[key]),'Mudanças de fatura exigem operação explícita');
  const protectedIds=new Set([...before.cardInvoiceItems.map(r=>r.transactionId),...before.cardPaymentAllocations.map(r=>r.transferId)]);
  for(const id of protectedIds)need(same(before.transactions.find(t=>t.id===id),after.transactions.find(t=>t.id===id)),'Lançamento vinculado: revise associação antes de editar ou excluir');
  for(const p of before.cardProfiles){const a=before.accounts.find(a=>a.id===p.accountId),b=after.accounts.find(a=>a.id===p.accountId);need(b&&b.type==='credit'&&a.initial===b.initial,'Conta de cartão ou saldo inicial protegido');}
  for(const t of after.transactions){const old=before.transactions.find(r=>r.id===t.id);if(!same(old,t))assertCardLedgerWrite(before,t,old);}
  return true;
}

// Future Assessor integration: only proposals for records already saved through
// the ledger. Never infer a destination from amount/date or record a payment.
export function previewAssistantInvoiceLink(db,{transactionId,invoiceId:target,amount,purchaseDate,legacy=false},options){
  const t=tx(db,transactionId),f=invoice(db,target);
  if(t.type==='transfer')return previewInvoiceChange(db,{type:'allocate',invoiceId:f.id,transferId:t.id,amount},options);
  return previewInvoiceChange(db,{type:'link-item',invoiceId:f.id,transactionId:t.id,purchaseDate:purchaseDate??null,legacy},options);
}
