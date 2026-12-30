import type { ScriptArg } from './ScriptData';

/**
 * Los argumentos de una macro por su nombre. Se pueden escribir en su sitio o, como en el original, `nombre = valor`; los que falten, sin poner.
 */
export const macroArgs = <T extends string>(args: readonly ScriptArg[], names: readonly T[]): Partial<Record<T, ScriptArg>> => {
  const out: Partial<Record<T, ScriptArg>> = {};
  args.forEach((arg, i) => {
    // `species = SPECIES_ABRA`: el nombre manda, esté donde esté.
    const [, name, raw] = typeof arg === 'string' ? /^(\w+)\s*=\s*(.*)$/.exec(arg) ?? [] : [];
    const key = name !== undefined && (names as readonly string[]).includes(name) ? (name as T) : names[i];
    if (key === undefined) return;
    out[key] = name === undefined || raw === undefined ? arg : /^\d+$/.test(raw) ? Number(raw) : raw;
  });
  return out;
};
