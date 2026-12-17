import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
  Promise, parseInt, parseFloat, isFinite, isNaN,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  localStorage,
};
const ctx = vm.createContext(sandbox);

for (const f of ['core.js', 'finance.js', 'agenda.js', 'tasks.js', 'home.js', 'assistant.js', 'main.js']) {
  const code = fs.readFileSync(path.join(jsDir, f), 'utf8');
  vm.runInContext(code, ctx, { filename: f });
}

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (e) {
    results.push({ name, ok: false, detail: e && e.message ? e.message : String(e) });
  }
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
  assert(localStorage.getItem('vidaplus.autobackup') === rawOld, 'autobackup diferente do bruto');
  const rawCur = JSON.stringify({ ...old, version: run('DB_VERSION'), marker: 'x' });
  localStorage.setItem('vidaplus.v2', rawCur);
  run('loadDB()');
  assert(localStorage.getItem('vidaplus.autobackup') === rawOld, 'autobackup sobrescrito sem migração');
  return 'v1 -> v' + loaded.version;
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

let fail = 0;
for (const r of results) {
  if (!r.ok) fail++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ->  ' + r.detail : ''}`);
}
console.log(`\n${results.length - fail}/${results.length} testes passaram`);
process.exit(fail ? 1 : 0);
