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
