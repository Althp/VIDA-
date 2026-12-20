import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {syntheticMigrationV4} from '../www/js/migration-rc2.mjs';
import {preparePrivatePilot} from '../www/js/v5-pilot-checkpoint.mjs';
import {digest} from '../www/js/schema-v5.mjs';
import {createV5NamespaceGuard,createIsolatedV5SimulationTransport,V5_FOLDER_NAME,V5_FOLDER_MARKER} from '../www/js/v5-namespace-guard.mjs';
async function fixture(){
  const raw=syntheticMigrationV4(),sourceFolderId='legacy',folderId='new-v5';
  const checkpoint=await preparePrivatePilot({sources:[{fileId:'old1',raw}],backups:[{sourceId:'old1',fileId:'backup1',raw}],reconcile:rows=>rows[0],sourceFolderId,backupFolderId:'backup',pilotFolderId:'pilot',cryptoProvider:webcrypto});
  const checkpointDigest=await digest(checkpoint,webcrypto);
  const meta={id:folderId,name:V5_FOLDER_NAME,mimeType:'application/vnd.google-apps.folder',trashed:false,shared:false,permissions:[{type:'user',role:'owner'}],appProperties:{vidaEnvironment:V5_FOLDER_MARKER,vidaCheckpoint:checkpointDigest},parents:['root']};
  const files=new Map([['old1',{id:'old1',name:'vida-plus-device-old1.json',mimeType:'application/json',parents:[sourceFolderId],raw}]]);
  const state={posts:0,afterPost:null,fail:false};
  const fetcher=async(url,opts={})=>{
    assert.equal(opts.headers.Authorization,'Bearer test');
    if(state.fail)return new Response('',{status:503});
    const u=new URL(url),id=u.pathname.split('/').at(-1);
    if(opts.method==='POST'){
      assert.ok(u.pathname.startsWith('/upload/'));
      const parts=opts.body.match(/\r\n\r\n([\s\S]*?)\r\n--[^\r]+/g);
      const m=JSON.parse(parts[0].slice(4).replace(/\r\n--[^\r]+$/,''));
      assert.deepEqual(m.parents,[folderId]);
      const raw=parts[1].slice(4).replace(/\r\n--[^\r]+$/,'');
      const fileId='new'+(++state.posts);files.set(fileId,{...m,id:fileId,raw});
      state.afterPost?.();return Response.json({id:fileId,name:m.name});
    }
    assert.ok(!opts.method||opts.method==='GET');
    if(u.searchParams.get('alt')==='media')return files.has(id)?new Response(files.get(id).raw):new Response('',{status:404});
    if(id===folderId)return Response.json(meta);
    if(id==='files'){
      const q=u.searchParams.get('q'),parent=q.match(/^'([^']+)'/)[1];
      let list=[...files.values()].filter(f=>f.parents.includes(parent));
      if(q.includes("name contains 'vida-plus-v5-'"))list=list.filter(f=>f.name.startsWith('vida-plus-v5-'));
      if(q.includes("name contains 'vida-plus-device-'"))list=list.filter(f=>f.name.startsWith('vida-plus-device-'));
      return Response.json({files:list.map(({raw,...m})=>m)});
    }
    return new Response('',{status:404});
  };
  const opts={checkpoint,checkpointDigest,folderId,fetcher,token:'test',cryptoProvider:webcrypto};
  return {opts,files,meta,state,raw,candidate:checkpoint.candidateRaw,guard:()=>createV5NamespaceGuard(opts),transport:()=>createIsolatedV5SimulationTransport({...opts,mode:'simulation',device:'dev'})};
}
test('isolated folder is pinned, owner-only and independent; no production authority',async()=>{
  const f=await fixture();assert.deepEqual(await f.guard().verify(),{verified:true,folderId:'new-v5',empty:true,activationAllowed:false,writerFreezeProven:false});
  for(const folderId of ['legacy','backup','pilot'])assert.throws(()=>createV5NamespaceGuard({...f.opts,folderId}),/independente/);
  assert.throws(()=>createIsolatedV5SimulationTransport({...f.opts,mode:'production',device:'dev'}),/produtivo/);
});
test('wrong name, missing marker, shared folder or nesting under old folder denied',async()=>{
  const f=await fixture();const original=structuredClone(f.meta);
  for(const change of [{name:'Vida+'},{appProperties:{}},{shared:true},{permissions:[]},{parents:['legacy']}]){
    Object.assign(f.meta,original,change);await assert.rejects(f.guard().verify(),/não verificado/);
  }
  assert.equal(f.state.posts,0);
});
test('new, changed or missing V4 replica blocks reads and writes',async()=>{
  for(const change of [f=>f.files.get('old1').raw+=' ',f=>f.files.delete('old1'),f=>f.files.set('old2',{...f.files.get('old1'),id:'old2',name:'vida-plus-device-old2.json'})]){
    const f=await fixture();change(f);await assert.rejects(f.transport().publish(f.candidate),/legado mudou|alterada/);assert.equal(f.state.posts,0);
  }
});
test('every unexpected destination file blocks, including old device files',async()=>{
  const f=await fixture();
  for(const name of ['vida-plus-device-a.json','unknown.json']){
    f.files.set('unexpected',{id:'unexpected',name,mimeType:'application/json',parents:['new-v5'],raw:f.raw});
    await assert.rejects(f.guard().verify(),/legado ou desconhecido/);
  }
});
test('only the pinned V5 candidate can seed an empty destination; subsequent writes stay separate',async()=>{
  const f=await fixture();await assert.rejects(f.transport().publish(f.candidate+' '),/Primeira gravação/);
  assert.equal(f.state.posts,0);
  const t=f.transport(),a=await t.publish(f.candidate);
  assert.equal((await t.observe())[0].fileId,a.fileId);
  assert.deepEqual(await t.observeLegacy(),[]);
  await t.publish(f.candidate,'dev:'+a.fileId);
  assert.equal(f.state.posts,2);assert.equal(f.files.get('old1').raw,f.raw);
});
test('change immediately after upload preserves receipt bytes and quarantines all later writes',async()=>{
  const f=await fixture(),t=f.transport();f.state.afterPost=()=>{f.files.get('old1').raw+=' '};
  await assert.rejects(t.publish(f.candidate),/quarentena/);assert.equal(f.state.posts,1);
  await assert.rejects(t.publish(f.candidate),/quarentena/);assert.equal(f.state.posts,1);assert.ok(f.files.has('new1'));
});
test('untrusted checkpoint digest or unreadable origin fails closed',async()=>{
  const f=await fixture();await assert.rejects(createV5NamespaceGuard({...f.opts,checkpointDigest:'a'.repeat(64)}).verify(),/alterado/);
  f.state.fail=true;await assert.rejects(f.transport().publish(f.candidate),/503/);assert.equal(f.state.posts,0);
});
test('a valid but unrelated V5 root cannot be adopted',async()=>{
  const f=await fixture(),raw=f.candidate+' ',d=await digest(raw,webcrypto);
  f.files.set('foreign',{id:'foreign',name:'vida-plus-v5-other-a.json',mimeType:'application/json',parents:['new-v5'],raw:JSON.stringify({format:'vida-v5-immutable-1',device:'other',parent:'',digest:d,raw})});
  await assert.rejects(f.transport().publish(f.candidate),/não ancorado/);assert.equal(f.state.posts,0);
});
test('integrated runtime joins a seeded isolated namespace and retains a local change if the old origin changes',async()=>{
  const {createV5LabRuntime}=await import('../www/js/vida-v5-runtime.mjs');
  const f=await fixture(),seed=f.transport();await seed.publish(f.candidate);
  const data=new Map([['vidaplus.v2','PRODUCTION-UNCHANGED']]);
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const runtime=createV5LabRuntime({storage,device:'other-device',exclusive:async(_k,fn)=>fn(),cryptoProvider:webcrypto});
  await runtime.initialize(f.raw);await runtime.migrate(0,true);
  const t=createIsolatedV5SimulationTransport({...f.opts,mode:'simulation',device:'other-device'});
  assert.equal((await runtime.syncDrive(t)).status,'synced');
  const d=runtime.get().db;d.settings.name='Rascunho local preservado';
  // Use the same ledger API for the edit; no writes to the legacy namespace.
  await runtime.saveLedger(runtime.previewLedger(d),true);
  const prior=JSON.stringify(runtime.get().db);
  f.files.get('old1').raw+=' ';
  const posts=f.state.posts;await assert.rejects(runtime.syncDrive(t),/alterada/);
  assert.equal(JSON.stringify(runtime.get().db),prior);assert.equal(f.state.posts,posts);
  assert.equal(data.get('vidaplus.v2'),'PRODUCTION-UNCHANGED');
});
test('durable bootstrap connects the actual guarded transport and exports full immutable history',async()=>{
  const {createV5CutoverController,CUTOVER_PREFIX}=await import('../www/js/v5-cutover-controller.mjs');
  const f=await fixture(),data=new Map([['vidaplus.v2',f.raw],['draft','preservado']]);
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{assert.ok(k.startsWith(CUTOVER_PREFIX));data.set(k,v)}};
  const opts={...f.opts,mode:'simulation',scenarioId:'integrated',storage,exclusive:async(_k,fn)=>fn(),readLegacyLocal:async()=>data.get('vidaplus.v2'),transport:f.transport()};
  const c=createV5CutoverController(opts);await c.prepare();const s=await c.resume(0);assert.equal(s.phase,'SEEDED');
  assert.equal(f.state.posts,1);await createV5CutoverController(opts).resume(s.revision);assert.equal(f.state.posts,1);
  await c.retire(s.revision,f.candidate);
  const archive=JSON.parse(await c.recoveryExport());assert.equal(JSON.parse(archive.remoteArchive).payload.files.length,1);
  assert.equal(archive.v5Export,f.candidate);assert.equal(data.get('vidaplus.v2'),f.raw);assert.equal(data.get('draft'),'preservado');
});
