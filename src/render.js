/* Pure SVG generation. No DOM access here, so it is easy to test. */

export const CELL = 40;        // one plan unit in pixels
export const PLAN_UNITS = 14;  // plan canvas: 0..13

const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const roomHue = i => (i * 67 + 200) % 360;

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

function frame(content, viewBox) {
  return `<div class="pm-view">
    <svg viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">
      ${DEFS}
      <rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#pm-bg)"/>
      <g class="pm-g">${content}</g>
    </svg>
  </div>`;
}

export function drawPlan(rooms, currentRoom) {
  const max = PLAN_UNITS * CELL;
  const body = rooms.map((r, i) => {
    const cur = r.id === currentRoom;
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
  return frame(body, `0 0 ${max} ${max}`);
}

export function drawRoom(gridSize, positions) {
  const cell = 30;
  const size = gridSize * cell;
  let lines = '';
  for (let i = 0; i <= gridSize; i++) {
    lines += `<line x1="${i * cell}" y1="0" x2="${i * cell}" y2="${size}" stroke="rgba(180,140,255,0.15)"/>
              <line x1="0" y1="${i * cell}" x2="${size}" y2="${i * cell}" stroke="rgba(180,140,255,0.15)"/>`;
  }
  const dot = (p, color, label, cls) => !p ? '' : `
    <g class="pm-dot ${cls}">
      <circle cx="${p[0] * cell + cell / 2}" cy="${p[1] * cell + cell / 2}" r="12" fill="${color}" filter="url(#pm-glow)"/>
      <text x="${p[0] * cell + cell / 2}" y="${p[1] * cell + cell / 2 + 4}" text-anchor="middle"
        font-size="12" font-weight="700" fill="#14072a">${label}</text>
    </g>`;

  return frame(
    lines +
    dot(positions.char, '#ff7ac8', 'C', 'is-char') +
    dot(positions.user, '#5ef0ff', 'U', 'is-user'),
    `0 0 ${size} ${size}`
  );
}

export function roomCards(rooms, currentRoom) {
  return rooms.map((r, i) => `
    <div class="pm-card ${r.id === currentRoom ? 'is-current' : ''}" style="--hue:${roomHue(i)}">
      <div class="pm-card-name">${esc(r.name)}</div>
      <div class="pm-card-desc">${esc(r.desc)}</div>
      ${r.id === currentRoom ? '<span class="pm-chip">you are here</span>' : ''}
    </div>`).join('');
}

export { esc };
