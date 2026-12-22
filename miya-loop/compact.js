export const COMPOSER_SELECTORS = [
  '[data-testid="agent-input-box"]',
  '[role="combobox"][contenteditable="true"]',
  '[contenteditable="true"][aria-label*="Message" i]',
  'textarea[aria-label*="Message" i]',
  '.no-focus-agent-input',
  'textarea',
];

export function findComposer(root = globalThis.document) {
  if (!root?.querySelector) return null;
  for (const selector of COMPOSER_SELECTORS) {
    const node = root.querySelector(selector);
    if (node) return node;
  }
  return null;
}

function setNativeValue(element, value) {
  const proto = element instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : element instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : null;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (descriptor?.set) descriptor.set.call(element, value);
  else element.value = value;
}

export function writeComposer(element, text) {
  if (!element) return false;
  element.focus?.();
  if (element.isContentEditable) {
    const selection = globalThis.getSelection?.();
    const range = globalThis.document.createRange();
    range.selectNodeContents(element);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const inserted = globalThis.document.execCommand?.('insertText', false, text);
    if (!inserted) element.textContent = text;
    element.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    return true;
  }
  if ('value' in element) {
    setNativeValue(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}

export function clickSend(root = globalThis.document) {
  const selectors = [
    '[data-testid="send-button"]',
    'button[aria-label*="Send" i]',
    'button[type="submit"]',
  ];
  for (const selector of selectors) {
    const button = root.querySelector(selector);
    if (button && !button.disabled) {
      button.click();
      return true;
    }
  }
  return false;
}

export function sendCompact(root = globalThis.document) {
  const composer = findComposer(root);
  if (!composer) return { ok: false, reason: 'composer_missing' };
  const wrote = writeComposer(composer, '/compact');
  if (!wrote) return { ok: false, reason: 'write_failed' };
  const sent = clickSend(root);
  composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
  return { ok: true, sent };
}
