import { t } from './i18n.js';

const IDLE_CYCLE = ['idle', 'curious', 'idle', 'wave', 'blink', 'sleepy', 'curious', 'idle'];
const CLICK_CYCLE = ['cheer', 'star_hop', 'wave', 'coding'];
const POS_KEY = 'miya-pet-pos';

function springStep(state, target, dt, stiffness = 170, damping = 18) {
  const accel = (target - state.value) * stiffness - state.velocity * damping;
  state.velocity += accel * dt;
  state.value += state.velocity * dt;
}

export function clampPetPosition(x, y, size, view = globalThis) {
  const width = view.innerWidth || 1280;
  const height = view.innerHeight || 800;
  const maxX = Math.max(8, width - size - 8);
  const maxY = Math.max(8, height - size - 8);
  return {
    x: Math.min(maxX, Math.max(8, x)),
    y: Math.min(maxY, Math.max(8, y)),
  };
}

export function homePetPosition(size, view = globalThis) {
  const width = view.innerWidth || 1280;
  const mobile = width < 720;
  if (mobile) return clampPetPosition(8, Math.max(280, (view.innerHeight || 800) - 430), size, view);
  return clampPetPosition(28, 268, size, view);
}

export function snapPetToComposer(x, y, size, composer, view = globalThis, threshold = 72) {
  const clamped = clampPetPosition(x, y, size, view);
  if (!composer || !Number.isFinite(composer.top)) return { ...clamped, perched: false };
  const feet = clamped.y + size * 0.92;
  const centerX = clamped.x + size / 2;
  const nearEdge = Math.abs(feet - composer.top) <= threshold;
  const overComposer = centerX >= composer.left - 12 && centerX <= composer.right + 12;
  if (!nearEdge || !overComposer) return { ...clamped, perched: false };
  const minX = Math.max(8, composer.left + 8);
  const maxX = Math.min((view.innerWidth || 1280) - size - 8, composer.right - size - 8);
  const perchedX = Math.min(Math.max(clamped.x, minX), Math.max(minX, maxX));
  const perchedY = composer.top - size * 0.78;
  return { ...clampPetPosition(perchedX, perchedY, size, view), perched: true };
}

export function formatPetUsageBubble(locale, usage, line) {
  const parts = [line];
  if (usage?.available) {
    const tokens = Number(usage.totalInputTokens || 0).toLocaleString();
    const hit = Math.round((usage.cacheHitRate || 0) * 1000) / 10;
    parts.push(`${t(locale, 'context.tokens')} ${tokens}`);
    parts.push(`${t(locale, 'context.cache')} ${hit}%`);
    if (usage.model) parts.push(`${t(locale, 'context.model')} ${usage.model}`);
    if (Number.isFinite(usage.quotaRemaining)) {
      parts.push(`${t(locale, 'context.quota')} ${usage.quotaRemaining}`);
    }
  } else {
    parts.push(t(locale, 'context.empty'));
  }
  return parts.join('\n');
}

export function readPetPosition() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(POS_KEY) || 'null');
    if (Number.isFinite(raw?.x) && Number.isFinite(raw?.y)) return raw;
  } catch {
    // Ignore unreadable saved positions.
  }
  return null;
}

export function writePetPosition(x, y) {
  try {
    globalThis.localStorage?.setItem(POS_KEY, JSON.stringify({ x, y }));
  } catch {
    // Private mode can refuse storage.
  }
}

export async function loadManifest(base) {
  const response = await fetch(`${base}/miya-loop/sheets/manifest.json`);
  if (!response.ok) throw new Error('manifest missing');
  return response.json();
}

export function decodeSheet({ base, manifest, workerUrl }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, { type: 'classic' });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('sprite decode timed out'));
    }, 30000);
    worker.onmessage = (event) => {
      clearTimeout(timer);
      worker.terminate();
      if (!event.data?.ok) reject(new Error(event.data?.error || 'decode failed'));
      else resolve(event.data);
    };
    worker.onerror = (event) => {
      clearTimeout(timer);
      worker.terminate();
      reject(event.error || new Error('worker failed'));
    };
    worker.postMessage({
      base,
      manifest,
    });
  });
}

function buildMasks(frames) {
  const masks = {};
  for (const [name, image] of Object.entries(frames)) {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    const alpha = new Uint8Array(image.width * image.height);
    for (let i = 0, p = 0; i < alpha.length; i += 1, p += 4) alpha[i] = pixels[p + 3];
    masks[name] = { alpha, width: image.width, height: image.height };
  }
  return masks;
}

export function createPet(options) {
  const canvas = options.canvas;
  const bubble = options.bubble;
  const locale = () => (typeof options.locale === 'function' ? options.locale() : (options.locale || 'zh-CN'));
  const ctx = canvas.getContext('2d');
  const frames = options.frames;
  const masks = buildMasks(frames);
  const particles = [];
  const pointer = { down: false, moved: false, x: 0, y: 0 };
  const pos = {
    x: { value: options.x ?? 0, velocity: 0 },
    y: { value: options.y ?? 0, velocity: 0 },
  };
  const target = { x: pos.x.value, y: pos.y.value };
  let pose = options.pose || 'idle';
  let prevPose = pose;
  let poseMix = 1;
  let poseUntil = 0;
  let perched = false;
  let idleIndex = 0;
  let clickIndex = 0;
  let last = performance.now();
  let idleAt = performance.now();
  let raf = 0;
  let running = true;
  let dragging = false;
  let hovering = false;
  let reactUntil = 0;
  let lastBlink = performance.now();
  const reduced = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const size = () => options.size || 220;
  const pad = () => 18;

  function overlaps(a, b) {
    return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  }

  function placeBubble() {
    if (!bubble) return;
    bubble.style.top = '';
    bubble.style.bottom = '';
    bubble.style.left = '';
    bubble.style.right = '';
    const rect = options.stage?.getBoundingClientRect?.();
    const viewW = globalThis.innerWidth || 1280;
    const onRight = rect ? rect.left + rect.width / 2 > viewW * 0.46 : false;
    bubble.classList.toggle('is-left', onRight);
    if (bubble.hidden || !rect) return;
    const dock = globalThis.document?.getElementById?.('miya-ctx-dock')?.getBoundingClientRect?.();
    if (!dock) return;
    const box = bubble.getBoundingClientRect();
    if (!overlaps(box, dock)) return;
    const gap = 10;
    const preferRight = rect.left < viewW * 0.5;
    const left = preferRight
      ? Math.min(viewW - box.width - 8, Math.max(dock.right + gap, rect.right + gap))
      : Math.max(8, Math.min(rect.left - box.width - gap, dock.left - box.width - gap));
    const top = Math.max(8, dock.bottom + gap);
    bubble.style.left = `${left - rect.left}px`;
    bubble.style.right = 'auto';
    bubble.style.top = `${top - rect.top}px`;
    bubble.style.bottom = 'auto';
  }

  function sayText(text, holdMs = 3200) {
    if (!bubble) return;
    bubble.textContent = text;
    bubble.hidden = false;
    placeBubble();
    bubble.classList.remove('is-pop');
    void bubble.offsetWidth;
    bubble.classList.add('is-pop');
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { bubble.hidden = true; }, holdMs);
  }

  function say(key) {
    sayText(t(locale(), key));
  }

  function burst(kind) {
    const count = kind === 'cheer' || kind === 'star_hop' ? 16 : 8;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 24 + Math.random() * 58;
      particles.push({
        x: size() * 0.5,
        y: size() * 0.46,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 16,
        life: 0.65 + Math.random() * 0.4,
        age: 0,
        hue: kind === 'star_hop' ? 48 : 210 + Math.random() * 50,
        r: 1.1 + Math.random() * 2,
      });
    }
  }

  function setPose(next, holdMs = 1600, speak = true) {
    if (next !== pose) {
      prevPose = pose;
      poseMix = reduced() ? 1 : 0;
    }
    pose = next;
    poseUntil = performance.now() + holdMs;
    idleAt = performance.now();
    if (next === 'cheer' || next === 'star_hop' || next === 'wave') burst(next);
    if (speak) say(`pet.${next}`);
    options.onPose?.(next);
  }

  function showClickBubble() {
    const usage = options.getUsage?.() || null;
    const line = t(locale(), perched ? 'pet.perch' : 'pet.click');
    sayText(formatPetUsageBubble(locale(), usage, line), 4200);
  }

  function react(kind) {
    const now = performance.now();
    if (kind === 'hover') {
      if (dragging || now < poseUntil) return;
      hovering = true;
      if (pose === 'idle' || pose === 'perch') setPose('curious', 1400, false);
      return;
    }
    if (kind === 'leave') {
      hovering = false;
      return;
    }
    if (kind === 'send') {
      reactUntil = now + 2200;
      setPose('coding', 1400, true);
      clearTimeout(react.timer);
      react.timer = setTimeout(() => setPose('cheer', 1600, true), 1500);
      return;
    }
    if (kind === 'think') {
      reactUntil = now + 2400;
      setPose('coding', 2200, false);
      say('pet.think');
      return;
    }
    if (kind === 'done') {
      reactUntil = now + 2200;
      setPose('done', 1800, false);
      say('pet.done');
      return;
    }
    if (kind === 'error') {
      reactUntil = now + 2400;
      setPose('error', 1800, false);
      say('pet.error');
      return;
    }
    if (kind === 'drag') {
      perched = false;
      setPose('drag', 900, false);
    }
  }

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const css = size();
    const cssH = css + pad();
    canvas.width = Math.floor(css * dpr);
    canvas.height = Math.floor(cssH * dpr);
    canvas.style.width = `${css}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  function hit(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return false;
    const mask = masks[pose] || masks.idle;
    if (!mask) return true;
    const px = Math.min(mask.width - 1, Math.max(0, Math.floor((x / rect.width) * mask.width)));
    const py = Math.min(mask.height - 1, Math.max(0, Math.floor(((y - 8) / size()) * mask.height)));
    return mask.alpha[py * mask.width + px] > 24;
  }

  function clampNow() {
    if (options.dragMode === 'external' || !options.stage) return;
    const next = clampPetPosition(target.x, target.y, size());
    target.x = next.x;
    target.y = next.y;
  }

  function onPointerDown(event) {
    if (!hit(event.clientX, event.clientY)) {
      options.onPassthrough?.(true);
      return;
    }
    options.onPassthrough?.(false);
    pointer.down = true;
    pointer.moved = false;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    canvas.setPointerCapture?.(event.pointerId);
    dragging = true;
    perched = false;
    canvas.style.cursor = 'grabbing';
    options.onDragStart?.();
  }

  function onPointerMove(event) {
    const over = hit(event.clientX, event.clientY);
    options.onHover?.(over);
    if (over && !hovering && !pointer.down) react('hover');
    if (!over && hovering && !pointer.down) react('leave');
    if (!pointer.down) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.hypot(dx, dy) > 3) {
      if (!pointer.moved) {
        pointer.moved = true;
        say('pet.drag');
        react('drag');
      }
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (options.dragMode === 'external') options.onDrag?.(dx, dy);
    else {
      target.x += dx;
      target.y += dy;
      clampNow();
      pos.x.value = target.x;
      pos.y.value = target.y;
    }
  }

  function onPointerUp(event) {
    if (!pointer.down) return;
    pointer.down = false;
    dragging = false;
    canvas.style.cursor = 'grab';
    options.onDragEnd?.();
    if (!pointer.moved) {
      const next = CLICK_CYCLE[clickIndex % CLICK_CYCLE.length];
      clickIndex += 1;
      setPose(next, 1800, false);
      showClickBubble();
      options.onClick?.();
    } else if (options.dragMode !== 'external') {
      const composer = options.getComposerRect?.();
      const snapped = snapPetToComposer(target.x, target.y, size(), composer);
      target.x = snapped.x;
      target.y = snapped.y;
      perched = snapped.perched;
      clampNow();
      writePetPosition(target.x, target.y);
      if (perched) setPose('perch', 2400, true);
      else setPose('idle', 1200, false);
      options.onMove?.(target.x, target.y, perched);
    }
    try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
  }

  function frame(now) {
    if (!running) return;
    if (document.hidden) {
      raf = requestAnimationFrame(frame);
      last = now;
      return;
    }
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (!dragging && options.dragMode !== 'external') {
      springStep(pos.x, target.x, dt, 210, 22);
      springStep(pos.y, target.y, dt, 210, 22);
      if (options.stage) {
        options.stage.style.transform = `translate3d(${pos.x.value}px, ${pos.y.value}px, 0)`;
      }
    }

    if (poseMix < 1) poseMix = Math.min(1, poseMix + dt / 0.22);

    if (pose === 'blink' && now > poseUntil && !dragging) {
      setPose(perched ? 'perch' : hovering ? 'curious' : 'idle', 1600, false);
    } else if (!dragging && !perched && pose === 'idle' && now > poseUntil && now > reactUntil && now - lastBlink > 3200) {
      lastBlink = now;
      setPose('blink', 220, false);
    } else if (now > poseUntil && now > reactUntil && now - idleAt > 4600) {
      idleIndex = (idleIndex + 1) % IDLE_CYCLE.length;
      const next = perched ? 'perch' : hovering ? 'curious' : IDLE_CYCLE[idleIndex];
      setPose(next, next === 'blink' ? 220 : 2400, next !== 'idle' && next !== 'perch' && next !== 'blink' && idleIndex % 3 === 0);
    }

    const motion = reduced() ? 0 : 1;
    const breath = 1 + Math.sin(now / 640) * 0.018 * motion;
    const bob = Math.sin(now / 780) * 4 * motion;
    const squash = dragging ? 1.035 : breath;
    const css = size();
    ctx.clearRect(0, 0, css, css + pad());
    const image = frames[pose] || frames.idle;
    const previous = frames[prevPose] || frames.idle;
    if (image) {
      ctx.save();
      ctx.translate(css * 0.5, css * 0.56 + bob + 6);
      ctx.scale(squash, 2 - squash);
      if (previous && poseMix < 1) {
        ctx.globalAlpha = 1 - poseMix;
        ctx.drawImage(previous, -css * 0.46, -css * 0.5, css * 0.92, css * 0.92);
      }
      ctx.globalAlpha = poseMix < 1 ? poseMix : 1;
      ctx.drawImage(image, -css * 0.46, -css * 0.5, css * 0.92, css * 0.92);
      ctx.restore();
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 46 * dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      const alpha = 1 - p.age / p.life;
      ctx.fillStyle = `hsla(${p.hue}, 95%, 72%, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    raf = requestAnimationFrame(frame);
  }

  resize();
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', () => react('leave'));
  raf = requestAnimationFrame(frame);
  setPose(pose, 1800, false);

  return {
    setPose,
    react,
    say,
    burst,
    hit,
    resize,
    position() {
      return { x: target.x, y: target.y };
    },
    moveTo(x, y, persist = false) {
      const next = options.dragMode === 'external' ? { x, y } : clampPetPosition(x, y, size());
      target.x = next.x;
      target.y = next.y;
      pos.x.value = next.x;
      pos.y.value = next.y;
      pos.x.velocity = 0;
      pos.y.velocity = 0;
      if (options.stage) options.stage.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
      if (persist) writePetPosition(next.x, next.y);
      placeBubble();
    },
    perch(composer) {
      const snapped = snapPetToComposer(target.x, target.y, size(), composer);
      if (!snapped.perched) return false;
      perched = true;
      this.moveTo(snapped.x, snapped.y, true);
      setPose('perch', 2400, false);
      return true;
    },
    resetHome() {
      perched = false;
      const home = homePetPosition(size());
      this.moveTo(home.x, home.y, true);
      setPose('wave', 1600, true);
      return home;
    },
    isPerched() {
      return perched;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
