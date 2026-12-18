import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {canonical,cardId,invoiceId,itemId,allocationId,validateV5,classifySnapshot} from '../www/js/schema-v5.mjs';
import {cyclePreview,purchaseCycle,suggestInstallments,invoiceSummary,paymentCandidates,previewInvoiceChange,confirmInvoiceChange,assertInvoiceLedgerChange,previewAssistantInvoiceLink} from '../www/js/invoices-v5.mjs';
import {syntheticInvoices,mountInvoicesLab} from './invoices-lab.mjs';
const card=cardId('demo-card'),cycle='2026-12',fid=invoiceId(card,cycle),asOf='2026-12-18',now='2026-12-18T12:00:00.000Z';
const opts={asOf,now};
const apply=(db,op,o=opts)=>confirmInvoiceChange(db,previewInvoiceChange(db,op,o),{confirmed:true});
const generated=(db=syntheticInvoices(),c=cycle)=>apply(db,{type:'generate',cardId:card,competence:c});
const link=(db,transactionId='demo-single')=>apply(db,{type:'link-item',invoiceId:fid,transactionId,purchaseDate:asOf});
const group=db=>apply(db,{type:'link-group',cardId:card,group:'demo-group',purchaseDate:asOf});
const allocate=(db,n,amount)=>apply(db,{type:'allocate',invoiceId:fid,transferId:'demo-pay-'+n,amount});
const charged=()=>link(group(syntheticInvoices()));
const summary=(db,d=asOf,c=cycle)=>invoiceSummary(db,card,c,d);
test('include/exclude cutoff and year rollover, no writes for preview',()=>{
  const d=syntheticInvoices(),before=canonical(d);assert.equal(purchaseCycle(d,card,'2026-12-24'),cycle);
  assert.equal(purchaseCycle(d,card,'2026-12-25'),cycle);assert.equal(purchaseCycle(d,card,'2026-12-26'),'2027-01');
  assert.equal(cyclePreview(d,card,cycle).dueDate,'2027-01-05');assert.equal(canonical(d),before);
  d.cardTerms[0].cutDayRule='exclude';assert.equal(purchaseCycle(d,card,'2026-12-25'),'2027-01');
  assert.equal(cyclePreview(d,card,cycle).endDate,'2026-12-24');assert.equal(cyclePreview(d,card,'2027-01').startDate,'2026-12-25');
});
test('February common/leap and explicit revision transition no overlap or gap',()=>{
  const d=syntheticInvoices();d.cardTerms[0].closeDay=31;
  assert.equal(cyclePreview(d,card,'2027-02').closeDate,'2027-02-28');assert.equal(cyclePreview(d,card,'2028-02').closeDate,'2028-02-29');
  d.cardTerms.push({...d.cardTerms[0],id:'next',effectiveCycle:'2027-01',closeDay:10,cutDayRule:'exclude'});
  const a=cyclePreview(d,card,cycle),b=cyclePreview(d,card,'2027-01');
  assert.equal(a.endDate,'2026-12-31');assert.equal(b.startDate,'2027-01-01');assert.equal(b.endDate,'2027-01-09');assert.equal(b.transition,true);
});
test('generate deterministic id and repeated generate idempotent; future read no writes',()=>{
  const d=generated(),before=canonical(d);assert.equal(d.cardInvoices.length,1);assert.equal(d.cardInvoices[0].id,fid);
  assert.equal(canonical(generated(d)),before);assert.equal(summary(d,asOf,'2027-02').structural,'future');assert.equal(canonical(d),before);
});
test('group assigns consecutive competencies preserving exact original cents and IDs',()=>{
  const d=syntheticInvoices();
  for(const [i,n] of [3334,3333,3333].entries())d.transactions[i].amount=n;
  const proposal=suggestInstallments(d,card,'demo-group',asOf);assert.equal(proposal.total,10000);assert.deepEqual(proposal.links.map(r=>r.competence),['2026-12','2027-01','2027-02']);
  const next=group(d);assert.deepEqual(next.transactions,d.transactions);assert.equal(next.cardInvoiceItems.length,3);
  assert.deepEqual(next.cardInvoiceItems.map(r=>r.transactionId),d.transactions.slice(0,3).map(t=>t.id));
  assert.throws(()=>group(next),/existente/);
});
test('incomplete group and duplicate index fail atomically; unknown original date fails',()=>{
  const d=syntheticInvoices();d.transactions[1].installment.index=1;const old=canonical(d);
  assert.throws(()=>group(d),/ndices/);assert.equal(canonical(d),old);
  const incomplete=syntheticInvoices();incomplete.transactions.splice(1,1);assert.throws(()=>group(incomplete),/incompleto/);
  assert.throws(()=>suggestInstallments(syntheticInvoices(),card,'demo-group',null),/data original/);
});
test('legacy assignment explicitly confirms without inventing purchase date; duplicate item denied',()=>{
  const d=generated();const op={type:'link-item',invoiceId:fid,transactionId:'demo-purchase-1',legacy:true,purchaseDate:null};
  const next=apply(d,op);assert.equal(next.cardInvoiceItems[0].purchaseDate,null);assert.equal(next.cardInvoiceItems[0].legacyConfirmed,true);
  assert.throws(()=>apply(next,op),/existente/);
  assert.throws(()=>apply(d,{...op,legacy:false}),/grupo/);
});
test('partial early payments 300+200+500: 700, 500, 0; structure stays open; ledger unchanged',()=>{
  const b=charged();assert.equal(summary(b).total,100000);
  let d=allocate(b,1,30000);assert.equal(summary(d).remaining,70000);assert.equal(summary(d).financial,'partial');
  d=allocate(d,2,20000);assert.equal(summary(d).remaining,50000);
  d=allocate(d,3,50000);assert.equal(summary(d).remaining,0);assert.equal(summary(d).structural,'open');assert.equal(summary(d).financial,'paid');
  assert.deepEqual(d.transactions,b.transactions);assert.deepEqual(d.accounts,b.accounts);
});
test('multiple equal legitimate payments counted separately; same transfer allocation duplicate denied',()=>{
  const d=charged();d.transactions.push({id:'equal',type:'transfer',accountId:'demo-bank',toAccountId:'demo-card',amount:30000,date:asOf});
  let r=allocate(d,1,30000);r=apply(r,{type:'allocate',invoiceId:fid,transferId:'equal',amount:30000});assert.equal(summary(r).paid,60000);
  assert.throws(()=>allocate(r,1,100),/inválido|associada/);
});
test('split same transfer across invoices; reject exceeding transfer and keep surplus unallocated',()=>{
  const d=group(syntheticInvoices()); const jan=invoiceId(card,'2027-01');
  let r=allocate(d,1,10000);r=apply(r,{type:'allocate',invoiceId:jan,transferId:'demo-pay-1',amount:20000});
  assert.equal(paymentCandidates(r,card).find(p=>p.id==='demo-pay-1').unallocated,0);
  assert.throws(()=>apply(r,{type:'allocate',invoiceId:jan,transferId:'demo-pay-1',amount:1}),/inválido/);
  assert.throws(()=>allocate(d,3,50000),/menor/);
  const part=allocate(d,3,40000);assert.equal(paymentCandidates(part,card).find(p=>p.id==='demo-pay-3').unallocated,10000);
});
test('future scheduled payments not counted or allocatable as of today',()=>{
  const d=charged();d.transactions.find(t=>t.id==='demo-pay-1').date='2027-01-01';
  assert.throws(()=>allocate(d,1,10000),/inválido/);
  const next=apply(d,{type:'allocate',invoiceId:fid,transferId:'demo-pay-1',amount:10000},{asOf:'2027-01-01',now:'2027-01-01T12:00:00.000Z'});
  assert.equal(summary(next).paid,0);assert.equal(summary(next).allocatedFuture,10000);
});
test('remove association does not delete transfer; explicit reallocation preserves tombstone policy',()=>{
  const d=allocate(charged(),1,30000),id=allocationId('demo-pay-1',fid);
  const op={type:'revise-allocation',invoiceId:fid,allocationId:id,amount:0,reason:'Revisão'};
  const next=apply(d,op);assert.equal(summary(next).paid,0);assert.deepEqual(next.transactions,d.transactions);assert.ok(next.meta.sync.tombstones.cardPaymentAllocations[id]);
  const r=allocate(next,1,30000);assert.equal(summary(r).paid,30000);assert.equal(r.meta.sync.tombstones.cardPaymentAllocations[id],undefined);assert.equal(r.cardInvoices[0].allocationHistory.length,1);
});
test('unlink and move require explicit review; cannot lower total below allocations',()=>{
  const d=charged(),op={type:'unlink-item',invoiceId:fid,itemId:itemId('demo-single')};
  const r=apply(d,op);assert.equal(summary(r).total,40000);assert.deepEqual(r.transactions,d.transactions);
  assert.equal(summary(link(r)).total,100000);
  let paid=allocate(d,1,30000);paid=allocate(paid,2,20000);assert.throws(()=>apply(paid,op),/menor/);
});
test('close requires date and confirmation at cutoff; freezes complete item evidence not merely totals',()=>{
  const d=charged(),op={type:'close',invoiceId:fid};
  assert.throws(()=>apply(d,op),/Corte/);
  const cutoff={asOf:'2026-12-25',now:'2026-12-25T23:59:00.000Z'};
  assert.throws(()=>apply(d,op,cutoff),/Corte/);
  const r=apply(d,{...op,confirmCutoffComplete:true},cutoff);
  assert.equal(r.cardInvoices[0].status,'closed');assert.equal(r.cardInvoices[0].closedTotal,100000);assert.ok(r.cardInvoices[0].closedSnapshot);
  assert.throws(()=>apply(r,{type:'unlink-item',invoiceId:fid,itemId:itemId('demo-single')},cutoff),/fechada/);
  const modified=JSON.parse(JSON.stringify(r));modified.transactions.find(t=>t.id==='demo-single').note='mudou';
  assert.throws(()=>validateV5(modified),/Conteúdo/);
});
test('closed invoice can receive partial payment, derive overdue, reconcile discrepancy without fake entry',()=>{
  const d=charged(),close={asOf:'2026-12-26',now:'2026-12-26T12:00:00.000Z'};
  let r=apply(d,{type:'close',invoiceId:fid},close);
  r=apply(r,{type:'reconcile',invoiceId:fid,reportedTotal:101000,reason:'Extrato emissor'},close);
  assert.equal(summary(r,'2027-01-06').financial,'overdue');assert.equal(summary(r,'2027-01-06').difference,1000);
  r=allocate(r,1,30000);assert.equal(summary(r).remaining,70000);assert.equal(summary(r).structural,'closed');assert.deepEqual(r.transactions,d.transactions);
  r=allocate(r,2,20000);r=allocate(r,3,50000);assert.equal(summary(r).financial,'paid');assert.equal(summary(r).reconciled,false);
});
test('due date override audit and opening assignment only for confirmed preexisting debt',()=>{
  const d=generated();d.accounts.find(a=>a.id==='demo-card').initial=-25000;
  let r=apply(d,{type:'opening',invoiceId:fid,amount:20000,baselineDate:asOf,confirmOpening:true,reason:'Saldo anterior confirmado'});
  assert.equal(summary(r).total,20000);assert.deepEqual(r.accounts,d.accounts);
  const jan=generated(r,'2027-01');
  assert.throws(()=>apply(jan,{type:'opening',invoiceId:invoiceId(card,'2027-01'),amount:6000,baselineDate:asOf,confirmOpening:true,reason:'Saldo'},opts),/excedido/);
  r=apply(r,{type:'due-override',invoiceId:fid,dueDate:'2027-01-07',reason:'Emissor'});assert.equal(summary(r).invoice.dueDate,'2027-01-07');
  assert.throws(()=>apply(r,{type:'due-override',invoiceId:fid,dueDate:'2026-12-20',reason:'Teste'}));
});
test('generic edit, undo, restore, import guards reject linked purchase/transfer and profile deletion',()=>{
  const d=allocate(charged(),1,30000);
  for(const mutate of [r=>{r.transactions[0].amount++},r=>{r.transactions=r.transactions.filter(t=>t.id!=='demo-pay-1')},r=>{r.cardInvoices=[]},r=>{r.accounts.find(a=>a.id==='demo-card').initial=-1}]){
    const next=JSON.parse(JSON.stringify(d));mutate(next);assert.throws(()=>assertInvoiceLedgerChange(d,next));
  }
  const r=JSON.parse(JSON.stringify(d));r.transactions.push({id:'bank-new',accountId:'demo-bank',type:'expense',amount:100,date:asOf});assert.equal(assertInvoiceLedgerChange(d,r),true);
});
test('concurrent preview blocked; card conflict quarantined; future schema remains isolated',async()=>{
  const d=charged(),p=previewInvoiceChange(d,{type:'allocate',invoiceId:fid,transferId:'demo-pay-1',amount:100},opts);
  assert.throws(()=>confirmInvoiceChange(d,p),/confirmação/);
  const r=allocate(d,2,20000);assert.throws(()=>confirmInvoiceChange(r,p,{confirmed:true}),/desatualizada/);
  assert.equal(await classifySnapshot(d,'peer',JSON.stringify(r)),'quarantine-v5');
  for(const f of ['www/index.html','www/sw.js','www/js/core.js','www/js/sync.js','www/js/main.js','www/js/assistant.js'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/invoices-v5\.mjs|invoices-lab/);
});
test('DOM lab generates with confirmation, links group, allocates partial, no localStorage or ledger writes',()=>{
  const dom=new JSDOM(readFileSync(new URL('./invoices-lab.html',import.meta.url),'utf8'),{url:'http://localhost/tools/invoices-lab.html'});
  const doc=dom.window.document,$=id=>doc.getElementById(id),app=mountInvoicesLab($('invoices-lab'),{now:()=>now});
  const submit=()=>$('invoice-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  const pick=type=>{$('operation').value=type;$('operation').dispatchEvent(new dom.window.Event('change'))};
  submit();assert.equal(app.snapshot().cardInvoices.length,0);$('cancel').click();submit();$('confirm').click();
  assert.equal(app.snapshot().cardInvoices.length,1);
  pick('link-group');submit();assert.equal($('review').hidden,false);$('confirm').click();assert.equal(app.snapshot().cardInvoiceItems.length,3);
  pick('allocate');$('amount').value='300';submit();$('confirm').click();assert.equal(app.snapshot().cardPaymentAllocations.length,1);assert.match($('state').textContent,/Parcial/);
  assert.deepEqual(app.snapshot().transactions,syntheticInvoices().transactions);assert.equal(dom.window.localStorage.length,0);
});

test('Assessor adapter proposes association only for existing transfer and explicit invoice; no inferred destination',()=>{
  const d=charged();const p=previewAssistantInvoiceLink(d,{transactionId:'demo-pay-1',invoiceId:fid,amount:30000},opts);
  assert.equal(d.cardPaymentAllocations.length,0);const result=confirmInvoiceChange(d,p,{confirmed:true});
  assert.equal(summary(result).paid,30000);assert.deepEqual(result.transactions,d.transactions);
  assert.throws(()=>previewAssistantInvoiceLink(d,{transactionId:'missing',invoiceId:fid,amount:100},opts));
  assert.throws(()=>previewAssistantInvoiceLink(d,{transactionId:'demo-pay-1',amount:100},opts));
});
test('V5 engine records reject gaps, overlap, missing closure evidence and remote overpayment',()=>{
  const d=group(syntheticInvoices());const next=JSON.parse(JSON.stringify(d));next.cardInvoices[1].startDate='2026-12-27';assert.throws(()=>validateV5(next),/Lacuna/);
  next.cardInvoices[1].startDate='2026-12-25';assert.throws(()=>validateV5(next),/sobrepostos/);
  const paid=allocate(d,1,30000);paid.cardPaymentAllocations[0].amount=30001;assert.throws(()=>validateV5(paid),/excedem/);
  const closed=apply(d,{type:'close',invoiceId:fid},{asOf:'2026-12-26',now:'2026-12-26T12:00:00.000Z'});delete closed.cardInvoices[0].closedSnapshot;assert.throws(()=>validateV5(closed),/fotografia/);
});

test('open initial assignment can be detached explicitly without mutating the initial debt; group confirmation shows distribution',()=>{
  const d=generated();d.accounts.find(a=>a.id==='demo-card').initial=-25000;
  const r=apply(d,{type:'opening',invoiceId:fid,amount:20000,baselineDate:asOf,confirmOpening:true,reason:'Confirmado'});
  const next=apply(r,{type:'unlink-opening',invoiceId:fid,openingId:r.cardOpeningAssignments[0].id,reason:'Reclassificar'});
  assert.equal(summary(next).total,0);assert.deepEqual(next.accounts,d.accounts);assert.equal(next.cardInvoices[0].openingHistory.length,1);
  const p=previewInvoiceChange(syntheticInvoices(),{type:'link-group',cardId:card,group:'demo-group',purchaseDate:asOf},opts);
  assert.equal(p.distribution.links.length,3);assert.equal(p.distribution.total,120000);
});
