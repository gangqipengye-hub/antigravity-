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
    node.loop = false;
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
  let lastTheme = null;
  let lastSettings = null;
  let particles = [];
  let raf = 0;
  let running = true;
  let wantVideo = false;
  let crossing = false;
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  const reduced = () => Boolean(motion?.matches);

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.floor(root.clientWidth * dpr);
    canvas.height = Math.floor(root.clientHeight * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (particles.length === 0) {
      particles = Array.from({ length: 42 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 0.4 + Math.random() * 1.3,
        vx: -0.006 - Math.random() * 0.01,
        vy: 0.003 + Math.random() * 0.008,
        p: Math.random() * Math.PI * 2,
      }));
    }
  }

  function draw(now) {
    if (!running) return;
    if (document.hidden || reduced()) {
      raf = requestAnimationFrame(draw);
      return;
    }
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
      ctx.fillStyle = `rgba(214, 226, 255, ${0.42 * twinkle})`;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  }

  function showStill() {
    frontVideo.classList.remove('is-front');
    backVideo.classList.remove('is-front');
    frontVideo.pause();
    backVideo.pause();
    frontStill.classList.add('is-front');
    backStill.classList.remove('is-front');
  }

  function showVideo() {
    frontStill.classList.add('is-under');
    frontVideo.classList.add('is-front');
    backVideo.classList.remove('is-front');
  }

  async function playSafe(video) {
    try {
      await video.play();
      return !video.paused;
    } catch {
      return false;
    }
  }

  async function crossLoop() {
    if (!wantVideo || crossing || reduced()) return;
    const active = frontVideo;
    if (!active.duration || active.duration - active.currentTime > 0.42) return;
    crossing = true;
    const incoming = backVideo;
    incoming.src = active.currentSrc || active.src;
    incoming.currentTime = 0;
    const ok = await playSafe(incoming);
    if (!ok || !wantVideo) {
      crossing = false;
      if (!ok) showStill();
      return;
    }
    incoming.classList.add('is-front');
    active.classList.remove('is-front');
    const swap = frontVideo;
    frontVideo = incoming;
    backVideo = swap;
    setTimeout(() => {
      backVideo.pause();
      crossing = false;
    }, 480);
  }

  function onTime() {
    crossLoop().catch(() => { crossing = false; });
  }

  function onVideoFail() {
    if (!wantVideo) return;
    wantVideo = false;
    showStill();
  }

  for (const video of [videoA, videoB]) {
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('error', onVideoFail);
    video.addEventListener('ended', () => {
      if (video === frontVideo) crossLoop().catch(() => {});
    });
  }

  async function show(theme, settings) {
    applyVars(document.documentElement, settings);
    if (!theme) return;
    lastTheme = theme;
    lastSettings = settings;
    const useVideo = settings.mode === 'dynamic' && theme.dynamicUrl && !reduced();
    const key = `${theme.id}:${useVideo ? 'dynamic' : 'static'}:${theme.staticUrl || ''}:${theme.dynamicUrl || ''}`;
    if (key === currentKey) {
      applyVars(document.documentElement, settings);
      return;
    }
    currentKey = key;
    wantVideo = Boolean(useVideo);
    crossing = false;
    const stillUrl = theme.staticUrl || theme.previewUrl;
    const nextStill = backStill;
    if (stillUrl) {
      nextStill.src = `${options.base}${stillUrl}`;
      frontStill.classList.remove('is-front', 'is-under');
      nextStill.classList.add('is-front');
      const swapStill = frontStill;
      frontStill = nextStill;
      backStill = swapStill;
    }
    if (!useVideo) {
      showStill();
      return;
    }
    const nextVideo = backVideo;
    nextVideo.src = `${options.base}${theme.dynamicUrl}`;
    const played = await playSafe(nextVideo);
    if (!played || nextVideo.error) {
      wantVideo = false;
      showStill();
      return;
    }
    frontVideo.classList.remove('is-front');
    frontVideo.pause();
    nextVideo.classList.add('is-front');
    frontStill.classList.add('is-under');
    const swapVideo = frontVideo;
    frontVideo = nextVideo;
    backVideo = swapVideo;
    showVideo();
  }

  function onMotionChange() {
    currentKey = '';
    if (lastTheme && lastSettings) show(lastTheme, lastSettings).catch(() => {});
  }

  resize();
  globalThis.addEventListener('resize', resize);
  motion?.addEventListener?.('change', onMotionChange);
  raf = requestAnimationFrame(draw);

  return {
    root,
    show,
    apply: (settings) => applyVars(document.documentElement, settings),
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      globalThis.removeEventListener('resize', resize);
      motion?.removeEventListener?.('change', onMotionChange);
      root.remove();
    },
  };
}
