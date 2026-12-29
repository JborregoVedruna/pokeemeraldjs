/** Los ahorros que guarda mamá (`src/mom_gift.c` y `src/save_pokegear.c`): dónde se apuntan y qué compra con ellos. */
import type { SavingsConfig } from '@pokejs/core';
import { itemId } from './ids';
import type { HeartGoldSource } from './source';

/** Las variables y banderas de los ahorros. El original los guarda aparte, con los datos del teléfono. */
export const SAVINGS_VARS = {
  active: 'FLAG_SYS_MOMS_SAVINGS', balance: 'VAR_MOM_SAVINGS', max: 999999, bought: 'VAR_MOM_GIFTS_BOUGHT', notice: 'FLAG_PHONE_CALL_TRIGGER_MOM_BOUGHT_SOMETHING',
  // Caben cinco regalos sin recoger.
  waiting: ['VAR_MOM_GIFT_1', 'VAR_MOM_GIFT_2', 'VAR_MOM_GIFT_3', 'VAR_MOM_GIFT_4', 'VAR_MOM_GIFT_5'],
} as const;

/** Las filas `{ a, b, c }` de una tabla de C. */
const rowsOf = (code: string, name: string): string[][] => {
  const table = new RegExp(`\\b${name}\\[\\w+\\] = \\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';
  return [...table.matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((c) => c.trim()));
};

/** Lee lo que compra mamá; `null` si el decompilado no lo trae. */
export const readSavings = (source: HeartGoldSource, machines: ReadonlyMap<string, string>): SavingsConfig | null => {
  const file = 'src/mom_gift.c';
  if (!source.exists(file)) return null;
  const code = source.text(file);
  return {
    ...SAVINGS_VARS, share: 4,
    // Cada fila: el objeto, a partir de cuánto y lo que cuesta.
    once: rowsOf(code, 'sGiftNormalTable').map(([item = '', at, cost]) => ({ item: itemId(item, machines), quantity: 1, at: Number(at), cost: Number(cost) })),
    repeated: {
      every: Number(/#define BERRY_THRESHOLD\s+(\d+)/.exec(code)?.[1] ?? 0),
      // Cada fila: la baya (restándole la primera), cuántas y lo que cuestan.
      gifts: rowsOf(code, 'sGiftBerryTable').map(([berry = '', quantity, cost]) => ({ item: itemId(berry.split(' ')[0] ?? '', machines), quantity: Number(quantity), cost: Number(cost) })),
    },
  };
};
