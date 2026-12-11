/* Builds the per-turn prompt and reads the <pos> tag from model replies. */

import { EXT } from './state.js';

const POS_RE = /<pos>([\s\S]*?)<\/pos>/g;

const ctx = () => SillyTavern.getContext();

/** Keep the injected text short: it is sent on every generation. */
export function injectPrompt(state, settings) {
  const c = ctx();
  const { setExtensionPrompt, extensionPromptTypes } = c;

  if (!settings.enabled || !state.rooms.length) {
    setExtensionPrompt(EXT, '', extensionPromptTypes.IN_CHAT, 0);
    return;
  }

  const plan = state.rooms
    .map(r => `${r.id}(${r.desc})${r.doors.length ? '->' + r.doors.join(',') : ''}`)
    .join('; ');
  const p = state.positions;
  const where = `char@${p.char?.join(',') ?? '?'} user@${p.user?.join(',') ?? '?'}`;
  const max = settings.gridSize - 1;

  setExtensionPrompt(
    EXT,
    `[Floor plan: ${plan}] [Current room: ${state.currentRoom ?? '?'}; ${where}] ` +
    `At the end of every reply output <pos>{"room":"id","char":[x,y],"user":[x,y]}</pos> ` +
    `with integers 0-${max} inside the room.`,
    extensionPromptTypes.IN_CHAT,
    0
  );
}

/**
 * Removes every <pos> tag from the message text (so it is not shown)
 * and returns the last valid payload, or null.
 */
export function consumePosTag(msg) {
  let found = null;
  msg.mes = msg.mes
    .replace(POS_RE, (_, json) => {
      try {
        found = JSON.parse(json);
      } catch (err) {
        console.warn('[posmap] invalid <pos> payload', err);
      }
      return '';
    })
    .trim();
  return found;
}
