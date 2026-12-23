export const PRODUCT = 'antigravity-miya-theme';
export const VERSION = '2.0.0';
export const DEFAULT_PORT = 19839;
export const TOKEN_HEADER = 'x-miya-token';

export const EFFORTS = Object.freeze([
  { id: 'low', index: 0 },
  { id: 'medium', index: 1 },
  { id: 'high', index: 2 },
  { id: 'xhigh', index: 3 },
]);

export const MATERIALS = Object.freeze(['frost', 'crystal', 'aurora']);
export const MODES = Object.freeze(['dynamic', 'static']);
export const SPLASH_MODES = Object.freeze(['full', 'fast', 'off', 'once']);
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'ja', 'ko']);

export const DEFAULT_SETTINGS = Object.freeze({
  themeId: 'starlight-gaze',
  mode: 'dynamic',
  autoRotate: false,
  rotateSeconds: 90,
  material: 'frost',
  blur: 18,
  brightness: 0.78,
  glassAlpha: 0.46,
  splash: 'full',
  splashSeen: false,
  locale: 'zh-CN',
  petEnabled: true,
  effort: 'medium',
  glassSurfaces: true,
});

export const IMPORT_LIMIT_BYTES = 80 * 1024 * 1024;
export const JSON_LIMIT_BYTES = 2 * 1024 * 1024;
