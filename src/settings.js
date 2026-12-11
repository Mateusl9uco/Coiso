/* Injects the settings block into SillyTavern's Extensions panel. */

import { EXT, getSettings, saveSettings } from './state.js';
import { renderPanel } from './panel.js';

const TEMPLATE_PATH = `third-party/${EXT}`;

export async function mountSettings() {
  const c = SillyTavern.getContext();
  const host = document.getElementById('extensions_settings');
  if (!host) return;

  const html = await c.renderExtensionTemplateAsync(TEMPLATE_PATH, 'settings', {});
  const wrap = document.createElement('div');
  wrap.id = `${EXT}-settings`;
  wrap.innerHTML = html;
  host.appendChild(wrap);

  const settings = getSettings();

  wrap.querySelectorAll('[data-setting]').forEach(input => {
    const key = input.dataset.setting;
    const isCheck = input.type === 'checkbox';
    const read = () => (isCheck ? input.checked : input.value);

    // reflect saved values in the controls
    if (isCheck) input.checked = !!settings[key];
    else input.value = settings[key];

    const label = wrap.querySelector(`[data-setting-label="${key}"]`);
    if (label && input.type === 'range') label.textContent = input.value;

    input.addEventListener('input', () => {
      const v = read();
      settings[key] = input.type === 'range' || input.type === 'number' ? Number(v) : v;
      if (label && input.type === 'range') label.textContent = v;
      saveSettings();
      renderPanel();
    });
  });
}
