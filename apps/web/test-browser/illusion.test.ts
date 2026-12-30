import { afterEach, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Un Zoroark con su Ilusión y, detrás, a quien imita. */
const disguised = (p: Record<string, unknown>): Record<string, unknown> => ({
  ...p,
  party: (p.party as Record<string, unknown>[]).slice(0, 2).map((m, i) => ({
    ...m, heldItemId: null, moves: [{ moveId: 'splash', pp: 40, ppUps: 0 }],
    ...(i === 0 ? { speciesId: 'zoroark', abilityId: 'illusion', nickname: null } : { speciesId: 'swampert', abilityId: 'torrent', nickname: 'CHARCO' }),
  })),
});
/** El dibujo de los que están en el campo. */
const pictures = (): string[] => [...(s.phaser.scene.getScene('BattleScene') as unknown as { sprites: Map<string, { texture: { key: string } }> }).sprites.values()].map((x) => x.texture.key);

it('la Ilusión se ve en el combate y se deshace con el primer golpe', async () => {
  s = await at('23-battle-frontier', { player: disguised } as never);
  await s.finish('el combate', orders(s, ['setwildbattle', 'SPECIES_MACHOP', 5], ['dowildbattle']), 3000);
  await s.until('el menú de combate', () => s.texts().some((t) => /What will/.test(t)), 6000);
  // Antes del golpe se ve al último del equipo, con su nombre y su dibujo.
  expect(s.texts().filter((t) => t.includes('CHARCO')).length).toBeGreaterThan(1);
  expect(s.texts().join(' ').toUpperCase()).not.toContain('ZOROARK');
  expect(pictures().join(' ')).toMatch(/swampert/);
  expect(pictures().join(' ')).not.toMatch(/zoroark/);
  // Salpicadura hasta que el rival acierte un golpe.
  for (let i = 0; i < 400 && !pictures().some((k) => /zoroark/.test(k)); i++) {
    await s.press('a');
    await s.run(14);
  }
  expect(pictures().join(' ')).toMatch(/zoroark/);
  await s.run(200);
  expect(s.texts().join(' ').toUpperCase()).toContain('ZOROARK');
  expect(s.errors).toEqual([]);
}, 110_000);
