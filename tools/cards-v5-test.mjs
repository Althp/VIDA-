import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {canonical,cardId,invoiceId} from '../www/js/schema-v5.mjs';
import {cardSummary,cardTermsAt,previewCardChange,confirmCardChange,assertCardLedgerWrite,parseCardMoney,termDates,compareReportedAvailable} from '../www/js/cards-v5.mjs';
import {syntheticCards,mountCardsLab} from './cards-lab.mjs';
const id=cardId('demo-card'),asOf='2026-12-18',now='2026-12-18T12:00:00.000Z',options={asOf,now};
const term=(overrides={})=>({effectiveCycle:'2027-01',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include',...overrides});
const apply=(d,op)=>confirmCardChange(d,previewCardChange(d,op,options),{confirmed:true});
test('1.200 in three future installments commits full amount; 300 payment releases 300 without expense duplication',()=>{
  const d=syntheticCards(),raw=canonical(d);
  let s=cardSummary(d,id,asOf);assert.equal(s.balance,-40000);assert.equal(s.commitment,120000);assert.equal(s.available,380000);assert.equal(canonical(d),raw);
  d.transactions.push({id:'p1',type:'transfer',accountId:'demo-bank',toAccountId:'demo-card',amount:30000,date:asOf});
  s=cardSummary(d,id,asOf);assert.equal(s.used,90000);assert.equal(s.available,410000);assert.equal(d.transactions.length,4);
});
test('unknown vs zero, excess and overpayment are distinct',()=>{
  const d=syntheticCards();d.cardTerms[0].creditLimit=null;assert.equal(cardSummary(d,id,asOf).available,null);
  d.cardTerms[0].creditLimit=0;assert.equal(cardSummary(d,id,asOf).available,-120000);assert.equal(cardSummary(d,id,asOf).excess,120000);
  d.cardTerms[0].creditLimit=500000;d.transactions.push({id:'p',type:'transfer',accountId:'demo-bank',toAccountId:'demo-card',amount:130000,date:asOf});
  assert.equal(cardSummary(d,id,asOf).used,0);assert.equal(cardSummary(d,id,asOf).available,500000);
});
test('existing account association preserves its name, debt, IDs, and ledger; duplicate registration denied',()=>{
  const d=syntheticCards(),raw=canonical(d); const op={type:'register',mode:'existing',accountId:'demo-existing',confirmExisting:true,issuer:'Banco exemplo',terms:term({effectiveCycle:'2026-12',creditLimit:null})};
  const result=apply(d,op);assert.equal(canonical(d),raw);assert.deepEqual(result.accounts,d.accounts);assert.deepEqual(result.transactions,d.transactions);
  assert.equal(cardSummary(result,cardId('demo-existing'),asOf).pendingOpening,12500);
  assert.throws(()=>apply(result,op),/Identificador/);
  assert.throws(()=>apply(d,{...op,initialDebt:0}),/Saldo inicial/);
  assert.throws(()=>apply(d,{...op,confirmExisting:false}),/Confirme/);
});
test('new card requires confirmed opening debt, stable separate account and never a fake transaction',()=>{
  const d=syntheticCards(),op={type:'register',mode:'new',accountId:'new-card',name:'Mesmo emissor',initialDebt:12345,terms:term({effectiveCycle:'2026-12'})};
  assert.throws(()=>apply(d,op),/Confirme/);
  const result=apply(d,{...op,confirmInitialDebt:true});
  assert.deepEqual(result.accounts.slice(0,-1),d.accounts);assert.equal(result.accounts.at(-1).initial,-12345);
  assert.deepEqual(result.transactions,d.transactions);assert.equal(cardSummary(result,cardId('new-card'),asOf).used,12345);
});
test('revision preserves earlier terms and changes only explicit future competence',()=>{
  const d=syntheticCards(),op={type:'terms',cardId:id,terms:term({creditLimit:600000})};
  const next=apply(d,op);assert.deepEqual(next.cardTerms[0],d.cardTerms[0]);
  assert.equal(cardSummary(next,id,asOf).limit,500000);assert.equal(cardTermsAt(next,id,'2027-01').creditLimit,600000);
  assert.equal(cardSummary(next,id,'2027-01-01').limit,600000);
  assert.throws(()=>apply(d,{...op,terms:term({effectiveCycle:'2026-12'})}),/posterior/);
  assert.throws(()=>apply(next,op),/posterior/);
  assert.deepEqual(next.transactions,d.transactions);
});
test('materialized invoice blocks retroactive or overlapping term revisions',()=>{
  const d=syntheticCards();d.cardInvoices.push({id:invoiceId(id,'2027-02'),cardId:id,termId:'demo-terms',competence:'2027-02',startDate:'2027-01-26',endDate:'2027-02-25',closeDate:'2027-02-25',dueDate:'2027-03-05',status:'open'});
  assert.throws(()=>apply(d,{type:'terms',cardId:id,terms:term()}),/posterior/);
  const next=apply(d,{type:'terms',cardId:id,terms:term({effectiveCycle:'2027-03'})});
  assert.deepEqual(next.cardInvoices,d.cardInvoices);
});
test('cycle due dates clamp February leap/non-leap and year rollover; invalid same-month rejected',()=>{
  const t=term({closeDay:31,dueDay:31});assert.deepEqual(termDates(t,'2028-02'),{close:'2028-02-29',due:'2028-03-31'});assert.deepEqual(termDates(t,'2027-02'),{close:'2027-02-28',due:'2027-03-31'});
  assert.deepEqual(termDates(t,'2026-12'),{close:'2026-12-31',due:'2027-01-31'});
  assert.throws(()=>apply(syntheticCards(),{type:'terms',cardId:id,terms:term({closeDay:30,dueDay:31,dueMonthOffset:0})}),/Vencimento/);
});
test('archive preserves debt and history, blocks new expenses/outbound but accepts bank payments',()=>{
  const d=syntheticCards(),r=apply(d,{type:'status',cardId:id,status:'archived'});
  assert.deepEqual(r.transactions,d.transactions);assert.equal(cardSummary(r,id,asOf).commitment,120000);
  assert.throws(()=>assertCardLedgerWrite(r,{type:'expense',accountId:'demo-card',amount:100}),/arquivado/);
  assert.throws(()=>assertCardLedgerWrite(r,{type:'transfer',accountId:'demo-card',toAccountId:'demo-bank',amount:100}),/arquivado/);
  assert.equal(assertCardLedgerWrite(r,{type:'transfer',accountId:'demo-bank',toAccountId:'demo-card',amount:100}),true);
  assert.equal(assertCardLedgerWrite(apply(r,{type:'status',cardId:id,status:'active'}),{type:'expense',accountId:'demo-card'}),true);
});
test('limit adjustments only influence estimate, audit reversal and future effective dates',()=>{
  const d=syntheticCards(),r=apply(d,{type:'adjust',cardId:id,id:'adjust1',date:asOf,signedDelta:10000,reason:'Bloqueio informado'});
  assert.equal(cardSummary(r,id,asOf).available,370000);assert.deepEqual(r.accounts,d.accounts);assert.deepEqual(r.transactions,d.transactions);
  const reversal={type:'reverse-adjust',cardId:id,adjustmentId:'limit-adjust:adjust1',date:asOf,reason:'Liberado'};
  const next=apply(r,reversal);assert.equal(cardSummary(next,id,asOf).available,380000);assert.equal(next.cardLimitAdjustments.length,2);
  assert.throws(()=>apply(next,reversal),/revertido/);
  const future=apply(next,{type:'adjust',cardId:id,id:'adjust2',date:'2027-01-01',signedDelta:-5000,reason:'Futuro'});
  assert.equal(cardSummary(future,id,asOf).available,380000);assert.equal(cardSummary(future,id,'2027-01-01').available,385000);
});
test('previews require confirmation and matching original and candidate',()=>{
  const d=syntheticCards(),p=previewCardChange(d,{type:'edit-profile',cardId:id,nickname:'Meu cartão'},options);
  assert.throws(()=>confirmCardChange(d,p),/confirmação/);const concurrent=syntheticCards();concurrent.settings.name='changed';
  assert.throws(()=>confirmCardChange(concurrent,p,{confirmed:true}),/desatualizada/);
  p.operation.nickname='changed';assert.throws(()=>confirmCardChange(d,p,{confirmed:true}),/alterada/);
});
test('money strict cents and profile last4 validation; no PAN fields persisted',()=>{
  assert.equal(parseCardMoney('0'),0);assert.equal(parseCardMoney('',{optional:true}),null);assert.equal(parseCardMoney('-12,34',{signed:true}),-1234);
  for(const x of ['1.234,56','0,001','NaN','-1','9999999999999999999'])assert.throws(()=>parseCardMoney(x));
  const d=syntheticCards();assert.throws(()=>apply(d,{type:'edit-profile',cardId:id,last4:'1234567812345678'}),/quatro/);
  const r=apply(d,{type:'edit-profile',cardId:id,last4:'1234',pan:'1234567812345678'});assert.equal(r.cardProfiles[0].last4,'1234');assert.equal(r.cardProfiles[0].pan,undefined);
});
test('production entrypoints still do not import lab or V5 cards',()=>{
  for(const f of ['www/index.html','www/sw.js','www/js/main.js','www/js/core.js','www/js/sync.js'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/cards-v5\.mjs|cards-lab/);
});
test('lab UI preview cancel, registration, archived filter and persistence remain isolated',()=>{
  const dom=new JSDOM(readFileSync(new URL('./cards-lab.html',import.meta.url),'utf8'),{url:'http://localhost/tools/cards-lab.html'});
  const doc=dom.window.document,$=id=>doc.getElementById(id);const app=mountCardsLab($('cards-lab'),{now:()=>now});
  const submit=()=>$('card-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  $('name').value='Cartão novo';$('limit').value='5000';submit();
  assert.equal($('preview').hidden,false);assert.equal(app.snapshot().cardProfiles.length,1);
  $('cancel').click();assert.equal($('preview').hidden,true);assert.equal(app.snapshot().cardProfiles.length,1);
  submit();$('confirm').click();assert.equal(app.snapshot().cardProfiles.length,2);assert.equal(app.snapshot().transactions.length,3);
  $('operation').value='status';$('operation').dispatchEvent(new dom.window.Event('change'));submit();$('confirm').click();
  assert.equal(app.snapshot().cardProfiles.at(-1).status,'archived');
  $('filter').value='archived';$('filter').dispatchEvent(new dom.window.Event('change'));assert.match($('cards').textContent,/Cartão novo/);assert.doesNotMatch($('cards').textContent,/Cartão exemplo/);
  assert.equal(dom.window.localStorage.length,0);
});

test('issuer reported availability is informational and does not mutate balances',()=>{
  const d=syntheticCards(), before=canonical(d);assert.deepEqual(compareReportedAvailable(d,id,asOf,370000),{reported:370000,estimated:380000,difference:-10000});assert.equal(canonical(d),before);
  d.cardTerms[0].creditLimit=null;assert.equal(compareReportedAvailable(d,id,asOf,0).difference,null);
});
test('initial terms cannot be placed in already elapsed closing cycle; archived previous record cannot be spoofed',()=>{
  const d=syntheticCards();
  assert.throws(()=>apply(d,{type:'register',mode:'existing',accountId:'demo-existing',confirmExisting:true,terms:term({effectiveCycle:'2026-12',closeDay:10})}),/posterior/);
  const r=apply(d,{type:'status',cardId:id,status:'archived'});const t={id:'fake',type:'expense',accountId:'demo-card',amount:1};
  assert.throws(()=>assertCardLedgerWrite(r,t,t),/arquivado/);
});
