import { normalizeLocale } from './i18n.js';
import { createPet, decodeSheet, loadManifest } from './pet-engine.js';

function post(message) {
  try {
    globalThis.chrome?.webview?.postMessage(message);
  } catch {
    // Browser preview has no WebView2 bridge.
  }
}

export async function bootPetWindow() {
  const params = new URLSearchParams(location.search);
  const base = `${location.origin}`;
  const locale = normalizeLocale(params.get('locale') || navigator.language);
  const canvas = document.getElementById('pet-canvas');
  const bubble = document.getElementById('pet-bubble');
  const manifest = await loadManifest(base);
  const decoded = await decodeSheet({
    base,
    manifest,
    workerUrl: `${base}/miya-loop/pet-worker.js`,
  });

  const pet = createPet({
    canvas,
    bubble,
    frames: decoded.frames,
    locale,
    size: Math.min(220, Math.floor(window.innerWidth * 0.78)),
    dragMode: 'external',
    onDragStart: () => post({ type: 'dragstart' }),
    onDrag: (dx, dy) => post({ type: 'drag', dx, dy }),
    onDragEnd: () => post({ type: 'dragend' }),
    onHover: (hit) => post({ type: 'hit', value: Boolean(hit) }),
    onPassthrough: (pass) => post({ type: 'hit', value: !pass }),
    onPose: (pose) => post({ type: 'pose', pose }),
  });

  window.addEventListener('resize', () => pet.resize());
  post({ type: 'ready' });
  return pet;
}

bootPetWindow().catch((error) => {
  const bubble = document.getElementById('pet-bubble');
  if (bubble) {
    bubble.hidden = false;
    bubble.textContent = String(error.message || error);
  }
});
