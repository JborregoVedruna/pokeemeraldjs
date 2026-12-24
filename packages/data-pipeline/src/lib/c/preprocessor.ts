/**
 * Mini preprocesador de C: lo justo para leer pokeemerald-expansion.
 * Resuelve #if/#ifdef/#elif/#else/#endif con las macros de include/config
 * y evalúa expresiones constantes (GEN_*, TRUE/FALSE, ternarios...).
 * No expande macros con parámetros: eso lo hace cada extractor.
 */
export type Defines = Map<string, string>;

/** El código sin comentarios. */
export const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:"])\/\/[^\n]*/g, '$1');

/** Junta las líneas que acaban en `\`. */
const joinContinuations = (text: string): string => text.replace(/\\\r?\n/g, ' ');

/** Lee todas las #define objeto (sin parámetros) de los textos dados. */
export const collectDefines = (texts: readonly string[], into: Defines = new Map()): Defines => {
  for (const raw of texts) {
    const text = joinContinuations(stripComments(raw));
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*#\s*define\s+([A-Za-z_]\w*)(?!\()\s*(.*)$/.exec(line);
      if (m?.[1]) into.set(m[1], (m[2] ?? '').trim());
    }
  }
  return into;
};

/** Las constantes que siempre están. */
export const baseDefines = (): Defines =>
  new Map([
    ['TRUE', '1'],
    ['FALSE', '0'],
    ['NULL', '0'],
  ]);

// ---------- Evaluador de expresiones ----------
type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

/** Las palabras de una expresión. */
const tokenize = (expr: string): Token[] => {
  const out: Token[] = [];
  const re = /\s*(0[xX][0-9a-fA-F]+|\d+\.\d*|\d*\.\d+|\d+|[A-Za-z_]\w*|&&|\|\||==|!=|<=|>=|<<|>>|[-+*/%()!~<>?:&|^,])/y;
  let m: RegExpExecArray | null;
  let pos = 0;
  while (pos < expr.length) {
    re.lastIndex = pos;
    m = re.exec(expr);
    if (!m) {
      if (/^\s*$/.test(expr.slice(pos))) break;
      throw new SyntaxError(`Token inesperado en "${expr}" (pos ${pos})`);
    }
    pos = re.lastIndex;
    const s = m[1] ?? '';
    if (/^[0-9.]/.test(s)) out.push({ t: 'num', v: s.startsWith('0x') || s.startsWith('0X') ? parseInt(s, 16) : parseFloat(s.replace(/[uUlL]+$/, '')) });
    else if (/^[A-Za-z_]/.test(s)) out.push({ t: 'id', v: s });
    else out.push({ t: 'op', v: s });
  }
  return out;
};

const BINARY: Record<string, [number, (a: number, b: number) => number]> = {
  '||': [1, (a, b) => (a || b ? 1 : 0)],
  '&&': [2, (a, b) => (a && b ? 1 : 0)],
  '|': [3, (a, b) => a | b],
  '^': [4, (a, b) => a ^ b],
  '&': [5, (a, b) => a & b],
  '==': [6, (a, b) => (a === b ? 1 : 0)],
  '!=': [6, (a, b) => (a !== b ? 1 : 0)],
  '<': [7, (a, b) => (a < b ? 1 : 0)],
  '<=': [7, (a, b) => (a <= b ? 1 : 0)],
  '>': [7, (a, b) => (a > b ? 1 : 0)],
  '>=': [7, (a, b) => (a >= b ? 1 : 0)],
  '<<': [8, (a, b) => a << b],
  '>>': [8, (a, b) => a >> b],
  '+': [9, (a, b) => a + b],
  '-': [9, (a, b) => a - b],
  '*': [10, (a, b) => a * b],
  '/': [10, (a, b) => a / b],
  '%': [10, (a, b) => a % b],
};

/** Evalúa una expresión constante. Los identificadores sin definir valen 0 (como en #if). */
export const evalExpr = (expr: string, defines: Defines, depth = 0): number => {
  if (depth > 64) throw new RangeError(`Recursión de macros demasiado profunda: ${expr}`);
  const tokens = tokenize(expr);
  let i = 0;
  const peek = (): Token | undefined => tokens[i];
  const expectOp = (v: string): void => {
    const tk = tokens[i++];
    if (tk?.t !== 'op' || tk.v !== v) throw new SyntaxError(`Se esperaba "${v}" en "${expr}"`);
  };

  const primary = (): number => {
    const tk = tokens[i++];
    if (!tk) throw new SyntaxError(`Expresión incompleta: "${expr}"`);
    if (tk.t === 'num') return tk.v;
    if (tk.t === 'op') {
      if (tk.v === '(') {
        const v = ternary();
        expectOp(')');
        return v;
      }
      if (tk.v === '!') return primary() ? 0 : 1;
      if (tk.v === '-') return -primary();
      if (tk.v === '+') return primary();
      if (tk.v === '~') return ~primary();
      throw new SyntaxError(`Operador inesperado "${tk.v}" en "${expr}"`);
    }
    if (tk.v === 'defined') {
      const paren = peek()?.t === 'op' && peek()?.v === '(';
      if (paren) i++;
      const name = tokens[i++];
      if (paren) expectOp(')');
      return name?.t === 'id' && defines.has(name.v) ? 1 : 0;
    }
    // Llamadas a funciones simples soportadas
    if ((tk.v === 'min' || tk.v === 'max') && peek()?.v === '(') {
      i++;
      const a = ternary();
      expectOp(',');
      const b = ternary();
      expectOp(')');
      return tk.v === 'min' ? Math.min(a, b) : Math.max(a, b);
    }
    const value = defines.get(tk.v);
    if (value === undefined || value === '') return 0;
    return evalExpr(value, defines, depth + 1);
  };

  const binary = (minPrec: number): number => {
    let left = primary();
    for (;;) {
      const tk = peek();
      const op = tk?.t === 'op' ? BINARY[tk.v] : undefined;
      if (!op || op[0] < minPrec) return left;
      i++;
      const right = binary(op[0] + 1);
      left = op[1](left, right);
    }
  };

  const ternary = (): number => {
    const cond = binary(1);
    if (peek()?.t === 'op' && peek()?.v === '?') {
      i++;
      const a = ternary();
      expectOp(':');
      const b = ternary();
      return cond ? a : b;
    }
    return cond;
  };

  const result = ternary();
  if (i < tokens.length) throw new SyntaxError(`Sobran tokens en "${expr}"`);
  return result;
};

/**
 * Elimina las ramas inactivas de #if/#ifdef/#ifndef/#elif/#else/#endif.
 * Las #define/#undef de las ramas activas se añaden a `defines`.
 */
export const resolveConditionals = (raw: string, defines: Defines): string => {
  const lines = joinContinuations(stripComments(raw)).split(/\r?\n/);
  const out: string[] = [];
  // Cada nivel: [activo, alguna rama ya tomada, padre activo]
  const stack: { active: boolean; taken: boolean; parent: boolean }[] = [];
  const isActive = (): boolean => stack.every((s) => s.active);

  for (const line of lines) {
    const d = /^\s*#\s*(\w+)\s*(.*)$/.exec(line);
    if (!d) {
      if (isActive()) out.push(line);
      continue;
    }
    const directive = d[1] ?? '';
    const arg = (d[2] ?? '').trim();
    switch (directive) {
      case 'if':
      case 'ifdef':
      case 'ifndef': {
        const parent = isActive();
        let cond = false;
        if (parent) {
          cond = directive === 'if' ? evalExpr(arg, defines) !== 0 : directive === 'ifdef' ? defines.has(arg) : !defines.has(arg);
        }
        stack.push({ active: parent && cond, taken: cond, parent });
        break;
      }
      case 'elif': {
        const top = stack[stack.length - 1];
        if (!top) throw new SyntaxError('#elif sin #if');
        if (top.taken || !top.parent) top.active = false;
        else {
          const cond = evalExpr(arg, defines) !== 0;
          top.active = cond;
          top.taken = cond;
        }
        break;
      }
      case 'else': {
        const top = stack[stack.length - 1];
        if (!top) throw new SyntaxError('#else sin #if');
        top.active = top.parent && !top.taken;
        top.taken = true;
        break;
      }
      case 'endif':
        stack.pop();
        break;
      case 'define': {
        if (!isActive()) break;
        const m = /^([A-Za-z_]\w*)(\([^)]*\))?\s*(.*)$/.exec(arg);
        if (m?.[1] && !m[2]) defines.set(m[1], (m[3] ?? '').trim());
        out.push(line);
        break;
      }
      case 'undef':
        if (isActive()) defines.delete(arg);
        break;
      default:
        if (isActive()) out.push(line);
    }
  }
  return out.join('\n');
};
