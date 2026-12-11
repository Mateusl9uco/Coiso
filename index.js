/*
 * Posmap — live floor plan + character positions for SillyTavern.
 * Uses SillyTavern.getContext() so it doesn't rely on fragile relative imports.
 */

const EXT = 'posmap';
const POS_RE = /<pos>([\s\S]*?)<\/pos>/g;
const GRID = 10;              // interior grid per room (0..9)
const CELL = 40;              // plan unit size
const PLAN_UNITS = 14;        // plan canvas (0..13)

const state = {
  rooms: [],                  // [{id, name, desc, x, y, w, h, doors: []}]
  currentRoom: null,
  positions: {},              // { char: [x, y], user: [x, y] }
  tab: 'rooms',               // 'rooms' | 'positions'
  mode: 'room',               // 'room' | 'plan'
};

let panel = null;

const ctx = () => SillyTavern.getContext();

/* ---------- persistence ---------- */

function loadState() {
  const saved = ctx().chatMetadata?.[EXT];
  state.rooms = saved?.rooms ?? [];
  state.currentRoom = saved?.currentRoom ?? null;
  state.positions = saved?.positions ?? {};
}

function saveState() {
  const c = ctx();
  c.chatMetadata[EXT] = {
    rooms: state.rooms,
    currentRoom: state.currentRoom,
    positions: state.positions,
  };
  c.saveMetadata();
}

/* ---------- compact prompt (sent every turn, kept short for tokens) ---------- */

function injectPrompt() {
  const c = ctx();
  if (!state.rooms.length) {
    c.setExtensionPrompt(EXT, '', c.extensionPromptTypes.IN_CHAT, 0);
    return;
  }
  const plan = state.rooms
    .map(r => `${r.id}(${r.desc})${r.doors.length ? '->' + r.doors.join(',') : ''}`)
    .join('; ');
  const p = state.positions;
  const pos = `char@${p.char?.join(',') ?? '?'} user@${p.user?.join(',') ?? '?'}`;

  c.setExtensionPrompt(
    EXT,
    `[Floor plan: ${plan}] [Current room: ${state.currentRoom ?? '?'}; ${pos}] ` +
    `At the end of every reply, output <pos>{"room":"id","char":[x,y],"user":[x,y]}</pos> ` +
    `with x,y integers 0-9 inside the room.`,
    c.extensionPromptTypes.IN_CHAT,
    0
  );
}

/* ---------- plan generation ---------- */

async function generatePlan() {
  const c = ctx();
  const prompt =
    'Create the floor plan of this scene. Reply ONLY with JSON, no text before or after, ' +
    'in this shape: {"rooms":[{"id":"living","name":"Living Room","desc":"short description, max 10 words",' +
    '"x":0,"y":0,"w":4,"h":3,"doors":["kitchen"]}]}. ' +
    'Rules: 4 to 7 rooms; x, y, w, h are integers on a 0-12 grid; rooms must not overlap; ' +
    'doors lists ids of rooms connected to this one; connected rooms must share a wall.';

  try {
    toastr?.info?.('Generating floor plan…', 'Posmap');
    const raw = await c.generateQuietPrompt(prompt, false, true);
    const data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));

    state.rooms = data.rooms;
    state.currentRoom = data.rooms[0]?.id ?? null;
    state.positions = {};
    saveState();
    injectPrompt();
    renderPanel();
    toastr?.success?.('Floor plan ready ✨', 'Posmap');
  } catch (err) {
    console.error('[posmap] plan generation failed', err);
    toastr?.error?.('Could not generate the plan. Try again.', 'Posmap');
  }
}

/* ---------- reading the model's reply ---------- */

function onMessageReceived(id) {
  const msg = ctx().chat[id];
  if (!msg) return;

  let found = null;
  msg.mes = msg.mes.replace(POS_RE, (_, json) => {
    try { found = JSON.parse(json); }
    catch (err) { console.warn('[posmap] bad <pos> tag', err); }
    return '';
  }).trim();

  if (found) {
    if (found.room) state.currentRoom = found.room;
    state.positions = { char: found.char, user: found.user };
    saveState();
  }
  injectPrompt();
  renderPanel();
}

/* ---------- drawing ---------- */

const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const roomHue = i => (i * 67 + 200) % 360;

const DEFS = `
  <defs>
    <filter id="pm-glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="3" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="pm-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1a1036"/>
      <stop offset="100%" stop-color="#0b2a3a"/>
    </linearGradient>
  </defs>`;

function svgWrap(content, viewBox) {
  return `<div class="pm-view">
    <svg viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">
      ${DEFS}
      <rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#pm-bg)"/>
      <g class="pm-g">${content}</g>
    </svg>
  </div>`;
}

function drawPlan() {
  const max = PLAN_UNITS * CELL;
  const rooms = state.rooms.map((r, i) => {
    const cur = r.id === state.currentRoom;
    const hue = roomHue(i);
    const x = r.x * CELL, y = r.y * CELL, w = r.w * CELL, h = r.h * CELL;
    return `
      <g class="pm-room ${cur ? 'is-current' : ''}">
        <rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="10"
          fill="hsla(${hue}, 70%, 55%, ${cur ? 0.35 : 0.14})"
          stroke="hsl(${hue}, 90%, ${cur ? 70 : 60}%)"
          stroke-width="${cur ? 3 : 1.5}"
          ${cur ? 'filter="url(#pm-glow)"' : ''}/>
        <text x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle"
          font-size="13" font-weight="600" fill="#fff">${esc(r.name)}</text>
      </g>`;
  }).join('');
  return svgWrap(rooms, `0 0 ${max} ${max}`);
}

function drawRoom() {
  const size = GRID * 30;
  let grid = '';
  for (let i = 0; i <= GRID; i++) {
    grid += `<line x1="${i * 30}" y1="0" x2="${i * 30}" y2="${size}" stroke="rgba(180,140,255,0.15)"/>
             <line x1="0" y1="${i * 30}" x2="${size}" y2="${i * 30}" stroke="rgba(180,140,255,0.15)"/>`;
  }
  const dot = (p, color, label, cls) => !p ? '' : `
    <g class="pm-dot ${cls}">
      <circle cx="${p[0] * 30 + 15}" cy="${p[1] * 30 + 15}" r="12" fill="${color}" filter="url(#pm-glow)"/>
      <text x="${p[0] * 30 + 15}" y="${p[1] * 30 + 19}" text-anchor="middle"
        font-size="12" font-weight="700" fill="#14072a">${label}</text>
    </g>`;
  return svgWrap(
    grid +
    dot(state.positions.char, '#ff7ac8', 'C', 'is-char') +
    dot(state.positions.user, '#5ef0ff', 'U', 'is-user'),
    `0 0 ${size} ${size}`
  );
}

/* pan & zoom (mouse wheel + drag; pinch on touch) */
function attachPanZoom(box) {
  const g = box.querySelector('.pm-g');
  let z = 1, x = 0, y = 0;
  const pointers = new Map();
  let lastDist = null;

  const apply = () => g.setAttribute('transform', `translate(${x} ${y}) scale(${z})`);

  box.addEventListener('wheel', e => {
    e.preventDefault();
    z = Math.min(4, Math.max(0.5, z * (e.deltaY < 0 ? 1.12 : 0.9)));
    apply();
  }, { passive: false });

  box.addEventListener('pointerdown', e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    box.setPointerCapture(e.pointerId);
  });

  box.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      x += e.clientX - prev.x;
      y += e.clientY - prev.y;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastDist) z = Math.min(4, Math.max(0.5, z * (dist / lastDist)));
      lastDist = dist;
    }
    apply();
  });

  const release = e => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastDist = null;
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  apply();
}

/* ---------- panel ---------- */

function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement('div');
  panel.id = 'posmap-panel';
  panel.innerHTML = `
    <header class="pm-header">
      <div class="pm-brand"><span class="pm-spark">✦</span> Posmap</div>
      <nav class="pm-tabs">
        <button data-tab="rooms">Rooms</button>
        <button data-tab="positions">Positions</button>
      </nav>
    </header>
    <div class="pm-body"></div>
    <footer class="pm-foot">
      <button id="pm-toggle" class="pm-ghost">Show plan</button>
      <button id="pm-regen" class="pm-accent">↻ Regenerate</button>
    </footer>`;

  panel.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.dataset.tab; return renderPanel(); }
    if (e.target.closest('#pm-toggle')) {
      state.mode = state.mode === 'room' ? 'plan' : 'room';
      return renderPanel();
    }
    if (e.target.closest('#pm-regen')) generatePlan();
  });
  return panel;
}

function renderPanel() {
  const p = ensurePanel();
  p.querySelectorAll('[data-tab]').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === state.tab));

  const toggle = p.querySelector('#pm-toggle');
  toggle.style.display = state.tab === 'positions' ? '' : 'none';
  toggle.textContent = state.mode === 'room' ? 'Show plan' : 'Show room';

  const body = p.querySelector('.pm-body');

  if (!state.rooms.length) {
    body.innerHTML = `<div class="pm-empty"><div class="pm-orb"></div>No floor plan yet.</div>`;
  } else if (state.tab === 'rooms') {
    const cards = state.rooms.map((r, i) => `
      <div class="pm-card ${r.id === state.currentRoom ? 'is-current' : ''}"
           style="--hue:${roomHue(i)}">
        <div class="pm-card-name">${esc(r.name)}</div>
        <div class="pm-card-desc">${esc(r.desc)}</div>
        ${r.id === state.currentRoom ? '<span class="pm-chip">you are here</span>' : ''}
      </div>`).join('');
    body.innerHTML = drawPlan() + `<div class="pm-cards">${cards}</div>`;
  } else {
    const room = state.rooms.find(r => r.id === state.currentRoom);
    const title = state.mode === 'room'
      ? `<div class="pm-title">📍 ${esc(room?.name ?? '—')}</div>` : '';
    body.innerHTML = title + (state.mode === 'room' ? drawRoom() : drawPlan());
  }

  body.querySelectorAll('.pm-view').forEach(attachPanZoom);
  ctx().document?.getElementById?.('chat')?.appendChild(p);
}

/* ---------- chat lifecycle ---------- */

function onChatChanged() {
  loadState();
  injectPrompt();
  renderPanel();
  const c = ctx();
  if (!state.rooms.length && c.chat.length <= 1) {
    setTimeout(generatePlan, 500);   // fresh chat: generate the plan automatically
  }
}

const c0 = ctx();
c0.eventSource.on(c0.eventTypes.MESSAGE_RECEIVED, onMessageReceived);
c0.eventSource.on(c0.eventTypes.CHAT_CHANGED, onChatChanged);
