#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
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
  if (platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  else if (platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

async function main() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) {
    console.error('Node.js 22 or newer is required.');
    process.exit(1);
  }

  const options = parseArgs(process.argv.slice(2));
  const store = dataDir();
  const companion = await createCompanion({
    root: ROOT,
    dataDir: store,
    brainDirs: brainDirs(),
    port: options.port,
  });

  const preview = `http://127.0.0.1:${companion.port}/demo`;
  await writeRuntime({
    pid: process.pid,
    port: companion.port,
    startedAt: new Date().toISOString(),
    version: VERSION,
  });

  console.log(`Antigravity Miya Theme ${VERSION}`);
  console.log(`Companion  http://127.0.0.1:${companion.port}`);
  console.log(`Preview    ${preview}`);

  let session = null;
  if (!options.demoOnly && !options.noLaunch) {
    try {
      const ready = await ensureDebuggableAntigravity({ relaunch: true });
      session = await attachAndInject({
        port: ready.port,
        base: `http://127.0.0.1:${companion.port}`,
        token: companion.token,
      });
      console.log(`CDP        127.0.0.1:${ready.port}`);
    } catch (error) {
      console.error(`Antigravity launch skipped: ${error.message}`);
      console.error(`Open the preview instead: ${preview}`);
    }
  } else {
    console.log('Demo mode: Antigravity was not relaunched.');
  }

  if (!options.noPet && process.platform === 'win32' && companion.getSettings().petEnabled) {
    try {
      await startPetHost({
        outDir: path.join(store, 'pet-host'),
        url: `http://127.0.0.1:${companion.port}/pet`,
        token: companion.token,
        locale: companion.getSettings().locale,
      });
      console.log('Pet host   started');
    } catch (error) {
      console.error(`Pet host skipped: ${error.message}`);
    }
  }

  if (options.open) openBrowser(preview);

  const shutdown = async () => {
    session?.close();
    await companion.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
