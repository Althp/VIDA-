// Serve only synthetic lab assets, on loopback only. No production/data paths.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const files=new Map([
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
http.createServer(async(req,res)=>{
  const f=files.get(req.url);
  if(req.method!=='GET'||!f){res.writeHead(404);res.end();return}
  try{let data=await readFile(new URL(f[0],import.meta.url));const oauth=req.url==='/tools/vida-v5-oauth.html';
    if(oauth)data=data.toString().replace('<body>','<body data-oauth-lab="true">').replace('</head>','<script src="https://accounts.google.com/gsi/client" async></script></head>');
    res.writeHead(200,{'Content-Type':f[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':oauth?"default-src 'none'; script-src 'self' https://accounts.google.com; style-src 'unsafe-inline' https://accounts.google.com; connect-src https://accounts.google.com https://www.googleapis.com; frame-src https://accounts.google.com; form-action 'none'; base-uri 'none'":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'" });res.end(data)}catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Homologação: http://127.0.0.1:'+port+'/tools/cards-lab.html'));
