// Package only the dedicated hosted shell. Run after all dist files are final.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const dist=resolve(process.argv[2]||'.');
const source=await readFile(new URL('./vida-v5-sw.js',import.meta.url),'utf8');
const assets=vm.runInNewContext(source+'\nASSETS',{self:{addEventListener(){}}});
const integrity={};
for(const path of assets){
  const bytes=await readFile(resolve(dist,path==='/'?'index.html':path.slice(1)));
  integrity[path]=createHash('sha256').update(bytes).digest('hex');
}
await writeFile(resolve(dist,'vida-v5-sw.js'),source.replace('const INTEGRITY=null;', 'const INTEGRITY='+JSON.stringify(integrity)+';'));
console.log('PWA:',assets.length,'recursos SHA-256 verificados para o manifesto de instalação');
