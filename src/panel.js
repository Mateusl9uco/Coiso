/* The floating panel: tabs, canvas and footer buttons. */

import { loadState, getSettings } from './state.js';
import { drawPlan, drawRoom, roomCards, esc } from './render.js';

const ui = { tab: 'rooms', mode: 'room' };
let panel = null;
let regenerate = () => {};

/* Pan with one pointer, zoom with the wheel or a pinch. */
function attachPanZoom(box) {
  const g = box.querySelector('.pm-g');
  let z = 1, x = 0, y = 0;
  const pointers = new Map();
  let lastDist = null;
  const clampZoom = v => Math.min(4, Math.max(0.5, v));
  const apply = () => g.setAttribute('transform', `translate(${x} ${y}) scale(${z})`);

  box.addEventListener('wheel', e => {
    e.preventDefault();
    z = clampZoom(z * (e.deltaY < 0 ? 1.12 : 0.9));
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
      if (lastDist) z = clampZoom(z * (dist / lastDist));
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

function build() {
  const el = document.createElement('div');
  el.id = 'posmap-panel';
  el.innerHTML = `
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

  el.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { ui.tab = tab.dataset.tab; return renderPanel(); }
    if (e.target.closest('#pm-toggle')) {
      ui.mode = ui.mode === 'room' ? 'plan' : 'room';
      return renderPanel();
    }
    if (e.target.closest('#pm-regen')) regenerate();
  });
  return el;
}

function ensure() {
  if (!panel) panel = build();
  const chatEl = document.getElementById('chat');
  if (chatEl && panel.parentElement !== chatEl) chatEl.appendChild(panel);
  return panel;
}

/** Re-draws the whole panel from the current state. */
export function renderPanel(opts = {}) {
  if (opts.onRegenerate) regenerate = opts.onRegenerate;

  const el = ensure();
  const settings = getSettings();
  const state = loadState();
  el.style.display = settings.enabled ? '' : 'none';
  el.style.setProperty('--pm-accent', settings.accent);

  el.querySelectorAll('[data-tab]').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === ui.tab));

  const toggle = el.querySelector('#pm-toggle');
  toggle.style.display = ui.tab === 'positions' ? '' : 'none';
  toggle.textContent = ui.mode === 'room' ? 'Show plan' : 'Show room';

  const body = el.querySelector('.pm-body');
  if (!state.rooms.length) {
    body.innerHTML = `<div class="pm-empty"><div class="pm-orb"></div>No floor plan yet.</div>`;
  } else if (ui.tab === 'rooms') {
    body.innerHTML = drawPlan(state.rooms, state.currentRoom)
      + `<div class="pm-cards">${roomCards(state.rooms, state.currentRoom)}</div>`;
  } else {
    const room = state.rooms.find(r => r.id === state.currentRoom);
    const title = ui.mode === 'room'
      ? `<div class="pm-title">📍 ${esc(room?.name ?? '—')}</div>` : '';
    body.innerHTML = title + (ui.mode === 'room'
      ? drawRoom(settings.gridSize, state.positions)
      : drawPlan(state.rooms, state.currentRoom));
  }

  body.querySelectorAll('.pm-view').forEach(attachPanZoom);
}
