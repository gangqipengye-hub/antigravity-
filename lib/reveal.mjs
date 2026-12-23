import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { extractFilePath } from '../miya-loop/reveal.js';

export { extractFilePath };

export function normalizeRevealPath(input) {
  const extracted = extractFilePath(input) || String(input || '').trim();
  if (!extracted || extracted.includes('\0')) return null;
  if (!path.isAbsolute(extracted)) return null;
  const resolved = path.resolve(extracted);
  if (resolved.includes('\0')) return null;
  return resolved;
}

export function revealTarget(input, exists = fs.existsSync) {
  const resolved = normalizeRevealPath(input);
  if (!resolved || !exists(resolved)) return null;
  return resolved;
}

export function revealCommand(filePath, platform = process.platform) {
  if (platform === 'win32') {
    return { command: 'explorer.exe', args: ['/select,', filePath] };
  }
  if (platform === 'darwin') {
    return { command: 'open', args: ['-R', filePath] };
  }
  return { command: 'xdg-open', args: [path.dirname(filePath)] };
}

export function revealInFileManager(filePath, platform = process.platform) {
  const spec = revealCommand(filePath, platform);
  const child = spawn(spec.command, spec.args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return spec;
}
