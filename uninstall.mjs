#!/usr/bin/env node
import { quitAntigravity } from './lib/antigravity.mjs';
import {
  removeThemeLeftovers,
  removeThemeStartup,
  stopThemeProcesses,
} from './lib/lifecycle.mjs';

async function main() {
  const purgeWallpapers = process.argv.includes('--purge-wallpapers');
  const purgeSettings = process.argv.includes('--purge-settings');
  const keepApp = process.argv.includes('--keep-antigravity');

  await stopThemeProcesses();
  const removed = await removeThemeStartup();
  await removeThemeLeftovers({ purgeWallpapers, purgeSettings });

  if (process.platform === 'win32' && !keepApp) {
    await quitAntigravity('win32');
  }

  console.log('Miya Theme companion stopped.');
  console.log('Theme startup entries and companion leftovers were removed.');
  console.log('Antigravity installation files were not modified.');
  console.log('Start Antigravity normally to return to the stock interface.');
  if (removed.length) console.log(`Removed startup entries: ${removed.join(', ')}`);
  if (!purgeWallpapers) console.log('Imported wallpapers were kept. Pass --purge-wallpapers to remove them.');
  if (!purgeSettings) console.log('Theme settings were kept. Pass --purge-settings to remove them.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
