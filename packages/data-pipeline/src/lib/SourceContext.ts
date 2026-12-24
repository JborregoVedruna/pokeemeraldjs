import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { baseDefines, collectDefines, evalExpr, resolveConditionals, stripComments, type Defines } from './c/preprocessor';
import { splitTernary, unwrapParens } from './c/structs';
import { readText } from './io';

/**
 * Acceso al repositorio original con la configuración (include/config/*.h)
 * ya cargada, para resolver #if y ternarios igual que lo haría el compilador.
 */
export class SourceContext {
  readonly defines: Defines;

  /** `version`: como qué juego se lee (GAME_VERSION, IS_FRLG). */
  constructor(readonly root: string, readonly version: 'emerald' | 'firered' = 'emerald') {
    const configDir = join(root, 'include/config');
    const configFiles = readdirSync(configDir)
      .filter((f) => f.endsWith('.h'))
      .map((f) => `include/config/${f}`);
    // general.h primero: define GEN_* que usan los demás.
    configFiles.sort((a, b) => (a.endsWith('general.h') ? -1 : b.endsWith('general.h') ? 1 : a.localeCompare(b)));
    this.defines = collectDefines(
      [...configFiles, 'include/constants/pokemon.h'].map((f) => readText(root, f)),
      new Map([...baseDefines(), ['IS_FRLG', version === 'firered' ? '1' : '0'], [version === 'firered' ? 'FIRERED' : 'EMERALD', '1']]),
    );
  }

  /**
   * El mismo repositorio con otros valores en algunos `#define`: lo que leería el compilador con esa configuración.
   * @param extra Los `#define` que cambian y su valor (`{ B_UPDATED_MOVE_DATA: 'GEN_3' }`).
   */
  with(extra: Readonly<Record<string, string>>): SourceContext {
    return Object.assign(Object.create(SourceContext.prototype) as SourceContext, this, { defines: new Map([...this.defines, ...Object.entries(extra)]) });
  }

  /** Lee un fichero de texto del decompilado. */
  read(relative: string): string {
    return readText(this.root, relative);
  }

  /** Lee un fichero con los #if ya resueltos. */
  /** `extra`: `#define` que se cambian para esta lectura (lo que diría con una función encendida). */
  readPreprocessed(relative: string, extra: Readonly<Record<string, string>> = {}): string {
    return this.readWithDefines(relative, extra).text;
  }

  /** Igual que readPreprocessed, pero devuelve también las #define locales del fichero. */
  readWithDefines(relative: string, extra: Readonly<Record<string, string>> = {}): { text: string; defines: Defines } {
    const defines = new Map([...this.defines, ...Object.entries(extra)]);
    return { text: resolveConditionals(this.read(relative), defines), defines };
  }

  /** El valor de una expresión con las constantes del original. */
  number(expr: string, defines: Defines = this.defines): number {
    return evalExpr(this.resolve(expr, defines), defines);
  }

  /**
   * Resuelve ternarios de configuración y macros objeto que sustituyen
   * a toda la expresión (p. ej. `.abilities = MEOWTH_ABILITIES`).
   */
  resolve(expr: string, defines: Defines = this.defines, depth = 0): string {
    const t = unwrapParens(expr);
    if (depth > 16) return t;
    const macro = /^[A-Za-z_]\w*$/.test(t) ? defines.get(t) : undefined;
    if (macro !== undefined && macro !== '' && !/^-?\d/.test(macro) && macro !== t) {
      return this.resolve(macro, defines, depth + 1);
    }
    const parts = splitTernary(t);
    if (!parts) return t;
    return this.resolve(evalExpr(parts[0], defines) ? parts[1] : parts[2], defines, depth + 1);
  }

  /** Miembros de un `enum { A, B = 5, C }` -> valor numérico. */
  enumValues(rawText: string, firstMember: string, extra: ReadonlyMap<string, string> = new Map()): Map<string, number> {
    const text = stripComments(rawText);
    const start = text.indexOf(firstMember);
    if (start < 0) throw new Error(`No se encontró ${firstMember}`);
    const end = text.indexOf('}', start);
    const values = new Map<string, number>();
    let next = 0;
    for (const raw of text.slice(start, end).split(',')) {
      const m = /^\s*([A-Za-z_]\w*)\s*(?:=\s*(.+))?$/.exec(raw.trim());
      if (!m?.[1]) continue;
      next = m[2] ? evalExpr(m[2], new Map([...extra, ...this.defines, ...[...values].map(([k, v]) => [k, String(v)] as [string, string])])) : next;
      values.set(m[1], next);
      next++;
    }
    return values;
  }
}
