// Optional geometry regression using actual www assets on a loopback server.
// VIDA_PLAYWRIGHT_MODULE may point to a locally installed Playwright module.
import assert from 'node:assert/strict';
const url=new URL(process.env.VIDA_AURORA_PREVIEW_URL||'http://127.0.0.1:4187/');
assert.equal(url.hostname,'127.0.0.1','Apenas loopback');
const {chromium}=await import(process.env.VIDA_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.VIDA_CHROMIUM_PATH?{executablePath:process.env.VIDA_CHROMIUM_PATH}:{})});
try {
  for(const [width,height] of [[390,844],[600,900],[768,1024],[820,1180],[1024,768],[1194,834],[1366,1024],[1440,900],[1920,1080]]){
    const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,serviceWorkers:'block'});
    try{
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(url.href);
      await page.locator('#ob-demo').click();
      await page.locator('#sheet-root.open').waitFor({state:'detached'});
      const data=await page.evaluate(()=>localStorage.getItem('vidaplus.v2'));
      assert.equal(JSON.parse(data).version,4);
      for(const theme of ['light','dark']){
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        for(const tab of ['home','finance','agenda','tasks','assistant']){
          await page.locator('.tab[data-tab='+tab+']').click();
          const geom=await page.evaluate(tab=>{
            const v=document.querySelector('#view-'+tab),r=v.getBoundingClientRect(),n=document.querySelector('#tabbar').getBoundingClientRect();
            return {scroll:document.documentElement.scrollWidth,width:innerWidth,left:r.left,right:r.right,navRight:n.right,display:getComputedStyle(v).display};
          },tab);
          assert.ok(geom.scroll<=width+1,JSON.stringify({width,tab,theme,geom}));
          assert.ok(geom.right<=width+1,JSON.stringify(geom));
          if(width>=768)assert.ok(geom.left>=geom.navRight-1,JSON.stringify({width,tab,geom}));
          if(width>=1024&&['home','agenda'].includes(tab))assert.equal(geom.display,'grid');
          if(tab==='finance'){
            for(const fin of ['resumo','transacoes','orcamentos','metas','fechamentos','projecao']){
              await page.locator('[data-fintab='+fin+']').click();
              assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+theme+' '+fin);
              if(width>=1024&&fin==='resumo')assert.equal(await page.locator('#fin-body').evaluate(e=>getComputedStyle(e).display),'grid');
            }
          }
        }
        const drive=page.locator(width>=1200?'[data-desktop-action=sync]':'.mobile-drive-tab');const rect=await drive.boundingBox();
        assert.ok(rect&&rect.width>=44&&rect.height>=44,JSON.stringify({width,rect}));
        await drive.click();await page.locator('#sheet-root.open').waitFor();await page.locator('#sheet-root [data-close]').first().click();
        await page.locator('#sheet-root.open').waitFor({state:'detached'});
        await page.locator('.tab[data-tab=home]').click();
        await page.locator(width>=1200?'[data-desktop-action=add]':'#fab').click();await page.locator('[data-add=expense]').click();
        await page.locator('#tx-amount').fill('25,00');
        const sheet=await page.locator('.sheet').boundingBox();
        assert.ok(sheet.x>=-1&&sheet.x+sheet.width<=width+1,JSON.stringify({width,sheet}));
        assert.ok(await page.locator('#tx-save').isVisible());
        await page.locator('#sheet-root [data-close]').first().click();
        await page.locator('#sheet-root.open').waitFor({state:'detached'});
      }
      assert.deepEqual(errors,[]);
      assert.equal(await page.evaluate(()=>localStorage.getItem('vidaplus.v2')),data,'base alterada pela navegação');
      console.log('PASS '+width+'×'+height+' — 5 áreas, 6 abas financeiras, temas, Drive, formulário, base intacta');
    }finally{await ctx.close();}
  }
}finally{await browser.close();}
