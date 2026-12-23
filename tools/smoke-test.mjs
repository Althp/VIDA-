import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = path.join(root, 'www', 'js');

const store = {};
const localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const sandbox = {
  console, Math, Date, JSON, Intl, Number, String, Array, Object, Map, Set, RegExp, Error,
  Promise, parseInt, parseFloat, isFinite, isNaN, btoa, atob,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  localStorage,
};
const ctx = vm.createContext(sandbox);

for (const f of ['core.js', 'operational-form-plan.js', 'transaction-form-plan.js', 'finance.js', 'financial-insights.js', 'agenda.js', 'tasks.js', 'home.js', 'assistant.js', 'sync.js', 'main.js']) {
  const code = fs.readFileSync(path.join(jsDir, f), 'utf8');
  vm.runInContext(code, ctx, { filename: f });
}

const results = [];
const pending = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (e) {
    results.push({ name, ok: false, detail: e && e.message ? e.message : String(e) });
  }
}
function checkAsync(name, fn) {
  const entry = { name, ok: false, detail: '' };
  results.push(entry);
  pending.push((async () => {
    try {
      entry.detail = (await fn()) || '';
      entry.ok = true;
    } catch (e) {
      entry.detail = e && e.message ? e.message : String(e);
      entry.ok = false;
    }
  })());
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }

const run = (code) => vm.runInContext(code, ctx);

check('default DB carregado', () => {
  const n = run('db.categories.length');
  assert(n === 14, 'categorias: ' + n);
  return n + ' categorias';
});

check('parseMoney', () => {
  assert(run("parseMoney('45,90')") === 4590);
  assert(run("parseMoney('1.234,56')") === 123456);
  assert(run("parseMoney('3.000')") === 300000);
  return 'ok';
});

check('despesa via chat', () => {
  const r = run("assistantReply('gastei 45,90 no mercado')");
  const tx = run('db.transactions[0]');
  assert(tx && tx.amount === 4590, 'valor: ' + (tx && tx.amount));
  assert(tx.categoryId === 'cat-food', 'cat: ' + tx.categoryId);
  assert(tx.type === 'expense');
  assert(r.text.includes('45,90'), r.text);
  assert(/Alimenta/i.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('receita via chat', () => {
  const r = run("assistantReply('recebi 3000 de salário')");
  const tx = run('db.transactions[db.transactions.length-1]');
  assert(tx.type === 'income' && tx.amount === 300000, 'tx: ' + JSON.stringify(tx));
  assert(tx.categoryId === 'cat-salary', 'cat: ' + tx.categoryId);
  return r.text.replace(/\n/g, ' | ');
});

check('evento via chat', () => {
  const r = run("assistantReply('Reunião amanhã às 15h')");
  const ev = run('db.events[0]');
  assert(ev, 'sem evento');
  assert(ev.title === 'Reunião', 'titulo: ' + ev.title);
  assert(ev.start === '15:00', 'hora: ' + ev.start);
  assert(ev.date === run('addDays(todayISO(), 1)'), 'data: ' + ev.date);
  return r.text.replace(/\n/g, ' | ') + ' [' + ev.date + ' ' + ev.start + ']';
});

check('evento com dia e hora', () => {
  const r = run("assistantReply('consulta médica dia 20 às 10:30')");
  const ev = run('db.events[db.events.length-1]');
  assert(/Consulta/i.test(ev.title), 'titulo: ' + ev.title);
  assert(ev.start === '10:30', 'hora: ' + ev.start);
  assert(/-20$/.test(ev.date), 'data: ' + ev.date);
  return ev.title + ' [' + ev.date + ' ' + ev.start + ']';
});

check('tarefa via chat', () => {
  const r = run("assistantReply('Lembrar de pagar aluguel dia 5')");
  const t = run('db.tasks[0]');
  assert(t, 'sem tarefa');
  assert(t.title === 'Pagar aluguel', 'titulo: ' + t.title);
  assert(/-05$/.test(t.due), 'due: ' + t.due);
  return r.text.replace(/\n/g, ' | ');
});

check('tarefa com não esquecer', () => {
  run("assistantReply('não esquecer de ligar para o João amanhã')");
  const t = run('db.tasks[db.tasks.length-1]');
  assert(/Ligar para o Jo/i.test(t.title), 'titulo: ' + t.title);
  assert(t.due === run('addDays(todayISO(), 1)'), 'due: ' + t.due);
  return t.title + ' [' + t.due + ']';
});

check('meta via chat', () => {
  const r = run("assistantReply('meta de 5000 para viagem')");
  const g = run('db.goals[0]');
  assert(g && g.target === 500000, 'goal: ' + JSON.stringify(g));
  assert(g.name === 'Viagem', 'nome: ' + g.name);
  return r.text;
});

check('orçamento via chat', () => {
  const r = run("assistantReply('orçamento de 500 para alimentação')");
  const cat = run("getCategory('cat-food')");
  assert(cat.budget === 50000, 'budget: ' + cat.budget);
  return r.text;
});

check('conta fixa via chat', () => {
  const r = run("assistantReply('conta fixa de 1200 de aluguel todo dia 5')");
  const rule = run('db.rules[0]');
  assert(rule && rule.amount === 120000, 'rule: ' + JSON.stringify(rule));
  assert(rule.description === 'Aluguel', 'desc: ' + rule.description);
  assert(rule.day === 5, 'dia: ' + rule.day);
  return r.text + ' [tx=' + run('db.transactions.filter(t=>t.ruleId).length') + ']';
});

check('pergunta: gastos do mês', () => {
  const r = run("assistantReply('Quanto gastei este mês?')");
  assert(/Gastos deste mês/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: gastos no mercado', () => {
  const r = run("assistantReply('quanto gastei no mercado?')");
  assert(/45,90/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: saldo', () => {
  const r = run("assistantReply('Qual meu saldo?')");
  assert(/saldo total/i.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: agenda amanhã', () => {
  const r = run("assistantReply('o que tenho amanhã?')");
  const out = typeof r === 'string' ? r : r.text;
  assert(/Reunião/.test(out), out);
  return out.replace(/\n/g, ' | ');
});

check('pergunta: resumo do mês', () => {
  const r = run("assistantReply('Resumo do mês')");
  assert(/Resumo deste mês/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: metas', () => {
  const r = run("assistantReply('minhas metas')");
  assert(/Viagem/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: orçamentos', () => {
  const r = run("assistantReply('como estão meus orçamentos?')");
  assert(/Alimenta/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: contas fixas', () => {
  const r = run("assistantReply('quais minhas contas fixas?')");
  assert(/Aluguel/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: tarefas', () => {
  const r = run("assistantReply('minhas tarefas')");
  assert(/Pagar aluguel/.test(r.text), r.text);
  return r.text.replace(/\n/g, ' | ');
});

check('ajuda', () => {
  const r = run("assistantReply('ajuda')");
  assert(/Registrar despesas/.test(r.text), r.text);
  return 'ok';
});

check('desfazer transação', () => {
  const before = run('db.transactions.length');
  const id = run("(() => { const r = assistantReply('gastei 10 no café'); const m = assistantPush('bot', r.text, r.action); return m.id; })()");
  const mid = run('db.transactions.length');
  run(`undoAssistantAction(${JSON.stringify(id)})`);
  const after = run('db.transactions.length');
  assert(mid === before + 1 && after === before, `${before} -> ${mid} -> ${after}`);
  return `${before} -> ${mid} -> ${after}`;
});

check('compra parcelada via chat', () => {
  const before = run('db.transactions.length');
  const r = run("assistantReply('comprei o tênis em 3x de 100')");
  const added = run(`db.transactions.slice(${before})`);
  assert(added.length === 3, 'parcelas: ' + added.length);
  assert(added.every((t) => t.amount === 10000 && t.type === 'expense'), 'valores: ' + JSON.stringify(added.map((t) => t.amount)));
  assert(added.every((t) => t.categoryId === 'cat-shop'), 'cat: ' + added.map((t) => t.categoryId).join(','));
  assert(added[0].installment && added[0].installment.total === 3 && added[0].installment.index === 1, 'installment: ' + JSON.stringify(added[0].installment));
  assert(added[1].date > added[0].date && added[2].date > added[1].date, 'datas: ' + added.map((t) => t.date).join(','));
  assert(/3x de .*100,00/.test(r.text) && /300,00/.test(r.text), r.text);
  assert(/t[eê]nis/i.test(added[0].note), 'titulo: ' + added[0].note);
  return r.text.replace(/\n/g, ' | ') + ' [' + added.map((t) => t.date).join(', ') + ']';
});

check('desfazer compra parcelada', () => {
  const before = run('db.transactions.length');
  const id = run("(() => { const r = assistantReply('comprei sapato em 2x de 50'); const m = assistantPush('bot', r.text, r.action); return m.id; })()");
  const mid = run('db.transactions.length');
  run(`undoAssistantAction(${JSON.stringify(id)})`);
  const after = run('db.transactions.length');
  assert(mid === before + 2 && after === before, `${before} -> ${mid} -> ${after}`);
  return `${before} -> ${mid} -> ${after}`;
});

check('apagar último lançamento e restaurar', () => {
  run("assistantReply('gastei 20 no cinema')");
  const before = run('db.transactions.length');
  const last = run('db.transactions[db.transactions.length - 1]');
  const r = run("assistantReply('apaga o último gasto')");
  const after = run('db.transactions.length');
  assert(after === before - 1, 'nao apagou: ' + after);
  assert(/Apaguei/.test(r.text) && /20,00/.test(r.text), r.text);
  assert(r.action && r.action.entity === 'restore-transactions' && r.action.txs.length === 1, 'action: ' + JSON.stringify(r.action));
  const id = run(`assistantPush('bot', ${JSON.stringify(r.text)}, ${JSON.stringify(r.action)}).id`);
  run(`undoAssistantAction(${JSON.stringify(id)})`);
  assert(run('db.transactions.length') === before, 'nao restaurou');
  assert(run(`db.transactions.some(t=>t.id===${JSON.stringify(last.id)})`), 'tx restaurada ausente');
  return r.text.replace(/\n/g, ' | ');
});

check('apagar último gasto parcelado remove o grupo e restaura', () => {
  const before = run('db.transactions.length');
  run("assistantReply('comprei sapato em 2x de 50')");
  const mid = run('db.transactions.length');
  const r = run("assistantReply('apaga o último gasto')");
  const after = run('db.transactions.length');
  assert(mid === before + 2 && after === before, `${before} -> ${mid} -> ${after}`);
  assert(/parcelada/i.test(r.text) && /2x de .*50,00/.test(r.text) && /100,00/.test(r.text), r.text);
  assert(r.action && r.action.entity === 'restore-transactions' && r.action.txs.length === 2, 'action: ' + JSON.stringify(r.action));
  const id = run(`assistantPush('bot', ${JSON.stringify(r.text)}, ${JSON.stringify(r.action)}).id`);
  run(`undoAssistantAction(${JSON.stringify(id)})`);
  assert(run('db.transactions.length') === mid, 'nao restaurou as 2 parcelas');
  run('db.transactions = db.transactions.filter(t => !(t.installment && t.note === "Sapato"))');
  return r.text.replace(/\n/g, ' | ');
});

check('pergunta: quanto falta para a meta', () => {
  const r = run("assistantReply('quanto falta para a meta viagem?')");
  assert(/Viagem/.test(r.text) && /Faltam/.test(r.text) && /5\.000,00/.test(r.text), r.text);
  return r.text;
});

check('CSV de lançamentos', () => {
  const csv = run('transactionsCSV()');
  assert(csv.startsWith('\ufeff'), 'sem BOM');
  const lines = csv.trim().split('\r\n');
  assert(/^"Data";"Tipo";"Categoria";"Descri/.test(lines[0]) && /"Parcela"$/.test(lines[0]), lines[0]);
  assert(lines.length === run('db.transactions.length') + 1, 'linhas: ' + lines.length);
  const parcelada = lines.find((l) => /T[eê]nis/.test(l));
  assert(parcelada && /;"-100,00";"[123]\/3"$/.test(parcelada), 'linha parcelada: ' + parcelada);
  assert(/;"-20,00";""$/.test(lines.find((l) => /cinema/i.test(l)) || ''), 'linha cinema ausente');
  return lines.length + ' linhas';
});

check('P18: extrato de período inclui datas-limite, transferência neutra e CSV completo protegido',()=>{
  const saved=run('JSON.stringify(db)'), view=run('JSON.stringify(state)');
  try{
    run(`db=defaultDB();db.transactions=[{id:'start',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date:'2025-02-28',note:'=1+1'},
      {id:'end',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:700,date:'2025-03-02',note:'Receita'},
      {id:'move',type:'transfer',accountId:'acc-cash',toAccountId:'acc-bank',amount:500,date:'2025-03-01',note:'Transferência'},
      {id:'outside',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:800,date:'2025-03-03',note:'Fora'}];
      Object.assign(state,{finMonth:'2025-03',txnFrom:'2025-02-28',txnTo:'2025-03-02',txnCategory:'',txnAccount:'acc-bank',txnSearch:'',txnFilter:'all',txnVisibleLimit:1})`);
    const before=run('JSON.stringify(db)');
    assert(run("txnFilteredRows().map(t=>t.id).join(',')")==='end,move,start','período/conta incorreto');
    const totals=run('txnReportTotals(txnFilteredRows())');assert(totals.exp===100&&totals.inc===700&&totals.transfers===1&&totals.valid,'transferência incorreta');
    const csv=run('transactionsFilteredCSV()');assert(csv.split('\r\n').length===4&&csv.includes("'=1+1")&&!csv.includes('outside'),'CSV truncado, fórmula ou filtro');
    run("state.txnCategory='cat-food'");assert(run('txnFilteredRows().length')===1,'categoria inválida');
    assert(run('transactionsCSV()').split('\r\n').length===5,'exportação integral alterada');
    assert(run('JSON.stringify(db)')===before,'relatório alterou dados');
    run("db.transactions[0].amount='abc'");assert(!run('txnReportTotals(txnFilteredRows()).valid'),'total inválido apresentado como válido');
  } finally { run('db='+saved+';Object.assign(state,'+view+')'); }
});
check('export-csv no PC reproduz o CSV do app', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vidaplus-csv-'));
  try {
    const backupPath = path.join(tmp, 'backup.json');
    const outPath = path.join(tmp, 'lancamentos.csv');
    fs.writeFileSync(backupPath, run('exportDBText()'), 'utf8');
    const res = spawnSync(process.execPath, [path.join(root, 'tools', 'export-csv.mjs'), backupPath, outPath], { encoding: 'utf8' });
    assert(res.status === 0, 'exit ' + res.status + ': ' + res.stderr);
    const csv = fs.readFileSync(outPath, 'utf8');
    assert(csv === run('transactionsCSV()'), 'CSV do PC difere do app');
    assert(csv.startsWith('\ufeff') && csv.includes('\r\n'), 'formato CSV');
    return 'identico (' + csv.split('\r\n').length + ' linhas)';
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

check('briefing e chat', () => {
  run('ensureAssistantBriefing()');
  assert(run('db.chat.length') >= 1, 'chat vazio');
  const b = run('assistantBriefingText()');
  assert(/Saldo total/.test(b), b);
  return b.split('\n')[0];
});

check('evento inválido não quebra', () => {
  run("assistantReply('reunião')");
  const ev = run('db.events[db.events.length-1]');
  assert(ev.title === 'Reunião', 'titulo: ' + ev.title);
  return 'ok';
});

check('versão consistente entre app, pacote e service worker', () => {
  const appV = run('APP_VERSION');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
  const m = sw.match(/const CACHE = 'vidaplus-([^']+)'/);
  assert(appV === pkg.version, `app ${appV} != package ${pkg.version}`);
  assert(m && m[1] === appV, `sw: ${m && m[1]}`);
  return appV;
});

check('backup automático antes de migração', () => {
  const old = {
    version: 1,
    settings: { name: 'Bia', theme: 'dark', onboarded: true },
    accounts: [],
    categories: [{ id: 'c1', name: 'Geral', type: 'expense', icon: 'layers', color: '#000000' }],
    transactions: [{ id: 't1', type: 'expense', amount: 1234, categoryId: 'c1', accountId: 'acc-bank', date: '2026-01-05', note: 'Antigo' }],
    events: [], tasks: [], goals: [], rules: [], chat: [],
  };
  const rawOld = JSON.stringify(old);
  localStorage.setItem('vidaplus.v2', rawOld);
  localStorage.removeItem('vidaplus.autobackup');
  const loaded = run('loadDB()');
  assert(loaded.version === run('DB_VERSION'), 'version: ' + loaded.version);
  assert(loaded.settings.name === 'Bia' && loaded.settings.theme === 'dark' && loaded.settings.haptics === true, 'settings: ' + JSON.stringify(loaded.settings));
  assert(loaded.transactions.length === 1 && loaded.transactions[0].note === 'Antigo', 'tx perdida');
  assert(loaded.accounts.length === 3, 'contas padrão ausentes: ' + loaded.accounts.length);
  assert(Array.isArray(loaded.accountClosings) && loaded.accountClosings.length === 0, 'fechamentos não inicializados');
  assert(Array.isArray(loaded.bills) && loaded.bills.length === 0, 'contas avulsas não inicializadas');
  assert(localStorage.getItem('vidaplus.autobackup') === rawOld, 'autobackup diferente do bruto');
  const rawCur = JSON.stringify({ ...old, version: run('DB_VERSION'), marker: 'x' });
  localStorage.setItem('vidaplus.v2', rawCur);
  run('loadDB()');
  assert(localStorage.getItem('vidaplus.autobackup') === rawOld, 'autobackup sobrescrito sem migração');
  return 'v1 -> v' + loaded.version;
});

check('saldo por conta até uma data e coleção de fechamentos sincronizável', () => {
  const a = run("db.accounts[0]");
  run(`db.transactions = [
    { id: 'before', type: 'income', amount: 10000, accountId: '${a.id}', date: '2026-12-16' },
    { id: 'after', type: 'expense', amount: 2500, accountId: '${a.id}', date: '2026-12-18' },
    { id: 'transfer', type: 'transfer', amount: 500, accountId: '${a.id}', toAccountId: 'acc-cash', date: '2026-12-16' }
  ]; db.accountClosings = [{ id: 'close:2026-12-16:${a.id}', date: '2026-12-16', accountId: '${a.id}', balance: 9500 }];`);
  assert(run(`accountBalanceAt(db.accounts[0], '2026-12-16')`) === 9500, 'saldo anterior/data errada');
  assert(run(`accountBalanceAt(db.accounts[0], '2026-12-18')`) === 7000, 'não incluiu movimento posterior');
  assert(run("SYNC_COLLECTIONS.includes('accountClosings')") === true, 'fechamentos fora da sincronização');
  return 'saldo por data e coleção de sync';
});

check('migração v2 → schema atual preserva dados e backup bruto', () => {
  const previousBackup = localStorage.getItem('vidaplus.autobackup');
  const old = { version: 2, settings: { name: 'Conta antiga' }, accounts: [{ id: 'acc-bank', name: 'Banco', initial: 1000 }], categories: [], transactions: [{ id: 'keep-tx', type: 'income', amount: 200, accountId: 'acc-bank', date: '2026-12-16' }], events: [], tasks: [], goals: [], rules: [], chat: [] };
  const raw = JSON.stringify(old);
  localStorage.setItem('vidaplus.v2', raw);
  localStorage.removeItem('vidaplus.autobackup');
  const loaded = run('loadDB()');
  assert(loaded.version === run('DB_VERSION'), 'schema: ' + loaded.version);
  assert(loaded.accountClosings.length === 0 && loaded.bills.length === 0, 'coleção não criada');
  assert(loaded.accounts[0].id === 'acc-bank' && loaded.transactions[0].id === 'keep-tx', 'dados v2 alterados');
  assert(localStorage.getItem('vidaplus.autobackup') === raw, 'backup bruto v2 ausente');
  if (previousBackup == null) localStorage.removeItem('vidaplus.autobackup');
  else localStorage.setItem('vidaplus.autobackup', previousBackup);
  return 'v2 → schema atual preserva conta e transação';
});

check('JSON corrompido preserva o bruto', () => {
  localStorage.setItem('vidaplus.v2', '{corrompido');
  const loaded = run('loadDB()');
  assert(loaded.version === run('DB_VERSION'), 'deveria cair no padrão');
  assert(localStorage.getItem('vidaplus.corrupt') === '{corrompido', 'bruto não preservado');
  return 'ok';
});

check('restaurar backup automático', () => {
  const ok = run('restoreAutoBackup()');
  assert(ok === true, 'restore falhou');
  assert(run('db.transactions.length') === 1 && run("db.transactions[0].note") === 'Antigo', 'dados restaurados errados');
  assert(run('db.settings.name') === 'Bia' && run('db.settings.haptics') === true && run('db.settings.onboarded') === true, 'settings restaurados');
  return 'ok';
});

check('lembrete de backup (backupStale)', () => {
  run("db.meta.lastBackupAt = ''");
  assert(run('backupStale()') === 'never', 'never');
  run("db.meta.lastBackupAt = addDays(todayISO(), -3)");
  assert(run('backupStale()') === '', 'recente');
  run("db.meta.lastBackupAt = addDays(todayISO(), -10)");
  assert(run('backupStale()') === 'old', 'antigo');
  return 'ok';
});

function makeFakeDrive() {
  const files = new Map();
  let seq = 0;
  const response = (payload, status = 200, raw = false) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'application/json' : '' },
    json: async () => payload,
    text: async () => raw ? String(payload) : JSON.stringify(payload),
  });
  return {
    files,
    fetch: async (input, options = {}) => {
      const url = new URL(input);
      const method = options.method || 'GET';
      if (url.pathname.endsWith('/files') && method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const result = Array.from(files.values()).filter((file) => {
          if (file.trashed) return false;
          if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) return file.mimeType === 'application/vnd.google-apps.folder' && file.name === 'Vida+';
          const parent = /'([^']+)' in parents/.exec(q)?.[1];
          if (parent && !(file.parents || []).includes(parent)) return false;
          return file.name.startsWith('vida-plus-device-');
        }).map(({ id, name, mimeType, modifiedTime, appProperties }) => ({ id, name, mimeType, modifiedTime, appProperties: appProperties?{...appProperties}:undefined }));
        return response({ files: result });
      }
      const fileMatch = /\/files\/([^/]+)$/.exec(url.pathname);
      if (fileMatch && method === 'GET') {
        const file = files.get(decodeURIComponent(fileMatch[1]));
        if (!file) return response({ error: { message: 'File not found' } }, 404);
        if (url.searchParams.has('alt')) return response(file.content, 200, true);
        return response({ id: file.id, name: file.name, mimeType: file.mimeType });
      }
      if (url.pathname.endsWith('/files') && method === 'POST' && !url.searchParams.has('uploadType')) {
        const data = JSON.parse(options.body);
        const folder = { ...data, id: `drive-${++seq}`, modifiedTime: new Date().toISOString() };
        files.set(folder.id, folder);
        return response({ id: folder.id, name: folder.name, mimeType: folder.mimeType });
      }
      if (url.pathname.endsWith('/files') && url.pathname.startsWith('/upload/drive/v3/') && method === 'POST' && url.searchParams.get('uploadType') === 'multipart') {
        const boundary = /boundary=([^;]+)/.exec(options.headers['Content-Type'])[1];
        const sections = options.body.split(`--${boundary}`).filter((part) => part.includes('Content-Type'));
        const metadata = JSON.parse(sections[0].split('\r\n\r\n')[1].trim());
        const content = sections[1].split('\r\n\r\n')[1].replace(/\r\n$/, '');
        const file = { ...metadata, id: `drive-${++seq}`, content, modifiedTime: new Date().toISOString() };
        files.set(file.id, file);
        return response({ id: file.id, name: file.name });
      }
      if (fileMatch && url.pathname.startsWith('/upload/drive/v3/') && method === 'PATCH') {
        const file = files.get(decodeURIComponent(fileMatch[1]));
        if (!file) return response({ error: { message: 'File not found' } }, 404);
        file.content = options.body;
        file.modifiedTime = new Date().toISOString();
        return response({ id: file.id, name: file.name });
      }
      if (fileMatch && method === 'PATCH') {
        const file=files.get(decodeURIComponent(fileMatch[1]));
        if(!file)return response({error:{message:'File not found'}},404);
        const patch=JSON.parse(options.body);
        if(Object.keys(patch).some(k=>k!=='appProperties'))return response({error:{message:'Unexpected destructive change'}},400);
        file.appProperties={...file.appProperties,...patch.appProperties};
        return response({id:file.id,name:file.name,appProperties:{...file.appProperties}});
      }
      return response({ error: { message: `Unexpected mock Drive request: ${method} ${url}` } }, 500);
    },
  };
}

function makeSyncContext(fetchImpl) {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const sb = {
    console, Math, Date, JSON, Intl, Number, String, Array, Object, Map, Set, RegExp, Error,
    Promise, parseInt, parseFloat, isFinite, isNaN, URL, URLSearchParams,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    localStorage, sessionStorage: {getItem:k=>store['session:'+k]??null,setItem:(k,v)=>{store['session:'+k]=String(v);}}, fetch: fetchImpl, VIDA_DRIVE_CONFIG: { clientId: 'test-client-id' },
  };
  const sctx = vm.createContext(sb);
  for (const f of ['core.js', 'operational-form-plan.js', 'transaction-form-plan.js', 'finance.js', 'sync.js']) {
    vm.runInContext(fs.readFileSync(path.join(jsDir, f), 'utf8'), sctx, { filename: f });
  }
  return { store, run: (code) => vm.runInContext(code, sctx) };
}

checkAsync('P22: sessões temporárias não aumentam dispositivos permanentes, reutilizam arquivo e preservam lançamentos',async()=>{
  const drive=makeFakeDrive(),pc=makeSyncContext(drive.fetch),a=makeSyncContext(drive.fetch),b=makeSyncContext(drive.fetch);
  pc.run("db=defaultDB();db.settings.onboarded=true;saveDB()");await pc.run("driveSyncWithToken('fake')");
  a.run("driveSetTemporary(true)");const name=a.run("driveCurrentFileName()");
  a.run("driveSession=null");assert(a.run("driveCurrentFileName()")===name,'modo não sobreviveu à recarga');
  a.run("db.transactions.push({id:'temp-a',type:'expense',amount:100,categoryId:'cat-food',accountId:'acc-bank',date:'2026-12-21'});saveDB()");
  const first=await a.run("driveSyncWithToken('fake')");
  assert(first.devices===1&&first.temporary===1,'temporário entrou na contagem permanente');
  a.run("db.transactions[0].amount=200;saveDB()");await a.run("driveSyncWithToken('fake')");
  assert([...drive.files.values()].filter(f=>f.name===name).length===1,'nova cópia na mesma sessão');
  b.run("driveSetTemporary(true);db.transactions.push({id:'temp-b',type:'income',amount:400,categoryId:'cat-salary',accountId:'acc-bank',date:'2026-12-21'});saveDB()");
  const second=await b.run("driveSyncWithToken('fake')");
  assert(second.devices===1&&second.temporary===2&&b.run("driveCurrentFileName()")!==name,'sessões não independentes');
  await pc.run("driveSyncWithToken('fake')");
  assert(pc.run("db.transactions.some(t=>t.id==='temp-a'&&t.amount===200)&&db.transactions.some(t=>t.id==='temp-b')"),'dados temporários ausentes');
  const count=drive.files.size;const noop=await b.run("driveSyncWithToken('fake')");
  assert(noop.readOnly&&drive.files.size===count,'consulta sem mudança não foi reaproveitada');
});
checkAsync('P22: consolidação verifica cópia e arquiva apenas metadados; preserva exclusões e reativa aparelhos',async()=>{
  const drive=makeFakeDrive(),pc=makeSyncContext(drive.fetch),old=makeSyncContext(drive.fetch);
  old.run("db=defaultDB();db.settings.onboarded=true;db.tasks.push({id:'gone',title:'excluir'},{id:'keep',title:'preservar'});saveDB()");
  await old.run("driveSyncWithToken('fake')");old.run("db.tasks=db.tasks.filter(t=>t.id!=='gone');saveDB()");
  await old.run("driveSyncWithToken('fake')");
  pc.run("db=defaultDB();saveDB()");await pc.run("driveSyncWithToken('fake')");
  const oldName=old.run('driveCurrentFileName()'),file=[...drive.files.values()].find(f=>f.name===oldName),raw=file.content;
  const result=await pc.run("driveSyncWithToken('fake','consolidation',["+JSON.stringify(file.id)+"])");
  assert(result.archivedCount===1&&result.archiveFailures===0&&result.devices===1&&result.archived===1,'consolidação não confirmada');
  assert(file.content===raw&&file.name===oldName&&file.appProperties.vidaArchivedAt&&!file.trashed,'arquivo original alterado/excluído');
  const own=[...drive.files.values()].find(f=>f.name===pc.run('driveCurrentFileName()'));
  const snapshot=JSON.parse(own.content);
  assert(snapshot.tasks.some(t=>t.id==='keep')&&!snapshot.tasks.some(t=>t.id==='gone')&&snapshot.meta.sync.tombstones.tasks.gone,'registros ou tombstones perdidos');
  await pc.run("driveRenameDevice("+JSON.stringify(file.id)+",'Meu PC antigo','fake')");
  assert(file.appProperties.vidaLabel==='Meu PC antigo'&&file.appProperties.vidaArchivedAt,'renomear apagou arquivo ou marcador');
  // Simulate a later upload by the original client, with the original ID.
  await new Promise(r=>setTimeout(r,5));
  old.run("db.tasks.push({id:'return',title:'voltei'});saveDB()");await old.run("driveSyncWithToken('fake')");
  const next=await pc.run("driveSyncWithToken('fake')");
  assert(next.devices===2&&pc.run("db.tasks.some(t=>t.id==='return')"),'aparelho reativado não foi reconhecido');
});
checkAsync('P22: não arquiva se leitura da cópia consolidada falhar; origem permanece intacta',async()=>{
  const drive=makeFakeDrive(),old=makeSyncContext(drive.fetch);old.run("db=defaultDB();saveDB()");await old.run("driveSyncWithToken('fake')");
  let fail=false,ownId='';
  const pc=makeSyncContext(async(input,options={})=>{
    const u=new URL(input);
    if(fail&&u.searchParams.get('alt')==='media'&&u.pathname.endsWith('/'+ownId)){
      const res=await drive.fetch(input,options);const data=JSON.parse(await res.text());data.tasks.push({id:'bad'});return {...res,text:async()=>JSON.stringify(data)};
    }
    return drive.fetch(input,options);
  });
  pc.run("db=defaultDB();saveDB()");await pc.run("driveSyncWithToken('fake')");
  ownId=[...drive.files.values()].find(f=>f.name===pc.run('driveCurrentFileName()')).id;
  const oldFile=[...drive.files.values()].find(f=>f.name===old.run('driveCurrentFileName()'));
  // Corrupt only the post-write read-back, not the initial scan.
  let reads=0;const source=drive.fetch;fail=false;
  const client=makeSyncContext(async(input,options={})=>{
    const u=new URL(input); const res=await source(input,options);
    if(u.searchParams.get('alt')==='media'&&u.pathname.endsWith('/'+oldFile.id))reads++;
    if(reads>0&&options.method==='PATCH'&&u.pathname.startsWith('/upload/'))fail=true;
    if(fail&&u.searchParams.get('alt')==='media'&&!u.pathname.endsWith('/'+oldFile.id)){
      const data=JSON.parse(await res.text());data.tasks.push({id:'bad'});return {...res,text:async()=>JSON.stringify(data)};
    }
    return res;
  });
  client.run("db=defaultDB();saveDB()");await client.run("driveSyncWithToken('fake')");
  fail=false;reads=0;let rejected=false;
  try{await client.run("driveSyncWithToken('fake','consolidation',["+JSON.stringify(oldFile.id)+"])");}catch(e){rejected=/confirmação/.test(e.message);}
  assert(rejected&&!oldFile.appProperties?.vidaArchivedAt&&!oldFile.trashed,'arquivou antes de confirmar');
});
checkAsync('P22: sessão temporária não pode arquivar e dados concorrentes não são descartados',async()=>{
  const drive=makeFakeDrive(),a=makeSyncContext(drive.fetch),b=makeSyncContext(drive.fetch);
  a.run("driveSetTemporary(true);saveDB()");await a.run("driveSyncWithToken('fake')");
  const id=[...drive.files.values()].find(f=>f.name.startsWith('vida-plus-device-temp-')).id;
  let rejected=false;try{await a.run("driveSyncWithToken('fake','consolidation',["+JSON.stringify(id)+"])");}catch(e){rejected=/permanente/.test(e.message);}
  assert(rejected,'sessão temporária pode arquivar');
  b.run("db=defaultDB();saveDB()");await b.run("driveSyncWithToken('fake')");
  const res=await b.run("driveSyncWithToken('fake','consolidation',["+JSON.stringify(id)+"])");
  assert(res.archivedCount===1,'arquivo temporário não arquivado');
  a.run("db.tasks.push({id:'late',title:'edição posterior'});saveDB()");await a.run("driveSyncWithToken('fake')");await b.run("driveSyncWithToken('fake')");
  assert(b.run("db.tasks.some(t=>t.id==='late')"),'escrita após arquivamento perdida');
});
checkAsync('P22: aparelho permanente arquiva somente temporários inativos e mantém alterações concorrentes',async()=>{
  const drive=makeFakeDrive(),t=makeSyncContext(drive.fetch),legacy=makeSyncContext(drive.fetch);
  t.run("driveSetTemporary(true);db.tasks.push({id:'before',title:'antes'});saveDB()");await t.run("driveSyncWithToken('fake')");
  legacy.run("db=defaultDB();saveDB()");await legacy.run("driveSyncWithToken('fake')");
  const temp=[...drive.files.values()].find(f=>f.name===t.run('driveCurrentFileName()'));
  const permanent=[...drive.files.values()].find(f=>f.name===legacy.run('driveCurrentFileName()'));
  temp.modifiedTime='2020-01-01T00:00:00.000Z';permanent.modifiedTime=temp.modifiedTime;
  let mutate=false;const pc=makeSyncContext(async(input,options={})=>{
    const url=new URL(input);
    if(mutate&&options.method==='POST'&&url.pathname.startsWith('/upload/')){
      const value=JSON.parse(temp.content);value.tasks.push({id:'race',title:'escrita concorrente'});temp.content=JSON.stringify(value);
    }
    return drive.fetch(input,options);
  });
  pc.run("db=defaultDB();saveDB()");mutate=true;
  const partial=await pc.run("driveSyncWithToken('fake')");
  assert(partial.archiveFailures===1&&!temp.appProperties?.vidaArchivedAt&&!permanent.appProperties?.vidaArchivedAt,'arquivou fonte alterada ou legado não autorizado');
  mutate=false;
  const result=await pc.run("driveSyncWithToken('fake')");
  assert(result.archivedCount===1&&temp.appProperties.vidaArchivedAt&&!permanent.appProperties?.vidaArchivedAt&&pc.run("db.tasks.some(t=>t.id==='race')"),'alteração concorrente ou arquivamento automático perdido');
});
checkAsync('Google Drive combina backups de PC e celular e preserva o backup local', async () => {
  const drive = makeFakeDrive();
  const phone = makeSyncContext(drive.fetch);
  const pc = makeSyncContext(drive.fetch);
  phone.run(`db = defaultDB('Celular'); db.transactions.push({ id: 'tx-phone', amount: 100, type: 'expense', categoryId: 'cat-food', accountId: 'acc-bank', date: '2026-12-10' }); db.accountClosings.push({ id: 'close:2026-12-10:acc-bank', date: '2026-12-10', accountId: 'acc-bank', balance: 900 }); db.bills.push({ id: 'bill-phone', kind: 'payable', description: 'Internet', amount: 12000, dueDate: '2026-12-20', accountId: 'acc-bank', status: 'pending' }); saveDB();`);
  pc.run(`db = defaultDB('PC'); db.transactions.push({ id: 'tx-pc', amount: 200, type: 'income', categoryId: 'cat-salary', accountId: 'acc-bank', date: '2026-12-10' }); db.accountClosings.push({ id: 'close:2026-12-11:acc-bank', date: '2026-12-11', accountId: 'acc-bank', balance: 1100 }); db.bills.push({ id: 'bill-pc', kind: 'receivable', description: 'Reembolso', amount: 5000, dueDate: '2026-12-21', accountId: 'acc-bank', status: 'pending' }); saveDB();`);

  await phone.run("driveSyncWithToken('fake-token')");
  assert(drive.files.size === 2, 'a pasta e o primeiro backup não foram criados');
  await pc.run("driveSyncWithToken('fake-token')");
  assert(pc.run("db.transactions.length === 2 && db.transactions.some(x => x.id === 'tx-phone') && db.transactions.some(x => x.id === 'tx-pc')"), 'o PC não mesclou o backup do celular');
  assert(pc.run("db.accountClosings.length === 2 && db.accountClosings.some(x => x.id === 'close:2026-12-10:acc-bank') && db.accountClosings.some(x => x.id === 'close:2026-12-11:acc-bank')"), 'fechamentos não mesclaram no PC');
  const pcBackup = JSON.parse(pc.store['vidaplus.autobackup']);
  assert(pcBackup.transactions.some((x) => x.id === 'tx-pc'), 'backup local anterior do PC não foi preservado');
  await phone.run("driveSyncWithToken('fake-token')");
  assert(phone.run("db.transactions.length === 2 && db.transactions.some(x => x.id === 'tx-phone') && db.transactions.some(x => x.id === 'tx-pc')"), 'o celular não recebeu o backup do PC');
  assert(phone.run("db.accountClosings.length === 2"), 'o celular não recebeu os fechamentos do PC');
  assert(phone.run("db.bills.length === 2 && db.bills.some(x => x.id === 'bill-pc') && db.bills.some(x => x.id === 'bill-phone')"), 'contas avulsas não mesclaram');
  const backups = Array.from(drive.files.values()).filter((file) => file.name.startsWith('vida-plus-device-'));
  assert(backups.length === 2, 'deveria existir um arquivo por aparelho');
  assert(backups.every((file) => JSON.parse(file.content).transactions.length === 2 && JSON.parse(file.content).accountClosings.length === 2), 'os dois arquivos do Drive não convergiram');
  return '2 aparelhos, lançamentos e fechamentos mesclados; backup local preservado';
});

check('mesclagem em nuvem: exclusão mais recente remove registro de cópia antiga', () => {
  const context = makeSyncContext(async () => { throw new Error('fetch não deveria ser usado'); });
  context.run(`
    db = defaultDB('Celular');
    db.transactions.push({ id: 'tx-delete', type: 'expense', amount: 500, categoryId: 'cat-food', accountId: 'acc-bank', date: '2026-12-10', createdAt: 1 });
    saveDB();
    globalThis.staleCopy = JSON.parse(JSON.stringify(db));
    db.transactions = db.transactions.filter((x) => x.id !== 'tx-delete');
    saveDB();
  `);
  assert(context.run("syncMergeDatabases(db, staleCopy).transactions.every(x => x.id !== 'tx-delete')"), 'registro apagado reapareceu ao mesclar cópia antiga');
  return 'marca de exclusão prevalece sobre o snapshot antigo';
});

check('mesclagem em nuvem: edição mais recente vence no conflito do mesmo registro', () => {
  const context = makeSyncContext(async () => { throw new Error('fetch não deveria ser usado'); });
  const winner = context.run(`(() => {
    const left = defaultDB('A');
    const right = defaultDB('B');
    left.transactions = [{ id: 'same', amount: 100, _sync: { at: 100, device: 'phone' } }];
    right.transactions = [{ id: 'same', amount: 200, _sync: { at: 200, device: 'pc' } }];
    return syncMergeDatabases(left, right).transactions[0].amount;
  })()`);
  assert(winner === 200, 'a edição mais nova não prevaleceu: ' + winner);
  return 'timestamp 200 prevalece sobre 100';
});


check('migração v3 → v4 preserva fechamentos e dados; restauração verificável', () => {
  const c = makeSyncContext(async () => { throw new Error('fetch indevido'); });
  c.run(`db = defaultDB('Antigo'); db.version = 3; delete db.transactionTemplates;
    db.transactions = [{id:'tx-v3', type:'income', date:'2026-12-01', accountId:'acc-bank', amount:12345}];
    db.accountClosings = [{id:'close-v3', accountId:'acc-bank', balance:12345, date:'2026-12-01'}];
    db.events = [{id:'ev-v3', date:'2026-12-01', title:'Agenda'}];
    db.tasks = [{id:'task-v3', title:'Tarefa'}];
    db.meta.marker = 'preservar'; localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    globalThis.before = localStorage.getItem(STORAGE_KEY);
    db = loadDB();`);
  assert(c.run("db.version === 4 && db.transactionTemplates.length === 0"), 'schema/coleção');
  assert(c.run("db.transactions[0].amount === 12345 && db.accountClosings[0].balance === 12345 && db.events[0].id === 'ev-v3' && db.tasks[0].id === 'task-v3' && db.meta.marker === 'preservar'"), 'perda de dados');
  assert(c.run("localStorage.getItem(AUTOBACKUP_KEY) === before && saveDB()"), 'backup/migração');
  assert(c.run("localStorage.getItem(AUTOBACKUP_KEY) === before && restoreAutoBackup() && db.transactionTemplates.length === 0 && db.accountClosings[0].id === 'close-v3'"), 'restauração');
});

check('migração interrompida quando backup local não pode ser confirmado', () => {
  const c = makeSyncContext(async () => {});
  c.run(`db = defaultDB('Antigo'); db.version=3; localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    globalThis.before = localStorage.getItem(STORAGE_KEY);
    globalThis.origSet = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k === AUTOBACKUP_KEY) throw new Error('quota'); origSet(k,v); };
    db = loadDB();`);
  assert(c.run("saveDB() === false && localStorage.getItem(STORAGE_KEY) === before"), 'original sobrescrito sem backup');
});

check('schema futuro não é rebaixado por gravação nem aceito em mesclagem/importação', () => {
  const c = makeSyncContext(async () => {});
  c.run(`globalThis.future = {...defaultDB('Novo'), version: DB_VERSION+1, novaColecao:[{id:'novo'}]};
    globalThis.before = JSON.stringify(future);
    localStorage.setItem(STORAGE_KEY, before); db = loadDB();`);
  assert(c.run("db.version === future.version && saveDB() === false && localStorage.getItem(STORAGE_KEY) === before"), 'downgrade local');
  assert(c.run("importDBText(before) === false && localStorage.getItem(STORAGE_KEY) === before"), 'importação incompatível');
  assert(c.run("(() => {try {syncMergeDatabases(defaultDB(), future); return false;} catch(e) {return /mais recente/.test(e.message);}})()"), 'merge incompatível');
});

check('mesclagem v3/v4 preserva modelos e exclusões; registros comuns são mesclados', () => {
  const c = makeSyncContext(async () => {});
  c.run(`globalThis.legacy = defaultDB('Antigo'); legacy.version=3; delete legacy.transactionTemplates;
    legacy.transactions=[{id:'old-tx',type:'income',amount:500}];
    db=defaultDB('Novo'); db.transactionTemplates=[{id:'tpl',type:'expense',amount:100,description:'Mercado',categoryId:'cat-food',accountId:'acc-bank'}]; saveDB();
    globalThis.stale = JSON.parse(JSON.stringify(db));
    globalThis.merged = syncMergeDatabases(db,legacy);`);
  assert(c.run("merged.version === 4 && merged.transactionTemplates[0].id === 'tpl' && merged.transactions[0].id === 'old-tx'"), 'mesclagem heterogênea');
  c.run("db.transactionTemplates=[]; saveDB(); globalThis.deleted = syncMergeDatabases(syncMergeDatabases(db,legacy),stale);");
  assert(c.run("deleted.transactionTemplates.length === 0"), 'modelo excluído reapareceu');
});

check('projeção: saldo conferido, saldo calculado, limites, transferência, mínimo e somente leitura', () => {
  run(`db = defaultDB('Projeção'); db.accounts=[{id:'a',initial:10000},{id:'b',initial:4000}];
    db.accountClosings=[{id:'c',accountId:'a',date:addDays(todayISO(),-2),balance:20000}];
    db.transactions=[
      {id:'old',type:'income',accountId:'a',amount:90000,date:addDays(todayISO(),-3)},
      {id:'current',type:'expense',accountId:'a',amount:2000,date:todayISO()},
      {id:'b-current',type:'expense',accountId:'b',amount:1000,date:todayISO()},
      {id:'transfer',type:'transfer',accountId:'a',toAccountId:'b',amount:3000,date:addDays(todayISO(),1)},
      {id:'expense',type:'expense',accountId:'a',amount:25000,date:addDays(todayISO(),2)},
      {id:'boundary',type:'income',accountId:'b',amount:9000,date:addDays(todayISO(),30)},
      {id:'later',type:'income',accountId:'a',amount:4000,date:addDays(todayISO(),90)},
      {id:'excluded',type:'expense',accountId:'a',amount:900,date:addDays(todayISO(),91)}];
    globalThis.projBefore=JSON.stringify(db); globalThis.p30=cashProjection(30); globalThis.p90=cashProjection(90);`);
  assert(run("p30.startBalances.a===18000 && p30.startBalances.b===3000 && p30.startingTotal===21000"), 'saldo inicial');
  assert(run("p30.endBalances.a===-10000 && p30.endBalances.b===15000 && p30.endingTotal===5000 && p30.lowest.total===-4000"), 'saldo/mínimo/transferência');
  assert(run("p30.points.length===31 && p90.points.length===91 && p90.endingTotal===9000 && p90.events.every(e=>e.id!=='tx:excluded')"), 'limites');
  assert(run("JSON.stringify(db)===projBefore"), 'projeção alterou dados');
});
check('projeção: recorrência materializada não duplica; inativas e datas inválidas descartadas', () => {
  run(`db=defaultDB('Recorrência'); db.rules=[{id:'r',active:true,day:31,type:'expense',accountId:'acc-bank',amount:1000},{id:'inactive',active:false,day:10,accountId:'acc-bank',amount:500}];
    db.transactions=[{id:'already',ruleId:'r',type:'expense',accountId:'acc-bank',amount:1000,date:'2027-02-28'},
      {id:'invalid',type:'expense',accountId:'acc-bank',amount:10000,date:'2027-02-30'}];
    globalThis.ev=projectionEvents('2027-01-31','2027-03-31');`);
  assert(run("ev.length===2 && ev.some(x=>x.id==='tx:already') && ev.some(x=>x.id==='rule:r:2027-03' && x.date==='2027-03-31')"), 'duplicação ou recorrência ausente');
  assert(!run("isValidDateISO('2027-02-30')") && run("isValidDateISO('2028-02-29')"), 'validade de datas');
});

checkAsync('Drive rejeita snapshot futuro antes de aplicar ou fazer upload', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); saveDB();"); await a.run("driveSyncWithToken('fake-token')");
  const file=[...drive.files.values()].find(f=>f.name.startsWith('vida-plus-device-'));
  const future=JSON.parse(file.content); future.version=99; file.content=JSON.stringify(future);
  b.run("db=defaultDB('B'); saveDB();"); const before=b.store['vidaplus.v2'];
  let rejected=false; try { await b.run("driveSyncWithToken('fake-token')"); } catch(e) { rejected=/mais recente/.test(e.message); }
  assert(rejected && b.store['vidaplus.v2']===before && !b.store['vidaplus.drive.lastSyncAt'] && drive.files.size===2, 'snapshot incompatível aplicado ou enviado');
});


checkAsync('Drive bloqueia V5 em memória mesmo sem snapshot local', async () => {
  let requests=0;
  const c=makeSyncContext(async()=>{requests++;throw Error('unexpected network');});
  c.run("db={...defaultDB('V5'),version:5,cardProfiles:[]}; localStorage.removeItem(STORAGE_KEY);");
  let rejected=false;
  try { await c.run("driveSyncWithToken('fake-token')"); } catch(e) { rejected=/mais recente/.test(e.message); }
  assert(rejected && requests===0 && !c.store['vidaplus.v2'], 'V5 iniciou rede ou foi persistido em V4');
});

checkAsync('Drive mescla modelo v4 e snapshot v3, propaga edição e exclusão', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); db.transactionTemplates=[{id:'model',type:'income',amount:1000,description:'Salário',categoryId:'cat-salary',accountId:'acc-bank'}]; saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  const folder=[...drive.files.values()].find(f=>f.mimeType==='application/vnd.google-apps.folder');
  const old=b.run("JSON.stringify({...defaultDB('Legado'), version:3, transactionTemplates:undefined, transactions:[{id:'legacy-tx',type:'income',amount:50,accountId:'acc-bank',date:todayISO()}]})");
  drive.files.set('legacy',{id:'legacy',name:'vida-plus-device-legacy.json',parents:[folder.id],content:old});
  b.run("db=defaultDB('B'); saveDB();"); await b.run("driveSyncWithToken('fake-token')");
  assert(b.run("db.transactionTemplates[0].id==='model' && db.transactions.some(t=>t.id==='legacy-tx')"),'snapshot legado e modelo não mesclaram');
  b.run("db.transactionTemplates[0].amount=2000; saveDB();"); await b.run("driveSyncWithToken('fake-token')"); await a.run("driveSyncWithToken('fake-token')");
  assert(a.run("db.transactionTemplates[0].amount===2000"),'edição não propagou');
  a.run("db.transactionTemplates=[]; saveDB();"); await a.run("driveSyncWithToken('fake-token')"); await b.run("driveSyncWithToken('fake-token')");
  assert(b.run("db.transactionTemplates.length===0 && db.transactions.some(t=>t.id==='legacy-tx')"),'exclusão não propagou ou perdeu registro legado');
});


checkAsync('primeiro acesso e recarga não sobrescrevem contas/categorias personalizadas no Drive', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run(`db=defaultDB('A'); Object.assign(db.accounts[0],{name:'Banco A',initial:12345,color:'#ff9500',type:'savings'});
    db.accounts[1].name='Banco B'; Object.assign(getCategory('cat-food'),{name:'Mercado',budget:54321,color:'#5856d6',icon:'gift'});
    db.transactions=[{id:'orig',type:'income',amount:123,accountId:'acc-bank',categoryId:'cat-salary',date:todayISO()}]; saveDB();`);
  await a.run("driveSyncWithToken('fake-token')");
  b.run(`db.settings.name='Novo'; db.settings.onboarded=true; saveDB();
    db=loadDB(); db.transactions.push({id:'novo',type:'expense',amount:1,accountId:'acc-bank',categoryId:'cat-food',date:todayISO()}); saveDB();`);
  assert(b.run("db.accounts.every(a=>a._sync.seed && a._sync.at===0) && db.categories.every(c=>c._sync.seed && c._sync.at===0)"),'padrões carimbados como edição');
  await b.run("driveSyncWithToken('fake-token')"); await a.run("driveSyncWithToken('fake-token')");
  for (const c of [a,b]) {
    assert(c.run("getAccount('acc-bank').name==='Banco A' && getAccount('acc-bank').initial===12345 && getAccount('acc-bank').color==='#ff9500' && getAccount('acc-bank').type==='savings' && getAccount('acc-cash').name==='Banco B'"),'contas sobrescritas');
    assert(c.run("getCategory('cat-food').name==='Mercado' && getCategory('cat-food').budget===54321 && getCategory('cat-food').color==='#5856d6' && getCategory('cat-food').icon==='gift'"),'categoria sobrescrita');
    assert(c.run("db.transactions.length===2 && db.transactions.some(t=>t.id==='novo') && db.transactions.some(t=>t.id==='orig')"),'lançamentos perdidos');
  }
  assert(JSON.parse(b.store['vidaplus.autobackup']).transactions.some(t=>t.id==='novo'),'backup anterior perdido');
});

checkAsync('navegador legado ainda não sincronizado: carimbos padrão antigos não vencem dados reais', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); db.accounts[0].name='Personalizado'; getCategory('cat-food').name='Feira'; saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run(`db=defaultDB('B'); syncMeta(db); let legacyAt=Date.now()+100000;
    // Simula o boot anterior à 1.6.3, em que todos os padrões ganhavam carimbo.
    for(const x of [...db.accounts,...db.categories]) x._sync={at:++legacyAt,device:db.meta.sync.device};
    db.meta.sync.clock=legacyAt; db.settings.onboarded=true;
    db.transactions=[{id:'legacy-new',type:'expense',amount:100,accountId:'acc-bank',categoryId:'cat-food',date:todayISO()}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(db)); db=loadDB();`);
  await b.run("driveSyncWithToken('fake-token')"); await a.run("driveSyncWithToken('fake-token')");
  assert(a.run("getAccount('acc-bank').name==='Personalizado' && getCategory('cat-food').name==='Feira' && db.transactions.some(t=>t.id==='legacy-new')"),'legado substituiu dados reais');
  assert(JSON.parse(b.store['vidaplus.autobackup']).accounts[0]._sync.at>0,'backup original não preservado');
});

checkAsync('edições intencionais e retorno deliberado ao nome padrão continuam sincronizáveis', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); getAccount('acc-bank').name='Banco A'; getAccount('acc-cash').name='Carteira A'; saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run("db.settings.onboarded=true; saveDB(); getAccount('acc-bank').name='Banco B'; saveDB(); getAccount('acc-bank').name='Conta principal'; getAccount('acc-cash').name='Carteira B'; saveDB();");
  assert(b.run("getAccount('acc-bank')._sync.seed===false && getAccount('acc-bank')._sync.at>0"),'retorno deliberado perdeu carimbo');
  await b.run("driveSyncWithToken('fake-token')"); await a.run("driveSyncWithToken('fake-token')");
  assert(a.run("getAccount('acc-bank').name==='Conta principal' && getAccount('acc-cash').name==='Carteira B'"),'edição explícita descartada');
  b.run("db=loadDB(); getAccount('acc-bank').name='Conta renomeada'; saveDB();");
  await b.run("driveSyncWithToken('fake-token')"); await a.run("driveSyncWithToken('fake-token')");
  assert(a.run("getAccount('acc-bank').name==='Conta renomeada'"),'edição posterior descartada');
});

checkAsync('primeira sincronização respeita exclusões remotas de padrões', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); saveDB(); db.accounts=db.accounts.filter(x=>x.id!=='acc-cash'); db.categories=db.categories.filter(x=>x.id!=='cat-food'); saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run("db.settings.onboarded=true; saveDB();"); await b.run("driveSyncWithToken('fake-token')");
  assert(b.run("!getAccount('acc-cash') && !getCategory('cat-food')"),'padrão excluído reapareceu');
});

checkAsync('bloqueia sincronização sem perda quando um lançamento local usa padrão excluído remotamente', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); saveDB(); db.accounts=db.accounts.filter(x=>x.id!=='acc-cash'); saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run("db.settings.onboarded=true; saveDB(); db.transactions=[{id:'local',type:'expense',amount:100,accountId:'acc-cash',categoryId:'cat-food',date:todayISO()}]; saveDB();");
  const before=b.store['vidaplus.v2']; let rejected=false;
  try { await b.run("driveSyncWithToken('fake-token')"); } catch(e) { rejected=/excluída em outro/.test(e.message); }
  assert(rejected && b.store['vidaplus.v2']===before && !b.store['vidaplus.drive.lastSyncAt'] && drive.files.size===2,'vínculo perdido ou upload indevido');
});

check('padrão inicial não vence registro legado personalizado sem carimbo', () => {
  const c=makeSyncContext(async()=>{});
  assert(c.run(`(() => { const original=defaultDB(); const fresh=defaultDB();
    original.accounts[0].name='Legado'; delete original.accounts[0]._sync;
    return syncMergeDatabases(fresh,original).accounts.find(a=>a.id==='acc-bank').name==='Legado' &&
      syncMergeDatabases(original,fresh).accounts.find(a=>a.id==='acc-bank').name==='Legado'; })()`),'padrão venceu legado');
});


checkAsync('central registra dispositivos, versões, alterações e divergências confirmadas', async () => {
  const drive=makeFakeDrive(), a=makeSyncContext(drive.fetch), b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A'); getAccount('acc-bank').name='Banco A'; db.transactions=[{id:'a',type:'income',amount:100,accountId:'acc-bank',categoryId:'cat-salary',date:todayISO()}]; saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run("db=defaultDB('B'); saveDB();");
  await b.run("driveSyncWithToken('fake-token')");
  const first=JSON.parse(b.store['vidaplus.drive.security.v1']);
  assert(first.history[0].status==='success' && first.history[0].received.added===1 && first.devices.length===2 && first.devices.every(d=>d.appVersion===b.run('APP_VERSION')),'histórico inicial/dispositivos');
  b.run("getAccount('acc-bank').name='Banco B'; saveDB();"); await b.run("driveSyncWithToken('fake-token')");
  await a.run("driveSyncWithToken('fake-token')");
  const state=JSON.parse(a.store['vidaplus.drive.security.v1']);
  assert(state.history[0].received.updated===1 && state.history[0].divergences.count>=1 && state.devices.some(d=>!d.own&&d.history.length),'diferenças ou histórico remoto ausentes');
  assert(!JSON.stringify(state).includes('fake-token'),'token vazou para histórico');
});

checkAsync('erro no upload mantém dados locais e horário anterior; nova tentativa converge', async () => {
  const drive=makeFakeDrive();let fail=false;
  const a=makeSyncContext(drive.fetch), b=makeSyncContext(async(url,options)=>{
    if(fail && String(url).includes('/upload/'))throw new Error('offline');
    return drive.fetch(url,options);
  });
  a.run("db=defaultDB('A'); saveDB();"); b.run("db=defaultDB('B'); saveDB();");
  await a.run("driveSyncWithToken('fake-token')"); await b.run("driveSyncWithToken('fake-token')");
  const previous=b.store['vidaplus.drive.lastSyncAt'];
  a.run("db.transactions=[{id:'network',type:'income',amount:100,accountId:'acc-bank',date:todayISO()}];saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  fail=true; let failed=false; try{await b.run("driveSyncWithToken('fake-token')");}catch(e){failed=true;}
  const history=JSON.parse(b.store['vidaplus.drive.security.v1']).history;
  assert(failed && history[0].status==='error' && history[0].localApplied && b.store['vidaplus.drive.lastSyncAt']===previous && b.run("db.transactions.some(t=>t.id==='network')"),'falso sucesso ou perda de dados');
  fail=false;await b.run("driveSyncWithToken('fake-token')");
  assert(JSON.parse(b.store['vidaplus.drive.security.v1']).history[0].status==='success','retry falhou');
});

checkAsync('falha ao guardar backup versionado aborta aplicação e upload', async()=>{
  const drive=makeFakeDrive(),a=makeSyncContext(drive.fetch),b=makeSyncContext(drive.fetch);
  a.run("db=defaultDB('A');db.transactions=[{id:'receive',type:'income',amount:99,accountId:'acc-bank',date:todayISO()}];saveDB();");
  await a.run("driveSyncWithToken('fake-token')");
  b.run("db=defaultDB('B');saveDB();globalThis.origSet=localStorage.setItem;localStorage.setItem=(k,v)=>{if(k===DRIVE_RECOVERY_KEY)throw new Error('quota');origSet(k,v)}");
  const before=b.store['vidaplus.v2'];let rejected=false;try{await b.run("driveSyncWithToken('fake-token')");}catch(e){rejected=true;}
  assert(rejected && b.store['vidaplus.v2']===before && drive.files.size===2 && !b.store['vidaplus.drive.lastSyncAt'],'aplicou sem proteção');
});

check('backup seletivo restaura só selecionados, preserva demais e marca edição', ()=>{
  const c=makeSyncContext(async()=>{});
  c.run(`db=defaultDB('A');getAccount('acc-bank').name='Nome antigo';db.transactions=[{id:'old',type:'income',amount:100,accountId:'acc-bank',date:todayISO()}];saveDB();
    globalThis.saved=driveSaveRecovery(db,'Manual');getAccount('acc-bank').name='Nome atual';db.transactions.push({id:'new',type:'expense',amount:50,accountId:'acc-bank',date:todayISO()});saveDB();globalThis.expected=JSON.stringify(db);`);
  assert(c.run("driveRecoveryCandidates(saved).some(x=>x.key==='accounts'&&x.id==='acc-bank')"),'prévia ausente');
  assert(c.run("driveRestoreSelected(saved.id,[{key:'accounts',id:'acc-bank'}],expected,saved.raw)===1 && getAccount('acc-bank').name==='Nome antigo' && db.transactions.length===2 && getAccount('acc-bank')._sync.seed===false"),'recuperação perdeu registros');
  assert(c.run("driveRecoveryEntries().some(e=>e.reason==='Antes da recuperação seletiva') && driveSecurityState().history[0].mode==='recovery'"),'backup/registro de recuperação ausente');
  assert(c.run("(()=>{try{driveRestoreSelected(saved.id,[{key:'accounts',id:'acc-bank'}],expected,saved.raw);return false;}catch(e){return /mudaram/.test(e.message)}})()"),'prévia obsoleta aceita');
});

check('backup seletivo verifica dependências e mantém base em caso de falha', ()=>{
  const c=makeSyncContext(async()=>{});
  c.run(`db=defaultDB();db.accounts.push({id:'extra',name:'Extra',initial:0});db.transactions=[{id:'restore',type:'income',amount:100,accountId:'extra',date:todayISO()}];saveDB();globalThis.saved=driveSaveRecovery(db,'Manual');
    db.transactions=[];db.accounts=db.accounts.filter(a=>a.id!=='extra');saveDB();globalThis.before=JSON.stringify(db);`);
  assert(c.run("(()=>{try{driveRestoreSelected(saved.id,[{key:'transactions',id:'restore'}],before);return false}catch(e){return /depende/.test(e.message)&&JSON.stringify(db)===before}})()"),'vínculo inválido salvo');
  assert(c.run("driveRestoreSelected(saved.id,[{key:'accounts',id:'extra'},{key:'transactions',id:'restore'}],before)===2 && db.transactions[0].accountId==='extra'"),'dependência não recuperada');
});

check('retenção de backups e histórico é limitada e deduplicada', ()=>{
  const c=makeSyncContext(async()=>{});
  c.run(`db=defaultDB();saveDB();driveSaveRecovery(db,'Manual');driveSaveRecovery(db,'Manual');globalThis.dedup=driveRecoveryList().length;
    for(let i=0;i<5;i++){getAccount('acc-bank').name='Banco '+i;saveDB();driveSaveRecovery(db,'Manual');}
    for(let i=0;i<35;i++)driveHistory({at:new Date().toISOString(),mode:'manual',status:'success'});`);
  assert(c.run("dedup===1 && driveRecoveryList().length===3 && driveSecurityState().history.length===30"),'retencão incorreta');
});

checkAsync('automática é opt-in, token em memória, pausa offline/oculta/ocupada, expiração e retomada manual', async()=>{
  const drive=makeFakeDrive(),c=makeSyncContext(drive.fetch);
  c.run("db=defaultDB();saveDB();driveRememberToken({access_token:'secret-in-memory',expires_in:3600});");
  assert(await c.run("driveAutoTick()")===false,'automática ligada por padrão');
  c.run("driveSetAutoEnabled(true);globalThis.navigator={onLine:false};");
  assert(await c.run("driveAutoTick()")===false,'sincronizou offline');
  c.run("navigator.onLine=true;globalThis.document={hidden:true,getElementById:()=>null};");
  assert(await c.run("driveAutoTick()")===false,'sincronizou oculta');
  c.run("delete globalThis.document;driveSyncBusy=true;");
  assert(await c.run("driveAutoTick()")===false,'sobrepôs operação');
  c.run("driveSyncBusy=false;driveAccess.expiresAt=Date.now()-1;");
  assert(await c.run("driveAutoTick()")===false,'usou autorização expirada');
  c.run("driveRememberToken({access_token:'secret-in-memory',expires_in:3600});");
  assert(await c.run("driveAutoTick()")===true,'não sincronizou habilitada/online');
  assert(!JSON.stringify(c.store).includes('secret-in-memory')&&JSON.parse(c.store['vidaplus.drive.security.v1']).history[0].mode==='automatic','token persistido ou modo incorreto');
  c.run("driveForgetAuthorization();");
  assert(await c.run("driveAutoTick()")===false,'não encerrou autorização');
});

checkAsync('Drive 401 pausa automática e não avança último envio',async()=>{
  const c=makeSyncContext(async()=>({ok:false,status:401,json:async()=>({error:{message:'expired'}})}));
  c.run("db=defaultDB();saveDB();driveSetAutoEnabled(true);driveRememberToken({access_token:'expired',expires_in:3600});");
  assert(await c.run("driveAutoTick()")===false && !c.run('driveTokenValid()') && !c.store['vidaplus.drive.lastSyncAt'],'falso sucesso após 401');
  assert(JSON.parse(c.store['vidaplus.drive.security.v1']).history[0].status==='error','erro ausente do histórico');
});

checkAsync('sincronização sobreposta e alteração em outra aba são bloqueadas',async()=>{
  const drive=makeFakeDrive();let unblock;const gate=new Promise(r=>unblock=r);
  const c=makeSyncContext(async(...args)=>{await gate;return drive.fetch(...args);});
  c.run("db=defaultDB();saveDB();");
  const first=c.run("driveSyncWithToken('fake-token')");
  let blocked=false;try{await c.run("driveSyncWithToken('fake-token')");}catch(e){blocked=/andamento/.test(e.message);}
  unblock();await first;assert(blocked,'permitiu operações sobrepostas');
  c.run("globalThis.other=JSON.parse(localStorage.getItem(STORAGE_KEY)); other.accounts[0].name='Outra aba';localStorage.setItem(STORAGE_KEY,JSON.stringify(other));");
  blocked=false;try{await c.run("driveSyncWithToken('fake-token')");}catch(e){blocked=/outra aba/.test(e.message);}
  assert(blocked && JSON.parse(c.store['vidaplus.v2']).accounts[0].name==='Outra aba','sobrescreveu outra aba');
});

checkAsync('lista de arquivos paginada não ignora snapshots',async()=>{
  const c=makeSyncContext(async(input)=>{
    const url=new URL(input),page=url.searchParams.get('pageToken');
    const data=page?{files:[{id:'last'}]}:{files:[{id:'first'}],nextPageToken:'next'};
    return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>data};
  });
  const files=await c.run("driveListFiles('query','fake-token')");
  assert(files.length===2 && files[1].id==='last','ignorou segunda página');
});

check('sugestões locais: descrição, tipo, frequência, empate e vínculos válidos',()=>{
  run("db=defaultDB(); db.transactions=[{id:'a',type:'expense',note:'Café da manhã',categoryId:'cat-food',accountId:'acc-bank'},{id:'b',type:'expense',note:'Cafe da manha',categoryId:'cat-food',accountId:'acc-bank'},{id:'c',type:'income',note:'Café da manhã',categoryId:'cat-salary',accountId:'acc-bank'},{id:'d',type:'expense',note:'Café da manhã',categoryId:'missing',accountId:'acc-bank'},{id:'e',type:'expense',note:'Café da manhã',categoryId:'cat-food',accountId:'missing'}]");
  const before=run('JSON.stringify(db)');
  assert(run("suggestTransaction('CAFE DA MANHA','expense').categoryId==='cat-food' && suggestTransaction('café da manhã','expense').accountId==='acc-bank'"),'normalização e frequência');
  assert(run("suggestTransaction('café da manhã padaria','expense').categoryId==='cat-food' && suggestTransaction('café','expense')===null"),'similaridade conservadora');
  assert(run("suggestTransaction('Café da manhã','income').categoryId==='cat-salary' && suggestTransaction('Café da manhã','transfer')===null"),'tipo');
  assert(run('JSON.stringify(db)')===before,'alterou a base');
  run("db.transactions.push({type:'expense',note:'Café da manhã',categoryId:'cat-home',accountId:'acc-bank'},{type:'expense',note:'Café da manhã',categoryId:'cat-home',accountId:'acc-bank'})");
  assert(run("suggestTransaction('Café da manhã','expense')===null"),'empate deveria abster-se');
});
check('sugestões: parcelas de uma compra não superam compras independentes',()=>{
  run("db=defaultDB(); db.transactions=[...Array.from({length:12},(_,i)=>({type:'expense',note:'Loja (1/12)',categoryId:'cat-shop',accountId:'acc-bank',installment:{group:'unique',index:i+1,total:12}})),{type:'expense',note:'Loja',categoryId:'cat-home',accountId:'acc-bank'},{type:'expense',note:'Loja',categoryId:'cat-home',accountId:'acc-bank'}]");
  assert(run("suggestTransaction('Loja','expense').categoryId==='cat-home'"),'parcelas contadas como compras distintas');
});
check('layout: admite somente cartões conhecidos, sem duplicatas; recupera preferências inválidas',()=>{
  const list=run("normalizeHomeLayout([{id:'goals',visible:false},{id:'goals',visible:true},{id:'sync',visible:false},null,{id:'balance',visible:'false'}])");
  assert(list.length===6 && list[0].id==='goals' && list[0].visible===false && list.find(x=>x.id==='balance').visible,'normalização de preferências');
  assert(!list.some(x=>x.id==='sync'),'segurança configurável');
  run("localStorage.setItem(HOME_LAYOUT_KEY,'{invalid')");
  assert(run('homeLayout().every(x=>x.visible)'),'fallback');
  run('localStorage.removeItem(HOME_LAYOUT_KEY)');
});
check('P26.5: indicadores financeiros personalizáveis são locais e não alteram dados',()=>{
  run("localStorage.removeItem(HOME_INDICATORS_KEY);db=defaultDB();db.transactions=[{id:'i1',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:50000,date:todayISO()},{id:'e1',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:12000,date:todayISO()}];db.categories[0].budget=20000;db.goals=[{id:'g1',name:'Reserva',target:100000,saved:25000}];db.rules=[{id:'r1',type:'expense',description:'Aluguel',amount:10000,day:1,active:true,accountId:'acc-bank',categoryId:'cat-home',schedule:{version:1,enabled:true,frequency:'monthly',start:todayISO(),end:null,variable:false,mode:'manual'}}];");
  const before=run('JSON.stringify(db)');
  const metrics=JSON.parse(run('JSON.stringify(homeIndicatorMetrics())'));
  assert(/R\$/.test(metrics.budget.value),'orçamento restante ausente');
  assert(/R\$/.test(metrics.goals.value)&&/%/.test(metrics.goals.hint),'metas ausentes');
  assert(/R\$/.test(metrics.bills.value)&&/não efetivadas/.test(metrics.bills.hint),'compromissos sinalizados');
  assert(metrics.savings.value==='76%','taxa de economia incorreta: '+metrics.savings.value);
  assert(run("normalizeHomeIndicators(['goals','goals','unknown','budget','savings','bills','balance']).length")===4,'limite/duplicatas');
  assert(run("normalizeHomeIndicators(null).join('|')")==='balance|monthBalance','padrão');
  run("localStorage.setItem(HOME_INDICATORS_KEY,'{bad')");
  assert(run("homeIndicators().join('|')")==='balance|monthBalance','fallback inválido');
  run("localStorage.setItem(HOME_INDICATORS_KEY,JSON.stringify(['balance','goals','bills']))");
  const html=run('homeHTML()');
  assert(!html.includes('Não foi possível'),'erro ao renderizar');
  assert(run('JSON.stringify(db)')===before,'preferência alterou dados');
  run('localStorage.removeItem(HOME_INDICATORS_KEY)');
});
check('P25.3: contas avulsas criam/baixam sem lançamento efetivo e sincronizam',()=>{
  const B=run('VidaBillV4'),d=JSON.parse(run('JSON.stringify(defaultDB())'));
  const created=B.create(d,'b1',{description:'Internet',kind:'payable',amount:9900,dueDate:'2026-12-20',accountId:'acc-bank',status:'pending',settledDate:null},1);
  const d1=run('VidaOperationalPlan.apply('+JSON.stringify(d)+','+JSON.stringify(created)+')');
  assert(d1.bills.length===1&&d1.transactions.length===0&&d1.bills[0].status==='pending','criação');
  const settled=B.settle(d1,'b1','2026-12-19',2),d2=run('VidaOperationalPlan.apply('+JSON.stringify(d1)+','+JSON.stringify(settled)+')');
  assert(d2.bills[0].status==='settled'&&d2.bills[0].settledDate==='2026-12-19','baixa');
  assert(JSON.stringify(d2.transactions)===JSON.stringify(d1.transactions),'baixa criou lançamento efetivo');
  assert(B.summary(d2,'2026-12-22').pending===0,'resumo');
  let threw=false;try{B.cancel(d2,'b1',3)}catch(_){threw=true}assert(threw,'cancelar conta já baixada deveria falhar');
});
check('zoom: viewport acessível, gestos limitados e fonte de campos',()=>{
  const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
  const css=fs.readFileSync(path.join(root,'www','styles.css'),'utf8');
  assert(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:[",\s]|$)/i.test(html),'viewport bloqueia zoom');
  assert(/button\s*\{\s*touch-action:\s*manipulation/.test(css) && !/touch-action:\s*none/.test(css),'gestos bloqueados');
  assert(/\.code-box\s*\{\s*font-size:\s*16px/.test(css) && /@media\s*\(pointer:\s*coarse\)/.test(css),'proteção de foco');
});

check('Ciclo 4: validação monetária estrita distingue zero, vazio, negativos e inválidos', ()=>{
  for (const [input, expected] of [['0',0],['-1.234,56',-123456],['R$ 15,90',1590],['10.25',1025],['3.000',300000],['',null],['abc',null],['1,2,3',null],['1.23.45',null],['--12',null],['9999999999999999999999',null]]) {
    assert(run('parseMoneyField('+JSON.stringify(input)+')')===expected,'valor '+input);
  }
  assert(run("parseMoneyField('',true)===0"),'campo opcional');
});
check('Ciclo 4: saldos em lote conservam transferências, datas, centavos e histórico', ()=>{
  run("db=defaultDB();db.accounts=[{id:'a',initial:10000},{id:'b',initial:-1000}];db.transactions=[{id:'1',type:'income',accountId:'a',amount:'2345',date:'2026-01-01'},{id:'2',type:'transfer',accountId:'a',toAccountId:'b',amount:1500,date:'2026-01-02'},{id:'3',type:'expense',accountId:'b',amount:321,date:'2026-01-03'},{id:'4',type:'income',accountId:'a',amount:900,date:'2026-02-01'}]");
  const before=run('JSON.stringify(db)');
  assert(run("accountBalancesAt('2026-01-02').get('a')===10845 && accountBalancesAt('2026-01-02').get('b')===500"),'transferência/data');
  assert(run("totalBalance()===11924 && monthTotals('2026-01').net===2024"),'conservação e valores numéricos legados');
  assert(run('JSON.stringify(db)')===before,'consulta alterou dados');
});
check('Ciclo 4: agregação de milhares de lançamentos em apenas uma passagem', ()=>{
  run("db=defaultDB();db.accounts=Array.from({length:40},(_,i)=>({id:'a'+i,initial:0}));globalThis.passes=0;db.transactions=new Proxy(Array.from({length:4000},(_,i)=>({id:'t'+i,type:'income',accountId:'a'+(i%40),amount:101,date:'2026-12-01'})),{get(target,key){if(key===Symbol.iterator)passes++;return Reflect.get(target,key)}})");
  assert(run('totalBalance()===404000 && passes===1'),'total não agregado em uma passagem');
});
check('Ciclo 4: comparação de fevereiro encerrado considera janeiro completo', ()=>{
  run("db=defaultDB();db.transactions=[{id:'1',type:'income',accountId:'acc-bank',amount:82100,date:'2025-01-31'},{id:'2',type:'income',accountId:'acc-bank',amount:20000,date:'2025-02-28'}]");
  const html=run("monthlyComparisonHTML('2025-02')");
  assert(html.includes(run('fmtMoney(82100)')) && html.includes(run('fmtMoney(-62100)')),'janeiro truncado');
});
check('Ciclo 4: 1 centavo acima do orçamento é excedente, ordenação por data e criação', ()=>{
  run("db=defaultDB();getCategory('cat-food').budget=10000;db.transactions=[{id:'a',type:'expense',categoryId:'cat-food',amount:10001,date:'2026-12-01',createdAt:9},{id:'b',type:'income',amount:1,date:'2026-12-01',createdAt:10}]");
  assert(run("budgetStatus('2026-12').find(r=>r.cat.id==='cat-food').status==='over'"),'arredondamento mascarou excesso');
  assert(run("txByMonth('2026-12')[0].id==='b'"),'ordem de criação incorreta');
});
check('Ciclo 4: diagnóstico de referências e valores não modifica dados, projeção sem conta fantasma', ()=>{
  run("db=defaultDB();db.transactions=[{id:'bad',type:'transfer',amount:500,accountId:'acc-bank',toAccountId:'phantom',date:addDays(todayISO(),1)},{id:'bad',type:'expense',amount:'abc',accountId:'acc-bank',categoryId:'missing',date:'invalid'}]");
  const before=run('JSON.stringify(db)');
  const report=run('financeIntegrityReport()');
  assert(report.invalidAccount===1 && report.invalidAmount===1 && report.invalidDate===1 && report.invalidCategory===1 && report.duplicateId===1,'diagnóstico ausente');
  assert(run("cashProjection(30).events.length===0 && !('phantom' in cashProjection(30).endBalances)"),'conta inexistente na projeção');
  assert(run('JSON.stringify(db)')===before,'diagnóstico alterou registros');
});

check('P14: detalhes compartilham contagens, mostram todos os IDs repetidos e preservam a base',()=>{
  run("db=defaultDB();db.transactions=[{id:'dup',type:'expense',amount:100,date:'2026-12-01',accountId:'acc-bank',categoryId:'cat-food'},{id:'dup',type:'expense',amount:'abc',date:'invalid',accountId:'phantom',categoryId:'missing'},{id:'unique',type:'expense',amount:120,date:'2026-12-01',accountId:'acc-bank',categoryId:'cat-food',note:'Fatura cartão'},{id:'',type:'expense',amount:100,date:'2026-12-01',accountId:'acc-bank',categoryId:'cat-food'}]");
  const before=run('JSON.stringify(db)');
  const report=run('financeIntegrityReport(true)');
  assert(JSON.stringify(report.counts)===JSON.stringify(run('financeIntegrityReport()')),'contadores divergentes');
  assert(report.counts.duplicateId===2&&report.rows.filter(r=>r.issues.includes('duplicateId')).length===3,'IDs envolvidos ausentes');
  assert(report.rows.filter(r=>r.editable).length===1&&report.rows[1].issues.includes('invalidAmount'),'permissão ou diagnóstico incorreto');
  assert(run('JSON.stringify(db)')===before,'diagnóstico alterou base');
});

check('P11.1: compra por cartão nomeado não é gravada até revisão; total em 3x exato',()=>{
  run("db=defaultDB();db.accounts=[{id:'bank',name:'Banco Teste',type:'checking',initial:200000},{id:'visa',name:'Visa Teste',type:'credit',initial:0}];saveDB()");
  const before=run('JSON.stringify(db)');
  const draft=run("assistantReply('comprei tênis por 100 reais em 3x no cartão Visa Teste').financeDraft");
  assert(draft && draft.accountId==='visa' && draft.amount===10000 && draft.parts===3 && draft.amountMode==='total','rascunho ou valor total');
  assert(run('JSON.stringify(db)')===before,'gravou antes da confirmação');
  const result=run('commitAssistantFinance('+JSON.stringify(draft)+')');
  assert(result.ok && run("db.transactions.every(t=>t.accountId==='visa') && db.transactions.map(t=>t.amount).join(',')==='3334,3333,3333' && totalBalance()===190000"),'divisão ou conta incorreta');
  assert(!run('commitAssistantFinance('+JSON.stringify(draft)+').ok') && run('db.transactions.length===3'),'retry criou duplicata');
});
check('P11.1: pagamentos parciais antecipados 300+200+500, sem duplicação da despesa',()=>{
  run("db=defaultDB();db.accounts=[{id:'bank',name:'Banco Teste',type:'checking',initial:200000},{id:'visa',name:'Visa Teste',type:'credit',initial:0}];db.transactions=[{id:'original',type:'expense',amount:100000,categoryId:'cat-shop',accountId:'visa',date:todayISO()}];saveDB()");
  for (const [amount,remaining] of [[300,700],[200,500],[500,0]]) {
    const draft=run('assistantReply('+JSON.stringify('paguei R$ '+amount+' da fatura do cartão Visa Teste com Banco Teste')+').financeDraft');
    assert(draft?.kind==='payment' && draft.accountId==='bank' && draft.toAccountId==='visa' && draft.amount===amount*100,'rascunho parcial');
    assert(run('commitAssistantFinance('+JSON.stringify(draft)+').ok'),'pagamento falhou');
    assert(run("accountBalance(getAccount('visa'))")===-(remaining*100),'dívida incorreta');
    assert(run("monthTotals(currentMonth()).expense===100000 && totalBalance()===100000"),'duplicou despesa ou mudou saldo líquido');
  }
  assert(run("accountBalance(getAccount('bank'))===100000 && db.transactions.filter(t=>t.type==='transfer').length===3"),'caixa ou baixas');
});
check('P11.1: duas baixas legítimas idênticas exigem confirmação, retry da mesma operação não duplica',()=>{
  run("db=defaultDB();db.accounts=[{id:'bank',name:'Banco Teste',type:'checking',initial:100000},{id:'visa',name:'Visa Teste',type:'credit',initial:-80000}];saveDB()");
  const cmd="paguei R$ 200 da fatura do cartão Visa Teste com Banco Teste";
  const d1=run('assistantReply('+JSON.stringify(cmd)+').financeDraft'),d2=run('assistantReply('+JSON.stringify(cmd)+').financeDraft');
  const commit=(d,allow=false)=>run('commitAssistantFinance('+JSON.stringify(d)+','+allow+')');
  assert(commit(d1).ok && !commit(d1,true).ok,'retry mesma operação');
  assert(!commit(d2).ok && run('db.transactions.length===1'),'duplicata sem revisão');
  assert(commit(d2,true).ok && run('db.transactions.length===2 && accountBalance(getAccount("visa"))===-40000'),'pagamento legítimo foi bloqueado');
});
check('P11.1: nomes ambíguos e cartão inexistente não selecionam primeira conta',()=>{
  run("db=defaultDB();db.accounts=[{id:'bank',name:'Banco Teste',type:'checking',initial:0},{id:'visa1',name:'Visa Teste',type:'credit',initial:0},{id:'visa2',name:'Visa Teste',type:'credit',initial:0}];saveDB()");
  for(const phrase of ['comprei sapato por 200 no cartão Visa Teste','comprei sapato por 200 no cartão Desconhecido','200 no cartão Desconhecido']){
    const d=run('assistantReply('+JSON.stringify(phrase)+').financeDraft');
    assert(d && !d.accountId && !run('commitAssistantFinance('+JSON.stringify(d)+').ok'),'escolheu conta implicitamente');
  }
  assert(run('db.transactions.length===0'),'gravou sem escolha');
});
check('P11.1: pagar NO cartão é compra; pagar fatura sem origem exige escolha; ambiguidade não grava',()=>{
  run("db=defaultDB();db.accounts=[{id:'bank',name:'Banco Teste',type:'checking',initial:0},{id:'visa',name:'Visa Teste',type:'credit',initial:0}];saveDB()");
  assert(run("assistantReply('paguei almoço 50 no cartão Visa Teste').financeDraft.kind")==='purchase','compra virou pagamento');
  assert(run("assistantReply('paguei R$ 1000 da fatura do cartão Visa Teste').financeDraft.amount")===100000,'valor de quatro dígitos truncado');
  assert(run("assistantReply('paguei R$ 200 da fatura do cartão Visa Teste').financeDraft.accountId") === '','origem escolhida sem confirmação');
  assert(/Nada foi lançado/.test(run("assistantReply('paguei 100 Visa Teste').text")) && run('db.transactions.length===0'),'ambiguidade gravada');
  run("assistantReply('lembrar de pagar a fatura do cartão Visa Teste 100 amanhã')");
  assert(run('db.transactions.length===0'),'lembrete virou despesa');
});
check('P11.1: parcela unitária, modo indefinido, valor inválido, data e limite de centavos',()=>{
  run("db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:0});saveDB()");
  const d=run("assistantReply('comprei tênis no cartão Visa Teste em 3x de 100').financeDraft");
  assert(d.amountMode==='unit' && run('assistantFinanceRows('+JSON.stringify(d)+').total')===30000,'modo unitário');
  assert(run('assistantFinanceRows('+JSON.stringify({...d,amountMode:''})+').error'),'modo ambíguo aceito');
  assert(run('assistantFinanceRows('+JSON.stringify({...d,amount:1,amountMode:'total'})+').error'),'parcelas zero aceitas');
  assert(run('assistantFinanceRows('+JSON.stringify({...d,date:'2026-02-31'})+').error'),'data inválida');
  assert(run('splitInstallmentAmounts(10000,3,true).join(",")==="3334,3333,3333"'),'centavos');
});
check('P11.1: commit rejeita origem crédito, cartão inexistente, valor inválido e data futura',()=>{
  run("db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:0});saveDB()");
  const d=run("assistantReply('paguei R$ 100 da fatura do cartão Visa Teste com Conta principal').financeDraft");
  const errors=[{accountId:'visa'},{toAccountId:'missing'},{amount:-1},{date:'2099-01-01'},{amount:1.2}];
  for(const patch of errors) assert(!run('commitAssistantFinance('+JSON.stringify({...d,...patch})+').ok'),'aceitou '+JSON.stringify(patch));
  assert(run('db.transactions.length===0'),'dados alterados');
});

check('P11.1: candidatos legados são sinalizados sem alterações; transferência não é candidata',()=>{
  run("db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:0});db.transactions=[{id:'old',type:'expense',accountId:'acc-bank',amount:100,date:todayISO(),note:'Fatura do cartão Visa Teste'},{id:'purchase',type:'expense',accountId:'visa',amount:100,date:todayISO(),note:'Fatura do cartão Visa Teste'},{id:'proper',type:'transfer',accountId:'acc-bank',toAccountId:'visa',amount:100,date:todayISO(),note:'Fatura do cartão Visa Teste'},{id:'energy',type:'expense',accountId:'acc-bank',amount:100,date:todayISO(),note:'Fatura energia'}];");
  const before=run('JSON.stringify(db)');
  assert(run("possibleLegacyCardPayments().map(t=>t.id).join(',')==='old'"),'sinalizou movimento incorreto');
  assert(run('JSON.stringify(db)')===before,'diagnóstico alterou dados');
});
check('P11.1: merge de duas cópias da mesma operação estável preserva apenas uma baixa',()=>{
  run("db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:-50000});saveDB();globalThis.cardDraft=assistantReply('paguei R$ 100 da fatura do cartão Visa Teste com Conta principal').financeDraft;commitAssistantFinance(cardDraft);globalThis.cardCopy=JSON.parse(JSON.stringify(db))");
  assert(run("syncMergeDatabases(db,cardCopy).transactions.filter(t=>t.type==='transfer').length===1"),'duplicou operação estável na mesclagem');
});

check('P11.1: parcelamento unitário com espaços e valores ambíguos não multiplica número errado',()=>{
  run("db=defaultDB();saveDB();assistantReply('comprei sapato em 3 x de 100')");
  assert(run("db.transactions.length===3 && db.transactions.every(t=>t.amount===10000)"),'contador de parcelas confundido com valor');
  const before=run('db.transactions.length');
  assert(run("!!assistantReply('comprei tênis por 100 reais em 3x de 33').financeDraft"),'dois valores não pediram revisão');
  assert(run('db.transactions.length')===before,'ambiguidade gravada');
});
check('7D: gravação de comandos V4 reverte base e histórico quando storage falha',()=>{
  run("db=defaultDB();saveDB()");
  const before=run('JSON.stringify(db)'),stored=store['vidaplus.v2'],original=localStorage.setItem;
  try{
    localStorage.setItem=(k,v)=>{if(k==='vidaplus.v2')throw Error('quota');return original(k,v)};
    assert(run("commitOperationalRecord('tasks','fail-task',{title:'Falha'})")===false,'aceitou gravação falha');
    assert(run("commitRuleAndOccurrences('fail-rule',{description:'Falha',amount:100,type:'expense',accountId:'acc-bank',categoryId:'cat-food',day:1,active:true})")===false,'aceitou regra falha');
    assert(run('JSON.stringify(db)')===before&&store['vidaplus.v2']===stored,'alterou dados');
  }finally{localStorage.setItem=original;}
  assert(run("commitOperationalRecord('tasks','retry-task',{title:'Retry'})"),'retry falhou');
  assert(run("db.tasks.some(t=>t.id==='retry-task')"),'retry não persistiu');
});
check('RC1: leitura V4 preserva bytes, V5 preserva coleções e bloqueia downgrade', () => {
  const c=makeSyncContext(async()=>{throw Error('rede inesperada')});
  c.run("db=defaultDB();saveDB();globalThis.raw=localStorage.getItem(STORAGE_KEY);db=loadDB()");
  assert(c.run("localStorage.getItem(STORAGE_KEY)===raw && db.version===4"),'leitura alterou V4');
  c.run("globalThis.v5={...db,version:5,cardProfiles:[{id:'card'}]};globalThis.raw5=JSON.stringify(v5);localStorage.setItem(STORAGE_KEY,raw5);db=loadDB()");
  assert(c.run("JSON.stringify(db)===raw5 && !saveDB() && !loadExampleData() && localStorage.getItem(STORAGE_KEY)===raw5"),'V5 alterado');
});
check('RC1: versões desconhecidas e coleções inválidas bloqueiam escrita sem alterar bytes',()=>{
  const c=makeSyncContext(async()=>{});
  for(const raw of ['{}','null','[]','{"version":0}','{"version":"4"}','{"version":4.5}','{"version":4,"transactions":{},"categories":[]}','{"version":99}','{broken']){
    c.store['vidaplus.v2']=raw;
    assert(c.run("db=loadDB();!saveDB() && !loadExampleData()"),'aceitou '+raw);
    assert(c.store['vidaplus.v2']===raw,'alterou '+raw);
  }
});
check('RC1: alteração de schema durante confirmação não substitui backup ou V5',()=>{
  const c=makeSyncContext(async()=>{});
  c.run("db=defaultDB();saveDB();localStorage.setItem(AUTOBACKUP_KEY,'backup-preservado');globalThis.confirm=null;confirmSheet=o=>{globalThis.confirm=o.onConfirm};importDBText(JSON.stringify(defaultDB('Importação')))");
  c.run("globalThis.v5raw=JSON.stringify({...db,version:5});localStorage.setItem(STORAGE_KEY,v5raw);confirm()");
  assert(c.run("localStorage.getItem(AUTOBACKUP_KEY)==='backup-preservado' && localStorage.getItem(STORAGE_KEY)===v5raw"),'alterou backup/V5');
});
checkAsync('RC1: merge ou upload V4 depois de gravação V5 em outra aba são bloqueados', async()=>{
  let requests=0;const c=makeSyncContext(async()=>{requests++;throw Error('rede');});
  c.run("db=defaultDB();saveDB();localStorage.setItem(AUTOBACKUP_KEY,'anterior');globalThis.raw5=JSON.stringify({...db,version:5});localStorage.setItem(STORAGE_KEY,raw5)");
  assert(c.run("!driveApplyMerged([defaultDB()],false) && localStorage.getItem(AUTOBACKUP_KEY)==='anterior'"),'merge alterou backup');
  let rejected=false;try{await c.run("driveWriteSnapshot(null,'folder','token',JSON.stringify(db))")}catch(e){rejected=true;}
  assert(rejected&&requests===0&&c.store['vidaplus.v2']===c.run('raw5'),'upload legado');
});
check('RC1: comparação de RC e versão estável é correta',()=>{
  assert(run("driveCompareVersions('1.8.18','1.9.0-rc.1')===-1 && driveCompareVersions('1.9.0','1.9.0-rc.1')===1 && driveCompareVersions('1.9.0-rc.2','1.9.0-rc.1')===1"),'ordem semver');
});
check('PWA: integridade do bundle e recuperação com testes dedicados',()=>{
  const result=spawnSync(process.execPath,[path.join(root,'tools/pwa-integrity.mjs')],{encoding:'utf8'});
  assert(result.status===0,result.stderr||result.stdout);
  assert(fs.existsSync(path.join(root,'tools/pwa-recovery-test.mjs')),'testes de recuperação ausentes');
});
await Promise.all(pending);
let fail = 0;
for (const r of results) {
  if (!r.ok) fail++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ->  ' + r.detail : ''}`);
}
console.log(`\n${results.length - fail}/${results.length} testes passaram`);
process.exit(fail ? 1 : 0);
