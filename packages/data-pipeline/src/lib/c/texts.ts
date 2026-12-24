/** Une los literales de un texto de C (`"…" "…"`), con sus saltos de línea. */
export const joinLiterals = (literals: string): string =>
  [...literals.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1] ?? '').join('').replace(/\\n/g, '\n').replace(/\\"/g, '"');

/** Los textos de un fichero de C (`const u8 gText_X[] = _("…");`, también los `static`), por su nombre. */
export const cTexts = (code: string): ReadonlyMap<string, string> =>
  new Map([...code.matchAll(/\bu8\s+(?:ALIGNED\(\d+\)\s+)?(\w+)\s*\[[^\]]*\]\s*=\s*_\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)\s*;/g)].map((m) => [m[1] ?? '', joinLiterals(m[2] ?? '')]));
