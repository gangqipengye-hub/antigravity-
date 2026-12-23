import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dataDir, runtimeDir, startupShortcutPath, ROOT } from './paths.mjs';

export function autostartMarkerPath(env = process.env) {
  return path.join(dataDir(env, 'win32'), 'autostart.json');
}

export function runHidden(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    child.on('exit', () => resolve());
    child.on('error', () => resolve());
  });
}

export async function readRuntime(root = ROOT) {
  try {
    return JSON.parse(await fs.readFile(path.join(runtimeDir(root), 'session.json'), 'utf8'));
  } catch {
    return null;
  }
}

export async function stopThemeProcesses({ root = ROOT, platform = process.platform } = {}) {
  const runtime = await readRuntime(root);
  if (runtime?.pid) {
    try { process.kill(runtime.pid); } catch { /* already stopped */ }
  }
  if (runtime?.watchPid && runtime.watchPid !== runtime.pid) {
    try { process.kill(runtime.watchPid); } catch { /* already stopped */ }
  }
  if (platform === 'win32') {
    await runHidden('taskkill', ['/IM', 'MiyaPetHost.exe', '/F']);
  }
  return runtime;
}

export async function removeThemeStartup({ env = process.env, platform = process.platform } = {}) {
  const removed = [];
  if (platform !== 'win32') return removed;
  await runHidden('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'AntigravityMiyaTheme', '/f']);
  const shortcut = startupShortcutPath(env);
  try {
    await fs.unlink(shortcut);
    removed.push(shortcut);
  } catch {
    // Shortcut was already absent.
  }
  const marker = autostartMarkerPath(env);
  try {
    await fs.unlink(marker);
    removed.push(marker);
  } catch {
    // Marker was already absent.
  }
  return removed;
}

export async function removeThemeLeftovers({
  root = ROOT,
  env = process.env,
  platform = process.platform,
  purgeWallpapers = false,
  purgeSettings = false,
} = {}) {
  const store = dataDir(env, platform);
  await fs.rm(path.join(store, 'pet-host'), { recursive: true, force: true });
  await fs.rm(path.join(store, 'webview2'), { recursive: true, force: true });
  await fs.rm(runtimeDir(root), { recursive: true, force: true });
  if (purgeWallpapers) {
    await fs.rm(path.join(store, 'wallpapers'), { recursive: true, force: true });
    await fs.rm(path.join(store, 'user-catalog.json'), { force: true });
  }
  if (purgeSettings) {
    await fs.rm(path.join(store, 'settings.json'), { force: true });
  }
  return store;
}
