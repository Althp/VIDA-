import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

const source = readFileSync(new URL('../www/sw.js', import.meta.url), 'utf8');
const name = source.match(/const CACHE = '([^']+)'/)[1];
const base = 'https://example.test/VIDA-/';
const paths = [...source.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const urls = paths.map(p => new URL(p, base).href);
const index = base + 'index.html';
const core = base + 'js/core.js';
const main = base + 'js/main.js';
const original = new Map(paths.map((p,i) => [urls[i],readFileSync(new URL('../www/' + (p === './' ? 'index.html' : p),import.meta.url))]));
function harness() {
  const listeners = {}, stores = new Map(), downloads = [], deleted = [];
  let offline = false, broken = false, quota = false, updates = 0;
  const network = new Map(original);
  function get(name) {
    if (!stores.has(name)) stores.set(name,new Map());
    return stores.get(name);
  }
  const caches = {
    async open(key) {
      if (broken) throw Error('cache indisponível');
      return { async match(url) {return get(key).get(url)?.clone();},
        async put(url,response){if(quota)throw Error('quota');get(key).set(url,response.clone());} };
    },
    async keys(){return [...stores.keys()];},
    async delete(key){deleted.push(key);return stores.delete(key);}
  };
  const ctx = vm.createContext({URL,Request,Response,Map,Set,Uint8Array,Promise,AbortController,setTimeout,clearTimeout,
    crypto:webcrypto,caches,fetch:async (url,options) => {
      downloads.push([url,options]);if(offline)throw Error('offline');
      return new Response(network.get(url) ?? 'missing',{status:network.has(url)?200:404});
    },
    self:{location:new URL('sw.js',base),registration:{async update(){updates++;}},
      addEventListener:(key,fn)=>listeners[key]=fn}});
  vm.runInContext(source,ctx);
  const event = key => {let promise;listeners[key]({waitUntil:p=>promise=p});return promise;};
  const request = async (url, mode='same-origin', method='GET') => {
    let response, work;listeners.fetch({request:{url,mode,method},respondWith:p=>response=p,waitUntil:p=>work=p});
    const r=await response;await work;return r;
  };
  return {stores,cache:get(name),network,downloads,deleted,install:()=>event('install'),activate:()=>event('activate'),request,
    setOffline:v=>offline=v,setBroken:v=>broken=v,setQuota:v=>quota=v,updates:()=>updates};
}
test('instalação íntegra permite abertura offline inclusive navegação com query', async()=>{
  const h=harness();await h.install();await h.activate();h.setOffline(true);
  assert.equal(h.cache.size,urls.length);
  assert.equal((await h.request(base+'?utm=1','navigate')).status,200);
  assert.equal((await h.request(core)).status,200);
  assert.equal(h.downloads.length,urls.length);
});
test('cache ausente/incompleto é recuperado online e permanece acessível offline',async()=>{
  const h=harness();await h.install();h.cache.delete(index);h.cache.delete(main);
  const response=await h.request(base,'navigate');assert.equal(response.status,200);
  assert(h.cache.has(index));assert(h.cache.has(main));h.setOffline(true);
  assert.equal((await h.request(index,'navigate')).status,200);
});
test('cache totalmente expurgado pelo navegador recupera inicialização',async()=>{
  const h=harness();assert.equal((await h.request(base,'navigate')).status,200);
  h.setOffline(true);assert.equal((await h.request(base,'navigate')).status,200);
});
test('cache ausente offline mostra página de recuperação com botão e checa atualização',async()=>{
  const h=harness();h.setOffline(true);
  const response=await h.request(base,'navigate');assert.equal(response.status,503);
  assert.match(response.headers.get('content-type'),/text\/html/);
  const html=await response.text();assert.match(html,/Tentar novamente/);assert.match(html,/Não desinstale/);
  assert.equal(h.updates(),1);
  h.setOffline(false);assert.equal((await h.request(base,'navigate')).status,200);
});
test('arquivo de outra versão não é executado, armazenado ou misturado com a versão atual',async()=>{
  const h=harness();await h.install();h.cache.delete(core);h.network.set(core,'const APP_VERSION = "9.9.9";');
  assert.equal((await h.request(base,'navigate')).status,503);
  assert.equal((await h.request(core)).status,503);assert(!h.cache.has(core));
  h.network.set(core,original.get(core));assert.equal((await h.request(base,'navigate')).status,200);
});
test('cache contaminado é reparado com bytes da própria versão',async()=>{
  const h=harness();await h.install();h.cache.set(core,new Response('versão errada'));
  const response=await h.request(core);assert.equal(await response.text(),original.get(core).toString());
  assert.equal(await h.cache.get(core).text(),original.get(core).toString());
});
test('instalação com recurso incorreto/404 ou quota não pode ativar',async()=>{
  const h=harness();h.network.delete(main);await assert.rejects(h.install());
  assert.equal(h.cache.size,0);
  h.network.set(main,'errado');await assert.rejects(h.install());assert.equal(h.cache.size,0);
  h.network.set(main,original.get(main));h.setQuota(true);await assert.rejects(h.install());
});
test('ativação preserva o cache anterior, versões futuras e namespaces externos; não limpa cache incompleto',async()=>{
  const h=harness();const keys=['vidaplus-1.8.0','vidaplus-1.9.4','vidaplus-99.0.0','vidaplus-1.9.0-rc.2','vida-v5-homologacao-shell-1.8.18','outro-app'];
  for(const key of keys)h.stores.set(key,new Map());
  for(const [url,bytes] of original)h.stores.get('vidaplus-1.9.4').set(url,new Response(bytes));
  await h.activate();assert.deepEqual(h.deleted,[]);
  await h.install();await h.activate();assert.deepEqual(h.deleted,['vidaplus-1.8.0']);
  for(const key of keys.slice(1))assert(h.stores.has(key));
});
test('cache histórico incompleto não causa a exclusão do último cache utilizável',async()=>{
  const h=harness();
  h.stores.set('vidaplus-1.9.3',new Map([...original].map(([url,bytes])=>[url,new Response(bytes)])));
  h.stores.set('vidaplus-1.9.4',new Map());
  await h.install();await h.activate();assert.deepEqual(h.deleted,[]);
  assert(h.stores.has('vidaplus-1.9.3'));
});
test('falha de CacheStorage ou quota permite uso online validado, mas não finge disponibilidade offline',async()=>{
  const h=harness();h.setBroken(true);assert.equal((await h.request(base,'navigate')).status,200);
  h.setBroken(false);h.setQuota(true);assert.equal((await h.request(base,'navigate')).status,200);
  h.setOffline(true);assert.equal((await h.request(base,'navigate')).status,503);
});
test('reparos concorrentes do mesmo recurso usam apenas um download',async()=>{
  const h=harness();const results=await Promise.all([h.request(core),h.request(core+'?v=1')]);
  assert(results.every(r=>r.status===200));assert.equal(h.downloads.length,1);
});
test('nenhuma interceptação de Drive, API, POST, verificação de versão ou recuperação legada',async()=>{
  const h=harness();
  for(const url of ['https://drive.google.com/test',base+'api',base+'sw.js?version-check=1',base+'recover.html'])assert.equal(await h.request(url),undefined);
  assert.equal(await h.request(core,'same-origin','POST'),undefined);
  assert(!source.includes('localStorage'));assert(!source.includes('indexedDB'));
  assert(!/\.skipWaiting\s*\(|\.clients\.claim\s*\(/.test(source));
});
