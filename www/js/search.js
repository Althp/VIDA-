'use strict';

/* ============================================================
   Busca global: transações, compromissos e tarefas locais
   ============================================================ */

function globalSearchEntries() {
  const categories = new Map((db.categories || []).map((c) => [c.id, c.name || '']));
  const accounts = new Map((db.accounts || []).map((a) => [a.id, a.name || '']));
  const entries = [];
  const add = (entry) => {
    entry.searchText = normalizeText(entry.searchParts.filter(Boolean).join(' '));
    entry.sortKey = `${entry.record.date || entry.record.due || '0000-00-00'}T${entry.record.time || ''}`;
    entries.push(entry);
  };

  for (const t of db.transactions || []) {
    if (!t || !t.id) continue;
    const category = categories.get(t.categoryId) || '';
    const from = accounts.get(t.accountId) || '';
    const to = accounts.get(t.toAccountId) || '';
    const kindLabel = t.type === 'income' ? 'Receita' : t.type === 'transfer' ? 'Transferência' : 'Despesa';
    const title = String(t.note || '').trim() || category || kindLabel;
    const date = t.date ? humanDate(t.date) : '';
    const accountLabel = t.type === 'transfer' ? [from, to].filter(Boolean).join(' → ') : from;
    const subtitle = [kindLabel, category, accountLabel, date, fmtMoney(t.amount)].filter(Boolean).join(' · ');
    add({
      kind: 'transaction',
      kindLabel: 'Lançamento',
      icon: 'wallet',
      title,
      subtitle,
      searchParts: [title, kindLabel, category, accountLabel, date, t.date, fmtMoney(t.amount)],
      record: t,
    });
  }

  for (const ev of db.events || []) {
    if (!ev || !ev.id) continue;
    const date = ev.date ? humanDate(ev.date) : '';
    const subtitle = [date, ev.start, ev.location].filter(Boolean).join(' · ');
    const title = String(ev.title || '').trim() || 'Compromisso';
    add({
      kind: 'event',
      kindLabel: 'Compromisso',
      icon: 'calendar',
      title,
      subtitle,
      searchParts: [title, ev.location, ev.notes, ev.note, date, ev.date, ev.start, ev.end],
      record: ev,
    });
  }

  for (const task of db.tasks || []) {
    if (!task || !task.id) continue;
    const date = task.due ? humanDate(task.due) : '';
    const status = task.done ? 'Concluída' : 'Em aberto';
    const priority = ({ low: 'Baixa', med: 'Média', medium: 'Média', high: 'Alta' })[task.priority] || '';
    const subtitle = [task.done ? 'Concluída' : date || 'Sem data', task.time, priority].filter(Boolean).join(' · ');
    const title = String(task.title || '').trim() || 'Tarefa';
    add({
      kind: 'task',
      kindLabel: 'Tarefa',
      icon: 'check-square',
      title,
      subtitle,
      searchParts: [title, task.notes, task.note, status, date, task.due, task.time, priority],
      record: task,
    });
  }

  return entries;
}

function globalSearchResultsHTML(value, scope = "all", limit = 50) {
  const query = normalizeText(value);
  if (query.length < 2) {
    return '<div class="global-search-empty">' + icon('search') + '<p>Digite pelo menos 2 caracteres para buscar transações, compromissos e tarefas.</p></div>';
  }

  const entries = globalSearchEntries();
  const counts = new Map();
  const key = entry => entry.kind + ":" + String(entry.record.id);
  if (!ISOLATED_V5_APP) for (const entry of entries) counts.set(key(entry), (counts.get(key(entry)) || 0) + 1);
  const matches = entries
    .filter(entry => (ISOLATED_V5_APP || scope === 'all' || entry.kind === scope) &&
      (ISOLATED_V5_APP ? entry.searchText.includes(query) : query.split(' ').every(term => entry.searchText.includes(term))))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  if (!matches.length) {
    return '<div class="global-search-empty">' + icon('search') + '<p>Nenhum resultado encontrado.</p></div>';
  }

  const pageSize = !ISOLATED_V5_APP && Number.isSafeInteger(limit) ? Math.max(50, limit) : 50;
  const shown = matches.slice(0, pageSize);
  const status = matches.length > shown.length ? `${shown.length} de ${matches.length} resultados` : `${matches.length} ${matches.length === 1 ? 'resultado' : 'resultados'}`;
  return `<p class="global-search-status" role="status" aria-live="polite">${status}</p>
    <div class="global-search-results" role="group" aria-label="Resultados da busca">${shown.map((entry) => `
      <button class="global-search-result" type="button" data-search-kind="${entry.kind}" data-search-id="${esc(entry.record.id)}" ${counts.get(key(entry)) > 1 ? 'disabled data-search-ambiguous="true"' : ''} aria-label="${esc((counts.get(key(entry)) > 1 ? 'ID repetido, edição bloqueada. ' : '') + entry.kindLabel + ': ' + entry.title + (entry.subtitle ? '. ' + entry.subtitle : ''))}">
        <span class="global-search-icon">${icon(entry.icon)}</span>
        <span class="global-search-copy">
          <span class="global-search-top"><span class="global-search-title">${esc(entry.title)}</span><span class="global-search-kind">${esc(entry.kindLabel)}</span></span>
          <span class="global-search-meta">${esc(entry.subtitle || 'Sem detalhes adicionais')}</span>
          ${counts.get(key(entry)) > 1 ? '<span class="global-search-ambiguous">ID repetido — edição bloqueada</span>' : ''}
        </span>
        ${icon('chevron-right')}
      </button>`).join('')}</div>${!ISOLATED_V5_APP && matches.length > shown.length ? '<button class="btn ghost block global-search-more" type="button" data-search-more>Mostrar mais resultados</button>' : ''}`;
}

function openGlobalSearch() {
  const sheet = openSheet(`
    ${sheetHead('Buscar no Vida+')}
    <label class="search-box global-search-box">
      ${icon('search')}
      <input id="global-search-input" type="search" autocomplete="off" enterkeyhint="search" placeholder="Transações, compromissos ou tarefas" aria-label="Buscar no Vida+">
    </label>
    ${!ISOLATED_V5_APP ? `<div class="chips no-scrollbar global-search-scopes" role="group" aria-label="Buscar em">
      ${[['all','Tudo'],['transaction','Finanças'],['event','Agenda'],['task','Tarefas']].map(([key,label]) => `<button class="chip ${key==='all'?'active':''}" type="button" data-search-scope="${key}" aria-pressed="${key==='all'}">${label}</button>`).join('')}
    </div>` : ''}
    ${!ISOLATED_V5_APP ? '<p class="hint global-search-keyboard">↓ ↑ Navegar · Enter Abrir · Esc Fechar</p>' : ''}
    <div id="global-search-results" aria-live="polite">${globalSearchResultsHTML('')}</div>`, {
    onMount(sh) {
      const input = sh.querySelector('#global-search-input');
      const results = sh.querySelector('#global-search-results');
      if (!input || !results) return;
      let scope = 'all', limit = 50;
      if (!ISOLATED_V5_APP) sh.classList.add('global-search-sheet');
      const update = () => { results.innerHTML = globalSearchResultsHTML(input.value, scope, limit); };
      input.addEventListener('input', () => { limit = 50; update(); });
      sh.querySelector('.global-search-scopes')?.addEventListener('click', e => {
        const button = e.target.closest('[data-search-scope]');
        if (!button) return;
        scope = button.dataset.searchScope; limit = 50;
        sh.querySelectorAll('[data-search-scope]').forEach(b => {
          b.classList.toggle('active', b === button);
          b.setAttribute('aria-pressed', String(b === button));
        });
        update();
      });
      if (ISOLATED_V5_APP) input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeSheet();
      });
      else sh.addEventListener('keydown', e => {
        if (e.isComposing || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
        if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
        const buttons = [...results.querySelectorAll('[data-search-kind]:not(:disabled), [data-search-more]')];
        if (!buttons.length) return;
        const index = buttons.indexOf(e.target);
        if (e.target !== input && index < 0) return;
        e.preventDefault();
        if (e.target === input) (e.key === 'ArrowDown' ? buttons[0] : buttons[buttons.length - 1]).focus();
        else if (e.key === 'ArrowUp' && index === 0) input.focus();
        else buttons[Math.max(0, Math.min(buttons.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
      });
      results.addEventListener('click', (e) => {
        if (!ISOLATED_V5_APP && e.target.closest('[data-search-more]')) {
          const previous = limit; limit += 50; update();
          const newResults = [...results.querySelectorAll('[data-search-kind]')].slice(previous);
          (newResults.find(b => !b.disabled) || results.querySelector('[data-search-more]') || input).focus();
          return;
        }
        const button = e.target.closest('[data-search-kind]');
        if (!button || button.disabled) return;
        openGlobalSearchResult(button.dataset.searchKind, button.dataset.searchId);
      });
      input.focus();
    },
  });
  return sheet;
}

function openGlobalSearchResult(kind, id) {
  const matches = globalSearchEntries().filter((item) => item.kind === kind && String(item.record.id) === String(id));
  if (!ISOLATED_V5_APP && matches.length > 1) { toast('Identificador repetido. Revise os registros antes de editar.'); return; }
  const entry = matches[0];
  closeSheet(true);
  if (!entry) {
    toast('Este resultado não está mais disponível');
    return;
  }

  if (kind === 'transaction') {
    state.finTab = 'transacoes';
    state.finMonth = monthKey(entry.record.date || todayISO());
    state.txnFilter = 'all';
    state.txnSearch = '';
    state.txnAccount = ''; state.txnCategory = ''; resetTxnPeriod(); state.txnVisibleLimit = 60;
    switchTab('finance');
    openTransactionSheet({ id: entry.record.id });
  } else if (kind === 'event') {
    state.agDay = entry.record.date || todayISO();
    state.agMonth = monthKey(state.agDay);
    switchTab('agenda');
    openEventSheet(entry.record.id);
  } else if (kind === 'task') {
    state.taskFilter = entry.record.done ? 'done' : 'open';
    switchTab('tasks');
    openTaskSheet(entry.record.id);
  }
}
