'use strict';

/* ============================================================
   Agenda: calendário mensal, lista do dia e eventos
   ============================================================ */

const EVENT_COLORS = ['#6366f1', '#ff3b30', '#ff9500', '#34c759', '#af52de', '#007aff'];

function renderAgenda() {
  const el = document.getElementById('view-agenda');
  if (!el) return;
  el.innerHTML = agendaHTML();
  el.onclick = onAgendaClick;
}

function agendaHTML() {
  const today = todayISO();
  const mk = state.agMonth;
  const [y, m] = mk.split('-').map(Number);
  const firstDow = new Date(y, m - 1, 1).getDay();
  const total = daysInMonth(mk);

  const dotsByDate = {};
  for (const ev of db.events) {
    if (!dotsByDate[ev.date]) dotsByDate[ev.date] = [];
    dotsByDate[ev.date].push(ev.color || '#6366f1');
  }

  if(!ISOLATED_V5_APP)for(const occ of ruleOccurrencesBetween(mk+'-01',clampDay(mk,31))){(dotsByDate[occ.date]??=[]).push(occ.rule.type==='income'?'#34c759':'#007aff');}
  let cells = '';
  for (let i = 0; i < firstDow; i++) cells += '<span class="cal-day blank" aria-hidden="true"></span>';
  for (let d = 1; d <= total; d++) {
    const iso = `${mk}-${pad2(d)}`;
    const colors = (dotsByDate[iso] || []).slice(0, 3);
    const cls = ['cal-day'];
    if (iso === today) cls.push('today');
    if (iso === state.agDay) cls.push('selected');
    cells += `<button class="${cls.join(' ')}" type="button" data-ag-day="${iso}" aria-label="${esc(fmtDateLong(iso, true))}" aria-pressed="${iso === state.agDay}"${iso === today ? ' aria-current="date"' : ''}>
      <span class="cal-num">${d}</span>
      <span class="dots">${colors.map((c) => `<span class="dot" style="background:${c}"></span>`).join('')}</span>
    </button>`;
  }

  const selected = state.agDay;
  const selMonth = monthKey(selected);
  const evs = db.events.filter((e) => e.date === selected).sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99'));
  const dayTasks = db.tasks.filter((t) => t.due === selected).sort((a, b) => Number(a.done) - Number(b.done) || (a.time || '99:99').localeCompare(b.time || '99:99'));
  const dayRules = ISOLATED_V5_APP?db.rules.filter((r) => r.active && ruleOccurrence(r, selMonth) === selected):ruleOccurrencesBetween(selected,selected).map(o=>o.rule);

  const blocks = [];
  if (evs.length) {
    blocks.push(`<div class="txn-day" style="margin-top:0"><div class="txn-day-head"><b>Eventos (${evs.length})</b></div>${evs.map(eventRowHTML).join('')}</div>`);
  }
  if (dayTasks.length) {
    blocks.push(`<div class="txn-day" style="margin-top:14px"><div class="txn-day-head"><b>Tarefas (${dayTasks.length})</b></div>${dayTasks.map(dayTaskRowHTML).join('')}</div>`);
  }
  if (dayRules.length) {
    const rulesHtml = dayRules.map((r) => {
      const cat = catDisplay(r.categoryId, r.type);
      return `<button class="event-row" type="button" data-ag-rules="1">
        <span class="event-rail" style="background:${r.type === 'income' ? '#34c759' : '#007aff'}"></span>
        <span class="event-time">${!ISOLATED_V5_APP&&VidaRecurringV4.config(r)?recurringFrequency[r.schedule.frequency]:'Todo mês'}<small>${esc(humanDate(selected))}</small></span>
        <span class="event-main">
          <span class="event-title" style="display:block">${esc(r.description || cat.name)}</span>
          <span class="event-sub"><span>${icon('repeat')}${r.type === 'income' ? 'Receita fixa' : 'Conta fixa'} · ${esc(fmtMoney(r.amount))}</span></span>
        </span>
      </button>`;
    }).join('');
    blocks.push(`<div class="txn-day" style="margin-top:14px"><div class="txn-day-head"><b>Contas fixas</b></div>${rulesHtml}</div>`);
  }

  const listHtml = blocks.length ? blocks.join('') : `<div class="card"><div class="empty compact">${icon('calendar')}<p>Nada para este dia.</p></div></div>`;

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">${icon('calendar')} Agenda</p>
        <h1>Compromissos</h1>
      </div>
      <button class="icon-btn accent" type="button" data-ag-act="new" aria-label="Novo evento">${icon('plus')}</button>
    </div>
    <div class="card cal-card">
      <div class="cal-head">
        <div class="cal-title">${esc(monthLabel(mk))}</div>
        <div class="cal-nav">
          <button class="today-btn" type="button" data-ag-act="today">Hoje</button>
          <button class="icon-btn" type="button" data-ag-act="prev" aria-label="Mês anterior">${icon('chevron-left')}</button>
          <button class="icon-btn" type="button" data-ag-act="next" aria-label="Próximo mês">${icon('chevron-right')}</button>
        </div>
      </div>
      <div class="cal-weekdays">${WEEKDAYS_SHORT.map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    </div>
    <div class="section">
      <div class="section-head">
        <div>
          <div class="ag-day-title">${esc(humanDate(selected))}</div>
          <div class="ag-day-sub">${esc(capitalize(fmtDateLong(selected)))}</div>
        </div>
      </div>
      ${listHtml}
      <button class="btn ghost block ag-add-btn" type="button" data-ag-act="new-day">${icon('calendar-plus')}Adicionar evento neste dia</button>
    </div>`;
}

function eventRowHTML(ev) {
  const timeHtml = ev.start ? `${esc(ev.start)}${ev.end ? `<small>${esc(ev.end)}</small>` : ''}` : 'Dia todo';
  const subs = [];
  if (ev.location) subs.push(`<span>${icon('pin')}${esc(ev.location)}</span>`);
  if (ev.reminder && ev.reminder !== 'none') subs.push(`<span>${icon('bell')}${esc(reminderLabel(ev.reminder))}</span>`);
  if (ev.notes) subs.push(`<span>${icon('info')}${esc(ev.notes)}</span>`);
  return `<button class="event-row" type="button" data-ev-id="${ev.id}">
    <span class="event-rail" style="background:${ev.color || '#6366f1'}"></span>
    <span class="event-time">${timeHtml}</span>
    <span class="event-main">
      <span class="event-title" style="display:block">${esc(ev.title)}</span>
      ${subs.length ? `<span class="event-sub">${subs.join('')}</span>` : ''}
    </span>
  </button>`;
}

function dayTaskRowHTML(t) {
  const today = todayISO();
  const late = !t.done && t.due && t.due < today;
  return `<div class="event-row day-task">
    <button class="task-check ${t.done ? 'done' : ''}" type="button" data-task-toggle="${t.id}" aria-label="${t.done ? 'Reabrir' : 'Concluir'}">${icon('check')}</button>
    <button class="event-main" type="button" data-task-edit="${t.id}" style="text-align:left">
      <span class="event-title" style="display:block${t.done ? ';text-decoration:line-through;color:var(--muted)' : ''}">${esc(t.title)}</span>
      <span class="event-sub">
        <span>${icon('clock')}${t.time ? esc(t.time) + ' · ' : ''}${t.done ? 'Concluída' : late ? 'Atrasada' : 'Tarefa'}</span>
        ${t.priority === 'high' ? `<span>${icon('flag')}Prioridade alta</span>` : ''}
      </span>
    </button>
  </div>`;
}

function onAgendaClick(e) {
  const dayBtn = e.target.closest('[data-ag-day]');
  if (dayBtn) {
    state.agDay = dayBtn.dataset.agDay;
    renderAgenda();
    return;
  }
  const toggle = e.target.closest('[data-task-toggle]');
  if (toggle) { toggleTask(toggle.dataset.taskToggle); return; }

  const taskEdit = e.target.closest('[data-task-edit]');
  if (taskEdit) { openTaskSheet(taskEdit.dataset.taskEdit); return; }

  const evBtn = e.target.closest('[data-ev-id]');
  if (evBtn) { openEventSheet(evBtn.dataset.evId); return; }

  if (e.target.closest('[data-ag-rules]')) { openRulesSheet(); return; }

  const act = e.target.closest('[data-ag-act]');
  if (!act) return;
  const a = act.dataset.agAct;
  if (a === 'prev' || a === 'next') {
    const day = Number(state.agDay.slice(-2)) || 1;
    state.agMonth = monthAdd(state.agMonth, a === 'prev' ? -1 : 1);
    state.agDay = clampDay(state.agMonth, day);
    renderAgenda();
  }
  else if (a === 'today') { state.agMonth = currentMonth(); state.agDay = todayISO(); renderAgenda(); }
  else if (a === 'new') openEventSheet({ date: state.agDay });
  else if (a === 'new-day') openEventSheet({ date: state.agDay });
}

function openEventSheet(arg) {
  const existing = typeof arg === 'string' ? db.events.find((ev) => ev.id === arg) : null;
  const defaultDate = existing ? existing.date : (arg && arg.date && isValidDateISO(arg.date) ? arg.date : (state.agDay || todayISO()));
  const form = { color: existing ? (existing.color || EVENT_COLORS[0]) : EVENT_COLORS[0] };
  const REMINDERS = [['none', 'Sem lembrete'], ['at', 'Na hora'], ['10', '10 min antes'], ['30', '30 min antes'], ['60', '1 hora antes'], ['1440', '1 dia antes']];
  const currentReminder = existing && existing.reminder != null ? String(existing.reminder) : '30';

  openSheet(`
    ${sheetHead(existing ? 'Editar evento' : 'Novo evento')}
    <div class="form-row">
      <label class="field-label" for="ev-title">Título</label>
      <input class="input" id="ev-title" placeholder="Ex.: Reunião, consulta, aniversário" maxlength="70" value="${existing ? esc(existing.title) : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <label class="field-label" for="ev-date">Data</label>
      <input class="input" id="ev-date" type="date" value="${esc(defaultDate)}">
    </div>
    <div class="form-row two">
      <div><label class="field-label" for="ev-start">Início</label><input class="input" id="ev-start" type="time" value="${existing ? esc(existing.start || '') : ''}"></div>
      <div><label class="field-label" for="ev-end">Fim</label><input class="input" id="ev-end" type="time" value="${existing ? esc(existing.end || '') : ''}"></div>
    </div>
    <div class="form-row">
      <label class="field-label" for="ev-loc">Local</label>
      <input class="input" id="ev-loc" placeholder="Opcional" maxlength="60" value="${existing ? esc(existing.location || '') : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <span class="field-label">Lembrete</span>
      <div class="select-wrap"><select class="input" id="ev-rem">
        ${REMINDERS.map(([v, l]) => `<option value="${v}" ${currentReminder === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></div>
    </div>
    <div class="form-row">
      <span class="field-label">Cor</span>
      <div class="color-row" id="ev-colors">
        ${EVENT_COLORS.map((c) => `<button class="color-dot ${form.color === c ? 'active' : ''}" type="button" data-color="${c}" style="background:${c}" aria-label="Cor"></button>`).join('')}
      </div>
    </div>
    <div class="form-row">
      <label class="field-label" for="ev-notes">Observações</label>
      <textarea class="input" id="ev-notes" placeholder="Opcional" maxlength="300">${existing ? esc(existing.notes || '') : ''}</textarea>
    </div>
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="ev-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="ev-save">Salvar</button>
    </div>`, {
    onMount(sh) {
      sh.querySelector('#ev-colors').addEventListener('click', (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        form.color = b.dataset.color;
        $$('#ev-colors .color-dot', sh).forEach((x) => x.classList.toggle('active', x === b));
      });
      sh.querySelector('#ev-save').addEventListener('click', () => {
        const title = sh.querySelector('#ev-title').value.trim();
        if (!title) { toast('Digite um título para o evento'); return; }
        const dateVal = sh.querySelector('#ev-date').value;
        if (!isValidDateISO(dateVal)) { toast('Escolha uma data válida'); return; }
        const start = sh.querySelector('#ev-start').value;
        const end = sh.querySelector('#ev-end').value;
        if (start && end && end < start) { toast('O fim deve ser depois do início'); return; }
        const data = {
          title,
          date: dateVal,
          start,
          end,
          location: sh.querySelector('#ev-loc').value.trim(),
          notes: sh.querySelector('#ev-notes').value.trim(),
          color: form.color,
          reminder: sh.querySelector('#ev-rem').value,
          notified: false,
        };
        const eventId = existing ? existing.id : uid();
        performOperationalRecord('events',eventId,data,!!existing, () => {
        const ev = db.events.find(x=>x.id===eventId);
        if (nativeNotifications()) {
          scheduleNativeReminder(ev).then((ok) => {
            const current = db.events.find(x=>x.id===eventId);
            if (ok && current && JSON.stringify(current)===JSON.stringify(ev)) commitOperationalRecord('events',eventId,{notified:true},true);
          });
        }
        state.agMonth = monthKey(ev.date);
        state.agDay = ev.date;
        closeSheet(true);
        refresh();
        toast(existing ? 'Evento atualizado' : 'Evento salvo');
        });
      });
      const del = sh.querySelector('#ev-del');
      if (del) {
        del.addEventListener('click', () => {
          confirmSheet({
            title: 'Excluir evento',
            message: `Excluir "${existing.title}"?`,
            confirmLabel: 'Excluir',
            danger: true,
            onConfirm() {
              performRemoveOperationalRecord('events',existing.id, () => {
              cancelNativeReminder(existing.id);
              closeSheet(true);
              refresh();
              toast('Evento excluído');
              });
            },
          });
        });
      }
    },
  });
}
