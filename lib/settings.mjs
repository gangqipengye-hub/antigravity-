import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  EFFORTS,
  LOCALES,
  MATERIALS,
  MODES,
  SPLASH_MODES,
} from './constants.mjs';
import { validThemeId } from './media.mjs';
import { normalizeLocale } from './i18n.mjs';

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function sanitizeSettings(input = {}, current = DEFAULT_SETTINGS) {
  const next = { ...DEFAULT_SETTINGS, ...current };
  if (input.themeId != null && validThemeId(input.themeId)) next.themeId = input.themeId;
  if (MODES.includes(input.mode)) next.mode = input.mode;
  if (typeof input.autoRotate === 'boolean') next.autoRotate = input.autoRotate;
  if (input.rotateSeconds != null) next.rotateSeconds = Math.round(clamp(input.rotateSeconds, 15, 3600, next.rotateSeconds));
  if (MATERIALS.includes(input.material)) next.material = input.material;
  if (input.blur != null) next.blur = Math.round(clamp(input.blur, 0, 40, next.blur));
  if (input.brightness != null) next.brightness = Number(clamp(input.brightness, 0.25, 1.2, next.brightness).toFixed(3));
  if (input.glassAlpha != null) next.glassAlpha = Number(clamp(input.glassAlpha, 0.15, 0.85, next.glassAlpha).toFixed(3));
  if (SPLASH_MODES.includes(input.splash)) next.splash = input.splash;
  if (typeof input.splashSeen === 'boolean') next.splashSeen = input.splashSeen;
  if (input.splash && input.splash !== 'once') next.splashSeen = false;
  if (input.locale != null) next.locale = normalizeLocale(input.locale);
  if (!LOCALES.includes(next.locale)) next.locale = 'zh-CN';
  if (typeof input.petEnabled === 'boolean') next.petEnabled = input.petEnabled;
  if (EFFORTS.some((item) => item.id === input.effort)) next.effort = input.effort;
  if (typeof input.glassSurfaces === 'boolean') next.glassSurfaces = input.glassSurfaces;
  return next;
}

export async function loadSettings(file) {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf8'));
    return sanitizeSettings(raw, DEFAULT_SETTINGS);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(file, settings) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}
