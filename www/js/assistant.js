'use strict';

/* ============================================================
   Assessor: chat com linguagem natural (pt-BR)
   ============================================================ */

const ASSISTANT_CHIPS = [
  'Gastei 45,90 no mercado',
  'Recebi 3000 de salário',
  'Reunião amanhã às 15h',
  'Lembrar de pagar aluguel dia 5',
  'Quanto gastei este mês?',
  'Qual meu saldo?',
  'Resumo do mês',
  ...(ISOLATED_V5_APP || typeof insightAssistantAnswer !== 'function' ? [] : ['Inteligência financeira','Qual meu patrimônio?']),
  'Ajuda',
];

function assistantPush(role, text, action) {
  const msg = { id: uid(), role, text, ts: Date.now() };
  if (action) msg.action = action;
  const commands=VidaOperationalPlan.upsert(db,'chat',msg.id,msg);
  if(db.chat.length>=120)for(const old of db.chat.slice(0,db.chat.length-119))commands.push(...VidaOperationalPlan.remove(db,'chat',old.id));
  return commitOperationalPlan(commands)?msg:null;
}

function assistantBriefingText() {
  const today = todayISO();
  const mk = currentMonth();
  const t = monthTotals(mk);
  const bal = totalBalance();
  const name = (db.settings.name || '').trim();
  const up = upcomingItems(7);
  const late = db.tasks.filter((k) => !k.done && k.due && k.due < today).length;
  const open = db.tasks.filter((k) => !k.done).length;

  const lines = [];
  lines.push(`${greeting()}${name ? ', ' + name : ''}! Aqui está o seu resumo de ${fmtDateLong(today)}:`);
  lines.push(`Saldo total: **${fmtMoney(bal)}** (${db.accounts.length} ${db.accounts.length === 1 ? 'conta' : 'contas'}).`);
  lines.push(`Neste mês: receitas **${fmtMoney(t.income)}** e despesas **${fmtMoney(t.expense)}**.`);
  if (up.length) {
    const first = up[0];
    const when = first.date === today ? 'hoje' : first.date === addDays(today, 1) ? 'amanhã' : humanDate(first.date);
    lines.push(`Próximos 7 dias: **${up.length}** ${up.length === 1 ? 'compromisso' : 'compromissos'}, começando por **${first.title}** ${when}${first.time ? ' às ' + first.time : ''}.`);
  } else {
    lines.push('Próximos 7 dias: nenhum compromisso agendado.');
  }
  lines.push(open ? `Tarefas: **${open}** em aberto${late ? ` (${late} atrasada${late > 1 ? 's' : ''})` : ''}.` : 'Tarefas: tudo em dia.');
  lines.push('Para registrar algo, escreva por exemplo "gastei 32,50 no almoço". Para dúvidas, pergunte "quanto gastei este mês?".');
  return lines.join('\n');
}

function ensureAssistantBriefing() {
  const today = todayISO();
  if (!db.chat.length || (db.meta && db.meta.lastBriefing !== today)) {
    if (!assistantPush('bot', assistantBriefingText())) return;
    if (db.meta) { const before=JSON.stringify(db);db.meta.lastBriefing=today;saveFinanceChange(before); }
  }
}

function chatDayLabel(ts) {
  const iso = toISO(new Date(ts));
  return humanDate(iso);
}

function assistantHTML() {
  let lastDay = '';
  const msgs = db.chat.map((m) => {
    const day = chatDayLabel(m.ts);
    let sep = '';
    if (day !== lastDay) { sep = `<div class="chat-day-sep">${esc(day)}</div>`; lastDay = day; }
    if (m.role === 'user') {
      return `${sep}<div class="msg user"><div class="msg-bubble">${esc(m.text)}</div></div>`;
    }
    let actionHtml = '';
    if (m.action) {
      actionHtml = `<button class="msg-undo ${m.action.undone ? 'undone' : ''}" type="button" data-undo="${m.id}" ${m.action.undone ? 'disabled' : ''}>${icon('undo')}${m.action.undone ? 'Desfeito' : esc(m.action.label || 'Desfazer')}</button>`;
    }
    return `${sep}<div class="msg bot"><span class="msg-avatar">${icon('sparkles')}</span><div class="msg-bubble">${formatRich(m.text)}${actionHtml}</div></div>`;
  }).join('');

  return `
    <div class="chat-scroll" id="chat-scroll">
      <div class="chat-inner" id="chat-inner">
        <div class="chat-head">
          <span class="chat-avatar">${icon('sparkles')}</span>
          <div class="chat-head-main">
            <div class="chat-title">Assessor</div>
            <div class="chat-sub">Finanças, agenda e tarefas por mensagem</div>
          </div>
          ${ISOLATED_V5_APP ? '<button class="link-btn" type="button" data-assistant-link>Associar pagamento</button>' : ''}
          <button class="icon-btn" type="button" data-chat-clear="1" aria-label="Limpar conversa">${icon('trash')}</button>
        </div>
        ${ISOLATED_V5_APP && !db.chat.length ? `<div class="msg bot"><span class="msg-avatar">${icon('sparkles')}</span><div class="msg-bubble">${formatRich(assistantBriefingText())}</div></div>` : ''}
        ${msgs}
      </div>
    </div>
    <div class="chat-inputbar">
      <div class="chat-inputbar-inner">
        <div class="chat-chips no-scrollbar">
          ${ASSISTANT_CHIPS.map((c) => `<button class="chat-chip" type="button" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <form class="chat-form" id="chat-form" autocomplete="off">
          <input id="chat-input" placeholder="Escreva uma mensagem..." maxlength="300" aria-label="Mensagem para o assessor">
          <button class="chat-send" type="submit" aria-label="Enviar">${icon('send')}</button>
        </form>
      </div>
    </div>`;
}

function scrollChat() {
  const sc = document.getElementById('chat-scroll');
  if (sc) sc.scrollTop = sc.scrollHeight;
}

function renderAssistant() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('view-assistant');
  if (!el) return;
  if (!ISOLATED_V5_APP) ensureAssistantBriefing();
  el.innerHTML = assistantHTML();
  el.onclick = onAssistantClick;
  el.onsubmit = onAssistantSubmit;
  scrollChat();
}

function onAssistantClick(e) {
  if(ISOLATED_V5_APP && e.target.closest('[data-assistant-link]')){globalThis.VidaV5Panels.associate();return;}
  const chip = e.target.closest('[data-chip]');
  if (chip) { sendChat(chip.dataset.chip); return; }

  const undo = e.target.closest('[data-undo]');
  if (undo) { undoAssistantAction(undo.dataset.undo); return; }

  if (e.target.closest('[data-chat-clear]')) {
    confirmSheet({
      title: 'Limpar conversa',
      message: 'Apagar todo o histórico do assessor? Seus lançamentos, eventos e tarefas não serão afetados.',
      confirmLabel: 'Limpar',
      danger: true,
      onConfirm() {
        if (ISOLATED_V5_APP) {
          if (db.chat.length) performOperationalPlan(db.chat.map(m=>({collection:'chat',action:'delete',id:m.id})),()=>{renderAssistant();toast('Conversa limpa');});
          return;
        }
        if (db.chat.length&&!commitOperationalPlan(db.chat.map(m=>({collection:'chat',action:'delete',id:m.id})))) return;
        ensureAssistantBriefing();
        renderAssistant();
        toast('Conversa limpa');
      },
    });
  }
}

function onAssistantSubmit(e) {
  if (!e.target || e.target.id !== 'chat-form') return;
  e.preventDefault();
  const input = document.getElementById('chat-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  sendChat(text);
}

function sendChat(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  if (ISOLATED_V5_APP) {
    try {
      const reply=assistantReply(clean,true);
      const commands=reply.commands||[];
      const user={id:uid(),role:'user',text:clean,ts:Date.now()};
      commands.push(...VidaOperationalPlan.upsert(db,'chat',user.id,user));
      commands.push(...assistantV5Message(reply.text,reply.action));
      performOperationalPlan(commands,()=>{
        renderAssistant();
        if (reply.financeDraft) openAssistantFinanceReview(reply.financeDraft);
      });
    } catch(e){toast(e.message);}
    return;
  }
  if (!assistantPush('user', clean)) return;
  const reply = assistantReply(clean);
  assistantPush('bot', reply.text, reply.action);
  renderAssistant();
  if (reply.action) refresh();
  if (reply.financeDraft) openAssistantFinanceReview(reply.financeDraft);
}

function assistantV5Message(text,action) {
  const msg={id:uid(),role:'bot',text,ts:Date.now()};
  if(action)msg.action={...action,revision:operationalAdapter.revision()+1};
  return VidaOperationalPlan.upsert(db,'chat',msg.id,msg);
}

function undoAssistantAction(msgId) {
  const msg = db.chat.find((m) => m.id === msgId);
  if (!msg || !msg.action || msg.action.undone) return;
  const a = msg.action;
  if (ISOLATED_V5_APP) {
    if(a.revision!==operationalAdapter?.revision()) {toast('Base alterada; revise o registro original antes de desfazer');return;}
    try{performOperationalPlan(VidaOperationalPlan.assistantUndo(db,msgId),()=>{renderAssistant();refresh();toast('Ação desfeita');});}
    catch(e){toast(e.message);}
    return;
  }
  try { if (!commitOperationalPlan(VidaOperationalPlan.assistantUndo(db,msgId))) return; }
  catch(e) { toast(e.message); return; }
  if(a.entity==='event') cancelNativeReminder(a.entityId);
  renderAssistant();
  refresh();
  toast('Ação desfeita');
}

/* ---------- dicionários de palavras-chave ---------- */

const CATEGORY_KEYWORDS = {
  'cat-food': ['mercado', 'supermercado', 'feira', 'hortifruti', 'padaria', 'pao', 'acougue', 'comida', 'almoco', 'jantar', 'lanche', 'restaurante', 'ifood', 'pizza', 'hamburguer', 'cafe', 'refeicao', 'delivery', 'lanchonete', 'sorvete', 'acai'],
  'cat-transport': ['uber', 'taxi', 'gasolina', 'combustivel', 'posto', 'onibus', 'metro', 'estacionamento', 'pedagio', 'passagem', 'transporte', 'cabify', 'bilhete'],
  'cat-home': ['aluguel', 'condominio', 'luz', 'energia', 'agua', 'internet', 'gas', 'faxina', 'diarista', 'reforma', 'moveis', 'moradia', 'manutencao'],
  'cat-health': ['farmacia', 'remedio', 'medico', 'consulta', 'exame', 'academia', 'dentista', 'plano de saude', 'saude', 'terapia', 'psicologo', 'laboratorio', 'vacina'],
  'cat-leisure': ['cinema', 'netflix', 'spotify', 'show', 'bar', 'cerveja', 'festa', 'jogo', 'streaming', 'assinatura', 'viagem', 'lazer', 'parque', 'balada', 'praia', 'hospedagem', 'ingresso'],
  'cat-edu': ['curso', 'livro', 'faculdade', 'escola', 'mensalidade', 'udemy', 'alura', 'educacao', 'apostila', 'material escolar'],
  'cat-shop': ['roupa', 'tenis', 'sapato', 'shopping', 'loja', 'amazon', 'mercado livre', 'compras', 'perfume', 'maquiagem', 'eletronico', 'acessorio'],
  'cat-bills': ['conta', 'boleto', 'fatura', 'cartao', 'celular', 'telefone', 'plano', 'imposto', 'iptu', 'ipva', 'seguro', 'divida', 'tv'],
};

const INCOME_KEYWORDS = {
  'cat-salary': ['salario', 'holerite', 'pagamento', 'folha', 'adiantamento'],
  'cat-freelance': ['freela', 'freelance', 'freelancer', 'servico', 'projeto', 'comissao', 'cliente'],
  'cat-invest': ['dividendo', 'dividendos', 'rendimento', 'juros', 'investimento', 'renda fixa'],
  'cat-gift': ['presente', 'mesada', 'bonus', 'bonificacao', 'reembolso', 'restituicao'],
};

const MONTH_WORDS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAY_WORDS = [['domingo', 0], ['segunda', 1], ['terca', 2], ['quarta', 3], ['quinta', 4], ['sexta', 5], ['sabado', 6]];

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(q, kw) {
  return new RegExp(`(?:^|[^a-z0-9])${escapeRe(kw)}(?:$|[^a-z0-9])`).test(q);
}

function defaultAccountId() {
  return db.accounts.length ? db.accounts[0].id : '';
}

/* ---------- extração de valor e título ---------- */

function pickAmount(text) {
  let t = ` ${normalizeText(text)} `;
  t = t.replace(/[!?;]+(\s|$)/g, '$1');
  t = t.replace(/\b(?:as|a)\s+\d{1,2}(?:\s*[:h]\s*\d{0,2})?(?:\s*h)?(?:\s*(?:horas?|hs))?(?=\s|$)/g, ' ');
  t = t.replace(/\b\d{1,2}\s*[:h]\s*\d{2}\b/g, ' ');
  t = t.replace(/\b\d{1,2}h\b/g, ' ');
  t = t.replace(/\bdia\s+\d{1,2}\b/g, ' ');
  t = t.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ');
  t = t.replace(/\b\d{1,2}\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/g, ' ');
  let m = t.match(/r\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (m) return parseMoney(m[1]);
  m = t.match(/(?:^|\s)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}|\d+\.\d{1,2})(?=\s|$)/);
  if (m) return parseMoney(m[1]);
  const all = [...t.matchAll(/(?:^|\s)(\d{1,6})(?=\s|$)/g)].map((x) => x[1]);
  const good = all.find((x) => !(x.length === 4 && /^(19|20)\d{2}$/.test(x)));
  return good ? parseMoney(good) : 0;
}

const LEAD_FILLERS = [
  /^(?:por favor[, ]+|pf[, ]+)?(?:me\s+)?(?:lembrar|lembra|lembre|lembrete)(?:\s+de)?\s+/i,
  /^(?:eu\s+)?n[aã]o\s+(?:esquecer|esque[cç]a|posso\s+esquecer)\s+de\s+/i,
  /^(?:eu\s+)?preciso\s+(?:de\s+)?/i,
  /^(?:eu\s+)?tenho\s+que\s+/i,
  /^(?:eu\s+)?devo\s+/i,
  /^(?:eu\s+)?(?:quero|queria|gostaria de)\s+/i,
  /^(?:adicionar|adicione|adiciona|criar|crie|cria|anotar|anote|anota|colocar|coloque|registrar|registre|nova|novo)\s+(?:uma?\s+|o\s+|a\s+)?(?:nova?\s+)?(?:tarefa|evento|compromisso|lembrete|meta|orcamento|limite|lancamento|despesa|receita|gasto|conta)\b(?:\s+de|\s+para|\s*:)?\s*/i,
  /^(?:tenho|terei|vou ter)\s+/i,
  /^(?:agendar|agende|marcar|marque|marcado|agendado)\s+/i,
  /^(?:evento|compromisso|lembrete|tarefa)\s*[:\-]\s*/i,
];

function stripLeadFillers(s) {
  let out = String(s || '').trim();
  let guard = 0;
  while (guard++ < 6) {
    let changed = false;
    for (const re of LEAD_FILLERS) {
      const n = out.replace(re, '');
      if (n !== out && n.trim()) { out = n.trim(); changed = true; }
    }
    if (!changed) break;
  }
  return out;
}

function cleanTitle(text, kind = 'expense') {
  let s = ` ${stripLeadFillers(text)} `;
  s = s.replace(/\br\$\s*\d[\d.,]*/gi, ' ');
  s = s.replace(/\b\d+(?:[.,]\d{1,2})?\s*(?:reais|real|pilas?|contos?)\b/gi, ' ');
  s = s.replace(/(^|\s)(?:às|as|a)\s+\d{1,2}(?:\s*[:h]\s*\d{0,2})?\s*(?:horas?|hs)?(?=\s|$)/gi, ' ');
  s = s.replace(/\b\d{1,2}\s*[:h]\s*\d{0,2}\b/gi, ' ');
  s = s.replace(/\b(?:no\s+|dia\s+)\d{1,2}(?:\s+de\s+[a-zç]+)?(?:\s+de\s+\d{4})?\b/gi, ' ');
  s = s.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ');
  s = s.replace(/(^|\s)(?:depois\s+de\s+amanhã|depois\s+de\s+amanha|semana\s+que\s+vem|próxima\s+semana|proxima\s+semana|semana\s+passada|deste\s+mês|deste\s+mes|este\s+mês|este\s+mes|esse\s+mês|esse\s+mes|nesse\s+mês|nesse\s+mes|mês\s+que\s+vem|mes\s+que\s+vem|hoje|amanhã|amanha|ontem)(?=\s|$)/gi, ' ');
  s = s.replace(/\b(?:próxima|proxima|próximo|proximo|na|no)\s+(?=(?:segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo))/gi, ' ');
  s = s.replace(/\b(?:segunda|terça|terca|quarta|quinta|sexta)(?:\s*-?\s*feira)?\b|\b(?:sábado|sabado|domingo)\b/gi, ' ');
  s = s.replace(/(^|\s)(?:de|pela|na|à|a)\s+(?:manhã|manha|tarde|noite|madrugada)\b/gi, ' ');
  s = s.replace(/\b(?:janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/gi, ' ');
  s = s.replace(/\b(?:conta fixa|receita fixa|todo dia|todo mês|todo mes|toda semana|recorrente|mensal|fixa|fixo|todo)\b/gi, ' ');
  s = s.replace(/\b\d{1,2}\s*x(?=\s|$)/gi, ' ');
  s = s.replace(/\b(?:vezes|parcelas?|parcelad[oa]|em\s+parcelas)\b/gi, ' ');
  s = s.replace(/\b(?:reais|real|r\$)\b/gi, ' ');
  s = s.replace(/(^|\s)\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?(?=\s|$)/g, ' ');
  s = s.replace(/(^|\s)\d+(?:[.,]\d{1,2})?(?=\s|$)/g, ' ');
  const verbs = {
    expense: /^\s*(?:eu\s+)?(?:gastei|gaste|gasto|gastar|paguei|pague|pago|pagar|comprei|compre|compro|comprar|torrei|saiu|sai)\b\s*/i,
    income: /^\s*(?:eu\s+)?(?:recebi|receba|recebo|receber|ganhei|ganhe|ganho|ganhar|entrou|entra|entrar|caiu|cai|vendi|venda|vender|me\s+pagaram|pagaram)\b\s*/i,
    event: /^\s*(?:evento|compromisso)\b\s*[:\-]?\s*/i,
    task: /^\s*(?:tarefa|lembrete)\b\s*[:\-]?\s*/i,
    goal: /^\s*(?:meta|objetivo)\b\s*/i,
  };
  if (verbs[kind]) s = s.replace(verbs[kind], ' ');
  if (kind === 'expense' || kind === 'income') {
    s = s.replace(/\s+/g, ' ').trim();
    let guard = 0;
    while (guard++ < 4) {
      const n = s.replace(/^(?:no|na|em|de|do|da|com|para|pra|pro|pras|pros|por|pelo|pela|pelos|pelas|ao|aos|o|a|os|as|um|uma|uns|umas)\s+/i, '');
      if (n === s) break;
      s = n;
    }
  }
  s = s.replace(/\s+/g, ' ').trim();
  let guard = 0;
  while (guard++ < 4) {
    const n = s.replace(/[\s,;:\-–—]+(?:no|na|em|de|do|da|com|para|pra|pro|por|e|a|o|as|os|ao|ate|até|às)$/i, '').trim();
    if (n === s) break;
    s = n;
  }
  s = s.replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, '').replace(/\s+/g, ' ').trim();
  return s ? capitalize(s) : '';
}

/* ---------- categorias por palavras-chave ---------- */

function keywordCat(id, type) {
  const direct = getCategory(id);
  if (direct) return direct;
  const def = DEFAULT_CATEGORIES.find((c) => c.id === id);
  if (!def) return null;
  const byName = findCategoryByName(def.name, type);
  if (byName) return byName;
  return type === 'expense' ? fallbackCategory('expense') : fallbackCategory('income');
}

function matchCategoryQuery(text, type) {
  const q = ` ${normalizeText(text)} `;
  const cats = db.categories.filter((c) => c.type === type).slice().sort((a, b) => b.name.length - a.name.length);
  for (const c of cats) {
    const n = normalizeText(c.name);
    if (n && hasWord(q, n)) return c;
  }
  return null;
}

function findKeywordInText(text, type) {
  const q = ` ${normalizeText(text)} `;
  const map = type === 'income' ? INCOME_KEYWORDS : CATEGORY_KEYWORDS;
  for (const kws of Object.values(map)) {
    for (const kw of kws) {
      if (hasWord(q, kw)) return kw;
    }
  }
  return '';
}

function guessCategory(text, type) {
  const q = ` ${normalizeText(text)} `;
  const map = type === 'income' ? INCOME_KEYWORDS : CATEGORY_KEYWORDS;
  for (const [cid, kws] of Object.entries(map)) {
    for (const kw of kws) {
      if (hasWord(q, kw)) {
        const cat = keywordCat(cid, type);
        if (cat) return cat.id;
      }
    }
  }
  const fb = fallbackCategory(type);
  return fb ? fb.id : null;
}

/* ---------- datas e horas em linguagem natural ---------- */

function monthNameIndex(norm) {
  for (let i = 0; i < MONTH_WORDS.length; i++) {
    if (new RegExp(`\\b${MONTH_WORDS[i]}\\b`).test(norm)) return i;
  }
  return -1;
}

function parseDateTime(text, opts = {}) {
  const s = ` ${normalizeText(text)} `;
  const today = todayISO();
  const now = new Date();
  let date = '';
  let time = '';
  let hasTime = false;
  let dayNum = 0;
  let monthNum = 0;
  let explicit = false;
  let m;

  if (/\bmeio[- ]dia\b/.test(s)) { time = '12:00'; hasTime = true; }
  else if (/\bmeia[- ]noite\b/.test(s)) { time = '00:00'; hasTime = true; }
  if (!hasTime) {
    m = s.match(/(?:^|\s)(?:as|a|@|por volta das?)\s*(\d{1,2})(?:\s*[:h]\s*(\d{2}))?(?:\s*h)?(?:\s*(?:horas?|hs))?(?=\s|$)/);
    if (!m) m = s.match(/(?:^|\s)(\d{1,2})\s*[:h]\s*(\d{2})(?=\s|$)/);
    if (!m) m = s.match(/(?:^|\s)(\d{1,2})\s*h(?=\s|$)/);
    if (m) {
      const hh = Number(m[1]);
      const mi = m[2] ? Number(m[2]) : 0;
      if (hh >= 0 && hh <= 23 && mi >= 0 && mi <= 59) {
        time = `${pad2(hh)}:${pad2(mi)}`;
        hasTime = true;
      }
    }
  }

  if (/\bdepois de amanha\b/.test(s)) { date = addDays(today, 2); explicit = true; }
  else if (/\bsemana que vem\b|\bproxima semana\b/.test(s)) { date = addDays(today, 7); explicit = true; }
  else if (/\bamanha\b/.test(s)) { date = addDays(today, 1); explicit = true; }
  else if (/\bhoje\b/.test(s)) { date = today; explicit = true; }
  else if (/\bontem\b/.test(s)) { date = addDays(today, -1); explicit = true; }

  if (!explicit) {
    for (const [word, dow] of WEEKDAY_WORDS) {
      if (new RegExp(`\\b${word}(?:-feira)?\\b`).test(s)) {
        let diff = (dow - weekdayIndex(today) + 7) % 7;
        if (diff === 0 && (opts.future || /\bproxima?\b/.test(s))) diff = 7;
        date = addDays(today, diff);
        explicit = true;
        break;
      }
    }
  }

  if (!explicit) {
    m = s.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/);
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
      dayNum = Number(m[1]);
      monthNum = Number(m[2]);
    } else {
      const mm = s.match(/\b(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
      const dm = s.match(/\bdia\s+(\d{1,2})(?:\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))?\b/);
      if (mm) {
        dayNum = Number(mm[1]);
        monthNum = MONTH_WORDS.indexOf(mm[2]) + 1;
      } else if (dm) {
        dayNum = Number(dm[1]);
        if (dm[2]) monthNum = MONTH_WORDS.indexOf(dm[2]) + 1;
      } else {
        const pm = s.match(/\b(?:em|de|ate|no|na|para|durante|desde)\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
        if (pm) monthNum = MONTH_WORDS.indexOf(pm[1]) + 1;
      }
    }
    if (dayNum || monthNum) {
      const y0 = now.getFullYear();
      let y = y0;
      let mo = monthNum || (now.getMonth() + 1);
      let iso = `${y}-${pad2(mo)}-${pad2(Math.min(dayNum || daysInMonth(`${y}-${pad2(mo)}`), daysInMonth(`${y}-${pad2(mo)}`)))}`;
      if (opts.future && iso < today) {
        if (monthNum) {
          y += 1;
          iso = `${y}-${pad2(mo)}-${pad2(Math.min(dayNum || daysInMonth(`${y}-${pad2(mo)}`), daysInMonth(`${y}-${pad2(mo)}`)))}`;
        } else {
          iso = clampDay(monthAdd(currentMonth(), 1), dayNum || 1);
        }
      } else if (opts.past && iso > today) {
        if (monthNum) {
          y -= 1;
          iso = `${y}-${pad2(mo)}-${pad2(Math.min(dayNum || daysInMonth(`${y}-${pad2(mo)}`), daysInMonth(`${y}-${pad2(mo)}`)))}`;
        } else {
          iso = clampDay(monthAdd(currentMonth(), -1), dayNum || 1);
        }
      }
      date = iso;
      explicit = true;
    }
  }

  return { date, time, hasDate: !!date, hasTime };
}

function parsePeriod(text) {
  const s = ` ${normalizeText(text)} `;
  const today = todayISO();
  const mk = currentMonth();
  const yNow = new Date().getFullYear();
  const monthFull = (mki) => ({ from: `${mki}-01`, to: `${mki}-${pad2(daysInMonth(mki))}`, label: `de ${monthLabel(mki).toLowerCase()}` });
  const dayR = (iso, label) => ({ from: iso, to: iso, label });

  if (/\bano passado\b/.test(s)) return { from: `${yNow - 1}-01-01`, to: `${yNow - 1}-12-31`, label: 'do ano passado' };
  if (/\b(?:este|esse|nesse|deste)\s+ano\b/.test(s)) return { from: `${yNow}-01-01`, to: `${yNow}-12-31`, label: 'deste ano' };
  if (/\bmes passado\b/.test(s)) return { ...monthFull(monthAdd(mk, -1)), label: 'do mês passado' };
  if (/\b(?:este|esse|nesse|deste|do)\s+mes\b/.test(s)) return { from: `${mk}-01`, to: `${mk}-${pad2(daysInMonth(mk))}`, label: 'deste mês' };
  if (/\bsemana passada\b/.test(s)) { const st = addDays(today, -weekdayIndex(today) - 7); return { from: st, to: addDays(st, 6), label: 'da semana passada' }; }
  if (/\b(?:esta|essa|nessa|desta)\s+semana\b/.test(s)) { const st = addDays(today, -weekdayIndex(today)); return { from: st, to: addDays(st, 6), label: 'desta semana' }; }
  if (/\bontem\b/.test(s)) return dayR(addDays(today, -1), 'de ontem');
  if (/\bhoje\b/.test(s)) return dayR(today, 'de hoje');
  if (/\bamanha\b/.test(s)) return dayR(addDays(today, 1), 'de amanhã');
  const ud = s.match(/\bultimos?\s+(\d{1,3})\s+dias?\b/);
  if (ud) { const n = Math.max(1, Number(ud[1])); return { from: addDays(today, -(n - 1)), to: today, label: `dos últimos ${n} dias` }; }
  if (/\bultimos?\s+dias\b|\bultima semana\b/.test(s)) return { from: addDays(today, -6), to: today, label: 'dos últimos 7 dias' };
  const mi = monthNameIndex(s);
  if (mi >= 0) {
    let y = yNow;
    let mki = `${y}-${pad2(mi + 1)}`;
    if (mki > mk) { y -= 1; mki = `${y}-${pad2(mi + 1)}`; }
    return monthFull(mki);
  }
  return null;
}

function isQuestion(q) {
  if (/\?$/.test(q)) return true;
  return /^(quanto|quantos|quantas|qual|quais|quando|onde|como|quem|cade|resumo|mostra|mostrar|me mostra|me diz|tem algo|tenho algo|o que|minhas?|meus?)\b/.test(q);
}

function helpText() {
  return [
    '**O que eu sei fazer:**',
    '- Registrar despesas e receitas: "gastei 45,90 no mercado", "recebi 3.000 de salário".',
    '- Compra parcelada: "comprei o tênis por 100 em 3x no cartão" (confirme o total).',
    '- Pagamento parcial ou antecipado: "paguei R$ 300 da fatura do cartão Nubank"; escolha a conta pagadora e confirme.',
    '- Apagar o último lançamento: "apaga o último gasto".',
    '- Agendar eventos: "reunião amanhã às 15h", "consulta dia 20 às 10h".',
    '- Criar tarefas: "lembrar de pagar aluguel dia 5".',
    '- Criar metas: "meta de 5.000 para viagem".',
    '- Definir orçamento: "orçamento de 500 para alimentação".',
    '- Conta fixa: "conta fixa de 1200 todo dia 5".',
    '- Perguntar: "quanto gastei este mês?", "quanto gastei com lazer?", "qual meu saldo?", "o que tenho amanhã?".',
    ...(!ISOLATED_V5_APP && typeof insightAssistantAnswer==='function' ? ['- Inteligência: “qual meu patrimônio?”, “gastos recorrentes”, “alertas financeiros” e “comparar despesas”.'] : []),
  ].join('\n');
}

function expenseBreakdown(list, max = 3) {
  const map = new Map();
  for (const t of list) map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amount);
  const total = [...map.values()].reduce((s, v) => s + v, 0) || 1;
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([cid, v]) => ({ cat: catDisplay(cid, 'expense'), total: v, pct: Math.round((v / total) * 100) }));
}

function answerQuestion(q, raw) {
  const today = todayISO();
  const mk = currentMonth();
  const mkStart = `${mk}-01`;
  const mkEnd = `${mk}-${pad2(daysInMonth(mk))}`;
  const defPeriod = { from: mkStart, to: mkEnd, label: 'deste mês' };

  if (/\b(contas? fixas?|receitas? fixas?|fixos|recorrentes?)\b/.test(q)) {
    if (!db.rules.length) return 'Você ainda não cadastrou contas fixas. Ex.: "conta fixa de 1200 de aluguel todo dia 5".';
    const active = db.rules.filter((r) => ISOLATED_V5_APP?r.active:VidaRecurringV4.enabled(r));
    const occurrences=ruleOccurrencesBetween(mkStart,mkEnd);
    const exp=occurrences.filter(o=>o.rule.type==='expense').reduce((sum,o)=>sum+o.rule.amount,0);
    const inc=occurrences.filter(o=>o.rule.type==='income').reduce((sum,o)=>sum+o.rule.amount,0);
    const lines = [`Você tem **${active.length}** ${active.length === 1 ? 'recorrência ativa' : 'recorrências ativas'}:`];
    active.slice(0, 8).forEach((r) => lines.push(`- ${r.description || catDisplay(r.categoryId, r.type).name}: ${fmtMoney(r.amount)} · ${!ISOLATED_V5_APP&&VidaRecurringV4.config(r)?recurringFrequency[r.schedule.frequency]:'todo dia '+r.day}`));
    if (active.length > 8) lines.push(`- e mais ${active.length - 8}...`);
    lines.push(`Total previsto no mês: **${fmtMoney(exp)}** em contas fixas${inc > 0 ? ` e **${fmtMoney(inc)}** em receitas fixas` : ''}.`);
    return lines.join('\n');
  }

  if (/\b(saldo|quanto (dinheiro )?tenho|minhas contas|como estao (as )?contas|quanto tem na conta)\b/.test(q)) {
    const lines = [`Seu saldo total é **${fmtMoney(totalBalance())}**.`];
    db.accounts.slice(0, 6).forEach((a) => lines.push(`- ${a.name}: ${fmtMoney(accountBalance(a))}`));
    return lines.join('\n');
  }

  if (/\b(resumo|balanco|como estou|como foi o mes|como esta o mes)\b/.test(q)) {
    const per = parsePeriod(raw) || defPeriod;
    const list = db.transactions.filter((t) => t.date >= per.from && t.date <= per.to);
    let inc = 0;
    let exp = 0;
    for (const t of list) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; }
    const lines = [`Resumo ${per.label}:`];
    lines.push(`Receitas: **${fmtMoney(inc)}**`);
    lines.push(`Despesas: **${fmtMoney(exp)}**`);
    lines.push(`Resultado: **${fmtMoney(inc - exp)}**`);
    const top = expenseBreakdown(list.filter((t) => t.type === 'expense'), 1);
    if (top.length) lines.push(`Maior gasto: **${top[0].cat.name}** (${fmtMoney(top[0].total)} · ${top[0].pct}%).`);
    if (per.label === 'deste mês' || (!parsePeriod(raw) && per.from === mkStart)) {
      const bs = budgetSummary(mk);
      if (bs.rows.length) lines.push(`Orçamento: ${bs.pct}% usado (${fmtMoney(bs.spent)} de ${fmtMoney(bs.budget)}).`);
      else if (inc > 0) lines.push(`Você guardou **${Math.round(((inc - exp) / inc) * 100)}%** das receitas.`);
    }
    return lines.join('\n');
  }

  if (/\b(orcamentos?|limites?|limite de gastos)\b/.test(q)) {
    const sum = budgetSummary(mk);
    if (!sum.rows.length) return 'Você ainda não definiu limites por categoria. Peça algo como "orçamento de 500 para alimentação".';
    const lines = [`Orçamentos deste mês: **${fmtMoney(sum.spent)}** de **${fmtMoney(sum.budget)}** (${sum.pct}%).`];
    sum.rows.slice(0, 6).forEach((r) => lines.push(`- ${r.cat.name}: ${fmtMoney(r.spent)} / ${fmtMoney(r.budget)} (${r.pct}%)${r.status === 'over' ? ' — estourado' : r.status === 'warn' ? ' — atenção' : ''}`));
    if (sum.rows.length > 6) lines.push(`- e mais ${sum.rows.length - 6} categorias...`);
    return lines.join('\n');
  }

  if (/\b(metas?|objetivos?)\b/.test(q)) {
    if (!db.goals.length) return 'Você ainda não tem metas. Crie uma com "meta de 5.000 para viagem".';
    const asked = db.goals
      .filter((g) => normalizeText(g.name) && normalizeText(g.name) !== 'meta')
      .slice()
      .sort((a, b) => b.name.length - a.name.length)
      .find((g) => hasWord(q, normalizeText(g.name)));
    if (asked) {
      const pct = asked.target > 0 ? Math.min(100, Math.round((asked.saved / asked.target) * 100)) : 0;
      const falta = Math.max(0, asked.target - asked.saved);
      if (falta > 0) {
        return `Meta **${asked.name}**: você já guardou **${fmtMoney(asked.saved)}** de ${fmtMoney(asked.target)} (${pct}%). Faltam **${fmtMoney(falta)}**${asked.deadline ? ` até ${humanDate(asked.deadline)}` : ''}.`;
      }
      return `A meta **${asked.name}** foi concluída! Você guardou ${fmtMoney(asked.saved)} de ${fmtMoney(asked.target)}.`;
    }
    const lines = ['Suas metas:'];
    db.goals.slice(0, 6).forEach((g) => {
      const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
      const falta = Math.max(0, g.target - g.saved);
      lines.push(`- **${g.name}**: ${fmtMoney(g.saved)} de ${fmtMoney(g.target)} (${pct}%)${falta > 0 ? ` — faltam ${fmtMoney(falta)}` : ' — concluída'}${g.deadline ? `, até ${humanDate(g.deadline)}` : ''}`);
    });
    if (db.goals.length > 6) lines.push(`- e mais ${db.goals.length - 6} metas...`);
    return lines.join('\n');
  }

  if (/\b(minhas? tarefas?|tarefas?|afazeres|a fazer|o que (eu )?(tenho que |preciso )?fazer|pendencias?|pendentes?)\b/.test(q)) {
    const wantDone = /\b(concluidas|feitas|terminadas)\b/.test(q);
    const onlyLate = /\batrasad/.test(q);
    const onlyToday = /\bhoje\b/.test(q);
    let list = db.tasks.filter((t) => (wantDone ? t.done : !t.done));
    if (onlyLate) list = list.filter((t) => t.due && t.due < today);
    else if (onlyToday) list = list.filter((t) => t.due && t.due <= today);
    list.sort(wantDone ? (a, b) => (b.doneAt || 0) - (a.doneAt || 0) : byDueAsc);
    if (!list.length) {
      if (wantDone) return 'Nenhuma tarefa concluída ainda.';
      if (onlyLate) return 'Você não tem tarefas atrasadas.';
      if (onlyToday) return 'Nada para hoje. Aproveite o dia!';
      return 'Nenhuma tarefa em aberto. Tudo em dia!';
    }
    const lines = [wantDone ? `Você tem **${list.length}** ${list.length === 1 ? 'tarefa concluída' : 'tarefas concluídas'}:` : `Você tem **${list.length}** ${list.length === 1 ? 'tarefa em aberto' : 'tarefas em aberto'}:`];
    list.slice(0, 8).forEach((t) => lines.push(`- ${t.title}${t.due ? ` — ${humanDate(t.due)}${t.due < today && !t.done ? ' (atrasada)' : ''}` : ''}`));
    if (list.length > 8) lines.push(`- e mais ${list.length - 8} tarefas...`);
    return lines.join('\n');
  }

  if (/\b(agenda|compromissos?|eventos?|o que (eu )?tenho|tenho algo|meus? eventos?|minha agenda|que dia|horarios?)\b/.test(q)) {
    const per = parsePeriod(raw) || { from: today, to: addDays(today, 6), label: 'nos próximos 7 dias' };
    const items = [];
    db.events.filter((ev) => ev.date >= per.from && ev.date <= per.to).forEach((ev) => items.push({ date: ev.date, time: ev.start || '', title: ev.title, tag: 'evento' }));
    db.tasks.filter((t) => !t.done && t.due && t.due >= per.from && t.due <= per.to).forEach((t) => items.push({ date: t.due, time: t.time || '', title: t.title, tag: 'tarefa' }));
    ruleOccurrencesBetween(per.from, per.to).forEach((o) => items.push({ date: o.date, time: '', title: o.rule.description || 'Conta fixa', tag: 'conta fixa' }));
    items.sort((a, b) => `${a.date} ${a.time || '99:99'}`.localeCompare(`${b.date} ${b.time || '99:99'}`));
    if (!items.length) return `Você não tem compromissos ${per.label}.`;
    const lines = [`Sua agenda ${per.label}:`];
    items.slice(0, 10).forEach((it) => lines.push(`- **${humanDate(it.date)}${it.time ? ' às ' + it.time : ''}** — ${it.title} (${it.tag})`));
    if (items.length > 10) lines.push(`- e mais ${items.length - 10} itens...`);
    return lines.join('\n');
  }

  const expQ = /\b(gastei|gastos?|despesas?|gasto|paguei|pago|pagos?|saiu|gastando|quanto custou|quanto foi|quanto deu)\b/.test(q);
  const incQ = /\b(recebi|receitas?|ganhei|entrou|entradas?|recebido)\b/.test(q);
  if (expQ || incQ) {
    const per = parsePeriod(raw) || defPeriod;
    const both = expQ && incQ;
    const type = expQ ? 'expense' : 'income';
    const cat = (both || expQ ? matchCategoryQuery(raw, 'expense') : null) || (both || incQ ? matchCategoryQuery(raw, 'income') : null);
    const kw = cat ? '' : findKeywordInText(raw, type);
    let base = db.transactions.filter((t) => t.date >= per.from && t.date <= per.to && (both ? (t.type === 'expense' || t.type === 'income') : t.type === type));
    let filterNote = '';
    if (cat) {
      base = base.filter((t) => t.categoryId === cat.id);
      filterNote = ` em ${cat.name}`;
    } else if (kw) {
      const kwNorm = normalizeText(kw);
      const byNote = base.filter((t) => normalizeText(t.note || '').includes(kwNorm));
      if (byNote.length) { base = byNote; filterNote = ` com "${kw}"`; }
      else {
        const kc = keywordCat((type === 'income' ? INCOME_KEYWORDS : CATEGORY_KEYWORDS) && guessCategory(kw, type), type);
        if (kc) { base = base.filter((t) => t.categoryId === kc.id); filterNote = ` em ${kc.name}`; }
      }
    }
    if (!base.length) return `Não encontrei ${type === 'expense' ? 'gastos' : 'receitas'}${filterNote} ${per.label}.`;
    if (both) {
      let si = 0;
      let se = 0;
      for (const t of base) { if (t.type === 'income') si += t.amount; else se += t.amount; }
      return `Movimentações ${per.label}:\nReceitas: **${fmtMoney(si)}**\nDespesas: **${fmtMoney(se)}**\nResultado: **${fmtMoney(si - se)}**`;
    }
    const total = base.reduce((s, t) => s + t.amount, 0);
    const lines = [`${type === 'expense' ? 'Gastos' : 'Receitas'}${filterNote} ${per.label}: **${fmtMoney(total)}** em ${base.length} ${base.length === 1 ? 'lançamento' : 'lançamentos'}.`];
    if (!cat && !kw) {
      const map = new Map();
      for (const t of base) map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amount);
      [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([cid, v]) => lines.push(`- ${catDisplay(cid, type).name}: ${fmtMoney(v)} (${Math.round((v / (total || 1)) * 100)}%)`));
    }
    return lines.join('\n');
  }
  return null;
}

/* ---------- criação de registros a partir de texto ---------- */

function createRuleFromText(raw, q, amount, planOnly = false) {
  const income = /\b(recebo|recebi|ganho|ganhei|entra|entrou|receita fixa)\b/.test(q);
  const type = income ? 'income' : 'expense';
  const dm = q.match(/\bdia\s+(\d{1,2})\b/);
  const day = Math.min(31, Math.max(1, dm ? Number(dm[1]) : 1));
  const cid = guessCategory(raw, type);
  const cat = (cid && getCategory(cid)) || fallbackCategory(type);
  const desc = cleanTitle(raw, type) || (cat ? cat.name : 'Conta fixa');
  const rule = { id: uid(), description: desc, amount, type, categoryId: cat ? cat.id : '', accountId: defaultAccountId(), day, active: true };
  const commands=planOnly?VidaOperationalPlan.ruleAndOccurrences(db,rule.id,rule,{today:todayISO(),uid,deterministic:true}):null;
  if (!planOnly && !commitRuleAndOccurrences(rule.id,rule)) return {text:'Não consegui salvar a recorrência.'};
  const txIds = planOnly?commands.filter(c=>c.collection==='transactions'&&c.record.ruleId===rule.id).map(c=>c.id):db.transactions.filter((t) => t.ruleId === rule.id).map((t) => t.id);
  return {
    ...(commands?{commands}:{}),
    text: `${income ? 'Receita fixa' : 'Conta fixa'} criada: **${desc}** — ${fmtMoney(amount)} todo mês no dia ${day}.`,
    action: { label: 'Desfazer', undone: false, entity: 'rule', entityId: rule.id, txIds },
  };
}

function setBudgetFromText(raw, q, amount, planOnly = false) {
  if (!amount) return { text: 'Qual o valor do orçamento? Ex.: "orçamento de 500 para alimentação".' };
  let cat = matchCategoryQuery(raw, 'expense');
  if (!cat) {
    const kw = findKeywordInText(raw, 'expense');
    if (kw) cat = keywordCat(guessCategory(kw, 'expense'), 'expense');
  }
  if (!cat) return { text: 'Para qual categoria? Ex.: "orçamento de 500 para alimentação", "orçamento de 300 para lazer".' };
  const prev = Number(cat.budget) || 0;
  const commands=planOnly?VidaOperationalPlan.upsert(db,'categories',cat.id,{budget:amount},{edit:true}):null;
  if (!planOnly && !commitOperationalRecord('categories',cat.id,{budget:amount},true)) return {text:'Não consegui salvar o orçamento.'};
  return {
    ...(commands?{commands}:{}),
    text: `Limite de **${cat.name}** definido em **${fmtMoney(amount)}** por mês.`,
    action: { label: 'Desfazer', undone: false, entity: 'budget', categoryId: cat.id, prevBudget: prev },
  };
}

function extractGoalName(raw, q) {
  let name = '';
  const pm = raw.match(/\bpara\s+(?:a\s+|o\s+|minha\s+|meu\s+|nossa\s+|nosso\s+)?([^,.;!?]+)/i);
  if (pm) name = cleanTitle(pm[1], 'goal');
  if (!name) {
    const km = q.match(/(?:meta|objetivo|guardar|economizar|poupar|juntar)\s+(?:de\s+)?(?:para\s+)?([a-z][a-z\s]*?)(?=\s+\d|$)/);
    if (km) name = cleanTitle(km[1], 'goal');
  }
  if (name && /^[\d\s.,]+$/.test(name)) name = '';
  return name || 'Meta';
}

function createGoalFromText(raw, q, amount, planOnly = false) {
  if (!amount) return { text: 'Qual o valor da meta? Ex.: "meta de 5.000 para viagem".' };
  const name = extractGoalName(raw, q);
  const dt = parseDateTime(raw, { future: true });
  const colors = ['#6366f1', '#34c759', '#ff9500', '#007aff', '#af52de'];
  const goal = { id: uid(), name, target: amount, saved: 0, deadline: dt.hasDate ? dt.date : '', color: colors[db.goals.length % colors.length] };
  const commands=planOnly?VidaOperationalPlan.upsert(db,'goals',goal.id,goal):null;
  if (!planOnly && !commitOperationalRecord('goals',goal.id,goal)) return {text:'Não consegui salvar a meta.'};
  return {
    ...(commands?{commands}:{}),
    text: `Meta criada: **${name}** — ${fmtMoney(amount)}${goal.deadline ? ` até ${humanDate(goal.deadline)}` : ''}.`,
    action: { label: 'Desfazer', undone: false, entity: 'goal', entityId: goal.id },
  };
}

// Revisão explícita de operações sensíveis. Rascunhos são apenas locais em memória.
const assistantFinanceCompleted = new Set();

function assistantAccountMatches(q, accounts) {
  const names = accounts.filter((a) => normalizeText(a.name).length >= 2 && hasWord(q, normalizeText(a.name)));
  // Nomes mais específicos prevalecem somente se o nome menor estiver contido no maior.
  return names.filter((a) => !names.some((b) => a.id !== b.id && normalizeText(b.name).length > normalizeText(a.name).length && hasWord(normalizeText(b.name), normalizeText(a.name))));
}
function assistantReviewAmount(q, accounts) {
  let text = q;
  for (const a of accounts) {
    const name = normalizeText(a.name);
    if (name) text = text.replace(new RegExp('(?:^|[^a-z0-9])' + escapeRe(name) + '(?=$|[^a-z0-9])', 'g'), ' ');
  }
  text = text.replace(/\b\d{1,2}\s*(?:x|vezes|parcelas?)\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\bdia\s+\d{1,2}\b/gi, ' ');
  const tokens = [...text.matchAll(/(?:^|[^a-z0-9.,-])(?:r\$\s*)?(-?\d[\d.,]*)(?=$|[^a-z0-9.,])/gi)]
    .map((m) => parseMoneyField(m[1]));
  return tokens.length === 1 && tokens[0] !== null && tokens[0] > 0 ? tokens[0] : null;
}
function assistantFinanceDraft(raw, q) {
  const matches = assistantAccountMatches(q, db.accounts);
  const credit = db.accounts.filter((a) => a.type === 'credit');
  const cardMatches = assistantAccountMatches(q, credit);
  const bankMatches = assistantAccountMatches(q, db.accounts.filter((a) => a.type !== 'credit'));
  const paymentVerb = /\b(paguei|pago|pagar|pague|pagamento|pagamentos|adiantei|antecipei|quitei|quite|quite(i)?|amortizei|baixa|baixei)\b/.test(q);
  const bill = /\b(faturas?|cartao|cartoes)\b/.test(q) || cardMatches.length > 0;
  const reminder = /^(?:me\s+)?(?:lembrar|lembre|lembra|lembrete|preciso|tenho que|devo|nao esquecer)\b/.test(q);
  const cardMention = /\b(cartao|cartoes|credito)\b/.test(q) || cardMatches.length > 0;
  const moneyIntent = /\b(gastei|comprei|paguei|recebi|ganhei|entrou|caiu|vendi|torrei|saiu|registrar|registre|anote|despesa|receita|pagamento|antecipei|adiantei)\b/.test(q);
  const installment = q.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/);
  const explicitUnit = /\b\d{1,2}\s*(?:x|vezes|parcelas?)\s+de\s+(?:r\$\s*)?\d/.test(q);
  const ambiguousInstallment = (!!installment && (!explicitUnit || assistantReviewAmount(q,matches) === null || Number(installment[1]) > 24)) || /\bparcelad[oa]\b/.test(q);
  if (reminder) return null;
  const paymentExplicit = /\bfaturas?\b/.test(q) || /\b(paguei|pagar|pague|pagamento|quitei|quite|adiantei|antecipei|baixei)\s+(?:o\s+|do\s+|de\s+)?(?:cartao|cartoes)\b/.test(q) ||
    /\b(?:do|para o|para|ao)\s+cartao\b/.test(q) || /\b(parcialmente|antecipei|adiantei|quitei|amortizei)\b/.test(q);
  const isPayment = paymentVerb && bill && paymentExplicit;
  const ambiguous = paymentVerb && cardMention && !isPayment && !/\b(no|com o|pelo|na)\s+cartao\b/.test(q);
  // Frases como "paguei no cartão" são compras, mas "paguei Visa 100" é ambígua.
  if (ambiguous) return { ambiguousPayment: true };
  if (!isPayment && !moneyIntent && !((cardMention || matches.length) && /\d/.test(q))) return null;
  if (!isPayment && !cardMention && !matches.length && !ambiguousInstallment && db.accounts[0]?.type !== 'credit') return null;
  const type = /\b(recebi|ganhei|entrou|caiu|vendi|receita)\b/.test(q) && !/\b(gastei|comprei|paguei)\b/.test(q) ? 'income' : 'expense';
  const dt = parseDateTime(raw, { past: true });
  const category = getCategory(guessCategory(raw, type)) || fallbackCategory(type);
  return {
    id: uid(), kind: isPayment ? 'payment' : 'purchase', type,
    cardOnly: cardMention, accountId: isPayment ? (bankMatches.length === 1 ? bankMatches[0].id : '') :
      cardMention ? (cardMatches.length === 1 ? cardMatches[0].id : '') : (matches.length === 1 ? matches[0].id : ''),
    toAccountId: isPayment && cardMatches.length === 1 ? cardMatches[0].id : '',
    date: dt.hasDate ? dt.date : todayISO(), categoryId: category?.id || '',
    amount: assistantReviewAmount(q, [...matches, ...cardMatches, ...bankMatches]),
    parts: !isPayment && type === 'expense' ? (installment ? Number(installment[1]) : ambiguousInstallment ? 0 : 1) : 1,
    amountMode: explicitUnit ? 'unit' : /\b(total|por)\b/.test(q) ? 'total' : '',
    note: isPayment ? 'Pagamento de cartão' : (cleanTitle(raw, type) || category?.name || '').slice(0, 60),
  };
}
function assistantFinanceRows(draft) {
  return VidaTransactionPlan.assistantRows(db,draft,{today:todayISO(),validDate:isValidDateISO});
}
function assistantFinanceSimilar(rows) {
  const first = rows[0];
  // Pagamentos distintos de mesmo valor/data são permitidos após confirmação adicional.
  return db.transactions.some((t) => t.id !== first.id && t.type === first.type && t.date === first.date &&
    t.accountId === first.accountId && Number(t.amount) === first.amount &&
    (first.type === 'transfer' ? t.toAccountId === first.toAccountId :
      t.categoryId === first.categoryId && normalizeText(t.note) === normalizeText(first.note)));
}
function commitAssistantFinance(draft, allowSimilar = false, planOnly = false) {
  const preview = assistantFinanceRows(draft);
  if(planOnly && [draft.accountId,draft.toAccountId].some(id=>getAccount(id)?.type==='credit'&&!db.cardProfiles.some(p=>p.accountId===id)))return {error:'Selecione um cartão cadastrado.'};
  if (preview.error) return preview;
  if (assistantFinanceCompleted.has(draft.id) || preview.rows.some((row) => db.transactions.some((t) => t.id === row.id))) return { error: 'Esta operação já foi registrada. Não foi repetida.' };
  if (!allowSimilar && assistantFinanceSimilar(preview.rows)) return { error: 'Já existe um lançamento semelhante. Confirme se é uma nova operação.' };
  const rows = preview.rows.map((row) => ({ ...row, createdAt: Date.now() }));
  const commands=planOnly?rows.map(record=>({collection:'transactions',action:'create',id:record.id,record})):null;
  if(!planOnly){
    const before = JSON.stringify(db);
    db.transactions.push(...rows);
    if (!saveFinanceChange(before)) return { error: 'Não foi possível gravar. Nenhum lançamento foi confirmado; tente novamente.' };
    assistantFinanceCompleted.add(draft.id);
  }
  const single = rows.length === 1;
  return { ok: true, ...(commands?{commands}:{}),text: draft.kind === 'payment' ?
    'Pagamento de cartão registrado: **' + fmtMoney(preview.total) + '** de **' + accountLabel(draft.accountId) + '** para **' + accountLabel(draft.toAccountId) + '**. É uma transferência, não outra despesa. ' + (planOnly?'Associe a transferência à fatura na seção Faturas.':'O vínculo com a fatura ainda não está disponível.') :
    'Lançamento registrado: **' + fmtMoney(preview.total) + '** em **' + accountLabel(draft.accountId) + '**' + (single ? '.' : ' · ' + rows.length + ' parcelas.'),
    action: single ? { label:'Desfazer', undone:false, entity:'transaction', entityId:rows[0].id } :
      { label:'Desfazer', undone:false, entity:'transaction-group', txIds:rows.map((r)=>r.id) } };
}
function openAssistantFinanceReview(draft, fromChat = true) {
  const payment = draft.kind === 'payment';
  const options = (accounts, selected) => '<option value="">Escolher...</option>' + accounts.map((a) => '<option value="' + esc(a.id) + '"' + (a.id === selected ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('');
  const originAccounts = db.accounts.filter((a) => payment ? a.type !== 'credit' : !draft.cardOnly || a.type === 'credit');
  const creditAccounts = db.accounts.filter((a) => a.type === 'credit');
  openSheet(`
    ${sheetHead(payment ? 'Registrar pagamento de cartão' : 'Revisar lançamento')}
    <p class="sheet-lead">${payment ? 'Registre um pagamento já realizado, integral ou parcial, inclusive antecipado. Não faremos pagamentos bancários nem marcaremos faturas como quitadas.' : 'Confira os dados antes de confirmar. Nenhum lançamento foi criado.'}</p>
    <div class="form-row"><label class="field-label" for="afr-origin">${payment ? 'Conta pagadora' : 'Conta ou cartão'}</label><select class="input" id="afr-origin">${options(originAccounts,draft.accountId)}</select></div>
    ${payment ? '<div class="form-row"><label class="field-label" for="afr-dest">Cartão de destino</label><select class="input" id="afr-dest">' + options(creditAccounts,draft.toAccountId) + '</select></div>' : '<div class="form-row"><label class="field-label" for="afr-cat">Categoria</label><select class="input" id="afr-cat">' + options(db.categories.filter(c=>c.type===draft.type),draft.categoryId) + '</select></div><div class="form-row"><label class="field-label" for="afr-note">Descrição</label><input class="input" id="afr-note" maxlength="60" value="' + esc(draft.note) + '"></div>'}
    <div class="form-row"><label class="field-label" for="afr-date">Data do ${payment ? 'pagamento' : 'lançamento'}</label><input class="input" id="afr-date" type="date" value="${esc(draft.date)}" ${payment ? 'max="'+todayISO()+'"' : ''}></div>
    <div class="form-row"><label class="field-label" for="afr-amount">Valor (R$)</label><input class="input" id="afr-amount" inputmode="decimal" value="${draft.amount == null ? '' : esc(amountToInput(draft.amount))}"></div>
    ${!payment && draft.type === 'expense' ? '<div class="form-row"><label class="field-label" for="afr-parts">Parcelas (1 a 24)</label><input class="input" id="afr-parts" type="number" min="1" max="24" step="1" value="' + (draft.parts || '') + '"></div><div class="form-row" id="afr-mode-row"><label class="field-label" for="afr-mode">O valor informado é</label><select class="input" id="afr-mode"><option value="">Escolher...</option><option value="total" ' + (draft.amountMode==='total'?'selected':'') + '>Total da compra</option><option value="unit" ' + (draft.amountMode==='unit'?'selected':'') + '>Valor de cada parcela</option></select></div>' : ''}
    <div class="card finance-review-summary" id="afr-preview" aria-live="polite"></div>
    <label id="afr-similar-row" class="finance-review-duplicate" hidden><input type="checkbox" id="afr-similar"> Confirmo que este é outro lançamento, mesmo que seja parecido com um anterior.</label>
    <div class="form-actions"><button class="btn ghost" type="button" data-close="1">Cancelar</button><button class="btn primary" type="button" id="afr-confirm">Confirmar registro</button></div>
  `, { onMount(sh) {
    const el = (id) => sh.querySelector('#afr-' + id);
    let busy = false;
    const read = () => ({ ...draft, accountId:el('origin').value, toAccountId:el('dest')?.value || '', categoryId:el('cat')?.value || '',
      note:el('note')?.value || draft.note, date:el('date').value, amount:parseMoneyField(el('amount').value),
      parts:el('parts') ? Number(el('parts').value) : 1, amountMode:el('mode')?.value || '' });
    const render = () => {
      const data = read(), result = assistantFinanceRows(data);
      if (el('mode-row')) el('mode-row').hidden = !(data.parts > 1);
      const similar = !result.error && assistantFinanceSimilar(result.rows);
      el('similar-row').hidden = !similar;
      if (result.error) el('preview').textContent = result.error;
      else if (payment) {
        const cash = accountBalanceAt(getAccount(data.accountId),data.date);
        const card = accountBalanceAt(getAccount(data.toAccountId),data.date);
        el('preview').textContent = 'Saída da conta: ' + fmtMoney(result.total) + ' · Saldo registrado da conta após esta baixa: ' + fmtMoney(cash-result.total) +
          ' · Saldo registrado do cartão na data após a baixa: ' + fmtMoney(card+result.total) +
          (cash < result.total ? ' · Atenção: o saldo registrado é insuficiente; confira a conta.' : '') +
          (card+result.total > 0 ? ' · Atenção: a baixa pode gerar crédito ou refletir dívida ainda não registrada.' : '') + ' · Sem nova despesa.';
      } else {
        el('preview').textContent = 'Total: ' + fmtMoney(result.total) + (result.rows.length > 1 ? ' · ' + result.rows.map(r=>fmtMoney(r.amount)+' ('+humanDate(r.date)+')').join(' · ') + (getAccount(data.accountId)?.type==='credit' ? ' · Datas mensais estimadas, ainda não vinculadas ao fechamento de fatura.' : '') : '');
      }
      el('confirm').disabled = busy || !!result.error || (similar && !el('similar').checked);
    };
    sh.addEventListener('input', (e) => { if (e.target !== el('similar')) el('similar').checked = false; render(); });
    sh.addEventListener('change', (e) => { if (e.target !== el('similar')) el('similar').checked = false; render(); });
    el('confirm').onclick = () => {
      if (busy || el('confirm').disabled) return;
      busy = true; render();
      const result = commitAssistantFinance(read(), el('similar').checked, ISOLATED_V5_APP);
      if(ISOLATED_V5_APP && result.ok){
        const commands=result.commands;
        if(fromChat)commands.push(...assistantV5Message(result.text,result.action));
        Promise.resolve(performOperationalPlan(commands,receipt=>{
          assistantFinanceCompleted.add(draft.id);
          closeSheet(true);
          if(!fromChat)toast('Pagamento registrado',{action:{label:'Desfazer',fn(){performOperationalUndo(receipt,()=>{},refresh);}}});
          refresh();
        })).finally(()=>{busy=false;if(sh.isConnected)render();});
        return;
      }
      if (!result.ok) { busy = false; render(); el('preview').textContent = result.error; return; }
      closeSheet(true);
      if (fromChat) assistantPush('bot', result.text, result.action);
      else toast('Pagamento de cartão registrado', { action: { label: 'Desfazer', fn() {
        const before = JSON.stringify(db);
        db.transactions = db.transactions.filter(t=>t.id!==result.action.entityId);
        if (saveFinanceChange(before)) { refresh(); toast('Pagamento desfeito'); }
      } } });
      refresh();
    };
    render();
  } });
}

function openCardPaymentSheet() {
  openAssistantFinanceReview({ id:uid(),kind:'payment',date:todayISO(),accountId:'',toAccountId:'',amount:null,note:'Pagamento de cartão',parts:1 },false);
}

function addTransactionFromText(raw, q, amount, planOnly = false) {
  const incomeRe = /\b(recebi|recebo|receber|ganhei|ganho|ganhar|entrou|entra|entrar|caiu|cai|vendi|venda|vender|pagaram|receita|entrada)\b/;
  const expenseRe = /\b(gastei|gaste|gasto|gastar|comprei|compre|compro|comprar|paguei|pague|pago|pagar|torrei|saiu|sai)\b/;
  const type = incomeRe.test(q) && !expenseRe.test(q) ? 'income' : 'expense';
  if (!amount) return { text: `Qual foi o valor da ${type === 'income' ? 'receita' : 'despesa'}? Ex.: "${type === 'income' ? 'recebi 300' : 'gastei 25,50 no café'}".` };
  const dt = parseDateTime(raw, { past: true });
  const date = dt.hasDate ? dt.date : todayISO();
  const cid = guessCategory(raw, type);
  const cat = (cid && (getCategory(cid) || keywordCat(cid, type))) || fallbackCategory(type);
  const title = cleanTitle(raw, type) || (cat ? cat.name : '');
  const catName = cat ? cat.name : 'Outros';
  const showNote = title && normalizeText(title) !== normalizeText(catName);
  const im = q.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/);
  if (im && type === 'expense' && /\b\d{1,2}\s*(?:x|vezes|parcelas?)\s+de\s+(?:r\$\s*)?\d/.test(q)) {
    amount = assistantReviewAmount(q, []);
    if (amount === null) return { text: 'Confirme o valor de cada parcela. Nada foi lançado.' };
  }
  const parts = im ? Math.min(24, Number(im[1])) : 0;
  if(planOnly){
    const data={type,amount,categoryId:cat?.id||null,accountId:defaultAccountId(),toAccountId:null,date,note:title};
    const plan=VidaTransactionPlan.plan(db.transactions,{action:'create',data,parts:type==='expense'?Math.max(1,parts):1,uid});
    const rows=plan.commands.map(c=>c.record),total=rows.reduce((sum,r)=>sum+r.amount,0);
    let text='Lançamento registrado: **'+fmtMoney(total)+'** · '+catName+(rows.length>1?' · '+rows.length+' parcelas':'')+'.';
    if(type==='expense'&&cat?.budget>0){
      const mk=monthKey(date),used=db.transactions.filter(t=>t.type==='expense'&&t.categoryId===cat.id&&monthKey(t.date)===mk).reduce((sum,t)=>sum+t.amount,0)+rows.filter(t=>monthKey(t.date)===mk).reduce((sum,t)=>sum+t.amount,0);
      const pct=Math.round(used/cat.budget*100);
      if(pct>=80)text+='\nAtenção: **'+catName+'** '+(pct>100?'passou do limite':'atingiu '+pct+'% do limite')+' do mês.';
    }
    return {commands:plan.commands,text,
      action:rows.length===1?{label:'Desfazer',undone:false,entity:'transaction',entityId:rows[0].id}:{label:'Desfazer',undone:false,entity:'transaction-group',txIds:rows.map(r=>r.id)}};
  }
  const before = JSON.stringify(db);
  if (type === 'expense' && parts >= 2) {
    if (!splitInstallmentAmounts(amount,parts)) return { text:'Valor parcelado inválido. Nada foi lançado.' };
    const group = uid();
    const txIds = [];
    const baseDay = Number(date.slice(8, 10));
    for (let i = 0; i < parts; i++) {
      const d = i === 0 ? date : clampDay(monthAdd(monthKey(date), i), baseDay);
      const tx = {
        id: uid(), type, amount, categoryId: cat ? cat.id : '', accountId: defaultAccountId(), toAccountId: null,
        date: d, note: title, installment: { group, index: i + 1, total: parts }, createdAt: Date.now(),
      };
      db.transactions.push(tx);
      txIds.push(tx.id);
    }
    if (!saveFinanceChange(before)) return { text: 'Não consegui salvar o lançamento. Nenhum registro foi confirmado.' };
    let text = `Anotei a compra parcelada: **${parts}x de ${fmtMoney(amount)}** em **${catName}**${showNote ? ` (${title})` : ''} — total **${fmtMoney(amount * parts)}**.`;
    if (cat) {
      const b = budgetStatus(monthKey(date)).find((r) => r.cat.id === cat.id);
      if (b && b.budget > 0 && b.status === 'over') text += `\nAtenção: **${catName}** passou do limite do mês (${b.pct}%).`;
      else if (b && b.budget > 0 && b.status === 'warn') text += `\nAtenção: **${catName}** já está em ${b.pct}% do limite do mês.`;
    }
    return { text, action: { label: 'Desfazer', undone: false, entity: 'transaction-group', txIds } };
  }
  const tx = { id: uid(), type, amount, categoryId: cat ? cat.id : '', accountId: defaultAccountId(), toAccountId: null, date, note: title, createdAt: Date.now() };
  db.transactions.push(tx);
  if (!saveFinanceChange(before)) return { text: 'Não consegui salvar o lançamento. Nenhum registro foi confirmado.' };
  let text = `Anotei a ${type === 'income' ? 'receita' : 'despesa'}: **${fmtMoney(amount)}** em **${catName}**${showNote ? ` (${title})` : ''} — ${humanDate(date)}.`;
  if (type === 'expense' && cat) {
    const b = budgetStatus(monthKey(date)).find((r) => r.cat.id === cat.id);
    if (b && b.budget > 0 && b.status === 'over') text += `\nAtenção: **${catName}** passou do limite do mês (${b.pct}%).`;
    else if (b && b.budget > 0 && b.status === 'warn') text += `\nAtenção: **${catName}** já está em ${b.pct}% do limite do mês.`;
  }
  return { text, action: { label: 'Desfazer', undone: false, entity: 'transaction', entityId: tx.id } };
}

function createTaskFromText(raw, dt, planOnly = false) {
  const title = cleanTitle(raw, 'task');
  if (!title) return { text: 'O que você quer lembrar? Ex.: "lembrar de pagar o aluguel dia 5".' };
  const today = todayISO();
  const due = dt.hasDate ? dt.date : (dt.hasTime ? today : '');
  const priority = /\b(urgente|importante|prioridade)\b/.test(normalizeText(raw)) ? 'high' : 'med';
  const task = { id: uid(), title, notes: '', due, time: dt.hasTime ? dt.time : '', priority, done: false, createdAt: Date.now() };
  const commands=planOnly?VidaOperationalPlan.upsert(db,'tasks',task.id,task):null;
  if (!planOnly && !commitOperationalRecord('tasks',task.id,task)) return {text:'Não consegui salvar a tarefa.'};
  return {
    ...(commands?{commands}:{}),
    text: `Tarefa adicionada: **${title}**${due ? ` — ${humanDate(due)}${dt.hasTime ? ' às ' + dt.time : ''}` : ''}.`,
    action: { label: 'Desfazer', undone: false, entity: 'task', entityId: task.id },
  };
}

function createEventFromText(raw, dt, planOnly = false) {
  const title = cleanTitle(raw, 'event') || 'Compromisso';
  const today = todayISO();
  let date = dt.hasDate ? dt.date : today;
  if (!dt.hasDate && dt.hasTime) {
    const now = new Date();
    const hm = dt.time.split(':').map(Number);
    if (hm[0] * 60 + hm[1] <= now.getHours() * 60 + now.getMinutes()) date = addDays(today, 1);
  }
  const reminder = /\bsem lembrete\b/.test(normalizeText(raw)) ? 'none' : '30';
  const color = EVENT_COLORS[db.events.length % EVENT_COLORS.length];
  const ev = { id: uid(), title, date, start: dt.hasTime ? dt.time : '', end: '', location: '', notes: '', color, reminder, notified: false };
  const commands=planOnly?VidaOperationalPlan.upsert(db,'events',ev.id,ev):null;
  if (!planOnly && !commitOperationalRecord('events',ev.id,ev)) return {text:'Não consegui salvar o evento.'};
  if (!planOnly && nativeNotifications()) {
    const saved=db.events.find(x=>x.id===ev.id);
    scheduleNativeReminder(saved).then(ok=>{const current=db.events.find(x=>x.id===ev.id);if(ok&&current&&JSON.stringify(current)===JSON.stringify(saved))commitOperationalRecord('events',ev.id,{notified:true},true);});
  }
  let text = `Evento agendado: **${title}** — ${humanDate(date)}${dt.hasTime ? ' às ' + dt.time : ''}.`;
  if (reminder !== 'none' && nativeNotifications()) text += `\nVou te lembrar ${reminderLabel(reminder).toLowerCase()}.`;
  return { ...(commands?{commands}:{}),text, action: { label: 'Desfazer', undone: false, entity: 'event', entityId: ev.id }, };
}

function deleteLastTransactionFromText(q, planOnly = false) {
  const wantIncome = /\b(receitas?|ganhos?|entradas?)\b/.test(q) && !/\b(despesas?|gastos?)\b/.test(q);
  const wantExpense = /\b(despesas?|gastos?)\b/.test(q) && !/\b(receitas?|ganhos?|entradas?)\b/.test(q);
  let list = db.transactions.slice();
  if (wantIncome) list = list.filter((t) => t.type === 'income');
  else if (wantExpense) list = list.filter((t) => t.type === 'expense');
  if (!list.length) return { text: 'Não encontrei lançamentos para apagar.' };
  let tx = list[0];
  for (const t of list) {
    if ((t.createdAt || 0) >= (tx.createdAt || 0)) tx = t;
  }
  const inst = tx.installment && tx.installment.group ? tx.installment : null;
  const group = inst
    ? db.transactions.filter((t) => t.installment && t.installment.group === inst.group).sort((a, b) => (a.installment.index || 0) - (b.installment.index || 0))
    : [tx];
  const ids = group.map((t) => t.id);
  if(!ISOLATED_V5_APP&&db.transactions.some(t=>(ids.includes(t.id)&&t.refundOf)||ids.includes(t.refundOf)))return {text:'Este lançamento tem uma devolução vinculada. Gerencie o vínculo em Finanças antes de excluir.'};
  const commands=planOnly?VidaTransactionPlan.plan(db.transactions,{action:'delete',id:tx.id}).commands:null;
  if(!planOnly){
    const before = JSON.stringify(db);
    db.transactions = db.transactions.filter((t) => !ids.includes(t.id));
    if (!saveFinanceChange(before)) return { text: 'Não consegui excluir. Os dados foram preservados.' };
  }
  const kind = tx.type === 'income' ? 'receita' : tx.type === 'transfer' ? 'transferência' : 'despesa';
  const catName = tx.categoryId ? catDisplay(tx.categoryId, tx.type).name : kind === 'transferência' ? 'Transferência' : 'Outros';
  const cleanNote = String(tx.note || '').replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
  const showNote = cleanNote && normalizeText(cleanNote) !== normalizeText(catName);
  let text;
  if (group.length > 1) {
    text = `Apaguei a compra parcelada: **${group.length}x${group.every(t=>t.amount===tx.amount) ? ' de ' + fmtMoney(tx.amount) : ''}** em **${catName}**${showNote ? ` (${cleanNote})` : ''} — total **${fmtMoney(group.reduce((sum,t)=>sum+Number(t.amount),0))}**.`;
  } else {
    text = `Apaguei o último lançamento: **${fmtMoney(tx.amount)}** em **${catName}**${cleanNote ? ` (${cleanNote})` : ''} — ${humanDate(tx.date)}.`;
  }
  return {
    ...(commands?{commands}:{}),text,
    action: { label: 'Restaurar', undone: false, entity: 'restore-transactions', txs: group.map((t) => ({ ...t })) },
  };
}

function assistantReply(text, planOnly = false) {
  const raw = String(text || '').trim();
  const q = normalizeText(raw);
  if (!q) return { text: 'Escreva uma mensagem para eu ajudar.' };
  const name = (db.settings.name || '').trim();

  if (/^(ajuda|help|comandos|socorro|o que voce (faz|pode fazer|sabe fazer)|como (funciona|usar|te uso))\b/.test(q)) {
    return { text: helpText() };
  }
  if (/^(oi+|ola|hey|e ai|eai|bom dia|boa tarde|boa noite|boa madrugada|fala)\b/.test(q) && q.split(/\s+/).length <= 5) {
    return { text: `${greeting()}${name ? ', ' + name : ''}! Como posso ajudar? Você pode registrar gastos, agendar eventos ou perguntar "qual meu saldo?".` };
  }
  if (/\b(apaga|apagar|apague|exclui|excluir|exclua|remove|remover|remova)\b/.test(q) && /\b(ultimo|ultima)\b/.test(q)) {
    return deleteLastTransactionFromText(q, planOnly);
  }
  if (!ISOLATED_V5_APP && typeof insightAssistantAnswer === 'function') {
    const insight = insightAssistantAnswer(q,raw);
    if (insight) return { text: insight };
  }
  if (isQuestion(q)) {
    const ans = answerQuestion(q, raw);
    if (ans) return { text: ans };
    return { text: 'Não entendi essa pergunta. Tente "quanto gastei este mês?", "qual meu saldo?" ou digite "ajuda".' };
  }

  if (/^(?:me\s+)?(?:lembrar|lembre|lembra|lembrete|preciso|tenho que|devo|nao esquecer)\b/.test(q) && /\b(faturas?|cartao|cartoes)\b/.test(q)) return createTaskFromText(raw, parseDateTime(raw, { future: true }), planOnly);
  const financeDraft = assistantFinanceDraft(raw, q);
  if (financeDraft?.ambiguousPayment) return { text: 'Você pagou uma compra no cartão ou pagou a fatura? Escreva “comprei ... no cartão” ou “paguei a fatura do cartão ...”. Nada foi lançado.' };
  if (financeDraft) return { text: 'Confira os dados e confirme o registro. Nada foi lançado ainda.', financeDraft };
  const amount = pickAmount(raw);
  const dt = parseDateTime(raw, { future: true });

  if (amount > 0 && /\b(todo dia|todo mes|conta fixa|receita fixa|recorrente)\b/.test(q)) {
    return createRuleFromText(raw, q, amount, planOnly);
  }
  if (/\b(orcamento|limite)\b/.test(q)) {
    return setBudgetFromText(raw, q, amount, planOnly);
  }
  if (/\b(meta|objetivo|guardar|economizar|poupar|juntar)\b/.test(q) && (amount > 0 || /\bmeta\b/.test(q))) {
    return createGoalFromText(raw, q, amount, planOnly);
  }

  const moneyVerb = /\b(gastei|comprei|paguei|recebi|ganhei|entrou|caiu|vendi|torrei|saiu)\b/.test(q);
  if (amount > 0 || moneyVerb) {
    return addTransactionFromText(raw, q, amount, planOnly);
  }

  const TASK_TRIGGER = /^(?:por favor[, ]+|pf[, ]+)?(?:me\s+)?(?:lembrar|lembra|lembre|lembrete|preciso|tenho\s+que|devo|nao\s+esquecer|nao\s+esqueca|nao\s+posso\s+esquecer|anota|anotar|anote|adicionar|adicione|criar|crie|nova\s+tarefa|tarefa)\b/;
  const EVENT_KW = /\b(reuniao|reunir|consulta|medico|dentista|evento|compromisso|aniversario|almoco|jantar|encontro|viagem|prova|aula|call|ligacao|entrevista|casamento|show|cinema|jogo|treino|academia|entrega|prazo|apresentacao|conferencia|palestra|formatura|batizado|congresso|simposio|workshop|curso|feira|exame|cirurgia|terapia|fisioterapia|nutricionista|advogado|banco|ida)\b/;
  const TASK_STARTER = /^(?:pagar|comprar|ligar|enviar|mandar|estudar|terminar|fazer|buscar|pegar|entregar|revisar|responder|ir|levar|trocar|consultar|renovar|resolver|comecar|iniciar|finalizar|organizar|arrumar|limpar|lavar|preparar|escrever|ler|assistir|agendar|marcar)\b/;
  const taskTrigger = TASK_TRIGGER.test(q) || /\b(nova tarefa|criar tarefa|adicionar tarefa|anotar tarefa)\b/.test(q);
  const eventKw = EVENT_KW.test(q);
  const hasWhen = dt.hasDate || dt.hasTime;

  if (taskTrigger && !(eventKw && hasWhen)) return createTaskFromText(raw, dt, planOnly);
  if (eventKw || hasWhen || /\b(agendar|agende|marcar|marque|evento|compromisso)\b/.test(q)) {
    if (!eventKw && TASK_STARTER.test(q)) return createTaskFromText(raw, dt, planOnly);
    return createEventFromText(raw, dt, planOnly);
  }
  return { text: 'Não entendi. Tente "gastei 25 no almoço", "reunião amanhã às 15h", "lembrar de pagar o aluguel dia 5" ou digite "ajuda".' };
}
