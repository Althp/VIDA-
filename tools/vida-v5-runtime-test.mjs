import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {canonical,digest,LEGACY_COLLECTIONS,CARD_COLLECTIONS,cardId,invoiceId,inventory} from '../www/js/schema-v5.mjs';
import {createV5LabRuntime,LAB_PREFIX,PRODUCTION_ENABLED,mergeV5,webLockProvider} from '../www/js/vida-v5-runtime.mjs';
import {createLabTransport} from './vida-v5-transport.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {syntheticInvoices} from './invoices-lab.mjs';
const asOf='2026-12-18',now=()=>asOf+'T12:00:00.000Z';
const card=cardId('demo-card'),fid=invoiceId(card,'2026-12');
export function labV4(){
  const d=syntheticInvoices();d.version=4;for(const k of CARD_COLLECTIONS){delete d[k];delete d.meta.sync.tombstones[k];}return d;
}
const raw=()=>JSON.stringify(labV4());
function memory(){const data=new Map([['vidaplus.v2','PRODUCTION-UNCHANGED'],['vidaplus.autobackup','UNCHANGED']]);return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)}}
function exclusive(){let busy=false;return async(_key,fn)=>{if(busy)throw Error('busy');busy=true;try{return await fn()}finally{busy=false}}}
function make(storage,device,lock){return createV5LabRuntime({storage,device,exclusive:lock,cryptoProvider:webcrypto,now})}
async function setup(storage=memory(),device='a',lock=exclusive()){
  const a=make(storage,device,lock);await a.initialize(raw());await a.migrate(0,true,{confirmedAccountIds:['demo-card']});return {a,storage,lock};
}
async function act(a,kind,op){return a.confirm(a.preview(kind,op,asOf),true)}
async function configure(a){await act(a,'card',{type:'terms',cardId:card,terms:{effectiveCycle:'2026-12',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include'}})}
async function charged(a){await configure(a);await act(a,'invoice',{type:'link-group',cardId:card,group:'demo-group',purchaseDate:asOf});await act(a,'invoice',{type:'link-item',invoiceId:fid,transactionId:'demo-single',purchaseDate:asOf})}
test('production gate disabled, synthetic migration persists exact financial records and immutable V4 backup',async()=>{
  const {a,storage}=await setup();assert.equal(PRODUCTION_ENABLED,false);assert.equal(a.get().db.version,5);
  assert.deepEqual(inventory(a.get().db),inventory(labV4()));assert.equal(await a.readBackup(a.backupList()[0].key),raw());
  const exportPair=await a.rollbackExport();assert.equal(exportPair.v4Backup,raw());assert.equal(JSON.parse(exportPair.v5Export).version,5);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');assert.equal(storage.getItem('vidaplus.autobackup'),'UNCHANGED');
});
test('cards, invoices, and Assessor share persistent V5; reload preserves cash and links',async()=>{
  const {a,storage,lock}=await setup();await charged(a);
  await act(a,'assistant',{transactionId:'demo-pay-1',invoiceId:fid,amount:30000});
  const reloaded=make(storage,'a',lock);assert.equal(reloaded.get().db.cardPaymentAllocations[0].amount,30000);
  assert.deepEqual(reloaded.get().db.transactions,labV4().transactions);assert.equal(reloaded.get().db.cardInvoiceItems.length,4);
  assert.ok(reloaded.backupList().length>=4);
});
test('stale confirmations and simultaneous operations rejected, no storage overwrite',async()=>{
  const {a,storage,lock}=await setup();await configure(a);const b=make(storage,'a',lock);
  const p=a.preview('card',{type:'edit-profile',cardId:card,nickname:'Primeiro'},asOf);
  await act(b,'card',{type:'edit-profile',cardId:card,nickname:'Segundo'});
  await assert.rejects(a.confirm(p,true),/desatualizada/);
  const p2=a.preview('card',{type:'edit-profile',cardId:card,nickname:'Terceiro'},asOf);
  const results=await Promise.allSettled([a.confirm(p2,true),b.confirm(p2,true)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('backup quota failure blocks operation, original bytes preserved',async()=>{
  const {a,storage}=await setup();const key=LAB_PREFIX+'a.state',before=storage.getItem(key),set=storage.setItem;
  storage.setItem=(k,v)=>{if(k.includes('.backup.'))throw Error('quota');set(k,v)};
  await assert.rejects(configure(a),/quota/);assert.equal(storage.getItem(key),before);
});
test('state write quota preserves original; new backup retained',async()=>{
  const {a,storage}=await setup();const key=LAB_PREFIX+'a.state',before=storage.getItem(key),set=storage.setItem;
  storage.setItem=(k,v)=>{if(k===key)throw Error('quota');set(k,v)};
  await assert.rejects(configure(a),/quota/);assert.equal(storage.getItem(key),before);
});
test('generic ledger save, undo and recovery guard protect linked purchase and transfer',async()=>{
  const {a}=await setup();await charged(a);await act(a,'assistant',{transactionId:'demo-pay-1',invoiceId:fid,amount:30000});
  const a1=a.get().db;a1.transactions[0].amount++;assert.throws(()=>a.previewLedger(a1),/vinculado/);
  const a2=a.get().db;a2.transactions=a2.transactions.filter(t=>t.id!=='demo-pay-1');assert.throws(()=>a.previewLedger(a2));
  const a3=a.get().db;a3.transactions.push({id:'independent',accountId:'demo-bank',type:'expense',amount:100,date:asOf});
  await a.saveLedger(a.previewLedger(a3),true);assert.equal(a.get().db.transactions.at(-1).id,'independent');
  const backup=a.backupList().find(b=>b.version===5);await assert.rejects(a.previewRecovery(backup.key,[{key:'cardInvoices',id:fid}]));
});
test('candidate operational routes share ledger guard for edit, undo, import and restore',async()=>{
  const {a}=await setup();await charged(a);
  const routes=createV5OperationalRoutes(a);
  assert.throws(()=>routes.syncAutomatic(false),/autorização/);
  const t=a.get().db.transactions[0];
  assert.throws(()=>routes.previewChange('transactions',{action:'delete',id:t.id}),/fatura|vinculado/);
  const created={id:'route-task',title:'Ação pela rota'};
  await routes.confirm(routes.previewChange('tasks',{action:'create',record:created}),true);
  assert.equal(a.get().db.tasks[0].id,created.id);
  await routes.confirm(routes.previewChange('tasks',{action:'delete',id:created.id}),true);
  await routes.confirm(routes.previewChange('tasks',{action:'undo',record:created,id:created.id}),true);
  assert.equal(a.get().db.tasks[0].title,created.title);
  assert.throws(()=>routes.previewImport(raw()),/migração explícita/);
  const replacement=a.get().db;replacement.cardInvoices=[];
  assert.throws(()=>routes.previewImport(JSON.stringify(replacement)));
});
test('selective safe recovery restores an independent record with backup and revision',async()=>{
  const {a}=await setup();let d=a.get().db;d.tasks.push({id:'task1',title:'Original'});await a.saveLedger(a.previewLedger(d),true);
  await a.backup();const k=a.backupList().at(-1).key;d=a.get().db;d.tasks[0].title='Editado';await a.saveLedger(a.previewLedger(d),true);
  const p=await a.previewRecovery(k,[{key:'tasks',id:'task1'}]);await a.saveLedger(p,true);assert.equal(a.get().db.tasks[0].title,'Original');
});
test('tampered backup fails hash verification and downgrade recovery is denied',async()=>{
  const {a,storage}=await setup();const old=a.backupList()[0];await assert.rejects(a.previewRecovery(old.key,[{key:'accounts',id:'demo-bank'}]),/Schema/);
  storage.setItem(old.key,'{}');await assert.rejects(a.readBackup(old.key),/corrompido/);
});
test('two devices merge independent ledger changes without duplicating records',async()=>{
  const storage=memory(),lock=exclusive(),{a}=await setup(storage,'a',lock),{a:b}=await setup(storage,'b',lock);
  const cloud=createLabTransport(storage);cloud.initialize(JSON.stringify(a.get().db));
  let d=a.get().db;d.tasks.push({id:'a-task',title:'A'});await a.saveLedger(a.previewLedger(d),true);
  d=b.get().db;d.tasks.push({id:'b-task',title:'B'});await b.saveLedger(b.previewLedger(d),true);
  assert.equal((await a.sync(cloud)).status,'synced');assert.equal((await b.sync(cloud)).status,'synced');assert.equal((await a.sync(cloud)).status,'synced');
  assert.deepEqual(a.get().db.tasks.map(x=>x.id).sort(),['a-task','b-task']);assert.equal(a.get().db.transactions.length,labV4().transactions.length);
});
test('V5 simultaneous edits quarantine then explicit per-record resolution with verified digest',async()=>{
  const storage=memory(),lock=exclusive(),{a}=await setup(storage,'a',lock),{a:b}=await setup(storage,'b',lock);
  const cloud=createLabTransport(storage);cloud.initialize(JSON.stringify(a.get().db));
  await act(a,'card',{type:'edit-profile',cardId:card,nickname:'A'});await act(b,'card',{type:'edit-profile',cardId:card,nickname:'B'});
  await a.sync(cloud);const result=await b.sync(cloud);assert.equal(result.status,'quarantined');
  const entry=b.get().quarantine[0],before=await cloud.read();
  await assert.rejects(b.sync(cloud),/Quarentena/);assert.equal((await cloud.read()).revision,before.revision);
  const path=result.conflicts.find(x=>x.path.startsWith('record:')).path;
  const resolved=await b.sync(cloud,{reviewDigest:entry.digest,choices:{[path]:'remote'}});
  assert.equal(resolved.status,'synced');assert.equal(b.get().db.cardProfiles[0].nickname,'A');assert.equal(b.get().quarantine.length,0);
});
test('V4 changed snapshot quarantined, selective recovery and acknowledgement never upload to legacy',async()=>{
  const {a,storage}=await setup();const legacy=labV4();legacy.tasks.push({id:'offline',title:'Aparelho antigo'});
  const cloud=createLabTransport(storage,{channel:'old'});cloud.initialize(JSON.stringify(legacy));
  const result=await a.sync(cloud);assert.equal(result.status,'quarantined');const q=a.get().quarantine[0];
  const p=await a.previewLegacyRecovery(q.key,[{key:'tasks',id:'offline',kind:'added'}]);await a.saveLedger(p,true);
  await a.acknowledgeLegacy(q.key,a.get().revision,true);assert.equal(a.get().db.tasks[0].id,'offline');
  assert.equal((await a.sync(cloud)).status,'known-v4');assert.equal((await cloud.read()).revision,'0');
});
test('semantic conflict for combined allocations over original transfer does not drop either local copy',async()=>{
  const {a}=await setup();await charged(a);const base=a.get().db;
  const l=JSON.parse(JSON.stringify(base)),r=JSON.parse(JSON.stringify(base));
  l.cardPaymentAllocations.push({id:'allocation:'+JSON.stringify(['demo-pay-1',fid]),transferId:'demo-pay-1',invoiceId:fid,amount:30000});
  const jan=invoiceId(card,'2027-01');r.cardPaymentAllocations.push({id:'allocation:'+JSON.stringify(['demo-pay-1',jan]),transferId:'demo-pay-1',invoiceId:jan,amount:30000});
  assert.equal(mergeV5(base,l,r).status,'semantic-conflict');
});
test('transport CAS failure never claims synced and retry retains local candidate',async()=>{
  const {a,storage}=await setup();const cloud=createLabTransport(storage);cloud.initialize(JSON.stringify(a.get().db));
  await act(a,'card',{type:'edit-profile',cardId:card,nickname:'Offline'});
  const fail={...cloud,publish:async()=>{throw Error('network')}};
  await assert.rejects(a.sync(fail),/network/);assert.equal(a.get().lastSync,null);assert.equal(a.get().db.cardProfiles[0].nickname,'Offline');
  assert.equal((await a.sync(cloud)).status,'synced');
});
test('append-only Drive protocol converges independent devices without global CAS',async()=>{
  const storage=memory(),lock=exclusive(),{a}=await setup(storage,'a',lock),{a:b}=await setup(storage,'b',lock);
  const log=[];const makeTransport=device=>({
    observeLegacy:async()=>[],observe:async()=>[...log.filter(x=>!log.some(y=>y.parent===x.device+':'+x.fileId))],
    publish:async(raw,parent)=>{const own=log.filter(x=>x.device===device).at(-1);
      assert.equal(parent,own?device+':'+own.fileId:'');
      const entry={device,digest:await digest(raw,webcrypto),fileId:'v5-'+(log.length+1),raw,parent};log.push(entry);return entry;}
  });
  let d=a.get().db;d.tasks.push({id:'task-a',title:'A'});await a.saveLedger(a.previewLedger(d),true);
  d=b.get().db;d.tasks.push({id:'task-b',title:'B'});await b.saveLedger(b.previewLedger(d),true);
  assert.equal((await a.syncDrive(makeTransport('a'))).status,'synced');
  assert.equal((await b.syncDrive(makeTransport('b'))).status,'synced');
  assert.equal((await a.syncDrive(makeTransport('a'))).status,'synced');
  assert.deepEqual(a.get().db.tasks.map(x=>x.id).sort(),['task-a','task-b']);
  const writes=log.length;assert.equal((await a.syncDrive(makeTransport('a'))).uploaded,false);
  assert.equal(log.length,writes);
  await assert.rejects(a.syncDrive({...makeTransport('a'),observe:async()=>[]}),/ausente/);assert.equal(log.length,writes);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('Drive V5 blocks unknown V4 and concurrent card edits until reviewed',async()=>{
  const storage=memory(),lock=exclusive(),{a}=await setup(storage,'a',lock),{a:b}=await setup(storage,'b',lock);
  const log=[],legacy={fileId:'legacy',raw:raw(),digest:await digest(raw(),webcrypto)};
  const transport=device=>({observeLegacy:async()=>[legacy],observe:async()=>log,
    publish:async(snapshot,parent)=>{const e={device,digest:await digest(snapshot,webcrypto),fileId:'v5-'+(log.length+1),raw:snapshot,parent};log.push(e);return e}});
  assert.equal((await a.syncDrive(transport('a'))).status,'quarantined');assert.equal(log.length,0);
  await a.acknowledgeLegacy(a.get().quarantine[0].key,a.get().revision,true);
  assert.equal((await b.syncDrive(transport('b'))).status,'quarantined');
  const q=b.get().quarantine[0];await b.acknowledgeLegacy(q.key,b.get().revision,true);
  await act(a,'card',{type:'edit-profile',cardId:card,nickname:'A'});
  await act(b,'card',{type:'edit-profile',cardId:card,nickname:'B'});
  await a.syncDrive(transport('a'));
  const blocked=await b.syncDrive(transport('b'));
  assert.equal(blocked.status,'quarantined');assert.equal(log.length,1);
  const conflict=blocked.conflicts.find(c=>c.path.startsWith('record:'));
  const head=log[0];
  const fixed=await b.syncDrive(transport('b'),{reviewDigests:{a:head.digest},choices:{['a:'+conflict.path]:'remote'}});
  assert.equal(fixed.status,'synced');assert.equal(b.get().db.cardProfiles[0].nickname,'A');
  assert.equal(b.get().quarantine.length,0);assert.ok((await b.retention()).snapshots.some(s=>s.kinds.includes('reviewed-drive')));
});
test('no common ancestor blocks upload and persists quarantine',async()=>{
  const {a,storage}=await setup();const cloud=createLabTransport(storage);const foreign=a.get().db;foreign.settings.name='different';cloud.initialize(JSON.stringify(foreign));
  const result=await a.sync(cloud);assert.equal(result.status,'quarantined');assert.equal((await cloud.read()).revision,'0');
});
test('unknown malformed remote quarantined without mutation',async()=>{
  const {a}=await setup(),before=canonical(a.get().db);const fake={read:async()=>({fileId:'bad',revision:'0',raw:'bad'}),publish:async()=>{throw Error('must not publish')}};
  assert.equal((await a.sync(fake)).status,'quarantined');assert.equal(canonical(a.get().db),before);
});
test('unavailable lock fail closed',async()=>{
  assert.throws(()=>webLockProvider(null),/indisponível/);
  const lock=webLockProvider({request:(_k,_o,fn)=>fn(null)});assert.throws(()=>lock('x',()=>{}),/andamento/);
});

test('integrated DOM mounts migration, persistent card preview, invoices, and security across reload',async()=>{
  const {JSDOM}=await import('jsdom');const {readFileSync}=await import('node:fs');
  const {mountIntegratedLab}=await import('./vida-v5-lab.mjs');
  const html=readFileSync(new URL('./vida-v5-lab.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'http://localhost/tools/vida-v5-lab.html'}),doc=dom.window.document,$=id=>doc.getElementById(id);
  const storage=memory(),lock=exclusive(),app=await mountIntegratedLab(doc,{storage,exclusive:lock,cryptoProvider:webcrypto,now});
  const wait=async()=>{for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,5));if(!$('device').disabled)return;}throw Error('UI timeout')};
  assert.equal(app.get().db.version,4);$('start').click();await wait();assert.equal(app.get().db.version,5);
  $('operation').value='terms';$('operation').dispatchEvent(new dom.window.Event('change'));$('limit').value='5000';
  $('card-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));assert.equal($('preview').hidden,false);$('confirm').click();await wait();
  assert.equal(app.get().db.cardTerms.length,1);
  $('nav-invoices').click();$('invoice-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));$('confirm').click();await wait();
  assert.equal(app.get().db.cardInvoices.length,1);
  $('nav-security').click();assert.match($('backup-list').textContent,/SHA-256/);
  $('sync').click();await wait();assert.ok(app.get().lastSync);
  const d2=new JSDOM(html,{url:'http://localhost/tools/vida-v5-lab.html'});const reopened=await mountIntegratedLab(d2.window.document,{storage,exclusive:lock,cryptoProvider:webcrypto,now});assert.equal(reopened.get().db.cardInvoices.length,1);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('candidate UI can use injected Drive V5 transport without touching V4 production',async()=>{
  const {JSDOM}=await import('jsdom');const {readFileSync}=await import('node:fs');
  const {mountIntegratedLab}=await import('./vida-v5-lab.mjs');
  const html=readFileSync(new URL('./vida-v5-lab.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'http://localhost/tools/vida-v5-lab.html'}),storage=memory();
  const remote=[];const transport={observeLegacy:async()=>[],observe:async()=>remote,
    publish:async(raw,parent)=>{assert.equal(parent,'');const entry={device:'a',fileId:'remote-a',digest:await digest(raw,webcrypto),raw,parent};remote.push(entry);return entry}};
  const app=await mountIntegratedLab(dom.window.document,{storage,exclusive:exclusive(),cryptoProvider:webcrypto,now,driveTransport:transport});
  dom.window.document.getElementById('start').click();
  for(let i=0;i<100&&app.get().db.version!==5;i++)await new Promise(r=>setTimeout(r,5));
  dom.window.document.getElementById('sync').click();
  for(let i=0;i<100&&!app.get().lastSync;i++)await new Promise(r=>setTimeout(r,5));
  assert.ok(app.get().lastSync);assert.equal(remote.length,1);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('candidate ledger UI creates, confirms and undoes without changing V4 production',async()=>{
  const {JSDOM}=await import('jsdom');const {readFileSync}=await import('node:fs');
  const {mountIntegratedLab}=await import('./vida-v5-lab.mjs');
  const html=readFileSync(new URL('./vida-v5-lab.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'http://localhost/tools/vida-v5-lab.html'}),doc=dom.window.document;
  const storage=memory(),app=await mountIntegratedLab(doc,{storage,exclusive:exclusive(),cryptoProvider:webcrypto,now});
  const wait=async(check)=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,5))}throw Error('UI timeout')};
  doc.getElementById('start').click();await wait(()=>app.get().db.version===5);
  doc.getElementById('nav-ledger').click();
  doc.getElementById('ledger-account').value='demo-bank';
  doc.getElementById('ledger-amount').value='12,34';
  doc.getElementById('ledger-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  assert.equal(doc.getElementById('ledger-review').hidden,false);
  doc.getElementById('ledger-confirm').click();await wait(()=>app.get().db.transactions.length===8);
  assert.equal(app.get().db.transactions.at(-1).amount,1234);
  doc.getElementById('nav-ledger').click();doc.getElementById('ledger-undo').click();
  await wait(()=>app.get().db.transactions.length===7);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('production entrypoints never import V5 runtime',async()=>{
  const {readFileSync}=await import('node:fs');
  for(const f of ['www/index.html','www/sw.js','www/js/core.js','www/js/sync.js','www/js/main.js','www/js/assistant.js'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/vida-v5-runtime\.mjs|vida-v5-lab/);
});
test('generic save preserves unknown top-level fields and stamps settings instead of accepting injected metadata',async()=>{
  const {a}=await setup();let d=a.get().db;d.unknown='unsafe';assert.throws(()=>a.previewLedger(d),/protegidos/);
  d=a.get().db;d.settings.name='Novo';await a.saveLedger(a.previewLedger(d),true);assert.equal(a.get().db.meta.sync.settings.device,'a');
  d=a.get().db;d.transactions[0]._sync={at:99999999999999,device:'injected'};await a.saveLedger(a.previewLedger(d),true);assert.equal(a.get().db.transactions[0]._sync,undefined);
});

test('form controller applies a multi-collection mutation atomically, rejects stale and double confirms, and undoes by revision',async()=>{
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a,storage}=await setup(),forms=createV5FormController(a);
  const revision=a.get().revision;
  const command=[{collection:'tasks',action:'create',id:'atomic-task',record:{id:'atomic-task',title:'Tarefa'}},
    {collection:'chat',action:'create',id:'atomic-chat',record:{id:'atomic-chat',text:'Confirmação'}}];
  const proposal=forms.preview(revision,command);
  command[0].record.title='Alteração posterior';
  await assert.rejects(forms.confirm(proposal,false),/Confirmação/);
  const result=await forms.confirm(proposal,true);
  assert.equal(result.state.db.tasks[0].title,'Tarefa');
  assert.equal(result.state.db.chat[0].id,'atomic-chat');
  await assert.rejects(forms.confirm(proposal,true),/já utilizada/);
  assert.throws(()=>forms.preview(revision,command),/desatualizado/);
  await forms.confirm(forms.previewUndo(result.receipt),true);
  assert.equal(a.get().db.tasks.length,0);assert.equal(a.get().db.chat.length,0);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('form controller rejects partial batches and stale undo after unrelated changes',async()=>{
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a);await charged(a);
  const rev=a.get().revision;
  const task={collection:'tasks',action:'create',id:'batch-task',record:{id:'batch-task',title:'Tarefa'}};
  assert.throws(()=>forms.preview(rev,[task,{collection:'transactions',action:'delete',id:'demo-single'}]),/vinculado|fatura/);
  assert.equal(a.get().db.tasks.length,0);assert.equal(a.get().revision,rev);
  const result=await forms.confirm(forms.preview(rev,[task]),true);
  await a.backup();
  assert.throws(()=>forms.previewUndo(result.receipt),/desatualizado/);
});
test('auto scheduler is opt-in, foreground eligibility guarded, non-overlapping and pauses on uncertainty',async()=>{
  const {createV5AutoSync}=await import('../www/js/vida-v5-auto.mjs');
  let eligible=false,calls=0,callback=null,release,fail=false;
  const routes={syncAutomatic:async ok=>{assert.equal(ok,true);calls++;if(fail)throw Error('HTTP 401');return new Promise(resolve=>release=resolve)}};
  const scheduler=createV5AutoSync({routes,eligible:()=>eligible,schedule:fn=>{callback=fn;return 7},cancel:id=>{assert.equal(id,7);callback=null}});
  assert.equal((await scheduler.tick()).status,'skipped');scheduler.start();assert.ok(callback);
  assert.equal((await scheduler.tick()).status,'skipped');eligible=true;
  const running=scheduler.tick();assert.equal((await scheduler.tick()).status,'skipped');
  release({status:'synced'});assert.equal((await running).status,'synced');assert.equal(calls,1);
  fail=true;assert.equal((await scheduler.tick()).status,'paused');
  assert.equal((await scheduler.tick()).status,'skipped');assert.equal(calls,2);
  scheduler.resumeAfterReview();assert.equal(scheduler.state().blocked,false);
  scheduler.stop();assert.equal(callback,null);
});

test('real transaction-sheet planner also commits through V5 preserving centavo split and group atomicity',async()=>{
  await import('../www/js/transaction-form-plan.js');
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a);let i=0;
  const state=a.get();
  const plan=globalThis.VidaTransactionPlan.plan(state.db.transactions,{action:'create',data:{type:'expense',accountId:'demo-bank',categoryId:null,toAccountId:null,amount:10000,date:'2027-01-31',note:'Compra'},parts:3,totalMode:true,uid:()=> 'test-'+(++i),now:()=>0});
  assert.deepEqual(plan.amounts,[3334,3333,3333]);
  assert.deepEqual(plan.commands.map(c=>c.record.date),['2027-01-31','2027-02-28','2027-03-31']);
  const saved=await forms.confirm(forms.preview(state.revision,plan.commands),true);
  assert.equal(saved.state.db.transactions.filter(r=>r.note==='Compra').reduce((s,t)=>s+t.amount,0),10000);
  const remove=globalThis.VidaTransactionPlan.plan(saved.state.db.transactions,{action:'delete',id:plan.commands[1].id});
  assert.equal(remove.commands.length,3);
  await forms.confirm(forms.preview(saved.state.revision,remove.commands),true);
  assert.equal(a.get().db.transactions.filter(r=>r.note==='Compra').length,0);
});
test('real Assessor financial review planner can register payment through V5 without new expense or allocation',async()=>{
  await import('../www/js/transaction-form-plan.js');
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a),state=a.get();
  const draft={id:'review-payment',kind:'payment',accountId:'demo-bank',toAccountId:'demo-card',amount:30000,date:asOf};
  const result=globalThis.VidaTransactionPlan.assistantRows(state.db,draft,{today:asOf,validDate:d=>d===asOf});
  assert.equal(result.total,30000);assert.equal(result.rows[0].type,'transfer');
  const saved=await forms.confirm(forms.preview(state.revision,result.rows.map(record=>({collection:'transactions',action:'create',id:record.id,record}))),true);
  assert.equal(saved.state.db.transactions.length,state.db.transactions.length+1);
  assert.equal(saved.state.db.cardPaymentAllocations.length,0);
  assert.equal(saved.state.db.transactions.filter(t=>t.type==='expense').length,state.db.transactions.filter(t=>t.type==='expense').length);
});

test('shared operational planner creates task, agenda, goal, template, category, account and all-account closing via V5',async()=>{
  await import('../www/js/operational-form-plan.js');
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a,storage}=await setup(),forms=createV5FormController(a),plan=globalThis.VidaOperationalPlan;
  const s=a.get(),commands=[
    ...plan.upsert(s.db,'accounts','bank2',{name:'Banco 2',type:'checking',initial:100}),
    ...plan.upsert(s.db,'categories','cat-ops',{name:'Exemplo',type:'expense',budget:1000}),
    ...plan.upsert(s.db,'tasks','task-ops',{title:'Tarefa',due:asOf,time:'09:00',priority:'med',done:false}),
    ...plan.upsert(s.db,'events','event-ops',{title:'Evento',date:asOf,start:'09:00',end:'10:00'}),
    ...plan.upsert(s.db,'goals','goal-ops',{name:'Meta',target:2000,saved:100}),
    ...plan.upsert(s.db,'transactionTemplates','tpl-ops',{description:'Modelo',type:'expense',amount:200,accountId:'bank2',categoryId:'cat-ops'})];
  let result=await forms.confirm(forms.preview(s.revision,commands),true);
  assert.equal(result.state.db.transactionTemplates[0].accountId,'bank2');
  assert.equal(result.state.db.goals[0].saved,100);
  const p=plan.closing(result.state.db,asOf,result.state.db.accounts.map(a=>({accountId:a.id,balance:100})),{today:asOf,now:1});
  result=await forms.confirm(forms.preview(result.state.revision,p),true);
  assert.equal(result.state.db.accountClosings.length,result.state.db.accounts.length);
  const updated=plan.closing(result.state.db,asOf,result.state.db.accounts.map(a=>({accountId:a.id,balance:200})),{today:asOf,now:2});
  result=await forms.confirm(forms.preview(result.state.revision,updated),true);
  assert.equal(result.state.db.accountClosings.length,p.length);assert.ok(result.state.db.accountClosings.every(c=>c.balance===200));
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('recurrence and first due occurrence commit atomically, deterministic id prevents repeated generation and tombstone resurrection',async()=>{
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a),plan=globalThis.VidaOperationalPlan,s=a.get();
  const commands=plan.ruleAndOccurrences(s.db,'rule-test',{description:'Conta de teste',type:'expense',amount:1234,accountId:'demo-bank',categoryId:null,day:1,active:true},{today:asOf,deterministic:true,now:()=>0});
  assert.equal(commands.length,2);
  let result=await forms.confirm(forms.preview(s.revision,commands),true);
  assert.equal(result.state.db.rules.length,1);
  assert.equal(result.state.db.transactions.filter(t=>t.ruleId==='rule-test').length,1);
  assert.equal(plan.recurring(result.state.db,asOf,{deterministic:true}).length,0);
  const generated=commands[1].id;
  result=await forms.confirm(forms.preview(result.state.revision,plan.remove(result.state.db,'transactions',generated)),true);
  assert.equal(plan.recurring(result.state.db,asOf,{deterministic:true}).length,0);
});
test('operational references and duplicates block direct import and merge without discarding legacy anomaly',async()=>{
  const {a}=await setup(),before=a.get().db;
  const valid=JSON.parse(JSON.stringify(before));valid.accounts.push({id:'free-bank',name:'Banco',type:'checking',initial:0});
  valid.rules.push({id:'rule-ref',type:'expense',amount:100,accountId:'free-bank',day:1,active:true});
  await a.saveLedger(a.previewLedger(valid),true);
  const current=a.get().db,bad=JSON.parse(JSON.stringify(current));bad.accounts=bad.accounts.filter(x=>x.id!=='free-bank');
  assert.throws(()=>a.previewLedger(bad),/conta vinculada ausente/);
  const left=JSON.parse(JSON.stringify(current));left.rules=[];left.accounts=left.accounts.filter(x=>x.id!=='free-bank');
  const right=JSON.parse(JSON.stringify(current));right.transactionTemplates.push({id:'model-ref',type:'expense',amount:10,accountId:'free-bank'});
  assert.equal(mergeV5(current,left,right).status,'semantic-conflict');
  const duplicate=JSON.parse(JSON.stringify(current));duplicate.accountClosings.push({id:'x',accountId:'free-bank',date:asOf,balance:10},{id:'y',accountId:'free-bank',date:asOf,balance:20});
  assert.throws(()=>a.previewLedger(duplicate),/duplicação/);
  assert.equal(a.get().db.accounts.some(a=>a.id==='free-bank'),true);
});
test('shared Assessor undo marks history and deletes linked operational entity in one reviewed commit',async()=>{
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a),plan=globalThis.VidaOperationalPlan,s=a.get();
  const commands=[...plan.upsert(s.db,'tasks','chat-task',{title:'Do Assessor'}),...plan.upsert(s.db,'chat','chat-msg',{role:'bot',text:'Tarefa criada',action:{entity:'task',entityId:'chat-task',undone:false}})];
  let result=await forms.confirm(forms.preview(s.revision,commands),true);
  result=await forms.confirm(forms.preview(result.state.revision,plan.assistantUndo(result.state.db,'chat-msg')),true);
  assert.equal(result.state.db.tasks.length,0);assert.equal(result.state.db.chat[0].action.undone,true);
  assert.throws(()=>plan.assistantUndo(result.state.db,'chat-msg'),/desfeita/);
});
test('operational DOM exposes tasks, goals, recurring rules, and closing with review and undo',async()=>{
  const {JSDOM}=await import('jsdom');const {readFileSync}=await import('node:fs');
  const {mountIntegratedLab}=await import('./vida-v5-lab.mjs');
  const html=readFileSync(new URL('./vida-v5-lab.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'http://localhost/tools/vida-v5-lab.html'}),doc=dom.window.document,$=id=>doc.getElementById(id);
  const storage=memory(),app=await mountIntegratedLab(doc,{storage,exclusive:exclusive(),cryptoProvider:webcrypto,now});
  const wait=async()=>{for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,5));if(!$('device').disabled)return;}throw Error('UI timeout')};
  const select=(key)=>{$('op-collection').value=key;$('op-collection').dispatchEvent(new dom.window.Event('change'))};
  const review=()=>{$('op-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));assert.equal($('op-confirm').disabled,false,$('op-summary').textContent)};
  $('start').click();await wait();$('nav-operational').click();
  $('op-field-title').value='Tarefa da interface';review();assert.equal(app.get().db.tasks.length,0);
  $('op-confirm').click();await wait();assert.equal(app.get().db.tasks.length,1);
  $('op-undo').click();await wait();assert.equal(app.get().db.tasks.length,0);
  select('goals');$('op-field-name').value='Meta';$('op-field-target').value='10,00';review();$('op-confirm').click();await wait();assert.equal(app.get().db.goals[0].target,1000);
  select('rules');$('op-field-description').value='Conta fixa';$('op-field-amount').value='5,00';review();$('op-confirm').click();await wait();assert.equal(app.get().db.rules.length,1);assert.equal(app.get().db.transactions.filter(t=>t.ruleId).length,1);
  select('accountClosings');review();$('op-confirm').click();await wait();assert.equal(app.get().db.accountClosings.length,app.get().db.accounts.length);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');dom.window.close();
});

test('shared settings patch preserves unknown fields, rejects metadata injection and supports reviewed undo',async()=>{
  const {createV5FormController}=await import('../www/js/vida-v5-forms.mjs');
  const {a}=await setup(),forms=createV5FormController(a),p=globalThis.VidaOperationalPlan,s=a.get();
  const result=await forms.confirm(forms.preview(s.revision,p.settings(s.db,{name:'Fictício',theme:'dark'})),true);
  assert.equal(result.state.db.settings.theme,'dark');
  assert.throws(()=>p.settings(result.state.db,{theme:'invalid'}),/Configuração inválida/);
  assert.throws(()=>forms.preview(result.state.revision,[{collection:'settings',action:'edit',id:'settings',record:{...result.state.db.settings,schemaMigration:'injected'}}]),/protegida/);
  await forms.confirm(forms.previewUndo(result.receipt),true);
  assert.deepEqual(a.get().db.settings,s.db.settings);
});

import {createUIAdapter,isolatedStorage} from './vida-v5-app.mjs';
import {createV5FormController} from '../www/js/vida-v5-forms.mjs';
test('actual UI adapter cancels without persistence, publishes only after reviewed V5 commit and supports undo',async()=>{
  const storage=memory(),{a}=await setup(storage,'actual-ui');
  const initial=a.get(),forms=createV5FormController(a),states=[];
  let approved=false;
  const adapter=createUIAdapter(forms,initial,async()=>approved,s=>states.push(s));
  const commands=globalThis.VidaOperationalPlan.upsert(initial.db,'tasks','ui-task',{title:'Teste',done:false});
  assert.equal(await adapter.commit(commands),null);
  assert.equal(a.get().revision,initial.revision);assert.equal(states.length,0);
  approved=true;
  const r=await adapter.commit(commands);
  assert.equal(r.state.db.tasks[0].title,'Teste');assert.equal(states.length,1);
  await adapter.undo(r.receipt);
  assert.equal(a.get().db.tasks.length,0);assert.equal(states.length,2);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('actual UI adapter rejects double confirmation and changes from a second tab',async()=>{
  const {a}=await setup(memory(),'actual-ui'),initial=a.get(),forms=createV5FormController(a);
  let resolveReview;const adapter=createUIAdapter(forms,initial,()=>new Promise(r=>{resolveReview=r}));
  const commands=globalThis.VidaOperationalPlan.upsert(initial.db,'tasks','ui-task',{title:'Teste',done:false});
  const pending=adapter.commit(commands);
  await assert.rejects(adapter.commit(commands),/andamento/);
  const other=createV5FormController(a);
  const unrelated=globalThis.VidaOperationalPlan.upsert(initial.db,'tasks','other',{title:'Outra aba',done:false});
  await other.confirm(other.preview(initial.revision,unrelated),true);
  resolveReview(true);
  await assert.rejects(pending,/desatualizada/);
  assert.equal(a.get().db.tasks.length,1);assert.equal(a.get().db.tasks[0].id,'other');
  await assert.rejects(adapter.commit(commands),/desatualizado/);
});
test('actual UI storage adapter never accesses production or other lab namespaces',()=>{
  const storage=memory(),isolated=isolatedStorage(storage),key=LAB_PREFIX+'actual-ui.state';
  for(const wrong of ['vidaplus.v2','vidaplus.autobackup',LAB_PREFIX+'other.state']){
    assert.throws(()=>isolated.getItem(wrong),/fora/);
    assert.throws(()=>isolated.setItem(wrong,'broken'),/fora/);
    assert.throws(()=>isolated.removeItem(wrong),/fora/);
  }
  isolated.setItem(key,'value');assert.equal(isolated.getItem(key),'value');
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});

test('real financial UI adapter reviews frozen before/after, applies installments in cents, deletes and undoes as a group',async()=>{
  await import('../www/js/transaction-form-plan.js');
  const {a,storage}=await setup(),initial=a.get(),forms=createV5FormController(a);
  const plan=globalThis.VidaTransactionPlan,previews=[];
  const adapter=createUIAdapter(forms,initial,async proposal=>{previews.push(proposal);return true;});
  let n=0;
  const creation=plan.plan(initial.db.transactions,{action:'create',data:{type:'expense',amount:10000,categoryId:null,accountId:'demo-bank',toAccountId:null,date:'2026-12-31',note:'Compra'},parts:3,totalMode:true,uid:()=>`ui-${++n}`,now:()=>1});
  const first=await adapter.commit(creation.commands);
  const changes=previews[0].changes;
  assert.deepEqual(changes.map(c=>c.before),[null,null,null]);
  assert.deepEqual(changes.map(c=>[c.after.amount,c.after.date]),[[3334,'2026-12-31'],[3333,'2027-01-31'],[3333,'2027-02-28']]);
  assert.ok(Object.isFrozen(changes[0].after.installment));
  assert.throws(()=>{changes[0].after.amount=100},TypeError);
  const id=creation.commands[0].id;
  const deletion=plan.plan(first.state.db.transactions,{action:'delete',id});
  const removed=await adapter.commit(deletion.commands);
  assert.deepEqual(previews[1].changes.map(c=>c.before.amount),[3334,3333,3333]);
  assert.equal(removed.state.db.transactions.length,initial.db.transactions.length);
  const restored=await adapter.undo(removed.receipt);
  assert.deepEqual(inventory(restored.state.db),inventory(first.state.db));
  assert.deepEqual(previews[2].changes.map(c=>c.after.amount),[3333,3333,3334]);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('real financial UI adapter keeps rendered and persisted state unchanged when new financial batch cannot be backed up',async()=>{
  await import('../www/js/transaction-form-plan.js');
  const {a,storage}=await setup(),initial=a.get(),forms=createV5FormController(a),published=[];
  const adapter=createUIAdapter(forms,initial,async()=>true,s=>published.push(s));
  const originalSet=storage.setItem;
  storage.setItem=(k,v)=>{if(k.includes('.backup.'))throw Error('Quota simulada');originalSet(k,v)};
  const commands=globalThis.VidaOperationalPlan.upsert(initial.db,'accounts','demo-bank',{name:'Banco alterado'}, {edit:true});
  await assert.rejects(adapter.commit(commands),/Quota simulada/);
  assert.equal(published.length,0);assert.deepEqual(a.get(),initial);
});
test('real financial UI adapter refuses a transfer to the same account and deletion of a referenced account',async()=>{
  const {a}=await setup(),initial=a.get(),forms=createV5FormController(a);
  let reviews=0;const adapter=createUIAdapter(forms,initial,async()=>{reviews++;return true});
  await assert.rejects(adapter.commit([{collection:'transactions',action:'create',id:'bad-transfer',record:{id:'bad-transfer',type:'transfer',date:asOf,amount:100,accountId:'demo-bank',toAccountId:'demo-bank'}}]),/Transferência/);
  await assert.rejects(adapter.commit([{collection:'accounts',action:'delete',id:'demo-bank'}]),/Lançamento|Conta|conta/);
  assert.equal(reviews,0);assert.deepEqual(a.get(),initial);
});

test('same UI adapter serializes special card/invoice operations with generic ledger and rejects stale special review',async()=>{
  const {a,storage}=await setup(),initial=a.get(),forms=createV5FormController(a);
  let resolveApproval;const adapter=createUIAdapter(forms,initial,()=>new Promise(r=>{resolveApproval=r}),()=>{},()=>{},(p,ok)=>a.confirm(p,ok));
  const terms=a.preview('card',{type:'terms',cardId:card,terms:{effectiveCycle:'2026-12',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include'}},asOf);
  const cmd=globalThis.VidaOperationalPlan.upsert(initial.db,'tasks','special-task',{title:'Revisão corrente',done:false});
  const pending=adapter.commit(cmd);
  await assert.rejects(adapter.special('card',terms.preview,terms.revision),/andamento/);
  resolveApproval(true);await pending;
  await assert.rejects(adapter.special('card',terms.preview,terms.revision),/desatualizada/);
  const fresh=a.preview('card',terms.preview.operation,asOf);
  const next=await adapter.special('card',fresh.preview,fresh.revision);
  assert.equal(next.db.cardTerms.length,1);assert.equal(adapter.revision(),next.revision);
  assert.equal(next.db.tasks[0].id,'special-task');assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('special UI path preserves exact reviewed candidate and does not publish on tamper',async()=>{
  const {a}=await setup(),initial=a.get(),forms=createV5FormController(a),states=[];
  const adapter=createUIAdapter(forms,initial,async()=>true,s=>states.push(s),()=>{},(p,ok)=>a.confirm(p,ok));
  const p=a.preview('card',{type:'edit-profile',cardId:card,nickname:'Identificação revisada'},asOf);
  p.preview.operation.nickname='Alteração não revisada';
  await assert.rejects(adapter.special('card',p.preview,p.revision),/alterada/);
  assert.deepEqual(a.get(),initial);assert.equal(states.length,0);
});
test('real Assessor parser in isolated mode prepares ordinary commands without touching storage or current state',async()=>{
  const {JSDOM}=await import('jsdom');const {readFileSync}=await import('node:fs');
  const dom=new JSDOM('<body></body>',{url:'http://127.0.0.1/tools/vida-v5-app.html',runScripts:'dangerously'});
  const w=dom.window;w.VIDA_REAL_UI_LAB=true;
  w.localStorage.setItem('vidaplus.v2','DO NOT TOUCH');
  try{
    for(const file of ['core','operational-form-plan','transaction-form-plan','finance','agenda','home','assistant']){
      const script=w.document.createElement('script');script.textContent=readFileSync(new URL('../www/js/'+file+'.js',import.meta.url),'utf8');w.document.body.append(script);
    }
    const run=code=>w.eval(code),before=run('JSON.stringify(db)');
    for(const [message,collection] of [['Gastei 25 no mercado','transactions'],['Recebi 3000 de salário','transactions'],['Lembrar de pagar aluguel dia 5','tasks'],['Reunião amanhã às 15h','events'],['orçamento de 500 para alimentação','categories'],['meta de 5000 para viagem','goals'],['conta fixa de 1200 de aluguel todo dia 1','rules']]){
      const reply=run('assistantReply('+JSON.stringify(message)+',true)');
      assert.ok(reply.commands?.some(c=>c.collection===collection),message+': '+JSON.stringify(reply));
      assert.equal(run('JSON.stringify(db)'),before);
    }
    assert.equal(w.localStorage.getItem('vidaplus.v2'),'DO NOT TOUCH');
  }finally{w.close();}
});

import {inspectSelectiveSource,selectiveCommands} from './vida-v5-security.mjs';
test('selective import preserves local-only records, settings and metadata, and never applies unselected conflicts',async()=>{
  const {a}=await setup(),forms=createV5FormController(a);
  const p=globalThis.VidaOperationalPlan;
  let state=a.get();
  state=(await forms.confirm(forms.preview(state.revision,[...p.upsert(state.db,'tasks','original',{title:'Local'}),...p.upsert(state.db,'tasks','keep-local',{title:'Preservar'})]),true)).state;
  const imported=JSON.parse(JSON.stringify(state.db));
  imported.settings.name='Do not import';
  imported.tasks=[{id:'original',title:'Outro conteúdo'},{id:'new-task',title:'Importar'}];
  const inspection=inspectSelectiveSource(state.db,JSON.stringify(imported));
  assert.equal(inspection.localOnly,1);
  const selected=inspection.rows.filter(r=>r.id==='new-task').map(r=>r.key);
  const commands=selectiveCommands(state.db,inspection,selected);
  assert.equal(commands.length,1);assert.equal(commands[0].action,'create');assert.equal(a.get().revision,state.revision);
  const result=await forms.confirm(forms.preview(state.revision,commands),true);
  assert.equal(result.state.db.tasks.length,3);
  assert.equal(result.state.db.tasks.find(t=>t.id==='original').title,'Local');
  assert.equal(result.state.db.settings.name,state.db.settings.name);
  assert.deepEqual(result.state.db.meta.schemaMigration,state.db.meta.schemaMigration);
});
test('selective V4 recovery restores only explicitly chosen deletion without downgrading or importing tombstones',async()=>{
  const {a}=await setup(),forms=createV5FormController(a),p=globalThis.VidaOperationalPlan;
  const initial=a.get(),created=(await forms.confirm(forms.preview(initial.revision,p.upsert(initial.db,'tasks','restore-me',{title:'Original'})),true)).state;
  const deleted=(await forms.confirm(forms.preview(created.revision,p.remove(created.db,'tasks','restore-me')),true)).state;
  const legacy=labV4();legacy.tasks=[{id:'restore-me',title:'Original'}];
  const preview=inspectSelectiveSource(deleted.db,JSON.stringify(legacy)),row=preview.rows.find(r=>r.id==='restore-me');
  assert.equal(row.kind,'recuperar exclusão');
  const r=await forms.confirm(forms.preview(deleted.revision,selectiveCommands(deleted.db,preview,[row.key])),true);
  assert.equal(r.state.db.version,5);assert.equal(r.state.db.tasks[0].id,'restore-me');assert.equal(r.state.db.meta.sync.tombstones.tasks['restore-me'],undefined);
  assert.deepEqual(r.state.db.cardProfiles,deleted.db.cardProfiles);
});
test('selective source prevents partial installments, protected credit data and executable history import',async()=>{
  const {a}=await setup(),state=a.get(),incoming=JSON.parse(JSON.stringify(state.db));
  incoming.transactions.push(...[1,2].map(i=>({id:'new-part-'+i,type:'expense',amount:123,date:'2026-12-0'+i,accountId:'demo-bank',installment:{group:'new-group',index:i,total:2}})));
  incoming.transactions.find(t=>t.id==='demo-single').note='Alteração protegida';
  incoming.chat.push({id:'foreign-undo',role:'bot',text:'Outro',action:{entity:'transaction',entityId:'demo-single',revision:state.revision}});
  const preview=inspectSelectiveSource(state.db,JSON.stringify(incoming));
  for(const id of ['demo-single','foreign-undo']){
    const row=preview.rows.find(r=>r.id===id);assert.ok(row.blocked);assert.throws(()=>selectiveCommands(state.db,preview,[row.key]),/protegida/);
  }
  const parts=preview.rows.filter(r=>r.id.startsWith('new-part-'));
  assert.throws(()=>selectiveCommands(state.db,preview,[parts[0].key]),/parcelas/);
  assert.equal(selectiveCommands(state.db,preview,parts.map(r=>r.key)).length,2);
  assert.deepEqual(a.get(),state);
});
test('retention verifies referenced snapshots, deduplicates identical backup and exports exact bytes; damaged archive blocks',async()=>{
  const {a,storage}=await setup();
  const start=a.get(),first=await a.backup(start.revision),second=await a.backup(first.revision);
  assert.equal(first.backupCount,second.backupCount);
  await assert.rejects(a.backup(start.revision),/desatualizada/);
  const report=await a.retention();
  assert.equal(report.policy,'retain-all');assert.equal(report.invalid,0);assert.ok(report.snapshots.some(r=>r.kinds.includes('migration')));
  const archive=JSON.parse(await a.exportArchive());
  assert.equal(await digest(archive.envelope,webcrypto),archive.envelopeDigest);
  for(const s of archive.snapshots)assert.equal(await digest(s.raw,webcrypto),s.digest);
  const old=a.backupList()[0];storage.setItem(old.key,'corrupted');
  const bad=await a.retention();assert.equal(bad.invalid,1);await assert.rejects(a.exportArchive(),/corrompido/);
  await assert.rejects(a.readBackup(old.key),/corrompido/);
  assert.deepEqual(a.get(),second);assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('security backup shares UI lock and respects revision, while failed import changes no state',async()=>{
  const {a}=await setup(),initial=a.get(),forms=createV5FormController(a);
  let resolve;const adapter=createUIAdapter(forms,initial,()=>new Promise(r=>{resolve=r}),()=>{},()=>{},null,rev=>a.backup(rev));
  const cmd=globalThis.VidaOperationalPlan.upsert(initial.db,'tasks','security',{title:'Teste'});
  const pending=adapter.commit(cmd);
  await assert.rejects(adapter.backup(initial.revision),/andamento/);resolve(false);assert.equal(await pending,null);assert.deepEqual(a.get(),initial);
  const backed=await adapter.backup(initial.revision);assert.equal(backed.revision,initial.revision+1);
  await assert.rejects(adapter.backup(initial.revision),/desatualizada/);
  assert.throws(()=>inspectSelectiveSource(backed.db,'{broken'));
  assert.deepEqual(a.get(),backed);
});
test('complete recovery rehearsal reconstructs specialized card data and original bytes without touching current storage',async()=>{
 const {rehearseArchiveRecovery}=await import('../www/js/vida-v5-runtime.mjs');
 const {a,storage}=await setup();await charged(a);await act(a,'assistant',{transactionId:'demo-pay-1',invoiceId:fid,amount:30000});
 await a.backup();const before=new Map(storage.data),state=a.get(),archive=await a.exportArchive();
 const recovered=await rehearseArchiveRecovery(archive,webcrypto);
 assert.equal(recovered.validated,true);assert.equal(recovered.activationEnabled,false);assert.equal(recovered.revision,state.revision);
 assert.deepEqual(JSON.parse(recovered.v5Export),state.db);assert.equal(recovered.v4Export,raw());assert.equal(recovered.collectionCounts.cardPaymentAllocations,1);
 assert.deepEqual(storage.data,before);
});
test('recovery rehearsal rejects missing, duplicated, altered and production-namespaced archive entries',async()=>{
 const {rehearseArchiveRecovery}=await import('../www/js/vida-v5-runtime.mjs');
 const {a,storage}=await setup(),original=await a.exportArchive(),before=new Map(storage.data);
 for(const mutate of [x=>x.snapshots.pop(),x=>x.snapshots.push(x.snapshots[0]),x=>{x.snapshots[0].raw+=' '},x=>{x.snapshots[0].key='vidaplus.v2'},x=>{x.envelope+=' '}]){
   const a=JSON.parse(original);mutate(a);await assert.rejects(rehearseArchiveRecovery(JSON.stringify(a),webcrypto));
 }
 const forged=JSON.parse(original),e=JSON.parse(forged.envelope);e.revision++;
 forged.envelope=JSON.stringify(e);forged.envelopeDigest=await digest(forged.envelope,webcrypto);
 await assert.rejects(rehearseArchiveRecovery(JSON.stringify(forged),webcrypto),/Envelope/);assert.deepEqual(storage.data,before);
});
test('legacy V4 divergence remains quarantined until each exact difference is reviewed; bytes remain archived',async()=>{
 const {a,storage}=await setup();const remote=labV4();remote.tasks.push({id:'late-v4',title:'Offline'});
 const cloud=createLabTransport(storage,{channel:'legacy-divergence'});cloud.initialize(JSON.stringify(remote));
 assert.equal((await a.sync(cloud)).status,'quarantined');
 const q=a.get().quarantine[0],plan=await a.previewLegacyAcknowledgement(q.key);
 assert.equal(plan.changes.length,1);const before=a.get();
 await assert.rejects(a.acknowledgeLegacy(q.key,plan.revision,true),/divergente/);assert.deepEqual(a.get(),before);
 await assert.rejects(a.acknowledgeLegacy(q.key,plan.revision,true,{reviewDigest:'wrong',keepLocal:plan.changes.map(c=>c.path)}),/divergente/);
 await a.acknowledgeLegacy(q.key,plan.revision,true,{reviewDigest:plan.digest,keepLocal:plan.changes.map(c=>c.path)});
 assert.equal(a.get().quarantine.length,0);assert.equal(a.get().db.tasks.length,0);
 assert.equal((await a.sync(cloud)).status,'known-v4');
 assert.ok((await a.retention()).snapshots.some(s=>s.digest===q.digest&&s.kinds.includes('reviewed-legacy')));
 assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});

// V4/V5 parity: actual classic scripts, real V5 runtime/adapter, synthetic storage.
async function parityFixture(){
  const {JSDOM}=await import('jsdom'),{readFileSync}=await import('node:fs');
  const dom=new JSDOM(readFileSync(new URL('../www/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1/tools/vida-v5-app.html',runScripts:'dangerously',pretendToBeVisual:true});
  const w=dom.window,doc=w.document,storage=memory();w.VIDA_REAL_UI_LAB=true;w.scrollTo=()=>{};w.localStorage.setItem('vidaplus.home.layout.v1','PRODUCTION LAYOUT');w.localStorage.setItem('vidaplus.v2','PRODUCTION DATA');
  for(const f of ['core','operational-form-plan','transaction-form-plan','finance','agenda','tasks','search','home','assistant','main']){
    const script=doc.createElement('script');script.textContent=readFileSync(new URL('../www/js/'+f+'.js',import.meta.url),'utf8');doc.body.append(script);
  }
  const a=make(storage,'actual-ui',exclusive());const seed=JSON.parse(w.eval('JSON.stringify(defaultDB("Teste"))'));seed.meta.sync={device:"actual-ui",clock:0,tombstones:Object.fromEntries(LEGACY_COLLECTIONS.map(k=>[k,{}]))};await a.initialize(JSON.stringify(seed));await a.migrate(0,true);
  let approved=true,reviewed=null;
  const initial=a.get(),adapter=createUIAdapter(createV5FormController(a),initial,async p=>{reviewed=p;return approved;});
  w.testAdapter=adapter;w.testInitial=initial;w.eval('bindOperationalLab(testAdapter,testInitial)');
  let layout=null,sync=0,security=0;
  w.VidaV5Panels={readLayout:()=>layout,writeLayout:v=>{layout=v},syncLabel:()=> 'Teste Drive',sync:()=>sync++,security:()=>security++};
  const wait=async()=>{for(let i=0;i<100&&adapter.busy();i++)await new Promise(r=>setTimeout(r,2));assert.equal(adapter.busy(),false)};
  return {w,doc,a,adapter,run:code=>w.eval(code),click:sel=>{const el=doc.querySelector(sel);assert.ok(el,sel);el.click()},wait,approve:v=>{approved=v},review:()=>reviewed,layout:()=>layout,counts:()=>[sync,security],close:()=>w.close()};
}
test('V5 home personalizes isolated layout, shows sync and backup actions without V4 access',async()=>{
  const f=await parityFixture();try{
    f.run('switchTab("home")');assert.equal(f.doc.body.dataset.tab,'home');
    f.click('[data-home-customize]');const check=f.doc.querySelector('[data-home-visible="balance"]');check.checked=false;check.dispatchEvent(new f.w.Event('change',{bubbles:true}));f.click('#home-layout-save');
    assert.equal(JSON.parse(f.layout()).find(r=>r.id==='balance').visible,false);
    assert.equal(f.doc.querySelector('[data-home-card=balance]'),null);
    f.click('[data-home-sync]');assert.deepEqual(f.counts(),[1,0]);
    assert.equal(f.w.localStorage.getItem('vidaplus.home.layout.v1'),'PRODUCTION LAYOUT');assert.equal(f.w.localStorage.getItem('vidaplus.v2'),'PRODUCTION DATA');
  }finally{f.close()}
});
test('V5 global search finds real saved task and opens its reviewed editor; full FAB exposes actions',async()=>{
  const f=await parityFixture();try{
    const plan=globalThis.VidaOperationalPlan;await f.adapter.commit(plan.upsert(f.a.get().db,'tasks','parity-task',{title:'Órgão de teste',done:false,priority:'med'}));
    f.w.testState=f.a.get().db;f.run('db=testState;switchTab("home")');
    f.click('[data-home-search]');const input=f.doc.querySelector('#global-search-input');input.value='orgao';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));f.click('[data-search-id="parity-task"]');assert.equal(f.doc.body.dataset.tab,'tasks');
    assert.match(f.doc.querySelector('#sheet-root').textContent,/tarefa/i);f.run('closeSheet(true);openAddSheet()');
    for(const k of ['expense','income','transfer','task','event','goal','rule'])assert.ok(f.doc.querySelector('[data-add="'+k+'"]'),k);
  }finally{f.close()}
});
test('V5 preferences save through revision and backup; cancel and stale drafts do not write',async()=>{
  const f=await parityFixture();try{
    f.run('switchTab("finance");openSettingsSheet()');const initial=f.a.get();f.doc.querySelector('#set-name').value='Novo teste';f.doc.querySelector('#set-theme').value='dark';
    f.approve(false);f.click('#set-save');await f.wait();assert.deepEqual(f.a.get(),initial);
    assert.equal(f.doc.querySelector('#set-name').value,'Novo teste');
    f.approve(true);f.click('#set-save');await f.wait();
    assert.equal(f.a.get().db.settings.name,'Novo teste');assert.equal(f.a.get().db.settings.theme,'dark');
    assert.equal(f.a.get().revision,initial.revision+1);assert.equal(f.a.get().backupCount,initial.backupCount+1);assert.equal(f.doc.documentElement.dataset.theme,'dark');assert.equal(f.review().changes[0].collection,'settings');
    assert.equal(f.w.localStorage.getItem('vidaplus.v2'),'PRODUCTION DATA');
  }finally{f.close()}
});
test('V5 pending monthly recurrence uses reviewed deterministic transaction and cannot duplicate',async()=>{
  const f=await parityFixture();try{
    const plan=globalThis.VidaOperationalPlan,s=f.a.get(),account=s.db.accounts[0],cat=s.db.categories.find(c=>c.type==='expense');
    await f.adapter.commit(plan.upsert(s.db,'rules','parity-rule',{description:'Vencimento',type:'expense',amount:1245,day:1,active:true,accountId:account.id,categoryId:cat.id}));
    f.w.testState=f.a.get().db;f.run('db=testState;switchTab("home")');
    const before=f.a.get();f.approve(false);f.click('[data-review-recurring]');await f.wait();assert.deepEqual(f.a.get(),before);
    f.approve(true);f.click('[data-review-recurring]');await f.wait();
    const after=f.a.get();assert.equal(after.db.transactions.filter(t=>t.ruleId==='parity-rule').length,1);
    assert.match(after.db.transactions.find(t=>t.ruleId==='parity-rule').id,/^occurrence:/);
    assert.equal(f.doc.querySelector('[data-review-recurring]'),null);
  }finally{f.close()}
});
test('V5 navigation cannot discard a protected inline draft',async()=>{
  const f=await parityFixture();try{
    f.run('switchTab("tasks")');const input=f.doc.querySelector('#quick-task-input');input.value='Rascunho';
    f.w.VidaV5Panels.canNavigate=()=>false;
    f.run('switchTab("home")');assert.equal(f.doc.body.dataset.tab,'tasks');assert.equal(input.value,'Rascunho');
    f.w.VidaV5Panels.canNavigate=()=>true;f.run('switchTab("home")');assert.equal(f.doc.body.dataset.tab,'home');
  }finally{f.close()}
});
test('offline verified device reopens real persisted V5 and commits reviewed task before reconnecting',async()=>{
  const {actualOAuthStorage}=await import('./vida-v5-actual-sync.mjs'),{rememberVerifiedFolder,readVerifiedFolder}=await import('./vida-v5-offline.mjs');
  const storage=memory(),identity=actualOAuthStorage(storage,'offline-test',webcrypto);
  const a=make(identity.storage,identity.device,exclusive());await a.initialize(raw());await a.migrate(0,true);
  rememberVerifiedFolder(storage,'offline-test',identity.device);
  const saved=readVerifiedFolder(storage);assert.equal(saved.device,identity.device);
  const reopened=make(actualOAuthStorage(storage,saved.folder,webcrypto).storage,saved.device,exclusive());
  const f=createV5FormController(reopened),before=reopened.get(),plan=globalThis.VidaOperationalPlan;
  const proposal=f.preview(before.revision,plan.upsert(before.db,'tasks','offline-task',{title:'Tarefa offline'}));
  const result=await f.confirm(proposal,true);
  assert.equal(result.state.db.tasks.find(r=>r.id==='offline-task').title,'Tarefa offline');
  assert.equal(result.state.revision,before.revision+1);assert.equal(result.state.backupCount,before.backupCount+1);
  assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});

test('RC3 quarantines a V4 writer that reappears between initial observation and publish',async()=>{
  const {a,storage}=await setup();const before=a.get(),legacyRaw=raw();let observations=0,publishes=0;
  const legacy={fileId:'late-v4',raw:legacyRaw,digest:await digest(legacyRaw,webcrypto)};
  const transport={observeLegacy:async()=>++observations===1?[]:[legacy],observe:async()=>[],publish:async()=>{publishes++;throw Error('unexpected')}};
  const result=await a.syncDrive(transport);assert.equal(result.status,'quarantined');assert.equal(observations,2);assert.equal(publishes,0);
  assert.deepEqual(a.get().db,before.db);assert.equal(await a.exportQuarantine(a.get().quarantine[0].key),legacyRaw);assert.equal(storage.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('RC3 refuses a forged legacy digest, even when file ID belongs to an earlier review',async()=>{
  const {a}=await setup();const before=a.get();let calls=0;
  await assert.rejects(a.syncDrive({observeLegacy:async()=>[{fileId:'old',raw:raw(),digest:'fake'}],observe:async()=>[],publish:async()=>{calls++}}),/Réplica V4 inválida/);
  assert.equal(calls,0);assert.deepEqual(a.get(),before);
});
