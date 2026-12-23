import { normalizeLocale, t } from './i18n.js';
import { playSplash } from './splash-choreography.js';
import { mountWallpaper } from './wallpaper.js';
import { clampPetPosition, createPet, decodeSheet, homePetPosition, loadManifest, readPetPosition } from './pet-engine.js';
import { sendCompact } from './compact.js';
import {
  apiJson,
  createComposerPeek,
  createContextDock,
  createEffortSlider,
  createSettingsPanel,
  cycleMaterial,
  nudge,
} from './widgets.js';

const base = location.origin;
const api = { base, token: '' };

const state = {
  settings: null,
  catalog: null,
  usage: { available: false },
  locale: 'zh-CN',
};

const wallpaper = mountWallpaper({ base, host: document.body });
const effort = createEffortSlider({
  onChange: (next) => {
    pet?.react?.('think');
    updateSettings({ effort: next });
  },
});
document.getElementById('demo-effort-slot').append(effort.root);

const dock = createContextDock({
  onCompact: () => {
    const input = document.getElementById('demo-input');
    input.value = '/compact';
    sendCompact(document);
    state.usage = {
      available: true,
      totalInputTokens: 20444,
      cacheHitRate: 0,
      model: 'gemini-4-neon-high',
      inputTokens: 20444,
      cacheReadTokens: 0,
    };
    dock.render(state.locale, state.usage);
  },
});
document.body.append(dock.root);

const settingsPanel = createSettingsPanel({
  base,
  onChange: (patch) => updateSettings(patch),
  onSelect: (id) => selectTheme(id),
  onImport: (file) => importFile(file),
  onReplay: () => replaySplash(),
});
document.body.append(settingsPanel.root);

let pet = null;
let petStage = null;
let sampleLine = true;
const petView = { size: 180 };

const peek = createComposerPeek({
  findComposer: () => document.getElementById('demo-composer'),
  getPetStage: () => petStage,
  onOrb: (id) => onOrb(id),
});

function themeOf() {
  return state.catalog.themes.find((item) => item.id === state.settings.themeId) || state.catalog.themes[0];
}

function paintChrome() {
  const locale = state.locale;
  document.documentElement.lang = locale;
  document.getElementById('demo-kicker').textContent = t(locale, 'demo.preview');
  document.getElementById('demo-title').textContent = t(locale, 'app.edition');
  document.getElementById('demo-sub').textContent = t(locale, 'app.tagline');
  document.getElementById('demo-lang-label').textContent = t(locale, 'settings.language');
  document.getElementById('demo-settings-btn').textContent = t(locale, 'settings.title');
  document.getElementById('demo-model').textContent = t(locale, 'demo.model');
  document.getElementById('demo-input').placeholder = t(locale, 'demo.composer');
  document.getElementById('demo-send').textContent = t(locale, 'demo.send');
  document.getElementById('demo-line-1').textContent = t(locale, 'demo.line1');
  document.getElementById('demo-name-you').textContent = t(locale, 'demo.you');
  document.getElementById('demo-name-miya').textContent = locale === 'zh-TW' ? '星彌' : locale.startsWith('zh') ? '星弥' : locale === 'ja' ? 'ミヤ' : locale === 'ko' ? '미야' : 'Miya';
  if (sampleLine) document.getElementById('demo-line-2').textContent = t(locale, 'demo.line2');
  document.getElementById('demo-locale').value = locale;
  effort.render(locale, state.settings.effort);
  dock.render(locale, state.usage);
  settingsPanel.render(locale, state.settings, state.catalog);
  peek.render(locale);
}

async function updateSettings(patch) {
  state.settings = await apiJson(api, '/api/settings', { method: 'POST', body: JSON.stringify(patch) });
  state.locale = normalizeLocale(state.settings.locale);
  await wallpaper.show(themeOf(), state.settings);
  paintChrome();
  await ensurePet();
}

async function selectTheme(id) {
  const result = await apiJson(api, '/api/wallpaper/select', {
    method: 'POST',
    body: JSON.stringify({ id, mode: state.settings.mode }),
  });
  state.settings = result.settings;
  state.catalog = await apiJson(api, '/api/catalog');
  await wallpaper.show(themeOf(), state.settings);
  paintChrome();
}

async function importFile(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  const result = await apiJson(api, '/api/wallpaper/import', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, dataBase64: btoa(binary) }),
  });
  state.settings = result.settings;
  state.catalog = await apiJson(api, '/api/catalog');
  await wallpaper.show(themeOf(), state.settings);
  paintChrome();
}

function splashMode() {
  if (state.settings.splash === 'once') return state.settings.splashSeen ? 'off' : 'full';
  return state.settings.splash;
}

async function markSplashSeen() {
  if (state.settings.splash !== 'once' || state.settings.splashSeen) return;
  state.settings = await apiJson(api, '/api/settings', {
    method: 'POST',
    body: JSON.stringify({ splashSeen: true }),
  });
}

async function replaySplash() {
  await playSplash({
    mode: state.settings.splash === 'off' || state.settings.splash === 'once' ? 'fast' : state.settings.splash,
    skipLabel: t(state.locale, 'splash.skip'),
    host: document.body,
  });
}

function onOrb(id) {
  if (id === 'material') updateSettings({ material: cycleMaterial(state.settings.material) });
  if (id === 'blur') updateSettings({ blur: nudge(state.settings.blur, state.settings.blur >= 36 ? -8 : 6, 0, 40) });
  if (id === 'brightness') updateSettings({ brightness: nudge(state.settings.brightness, state.settings.brightness >= 1.1 ? -0.16 : 0.08, 0.25, 1.2) });
  if (id === 'splash') replaySplash();
  if (id === 'settings') settingsPanel.toggle();
}

function composerRect() {
  const node = document.getElementById('demo-composer');
  if (!node) return null;
  const rect = node.getBoundingClientRect();
  return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
}

function defaultPetSpot() {
  const mobile = window.innerWidth < 720;
  petView.size = mobile ? 148 : 220;
  return homePetPosition(petView.size);
}

function placePet(reset = false) {
  if (!petStage) return;
  const mobile = window.innerWidth < 720;
  petView.size = mobile ? 148 : 220;
  petStage.style.width = `${petView.size}px`;
  petStage.style.height = `${petView.size + 24}px`;
  pet?.resize();
  if (reset) {
    pet?.resetHome?.();
    return;
  }
  if (pet?.isPerched?.()) {
    pet.perch(composerRect());
    return;
  }
  const saved = pet?.position?.() || readPetPosition();
  const spot = saved || defaultPetSpot();
  const clamped = clampPetPosition(spot.x, spot.y, petView.size);
  if (pet?.moveTo) pet.moveTo(clamped.x, clamped.y);
  else petStage.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`;
}

function removeDuplicatePets() {
  for (const node of document.querySelectorAll('#miya-composer-peek, #miya-pet-stage')) {
    if (node !== petStage) node.remove();
  }
}

async function ensurePet() {
  removeDuplicatePets();
  if (!state.settings.petEnabled) {
    pet?.destroy();
    petStage?.remove();
    pet = null;
    petStage = null;
    return;
  }
  if (pet) {
    placePet();
    return;
  }
  petStage = document.createElement('div');
  petStage.id = 'miya-pet-stage';
  const canvas = document.createElement('canvas');
  const bubble = document.createElement('div');
  bubble.className = 'miya-bubble';
  bubble.hidden = true;
  petStage.append(bubble, canvas);
  document.body.append(petStage);
  const manifest = await loadManifest(base);
  const decoded = await decodeSheet({ base, manifest, workerUrl: `${base}/miya-loop/pet-worker.js` });
  const spot = readPetPosition() || defaultPetSpot();
  pet = createPet({
    canvas,
    bubble,
    frames: decoded.frames,
    locale: () => state.locale,
    stage: petStage,
    x: spot.x,
    y: spot.y,
    get size() { return petView.size; },
    getUsage: () => state.usage,
    getComposerRect: () => composerRect(),
  });
  placePet();
  removeDuplicatePets();
}

async function refreshUsage() {
  try {
    const usage = await apiJson(api, '/api/context-usage');
    if (usage.available) state.usage = usage;
    else if (!state.usage.available) {
      state.usage = {
        available: true,
        totalInputTokens: 57799,
        cacheHitRate: 49558 / 57799,
        model: 'starlight-demo',
      };
    }
    dock.render(state.locale, state.usage);
  } catch {
    // Keep the last painted capsule.
  }
}

document.getElementById('demo-locale').addEventListener('change', (event) => {
  updateSettings({ locale: event.target.value });
});
document.getElementById('demo-settings-btn').addEventListener('click', () => settingsPanel.toggle());
document.getElementById('demo-send').addEventListener('click', () => {
  const input = document.getElementById('demo-input');
  const text = input.value.trim();
  if (!text) return;
  sampleLine = false;
  const msg = document.createElement('div');
  msg.className = 'demo-msg';
  const who = document.createElement('strong');
  who.textContent = t(state.locale, 'demo.you');
  const body = document.createElement('p');
  body.textContent = text;
  msg.append(who, body);
  document.getElementById('demo-chat').append(msg);
  input.value = '';
  pet?.react?.('send');
  setTimeout(() => pet?.react?.('done'), 1800);
});

window.addEventListener('resize', () => placePet());

async function boot() {
  const session = await apiJson(api, '/api/session');
  api.token = session.token;
  state.settings = await apiJson(api, '/api/settings');
  state.catalog = await apiJson(api, '/api/catalog');
  state.locale = normalizeLocale(state.settings.locale);
  document.documentElement.classList.add('miya-on');
  await wallpaper.show(themeOf(), state.settings);
  paintChrome();
  await ensurePet();
  await refreshUsage();
  setInterval(refreshUsage, 2500);
  try {
    const source = new EventSource(`${base}/api/events`);
    source.addEventListener('settings', (event) => {
      state.settings = JSON.parse(event.data);
      ensurePet().catch(() => {});
    });
    source.addEventListener('command', (event) => {
      const command = JSON.parse(event.data);
      if (command.type === 'pet-reset') placePet(true);
      if (command.type === 'pet-error') pet?.react?.('error');
    });
  } catch {
    // Preview still works without the event stream.
  }
  const mode = splashMode();
  if (mode !== 'off') {
    playSplash({
      mode,
      skipLabel: t(state.locale, 'splash.skip'),
      host: document.body,
    }).then(() => markSplashSeen()).catch(() => {});
  }
}

boot().catch((error) => {
  document.getElementById('demo-line-1').textContent = String(error.message || error);
});
