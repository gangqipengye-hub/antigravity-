export const EFFORTS = [
  { id: 'low', index: 0 },
  { id: 'medium', index: 1 },
  { id: 'high', index: 2 },
  { id: 'xhigh', index: 3 },
];

const SETTER_NAMES = [
  'setModelConfigByLabelForConversation',
  'setCurrentModelConfigByLabel',
  'unwrappedSetSelectedModel',
  'setSelectedModel',
];

export function effortFromIndex(index) {
  const clamped = Math.max(0, Math.min(EFFORTS.length - 1, Number(index) || 0));
  return EFFORTS[clamped].id;
}

export function indexFromEffort(effort) {
  return EFFORTS.find((item) => item.id === effort)?.index ?? 1;
}

export function fiberFromElement(element) {
  if (!element) return null;
  const key = Object.keys(element).find((name) => name.startsWith('__reactFiber$') || name.startsWith('__reactInternalInstance$'));
  return key ? element[key] : null;
}

function scanValue(value, found, depth) {
  if (!value || typeof value !== 'object' || depth > 4) return;
  if (found.seen.has(value)) return;
  found.seen.add(value);
  let entries = [];
  try {
    entries = Object.entries(value);
  } catch {
    return;
  }
  for (const [key, child] of entries) {
    if (key === 'effortIndex' && Number.isInteger(child)) found.effortIndex = child;
    if (key === 'selectedModel') found.model = child;
    if (typeof child === 'function' && SETTER_NAMES.includes(key)) {
      found.setters.push({ name: key, fn: child });
    }
    if (child && typeof child === 'object' && depth < 3 && key !== 'stateNode' && key !== '_owner') {
      scanValue(child, found, depth + 1);
    }
  }
}

export function scanFiber(start) {
  const found = { effortIndex: null, model: null, setters: [], seen: new Set() };
  const stack = [];
  let fiber = start;
  let hops = 0;
  while (fiber && hops < 80) {
    stack.push(fiber);
    fiber = fiber.return;
    hops += 1;
  }
  for (const node of stack) {
    scanValue(node.memoizedProps, found, 0);
    scanValue(node.pendingProps, found, 0);
    let state = node.memoizedState;
    let stateHops = 0;
    while (state && stateHops < 30) {
      scanValue(state.memoizedState, found, 0);
      if (state.queue) scanValue(state.queue, found, 1);
      state = state.next;
      stateHops += 1;
    }
    if (node.stateNode && typeof node.stateNode === 'object') scanValue(node.stateNode, found, 1);
  }
  found.setters.sort((a, b) => SETTER_NAMES.indexOf(a.name) - SETTER_NAMES.indexOf(b.name));
  delete found.seen;
  return found;
}

function modelLabel(model) {
  if (!model) return null;
  if (typeof model === 'string') return model;
  return model.label || model.name || model.id || model.model || null;
}

export function applyEffort(scan, effortId) {
  const index = indexFromEffort(effortId);
  const label = modelLabel(scan?.model);
  for (const setter of scan?.setters || []) {
    const attempts = [
      () => setter.fn(label, effortId),
      () => setter.fn(label, index),
      () => setter.fn(scan.model, effortId),
      () => setter.fn(scan.model, index),
      () => setter.fn(effortId),
      () => setter.fn(index),
    ];
    for (const attempt of attempts) {
      try {
        attempt();
        return { ok: true, via: setter.name, index };
      } catch {
        // Try the next call shape. Host bundles differ across Antigravity builds.
      }
    }
  }
  return { ok: false, via: null, index };
}

export function readEffortFromDom(root = globalThis.document) {
  const trigger = root?.querySelector?.('[data-testid="model-selector-trigger"]');
  if (!trigger) return { trigger: null, scan: null, effort: null };
  const fiber = fiberFromElement(trigger);
  const scan = fiber ? scanFiber(fiber) : { effortIndex: null, model: null, setters: [] };
  return {
    trigger,
    scan,
    effort: scan.effortIndex == null ? null : effortFromIndex(scan.effortIndex),
  };
}
