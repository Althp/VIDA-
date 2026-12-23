import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const worker = new URL('../www/sw.js', import.meta.url);
const source = readFileSync(worker, 'utf8');
const assets = source.match(/const ASSETS = \[([\s\S]*?)\];/)?.[1];
if (!assets) throw Error('Lista de recursos do PWA ausente');
const paths = [...assets.matchAll(/'([^']+)'/g)].map(match => match[1]);
const hashes = Object.fromEntries(paths.map(path => [
  path, createHash('sha256').update(readFileSync(new URL(path === './' ? './index.html' : path, worker))).digest('hex')
]));
const replacement = 'const INTEGRITY = ' + JSON.stringify(hashes, null, 2) + ';';
const pattern = /const INTEGRITY = \{[\s\S]*?\};/;
if (!pattern.test(source)) throw Error('Manifesto de integridade ausente');
const generated = source.replace(pattern, replacement);
if (process.argv.includes('--write')) {
  writeFileSync(worker, generated);
  console.log('Integridade do PWA atualizada.');
} else if (source !== generated) {
  console.error('Integridade desatualizada: execute npm run pwa:integrity.');
  process.exitCode = 1;
} else console.log('Integridade do PWA verificada.');
