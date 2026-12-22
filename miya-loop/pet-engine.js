import { t } from './i18n.js';

const IDLE_CYCLE = ['idle', 'curious', 'idle', 'wave', 'sleepy', 'curious'];
const CLICK_CYCLE = ['cheer', 'star_hop', 'wave', 'coding'];

function springStep(state, target, dt, stiffness = 170, damping = 18) {
  const accel = (target - state.value) * stiffness - state.velocity * damping;
  state.velocity += accel * dt;
  state.value += state.velocity * dt;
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
    }, 12000);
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
      url: `${base}/miya-loop/sheets/${manifest.image}`,
      manifest,
    });
  });
}

export function createPet(options) {
  const canvas = options.canvas;
  const bubble = options.bubble;
  const locale = () => (typeof options.locale === 'function' ? options.locale() : (options.locale || 'zh-CN'));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const frames = options.frames;
  const particles = [];
  const pointer = { down: false, moved: false, x: 0, y: 0, id: null };
  const pos = {
    x: { value: options.x ?? 0, velocity: 0 },
    y: { value: options.y ?? 0, velocity: 0 },
  };
  const target = { x: pos.x.value, y: pos.y.value };
  let pose = options.pose || 'idle';
  let poseUntil = 0;
  let idleIndex = 0;
  let clickIndex = 0;
  let last = performance.now();
  let idleAt = performance.now();
  let raf = 0;
  let running = true;
  let dragging = false;

  const size = () => options.size || 168;

  function say(key) {
    if (!bubble) return;
    bubble.textContent = t(locale(), key);
    bubble.hidden = false;
    bubble.classList.remove('is-pop');
    void bubble.offsetWidth;
    bubble.classList.add('is-pop');
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { bubble.hidden = true; }, 2800);
  }

  function burst(kind) {
    const count = kind === 'cheer' || kind === 'star_hop' ? 18 : 10;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 28 + Math.random() * 70;
      particles.push({
        x: size() * 0.5,
        y: size() * 0.42,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 0.7 + Math.random() * 0.5,
        age: 0,
        hue: kind === 'star_hop' ? 48 : 210 + Math.random() * 50,
        r: 1.2 + Math.random() * 2.2,
      });
    }
  }

  function setPose(next, holdMs = 1600, speak = true) {
    pose = next;
    poseUntil = performance.now() + holdMs;
    idleAt = performance.now();
    if (next === 'cheer' || next === 'star_hop' || next === 'wave') burst(next);
    if (speak) say(`pet.${next}`);
    options.onPose?.(next);
  }

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const css = size();
    canvas.width = Math.floor(css * dpr);
    canvas.height = Math.floor(css * dpr);
    canvas.style.width = `${css}px`;
    canvas.style.height = `${css}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function hit(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return false;
    const px = Math.floor((x / rect.width) * canvas.width);
    const py = Math.floor((y / rect.height) * canvas.height);
    try {
      const sample = ctx.getImageData(px, py, 1, 1).data;
      return sample[3] > 24;
    } catch {
      return true;
    }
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
    pointer.id = event.pointerId;
    canvas.setPointerCapture?.(event.pointerId);
    dragging = true;
    options.onDragStart?.();
    say('pet.drag');
  }

  function onPointerMove(event) {
    const over = hit(event.clientX, event.clientY);
    options.onHover?.(over);
    if (!pointer.down) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.hypot(dx, dy) > 3) pointer.moved = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (options.dragMode === 'external') options.onDrag?.(dx, dy);
    else {
      target.x += dx;
      target.y += dy;
    }
  }

  function onPointerUp(event) {
    if (!pointer.down) return;
    pointer.down = false;
    dragging = false;
    options.onDragEnd?.();
    if (!pointer.moved) {
      const next = CLICK_CYCLE[clickIndex % CLICK_CYCLE.length];
      clickIndex += 1;
      setPose(next, 1800, true);
    }
    try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (!dragging && options.dragMode !== 'external') {
      springStep(pos.x, target.x, dt);
      springStep(pos.y, target.y, dt);
      if (options.stage) {
        options.stage.style.transform = `translate3d(${pos.x.value}px, ${pos.y.value}px, 0)`;
      }
    }

    if (now > poseUntil && now - idleAt > 4200) {
      idleIndex = (idleIndex + 1) % IDLE_CYCLE.length;
      setPose(IDLE_CYCLE[idleIndex], 2200, idleIndex % 2 === 0);
    }

    const breath = 1 + Math.sin(now / 520) * 0.025;
    const bob = Math.sin(now / 700) * 5;
    const squash = dragging ? 1.04 : breath;
    const css = size();
    ctx.clearRect(0, 0, css, css);
    const image = frames[pose] || frames.idle;
    if (image) {
      ctx.save();
      ctx.translate(css * 0.5, css * 0.58 + bob);
      ctx.scale(squash, 2 - squash);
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
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  raf = requestAnimationFrame(frame);
  setPose(pose, 1800, false);

  return {
    setPose,
    say,
    burst,
    hit,
    resize,
    moveTo(x, y) {
      target.x = x;
      target.y = y;
      pos.x.value = x;
      pos.y.value = y;
      pos.x.velocity = 0;
      pos.y.velocity = 0;
      if (options.stage) options.stage.style.transform = `translate3d(${x}px, ${y}px, 0)`;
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
