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
