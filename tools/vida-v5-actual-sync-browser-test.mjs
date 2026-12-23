// End-to-end browser test with intercepted GIS + Drive HTTP, never real Google.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{}),...(process.env.VIDA_CHROMIUM_ARGS?{args:JSON.parse(process.env.VIDA_CHROMIUM_ARGS)}:{})});
const folder='test-folder',scope='https://www.googleapis.com/auth/drive.file',files=new Map(),contexts=[];
let writes=0,fail=false,deny=false;
try{
 for(const [width,height] of [[390,844],[768,1024],[1440,900]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<768,hasTouch:width<1440});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://accounts.google.com/**',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:"fake-token",expires_in:3600,scope:'+JSON.stringify(scope)+'})})}}};'}));
  await context.route('https://www.googleapis.com/**',async route=>{
    const req=route.request(),url=new URL(req.url()),id=url.pathname.split('/').at(-1);
    const send=(body,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},contentType:'application/json',body:typeof body==='string'?body:JSON.stringify(body)});
    if(req.method()==='OPTIONS')return send('');
    assert.equal(req.headers().authorization,'Bearer fake-token');
    if(fail)return send({},503);
    if(url.searchParams.get('fields')?.includes('appProperties'))return send({id,name:id===folder?'VIDA+ HOMOLOGACAO V5 - test':'Vida+',mimeType:'application/vnd.google-apps.folder',trashed:false,appProperties:{vidaEnvironment:'vida-v5-homologacao-1'}});
    if(url.pathname.startsWith('/upload/')){
      assert.equal(req.method(),'POST');
      if(deny)return send({},401);
      const parts=req.postData().match(/\r\n\r\n([\s\S]*?)\r\n--[^\r]+/g);
      const metadata=JSON.parse(parts[0].slice(4).replace(/\r\n--[^\r]+$/,'')),raw=parts[1].slice(4).replace(/\r\n--[^\r]+$/,'');
      assert.deepEqual(metadata.parents,[folder]);const fileId='f'+(++writes);files.set(fileId,{...metadata,id:fileId,raw});return send({id:fileId,name:metadata.name});
    }
    if(url.searchParams.get('alt')==='media')return send(files.get(id).raw);
    if(url.pathname.endsWith('/files')){const q=url.searchParams.get('q');assert.ok(q.includes(folder));return send({files:[...files.values()].filter(f=>q.includes('vida-plus-v5-')&&f.name.startsWith('vida-plus-v5-')).map(({raw,...f})=>f)})}
    throw Error(url.toString());
  });
  console.log('Iniciando',width);await page.clock.install();
  await page.addInitScript(()=>localStorage.setItem('vidaplus.v2','PRODUCTION-SENTINEL'));
  await page.goto('http://127.0.0.1:8097/tools/vida-v5-app-oauth.html');
  await page.waitForFunction(()=>!!window.google);console.log('GIS carregado');
  await page.fill('#actual-oauth-client','fake-test.apps.googleusercontent.com');
  await page.fill('#actual-oauth-folder','production-folder');await page.click('#actual-oauth-connect');
  await page.waitForFunction(()=>document.querySelector('#actual-oauth-message').textContent.includes('não reconhecida'));
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),['vidaplus.v2']);console.log('Pasta de produção rejeitada');
  await page.fill('#actual-oauth-folder',folder);await page.click('#actual-oauth-connect');
  await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));
  console.log('UI inicializada');const state=()=>page.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.endsWith('.state'));return JSON.parse(localStorage.getItem(k))});
  const db=async()=>JSON.parse((await state()).raw);
  const quick=async title=>{await page.fill('#quick-task-input',title);await page.press('#quick-task-input','Enter');await page.click('[data-lab-approve]');await page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open)};
  const sync=async(expect='confirmado')=>{await page.click('#actual-sync-now');await page.waitForFunction(s=>document.querySelector('#actual-sync-status').textContent.includes(s),expect);};
  await page.click('[data-tab=tasks]');await quick('Tarefa dispositivo '+width);console.log('Tarefa criada');
  await sync();console.log('Primeiro envio');
  assert.equal((await state()).lastSync!==null,true);
  assert.ok((await db()).tasks.some(t=>t.title==='Tarefa dispositivo 390'));
  assert.equal((await db()).tasks.length,contexts.length+1+(width===390?0:2));
  const before=writes;await sync('nenhum envio');assert.equal(writes,before);
  if(width===390){
    // Run real 60s timer with browser virtual time, never lower production interval.
    await quick('Automática');
    await page.check('#actual-sync-auto');
    await page.clock.fastForward(60000);
    await page.waitForFunction(()=>document.querySelector('#actual-sync-status').textContent.includes('Envio confirmado'));
    assert.equal(writes,before+1);
    // Open a draft and verify the timer does not overwrite or clear it.
    await page.fill('#quick-task-input','Rascunho não salvo');await page.clock.fastForward(60000);
    assert.equal(await page.inputValue('#quick-task-input'),'Rascunho não salvo');assert.equal(writes,before+1);
    await page.fill('#quick-task-input','');await page.locator('#actual-sync-status').click();
    await page.uncheck('#actual-sync-auto');
    await quick('Offline preservada');deny=true;await sync('HTTP 401');deny=false;
    assert.ok((await db()).tasks.some(t=>t.title==='Offline preservada'));await sync();
    // Saved financial transactions upload directly from Finance.
    await page.click('[data-tab=finance]');await page.click('#fab');await page.click('[data-add=expense]');
    await page.fill('#tx-amount','20,00');await page.fill('#tx-note','Despesa sync fictícia');await page.click('#tx-save');
    await page.click('[data-lab-approve]');await page.waitForFunction(()=>!document.querySelector('#sheet-root').firstChild);
    await sync();assert.ok(JSON.parse(JSON.parse([...files.values()].at(-1).raw).raw).transactions.some(t=>t.note==='Despesa sync fictícia'));
    // Inline financial draft pauses without losing a typed amount.
    await page.click('[data-fintab=fechamentos]');await page.fill('[data-close-account]','12,34');
    const cleanWrites=writes;await sync('Feche revisões');assert.equal(await page.inputValue('[data-close-account]'),'12,34');assert.equal(writes,cleanWrites);
    await page.click('[data-close-save]');await page.click('[data-lab-approve]');await page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open);
    await page.check('#actual-sync-auto');await page.clock.fastForward(60000);await page.waitForFunction(()=>document.querySelector('#actual-sync-status').textContent.includes('Envio confirmado'));assert.equal(writes,cleanWrites+1);
    await page.uncheck('#actual-sync-auto');
    await page.click('[data-fintab=cartoes]');await sync('nenhum envio');
    await page.fill('#name','Rascunho cartão');await sync('Feche revisões');assert.equal(await page.inputValue('#name'),'Rascunho cartão');
    await page.getByRole('button',{name:'Descartar rascunho do painel'}).click();await sync('nenhum envio');
    await page.click('[data-fintab=faturas]');await sync('nenhum envio');
    await page.click('[data-tab=assistant]');await page.fill('#chat-input','Rascunho assessor');await sync('Feche revisões');assert.equal(await page.inputValue('#chat-input'),'Rascunho assessor');
    await page.fill('#chat-input','Qual meu saldo?');await page.press('#chat-input','Enter');await page.click('[data-lab-approve]');await page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open);
    await sync();assert.ok(JSON.parse(JSON.parse([...files.values()].at(-1).raw).raw).chat.some(t=>t.text==='Qual meu saldo?'));
    await page.check('#actual-sync-auto');await page.clock.fastForward(60000);await page.waitForFunction(()=>document.querySelector('#actual-sync-status').textContent.includes('nenhum envio'));await page.uncheck('#actual-sync-auto');
    await page.click('[data-tab=agenda]');await sync('nenhum envio');await page.click('[data-tab=tasks]');

  }
  const keys=await page.evaluate(()=>Object.keys(localStorage));assert.ok(keys.every(k=>k==='vidaplus.v2'||k.startsWith('vidaplus.oauth-homologacao.actual.test-folder.')));
  assert.ok(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('fake-token'));assert.equal(await page.evaluate(()=>localStorage.getItem('vidaplus.v2')),'PRODUCTION-SENTINEL');
  const dims=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dims.scroll<=dims.width);
  assert.deepEqual(errors,[]);
  contexts.push({context,page,state,db,sync,quick});console.log(width,height,'OAuth/Drive HTTP simulado, isolamento e sincronização OK');
 }
 // Three devices share the same ancestry and converge; first browser reads latest peers.
 const a=contexts[0];await a.page.locator('#actual-sync-status').click();await a.sync();assert.ok((await a.db()).tasks.some(t=>t.title==='Tarefa dispositivo 1440'));
 // Two browsers edit the same record offline, then the second must quarantine.
 const b=contexts[1];await b.sync();const edit=async (item,title)=>{
   await item.page.locator('[data-task-edit]').filter({hasText:'Tarefa dispositivo 390'}).click();
   await item.page.fill('#tk-title',title);await item.page.click('#tk-save');await item.page.click('[data-lab-approve]');
   await item.page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open&&!document.querySelector('#sheet-root').firstChild);
 };
 await edit(a,'Edição A');await edit(b,'Edição B');await a.sync();
 const beforeConflict=writes;await b.sync('quarentena');assert.equal(writes,beforeConflict);
 assert.ok((await b.state()).quarantine.length);assert.ok((await b.db()).tasks.some(t=>t.title==='Edição B'));
 await b.page.check('#actual-sync-auto');await b.page.clock.fastForward(60000);
 await b.page.waitForFunction(()=>document.querySelector('#actual-sync-status').textContent.includes('Quarentena pendente'));
 assert.equal(writes,beforeConflict);assert.equal(await b.page.isChecked('#actual-sync-auto'),false);
 await a.page.check('#actual-sync-auto');await a.page.clock.fastForward(3600000);
 await a.page.waitForFunction(()=>document.querySelector('#actual-sync-status').textContent.includes('expirada'));
 assert.equal(await a.page.isChecked('#actual-sync-auto'),false);
 console.log('Convergência 3 navegadores, expiração e pausa OK');
}finally{await browser.close()}
