export const SPLASH_DURATION = Object.freeze({
  full: 4500,
  fast: 2400,
  off: 0,
});

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeInCubic(t) {
  return t * t * t;
}

function makeShards(count, radius) {
  const shards = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (i % 2) * 0.18;
    const sides = 3 + (i % 3);
    shards.push({
      angle,
      dist: radius * (0.18 + (i % 5) * 0.05),
      spin: (i % 2 === 0 ? 1 : -1) * (0.6 + (i % 4) * 0.25),
      sides,
      hue: 198 + (i % 6) * 12,
      size: radius * (0.16 + (i % 4) * 0.03),
      delay: (i % 7) * 0.035,
    });
  }
  return shards;
}

function drawShard(ctx, shard, x, y, scale, alpha, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.beginPath();
  for (let i = 0; i < shard.sides; i += 1) {
    const a = (Math.PI * 2 * i) / shard.sides - Math.PI / 2;
    const px = Math.cos(a) * shard.size;
    const py = Math.sin(a) * shard.size * 0.72;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const gradient = ctx.createLinearGradient(-shard.size, -shard.size, shard.size, shard.size);
  gradient.addColorStop(0, `hsla(${shard.hue}, 90%, 86%, ${0.95 * alpha})`);
  gradient.addColorStop(0.45, `hsla(${shard.hue + 28}, 80%, 68%, ${0.72 * alpha})`);
  gradient.addColorStop(1, `hsla(${shard.hue + 70}, 70%, 42%, ${0.18 * alpha})`);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${0.55 * alpha})`;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function chime(audio, when, freq, duration, gainValue) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const filter = audio.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, when);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.012, when + duration);
  filter.type = 'highpass';
  filter.frequency.value = 420;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(gainValue, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  osc.start(when);
  osc.stop(when + duration + 0.02);
}

function playChimes(mode) {
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx || mode === 'off') return null;
  if (globalThis.navigator?.userActivation && !globalThis.navigator.userActivation.hasBeenActive) return null;
  const audio = new AudioCtx();
  const start = audio.currentTime + 0.02;
  const scale = mode === 'fast' ? 0.72 : 1;
  const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51];
  notes.forEach((freq, index) => {
    chime(audio, start + index * 0.16 * scale, freq, 1.15 * scale, 0.045);
    chime(audio, start + index * 0.16 * scale, freq * 2.01, 0.7 * scale, 0.018);
  });
  const shatterAt = start + (mode === 'fast' ? 0.85 : 1.55);
  chime(audio, shatterAt, 1567.98, 0.9, 0.05);
  chime(audio, shatterAt + 0.05, 2093, 0.7, 0.03);
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}

export function playSplash(options = {}) {
  const mode = options.mode || 'full';
  const duration = SPLASH_DURATION[mode] ?? SPLASH_DURATION.full;
  if (!duration || typeof document === 'undefined') return Promise.resolve({ skipped: true });
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return Promise.resolve({ skipped: true, reduced: true });
  }

  const host = options.host || document.body;
  const overlay = document.createElement('div');
  overlay.className = 'miya-splash';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Miya splash');
  const canvas = document.createElement('canvas');
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'miya-splash-skip';
  skip.textContent = options.skipLabel || 'Skip';
  overlay.append(canvas, skip);
  host.append(overlay);

  const audio = options.audio === false ? null : playChimes(mode);
  const shards = makeShards(mode === 'fast' ? 14 : 22, 120);
  const stars = Array.from({ length: mode === 'fast' ? 48 : 90 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.4 + Math.random() * 1.6,
    p: Math.random() * Math.PI * 2,
    s: 0.4 + (i % 5) * 0.15,
  }));

  let raf = 0;
  let finished = false;
  const started = performance.now();

  const resize = () => {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.floor(overlay.clientWidth * dpr);
    canvas.height = Math.floor(overlay.clientHeight * dpr);
    canvas.style.width = `${overlay.clientWidth}px`;
    canvas.style.height = `${overlay.clientHeight}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  globalThis.addEventListener('resize', resize);

  const finish = (reason) => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    globalThis.removeEventListener('resize', resize);
    overlay.classList.add('is-leaving');
    setTimeout(() => overlay.remove(), 420);
    try { audio?.close?.(); } catch { /* ignore */ }
    options.onDone?.(reason);
  };

  skip.addEventListener('click', () => finish('skip'));

  const frame = (now) => {
    if (finished) return;
    const t = clamp01((now - started) / duration);
    const ctx = canvas.getContext('2d');
    const w = overlay.clientWidth;
    const h = overlay.clientHeight;
    ctx.clearRect(0, 0, w, h);

    const veil = ctx.createRadialGradient(w * 0.5, h * 0.46, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    veil.addColorStop(0, `rgba(18, 12, 48, ${0.18 + 0.35 * (1 - t)})`);
    veil.addColorStop(1, `rgba(4, 3, 14, ${0.78 * (1 - easeInCubic(Math.max(0, t - 0.72) / 0.28))})`);
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);

    for (const star of stars) {
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now / 280 * star.s + star.p));
      ctx.fillStyle = `rgba(226, 232, 255, ${twinkle * (1 - t * 0.35)})`;
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const cx = w * 0.5;
    const cy = h * 0.46;
    const grow = easeOutCubic(clamp01(t / 0.34));
    const shatter = clamp01((t - 0.38) / 0.34);
    const bloom = clamp01((t - 0.52) / 0.4);

    if (bloom > 0) {
      const radius = 40 + bloom * Math.min(w, h) * 0.42;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      glow.addColorStop(0, `rgba(255, 244, 214, ${0.55 * (1 - bloom * 0.35)})`);
      glow.addColorStop(0.28, `rgba(167, 139, 250, ${0.28 * (1 - bloom)})`);
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const shard of shards) {
      const local = clamp01((shatter - shard.delay) / 0.7);
      const fly = easeOutCubic(local);
      const dist = shard.dist * grow + fly * Math.min(w, h) * 0.38;
      const x = cx + Math.cos(shard.angle) * dist;
      const y = cy + Math.sin(shard.angle) * dist * 0.86;
      const alpha = (1 - fly) * grow;
      const scale = 0.35 + grow * 0.8 - fly * 0.25;
      drawShard(ctx, shard, x, y, scale, alpha, shard.angle + fly * shard.spin * 2.4);
    }

    const coreAlpha = grow * (1 - shatter);
    if (coreAlpha > 0.02) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(now / 1800);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI * 2 * i) / 8;
        const r = (i % 2 === 0 ? 34 : 14) * grow;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 248, 230, ${0.9 * coreAlpha})`;
      ctx.shadowColor = 'rgba(125, 211, 252, 0.9)';
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.restore();
    }

    if (t < 1) raf = requestAnimationFrame(frame);
    else finish('done');
  };

  raf = requestAnimationFrame(frame);
  return new Promise((resolve) => {
    const previous = options.onDone;
    options.onDone = (reason) => {
      previous?.(reason);
      resolve({ skipped: reason === 'skip' });
    };
    skip.addEventListener('click', () => {}, { once: true });
    const check = () => {
      if (finished) resolve({ skipped: false });
      else setTimeout(check, 80);
    };
    setTimeout(check, duration + 500);
  });
}
