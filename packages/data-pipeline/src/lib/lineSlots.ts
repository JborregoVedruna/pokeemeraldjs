import type { LineSlotsRules } from '@pokejs/core';
import type { OriginalSource } from './OriginalSource';

/** Las constantes de un `enum` que empieza por esa, por orden. */
const members = (code: string, first: string): readonly string[] => {
  const body = new RegExp(String.raw`enum\s*\{\s*(${first}\b[^}]*)\}`).exec(code)?.[1];
  if (!body) throw new Error(`slot_machine.c: sin ${first}`);
  return body.split(',').map((m) => m.trim()).filter(Boolean);
};
/** Lo que hay entre las llaves de una tabla. */
const table = (code: string, name: string): string => {
  const body = new RegExp(String.raw`\b${name}(?:\[[^\]]*\])+\s*=\s*\{([\s\S]*?)\n\};`).exec(code)?.[1];
  if (body === undefined) throw new Error(`slot_machine.c: sin ${name}`);
  return body;
};
/** Las filas `{ … }` de una tabla, sin las de dentro. */
const rows = (body: string): readonly string[] => [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1] ?? '');
/** Los números de una fila. */
const numbers = (row: string): number[] => [...row.matchAll(/\b(?:0x[0-9a-f]+|\d+)\b/gi)].map((m) => Number(m[0]));

/** La tragaperras de Rojo Fuego (slot_machine.c de pokefirered): expansion solo trae la de Esmeralda. */
export const lineSlotsRules = (original: OriginalSource): LineSlotsRules => {
  const code = original.read('src/slot_machine.c').replace(/\/\/.*$/gm, '');
  // Los símbolos y los premios, numerados como en sus enumeraciones.
  const icons = members(code, 'ICON_7');
  const prizes = members(code, 'PAYOUT_NONE').filter((p) => p.startsWith('PAYOUT_'));
  const icon = (name: string): number => icons.indexOf(name);
  // TestReelIconAttribute: qué símbolos valen para cada premio.
  const test = /static bool32 TestReelIconAttribute\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(code)?.[1] ?? '';
  const symbols = new Map<string, readonly number[]>();
  for (const [, cases = '', result = ''] of test.matchAll(/((?:case PAYOUT_\w+:\s*)+)return ([^;]*);/g)) {
    // Varios premios pueden compartir la misma respuesta.
    for (const [name] of cases.matchAll(/PAYOUT_\w+/g)) symbols.set(name, [...result.matchAll(/ICON_\w+/g)].map((m) => icon(m[0])));
  }
  // Lo que paga cada uno, y dónde empieza lo que la máquina sigue buscando.
  const payouts = new Map([...table(code, 'sPayoutTable').matchAll(/\[(PAYOUT_\w+)\]\s*=\s*(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const id = (name: string): string => name.replace(/^[A-Z]+_/, '').toLowerCase();
  const rocket = prizes.indexOf('PAYOUT_ROCKET');
  return {
    symbols: icons.map(id),
    reels: rows(table(code, 'sReelIconAnimByReelAndPos')).map((row) => [...row.matchAll(/ICON_\w+/g)].map((m) => icon(m[0]))),
    lines: rows(table(code, 'sRowAttributes')).map((row) => {
      const [a = 0, b = 0, c = 0, minBet = 0] = numbers(row);
      return { cells: [a, b, c], minBet };
    }),
    prizes: prizes.map((name) => ({ id: id(name), payout: payouts.get(name) ?? 0, symbols: symbols.get(name) ?? [] })),
    // El último número de cada fila no es de la escala: solo lo usa una cuenta que no llega a cambiar nada (biasCooldown).
    odds: rows(table(code, 'sReelBiasChances')).map((row) => [...row.matchAll(/=\s*(0x[0-9a-f]+)/gi)].map((m) => Number(m[1])).slice(0, prizes.length - 1)),
    persistFrom: rocket,
    bigFrom: rocket,
    maxBet: 3,
  };
};
