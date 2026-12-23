import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../www/js/operational-form-plan.js',import.meta.url),'utf8'),context);
const R=context.VidaRecurringV4,P=context.VidaOperationalPlan;
const plain=x=>JSON.parse(JSON.stringify(x));
const rule=(over={})=>({id:'bill',type:'expense',description:'Energia',accountId:'bank',categoryId:'power',amount:10000,day:31,active:false,schedule:{version:1,enabled:true,frequency:'monthly',start:'2026-01-31',end:null,variable:false,mode:'manual',...over}});
const db=(r=rule())=>({rules:[r],accounts:[{id:'bank'}],categories:[{id:'power',type:'expense'}],transactions:[],events:[],tasks:[],goals:[],transactionTemplates:[],chat:[],accountClosings:[],bills:[],meta:{sync:{tombstones:{transactions:{}}}}});
test('monthly/annual clamp, leap year, weekly, fortnightly and end limits',()=>{
 assert.deepEqual(plain(R.dates(rule(),'2026-02-01','2026-04-30')),['2026-02-28','2026-03-31','2026-04-30']);
 assert.deepEqual(plain(R.dates(rule({start:'2024-02-29',frequency:'annual'}),'2025-01-01','2025-12-31')),['2025-02-28']);
 assert.deepEqual(plain(R.dates(rule({start:'2026-12-01',frequency:'weekly',end:'2026-12-16'}),'2026-12-01','2026-12-31')),['2026-12-01','2026-12-08','2026-12-15']);
 assert.deepEqual(plain(R.dates(rule({start:'2026-12-01',frequency:'fortnightly'}),'2026-12-01','2026-12-31')),['2026-12-01','2026-12-15','2026-12-29']);
 assert.equal(R.dates(rule({enabled:false}),'2026-12-01','2026-12-31').length,0);
});
test('manual variable payments preserve planned estimate, partial and paid states, actual dates',()=>{
 const r=rule({start:'2026-12-01',variable:true}),d=db(r),date='2026-12-01';
 assert.equal(R.status(d,r,date,'2026-12-22').state,'overdue');
 const first=R.pay(d,r,date,{amount:4000,expected:12000,date:'2026-12-10',today:'2026-12-22',id:'p1'});
 const next=P.apply(d,first),st=R.status(next,r,date,'2026-12-22');
 assert.equal(st.state,'partial');assert.equal(st.remaining,8000);assert.equal(st.planned,10000);
 assert.equal(next.transactions[0].date,'2026-12-10');assert.equal(d.transactions.length,0);
 assert.throws(()=>R.pay(next,r,date,{amount:9000,expected:12000,date:'2026-12-11',today:'2026-12-22',id:'p2'}));
 const done=P.apply(next,R.pay(next,r,date,{amount:8000,expected:12000,date:'2026-12-11',today:'2026-12-22',id:'p2'}));
 assert.equal(R.status(done,r,date,'2026-12-22').state,'paid');assert.equal(R.status(done,r,date,'2026-12-22').paid,12000);
});
test('automatic deterministic id, no backfill, no recreation after tombstone, legacy ignores enhanced',()=>{
 const r=rule({frequency:'weekly',start:'2026-11-01',mode:'auto'}),d=db(r),today='2026-12-22';
 const cmds=R.automatic(d,today);assert.equal(cmds.length,3);
 assert.deepEqual(plain(cmds),plain(R.automatic(d,today)));
 const next=P.apply(d,cmds);assert.equal(R.automatic(next,today).length,0);
 d.meta.sync.tombstones.transactions[cmds[0].id]={at:1};assert.equal(R.automatic(d,today).length,2);
 assert.equal(P.recurring({...d,rules:[{...r,active:true}]},today,{uid:()=>Math.random().toString()}).length,0);
 assert.equal(R.automatic(db(rule({variable:true,mode:'auto'})),today).length,0);
});
test('duplicate detection is read-only and recurring suggestions require two months',()=>{
 const r=rule(),d=db(r);const item={id:'1',type:'expense',accountId:'bank',categoryId:'power',date:'2026-11-02',amount:100,note:'Internet'};
 d.transactions=[item,{...item,id:'2',note:' internet '},{...item,id:'3',date:'2026-12-02'}];
 const raw=JSON.stringify(d);assert.equal(R.duplicates(d.transactions).length,1);assert.equal(R.suggestions(d).length,1);assert.equal(JSON.stringify(d),raw);
});

const financeSource=fs.readFileSync(new URL('../www/js/finance.js',import.meta.url),'utf8');
function financeContext() {
 const data={transactions:[{id:'tx',type:'expense',accountId:'bank',categoryId:'power',amount:1000,note:'Energia',date:'2026-12-01',_sync:{rev:1}}],transactionTemplates:[{id:'a'},{id:'b'}],
  accounts:[{id:'bank',type:'checking'},{id:'cash',type:'cash'},{id:'card',type:'credit'}],categories:[{id:'power',type:'expense'},{id:'salary',type:'income'}]};
 const storage=new Map(),ctx=vm.createContext({db:data,ISOLATED_V5_APP:false,getAccount:id=>id==='bank'?{id,type:'checking'}:id==='card'?{id,type:'credit'}:null,getCategory:id=>id==='power'?{id,type:'expense'}:null,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},toast:()=>{}});
 vm.runInContext(financeSource,ctx);
 return {ctx,data,storage};
}
test('duplicate prefill never inherits id, date, sync or linked records',()=>{
 const {ctx,data}=financeContext(),raw=JSON.stringify(data);
 assert.deepEqual(plain(ctx.duplicateTransactionSource('tx')),{type:'expense',accountId:'bank',categoryId:'power',amount:1000,description:'Energia'});
 assert.equal(JSON.stringify(data),raw);
 for(const fields of [{ruleId:'r'},{installment:{index:1}},{accountId:'card'},{type:'transfer'},{categoryId:'missing'}]){
   data.transactions=[{...JSON.parse(raw).transactions[0],...fields}];
   assert.equal(ctx.duplicateTransactionSource('tx'),null);
 }
 ctx.ISOLATED_V5_APP=true;data.transactions=JSON.parse(raw).transactions;
 assert.equal(ctx.duplicateTransactionSource('tx'),null);
});
test('favorite models are device-local, reject stale ids, and do not mutate financial data',()=>{
 const {ctx,data,storage}=financeContext(),raw=JSON.stringify(data);
 assert.equal(ctx.toggleFavoriteTemplate('missing'),false);
 assert.equal(ctx.toggleFavoriteTemplate('a'),true);
 assert.deepEqual(plain(ctx.favoriteTemplateIds()),['a']);
 assert.equal(ctx.toggleFavoriteTemplate('b'),true);
 assert.equal(ctx.toggleFavoriteTemplate('a'),true);
 assert.deepEqual(plain(ctx.favoriteTemplateIds()),['b']);
 assert.equal(JSON.stringify(data),raw);
 data.transactionTemplates=[];
 assert.deepEqual(plain(ctx.favoriteTemplateIds()),[]);
 storage.set('vidaplus.favorite-templates.v1','invalid');
 assert.deepEqual(plain(ctx.favoriteTemplateIds()),[]);
 ctx.ISOLATED_V5_APP=true;
 assert.equal(ctx.toggleFavoriteTemplate('a'),false);
});
test('saved transaction filters validate ranges and stale references without altering financial data',()=>{
 const {ctx,data,storage}=financeContext(),original=JSON.stringify(data);
 ctx.isValidDateISO=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 ctx.state={txnSearch:'original'};
 const filter={name:'Banco',type:'expense',search:'energia',accountId:'bank',categoryId:'power',from:'2026-12-01',to:'2026-12-15',emptyDays:true};
 assert.equal(ctx.applyFavoriteFilter({...filter,accountId:'missing'}),false);
 assert.equal(ctx.state.txnSearch,'original');
 assert.equal(ctx.applyFavoriteFilter({...filter,from:'2026-12-31'}),false);
 assert.equal(ctx.applyFavoriteFilter({...filter,to:''}),false);
 assert.equal(ctx.persistFavoriteFilters([filter]),true);
 assert.deepEqual(plain(ctx.readFavoriteFilters()),[filter]);
 assert.equal(ctx.applyFavoriteFilter(ctx.readFavoriteFilters()[0]),true);
 assert.equal(ctx.state.txnAccount,'bank');assert.equal(ctx.state.txnCategory,'power');
 assert.equal(ctx.state.txnFrom,'2026-12-01');assert.equal(ctx.state.txnDayLimit,31);
 assert.equal(JSON.stringify(data),original);
 storage.set('vidaplus.favorite-txn-filters.v1','[null,{"name":"incomplete"}]');
 assert.deepEqual(plain(ctx.readFavoriteFilters()),[]);
 ctx.ISOLATED_V5_APP=true;assert.equal(ctx.applyFavoriteFilter(filter),false);
});

test('bulk V4 edit is atomic, limits scope to simple transactions and retains all other fields',()=>{
 const B=context.VidaBulkEditV4,d=db();
 d.accounts=[{id:'bank',type:'checking'},{id:'cash',type:'cash'},{id:'card',type:'credit'}];
 d.categories=[{id:'power',type:'expense'},{id:'other',type:'expense'},{id:'salary',type:'income'}];
 const t={id:'one',type:'expense',accountId:'bank',categoryId:'power',date:'2026-12-01',amount:12345,note:'Energy',createdAt:123,_sync:{rev:1}};
 d.transactions=[t,{...t,id:'two'},{...t,id:'linked',ruleId:'bill'},{...t,id:'card-purchase',accountId:'card'},{...t,id:'part',installment:{group:'g'}}];
 const before=JSON.stringify(d),snap=plain(d.transactions.slice(0,2));
 const cmds=B.plan(d,snap,{accountId:'cash',categoryId:'other',date:'2026-12-02'}),next=P.apply(d,cmds);
 assert.equal(cmds.length,2);assert.equal(JSON.stringify(d),before);
 for(let i=0;i<2;i++)assert.deepEqual(plain(next.transactions[i]),{...snap[i],accountId:'cash',categoryId:'other',date:'2026-12-02'});
 assert.deepEqual(plain(next.transactions.slice(2)),plain(d.transactions.slice(2)));
 for(const patch of [{accountId:'card'},{categoryId:'salary'},{date:'2026-02-30'},{amount:42},{accountId:'bank'}])assert.throws(()=>B.plan(d,snap,patch));
 for(const t of d.transactions.slice(2))assert.throws(()=>B.plan(d,[plain(t)],{date:'2026-12-02'}));
 assert.throws(()=>B.plan(d,[snap[0],snap[0]],{date:'2026-12-02'}));
 d.transactions[1].amount=999;assert.throws(()=>B.plan(d,snap,{date:'2026-12-02'}));
 d.transactions.push({...t});assert.equal(B.eligible(d,t),false);
});

test('P24.4 automatic transaction draft stays device-local, is disposable/recoverable and revalidates references',()=>{
 const {ctx,data,storage}=financeContext(),original=JSON.stringify(data);
 assert.equal(ctx.readTransactionDraft(),null);
 const fields={type:'expense',amount:'123,45',categoryId:'power',accountId:'bank',toAccountId:'',date:'2026-12-10',note:'Rascunho QA',parts:3,amountMode:'total'};
 assert.equal(ctx.saveTransactionDraft(fields,1000),true);
 assert.deepEqual(plain(ctx.readTransactionDraft()),{...fields,updatedAt:1000});
 assert.equal(JSON.stringify(data),original);
 assert.equal([...storage.keys()].includes('vidaplus.transaction-draft.v1'),true);
 assert.equal(storage.has('vidaplus.v2'),false);
 assert.deepEqual(plain(ctx.transactionDraftValues(ctx.readTransactionDraft())),fields);
 const withStamp={...fields,updatedAt:1000};
 assert.equal(ctx.transactionDraftValues({...withStamp,accountId:'missing',categoryId:'missing',date:'2026-02-30'}).accountId,'');
 assert.equal(ctx.transactionDraftValues({...withStamp,accountId:'missing',categoryId:'missing',date:'2026-02-30'}).categoryId,null);
 assert.equal(ctx.transactionDraftValues({...withStamp,accountId:'missing',categoryId:'missing',date:'2026-02-30'}).date,'');
 assert.equal(ctx.transactionDraftValues({...withStamp,categoryId:'salary'}).categoryId,null);
 assert.equal(ctx.transactionDraftValues({...withStamp,type:'transfer',categoryId:'power',accountId:'bank',toAccountId:'card',amount:'10',note:'',date:'2026-12-10',parts:1,amountMode:'unit'}).categoryId,null);
 assert.equal(ctx.transactionDraftValues({...withStamp,type:'transfer',accountId:'bank',toAccountId:'bank',amount:'10',note:'',date:'2026-12-10',parts:1,amountMode:'unit'}).toAccountId,'');
 assert.equal(ctx.saveTransactionDraft({...fields,amount:'x'.repeat(40)},2000),true);
 assert.equal(plain(ctx.readTransactionDraft()).amount,'x'.repeat(24));
 storage.set('vidaplus.transaction-draft.v1','{invalid');
 assert.equal(ctx.readTransactionDraft(),null);
 storage.set('vidaplus.transaction-draft.v1',JSON.stringify({type:'expense',amount:'1'}));
 assert.equal(ctx.readTransactionDraft(),null);
 assert.equal(ctx.saveTransactionDraft(fields,3000),true);
 assert.equal(ctx.clearTransactionDraft(),true);
 assert.equal(ctx.readTransactionDraft(),null);
 ctx.ISOLATED_V5_APP=true;
 assert.equal(ctx.saveTransactionDraft(fields,4000),false);
 assert.equal(ctx.readTransactionDraft(),null);
 assert.equal(ctx.clearTransactionDraft(),false);
 assert.equal(JSON.stringify(data),original);
});
