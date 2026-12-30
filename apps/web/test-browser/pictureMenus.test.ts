import { afterEach, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());
/** Los dibujos de objetos y Pokémon que hay en pantalla. */
const pictures = (): string[] => (s.phaser.scene.getScene('OverworldScene')!.children.list as unknown as { texture?: { key: string } }[]).map((o) => o.texture?.key ?? '').filter((k) => k.startsWith('items:'));

it.each([['objetos', 'ITEM_', 'DYN_MULTICHOICE_CB_SHOW_ITEM', ['POTION', 'REPEL']], ['Pokémon', 'SPECIES_', 'DYN_MULTICHOICE_CB_SHOW_PKMN', ['TREECKO', 'MUDKIP']]] as const)('un menú de %s enseña al lado el marcado', async (_, prefix, callback, names) => {
  s = await at('02-oldale');
  const menu = orders(s, ...names.map((n) => ['dynmultipush', n, `${prefix}${n}`] as const), ['dynmultistack', 2, 2, 0, 6, 0, 0, callback]);
  await s.until('el dibujo', () => pictures().length === 1, 300);
  expect(pictures()[0]).toMatch(new RegExp(names[0], 'i'));
  await s.press('down');
  await s.run(10);
  expect(pictures().join()).toMatch(new RegExp(`^[^,]*${names[1]}[^,]*$`, 'i'));
  await s.press('a');
  await s.finish('elegido', menu, 300);
  expect(pictures()).toEqual([]);
  expect(s.errors).toEqual([]);
});
