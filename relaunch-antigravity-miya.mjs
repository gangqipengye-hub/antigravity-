#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_PORT, VERSION } from './lib/constants.mjs';
import { createCompanion } from './lib/server.mjs';
import { attachAndInject, ensureDebuggableAntigravity } from './lib/antigravity.mjs';
import { startPetHost } from './lib/pet-host.mjs';
import { ROOT, brainDirs, dataDir, runtimeDir } from './lib/paths.mjs';

function parseArgs(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const portFlag = argv.find((arg) => arg.startsWith('--port='));
  const envPort = Number(process.env.MIYA_PORT || DEFAULT_PORT);
  return {
    demoOnly: flags.has('--demo-only') || process.platform !== 'win32' && !flags.has('--launch'),
    open: flags.has('--open'),
    noPet: flags.has('--no-pet'),
    noLaunch: flags.has('--no-launch'),
    watch: flags.has('--watch'),
    silent: flags.has('--silent'),
    port: portFlag ? Number(portFlag.slice(7)) : envPort,
  };
}

async function writeRuntime(info) {
  const dir = runtimeDir(ROOT);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.json'), `${JSON.stringify(info, null, 2)}\n`, 'utf8');
}

function openBrowser(url) {
  const platform = process.platform;
  if (platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else if (platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

function log(silent, ...args) {
  if (!silent) console.log(...args);
}

function antigravityRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], { windowsHide: true });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('exit', () => resolve(/Antigravity\.exe/i.test(out)));
    child.on('error', () => resolve(false));
  });
}

async function main() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) {
    console.error('Node.js 22 or newer is required.');
    process.exit(1);
  }

  const options = parseArgs(process.argv.slice(2));
  const store = dataDir();
  let petHost = null;
  let session = null;
  let companion = null;
  let shuttingDown = false;

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    session?.close();
    if (petHost?.pid) {
      try { process.kill(petHost.pid); } catch { /* already stopped */ }
    }
    if (process.platform === 'win32') {
      spawn('taskkill', ['/IM', 'MiyaPetHost.exe', '/F'], { stdio: 'ignore', windowsHide: true });
    }
    await companion?.close();
    process.exit(0);
  };

  companion = await createCompanion({
    root: ROOT,
    dataDir: store,
    brainDirs: brainDirs(),
    port: options.port,
    onShutdown: shutdown,
  });

  const preview = `http://127.0.0.1:${companion.port}/demo`;
  await writeRuntime({
    pid: process.pid,
    port: companion.port,
    startedAt: new Date().toISOString(),
    version: VERSION,
    watch: options.watch,
    silent: options.silent,
  });

  log(options.silent, `Antigravity Miya Theme ${VERSION}`);
  log(options.silent, `Companion  http://127.0.0.1:${companion.port}`);
  log(options.silent, `Preview    ${preview}`);

  async function attachTheme() {
    const ready = await ensureDebuggableAntigravity({ relaunch: true });
    session?.close();
    session = await attachAndInject({
      port: ready.port,
      base: `http://127.0.0.1:${companion.port}`,
      token: companion.token,
    });
    log(options.silent, `CDP        127.0.0.1:${ready.port}`);
    return ready;
  }

  if (!options.demoOnly && !options.noLaunch && !options.watch) {
    try {
      await attachTheme();
    } catch (error) {
      console.error(`Antigravity launch skipped: ${error.message}`);
      console.error(`Open the preview instead: ${preview}`);
    }
  } else if (!options.watch) {
    log(options.silent, 'Demo mode: Antigravity was not relaunched.');
  }

  if (!options.noPet && process.platform === 'win32') {
    try {
      petHost = await startPetHost({
        outDir: path.join(store, 'pet-host'),
        url: `http://127.0.0.1:${companion.port}/pet`,
        companion: `http://127.0.0.1:${companion.port}`,
        token: companion.token,
        locale: companion.getSettings().locale,
        tray: true,
      });
      log(options.silent, 'Tray icon  started');
    } catch (error) {
      console.error(`Pet host skipped: ${error.message}`);
    }
  }

  if (options.open) openBrowser(preview);

  if (options.watch && !options.demoOnly) {
    log(options.silent, 'Watching for Antigravity. The original app icon can bring the theme up.');
    const tick = async () => {
      if (shuttingDown) return;
      try {
        const running = await antigravityRunning();
        if (!running) {
          session?.close();
          session = null;
          return;
        }
        if (session) return;
        await attachTheme();
      } catch (error) {
        if (!options.silent) console.error(`Watch attach skipped: ${error.message}`);
      }
    };
    await tick();
    setInterval(() => { tick().catch(() => {}); }, 2500);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
