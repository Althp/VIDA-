'use strict';

/* ============================================================
   Início: visão geral, atalhos, próximos itens e metas
   ============================================================ */

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Boa noite';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function hasAnyData() {
  return !!(db.transactions.length || db.events.length || db.tasks.length || db.goals.length || db.rules.length);
}

function backupNudgeHTML() {
  if (!hasAnyData()) return '';
  const last = db.meta.lastBackupAt;
  let msg = '';
  if (!last) msg = 'Você ainda não exportou um backup dos seus dados.';
  else {
    const days = dayDiff(todayISO(), last);
    if (days > 7) msg = `Faz ${days} dias que você não exporta um backup.`;
  }
  if (!msg) return '';
  return `<button class="card backup-nudge" type="button" data-home-go="backup">
    <span class="quick-ic amber">${icon('download')}</span>
    <span class="backup-nudge-text"><b>Proteja seus dados</b><small>${esc(msg)} Toque para exportar.</small></span>
    ${icon('chevron-right')}
  </button>`;
}

const HOME_LAYOUT_KEY = 'vidaplus.home.layout.v1';
const HOME_INDICATORS_KEY = 'vidaplus.home.indicators.v1';
const HOME_CARDS = [
  ['balance', 'Saldo e resumo mensal'], ['insights', 'Indicadores financeiros'],
  ['quick', 'Ações rápidas'], ['agenda', 'Próximos 7 dias'],
  ['goals', 'Metas'], ['assistant', 'Assessor'],
];
// Indicadores são preferência local (por dispositivo), separada dos cartões e
// da base financeira. Os dois primeiros preservam o resumo mensal do cartão.
const HOME_INDICATORS = [
  ['balance', 'Saldo total'], ['monthBalance', 'Resultado do mês'],
  ['budget', 'Orçamento restante'], ['goals', 'Metas guardadas'],
  ['bills', 'Compromissos até 7 dias'], ['savings', 'Taxa de economia'],
];
function normalizeHomeLayout(value) {
  const ids = new Set(HOME_CARDS.map(([id]) => id));
  const result = [];
  for (const entry of Array.isArray(value) ? value : []) {
    if (!entry || !ids.has(entry.id) || typeof entry.visible !== 'boolean') continue;
    result.push({ id: entry.id, visible: entry.visible });
    ids.delete(entry.id);
  }
  for (const id of ids) result.push({ id, visible: true });
  return result;
}
function homeLayout() {
  try { return normalizeHomeLayout(JSON.parse(ISOLATED_V5_APP ? globalThis.VidaV5Panels?.readLayout() : localStorage.getItem(HOME_LAYOUT_KEY))); }
  catch (_) { return normalizeHomeLayout(null); }
}
function normalizeHomeIndicators(value) {
  const ids = new Set(HOME_INDICATORS.map(([id]) => id));
  const selected = Array.isArray(value) ? value.filter((id, index) => ids.has(id) && value.indexOf(id) === index).slice(0, 4) : [];
  return selected.length ? selected : HOME_INDICATORS.slice(0, 2).map(([id]) => id);
}
function homeIndicators() {
  try { return normalizeHomeIndicators(JSON.parse(ISOLATED_V5_APP ? globalThis.VidaV5Panels?.readIndicators?.() : localStorage.getItem(HOME_INDICATORS_KEY))); }
  catch (_) { return normalizeHomeIndicators(null); }
}
function homeIndicatorMetrics() {
  const mk = currentMonth(), totals = monthTotals(mk), budget = budgetSummary(mk);
  const goals = db.goals.reduce((acc, g) => {
    if (Number.isSafeInteger(g.target) && g.target > 0 && Number.isSafeInteger(g.saved) && g.saved >= 0) { acc.saved += g.saved; acc.target += g.target; }
    return acc;
  }, { saved: 0, target: 0 });
  const bills = upcomingItems(7).filter((item) => item.kind === 'bill' && ['expense', 'income'].includes(item.ref?.type) && Number.isSafeInteger(item.ref.amount) && item.ref.amount > 0);
  const billsExpense = bills.filter((item) => item.ref.type === 'expense').reduce((sum, item) => sum + item.ref.amount, 0);
  const billsIncome = bills.filter((item) => item.ref.type === 'income').reduce((sum, item) => sum + item.ref.amount, 0);
  const savings = totals.income > 0 ? Math.round(((totals.income - totals.expense) / totals.income) * 100) : null;
  return {
    balance: { label: 'Saldo total', value: fmtMoney(totalBalance()), hint: 'Inclui lançamentos futuros' },
    monthBalance: { label: 'Resultado do mês', value: fmtMoney(totals.net), hint: `${monthLabel(mk)} · ${totals.net >= 0 ? 'superávit' : 'déficit'} registrado` },
    budget: { label: 'Orçamento restante', value: budget.budget > 0 ? fmtMoney(budget.remaining) : 'Sem orçamento', hint: budget.budget > 0 ? `${budget.pct}% usado de ${fmtMoney(budget.budget)}` : 'Defina orçamentos nas categorias' },
    goals: { label: 'Metas guardadas', value: fmtMoney(goals.saved), hint: goals.target > 0 ? `de ${fmtMoney(goals.target)} · ${Math.min(100, Math.round((goals.saved / goals.target) * 100))}%` : 'Nenhuma meta com objetivo' },
    bills: { label: 'Compromissos até 7 dias', value: fmtMoney(billsExpense), hint: billsIncome > 0 ? `Contas fixas previstas · +${fmtMoney(billsIncome)} a receber` : 'Contas fixas previstas · não efetivadas' },
    savings: { label: 'Taxa de economia', value: savings === null ? 'Sem receitas' : `${savings}%`, hint: savings === null ? 'Registre receitas para calcular' : 'Da renda registrada neste mês' },
  };
}
function homeIndicatorsHTML(current) {
  const metrics = homeIndicatorMetrics();
  const rows = current.map((id) => `<button class="home-indicator" type="button" data-home-indicator="${id}" data-home-go="${id === 'balance' || id === 'monthBalance' ? 'finance' : id === 'goals' ? 'goals' : id === 'bills' ? 'bills' : id === 'budget' ? 'budget' : 'finance'}"><small>${esc(metrics[id].label)}</small><strong>${esc(metrics[id].value)}</strong><span>${esc(metrics[id].hint)}</span></button>`).join('');
  return `<div class="home-indicators">${rows}</div>`;
}
function openHomeLayoutSheet() {
  let draft = homeLayout(), indicators = homeIndicators();
  const usesIndicators = () => draft.some((entry) => entry.visible && (entry.id === 'balance' || entry.id === 'insights'));
  openSheet(`
    ${sheetHead('Personalizar início')}
    <p class="sheet-lead">Escolha os cartões e a ordem. Sincronização e avisos de backup ficam sempre disponíveis.</p>
    <h3 class="home-config-title">Cartões</h3>
    <div id="home-layout-list"></div>
    <div id="home-indicator-config">
      <h3 class="home-config-title">Indicadores financeiros</h3>
      <p class="home-config-hint" id="home-indicator-lead">Até 4 indicadores, exibidos no saldo e no cartão de indicadores. Saldo e resultado do mês sempre permanecem em resumo; esta preferência é local e não altera lançamentos.</p>
      <div id="home-indicator-list"></div>
    </div>
    <button class="btn ghost" type="button" id="home-layout-reset">Restaurar padrão</button>
    <div class="form-actions"><button class="btn ghost" type="button" data-close="1">Cancelar</button><button class="btn primary" type="button" id="home-layout-save">Salvar</button></div>
  `, { onMount(sh) {
    const list = sh.querySelector('#home-layout-list');
    const indicatorList = sh.querySelector('#home-indicator-list');
    const indicatorConfig = sh.querySelector('#home-indicator-config');
    const drawIndicators = () => {
      indicatorList.innerHTML = HOME_INDICATORS.map(([id, label]) => {
        const checked = indicators.includes(id), locked = id === 'balance' || id === 'monthBalance', full = indicators.length >= 4;
        return `<label class="home-layout-row home-indicator-row"><span class="home-indicator-choice"><input type="checkbox" data-home-indicator-toggle="${id}" ${checked ? 'checked' : ''} ${locked || (!checked && full) ? 'disabled' : ''}> ${esc(label)}</span>${locked ? '<small class="home-indicator-lock">Sempre</small>' : ''}</label>`;
      }).join('');
      indicatorConfig.hidden = !usesIndicators();
    };
    const draw = () => {
      list.innerHTML = draft.map((entry, i) => {
        const label = HOME_CARDS.find(([id]) => id === entry.id)[1];
        return `<div class="home-layout-row"><label><input type="checkbox" data-home-visible="${entry.id}" ${entry.visible ? 'checked' : ''}> ${esc(label)}</label>
          <button class="btn small ghost" type="button" data-home-move="-1" data-index="${i}" aria-label="Subir ${esc(label)}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="btn small ghost" type="button" data-home-move="1" data-index="${i}" aria-label="Descer ${esc(label)}" ${i === draft.length - 1 ? 'disabled' : ''}>↓</button></div>`;
      }).join('');
      drawIndicators();
    };
    list.addEventListener('change', (e) => {
      const id = e.target.dataset.homeVisible;
      if (id) { draft.find((entry) => entry.id === id).visible = e.target.checked; drawIndicators(); }
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-home-move]');
      if (!b || b.disabled) return;
      const from = Number(b.dataset.index), to = from + Number(b.dataset.homeMove);
      if (to < 0 || to >= draft.length) return;
      [draft[from], draft[to]] = [draft[to], draft[from]];
      draw();
      list.querySelector('[data-index="' + to + '"][data-home-move="' + b.dataset.homeMove + '"]')?.focus();
    });
    indicatorList.addEventListener('change', (e) => {
      const id = e.target.dataset.homeIndicatorToggle;
      if (!id) return;
      if (e.target.checked) {
        if (!indicators.includes(id) && indicators.length < 4) indicators.push(id);
      } else if (!['balance', 'monthBalance'].includes(id)) {
        indicators = indicators.filter((entry) => entry !== id);
      }
      drawIndicators();
    });
    sh.querySelector('#home-layout-reset').onclick = () => { draft = normalizeHomeLayout(null); indicators = normalizeHomeIndicators(null); draw(); };
    sh.querySelector('#home-layout-save').onclick = () => {
      try {
        if (ISOLATED_V5_APP) {
          globalThis.VidaV5Panels.writeLayout(JSON.stringify(draft));
          if (typeof globalThis.VidaV5Panels.writeIndicators === 'function') globalThis.VidaV5Panels.writeIndicators(JSON.stringify(indicators));
        } else {
          localStorage.setItem(HOME_LAYOUT_KEY, JSON.stringify(draft));
          localStorage.setItem(HOME_INDICATORS_KEY, JSON.stringify(indicators));
        }
      } catch (_) { toast('Não foi possível salvar as preferências'); return; }
      closeSheet(); renderHome(); toast('Início personalizado');
    };
    draw();
  } });
}

function renderHome() {
  const el = document.getElementById('view-home');
  if (!el) return;
  el.innerHTML = homeHTML();
  // Cartões fixos ficam em suas posições; os opcionais ocupam os slots
  // existentes na ordem escolhida. Os ocultos não permanecem na árvore.
  const cards = new Map($$('[data-home-card]', el).map((node) => [node.dataset.homeCard, node]));
  const slots = [...cards.values()].map((node) => {
    const slot = document.createComment('home-card');
    node.replaceWith(slot);
    return slot;
  });
  const visible = homeLayout().filter((entry) => entry.visible && cards.has(entry.id));
  slots.forEach((slot, i) => i < visible.length ? slot.replaceWith(cards.get(visible[i].id)) : slot.remove());
  el.onclick = onHomeClick;
}

function homeHTML() {
  const today = todayISO();
  const mk = currentMonth();
  const totals = monthTotals(mk);
  const balance = totalBalance();
  const name = (db.settings.name || '').trim();
  const savings = totals.income > 0 ? Math.round(((totals.income - totals.expense) / totals.income) * 100) : null;

  let savingsHtml = '';
  if (savings !== null) {
    savingsHtml = `<div class="hero-savings">${icon(savings >= 0 ? 'trending-up' : 'trending-down')}${savings >= 0 ? `Você guardou ${savings}% da renda este mês` : `Gastos ${Math.abs(savings)}% acima da renda este mês`}</div>`;
  } else if (totals.expense > 0) {
    savingsHtml = `<div class="hero-savings">${icon('info')}Gastos de ${esc(fmtMoney(totals.expense))} registrados em ${esc(monthLabel(mk))}</div>`;
  }

  const currentIndicators = homeIndicators();
  const heroIndicators = currentIndicators.filter((id) => id !== 'balance' && id !== 'monthBalance');
  const tips = insights().slice(0, 3);
  const tipHtml = tips.length || currentIndicators.length
    ? `<div class="card insight-card" data-home-card="insights">
        ${homeIndicatorsHTML(currentIndicators)}
        ${tips.map((it) => `<div class="insight-item"><span class="insight-ic">${icon(it.icon)}</span><span>${formatRich(it.text)}</span></div>`).join('')}
        <div class="insight-foot"><button class="link-btn" type="button" data-home-go="finance">Ver finanças ${icon('chevron-right')}</button>${!ISOLATED_V5_APP && typeof finIntelligenceHTML==='function'?'<button class="link-btn" type="button" data-home-go="intelligence">Inteligência financeira '+icon('chevron-right')+'</button>':''}</div>
      </div>`
    : '';

  const upcoming = upcomingItems(7);
  const upHtml = upcoming.length
    ? `<div class="card">${upcoming.slice(0, 5).map((it) => {
      const d = dayDiff(it.date, today);
      const side = it.time ? esc(it.time) : d === 0 ? 'Hoje' : d === 1 ? 'Amanhã' : esc(humanDate(it.date));
      const sideCls = it.late ? 'late' : d === 0 ? 'today' : '';
      return `<button class="upcoming-item" type="button" data-up-kind="${it.kind}" data-up-id="${esc(it.ref.id)}">
        <span class="up-ic" style="background:${hexToRgba(it.color, 0.15)};color:${it.color}">${icon(it.icon)}</span>
        <span class="up-main">
          <span class="up-title" style="display:block">${esc(it.title)}</span>
          <span class="up-sub" style="display:block">${esc(it.sub)} · ${esc(humanDate(it.date))}</span>
        </span>
        <span class="up-side ${sideCls}">${side}</span>
      </button>`;
    }).join('')}</div>`
    : `<div class="card"><div class="empty compact">${icon('calendar')}<p>Nada agendado para os próximos 7 dias.</p></div></div>`;

  const goals = db.goals.slice(0, 3);
  const goalsHtml = goals.length
    ? `<div class="card">
        ${goals.map((g) => {
          const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
          return `<button class="goal-mini" type="button" data-home-goal="${g.id}" style="width:100%;text-align:left;display:block">
            <span class="goal-mini-top"><b>${esc(g.name)}</b><span>${esc(fmtMoney(g.saved))} / ${esc(fmtMoney(g.target))}</span></span>
            <span class="progress" style="display:block"><span class="${pct >= 100 ? 'ok' : ''}" style="width:${pct}%"></span></span>
          </button>`;
        }).join('')}
      </div>`
    : '';

  const greet = `${greeting()}${name ? ', ' + esc(name) : ''}`;

  return `
    <div class="home-head">
      <div class="home-head-copy">
        <div class="home-date">${esc(capitalize(fmtDateLong(today)))}</div>
        <div class="home-title">${greet}</div>
      </div>
      <button class="btn small ghost home-customize-btn" type="button" data-home-customize>Personalizar</button>
      <button class="icon-btn accent home-search-btn" type="button" data-home-search aria-label="Buscar no Vida+">${icon('search')}</button>
    </div>

    <div class="hero" data-home-card="balance">
      <div class="hero-label">${icon('wallet')}Saldo total · inclui lançamentos futuros</div>
      <div class="hero-balance">${esc(fmtMoney(balance))}</div>
      <div class="hero-row">
        <div class="hero-stat">
          <span class="hs-ic">${icon('arrow-down-left')}</span>
          <span><small>Receitas do mês</small><b>${esc(fmtMoney(totals.income))}</b></span>
        </div>
        <div class="hero-stat">
          <span class="hs-ic">${icon('arrow-up-right')}</span>
          <span><small>Despesas do mês</small><b>${esc(fmtMoney(totals.expense))}</b></span>
        </div>
      </div>
      ${heroIndicators.length ? homeIndicatorsHTML(heroIndicators) : ''}
      ${savingsHtml}
    </div>

    <button class="home-sync-card" type="button" data-home-sync aria-label="Abrir sincronização do Google Drive">
      <span class="home-sync-icon">${icon('cloud')}</span>
      <span class="home-sync-copy"><b>Sincronizar no Google Drive</b><small id="home-sync-last">${ISOLATED_V5_APP ? esc(globalThis.VidaV5Panels.syncLabel()) : typeof driveLastSyncLabel === 'function' ? esc(driveLastSyncLabel()) : 'Sincronize seus dados entre aparelhos'}</small></span>
      <span class="home-sync-cta">Sincronizar</span>
    </button>

    ${tipHtml}
    ${backupNudgeHTML()}
    ${ISOLATED_V5_APP ? pendingRecurringHTML() : ''}

    <div class="section" data-home-card="quick">
      <div class="section-head"><h3 class="section-title">${icon('zap')}Ações rápidas</h3></div>
      <div class="quick-grid">
        <button class="quick-btn" type="button" data-home-quick="expense"><span class="quick-ic red">${icon('arrow-up-right')}</span><span>Despesa</span></button>
        <button class="quick-btn" type="button" data-home-quick="income"><span class="quick-ic green">${icon('arrow-down-left')}</span><span>Receita</span></button>
        <button class="quick-btn" type="button" data-home-quick="event"><span class="quick-ic blue">${icon('calendar-plus')}</span><span>Evento</span></button>
        <button class="quick-btn" type="button" data-home-quick="task"><span class="quick-ic amber">${icon('check-square')}</span><span>Tarefa</span></button>
      </div>
    </div>

    <div class="section" data-home-card="agenda">
      <div class="section-head">
        <h3 class="section-title">${icon('calendar')}Próximos 7 dias</h3>
        <button class="link-btn" type="button" data-home-go="agenda">Agenda ${icon('chevron-right')}</button>
      </div>
      ${upHtml}
    </div>

    <div class="section" data-home-card="goals">
      <div class="section-head">
        <h3 class="section-title">${icon('target')}Metas</h3>
        <button class="link-btn" type="button" data-home-go="goals">Ver todas ${icon('chevron-right')}</button>
      </div>
      ${goalsHtml || `<div class="card"><div class="empty compact">${icon('target')}<p>Crie uma meta de economia e acompanhe o progresso.</p><button class="btn small primary" type="button" data-home-go="goals">${icon('plus')}Nova meta</button></div></div>`}
    </div>

    <div class="section" data-home-card="assistant">
      <button class="action-btn" type="button" data-home-go="assistant" style="width:100%">
        <span class="quick-ic" style="background:var(--accent-soft);color:var(--accent)">${icon('sparkles')}</span>
        <span><span style="display:block">Falar com o assessor</span><small style="display:block;font-weight:500;color:var(--muted);font-size:12px">Registre gastos e compromissos por mensagem</small></span>
      </button>
    </div>`;
}

function onHomeClick(e) {
  if (e.target.closest('[data-review-recurring]')) { reviewPendingRecurring(); return; }
  if (e.target.closest('[data-home-customize]')) { openHomeLayoutSheet(); return; }
  if (e.target.closest('[data-home-search]')) {
    openGlobalSearch();
    return;
  }

  if (e.target.closest('[data-home-sync]')) {
    if (ISOLATED_V5_APP) globalThis.VidaV5Panels.sync();
    else if (typeof openDriveSyncSheet === 'function') openDriveSyncSheet();
    return;
  }

  const quick = e.target.closest('[data-home-quick]');
  if (quick) {
    const k = quick.dataset.homeQuick;
    if (k === 'expense') openTransactionSheet({ type: 'expense' });
    else if (k === 'income') openTransactionSheet({ type: 'income' });
    else if (k === 'event') openEventSheet({ date: todayISO() });
    else if (k === 'task') openTaskSheet();
    return;
  }

  const up = e.target.closest('[data-up-kind]');
  if (up) {
    const kind = up.dataset.upKind;
    const id = up.dataset.upId;
    if (kind === 'event') openEventSheet(id);
    else if (kind === 'task') openTaskSheet(id);
    else if (kind === 'bill') openRulesSheet();
    return;
  }

  const goal = e.target.closest('[data-home-goal]');
  if (goal) { openDepositSheet(goal.dataset.homeGoal); return; }

  const go = e.target.closest('[data-home-go]');
  if (go) {
    const dest = go.dataset.homeGo;
    if (dest === 'finance') switchTab('finance');
    else if (dest === 'intelligence' && !ISOLATED_V5_APP && typeof finIntelligenceHTML==='function') { state.finTab='inteligencia'; switchTab('finance'); }
    else if (dest === 'goals') { state.finTab = 'metas'; switchTab('finance'); }
    else if (dest === 'bills' && !ISOLATED_V5_APP) { state.finTab = 'contas'; switchTab('finance'); }
    else if (dest === 'budget') { state.finTab = 'orcamentos'; switchTab('finance'); }
    else if (dest === 'agenda') switchTab('agenda');
    else if (dest === 'assistant') switchTab('assistant');
    else if (dest === 'tasks') { state.taskFilter = 'open'; switchTab('tasks'); }
    else if (dest === 'backup') { if (ISOLATED_V5_APP) globalThis.VidaV5Panels.security(); else openExportSheet(); }
  }
}

