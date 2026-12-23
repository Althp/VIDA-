import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,LEGACY_COLLECTIONS,CARD_COLLECTIONS,canonical,prepareMigration,readSchema,validateV5,classifySnapshot,commitMigration,cardId,invoiceId,itemId,allocationId,openingId,inventory,previewLegacyChanges,prepareRollback} from '../www/js/schema-v5.mjs';
const fixture=()=>({
  version:4,settings:{name:'Fixture',onboarded:true,unknown:{nested:true}},
  ...Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,[]])),
  accounts:[{id:'bank',type:'checking',initial:500000,name:'Banco renomeado',_sync:{at:18,device:'a'}},{id:'c1',type:'credit',initial:-10000,name:'Mesmo emissor'},{id:'c2',type:'credit',initial:0,name:'Mesmo emissor'}],
  categories:[{id:'food',name:'Categoria renomeada',type:'expense'}],
  transactions:[
    {id:'purchase',type:'expense',accountId:'c1',categoryId:'food',date:'2026-12-18',amount:3334,installment:{group:'g',index:1,total:3},note:'Original',_sync:{at:42,device:'a'}},
    {id:'future1',type:'expense',accountId:'c1',categoryId:'food',date:'2027-01-18',amount:3333,installment:{group:'g',index:2,total:3}},
    {id:'future2',type:'expense',accountId:'c1',categoryId:'food',date:'2027-02-18',amount:3333,installment:{group:'g',index:3,total:3}},
    {id:'p1',type:'transfer',accountId:'bank',toAccountId:'c1',date:'2026-12-18',amount:30000},
    {id:'p2',type:'transfer',accountId:'bank',toAccountId:'c1',date:'2026-12-18',amount:30000}],
  events:[{id:'event',title:'Agenda'}],tasks:[{id:'task',title:'Tarefa'}],goals:[{id:'goal',target:123}],
  rules:[{id:'rule',accountId:'bank'}],transactionTemplates:[{id:'template',accountId:'bank'}],
  chat:[{id:'chat',text:'Mensagem'}],accountClosings:[{id:'closing',accountId:'bank',balance:500000}],bills:[{id:'bill',accountId:'bank',kind:'payable',amount:1000,dueDate:'2026-12-20',status:'pending'}],
  meta:{sync:{device:'a',clock:42,tombstones:{transactions:{removed:{at:41,device:'b'}},accounts:{gone:{at:2,device:'b'}}}},custom:'preserve'},futureExtension:{a:[2,1],b:true}
});
const raw=()=>JSON.stringify(fixture());
const prepare=(r=raw(),extra={})=>prepareMigration(r,{cryptoProvider:webcrypto,confirmedAccountIds:['c1','c2'],...extra});
function memory(initial=raw()) {
  const values=new Map([['vidaplus.homologacao.v5.migration-simulation.db',initial],['existingBackup','untouched']]);
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};
}
const confirm={allDevicesUpdated:true,v4SyncConfirmed:true,privateExportConfirmed:true};
const commit=(storage,opts={})=>commitMigration({storage,key:'vidaplus.homologacao.v5.migration-simulation.db',backupKey:'vidaplus.homologacao.v5.migration-simulation.backup',expectedRaw:raw(),confirm,exclusive:fn=>fn(),
  activationEnabled:true,cryptoProvider:webcrypto,confirmedAccountIds:['c1','c2'],...opts});
test('production remains schema 4; module not imported by HTML, worker or main',()=>{
  assert.equal(ACTIVE_SCHEMA,4);assert.equal(V5_ACTIVATION_ENABLED,false);
  for(const path of ['www/index.html','www/sw.js','www/js/main.js','www/js/core.js','www/js/sync.js']) assert.doesNotMatch(readFileSync(new URL('../'+path,import.meta.url),'utf8'),/schema-v5\.mjs/);
});
test('V4 read is exact and preview preserves all fields, stamps, deleted IDs and balances',async()=>{
  const r=raw(), b=readSchema(r), p=await prepare(r);
  assert.deepEqual(p.inventory,inventory(b)); assert.deepEqual(inventory(p.db),inventory(b));
  for(const k of LEGACY_COLLECTIONS) assert.deepEqual(p.db[k],b[k]);
  assert.deepEqual(p.db.settings,b.settings);assert.deepEqual(p.db.futureExtension,b.futureExtension);
  assert.deepEqual(p.db.meta.sync.tombstones.transactions,b.meta.sync.tombstones.transactions);
  assert.equal(p.db.meta.sync.clock,42); assert.equal(p.db.meta.custom,'preserve');
  assert.equal(p.db.cardProfiles.length,2);assert.notEqual(p.db.cardProfiles[0].id,p.db.cardProfiles[1].id);
  for(const k of CARD_COLLECTIONS.filter(k=>k!=='cardProfiles')) assert.deepEqual(p.db[k],[]);
  assert.deepEqual(p.candidates,['purchase','future1','future2','p1','p2']);
  assert.deepEqual(JSON.parse(r),b);
});
test('no automatic profile, no inferred limits or historical links',async()=>{
  const p=await prepare(raw(),{confirmedAccountIds:[]});
  assert.equal(p.db.cardProfiles.length,0);assert.equal(p.db.cardTerms.length,0);
});
test('idempotent V5 read and preparation, future and malformed schema rejected',async()=>{
  const p=await prepare(), s=JSON.stringify(p.db), q=await prepare(s);
  assert.equal(q.status,'already-v5');assert.equal(q.raw,s);assert.deepEqual(q.db,p.db);
  assert.throws(()=>readSchema('{"version":6}'));assert.throws(()=>readSchema('{bad'));
});
test('duplicate IDs, missing collections, collisions and invalid financial refs block migration',async()=>{
  for(const mutate of [d=>d.accounts.push(d.accounts[0]),d=>delete d.chat,d=>{d.cardProfiles=[]},d=>{d.transactions[0].accountId='missing'},d=>{d.transactions[0].amount=0.1},d=>{d.transactions[0].date='2026-02-31'}]) {
    const d=fixture();mutate(d);await assert.rejects(prepare(JSON.stringify(d)));
  }
});
test('activation default and missing owner prerequisites fail closed',async()=>{
  for(const opts of [{activationEnabled:undefined},{confirm:{...confirm,privateExportConfirmed:false}},{exclusive:null}]){
    const s=memory();await assert.rejects(commit(s,opts));assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),raw());assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.backup'),null);
  }
});
test('successful simulated commit preserves raw backup and unrelated backup; repeat is no-op',async()=>{
  const s=memory();const p=await commit(s);
  assert.equal(p.status,'committed');assert.equal(readSchema(s.getItem('vidaplus.homologacao.v5.migration-simulation.db')).version,5);
  assert.equal(JSON.parse(s.getItem('vidaplus.homologacao.v5.migration-simulation.backup')).raw,raw());assert.equal(s.getItem('existingBackup'),'untouched');
  const before=s.getItem('vidaplus.homologacao.v5.migration-simulation.db');const again=await commit(s,{expectedRaw:before});
  assert.equal(again.status,'already-v5');assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),before);
});
test('backup quota, missing readback, pre-existing different backup and failed write preserve original',async()=>{
  for(const mode of ['quota','readback','conflict','write']) {
    const s=memory(), original=s.setItem;
    if(mode==='conflict')s.setItem('vidaplus.homologacao.v5.migration-simulation.backup',JSON.stringify({raw:'previous'}));
    else s.setItem=(k,v)=>{if((mode==='quota'&&k==='vidaplus.homologacao.v5.migration-simulation.backup')||(mode==='write'&&k==='vidaplus.homologacao.v5.migration-simulation.db'))throw Error('quota');if(mode==='readback'&&k==='vidaplus.homologacao.v5.migration-simulation.backup')return;original(k,v)};
    await assert.rejects(commit(s));assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),raw());assert.equal(s.getItem('existingBackup'),'untouched');
    if(mode==='conflict')assert.equal(JSON.parse(s.getItem('vidaplus.homologacao.v5.migration-simulation.backup')).raw,'previous');
  }
});
test('concurrent edit during backup is never overwritten',async()=>{
  const s=memory(),original=s.setItem, newer=JSON.stringify({...fixture(),extra:'other tab'});
  s.setItem=(k,v)=>{original(k,v);if(k==='vidaplus.homologacao.v5.migration-simulation.backup')original('vidaplus.homologacao.v5.migration-simulation.db',newer)};
  await assert.rejects(commit(s),/Base alterada/);assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),newer);
});
test('readback failure after write restores prior bytes where possible',async()=>{
  const s=memory(),get=s.getItem,set=s.setItem;let fail=false;
  s.setItem=(k,v)=>{set(k,v);if(k==='vidaplus.homologacao.v5.migration-simulation.db'&&JSON.parse(v).version===5)fail=true};
  s.getItem=k=>{if(k==='vidaplus.homologacao.v5.migration-simulation.db'&&fail){fail=false;throw Error('read')};return get(k)};
  await assert.rejects(commit(s));assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),raw());
});
test('V4 snapshot from reconciled file only ignored when exact raw digest matches',async()=>{
  const p=await prepare(raw(),{reconciledSnapshots:[{fileId:'old',raw:raw()}]});
  assert.equal(await classifySnapshot(p.db,'old',raw(),webcrypto),'ignore-known-v4');
  assert.equal(await classifySnapshot(p.db,'unknown',raw(),webcrypto),'quarantine-v4');
  const changed=fixture();changed.transactions[0].amount++;
  assert.equal(await classifySnapshot(p.db,'old',JSON.stringify(changed),webcrypto),'quarantine-v4');
  changed.transactions.pop();assert.equal(await classifySnapshot(p.db,'old',JSON.stringify(changed),webcrypto),'quarantine-v4');
  assert.equal(await classifySnapshot(fixture(),'future',JSON.stringify(p.db),webcrypto),'block-future');
});
async function linked(){
  const {db}=await prepare();const c=cardId('c1'), f=invoiceId(c,'2026-12');
  db.cardTerms.push({id:'terms',cardId:c,effectiveCycle:'2026-12',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include'});
  db.cardInvoices.push({id:f,cardId:c,termId:'terms',competence:'2026-12',startDate:'2026-11-26',endDate:'2026-12-25',closeDate:'2026-12-25',dueDate:'2027-01-05',status:'open'});
  db.cardInvoiceItems.push({id:itemId('purchase'),invoiceId:f,transactionId:'purchase',competence:'2026-12',installmentGroup:'g',installmentIndex:1});
  db.cardPaymentAllocations.push({id:allocationId('p1',f),transferId:'p1',invoiceId:f,amount:30000},{id:allocationId('p2',f),transferId:'p2',invoiceId:f,amount:30000});
  return db;
}
test('valid separate same-value payments, no extra ledger records or financial changes',async()=>{
  const d=await linked();assert.equal(validateV5(d),true);assert.deepEqual(inventory(d),inventory(fixture()));
});
test('reject duplicate items, overspent allocation, wrong card, missing transfer and concurrent terms',async()=>{
  for(const change of [d=>d.cardInvoiceItems.push({...d.cardInvoiceItems[0]}),d=>d.cardPaymentAllocations[0].amount++,d=>{d.transactions.find(t=>t.id==='p1').toAccountId='c2'},d=>{d.transactions=d.transactions.filter(t=>t.id!=='p1')},d=>d.cardTerms.push({...d.cardTerms[0],id:'conflict'})]){
    const d=await linked();change(d);assert.throws(()=>validateV5(d));
  }
});
test('closed invoice snapshot detects edited purchase and opening assignment cannot exceed debt',async()=>{
  const d=await linked(), f=d.cardInvoices[0];f.status='closed';f.closedAt='2026-12-25T00:00:00Z';f.closedTotal=3334;
  assert.equal(validateV5(d),true);d.transactions[0].amount++;assert.throws(()=>validateV5(d),/Fotografia/);d.transactions[0].amount--;
  f.status='open';d.cardProfiles[0].baselineDate='2026-12-01';
  d.cardOpeningAssignments.push({id:openingId(f.cardId,f.id),cardId:f.cardId,invoiceId:f.id,amount:10001,baselineDate:'2026-12-01',confirmedInitial:-10000,status:'confirmed'});
  assert.throws(()=>validateV5(d),/excedido/);d.cardOpeningAssignments[0].amount=10000;assert.equal(validateV5(d),true);
});
test('card semantic conflicts and tombstones are quarantined rather than LWW',async()=>{
  const d=await linked();const r=JSON.parse(JSON.stringify(d));r.cardTerms[0].creditLimit++;
  assert.equal(await classifySnapshot(d,'new',JSON.stringify(r),webcrypto),'quarantine-v5');
  assert.equal(await classifySnapshot(d,'new',JSON.stringify(d),webcrypto),'review-v5-ledger');
  r.meta.sync.tombstones.cardTerms.terms={at:55,device:'b'};assert.throws(()=>validateV5(r));
});
test('canonical digest comparison retains unknown fields and array order',()=>{
  assert.equal(canonical({b:1,a:{c:2}}),canonical({a:{c:2},b:1}));
  assert.notEqual(canonical({a:[1,2]}),canonical({a:[2,1]}));
});

test('quarantine preview distinguishes updated records and explicit deletion candidates without applying',async()=>{
  const {db}=await prepare();const d=fixture();d.transactions[0].amount++;d.transactions.pop();d.meta.sync.tombstones.transactions.p2={at:50,device:'b'};
  const before=canonical(db), result=previewLegacyChanges(db,JSON.stringify(d));
  assert.ok(result.records.some(r=>r.id==='purchase'&&r.kind==='updated'));
  assert.ok(result.records.some(r=>r.id==='p2'&&r.kind==='deletion-candidate'));
  assert.equal(canonical(db),before);
  delete d.meta.sync.tombstones.transactions.p2;
  assert.ok(!previewLegacyChanges(db,JSON.stringify(d)).records.some(r=>r.id==='p2'));
});
test('rollback exports both versions, verifies source digest, and never downgrades data',async()=>{
  const s=memory();await commit(s);const v5=s.getItem('vidaplus.homologacao.v5.migration-simulation.db'), backup=s.getItem('vidaplus.homologacao.v5.migration-simulation.backup');
  const result=await prepareRollback(v5,backup,webcrypto);
  assert.equal(result.v5Export,v5);assert.equal(result.v4Backup,raw());assert.equal(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),v5);
  const altered=JSON.parse(backup);altered.raw=JSON.stringify({...fixture(),modified:true});
  await assert.rejects(prepareRollback(v5,JSON.stringify(altered),webcrypto));
});

test('migration audit proves populated legacy collections and rejects divergent V4 replicas without activation',async()=>{
 const {auditMigration}=await import('../www/js/schema-v5.mjs');
 const original=fixture(),sameReplica=fixture(),different=fixture();
 sameReplica.meta.sync.device='other';sameReplica.meta.sync.clock=420;
 different.transactions[0].amount+=1;
 const report=await auditMigration(raw(),{replicas:[{fileId:'equivalent',raw:JSON.stringify(sameReplica)},{fileId:'different',raw:JSON.stringify(different)}],cryptoProvider:webcrypto});
 assert.equal(report.activationEnabled,false);assert.equal(report.readyForReconciliation,false);
 assert.deepEqual(report.inventory,inventory(original));assert.ok(LEGACY_COLLECTIONS.every(k=>report.inventory.counts[k]>0));
 assert.deepEqual(report.devices.map(d=>d.compatible),[true,false]);
 await assert.rejects(prepare(raw(),{reconciledSnapshots:[{fileId:'different',raw:JSON.stringify(different)}]}),/divergente/);
 const p=await prepare(raw(),{reconciledSnapshots:[{fileId:'equivalent',raw:JSON.stringify(sameReplica)}]});
 assert.equal(p.db.meta.schemaMigration.reconciledSnapshots.length,1);
});
test('migration blocks live record with matching deletion marker rather than repairing silently',async()=>{
 const d=fixture();d.meta.sync.tombstones.transactions.purchase={at:100,device:'b'};
 await assert.rejects(prepare(JSON.stringify(d)),/Registro e exclusão simultâneos/);
});
test('migration audit never authorizes future/V5 replica or duplicate device evidence',async()=>{
 const {auditMigration}=await import('../www/js/schema-v5.mjs');const p=await prepare();
 assert.equal((await auditMigration(raw(),{replicas:[{fileId:'v5',raw:JSON.stringify(p.db)}],cryptoProvider:webcrypto})).readyForReconciliation,false);
 await assert.rejects(auditMigration(raw(),{replicas:[{fileId:'same',raw:raw()},{fileId:'same',raw:raw()}],cryptoProvider:webcrypto}),/duplicado/);
});

test('no replicas cannot certify reconciliation and never authorize production',async()=>{
 const {auditMigration}=await import('../www/js/schema-v5.mjs');
 const none=await auditMigration(raw(),{cryptoProvider:webcrypto});
 assert.equal(none.replicasChecked,0);assert.equal(none.readyForReconciliation,false);assert.equal(none.releaseReady,false);assert.equal(none.activationEnabled,false);
 const one=await auditMigration(raw(),{replicas:[{fileId:'replica-a',raw:raw()}],cryptoProvider:webcrypto});
 assert.equal(one.readyForReconciliation,true);assert.equal(one.releaseReady,false);
});
test('independent integer audit conserves aggregate balances and monthly flows, transfers do not create income',async()=>{
 const {auditFinancialSnapshot}=await import('../www/js/schema-v5.mjs'),d=fixture(),audit=auditFinancialSnapshot(d);
 assert.equal(audit.initial,490000);assert.equal(audit.income,0);assert.equal(audit.expense,10000);assert.equal(audit.transfer,60000);assert.equal(audit.balance,480000);assert.equal(audit.conserved,true);
 assert.deepEqual(audit.months.map(m=>[m.month,m.net]),[['2026-12',-3334],['2027-01',-3333],['2027-02',-3333]]);
 d.transactions[0].categoryId=null;assert.equal(auditFinancialSnapshot(d).categoryReview,1);
});
test('migration blocks nonpositive amounts and aggregate overflow even when individual ledger rows are integers',async()=>{
 for(const amount of [0,-1]){const d=fixture();d.transactions[0].amount=amount;await assert.rejects(prepare(JSON.stringify(d)),/Lançamento legado/);}
 const d=fixture();d.accounts[0].initial=Number.MAX_SAFE_INTEGER;await assert.rejects(prepare(JSON.stringify(d)),/faixa segura/);
});
test('migration simulation cannot write production even with explicit activation override and all confirmations',async()=>{
 const s=memory();s.setItem('vidaplus.v2',raw());s.setItem('vidaplus.autobackup','prior');
 await assert.rejects(commit(s,{key:'vidaplus.v2',backupKey:'vidaplus.autobackup'}),/fora da simulação/);
 assert.equal(s.getItem('vidaplus.v2'),raw());assert.equal(s.getItem('vidaplus.autobackup'),'prior');
});
test('rollback rejects altered inventory metadata despite valid source bytes and hash',async()=>{
 const s=memory();await commit(s);
 const backup=JSON.parse(s.getItem('vidaplus.homologacao.v5.migration-simulation.backup'));backup.inventory.counts.transactions++;
 await assert.rejects(prepareRollback(s.getItem('vidaplus.homologacao.v5.migration-simulation.db'),JSON.stringify(backup),webcrypto),/Inventário/);
});
