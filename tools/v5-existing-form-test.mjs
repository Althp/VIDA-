import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createV5LabRuntime} from '../www/js/vida-v5-runtime.mjs';
import {createV5OperationalRoutes} from '../www/js/vida-v5-operations.mjs';
import {cardId,invoiceId} from '../www/js/schema-v5.mjs';
import {syntheticV4} from './vida-v5-lab.mjs';

const files=['core','finance','agenda','tasks','home','assistant','sync','main'];
const lock=()=>async(_name,fn)=>fn();
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)}};
async function setup(){
  const storage=memory(),runtime=createV5LabRuntime({storage,device:'test',exclusive:lock(),cryptoProvider:webcrypto});
  await runtime.initialize(JSON.stringify(syntheticV4()));
  await runtime.migrate(0,true,{confirmedAccountIds:['demo-card']});
  const dom=new JSDOM(readFileSync(new URL('../www/index.html',import.meta.url),'utf8'),{url:'http://localhost/',runScripts:'dangerously',pretendToBeVisual:true});
  const {window}=dom,doc=window.document;
  window.scrollTo=()=>{};window.matchMedia=()=>({matches:false,addListener(){},addEventListener(){}});
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  for(const f of files){const script=doc.createElement('script');script.textContent=readFileSync(new URL('../www/js/'+f+'.js',import.meta.url),'utf8');doc.body.append(script)}
  await new Promise(resolve=>{if(doc.readyState==='complete')resolve();else window.addEventListener('load',resolve,{once:true})});
  window.vidaV5Candidate=createV5OperationalRoutes(runtime);
  window.candidateDB=runtime.get().db;window.eval('db=candidateDB');
  const open=()=>{window.eval("openTransactionSheet({type:'expense'})");doc.getElementById('tx-amount').value='12,34';doc.getElementById('tx-acc').value='demo-bank'};
  const wait=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5))}throw Error('commit timeout')};
  return {runtime,window,doc,open,wait,finish:()=>window.close(),storage};
}
test('published transaction form routes synthetic V5 through guarded async commit',async()=>{
  const s=await setup();try{
    const count=s.runtime.get().db.transactions.length;s.open();
    s.doc.getElementById('tx-save').click();
    await s.wait(()=>s.runtime.get().db.transactions.length===count+1);
    assert.equal(s.runtime.get().db.transactions.at(-1).amount,1234);
    assert.equal(s.storage.getItem('vidaplus.v2'),null);
    s.doc.querySelector('#toast-root .toast-btn')?.click();
    await s.wait(()=>s.runtime.get().db.transactions.length===count);
    assert.equal(s.storage.getItem('vidaplus.v2'),null);
  }finally{s.finish()}
});
test('failed V5 persistence restores form data and does not announce success',async()=>{
  const s=await setup();try{
    const count=s.runtime.get().db.transactions.length;
    s.window.vidaV5Candidate={...s.window.vidaV5Candidate,confirm:async()=>{throw Error('quota')}};
    s.open();s.doc.getElementById('tx-save').click();
    await s.wait(()=>s.doc.getElementById('tx-save')?.disabled===false);
    assert.equal(s.runtime.get().db.transactions.length,count);
    assert.equal(s.window.eval('db.transactions.length'),count);
    assert.ok(s.doc.getElementById('tx-save'));
  }finally{s.finish()}
});
test('stale finance form cannot overwrite a newer V5 operation',async()=>{
  const s=await setup();try{
    s.open();
    const latest=s.runtime.get().db;latest.tasks.push({id:'new-task',title:'Outra operação'});
    await s.runtime.saveLedger(s.runtime.previewLedger(latest),true);
    s.doc.getElementById('tx-save').click();
    await s.wait(()=>s.doc.getElementById('tx-save')?.disabled===false);
    assert.equal(s.runtime.get().db.tasks.at(-1).id,'new-task');
    assert.equal(s.window.eval('db.tasks.at(-1).id'),'new-task');
    assert.equal(s.runtime.get().db.transactions.length,7);
  }finally{s.finish()}
});
test('published edit and delete buttons use guarded V5 path for synthetic data',async()=>{
  const s=await setup();try{
    s.window.candidateEditId='demo-pay-1';
    s.window.eval('openTransactionSheet({id:candidateEditId})');
    s.doc.getElementById('tx-amount').value='301,00';
    s.doc.getElementById('tx-save').click();
    await s.wait(()=>s.runtime.get().db.transactions.find(t=>t.id==='demo-pay-1').amount===30100);
    s.window.eval('openTransactionSheet({id:candidateEditId})');
    s.doc.getElementById('tx-del').click();s.doc.querySelector('[data-confirm]').click();
    await s.wait(()=>!s.runtime.get().db.transactions.some(t=>t.id==='demo-pay-1'));
    assert.equal(s.storage.getItem('vidaplus.v2'),null);
  }finally{s.finish()}
});
test('existing finance form cannot edit a transaction linked to a V5 invoice',async()=>{
  const s=await setup();try{
    const card=cardId('demo-card'),asOf='2026-12-18';
    let p=s.runtime.preview('card',{type:'terms',cardId:card,terms:{effectiveCycle:'2026-12',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include'}},asOf);
    await s.runtime.confirm(p,true);
    p=s.runtime.preview('invoice',{type:'generate',cardId:card,competence:'2026-12'},asOf);await s.runtime.confirm(p,true);
    p=s.runtime.preview('invoice',{type:'link-item',invoiceId:invoiceId(card,'2026-12'),transactionId:'demo-single',purchaseDate:asOf},asOf);
    await s.runtime.confirm(p,true);
    s.window.candidateDB=s.runtime.get().db;s.window.eval('db=candidateDB');
    s.window.eval("openTransactionSheet({id:'demo-single'})");
    s.doc.getElementById('tx-amount').value='700,00';s.doc.getElementById('tx-save').click();
    await s.wait(()=>s.doc.getElementById('tx-save')?.disabled===false);
    assert.equal(s.runtime.get().db.transactions.find(t=>t.id==='demo-single').amount,60000);
    assert.equal(s.storage.getItem('vidaplus.v2'),null);
  }finally{s.finish()}
});
test('manual card payment form waits for V5 commit and keeps a single transfer',async()=>{
  const s=await setup();try{
    const count=s.runtime.get().db.transactions.length;
    s.window.eval('openCardPaymentSheet()');
    s.doc.getElementById('afr-origin').value='demo-bank';
    s.doc.getElementById('afr-dest').value='demo-card';
    s.doc.getElementById('afr-amount').value='300,00';
    s.doc.getElementById('afr-date').value='2026-12-18';
    s.doc.getElementById('afr-amount').dispatchEvent(new s.window.Event('input',{bubbles:true}));
    s.doc.getElementById('afr-similar').checked=true;
    s.doc.getElementById('afr-similar').dispatchEvent(new s.window.Event('change',{bubbles:true}));
    assert.equal(s.doc.getElementById('afr-confirm').disabled,false,s.doc.getElementById('afr-preview').textContent);
    s.doc.getElementById('afr-confirm').click();
    await s.wait(()=>s.runtime.get().db.transactions.length===count+1);
    const tx=s.runtime.get().db.transactions.at(-1);
    assert.equal(tx.type,'transfer');assert.equal(tx.amount,30000);
    assert.equal(s.storage.getItem('vidaplus.v2'),null);
  }finally{s.finish()}
});
test('unmigrated published chat refuses V5 writes without a false success',async()=>{
  const s=await setup();try{
    const original=s.runtime.get().db.transactions.length;
    s.window.eval("sendChat('gastei 50 no mercado')");
    assert.equal(s.runtime.get().db.transactions.length,original);
    assert.equal(s.window.eval('db.chat.length'),0);
    assert.match(s.doc.getElementById('toast-root').textContent,/homologação/);
  }finally{s.finish()}
});
