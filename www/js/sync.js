'use strict';

/* ============================================================
   Transferência direta entre aparelhos (P2P)
   WebRTC DataChannel com ICE host-only (iceServers: []) —
   nenhum dado ou sinalização passa por servidor externo.
   ============================================================ */

const SYNC_PREFIX = 'VIDA-SYNC1:';
const SYNC_CHUNK_SIZE = 8000;
const SYNC_BUFFER_LIMIT = 65536;

let syncSession = null;
let syncSheetObserver = null;

/* ---------- código de pareamento (base64 UTF-8) ---------- */

function syncUtf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function syncUtf8Decode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c < 0x80) out += String.fromCharCode(c);
    else if (c < 0xe0) out += String.fromCharCode(((c & 31) << 6) | (bytes[++i] & 63));
    else if (c < 0xf0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[++i] & 63) << 6) | (bytes[++i] & 63));
    else {
      const cp = (((c & 7) << 18) | ((bytes[++i] & 63) << 12) | ((bytes[++i] & 63) << 6) | (bytes[++i] & 63)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return out;
}

function syncB64(str) {
  const bytes = syncUtf8Encode(String(str));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function syncUnb64(b64) {
  const bin = atob(b64);
  const bytes = new Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return syncUtf8Decode(bytes);
}

function syncEncodeCode(kind, sdp) {
  const tag = kind === 'offer' ? 'O' : kind === 'answer' ? 'A' : '';
  if (!tag) throw new Error('Tipo de código inválido');
  return SYNC_PREFIX + tag + ':' + syncB64(sdp);
}

function syncDecodeCode(code) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!clean.startsWith(SYNC_PREFIX)) throw new Error('Código não reconhecido');
  const rest = clean.slice(SYNC_PREFIX.length);
  const kind = rest.startsWith('O:') ? 'offer' : rest.startsWith('A:') ? 'answer' : '';
  if (!kind) throw new Error('Código inválido');
  let sdp;
  try {
    sdp = syncUnb64(rest.slice(2));
  } catch (e) {
    throw new Error('Código inválido');
  }
  if (!/^v=0/.test(sdp)) throw new Error('Código inválido');
  return { kind, sdp };
}

/* ---------- bloqueio / resumo / importação ---------- */

function syncChunkText(text, size = SYNC_CHUNK_SIZE) {
  const s = String(text || '');
  const out = [];
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
  return out.length ? out : [''];
}

function syncJoinChunks(chunks) {
  return (chunks || []).join('');
}

function syncSummary(data) {
  const count = (v) => (Array.isArray(v) ? v.length : 0);
  return {
    sender: (data && data.settings && String(data.settings.name || '').trim()) || 'Outro aparelho',
    transactions: count(data && data.transactions),
    events: count(data && data.events),
    tasks: count(data && data.tasks),
    goals: count(data && data.goals),
    accounts: count(data && data.accounts),
    categories: count(data && data.categories),
  };
}

function syncSummaryText(s) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
  return `${n(s.transactions)} lançamento${n(s.transactions) === 1 ? '' : 's'}, ${n(s.events)} evento${n(s.events) === 1 ? '' : 's'}, ${n(s.tasks)} tarefa${n(s.tasks) === 1 ? '' : 's'} e ${n(s.goals)} meta${n(s.goals) === 1 ? '' : 's'}`;
}

function syncImportParsed(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.categories)) return false;
  try { localStorage.setItem(AUTOBACKUP_KEY, JSON.stringify(db)); } catch (e) { /* ignora */ }
  db = normalizeDB(parsed);
  db.settings.onboarded = true;
  saveDB();
  applyTheme();
  if (typeof refresh === 'function') refresh();
  return true;
}

/* ---------- sessão WebRTC ---------- */

function syncSupported() {
  return typeof RTCPeerConnection !== 'undefined';
}

function syncDispose() {
  const s = syncSession;
  syncSession = null;
  if (!s) return;
  if (s.connectTimer) {
    try { clearTimeout(s.connectTimer); } catch (e) { /* ignora */ }
    s.connectTimer = null;
  }
  try { if (s.dc) s.dc.close(); } catch (e) { /* ignora */ }
  try { if (s.pc) s.pc.close(); } catch (e) { /* ignora */ }
}

function syncSetStatus(which, text) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(which === 'recv' ? 'sync-recv-status' : 'sync-send-status');
  if (el) el.textContent = text;
}

function syncFail(message) {
  const s = syncSession;
  if (!s) return;
  syncSetStatus(s.role === 'receiver' ? 'recv' : 'send', message);
  try { toast(message); } catch (e) { /* ignora */ }
  syncDispose();
}

function syncNewPeer(role) {
  syncDispose();
  const s = {
    role,
    pc: null,
    dc: null,
    meta: null,
    chunks: [],
    received: 0,
    expected: 0,
    outChunks: null,
    accepted: false,
    rejected: false,
    done: false,
    connectTimer: null,
  };
  syncSession = s;
  s.pc = new RTCPeerConnection({ iceServers: [] });
  s.pc.addEventListener('connectionstatechange', () => {
    if (syncSession !== s) return;
    const st = s.pc.connectionState;
    if (st === 'failed' || st === 'closed') syncFail('A conexão foi encerrada. Verifique se os dois aparelhos estão na mesma rede Wi-Fi.');
  });
  return s;
}

function syncWireSenderChannel(s) {
  const dc = s.dc;
  dc.addEventListener('open', () => {
    if (syncSession !== s) return;
    if (s.connectTimer) { clearTimeout(s.connectTimer); s.connectTimer = null; }
    try { syncSendMeta(s); } catch (e) {
      syncSetStatus('send', 'Falha ao iniciar o envio.');
      syncDispose();
    }
  });
  dc.addEventListener('message', (ev) => {
    if (syncSession !== s) return;
    let msg = null;
    try { msg = JSON.parse(String(ev.data == null ? '' : ev.data)); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'accept' && !s.accepted) {
      s.accepted = true;
      syncStartSending(s);
    } else if (msg.t === 'reject') {
      s.rejected = true;
      syncSetStatus('send', 'O outro aparelho recusou a transferência.');
      toast('Transferência recusada');
      syncDispose();
    } else if (msg.t === 'done') {
      s.done = true;
      syncSetStatus('send', 'Dados recebidos pelo outro aparelho.');
      toast('Dados enviados');
      syncDispose();
    } else if (msg.t === 'error') {
      s.done = true;
      syncSetStatus('send', 'O outro aparelho não conseguiu importar os dados.');
      toast('O outro aparelho não conseguiu importar');
      syncDispose();
    }
  });
  dc.addEventListener('close', () => {
    if (syncSession !== s) return;
    if (!s.done && !s.rejected && s.accepted) {
      syncSetStatus('send', 'Conexão encerrada antes da confirmação.');
      syncDispose();
    }
  });
}

function syncSendMeta(s) {
  const text = exportDBText();
  const chunks = syncChunkText(text);
  const summary = syncSummary(db);
  s.outChunks = chunks;
  s.expected = chunks.length;
  s.received = 0;
  s.dc.send(JSON.stringify({
    t: 'meta',
    n: chunks.length,
    chars: text.length,
    sender: summary.sender,
    summary: { transactions: summary.transactions, events: summary.events, tasks: summary.tasks, goals: summary.goals, accounts: summary.accounts, categories: summary.categories },
  }));
  syncSetStatus('send', 'Conectado. Aguardando confirmação do outro aparelho...');
}

function syncWaitDrain(dc) {
  return new Promise((resolve) => {
    if (!dc || typeof dc.bufferedAmount !== 'number' || dc.bufferedAmount <= SYNC_BUFFER_LIMIT) { resolve(); return; }
    let iv = null;
    let to = null;
    const cleanup = () => {
      if (iv !== null) { clearInterval(iv); iv = null; }
      if (to !== null) { clearTimeout(to); to = null; }
    };
    const check = () => {
      if (!dc || dc.readyState !== 'open' || typeof dc.bufferedAmount !== 'number' || dc.bufferedAmount <= SYNC_BUFFER_LIMIT) {
        cleanup();
        resolve();
      }
    };
    iv = setInterval(check, 30);
    to = setTimeout(() => { cleanup(); resolve(); }, 5000);
  });
}

async function syncStartSending(s) {
  try {
    const chunks = s.outChunks || [];
    syncSetStatus('send', 'Enviando dados...');
    for (let i = 0; i < chunks.length; i++) {
      if (syncSession !== s || !s.dc || s.dc.readyState !== 'open') throw new Error('Conexão encerrada');
      s.dc.send('C:' + chunks[i]);
      if (i % 10 === 9) syncSetStatus('send', `Enviando dados... ${Math.round(((i + 1) / chunks.length) * 100)}%`);
      if (typeof s.dc.bufferedAmount === 'number' && s.dc.bufferedAmount > SYNC_BUFFER_LIMIT) await syncWaitDrain(s.dc);
    }
    syncSetStatus('send', 'Dados enviados. Aguardando confirmação de importação...');
  } catch (e) {
    if (syncSession === s) {
      syncSetStatus('send', 'Falha ao enviar: ' + ((e && e.message) || 'erro'));
      syncDispose();
    }
  }
}

function syncWaitIce(pc, timeout = 4000) {
  return new Promise((resolve) => {
    if (!pc || pc.iceGatheringState === 'complete' || pc.connectionState === 'closed' || pc.signalingState === 'closed') {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { pc.removeEventListener('icegatheringstatechange', onState); } catch (e) { /* ignora */ }
      resolve();
    };
    const onState = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, timeout);
    pc.addEventListener('icegatheringstatechange', onState);
    if (pc.iceGatheringState === 'complete') finish();
  });
}

async function syncCreateOffer() {
  if (!syncSupported()) throw new Error('Este navegador não suporta transferência direta (WebRTC).');
  const s = syncNewPeer('sender');
  s.dc = s.pc.createDataChannel('vidaplus-sync', { ordered: true });
  syncWireSenderChannel(s);
  const offer = await s.pc.createOffer();
  await s.pc.setLocalDescription(offer);
  await syncWaitIce(s.pc);
  if (syncSession !== s) throw new Error('Conexão cancelada.');
  return { sdp: s.pc.localDescription.sdp, session: s };
}

async function syncApplyAnswer(answerCode) {
  const s = syncSession;
  if (!s || s.role !== 'sender' || !s.dc) throw new Error('Gere um código de envio primeiro.');
  const { kind, sdp } = syncDecodeCode(answerCode);
  if (kind !== 'answer') throw new Error('Cole o código de resposta gerado pelo outro aparelho.');
  await s.pc.setRemoteDescription({ type: 'answer', sdp });
  if (syncSession !== s) return;
  if (s.connectTimer) clearTimeout(s.connectTimer);
  s.connectTimer = setTimeout(() => {
    if (syncSession === s && (!s.dc || s.dc.readyState !== 'open')) {
      syncFail('Não foi possível conectar. Verifique se os dois aparelhos estão na mesma rede Wi-Fi.');
    }
  }, 25000);
}

async function syncCreateAnswer(offerCode) {
  if (!syncSupported()) throw new Error('Este navegador não suporta transferência direta (WebRTC).');
  const { kind, sdp } = syncDecodeCode(offerCode);
  if (kind !== 'offer') throw new Error('Cole o código de envio gerado no outro aparelho.');
  const s = syncNewPeer('receiver');
  s.pc.addEventListener('datachannel', (ev) => {
    if (syncSession !== s) return;
    s.dc = ev.channel;
    syncWireReceiverChannel(s);
  });
  await s.pc.setRemoteDescription({ type: 'offer', sdp });
  const answer = await s.pc.createAnswer();
  await s.pc.setLocalDescription(answer);
  await syncWaitIce(s.pc);
  if (syncSession !== s) throw new Error('Conexão cancelada.');
  return { sdp: s.pc.localDescription.sdp, session: s };
}

function syncWireReceiverChannel(s) {
  const dc = s.dc;
  if (!dc) return;
  const connectedText = 'Conectado. Aguardando dados do outro aparelho...';
  dc.addEventListener('open', () => {
    if (syncSession !== s) return;
    syncSetStatus('recv', connectedText);
  });
  dc.addEventListener('close', () => {
    if (syncSession !== s) return;
    if (s.done || s.rejected) return;
    syncSetStatus('recv', 'Conexão encerrada antes de concluir.');
    syncDispose();
  });
  dc.addEventListener('message', (ev) => {
    if (syncSession !== s) return;
    const data = String(ev.data == null ? '' : ev.data);
    if (data.startsWith('C:')) {
      if (!s.accepted || s.done) return;
      s.chunks.push(data.slice(2));
      s.received++;
      if (s.received > s.expected) return;
      if (s.received % 10 === 0) syncSetStatus('recv', `Recebendo dados... ${Math.round((s.received / s.expected) * 100)}%`);
      if (s.received === s.expected) syncFinishReceive(s);
      return;
    }
    let msg = null;
    try { msg = JSON.parse(data); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'meta') syncOnMeta(s, msg);
  });
  if (dc.readyState === 'open') syncSetStatus('recv', connectedText);
}

function syncOnMeta(s, msg) {
  if (s.meta || s.done) return;
  const n = Math.floor(Number(msg.n));
  if (!isFinite(n) || n < 1 || n > 100000) {
    syncSetStatus('recv', 'Dados de pareamento inválidos.');
    syncDispose();
    return;
  }
  const raw = msg.summary && typeof msg.summary === 'object' ? msg.summary : {};
  const num = (v) => {
    const x = Math.floor(Number(v));
    return isFinite(x) && x > 0 ? x : 0;
  };
  s.meta = {
    sender: String(msg.sender || 'Outro aparelho').slice(0, 80),
    n,
    summary: { transactions: num(raw.transactions), events: num(raw.events), tasks: num(raw.tasks), goals: num(raw.goals) },
  };
  s.expected = n;
  s.chunks = [];
  s.received = 0;
  syncSetStatus('recv', 'Dados recebidos do outro aparelho. Confirme abaixo para importar.');
  syncShowIncoming(s);
}

function syncClearIncoming() {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('sync-incoming');
  if (box) { box.hidden = true; box.innerHTML = ''; }
}

function syncShowIncoming(s) {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('sync-incoming');
  if (!box || !s.meta) return;
  const m = s.meta;
  box.innerHTML = `
    <div class="insight-item" style="align-items:flex-start;margin-top:12px">
      <div class="quick-ic blue" style="width:32px;height:32px;border-radius:10px">${icon('wifi')}</div>
      <div><b>${esc(m.sender)}</b> quer enviar dados para este aparelho:<br>${esc(syncSummaryText(m.summary))}.<br><span class="hint">Seus dados atuais serão guardados no backup automático antes de serem substituídos.</span></div>
    </div>
    <div class="form-actions" style="margin-top:10px">
      <button class="btn ghost" type="button" id="sync-reject">Recusar</button>
      <button class="btn primary" type="button" id="sync-accept">Aceitar e importar</button>
    </div>`;
  box.hidden = false;
  const accept = box.querySelector('#sync-accept');
  const reject = box.querySelector('#sync-reject');
  if (accept) accept.addEventListener('click', () => {
    if (!syncAcceptTransfer()) syncSetStatus('recv', 'Não foi possível aceitar a transferência.');
  });
  if (reject) reject.addEventListener('click', () => { syncRejectTransfer(); });
}

function syncAcceptTransfer() {
  const s = syncSession;
  if (!s || s.role !== 'receiver' || !s.meta || s.accepted || s.done || !s.dc) return false;
  try {
    s.dc.send(JSON.stringify({ t: 'accept' }));
  } catch (e) {
    return false;
  }
  s.accepted = true;
  syncClearIncoming();
  syncSetStatus('recv', 'Recebendo dados...');
  return true;
}

function syncRejectTransfer() {
  const s = syncSession;
  if (!s || s.role !== 'receiver' || !s.meta || s.done) return false;
  s.rejected = true;
  try { if (s.dc) s.dc.send(JSON.stringify({ t: 'reject' })); } catch (e) { /* ignora */ }
  syncClearIncoming();
  syncSetStatus('recv', 'Transferência recusada.');
  toast('Transferência recusada');
  setTimeout(() => { if (syncSession === s) syncDispose(); }, 300);
  return true;
}

function syncFinishReceive(s) {
  const text = syncJoinChunks(s.chunks);
  s.chunks = [];
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  const okShape = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.transactions) && Array.isArray(parsed.categories);
  if (!okShape) {
    s.done = true;
    try { s.dc.send(JSON.stringify({ t: 'error' })); } catch (e) { /* ignora */ }
    syncSetStatus('recv', 'Os dados recebidos não são um backup válido do Vida+.');
    toast('Dados inválidos — nada alterado');
    syncDispose();
    return;
  }
  const summary = syncSummary(parsed);
  if (!syncImportParsed(parsed)) {
    s.done = true;
    try { s.dc.send(JSON.stringify({ t: 'error' })); } catch (e) { /* ignora */ }
    syncSetStatus('recv', 'Não foi possível importar os dados.');
    syncDispose();
    return;
  }
  s.done = true;
  try { s.dc.send(JSON.stringify({ t: 'done' })); } catch (e) { /* ignora */ }
  syncSetStatus('recv', `Dados importados: ${syncSummaryText(summary)}.`);
  toast('Dados recebidos do outro aparelho');
  const target = s;
  setTimeout(() => { if (syncSession === target) syncDispose(); }, 400);
}

/* ---------- interface (Ajustes → Transferir dados) ---------- */

function openSyncSheet() {
  if (typeof document === 'undefined') return;
  syncDispose();
  if (syncSheetObserver) {
    try { syncSheetObserver.disconnect(); } catch (e) { /* ignora */ }
    syncSheetObserver = null;
  }
  const supported = syncSupported();
  openSheet(`
    ${sheetHead('Transferir dados (P2P)')}
    <p class="sheet-lead">Envie seus dados direto para o outro navegador, sem servidor externo e sem passar pela internet. Os dois aparelhos precisam estar na mesma rede Wi-Fi e com o Vida+ aberto.</p>
    ${supported ? '' : '<p class="hint" id="sync-support-hint" style="color:var(--red)">Este navegador não suporta transferência direta (WebRTC). Use Exportar/Importar por arquivo.</p>'}
    <div class="seg" id="sync-mode">
      <button class="seg-btn active" type="button" data-sync-mode="send">Enviar daqui</button>
      <button class="seg-btn" type="button" data-sync-mode="receive">Receber aqui</button>
    </div>
    <div id="sync-send-panel">
      <p class="hint">Gere o QR ou copie o código. No aparelho que recebe, leia o QR pela câmera ou cole o texto. Depois, leia o QR de resposta ou copie o código de volta.</p>
      <button class="btn primary block" type="button" id="sync-gen-offer" style="margin-top:10px" ${supported ? '' : 'disabled'}>${icon('wifi')}Gerar código de envio</button>
      <div id="sync-offer-box" hidden>
        <label class="field-label" for="sync-offer-code">Código de envio</label>
        <textarea class="code-box" id="sync-offer-code" readonly></textarea>
        <div class="sync-qr" id="sync-offer-qr" hidden></div>
        <button class="btn ghost small block" type="button" id="sync-copy-offer">${icon('copy')}Copiar código de envio</button>
      </div>
      <div id="sync-answer-box" hidden>
        <label class="field-label" for="sync-answer-code">Leia o QR de resposta ou cole o código recebido</label>
        <textarea class="code-box" id="sync-answer-code" placeholder="Cole o código de resposta..."></textarea>
        <button class="btn ghost small block" type="button" data-scan-target="sync-answer-code">Ler QR code com a câmera</button>
        <button class="btn primary block" type="button" id="sync-send-start" ${supported ? '' : 'disabled'}>${icon('send')}Conectar e enviar</button>
      </div>
      <p class="hint" id="sync-send-status"></p>
    </div>
    <div id="sync-recv-panel" hidden>
      <label class="field-label" for="sync-recv-offer">Leia o QR de envio ou cole o código recebido</label>
      <textarea class="code-box" id="sync-recv-offer" placeholder="Cole o código de envio..."></textarea>
      <button class="btn ghost small block" type="button" data-scan-target="sync-recv-offer">Ler QR code com a câmera</button>
      <button class="btn primary block" type="button" id="sync-recv-answer-btn" ${supported ? '' : 'disabled'}>${icon('wifi')}Gerar código de resposta</button>
      <div id="sync-recv-answer-box" hidden>
        <label class="field-label" for="sync-recv-answer">Envie este código de resposta de volta</label>
        <textarea class="code-box" id="sync-recv-answer" readonly></textarea>
        <div class="sync-qr" id="sync-answer-qr" hidden></div>
        <button class="btn ghost small block" type="button" id="sync-copy-answer">${icon('copy')}Copiar código de resposta</button>
      </div>
      <div id="sync-incoming" hidden></div>
      <p class="hint" id="sync-recv-status"></p>
    </div>`, {
    onMount(sh) {
      const byId = (id) => sh.querySelector('#' + id);
      let cameraStream = null;
      let cameraFrame = 0;
      const stopScanner = () => {
        if (cameraFrame) cancelAnimationFrame(cameraFrame);
        cameraFrame = 0;
        if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
        cameraStream = null;
        const box = byId('sync-scanner');
        if (box) { box.hidden = true; box.innerHTML = ''; }
      };
      const showQr = (boxId, code) => {
        const box = byId(boxId);
        if (!box) return;
        box.hidden = true;
        box.innerHTML = '';
        try {
          if (typeof qrcode !== 'function') throw new Error('Biblioteca QR indisponível');
          const qr = qrcode(0, 'L');
          qr.addData(code);
          qr.make();
          box.innerHTML = qr.createImgTag(4, 8);
          const img = box.querySelector('img');
          if (img) { img.alt = 'QR code de pareamento Vida+'; img.width = 220; img.height = 220; }
          box.hidden = false;
        } catch (e) {
          box.textContent = 'Este código ficou grande demais para o QR. Use o botão Copiar código.';
          box.hidden = false;
        }
      };
      const startScanner = async (targetId) => {
        stopScanner();
        let box = byId('sync-scanner');
        if (!box) {
          box = document.createElement('div');
          box.id = 'sync-scanner';
          box.className = 'sync-scanner';
          byId('sync-mode').after(box);
        }
        box.innerHTML = '<video playsinline muted aria-label="Câmera para ler QR code"></video><p class="hint">Aponte a câmera para o QR code do outro aparelho.</p><button class="btn ghost small block" type="button" data-stop-scanner>Parar câmera</button>';
        box.hidden = false;
        box.querySelector('[data-stop-scanner]').addEventListener('click', stopScanner);
        try {
          if (!navigator.mediaDevices?.getUserMedia || typeof jsQR !== 'function') throw new Error('Câmera ou leitor QR indisponível neste navegador. Cole o código manualmente.');
          cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
          const video = box.querySelector('video');
          video.srcObject = cameraStream;
          await video.play();
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const scan = () => {
            if (!cameraStream || box.hidden) return;
            if (video.readyState >= 2) {
              canvas.width = Math.min(video.videoWidth, 800);
              canvas.height = Math.round(video.videoHeight * canvas.width / video.videoWidth);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const result = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
              if (result?.data) {
                try {
                  const parsed = syncDecodeCode(result.data);
                  const expected = targetId === 'sync-recv-offer' ? 'offer' : 'answer';
                  if (parsed.kind !== expected) throw new Error('Este QR pertence à outra etapa do pareamento.');
                  byId(targetId).value = result.data;
                  byId(targetId).dispatchEvent(new Event('input', { bubbles: true }));
                  stopScanner();
                  toast('Código lido. Toque em conectar para continuar.');
                  return;
                } catch (e) {
                  if (e.message !== 'Este QR pertence à outra etapa do pareamento.') {
                    box.querySelector('.hint').textContent = 'QR inválido. Mantenha o código Vida+ visível para a câmera.';
                  } else box.querySelector('.hint').textContent = e.message;
                }
              }
            }
            cameraFrame = requestAnimationFrame(scan);
          };
          cameraFrame = requestAnimationFrame(scan);
        } catch (e) {
          stopScanner();
          toast((e && e.message) || 'Não foi possível abrir a câmera. Cole o código manualmente.');
        }
      };
      const clearDynamic = () => {
        for (const id of ['sync-offer-box', 'sync-answer-box', 'sync-recv-answer-box', 'sync-incoming']) {
          const el = byId(id);
          if (el) el.hidden = true;
        }
        const incoming = byId('sync-incoming');
        if (incoming) incoming.innerHTML = '';
        for (const id of ['sync-offer-qr', 'sync-answer-qr']) {
          const qr = byId(id);
          if (qr) { qr.hidden = true; qr.innerHTML = ''; }
        }
        for (const id of ['sync-offer-code', 'sync-answer-code', 'sync-recv-answer']) {
          const el = byId(id);
          if (el) el.value = '';
        }
        const sendSt = byId('sync-send-status');
        const recvSt = byId('sync-recv-status');
        if (sendSt) sendSt.textContent = '';
        if (recvSt) recvSt.textContent = '';
      };
      byId('sync-mode').addEventListener('click', (e) => {
        const b = e.target.closest('[data-sync-mode]');
        if (!b) return;
        const mode = b.dataset.syncMode;
        byId('sync-mode').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        byId('sync-send-panel').hidden = mode !== 'send';
        byId('sync-recv-panel').hidden = mode !== 'receive';
        stopScanner();
        syncDispose();
        clearDynamic();
        const recvOffer = byId('sync-recv-offer');
        if (recvOffer) recvOffer.value = '';
      });
      byId('sync-gen-offer').addEventListener('click', async () => {
        const btn = byId('sync-gen-offer');
        btn.disabled = true;
        syncDispose();
        clearDynamic();
        syncSetStatus('send', 'Gerando código de envio...');
        try {
          const out = await syncCreateOffer();
          byId('sync-offer-code').value = syncEncodeCode('offer', out.sdp);
          byId('sync-offer-box').hidden = false;
          showQr('sync-offer-qr', byId('sync-offer-code').value);
          byId('sync-answer-box').hidden = false;
          syncSetStatus('send', 'Envie o código acima para o outro aparelho e cole a resposta abaixo.');
        } catch (e) {
          syncSetStatus('send', (e && e.message) || 'Não foi possível gerar o código.');
          syncDispose();
        } finally {
          btn.disabled = false;
        }
      });
      byId('sync-copy-offer').addEventListener('click', async () => {
        const ok = await copyText(byId('sync-offer-code').value);
        toast(ok ? 'Código de envio copiado' : 'Não foi possível copiar');
      });
      byId('sync-send-start').addEventListener('click', async () => {
        const btn = byId('sync-send-start');
        btn.disabled = true;
        try {
          await syncApplyAnswer(byId('sync-answer-code').value);
          syncSetStatus('send', 'Conectando ao outro aparelho...');
        } catch (e) {
          syncDispose();
          syncSetStatus('send', ((e && e.message) || 'Não foi possível conectar.') + ' Gere um novo código de envio.');
        } finally {
          btn.disabled = false;
        }
      });
      byId('sync-recv-answer-btn').addEventListener('click', async () => {
        const btn = byId('sync-recv-answer-btn');
        btn.disabled = true;
        syncDispose();
        clearDynamic();
        syncSetStatus('recv', 'Gerando código de resposta...');
        try {
          const out = await syncCreateAnswer(byId('sync-recv-offer').value);
          byId('sync-recv-answer').value = syncEncodeCode('answer', out.sdp);
          byId('sync-recv-answer-box').hidden = false;
          showQr('sync-answer-qr', byId('sync-recv-answer').value);
          syncSetStatus('recv', 'Envie o código de resposta de volta e aguarde a confirmação.');
        } catch (e) {
          syncDispose();
          syncSetStatus('recv', (e && e.message) || 'Não foi possível gerar a resposta.');
        } finally {
          btn.disabled = false;
        }
      });
      sh.querySelectorAll('[data-scan-target]').forEach((button) => button.addEventListener('click', () => startScanner(button.dataset.scanTarget)));
      byId('sync-copy-answer').addEventListener('click', async () => {
        const ok = await copyText(byId('sync-recv-answer').value);
        toast(ok ? 'Código de resposta copiado' : 'Não foi possível copiar');
      });
      if (typeof MutationObserver !== 'undefined') {
        const rootEl = document.getElementById('sheet-root');
        if (rootEl) {
          syncSheetObserver = new MutationObserver(() => {
            if (!document.body.contains(sh)) {
              if (syncSheetObserver) { syncSheetObserver.disconnect(); syncSheetObserver = null; }
              stopScanner();
              syncDispose();
            }
          });
          syncSheetObserver.observe(rootEl, { childList: true });
        }
      }
    },
  });
}
