import { describe, expect, it } from 'vitest';
import type { PokemonData } from '@pokejs/core';
import { badTexts, breathe, data, startGame } from './harness';

/** A quién se le prueban: gente normal, los que evolucionan con piedras y los que cambian de forma o se fusionan. */
const CANDIDATES = [
  'swampert', 'eevee', 'vulpix', 'shaymin', 'tornadus', 'hoopa', 'deoxys', 'oricorio', 'kyurem', 'reshiram', 'necrozma', 'solgaleo', 'lunala', 'calyrex', 'glastrier', 'rotom', 'zygarde',
  'pichu', 'nidorina', 'gloom', 'poliwhirl', 'pikachu', 'togetic', 'roselia', 'murkrow', 'kirlia', 'snorunt', 'exeggcute', 'sunkern', 'applin', 'sinistea', 'sinistea_antique', 'charcadet', 'galarian_slowpoke', 'slowpoke_galar',
  'duraludon', 'poltchageist', 'poltchageist_artisan', 'scyther', 'kubfu', 'cubchoo', 'onix', 'kadabra', 'oricorio_pau', 'seadra', 'porygon', 'porygon2', 'rhydon', 'electabuzz', 'magmar', 'dusclops', 'clamperl', 'feebas', 'slurpuff', 'swirlix', 'spritzee', 'gligar', 'sneasel', 'happiny',
  'milcery', 'ursaring', 'galarian_yamask', 'floette', 'lapras', 'marill',
];

describe('objetos', () => {
  it('SELECT con uno que se usa en una pantalla la abre', async () => {
    const game = await startGame('26-hidden-items');
    const player = game.app.session.requirePlayer();
    for (const id of ['pokeblock_case', 'poke_flute', 'dna_splicers']) {
      game.app.session.player = player.with({ registeredItem: id, inventory: { ...player.data.inventory, key_items: [{ itemId: id as never, quantity: 1 }] } });
      game.calls.length = 0;
      expect(await game.send({ type: 'item.use_registered' })).toBe(true);
      expect(game.calls).toContain('useItemOnScreen');
    }
  }, 60_000);

  it('todo lo que se puede usar fuera de combate hace algo', async () => {
    const game = await startGame('26-hidden-items');
    const species = await data.getAllSpecies();
    const base = game.app.session.requirePlayer();
    const model = base.data.party[0]!;
    const mons = CANDIDATES.filter((id) => species.has(id as never)).flatMap((id, i): PokemonData[] => {
      const make = (patch: Partial<PokemonData>): PokemonData => ({ ...model, uid: `item-${i}-${Object.keys(patch).join()}` as never, speciesId: id as never, nickname: null, heldItemId: null, level: 40, evs: { hp: 100, attack: 100, defense: 100, spAttack: 50, spDefense: 50, speed: 50 }, ...patch });
      return [make({ currentHp: 5, status: { kind: 'burn' } as never, moves: model.moves.map((m) => ({ ...m, pp: 1, ppUps: 0 })), friendship: 100 } as never), make({ currentHp: 0 })];
    });
    // Los de estados sueltos y los que piden compañero de fusión.
    for (const kind of ['poison', 'sleep', 'freeze', 'paralysis']) mons.push({ ...mons[0]!, uid: `item-${kind}` as never, status: { kind } as never });
    const items = [...(await data.getAllItems()).values()].filter((i) => (i.usage === 'field' || i.usage === 'both') && i.effect.kind !== 'none' && i.pocket !== 'tm_hm');
    expect(items.length).toBeGreaterThan(150);
    const useless: string[] = [];
    const errors = new Map<string, string>();
    for (const item of items) {
      let done = false;
      for (const mon of [null, ...mons]) {
        // Con quién se fusiona: el que pida ese objeto.
        const partner = { n_solarizer: 'solgaleo', n_lunarizer: 'lunala', reins_of_unity: 'glastrier' }[String(item.id)] ?? 'reshiram';
        const friends = mons.filter((m) => m.currentHp > 0 && String(m.speciesId) === partner && m.uid !== mon?.uid).slice(0, 1);
        game.app.session.player = base.with({ party: mon ? [mon, ...friends, { ...model, uid: 'last' as never }] : base.data.party, inventory: { ...base.data.inventory, [item.pocket]: [{ itemId: item.id, quantity: 5 }] } as never });
        Object.assign(game.app.session, { openMenu: null, mode: 'overworld', battle: null });
        const r = await game.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: mon?.uid ?? null, moveIndex: 0, secondUid: friends[0]?.uid ?? null, choice: 1, forgetMoveIndex: 0 });
        if (r.ok) {
          done = true;
          break;
        }
        errors.set(String(item.id), r.error.message);
      }
      if (!done) useless.push(`${String(item.id)} (${item.effect.kind}): ${errors.get(String(item.id)) ?? ''}`);
      await breathe();
    }
    expect(badTexts(game.said)).toEqual([]);
    // Los que piden otro sitio: la cuerda huida (en una cueva), las cañas (mirando al agua) y el Buscapelea (con entrenadores cerca); los
    // que son una pantalla; el Bloque de Turba, luna llena.
    const PLACE = ['escape_rope', 'old_rod', 'good_rod', 'super_rod', 'vs_seeker', 'pokeblock_case', 'tm_case', 'berry_pouch', 'fame_checker', 'teachy_tv', 'peat_block'];
    expect(useless.filter((u) => !PLACE.includes(u.split(' ')[0] ?? ''))).toEqual([]);
  }, 120_000);
});
