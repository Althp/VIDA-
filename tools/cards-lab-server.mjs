// Serve only synthetic lab assets, on loopback only. No production/data paths.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const files=new Map([
  ['/tools/vida-v5-lab.html',['./vida-v5-lab.html','text/html; charset=utf-8']],['/tools/vida-v5-lab.mjs',['./vida-v5-lab.mjs','text/javascript; charset=utf-8']],['/tools/vida-v5-transport.mjs',['./vida-v5-transport.mjs','text/javascript; charset=utf-8']],['/www/js/vida-v5-runtime.mjs',['../www/js/vida-v5-runtime.mjs','text/javascript; charset=utf-8']],
  ['/tools/invoices-lab.html',['./invoices-lab.html','text/html; charset=utf-8']],['/tools/invoices-lab.mjs',['./invoices-lab.mjs','text/javascript; charset=utf-8']],['/www/js/invoices-v5.mjs',['../www/js/invoices-v5.mjs','text/javascript; charset=utf-8']],
  ['/',['./cards-lab.html','text/html; charset=utf-8']],['/tools/cards-lab.html',['./cards-lab.html','text/html; charset=utf-8']],
  ['/cards-lab.mjs',['./cards-lab.mjs','text/javascript; charset=utf-8']],['/tools/cards-lab.mjs',['./cards-lab.mjs','text/javascript; charset=utf-8']],
  ['/www/js/cards-v5.mjs',['../www/js/cards-v5.mjs','text/javascript; charset=utf-8']],['/www/js/schema-v5.mjs',['../www/js/schema-v5.mjs','text/javascript; charset=utf-8']]
]);
const port=Number(process.env.PORT||8097);
http.createServer(async(req,res)=>{
  const f=files.get(req.url);
  if(req.method!=='GET'||!f){res.writeHead(404);res.end();return}
  try{const data=await readFile(new URL(f[0],import.meta.url));res.writeHead(200,{'Content-Type':f[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"});res.end(data)}catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Homologação: http://127.0.0.1:'+port+'/tools/cards-lab.html'));
