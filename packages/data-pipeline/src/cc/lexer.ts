/** Token de C. `t`: i = identificador, n = número, s = cadena, c = carácter, p = puntuación. */
export interface Tok {
  readonly t: 'i' | 'n' | 's' | 'c' | 'p';
  readonly v: string;
  /** Primero de su línea (para las directivas) y si llevaba un espacio delante (para las macros). */
  readonly nl: boolean;
  readonly sp: boolean;
  /** Macros que ya no pueden volver a expandirse en este token. */
  readonly hide?: Hide | undefined;
  readonly at?: string;
}

/** Conjunto inmutable (lista enlazada) de nombres de macro. */
export interface Hide {
  readonly name: string;
  readonly next: Hide | undefined;
}

const RE = /([ \t\f\r\v]+|\\\r?\n)|(\n)|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|([A-Za-z_$][\w$]*)|(\.?\d(?:[eEpP][+-]|[\w.])*)|("(?:\\[\s\S]|[^"\\])*")|('(?:\\[\s\S]|[^'\\])*')|(\.\.\.|<<=|>>=|->|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|##|[^\s])/y;

/** Parte un fuente de C en tokens (sin comentarios). */
export const lex = (text: string, file: string): Tok[] => {
  const out: Tok[] = [];
  let nl = true;
  let sp = false;
  RE.lastIndex = 0;
  for (let m = RE.exec(text); m; m = RE.exec(text)) {
    if (m[1] !== undefined) sp = true;
    else if (m[2] !== undefined) nl = true;
    else if (m[3] !== undefined) sp = true;
    else {
      const t = m[4] !== undefined ? 'i' : m[5] !== undefined ? 'n' : m[6] !== undefined ? 's' : m[7] !== undefined ? 'c' : 'p';
      out.push({ t, v: m[0], nl, sp: sp || nl, at: file });
      nl = false;
      sp = false;
    }
  }
  return out;
};
