import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {syntheticMigrationV4} from '../www/js/migration-rc2.mjs';
import {preparePrivatePilot} from '../www/js/v5-pilot-checkpoint.mjs';
import {digest} from '../www/js/schema-v5.mjs';
import {createV5CutoverController,CUTOVER_PREFIX} from '../www/js/v5-cutover-controller.mjs';
async function fixture(){
  const raw=syntheticMigrationV4(),checkpoint=await preparePrivatePilot({sources:[{fileId:'old',raw}],backups:[{sourceId:'old',fileId:'backup-file',raw}],reconcile:rows=>rows[0],sourceFolderId:'legacy',backupFolderId:'backup',pilotFolderId:'pilot',cryptoProvider:webcrypto});
  const checkpointDigest=await digest(checkpoint,webcrypto),mem=new Map([['vidaplus.v2',raw],['drafts','preserved']]);
  const state={posts:0,heads:[],failBefore:false,failAfter:false,failStorage:false,failedGuard:false,afterPost:null};
  const storage={getItem:k=>mem.get(k)??null,setItem(k,v){if(state.failStorage&&k.endsWith('journal'))throw Error('storage failed');assert.ok(k.startsWith(CUTOVER_PREFIX));mem.set(k,v)}};
  const transport={
    verify:async()=>{if(state.failedGuard)throw Error('origin changed');return {verified:true,folderId:'isolated',activationAllowed:false,writerFreezeProven:false}},
    observe:async()=>state.heads,
    publish:async raw=>{
      state.posts++;if(state.failBefore)throw Error('network failed');
      const h={fileId:'seed1',device:'migration',raw,digest:await digest(raw,webcrypto),parent:'',observed:[]};state.heads=[h];
      state.afterPost?.();if(state.failAfter)throw Error('receipt lost');return h;
    },
    exportCheckpoint:async()=>{
      const payload={folderId:'isolated',files:state.heads.map(h=>({fileId:h.fileId,bytes:JSON.stringify({format:'vida-v5-immutable-1',device:h.device,parent:h.parent,digest:h.digest,raw:h.raw})})),legacy:[],heads:state.heads.map(({device,fileId,digest})=>({device,fileId,digest}))};
      return JSON.stringify({format:'vida-v5-drive-checkpoint-1',payload,digest:await digest(payload,webcrypto)});
    }
  };
  const opts={mode:'simulation',scenarioId:'case',storage,exclusive:async(_,fn)=>fn(),checkpoint,checkpointDigest,folderId:'isolated',readLegacyLocal:async()=>mem.get('vidaplus.v2'),transport,cryptoProvider:webcrypto};
  return {opts,mem,raw,checkpoint,state,make:()=>createV5CutoverController(opts)};
}
test('cutover prepares separate durable backups then seeds exactly once; no activation',async()=>{
  const f=await fixture(),c=f.make(),p=await c.prepare();assert.equal(p.phase,'PREPARED');assert.equal(p.activationAllowed,false);
  const result=await c.resume(p.revision);assert.equal(result.phase,'SEEDED');assert.equal(f.state.posts,1);
  assert.equal((await f.make().resume(result.revision)).phase,'SEEDED');assert.equal(f.state.posts,1);
  assert.equal(f.mem.get('vidaplus.v2'),f.raw);assert.equal(f.mem.get('drafts'),'preserved');
  assert.throws(()=>createV5CutoverController({...f.opts,mode:'production'}),/produtiva/);
});
test('lost receipt after seed recovers from remote bytes without duplicate write',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();f.state.failAfter=true;
  await assert.rejects(c.resume(0),/receipt lost/);
  assert.equal((await f.make().status()).phase,'SEED_PENDING');f.state.failAfter=false;
  assert.equal((await f.make().resume(1)).phase,'SEEDED');assert.equal(f.state.posts,1);
});
test('ambiguous failed upload is never blindly retried',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();f.state.failBefore=true;
  await assert.rejects(c.resume(0),/network failed/);f.state.failBefore=false;
  await assert.rejects(f.make().resume(1),/sem recibo/);assert.equal(f.state.posts,1);
});
test('storage failure before journal publication cannot seed or touch V4',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();f.state.failStorage=true;
  await assert.rejects(c.resume(0),/storage failed/);assert.equal(f.state.posts,0);assert.equal(f.mem.get('vidaplus.v2'),f.raw);
});
test('unobserved local V4 edit is preserved in separate review archive and blocks seed',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();const d=JSON.parse(f.raw);d.tasks.push({id:'local-only',title:'Not synced'});const changed=JSON.stringify(d);f.mem.set('vidaplus.v2',changed);
  await assert.rejects(c.resume(0),/reconciliação/);assert.equal(f.state.posts,0);assert.ok([...f.mem].some(([k,v])=>k.includes('unreviewed-v4')&&v===changed));
});
test('local change after remote upload retains pending journal; no silent activation',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();f.state.afterPost=()=>f.mem.set('vidaplus.v2',f.raw+' ');
  await assert.rejects(c.resume(0),/mudou depois/);assert.equal((await c.status()).phase,'SEED_PENDING');
  assert.equal(f.state.posts,1);
});
test('foreign remote root and unavailable verification block seed',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();f.state.heads=[{fileId:'other',raw:f.checkpoint.candidateRaw+' ',digest:'a'.repeat(64)}];
  await assert.rejects(c.resume(0),/divergente/);f.state.heads=[];f.state.failedGuard=true;
  await assert.rejects(c.resume(0),/origin changed/);assert.equal(f.state.posts,0);
});
test('legacy changes are quarantined with record-level review, never applied',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();const old=JSON.parse(f.raw);old.tasks.push({id:'late',title:'Old device'});
  const a=await c.inspectLegacy(JSON.stringify(old));assert.equal(a.applied,false);assert.ok(a.records.some(x=>x.id==='late'&&x.kind==='added'));
  old.version=2;assert.equal((await c.inspectLegacy(JSON.stringify(old))).requiresNormalization,true);
  assert.equal(f.mem.get('vidaplus.v2'),f.raw);
});
test('rollback exports V4, V5 and verified remote history; no overwrite or downgrade',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();const s=await c.resume(0);
  const d=JSON.parse(f.checkpoint.candidateRaw);d.tasks.push({id:'new-v5-task',title:'New'});const latest=JSON.stringify(d);
  const retired=await c.retire(s.revision,latest);assert.equal(retired.phase,'RETIRED');const exportData=JSON.parse(await c.recoveryExport());
  assert.equal(exportData.v4Backup,f.raw);assert.equal(exportData.v5Export,latest);assert.equal(exportData.requiresManualReview,true);assert.equal(JSON.parse(exportData.remoteArchive).payload.files.length,1);
  assert.equal(f.mem.get('vidaplus.v2'),f.raw);assert.equal(f.state.heads.length,1);await assert.rejects(c.resume(retired.revision),/encerrado/);
});
test('tampered journal or private backup blocks restart',async()=>{
  const f=await fixture(),c=f.make();await c.prepare();const key=[...f.mem.keys()].find(k=>k.endsWith('journal')),saved=f.mem.get(key),e=JSON.parse(saved);
  e.payload.phase='SEEDED';f.mem.set(key,JSON.stringify(e));await assert.rejects(c.status(),/Diário inválido/);
  f.mem.set(key,saved);f.mem.set(e.payload.v4Backup.id,'bad');await assert.rejects(c.status(),/ausente ou alterado/);
});
