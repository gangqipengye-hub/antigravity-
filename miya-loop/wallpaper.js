function applyVars(root, settings) {
  root.style.setProperty('--miya-blur', `${settings.blur}px`);
  root.style.setProperty('--miya-brightness', String(settings.brightness));
  root.style.setProperty('--miya-glass-alpha', String(settings.glassAlpha));
  root.dataset.miyaMaterial = settings.material;
  root.classList.toggle('miya-glass-surfaces', Boolean(settings.glassSurfaces));
}

function makeLayer(tag) {
  const node = document.createElement(tag);
  node.className = 'miya-wall-layer';
  if (tag === 'video') {
    node.muted = true;
    node.defaultMuted = true;
    node.loop = true;
    node.playsInline = true;
    node.autoplay = true;
    node.setAttribute('playsinline', '');
    node.setAttribute('muted', '');
    node.preload = 'auto';
  } else {
    node.alt = '';
    node.decoding = 'async';
  }
  return node;
}

export function mountWallpaper(options) {
  const host = options.host || document.body;
  const root = document.createElement('div');
  root.id = 'miya-wallpaper';
  root.setAttribute('aria-hidden', 'true');
  const stillA = makeLayer('img');
  const stillB = makeLayer('img');
  const videoA = makeLayer('video');
  const videoB = makeLayer('video');
  const veil = document.createElement('div');
  veil.className = 'miya-wall-veil';
  const canvas = document.createElement('canvas');
  canvas.className = 'miya-stardust';
  root.append(stillA, stillB, videoA, videoB, veil, canvas);
  host.prepend(root);

  let frontStill = stillA;
  let backStill = stillB;
  let frontVideo = videoA;
  let backVideo = videoB;
  let currentKey = '';
  let particles = [];
  let raf = 0;
  let running = true;

  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.floor(root.clientWidth * dpr);
    canvas.height = Math.floor(root.clientHeight * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (particles.length === 0) {
      particles = Array.from({ length: 70 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 0.4 + Math.random() * 1.5,
        vx: -0.008 - Math.random() * 0.012,
        vy: 0.004 + Math.random() * 0.01,
        p: Math.random() * Math.PI * 2,
      }));
    }
  }

  function draw(now) {
    if (!running) return;
    const ctx = canvas.getContext('2d');
    const w = root.clientWidth;
    const h = root.clientHeight;
    ctx.clearRect(0, 0, w, h);
    for (const p of particles) {
      p.x += p.vx * 0.016;
      p.y += p.vy * 0.016;
      if (p.x < -0.02) p.x = 1.02;
      if (p.y > 1.02) p.y = -0.02;
      const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(now / 400 + p.p));
      ctx.fillStyle = `rgba(214, 226, 255, ${0.55 * twinkle})`;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  }

  function crossfade(showVideo) {
    frontVideo.classList.toggle('is-front', showVideo);
    backVideo.classList.remove('is-front');
    frontStill.classList.toggle('is-front', !showVideo);
    backStill.classList.remove('is-front');
  }

  async function show(theme, settings) {
    applyVars(document.documentElement, settings);
    if (!theme) return;
    const useVideo = settings.mode === 'dynamic' && theme.dynamicUrl && !reduced();
    const key = `${theme.id}:${useVideo ? 'dynamic' : 'static'}:${theme.staticUrl || ''}:${theme.dynamicUrl || ''}`;
    if (key === currentKey) {
      applyVars(document.documentElement, settings);
      return;
    }
    currentKey = key;
    const stillUrl = theme.staticUrl || theme.previewUrl;
    const nextStill = backStill;
    const nextVideo = backVideo;
    if (stillUrl) nextStill.src = `${options.base}${stillUrl}`;
    if (useVideo) {
      nextVideo.src = `${options.base}${theme.dynamicUrl}`;
      try { await nextVideo.play(); } catch { /* autoplay can wait for mute */ }
    } else {
      nextVideo.pause();
    }
    nextStill.classList.add('is-front');
    frontStill.classList.remove('is-front');
    if (useVideo) {
      nextVideo.classList.add('is-front');
      frontVideo.classList.remove('is-front');
      frontVideo.pause();
    } else {
      frontVideo.classList.remove('is-front');
      nextVideo.classList.remove('is-front');
      frontVideo.pause();
    }
    const swapStill = frontStill;
    frontStill = nextStill;
    backStill = swapStill;
    const swapVideo = frontVideo;
    frontVideo = nextVideo;
    backVideo = swapVideo;
    crossfade(Boolean(useVideo));
  }

  resize();
  globalThis.addEventListener('resize', resize);
  raf = requestAnimationFrame(draw);

  return {
    root,
    show,
    apply: (settings) => applyVars(document.documentElement, settings),
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      globalThis.removeEventListener('resize', resize);
      root.remove();
    },
  };
}
