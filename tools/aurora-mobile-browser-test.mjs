// Optional geometry regression against the isolated, synthetic loopback preview.
// No browser runtime or external connection is required by the default CI.
import assert from 'node:assert/strict';
const url=new URL(process.env.VIDA_AURORA_PREVIEW_URL||'http://127.0.0.1:4173/');
assert.equal(url.hostname,'127.0.0.1','Apenas homologação local');
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{}),...(process.env.VIDA_CHROMIUM_ARGS?{args:JSON.parse(process.env.VIDA_CHROMIUM_ARGS)}:{})});
try {
 for(const [width,height] of [[320,568],[375,667],[390,844],[667,375],[768,1024]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<768,hasTouch:true,serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url.href);
  await page.getByText('Dados fictícios · Drive desativado').waitFor();
  const bounds=()=>page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth}));
  const noOverflow=async(area)=>{const b=await bounds();assert.ok(b.doc<=b.width+1,width+' '+area+' overflow '+JSON.stringify(b));};
  for(const theme of ['light','dark']){
   await page.locator('[data-preview-theme='+theme+']').click();
   assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
   for(const tab of ['home','finance','agenda','tasks','assistant']){
    await page.locator('.tab[data-tab='+tab+']').click();
    await noOverflow(tab+' '+theme);
   }
   if(width<768){
    const drive=page.locator('.mobile-drive-tab');assert.ok(await drive.isVisible());
    const rect=await drive.boundingBox();assert.ok(rect.width>=44 && rect.height>=44, width+' alvo Drive '+JSON.stringify(rect));
    await drive.click();await page.locator('#sheet-root.open').waitFor();
    assert.match(await page.locator('#sheet-root h2').innerText(),/Sincronizar no Google Drive/);
    assert.ok(await page.locator('#drive-sync-start').isDisabled());
    await page.locator('#sheet-root [data-close]').click();
    await page.locator('#sheet-root.open').waitFor({state:'detached'});
   }
   await page.locator('.tab[data-tab=home]').click();
   await page.locator('#fab').click();
   await page.locator('[data-add=expense]').click();
   await page.locator('#tx-amount').fill('25,00');
   const z=await page.locator('.sheet').boundingBox();
   assert.ok(z.x>=-1&&z.x+z.width<=width+1,width+' modal excede a tela');
   assert.ok(await page.locator('#tx-save').isVisible(),'salvar ausente');
   await page.locator('#sheet-root [data-close]').click();
   await page.locator('#sheet-root.open').waitFor({state:'detached'});
  }
  assert.deepEqual(errors,[],width+' erros JS');
  console.log('PASS '+width+'×'+height+' — 5 áreas, 2 temas, Drive, formulário');
  await context.close();
 }
}finally{await browser.close();}
