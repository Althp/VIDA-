import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {actualOAuthStorage,createActualSync} from './vida-v5-actual-sync.mjs';
import {createUIAdapter} from './vida-v5-app.mjs';
import {requestLabToken} from './vida-v5-oauth.mjs';
import {LAB_PREFIX} from '../www/js/vida-v5-runtime.mjs';
const memory=()=>{const m=new Map([['vidaplus.v2','original']]);return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('actual OAuth storage is per folder and stable per browser, rejects production and foreign namespaces',()=>{
  const s=memory(),a=actualOAuthStorage(s,'folder-a',webcrypto),b=actualOAuthStorage(s,'folder-b',webcrypto);
  assert.notEqual(a.device,b.device);assert.equal(actualOAuthStorage(s,'folder-a',webcrypto).device,a.device);
  const k=LAB_PREFIX+a.device+'.state';a.storage.setItem(k,'synthetic');assert.equal(a.storage.getItem(k),'synthetic');
  assert.throws(()=>a.storage.setItem('vidaplus.v2','bad'),/homologação/);
  assert.throws(()=>b.storage.getItem(k),/homologação/);assert.equal(s.getItem('vidaplus.v2'),'original');
});
test('OAuth rejects production client and invalid or denied scope; accepts only verified drive.file in memory',async()=>{
  const client='test.apps.googleusercontent.com',scope='https://www.googleapis.com/auth/drive.file';
  const googleFor=response=>({accounts:{oauth2:{initTokenClient:opts=>{assert.equal(opts.scope,scope);assert.equal(opts.client_id,client);return {requestAccessToken:()=>opts.callback(response)}}}}});
  await assert.rejects(requestLabToken('689707352597-sghfbvmq5gdts91fjbkfnllm6sk362lk.apps.googleusercontent.com',googleFor({})),/produção/);
  await assert.rejects(requestLabToken(client,googleFor({error:'access_denied'})),/negada/);
  await assert.rejects(requestLabToken(client,googleFor({access_token:'fake',expires_in:3600,scope:'profile'})),/inválida/);
  const auth=await requestLabToken(client,googleFor({access_token:'fake',expires_in:3600,scope}));assert.equal(auth.token,'fake');assert.ok(auth.expiresAt>Date.now());
});
test('manual and automatic use same adapter, update revision after failure, and pause on conflicts/expiry',async()=>{
  let state={revision:1},calls=0,ready=true,valid=true,outcome='synced',release,callback;
  const runtime={get:()=>state,previewLedger(){},saveLedger(){},async syncDrive(){
    calls++;state={revision:state.revision+1};
    if(outcome==='fail')throw Error('503');
    if(outcome==='wait')await new Promise(r=>release=r);
    return {status:outcome==='wait'?'synced':outcome};
  }};
  const adapter=createUIAdapter({},state,async()=>true),reports=[];
  const c=createActualSync({runtime,adapter,connection:{transport:{},valid:()=>valid},ready:()=>ready,report:r=>reports.push(r.status),schedule:fn=>{callback=fn;return 1},cancel:()=>{}});
  assert.equal((await c.auto.tick()).status,'skipped');c.auto.start();assert.ok(callback);
  ready=false;assert.equal((await c.auto.tick()).status,'skipped');ready=true;
  outcome='wait';const pending=c.auto.tick();assert.equal(adapter.busy(),true);
  assert.equal((await c.auto.tick()).status,'skipped');await assert.rejects(c.manual(),/andamento/);release();await pending;assert.equal(adapter.revision(),2);
  outcome='fail';assert.equal((await c.auto.tick()).status,'paused');assert.equal(adapter.revision(),3);assert.equal((await c.auto.tick()).status,'skipped');
  outcome='synced';assert.equal((await c.manual()).status,'synced');assert.equal(adapter.revision(),4);
  outcome='quarantined';assert.equal((await c.auto.tick()).status,'quarantined');assert.equal((await c.auto.tick()).status,'skipped');
  valid=false;assert.equal((await c.manual()).status,'paused');assert.equal(calls,4);assert.deepEqual(reports,['synced','paused','synced','quarantined','paused']);
});
