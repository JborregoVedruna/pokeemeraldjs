/**
 * Cómo se llaman en el juego los guiones y los textos: cada uno por su banco y su número. En el original los de un mapa
 * van por posición (`_EV_scr_seq_T20_013 + 1`) y los comunes, por tramos de números (`sScriptBankMapping`).
 */
import type { HeartGoldSource } from './source';

/** Un banco de guiones comunes: desde qué número y con qué ficheros. */
export interface Bank {
  readonly from: number;
  readonly scripts: string;
  readonly messages: string;
}

/** Un número con tres cifras. */
const three = (n: number): string => String(n).padStart(3, '0');

/** El número de cuatro cifras de `NARC_scr_seq_scr_seq_0842_T20_bin` o `NARC_msg_msg_0542_T20_bin`. */
export const bankNumber = (field: string): string => /_(\d{4})(?:_|$)/.exec(field)?.[1] ?? '';

/** El banco de un nombre de guion: `scr_seq_T20_013` → `T20`; `scr_seq_0141_002` → `0141`. */
export const scriptLabel = (bank: string, index: number): string => `Script_${bank}_${three(index)}`;
/** El nombre de un guion por el suyo del original: casi todos van por número (`013`), y alguno con nombre (`farfetchd1`). */
export const namedScript = (bank: string, name: string): string => (/^\d{3}$/.test(name) ? scriptLabel(bank, Number(name)) : `Script_${bank}_${name}`);
/** Una marca de dentro de un guion (`_005F`), que solo vale en su fichero. */
export const innerLabel = (bank: string, name: string): string => `Script_${bank}_${name.replace(/^_/, 'At')}`;
/** El texto `index` del banco `bank` (cuatro cifras). */
export const textLabel = (bank: string, index: number): string => `Text_${bank}_${three(index)}`;
/** El guion que hace combatir a un entrenador; `second`, el del otro de una pareja. */
export const trainerLabel = (constant: string, second = false): string => `Script_Trainer_${constant.replace(/^TRAINER_/, '')}${second ? '_Second' : ''}`;

/** Adónde lleva el `scriptId` de un evento o de una orden. */
export type ScriptRef =
  | { readonly kind: 'script'; readonly label: string }
  | { readonly kind: 'common'; readonly label: string; readonly name: string; readonly bank: string; readonly index: number }
  | { readonly kind: 'trainer'; readonly label: string; readonly trainer: string };

/** Los guiones comunes y cómo se nombran. */
export class ScriptRefs {
  readonly banks: readonly Bank[];
  /** `std_*` con su número. */
  readonly standard: ReadonlyMap<string, number>;

  constructor(source: HeartGoldSource) {
    this.standard = source.constants('include/constants/std_script.h');
    const table = /sScriptBankMapping\[\d*\] = \{([\s\S]*?)\n\};/.exec(source.text('src/script_manager.c'))?.[1] ?? '';
    this.banks = [...table.matchAll(/\{\s*(\w+),\s*(\w+),\s*(\w+)\s*\}/g)]
      .map((m) => ({ from: /^\d+$/.test(m[1] ?? '') ? Number(m[1]) : (this.standard.get(m[1] ?? '') ?? Infinity), scripts: bankNumber(m[2] ?? ''), messages: bankNumber(m[3] ?? '') }))
      .sort((a, b) => b.from - a.from);
  }

  /** Lo que nombra `expression`: un guion del mapa, uno común o el de un entrenador; `null` si no lleva a ninguno. */
  resolve(expression: string | number): ScriptRef | null {
    const text = String(expression).trim();
    const own = /^_EV_scr_seq_([A-Za-z\d]+)_(\w+)\s*\+\s*1$/.exec(text);
    if (own) return { kind: 'script', label: namedScript(own[1] ?? '', own[2] ?? '') };
    const fight = /^std_trainer(_2)?\((TRAINER_\w+)\)$/.exec(text);
    if (fight?.[2]) return { kind: 'trainer', label: trainerLabel(fight[2], fight[1] !== undefined), trainer: fight[2] };
    const number = /^\d+$/.test(text) ? Number(text) : this.standard.get(text);
    const bank = number === undefined ? undefined : this.banks.find((b) => number >= b.from);
    if (number === undefined || !bank) return null;
    return { kind: 'common', label: scriptLabel(bank.scripts, number - bank.from), name: text, bank: bank.scripts, index: number - bank.from };
  }
}
