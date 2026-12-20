// Serve only synthetic lab assets, on loopback only. No production/data paths.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export const files=new Map([
  ...['vida-v5-rc2-panel','vida-v5-rc3-panel'].map(name=>['/tools/'+name+'.mjs',['./'+name+'.mjs','text/javascript; charset=utf-8']]),
  ...['migration-rc2','release-readiness'].map(name=>['/www/js/'+name+'.mjs',['../www/js/'+name+'.mjs','text/javascript; charset=utf-8']]),
  ['/tools/vida-v5-offline.mjs',['./vida-v5-offline.mjs','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-actual-sync.mjs',['./vida-v5-actual-sync.mjs','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-app-oauth.html',['../www/index.html','text/html; charset=utf-8']],
  ['/tools/vida-v5-app.html',['../www/index.html','text/html; charset=utf-8']],
  ['/tools/vida-v5-app-flag.js',['./vida-v5-app-flag.js','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-security.mjs',['./vida-v5-security.mjs','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-app.mjs',['./vida-v5-app.mjs','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-panels.css',['./vida-v5-panels.css','text/css; charset=utf-8']],
  ['/www/styles.css',['../www/styles.css','text/css; charset=utf-8']],
  ...['core','tasks','agenda','finance','assistant','home','search','main'].map(name=>['/www/js/'+name+'.js',['../www/js/'+name+'.js','text/javascript; charset=utf-8']]),
  ['/tools/operational-lab.mjs',['./operational-lab.mjs','text/javascript; charset=utf-8']],
  ['/www/js/operational-form-plan.js',['../www/js/operational-form-plan.js','text/javascript; charset=utf-8']],['/www/js/operational-invariants.mjs',['../www/js/operational-invariants.mjs','text/javascript; charset=utf-8']],
  ['/www/js/transaction-form-plan.js',['../www/js/transaction-form-plan.js','text/javascript; charset=utf-8']],
  ...['vida-v5-operations','vida-v5-forms','vida-v5-auto','drive-v5'].map(name=>['/www/js/'+name+'.mjs',['../www/js/'+name+'.mjs','text/javascript; charset=utf-8']]),
  ['/tools/vida-v5-oauth.html',['./vida-v5-lab.html','text/html; charset=utf-8']],['/tools/vida-v5-oauth.mjs',['./vida-v5-oauth.mjs','text/javascript; charset=utf-8']],
  ['/tools/vida-v5-lab.html',['./vida-v5-lab.html','text/html; charset=utf-8']],['/tools/vida-v5-lab.mjs',['./vida-v5-lab.mjs','text/javascript; charset=utf-8']],['/tools/vida-v5-transport.mjs',['./vida-v5-transport.mjs','text/javascript; charset=utf-8']],['/www/js/vida-v5-runtime.mjs',['../www/js/vida-v5-runtime.mjs','text/javascript; charset=utf-8']],
  ['/tools/invoices-lab.html',['./invoices-lab.html','text/html; charset=utf-8']],['/tools/invoices-lab.mjs',['./invoices-lab.mjs','text/javascript; charset=utf-8']],['/www/js/invoices-v5.mjs',['../www/js/invoices-v5.mjs','text/javascript; charset=utf-8']],
  ['/',['./cards-lab.html','text/html; charset=utf-8']],['/tools/cards-lab.html',['./cards-lab.html','text/html; charset=utf-8']],
  ['/tools/cards-lab.mjs',['./cards-lab.mjs','text/javascript; charset=utf-8']],['/cards-lab.mjs',['./cards-lab.mjs','text/javascript; charset=utf-8']],['/tools/cards-lab.mjs',['./cards-lab.mjs','text/javascript; charset=utf-8']],
  ['/www/js/cards-v5.mjs',['../www/js/cards-v5.mjs','text/javascript; charset=utf-8']],['/www/js/schema-v5.mjs',['../www/js/schema-v5.mjs','text/javascript; charset=utf-8']]
]);
const port=Number(process.env.PORT||8097);
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))http.createServer(async(req,res)=>{
  const f=files.get(req.url);
  if(req.method!=='GET'||!f){res.writeHead(404);res.end();return}
  try{let data=await readFile(new URL(f[0],import.meta.url));const actualOAuth=req.url==='/tools/vida-v5-app-oauth.html',oauth=actualOAuth||req.url==='/tools/vida-v5-oauth.html';
    if(req.url==='/tools/vida-v5-app.html'||actualOAuth){
      const templates=(await readFile(new URL('./vida-v5-lab.html',import.meta.url),'utf8')).match(/<template id="tpl-(?:cards|invoices)">[\s\S]*?<\/template>/g);
      if(templates?.length!==2)throw Error('Templates indisponíveis');
      data=data.toString()
        .replace('</head>','<link rel="stylesheet" href="/tools/vida-v5-panels.css"></head>')
        .replace(/<link rel="(?:manifest|apple-touch-icon|icon)"[^>]*>/g,'')
        .replace('href="styles.css"','href="/www/styles.css"')
        .replace('<div id="app">','<div id="app" inert>')
        .replace('<main id="views">','<header style="padding:12px;text-align:center;background:#ffe6a0;color:#442d00"><strong>Homologação local — somente dados fictícios</strong><div id="actual-ui-status" role="status">Inicializando…</div><button type="button" id="actual-ui-security" class="btn small ghost" style="margin-top:6px">Central de segurança</button></header><main id="views">')
        .replace(/<script src="js\/(?!core\.js|operational-form-plan\.js|transaction-form-plan\.js|finance\.js|assistant\.js|home\.js|search\.js|tasks\.js|agenda\.js|main\.js)[^"]+"><\/script>/g,'')
        .replaceAll('src="js/','src="/www/js/')
        .replace('<script src="/www/js/core.js">','<script src="/tools/vida-v5-app-flag.js"></script><script src="/www/js/core.js">')
        .replace('</body>',templates.join('')+'<dialog id="actual-ui-review" style="width:min(90vw,420px);max-height:85vh;padding:20px;border-radius:16px;border:1px solid #aaa"><h2>Revisar alteração V5</h2><p></p><ul></ul><div class="form-actions"><button type="button" class="btn ghost" data-lab-cancel>Cancelar</button><button type="button" class="btn primary" data-lab-approve>Confirmar</button></div></dialog><script type="module" src="/tools/vida-v5-app.mjs"></script></body>');
    }
    if(actualOAuth)data=data.toString()
      .replace('<body','<body data-actual-oauth="true"')
      .replace('<div id="app" inert>','<section id="actual-oauth-setup" style="padding:12px"><h2>Drive de homologação V5</h2><p>Somente dados fictícios. Use um Client ID web exclusivo de teste e uma pasta de homologação. Token apenas em memória. A base local de teste sem Drive não será enviada.</p><label for="actual-oauth-client">Client ID de teste</label><input class="input" id="actual-oauth-client" autocomplete="off"><label for="actual-oauth-folder">ID da pasta (vazio cria pasta nova)</label><input class="input" id="actual-oauth-folder" autocomplete="off"><button class="btn primary" id="actual-oauth-connect">Autorizar e verificar pasta</button><button class="btn ghost" id="actual-oauth-disconnect" hidden>Desconectar / reconectar</button><p id="actual-oauth-message" role="status"></p></section><div id="app" inert>')
      .replace('<main id="views">','<section id="actual-sync-controls" hidden style="padding:12px"><button class="btn primary" id="actual-sync-now">Sincronizar Drive de teste</button><label><input type="checkbox" id="actual-sync-auto"> Automática a cada minuto</label><p id="actual-sync-status" role="status"></p><p id="actual-sync-last"></p><p class="hint">Sincronize em qualquer área. Formulários, revisões e rascunhos pendentes pausam a sincronização.</p></section><main id="views">');
    if(oauth)data=data.toString().replace('<body>','<body data-oauth-lab="true">').replace('</head>','<script src="https://accounts.google.com/gsi/client" async></script></head>');
    res.writeHead(200,{'Cross-Origin-Opener-Policy':oauth?'same-origin-allow-popups':'same-origin','Content-Type':f[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':oauth?"default-src 'none'; script-src 'self' https://accounts.google.com; style-src 'unsafe-inline' https://accounts.google.com; connect-src https://accounts.google.com https://www.googleapis.com; frame-src https://accounts.google.com; form-action 'none'; base-uri 'none'":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'" });res.end(data)}catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Homologação: http://127.0.0.1:'+port+'/tools/cards-lab.html'));
