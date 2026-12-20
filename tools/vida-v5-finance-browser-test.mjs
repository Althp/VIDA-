// Optional end-to-end check against the loopback-only synthetic shell.
// No dependency is added to the production PWA or default CI.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{}),
  ...(process.env.VIDA_CHROMIUM_ARGS?{args:JSON.parse(process.env.VIDA_CHROMIUM_ARGS)}:{})});
try {
for(const [width,height] of [[390,844],[768,1024],[1440,900]]){
 const context=await browser.newContext({viewport:{width,height},isMobile:width<768,hasTouch:width<1440});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8097/'))errors.push('Acesso externo: '+r.url())});
 await page.goto('http://127.0.0.1:8097/tools/vida-v5-app.html');
 await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));
 const status=()=>page.locator('#actual-ui-status').textContent();
 const db=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('vidaplus.homologacao.v5.actual-ui.state')).raw));
 const approve=async()=>{const old=await status();await page.click('[data-lab-approve]');await page.waitForFunction(s=>document.querySelector('#actual-ui-status').textContent!==s,old);await page.waitForFunction(()=>!document.querySelector('#actual-ui-review').open)};
 const click=async sel=>page.locator(sel).first().click();
 const tx=async(type,amount,note)=>{await click('#fab');await click('[data-add='+type+']');await click('#tx-type [data-type='+type+']');await page.fill('#tx-amount',amount);await page.fill('#tx-note',note);};
 await click('[data-tab=finance]');
 await click('[data-fin-act=add-account]');await page.fill('#acc-name','Carteira fictícia');await page.selectOption('#acc-type','cash');await page.fill('#acc-initial','10,00');await click('#acc-save');await approve();
 let ledger=await db();const wallet=ledger.accounts.find(a=>a.name==='Carteira fictícia');assert.equal(wallet.initial,1000);
 await click('[data-fintab=transacoes]');await tx('expense','100,00','Compra fictícia');await page.selectOption('#tx-inst','3');await page.selectOption('#tx-inst-mode','total');await click('#tx-save');
 const old=await status();assert.match(await page.locator('#actual-ui-review ul').textContent(),/33,34/);await click('[data-lab-cancel]');assert.equal(await status(),old);assert.equal((await db()).transactions.length,0);
 await click('#tx-save');await approve();
 ledger=await db();assert.deepEqual(ledger.transactions.map(t=>t.amount),[3334,3333,3333]);
 await click('[data-tx-id]');await page.fill('#tx-note','Compra editada');await click('#tx-save');await approve();assert.equal((await db()).transactions.every(t=>t.note==='Compra editada'),true);assert.equal((await db()).transactions.reduce((a,t)=>a+t.amount,0),10000);
 await click('[data-tx-id]');await click('#tx-del');await click('[data-confirm]');await approve();assert.equal((await db()).transactions.length,0);
 await page.getByRole('button',{name:'Desfazer'}).last().click();await approve();assert.equal((await db()).transactions.length,3);
 await tx('income','250,00','Receita fictícia');await click('#tx-save');await approve();
 await tx('transfer','50,00','Transferência fictícia');await page.selectOption('#tx-toacc',wallet.id);await click('#tx-save');await approve();
 ledger=await db();assert.equal(ledger.transactions.find(t=>t.note==='Transferência fictícia').toAccountId,wallet.id);assert.equal(ledger.transactions.length,5);
 const net=ledger.accounts.reduce((sum,a)=>sum+(a.initial||0),0)+ledger.transactions.reduce((sum,t)=>sum+(t.type==='income'?t.amount:t.type==='expense'?-t.amount:0),0);assert.equal(net,16000);
 await click('[data-fin-act=settings]');await click('#set-add-cat');await page.fill('#cat-name','Categoria fictícia');await click('#cat-save');await approve();assert.ok((await db()).categories.some(c=>c.name==='Categoria fictícia'));await click('#sheet-root [data-close]');
 await click('[data-fintab=orcamentos]');await click('[data-budget-cat="cat-food"]');await page.fill('#bd-amount','300,00');await click('#bd-save');await approve();assert.equal((await db()).categories.find(c=>c.id==='cat-food').budget,30000);
 await click('[data-fintab=metas]');await click('[data-fin-act=new-goal]');await page.fill('#goal-name','Reserva fictícia');await page.fill('#goal-target','500,00');await click('#goal-save');await approve();await click('[data-goal-deposit]');await page.fill('#dep-amount','25,00');await click('#dep-add');await approve();assert.equal((await db()).goals[0].saved,2500);
 await click('[data-fintab=transacoes]');await click('[data-fin-act=templates]');await click('#template-new');await page.fill('#template-description','Modelo fictício');await page.fill('#template-amount','9,90');await click('#template-save');await approve();assert.equal((await db()).transactionTemplates.length,1);await click('[data-template-use]');await click('#tx-save');await approve();assert.equal((await db()).transactions.length,6);
 await click('[data-fintab=resumo]');await click('[data-fin-act=rules]');await click('#rule-new');await page.fill('#rule-desc','Conta fixa fictícia');await page.fill('#rule-amount','12,00');await page.fill('#rule-day','1');await click('#rule-save');await approve();assert.equal((await db()).rules.length,1);assert.ok((await db()).transactions.some(t=>t.ruleId&&t.id.startsWith('occurrence:')));
 await click('[data-fintab=fechamentos]');for(const input of await page.locator('[data-close-account]').all())await input.fill('123,45');await click('[data-close-save]');await approve();assert.equal((await db()).accountClosings.length,2);
 await click('[data-fintab=projecao]');await click('[data-projection-days="90"]');
 await page.reload();await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));await click('[data-tab=finance]');assert.equal((await db()).accountClosings.length,2);
 const dims=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,keys:Object.keys(localStorage),status:document.querySelector('#actual-ui-status').textContent}));
 assert.ok(dims.document<=dims.viewport);assert.ok(dims.keys.every(k=>k.startsWith('vidaplus.homologacao.v5.actual-ui.')));assert.deepEqual(errors,[]);
 console.log(width,height,dims.status,'OK',dims.keys.length,'chaves isoladas');
 await context.close();
}
}finally{await browser.close()}
