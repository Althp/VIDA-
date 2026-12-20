// Optional Playwright test of the real shell with only fictitious records.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{}),
  ...(process.env.VIDA_CHROMIUM_ARGS?{args:JSON.parse(process.env.VIDA_CHROMIUM_ARGS)}:{})});
try{
for(const [width,height] of [[390,844],[768,1024],[1440,900]]){
 const context=await browser.newContext({viewport:{width,height},isMobile:width<768,hasTouch:width<1440});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8097/'))errors.push('Acesso externo: '+r.url())});
 await page.goto('http://127.0.0.1:8097/tools/vida-v5-app.html');
 await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'),{},{timeout:10000});
 const status=()=>page.locator('#actual-ui-status').textContent();
 const db=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('vidaplus.homologacao.v5.actual-ui.state')).raw));
 const click=s=>page.locator(s).first().click();
 const confirm=async(selector='[data-lab-approve]')=>{const before=await status();await click(selector);await page.waitForFunction(v=>document.querySelector('#actual-ui-status').textContent!==v,before);};
 const send=async text=>{await page.fill('#chat-input',text);await page.press('#chat-input','Enter');await confirm();};
 await click('[data-tab=finance]');await click('[data-fintab=cartoes]');
 await page.fill('#name','Cartão fictício');await page.fill('#issuer','Banco fictício');await page.fill('#limit','1000,00');await page.fill('#close','31');await click('#card-form button[type=submit]');
 await page.locator('#preview').waitFor({state:'visible'});await confirm('#cards-lab #confirm');
 let d=await db(),card=d.cardProfiles[0];assert.equal(d.cardTerms[0].creditLimit,100000);
 assert.equal(d.accounts.find(a=>a.id===card.accountId).type,'credit');
 await click('[data-fintab=transacoes]');await click('#fab');await click('[data-add=expense]');await page.selectOption('#tx-acc',card.accountId);await page.fill('#tx-amount','100,00');await page.fill('#tx-note','Compra fictícia');await click('#tx-save');await confirm();
 const purchase=(await db()).transactions[0];
 await click('[data-fintab=faturas]');await page.selectOption('#operation','generate');await click('#invoice-form button[type=submit]');await confirm('#invoices-lab #confirm');
 await page.selectOption('#operation','link-item');await page.selectOption('#transaction',purchase.id);await click('#invoice-form button[type=submit]');await confirm('#invoices-lab #confirm');
 d=await db();assert.equal(d.cardInvoiceItems.length,1);assert.equal(d.cardInvoiceItems[0].transactionId,purchase.id);
 await click('[data-tab=assistant]');await send('Gastei 25,00 no mercado');assert.equal((await db()).transactions.length,2);
 await click('[data-undo]');await confirm();assert.equal((await db()).transactions.length,1);assert.ok((await db()).chat.some(m=>m.action?.undone));
 await send('Lembrar de pagar aluguel dia 5');assert.equal((await db()).tasks.length,1);
 await send('Reunião amanhã às 15h');assert.equal((await db()).events.length,1);
 await send('Paguei a fatura do cartão fictício 40,00');
 await page.locator('#afr-confirm').waitFor({state:'visible'});await page.selectOption('#afr-origin','demo-bank');await page.selectOption('#afr-dest',card.accountId);await page.fill('#afr-amount','40,00');await click('#afr-confirm');await confirm();
 d=await db();const payment=d.transactions.find(t=>t.type==='transfer');assert.ok(payment);assert.equal(payment.amount,4000);assert.equal(d.cardPaymentAllocations.length,0);assert.equal(d.transactions.length,2);
 await click('[data-assistant-link]');await page.fill('#as-link-amount','40,00');await click('#as-link-preview');assert.match(await page.locator('#as-link-summary').textContent(),/40,00/);await confirm('#as-link-confirm');
 d=await db();assert.equal(d.cardPaymentAllocations.length,1);assert.equal(d.cardPaymentAllocations[0].amount,4000);assert.equal(d.transactions.length,2);
 const linkedRevision=await status();await page.locator('[data-undo]').last().click();await page.getByText(/Base alterada; revise o registro original/).waitFor();assert.equal(await status(),linkedRevision);assert.equal((await db()).transactions.length,2);
 // The linked transaction cannot be modified by generic UI.
 await click('[data-tab=finance]');await click('[data-fintab=transacoes]');await page.locator('[data-tx-id]').filter({hasText:'Compra fictícia'}).click();await page.fill('#tx-amount','110,00');const before=await status();await click('#tx-save');await page.getByText(/Lançamento vinculado/).waitFor();assert.equal(await status(),before);assert.equal((await db()).transactions.find(t=>t.id===purchase.id).amount,10000);await click('#sheet-root [data-close]');
 await page.reload();await page.waitForFunction(()=>document.querySelector('#actual-ui-status').textContent.includes('revisão'));await click('[data-tab=assistant]');assert.ok((await db()).cardPaymentAllocations.length===1);
 const dims=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,keys:Object.keys(localStorage),status:document.querySelector('#actual-ui-status').textContent}));
 assert.ok(dims.document<=dims.viewport);assert.ok(dims.keys.every(k=>k.startsWith('vidaplus.homologacao.v5.actual-ui.')));assert.deepEqual(errors,[]);
 console.log(width,height,dims.status,'OK',dims.keys.length,'chaves isoladas');
 await context.close();
}
}finally{await browser.close()}
