#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dataDir, runtimeDir, startupShortcutPath, ROOT } from './lib/paths.mjs';

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    child.on('exit', () => resolve());
    child.on('error', () => resolve());
  });
}

async function readRuntime() {
  try {
    return JSON.parse(await fs.readFile(path.join(runtimeDir(ROOT), 'session.json'), 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const purge = process.argv.includes('--purge-wallpapers');
  const runtime = await readRuntime();
  if (runtime?.pid) {
    try { process.kill(runtime.pid); } catch { /* already stopped */ }
  }

  if (process.platform === 'win32') {
    await run('taskkill', ['/IM', 'MiyaPetHost.exe', '/F']);
    await run('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'AntigravityMiyaTheme', '/f']);
    try { await fs.unlink(startupShortcutPath()); } catch { /* shortcut absent */ }
  }

  const store = dataDir();
  await fs.rm(path.join(store, 'pet-host'), { recursive: true, force: true });
  await fs.rm(runtimeDir(ROOT), { recursive: true, force: true });
  if (purge) {
    await fs.rm(path.join(store, 'wallpapers'), { recursive: true, force: true });
    await fs.rm(path.join(store, 'user-catalog.json'), { force: true });
  }

  console.log('Miya Theme companion stopped.');
  console.log('Antigravity installation files were not modified.');
  console.log('Start Antigravity normally to return to the stock interface.');
  if (!purge) console.log('Imported wallpapers were kept. Pass --purge-wallpapers to remove them.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
