'use strict';

/* ============================================================
   Tarefas: lista com filtros, conclusão rápida e formulário
   ============================================================ */

function byDueAsc(a, b) {
  return `${a.due || '9999-99-99'} ${a.time || '99:99'}`.localeCompare(`${b.due || '9999-99-99'} ${b.time || '99:99'}`);
}

function toggleTask(id) {
  const t = db.tasks.find((x) => x.id === id);
  if (!t) return;
  const done = !t.done;
  performOperationalPlan(VidaOperationalPlan.taskToggle(db,id,Date.now()), receipt => {
  refresh();
  haptic(done ? 'success' : 'light');
  if (done) {
    toast('Tarefa concluída', {
      action: {
        label: 'Desfazer',
        fn() {
          performOperationalUndo(receipt, () => {
            if (commitOperationalRecord('tasks',id,{done:false,doneAt:null},true)) refresh();
          }, refresh);
        },
      },
    });
  }
  });
}

function renderTasks() {
  const el = document.getElementById('view-tasks');
  if (!el) return;
  el.innerHTML = tasksHTML();
  el.onclick = onTasksClick;
  el.onsubmit = onTasksSubmit;
}

function filteredTasks() {
  const today = todayISO();
  const f = state.taskFilter || 'open';
  if (f === 'done') {
    return db.tasks.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  }
  const open = db.tasks.filter((t) => !t.done);
  if (f === 'today') return open.filter((t) => t.due && t.due <= today).sort(byDueAsc);
  if (f === 'upcoming') return open.filter((t) => t.due && t.due > today).sort(byDueAsc);
  return open.sort(byDueAsc);
}

function taskItemHTML(t) {
  const today = todayISO();
  const late = !t.done && t.due && t.due < today;
  let dueBadge = '';
  if (t.due) {
    const cls = t.done ? 'gray' : late ? 'red' : t.due === today ? 'blue' : 'gray';
    dueBadge = `<span class="badge ${cls}">${icon('calendar')}${esc(humanDate(t.due))}${t.time ? ' ' + esc(t.time) : ''}</span>`;
  }
  const prio = t.priority === 'high'
    ? `<span class="badge red">${icon('flag')}Alta</span>`
    : t.priority === 'low' ? '<span class="badge gray">Baixa</span>' : '';
  return `<div class="task-item ${t.done ? 'done' : ''} ${t.priority === 'high' ? 'prio-high' : ''}">
    <button class="task-check ${t.done ? 'done' : ''}" type="button" data-task-toggle="${t.id}" aria-label="${t.done ? 'Reabrir tarefa' : 'Concluir tarefa'}">${icon('check')}</button>
    <button class="task-body" type="button" data-task-edit="${t.id}">
      <span class="task-title" style="display:block">${esc(t.title)}</span>
      ${dueBadge || prio ? `<span class="task-meta">${dueBadge}${prio}</span>` : ''}
      ${t.notes ? `<span class="task-note" style="display:block">${esc(t.notes)}</span>` : ''}
    </button>
    <button class="task-del" type="button" data-task-del="${t.id}" aria-label="Excluir tarefa">${icon('trash')}</button>
  </div>`;
}

function taskGroupHTML(title, list, cls = '') {
  if (!list.length) return '';
  return `<div class="task-group-title ${cls}">${esc(title)} (${list.length})</div>
    <div class="task-list">${list.map(taskItemHTML).join('')}</div>`;
}

function tasksHTML() {
  const today = todayISO();
  const f = state.taskFilter || 'open';
  const list = filteredTasks();
  const openAll = db.tasks.filter((t) => !t.done);
  const lateCount = openAll.filter((t) => t.due && t.due < today).length;
  const sub = openAll.length
    ? `${openAll.length} em aberto${lateCount ? ` · ${lateCount} atrasada${lateCount > 1 ? 's' : ''}` : ''}`
    : 'Tudo em dia';

  const filters = [['open', 'Abertas'], ['today', 'Hoje'], ['upcoming', 'Próximas'], ['done', 'Concluídas']];
  let body = '';

  if (!list.length) {
    const msg = f === 'done' ? 'Nenhuma tarefa concluída ainda.'
      : f === 'today' ? 'Nada para hoje. Aproveite o dia!'
        : f === 'upcoming' ? 'Sem tarefas futuras agendadas.'
          : 'Nenhuma tarefa em aberto. Adicione uma acima.';
    body = `<div class="card"><div class="empty compact">${icon('check-square')}<p>${msg}</p></div></div>`;
  } else if (f === 'done') {
    body = taskGroupHTML('Concluídas', list);
  } else if (f === 'today') {
    body = taskGroupHTML('Atrasadas', list.filter((t) => t.due < today), 'red') + taskGroupHTML('Hoje', list.filter((t) => t.due === today));
  } else if (f === 'upcoming') {
    body = taskGroupHTML('Próximas', list);
  } else {
    body = taskGroupHTML('Atrasadas', list.filter((t) => t.due && t.due < today), 'red')
      + taskGroupHTML('Hoje', list.filter((t) => t.due === today))
      + taskGroupHTML('Próximas', list.filter((t) => t.due && t.due > today))
      + taskGroupHTML('Sem data', list.filter((t) => !t.due));
  }

  return `
    <div class="page-head">
      <div>
        <p class="eyebrow">${icon('check-square')} Tarefas</p>
        <h1>O que fazer</h1>
        <p class="sub">${esc(sub)}</p>
      </div>
    </div>
    <form class="quick-add" id="quick-add-form" autocomplete="off">
      <input id="quick-task-input" placeholder="Adicionar tarefa rápida..." maxlength="100" aria-label="Nova tarefa">
      <button type="submit" aria-label="Adicionar tarefa">${icon('plus')}</button>
    </form>
    <div class="chips no-scrollbar">
      ${filters.map(([k, l]) => `<button class="chip ${f === k ? 'active' : ''}" type="button" data-task-filter="${k}">${l}</button>`).join('')}
    </div>
    <div class="section" style="margin-top:12px">${body}</div>`;
}

function onTasksClick(e) {
  const filterBtn = e.target.closest('[data-task-filter]');
  if (filterBtn) {
    state.taskFilter = filterBtn.dataset.taskFilter;
    renderTasks();
    return;
  }
  const toggle = e.target.closest('[data-task-toggle]');
  if (toggle) { toggleTask(toggle.dataset.taskToggle); return; }

  const edit = e.target.closest('[data-task-edit]');
  if (edit) { openTaskSheet(edit.dataset.taskEdit); return; }

  const del = e.target.closest('[data-task-del]');
  if (del) {
    const t = db.tasks.find((x) => x.id === del.dataset.taskDel);
    if (!t) return;
    confirmSheet({
      title: 'Excluir tarefa',
      message: `Excluir "${t.title}"?`,
      confirmLabel: 'Excluir',
      danger: true,
      onConfirm() {
        performRemoveOperationalRecord('tasks',t.id, () => {
          closeSheet(true);
          refresh();
          toast('Tarefa excluída');
        });
      },
    });
  }
}

function onTasksSubmit(e) {
  if (!e.target || e.target.id !== 'quick-add-form') return;
  e.preventDefault();
  const el = document.getElementById('view-tasks');
  const input = el ? el.querySelector('#quick-task-input') : null;
  if (!input) return;
  const title = input.value.trim();
  if (!title) return;
  const task = {
    id: uid(),
    title,
    notes: '',
    due: state.taskFilter === 'today' ? todayISO() : '',
    time: '',
    priority: 'med',
    done: false,
    createdAt: Date.now(),
  };
  performOperationalRecord('tasks',task.id,task,false, () => {
    refresh();
    const again = document.getElementById('quick-task-input');
    if (again) again.focus();
  });
}

function openTaskSheet(id) {
  const existing = id ? db.tasks.find((t) => t.id === id) : null;
  const form = { priority: existing ? existing.priority : 'med' };
  const PRIOS = [['low', 'Baixa'], ['med', 'Média'], ['high', 'Alta']];

  openSheet(`
    ${sheetHead(existing ? 'Editar tarefa' : 'Nova tarefa')}
    <div class="form-row">
      <label class="field-label" for="tk-title">Tarefa</label>
      <input class="input" id="tk-title" placeholder="Ex.: Pagar a conta de luz" maxlength="100" value="${existing ? esc(existing.title) : ''}" autocomplete="off">
    </div>
    <div class="form-row">
      <span class="field-label">Prioridade</span>
      <div class="type-seg" id="tk-prio" style="margin-bottom:0">
        ${PRIOS.map(([v, l]) => `<button class="type-btn ${form.priority === v ? 'active' : ''}" type="button" data-prio="${v}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="form-row two">
      <div>
        <label class="field-label" for="tk-due">Data</label>
        <input class="input" id="tk-due" type="date" value="${existing && existing.due ? esc(existing.due) : ''}">
      </div>
      <div>
        <label class="field-label" for="tk-time">Hora</label>
        <input class="input" id="tk-time" type="time" value="${existing && existing.time ? esc(existing.time) : ''}">
      </div>
    </div>
    <div class="form-row">
      <label class="field-label" for="tk-notes">Notas</label>
      <textarea class="input" id="tk-notes" placeholder="Opcional" maxlength="300">${existing ? esc(existing.notes || '') : ''}</textarea>
    </div>
    <div class="form-actions">
      ${existing ? `<button class="btn danger" type="button" id="tk-del" aria-label="Excluir">${icon('trash')}</button>` : ''}
      <button class="btn ghost" type="button" data-close="1">Cancelar</button>
      <button class="btn primary" type="button" id="tk-save">Salvar</button>
    </div>`, {
    onMount(sh) {
      sh.querySelector('#tk-prio').addEventListener('click', (e) => {
        const b = e.target.closest('[data-prio]');
        if (!b) return;
        form.priority = b.dataset.prio;
        $$('#tk-prio .type-btn', sh).forEach((x) => x.classList.toggle('active', x === b));
      });
      sh.querySelector('#tk-save').addEventListener('click', () => {
        const title = sh.querySelector('#tk-title').value.trim();
        if (!title) { toast('Digite o nome da tarefa'); return; }
        const dueRaw = sh.querySelector('#tk-due').value;
        const timeRaw = sh.querySelector('#tk-time').value;
        const data = {
          title,
          notes: sh.querySelector('#tk-notes').value.trim(),
          due: isValidDateISO(dueRaw) ? dueRaw : '',
          time: /^\d{2}:\d{2}$/.test(timeRaw) ? timeRaw : '',
          priority: form.priority,
        };
        if (existing) {
          performOperationalRecord('tasks',existing.id,data,true, () => {
            closeSheet(true);
            refresh();
            toast('Tarefa atualizada');
          });
        } else {
          const task = { id: uid(), ...data, done: false, createdAt: Date.now() };
          performOperationalRecord('tasks',task.id,task,false, receipt => {
          closeSheet(true);
          refresh();
          toast('Tarefa salva', {
            action: {
              label: 'Desfazer',
              fn() {
                performOperationalUndo(receipt, () => {
                  if (removeOperationalRecord('tasks',task.id)) refresh();
                }, refresh);
              },
            },
          });
          });
        }
      });
      const del = sh.querySelector('#tk-del');
      if (del) {
        del.addEventListener('click', () => {
          confirmSheet({
            title: 'Excluir tarefa',
            message: `Excluir "${existing.title}"?`,
            confirmLabel: 'Excluir',
            danger: true,
            onConfirm() {
              performRemoveOperationalRecord('tasks',existing.id, () => {
                closeSheet(true);
                refresh();
                toast('Tarefa excluída');
              });
            },
          });
        });
      }
    },
  });
}
