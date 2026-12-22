export function getPathSep() {
  return window.glaunch?.pathSep || (getPlatform() === 'win32' ? '\\' : '/');
}

export function getPlatform() {
  return window.glaunch?.platform || 'win32';
}

export function joinPath(...parts) {
  const sep = getPathSep();
  return parts
    .filter((p) => typeof p === 'string' && p.length > 0)
    .map((p, idx) => {
      let s = p;
      if (idx > 0) s = s.replace(/^[/\\]+/, '');
      if (idx < parts.length - 1) s = s.replace(/[/\\]+$/, '');
      return s;
    })
    .filter(Boolean)
    .join(sep);
}
