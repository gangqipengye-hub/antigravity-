import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../lib/paths.mjs';
import { createCompanion } from '../lib/server.mjs';
import {
  authorize,
  classifyOrigin,
  createSessionToken,
  hostAllowed,
  isLoopbackDebuggerUrl,
  parseHostHeader,
} from '../lib/security.mjs';
import { parseTranscriptText, readContextUsage } from '../lib/transcript.mjs';
import { KEYS, LOCALES, missingKeys, normalizeLocale, t } from '../lib/i18n.mjs';
import { sniffMedia } from '../lib/media.mjs';
import { applyEffort, effortFromIndex, scanFiber } from '../miya-loop/fiber.js';
import { clampPetPosition, formatPetUsageBubble, homePetPosition, snapPetToComposer } from '../miya-loop/pet-engine.js';
import { extractFilePath } from '../miya-loop/reveal.js';
import { revealCommand, revealTarget } from '../lib/reveal.mjs';
import { removeThemeLeftovers } from '../lib/lifecycle.mjs';
import { SPLASH_DURATION } from '../miya-loop/splash-choreography.js';
import { buildLaunchArgs, parseDevToolsActivePort } from '../lib/cdp.mjs';
import { cscArguments } from '../lib/pet-host.mjs';
import { candidateExecutables } from '../lib/paths.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function fakeReq({ method = 'GET', host, origin, remote = '127.0.0.1', headers = {} } = {}) {
  return {
    method,
    headers: { host, origin, ...headers },
    socket: { remoteAddress: remote },
  };
}

function mp4VideoSize(buffer) {
  for (const codec of ['avc1', 'avc3']) {
    let index = 0;
    const marker = Buffer.from(codec);
    while ((index = buffer.indexOf(marker, index)) !== -1) {
      if (index + 30 < buffer.length) {
        const width = buffer.readUInt16BE(index + 28);
        const height = buffer.readUInt16BE(index + 30);
        if (width >= 16 && height >= 16 && width <= 7680 && height <= 4320) {
          return { width, height };
        }
      }
      index += 4;
    }
  }
  return null;
}

function requestWithHost(port, pathname, host) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: pathname,
      method: 'GET',
      headers: { Host: host },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function withCompanion(fn) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'miya-data-'));
  const brain = await fs.mkdtemp(path.join(os.tmpdir(), 'miya-brain-'));
  const logDir = path.join(brain, 'cid-demo', '.system_generated', 'logs');
  await fs.mkdir(logDir, { recursive: true });
  await fs.copyFile(path.join(here, 'fixtures', 'transcript.jsonl'), path.join(logDir, 'transcript.jsonl'));
  const companion = await createCompanion({
    root: ROOT,
    dataDir,
    brainDirs: [brain],
    port: 0,
    token: 'test-token-value',
    reveal: false,
  });
  const base = `http://127.0.0.1:${companion.port}`;
  try {
    await fn({ companion, base, dataDir, brain });
  } finally {
    await companion.close();
    await fs.rm(dataDir, { recursive: true, force: true });
    await fs.rm(brain, { recursive: true, force: true });
  }
}

test('loopback host and origin checks reject remote callers', () => {
  assert.equal(hostAllowed('127.0.0.1:19839', 19839), true);
  assert.equal(hostAllowed('localhost:19839', 19839), true);
  assert.equal(hostAllowed('[::1]:19839', 19839), true);
  assert.equal(hostAllowed('evil.example:19839', 19839), false);
  assert.equal(hostAllowed('127.0.0.1:19839.evil:19839', 19839), false);
  assert.equal(hostAllowed('127.0.0.1:9', 19839), false);
  assert.deepEqual(parseHostHeader('127.0.0.1:19839'), { hostname: '127.0.0.1', port: 19839 });

  assert.equal(classifyOrigin(undefined), 'absent');
  assert.equal(classifyOrigin('null'), 'opaque');
  assert.equal(classifyOrigin('http://127.0.0.1:19839'), 'loopback');
  assert.equal(classifyOrigin('https://evil.example'), 'remote');
  assert.equal(classifyOrigin('vscode-file://vscode-app'), 'app');

  const token = 'abc';
  assert.equal(authorize(fakeReq({ host: '127.0.0.1:19839' }), { port: 19839, token }).ok, true);
  assert.equal(authorize(fakeReq({ host: 'evil.example:19839' }), { port: 19839, token }).code, 'host');
  assert.equal(authorize(fakeReq({ host: '127.0.0.1:19839', origin: 'https://evil.example' }), { port: 19839, token }).code, 'origin');
  assert.equal(authorize(fakeReq({ host: '127.0.0.1:19839', remote: '8.8.8.8' }), { port: 19839, token }).code, 'remote_address');
  assert.equal(authorize(fakeReq({
    host: '127.0.0.1:19839',
    headers: { 'x-forwarded-for': '1.1.1.1' },
  }), { port: 19839, token }).code, 'forwarded');

  const opaquePost = authorize(fakeReq({
    method: 'POST',
    host: '127.0.0.1:19839',
    origin: 'null',
  }), { port: 19839, token });
  assert.equal(opaquePost.ok, false);
  assert.equal(opaquePost.status, 401);

  const opaquePostToken = authorize(fakeReq({
    method: 'POST',
    host: '127.0.0.1:19839',
    origin: 'null',
    headers: { 'x-miya-token': token },
  }), { port: 19839, token });
  assert.equal(opaquePostToken.ok, true);

  const loopbackPost = authorize(fakeReq({
    method: 'POST',
    host: '127.0.0.1:19839',
    origin: 'http://127.0.0.1:19839',
  }), { port: 19839, token });
  assert.equal(loopbackPost.ok, true);

  assert.equal(isLoopbackDebuggerUrl('ws://127.0.0.1:9222/devtools/browser/abc'), true);
  assert.equal(isLoopbackDebuggerUrl('ws://example.com:9222/devtools/browser/abc'), false);
  assert.equal(createSessionToken().length > 20, true);
});

test('companion HTTP surface enforces loopback policy and serves catalog APIs', async () => {
  await withCompanion(async ({ companion, base }) => {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.loopback, true);
    assert.equal(healthBody.version, '2.0.0');

    const badHost = await requestWithHost(companion.port, '/api/catalog', 'evil.example');
    assert.equal(badHost.status, 403);

    const badOrigin = await fetch(`${base}/api/catalog`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(badOrigin.status, 403);

    const catalog = await fetch(`${base}/api/catalog`).then((res) => res.json());
    assert.equal(catalog.defaultTheme, 'starlight-gaze');
    assert.equal(catalog.active.id, 'starlight-gaze');
    assert.equal(catalog.themes[0].id, 'starlight-gaze');
    assert.equal(catalog.themes[0].title.en, 'Starlight Gaze · Miya');
    assert.equal(catalog.themes[0].title['zh-CN'], '星海回眸 · 星弥');
    assert.equal(catalog.themes[0].dynamicUrl, '/media/builtin/starlight-gaze/dynamic');
    assert.equal(catalog.themes[0].staticUrl, '/media/builtin/starlight-gaze/static');
    assert.equal(catalog.themes[0].previewUrl, '/media/builtin/starlight-gaze/preview');
    assert.equal(catalog.themes.some((theme) => theme.id === 'starlight-miya'), true);
    assert.deepEqual(
      catalog.themes.map((theme) => theme.id),
      ['starlight-gaze', 'starlight-miya', 'moonlit-lake', 'meteor-hill', 'crystal-observatory', 'snow-aurora'],
    );
    assert.equal(catalog.themes.find((theme) => theme.id === 'moonlit-lake').title['zh-CN'], '月湖倒影 · 星弥');
    assert.equal(catalog.themes.find((theme) => theme.id === 'meteor-hill').title.en, 'Meteor Hill · Miya');
    assert.equal(catalog.themes.find((theme) => theme.id === 'crystal-observatory').hasDynamic, true);
    assert.equal(catalog.themes.find((theme) => theme.id === 'snow-aurora').staticUrl, '/media/builtin/snow-aurora/static');
    assert.equal(catalog.active.mode, 'dynamic');

    const settings = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ blur: 22, material: 'crystal', locale: 'en' }),
    }).then((res) => res.json());
    assert.equal(settings.blur, 22);
    assert.equal(settings.material, 'crystal');
    assert.equal(settings.locale, 'en');

    const selected = await fetch(`${base}/api/wallpaper/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ id: 'starlight-miya', mode: 'static' }),
    }).then((res) => res.json());
    assert.equal(selected.settings.mode, 'static');

    const usage = await fetch(`${base}/api/context-usage`).then((res) => res.json());
    assert.equal(usage.available, true);
    assert.equal(usage.conversationId, 'cid-demo');
    assert.equal(usage.inputTokens, 20444);
    assert.equal(usage.cacheReadTokens, 0);
    assert.equal(usage.totalInputTokens, 20444);
    assert.equal(usage.compacted, true);
    assert.equal(usage.turns, 2);

    const denied = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'null' },
      body: JSON.stringify({ blur: 10 }),
    });
    assert.equal(denied.status, 401);

    const allowed = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'X-Miya-Token': companion.token,
      },
      body: JSON.stringify({ blur: 12 }),
    });
    assert.equal(allowed.status, 200);

    const imported = await fetch(`${base}/api/wallpaper/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ filename: 'tiny.png', dataBase64: PNG_1X1.toString('base64') }),
    });
    assert.equal(imported.status, 201);
    const importedBody = await imported.json();
    assert.equal(importedBody.theme.hasStatic, true);
    assert.equal(importedBody.settings.themeId, importedBody.theme.id);

    const dynamicBytes = await fs.readFile(path.join(ROOT, 'themes', 'starlight-miya', 'starlight_miya_16x9.mp4'));
    const importedDynamic = await fetch(`${base}/api/wallpaper/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ filename: 'custom-loop.mp4', dataBase64: dynamicBytes.toString('base64') }),
    });
    assert.equal(importedDynamic.status, 201);
    const importedDynamicBody = await importedDynamic.json();
    assert.equal(importedDynamicBody.theme.hasDynamic, true);
    assert.equal(importedDynamicBody.settings.mode, 'dynamic');

    const missingReveal = await fetch(`${base}/api/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ path: path.join(ROOT, 'does-not-exist-miya.txt') }),
    });
    assert.equal(missingReveal.status, 404);

    const reveal = await fetch(`${base}/api/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ path: path.join(ROOT, 'README.md') }),
    });
    assert.equal(reveal.status, 200);
    assert.equal((await reveal.json()).revealed, false);

    const reset = await fetch(`${base}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ type: 'pet-reset' }),
    });
    assert.equal(reset.status, 200);

    const once = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ splash: 'once', splashSeen: false }),
    }).then((res) => res.json());
    assert.equal(once.splash, 'once');
    assert.equal(once.splashSeen, false);

    const download = await fetch(`${base}/api/wallpaper/download?id=starlight-gaze&variant=static`);
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition') || '', /attachment/);
    const bytes = Buffer.from(await download.arrayBuffer());
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);

    const range = await fetch(`${base}/media/builtin/starlight-gaze/dynamic`, {
      headers: { Range: 'bytes=0-15' },
    });
    assert.equal(range.status, 206);
    assert.equal((await range.arrayBuffer()).byteLength, 16);

    const previous = await fetch(`${base}/media/builtin/starlight-miya/static`);
    assert.equal(previous.status, 200);

    const gown = await fetch(`${base}/api/wallpaper/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ id: 'moonlit-lake', mode: 'dynamic' }),
    }).then((res) => res.json());
    assert.equal(gown.settings.themeId, 'moonlit-lake');
    const gownVideo = await fetch(`${base}/media/builtin/moonlit-lake/dynamic`, {
      headers: { Range: 'bytes=0-15' },
    });
    assert.equal(gownVideo.status, 206);
    for (const id of ['moonlit-lake', 'meteor-hill', 'crystal-observatory', 'snow-aurora']) {
      const head = await fetch(`${base}/media/builtin/${id}/dynamic`, { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get('content-type'), 'video/mp4');
      assert.equal(Number(head.headers.get('content-length')) > 7_000_000, true);
    }
    const gownStill = await fetch(`${base}/media/builtin/snow-aurora/static`);
    assert.equal(gownStill.status, 200);
    const gownPreview = await fetch(`${base}/media/builtin/crystal-observatory/preview`);
    assert.equal(gownPreview.status, 200);

    const demo = await fetch(`${base}/demo`);
    assert.equal(demo.status, 200);
    assert.match(await demo.text(), /星弥主题/);

    const pet = await fetch(`${base}/pet`);
    assert.equal(pet.status, 200);

    const traversal = await fetch(`${base}/themes/../package.json`);
    assert.equal(traversal.status, 404);

    const manifest = await fetch(`${base}/miya-loop/sheets/manifest.json`).then((res) => res.json());
    assert.equal(manifest.sprites.length, 12);
    const idlePose = await fetch(`${base}/miya-loop/sheets/poses/idle.png`);
    assert.equal(idlePose.status, 200);
    const romance = await fetch(`${base}/videos/miya_romance_long.mp4`);
    assert.equal(romance.status, 200);
  });
});

test('transcript parser reads planner and checkpoint token counters', async () => {
  const text = await fs.readFile(path.join(here, 'fixtures', 'transcript.jsonl'), 'utf8');
  const summary = parseTranscriptText(text, { conversationId: 'cid-demo' });
  assert.equal(summary.available, true);
  assert.equal(summary.inputTokens, 20444);
  assert.equal(summary.cacheReadTokens, 0);
  assert.equal(summary.outputTokens, 300);
  assert.equal(summary.cacheHitRate, 0);
  assert.equal(summary.compacted, true);
  assert.equal(summary.model, 'gemini-4-neon-high');
  assert.equal(summary.session.inputTokens, 8241 + 1200 + 20444);
  assert.equal(summary.session.cacheReadTokens, 49558);

  const warm = parseTranscriptText([
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-high',
      input_tokens: 8241,
      cache_read_tokens: 49558,
      output_tokens: 10,
    }),
  ].join('\n'));
  assert.equal(warm.totalInputTokens, 57799);
  assert.equal(Number(warm.cacheHitRate.toFixed(4)), Number((49558 / 57799).toFixed(4)));
  assert.equal(warm.compacted, false);

  const empty = parseTranscriptText('{"type":"USER_INPUT"}\nnope\n');
  assert.equal(empty.available, false);
  assert.equal(empty.totalInputTokens, 0);

  const brain = await fs.mkdtemp(path.join(os.tmpdir(), 'miya-brain-'));
  const logDir = path.join(brain, 'live', '.system_generated', 'logs');
  await fs.mkdir(logDir, { recursive: true });
  await fs.writeFile(path.join(logDir, 'transcript.jsonl'), text);
  const live = await readContextUsage([brain]);
  assert.equal(live.conversationId, 'live');
  assert.equal(live.inputTokens, 20444);
  await fs.rm(brain, { recursive: true, force: true });
});

test('i18n covers five locales and stable fallbacks', () => {
  assert.deepEqual(LOCALES, ['zh-CN', 'zh-TW', 'en', 'ja', 'ko']);
  for (const locale of LOCALES) {
    assert.deepEqual(missingKeys(locale), []);
    for (const key of KEYS) {
      assert.equal(typeof t(locale, key), 'string');
      assert.notEqual(t(locale, key), '');
    }
  }
  assert.equal(normalizeLocale('zh-TW'), 'zh-TW');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('ja-JP'), 'ja');
  assert.equal(t('zh-CN', 'effort.xhigh'), '超');
  assert.equal(t('en', 'effort.low'), 'Low');
  assert.equal(t('zh-CN', 'missing.key'), 'missing.key');
});

function readPngInfo(buffer) {
  assert.equal(buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    colorType: buffer[25],
  };
}

test('sprite manifest and gown poses stay intact', async () => {
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'miya-loop', 'sheets', 'manifest.json'), 'utf8'));
  assert.equal(manifest.frameWidth, 1024);
  assert.equal(manifest.frameHeight, 1024);
  const names = manifest.sprites.map((sprite) => sprite.name);
  assert.deepEqual(names, ['idle', 'wave', 'cheer', 'coding', 'curious', 'sleepy', 'star_hop', 'perch', 'blink', 'drag', 'done', 'error']);
  for (const sprite of manifest.sprites) {
    const png = await fs.readFile(path.join(ROOT, 'miya-loop', 'sheets', sprite.file));
    assert.deepEqual(readPngInfo(png), { width: 1024, height: 1024, colorType: 6 });
  }
  await assert.rejects(fs.access(path.join(ROOT, 'miya-loop', 'sheets', 'miya_chibi_sheet_rgba.webp')));
  await assert.rejects(fs.access(path.join(ROOT, 'miya-loop', 'sheets', 'miya_chibi_sheet_rgba.png')));
  await fs.access(path.join(ROOT, 'themes', 'starlight-miya', 'starlight_miya_masterpiece_16x9.mp4'));
  await fs.access(path.join(ROOT, 'themes', 'starlight-miya', 'starlight_miya_masterpiece_16x9.jpg'));
  await fs.access(path.join(ROOT, 'themes', 'gallery', 'preview_masterpiece.jpg'));
  await fs.access(path.join(ROOT, 'themes', 'starlight-miya', 'starlight_miya_16x9.mp4'));
  await fs.access(path.join(ROOT, 'themes', 'starlight-miya', 'starlight_miya_16x9.jpg'));
  await fs.access(path.join(ROOT, 'themes', 'gallery', 'preview_starlight.jpg'));
  for (const file of [
    ['themes', 'moonlit-lake', 'moonlit_lake_16x9.mp4'],
    ['themes', 'moonlit-lake', 'moonlit_lake_16x9.jpg'],
    ['themes', 'gallery', 'preview_moonlit_lake.jpg'],
    ['themes', 'meteor-hill', 'meteor_hill_16x9.mp4'],
    ['themes', 'meteor-hill', 'meteor_hill_16x9.jpg'],
    ['themes', 'gallery', 'preview_meteor_hill.jpg'],
    ['themes', 'crystal-observatory', 'crystal_observatory_16x9.mp4'],
    ['themes', 'crystal-observatory', 'crystal_observatory_16x9.jpg'],
    ['themes', 'gallery', 'preview_crystal_observatory.jpg'],
    ['themes', 'snow-aurora', 'snow_aurora_16x9.mp4'],
    ['themes', 'snow-aurora', 'snow_aurora_16x9.jpg'],
    ['themes', 'gallery', 'preview_snow_aurora.jpg'],
  ]) {
    await fs.access(path.join(ROOT, ...file));
  }
  for (const file of [
    ['themes', 'moonlit-lake', 'moonlit_lake_16x9.mp4'],
    ['themes', 'meteor-hill', 'meteor_hill_16x9.mp4'],
    ['themes', 'crystal-observatory', 'crystal_observatory_16x9.mp4'],
    ['themes', 'snow-aurora', 'snow_aurora_16x9.mp4'],
  ]) {
    const video = await fs.readFile(path.join(ROOT, ...file));
    assert.deepEqual(mp4VideoSize(video), { width: 1280, height: 720 });
  }

  const catalogFile = JSON.parse(await fs.readFile(path.join(ROOT, 'themes', 'gallery', 'catalog.json'), 'utf8'));
  assert.equal(catalogFile.defaultTheme, 'starlight-gaze');
  assert.deepEqual(catalogFile.themes.map((theme) => theme.id), [
    'starlight-gaze',
    'starlight-miya',
    'moonlit-lake',
    'meteor-hill',
    'crystal-observatory',
    'snow-aurora',
  ]);
  assert.equal(catalogFile.themes.some((theme) => JSON.stringify(theme).includes('romance')), false);

  const romance = await fs.readFile(path.join(ROOT, 'videos', 'miya_romance_long.mp4'));
  assert.equal(romance.subarray(4, 8).toString('ascii'), 'ftyp');
  assert.equal(romance.length > 1_000_000, true);
  assert.equal(romance.includes(Buffer.from('avc1')), true);

  assert.equal(sniffMedia(PNG_1X1).ext, '.png');
  assert.equal(sniffMedia(Buffer.from('not-a-file!!!!')), null);
  assert.equal(sniffMedia(Buffer.alloc(4)), null);
});

test('fiber effort bridge, launch flags, and pet compile command', () => {
  const setterCalls = [];
  const fiber = {
    memoizedProps: {
      effortIndex: 2,
      selectedModel: { label: 'Star Sea' },
      setSelectedModel(model, effort) {
        setterCalls.push([model, effort]);
      },
    },
    return: null,
  };
  const scan = scanFiber(fiber);
  assert.equal(scan.effortIndex, 2);
  assert.equal(effortFromIndex(scan.effortIndex), 'high');
  const applied = applyEffort(scan, 'xhigh');
  assert.equal(applied.ok, true);
  assert.equal(applied.via, 'setSelectedModel');
  assert.equal(setterCalls.length, 1);

  assert.deepEqual(buildLaunchArgs(), [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
  ]);
  assert.deepEqual(parseDevToolsActivePort('53122\n/devtools/browser/abc\n'), {
    port: 53122,
    browserPath: '/devtools/browser/abc',
  });
  assert.equal(parseDevToolsActivePort('nope'), null);

  const args = cscArguments({
    source: 'C:\\theme\\miya-loop\\floating-pet-win.cs',
    output: 'C:\\theme\\MiyaPetHost.exe',
    webviewDir: 'C:\\theme\\miya-loop\\webview2',
    platform: 'x64',
  });
  assert.equal(args.includes('/target:winexe'), true);
  assert.equal(args.includes('/platform:x64'), true);
  assert.equal(args.some((arg) => arg.endsWith('floating-pet-win.cs')), true);
  assert.equal(args.some((arg) => arg.includes('Microsoft.Web.WebView2.WinForms.dll')), true);

  const windows = candidateExecutables({ LOCALAPPDATA: 'C:\\Users\\Miya\\AppData\\Local' }, 'win32');
  assert.equal(windows.some((item) => item.toLowerCase().includes('antigravity.exe')), true);

  assert.equal(SPLASH_DURATION.full, 4500);
  assert.equal(SPLASH_DURATION.fast, 2400);
  assert.equal(SPLASH_DURATION.off, 0);

  assert.deepEqual(clampPetPosition(-40, 900, 168, { innerWidth: 390, innerHeight: 844 }), { x: 8, y: 668 });
  assert.deepEqual(clampPetPosition(40, 80, 168, { innerWidth: 1440, innerHeight: 900 }), { x: 40, y: 80 });
  assert.deepEqual(homePetPosition(168, { innerWidth: 1440, innerHeight: 900 }), { x: 28, y: 268 });

  const composer = { left: 80, right: 1200, top: 760, bottom: 860 };
  const snapped = snapPetToComposer(900, 620, 168, composer, { innerWidth: 1440, innerHeight: 900 });
  assert.equal(snapped.perched, true);
  assert.equal(snapped.y, 760 - 168 * 0.78);
  const free = snapPetToComposer(40, 80, 168, composer, { innerWidth: 1440, innerHeight: 900 });
  assert.equal(free.perched, false);

  const bubble = formatPetUsageBubble('zh-CN', {
    available: true,
    totalInputTokens: 1200,
    cacheHitRate: 0.5,
    model: 'starlight-demo',
  }, '我在这儿');
  assert.match(bubble, /我在这儿/);
  assert.match(bubble, /1,?200/);
  assert.match(bubble, /50%/);

  assert.equal(extractFilePath('see C:\\Users\\Miya\\notes.txt please'), 'C:\\Users\\Miya\\notes.txt');
  assert.equal(extractFilePath('open "/home/ubuntu/readme.md"'), '/home/ubuntu/readme.md');
  assert.equal(revealTarget(path.join(ROOT, 'README.md')), path.join(ROOT, 'README.md'));
  assert.equal(revealTarget('relative.txt'), null);
  assert.deepEqual(revealCommand('C:\\Users\\Miya\\notes.txt', 'win32'), {
    command: 'explorer.exe',
    args: ['/select,', 'C:\\Users\\Miya\\notes.txt'],
  });
});

test('theme leftovers can be removed without touching unrelated files', async () => {
  const store = await fs.mkdtemp(path.join(os.tmpdir(), 'miya-store-'));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'miya-root-'));
  await fs.mkdir(path.join(store, 'pet-host'), { recursive: true });
  await fs.writeFile(path.join(store, 'pet-host', 'MiyaPetHost.exe'), 'pet');
  await fs.writeFile(path.join(store, 'settings.json'), '{}\n');
  await fs.mkdir(path.join(store, 'wallpapers'), { recursive: true });
  await fs.writeFile(path.join(store, 'wallpapers', 'keep.txt'), 'keep');
  await fs.mkdir(path.join(root, '.miya-runtime'), { recursive: true });
  await fs.writeFile(path.join(root, '.miya-runtime', 'session.json'), '{}\n');
  const unrelated = path.join(store, 'unrelated.txt');
  await fs.writeFile(unrelated, 'stay');

  await removeThemeLeftovers({
    root,
    env: { MIYA_DATA_DIR: store },
    platform: 'linux',
  });

  await assert.rejects(() => fs.access(path.join(store, 'pet-host')));
  await assert.rejects(() => fs.access(path.join(root, '.miya-runtime')));
  assert.equal(await fs.readFile(path.join(store, 'wallpapers', 'keep.txt'), 'utf8'), 'keep');
  assert.equal(await fs.readFile(path.join(store, 'settings.json'), 'utf8'), '{}\n');
  assert.equal(await fs.readFile(unrelated, 'utf8'), 'stay');
  await fs.rm(store, { recursive: true, force: true });
  await fs.rm(root, { recursive: true, force: true });
});
