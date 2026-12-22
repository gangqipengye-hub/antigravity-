import { t } from './i18n.js';
import { EFFORTS, applyEffort, indexFromEffort, readEffortFromDom } from './fiber.js';
import { sendCompact } from './compact.js';

const MATERIALS = ['frost', 'crystal', 'aurora'];

export function apiFetch(config, pathname, options = {}) {
  const headers = new Headers(options.headers || {});
  if (config.token) headers.set('X-Miya-Token', config.token);
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer)) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${config.base}${pathname}`, { ...options, headers });
}

export async function apiJson(config, pathname, options = {}) {
  const response = await apiFetch(config, pathname, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createEffortSlider(options) {
  const root = el('div', 'miya-effort');
  root.id = 'miya-effort';
  root.setAttribute('role', 'radiogroup');
  const label = el('span', 'miya-effort-label');
  const track = el('div', 'miya-effort-track');
  const buttons = EFFORTS.map((item) => {
    const button = el('button', 'miya-effort-btn');
    button.type = 'button';
    button.dataset.effort = item.id;
    button.setAttribute('role', 'radio');
    button.addEventListener('click', () => options.onChange?.(item.id));
    track.append(button);
    return button;
  });
  root.append(label, track);

  function render(locale, effort) {
    label.textContent = t(locale, 'effort.label');
    root.setAttribute('aria-label', t(locale, 'effort.label'));
    for (const button of buttons) {
      const id = button.dataset.effort;
      button.textContent = t(locale, `effort.${id}`);
      const on = id === effort;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-checked', on ? 'true' : 'false');
    }
  }

  return { root, render };
}

export function bindHostEffort(options) {
  let effort = options.effort || 'medium';
  const slider = createEffortSlider({
    onChange: async (next) => {
      effort = next;
      slider.render(options.locale(), effort);
      const found = readEffortFromDom(document);
      const applied = found.scan ? applyEffort(found.scan, next) : { ok: false };
      if (!applied.ok) {
        const menu = await applyEffortViaMenu(next);
        if (!menu) options.onFallback?.(next);
      }
      options.onChange?.(next, applied.ok);
    },
  });

  const sync = () => {
    const found = readEffortFromDom(document);
    if (found.effort) effort = found.effort;
    slider.render(options.locale(), effort);
    const trigger = found.trigger;
    if (!trigger) return;
    if (slider.root.isConnected && slider.root.previousElementSibling === trigger) return;
    trigger.insertAdjacentElement('afterend', slider.root);
  };

  const observer = new MutationObserver(() => sync());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  sync();
  const timer = setInterval(sync, 1500);

  return {
    slider,
    get effort() { return effort; },
    setEffort(next) {
      effort = next;
      slider.render(options.locale(), effort);
    },
    destroy() {
      observer.disconnect();
      clearInterval(timer);
      slider.root.remove();
    },
  };
}

async function applyEffortViaMenu(effortId) {
  const trigger = document.querySelector('[data-testid="model-selector-trigger"]');
  if (!trigger) return false;
  const labels = {
    low: ['low', '低', '低思考'],
    medium: ['medium', '中', '中等'],
    high: ['high', '高'],
    xhigh: ['xhigh', 'ultra', '超', '最高', 'max'],
  }[effortId] || [];
  trigger.click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const items = [...document.querySelectorAll('[role="menuitem"], [role="option"], button, [data-effort]')];
  const match = items.find((node) => {
    const text = `${node.textContent || ''} ${node.getAttribute('aria-label') || ''}`.toLowerCase();
    return labels.some((label) => text.includes(String(label).toLowerCase()));
  });
  if (!match) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  match.click();
  return true;
}

export function createContextDock(options) {
  const root = el('div', 'miya-ctx');
  root.id = 'miya-ctx-dock';
  const title = el('div', 'miya-ctx-title');
  const tokens = el('div', 'miya-ctx-metric');
  const cache = el('div', 'miya-ctx-metric');
  const model = el('div', 'miya-ctx-model');
  const button = el('button', 'miya-ctx-compact');
  button.type = 'button';
  button.addEventListener('click', () => options.onCompact?.());
  root.append(title, tokens, cache, model, button);

  function render(locale, usage) {
    title.textContent = t(locale, 'context.label');
    button.textContent = t(locale, 'context.compact');
    if (!usage?.available) {
      tokens.textContent = t(locale, 'context.empty');
      cache.textContent = '';
      model.textContent = '';
      return;
    }
    const hit = Math.round((usage.cacheHitRate || 0) * 1000) / 10;
    tokens.textContent = `${t(locale, 'context.tokens')} ${usage.totalInputTokens.toLocaleString()} ${t(locale, 'unit.tokens')}`;
    cache.textContent = `${t(locale, 'context.cache')} ${hit}%`;
    model.textContent = usage.model ? `${t(locale, 'context.model')} ${usage.model}` : '';
  }

  return { root, render };
}

export function createSettingsPanel(options) {
  const root = el('aside', 'miya-settings');
  root.id = 'miya-settings';
  root.hidden = true;
  const head = el('div', 'miya-settings-head');
  const title = el('h2');
  const close = el('button', 'miya-icon-btn', '×');
  close.type = 'button';
  close.addEventListener('click', () => { root.hidden = true; });
  head.append(title, close);

  const body = el('div', 'miya-settings-body');
  root.append(head, body);

  function field(labelText, control) {
    const row = el('label', 'miya-field');
    const span = el('span', '', labelText);
    row.append(span, control);
    return row;
  }

  function render(locale, settings, catalog) {
    title.textContent = t(locale, 'settings.title');
    close.setAttribute('aria-label', t(locale, 'settings.close'));
    body.replaceChildren();

    const lang = el('select');
    const langNames = { 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어' };
    for (const code of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko']) {
      const option = el('option', '', langNames[code]);
      option.value = code;
      if (code === settings.locale) option.selected = true;
      lang.append(option);
    }
    lang.addEventListener('change', () => options.onChange?.({ locale: lang.value }));
    body.append(field(t(locale, 'settings.language'), lang));

    const mode = el('div', 'miya-seg');
    for (const value of ['dynamic', 'static']) {
      const button = el('button', settings.mode === value ? 'is-on' : '', t(locale, `mode.${value}`));
      button.type = 'button';
      button.addEventListener('click', () => options.onChange?.({ mode: value }));
      mode.append(button);
    }
    body.append(field(t(locale, 'wallpaper.library'), mode));

    const gallery = el('div', 'miya-gallery');
    for (const theme of catalog?.themes || []) {
      const card = el('button', `miya-card${theme.id === settings.themeId ? ' is-on' : ''}`);
      card.type = 'button';
      const img = el('img');
      img.alt = '';
      img.src = `${options.base}${theme.previewUrl}`;
      const name = el('span', '', theme.title?.[locale] || theme.title?.en || theme.id);
      card.append(img, name);
      card.addEventListener('click', () => options.onSelect?.(theme.id));
      gallery.append(card);
    }
    body.append(gallery);

    const material = el('div', 'miya-seg');
    for (const value of MATERIALS) {
      const button = el('button', settings.material === value ? 'is-on' : '', t(locale, `material.${value}`));
      button.type = 'button';
      button.addEventListener('click', () => options.onChange?.({ material: value }));
      material.append(button);
    }
    body.append(field(t(locale, 'material.label'), material));

    const blur = el('input');
    blur.type = 'range';
    blur.min = '0';
    blur.max = '40';
    blur.value = String(settings.blur);
    blur.addEventListener('input', () => options.onChange?.({ blur: Number(blur.value) }));
    body.append(field(`${t(locale, 'blur.label')} ${settings.blur}`, blur));

    const brightness = el('input');
    brightness.type = 'range';
    brightness.min = '0.25';
    brightness.max = '1.2';
    brightness.step = '0.01';
    brightness.value = String(settings.brightness);
    brightness.addEventListener('input', () => options.onChange?.({ brightness: Number(brightness.value) }));
    body.append(field(`${t(locale, 'brightness.label')} ${Math.round(settings.brightness * 100)}%`, brightness));

    const splash = el('div', 'miya-seg');
    for (const value of ['full', 'fast', 'off']) {
      const button = el('button', settings.splash === value ? 'is-on' : '', t(locale, `splash.${value}`));
      button.type = 'button';
      button.addEventListener('click', () => options.onChange?.({ splash: value }));
      splash.append(button);
    }
    body.append(field(t(locale, 'settings.splash'), splash));

    const rotate = el('input');
    rotate.type = 'checkbox';
    rotate.checked = Boolean(settings.autoRotate);
    rotate.addEventListener('change', () => options.onChange?.({ autoRotate: rotate.checked }));
    body.append(field(t(locale, 'wallpaper.rotate'), rotate));

    const pet = el('input');
    pet.type = 'checkbox';
    pet.checked = Boolean(settings.petEnabled);
    pet.addEventListener('change', () => options.onChange?.({ petEnabled: pet.checked }));
    body.append(field(t(locale, 'settings.pet'), pet));

    const glass = el('input');
    glass.type = 'checkbox';
    glass.checked = Boolean(settings.glassSurfaces);
    glass.addEventListener('change', () => options.onChange?.({ glassSurfaces: glass.checked }));
    body.append(field(t(locale, 'settings.glass'), glass));

    const actions = el('div', 'miya-settings-actions');
    const importBtn = el('button', 'miya-btn', t(locale, 'wallpaper.import'));
    importBtn.type = 'button';
    const file = el('input');
    file.type = 'file';
    file.accept = '.mp4,.webm,.jpg,.jpeg,.png,.webp,video/mp4,video/webm,image/jpeg,image/png,image/webp';
    file.hidden = true;
    importBtn.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const chosen = file.files?.[0];
      if (chosen) options.onImport?.(chosen);
      file.value = '';
    });
    const download = el('a', 'miya-btn', t(locale, 'wallpaper.download'));
    const variant = settings.mode === 'dynamic' ? 'dynamic' : 'static';
    download.href = `${options.base}/api/wallpaper/download?id=${encodeURIComponent(settings.themeId)}&variant=${variant}`;
    const replay = el('button', 'miya-btn', t(locale, 'splash.replay'));
    replay.type = 'button';
    replay.addEventListener('click', () => options.onReplay?.());
    actions.append(importBtn, file, download, replay);
    body.append(actions);
  }

  return {
    root,
    render,
    open() { root.hidden = false; },
    close() { root.hidden = true; },
    toggle() { root.hidden = !root.hidden; },
  };
}

export function createComposerPeek(options) {
  const root = el('div', 'miya-peek');
  root.id = 'miya-composer-peek';
  const sprite = el('div', 'miya-peek-sprite');
  sprite.title = '';
  const orbs = el('div', 'miya-orbs');
  const orbDefs = [
    ['material', 'orb.material'],
    ['blur', 'orb.blur'],
    ['brightness', 'orb.brightness'],
    ['splash', 'orb.splash'],
    ['settings', 'orb.settings'],
  ];
  const buttons = orbDefs.map(([id, key], index) => {
    const button = el('button', 'miya-orb');
    button.type = 'button';
    button.dataset.orb = id;
    button.style.setProperty('--orb-i', String(index));
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (performance.now() < orbArmAt) return;
      options.onOrb?.(id);
    });
    orbs.append(button);
    return { button, key };
  });
  const pop = el('div', 'miya-orb-pop');
  pop.hidden = true;
  root.append(sprite, orbs, pop);
  document.body.append(root);

  let docked = true;
  let dragging = false;
  let dragged = false;
  let offsetX = 0;
  let offsetY = 0;
  let startX = 0;
  let startY = 0;
  let orbArmAt = 0;

  function perchSize() {
    return window.innerWidth < 720 ? 84 : 120;
  }

  function clampPeek(left, top, size = perchSize()) {
    const maxLeft = Math.max(8, window.innerWidth - size - 8);
    const maxTop = Math.max(8, window.innerHeight - size - 8);
    return {
      left: Math.min(maxLeft, Math.max(8, left)),
      top: Math.min(maxTop, Math.max(8, top)),
    };
  }

  function layoutOrbs() {
    const size = perchSize();
    const rect = root.getBoundingClientRect();
    const narrow = window.innerWidth < 720;
    const radius = narrow ? 78 : 112;
    const orb = narrow ? 42 : 48;
    const gap = orb + 8;
    const cx = rect.left + size / 2;
    const cy = rect.top + size * 0.22;
    const angles = narrow ? [-176, -140, -104, -68, -32] : [-172, -132, -90, -48, -8];
    const points = narrow
      ? angles.map((_, index) => {
        const dock = document.getElementById('miya-ctx-dock')?.getBoundingClientRect();
        const ceiling = dock ? dock.top - orb / 2 - 8 : rect.top - orb / 2 - 8;
        return {
          x: rect.right - (angles.length - index) * (orb + 8) + orb / 2,
          y: Math.min(rect.top - orb / 2 - 8, ceiling),
        };
      })
      : angles.map((angle) => {
        const rad = (angle * Math.PI) / 180;
        return { x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius };
      });
    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    let shiftX = 0;
    if (maxX > window.innerWidth - orb / 2 - 6) shiftX -= maxX - (window.innerWidth - orb / 2 - 6);
    if (minX + shiftX < orb / 2 + 6) shiftX += (orb / 2 + 6) - (minX + shiftX);
    for (const point of points) point.x += shiftX;
    for (let pass = 0; pass < 4; pass += 1) {
      for (let i = 0; i < points.length; i += 1) {
        for (let j = i + 1; j < points.length; j += 1) {
          const dx = points[j].x - points[i].x;
          const dy = points[j].y - points[i].y;
          const dist = Math.hypot(dx, dy) || 0.01;
          if (dist >= gap) continue;
          const push = (gap - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          points[i].x -= ux * push;
          points[i].y -= uy * push;
          points[j].x += ux * push;
          points[j].y += uy * push;
        }
      }
    }
    buttons.forEach((item, index) => {
      const x = Math.min(window.innerWidth - orb / 2 - 6, Math.max(orb / 2 + 6, points[index].x));
      const y = Math.min(window.innerHeight - orb / 2 - 6, Math.max(orb / 2 + 6, points[index].y));
      item.button.style.width = `${orb}px`;
      item.button.style.height = `${orb}px`;
      item.button.style.margin = `${-orb / 2}px 0 0 ${-orb / 2}px`;
      item.button.style.setProperty('--orb-x', `${x - rect.left - size / 2}px`);
      item.button.style.setProperty('--orb-y', `${y - rect.top - 8}px`);
    });
  }

  function placeDefault() {
    const composer = options.findComposer?.();
    const size = perchSize();
    root.style.width = `${size}px`;
    root.style.height = `${size}px`;
    sprite.style.width = `${size}px`;
    sprite.style.height = `${size}px`;
    if (composer && docked) {
      const rect = composer.getBoundingClientRect();
      const narrow = window.innerWidth < 720;
      const preferred = narrow ? rect.right - size - 8 : rect.right - size - 108;
      const placed = clampPeek(preferred, rect.top - (narrow ? 72 : 108), size);
      root.style.left = `${placed.left}px`;
      root.style.top = `${placed.top}px`;
      root.classList.add('is-docked');
    } else {
      const currentLeft = Number.parseFloat(root.style.left);
      const currentTop = Number.parseFloat(root.style.top);
      const placed = clampPeek(
        Number.isFinite(currentLeft) ? currentLeft : window.innerWidth - size - 24,
        Number.isFinite(currentTop) ? currentTop : window.innerHeight - size - 36,
        size,
      );
      root.style.left = `${placed.left}px`;
      root.style.top = `${placed.top}px`;
    }
    layoutOrbs();
  }

  function render(locale) {
    sprite.setAttribute('aria-label', t(locale, 'pet.perch'));
    for (const item of buttons) item.button.textContent = t(locale, item.key);
  }

  sprite.addEventListener('pointerdown', (event) => {
    dragging = true;
    dragged = false;
    docked = false;
    root.classList.remove('is-docked');
    const rect = root.getBoundingClientRect();
    offsetX = event.clientX - rect.left;
    offsetY = event.clientY - rect.top;
    startX = event.clientX;
    startY = event.clientY;
    sprite.setPointerCapture?.(event.pointerId);
  });
  sprite.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 4) dragged = true;
    const placed = clampPeek(event.clientX - offsetX, event.clientY - offsetY);
    root.style.left = `${placed.left}px`;
    root.style.top = `${placed.top}px`;
    layoutOrbs();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    if (!dragged) {
      orbArmAt = performance.now() + 450;
      root.classList.toggle('is-hot');
    }
    const composer = options.findComposer?.();
    if (!composer) return;
    const rect = composer.getBoundingClientRect();
    const peek = root.getBoundingClientRect();
    const near = Math.hypot((peek.left + peek.width / 2) - (rect.right - 60), (peek.top + peek.height) - rect.top) < 140;
    if (near) {
      docked = true;
      placeDefault();
    }
  };
  sprite.addEventListener('pointerup', endDrag);
  sprite.addEventListener('pointercancel', endDrag);

  root.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') root.classList.add('is-hot');
  });
  root.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    root.classList.remove('is-hot');
    pop.hidden = true;
  });

  const follow = setInterval(placeDefault, 400);
  window.addEventListener('resize', placeDefault);
  placeDefault();
  const dismissTouchOrbs = (event) => {
    if (event.pointerType === 'mouse') return;
    if (!root.classList.contains('is-hot')) return;
    if (root.contains(event.target)) return;
    root.classList.remove('is-hot');
    pop.hidden = true;
  };
  document.addEventListener('pointerdown', dismissTouchOrbs, true);

  return {
    root,
    pop,
    render,
    showPop(node) {
      pop.hidden = false;
      pop.replaceChildren(node);
    },
    destroy() {
      clearInterval(follow);
      window.removeEventListener('resize', placeDefault);
      document.removeEventListener('pointerdown', dismissTouchOrbs, true);
      root.remove();
    },
  };
}

export function cycleMaterial(current) {
  const index = MATERIALS.indexOf(current);
  return MATERIALS[(index + 1) % MATERIALS.length];
}

export function nudge(value, delta, min, max) {
  return Math.min(max, Math.max(min, Number((value + delta).toFixed(3))));
}

export function hostCompact() {
  return sendCompact(document);
}

export { indexFromEffort };
