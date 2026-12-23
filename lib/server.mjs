import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_PORT, IMPORT_LIMIT_BYTES, JSON_LIMIT_BYTES, PRODUCT, VERSION } from './constants.mjs';
import {
  findTheme,
  importWallpaper,
  loadLibrary,
  nextThemeId,
  resolveThemeFile,
  toPublicCatalog,
} from './catalog.mjs';
import { readContextUsage } from './transcript.mjs';
import { loadSettings, sanitizeSettings, saveSettings } from './settings.mjs';
import { authorize, corsHeaders, createSessionToken } from './security.mjs';
import { downloadName, readBody, readJson, sendFile, sendJson, sendText } from './http-util.mjs';
import { safeJoin, validThemeId } from './media.mjs';
import { ROOT } from './paths.mjs';
import { revealInFileManager, revealTarget } from './reveal.mjs';

const STATIC_PREFIXES = ['/themes/', '/miya-loop/', '/demo/', '/inject/', '/videos/'];

function allowedStatic(urlPath) {
  if (urlPath === '/demo' || urlPath === '/demo/' || urlPath === '/pet' || urlPath === '/pet/') return true;
  return STATIC_PREFIXES.some((prefix) => urlPath.startsWith(prefix));
}

function staticTarget(root, urlPath) {
  if (urlPath === '/demo' || urlPath === '/demo/') return path.join(root, 'demo', 'preview.html');
  if (urlPath === '/pet' || urlPath === '/pet/') return path.join(root, 'miya-loop', 'pet-window.html');
  const relative = decodeURIComponent(urlPath.replace(/^\/+/, ''));
  return safeJoin(root, relative);
}

export async function createCompanion(options = {}) {
  const root = options.root || ROOT;
  const dataDir = options.dataDir;
  if (!dataDir) throw new Error('dataDir is required');
  const brainDirs = options.brainDirs || [];
  const host = '127.0.0.1';
  const requestedPort = options.port ?? DEFAULT_PORT;
  const token = options.token || createSessionToken();
  const onShutdown = typeof options.onShutdown === 'function' ? options.onShutdown : null;
  const settingsFile = path.join(dataDir, 'settings.json');

  await fs.mkdir(dataDir, { recursive: true });
  let settings = await loadSettings(settingsFile);
  let library = await loadLibrary({ root, dataDir });
  if (!findTheme(library, settings.themeId)) {
    settings = sanitizeSettings({ themeId: library.defaultTheme }, settings);
  }

  const clients = new Set();
  let rotateTimer = null;
  let contextTimer = null;
  let lastContextKey = '';
  let closed = false;

  function broadcast(event, payload) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of clients) {
      try {
        client.write(frame);
      } catch {
        clients.delete(client);
      }
    }
  }

  async function persist(next) {
    settings = next;
    await saveSettings(settingsFile, settings);
    broadcast('settings', settings);
    return settings;
  }

  async function refreshLibrary() {
    library = await loadLibrary({ root, dataDir });
    return library;
  }

  function scheduleRotate() {
    if (rotateTimer) clearInterval(rotateTimer);
    rotateTimer = null;
    if (!settings.autoRotate) return;
    rotateTimer = setInterval(async () => {
      try {
        await refreshLibrary();
        if (library.themes.length < 2) return;
        const themeId = nextThemeId(library, settings.themeId);
        const theme = findTheme(library, themeId);
        const mode = theme?.dynamic ? settings.mode : 'static';
        await persist(sanitizeSettings({ themeId, mode: theme?.dynamic && settings.mode === 'dynamic' ? 'dynamic' : mode }, settings));
        broadcast('wallpaper', { themeId: settings.themeId, mode: settings.mode });
      } catch (error) {
        console.error('[miya] rotate failed', error.message);
      }
    }, Math.max(15, settings.rotateSeconds) * 1000);
    rotateTimer.unref?.();
  }

  async function publishContext(force = false) {
    const usage = await readContextUsage(brainDirs);
    const key = JSON.stringify({
      id: usage.conversationId,
      input: usage.inputTokens,
      cache: usage.cacheReadTokens,
      turns: usage.turns,
      compacted: usage.compacted,
      updatedAt: usage.updatedAt,
    });
    if (force || key !== lastContextKey) {
      lastContextKey = key;
      broadcast('context', usage);
    }
    return usage;
  }

  const server = http.createServer(async (req, res) => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : requestedPort;
    const gate = authorize(req, { port, token });
    const originClass = gate.originClass || 'absent';
    const cors = corsHeaders(originClass, req.headers.origin);

    if (!gate.ok) {
      sendJson(res, gate.status, { error: gate.code }, cors);
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    } catch {
      sendJson(res, 400, { error: 'bad_url' }, cors);
      return;
    }

    try {
      if (url.pathname === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
        sendJson(res, 200, {
          ok: true,
          name: PRODUCT,
          version: VERSION,
          port,
          loopback: true,
        }, cors);
        return;
      }

      if (url.pathname === '/api/session' && req.method === 'GET') {
        sendJson(res, 200, { token, port }, cors);
        return;
      }

      if (url.pathname === '/api/catalog' && req.method === 'GET') {
        await refreshLibrary();
        sendJson(res, 200, toPublicCatalog(library, settings), cors);
        return;
      }

      if (url.pathname === '/api/settings' && req.method === 'GET') {
        sendJson(res, 200, settings, cors);
        return;
      }

      if (url.pathname === '/api/settings' && req.method === 'POST') {
        const body = await readJson(req, JSON_LIMIT_BYTES);
        await refreshLibrary();
        const next = sanitizeSettings(body, settings);
        if (!findTheme(library, next.themeId)) {
          sendJson(res, 400, { error: 'unknown_theme' }, cors);
          return;
        }
        const theme = findTheme(library, next.themeId);
        if (next.mode === 'dynamic' && !theme.dynamic) next.mode = 'static';
        if (next.mode === 'static' && !theme.static && theme.dynamic) next.mode = 'dynamic';
        await persist(next);
        scheduleRotate();
        sendJson(res, 200, settings, cors);
        return;
      }

      if (url.pathname === '/api/wallpaper/select' && req.method === 'POST') {
        const body = await readJson(req, JSON_LIMIT_BYTES);
        await refreshLibrary();
        if (!validThemeId(body.id) || !findTheme(library, body.id)) {
          sendJson(res, 404, { error: 'unknown_theme' }, cors);
          return;
        }
        const theme = findTheme(library, body.id);
        let mode = body.mode === 'static' || body.mode === 'dynamic' ? body.mode : settings.mode;
        if (mode === 'dynamic' && !theme.dynamic) mode = 'static';
        if (mode === 'static' && !theme.static && theme.dynamic) mode = 'dynamic';
        await persist(sanitizeSettings({ themeId: body.id, mode }, settings));
        broadcast('wallpaper', { themeId: settings.themeId, mode: settings.mode });
        sendJson(res, 200, { settings, theme: toPublicCatalog(library, settings).themes.find((item) => item.id === body.id) }, cors);
        return;
      }

      if (url.pathname === '/api/wallpaper/import' && req.method === 'POST') {
        const contentType = String(req.headers['content-type'] || '');
        let filename = String(req.headers['x-miya-filename'] || 'wallpaper');
        let buffer;
        if (contentType.includes('application/json')) {
          const body = await readJson(req, IMPORT_LIMIT_BYTES * 2);
          filename = body.filename || filename;
          if (!body.dataBase64 || typeof body.dataBase64 !== 'string') {
            sendJson(res, 400, { error: 'missing_data' }, cors);
            return;
          }
          buffer = Buffer.from(body.dataBase64, 'base64');
        } else {
          buffer = await readBody(req, IMPORT_LIMIT_BYTES);
        }
        if (buffer.length > IMPORT_LIMIT_BYTES) {
          sendJson(res, 413, { error: 'too_large' }, cors);
          return;
        }
        const theme = await importWallpaper({ dataDir, filename, buffer });
        await refreshLibrary();
        const mode = theme.dynamic ? 'dynamic' : 'static';
        await persist(sanitizeSettings({ themeId: theme.id, mode }, settings));
        broadcast('wallpaper', { themeId: settings.themeId, mode: settings.mode });
        sendJson(res, 201, { theme: toPublicCatalog(library, settings).themes.find((item) => item.id === theme.id), settings }, cors);
        return;
      }

      if (url.pathname === '/api/wallpaper/download' && (req.method === 'GET' || req.method === 'HEAD')) {
        await refreshLibrary();
        const id = url.searchParams.get('id') || settings.themeId;
        const variant = url.searchParams.get('variant') || (settings.mode === 'dynamic' ? 'dynamic' : 'static');
        const theme = findTheme(library, id);
        const file = await resolveThemeFile({ root, dataDir, theme, variant });
        if (!file) {
          sendJson(res, 404, { error: 'not_found' }, cors);
          return;
        }
        await sendFile(req, res, file, {
          ...cors,
          'Content-Disposition': `attachment; filename="${downloadName(id, variant, file)}"`,
          'Cache-Control': 'no-store',
        });
        return;
      }

      if (url.pathname === '/api/wallpaper/current' && req.method === 'GET') {
        await refreshLibrary();
        const theme = findTheme(library, settings.themeId) || findTheme(library, library.defaultTheme);
        sendJson(res, 200, {
          settings,
          theme: theme ? toPublicCatalog({ ...library, themes: [theme] }, settings).themes[0] : null,
        }, cors);
        return;
      }

      if (url.pathname === '/api/context-usage' && req.method === 'GET') {
        const usage = await publishContext(false);
        sendJson(res, 200, usage, cors);
        return;
      }

      if (url.pathname === '/api/compact' && req.method === 'POST') {
        broadcast('command', { type: 'compact' });
        sendJson(res, 200, { ok: true, command: '/compact' }, cors);
        return;
      }

      if (url.pathname === '/api/command' && req.method === 'POST') {
        const body = await readJson(req, JSON_LIMIT_BYTES);
        const type = body?.type;
        if (!['compact', 'splash', 'effort', 'pet-reset', 'pet-error'].includes(type)) {
          sendJson(res, 400, { error: 'unknown_command' }, cors);
          return;
        }
        broadcast('command', body);
        sendJson(res, 200, { ok: true }, cors);
        return;
      }

      if (url.pathname === '/api/reveal' && req.method === 'POST') {
        const body = await readJson(req, JSON_LIMIT_BYTES);
        const target = revealTarget(body?.path);
        if (!target) {
          sendJson(res, 404, { error: 'not_found' }, cors);
          return;
        }
        if (options.reveal === false) {
          sendJson(res, 200, { ok: true, path: target, revealed: false }, cors);
          return;
        }
        revealInFileManager(target);
        sendJson(res, 200, { ok: true, path: target, revealed: true }, cors);
        return;
      }

      if (url.pathname === '/api/shutdown' && req.method === 'POST') {
        sendJson(res, 200, { ok: true }, cors);
        setTimeout(() => {
          Promise.resolve(onShutdown ? onShutdown() : close()).catch(() => {});
        }, 20);
        return;
      }

      if (url.pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          ...cors,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(`event: hello\ndata: ${JSON.stringify({ version: VERSION, settings })}\n\n`);
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }

      const media = /^\/media\/(builtin|user)\/([a-z0-9][a-z0-9._-]{0,80})\/(preview|static|dynamic)$/.exec(url.pathname);
      if (media && (req.method === 'GET' || req.method === 'HEAD')) {
        await refreshLibrary();
        const theme = findTheme(library, media[2]);
        if (!theme || (media[1] === 'builtin') !== Boolean(theme.builtin)) {
          sendJson(res, 404, { error: 'not_found' }, cors);
          return;
        }
        let variant = media[3];
        if (variant === 'preview' && !theme.preview) variant = theme.static ? 'static' : 'dynamic';
        const file = await resolveThemeFile({ root, dataDir, theme, variant });
        if (!file) {
          sendJson(res, 404, { error: 'not_found' }, cors);
          return;
        }
        await sendFile(req, res, file, cors);
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && allowedStatic(url.pathname)) {
        const file = staticTarget(root, url.pathname);
        if (!file) {
          sendJson(res, 403, { error: 'path' }, cors);
          return;
        }
        await sendFile(req, res, file, cors);
        return;
      }

      sendJson(res, 404, { error: 'not_found' }, cors);
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error('[miya] request failed', error);
      if (!res.headersSent) sendJson(res, status, { error: error.message || 'server_error' }, cors);
      else res.end();
    }
  });

  server.on('connection', (socket) => {
    socket.setNoDelay(true);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const port = address.port;
  scheduleRotate();
  contextTimer = setInterval(() => {
    publishContext(false).catch(() => {});
  }, 1500);
  contextTimer.unref?.();

  async function close() {
    if (closed) return;
    closed = true;
    if (rotateTimer) clearInterval(rotateTimer);
    if (contextTimer) clearInterval(contextTimer);
    for (const client of clients) {
      try { client.end(); } catch { /* already closed */ }
    }
    clients.clear();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    port,
    token,
    host,
    dataDir,
    getSettings: () => settings,
    close,
    broadcast,
  };
}

export function companionUrl(port, pathname = '/') {
  return `http://127.0.0.1:${port}${pathname}`;
}

export { sendText };
