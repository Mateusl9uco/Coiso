/* Asks the model for a floor plan and validates the result before using it. */

import { loadState, saveState } from './state.js';
import { injectPrompt } from './prompt.js';
import { renderPanel } from './panel.js';

const GRID_PLAN = 12; // plan coordinates are 0..12

export function buildPlanPrompt(settings) {
  return (
    'Create the floor plan of this scene. Reply ONLY with JSON, no text before or after, ' +
    'in this shape: {"rooms":[{"id":"living","name":"Living Room","desc":"short description, max 10 words",' +
    '"x":0,"y":0,"w":4,"h":3,"doors":["kitchen"]}]}. ' +
    `Rules: 3-${settings.maxRooms} rooms; x, y, w, h are integers on a 0-${GRID_PLAN} grid; ` +
    'rooms must not overlap; doors lists ids of rooms connected to this one; ' +
    'connected rooms must share a wall.'
  );
}

/** Extracts the JSON object and keeps only well-formed rooms. */
export function parsePlan(raw, maxRooms) {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  const data = JSON.parse(json);
  if (!Array.isArray(data.rooms) || !data.rooms.length) {
    throw new Error('plan has no rooms');
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

  const rooms = data.rooms.slice(0, maxRooms).map((r, i) => ({
    id: String(r.id ?? `room${i}`),
    name: String(r.name ?? r.id ?? `Room ${i + 1}`).slice(0, 40),
    desc: String(r.desc ?? '').slice(0, 120),
    x: clamp(r.x, 0, GRID_PLAN),
    y: clamp(r.y, 0, GRID_PLAN),
    w: clamp(r.w, 1, 6),
    h: clamp(r.h, 1, 6),
    doors: Array.isArray(r.doors) ? r.doors.map(String) : [],
  }));

  return rooms;
}

export async function generatePlan(settings) {
  const c = SillyTavern.getContext();
  try {
    c.toastr?.info?.('Generating floor plan…', 'Posmap');
    const raw = await c.generateQuietPrompt(buildPlanPrompt(settings), false, true);
    const rooms = parsePlan(raw, settings.maxRooms);

    const state = loadState();
    state.rooms = rooms;
    state.currentRoom = rooms[0].id;
    state.positions = {};
    saveState(state);

    injectPrompt(state, settings);
    renderPanel({ onRegenerate: () => generatePlan(settings) });
    c.toastr?.success?.('Floor plan ready', 'Posmap');
  } catch (err) {
    console.error('[posmap] plan generation failed', err);
    c.toastr?.error?.('Could not generate the plan. Try again.', 'Posmap');
  }
}
