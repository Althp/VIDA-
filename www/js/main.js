'use strict';

/* ============================================================
   Inicialização, navegação, FAB, lembretes e service worker
   ============================================================ */

const state = {
  tab: 'home',
  finTab: 'resumo',
  finMonth: currentMonth(),
  finCloseDate: todayISO(),
  agMonth: currentMonth(),
  agDay: todayISO(),
  taskFilter: 'open',
  txnFilter: 'all',
  txnSearch: '',
  txnAccount: '',
  txnCategory: '',
  txnFrom: '',
  txnTo: '',
  txnVisibleLimit: 60,
};

function renderCurrent() {
  if (typeof document === 'undefined') return;
  if (state.billSuccess) {
    const { label, kind } = state.billSuccess; state.billSuccess = null;
    toast(label + ' apenas registrada como efetivada. Nenhum lançamento foi criado.', { action: { label: 'Lançar movimentação', fn() { state.finTab = 'transacoes'; state.txnFilter = 'all'; switchTab('finance'); openTransactionSheet({ type: kind === 'receivable' ? 'income' : 'expense' }); } } });
  }
  if (state.tab === 'home') renderHome();
  else if (state.tab === 'finance') renderFinance();
  else if (state.tab === 'agenda') renderAgenda();
  else if (state.tab === 'tasks') renderTasks();
  else if (state.tab === 'assistant') renderAssistant();
}

function refresh() {
  if (typeof document === 'undefined') return;
  renderCurrent();
}

function switchTab(tab) {
  if (ISOLATED_V5_APP && tab!==state.tab && globalThis.VidaV5Panels?.canNavigate?.()===false) { toast('Salve ou descarte o rascunho antes de mudar de área'); return; }
  if (!['home', 'finance', 'agenda', 'tasks', 'assistant'].includes(tab)) tab = 'home';
  // Atalho de teclado: "N" na Agenda/Tarefas abre o formulário correspondente,
  // preservando uma data já selecionada; não afeta Início/Finanças/Assessor.
  if (!ISOLATED_V5_APP && state.tab === tab && tab === 'agenda') { openEventSheet({ date: state.agDay || todayISO() }); return; }
  if (!ISOLATED_V5_APP && state.tab === tab && tab === 'tasks' && typeof openTaskSheet === 'function') { openTaskSheet(); return; }
  state.tab = tab;
  haptic('light');
  if (typeof document === 'undefined') return;
  document.body.dataset.tab = tab;
  $$('.tab').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $$('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === tab));
  renderCurrent();
  if (tab !== 'assistant' && typeof window !== 'undefined') window.scrollTo(0, 0);
}

function openAddSheet() {
  haptic('light');
  const actions = [
    ['expense', 'Despesa', 'red', 'arrow-up-right'],
    ['income', 'Receita', 'green', 'arrow-down-left'],
    ['transfer', 'Transferência', 'blue', 'repeat'],
    ...(db.accounts.some(a=>a.type==='credit') ? [['card-payment', 'Pagar cartão', 'blue', 'card']] : []),
    ['event', 'Evento', 'blue', 'calendar-plus'],
    ['task', 'Tarefa', 'amber', 'check-square'],
    ['goal', 'Meta', 'green', 'target'],
    ['rule', 'Recorrência', 'amber', 'repeat'],
    ...(!ISOLATED_V5_APP?[['batch','Lançar em lote','blue','layers']]:[]),
  ];
  const favoriteIds = favoriteTemplateIds();
  const favoriteTemplates = db.transactionTemplates.filter(t=>favoriteIds.includes(t.id)).slice(0,6);
  openSheet(`${sheetHead('O que você quer adicionar?')}
    <div class="action-grid">
      ${actions.map(([k, label, color, ic]) => `<button class="action-btn" type="button" data-add="${k}"><span class="quick-ic ${color}">${icon(ic)}</span><span>${label}</span></button>`).join('')}
    </div>
    ${favoriteTemplates.length ? `<div class="form-row"><span class="field-label">Modelos favoritos</span><div class="chips">${favoriteTemplates.map(t=>`<button class="chip" type="button" data-add-template="${esc(t.id)}">${esc(t.description || catDisplay(t.categoryId,t.type).name)}</button>`).join('')}</div><button class="link-btn" type="button" data-add-templates>Ver todos os modelos</button></div>` : ''}`, {
    onMount(sh) {
      sh.addEventListener('click', (e) => {
        const favorite = e.target.closest('[data-add-template]');
        if (favorite) {
          if (db.transactionTemplates.some(t=>t.id===favorite.dataset.addTemplate)) openTransactionSheet({templateId:favorite.dataset.addTemplate});
          else toast('Modelo indisponível');
          return;
        }
        if (e.target.closest('[data-add-templates]')) { openTransactionTemplatesSheet(); return; }
        const b = e.target.closest('[data-add]');
        if (!b) return;
        const k = b.dataset.add;
        closeSheet(true);
        if (k === 'expense') openTransactionSheet({ type: 'expense' });
        else if (k === 'income') openTransactionSheet({ type: 'income' });
        else if (k === 'transfer') openTransactionSheet({ type: 'transfer' });
        else if (k === 'card-payment') openCardPaymentSheet();
        else if (k === 'event') openEventSheet({ date: state.agDay || todayISO() });
        else if (k === 'task') openTaskSheet();
        else if (k === 'goal') openGoalSheet();
        else if (k === 'rule') ISOLATED_V5_APP?openRuleSheet():openEnhancedRuleSheet();
        else if (k === 'batch') openBatchSheet();
      });
    },
  });
}

function checkReminders() {
  const now = Date.now();
  const due=[];
  for (const ev of db.events) {
    if (ev.notified || !ev.reminder || ev.reminder === 'none') continue;
    const at=eventReminderDate(ev),start=eventStartDate(ev);
    if(at&&start&&at.getTime()<=now&&start.getTime()+3600000>now) due.push(ev);
  }
  if(!due.length||!commitOperationalPlan(due.flatMap(ev=>VidaOperationalPlan.upsert(db,'events',ev.id,{notified:true},{edit:true})))) return;
  for(const ev of due) toast(`Lembrete: ${ev.title}${ev.start?' às '+ev.start:''}`,{duration:6000,action:{label:'Ver',fn(){state.agMonth=monthKey(ev.date);state.agDay=ev.date;switchTab('agenda')}}});

}

function bindImportFile() {
  const inp = document.getElementById('import-file');
  if (!inp) return;
  inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      inp.value = '';
      importDBText(text);
    };
    reader.readAsText(f);
  });
}

let swReg = null;
let updateNotified = false;

function reportUpdate(message, opts) {
  const status = document.getElementById('set-update-status');
  if (status) status.textContent = message;
  toast(message, opts);
}

// Consult the worker actually served by this app's origin. Unlike the GitHub
// branch, this is the published shell. Never use a cached or offline response.
async function readPublishedVersion() {
  const url = new URL('sw.js', location.href);
  url.searchParams.set('version-check', Date.now().toString());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url.href, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal
    });
    if (!response.ok) throw Error('Versão publicada indisponível');
    const source = await response.text();
    const version = source.match(/^const CACHE = 'vidaplus-(\d+\.\d+\.\d+(?:-rc\.\d+)?)';$/m)?.[1];
    if (!version) throw Error('Identificador de versão não reconhecido');
    return version;
  } finally {
    clearTimeout(timer);
  }
}

function promptNewVersion(force) {
  if (updateNotified && !force) return;
  updateNotified = true;
  reportUpdate('Atualização pronta. Salve os rascunhos, conclua a sincronização e feche todas as janelas do app antes de reabrir.', {duration:12000});
}

function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) promptNewVersion(false);
  });
  const start = () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      swReg = reg;
      if (reg.waiting) promptNewVersion(false);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) promptNewVersion(false);
        });
      });
    }).catch(() => {});
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !swReg) return;
    swReg.update().catch(() => {});
  });
}

function checkForUpdates(manual) {
  const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:');
  if (!hasSW) {
    if (manual) reportUpdate('Atualização automática disponível somente no navegador/PWA');
    return;
  }
  return navigator.serviceWorker.getRegistration().then(async (reg) => {
    if (!reg) {
      if (manual) reportUpdate('Atualização ainda não verificável. Aguarde a instalação do PWA e tente novamente.');
      return;
    }
    swReg = reg;
    if (reg.waiting) {
      promptNewVersion(manual);
      return;
    }
    if (navigator.onLine === false) {
      if (manual) reportUpdate('Sem conexão. Não foi possível verificar novas versões.');
      return;
    }
    await reg.update();
    if (reg.waiting) promptNewVersion(manual);
    else if (reg.installing) {
      if (manual) reportUpdate('Baixando atualização. Continue usando o app; aguarde o aviso de conclusão.');
    } else if (manual) {
      const published = await readPublishedVersion();
      // The worker may finish while the explicit network request runs.
      if (reg.waiting) { promptNewVersion(true); return; }
      if (reg.installing) { reportUpdate('Baixando atualização. Continue usando o app; aguarde o aviso de conclusão.'); return; }
      const cmp = driveCompareVersions(published, APP_VERSION);
      const versions = 'Em uso: ' + APP_VERSION + ' · Publicada: ' + published + '.';
      if (cmp === 0) reportUpdate(versions + ' Nenhuma atualização disponível.');
      else if (cmp > 0) reportUpdate(versions + ' Nova versão encontrada, mas ainda não está pronta. Preserve os dados e tente novamente.');
      else if (cmp < 0) reportUpdate(versions + ' O servidor está em versão anterior. Nenhuma reversão será iniciada.');
      else throw Error('Comparação de versão indisponível');
    }
  }).catch(() => {
    if (manual) reportUpdate('Não foi possível verificar a versão publicada. Versão em uso: ' + APP_VERSION + '. Tente novamente quando estiver conectado.');
  });
}

function renderProtectedBase() {
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '<main class="screen" style="padding:24px"><h1>Base protegida</h1><p>O formato local é incompatível ou não pôde ser lido. Nenhum dado será gravado nem sincronizado. Preserve a cópia original; não limpe o armazenamento.</p><button class="btn ghost" id="protected-export" type="button">Exportar original</button></main>';
  const button = document.getElementById('protected-export');
  const state = readLocalSchema();
  button.disabled = state.raw === null;
  if (state.corrupt && getRawAutoBackup()) {
    const restore=document.createElement('button');restore.className='btn ghost';restore.type='button';restore.textContent='Restaurar backup automático';
    button.after(restore);
    restore.onclick=()=>{if(window.confirm('Restaurar o backup? A cópia original corrompida será preservada.')){if(restoreAutoBackup()) toast('Backup restaurado. Feche e reabra o aplicativo.');}};
  }
  button.addEventListener('click', () => {
    const current = readLocalSchema();
    if (current.raw === null) return;
    const url = URL.createObjectURL(new Blob([current.raw],{type:'application/json'}));
    const link = document.createElement('a');
    link.href=url;link.download='vida-plus-base-original.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
}
// Aurora adaptive navigation is presentation-only. Reuse the existing Drive dialog.
function initAuroraMobile(tabbar) {
  if (tabbar && !tabbar.querySelector('.mobile-drive-tab')) {
    const drive = document.createElement('button');
    drive.type = 'button';
    drive.className = 'tab mobile-drive-tab';
    drive.setAttribute('aria-label', 'Abrir sincronização do Google Drive');
    drive.innerHTML = icon('cloud') + '<span>Drive</span>';
    drive.addEventListener('click', () => {
      if (typeof openDriveSyncSheet === 'function') openDriveSyncSheet();
    });
    tabbar.appendChild(drive);
  }
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const update = () => {
    const field = document.activeElement;
    const editing = field && field.matches('textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]), [contenteditable=true]');
    const keyboard = editing && Math.abs(vv.scale - 1) < 0.02 && window.innerHeight - vv.height > 120;
    if (keyboard) {
      root.style.setProperty('--mobile-vv-height', vv.height + 'px');
      root.style.setProperty('--mobile-vv-top', vv.offsetTop + 'px');
      root.setAttribute('data-mobile-keyboard', '');
    } else {
      root.removeAttribute('data-mobile-keyboard');
      root.style.removeProperty('--mobile-vv-height');
      root.style.removeProperty('--mobile-vv-top');
    }
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  document.addEventListener('focusin', update);
  document.addEventListener('focusout', () => requestAnimationFrame(update));
}

// Desktop shortcuts reuse the existing dialogs; no additional storage or writes.
function initAuroraDesktop() {
  const app = document.getElementById('app');
  const views = document.getElementById('views');
  if (ISOLATED_V5_APP || !app || !views || app.querySelector('.aurora-desktop-header')) return;
  const header = document.createElement('header');
  header.className = 'aurora-desktop-header';
  header.setAttribute('aria-label','Atalhos do Vida+');
  header.innerHTML = '<span class="aurora-desktop-brand">VIDA+</span><div class="aurora-desktop-actions">' +
    '<button class="btn ghost" type="button" data-desktop-action="search" aria-keyshortcuts="Control+K Meta+K">' + icon('search') + 'Buscar <kbd class="desktop-search-key">Ctrl/⌘ K</kbd></button>' +
    '<div class="aurora-desktop-sync"><small id="desktop-sync-last"></small><button class="btn ghost" type="button" data-desktop-action="sync" aria-keyshortcuts="Control+S Meta+S" aria-describedby="desktop-sync-last">' + icon('cloud') + 'Sincronizar</button></div>' +
    '<button class="btn ghost" type="button" data-desktop-action="shortcuts" aria-haspopup="dialog" aria-keyshortcuts="?">' + icon('list') + 'Atalhos <kbd class="desktop-search-key">?</kbd></button>' +
    '<button class="btn primary" type="button" data-desktop-action="add" aria-keyshortcuts="Control+N Meta+N">' + icon('plus') + 'Novo <kbd class="desktop-search-key">Ctrl/⌘ N</kbd></button></div>';
  const stamp = header.querySelector('#desktop-sync-last');
  stamp.textContent = typeof driveLastSyncLabel === 'function' ? driveLastSyncLabel() : 'Sincronização indisponível';
  header.addEventListener('click', e => {
    const button = e.target.closest('[data-desktop-action]');
    // Do not replace an existing dialog (which may contain an unsaved draft).
    if (!button || document.querySelector('#sheet-root .sheet')) return;
    if (button.dataset.desktopAction === 'search') openGlobalSearch();
    else if (button.dataset.desktopAction === 'sync' && typeof openDriveSyncSheet === 'function') openDriveSyncSheet();
    else if (button.dataset.desktopAction === 'add') openAddSheet();
    else if (button.dataset.desktopAction === 'shortcuts') openShortcutsSheet();
  });
  app.insertBefore(header, views);
  app.classList.add('aurora-desktop-ready');
  if (!document.body.dataset.keyboardReady) {
    document.body.dataset.keyboardReady = '1';
    document.addEventListener('keydown', onDesktopShortcutKeydown);
  }
}

// P26.6 — atalhos de teclado no PC. Nunca interceptam digitação, edição,
// diálogo aberto, rascunho protegido, repetição ou combinações do navegador.
function openShortcutsSheet() {
  if (document.querySelector('#sheet-root .sheet')) return;
  const rows = [
    ['?', 'Mostrar esta lista de atalhos'],
    ['1 a 5', 'Alternar entre Início, Finanças, Agenda, Tarefas e Assessor'],
    ['Control/⌘ K, /', 'Buscar no Vida+'],
    ['N ou Control/⌘ N', 'Abrir o menu de novo registro'],
    ['Control/⌘ S', 'Abrir a sincronização do Google Drive'],
    ['E', 'Novo lançamento (despesa) em Finanças'],
    ['I', 'Nova receita em Finanças'],
    ['B', 'Nova conta avulsa a pagar/receber em Finanças'],
    ['C', 'Personalizar indicadores e cartões no Início'],
    ['Esc', 'Fechar a janela ou diálogo atual'],
    ['Tab / Shift+Tab', 'Navegar pelos controles; o foco fica contido nas janelas'],
  ];
  openSheet(`${sheetHead('Atalhos de teclado')}
    <p class="sheet-lead">Disponíveis no computador quando você não está digitando em um campo. Respeitam janelas abertas, rascunhos e o modo protegido.</p>
    <dl class="shortcut-list">${rows.map(([keys, label]) => `<div class="shortcut-row"><dt><kbd>${esc(keys)}</kbd></dt><dd>${esc(label)}</dd></div>`).join('')}</dl>
    <p class="hint">Em Mac use ⌘ no lugar de Control. Atalhos não alteram nem substituem rascunhos.</p>
    <div class="form-actions"><button class="btn primary" type="button" data-close="1">Fechar</button></div>`, { onMount(sh) { sh.querySelector('[data-close]')?.focus(); } });
}
function desktopShortcutAllowed(e) {
  const app = document.getElementById('app');
  if (!app || app.hasAttribute('inert') || document.hidden) return false;
  if (document.querySelector('#sheet-root .sheet')) return false;
  const target = e.target;
  if (target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  // Modo protegido substitui toda a tela; não há atalhos funcionais.
  if (!document.getElementById('views') || document.getElementById('protected-export')) return false;
  return true;
}
function onDesktopShortcutKeydown(e) {
  if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey) return;
  if (!desktopShortcutAllowed(e)) return;
  const key = String(e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (e.ctrlKey && e.metaKey) return;
  // Combinações Ctrl/Cmd primeiro; não capturar combinações do navegador.
  if (mod) {
    if (e.shiftKey) return;
    if (key === 'k') { e.preventDefault(); openGlobalSearch(); return; }
    if (key === 'n') { e.preventDefault(); openAddSheet(); return; }
    if (key === 's') { if (typeof openDriveSyncSheet === 'function') { e.preventDefault(); openDriveSyncSheet(); } return; }
    return;
  }
  if (e.shiftKey) {
    if (e.key === '?') { e.preventDefault(); openShortcutsSheet(); }
    return;
  }
  if (key === 'n') { e.preventDefault(); openAddSheet(); return; }
  if (key === '/') { e.preventDefault(); openGlobalSearch(); return; }
  if (e.key === '?') { e.preventDefault(); openShortcutsSheet(); return; }
  if (/^[1-5]$/.test(e.key)) {
    e.preventDefault();
    switchTab(['home', 'finance', 'agenda', 'tasks', 'assistant'][Number(e.key) - 1]);
    return;
  }
  if (state.tab === 'finance') {
    if (key === 'b') { e.preventDefault(); state.finTab = 'contas'; renderFinance(); openBillSheet(); return; }
    if (key === 'e') { e.preventDefault(); state.finTab = 'transacoes'; openTransactionSheet({ type: 'expense' }); return; }
    if (key === 'i') { e.preventDefault(); state.finTab = 'transacoes'; openTransactionSheet({ type: 'income' }); return; }
  }
  if (state.tab === 'home' && key === 'c') { e.preventDefault(); openHomeLayoutSheet(); return; }
}

function init() {
  try { assertWritableLegacyStorage(); } catch (_) {
    renderProtectedBase(); registerServiceWorker(); return;
  }

  applyTheme();
  if (typeof materializeRules === 'function') materializeRules();
  const tabbar = document.getElementById('tabbar');
  if (tabbar) {
    tabbar.addEventListener('click', (e) => {
      const b = e.target.closest('.tab[data-tab]');
      if (b) switchTab(b.dataset.tab);
    });
  }
  initAuroraMobile(tabbar);
  initAuroraDesktop();
  const fab = document.getElementById('fab');
  if (fab) fab.addEventListener('click', openAddSheet);
  bindImportFile();
  switchTab('home');
  maybeOnboarding();
  checkReminders();
  setInterval(checkReminders, 30000);
  if (typeof driveInitAutomatic === 'function') driveInitAutomatic();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
  registerServiceWorker();
}

if (typeof document !== 'undefined' && !ISOLATED_V5_APP) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
