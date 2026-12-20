import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {createV5LabRuntime,LAB_PREFIX} from '../www/js/vida-v5-runtime.mjs';
import {syntheticMigrationV4} from '../www/js/migration-rc2.mjs';
import {inspectReleaseReadiness,READINESS_VERSION} from '../www/js/release-readiness.mjs';
import {mountRC3Panel} from './vida-v5-rc3-panel.mjs';
const env={secure:true,locks:true,crypto:true,workerControlled:true};
const journal={list:()=>[{field:'secret-draft-content'}]};
const row=(r,id)=>r.gates.find(g=>g.id===id);
async function fixture(){
  const m=new Map([['vidaplus.v2','real-preserved']]),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
  const runtime=createV5LabRuntime({storage,device:'rc3-device',exclusive:async(_,fn)=>fn(),cryptoProvider:webcrypto});
  await runtime.initialize(syntheticMigrationV4());await runtime.migrate(0,true);
  const run=(options={})=>inspectReleaseReadiness({runtime,journal,environment:env,cryptoProvider:webcrypto,...options});
  return {m,storage,runtime,run};
}
test('all local RC3 diagnostics are read-only, no personal rows, no automatic release',async()=>{
  const {m,run}=await fixture(),before=[...m],r=await run();
  assert.equal(r.version,READINESS_VERSION);assert.equal(r.decision,'NO-GO');assert.equal(r.activationAllowed,false);assert.equal(r.distributionAllowed,false);
  assert(r.gates.filter(g=>g.scope==='technical').every(g=>g.status==='pass'));
  assert(r.gates.filter(g=>g.scope!=='technical').every(g=>g.status==='pending'));
  assert.deepEqual([...m],before);assert(!JSON.stringify(r).includes('secret-draft-content'));assert(!JSON.stringify(r).includes('income-1'));assert(!JSON.stringify(r).includes('rc3-device'));
});
test('technical pass cannot be converted to release by supplied physical approvals',async()=>{
  const {run}=await fixture();const r=await run({approval:true,physical:true,gates:[{id:'activation-authorization',status:'pass'}]});
  assert.equal(row(r,'activation-authorization').status,'pending');assert.equal(row(r,'physical-rc1').status,'pending');assert.equal(row(r,'physical-rc2').status,'pending');assert.equal(r.activationAllowed,false);
});
test('corrupt backup blocks archive, rollback and recovery diagnostics without replacing any bytes',async()=>{
  const {run,m,runtime}=await fixture();const item=runtime.backupList()[0];m.set(item.key,'corrupt');const before=[...m],r=await run();
  assert.equal(row(r,'archive').status,'fail');assert.equal(row(r,'rollback').status,'pending');assert.equal(row(r,'recovery').status,'pending');assert.deepEqual([...m],before);
});
test('base change during audit invalidates earlier passing revision-specific results',async()=>{
  const {run,runtime}=await fixture();
  const adapted={...runtime,retention:async()=>{const r=await runtime.retention();await runtime.backup(runtime.get().revision);return r;}};
  const r=await run({runtime:adapted});assert.equal(row(r,'revision').status,'fail');assert.equal(row(r,'schema').status,'pending');assert.equal(r.distributionAllowed,false);
});
test('unsupported browser, unavailable runtime and failed draft read are reported without accessing production',async()=>{
  const r=await inspectReleaseReadiness({runtime:{get(){throw Error('private-secret')}},journal:{list(){throw Error('private-secret')}},environment:{},cryptoProvider:webcrypto});
  assert.equal(row(r,'schema').status,'fail');assert.equal(row(r,'drafts').status,'fail');assert.equal(row(r,'browser').status,'fail');assert.equal(row(r,'pwa').status,'pending');assert(!JSON.stringify(r).includes('private-secret'));
});
test('volume warning prevents expensive recovery and requires explicit external capacity check',async()=>{
  const {runtime,run}=await fixture();let exports=0;
  const adapted={...runtime,retention:async()=>({...await runtime.retention(),warning:true,estimatedBytes:3*1024*1024}),exportArchive:async()=>{exports++;throw Error('unexpected')}};
  const r=await run({runtime:adapted});assert.equal(row(r,'storage').status,'pending');assert.equal(row(r,'recovery').status,'pending');assert.equal(row(r,'capacity').status,'pending');assert.equal(exports,0);
});
test('RC3 Central renders NO-GO, exports only diagnostics and rejects stale revision',async()=>{
  const {runtime}=await fixture(),dom=new JSDOM('<section id="root"></section>'),root=dom.window.document.getElementById('root'),downloaded=[];
  mountRC3Panel(root,{runtime,journal,cryptoProvider:webcrypto,environment:()=>env,download:(name,raw)=>downloaded.push({name,report:JSON.parse(raw)})});
  const check=root.querySelector('[data-ready=check]'),button=root.querySelector('[data-ready=export]');assert.equal(button.disabled,true);check.click();
  for(let i=0;i<200&&button.disabled;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(button.disabled,false);assert.match(root.textContent,/NO-GO/);assert.match(root.textContent,/RC1 ainda não confirmadas/);button.click();assert.equal(downloaded.length,1);assert.equal(downloaded[0].report.activationAllowed,false);
  await runtime.backup(runtime.get().revision);button.click();assert.equal(downloaded.length,1);assert.equal(button.disabled,true);dom.window.close();
});
test('production Pages job cannot run on candidate branch; readiness code not loaded in legacy HTML',()=>{
  const pages=readFileSync(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8'),index=readFileSync(new URL('../www/index.html',import.meta.url),'utf8');
  assert.match(pages,/deploy:\s*\n\s*#.*\n\s*if: github\.ref == 'refs\/heads\/main'/);assert(!index.includes('release-readiness'));assert(!index.includes('migration-rc2'));
});
