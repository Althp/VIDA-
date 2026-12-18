// Cycle 7B, pure card service. No storage, network or production entrypoint.
import {validateV5, inventory, canonical, cardId} from './schema-v5.mjs';
const copy = x => JSON.parse(JSON.stringify(x));
const need = (ok,msg) => {if(!ok) throw Error(msg)};
const money = n => Number.isSafeInteger(n);
const text = (v,max=100) => typeof v==='string' && v.trim().length>0 && v.trim().length<=max;
const civil = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const month = s => typeof s==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const stamp = s => typeof s==='string' && Number.isFinite(Date.parse(s)) && new Date(s).toISOString()===s;
const day = d => Number.isInteger(d)&&d>=1&&d<=31;
const safe = n => {need(money(n),'Valor excede a faixa segura de centavos');return n};
const add = (a,b)=>safe(a+b);
const own = (o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const uid = s => typeof s==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(s);
export function parseCardMoney(input,{signed=false,optional=false}={}) {
  const s=String(input??'').trim();
  if(!s&&optional)return null;
  need(/^[-]?\d+(?:[,.]\d{1,2})?$/.test(s),'Informe valor em reais, com até dois decimais');
  const neg=s[0]==='-';need(!neg||signed,'Valor negativo não permitido');
  const [whole,fraction='']=s.replace(/^-/,'').split(/[,.]/);
  return safe(Number(whole+fraction.padEnd(2,'0'))*(neg?-1:1));
}
export function nextMonth(m) {
  need(month(m),'Competência inválida');
  const [y,n]=m.split('-').map(Number);
  const result=n===12?String(y+1).padStart(4,'0')+'-01':m.slice(0,5)+String(n+1).padStart(2,'0');
  need(month(result),'Competência fora da faixa');return result;
}
function dateAt(m,d) {
  const n=Number(m.slice(5));
  const last=new Date(m+'-01T00:00:00Z');last.setUTCMonth(n,0);
  return m+'-'+String(Math.min(d,last.getUTCDate())).padStart(2,'0');
}
export function termDates(term, cycle) {
  need(month(cycle)&&day(term.closeDay)&&day(term.dueDay)&&[0,1].includes(term.dueMonthOffset),'Regra de ciclo inválida');
  const close=dateAt(cycle,term.closeDay), due=dateAt(term.dueMonthOffset?nextMonth(cycle):cycle,term.dueDay);
  need(due>close,'Vencimento deve ocorrer depois do fechamento');
  return {close,due};
}
const profile = (db,id) => {const p=db.cardProfiles.find(r=>r.id===id);need(p,'Cartão não cadastrado');return p};
export function cardTermsAt(db,id,cycle) {
  need(month(cycle),'Competência inválida');
  return db.cardTerms.filter(t=>t.cardId===id&&t.effectiveCycle<=cycle).sort((a,b)=>b.effectiveCycle.localeCompare(a.effectiveCycle))[0]||null;
}
function currentCycle(db,id,asOf) {
  const m=asOf.slice(0,7), terms=cardTermsAt(db,id,m);
  if(!terms)return m;
  const {close}=termDates(terms,m);
  return asOf>close||(asOf===close&&terms.cutDayRule==='exclude')?nextMonth(m):m;
}
function ledgerBalance(db,accountId,asOf=null) {
  const a=db.accounts.find(x=>x.id===accountId);need(a,'Conta ausente');
  let balance=safe(a.initial??0);
  for(const t of db.transactions) {
    if(t.accountId!==accountId&&t.toAccountId!==accountId)continue;
    need(civil(t.date)&&money(t.amount)&&['expense','income','transfer'].includes(t.type),'Lançamento do cartão exige revisão');
    if(asOf!==null&&t.date>asOf)continue;
    if(t.accountId===accountId)balance=add(balance,t.type==='income'?t.amount:-t.amount);
    if(t.type==='transfer'&&t.toAccountId===accountId)balance=add(balance,t.amount);
  }
  return balance;
}
export function cardSummary(db,id,asOf) {
  validateV5(db);need(civil(asOf),'Data de referência inválida');
  const p=profile(db,id),a=db.accounts.find(x=>x.id===p.accountId);
  const cycle=currentCycle(db,id,asOf),terms=cardTermsAt(db,id,cycle);
  const balance=ledgerBalance(db,a.id,asOf), total=ledgerBalance(db,a.id);
  let adjustments=0;
  for(const r of db.cardLimitAdjustments)if(r.cardId===id&&r.date<=asOf)adjustments=add(adjustments,r.signedDelta);
  const used=Math.max(0,add(-total,adjustments)),limit=terms?.creditLimit??null;
  const available=limit===null?null:add(limit,-used);
  let allocated=0;
  for(const r of db.cardOpeningAssignments)if(r.cardId===id&&r.status==='confirmed')allocated=add(allocated,r.amount);
  const pendingOpening=Math.max(0,add(Math.max(0,-(a.initial??0)),-allocated));
  return {id,accountId:a.id,name:a.name,status:p.status,issuer:p.issuer??'',nickname:p.nickname??'',brand:p.brand??'',last4:p.last4??'',cycle,terms:terms?copy(terms):null,
    balance,totalBalance:total,commitment:Math.max(0,-total),used,limit,available,excess:available===null?null:Math.max(0,-available),adjustments,pendingOpening,
    revisions:copy(db.cardTerms.filter(t=>t.cardId===id).sort((a,b)=>a.effectiveCycle.localeCompare(b.effectiveCycle))),
    adjustmentHistory:copy(db.cardLimitAdjustments.filter(r=>r.cardId===id)),estimated:true};
}
function profileFields(input) {
  const out={};
  for(const k of ['issuer','nickname','brand'])if(own(input,k)){
    const v=input[k];need(v===''||text(v,80),'Campo de cartão inválido: '+k);out[k]=v.trim();
  }
  if(own(input,'last4')){need(input.last4===''||/^\d{4}$/.test(input.last4),'Informe apenas os quatro últimos dígitos');out.last4=input.last4;}
  return out;
}
function newIdAvailable(db,key,id) {
  need(!db[key].some(r=>r.id===id)&&!own(db.meta.sync.tombstones[key],id),'Identificador em uso ou excluído');
}
function appendTerms(db,p,input,asOf,now) {
  const {effectiveCycle,creditLimit,closeDay,dueDay,dueMonthOffset,cutDayRule}=input;
  need(month(effectiveCycle)&&(creditLimit===null||(money(creditLimit)&&creditLimit>=0))&&day(closeDay)&&day(dueDay)&&[0,1].includes(dueMonthOffset)&&['include','exclude'].includes(cutDayRule),'Informe limite e regras válidas');
  const previous=db.cardTerms.filter(t=>t.cardId===p.id).sort((a,b)=>a.effectiveCycle.localeCompare(b.effectiveCycle));
  const latest=previous.at(-1);
  const existingInvoices=db.cardInvoices.filter(f=>f.cardId===p.id);
  // Never rewrite a materialized cycle; edits are append-only and future.
  const initialMonth=asOf.slice(0,7);
  const cutoff=dateAt(initialMonth,closeDay);
  const afterCut=asOf>cutoff||(asOf===cutoff&&cutDayRule==='exclude');
  const earliest=latest?nextMonth(currentCycle(db,p.id,asOf)):(afterCut?nextMonth(initialMonth):initialMonth);
  need(effectiveCycle>=earliest&&(!latest||effectiveCycle>latest.effectiveCycle)&&existingInvoices.every(f=>f.competence<effectiveCycle),'Escolha competência posterior às regras e faturas existentes');
  const t={id:'terms:'+JSON.stringify([p.id,effectiveCycle]),cardId:p.id,effectiveCycle,creditLimit,closeDay,dueDay,dueMonthOffset,cutDayRule,createdAt:now};
  // A same-month due date must be valid even in short February; validate 48 months.
  let cycle=effectiveCycle;for(let i=0;i<48;i++){termDates(t,cycle);cycle=nextMonth(cycle)}
  newIdAvailable(db,'cardTerms',t.id);db.cardTerms.push(t);
}
function validateSpend(db,t,previous=null) {
  const affected=db.cardProfiles.find(p=>p.accountId===t.accountId&&p.status==='archived');
  if(!affected)return;
  if(t.type==='expense'||t.type==='transfer'){
    const stored=previous&&db.transactions.find(r=>r.id===previous.id);
    need(stored&&canonical(stored)===canonical(previous)&&canonical(previous)===canonical(t),'Cartão arquivado: novos gastos e transferências de saída bloqueados');
  }
}
// Intended for every transaction write route in 7C/7D; no V4 hooks.
export function assertCardLedgerWrite(db,t,previous=null) {validateV5(db);validateSpend(db,t,previous);return true;}
function markChanges(before,after,now) {
  const state=after.meta.sync;
  need(text(state.device),'Dispositivo de revisão ausente');
  let clock=Number(state.clock)||0;
  for(const key of ['accounts','cardProfiles','cardTerms','cardLimitAdjustments']){
    const old=new Map(before[key].map(r=>[r.id,r]));
    for(const r of after[key])if(!old.has(r.id)||canonical(old.get(r.id))!==canonical(r)){
      clock=safe(Math.max(Date.parse(now),clock+1));
      r._sync={at:clock,device:state.device,seed:false};
    }
  }
  state.clock=clock;
}
function apply(db,op,asOf,now) {
  validateV5(db);inventory(db);need(civil(asOf)&&stamp(now),'Data de revisão inválida');
  const result=copy(db);let p;
  if(op.type==='register'){
    let account=result.accounts.find(a=>a.id===op.accountId);
    if(op.mode==='new'){
      need(uid(op.accountId)&&text(op.name)&&money(op.initialDebt)&&op.initialDebt>=0,'Cadastro ou dívida inicial inválidos');
      newIdAvailable(result,'accounts',op.accountId);
      need(op.initialDebt===0||op.confirmInitialDebt===true,'Confirme a dívida inicial do novo cartão');
      account={id:op.accountId,name:op.name.trim(),type:'credit',color:'#5856d6',initial:-op.initialDebt};
      result.accounts.push(account);
    }else{
      need(op.mode==='existing'&&account?.type==='credit'&&op.confirmExisting===true,'Confirme a conta de crédito existente');
      need(!own(op,'initialDebt'),'Saldo inicial existente não pode ser alterado');
    }
    const id=cardId(account.id);newIdAvailable(result,'cardProfiles',id);
    p={id,accountId:account.id,status:'active',baselineDate:null,...profileFields(op),createdAt:now};
    result.cardProfiles.push(p);
    if(op.terms)appendTerms(result,p,op.terms,asOf,now);
  }else{
    p=profile(result,op.cardId);
    if(op.type==='edit-profile')Object.assign(p,profileFields(op));
    else if(op.type==='terms'){need(p.status==='active','Reative o cartão primeiro');appendTerms(result,p,op.terms,asOf,now);}
    else if(op.type==='status'){
      need(['active','archived'].includes(op.status)&&op.status!==p.status,'Estado inválido');p.status=op.status;p.statusChangedAt=now;
    }else if(op.type==='adjust'){
      need(uid(op.id)&&civil(op.date)&&op.date>=asOf&&money(op.signedDelta)&&op.signedDelta!==0&&text(op.reason,200),'Ajuste inválido: informe valor, data e motivo');
      const id='limit-adjust:'+op.id;newIdAvailable(result,'cardLimitAdjustments',id);
      result.cardLimitAdjustments.push({id,cardId:p.id,date:op.date,signedDelta:op.signedDelta,reason:op.reason.trim(),createdAt:now});
    }else if(op.type==='reverse-adjust'){
      const original=result.cardLimitAdjustments.find(r=>r.id===op.adjustmentId&&r.cardId===p.id);
      need(original&&!original.reverses&&!result.cardLimitAdjustments.some(r=>r.reverses===original.id)&&civil(op.date)&&op.date>=asOf&&op.date>=original.date&&text(op.reason,200),'Ajuste não pode ser revertido');
      const id='limit-reversal:'+original.id;newIdAvailable(result,'cardLimitAdjustments',id);
      result.cardLimitAdjustments.push({id,cardId:p.id,date:op.date,signedDelta:-original.signedDelta,reason:op.reason.trim(),createdAt:now,reverses:original.id});
    }else throw Error('Operação de cartão desconhecida');
  }
  markChanges(db,result,now);validateV5(result);inventory(result);
  // Only a new, explicitly confirmed account may change the financial ledger.
  need(canonical(db.transactions)===canonical(result.transactions),'Lançamentos não podem mudar');
  need(canonical(db.accounts)===canonical(result.accounts.slice(0,db.accounts.length)),'Contas anteriores não podem mudar');
  return {db:result,cardId:p.id};
}
export function previewCardChange(db,operation,{asOf,now}){
  const before=canonical(db), input=copy(operation), candidate=apply(db,input,asOf,now);
  return {before,operation:input,asOf,now,after:canonical(candidate.db),summary:cardSummary(candidate.db,candidate.cardId,asOf),
    effectiveSummary:input.terms?cardSummary(candidate.db,candidate.cardId,input.terms.effectiveCycle+'-01'):null};
}
export function confirmCardChange(db,preview,{confirmed=false}={}){
  need(confirmed===true&&preview&&canonical(db)===preview.before,'Prévia desatualizada ou confirmação ausente');
  const result=apply(db,preview.operation,preview.asOf,preview.now);
  need(canonical(result.db)===preview.after,'Prévia alterada');
  return result.db;
}

// Comparison with the issuer is informational and is never a ledger write.
export function compareReportedAvailable(db,id,asOf,reported) {
  need(money(reported),'Valor informado inválido');
  const estimated=cardSummary(db,id,asOf).available;
  return {reported,estimated,difference:estimated===null?null:add(reported,-estimated)};
}
