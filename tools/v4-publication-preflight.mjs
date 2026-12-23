// Standalone release rehearsal. Requires the prior deployed commit in local Git history.
// No network, real data, credentials, release-policy edits, or writes outside memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const prior='ac2b8394abd6e0933540eb53f4b03ad874fce8b3';
const old=execFileSync('git',['show',prior+':www/js/core.js'],{cwd:root,encoding:'utf8'});
const current=readFileSync(new URL('../www/js/core.js',import.meta.url),'utf8');
const candidate=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
assert.match(candidate,/^\d+\.\d+\.\d+$/);
const candidateCache='vidaplus-'+candidate;
const key='vidaplus.v2',backup='vidaplus.autobackup';
const collections=['accounts','categories','transactions','events','tasks','goals','rules','transactionTemplates','chat','accountClosings','bills'];
const clone=x=>JSON.parse(JSON.stringify(x));
const sha=s=>createHash('sha256').update(s).digest('hex');
function client(code,entries={}){
  const storage=new Map(Object.entries(entries));
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
  const context=vm.createContext({console,localStorage,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){}});
  vm.runInContext(code,context);
  return {storage,run:s=>vm.runInContext(s,context),snapshot:()=>JSON.parse(vm.runInContext('JSON.stringify(db)',context)),persisted:()=>JSON.parse(storage.get(key)),put:(name,obj)=>{context[name]=clone(obj)}};
}
function fixture(){
  const c=client(old);
  assert.equal(c.run('APP_VERSION'),'1.8.5');
  c.run(`db=defaultDB('QA fictícia');db.settings.onboarded=true;db.settings.theme='dark';
    db.accounts[0].initial=123456;db.categories[0].budget=28000;
    db.transactions.push({id:'expense',type:'expense',amount:12345,accountId:'acc-bank',categoryId:'cat-food',date:'2026-12-01',description:'QA fictícia'},
    {id:'income',type:'income',amount:40000,accountId:'acc-bank',categoryId:'cat-salary',date:'2026-12-02'},
    {id:'transfer',type:'transfer',amount:5678,accountId:'acc-bank',toAccountId:'acc-save',date:'2026-12-03'});
    db.events.push({id:'agenda',title:'QA agenda',date:'2026-12-01'});
    db.tasks.push({id:'task',title:'QA tarefa',done:false},{id:'deleted-task',title:'Excluir em teste',done:false});
    db.goals.push({id:'goal',name:'QA meta',target:12345,saved:123});
    db.rules.push({id:'rule',description:'QA recorrente',amount:2345,accountId:'acc-bank',categoryId:'cat-food'});
    db.transactionTemplates.push({id:'template',type:'expense',description:'QA modelo',amount:123,accountId:'acc-bank',categoryId:'cat-food'});
    db.chat.push({id:'chat',role:'user',text:'QA assessor'});
    db.accountClosings.push({id:'close:2026-12-04:acc-bank',accountId:'acc-bank',date:'2026-12-04',balance:145433});
    if(Array.isArray(db.bills))db.bills.push({id:'bill:2026-12-04:acc-bank',accountId:'acc-bank',date:'2026-12-04',kind:'payable',amount:145433,description:'QA conta avulsa',status:'pending'});
    db.meta.marker='QA histórico preservado';db.meta.sync={device:'qa-original'};`);
  assert.equal(c.run('saveDB()'),true);
  const stale=c.snapshot();
  c.run("db.tasks=db.tasks.filter(t=>t.id!=='deleted-task')");
  assert.equal(c.run('saveDB()'),true);
  const raw=c.storage.get(key);
  return {raw,stale,db:c.persisted(),balances:clone(c.run('db.accounts.map(a=>[a.id,accountBalance(a)])'))};
}
test(`1.8.5 → ${candidate} V4: same namespace, all collections, cents, stamps, tombstones and raw bytes on open`,()=>{
  const f=fixture(),up=client(current,{[key]:f.raw,[backup]:f.raw});
  assert.equal(up.run('APP_VERSION'),candidate);assert.equal(up.run('DB_VERSION'),4);assert.equal(up.run('STORAGE_KEY'),key);
  assert.equal(up.storage.get(key),f.raw);assert.equal(sha(up.storage.get(backup)),sha(f.raw));
  for(const k of collections)assert.deepEqual(up.snapshot()[k],(f.db[k]||[]),k);
  assert.deepEqual(up.snapshot().meta.sync.tombstones.bills||{},{});
  const {bills: _billTombs, ...legacyTombs}=up.snapshot().meta.sync.tombstones;
  assert.deepEqual(up.snapshot().meta.sync.tombstones.bills||{},{});
  assert.deepEqual({...up.snapshot().meta,sync:{...up.snapshot().meta.sync,tombstones:legacyTombs}},{...f.db.meta,sync:{...f.db.meta.sync,tombstones:Object.keys(legacyTombs).reduce((o,k)=>(o[k]=f.db.meta.sync?.tombstones?.[k]||{},o),{})}});
  assert.deepEqual(up.snapshot().settings,f.db.settings);
  assert.deepEqual(clone(up.run('db.accounts.map(a=>[a.id,accountBalance(a)])')),f.balances);
  assert.equal(up.run('saveDB()'),true);
  for(const k of collections)assert.deepEqual(up.persisted()[k],(f.db[k]||[]),k);
  const {bills: _billTombs2, ...legacyTombs2}=up.persisted().meta.sync.tombstones;
  assert.deepEqual(up.persisted().meta.sync.tombstones.bills||{},{});
  assert.deepEqual({...up.persisted().meta,sync:{...up.persisted().meta.sync,tombstones:legacyTombs2}},{...f.db.meta,sync:{...f.db.meta.sync,tombstones:Object.keys(legacyTombs2).reduce((o,k)=>(o[k]=f.db.meta.sync?.tombstones?.[k]||{},o),{})}});
  assert.equal(up.storage.get(backup),f.raw);
});
test(`release V4 round-trip: synthetic ${candidate} write is readable by 1.8.5 without downgrading schema`,()=>{
  const f=fixture(),up=client(current,{[key]:f.raw,[backup]:f.raw});
  up.run("db.tasks.push({id:'post-upgrade',title:'QA após atualização',done:false});db.transactions.push({id:'post-income',type:'income',amount:101,accountId:'acc-bank',categoryId:'cat-salary',date:'2026-12-05'})");
  assert.equal(up.run('saveDB()'),true);
  const updated=up.persisted(),back=client(old,{[key]:up.storage.get(key),[backup]:f.raw});
  assert.equal(back.snapshot().version,4);
  for(const k of collections)assert.deepEqual(back.snapshot()[k],(updated[k]||[]),k);
  assert.equal(back.run('saveDB()'),true);
  for(const k of collections)assert.deepEqual(back.persisted()[k],(updated[k]||[]),k);
  assert.equal(back.storage.get(backup),f.raw);
});
test('mixed-version synthetic convergence preserves disjoint edits and older tombstones',()=>{
  const f=fixture(),up=client(current,{[key]:f.raw}),legacy=client(old,{[key]:JSON.stringify(f.stale)});
  up.run("db.meta.sync.device='qa-new';db.tasks.push({id:'new-task',title:'QA nova',done:false})");
  legacy.run("db.meta.sync.device='qa-old';db.events.push({id:'old-event',title:'QA offline',date:'2026-12-06'})");
  assert.equal(up.run('saveDB()'),true);assert.equal(legacy.run('saveDB()'),true);
  up.put('other',legacy.persisted());legacy.put('other',up.persisted());
  const a=clone(up.run('syncMergeDatabases(db,other)')),b=clone(legacy.run('syncMergeDatabases(db,other)'));
  for(const result of [a,b]){
    assert.equal(result.version,4);assert.equal(result.tasks.some(x=>x.id==='deleted-task'),false);
    assert.ok(result.tasks.some(x=>x.id==='new-task'));assert.ok(result.events.some(x=>x.id==='old-event'));
    assert.deepEqual(result.transactions.map(x=>[x.id,x.amount]).sort(),f.db.transactions.map(x=>[x.id,x.amount]).sort());
  }
  for(const k of collections)if(Array.isArray(a[k])||Array.isArray(b[k]))assert.deepEqual((a[k]||[]).map(x=>x.id).sort(),(b[k]||[]).map(x=>x.id).sort());
});
test('corrupt/future schema is protected byte for byte; no forced V5 conversion',()=>{
  const f=fixture();
  for(const raw of ['{invalid',JSON.stringify({...f.db,version:5}),JSON.stringify({...f.db,version:99})]){
    const up=client(current,{[key]:raw,[backup]:f.raw});
    assert.equal(up.run('saveDB()'),false);
    assert.equal(up.storage.get(key),raw);assert.equal(up.storage.get(backup),f.raw);
  }
});
test('candidate PWA declares complete local assets and passes recovery/activation rehearsal',()=>{
  const sw=readFileSync(new URL('../www/sw.js',import.meta.url),'utf8');
  assert.ok(sw.includes("const CACHE = '"+candidateCache+"';"));
  const paths=[...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
  for(const path of paths)assert.ok(existsSync(root+'www/'+(path==='./'?'index.html':path)),path);
  const html=readFileSync(new URL('../www/index.html',import.meta.url),'utf8');
  for(const [,path] of html.matchAll(/<script src="([^"]+)"/g))assert.ok(paths.includes('./'+path),path);
  execFileSync(process.execPath,['tools/pwa-integrity.mjs'],{cwd:root,stdio:'pipe'});
  execFileSync(process.execPath,['--test','tools/pwa-recovery-test.mjs'],{cwd:root,stdio:'pipe'});
});
