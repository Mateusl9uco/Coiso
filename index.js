/*
 * Posmap entry point.
 * Keeps only wiring here: lifecycle hooks and event subscriptions.
 * Everything else lives in ./src.
 */

import { loadState, saveState, getSettings, EXT } from './src/state.js';
import { injectPrompt, consumePosTag } from './src/prompt.js';
import { generatePlan } from './src/generate.js';
import { renderPanel } from './src/panel.js';
import { mountSettings } from './src/settings.js';

const ctx = SillyTavern.getContext();
const { eventSource, eventTypes } = ctx;

function onMessageReceived(id) {
  const msg = ctx.chat[id];
  if (!msg) return;

  const found = consumePosTag(msg);
  if (found) {
    const state = loadState();
    if (found.room) state.currentRoom = found.room;
    state.positions = { char: found.char, user: found.user };
    saveState(state);
  }

  injectPrompt(loadState(), getSettings());
  renderPanel({ onRegenerate: () => generatePlan(getSettings()) });
}

function onChatChanged() {
  const state = loadState();
  const settings = getSettings();
  injectPrompt(state, settings);
  renderPanel({ onRegenerate: () => generatePlan(getSettings()) });

  // Fresh chat with no plan yet: generate one automatically if enabled.
  if (settings.autoGenerate && !state.rooms.length && ctx.chat.length <= 1) {
    setTimeout(() => generatePlan(getSettings()), 500);
  }
}

function init() {
  mountSettings();
  eventSource.on(eventTypes.MESSAGE_RECEIVED, onMessageReceived);
  eventSource.on(eventTypes.CHAT_CHANGED, onChatChanged);
  console.info(`[${EXT}] loaded`);
}

init();
