const PATH_PATTERN = /(?:[A-Za-z]:\\|\\\\)[^\s"'<>|*?]+|\/(?:Users|home|tmp|var|opt|mnt)\/[^\s"'<>|*?]+/g;

export function extractFilePath(text) {
  const source = String(text || '');
  const quoted = source.match(/["']((?:[A-Za-z]:\\|\\\\|\/)[^"']+)["']/);
  if (quoted?.[1]) return quoted[1].trim();
  const matches = source.match(PATH_PATTERN) || [];
  const candidate = matches.sort((a, b) => b.length - a.length)[0];
  return candidate ? candidate.replace(/[),.;]+$/, '') : null;
}

export function pathFromNode(node) {
  let current = node;
  for (let depth = 0; current && depth < 6; depth += 1) {
    const text = current.getAttribute?.('data-path')
      || current.getAttribute?.('title')
      || current.textContent
      || '';
    const found = extractFilePath(text);
    if (found) return found;
    current = current.parentElement;
  }
  return null;
}
