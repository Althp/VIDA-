import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = path.join(root, 'www', 'js');

const args = process.argv.slice(2);
const positional = args.filter((arg) => !arg.startsWith('--'));

if (!positional.length || args.includes('--help') || args.includes('-h')) {
  console.log('Uso: node tools/export-csv.mjs <backup.json|-> [saida.csv]');
  console.log('Gera o mesmo CSV de lançamentos do app a partir de um backup JSON (exportado no celular ou no PC).');
  console.log('Sem saida.csv, grava "vidaplus-lancamentos-AAAA-MM-DD.csv" na pasta atual.');
  console.log('Use - como entrada para ler o JSON da entrada padrao (stdin).');
  process.exit(positional.length ? 0 : 1);
}

const [input, outputArg] = positional;

function fail(message) {
  console.error(message);
  process.exit(1);
}

let raw;
try {
  raw = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(input, 'utf8');
} catch (e) {
  fail(`Nao foi possivel ler "${input}": ${e.message}`);
}

let parsed;
try {
  parsed = JSON.parse(raw.trim());
} catch (e) {
  fail('JSON invalido — verifique o arquivo de backup.');
}
if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
  fail('Esse arquivo nao parece ser um backup do Vida+ (sem lista de lancamentos).');
}

const store = {};
const localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const sandbox = {
  console, Math, Date, JSON, Intl, Number, String, Array, Object, Map, Set, RegExp, Error,
  Promise, parseInt, parseFloat, isFinite, isNaN,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  localStorage,
};
const ctx = vm.createContext(sandbox);

for (const file of ['core.js', 'finance.js']) {
  const code = fs.readFileSync(path.join(jsDir, file), 'utf8');
  vm.runInContext(code, ctx, { filename: file });
}

vm.runInContext(`db = normalizeDB(${JSON.stringify(parsed)});`, ctx);
const csv = vm.runInContext('transactionsCSV()', ctx);
const today = vm.runInContext('todayISO()', ctx);
const count = vm.runInContext('db.transactions.length', ctx);

const outPath = path.resolve(outputArg || `vidaplus-lancamentos-${today}.csv`);
try {
  fs.writeFileSync(outPath, csv, 'utf8');
} catch (e) {
  fail(`Nao foi possivel gravar "${outPath}": ${e.message}`);
}

console.log(`CSV gerado: ${outPath} (${count} lancamento${count === 1 ? '' : 's'})`);
