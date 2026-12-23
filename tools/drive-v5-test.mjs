import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createDriveV5Transport} from '../www/js/drive-v5.mjs';
import {syntheticInvoices} from './invoices-lab.mjs';
import {prepareMigration,CARD_COLLECTIONS} from '../www/js/schema-v5.mjs';
function labV4(){const d=syntheticInvoices();d.version=4;for(const key of CARD_COLLECTIONS){delete d[key];delete d.meta.sync.tombstones[key]}return d}

function fakeDrive(){
  const files=new Map();let counter=0,fail=false;
  const fetcher=async(url,options={})=>{
    if(!String(options.headers?.Authorization||'').startsWith('Bearer '))return new Response('',{status:401});
    if(fail)return new Response('',{status:503});
    const target=new URL(url),id=target.pathname.split('/').at(-1);
    if(target.pathname.endsWith('/files')&&options.method==='POST'){
      const parts=options.body.match(/\r\n\r\n([\s\S]*?)\r\n--[^\r]+/g);
      assert.equal(parts?.length,2);
      const metadata=JSON.parse(parts[0].slice(4).replace(/\r\n--[^\r]+$/,''));
      const raw=parts[1].slice(4).replace(/\r\n--[^\r]+$/,'');
      const fileId='file'+(++counter);files.set(fileId,{...metadata,raw,id:fileId});
      return Response.json({id:fileId,name:metadata.name});
    }
    if(target.pathname.endsWith('/files'))return Response.json({files:[...files.values()].map(({id,name,mimeType,parents})=>({id,name,mimeType,parents}))});
    if(target.searchParams.get('alt')==='media')return files.has(id)?new Response(files.get(id).raw):new Response('',{status:404});
    return new Response('',{status:404});
  };
  return {files,fetcher,fail:flag=>{fail=flag}};
}
test('real Drive HTTP shape: immutable per-device uploads and verified readback',async()=>{
  const drive=fakeDrive(),v4=JSON.stringify(labV4());
  const plan=await prepareMigration(v4,{cryptoProvider:webcrypto,confirmedAccountIds:['demo-card']});
  const raw=JSON.stringify(plan.db);
  const a=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  const b=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'b',cryptoProvider:webcrypto});
  assert.deepEqual(await a.observe(),[]);
  const first=await a.publish(raw);
  assert.equal((await b.observe())[0].digest,first.digest);
  const second=await a.publish(raw,'a:'+first.fileId);
  assert.equal((await b.observe()).length,1);
  assert.equal((await b.observe())[0].fileId,second.fileId);
  drive.files.set('legacy',{id:'legacy',name:'vida-plus-device-old.json',mimeType:'application/json',parents:['folder'],raw:v4});
  assert.equal((await b.observeLegacy())[0].fileId,'legacy');
  drive.fail(true);await assert.rejects(b.publish(raw),/HTTP 503/);
});
test('duplicate or forked immutable histories block subsequent writes',async()=>{
  const drive=fakeDrive(),plan=await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto});
  const raw=JSON.stringify(plan.db),a=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  await a.publish(raw);
  const head=[...drive.files.values()][0];
  drive.files.set('fork',{...head,id:'fork',name:'vida-plus-v5-a-fork.json',raw:JSON.stringify({...JSON.parse(head.raw),digest:'wrong'})});
  await assert.rejects(a.observe(),/inválido/);
});

test('homologation folder must be explicitly marked and token cannot be reused after expiry',async()=>{
  const {createHomologationDrive}=await import('./vida-v5-oauth.mjs');
  let now=1000,posts=0;
  const fetcher=async(url,opts)=>{
    assert.equal(opts.headers.Authorization,'Bearer test');
    if(opts.method==='POST'){posts++;const data=JSON.parse(opts.body);assert.match(data.name,/HOMOLOGACAO V5/);assert.equal(data.appProperties.vidaEnvironment,'vida-v5-homologacao-1');return Response.json({id:'test-folder'})}
    const id=new URL(url).pathname.split('/').at(-1);
    return Response.json({id,name:id==='test-folder'?'VIDA+ HOMOLOGACAO V5 - abc':'Vida+',mimeType:'application/vnd.google-apps.folder',trashed:false,appProperties:{vidaEnvironment:'vida-v5-homologacao-1'}});
  };
  const lab=createHomologationDrive({fetcher,token:'test',expiresAt:10000,now:()=>now,cryptoProvider:webcrypto});
  await assert.rejects(lab.verify('production-folder'),/homologação/);
  assert.equal(await lab.createFolder(),'test-folder');assert.equal(posts,1);
  now=9999;await assert.rejects(lab.verify('test-folder'),/expirada/);assert.equal(posts,1);
});
test('snapshot retention stops new uploads at policy limit without deleting history',async()=>{
  const {V5_SNAPSHOT_LIMIT}=await import('../www/js/drive-v5.mjs');
  const drive=fakeDrive(),p=await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto});
  const raw=JSON.stringify(p.db),transport=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  // Use a list-only fixture to prove the retention report cannot delete.
  for(let i=0;i<V5_SNAPSHOT_LIMIT;i++)drive.files.set('f'+i,{id:'f'+i,name:'vida-plus-v5-a-'+i+'.json',mimeType:'application/json',parents:['folder'],raw:'corrupt'});
  assert.deepEqual(await transport.retention(),{count:500,warning:true,blocked:true,limit:500,policy:'retain-all'});
  await assert.rejects(transport.publish(raw),/Limite de retenção/);assert.equal(drive.files.size,500);
});

import {createV5LabRuntime} from '../www/js/vida-v5-runtime.mjs';
import {canonical,digest} from '../www/js/schema-v5.mjs';
const tx={id:'audit-expense',type:'expense',accountId:'demo-bank',date:'2026-12-20',amount:1200,note:'Fictício'};
async function causalLab(){
  const drive=fakeDrive(),devices=[],transports=[],storages=[];
  for(const device of ['a','b','c']){
    const data=new Map([['vidaplus.v2','PRODUCTION-UNCHANGED']]);
    const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
    let busy=false;const exclusive=async(_,fn)=>{assert.equal(busy,false);busy=true;try{return await fn()}finally{busy=false}};
    const runtime=createV5LabRuntime({storage,device,exclusive,cryptoProvider:webcrypto});
    await runtime.initialize(JSON.stringify(labV4()));await runtime.migrate(0,true,{confirmedAccountIds:['demo-card']});
    devices.push(runtime);storages.push(storage);
    transports.push(createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device,cryptoProvider:webcrypto}));
  }
  const change=async(i,fn)=>{const d=devices[i].get().db;fn(d);await devices[i].saveLedger(devices[i].previewLedger(d),true)};
  const sync=(i,opts)=>devices[i].syncDrive(transports[i],opts);
  const confirm=async(i,opts)=>assert.equal((await sync(i,opts)).status,'synced');
  const get=i=>devices[i].get().db.transactions.find(t=>t.id===tx.id);
  const create=async()=>{await change(0,d=>d.transactions.push(tx));await confirm(0);await confirm(1)};
  const checkIsolation=()=>storages.forEach(s=>assert.equal(s.getItem('vidaplus.v2'),'PRODUCTION-UNCHANGED'));
  return {drive,devices,transports,storages,change,sync,confirm,get,create,checkIsolation};
}
test('causal sequential edit returns to creator without extra handshake, then converges on third device',async()=>{
  const x=await causalLab();await x.create();
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1350);await x.confirm(1);await x.confirm(0);
  assert.equal(x.get(0).amount,1350);await x.confirm(2);assert.equal(x.get(2).amount,1350);
  await x.confirm(1);await x.confirm(0);const count=x.drive.files.size;
  for(let j=0;j<3;j++)for(let i=0;i<3;i++)await x.confirm(i);
  assert.equal(x.drive.files.size,count,'no endless acknowledgement uploads');
  x.checkIsolation();
});
test('causal delete propagates without resurrection and explicitly reviewed backup recovery converges',async()=>{
  const x=await causalLab();await x.create();
  await x.devices[1].backup();const key=x.devices[1].backupList().at(-1).key;
  await x.change(1,d=>{d.transactions=d.transactions.filter(t=>t.id!==tx.id)});await x.confirm(1);await x.confirm(0);await x.confirm(2);
  for(let i=0;i<3;i++){assert.equal(x.get(i),undefined);assert.ok(x.devices[i].get().db.meta.sync.tombstones.transactions[tx.id]);}
  const p=await x.devices[1].previewRecovery(key,[{key:'transactions',id:tx.id}]);await x.devices[1].saveLedger(p,true);
  await x.confirm(1);await x.confirm(0);await x.confirm(2);
  for(let i=0;i<3;i++){assert.equal(x.get(i).amount,1200);assert.equal(x.devices[i].get().db.meta.sync.tombstones.transactions[tx.id],undefined);}
  x.checkIsolation();
});
test('genuine simultaneous edit stays quarantined and only explicit reviewed choice resolves it',async()=>{
  const x=await causalLab();await x.create();await x.confirm(0);
  await x.change(0,d=>d.transactions.find(t=>t.id===tx.id).amount=1300);
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1400);
  await x.confirm(0);const n=x.drive.files.size;
  const result=await x.sync(1);assert.equal(result.status,'quarantined');assert.equal(x.get(1).amount,1400);assert.equal(x.drive.files.size,n);
  const q=x.devices[1].get().quarantine[0];await assert.rejects(x.sync(1,{retryCausal:true}),/revisão explícita|Quarentena pendente/);
  assert.equal(x.drive.files.size,n);
  const path=result.conflicts.find(c=>c.path.startsWith('record:')).path;
  await x.confirm(1,{choices:{['a:'+path]:'remote'},reviewDigests:{a:q.digest}});
  assert.equal(x.get(1).amount,1300);assert.equal(x.devices[1].get().quarantine.length,0);
  assert.ok((await x.devices[1].retention()).snapshots.some(s=>s.kinds.includes('reviewed-drive')));
  x.checkIsolation();
});
test('legacy immutable-1 raw history is readable and proves a previously observed exact stamped version',async()=>{
  const x=await causalLab();await x.create();
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1350);await x.confirm(1);
  // Reproduce historical immutable-1 files from before causal receipts.
  for(const file of x.drive.files.values()){const item=JSON.parse(file.raw);delete item.observed;delete item.causalDigest;file.raw=JSON.stringify(item)}
  await x.confirm(0);assert.equal(x.get(0).amount,1350);x.checkIsolation();
});
test('manual recheck releases an existing false quarantine only with exact proven versions, retaining archive',async()=>{
  const x=await causalLab();await x.create();
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1350);await x.confirm(1);
  // Emulate the older client, which received only heads, not history.
  const old={...x.transports[0],observe:async()=> (await x.transports[0].observe()).map(({history,observed,causalDigest,...h})=>h)};
  const result=await x.devices[0].syncDrive(old);assert.equal(result.status,'quarantined');const q=x.devices[0].get().quarantine[0];
  await assert.rejects(x.sync(0),/Quarentena pendente/);
  await x.confirm(0,{retryCausal:true});assert.equal(x.get(0).amount,1350);
  assert.equal(x.devices[0].get().quarantine.length,0);
  assert.ok((await x.devices[0].retention()).snapshots.some(s=>s.digest===q.digest&&s.kinds.includes('reviewed-drive')));x.checkIsolation();
});
test('causal receipt tampering or missing ancestor blocks all writes without removing history',async()=>{
  const x=await causalLab();await x.create();const entries=[...x.drive.files.values()];
  const b=entries.find(f=>JSON.parse(f.raw).device==='b');const item=JSON.parse(b.raw);assert.ok(item.observed.length);
  item.observed[0].digest='0'.repeat(64);b.raw=JSON.stringify(item);
  const count=x.drive.files.size;await assert.rejects(x.sync(0),/Recibo causal/);assert.equal(x.drive.files.size,count);
  item.causalDigest=await digest(canonical({device:item.device,parent:item.parent,digest:item.digest,observed:item.observed}),webcrypto);b.raw=JSON.stringify(item);
  await assert.rejects(x.sync(0),/Ancestral causal/);assert.equal(x.drive.files.size,count);x.checkIsolation();
});
test('offline local edit survives network failure and commits with causal acknowledgement on retry',async()=>{
  const x=await causalLab();await x.create();await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1450);
  x.drive.fail(true);await assert.rejects(x.sync(1),/HTTP 503/);assert.equal(x.get(1).amount,1450);
  x.drive.fail(false);await x.confirm(1);await x.confirm(0);assert.equal(x.get(0).amount,1450);x.checkIsolation();
});
test('fresh device converges regardless of Drive listing order and rejects stale device resurrection',async()=>{
  const x=await causalLab();await x.create();await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1500);await x.confirm(1);
  const reversed=[...x.drive.files.entries()].reverse();x.drive.files.clear();for(const pair of reversed)x.drive.files.set(...pair);
  await x.confirm(2);assert.equal(x.get(2).amount,1500);
  await x.change(2,d=>{d.transactions=d.transactions.filter(t=>t.id!==tx.id)});await x.confirm(2);
  await x.confirm(0);await x.confirm(1);
  for(let i=0;i<3;i++)assert.equal(x.get(i),undefined);x.checkIsolation();
});
test('concurrent edit versus deletion remains a genuine conflict; reviewed stale revision cannot overwrite',async()=>{
  const x=await causalLab();await x.create();await x.confirm(0);
  await x.change(0,d=>{d.transactions=d.transactions.filter(t=>t.id!==tx.id)});
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1600);
  await x.confirm(0);const result=await x.sync(1);assert.equal(result.status,'quarantined');
  const state=x.devices[1].get(),q=state.quarantine[0],path=result.conflicts.find(c=>c.path.startsWith('record:')).path;
  const choices={['a:'+path]:'remote'},reviewDigests={a:q.digest};
  await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1700);
  const count=x.drive.files.size;
  await assert.rejects(x.sync(1,{choices,reviewDigests,reviewRevision:state.revision}),/desatualizada/);
  await assert.rejects(x.sync(1,{choices,reviewDigests,reviewRevision:x.devices[1].get().revision}),/Conflito local ou remoto alterado/);
  assert.equal(x.get(1).amount,1700);assert.equal(x.drive.files.size,count);x.checkIsolation();
});
test('Drive checkpoint exports exact V5 chain and legacy bytes, independently verifies and never removes files',async()=>{
 const {verifyDriveCheckpoint}=await import('../www/js/drive-v5.mjs');
 const x=await causalLab();await x.create();await x.change(1,d=>d.transactions.find(t=>t.id===tx.id).amount=1350);await x.confirm(1);
 const v4=JSON.stringify(labV4());x.drive.files.set('legacy',{id:'legacy',name:'vida-plus-device-old.json',mimeType:'application/json',parents:['folder'],raw:v4});
 const before=JSON.stringify([...x.drive.files]);const raw=await x.transports[0].exportCheckpoint(),checked=await verifyDriveCheckpoint(raw,webcrypto);
 assert.equal(checked.verified,true);assert.equal(checked.snapshotCount,x.drive.files.size-1);assert.equal(checked.legacyCount,1);assert.equal(checked.pruneAuthorized,false);
 const parsed=JSON.parse(raw);for(const item of parsed.payload.files)assert.equal(item.bytes,x.drive.files.get(item.fileId).raw);
 assert.equal(JSON.stringify([...x.drive.files]),before);
 parsed.payload.files.pop();await assert.rejects(verifyDriveCheckpoint(JSON.stringify(parsed),webcrypto),/adulterado/);
});
test('checkpoint with recomputed outer hash still rejects missing causal ancestors and false head claims',async()=>{
 const {verifyDriveCheckpoint}=await import('../www/js/drive-v5.mjs');
 const x=await causalLab();await x.create();const raw=await x.transports[0].exportCheckpoint();
 for(const mutate of [p=>p.files.shift(),p=>p.heads.pop(),p=>p.files.push(p.files[0])]){
   const a=JSON.parse(raw);mutate(a.payload);a.digest=await digest(a.payload,webcrypto);
   await assert.rejects(verifyDriveCheckpoint(JSON.stringify(a),webcrypto));
 }
});
test('Drive checkpoint fails closed if the remote listing changes during the two read-only scans',async()=>{
 const x=await causalLab();await x.create();let lists=0;const drive=x.drive;
 const fetcher=async(url,options)=>{
   const u=new URL(url);
   if(u.pathname.endsWith('/files')&&options.method!=='POST'&&u.searchParams.get('q')?.includes('vida-plus-v5-')&&++lists===2){
     await x.change(1,d=>d.tasks.push({id:'mid-audit',title:'Alteração externa'}));await x.confirm(1);
   }
   return drive.fetcher(url,options);
 };
 const t=createDriveV5Transport({fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
 await assert.rejects(t.exportCheckpoint(),/Histórico mudou/);
});

test('invalid local V5 ledger never reaches Drive upload or poisons its history',async()=>{
 const drive=fakeDrive(),plan=await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto});
 const transport=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
 const negative=structuredClone(plan.db);negative.transactions[0].amount=-100;
 await assert.rejects(transport.publish(JSON.stringify(negative)),/Lançamento legado/);
 const tomb=structuredClone(plan.db);tomb.meta.sync.tombstones.transactions[tomb.transactions[0].id]={at:1,device:'a'};
 await assert.rejects(transport.publish(JSON.stringify(tomb)),/simultâneos/);
 assert.equal(drive.files.size,0);assert.deepEqual(await transport.observe(),[]);
});

test('RC3 rejects malformed reserved V5/V4 files without silently omitting or uploading',async()=>{
  const drive=fakeDrive(),a=createDriveV5Transport({fetcher:drive.fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  const raw=JSON.stringify((await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto})).db);
  for(const [name,mimeType,parents] of [['vida-plus-v5-broken.json','text/plain',['folder']],['vida-plus-v5-broken','application/json',['folder']],['vida-plus-v5-broken.json','application/json',['foreign']]]){
    drive.files.set('broken',{id:'broken',name,mimeType,parents,raw:'bad'});
    await assert.rejects(a.observe(),/namespace reservado/);await assert.rejects(a.publish(raw),/namespace reservado/);assert.equal(drive.files.size,1);
  }
  drive.files.clear();drive.files.set('old',{id:'old',name:'vida-plus-device-old.json',mimeType:'text/plain',parents:['folder'],raw:'bad'});
  await assert.rejects(a.observeLegacy(),/namespace reservado/);
});
test('RC3 rejects duplicate metadata across pages and oversized snapshots before any upload',async()=>{
  const raw=JSON.stringify((await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto})).db);
  let calls=0,uploads=0;const file={id:'dupe',name:'vida-plus-v5-a.json',mimeType:'application/json',parents:['folder']};
  const fetcher=async(url,opts={})=>{if(opts.method==='POST')uploads++;calls++;return Response.json({files:[file],...(!new URL(url).searchParams.has('pageToken')?{nextPageToken:'next'}:{})})};
  const t=createDriveV5Transport({fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  await assert.rejects(t.observe(),/duplicado/);assert.equal(calls,2);
  await assert.rejects(t.publish(raw+' '.repeat(32*1024*1024)),/limite de memória/);assert.equal(uploads,0);assert.equal(calls,2);
});

test('RC3 rechecks retention after concurrent growth, stops before media reads or upload',async()=>{
  const raw=JSON.stringify((await prepareMigration(JSON.stringify(labV4()),{cryptoProvider:webcrypto})).db);
  let lists=0,other=0;
  const fetcher=async(url,opts={})=>{
    if(opts.method==='POST'||!new URL(url).pathname.endsWith('/files')){other++;throw Error('unexpected network')}
    const count=++lists===1?499:500;
    return Response.json({files:Array.from({length:count},(_,i)=>({id:'f'+i,name:'vida-plus-v5-file'+i+'.json',mimeType:'application/json',parents:['folder']}))});
  };
  const t=createDriveV5Transport({fetcher,token:'test',folderId:'folder',device:'a',cryptoProvider:webcrypto});
  await assert.rejects(t.publish(raw),/Limite de retenção/);assert.equal(lists,2);assert.equal(other,0);
});
