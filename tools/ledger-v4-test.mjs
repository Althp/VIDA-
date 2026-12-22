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
],accountClosings:[],categories:[],rules:[],transactionTemplates:[],tasks:[],goals:[],events:[],chat:[]});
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
