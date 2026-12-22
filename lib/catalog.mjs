import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './paths.mjs';
import { safeJoin, slugify, sniffMedia, validThemeId } from './media.mjs';

function publicTheme(theme) {
  const id = theme.id;
  const scope = theme.builtin ? 'builtin' : 'user';
  return {
    id,
    builtin: Boolean(theme.builtin),
    title: theme.title,
    previewUrl: `/media/${scope}/${id}/preview`,
    staticUrl: theme.static ? `/media/${scope}/${id}/static` : null,
    dynamicUrl: theme.dynamic ? `/media/${scope}/${id}/dynamic` : null,
    hasStatic: Boolean(theme.static),
    hasDynamic: Boolean(theme.dynamic),
  };
}

export async function readBuiltinCatalog(root = ROOT) {
  const file = path.join(root, 'themes', 'gallery', 'catalog.json');
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
  const themes = Array.isArray(parsed.themes) ? parsed.themes : [];
  return {
    version: parsed.version || 2,
    defaultTheme: parsed.defaultTheme || themes[0]?.id || 'starlight-gaze',
    themes: themes.filter((theme) => validThemeId(theme.id)),
  };
}

export async function readUserCatalog(dataDir) {
  const file = path.join(dataDir, 'user-catalog.json');
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    const themes = Array.isArray(parsed.themes) ? parsed.themes.filter((theme) => validThemeId(theme.id) && !theme.builtin) : [];
    return { themes };
  } catch {
    return { themes: [] };
  }
}

async function writeUserCatalog(dataDir, catalog) {
  await fs.mkdir(dataDir, { recursive: true });
  const file = path.join(dataDir, 'user-catalog.json');
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}

export async function loadLibrary({ root = ROOT, dataDir }) {
  const builtin = await readBuiltinCatalog(root);
  const user = await readUserCatalog(dataDir);
  const themes = [
    ...builtin.themes.map((theme) => ({ ...theme, builtin: true })),
    ...user.themes.map((theme) => ({ ...theme, builtin: false })),
  ];
  return { version: builtin.version, defaultTheme: builtin.defaultTheme, themes };
}

export function toPublicCatalog(library, settings) {
  return {
    version: library.version,
    defaultTheme: library.defaultTheme,
    active: { id: settings.themeId, mode: settings.mode },
    themes: library.themes.map(publicTheme),
  };
}

export function findTheme(library, id) {
  return library.themes.find((theme) => theme.id === id) || null;
}

export async function resolveThemeFile({ root = ROOT, dataDir, theme, variant }) {
  if (!theme) return null;
  const key = variant === 'preview' ? 'preview' : variant === 'dynamic' ? 'dynamic' : 'static';
  const relative = theme[key] || (key === 'preview' ? theme.static || theme.dynamic : null);
  if (!relative) return null;
  if (theme.builtin) {
    const resolved = safeJoin(root, relative);
    if (!resolved) return null;
    return resolved;
  }
  const resolved = safeJoin(path.join(dataDir, 'wallpapers'), relative);
  return resolved;
}

export async function importWallpaper({ dataDir, filename, buffer }) {
  const sniffed = sniffMedia(buffer);
  if (!sniffed) {
    const error = new Error('unsupported_media');
    error.status = 415;
    throw error;
  }
  const id = `${slugify(filename)}-${crypto.randomBytes(3).toString('hex')}`;
  const stored = `${id}${sniffed.ext}`;
  const folder = path.join(dataDir, 'wallpapers');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, stored), buffer);

  const catalog = await readUserCatalog(dataDir);
  const title = String(filename || id).replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || id;
  const theme = {
    id,
    builtin: false,
    title: { 'zh-CN': title, 'zh-TW': title, en: title, ja: title, ko: title },
    preview: sniffed.role === 'static' ? stored : null,
    static: sniffed.role === 'static' ? stored : null,
    dynamic: sniffed.role === 'dynamic' ? stored : null,
  };
  if (!theme.preview && theme.dynamic) theme.preview = null;
  catalog.themes.push(theme);
  await writeUserCatalog(dataDir, catalog);
  return theme;
}

export function nextThemeId(library, currentId) {
  const ids = library.themes.map((theme) => theme.id);
  if (ids.length === 0) return currentId;
  const index = Math.max(0, ids.indexOf(currentId));
  return ids[(index + 1) % ids.length];
}
