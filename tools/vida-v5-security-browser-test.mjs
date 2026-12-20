// Optional end-to-end test of the isolated Central de Segurança.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{}),
  ...(process.env.VIDA_CHROMIUM_ARGS?{args:JSON.parse(process.env.VIDA_CHROMIUM_ARGS)}:{})});
try{
for(const [width,height] of [[390,844],[768,1024],[1440,900]]){
 const context=await browser.newContext({viewport:{width,height},isMobile:width<768,hasTouch:width<1440,acceptDownloads:true});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8097/')&&!r.url().startsWith('blob:'))errors.push('Acesso externo: '+r.url())});
 await page.goto('http://127.0.0.1:8097/tools/vida-v5-app.html');
 await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));
 const status=()=>page.locator('#actual-ui-status').textContent();
 const envelope=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('vidaplus.homologacao.v5.actual-ui.state')));
 const db=async()=>JSON.parse((await envelope()).raw);
 const click=s=>page.locator(s).first().click();
 const approve=async()=>{const old=await status();await click('[data-lab-approve]');await page.waitForFunction(s=>document.querySelector('#actual-ui-status').textContent!==s,old);await page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open)};
 const ready=()=>page.waitForFunction(()=>!document.querySelector('#actual-security')?.inert);
 const open=async()=>{await click('#actual-ui-security');await ready()};
 const close=async()=>{await click('#sheet-root [data-close]');await page.locator('#actual-security').waitFor({state:'detached'})};
 const quick=async text=>{await page.fill('#quick-task-input',text);await page.press('#quick-task-input','Enter');await approve()};
 await page.click('[data-tab=tasks]');await quick('Tarefa original');
 await quick('Tarefa a preservar');
 const original=(await db()).tasks.find(t=>t.title==='Tarefa original');
 await open();await click('#sec-backup');await ready();
 const backup=(await envelope()).backups.at(-1);assert.equal(backup.version,5);
 await close();
 await page.locator('[data-task-edit]').filter({hasText:'Tarefa original'}).click();await page.fill('#tk-title','Tarefa editada');await click('#tk-save');await approve();
 await open();await page.selectOption('#sec-backup-list',backup.key);await click('#sec-inspect-backup');await ready();
 await page.locator('[data-sec-key]').first().check();await click('#sec-apply');await approve();await ready();
 assert.equal((await db()).tasks.find(t=>t.id===original.id).title,'Tarefa original');assert.equal((await db()).tasks.length,2);
 // Import a V5 copy with one new record, one conflict and one local-only record.
 let incoming=await db();incoming.tasks=[{...original,title:'Tentativa de alteração'},{id:'sec-import',title:'Importada',done:false}];
 const setFile=async raw=>{await page.locator('#sec-file').setInputFiles({name:'ficticio.json',mimeType:'application/json',buffer:Buffer.from(raw)});await click('#sec-inspect-file');await ready()};
 await setFile(JSON.stringify(incoming));assert.match(await page.locator('#sec-summary').textContent(),/1 registros existentes preservados/);
 await page.locator('[data-sec-key]').last().check();
 const before=await status();await click('#sec-apply');await click('[data-lab-cancel]');await ready();assert.equal(await status(),before);assert.equal((await db()).tasks.length,2);
 await click('#sec-apply');await approve();await ready();
 assert.equal((await db()).tasks.length,3);assert.equal((await db()).tasks.find(t=>t.id===original.id).title,'Tarefa original');assert.ok((await db()).tasks.some(t=>t.title==='Tarefa a preservar'));
 await setFile('{inválido');assert.equal((await db()).tasks.length,3);assert.ok(await page.locator('#sec-selection').isHidden());
 // Verify archive export and exact SHA-256 of every retained reference.
 const downloadPromise=page.waitForEvent('download');await click('#sec-archive');const dl=await downloadPromise;await ready();
 const archive=JSON.parse(await readFile(await dl.path(),'utf8'));
 const sha=v=>createHash('sha256').update(v).digest('hex');
 assert.equal(archive.envelopeDigest,sha(archive.envelope));assert.ok(archive.snapshots.length>=3);assert.ok(archive.snapshots.every(s=>sha(s.raw)===s.digest));
 const expected=await status();const rollbackPromise=page.waitForEvent('download');await click('#sec-rollback');const rb=await rollbackPromise;await ready();
 assert.equal(JSON.parse(await readFile(await rb.path(),'utf8')).version,4);assert.equal(await status(),expected);assert.equal((await db()).version,5);
 await close();await page.reload();await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));assert.equal((await db()).tasks.length,3);
 const dims=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,keys:Object.keys(localStorage),status:document.querySelector('#actual-ui-status').textContent}));
 assert.ok(dims.document<=dims.viewport);assert.ok(dims.keys.every(k=>k.startsWith('vidaplus.homologacao.v5.actual-ui.')));assert.deepEqual(errors,[]);
 console.log(width,height,dims.status,'OK',dims.keys.length,'chaves isoladas');
 await context.close();
}
}finally{await browser.close()}
