import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createMigrationRehearsal,RC2_PREFIX,syntheticMigrationV4} from '../www/js/migration-rc2.mjs';
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,inventory,readSchema} from '../www/js/schema-v5.mjs';
const storage=()=>{const data=new Map([['vidaplus.v2','V4-REAL-INTACTA'],['vidaplus.autobackup','BACKUP-REAL'],['vidaplus.homologacao.v5.actual-ui.state','BASE-FICTICIA-INTACTA']]);return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v))}};
const exclusive=()=>{const locks=new Set();return async(key,fn)=>{if(locks.has(key))throw Error('bloqueado');locks.add(key);try{return await fn()}finally{locks.delete(key)}}};
const root=RC2_PREFIX+'test.',key=root+'state',stage=root+'v5-staging';
const setup=async()=>{const store=storage(),lock=exclusive(),make=()=>createMigrationRehearsal({storage:store,exclusive:lock,scenarioId:'test',cryptoProvider:webcrypto,now:()=> '2026-12-20T12:00:00Z'});const m=make();await m.initialize();return {m,store,make}};
const advance=async(m)=>{let s=await m.status();s=await m.freeze(s.revision);s=await m.preview(s.revision);return m.beginCommit(s.revision,true)};
const confirmed=async(m)=>{const s=await advance(m);return m.finishCommit(s.revision)};
test('RC2 gates: synthetic namespace, exact V4 source, production and active test data intact',async()=>{
  const {m,store}=await setup();const s=await confirmed(m);const e=JSON.parse(await m.exportEvidence());
  assert.equal(ACTIVE_SCHEMA,4);assert.equal(V5_ACTIVATION_ENABLED,false);assert.equal(s.phase,'V5_CONFIRMED');
  assert.equal(store.getItem(s.source.key),syntheticMigrationV4());assert.deepEqual(inventory(readSchema(store.getItem(s.current.key))),inventory(readSchema(syntheticMigrationV4())));
  assert.equal(e.activationEnabled,false);assert.equal(store.getItem('vidaplus.v2'),'V4-REAL-INTACTA');assert.equal(store.getItem('vidaplus.autobackup'),'BACKUP-REAL');assert.equal(store.getItem('vidaplus.homologacao.v5.actual-ui.state'),'BASE-FICTICIA-INTACTA');
  assert([...store.data.keys()].every(k=>k.startsWith(root)||['vidaplus.v2','vidaplus.autobackup','vidaplus.homologacao.v5.actual-ui.state'].includes(k)));
});
test('offline or old writer prevents freeze; explicit exact review and updated attestation required',async()=>{
  const {m}=await setup();let s=await m.reportDevice(0,'pc-ficticio','offline');await assert.rejects(m.freeze(s.revision),/offline/);
  s=await m.reportDevice(s.revision,'pc-ficticio','old');await assert.rejects(m.freeze(s.revision),/divergência/);
  const q=await m.inspectQuarantine(0);assert.equal(q.changes.length,1);await assert.rejects(m.reviewQuarantine(s.revision,0,q.digest,[]),/cada diferença/);
  s=await m.reviewQuarantine(s.revision,0,q.digest,q.changes.map(c=>c.path));await assert.rejects(m.freeze(s.revision),/antigo/);
  s=await m.reportDevice(s.revision,'pc-ficticio','ready');assert.equal((await m.freeze(s.revision)).phase,'FROZEN');
});
test('two concurrent writers and stale revision: only one freeze wins',async()=>{
  const {m,make}=await setup();const b=make();const res=await Promise.allSettled([m.freeze(0),b.freeze(0)]);
  assert.equal(res.filter(r=>r.status==='fulfilled').length,1);await assert.rejects(b.preview(0),/desatualizada/);assert.equal((await b.status()).revision,1);
});
test('preview is non destructive and explicit abort preserves backup/source; no staging',async()=>{
  const {m,store}=await setup();let s=await m.freeze(0);s=await m.preview(s.revision);
  const before=store.getItem(s.source.key),backup=store.getItem(s.backup.key);assert.equal(store.getItem(stage),null);
  await assert.rejects(m.beginCommit(s.revision,false),/Confirmação/);
  s=await m.abort(s.revision,true);assert.equal(s.phase,'ROLLED_BACK');assert.equal(store.getItem(s.source.key),before);assert.equal(store.getItem(s.backup.key),backup);assert.equal(store.getItem(stage),null);
});
test('backup quota failure or unconfirmed readback prevents preview/commit',async()=>{
  const {m,store}=await setup();let s=await m.freeze(0);const original=store.setItem;
  store.setItem=(k,v)=>{if(k.includes('.backup.'))throw Error('quota');original(k,v)};
  await assert.rejects(m.preview(s.revision),/quota/);assert.equal((await m.status()).phase,'FROZEN');assert.equal(store.getItem(stage),null);
  store.setItem=(k,v)=>{if(!k.includes('.backup.'))original(k,v)};await assert.rejects(m.preview(s.revision),/não confirmada/);
  store.setItem=original;s=await m.preview(s.revision);assert.equal(s.phase,'PREVIEW');
});
test('corrupt backup/source fails closed prior to commit',async()=>{
  const {m,store}=await setup();let s=await m.freeze(0);s=await m.preview(s.revision);store.setItem(s.backup.key,'corrupt');
  await assert.rejects(m.beginCommit(s.revision,true),/corrompida/);assert.equal(store.getItem(stage),null);
});
test('interruption before staging survives reload, pending journal resumes and commit is idempotent',async()=>{
  const {m,store,make}=await setup();let s=await advance(m);assert.equal(store.getItem(stage),null);
  const b=make();assert.equal((await b.initialize()).phase,'COMMIT_PENDING');s=await b.finishCommit(s.revision);
  const before=store.getItem(key),staged=store.getItem(stage);assert.deepEqual(await b.finishCommit(s.revision),s);assert.equal(store.getItem(key),before);assert.equal(store.getItem(stage),staged);
});
test('interruption after staging but before journal confirmation: reload verifies and completes without duplicates',async()=>{
  const {m,store,make}=await setup();let s=await advance(m);const set=store.setItem;
  store.setItem=(k,v)=>{if(k===key)throw Error('interrupção');set(k,v)};
  await assert.rejects(m.finishCommit(s.revision),/interrupção/);assert.ok(store.getItem(stage));assert.equal((await m.status()).phase,'COMMIT_PENDING');
  store.setItem=set;const b=make();s=await b.finishCommit(s.revision);assert.equal(s.phase,'V5_CONFIRMED');assert.equal(s.events.filter(e=>e.type==='v5-confirmed').length,1);
});
test('unexpected staged bytes pause and are never overwritten or aborted',async()=>{
  const {m,store}=await setup();let s=await advance(m);store.setItem(stage,'outro escritor');
  s=await m.finishCommit(s.revision);assert.equal(s.phase,'PAUSED');assert.equal(s.conflict,true);assert.equal(store.getItem(stage),'outro escritor');
  await assert.rejects(m.resume(s.revision),/divergente/);await assert.rejects(m.abort(s.revision,true),/preserve/);
});
test('old client returns during pending commit: quarantine, frozen fence, exact review and re-attestation',async()=>{
  const {m,store}=await setup();let s=await advance(m);s=await m.oldWriterReturns(s.revision);
  assert.equal(s.phase,'PAUSED');await assert.rejects(m.finishCommit(s.revision),/Etapa/);await assert.rejects(m.resume(s.revision),/congelados/);
  const q=await m.inspectQuarantine(0);await assert.rejects(m.reviewQuarantine(s.revision,0,'wrong',q.changes.map(c=>c.path)),/diferença/);
  s=await m.reviewQuarantine(s.revision,0,q.digest,q.changes.map(c=>c.path));s=await m.reportDevice(s.revision,'pc-ficticio','ready');s=await m.resume(s.revision);
  s=await m.finishCommit(s.revision);assert.equal(s.phase,'V5_CONFIRMED');assert.ok(store.getItem(s.quarantine[0].ref.key).includes('offline-task'));assert.ok(!store.getItem(stage).includes('offline-task'));
});
test('late V4 after V5 blocks simulated uploads; old bytes retained with explicit decision',async()=>{
  const {m,store}=await setup();let s=await confirmed(m);const v5=store.getItem(stage);s=await m.oldWriterReturns(s.revision);
  await assert.rejects(m.simulateActivity(s.revision,'upload'),/Etapa/);await assert.rejects(m.abort(s.revision,true),/preserve/);
  assert.equal(store.getItem(stage),v5);assert.equal(s.phase,'PAUSED');
});
test('rollback unchanged V5 retains exact source, candidate, staged bytes and audit',async()=>{
  const {m,store}=await setup();let s=await confirmed(m);const v5=store.getItem(stage);
  s=await m.rollback(s.revision,true);assert.equal(s.phase,'ROLLED_BACK');assert.equal(store.getItem(stage),v5);assert.equal(store.getItem(s.source.key),syntheticMigrationV4());
  const e=JSON.parse(await m.exportEvidence());assert.equal(e.stage,v5);assert.ok(e.refs.some(r=>r.kind==='backup'));assert.equal(e.state.events.at(-1).type,'rollback-preserve-both');
});
test('rollback blocked after any V5 write or simulated upload; preserves both versions',async()=>{
  for(const kind of ['write','upload']){const {m,store}=await setup();let s=await confirmed(m);s=await m.simulateActivity(s.revision,kind);
    await assert.rejects(m.rollback(s.revision,true),/downgrade bloqueado/);assert.equal(store.getItem(s.source.key),syntheticMigrationV4());assert.equal((await m.status()).phase,'V5_CONFIRMED');}
});
test('export verifies all immutable evidence; missing quarantine fails closed',async()=>{
  const {m,store}=await setup();let s=await m.reportDevice(0,'pc-ficticio','old');const q=await m.inspectQuarantine(0);
  s=await m.reviewQuarantine(s.revision,0,q.digest,q.changes.map(c=>c.path));s=await m.reportDevice(s.revision,'pc-ficticio','ready');
  const e=JSON.parse(await m.exportEvidence());assert.ok(e.refs.some(r=>r.kind==='quarantine'));assert.ok(e.refs.filter(r=>r.kind==='replica').length>=2);
  store.data.delete(s.quarantine[0].ref.key);await assert.rejects(m.exportEvidence(),/corrompida/);
});

test('central RC2: ensaio completo, exportação, retomada após reabrir seletor',async()=>{
  const {JSDOM}=await import('jsdom');const {mountRC2Panel}=await import('./vida-v5-rc2-panel.mjs');
  const dom=new JSDOM('<div id="panel"></div>',{url:'https://test.example/'});const root=dom.window.document.getElementById('panel'),storage=dom.window.localStorage;
  const downloads=[];const opts={storage,exclusive:exclusive(),cryptoProvider:webcrypto,download:(name,raw)=>downloads.push({name,raw})};
  mountRC2Panel(root,opts);root.querySelector('[data-rc2="auto"]').click();
  const wait=async pred=>{for(let i=0;i<200;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}throw Error(root.textContent)};
  await wait(()=>root.querySelector('[data-rc2="status"]').textContent.includes('ensaio encerrado'));
  const select=root.querySelector('[data-rc2="list"]'),id=select.value;assert.ok(id);assert.ok(storage.getItem(RC2_PREFIX+id+'.state'));
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Exportar evidências fictícias').click();await wait(()=>downloads.length===1);assert.equal(JSON.parse(downloads[0].raw).state.phase,'ROLLED_BACK');
  await wait(()=>!root.querySelector('[data-rc2="auto"]').disabled);mountRC2Panel(root,opts);const list=root.querySelector('[data-rc2="list"]');list.value=id;list.dispatchEvent(new dom.window.Event('change'));
  await wait(()=>root.querySelector('[data-rc2="status"]').textContent.includes('ensaio encerrado'));dom.window.close();
});
test('fence rejects an updated V4 writer after freeze; no journal or source mutation',async()=>{
  const {m,store}=await setup();const s=await m.freeze(0),before=store.getItem(key);
  await assert.rejects(m.attemptLegacyWrite(s.revision,'pc-ficticio'),/Etapa incompatível/);
  assert.equal(store.getItem(key),before);assert.equal(store.getItem(s.source.key),syntheticMigrationV4());
});
test('unknown writer quarantined: review alone cannot prove completeness of inventory',async()=>{
  const {m}=await setup();let s=await advance(m);s=await m.oldWriterReturns(s.revision,true);assert.equal(s.unknownWriter,true);
  const q=await m.inspectQuarantine(0);s=await m.reviewQuarantine(s.revision,0,q.digest,q.changes.map(c=>c.path));
  await assert.rejects(m.resume(s.revision),/congelados/);assert.equal(s.phase,'PAUSED');
});
