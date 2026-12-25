/** Une los literales de un texto de C (`"…" "…"`), con sus saltos de línea. */
export const joinLiterals = (literals: string): string =>
  [...literals.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1] ?? '').join('').replace(/\\n/g, '\n').replace(/\\"/g, '"');

/** Los textos de un fichero de C (`const u8 gText_X[] = _("…");`, también los `static`), por su nombre. */
export const cTexts = (code: string): ReadonlyMap<string, string> =>
  new Map([...code.matchAll(/\bu8\s+(?:ALIGNED\(\d+\)\s+)?(\w+)\s*\[[^\]]*\]\s*=\s*_\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)\s*;/g)].map((m) => [m[1] ?? '', joinLiterals(m[2] ?? '')]));

/** Los textos de un fichero de guiones (`gText_X::` y sus líneas `.string "…"`), por su nombre y sin el `$` del final. */
export const incTexts = (code: string): ReadonlyMap<string, string> =>
  new Map([...code.matchAll(/^(\w+)::?[^\S\n]*(?:@[^\n]*)?\n((?:[^\S\n]*\.string\s+"(?:[^"\\\n]|\\.)*"[^\n]*\n?)+)/gm)].map((m) => [m[1] ?? '', joinLiterals(m[2] ?? '').replace(/\$$/, '')]));
