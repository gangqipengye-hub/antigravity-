import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { CdpClient, bootstrapSource, discoverBrowserSocket, parseDevToolsActivePort } from './cdp.mjs';
import { devToolsPortFile, findExecutable, antigravityUserData } from './paths.mjs';

async function readPortFile(file) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return parseDevToolsActivePort(text);
  } catch {
    return null;
  }
}

async function portAlive(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function waitForDevTools(file, { timeoutMs = 30000, previousPort = null } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const parsed = await readPortFile(file);
    if (parsed && parsed.port !== previousPort && await portAlive(parsed.port)) return parsed;
    if (parsed && previousPort == null && await portAlive(parsed.port)) return parsed;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${file}`);
}

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

export async function quitAntigravity(platform = process.platform) {
  if (platform === 'win32') {
    await run('taskkill', ['/IM', 'Antigravity.exe', '/T']);
    await delay(1200);
    await run('taskkill', ['/IM', 'Antigravity.exe', '/T', '/F']);
    await run('taskkill', ['/IM', 'Antigravity IDE.exe', '/T', '/F']);
    return;
  }
  await run('pkill', ['-f', 'Antigravity']);
}

export function launchAntigravity(exe) {
  // Keep the user's normal profile. A custom user-data-dir would hide the signed-in session.
  const args = [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
  ];
  const child = spawn(exe, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    cwd: path.dirname(exe),
  });
  child.unref();
  return child;
}

export async function ensureDebuggableAntigravity({ env = process.env, platform = process.platform, relaunch = true } = {}) {
  const exe = findExecutable(env, platform);
  const userData = antigravityUserData(env, platform);
  const portFile = devToolsPortFile(env, platform);
  const existing = await readPortFile(portFile);
  if (existing && await portAlive(existing.port)) {
    return { exe, userData, portFile, port: existing.port, launched: false };
  }
  if (!exe) {
    const error = new Error('Antigravity executable was not found');
    error.code = 'missing_exe';
    throw error;
  }
  if (!relaunch) {
    const error = new Error('Antigravity is not exposing a loopback DevTools port');
    error.code = 'missing_debug_port';
    throw error;
  }
  const previous = existing?.port ?? null;
  await quitAntigravity(platform);
  launchAntigravity(exe);
  const ready = await waitForDevTools(portFile, { timeoutMs: 45000, previousPort: previous });
  return { exe, userData, portFile, port: ready.port, launched: true };
}

export async function attachAndInject({ port, base, token }) {
  const wsUrl = await discoverBrowserSocket(port);
  const client = new CdpClient(wsUrl);
  await client.connect();
  const source = bootstrapSource({ base, token });
  const attached = new Set();

  async function injectSession(sessionId) {
    await client.send('Page.enable', {}, sessionId);
    await client.send('Runtime.enable', {}, sessionId);
    try {
      await client.send('Page.setBypassCSP', { enabled: true }, sessionId);
    } catch {
      // Older targets may not expose this command. Runtime.evaluate still runs.
    }
    await client.send('Runtime.evaluate', {
      expression: source,
      awaitPromise: false,
      returnByValue: true,
    }, sessionId);
  }

  async function attachTarget(targetId, info) {
    if (!targetId || attached.has(targetId)) return;
    if (info?.type && info.type !== 'page' && info.type !== 'webview') return;
    const url = info?.url || '';
    if (url.startsWith('devtools://') || url.startsWith('chrome://') || url.startsWith('chrome-extension://')) return;
    const result = await client.send('Target.attachToTarget', { targetId, flatten: true });
    attached.add(targetId);
    await injectSession(result.sessionId);
  }

  client.on('Target.targetCreated', (params) => {
    attachTarget(params.targetInfo?.targetId, params.targetInfo).catch((error) => {
      console.error('[miya] attach failed', error.message);
    });
  });
  client.on('Page.loadEventFired', (_params, sessionId) => {
    if (!sessionId) return;
    injectSession(sessionId).catch((error) => {
      console.error('[miya] reinject failed', error.message);
    });
  });

  await client.send('Target.setDiscoverTargets', { discover: true });
  const { targetInfos } = await client.send('Target.getTargets');
  for (const info of targetInfos || []) {
    await attachTarget(info.targetId, info);
  }

  const reinject = setInterval(() => {
    client.send('Target.getTargets').then(async ({ targetInfos: infos }) => {
      for (const info of infos || []) {
        if ((info.type === 'page' || info.type === 'webview') && !attached.has(info.targetId)) {
          await attachTarget(info.targetId, info);
        }
      }
    }).catch(() => {});
  }, 4000);
  reinject.unref?.();

  return {
    client,
    close() {
      clearInterval(reinject);
      client.close();
    },
  };
}
