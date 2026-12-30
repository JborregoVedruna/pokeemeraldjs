import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig } from '@pokejs/pokeengine';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

type Sprite = Phaser.GameObjects.Sprite;
type Scene = { addMapObject(event: unknown): void; mapObjects: Map<number, Sprite>; shadows: Map<Sprite, { alpha: number }> };
const scene = (): Scene => s.phaser.scene.getScene('OverworldScene') as unknown as Scene;

/** Pone a un Pokémon y a una persona que van de un lado a otro, y cuenta los fotogramas que enseñan sin moverse del sitio. */
const framesSeen = async (features: FeatureConfig): Promise<{ mon: number; person: number; shadow: number }> => {
  s = await at('02-oldale', { features });
  const { x, y } = s.app.session.requirePlayer().position;
  const base = { kind: 'npc', facing: 'down', movement: { kind: 'wander', axes: 'both' } };
  scene().addMapObject({ ...base, localId: 901, at: { x: x - 1, y }, graphicsId: 'mon:treecko' });
  scene().addMapObject({ ...base, localId: 902, at: { x: x + 1, y }, graphicsId: 'boy_1' });
  // Los dibujos llegan solos; luego, medio segundo mirando.
  await s.until('los dibujos', () => [901, 902].every((id) => scene().mapObjects.get(id)!.texture.key.match(/treecko|boy_1/)), 300);
  const seen = { 901: new Set<unknown>(), 902: new Set<unknown>() };
  for (let i = 0; i < 40; i++) {
    await s.run(2);
    for (const id of [901, 902] as const) seen[id].add(scene().mapObjects.get(id)!.frame.name);
  }
  expect(s.errors).toEqual([]);
  return { mon: seen[901].size, person: seen[902].size, shadow: [...scene().shadows.values()][0]!.alpha };
};

describe('los personajes parados', () => {
  it('los Pokémon andan en el sitio y las personas no; la sombra, con un cuarto de intensidad', async () => {
    expect(await framesSeen({})).toEqual({ mon: 3, person: 1, shadow: 0.25 });
  });

  it('con la función apagada nadie se mueve, y la sombra es la que se pida', async () => {
    expect(await framesSeen({ 'overworld.restlessPokemon': false, 'overworld.shadowIntensity': 8 })).toEqual({ mon: 1, person: 1, shadow: 0.5 });
  });
});
