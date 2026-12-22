import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function dataDir(env = process.env, platform = process.platform) {
  if (env.MIYA_DATA_DIR) return path.resolve(env.MIYA_DATA_DIR);
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'AntigravityMiyaTheme');
  }
  return path.join(os.homedir(), '.antigravity-miya-theme');
}

export function runtimeDir(root = ROOT) {
  return path.join(root, '.miya-runtime');
}

export function antigravityUserData(env = process.env, platform = process.platform) {
  if (env.MIYA_ANTIGRAVITY_USER_DATA) return path.resolve(env.MIYA_ANTIGRAVITY_USER_DATA);
  if (platform === 'win32') {
    const roaming = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(roaming, 'Antigravity');
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity');
  }
  const config = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(config, 'Antigravity');
}

export function candidateExecutables(env = process.env, platform = process.platform) {
  if (env.MIYA_ANTIGRAVITY_EXE) return [path.resolve(env.MIYA_ANTIGRAVITY_EXE)];
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    return [
      path.join(local, 'Programs', 'antigravity', 'Antigravity.exe'),
      path.join(local, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(local, 'Programs', 'Antigravity IDE', 'Antigravity IDE.exe'),
      path.join(local, 'Programs', 'Antigravity IDE', 'Antigravity.exe'),
      path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
      path.join(programFilesX86, 'Antigravity', 'Antigravity.exe'),
    ];
  }
  if (platform === 'darwin') {
    return [
      '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
      path.join(os.homedir(), 'Applications', 'Antigravity.app', 'Contents', 'MacOS', 'Antigravity'),
    ];
  }
  return [
    '/opt/Antigravity/antigravity',
    '/opt/antigravity/antigravity',
    '/usr/share/antigravity/antigravity',
    '/usr/bin/antigravity',
  ];
}

export function findExecutable(env = process.env, platform = process.platform, exists = fs.existsSync) {
  return candidateExecutables(env, platform).find((candidate) => exists(candidate)) || null;
}

export function brainDirs(env = process.env, home = os.homedir()) {
  if (env.MIYA_BRAIN_DIR) return [path.resolve(env.MIYA_BRAIN_DIR)];
  return [
    path.join(home, '.gemini', 'antigravity', 'brain'),
    path.join(home, '.gemini', 'antigravity-cli', 'brain'),
  ];
}

export function devToolsPortFile(env = process.env, platform = process.platform) {
  return path.join(antigravityUserData(env, platform), 'DevToolsActivePort');
}

export function startupShortcutPath(env = process.env) {
  const roaming = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Antigravity Miya Theme.lnk');
}
