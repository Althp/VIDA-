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

test('versioned V4 policy permits only authorized main release and never activates V5',async()=>{
  const {readReleaseGate}=await import('./release-distribution-gate.mjs');const {fileURLToPath}=await import('node:url');
  const root=fileURLToPath(new URL('../',import.meta.url));
  const p=JSON.parse(readFileSync(new URL('../release-policy.json',import.meta.url),'utf8'));
  assert.equal(p.version,JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);
  assert.equal(p.activeSchema,4);assert.equal(p.activationEnabled,false);assert.equal(p.physicalChecksConfirmed,false);
  if(p.status==='approved-v4-pending-physical'){
    assert.ok(['1.10.5','1.10.7','1.10.8','1.10.9','1.10.10','1.10.11','1.10.12','1.10.13','1.10.14','1.10.15'].includes(p.version));assert.equal(p.distributionAuthorized,true);
    assert.equal(p.physicalExceptionAccepted,true);assert.equal(p.physicalExceptionVersion,p.version);assert.ok(p.approvalReference);
    assert.equal(readReleaseGate(root,'refs/heads/main').allowed,true);
  }else{
    assert.equal(p.status,'prepared');assert.equal(p.distributionAuthorized,false);
    assert.equal(p.physicalExceptionAccepted,undefined);assert.equal(p.physicalExceptionVersion,undefined);assert.equal(p.approvalReference,null);
    assert.equal(readReleaseGate(root,'refs/heads/main').allowed,false);
  }
  for(const ref of ['refs/heads/feat/ciclo-7d-formularios-oauth-isolado',undefined])assert.equal(readReleaseGate(root,ref).allowed,false);
  const pages=readFileSync(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');
  assert.match(pages,/if: github\.ref == 'refs\/heads\/main' && needs\.test\.outputs\.distribution_allowed == 'true'/);
  assert.match(pages,/run: node tools\/release-distribution-gate\.mjs/);
  assert.match(pages,/node --test tools\/v4-publication-preflight\.mjs/);
});
test('version bump resets prior V4 distribution approval, but same version does not',async()=>{
  const {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {execFileSync}=await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'vida-bump-'));
  try {
    for(const nested of ['tools','www','www/js'])mkdirSync(join(dir,nested));
    for(const f of ['tools/bump-version.mjs','package.json','package-lock.json','www/js/core.js','www/sw.js','release-policy.json'])copyFileSync(new URL('../'+f,import.meta.url),join(dir,f));
    const policy=JSON.parse(readFileSync(join(dir,'release-policy.json'),'utf8'));
    Object.assign(policy,{status:'approved-v4-pending-physical',distributionAuthorized:true,physicalExceptionAccepted:true,physicalExceptionVersion:policy.version,approvalReference:'fixture'});
    writeFileSync(join(dir,'release-policy.json'),JSON.stringify(policy));
    const bump=(...args)=>execFileSync(process.execPath,[join(dir,'tools/bump-version.mjs'),...args]);
    const read=()=>JSON.parse(readFileSync(join(dir,'release-policy.json'),'utf8'));
    bump(policy.version);assert.deepEqual(read(),policy);
    bump('patch','--dry-run');assert.deepEqual(read(),policy);
    bump('patch');const next=read();
    assert.notEqual(next.version,policy.version);assert.equal(next.status,'prepared');assert.equal(next.distributionAuthorized,false);
    assert.equal(next.approvalReference,null);assert.equal(next.physicalExceptionVersion,undefined);assert.equal(next.physicalExceptionAccepted,undefined);
    assert.equal(next.activeSchema,4);assert.equal(next.activationEnabled,false);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('owner exceptions are exact 1.10.5, 1.10.7, 1.10.8, 1.10.9, 1.10.10, 1.10.11, 1.10.12, 1.10.13, 1.10.14 and 1.10.15, pending physical checks, V4 only and never reusable',async()=>{
  const {evaluateDistribution}=await import('./release-distribution-gate.mjs');
  const policy={version:'1.10.5',status:'approved-v4-pending-physical',activeSchema:4,activationEnabled:false,distributionAuthorized:true,physicalChecksConfirmed:false,physicalExceptionAccepted:true,physicalExceptionVersion:'1.10.5',approvalReference:'owner-approval-fixture'};
  const valid={policy,version:'1.10.5',ref:'refs/heads/main',dbVersion:4,activeSchema:4,activationEnabled:false};
  assert.equal(evaluateDistribution(valid).allowed,true);
  for(const patch of [{physicalChecksConfirmed:true},{physicalExceptionAccepted:false},{physicalExceptionAccepted:undefined},{physicalExceptionVersion:'1.10.1'},{physicalExceptionVersion:undefined},{status:'prepared'},{status:'approved-v4'},{distributionAuthorized:false},{approvalReference:''},{activeSchema:5},{activationEnabled:true}])assert.equal(evaluateDistribution({...valid,policy:{...policy,...patch}}).allowed,false);
  assert.equal(evaluateDistribution({...valid,version:'1.10.1',policy:{...policy,version:'1.10.1',physicalExceptionVersion:'1.10.1'}}).allowed,false);
  assert.equal(evaluateDistribution({...valid,version:'1.10.0',policy:{...policy,version:'1.10.0',physicalExceptionVersion:'1.10.0'}}).allowed,false);
  for(const version of ['1.10.4','1.10.6','1.10.16','1.11.0'])assert.equal(evaluateDistribution({...valid,version,policy:{...policy,version,physicalExceptionVersion:version}}).allowed,false);
  const next={...valid,version:'1.10.7',policy:{...policy,version:'1.10.7',physicalExceptionVersion:'1.10.7',approvalReference:'owner-approval-1107-fixture'}};
  assert.equal(evaluateDistribution(next).allowed,true);
  const current={...next,version:'1.10.8',policy:{...next.policy,version:'1.10.8',physicalExceptionVersion:'1.10.8',approvalReference:'owner-approval-1108-fixture'}};
  assert.equal(evaluateDistribution(current).allowed,true);
  const latest={...current,version:'1.10.9',policy:{...current.policy,version:'1.10.9',physicalExceptionVersion:'1.10.9',approvalReference:'owner-approval-1109-fixture'}};
  assert.equal(evaluateDistribution(latest).allowed,true);
  assert.equal(evaluateDistribution({...latest,policy:{...latest.policy,physicalExceptionVersion:'1.10.8'}}).allowed,false);
  const approved1110={...latest,version:'1.10.10',policy:{...latest.policy,version:'1.10.10',physicalExceptionVersion:'1.10.10',approvalReference:'owner-approval-1110-fixture'}};
  assert.equal(evaluateDistribution(approved1110).allowed,true);
  assert.equal(evaluateDistribution({...approved1110,policy:{...approved1110.policy,physicalExceptionVersion:'1.10.9'}}).allowed,false);
  const approved1111={...approved1110,version:'1.10.11',policy:{...approved1110.policy,version:'1.10.11',physicalExceptionVersion:'1.10.11',approvalReference:'owner-approval-1111-fixture'}};
  assert.equal(evaluateDistribution(approved1111).allowed,true);
  assert.equal(evaluateDistribution({...approved1111,policy:{...approved1111.policy,physicalExceptionVersion:'1.10.10'}}).allowed,false);
  const approved1112={...approved1111,version:'1.10.12',policy:{...approved1111.policy,version:'1.10.12',physicalExceptionVersion:'1.10.12',approvalReference:'owner-approval-1112-fixture'}};
  assert.equal(evaluateDistribution(approved1112).allowed,true);
  assert.equal(evaluateDistribution({...approved1112,policy:{...approved1112.policy,physicalExceptionVersion:'1.10.11'}}).allowed,false);
  const approved1113={...approved1112,version:'1.10.13',policy:{...approved1112.policy,version:'1.10.13',physicalExceptionVersion:'1.10.13',approvalReference:'owner-approval-1113-fixture'}};
  assert.equal(evaluateDistribution(approved1113).allowed,true);
  assert.equal(evaluateDistribution({...approved1113,policy:{...approved1113.policy,physicalExceptionVersion:'1.10.12'}}).allowed,false);
  const approved1114={...approved1113,version:'1.10.14',policy:{...approved1113.policy,version:'1.10.14',physicalExceptionVersion:'1.10.14',approvalReference:'owner-approval-1114-fixture'}};
  assert.equal(evaluateDistribution(approved1114).allowed,true);
  assert.equal(evaluateDistribution({...approved1114,policy:{...approved1114.policy,physicalExceptionVersion:'1.10.13'}}).allowed,false);
  const approved1115={...approved1114,version:'1.10.15',policy:{...approved1114.policy,version:'1.10.15',physicalExceptionVersion:'1.10.15',approvalReference:'owner-approval-1115-fixture'}};
  assert.equal(evaluateDistribution(approved1115).allowed,true);
  assert.equal(evaluateDistribution({...approved1115,policy:{...approved1115.policy,physicalExceptionVersion:'1.10.14'}}).allowed,false);
  assert.equal(evaluateDistribution({...latest,policy:{...latest.policy,approvalReference:null}}).allowed,false);
  for(const patch of [{ref:'refs/heads/other'},{dbVersion:5},{activeSchema:5},{activationEnabled:true}])assert.equal(evaluateDistribution({...latest,...patch}).allowed,false);
  assert.equal(evaluateDistribution({...current,policy:{...current.policy,physicalExceptionVersion:'1.10.7'}}).allowed,false);
  assert.equal(evaluateDistribution({...current,policy:{...current.policy,approvalReference:null}}).allowed,false);
  for(const patch of [{ref:'refs/heads/other'},{dbVersion:5},{activeSchema:5},{activationEnabled:true}])assert.equal(evaluateDistribution({...current,...patch}).allowed,false);
  assert.equal(evaluateDistribution({...next,policy:{...next.policy,physicalExceptionVersion:'1.10.5'}}).allowed,false);
  assert.equal(evaluateDistribution({...next,policy:{...next.policy,approvalReference:null}}).allowed,false);
  for(const patch of [{ref:'refs/heads/other'},{ref:undefined},{dbVersion:5},{activeSchema:5},{activationEnabled:true}]){assert.equal(evaluateDistribution({...valid,...patch}).allowed,false);assert.equal(evaluateDistribution({...next,...patch}).allowed,false);}
});
test('distribution gate fails closed unless all separate V4 approval fields and exact main ref agree',async()=>{
  const {evaluateDistribution}=await import('./release-distribution-gate.mjs');
  const policy={version:'1.9.0',status:'approved-v4',activeSchema:4,activationEnabled:false,distributionAuthorized:true,physicalChecksConfirmed:true,approvalReference:'approval-fixture'};
  const valid={policy,version:'1.9.0',ref:'refs/heads/main',dbVersion:4,activeSchema:4,activationEnabled:false};
  assert.equal(evaluateDistribution(valid).allowed,true);
  for(const patch of [{status:'prepared'},{version:'1.9.1'},{activeSchema:5},{activationEnabled:true},{distributionAuthorized:false},{physicalChecksConfirmed:false},{approvalReference:''},{approvalReference:null}]){
    assert.equal(evaluateDistribution({...valid,policy:{...policy,...patch}}).allowed,false);
  }
  for(const patch of [{ref:'refs/heads/other'},{ref:undefined},{version:'1.9.0-rc.3'},{dbVersion:5},{activeSchema:5},{activationEnabled:true},{activationEnabled:undefined},{policy:null}]){
    assert.equal(evaluateDistribution({...valid,...patch}).allowed,false);
  }
});
test('stable version identifiers match without changing active schema or homologation storage keys',async()=>{
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')),lock=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
  const core=readFileSync(new URL('../www/js/core.js',import.meta.url),'utf8'),sw=readFileSync(new URL('./vida-v5-sw.js',import.meta.url),'utf8');
  const {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED}=await import('../www/js/schema-v5.mjs');
  const {RELEASE_CANDIDATE,PRODUCTION_ENABLED,LAB_PREFIX}=await import('../www/js/vida-v5-runtime.mjs');
  assert.match(pkg.version,/^\d+\.\d+\.\d+$/);assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
  // The isolated V5 rehearsal retains its own 1.9.0 candidate version.
  assert.equal(READINESS_VERSION,'1.9.0');assert.equal(RELEASE_CANDIDATE,'1.9.0');
  assert.ok(core.includes("const APP_VERSION = '"+pkg.version+"';"));
  assert.ok(readFileSync(new URL('../www/sw.js',import.meta.url),'utf8').includes("const CACHE = 'vidaplus-"+pkg.version+"';"));
  assert.match(core,/const DB_VERSION = 4;/);assert.match(core,/const STORAGE_KEY = 'vidaplus\.v2';/);
  assert.equal(LAB_PREFIX,'vidaplus.homologacao.v5.');assert.equal(ACTIVE_SCHEMA,4);assert.equal(V5_ACTIVATION_ENABLED,false);assert.equal(PRODUCTION_ENABLED,false);
  assert.match(sw,/const CACHE='vida-v5-homologacao-shell-1\.9\.0'/);assert.match(sw,/Homologação HTTPS 1\.9\.0/);
});
test('stable candidate preserves preexisting V5 envelope, backup keys and data on re-open and readiness inspection',async()=>{
  const {m,storage,runtime}=await fixture(),before=[...m];const state=runtime.get();
  const reopened=createV5LabRuntime({storage,device:'rc3-device',exclusive:async(_,fn)=>fn(),cryptoProvider:webcrypto});
  assert.deepEqual(reopened.get(),state);
  const r=await inspectReleaseReadiness({runtime:reopened,journal,environment:env,cryptoProvider:webcrypto});
  assert.equal(r.releaseStatus,'prepared');assert.equal(r.activationAllowed,false);assert.equal(r.distributionAllowed,false);assert.deepEqual([...m],before);
});

test('browser laboratory serves the complete transitive ES-module graph without opening production paths',async()=>{
  const {files}=await import('./cards-lab-server.mjs');
  const seen=new Set();
  const visit=path=>{
    if(seen.has(path))return;
    seen.add(path);
    const asset=files.get(path);assert.ok(asset,'Missing laboratory route: '+path);
    const body=readFileSync(new URL(asset[0],import.meta.url),'utf8');
    const imports=body.matchAll(/^import\s+(?:[^;]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm);
    for(const match of imports)visit(new URL(match[1],'http://localhost'+path).pathname);
  };
  for(const route of ['/tools/vida-v5-app.mjs','/tools/vida-v5-lab.mjs','/tools/cards-lab.mjs','/tools/invoices-lab.mjs'])visit(route);
  for(const route of ['/tools/vida-v5-rc2-panel.mjs','/tools/vida-v5-rc3-panel.mjs','/www/js/migration-rc2.mjs','/www/js/release-readiness.mjs'])assert.ok(seen.has(route),route);
  for(const route of ['/www/index.html','/www/sw.js','/release-policy.json','/.git/config'])assert.equal(files.has(route),false);
});
