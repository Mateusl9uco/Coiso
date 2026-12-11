import {
  eventSource, event_types, setExtensionPrompt, extension_prompt_types,
  generateQuietPrompt
} from '../../../../script.js';

const EXT = 'posmap';
const POS_RE = /<pos>([\s\S]*?)<\/pos>/g;
const CELL = 40;     // tamanho de uma unidade na planta
const GRID = 10;     // grade interna de cada cômodo (0-9)

const state = {
  rooms: [],           // [{id, name, desc, x, y, w, h, doors: []}]
  currentRoom: null,
  positions: {},       // {char: [x,y], user: [x,y]}
  tab: 'rooms',        // 'rooms' | 'positions'
  mode: 'room'         // 'room' (interior) | 'plan' (planta toda)
};

let panel = null;

/* ---------- persistência ---------- */

function loadState() {
  const saved = SillyTavern.getContext().chatMetadata[EXT];
  state.rooms = saved?.rooms ?? [];
  state.currentRoom = saved?.currentRoom ?? null;
  state.positions = saved?.positions ?? {};
}

function saveState() {
  const ctx = SillyTavern.getContext();
  ctx.chatMetadata[EXT] = {
    rooms: state.rooms,
    currentRoom: state.currentRoom,
    positions: state.positions
  };
  ctx.saveMetadata();
}

/* ---------- prompt compacto (vai todo turno, bem curto) ---------- */

function injectPrompt() {
  if (!state.rooms.length) {
    setExtensionPrompt(EXT, '', extension_prompt_types.IN_CHAT, 0);
    return;
  }
  const plan = state.rooms
    .map(r => `${r.id}(${r.desc})${r.doors.length ? '->' + r.doors.join(',') : ''}`)
    .join('; ');
  const p = state.positions;
  const pos = `char@${p.char?.join(',') ?? '?'} user@${p.user?.join(',') ?? '?'}`;

  setExtensionPrompt(
    EXT,
    `[Planta: ${plan}] [Cômodo atual: ${state.currentRoom ?? '?'}; ${pos}] ` +
    `Ao final de cada resposta emita <pos>{"room":"id","char":[x,y],"user":[x,y]}</pos>, ` +
    `com x,y de 0 a 9 dentro do cômodo.`,
    extension_prompt_types.IN_CHAT,
    0
  );
}

/* ---------- geração da planta ---------- */

async function generatePlan() {
  const prompt =
    'Crie a planta do local desta cena. Responda SOMENTE com JSON, sem texto antes ou depois, ' +
    'no formato {"rooms":[{"id":"sala","name":"Sala","desc":"descrição curta, até 10 palavras",' +
    '"x":0,"y":0,"w":4,"h":3,"doors":["cozinha"]}]}. ' +
    'Regras: entre 4 e 7 cômodos; x, y, w, h são inteiros numa grade de 0 a 12; ' +
    'cômodos não se sobrepõem; doors lista os ids dos cômodos ligados a este por porta, ' +
    'e cômodos ligados devem encostar um no outro.';

  try {
    toastr?.info?.('Gerando a planta...');
    const raw = await generateQuietPrompt(prompt, false, true);
    const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
    const data = JSON.parse(json);

    state.rooms = data.rooms;
    state.currentRoom = data.rooms[0]?.id ?? null;
    state.positions = {};
    saveState();
    injectPrompt();
    renderPanel();
  } catch (e) {
    console.error('[posmap] falha ao gerar planta', e);
    toastr?.error?.('Não consegui gerar a planta. Tenta de novo.');
  }
}

/* ---------- leitura da resposta do modelo ---------- */

eventSource.on(event_types.MESSAGE_RECEIVED, (id) => {
  const msg = SillyTavern.getContext().chat[id];
  if (!msg) return;

  let found = null;
  msg.mes = msg.mes.replace(POS_RE, (_, json) => {
    try { found = JSON.parse(json); } catch (e) { console.warn('[posmap] pos inválida', e); }
    return '';
  }).trim();

  if (found) {
    if (found.room) state.currentRoom = found.room;
    state.positions = { char: found.char, user: found.user };
    saveState();
  }
  injectPrompt();
  renderPanel();
});

/* ---------- desenho ---------- */

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function svgWrap(content, viewBox) {
  return `<div class="pm-view">
    <svg viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">
      <g class="pm-g">${content}</g>
    </svg>
  </div>`;
}

function drawPlan() {
  const max = 13 * CELL;
  const rooms = state.rooms.map(r => {
    const cur = r.id === state.currentRoom;
    return `<rect x="${r.x * CELL}" y="${r.y * CELL}" width="${r.w * CELL}" height="${r.h * CELL}"
              fill="${cur ? '#3a4f3a' : '#2b2b2b'}" stroke="${cur ? '#9f9' : '#888'}"
              stroke-width="${cur ? 3 : 1.5}"/>
            <text x="${(r.x + r.w / 2) * CELL}" y="${(r.y + r.h / 2) * CELL}"
              text-anchor="middle" font-size="13" fill="#eee">${escapeHtml(r.name)}</text>`;
  }).join('');
  return svgWrap(rooms, `0 0 ${max} ${max}`);
}

function drawRoom() {
  const size = GRID * 30;
  let grid = '';
  for (let i = 0; i <= GRID; i++) {
    grid += `<line x1="${i * 30}" y1="0" x2="${i * 30}" y2="${size}" stroke="#444"/>
             <line x1="0" y1="${i * 30}" x2="${size}" y2="${i * 30}" stroke="#444"/>`;
  }
  const dot = (p, color, label) => !p ? '' : `
    <circle cx="${p[0] * 30 + 15}" cy="${p[1] * 30 + 15}" r="11" fill="${color}"/>
    <text x="${p[0] * 30 + 15}" y="${p[1] * 30 + 19}" text-anchor="middle"
          font-size="12" fill="#000">${label}</text>`;
  return svgWrap(
    grid + dot(state.positions.char, '#e8a0bf', 'C') + dot(state.positions.user, '#9ec5e8', 'U'),
    `0 0 ${size} ${size}`
  );
}

function attachPanZoom(box) {
  const g = box.querySelector('.pm-g');
  let z = 1, x = 0, y = 0, drag = null;
  const apply = () => g.setAttribute('transform', `translate(${x} ${y}) scale(${z})`);

  box.addEventListener('wheel', e => {
    e.preventDefault();
    z = Math.min(4, Math.max(0.5, z * (e.deltaY < 0 ? 1.1 : 0.9)));
    apply();
  }, { passive: false });

  box.addEventListener('pointerdown', e => {
    drag = { sx: e.clientX - x, sy: e.clientY - y };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    x = e.clientX - drag.sx;
    y = e.clientY - drag.sy;
    apply();
  });
  box.addEventListener('pointerup', () => { drag = null; });
  apply();
}

/* ---------- painel ---------- */

function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement('div');
  panel.id = 'posmap-panel';
  panel.innerHTML = `
    <div class="pm-tabs">
      <button data-tab="rooms">Cômodos</button>
      <button data-tab="positions">Posições</button>
    </div>
    <div class="pm-body"></div>
    <div class="pm-foot">
      <button id="pm-toggle">Ver planta</button>
      <button id="pm-regen">Regerar planta</button>
    </div>`;

  panel.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.dataset.tab; return renderPanel(); }
    if (e.target.id === 'pm-toggle') {
      state.mode = state.mode === 'room' ? 'plan' : 'room';
      return renderPanel();
    }
    if (e.target.id === 'pm-regen') generatePlan();
  });
  return panel;
}

function renderPanel() {
  const p = ensurePanel();
  p.querySelectorAll('[data-tab]').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === state.tab));

  const toggle = p.querySelector('#pm-toggle');
  toggle.style.display = state.tab === 'positions' ? '' : 'none';
  toggle.textContent = state.mode === 'room' ? 'Ver planta' : 'Ver cômodo';

  const body = p.querySelector('.pm-body');
  if (!state.rooms.length) {
    body.innerHTML = '<p class="pm-empty">Sem planta ainda.</p>';
  } else if (state.tab === 'rooms') {
    const cards = state.rooms.map(r => `
      <div class="pm-card ${r.id === state.currentRoom ? 'cur' : ''}">
        <b>${escapeHtml(r.name)}</b> — ${escapeHtml(r.desc)}
      </div>`).join('');
    body.innerHTML = drawPlan() + `<div class="pm-cards">${cards}</div>`;
  } else {
    const room = state.rooms.find(r => r.id === state.currentRoom);
    const title = state.mode === 'room' ? `<div class="pm-title">${escapeHtml(room?.name ?? '')}</div>` : '';
    body.innerHTML = title + (state.mode === 'room' ? drawRoom() : drawPlan());
  }

  body.querySelectorAll('.pm-view').forEach(attachPanZoom);

  // sempre no fim do chat
  document.getElementById('chat')?.appendChild(p);
}

/* ---------- ciclo do chat ---------- */

eventSource.on(event_types.CHAT_CHANGED, () => {
  loadState();
  injectPrompt();
  renderPanel();
  const ctx = SillyTavern.getContext();
  if (!state.rooms.length && ctx.chat.length <= 1) {
    setTimeout(generatePlan, 500);   // chat novo: gera a planta sozinho
  }
});
