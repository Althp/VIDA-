import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../www/js/operational-form-plan.js',import.meta.url),'utf8'),ctx);
const L=ctx.VidaLedgerV4,P=ctx.VidaOperationalPlan;
const db=()=>({accounts:[{id:'a',name:'Banco A',type:'checking',initial:10000},{id:'b',name:'Banco B',type:'checking',initial:2000},{id:'c',name:'Cartão',type:'credit',initial:-5000}],transactions:[
 {id:'prior',date:'2026-11-30',type:'income',accountId:'a',amount:500},
 {id:'z',date:'2026-12-01',createdAt:2,type:'transfer',accountId:'a',toAccountId:'b',amount:2000},
 {id:'x',date:'2026-12-01',createdAt:1,type:'expense',accountId:'a',amount:1000},
 {id:'payment',date:'2026-12-02',type:'transfer',accountId:'b',toAccountId:'c',amount:800},
 {id:'future',date:'2026-12-31',type:'income',accountId:'a',amount:1000}
],accountClosings:[],bills:[],categories:[],rules:[],transactionTemplates:[],tasks:[],goals:[],events:[],chat:[]});
test('complete history, stable recorded order, transfer neutral in net, separate cash and card',()=>{
 const d=db(),raw=JSON.stringify(d),l=L.calculate(d,['2026-11-30','2026-12-01','2026-12-02','2026-12-03']);
 assert.equal(l.daily.get('2026-11-30').net,7500);
 assert.equal(l.daily.get('2026-12-01').net,6500);
 assert.equal(l.daily.get('2026-12-01').cash,11500);
 assert.equal(l.daily.get('2026-12-02').cash,10700);
 assert.equal(l.daily.get('2026-12-02').credit,-4200);
 assert.equal(l.daily.get('2026-12-03').net,6500);
 assert.equal(l.after.get('x').accounts[0].balance,9500);
 assert.equal(l.after.get('z').accounts.find(a=>a.id==='a').balance,7500);
 assert.equal(l.after.has('future'),false);assert.equal(JSON.stringify(d),raw);
});
test('selected account includes transfer origin and destination; scope and dates remain independent of filters',()=>{
 const d=db(),a=L.calculate(d,['2026-12-02'],'b');
 assert.equal(a.daily.get('2026-12-02').net,3200);
 assert.equal(a.after.get('z').accounts[0].balance,4000);
 assert.equal(a.after.get('payment').accounts[0].balance,3200);
 assert.equal(a.after.has('x'),false);
});
test('partial reconciliation, divergence, exact match and no transaction mutation',()=>{
 const d=db(),date='2026-12-01',today='2026-12-22';
 const partial=P.apply(d,L.closingCommands(d,date,today,[{accountId:'a',balance:7500}],1));
 assert.equal(L.calculate(partial,[date]).daily.get(date).status,'partial');
 const diff=P.apply(partial,L.closingCommands(partial,date,today,[{accountId:'b',balance:3900}],2));
 assert.equal(L.calculate(diff,[date]).daily.get(date).status,'mismatch');
 const done=P.apply(diff,L.closingCommands(diff,date,today,[{accountId:'b',balance:4000},{accountId:'c',balance:-5000}],3));
 assert.equal(L.calculate(done,[date]).daily.get(date).status,'matched');assert.equal(done.accountClosings.length,3);
 assert.equal(JSON.stringify(done.transactions),JSON.stringify(d.transactions));
 assert.throws(()=>L.closingCommands(done,'2026-12-23',today,[{accountId:'a',balance:0}]));
 assert.throws(()=>L.closingCommands(done,date,today,[{accountId:'a',balance:null}]));
});
test('duplicate IDs, corrupt amount and invalid dates do not present exact balance',()=>{
 for(const bad of [{id:'x',date:'2026-12-01',type:'expense',accountId:'a',amount:1},{id:'bad',date:'2026-12-01',type:'income',accountId:'a',amount:NaN},{id:'bad',date:'invalid',type:'expense',accountId:'a',amount:10}]){
   const d=db();d.transactions.push(bad);assert.equal(L.calculate(d,['2026-12-03']).daily.get('2026-12-03').valid,false);
 }
});

test('P25.2 future installments group exact cents by month and account; no inferred rows or duplicate positions',()=>{
 const d=db();d.transactions=[
  {id:'past',date:'2026-12-01',type:'expense',accountId:'a',amount:111,installment:{group:'g',index:1,total:3}},
  {id:'part2',date:'2027-01-01',type:'expense',accountId:'a',amount:112,installment:{group:'g',index:2,total:3}},
  {id:'part3',date:'2027-02-01',type:'expense',accountId:'a',amount:113,installment:{group:'g',index:3,total:3}},
  {id:'cardpart',date:'2027-01-02',type:'expense',accountId:'c',amount:2000,installment:{group:'card',index:2,total:4}},
  {id:'income',date:'2027-01-05',type:'income',accountId:'b',amount:500,installment:{group:'income',index:2,total:2}},
  {id:'regular',date:'2027-01-06',type:'expense',accountId:'a',amount:900},
  {id:'dup1',date:'2027-01-10',type:'expense',accountId:'a',amount:900,installment:{group:'dup',index:1,total:2}},
  {id:'dup2',date:'2027-02-10',type:'expense',accountId:'a',amount:900,installment:{group:'dup',index:1,total:2}},
  {id:'invalid',date:'2027-02-30',type:'expense',accountId:'a',amount:900,installment:{group:'bad',index:2,total:2}}
 ];const raw=JSON.stringify(d),R=ctx.VidaInstallmentsReportV4,r=R.report(d,'2026-12-22');
 assert.deepEqual(JSON.parse(JSON.stringify(r.summary)),{expense:2225,income:500,creditExpense:2000,otherExpense:225,count:4});
 assert.equal(r.months.length,2);assert.equal(r.months[0].expense,2112);assert.equal(r.months[1].expense,113);
 assert.equal(r.excluded,3);assert.equal(R.report(d,'2026-12-22','c').summary.expense,2000);
 assert.equal(R.report(d,'2027-01-01','a').summary.expense,113);assert.equal(JSON.stringify(d),raw);
 assert.throws(()=>R.report(d,'2026-12-22','missing'));
});

test('P25.1 refund linked to original: preserve expense, credit actual date, deterministic identity and caps',()=>{
 const d=db();d.categories=[{id:'food',type:'expense'},{id:'other',type:'income'}];
 d.transactions=[{id:'original',type:'expense',accountId:'a',categoryId:'food',date:'2026-12-01',amount:1000,note:'Compra'}];
 const R=ctx.VidaRefundV4,source=JSON.parse(JSON.stringify(d.transactions[0])),raw=JSON.stringify(d),draft={amount:400,date:'2026-12-05',categoryId:'other',note:'Reembolso'},opts={today:'2026-12-22',now:1};
 const cmds=R.plan(d,source,draft,opts),next=P.apply(d,cmds);
 assert.equal(next.transactions.length,2);assert.deepEqual(JSON.parse(JSON.stringify(next.transactions[0])),source);
 assert.equal(cmds[0].id,'refund:original');assert.equal(next.transactions[1].refundOf,'original');assert.equal(next.transactions[1].type,'income');
 assert.equal(L.calculate(next,['2026-12-05'],'a').daily.get('2026-12-05').net,9400);
 assert.equal(JSON.stringify(d),raw);assert.equal(R.invalidIds(next,opts.today).size,0);
 assert.throws(()=>R.plan(next,source,draft,opts));
 for(const patch of [{amount:1001},{amount:0},{date:'2026-12-23'},{date:'2026-11-30'},{categoryId:'food'}])assert.throws(()=>R.plan(d,source,{...draft,...patch},opts));
 const edited=P.apply(next,R.plan(next,source,{...draft,amount:1000},{...opts,existing:next.transactions[1]}));
 assert.equal(edited.transactions[1].amount,1000);assert.equal(edited.transactions.length,2);
 assert.equal(ctx.VidaBulkEditV4.eligible(next,next.transactions[0]),false);assert.equal(ctx.VidaBulkEditV4.eligible(next,next.transactions[1]),false);
 const removed=P.apply(edited,R.remove(edited,edited.transactions[1]));assert.equal(removed.transactions.length,1);
 const orphan={...next,transactions:[next.transactions[1]]};assert.equal(R.invalidIds(orphan,opts.today).size,1);
 assert.throws(()=>R.plan({...d,transactions:[{...source,amount:900}]},source,draft,opts));
});
