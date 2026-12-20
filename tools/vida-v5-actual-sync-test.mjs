import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {actualOAuthStorage,createActualSync} from './vida-v5-actual-sync.mjs';
import {JSDOM} from 'jsdom';
import {canRefreshActualUI,createUIAdapter} from './vida-v5-app.mjs';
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

test('real view guard permits all clean areas while preserving only active drafts and reviews',()=>{
  const doc=new JSDOM('<dialog id="actual-ui-review"></dialog><div id="sheet-root"></div><div id="view-finance"><input data-close-account value="10,00"><input type="search" id="txn-search"><div id="panel" data-sync-draft="false"></div></div><div id="view-assistant"><input id="chat-input"></div><div id="view-tasks"><input id="quick-task-input"></div><div id="view-agenda"></div>').window.document;
  const ready=tab=>canRefreshActualUI(doc,tab);
  for(const tab of ['finance','assistant','tasks','agenda'])assert.equal(ready(tab),true);
  const close=doc.querySelector('[data-close-account]');close.value='20,00';assert.equal(ready('finance'),false);assert.equal(ready('agenda'),true);
  close.value=close.defaultValue;assert.equal(ready('finance'),true);
  const search=doc.querySelector('#txn-search');search.value='filtro';search.focus();assert.equal(ready('finance'),true);
  const panel=doc.querySelector('#panel');panel.dataset.syncDraft='true';assert.equal(ready('finance'),false);panel.dataset.syncDraft='false';
  const chat=doc.querySelector('#chat-input');chat.value='rascunho';assert.equal(ready('assistant'),false);chat.value='';chat.focus();assert.equal(ready('assistant'),false);assert.equal(canRefreshActualUI(doc,'assistant',{manual:true}),true);chat.value='rascunho';assert.equal(canRefreshActualUI(doc,'assistant',{manual:true}),false);chat.value='';chat.blur();assert.equal(ready('assistant'),true);
  const task=doc.querySelector('#quick-task-input');task.value='rascunho';assert.equal(ready('tasks'),false);task.value='';
  doc.querySelector('#actual-ui-review').setAttribute('open','');assert.equal(ready('agenda'),false);doc.querySelector('#actual-ui-review').removeAttribute('open');
  doc.querySelector('#sheet-root').append(doc.createElement('div'));assert.equal(ready('finance'),false);
});

test('manual and automatic reach the same Drive route from every clean area; drafts never upload or refresh',async()=>{
  const doc=new JSDOM('<dialog id="actual-ui-review"></dialog><div id="sheet-root"></div><div id="view-finance"><input data-close-account value=""><div id="panel" data-sync-draft="false"></div></div><div id="view-assistant"><input id="chat-input"></div><div id="view-tasks"><input id="quick-task-input"></div><div id="view-agenda"></div>').window.document;
  let tab='finance',state={revision:0},uploads=0,refreshes=0;
  const adapter=createUIAdapter({},state,async()=>true,()=>refreshes++);
  const runtime={get:()=>state,previewLedger(){},saveLedger(){},async syncDrive(){uploads++;state={revision:state.revision+1};return {status:'synced'}}};
  const controller=createActualSync({runtime,adapter,connection:{transport:{},valid:()=>true},ready:options=>canRefreshActualUI(doc,tab,options),schedule:()=>1,cancel:()=>{}});
  controller.auto.start();
  for(const area of ['finance','assistant','tasks','agenda']){
    tab=area;
    assert.equal((await controller.manual()).status,'synced');
    assert.equal((await controller.auto.tick()).status,'synced');
  }
  assert.equal(uploads,8);assert.equal(refreshes,8);
  for(const [area,selector] of [['finance','[data-close-account]'],['assistant','#chat-input'],['tasks','#quick-task-input']]){
    tab=area;const input=doc.querySelector(selector);input.value='rascunho';const before=uploads,priorRefresh=refreshes;
    assert.equal((await controller.auto.tick()).status,'skipped');
    assert.equal((await controller.manual()).status,'paused');
    assert.equal(input.value,'rascunho');assert.equal(uploads,before);assert.equal(refreshes,priorRefresh);
    input.value='';assert.equal((await controller.manual()).status,'synced');
  }
  tab='finance';doc.querySelector('#panel').dataset.syncDraft='true';
  assert.equal((await controller.manual()).status,'paused');assert.equal(uploads,11);
  assert.equal((await controller.auto.tick()).status,'skipped');
});

test('manual quarantine review exposes exact per-record choices only, never semantic or legacy conflicts',async()=>{
 const {buildDriveReview}=await import('./vida-v5-actual-sync.mjs');
 const local={record:{id:'test',amount:1200},tomb:null},remote={record:{id:'test',amount:1350},tomb:null};
 const path='record:["transactions","test"]',q={digest:'test-hash',conflicts:[{device:'a',path,local,remote}]};
 const plan=buildDriveReview({revision:5,quarantine:[q]});
 assert.deepEqual(plan,{rows:[{key:'a:'+path,path,local,remote}],digests:{a:'test-hash'},revision:5});
 assert.equal(buildDriveReview({revision:5,quarantine:[{...q,conflicts:[{device:'a',path:'invariants',message:'protected'}]}]}),null);
 assert.equal(buildDriveReview({revision:5,quarantine:[]}),null);
});
test('review dialog requires a deliberate choice and sends exact revision and digest, never auto-confirms',async()=>{
 const {mountActualSync}=await import('./vida-v5-actual-sync.mjs');
 const dom=new JSDOM('<div id="app"></div><button id="actual-oauth-disconnect"></button><section id="actual-sync-controls"><button id="actual-sync-now"></button><input type="checkbox" id="actual-sync-auto"><p id="actual-sync-status"></p><p id="actual-sync-last"></p></section>',{pretendToBeVisual:true});
 const doc=dom.window.document;dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
 const path='record:["tasks","task"]',local={record:{id:'task',title:'A'},tomb:null},remote={record:{id:'task',title:'B'},tomb:null};
 let state={revision:7,quarantine:[{digest:'test-hash',conflicts:[{device:'peer',path,local,remote}]}]},options=null;
 const runtime={get:()=>state,previewLedger(){},saveLedger(){},async syncDrive(_,opts){options=opts;state={revision:8,quarantine:[]};return {status:'synced'}}};
 const adapter=createUIAdapter({},state,async()=>true);
 mountActualSync(doc,{runtime,adapter,connection:{transport:{},valid:()=>true},canRefresh:()=>true,refresh:()=>{}});
 const review=[...doc.querySelectorAll('button')].find(b=>b.textContent==='Revisar conflito de sincronização');assert.equal(review.hidden,false);review.click();
 const dialog=doc.querySelector('dialog'),confirm=[...dialog.querySelectorAll('button')].find(b=>b.textContent==='Confirmar e sincronizar');
 assert.equal(dialog.open,true);assert.equal(confirm.disabled,true);assert.equal(options,null);
 const select=dialog.querySelector('select');select.value='remote';select.dispatchEvent(new dom.window.Event('change'));assert.equal(confirm.disabled,false);
 confirm.click();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(options,{retryCausal:true,choices:{['peer:'+path]:'remote'},reviewDigests:{peer:'test-hash'},reviewRevision:7});
 assert.equal(review.hidden,true);dom.window.close();
});

import {rememberVerifiedFolder,readVerifiedFolder,createDraftJournal,captureDraft,mountDraftJournal} from './vida-v5-offline.mjs';
test('offline identity only opens previously verified folder with existing V5 state; never creates new identity',()=>{
  const storage=memory(),a=actualOAuthStorage(storage,'folder-a',webcrypto),b=actualOAuthStorage(storage,'folder-b',webcrypto);
  assert.equal(readVerifiedFolder(storage),null);
  rememberVerifiedFolder(storage,'folder-a',a.device);assert.equal(readVerifiedFolder(storage),null);
  a.storage.setItem(LAB_PREFIX+a.device+'.state',JSON.stringify({revision:2,raw:JSON.stringify({version:5})}));
  assert.deepEqual(readVerifiedFolder(storage),{folder:'folder-a',device:a.device});
  rememberVerifiedFolder(storage,'folder-a',b.device);assert.equal(readVerifiedFolder(storage),null);
  assert.equal(storage.getItem('vidaplus.v2'),'original');
});
test('offline selection requires explicit click, remains tied to original folder without OAuth token',async()=>{
  const {prepareActualOAuth}=await import('./vida-v5-actual-sync.mjs');
  const storage=memory(),a=actualOAuthStorage(storage,'folder-a',webcrypto);
  a.storage.setItem(LAB_PREFIX+a.device+'.state',JSON.stringify({revision:1,raw:'{"version":5}'}));
  rememberVerifiedFolder(storage,'folder-a',a.device);
  const dom=new JSDOM('<section id="actual-oauth-setup"><input id="actual-oauth-client"><input id="actual-oauth-folder"><button id="actual-oauth-connect"></button><button id="actual-oauth-disconnect"></button><p id="actual-oauth-message"></p></section>');
  const doc=dom.window.document,p=prepareActualOAuth(doc,storage);
  doc.querySelector('#actual-oauth-setup button:last-child').click();
  const connection=await p;assert.equal(connection.device,a.device);assert.equal(connection.transport,null);assert.equal(connection.valid(),false);assert.equal(doc.getElementById('actual-oauth-folder').readOnly,true);
  assert.equal(storage.getItem('vidaplus.v2'),'original');dom.window.close();
});
test('draft journal isolates fields, keeps revisions and recovers after reload without modifying records',()=>{
  const storage=memory(),journal=createDraftJournal(storage,'drafts'),dom=new JSDOM('<div id="view-finance"><input id="amount" value="12,30"><input id="secret" type="password" value="never"><input type="file" id="file"><input type="search" id="search"><input data-close-account="bank" value="20"></div>');
  const doc=dom.window.document,root=doc.querySelector('#view-finance');
  assert.deepEqual(captureDraft(root).map(x=>x.field),['amount','saldo:bank']);
  let revision=1,counter=0;const stop=mountDraftJournal(doc,{journal,revision:()=>revision,tab:()=> 'finance',report:()=>{},uid:()=>String(++counter)});
  doc.querySelector('#amount').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  revision++;doc.querySelector('#amount').value='33';doc.querySelector('#amount').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  const reopened=createDraftJournal(storage,'drafts');assert.equal(reopened.list().length,2);assert.equal(reopened.list()[0].fields[0].value,'12,30');assert.equal(reopened.list()[1].fields[0].value,'33');
  reopened.discard('1');assert.equal(reopened.list().length,1);assert.equal(storage.getItem('vidaplus.v2'),'original');stop();dom.window.close();
});
test('draft limit and quota fail closed without deleting previous copies',()=>{
  const storage=memory(),journal=createDraftJournal(storage,'drafts',{max:1});
  const row={id:'one',revision:1,context:'task',fields:[{field:'title',value:'abc'}]};journal.save(row);
  assert.throws(()=>journal.save({...row,id:'two'}),/Limite/);assert.equal(journal.list()[0].id,'one');
  storage.setItem=()=>{throw Error('quota')};assert.throws(()=>journal.save({...row,context:'changed'}),/quota/);assert.equal(journal.list()[0].context,'task');
});
test('PWA only installs complete integrity-checked shell, serves exact static files, and retains foreign cache',async()=>{
  const {readFileSync}=await import('node:fs'),vm=await import('node:vm'),{createHash}=await import('node:crypto');
  const source=readFileSync(new URL('./vida-v5-sw.js',import.meta.url),'utf8'),events={},origin='https://example.test';
  const assets=vm.runInNewContext(source+'\nASSETS',{self:{addEventListener(){}}});
  const content=p=>p==='/'?'<html>Homologação HTTPS 1.9.0-rc.3</html>':'test '+p;
  const integrity=Object.fromEntries(assets.map(p=>[p,createHash('sha256').update(content(p)).digest('hex')]));
  const stores=new Map([['foreign-cache',new Map()],['vida-v5-homologacao-shell-1.8.16',new Map()]]);let fail=true;
  const caches={open:async k=>{if(!stores.has(k))stores.set(k,new Map());const m=stores.get(k);return {put:async(p,r)=>m.set(p,r),match:async p=>m.get(p)}},keys:async()=>[...stores.keys()],delete:async k=>stores.delete(k)};
  vm.runInNewContext(source.replace('const INTEGRITY=null;','const INTEGRITY='+JSON.stringify(integrity)+';'),{self:{location:{origin},addEventListener:(k,fn)=>events[k]=fn},caches,URL,Request,Response,Uint8Array,crypto:webcrypto,fetch:async req=>{const p=new URL(req.url).pathname;return new Response(fail&&p.endsWith('core.js')?'tampered':content(p),{headers:{'content-type':p==='/'?'text/html':p.endsWith('.js')||p.endsWith('.mjs')?'text/javascript':'text/plain'}})}});
  const run=k=>new Promise((resolve,reject)=>events[k]({waitUntil:p=>p.then(resolve,reject)}));
  await assert.rejects(run('install'),/Integridade/);assert.equal(stores.get('vida-v5-homologacao-shell-1.9.0-rc.3').size,0);
  fail=false;await run('install');assert.equal(stores.get('vida-v5-homologacao-shell-1.9.0-rc.3').size,assets.length);assert.equal(stores.has('vida-v5-homologacao-shell-1.8.16'),true);
  await run('activate');assert.equal(stores.has('foreign-cache'),true);assert.equal(stores.has('vida-v5-homologacao-shell-1.8.16'),false);
  let hit;events.fetch({request:new Request(origin+'/www/js/core.js'),respondWith:p=>hit=p});assert.equal(await(await hit).text(),content('/www/js/core.js'));
  hit=null;events.fetch({request:new Request('https://www.googleapis.com/drive/v3/files'),respondWith:p=>hit=p});assert.equal(hit,null);
  hit=null;events.fetch({request:new Request(origin+'/www/js/core.js?token=x'),respondWith:p=>hit=p});assert.equal(hit,null);
  // Query navigation must remain on the same installed shell, not mix releases.
  hit=null;events.fetch({request:{method:'GET',url:origin+'/?entrada=pwa',mode:'navigate'},respondWith:p=>hit=p});assert.equal(await(await hit).text(),content('/'));
  hit=null;events.fetch({request:{method:'GET',url:origin+'/?entrada=pwa',mode:'cors'},respondWith:p=>hit=p});assert.equal(hit,null);
});

test('RC3 detects invalid draft rows and duplicate IDs, never overwrites corrupted journal',()=>{
  const storage=memory(),journal=createDraftJournal(storage,'drafts'),valid={id:'one',revision:1,context:'task',fields:[{field:'title',value:'a'}]};
  for(const damaged of [[{id:'bad',revision:1,context:'task'}],[valid,valid],[{...valid,fields:[{field:'title',value:{private:'bad'}}]}]]){
    const raw=JSON.stringify(damaged);storage.setItem('drafts',raw);
    assert.throws(()=>journal.list(),/inválido/);assert.throws(()=>journal.save({...valid,id:'new'}),/inválido/);assert.throws(()=>journal.discard('one'),/inválido/);assert.equal(storage.getItem('drafts'),raw);
  }
});
