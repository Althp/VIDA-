import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');
const files = ['core.js', 'operational-form-plan.js', 'transaction-form-plan.js', 'finance.js', 'financial-insights.js', 'agenda.js', 'tasks.js', 'search.js', 'home.js', 'assistant.js', 'sync.js', 'main.js'];

const dom = new JSDOM(fs.readFileSync(path.join(www, 'index.html'), 'utf8'), {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const doc = window.document;

window.scrollTo = () => {};
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
if (window.HTMLElement && !window.HTMLElement.prototype.scrollIntoView) window.HTMLElement.prototype.scrollIntoView = () => {};
const downloads = [];
window.HTMLAnchorElement.prototype.click = function () { downloads.push({ name: this.download, href: this.href }); };
window.URL.createObjectURL = () => 'blob:test';
window.URL.revokeObjectURL = () => {};

for (const f of files) {
  const s = doc.createElement('script');
  s.textContent = fs.readFileSync(path.join(www, 'js', f), 'utf8');
  doc.body.appendChild(s);
}

await new Promise((resolve) => {
  if (doc.readyState === 'complete') resolve();
  else window.addEventListener('load', resolve, { once: true });
});

const $ = (sel, el = doc) => el.querySelector(sel);
const $$ = (sel, el = doc) => Array.from(el.querySelectorAll(sel));
const run = (code) => window.eval(code);
const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
const submit = (form) => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    results.push({ name, ok: false, detail: msg });
  }
}

await check('primeiro acesso mostra boas-vindas', async () => {
  const start = $('#ob-start');
  assert(start, 'sem tela de boas-vindas');
  $('#ob-name').value = 'Ana';
  start.click();
  assert(run('db.settings.onboarded') === true, 'onboarded falso');
  const home = $('#view-home');
  assert(home.classList.contains('active'), 'home inativa');
  assert(/Ana/.test(home.textContent), 'saudação sem nome: ' + home.textContent.slice(0, 80));
  return 'ok';
});

await check('navegação pelas abas', async () => {
  const done = [];
  for (const tab of ['finance', 'agenda', 'tasks', 'assistant', 'home']) {
    const btn = $(`.tab[data-tab="${tab}"]`);
    assert(btn, 'aba ausente: ' + tab);
    btn.click();
    assert(doc.body.dataset.tab === tab, 'body tab: ' + doc.body.dataset.tab);
    const view = $(`#view-${tab}`);
    assert(view.classList.contains('active'), 'view inativa: ' + tab);
    assert(view.innerHTML.length > 200, 'view vazia: ' + tab);
    done.push(tab);
  }
  return done.join(' > ');
});

await check('lançamento parcelado pelo formulário', async () => {
  const before = run('db.transactions.length');
  $('#fab').click();
  const addBtn = $('[data-add="expense"]');
  assert(addBtn, 'menu do FAB sem despesa');
  addBtn.click();
  const inst = $('#tx-inst');
  assert(inst, 'campo de parcelas ausente');
  assert($('#tx-inst-row').style.display !== 'none', 'parcelas escondido');
  $('#tx-amount').value = '90,00';
  $('#tx-note').value = 'Curso';
  const catBtn = $('#tx-exp [data-cat-id="cat-edu"]');
  assert(catBtn, 'categoria educação ausente');
  catBtn.click();
  inst.value = '3';
  $('#tx-save').click();
  const added = run(`db.transactions.slice(${before})`);
  assert(added.length === 3, 'parcelas criadas: ' + added.length);
  assert(added.every((t) => t.amount === 9000 && t.installment && t.installment.total === 3), 'dados: ' + JSON.stringify(added[0]));
  assert(added.every((t) => t.categoryId === 'cat-edu'), 'cat: ' + added[0].categoryId);
  assert(added.every((t) => t.note === 'Curso'), 'notas: ' + JSON.stringify(added.map((t) => t.note)));
  assert(added[0].installment.index === 1 && added[2].installment.index === 3 && added[0].installment.group === added[2].installment.group, 'grupo/índices');
  assert(added[1].date > added[0].date && added[2].date > added[1].date, 'datas fora de ordem');
  const toast = $$('.toast').pop();
  assert(toast && /Compra salva em 3x de .*90,00/.test(toast.textContent), 'toast: ' + (toast && toast.textContent));
  $$('.toast-btn').pop().click();
  assert(run('db.transactions.length') === before, 'desfazer falhou');
  return added.map((t) => t.date).join(', ');
});

await check('despesa simples, lista de transações e CSV', async () => {
  $('#fab').click();
  $('[data-add="expense"]').click();
  $('#tx-amount').value = '25,50';
  $('#tx-note').value = 'Almoço';
  $('#tx-save').click();
  assert(run("db.transactions.filter(t=>t.note==='Almoço').length") === 1, 'tx não criada');
  $('.tab[data-tab="finance"]').click();
  $('[data-fintab="transacoes"]').click();
  const list = $('#txn-list');
  assert(list && /Almoço/.test(list.textContent) && /25,50/.test(list.textContent), 'lista: ' + (list && list.textContent.slice(0, 120)));
  assert(/1 lançamento/.test($('.txn-summary').textContent), 'resumo');
  const csvBtn = $('[data-fin-act="export-csv"]');
  assert(csvBtn, 'botão CSV ausente');
  csvBtn.click();
  assert(downloads.length === 1 && /^vidaplus-lancamentos-\d{4}-\d{2}-\d{2}\.csv$/.test(downloads[0].name), 'download: ' + JSON.stringify(downloads));
  return downloads[0].name;
});

await check('editar e excluir lançamento', async () => {
  const row = $('#txn-list .txn-row');
  assert(row, 'sem linha');
  row.click();
  assert($('#tx-amount').value === '25,50', 'valor no form: ' + $('#tx-amount').value);
  assert($('#tx-inst-row').style.display === 'none', 'parcelas deveria sumir na edição');
  $('#tx-amount').value = '30,00';
  $('#tx-save').click();
  assert(run("db.transactions.find(t=>t.note==='Almoço').amount") === 3000, 'edição falhou');
  const row2 = $('#txn-list .txn-row');
  assert(row2 && /30,00/.test(row2.textContent), 'lista não atualizou');
  row2.click();
  $('#tx-del').click();
  const confirm = $('[data-confirm]');
  assert(confirm, 'sem confirmação');
  confirm.click();
  assert(run("db.transactions.filter(t=>t.note==='Almoço').length") === 0, 'exclusão falhou');
  return 'ok';
});

await check('parcelas: lista, edição em grupo, exclusão e restauração', async () => {
  $('#fab').click();
  $('[data-add="expense"]').click();
  $('#tx-amount').value = '300,50';
  $('#tx-exp [data-cat-id="cat-other"]').click();
  $('#tx-inst').value = '2';
  $('#tx-save').click();
  const group = run('db.transactions.filter(t=>t.installment && t.installment.total===2 && t.amount===30050)');
  assert(group.length === 2, 'grupo: ' + group.length);
  assert(group.every((t) => t.note === ''), 'nota deveria ficar vazia: ' + JSON.stringify(group.map((t) => t.note)));
  assert(group.every((t) => t.categoryId === 'cat-other' && t.type === 'expense'), 'cat/tipo: ' + JSON.stringify(group[0]));
  const gid = group[0].installment.group;
  $('.tab[data-tab="finance"]').click();
  $('[data-fintab="transacoes"]').click();
  let row = $(`#txn-list .txn-row[data-tx-id="${group[0].id}"]`);
  assert(row, 'parcela 1 não listada no mês atual');
  let title = row.querySelector('.txn-title').textContent;
  let sub = row.querySelector('.txn-sub').textContent;
  assert(title === 'Outros', 'titulo parcela 1: ' + title);
  assert(/Parcela 1\/2/.test(sub) && !/\(1\/2\)/.test(title) && !/\(1\/2\)/.test(sub), 'sub parcela 1: ' + sub);
  $('[data-fin-act="month-next"]').click();
  row = $(`#txn-list .txn-row[data-tx-id="${group[1].id}"]`);
  assert(row, 'parcela 2 não listada no mês seguinte');
  title = row.querySelector('.txn-title').textContent;
  sub = row.querySelector('.txn-sub').textContent;
  assert(title === 'Outros' && /Parcela 2\/2/.test(sub), 'parcela 2: ' + title + ' | ' + sub);
  const dayHead = $('#txn-list .txn-day-head b');
  assert(dayHead && dayHead.textContent === run(`humanDate(${JSON.stringify(group[1].date)})`), 'data: ' + (dayHead && dayHead.textContent));
  row.click();
  assert(/Editar parcela 2\/2/.test($('.sheet-head h2').textContent), 'cabeçalho: ' + $('.sheet-head h2').textContent);
  assert($('#tx-inst-hint'), 'sem aviso de grupo');
  assert($('#tx-inst-row').style.display === 'none', 'parcelas deveria sumir na edição');
  assert($('#tx-note').value === '', 'nota com sufixo no form: ' + $('#tx-note').value);
  $('#tx-amount').value = '350,00';
  $('#tx-save').click();
  const g2 = run(`db.transactions.filter(t=>t.installment && t.installment.group===${JSON.stringify(gid)})`);
  assert(g2.length === 2 && g2.every((t) => t.amount === 35000 && t.note === ''), 'edições: ' + JSON.stringify(g2.map((t) => [t.amount, t.note, t.date])));
  const row2 = $(`#txn-list .txn-row[data-tx-id="${group[1].id}"]`);
  assert(row2 && /350,00/.test(row2.textContent), 'linha não atualizada');
  row2.click();
  $('#tx-del').click();
  assert(/Excluir 2 parcelas/.test($('[data-confirm]').textContent), 'confirm: ' + $('[data-confirm]').textContent);
  assert(/2 parcelas/.test($('.sheet .confirm-msg').textContent), 'msg: ' + $('.sheet .confirm-msg').textContent);
  $('[data-confirm]').click();
  assert(run(`db.transactions.some(t=>t.installment && t.installment.group===${JSON.stringify(gid)})`) === false, 'grupo não excluído');
  const undoBtn = $$('.toast-btn').pop();
  assert(undoBtn && /Desfazer/.test(undoBtn.textContent), 'sem desfazer');
  undoBtn.click();
  assert(run(`db.transactions.filter(t=>t.installment && t.installment.group===${JSON.stringify(gid)}).length`) === 2, 'não restaurou as 2 parcelas');
  const row3 = $(`#txn-list .txn-row[data-tx-id="${group[1].id}"]`);
  assert(row3, 'parcela restaurada não listada');
  row3.click();
  $('#tx-del').click();
  $('[data-confirm]').click();
  assert(run(`db.transactions.some(t=>t.installment && t.installment.group===${JSON.stringify(gid)})`) === false, 'limpeza falhou');
  $('[data-fin-act="month-today"]').click();
  run("(() => { db.transactions.push({ id: 'legacy-inst', type: 'expense', amount: 5000, categoryId: 'cat-shop', accountId: 'acc-bank', toAccountId: null, date: todayISO(), note: 'Tênis (2/3)', installment: { group: 'legacy', index: 2, total: 3 }, createdAt: Date.now() }); saveDB(); renderFinance(); })()");
  const legacy = $('.txn-row[data-tx-id="legacy-inst"]');
  assert(legacy, 'legado não listado');
  assert(legacy.querySelector('.txn-title').textContent === 'Tênis', 'titulo legado: ' + legacy.querySelector('.txn-title').textContent);
  assert(/Parcela 2\/3/.test(legacy.querySelector('.txn-sub').textContent), 'sub legado: ' + legacy.querySelector('.txn-sub').textContent);
  assert(!/\(2\/3\)/.test(legacy.textContent), 'sufixo legado visível: ' + legacy.textContent);
  run("db.transactions = db.transactions.filter(t => t.id !== 'legacy-inst'); saveDB(); renderFinance();");
  return 'ok';
});

await check('tarefa rápida e concluir', async () => {
  $('.tab[data-tab="tasks"]').click();
  const form = $('#quick-add-form');
  const input = $('#quick-task-input');
  assert(form && input, 'form rápido ausente');
  input.value = 'Estudar para a prova';
  submit(form);
  const task = run("db.tasks.find(t=>t.title==='Estudar para a prova')");
  assert(task && !task.done, 'tarefa não criada');
  const chk = $(`[data-task-toggle="${task.id}"]`);
  assert(chk, 'checkbox ausente');
  chk.click();
  assert(run(`db.tasks.find(t=>t.id===${JSON.stringify(task.id)}).done`) === true, 'não concluiu');
  return task.title;
});

await check('assessor: registrar e desfazer pelo chat', async () => {
  $('.tab[data-tab="assistant"]').click();
  const form = $('#chat-form');
  const input = $('#chat-input');
  assert(form && input, 'chat ausente');
  assert($$('.chat-chip').length > 0, 'sem sugestões');
  input.value = 'gastei 15 no café';
  submit(form);
  const tx = run('db.transactions[db.transactions.length - 1]');
  assert(tx && tx.amount === 1500 && tx.categoryId === 'cat-food', 'tx do chat: ' + JSON.stringify(tx));
  const bubbles = $$('#view-assistant .msg.bot .msg-bubble');
  assert(bubbles.length > 0 && /Anotei a despesa/.test(bubbles[bubbles.length - 1].textContent), 'resposta ausente');
  let undos = $$('#view-assistant .msg-undo');
  assert(undos.length > 0, 'sem botão de desfazer');
  undos[undos.length - 1].click();
  assert(run(`db.transactions.some(t=>t.id===${JSON.stringify(tx.id)})`) === false, 'desfazer não removeu');
  undos = $$('#view-assistant .msg-undo');
  const last = undos[undos.length - 1];
  assert(last.disabled && /Desfeito/.test(last.textContent), 'botão não atualizou: ' + last.textContent);
  return bubbles[bubbles.length - 1].textContent.slice(0, 70);
});

await check('agenda: novo evento aparece no calendário', async () => {
  $('.tab[data-tab="agenda"]').click();
  const newBtn = $('[data-ag-act="new"], [data-ag-act="new-day"]');
  assert(newBtn, 'sem botão de novo evento');
  newBtn.click();
  assert($('#ev-title'), 'form de evento ausente');
  const today = run('todayISO()');
  $('#ev-title').value = 'Dentista';
  $('#ev-date').value = today;
  $('#ev-start').value = '09:30';
  $('#ev-save').click();
  const ev = run("db.events.find(e=>e.title==='Dentista')");
  assert(ev && ev.date === today && ev.start === '09:30', 'evento: ' + JSON.stringify(ev));
  assert(/Dentista/.test($('#view-agenda').textContent), 'evento não aparece na agenda');
  return ev.date + ' ' + ev.start;
});

await check('início: atalhos do dashboard', async () => {
  $('.tab[data-tab="home"]').click();
  const home = $('#view-home');
  assert(/Saldo total/i.test(home.textContent), 'sem saldo no início');
  const syncCard = $('[data-home-sync]', home);
  assert(syncCard && /Sincronizar no Google Drive/.test(syncCard.textContent), 'atalho do Drive não aparece na tela inicial');
  assert($('#i-cloud'), 'ícone da nuvem ausente no sprite');
  assert($('.home-sync-icon use', syncCard)?.getAttribute('href') === '#i-cloud', 'atalho do Drive não usa o ícone da nuvem');
  assert(!/maximum-scale\s*=\s*1/i.test($('meta[name="viewport"]').content), 'zoom do navegador está bloqueado');
  assert(/Ainda não sincronizado neste aparelho/.test($('#home-sync-last').textContent), 'horário da sincronização não aparece no atalho inicial');
  syncCard.click();
  assert($('.sheet-head h2') && /Sincronizar no Google Drive/.test($('.sheet-head h2').textContent), 'atalho inicial não abre sincronização');
  const syncClose = $('.sheet [data-close="1"]');
  if (syncClose) syncClose.click();
  const quick = $('[data-home-quick="task"]', home);
  assert(quick, 'sem atalho de tarefa');
  quick.click();
  assert($('.sheet'), 'atalho não abriu formulário');
  const close = $('.sheet [data-close="1"]');
  if (close) close.click();
  return 'ok';
});

await check('ajustes: versão, backup automático e aviso de backup', async () => {
  run("db.meta.lastBackupAt = ''; saveDB(); switchTab('home');");
  const nudge = $('.backup-nudge', $('#view-home'));
  assert(nudge, 'sem aviso de backup na Home');
  nudge.click();
  assert($('#exp-json') && /"transactions"/.test($('#exp-json').value), 'sheet de exportação não abriu');
  const before = downloads.length;
  $('#exp-download').click();
  assert(downloads.length === before + 1 && /^vidaplus-backup-\d{4}-\d{2}-\d{2}\.json$/.test(downloads[downloads.length - 1].name), 'download: ' + JSON.stringify(downloads.slice(-1)));
  assert(run('db.meta.lastBackupAt') === run('todayISO()'), 'lastBackupAt não marcado');
  assert(!$('.backup-nudge'), 'aviso continuou após exportar');
  const closeBtn = $('.sheet [data-close="1"]');
  if (closeBtn) closeBtn.click();
  run("localStorage.setItem('vidaplus.autobackup', JSON.stringify(db));");
  run("db.transactions.push({ id: 'temp-x', type: 'expense', amount: 111, categoryId: 'cat-other', accountId: 'acc-bank', toAccountId: null, date: todayISO(), note: 'Temp', createdAt: Date.now() }); saveDB();");
  $('.tab[data-tab="finance"]').click();
  $('[data-fin-act="settings"]').click();
  assert(new RegExp('versão ' + run('APP_VERSION').replace(/\./g, '\\.')).test($('.sheet').textContent), 'versão ausente nos ajustes');
  assert(/Último backup exportado: Hoje/.test($('#set-backup-hint').textContent), 'dica de backup: ' + $('#set-backup-hint').textContent);
  const autoBtn = $('#set-auto-restore');
  assert(autoBtn, 'sem botão de backup automático');
  autoBtn.click();
  assert($('[data-confirm]'), 'sem confirmação');
  $('[data-confirm]').click();
  assert(run("db.transactions.some(t=>t.id==='temp-x')") === false, 'backup automático não restaurou');
  assert(/Backup automático restaurado/.test($('#toast-root').textContent), 'toast de restauração ausente');
  $('.tab[data-tab="finance"]').click();
  $('[data-fin-act="settings"]').click();
  $('#set-update').click();
  assert(/somente no navegador\/PWA/.test($('#toast-root').textContent), 'toast de atualização: ' + $('#toast-root').textContent);
  const c2 = $('.sheet [data-close="1"]');
  if (c2) c2.click();
  return 'ok';
});


await check('Google Drive: sheet informa destino e bloqueia até OAuth estar configurado', async () => {
  $('.tab[data-tab="finance"]').click();
  $('[data-fin-act="settings"]').click();
  const syncBtn = $('[data-data="sync"]');
  assert(syncBtn && /Sincronizar agora/.test(syncBtn.textContent), 'botão Sincronizar agora ausente');
  assert(/Ainda não sincronizado neste aparelho/.test($('#set-sync-last').textContent), 'horário inicial da sincronização ausente');
  syncBtn.click();
  const head = $('.sheet-head h2');
  assert(head && /Sincronizar no Google Drive/.test(head.textContent), 'sheet: ' + (head && head.textContent));
  assert(/pasta privada chamada Vida\+/.test($('.sheet-lead').textContent), 'explicação da pasta Vida+ ausente');
  assert(/Client ID OAuth/.test($('#drive-sync-start').parentElement.textContent), 'aviso da configuração OAuth ausente');
  assert($('#drive-sync-start').disabled, 'o botão precisa ficar bloqueado sem Client ID');
  assert(doc.querySelectorAll('[data-sync-mode]').length === 0, 'controles antigos do P2P ainda aparecem');
  return 'Drive explicado; login exige configuração OAuth';
});

await check('fechamento diário e comparação mensal por conta', async () => {
  run("closeSheet(true); db.transactions = [{ id:'close-income', type:'income', amount:12000, accountId:'acc-bank', date:todayISO(), categoryId:'cat-salary' }]; db.accountClosings = []; saveDB(); switchTab('finance'); state.finTab='fechamentos'; renderFinance();");
  assert($('#fin-tab-fechamentos')?.getAttribute('aria-selected') === 'true', 'aba acessível sem seleção');
  assert($('#fin-close-date') && $$('[data-close-account]').length === 3, 'data ou campos por conta ausentes');
  assert(/Receitas/.test($('#fin-body').textContent) && /mês anterior/.test($('#fin-body').textContent), 'comparação mensal ausente');
  const first = $('[data-close-account="acc-bank"]');
  first.value = '120,00';
  first.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert(/Conferido/.test($('#close-diff-acc-bank').textContent), 'saldo igual não identificado como conferido');
  $$('[data-close-account]').filter((i) => i !== first).forEach((i) => { i.value = '0,00'; });
  $('[data-close-save]').click();
  assert(run("db.accountClosings.length") === 3, 'não salvou todas as contas');
  const priorCreated = run("db.accountClosings.find(c=>c.accountId==='acc-bank').createdAt");
  $('[data-close-account="acc-bank"]').value = '121,00';
  $('[data-close-save]').click();
  assert(run("db.accountClosings.length") === 3, 'edição duplicou fechamento');
  assert(run("db.accountClosings.find(c=>c.accountId==='acc-bank').balance") === 12100, 'valor atualizado não persistiu');
  assert(run("db.accountClosings.find(c=>c.accountId==='acc-bank').createdAt") === priorCreated, 'criado em alterado ao editar');
  return 'conferência, persistência idempotente e relatório mensal';
});


await check('fechamento seletivo: vazio não é zero, preenchimento posterior e preservação de conferências',async()=>{
  run("closeSheet(true);db=defaultDB();db.accountClosings=[];saveDB();switchTab('finance');state.finTab='fechamentos';state.finCloseDate=todayISO();renderFinance()");
  const transactions=run('JSON.stringify(db.transactions)');
  const initial=run('JSON.stringify(db)');
  $('[data-close-save]').click();assert(run('JSON.stringify(db)')===initial,'vazio gravou saldo');
  $('[data-close-account="acc-bank"]').value='0,00';$('[data-close-save]').click();
  assert(run("db.accountClosings.length===1 && db.accountClosings[0].accountId==='acc-bank' && db.accountClosings[0].balance===0"),'zero explícito ou seleção inválida');
  assert(/Parcial/.test($('.daily-close [role="status"]').textContent),'status parcial ausente');
  const bank=run("JSON.stringify(db.accountClosings.find(c=>c.accountId==='acc-bank'))");
  $('[data-close-account="acc-bank"]').value='';
  $('[data-close-account="acc-cash"]').value='abc';$('[data-close-save]').click();
  assert(run('db.accountClosings.length')===1,'saldo inválido criou fechamento');
  $('[data-close-account="acc-cash"]').value='-10,50';$('[data-close-save]').click();
  assert(run("db.accountClosings.length===2 && db.accountClosings.find(c=>c.accountId==='acc-cash').balance===-1050"),'complementação falhou');
  assert(run("JSON.stringify(db.accountClosings.find(c=>c.accountId==='acc-bank'))")===bank,'campo vazio apagou ou alterou saldo anterior');
  assert(run('JSON.stringify(db.transactions)')===transactions,'conferência criou movimento');
  const before=run('JSON.stringify(db)');$('[data-close-save]').click();assert(run('JSON.stringify(db)')===before,'salvar sem alterações regravou registros');
});

await check('filtros salvos: restaurar período, conta, categoria e busca sem modificar dados',async()=>{
  run("closeSheet(true);localStorage.removeItem(favoriteFilterKey);db=defaultDB();saveDB();switchTab('finance');state.finTab='transacoes';state.txnFilter='expense';state.txnSearch='padaria';state.txnAccount='acc-bank';state.txnCategory='cat-food';state.txnFrom='2026-11-01';state.txnTo='2026-11-10';state.txnShowEmptyDays=true;renderFinance()");
  const before=run('JSON.stringify(db)');
  $('[data-txn-favorites]').click();$('#favorite-filter-name').value='Padaria';$('#favorite-filter-save').click();
  assert($('[data-favorite-filter-use]'),'filtro não salvo');
  run("closeSheet(true);state.txnSearch='';state.txnFilter='all';state.txnAccount='';state.txnCategory='';resetTxnPeriod();state.txnShowEmptyDays=false;renderFinance()");
  $('[data-txn-favorites]').click();$('[data-favorite-filter-use]').click();
  assert(run("state.txnFilter==='expense'&&state.txnSearch==='padaria'&&state.txnAccount==='acc-bank'&&state.txnCategory==='cat-food'&&state.txnFrom==='2026-11-01'&&state.txnTo==='2026-11-10'&&state.txnShowEmptyDays"),'filtro incompleto');
  $('[data-txn-favorites]').click();$('[data-favorite-filter-remove]').click();
  assert(!$('[data-favorite-filter-use]')&&run('readFavoriteFilters().length===0'),'exclusão do filtro falhou');
  assert(run('JSON.stringify(db)')===before,'preferência alterou base financeira');
  run("closeSheet(true);state.txnFilter='all';state.txnSearch='';state.txnAccount='';state.txnCategory='';resetTxnPeriod();state.txnShowEmptyDays=false");
});

await check('modelos: criar, editar, usar, cancelar, confirmar, persistir e excluir sem apagar transação', async () => {
  run("closeSheet(true); db.transactionTemplates=[]; saveDB(); switchTab('finance'); state.finTab='transacoes'; renderFinance();");
  const count=run('db.transactions.length');
  $('[data-fin-act="templates"]').click();
  $('#template-new').click();
  $('#template-description').value='Padaria teste';
  $('#template-amount').value='35,50';
  $('#template-category').value='cat-food';
  $('#template-account').value='acc-bank';
  $('#template-save').click();
  assert(run("db.transactionTemplates.length===1 && db.transactionTemplates[0].amount===3550") && run('db.transactions.length')===count,'criação/persistência indevida');
  $('[data-template-edit]').click();
  $('#template-amount').value='42,00'; $('#template-save').click();
  assert(run("db.transactionTemplates[0].amount===4200 && loadDB().transactionTemplates[0].amount===4200"),'edição não persistiu');
  $('[data-template-favorite]').click();
  assert($('[data-template-favorite]').getAttribute('aria-pressed')==='true','favorito não fixado');
  run('openAddSheet()');
  assert($('[data-add-template]'),'atalho favorito ausente');
  $('[data-add-template]').click();
  assert($('#tx-note').value==='Padaria teste' && $('#tx-amount').value==='42,00' && $('#tx-acc').value==='acc-bank','formulário não preenchido');
  assert(run('db.transactions.length')===count,'usar modelo criou lançamento');
  $('.sheet .form-actions [data-close]').click(); run('closeSheet(true)');
  assert(run('db.transactions.length')===count,'cancelar criou lançamento');
  $('[data-fin-act="templates"]').click(); $('[data-template-use]').click();
  $('#tx-save').click();
  assert(run("db.transactions.length")===count+1 && run("db.transactions.some(t=>t.note==='Padaria teste' && t.amount===4200 && t.categoryId==='cat-food' && t.accountId==='acc-bank')"),'confirmação não gravou');
  run('closeSheet(true); openTransactionTemplatesSheet()');
  assert($('[data-template-favorite]').getAttribute('aria-pressed')==='true','favorito não persistiu');
  $('[data-template-delete]').click(); $('[data-confirm]').click();
  assert(run('db.transactionTemplates.length')===0 && run('db.transactions.length')===count+1,'exclusão afetou transação');
  run('closeSheet(true)');
});

await check('duplicação revisável: cancelar preserva o original e confirmar cria novo ID', async () => {
  run("closeSheet(true); openTransactionSheet({id:db.transactions.find(t=>t.note==='Padaria teste' && t.amount===4200).id})");
  const original=run("JSON.stringify(db.transactions.find(t=>t.note==='Padaria teste' && t.amount===4200))");
  const count=run('db.transactions.length');
  $('#tx-duplicate').click();
  assert($('#tx-note').value==='Padaria teste' && $('#tx-amount').value==='42,00' && $('#tx-date').value===run('todayISO()'),'prefill incorreto');
  assert(!$('#tx-del') && run('db.transactions.length')===count,'duplicação gravou ou editou registro original');
  $('.sheet .form-actions [data-close]').click(); run('closeSheet(true)');
  assert(run('db.transactions.length')===count,'cancelar duplicação gravou');
  run("openTransactionSheet({id:db.transactions.find(t=>t.note==='Padaria teste' && t.amount===4200).id})");
  $('#tx-duplicate').click(); $('#tx-note').value='Padaria duplicada teste'; $('#tx-save').click();
  assert(run('db.transactions.length')===count+1,'duplicação não criou novo registro');
  assert(run("JSON.stringify(db.transactions.find(t=>t.note==='Padaria teste' && t.amount===4200))")===original,'original alterado');
  assert(run("db.transactions.some(t=>t.note==='Padaria duplicada teste' && t.amount===4200 && t.id!==db.transactions.find(x=>x.note==='Padaria teste').id)"),'novo ID ausente');
  run('closeSheet(true)');
});

await check('projeção: abas 30/90 dias e renderização não alteram dados', async () => {
  run("switchTab('finance'); state.finTab='projecao'; state.projectionDays=30; renderFinance();");
  const before=run('JSON.stringify(db)');
  assert($('#fin-tab-projecao').getAttribute('aria-selected')==='true' && $('[data-projection-days="30"]').getAttribute('aria-pressed')==='true','estado inicial');
  $('[data-projection-days="90"]').click();
  assert($('[data-projection-days="90"]').getAttribute('aria-pressed')==='true' && run('state.projectionDays===90'),'seleção 90 dias');
  assert($('.projection-chart') && $('.projection-account-list') && run('JSON.stringify(db)')===before,'gráfico/contas ou mutação');
});

await check('agenda: grade bissexta, navegação mantém seleção no mês e lista do dia', async () => {
  run(`closeSheet(true); state.agMonth='2028-01'; state.agDay='2028-01-31';
    db.events.push({id:'calendar-event',date:'2028-02-29',title:'Evento bissexto',start:'10:00'});
    db.tasks.push({id:'calendar-task',due:'2028-02-29',title:'Tarefa bissexta'});
    switchTab('agenda');`);
  $('[data-ag-act="next"]').click();
  assert(run("state.agMonth==='2028-02' && state.agDay==='2028-02-29'"),'dia fora do mês');
  assert($$('.cal-grid [data-ag-day]').length===29 && $$('.cal-weekdays span').length===7,'grade incorreta');
  assert($$('.cal-grid .blank').length===2 && $('[data-ag-day="2028-02-29"]').getAttribute('aria-pressed')==='true','alinhamento e seleção');
  assert(/Evento bissexto/.test($('#view-agenda').textContent) && /Tarefa bissexta/.test($('#view-agenda').textContent),'lista do dia não corresponde à seleção');
  $('[data-ag-day="2028-02-10"]').click();
  assert(run("state.agDay==='2028-02-10'") && !/Evento bissexto/.test($('#view-agenda').textContent),'seleção direta');
  $('[data-ag-act="prev"]').click(); assert(run("state.agDay==='2028-01-10'"),'mês anterior');
  $('[data-ag-act="today"]').click(); assert(run("state.agDay===todayISO() && state.agMonth===currentMonth()") && $('.cal-day.today').getAttribute('aria-current')==='date','hoje');
});


await check('central de segurança: opção automática, backup e recuperação seletiva confirmada', async()=>{
  run("closeSheet(true); db=defaultDB('Central'); getAccount('acc-bank').name='Nome histórico';saveDB();openDriveSyncSheet();");
  assert($('#drive-security-panel') && /Gerenciar dispositivos/.test($('#drive-security-panel').textContent) && /Backups e recuperação/.test($('#drive-security-panel').textContent),'central ausente');
  const toggle=$('#drive-auto-enable');toggle.checked=true;toggle.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(run('driveAutoEnabled()') && /Aguardando autorização/.test($('#drive-security-panel').textContent),'automática não configurada ou pediu login');
  $('[data-drive-checkpoint]').click();
  const id=run("driveRecoveryList()[0].id");
  run("getAccount('acc-bank').name='Nome atual';db.transactions.push({id:'keep',type:'income',amount:100,accountId:'acc-bank',date:todayISO()});saveDB();driveRenderSecurity();");
  $('[data-drive-recovery="'+id+'"]').click();
  assert(/Recuperação seletiva/.test($('.sheet-head').textContent) && $('#drive-recovery-confirm').disabled,'prévia sem bloqueio');
  const checkbox=$('[data-drive-select]');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(!$('#drive-recovery-confirm').disabled,'seleção não habilitou confirmação');
  $('#drive-recovery-confirm').click();
  assert(run("getAccount('acc-bank').name==='Nome atual'") && $('[data-confirm]'),'restaurou antes de confirmação');
  $('[data-confirm]').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert(run("getAccount('acc-bank').name==='Nome histórico' && db.transactions.some(t=>t.id==='keep')"),'recuperação não seletiva');
  run('driveSetAutoEnabled(false);closeSheet(true)');
});

await check('P22: modo temporário visível antes de sincronizar e gestão agrupada não alteram base V4',async()=>{
  run("closeSheet(true);db=defaultDB();saveDB();openDriveSyncSheet()");
  const original=run("localStorage.getItem(STORAGE_KEY)");
  const toggle=$('#drive-temporary-mode');
  assert(toggle && !toggle.checked && (toggle.compareDocumentPosition($('#drive-sync-start'))&4),'modo não aparece antes do envio');
  toggle.checked=true;toggle.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(run('driveSessionState().temporary') && $('#drive-session-hint').textContent.includes('Confirme') && $('[data-drive-consolidate]').disabled,'modo temporário não aplicado');
  run("driveHistory({status:'success'},[{id:'p',name:'permanent',kind:'permanent',label:'Meu PC'},{id:'t',name:'temp',kind:'temporary'},{id:'a',name:'old',kind:'archived'}])");
  assert($$('.drive-device-group').length===3 && /Permanentes \(1\)/.test($('#drive-security-panel').textContent) && /Arquivados \(1\)/.test($('#drive-security-panel').textContent),'grupos incorretos');
  assert(!$('[data-drive-archive]'),'temporário permite arquivo');
  toggle.checked=false;toggle.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('[data-drive-archive]').length===2 && !$('[data-drive-archive="a"]'),'opções de consolidação incorretas');
  assert(run("localStorage.getItem(STORAGE_KEY)")===original,'preferência alterou base V4');
  run("closeSheet(true)");
});
await check('sugestão: confirmar apenas no formulário, editar ou ignorar antes de salvar',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions.push({id:'old',type:'expense',note:'Mercado Central',categoryId:'cat-food',accountId:'acc-bank',amount:10,date:todayISO()});saveDB();openTransactionSheet()");
  const before=run('JSON.stringify(db)');
  const note=$('#tx-note');note.value='Mercado Central';note.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert(!$('#tx-suggestion').hidden && /Alimentação/.test($('#tx-suggestion-label').textContent),'não mostrou sugestão');
  assert(run('JSON.stringify(db)')===before,'gravou ao sugerir');
  $('#tx-suggestion-use').click();
  assert($('#tx-acc').value==='acc-bank' && $('[data-cat-id="cat-food"]').classList.contains('active'),'não aplicou ao formulário');
  assert(run('JSON.stringify(db)')===before,'gravou ao aplicar');
  $('[data-type="transfer"]').click();assert($('#tx-suggestion').hidden,'sugestão de transferência');
  $('[data-type="expense"]').click();$('[data-cat-id="cat-home"]').click();
  $('#tx-amount').value='15,00';$('#tx-save').click();
  assert(run("db.transactions.length===2 && db.transactions[0].id==='old' && db.transactions[1].categoryId==='cat-home'"),'não preservou escolha manual ou histórico');
  run("closeSheet(true);openTransactionSheet({id:'old'})");
  assert(!$('#tx-suggestion'),'edição não deveria sugerir');
  run("closeSheet(true);db.transactions.push({id:'receipt',type:'income',note:'Salário mensal',categoryId:'cat-salary',accountId:'acc-bank',amount:10,date:todayISO()});openTransactionSheet({type:'income'})");
  assert($('#tx-exp').style.display==='none' && $('#tx-inc').style.display!=='none','tipo inicial receita não exibiu categorias certas');
  const incomeNote=$('#tx-note');incomeNote.value='Salário mensal';incomeNote.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert(!$('#tx-suggestion').hidden && /Salário/.test($('#tx-suggestion-label').textContent),'não sugeriu receita');
  run('closeSheet(true)');
});
await check('início: reordenar, ocultar, cancelar, reabrir e restaurar preservando a base',async()=>{
  run("closeSheet(true);localStorage.removeItem(HOME_LAYOUT_KEY);db=defaultDB();db.transactions.push({id:'persist',type:'expense',note:'Histórico',categoryId:'cat-food',accountId:'acc-bank',amount:10,date:todayISO()});saveDB();renderHome()");
  const before=run('JSON.stringify(db)');
  $('[data-home-customize]').click();
  $('[data-home-move="-1"][data-index="1"]').click();
  const visible=$('[data-home-visible="balance"]');visible.checked=false;visible.dispatchEvent(new window.Event('change',{bubbles:true}));
  $('#home-layout-save').click();
  assert(!$('[data-home-card="balance"]') && $('[data-home-sync]') && $('.backup-nudge'),'cartão oculto ou segurança ausente');
  assert(run('homeLayout()[0].id')==='insights','ordem não salva');
  run('closeSheet(true);renderHome()');
  assert(!$('[data-home-card="balance"]'),'preferências não persistiram');
  $('[data-home-customize]').click();$('#home-layout-reset').click();$('[data-close]').click();
  run('closeSheet(true);renderHome()');assert(!$('[data-home-card="balance"]'),'cancelar gravou');
  $('[data-home-customize]').click();$('#home-layout-reset').click();$('#home-layout-save').click();
  assert($('[data-home-card="balance"]') && run('JSON.stringify(db)')===before,'restauração alterou base');
  run('closeSheet(true);localStorage.removeItem(HOME_LAYOUT_KEY)');
});

await check('Ciclo 4: fechamento inválido não sobrescreve nenhum saldo e permite corrigir', async()=>{
  run("closeSheet(true);db=defaultDB();saveDB();switchTab('finance');state.finTab='fechamentos';renderFinance()");
  $$('[data-close-account]').forEach(i=>i.value='100,00');
  $('[data-close-save]').click();
  const before=run('JSON.stringify(db)');
  const invalid=$('[data-close-account="acc-cash"]');
  $('[data-close-account="acc-bank"]').value='123,00';invalid.value='abc';
  invalid.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert(invalid.getAttribute('aria-invalid')==='true' && /inválido/.test($('#close-diff-acc-cash').textContent),'validação visual');
  $('[data-close-save]').click();
  assert(run('JSON.stringify(db)')===before,'alterou saldos antes da validação completa');
  invalid.value='-20,50';$('[data-close-save]').click();
  assert(run("db.accountClosings.find(c=>c.accountId==='acc-cash').balance===-2050"),'saldo negativo legítimo');
});
await check('Ciclo 4: falha real de armazenamento simulada reverte criação e edição, permite retry', async()=>{
  run("closeSheet(true);db=defaultDB();saveDB();openTransactionSheet({type:'expense'})");
  const proto=window.Storage.prototype, original=proto.setItem;
  const stored=run("localStorage.getItem(STORAGE_KEY)"), before=run('JSON.stringify(db)');
  const fail=()=>{proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('storage unavailable');return original.call(this,k,v);};};
  try {
    fail();$('#tx-amount').value='42,10';$('#tx-save').click();
    assert(run('JSON.stringify(db)')===before && run("localStorage.getItem(STORAGE_KEY)")===stored && $('#tx-save'),'falha deixou dados ou fechou o formulário');
    proto.setItem=original;$('#tx-save').click();
    assert(run('db.transactions.length===1 && db.transactions[0].amount===4210'),'retry não criou lançamento');
    run("closeSheet(true);openTransactionSheet({id:db.transactions[0].id})");
    const editedBefore=run('JSON.stringify(db)');
    fail();$('#tx-amount').value='50,00';$('#tx-save').click();
    assert(run('JSON.stringify(db)')===editedBefore,'falha de edição não reverteu');
    proto.setItem=original;$('#tx-save').click();
    assert(run('db.transactions.length===1 && db.transactions[0].amount===5000'),'retry da edição falhou');
  } finally {proto.setItem=original;run('closeSheet(true)');}
});
await check('Ciclo 4: falha na gravação de fechamento preserva todos os saldos anteriores', async()=>{
  run("closeSheet(true);db=defaultDB();saveDB();switchTab('finance');state.finTab='fechamentos';renderFinance()");
  $$('[data-close-account]').forEach(i=>i.value='100,00');$('[data-close-save]').click();
  const before=run('JSON.stringify(db)'), proto=window.Storage.prototype, original=proto.setItem;
  try {
    proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('storage unavailable');return original.call(this,k,v);};
    $$('[data-close-account]').forEach(i=>i.value='500,00');$('[data-close-save]').click();
    assert(run('JSON.stringify(db)')===before && $('[data-close-account]').value==='500,00','falha alterou dados ou perdeu formulário');
  }finally{proto.setItem=original;}
  $('[data-close-save]').click();
  assert(run('db.accountClosings.every(x=>x.balance===50000)'),'retry falhou');
});
await check('Ciclo 4: edição de conta e orçamento rejeita valores inválidos; aviso de integridade e navegação acessível', async()=>{
  run("closeSheet(true);db=defaultDB();getCategory('cat-food').budget=10000;saveDB();openBudgetSheet('cat-food')");
  $('#bd-amount').value='abc';$('#bd-save').click();assert(run("getCategory('cat-food').budget===10000"),'orçamento apagado');
  run("closeSheet(true);openAccountSheet('acc-bank')");
  $('#acc-initial').value='1,2,3';$('#acc-save').click();assert(run("getAccount('acc-bank').initial===0") && $('#acc-save'),'saldo inválido aceito');
  run("closeSheet(true);db.transactions.push({id:'bad',type:'expense',accountId:'missing',categoryId:'cat-food',amount:100,date:todayISO()});switchTab('finance');state.finTab='resumo';renderFinance()");
  assert($('.finance-integrity') && $('.tab[data-tab="finance"]').getAttribute('aria-current')==='page','aviso ou navegação ausente');
  $('#fin-tab-resumo').dispatchEvent(new window.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  assert($('#fin-tab-fechamentos').getAttribute('aria-selected')==='true' && doc.activeElement.id==='fin-tab-fechamentos','navegação de teclado');
  run("switchTab('home')");assert($('.tab[data-tab="home"]').getAttribute('aria-current')==='page' && !$('.tab[data-tab="finance"]').hasAttribute('aria-current'),'estado de navegação incorreto');
});

await check('P11.1: confirmação visual, cancelamento e compra total no cartão correto', async()=>{
  run("closeSheet(true);db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:0});saveDB();switchTab('assistant');sendChat('comprei tenis por 100 reais em 3x no cartão Visa Teste')");
  assert($('#afr-origin').value==='visa' && $('#afr-mode').value==='total' && $('#afr-parts').value==='3','preenchimento');
  assert(/100,00/.test($('#afr-preview').textContent) && run('db.transactions.length===0'),'prévia alterou dados');
  $('.sheet [data-close]').click();run('closeSheet(true)');
  assert(run('db.transactions.length===0'),'cancelou mas gravou');
  run("sendChat('comprei tenis por 100 reais em 3x no cartão Visa Teste')");
  $('#afr-confirm').click();
  assert(run("db.transactions.length===3 && db.transactions.every(t=>t.accountId==='visa') && db.transactions.reduce((s,t)=>s+t.amount,0)===10000"),'compra não registrada corretamente');
});
await check('P11.1: baixa pelo Assessor requer origem, permite duas iguais com confirmação e desfazer', async()=>{
  run("closeSheet(true);db=defaultDB();db.accounts[0].initial=100000;db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:-50000});saveDB();switchTab('assistant');sendChat('paguei R$ 100 da fatura do cartão Visa Teste')");
  assert($('#afr-confirm').disabled && $('#afr-dest').value==='visa','origem não exigida');
  const origin=$('#afr-origin');origin.value='acc-bank';origin.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(!$('#afr-confirm').disabled && /Sem nova despesa/.test($('#afr-preview').textContent),'prévia pagamento');
  const btn=$('#afr-confirm');btn.click();btn.click();
  assert(run("db.transactions.length===1 && db.transactions[0].type==='transfer' && accountBalance(getAccount('visa'))===-40000"),'duplo toque');
  run("sendChat('paguei R$ 100 da fatura do cartão Visa Teste com Conta principal')");
  assert($('#afr-confirm').disabled && !$('#afr-similar-row').hidden,'baixa semelhante não exigiu confirmação');
  const box=$('#afr-similar');box.checked=true;box.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(!$('#afr-confirm').disabled,'segunda baixa legítima bloqueada');
  $('#afr-confirm').click();
  assert(run("db.transactions.length===2 && accountBalance(getAccount('visa'))===-30000"),'segunda baixa');
  const buttons=$$('#view-assistant .msg-undo');buttons[buttons.length-1].click();
  assert(run("db.transactions.length===1 && accountBalance(getAccount('visa'))===-40000"),'desfazer pagamento');
});
await check('P11.1: falha de armazenamento em pagamento permite tentar de novo sem confirmar falso',async()=>{
  run("closeSheet(true);db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:-50000});saveDB();switchTab('assistant');sendChat('paguei R$ 50 da fatura do cartão Visa Teste com Conta principal')");
  const before=run('JSON.stringify(db)'), proto=window.Storage.prototype, original=proto.setItem;
  try {
    proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('falha simulada');return original.call(this,k,v);};
    $('#afr-confirm').click();
    assert(run('JSON.stringify(db)')===before && /Não foi possível gravar/.test($('#afr-preview').textContent) && !$('#afr-confirm').disabled,'falha não reverteu ou bloqueou retry');
  }finally{proto.setItem=original;}
  $('#afr-confirm').click();
  assert(run("db.transactions.length===1 && db.transactions[0].type==='transfer'"),'retry não gravou');
});
await check('P11.1: ação manual Pagar cartão e parcelamento total pelo formulário',async()=>{
  run("closeSheet(true);db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:-100000});saveDB();openAddSheet()");
  $('[data-add="card-payment"]').click();
  const origin=$('#afr-origin'),dest=$('#afr-dest'),amount=$('#afr-amount');
  origin.value='acc-bank';dest.value='visa';amount.value='50,00';amount.dispatchEvent(new window.Event('input',{bubbles:true}));
  $('#afr-confirm').click();
  assert(run("db.transactions.length===1 && db.transactions[0].type==='transfer'"),'pagamento manual');
  run("closeSheet(true);openTransactionSheet({type:'expense'})");
  $('#tx-acc').value='visa';$('#tx-amount').value='100,00';$('#tx-inst').value='3';$('#tx-inst').dispatchEvent(new window.Event('change',{bubbles:true}));
  $('#tx-inst-mode').value='total';$('#tx-inst-mode').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(/100,00/.test($('#tx-inst-preview').textContent),'prévia total');
  $('#tx-save').click();
  assert(run("db.transactions.filter(t=>t.type==='expense').map(t=>t.amount).join(',')==='3334,3333,3333'"),'parcelamento total manual');
  run("closeSheet(true);openTransactionSheet({id:db.transactions.find(t=>t.type==='expense').id})");
  $('#tx-note').value='Atualizado';$('#tx-save').click();
  assert(run("db.transactions.filter(t=>t.type==='expense').map(t=>t.amount).join(',')==='3334,3333,3333'"),'edição de descrição perdeu distribuição de centavos');
});

await check('P11.1: nova transferência manual para crédito também abre revisão; aviso legado abre registro',async()=>{
  run("closeSheet(true);db=defaultDB();db.accounts.push({id:'visa',name:'Visa Teste',type:'credit',initial:-10000});db.transactions.push({id:'oldbill',type:'expense',accountId:'acc-bank',categoryId:'cat-bills',amount:1200,date:todayISO(),note:'Fatura do cartão Visa Teste'});saveDB();switchTab('finance');state.finTab='resumo';renderFinance()");
  assert($('.finance-integrity [data-fintab="revisao"]'),'atalho de revisão não visível');
  $('.finance-integrity [data-fintab="revisao"]').click();
  assert($('[data-fin-review-edit="oldbill"]'),'candidato antigo não visível');
  $('[data-fin-review-edit="oldbill"]').click();assert($('#tx-del'),'não abriu edição existente');
  run("closeSheet(true);openTransactionSheet({type:'transfer'})");$('#tx-acc').value='acc-bank';$('#tx-toacc').value='visa';$('#tx-amount').value='100,00';$('#tx-note').value='Baixa manual';$('#tx-save').click();
  assert($('#afr-confirm') && run('db.transactions.length===1'),'transferência de cartão foi gravada sem revisão');
  $('#afr-confirm').click();
  assert(run("db.transactions.length===2 && db.transactions[1].type==='transfer' && db.transactions[1].note==='Baixa manual'"),'nota ou baixa incorreta');
});
await check('Aurora P10.2: atalho Drive preserva a aba atual e não grava a base', async()=>{
  run("closeSheet(true);switchTab('agenda')");
  const before=run('JSON.stringify(db)');
  const btn=$('.mobile-drive-tab');
  assert(btn && btn.getAttribute('aria-label')==='Abrir sincronização do Google Drive','atalho acessível ausente');
  btn.click();
  assert($('#sheet-root .sheet h2').textContent==='Sincronizar no Google Drive','não abriu diálogo existente');
  assert(doc.body.dataset.tab==='agenda' && run('JSON.stringify(db)')===before,'mudou aba ou base');
  run('closeSheet(true)');
});
await check('Aurora P10.2: viewport de teclado e retorno ao normal sem bloquear zoom', async()=>{
  const vv=new window.EventTarget();
  Object.assign(vv,{height:450,offsetTop:18,scale:1});
  Object.defineProperty(window,'visualViewport',{value:vv,configurable:true});
  Object.defineProperty(window,'innerWidth',{value:390,configurable:true});
  Object.defineProperty(window,'innerHeight',{value:844,configurable:true});
  run("initAuroraMobile(document.getElementById('tabbar'));openTransactionSheet({type:'expense'})");
  const field=$('#tx-amount');field.focus();vv.dispatchEvent(new window.Event('resize'));
  assert(doc.documentElement.hasAttribute('data-mobile-keyboard'),'teclado não detectado');
  assert(doc.documentElement.style.getPropertyValue('--mobile-vv-height')==='450px','altura visual incorreta');
  Object.defineProperty(window,'innerWidth',{value:1024,configurable:true});
  vv.dispatchEvent(new window.Event('resize'));
  assert(doc.documentElement.hasAttribute('data-mobile-keyboard'),'teclado tablet não detectado');
  Object.defineProperty(window,'innerWidth',{value:390,configurable:true});
  vv.scale=1.25;vv.dispatchEvent(new window.Event('resize'));
  assert(!doc.documentElement.hasAttribute('data-mobile-keyboard'),'zoom confundido com teclado');
  vv.scale=1;vv.height=844;vv.dispatchEvent(new window.Event('resize'));
  assert(!doc.documentElement.hasAttribute('data-mobile-keyboard'),'estado teclado não restaurado');
  assert($$('.mobile-drive-tab').length===1,'atalho duplicado');
  run('closeSheet(true)');
});
await check('PWA: distingue ausência de registro, offline, download, espera e erro sem afirmar versão atualizada', async()=>{
  const nav=window.navigator,raw=run("JSON.stringify(db)");
  let registration=null,updates=0,serverVersion=run('APP_VERSION'),fetches=0,invalidResponse=false;
  const oldFetch=window.fetch;
  window.fetch=async(url,opts)=>{
    fetches++;
    assert(new URL(url).origin==='http://localhost'&&new URL(url).pathname==='/sw.js'&&new URL(url).searchParams.has('version-check'),'consulta não é do servidor atual');
    assert(opts.cache==='no-store'&&opts.redirect==='error','consulta cacheada ou redirecionada');
    return {ok:true,text:async()=>invalidResponse?'<!doctype html>':"const CACHE = 'vidaplus-"+serverVersion+"';"};
  };
  const reg={waiting:null,installing:null,update:async()=>{updates++;}};
  Object.defineProperty(nav,'serviceWorker',{configurable:true,value:{getRegistration:async()=>registration}});
  Object.defineProperty(nav,'onLine',{configurable:true,value:true});
  const verify=async(pattern)=>{await run('checkForUpdates(true)');assert(pattern.test($('#toast-root').textContent),$('#toast-root').textContent);};
  try{
    await verify(/ainda não verificável/);
    registration=reg;
    Object.defineProperty(nav,'onLine',{configurable:true,value:false});
    await verify(/Sem conexão/);assert(updates===0,'tentou atualizar offline');
    reg.waiting={};await verify(/Atualização pronta/);assert(updates===0,'não reconheceu worker em espera');
    reg.waiting=null;Object.defineProperty(nav,'onLine',{configurable:true,value:true});
    reg.installing={};await verify(/Baixando atualização/);
    reg.installing=null;await verify(/Em uso: .*Publicada: .*Nenhuma atualização disponível/);
    serverVersion='99.0.0';await verify(/Nova versão encontrada, mas ainda não está pronta/);
    serverVersion='1.8.5';await verify(/servidor está em versão anterior/);
    invalidResponse=true;await verify(/Não foi possível verificar a versão publicada/);
    assert(fetches===4,'consulta omitida ou repetida');
    reg.update=async()=>{throw Error('rede indisponível')};
    await verify(/Não foi possível verificar/);
    assert(run("JSON.stringify(db)")===raw,'alterou dados ao verificar');
  }finally{delete nav.serviceWorker;delete nav.onLine;if(oldFetch)window.fetch=oldFetch;else delete window.fetch;run('swReg=null');}
});
await check('Aurora P10.4: desktop shortcuts reuse dialogs, protect drafts and refresh sync timestamp',async()=>{
  run('closeSheet(true);switchTab("tasks");initAuroraDesktop();initAuroraDesktop()');
  assert($$('.aurora-desktop-header').length===1,'cabeçalho duplicado');
  const before=run('JSON.stringify(db)');
  const button=a=>$('[data-desktop-action='+a+']');
  for(const a of ['search','sync','add'])assert(button(a)?.type==='button','controle inacessível '+a);
  button('search').click();assert($('#global-search-input'),'busca global ausente');
  $('#global-search-input').value='rascunho';
  button('sync').click();assert($('#global-search-input')?.value==='rascunho','rascunho substituído');
  run('closeSheet(true)');button('sync').click();assert($('#drive-security-panel'),'central Drive ausente');
  run('closeSheet(true)');button('add').click();assert($('[data-add=expense]'),'ação rápida ausente');
  run('closeSheet(true)');
  const old=run('localStorage.getItem(DRIVE_LAST_SYNC_KEY)');
  try{run('driveSaveLastSync()');assert($('#desktop-sync-last').textContent===run('driveLastSyncLabel()'),'horário não atualizado');}
  finally{if(old===null)run('localStorage.removeItem(DRIVE_LAST_SYNC_KEY)');else run('localStorage.setItem(DRIVE_LAST_SYNC_KEY,'+JSON.stringify(old)+')');}
  assert(run('JSON.stringify(db)')===before && doc.body.dataset.tab==='tasks','dados ou tela alterados');
});
await check('Aurora: diálogo nomeado, foco contido e restaurado sem alterar dados', async () => {
  run('closeSheet(true)');
  const before=run('JSON.stringify(db)'), trigger=$('#fab');
  trigger.focus();
  run(`openSheet(sheetHead('Teste acessível')+'<input hidden><button disabled>Ignorar</button><input id="draft-focus"><button id="last-focus">Último</button>')`);
  const sheet=$('.sheet'), first=$('[data-close]',sheet), last=$('#last-focus');
  assert($('#app').hasAttribute('inert'),'fundo não isolado');
  assert(doc.activeElement===sheet && sheet.getAttribute('aria-labelledby')===$('h2',sheet).id,'nome/foco inicial');
  const tab=(shiftKey=false)=>doc.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true}));
  tab();assert(doc.activeElement===first,'primeiro controle');
  tab(true);assert(doc.activeElement===last,'ciclo reverso');
  tab();assert(doc.activeElement===first,'ciclo direto');
  $('#draft-focus').value='rascunho';$('#draft-focus').focus();
  assert($('#draft-focus').value==='rascunho' && run('JSON.stringify(db)')===before,'rascunho/dados');
  run('closeSheet(true)');assert(!$('#app').hasAttribute('inert') && doc.activeElement===trigger,'restauração do foco');
});
await check('Aurora: fechar e reabrir rapidamente não remove o novo modal', async () => {
  run(`openSheet(sheetHead('Anterior'));closeSheet();openSheet(sheetHead('Novo')+'<input id="new-draft">')`);
  $('#new-draft').value='preservado';
  await new Promise(r=>setTimeout(r,360));
  assert($('#new-draft')?.value==='preservado' && $('#sheet-root').classList.contains('open'),'novo modal removido');
  run('closeSheet(true)');
});
await check('1.9.5: atalhos de lançamento preservam data do mês e não gravam antes de salvar', async () => {
  run("closeSheet(true);db=defaultDB();saveDB();state.finTab='transacoes';state.finMonth='2025-03';switchTab('finance')");
  const before=run('JSON.stringify(db)');
  for(const type of ['expense','income','transfer']){
    $(['.txn-quick-actions [data-type="',type,'"]'].join('')).click();
    assert($('.sheet [data-type="'+type+'"]').classList.contains('active'),'tipo incorreto');
    assert($('#tx-date').value==='2025-03-01','data do mês incorreta');
    assert(run('JSON.stringify(db)')===before,'gravou sem confirmar');
    run('closeSheet(true)');
  }
});
await check('1.9.5: filtros combinados e transferências de entrada/saída; limpar sem alterar histórico', async () => {
  run(`closeSheet(true);db=defaultDB();db.transactions=[
    {id:'a',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date:'2025-03-01',note:'Mercado São João'},
    {id:'b',type:'expense',accountId:'acc-cash',categoryId:'cat-food',amount:200,date:'2025-03-01',note:'Mercado São João'},
    {id:'c',type:'transfer',accountId:'acc-cash',toAccountId:'acc-bank',amount:500,date:'2025-03-02',note:'Transferência'},
    {id:'d',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:700,date:'2025-03-03',note:'Salário'}
  ];saveDB();state.finMonth='2025-03';state.finTab='transacoes';state.txnFilter='all';state.txnSearch='';state.txnAccount='';switchTab('finance')`);
  const before=run('JSON.stringify(db)'), account=$('#txn-account');
  account.value='acc-bank';account.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('#txn-list .txn-row').length===3 && $('[data-tx-id="c"]'),'transferência de entrada excluída');
  $('[data-txn-filter="expense"]').click();
  const input=$('#txn-search');input.value='joao mercado';input.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert($$('#txn-list .txn-row').length===1 && $('[data-tx-id="a"]'),'filtros combinados');
  input.value='inexistente';input.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert(/corresponde aos filtros/.test($('#txn-list').textContent),'estado vazio incorreto');
  $('#txn-list [data-txn-clear]').click();assert($$('#txn-list .txn-row').length===4 && !$('#txn-account').value && !$('#txn-search').value,'limpar filtros');
  assert(run('JSON.stringify(db)')===before,'dados alterados');
});
await check('1.9.5: lista progressiva preserva totais e acesso a registros antigos', async () => {
  run(`db.transactions=Array.from({length:125},(_,i)=>({id:'batch-'+i,type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date:'2025-03-01',createdAt:i,note:'Teste '+i}));saveDB();state.txnVisibleLimit=60;renderFinBody()`);
  const before=run('JSON.stringify(db)');assert($$('#txn-list .txn-row').length===60,'limite inicial');
  const summary=$('.txn-summary').textContent;assert(/125 lançamentos/.test(summary),'total truncado');
  assert(run('transactionsCSV()').split('\r\n').length===126,'CSV truncado');
  $('[data-txn-more]').click();assert($$('#txn-list .txn-row').length===120 && $('.txn-summary').textContent===summary,'mostrar mais');
  $('[data-txn-more]').click();assert($$('#txn-list .txn-row').length===125 && $('[data-tx-id="batch-0"]') && !$('[data-txn-more]'),'histórico incompleto');
  assert(run('JSON.stringify(db)')===before,'histórico alterado');
});
await check('1.9.5: busca global por área e palavras fora de ordem', async () => {
  run(`closeSheet(true);db=defaultDB();db.transactions=[{id:'search-tx',type:'expense',note:'Revisão São João',categoryId:'cat-food',accountId:'acc-bank',amount:100,date:'2025-03-01'}];db.tasks=[{id:'search-task',title:'Revisão São João',due:'2025-03-01',done:false}];saveDB();openGlobalSearch()`);
  const before=run('JSON.stringify(db)'), input=$('#global-search-input');
  input.value='joao revisao';input.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert($$('[data-search-id]').length===2,'busca multiterma');
  $('[data-search-scope="task"]').click();assert($$('[data-search-id]').length===1 && $('[data-search-id="search-task"]'),'escopo tarefas');
  $('[data-search-scope="transaction"]').click();assert($$('[data-search-id]').length===1 && $('[data-search-id="search-tx"]'),'escopo finanças');
  run('closeSheet(true)');assert(run('JSON.stringify(db)')===before,'busca alterou dados');
});
await check('P27: navegação compacta mantém as nove seções e acessibilidade sem alterar dados', async()=>{
  run("closeSheet(true);db=defaultDB('QA');saveDB();state.finTab='resumo';switchTab('finance')");
  const before=run('JSON.stringify(db)'), stored=run("localStorage.getItem(STORAGE_KEY)");
  assert($$('#fin-seg [role="tab"]').map(b=>b.dataset.fintab).join(',')==='resumo,transacoes,recorrencias,fechamentos','acessos principais incorretos');
  const more=$('[data-fin-more]');more.focus();more.click();
  assert($('.sheet[role="dialog"]')&&$$('[data-fin-section]').map(b=>b.dataset.finSection).join(',')==='contas,orcamentos,metas,projecao,inteligencia,revisao,settings','menu perdeu alguma seção');
  $('.sheet [data-close]').click();run('closeSheet(true)');assert(doc.activeElement===more,'cancelar não retornou foco');
  for(const id of ['orcamentos','metas','projecao','inteligencia','revisao']){
    $('[data-fin-more]').click();$('[data-fin-section="'+id+'"]').click();
    const tab=$('#fin-tab-'+id);
    assert(tab?.getAttribute('aria-selected')==='true'&&$('#fin-body').getAttribute('aria-labelledby')===tab.id&&doc.activeElement===tab,'seção inacessível: '+id);
    assert($$('#fin-seg [role="tab"]').length===5,'menu secundário sobrecarregou navegação');
    $('[data-fin-more]').click();assert($('[data-fin-section="'+id+'"]').getAttribute('aria-current')==='page','seção atual não indicada');
    run('closeSheet(true)');
  }
  $('[data-fin-more]').click();$('[data-fin-section="settings"]').click();
  assert($('.sheet[role="dialog"]')&&!$('[data-fin-section="settings"]'),'ajustes não abriram');
  run('closeSheet(true)');
  for(const id of ['resumo','transacoes','recorrencias','fechamentos']){
    $('#fin-tab-'+id).click();assert($('#fin-tab-'+id).getAttribute('aria-selected')==='true'&&$$('#fin-seg [role="tab"]').length===4,'acesso direto falhou: '+id);
  }
  assert(run('JSON.stringify(db)')===before&&run("localStorage.getItem(STORAGE_KEY)")===stored,'navegação alterou dados');
});

await check('P13: painel Inteligência, filtros e navegação preservam bytes locais', async () => {
  run(`closeSheet(true);db=defaultDB('QA');db.accounts.push({id:'credit-qa',name:'Cartão QA',type:'credit',initial:0});
    db.accounts[0].initial=100000;db.transactions=[
      {id:'intel-food',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:12000,date:'2025-03-02',note:'Mercado'},
      {id:'intel-card',type:'expense',accountId:'credit-qa',categoryId:'cat-shop',amount:10000,date:'2025-03-03',note:'Compra'},
      {id:'intel-pay',type:'transfer',accountId:'acc-bank',toAccountId:'credit-qa',amount:2000,date:'2025-03-04',note:'Pagamento'},
      {id:'intel-salary',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:50000,date:'2025-03-05',note:'Salário'}];saveDB();
    Object.assign(financialInsightView,{month:'2025-03',account:'',category:'',alert:'all',limit:50});state.finTab='resumo';switchTab('finance')`);
  const before=run('JSON.stringify(db)'),stored=run("localStorage.getItem(STORAGE_KEY)");
  $('[data-fin-more]').click();$('[data-fin-section="inteligencia"]').click();
  assert($('#fin-tab-inteligencia').getAttribute('aria-selected')==='true','aba não ativada');
  assert($$('.intel-detail-row').length===4 && $('.intel-net').textContent.includes('1.280,00'),'valor ou registros incorretos');
  const select=$('#intel-account');select.value='credit-qa';select.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('.intel-detail-row').length===2 && $('[data-tx-id="intel-pay"]'),'transferência de destino não localizada');
  $('#intel-category').value='cat-shop';$('#intel-category').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('.intel-detail-row').length===1 && $('[data-tx-id="intel-card"]'),'categoria não filtrada');
  $('[data-intel-reset]').click();assert(!$('#intel-account').value&&!$('#intel-category').value,'filtros não limpos');
  assert(run('JSON.stringify(db)')===before&&run("localStorage.getItem(STORAGE_KEY)")===stored,'dados alterados por leitura');
});
await check('P13: comparação de categoria abre detalhe existente e CSV não trunca',async()=>{
  run(`db=defaultDB();db.transactions=Array.from({length:125},(_,i)=>({id:'intel-batch-'+i,type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:101,date:'2025-03-01',note:'Teste '+i,createdAt:i}));
   db.transactions.push({id:'intel-other',type:'expense',accountId:'acc-bank',categoryId:'cat-shop',amount:100,date:'2025-03-01',note:'Outra'});saveDB();
   Object.assign(financialInsightView,{month:'2025-03',account:'',category:'',alert:'all',limit:50});state.finTab='inteligencia';switchTab('finance')`);
  const before=run('JSON.stringify(db)');
  $('.intel-category [data-intel-category="cat-food"]').click();
  assert($('#intel-category').value==='cat-food'&&$$('.intel-detail-row').length===50,'detalhe inicial');
  assert($('#intel-detail-count').textContent.includes('50 de 125'),'total sem paginação');
  assert(run('insightCSV(financialInsightReport(financialInsightView))').split('\r\n').length===126,'CSV truncado');
  const previousDownloads=downloads.length;$('[data-intel-export]').click();
  assert(downloads.length===previousDownloads+1&&downloads.at(-1).name==='vidaplus-inteligencia-2025-03.csv','download não executado');
  $('[data-intel-more]').click();assert($$('.intel-detail-row').length===100,'primeira expansão');
  $('[data-intel-more]').click();assert($$('.intel-detail-row').length===125&&!$('[data-intel-more]'),'segunda expansão');
  $('.intel-detail-row').click();assert($('#sheet-root .sheet'),'registro não abre formulário');run('closeSheet(true)');
  assert(run('JSON.stringify(db)')===before,'detalhamento alterou dados');
});
await check('P13: alertas, padrões e filtro de exibição no mês atual',async()=>{
  run(`db=defaultDB();const intelDate=todayISO(),intelMk=currentMonth();const intelPrior=monthAdd(intelMk,-1);
    getCategory('cat-food').budget=10000;
    db.transactions=[
      {id:'now-exp',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:9000,date:intelMk+'-01',note:'Mercado'},
      {id:'rec-a',type:'expense',accountId:'acc-bank',categoryId:'cat-bills',amount:3500,date:monthAdd(intelMk,-3)+'-01',note:'Internet QA'},
      {id:'rec-b',type:'expense',accountId:'acc-bank',categoryId:'cat-bills',amount:3500,date:monthAdd(intelMk,-2)+'-01',note:'Internet QA'},
      {id:'rec-c',type:'expense',accountId:'acc-bank',categoryId:'cat-bills',amount:3500,date:intelPrior+'-01',note:'Internet QA'}];saveDB();
    Object.assign(financialInsightView,{month:intelMk,account:'',category:'',alert:'all',limit:50});state.finTab='inteligencia';switchTab('finance')`);
  const before=run('JSON.stringify(db)');
  assert($('.intel-recurring').textContent.includes('Internet QA')&&$('.intel-recurring details'),'padrão não visualizado');
  assert($('.intel-alert-list').textContent.includes('Orçamento próximo do limite'),'alerta de orçamento ausente');
  $('#intel-alert').value='cash';$('#intel-alert').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(!$('.intel-alerts').textContent.includes('Orçamento próximo do limite'),'filtro de alerta não aplicado');
  assert(run('JSON.stringify(db)')===before,'alerta alterou histórico');
});
await check('P13: Assessor apresenta consulta baseada no painel; atalho de Início é funcional',async()=>{
  run("state.finTab='resumo';switchTab('home')");
  const shortcut=$('[data-home-go="intelligence"]');assert(shortcut,'atalho ausente');shortcut.click();
  assert($('#fin-tab-inteligencia').getAttribute('aria-selected')==='true','atalho não abriu inteligência');
  const before=run('JSON.stringify(db)');
  const answer=run("assistantReply('qual meu patrimônio?').text");assert(answer.includes('Saldo líquido registrado')&&answer.includes('somente registros locais'),'resposta sem fonte');
  assert(run('JSON.stringify(db)')===before,'consulta alterou base');
});
await check('P14: revisão filtra problemas, sinaliza suspeitas e bloqueia IDs ambíguos sem gravar',async()=>{
  run(`db=defaultDB();db.transactions=[
    {id:'dup',type:'expense',amount:100,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Duplicado A'},
    {id:'dup',type:'expense',amount:200,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Duplicado B'},
    {id:'suspect',type:'expense',amount:5000,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Fatura cartão <img src=x>'}];
    saveDB();state.finTab='inteligencia';switchTab('finance')`);
  const before=run('JSON.stringify(db)');
  $('.intel-warning + [data-fintab="revisao"]').click();
  assert($('#fin-tab-revisao').getAttribute('aria-selected')==='true','atalho não navegou');
  assert($$('.list-row [data-fin-review-edit]').length===1&&$('[data-fin-review-edit="suspect"]'),'ID ambíguo editável');
  $('[data-fin-review-filter="duplicateId"]').click();
  assert($('#fin-body').textContent.includes('Duplicado A')&&$('#fin-body').textContent.includes('Duplicado B')&&!$('[data-fin-review-edit]'),'filtro de duplicidade incorreto');
  $('[data-fin-review-filter="legacy"]').click();
  assert($('[data-fin-review-edit="suspect"]')&&!$('#fin-body img'),'suspeita ou escape incorreto');
  $('[data-fin-review-edit="suspect"]').click();assert($('#sheet-root .sheet'),'edição manual ausente');run('closeSheet(true)');
  assert(run('JSON.stringify(db)')===before,'revisão alterou base');
});
await check('P17: atalho de busca e navegação por teclado preservam modal, digitação e dados',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions=[{id:'key-a',type:'expense',amount:100,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Busca teclado A'},{id:'key-b',type:'expense',amount:200,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Busca teclado B'}];saveDB();switchTab('tasks')");
  const before=run('JSON.stringify(db)'), key=(el,k,mods={})=>el.dispatchEvent(new window.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...mods}));
  const field=$('#quick-task-input');field.focus();key(field,'k',{ctrlKey:true});assert(!$('#global-search-input'),'atalho interceptou digitação');
  $('#quick-task-input').blur();
  key(doc.body,'k',{ctrlKey:true});const input=$('#global-search-input');assert(input,'atalho não abriu busca');
  input.value='Busca teclado';input.dispatchEvent(new window.Event('input',{bubbles:true}));
  key(input,'ArrowDown');const first=$('[data-search-kind]');assert(doc.activeElement===first,'seta não focou primeiro resultado');
  key(first,'ArrowDown');assert(doc.activeElement===$$('[data-search-kind]')[1],'seta não avançou');
  key(doc.activeElement,'ArrowUp');key(doc.activeElement,'ArrowUp');assert(doc.activeElement===input,'seta não retornou ao campo');
  key(input,'k',{metaKey:true});assert($('#global-search-input')===input&&input.value==='Busca teclado','rascunho de busca substituído');
  key(input,'Escape');assert($('#sheet-root .sheet')?.hasAttribute('inert') || !$('#sheet-root .sheet'),'Escape não fechou');
  run('closeSheet(true)');assert(run('JSON.stringify(db)')===before,'atalhos alteraram dados');
});
await check('P17: busca pagina integralmente e bloqueia identificadores repetidos',async()=>{
  run(`closeSheet(true);db=defaultDB();db.transactions=Array.from({length:105},(_,i)=>({id:'p'+i,type:'expense',amount:100,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Lote revisão '+i}));db.transactions.push({id:'dupx',type:'expense',amount:200,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Lote revisão repetido'}, {id:'dupx',type:'expense',amount:200,date:todayISO(),accountId:'acc-bank',categoryId:'cat-food',note:'Outra descrição'});saveDB();openGlobalSearch()`);
  const before=run('JSON.stringify(db)'), input=$('#global-search-input');
  input.value='Lote revisão';input.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert($$('[data-search-kind]').length===50&&$('[data-search-more]'),'limite inicial incorreto');
  $('[data-search-more]').click();assert($$('[data-search-kind]').length===100,'segunda página incorreta');
  $('[data-search-more]').click();assert($$('[data-search-kind]').length===106&&!$('[data-search-more]'),'resultados omitidos');
  assert($('[data-search-id="dupx"]').disabled,'ID ambíguo editável');
  run("openGlobalSearchResult('transaction','dupx')");assert($('#global-search-input')===input,'abriu registro ambíguo');
  input.value='Lote revisão 1';input.dispatchEvent(new window.Event('input',{bubbles:true}));assert(!$('.global-search-result[data-search-id="p99"]'),'busca não reiniciou filtro');
  run('closeSheet(true)');assert(run('JSON.stringify(db)')===before,'busca alterou histórico');
});
await check('P18: datas aplicadas explicitamente e CSV filtrado sem alterar base',async()=>{
  run(`closeSheet(true);db=defaultDB();db.transactions=[
    {id:'old',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date:'2025-02-28',note:'Mercado'},
    {id:'next',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:400,date:'2025-03-02',note:'Receita'},
    {id:'outside',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:300,date:'2025-03-04',note:'Fora'}];saveDB();
    Object.assign(state,{finTab:'transacoes',finMonth:'2025-03',txnAccount:'',txnSearch:'',txnFilter:'all',txnCategory:'',txnFrom:'',txnTo:'',txnVisibleLimit:60});switchTab('finance')`);
  const before=run('JSON.stringify(db)');
  $('#txn-from').value='2025-03-05';$('#txn-to').value='2025-03-01';$('[data-txn-period-apply]').click();
  assert($('#txn-period-error').textContent.includes('período válido')&&$$('#txn-list .txn-row').length===2,'intervalo inválido aplicado');
  $('#txn-from').value='2025-02-28';$('#txn-to').value='2025-03-02';$('[data-txn-period-apply]').click();
  assert($('[data-tx-id="old"]')&&$('[data-tx-id="next"]')&&!$('[data-tx-id="outside"]'),'intervalo não aplicado');
  $('#txn-category').value='cat-food';$('#txn-category').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('#txn-list .txn-row').length===1&&$('[data-tx-id="old"]'),'categoria não filtrou');
  const n=downloads.length;$('[data-txn-export-filtered]').click();
  assert(downloads.length===n+1&&downloads.at(-1).name.startsWith('vidaplus-extrato-filtrado-'),'CSV filtrado não baixado');
  assert(run('transactionsFilteredCSV().split("\\r\\n").length')===2,'CSV divergente da lista');
  $('[data-txn-clear]').click();assert(!run('txnCustomPeriod()')&&$$('#txn-list .txn-row').length===2,'limpeza não voltou ao mês');
  assert(run('JSON.stringify(db)')===before,'consulta alterou base');
});

await check('P20: resumo distingue gráficos preenchidos de estados vazios sem modificar registros',async()=>{
  const before=run('JSON.stringify(db)'), month=run('state.finMonth');
  const template=doc.createElement('template');
  try {
    run("state.finMonth='2025-03'");
    template.innerHTML=run('finResumoHTML()');
    const body=template.content;
    assert(Array.from(body.querySelectorAll('[data-summary-panel]'),x=>x.dataset.summaryPanel).join(',')==='categories,history,rules,recent','ordem original alterada');
    assert(body.querySelector('[data-summary-panel="categories"] .donut-svg'),'categorias ausentes');
    assert(body.querySelectorAll('.summary-paired').length===2,'marca explícita de pareamento ausente');
    assert(body.querySelectorAll('[data-summary-panel="history"]  .bars-svg .chart-month-label').length===6,'meses omitidos');
    assert(body.querySelectorAll('[data-summary-panel="history"] .chart-zero-label').length===4,'meses sem movimento não identificados');
    assert(body.querySelector('[data-summary-panel="rules"] [data-fin-act="rules"]'),'controle de recorrências ausente');
    assert(body.querySelector('[data-summary-panel="recent"] [data-tx-id="next"]'),'lançamento recente ausente');
    run("state.finMonth='2024-01'");
    template.innerHTML=run('finResumoHTML()');
    assert(template.content.querySelector('[data-summary-panel="categories"] .empty'),'estado vazio ausente');
    assert(!template.content.querySelector('.summary-paired'),'estado vazio pareado indevidamente');
    assert(!template.content.querySelector('[data-summary-panel="history"] .bars-svg, [data-summary-panel="history"] .chart-legend'),'gráfico sem dados');
    assert(template.content.querySelector('[data-summary-panel="recent"] [data-fin-act="new-tx"]'),'ação para lançar ausente');
    assert(run('JSON.stringify(db)')===before,'renderização alterou dados');
  } finally {run('state.finMonth='+JSON.stringify(month));}
});
await check('P21: fechamento mensal sinaliza despesas corretamente, data localizada e projeção com escala',async()=>{
  run(`db=defaultDB();db.transactions=[
    {id:'old-exp',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date:'2025-02-01'},
    {id:'new-exp',type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:300,date:'2025-03-01'}];
    state.finMonth='2025-03';state.finTab='fechamentos';switchTab('finance')`);
  const before=run('JSON.stringify(db)');
  assert($$('.comparison-row')[1].querySelector('strong').classList.contains('neg'),'aumento de despesa deve ser negativo');
  assert($$('.comparison-row')[0].querySelector('strong').classList.contains('neutral'),'variação zero não é positiva');
  assert($('.comparison-balance > strong').textContent.includes('31/03/2025'),'data exibida em ISO');
  assert(run("displayDateBR('2025-03-02')")==='02/03/2025','data visual incorreta');
  run("state.finTab='projecao';renderFinBody()");
  assert($$('.projection-scale span').length===3,'escala de saldo ausente');
  assert($('.projection-chart').getAttribute('aria-label').includes('escala'),'escala inacessível');
  assert(run('JSON.stringify(db)')===before,'renderização modificou dados');
});
await check('P27: frequência local, filtros conservam rascunho e histórico por mês/conta',async()=>{
  run("closeSheet(true);localStorage.removeItem(closingPreferenceKey);db=defaultDB();db.accountClosings=[];saveDB();state.finTab='fechamentos';state.finCloseDate='2025-02-28';switchTab('finance');renderFinance()");
  const initial=run('JSON.stringify(db)');
  assert(run("closingDue('2025-02-28',closingPreference({frequency:'monthly',monthday:31}))"),'fim de fevereiro');
  assert(run("!closingDue('2025-02-27',closingPreference({frequency:'monthly',monthday:31}))"),'dia mensal incorreto');
  assert(run("closingDue('2024-02-29',closingPreference({frequency:'monthly',monthday:31}))"),'ano bissexto');
  assert(run("closingDue('2025-02-24',closingPreference({frequency:'weekly',weekday:1}))"),'segunda-feira');
  assert(run("!closingDue('2025-02-25',closingPreference({frequency:'weekly',weekday:1}))"),'terça-feira');
  assert(run("!closingDue('2025-02-28',closingPreference({frequency:'manual'}))"),'manual gerou obrigação');
  const bank=$('[data-close-account="acc-bank"]');bank.value='12,34';
  $('[data-close-preferences]').click();
  const pref=$('[data-close-pref="acc-bank"] [data-pref-frequency]');pref.value='manual';pref.dispatchEvent(new window.Event('change',{bubbles:true}));
  $('#close-pref-save').click();
  assert(run('JSON.stringify(db)')===initial,'preferências modificaram dados');
  assert(bank.value==='12,34','preferência descartou formulário');
  assert(run("readClosingPreferences().get('acc-bank').frequency")==='manual','preferência não persistida');
  const select=$('#close-filter');
  const filter=v=>{select.value=v;select.dispatchEvent(new window.Event('change',{bubbles:true}));};
  filter('pending');assert(bank.closest('[data-close-status]').hidden,'manual aparece como pendente');
  filter('unscheduled');assert(!bank.closest('[data-close-status]').hidden,'manual não aparece fora da programação');
  filter('all');assert(bank.value==='12,34','filtro perdeu rascunho');
  $('[data-close-save]').click();
  assert(run("db.accountClosings.length===1 && db.accountClosings[0].balance===1234"),'registro seletivo incorreto');
  const stored=run('JSON.stringify(db)');
  $('[data-close-history]').click();
  assert($('#close-history-rows').textContent.includes('28/02/2025'),'histórico não mostra data');
  const account=$('#close-history-account');account.value='acc-cash';account.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($('#close-history-rows').textContent.includes('Nenhuma conferência'),'filtro por conta incorreto');
  assert(run('JSON.stringify(db)')===stored,'histórico modificou dados');
  run("closeSheet(true);localStorage.removeItem(closingPreferenceKey)");
});
await check('P24: edição em lote revisável, escopo protegido e falha atômica',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions=[{id:'bulk-a',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:'2025-03-02',amount:100,note:'Mercado'},{id:'bulk-b',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:'2025-03-03',amount:200,note:'Mercado 2'},{id:'bulk-linked',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:'2025-03-03',amount:300,note:'Mercado fixo',ruleId:'bill'}];saveDB();state.finTab='transacoes';state.finMonth='2025-03';state.txnFilter='all';state.txnSearch='Mercado';state.txnAccount='';state.txnCategory='';resetTxnPeriod();switchTab('finance');renderFinance()");
  const before=run('JSON.stringify(db)');
  $('[data-txn-bulk]').click();
  assert($$('[data-bulk-index]').length===2,'lançamento protegido incluído');
  assert($('#bulk-confirm').disabled,'confirmação sem prévia');
  $('#bulk-select-all').click();
  $('#bulk-account').value='acc-cash';$('#bulk-category').value='cat-transport';$('#bulk-date').value='2025-03-04';
  $('#bulk-review').click();
  assert(!$('#bulk-confirm').disabled && $('#bulk-preview').textContent.includes('Dinheiro'),'prévia ausente');
  assert(run('JSON.stringify(db)')===before,'prévia alterou dados');
  $('#bulk-date').value='2025-03-05';$('#bulk-date').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($('#bulk-confirm').disabled,'prévia obsoleta ainda confirmável');
  $('#bulk-review').click();
  const proto=window.Storage.prototype, original=proto.setItem;
  try {
    proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('storage unavailable');return original.call(this,k,v);};
    $('#bulk-confirm').click();
    assert(run('JSON.stringify(db)')===before && $('#bulk-confirm'),'falha deixou edição parcial');
  } finally {proto.setItem=original;}
  $('#bulk-confirm').click();
  assert(run("db.transactions.filter(t=>t.id==='bulk-a'||t.id==='bulk-b').every(t=>t.accountId==='acc-cash'&&t.categoryId==='cat-transport'&&t.date==='2025-03-05')"),'lote não editado');
  assert(run("db.transactions.find(t=>t.id==='bulk-linked').accountId==='acc-bank' && db.transactions.find(t=>t.id==='bulk-a').amount===100 && db.transactions.length===3"),'registro protegido, valor ou contagem mudou');
  run("closeSheet(true);state.txnSearch=''");
});
await check('P23: saldo diário opcional, persistência local e cálculos preservados',async()=>{
  run("closeSheet(true);localStorage.removeItem(txnDailyBalanceKey);txnDailyBalanceMemory=null;db=defaultDB();db.transactions=[{id:'daily-opt',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:'2025-03-02',amount:100,note:'Teste'}];saveDB();state.finTab='transacoes';state.finMonth='2025-03';state.txnFilter='all';state.txnSearch='';state.txnAccount='';state.txnCategory='';resetTxnPeriod();switchTab('finance');renderFinance()");
  const before=run('JSON.stringify(db)'),end=$('[data-txn-balance-end]').textContent;
  assert($('[data-txn-day-balance="2025-03-02"]'),'padrão deveria preservar saldo diário visível');
  const initialDaily=$('[data-txn-day-balance="2025-03-02"]').textContent;
  $('[data-txn-daily-balance-toggle]').click();
  assert(!$('.txn-ledger-day')&&$('[data-txn-daily-balance-toggle]').getAttribute('aria-pressed')==='false','saldo diário não ocultado');
  assert($('[data-txn-balance-end]').textContent===end && $('.txn-running-balance'),'outros saldos foram alterados');
  assert(run("localStorage.getItem(txnDailyBalanceKey)")==='false','preferência não persistida');
  run('renderFinance()');
  assert(!$('.txn-ledger-day'),'preferência não preservada na reabertura');
  $('[data-txn-daily-balance-toggle]').click();
  assert($('[data-txn-day-balance="2025-03-02"]').textContent===initialDaily,'saldo restaurado incorreto');
  assert(run('JSON.stringify(db)')===before,'preferência visual alterou registros');
  run("localStorage.removeItem(txnDailyBalanceKey)");
});
await check('P24.6/P25/P26: sugestões explícitas e inteligência financeira sem alterações automáticas',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions=['2025-01-01','2025-02-01','2025-03-01'].map((date,i)=>({id:'history-'+i,type:'expense',accountId:'acc-bank',categoryId:'cat-food',amount:100,date,note:'Mercado QA'}));db.transactions.push({id:'reclass-target',type:'expense',accountId:'acc-bank',categoryId:'cat-shop',amount:200,date:'2025-03-02',note:'Mercado QA'});saveDB();Object.assign(financialInsightView,{month:'2025-03',account:'',category:'',alert:'all',limit:50});state.finTab='inteligencia';switchTab('finance');renderFinance()");
  const before=run('JSON.stringify(db)');
  assert($$('.intel-patterns').length===2,'análises de gastos ausentes');
  $('[data-intel-reclass]').click();
  assert($$('[data-reclass-index]').length===1&&$('#reclass-confirm').disabled,'seleção explícita ausente');
  assert(run('JSON.stringify(db)')===before,'sugestão alterou registro');
  const checkbox=$('[data-reclass-index]');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(!$('#reclass-confirm').disabled,'não permite confirmar selecionada');
  const proto=window.Storage.prototype,original=proto.setItem;
  try{proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('storage unavailable');return original.call(this,k,v);};$('#reclass-confirm').click();
    assert(run('JSON.stringify(db)')===before&&$('#reclass-confirm'),'falha deixou mudança parcial');
  }finally{proto.setItem=original;}
  $('#reclass-confirm').click();
  assert(run("db.transactions.find(t=>t.id==='reclass-target').categoryId==='cat-food' && db.transactions.find(t=>t.id==='reclass-target').amount===200 && db.transactions.length===4"),'reclassificação incorreta');
  run("closeSheet(true)");
});
await check('P25.2/P26.2: painel de parcelas e comparação de períodos não alteram registros',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions=[{id:'p1',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:addDays(todayISO(),2),amount:100,note:'Parcela QA',installment:{group:'test',index:1,total:2}},{id:'p2',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:addDays(todayISO(),32),amount:200,note:'Parcela QA',installment:{group:'test',index:2,total:2}}];saveDB();state.finTab='projecao';switchTab('finance');renderFinance()");
  const before=run('JSON.stringify(db)');
  $('[data-projection-installments]').click();
  assert($$('[data-installment-open]').length===2&&$('#installment-summary').textContent.includes('Comprometimento mensal'),'parcelas não exibidas');
  $('#installment-account').value='acc-cash';$('#installment-account').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert($$('[data-installment-open]').length===0,'filtro de conta não aplicado');
  assert(run('JSON.stringify(db)')===before,'relatório alterou registros');
  run("closeSheet(true);state.finTab='inteligencia';Object.assign(financialInsightView,{month:'2025-03',account:'',category:'',alert:'all',limit:50});renderFinance()");
  $('[data-intel-compare]').click();
  assert($('#intel-compare-result').textContent.includes('31 dia(s)'),'comparação equivalente não exibida');
  $('#intel-compare-prior').value='2025-03-01';$('#intel-compare-apply').click();
  assert($('#intel-compare-result').textContent.includes('terminar antes'),'sobreposição aceita');
  assert(run('JSON.stringify(db)')===before,'comparativo alterou registros');run("closeSheet(true)");
});
await check('P25.1: devolução explícita vinculada, limite, edição protegida e falha de armazenamento',async()=>{
  run("closeSheet(true);db=defaultDB();db.transactions=[{id:'refund-source',type:'expense',accountId:'acc-bank',categoryId:'cat-food',date:todayISO(),amount:1000,note:'Compra QA'}];saveDB();openTransactionSheet({id:'refund-source'})");
  const before=run('JSON.stringify(db)');
  $('#tx-refund').click();
  $('#refund-amount').value='11,00';$('#refund-save').click();assert(run('JSON.stringify(db)')===before,'devolução superior ao gasto aceita');
  $('#refund-amount').value='4,00';
  const proto=window.Storage.prototype,original=proto.setItem;
  try{proto.setItem=function(k,v){if(k==='vidaplus.v2')throw new Error('storage unavailable');return original.call(this,k,v);};$('#refund-save').click();assert(run('JSON.stringify(db)')===before&&$('#refund-save'),'falha alterou dados');}
  finally{proto.setItem=original;}
  $('#refund-save').click();
  assert(run("db.transactions.length===2&&db.transactions.find(t=>t.refundOf==='refund-source').amount===400&&db.transactions.find(t=>t.id==='refund-source').amount===1000"),'vínculo ou montantes incorretos');
  run("closeSheet(true);openTransactionSheet({id:'refund-source'})");
  assert($('[data-refund-linked]')&&!$('#tx-save'),'edição do original não protegida');
  $('[data-refund-linked]').click();assert($('#refund-save'),'devolução não acessível');
  $('#refund-amount').value='5,00';$('#refund-save').click();assert(run("db.transactions.length===2&&db.transactions.find(t=>t.refundOf==='refund-source').amount===500"),'correção do crédito duplicou registro');
  run("closeSheet(true)");
});
await check('P24.4: rascunho automático local, descarte, recuperação e falha de gravação sem movimentar dados', async () => {
  run("closeSheet(true);localStorage.removeItem('vidaplus.transaction-draft.v1');db=defaultDB();saveDB();openTransactionSheet({type:'expense'});");
  const storedBefore = run('localStorage.getItem(STORAGE_KEY)'), dbBefore = run('JSON.stringify(db)');
  assert(!$('#tx-draft'), 'rascunho inicial inesperado');
  const fire = (el, ev) => el.dispatchEvent(new window.Event(ev, { bubbles: true }));
  $('#tx-type [data-type="income"]').click();
  $('#tx-inc [data-cat-id="cat-salary"]').click();
  $('#tx-acc').value = 'acc-cash'; fire($('#tx-acc'), 'change');
  const amount = $('#tx-amount'); amount.value = '123,45'; fire(amount, 'input');
  const note = $('#tx-note'); note.value = 'Rascunho QA'; fire(note, 'input');
  const date = $('#tx-date'); date.value = '2026-12-10'; fire(date, 'change');
  const savedDraft = run("JSON.parse(localStorage.getItem('vidaplus.transaction-draft.v1'))");
  assert(savedDraft && savedDraft.note === 'Rascunho QA' && savedDraft.amount === '123,45' && savedDraft.type === 'income', 'rascunho não salvo: ' + JSON.stringify(savedDraft));
  assert(run('JSON.stringify(db)') === dbBefore && run('localStorage.getItem(STORAGE_KEY)') === storedBefore && run("localStorage.getItem('vidaplus.transaction-draft.v1') !== localStorage.getItem('vidaplus.v2')"), 'rascunho gravou movimentação ou base');
  $('.sheet .form-actions [data-close]').click(); run('closeSheet(true)');
  assert(run('db.transactions.length') === 0, 'cancelar gravou lançamento');
  run("openTransactionSheet({type:'expense'})");
  assert($('#tx-draft') && /Rascunho local/.test($('#tx-draft').textContent), 'aviso de rascunho ausente');
  assert($('#tx-note').value === '' && $('#tx-amount').value === '', 'rascunho aplicado sem confirmação');
  $('#tx-draft-recover').click();
  assert($('#tx-note').value === 'Rascunho QA' && $('#tx-amount').value === '123,45' && $('#tx-date').value === '2026-12-10' && $('#tx-acc').value === 'acc-cash', 'recuperação incompleta');
  assert($('#tx-type [data-type="income"]').classList.contains('active') && $('#tx-inc [data-cat-id="cat-salary"]').classList.contains('active') && $('#tx-exp').style.display === 'none', 'tipo/categoria não recuperados');
  assert(run('db.transactions.length') === 0 && run('JSON.stringify(db)') === dbBefore, 'recuperar gravou movimentação');
  const proto = window.Storage.prototype, original = proto.setItem;
  try {
    proto.setItem = function (k, v) { if (k === 'vidaplus.v2') throw new Error('storage unavailable'); return original.call(this, k, v); };
    $('#tx-save').click();
    assert(run('db.transactions.length') === 0 && $('#tx-note').value === 'Rascunho QA' && $('#tx-save'), 'falha perdeu o formulário ou gravou parcial');
  } finally { proto.setItem = original; }
  assert(run("localStorage.getItem('vidaplus.transaction-draft.v1')"), 'falha apagou o rascunho');
  $('#tx-save').click();
  assert(run("db.transactions.length===1 && db.transactions[0].note==='Rascunho QA' && db.transactions[0].amount===12345 && db.transactions[0].type==='income' && db.transactions[0].accountId==='acc-cash' && db.transactions[0].categoryId==='cat-salary'"), 'retry não gravou corretamente');
  assert(run("localStorage.getItem('vidaplus.transaction-draft.v1')") === null, 'rascunho não limpo após salvar');
  run("openTransactionSheet({type:'expense'})");
  const amount2 = $('#tx-amount'); amount2.value = '5,00'; fire(amount2, 'input');
  run("closeSheet(true);openTransactionSheet({type:'expense'})");
  assert($('#tx-draft'), 'segundo rascunho ausente');
  $('#tx-draft-discard').click();
  assert(run("localStorage.getItem('vidaplus.transaction-draft.v1')") === null && !$('#tx-draft') && $('#tx-amount').value === '', 'descarte falhou');
  run("closeSheet(true);openTransactionSheet({id:db.transactions[0].id})");
  assert(!$('#tx-draft'), 'edição não deve oferecer rascunho de novo lançamento');
  run("closeSheet(true);localStorage.setItem('vidaplus.transaction-draft.v1',JSON.stringify({type:'income',amount:'9,99',categoryId:'cat-removed',accountId:'acc-removed',toAccountId:'',date:'2026-02-30',note:'Antigo',parts:1,amountMode:'unit',updatedAt:1}));openTransactionSheet({type:'expense'})");
  $('#tx-draft-recover').click();
  assert($('#tx-note').value === 'Antigo' && $('#tx-acc').value !== 'acc-removed' && $('#tx-inc [data-cat-id="cat-removed"]') === null, 'referência removida aplicada ou recuperação falhou');
  assert($('#tx-inc .cat-opt.active') && $('#tx-date').value === run('todayISO()'), 'fallback de categoria/data ausente');
  run("closeSheet(true);localStorage.removeItem('vidaplus.transaction-draft.v1')");
});

await check('P26.5: indicadores financeiros personalizáveis dentro dos cartões existentes',async()=>{
  run("closeSheet(true);localStorage.removeItem(HOME_INDICATORS_KEY);db=defaultDB();db.transactions=[{id:'hi',type:'income',accountId:'acc-bank',categoryId:'cat-salary',amount:50000,date:todayISO()}];db.categories[0].budget=20000;db.goals=[{id:'hg',name:'Reserva',target:100000,saved:25000}];saveDB();switchTab('home');renderHome()");
  const before=run('JSON.stringify(db)');
  assert($$('[data-home-card="balance"] [data-home-indicator]').length===0 || $$('[data-home-card="balance"] [data-home-indicator]').length<=2,'cartão saldo inválido');
  assert($$('[data-home-card="insights"] [data-home-indicator]').length===2,'cartão insights sem indicadores padrão');
  $('[data-home-customize]').click();
  assert($('#home-indicator-list'),'controles de indicadores ausentes');
  const locked=$('[data-home-indicator-toggle="balance"]');assert(locked.checked&&locked.disabled,'saldo deve ser fundamental');
  const goals=$('[data-home-indicator-toggle="goals"]');goals.checked=true;goals.dispatchEvent(new window.Event('change',{bubbles:true}));
  const bills=$('[data-home-indicator-toggle="bills"]');bills.checked=true;bills.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(run('homeIndicators().length')===2,'indicação local antes de salvar');
  $('#home-layout-save').click();
  assert(run("homeIndicators().join('|')")==='balance|monthBalance|goals|bills','preferência não salva');
  assert($('[data-home-card="insights"] [data-home-indicator="goals"]'),'indicador metas ausente no cartão');
  assert(run('JSON.stringify(db)')===before,'indicadores alteraram base');
  run('localStorage.setItem(HOME_INDICATORS_KEY,JSON.stringify(["balance","monthBalance","x","goals","objetivo","extra"]))');
  assert(run('homeIndicators().length')===3,'lista inválida deveria limitar e filtrar');
  run('localStorage.setItem(HOME_INDICATORS_KEY,"{bad");localStorage.removeItem(HOME_INDICATORS_KEY);renderHome()');
  $('[data-home-customize]').click();$('#home-layout-reset').click();$('#home-layout-save').click();
  assert(run("homeIndicators().join('|')")==='balance|monthBalance','restaurar padrão falhou');
  run('localStorage.removeItem(HOME_INDICATORS_KEY)');
});
await check('P26.6: atalhos de teclado no PC preservam digitação, diálogos, acessibilidade e dados',async()=>{
  run('closeSheet(true);switchTab("home")');
  const before=run('JSON.stringify(db.transactions)')+'|'+run('JSON.stringify(db.bills)');
  const key=(k,opts={})=>doc.dispatchEvent(new window.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...opts}));
  // Digitação: teclas simples não abrem nada.
  const input=doc.createElement('input');doc.body.append(input);input.focus();
  for(const k of ['n','e','1','?','/']) input.dispatchEvent(new window.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  assert(!$('.sheet'),'atalhou durante digitação');input.remove();
  // Abre ajuda e fecha com Esc.
  key('?');assert($('#sheet-root .shortcut-list'),'ajuda ausente');assert($('#app').hasAttribute('inert'),'fundo não isolado');
  doc.getElementById('sheet-root').querySelector('[data-close]').click();run('closeSheet(true)');
  // Ctrl+K preserva busca.
  key('k',{ctrlKey:true});assert($('#global-search-input'),'Ctrl+K quebrou');run('closeSheet(true)');
  // / abre busca e Ctrl+N abre menu de novo.
  key('/');assert($('#global-search-input'),'/ não abriu busca');run('closeSheet(true)');
  key('n',{ctrlKey:true});assert($('[data-add="expense"]'),'Ctrl+N não abriu menu');run('closeSheet(true)');
  // 1-5 trocam abas.
  key('2');assert(doc.body.dataset.tab==='finance','atalho 2');key('3');assert(doc.body.dataset.tab==='agenda','atalho 3');
  key('4');assert(doc.body.dataset.tab==='tasks','atalho 4');key('5');assert(doc.body.dataset.tab==='assistant','atalho 5');
  // '?' com e.shiftKey (teclado real) também abre.
  key('?',{shiftKey:true});assert($('.shortcut-list'),'? com shift');run('closeSheet(true)');
  // E/I/B em Finanças.
  key('2');assert(doc.body.dataset.tab==='finance','aba finanças');
  key('e');assert($('#tx-amount'),'E não abriu despesa');assert(run("state.finTab")==='transacoes','aba transações');run('closeSheet(true)');
  key('i');assert($('#tx-amount') && /Receita/.test($('.sheet').textContent),'I não abriu receita');run('closeSheet(true)');
  key('b');assert($('#bill-description'),'B não abriu conta avulsa');run('closeSheet(true)');
  key('1');assert(doc.body.dataset.tab==='home','atalho 1');
  key('c');assert($('#home-layout-list'),'C não abriu personalização');run('closeSheet(true)');
  // Modificadores/repetição/composição não disparam.
  key('1',{repeat:true});assert(doc.body.dataset.tab==='home','repeat disparou');
  key('2',{isComposing:true});assert(doc.body.dataset.tab==='home','composição disparou');
  key('2',{altKey:true});assert(doc.body.dataset.tab==='home','alt disparou');
  assert(run('JSON.stringify(db.transactions)')+'|'+run('JSON.stringify(db.bills)')===before,'atalhos alteraram dados');
});
await check('P25.3: contas avulsas a pagar/receber separadas dos lançamentos efetivos',async()=>{
  run("closeSheet(true);switchTab('home');db=defaultDB();db.transactions=[];db.bills=[];saveDB();switchTab('finance');renderFinance()");
$('[data-fin-more]').click();assert($('[data-fin-section=contas]'),'sem escolha contas: '+$$('[data-fin-section]').map(x=>x.dataset.finSection).join(','));$('[data-fin-section=contas]').click();
  assert($('[data-bill-new]') && run("state.finTab")==='contas','seção contas avulsas ausente: '+JSON.stringify({tab:run('state.tab'),finTab:run('state.finTab'),sheet:!!$('.sheet'),body:run("document.getElementById('fin-body')?.innerHTML.slice(0,120)")}));
  $('[data-bill-new]').click();
  $('#bill-description').value='Internet residencial';
  $('#bill-amount').value='120,50';$('#bill-due').value='2026-12-20';
  const snapBefore=run('JSON.stringify(db.transactions)'),balanceBefore=run('totalBalance()');
  $('#bill-save').click();
  assert(run('db.bills.length')===1 && run('db.bills[0].status')==='pending','conta avulsa não salva');
  assert(run('JSON.stringify(db.transactions)')===snapBefore && run('totalBalance()')===balanceBefore,'salvar criou lançamento ou alterou saldo');
  assert($('[data-bill-settle]'),'sem ação de baixa');
  $('[data-bill-settle]').click();
  assert($('#bill-settle-date'),'diálogo de baixa ausente');
  $('#bill-settle-date').value='2026-12-19';$('#bill-settle-save').click();
  assert(run("db.bills[0].status")==='settled' && run("db.bills[0].settledDate")==='2026-12-19','baixa não registrada');
  assert(run('JSON.stringify(db.transactions)')===snapBefore && run('totalBalance()')===balanceBefore,'baixa criou lançamento ou alterou saldo');
  // Reabrir e cancelar
  $('[data-bill-reopen]').click();
  assert(run("db.bills[0].status")==='pending','reabrir falhou');
  $('[data-bill-cancel]').click();$('[data-confirm]').click();
  assert(run("db.bills[0].status")==='cancelled','cancelar falhou');
  // Excluir
  $('[data-bill-delete]').click();$('[data-confirm]').click();
  assert(run('db.bills.length')===0,'excluir falhou');
  // Validação: valor inválido não grava
  assert($('[data-bill-new]'),'lista não voltou após excluir');
  $('[data-bill-new]').click();$('#bill-description').value='Energia';$('#bill-amount').value='abc';$('#bill-due').value='2026-12-20';$('#bill-save').click();
  assert(run('db.bills.length')===0,'valor inválido gravou conta avulsa');run('closeSheet(true)');
  // Conta vinculada não pode ser removida
  run("db.bills=[{id:'bl',kind:'payable',description:'Luz',amount:5000,dueDate:'2026-12-20',accountId:'acc-cash',status:'pending'}];saveDB()");
  assert(run("(()=>{try{VidaOperationalPlan.remove(db,'accounts','acc-cash');return false}catch(e){return true}})()"),'conta vinculada removida');
  assert(run("SYNC_COLLECTIONS.includes('bills')"),'bills fora da sincronização');
  run("localStorage.removeItem(HOME_INDICATORS_KEY)");
});

let fail = 0;
for (const r of results) {
  if (!r.ok) fail++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  ->  ' + r.detail : ''}`);
}
console.log(`\n${results.length - fail}/${results.length} testes de interface passaram`);
process.exit(fail ? 1 : 0);
