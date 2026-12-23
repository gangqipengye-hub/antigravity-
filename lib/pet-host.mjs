import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from './paths.mjs';

export function findCsc(env = process.env) {
  const windir = env.WINDIR || env.SystemRoot || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

export function loaderFolder(arch = process.arch) {
  if (arch === 'arm64') return 'win-arm64';
  if (arch === 'ia32' || arch === 'x86') return 'win-x86';
  return 'win-x64';
}

export function cscArguments({ source, output, webviewDir, platform = 'x64' }) {
  return [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    `/platform:${platform}`,
    `/out:${output}`,
    '/r:System.dll',
    '/r:System.Core.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Net.Http.dll',
    `/r:${path.join(webviewDir, 'Microsoft.Web.WebView2.Core.dll')}`,
    `/r:${path.join(webviewDir, 'Microsoft.Web.WebView2.WinForms.dll')}`,
    source,
  ];
}

export async function compilePetHost({ root = ROOT, outDir, arch = process.arch } = {}) {
  const csc = findCsc();
  if (!csc) throw new Error('csc.exe was not found');
  const webviewDir = path.join(root, 'miya-loop', 'webview2');
  const source = path.join(root, 'miya-loop', 'floating-pet-win.cs');
  await fsp.mkdir(outDir, { recursive: true });
  const output = path.join(outDir, 'MiyaPetHost.exe');
  const platform = arch === 'arm64' ? 'arm64' : arch === 'ia32' ? 'x86' : 'x64';
  const args = cscArguments({ source, output, webviewDir, platform });

  await new Promise((resolve, reject) => {
    const child = spawn(csc, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    let stdout = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`csc failed (${code}): ${stderr || stdout}`));
    });
  });

  const copies = [
    ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Core.dll'],
    ['Microsoft.Web.WebView2.WinForms.dll', 'Microsoft.Web.WebView2.WinForms.dll'],
    [path.join(loaderFolder(arch), 'WebView2Loader.dll'), 'WebView2Loader.dll'],
  ];
  for (const [from, to] of copies) {
    await fsp.copyFile(path.join(webviewDir, from), path.join(outDir, to));
  }
  return output;
}

export async function startPetHost({ root = ROOT, outDir, url, token, locale, companion, tray = true }) {
  const exe = path.join(outDir, 'MiyaPetHost.exe');
  const source = path.join(root, 'miya-loop', 'floating-pet-win.cs');
  const sourceStat = await fsp.stat(source);
  let needsCompile = true;
  try {
    const exeStat = await fsp.stat(exe);
    needsCompile = exeStat.mtimeMs < sourceStat.mtimeMs;
  } catch {
    needsCompile = true;
  }
  if (needsCompile) await compilePetHost({ root, outDir });
  const child = spawn(exe, [
    `--url=${url}`,
    `--token=${token}`,
    `--locale=${locale || 'zh-CN'}`,
    `--sheet=${path.join(root, 'miya-loop', 'sheets', 'miya_chibi_sheet_rgba.png')}`,
    `--companion=${companion || url.replace(/\/pet.*$/, '')}`,
    ...(tray ? ['--tray'] : []),
  ], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: outDir,
  });
  child.unref();
  return child;
}
