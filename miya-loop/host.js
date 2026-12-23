import { normalizeLocale, t } from './i18n.js';
import { playSplash } from './splash-choreography.js';
import { mountWallpaper } from './wallpaper.js';
import { clampPetPosition, createPet, decodeSheet, homePetPosition, loadManifest, readPetPosition } from './pet-engine.js';
import { findComposer } from './compact.js';
import { pathFromNode } from './reveal.js';
import {
  apiFetch,
  apiJson,
  bindHostEffort,
  createComposerPeek,
  createContextDock,
  createSettingsPanel,
  cycleMaterial,
  hostCompact,
  nudge,
} from './widgets.js';

function ensureCss(base) {
  if (document.getElementById('miya-theme-css')) return;
  const link = document.createElement('link');
  link.id = 'miya-theme-css';
  link.rel = 'stylesheet';
  link.href = `${base}/miya-loop/theme.css`;
  document.documentElement.append(link);
}

function elevateApp() {
  for (const child of document.body.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.id?.startsWith('miya-') || child.classList.contains('miya-splash')) continue;
    const style = getComputedStyle(child);
    if (style.position === 'static') child.style.position = 'relative';
    if (!child.style.zIndex) child.style.zIndex = '1';
  }
}

export async function mount(config) {
  if (window.__MIYA_HOST__) return window.__MIYA_HOST__;
  const base = config.base.replace(/\/$/, '');
  const api = { base, token: config.token };
  ensureCss(base);
  document.documentElement.classList.add('miya-on');

  let settings = await apiJson(api, '/api/settings');
  let catalog = await apiJson(api, '/api/catalog');
  let locale = normalizeLocale(settings.locale);

  const wallpaper = mountWallpaper({ base, host: document.body });
  const themeOf = () => catalog.themes.find((item) => item.id === settings.themeId) || catalog.themes[0];
  await wallpaper.show(themeOf(), settings);
  elevateApp();

  const dock = createContextDock({
    onCompact: async () => {
      const local = hostCompact();
      if (!local.ok) await apiJson(api, '/api/compact', { method: 'POST', body: '{}' });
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

  const effort = bindHostEffort({
    locale: () => locale,
    effort: settings.effort,
    onChange: (next) => {
      pet?.react?.('think');
      updateSettings({ effort: next });
    },
    onFallback: () => {
      dock.root.dataset.note = t(locale, 'effort.fallback');
    },
  });

  let pet = null;
  let petStage = null;

  const peek = createComposerPeek({
    findComposer: () => findComposer(document),
    getPetStage: () => petStage,
    onOrb: (id) => onOrb(id),
  });

  function composerRect() {
    const node = findComposer(document);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  }

  function removeDuplicatePets() {
    for (const node of document.querySelectorAll('#miya-composer-peek, #miya-pet-stage')) {
      if (node !== petStage) node.remove();
    }
  }

  async function ensurePet() {
    removeDuplicatePets();
    if (!settings.petEnabled) {
      petStage?.remove();
      pet?.destroy();
      pet = null;
      petStage = null;
      return;
    }
    if (pet) return;
    petStage = document.createElement('div');
    petStage.id = 'miya-pet-stage';
    const canvas = document.createElement('canvas');
    const bubble = document.createElement('div');
    bubble.className = 'miya-bubble';
    bubble.hidden = true;
    petStage.append(bubble, canvas);
    document.body.append(petStage);
    try {
      const manifest = await loadManifest(base);
      const decoded = await decodeSheet({
        base,
        manifest,
        workerUrl: `${base}/miya-loop/pet-worker.js`,
      });
      const saved = readPetPosition();
      const petSize = (globalThis.innerWidth || 1280) < 720 ? 148 : 220;
      petStage.style.width = `${petSize}px`;
      petStage.style.height = `${petSize + 24}px`;
      const home = homePetPosition(petSize);
      const spot = clampPetPosition(saved?.x ?? home.x, saved?.y ?? home.y, petSize);
      pet = createPet({
        canvas,
        bubble,
        frames: decoded.frames,
        locale: () => locale,
        stage: petStage,
        x: spot.x,
        y: spot.y,
        size: petSize,
        getUsage: () => lastUsage,
        getComposerRect: () => composerRect(),
      });
      pet.moveTo(spot.x, spot.y);
      removeDuplicatePets();
    } catch (error) {
      console.warn('[miya] pet unavailable', error);
    }
  }

  function paint() {
    locale = normalizeLocale(settings.locale);
    document.documentElement.lang = locale;
    wallpaper.apply(settings);
    dock.render(locale, lastUsage);
    settingsPanel.render(locale, settings, catalog);
    peek.render(locale);
    effort.slider.render(locale, settings.effort || effort.effort);
  }

  let lastUsage = { available: false };

  async function refreshWallpaper() {
    catalog = await apiJson(api, '/api/catalog');
    settings = await apiJson(api, '/api/settings');
    await wallpaper.show(themeOf(), settings);
    paint();
  }

  async function updateSettings(patch) {
    settings = await apiJson(api, '/api/settings', { method: 'POST', body: JSON.stringify(patch) });
    if (patch.effort) effort.setEffort(patch.effort);
    await wallpaper.show(themeOf(), settings);
    paint();
    await ensurePet();
  }

  async function selectTheme(id) {
    const result = await apiJson(api, '/api/wallpaper/select', {
      method: 'POST',
      body: JSON.stringify({ id, mode: settings.mode }),
    });
    settings = result.settings;
    await refreshWallpaper();
  }

  async function importFile(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    try {
      const result = await apiJson(api, '/api/wallpaper/import', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataBase64: btoa(binary) }),
      });
      settings = result.settings;
      await refreshWallpaper();
    } catch {
      dock.root.dataset.note = t(locale, 'import.bad');
    }
  }

  function splashMode() {
    if (settings.splash === 'once') return settings.splashSeen ? 'off' : 'full';
    return settings.splash;
  }

  async function markSplashSeen() {
    if (settings.splash !== 'once' || settings.splashSeen) return;
    settings = await apiJson(api, '/api/settings', {
      method: 'POST',
      body: JSON.stringify({ splashSeen: true }),
    });
  }

  async function replaySplash() {
    await playSplash({
      mode: settings.splash === 'fast' ? 'fast' : 'full',
      skipLabel: t(locale, 'splash.skip'),
      host: document.body,
    });
  }

  function onOrb(id) {
    if (id === 'material') updateSettings({ material: cycleMaterial(settings.material) });
    if (id === 'blur') updateSettings({ blur: nudge(settings.blur, settings.blur >= 36 ? -8 : 6, 0, 40) });
    if (id === 'brightness') updateSettings({ brightness: nudge(settings.brightness, settings.brightness >= 1.1 ? -0.16 : 0.08, 0.25, 1.2) });
    if (id === 'splash') replaySplash();
    if (id === 'settings') {
      settingsPanel.render(locale, settings, catalog);
      settingsPanel.toggle();
    }
  }

  async function pollContext() {
    try {
      lastUsage = await apiJson(api, '/api/context-usage');
      dock.render(locale, lastUsage);
    } catch {
      // Companion may be restarting.
    }
  }

  function connectEvents() {
    try {
      const source = new EventSource(`${base}/api/events`);
      source.addEventListener('settings', (event) => {
        settings = JSON.parse(event.data);
        refreshWallpaper().then(() => ensurePet()).catch(() => {});
      });
      source.addEventListener('wallpaper', () => { refreshWallpaper().catch(() => {}); });
      source.addEventListener('context', (event) => {
        lastUsage = JSON.parse(event.data);
        dock.render(locale, lastUsage);
      });
      source.addEventListener('command', (event) => {
        const command = JSON.parse(event.data);
        if (command.type === 'compact') hostCompact();
        if (command.type === 'splash') replaySplash();
        if (command.type === 'effort' && command.effort) updateSettings({ effort: command.effort });
        if (command.type === 'pet-reset') pet?.resetHome?.();
        if (command.type === 'pet-error') pet?.react?.('error');
      });
      source.onerror = () => {};
    } catch {
      // Polling still covers context usage.
    }
  }

  function onHostResize() {
    if (!pet) return;
    if (pet.isPerched?.()) {
      pet.perch(composerRect());
      return;
    }
    const pos = pet.position();
    const petSize = (globalThis.innerWidth || 1280) < 720 ? 148 : 220;
    const next = clampPetPosition(pos.x, pos.y, petSize);
    pet.moveTo(next.x, next.y);
  }

  function bindPetReactions() {
    document.addEventListener('click', (event) => {
      const send = event.target?.closest?.('[data-testid="send-button"], button[aria-label*="Send" i], button[aria-label*="发送"]');
      if (send) pet?.react?.('send');
    }, true);
  }

  function bindFileReveal() {
    document.addEventListener('contextmenu', (event) => {
      const filePath = pathFromNode(event.target);
      if (!filePath) return;
      event.preventDefault();
      const existing = document.getElementById('miya-reveal-menu');
      existing?.remove();
      const menu = document.createElement('button');
      menu.id = 'miya-reveal-menu';
      menu.type = 'button';
      menu.className = 'miya-btn miya-reveal-menu';
      menu.textContent = t(locale, 'reveal.explorer');
      menu.style.left = `${Math.min(event.clientX, window.innerWidth - 220)}px`;
      menu.style.top = `${Math.min(event.clientY, window.innerHeight - 48)}px`;
      menu.addEventListener('click', async () => {
        menu.remove();
        try {
          await apiJson(api, '/api/reveal', { method: 'POST', body: JSON.stringify({ path: filePath }) });
        } catch {
          pet?.react?.('error');
        }
      });
      document.body.append(menu);
      const dismiss = () => {
        menu.remove();
        document.removeEventListener('pointerdown', dismiss, true);
      };
      setTimeout(() => document.addEventListener('pointerdown', dismiss, true), 0);
    }, true);
  }

  let thinking = false;
  function pollThinking() {
    const busy = Boolean(document.querySelector('[aria-busy="true"], [data-thinking="true"]'));
    const failed = Boolean(document.querySelector('[data-status="error"], [aria-invalid="true"], .error, [class*="error-banner"]'));
    if (busy && !thinking) pet?.react?.('think');
    if (!busy && thinking) pet?.react?.(failed ? 'error' : 'done');
    thinking = busy;
  }

  paint();
  await ensurePet();
  connectEvents();
  pollContext();
  bindPetReactions();
  bindFileReveal();
  window.addEventListener('resize', onHostResize);
  const contextTimer = setInterval(pollContext, 2500);
  const elevateTimer = setInterval(elevateApp, 2000);
  const thinkTimer = setInterval(pollThinking, 1200);

  const initialSplash = splashMode();
  if (initialSplash !== 'off') {
    playSplash({
      mode: initialSplash,
      skipLabel: t(locale, 'splash.skip'),
      host: document.body,
    }).then(() => markSplashSeen()).catch(() => {});
  }

  const host = {
    config: api,
    destroy() {
      clearInterval(contextTimer);
      clearInterval(elevateTimer);
      clearInterval(thinkTimer);
      window.removeEventListener('resize', onHostResize);
      wallpaper.destroy();
      effort.destroy();
      peek.destroy();
      pet?.destroy();
    },
  };
  window.__MIYA_HOST__ = host;
  return host;
}
