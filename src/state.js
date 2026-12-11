/* Chat state (saved per chat) and user settings (saved globally). */

export const EXT = 'posmap';

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  autoGenerate: true,
  gridSize: 10,      // interior grid per room: 6..16
  maxRooms: 7,       // 3..8
  accent: '#ff7ac8',
});

const ctx = () => SillyTavern.getContext();

/* Story state: lives in chat metadata, so it follows the chat. */
export function loadState() {
  const saved = ctx().chatMetadata?.[EXT] ?? {};
  return {
    rooms: saved.rooms ?? [],
    currentRoom: saved.currentRoom ?? null,
    positions: saved.positions ?? {},
  };
}

export function saveState(state) {
  const c = ctx();
  c.chatMetadata[EXT] = {
    rooms: state.rooms,
    currentRoom: state.currentRoom,
    positions: state.positions,
  };
  c.saveMetadata();
}

/* User preferences: global, saved through SillyTavern's settings. */
export function getSettings() {
  const store = ctx().extensionSettings;
  store[EXT] = { ...DEFAULT_SETTINGS, ...(store[EXT] ?? {}) };
  return store[EXT];
}

export function saveSettings() {
  ctx().saveSettingsDebounced();
}
