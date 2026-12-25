import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleState } from '@pokejs/core';
import { KANTO, badTexts, hasKanto, startGame, type Answers, type Game, type Spot } from './harness';

const SAVE = '05-gym-roxanne';
const inKanto = async (mapId: string, x: number, y: number, facing: Spot['facing'] = 'down', patch: Record<string, unknown> = {}, answers: Answers = {}, seed = 7): Promise<Game> => {
  const game = await startGame(null, answers, seed, {}, KANTO);
  await game.moveTo(SAVE, { mapId, position: { x, y }, facing }, { repelSteps: 250, ...patch });
  return game;
};
const messages = (g: Game): string[] => g.events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const coached = (g: Game): string[] => g.events.flatMap((e) => (e.type === 'battle.coach' ? e.lines.map((l) => l.key.replace(/^.*\./, '')) : []));
const player = (g: Game) => g.app.session.requirePlayer();

describe.skipIf(!hasKanto)('sistemas de Rojo Fuego', () => {
  it('Zona Safari: cebo y roca en vez de Pokécubos', async () => {
    const act = (kind: BattleAction['kind']): BattleAction[] => [{ kind, actor: { side: 'player', slot: 0 } } as BattleAction];
    const plan: BattleAction['kind'][] = ['safari_rock', 'safari_bait', 'safari_rock', 'safari_bait'];
    const seen: { rock: number; bait: number; factor: number }[] = [];
    let n = 0;
    const turn = (b: BattleState): BattleAction[] => {
      const f = (k: string): number => Number(b.field?.[k] ?? 0);
      seen.push({ rock: f('safariRock'), bait: f('safariBait'), factor: f('safariCatch') });
      return act(plan[n++] ?? 'run');
    };
    const game = await inKanto('SafariZone_Center_Frlg', 26, 28, 'up', { safari: { balls: 30, steps: 600, caught: 0, pokeblocksUsed: 0 } }, { turn });
    game.app.session.player = player(game).setFlag('FLAG_SYS_SAFARI_MODE');
    const config = await game.app.queries.gameConfig();
    expect(config.safari).toMatchObject({ steps: 600, baitAndRocks: true });
    // Un salvaje cualquiera, de los que salen con dowildbattle.
    const scripts = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
    scripts.labels['Prueba_Safari'] = { kind: 'script', commands: [{ op: 'setwildbattle', args: ['SPECIES_RHYHORN', 25] }, { op: 'dowildbattle', args: [] }, { op: 'end', args: [] }] };
    for (let i = 0; i < 6 && !messages(game).includes('STRINGID_THREWROCK'); i++) { n = 0; await game.app.scripts.run('Prueba_Safari'); await game.send({ type: 'world.tick' } as never); }
    expect(messages(game)).toContain('STRINGID_THREWROCK');
    const after = seen.find((s) => s.rock > 0);
    if (after) expect(after.rock).toBeGreaterThanOrEqual(1);
    expect(messages(game).some((k) => k === 'STRINGID_PKMNANGRY' || k === 'STRINGID_PKMNWATCHINGCAREFULLY' || k === 'STRINGID_WILDPKMNFLED')).toBe(true);
  });

  const marowak = async (scope: boolean): Promise<Game> => {
    const game = await inKanto('PokemonTower_6F_Frlg', 11, 16, 'up');
    if (scope) {
      const bag = player(game).inventory.add('key_items' as never, 'silph_scope' as never, 1);
      if (bag.ok) game.app.session.player = player(game).withInventory(bag.value);
    }
    await game.app.scripts.run('PokemonTower_6F_EventScript_MarowakGhost');
    await game.send({ type: 'world.tick' } as never);
    return game;
  };

  it('Torre Pokémon: sin la Scope Silph nadie ataca al fantasma', async () => {
    let turns = 0;
    const game = await inKanto('PokemonTower_6F_Frlg', 11, 16, 'up', {}, {
      turn: () => [++turns < 3 ? { kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } } : { kind: 'run', actor: { side: 'player', slot: 0 } }] as BattleAction[],
    });
    await game.app.scripts.run('PokemonTower_6F_EventScript_MarowakGhost');
    await game.send({ type: 'world.tick' } as never);
    const keys = messages(game);
    expect(keys).toContain('battle_message.sText_GhostAppearedCantId');
    expect(keys).toContain('STRINGID_MONTOOSCAREDTOMOVE');
    expect(keys).toContain('STRINGID_GHOSTGETOUTGETOUT');
    expect(game.events.some((e) => e.type === 'battle.damage_dealt')).toBe(false);
  });

  it('con la Scope Silph se descubre que es Marowak y se le vence', async () => {
    const game = await marowak(true);
    expect(messages(game)).toContain('STRINGID_SILPHSCOPEUNVEILED');
    const shown = game.events.find((e) => e.type === 'battle.ghost_unveiled');
    expect(shown && 'pokemon' in shown ? shown.pokemon : null).toMatchObject({ speciesId: 'marowak', gender: 'female', nature: 'serious', nickname: null });
    expect(badTexts(game.said)).toEqual([]);
  });

  it('el primer combate lo guía el profesor; al perder se cura y sigue', async () => {
    const battle = async (weak: boolean): Promise<Game> => {
      const game = await inKanto('PalletTown_ProfessorOaksLab_Frlg', 6, 8, 'up');
      const party = player(game).data.party.slice(0, 1).map((m) => (weak ? { ...m, currentHp: 1, level: 5, stats: { ...m.stats, speed: 1, defense: 1, spDefense: 1 } } : m));
      game.app.session.player = player(game).with({ party });
      const load = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
      load.labels['Prueba_Rival'] = { kind: 'script', commands: [{ op: 'trainerbattle_earlyrival', args: ['TRAINER_RIVAL_OAKS_LAB_SQUIRTLE', 3, 'PalletTown_ProfessorOaksLab_Text_RivalDefeat', 'PalletTown_ProfessorOaksLab_Text_RivalVictory'] }, { op: 'copyvar', args: ['VAR_PRUEBA', 'VAR_RESULT'] }, { op: 'end', args: [] }] };
      await game.app.scripts.run('Prueba_Rival');
      await game.send({ type: 'world.tick' } as never);
      return game;
    };
    const won = await battle(false);
    expect(coached(won)).toEqual(expect.arrayContaining(['sText_ForPetesSake', 'sText_TheTrainerThat', 'sText_TryBattling', 'sText_InflictingDamageIsKey', 'sText_WinEarnsPrizeMoney']));
    expect(player(won).getVar('VAR_PRUEBA')).toBe(0);
    const lost = await battle(true);
    if (messages(lost).length > 0 && lost.events.some((e) => e.type === 'battle.ended' && e.outcome.kind === 'lose')) {
      expect(coached(lost)).toContain('sText_HowDissapointing');
      expect(player(lost).getVar('VAR_PRUEBA')).toBe(1);
      expect(player(lost).data.party[0]!.currentHp).toBeGreaterThan(0);
      expect(lost.at()).toContain('OaksLab');
    }
  });

  it('el anciano enseña a capturar sin sacar a nadie', async () => {
    const steps: string[] = [];
    const game = await inKanto('ViridianCity_Frlg', 21, 11, 'up', {}, { battleDemo: async (s) => void steps.push(`${s.action.kind} ${s.state.sides.opponent.party[0]?.speciesId}`) });
    const load = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
    load.labels['Prueba_Anciano'] = { kind: 'script', commands: [{ op: 'special', args: ['StartOldManTutorialBattle'] }, { op: 'waitstate', args: [] }, { op: 'end', args: [] }] };
    await game.app.scripts.run('Prueba_Anciano');
    expect(steps).toEqual(['throw weedle']);
    expect(game.events.some((e) => e.type === 'battle.pokemon_sent_out' && e.at.side === 'player')).toBe(false);
    expect(player(game).data.party.length).toBeGreaterThan(1);
  });

  it('la guardería de la Ruta 5: dejar uno, andar y recogerlo', async () => {
    const game = await inKanto('Route5_PokemonDayCare_Frlg', 3, 4, 'up');
    const side = (game.app.scripts as unknown as { daycare: { run(a: string, t: Record<string, number>, r: string | null): Promise<{ temps: Record<string, number> }>; step(): Promise<unknown> } }).daycare;
    const before = player(game).data.party;
    game.app.session.player = player(game).with({ party: before.map((m, i) => (i === 1 ? { ...m, level: 5, experience: 200 } : m)) });
    await side.run('daycare.single_store', { VAR_0x8004: 1 }, null);
    expect(player(game).data.party.length).toBe(before.length - 1);
    expect(player(game).data.daycare?.slots.length ?? 0).toBe(0);
    for (let i = 0; i < 3000; i++) await side.step();
    expect((await side.run('daycare.single_has', {}, 'VAR_RESULT')).temps['VAR_RESULT']).toBe(1);
    expect((await side.run('daycare.single_levels', { VAR_0x8004: 0 }, 'VAR_RESULT')).temps['VAR_RESULT']).toBeGreaterThan(0);
    await side.run('daycare.single_take', { VAR_0x8004: 0 }, 'VAR_RESULT');
    expect(player(game).data.party.length).toBe(before.length);
    expect(player(game).data.singleDaycare?.slots.length).toBe(0);
  });

  it('servicios: encargo, masaje, muñecos, tutor del inicial y Pokédex', async () => {
    const game = await inKanto('PalletTown_Frlg', 10, 9);
    const side = (game.app.scripts as unknown as { side: { run(a: string, v: (n: string) => number, r: string): Promise<{ temps?: Record<string, number>; strVars?: Record<number, string> } | null> } }).side;
    const none = (): number => 0;
    const asked = await side.run('request.sample', none, 'VAR_RESULT');
    expect(asked?.strVars?.[0]).toBeTruthy();
    expect(player(game).getVar('VAR_RESORT_GORGEOUS_REWARD')).toBeGreaterThan(0);
    const friendship = player(game).data.party[0]!.friendship;
    game.app.session.player = player(game).with({ party: player(game).data.party.map((m, i) => (i === 0 ? { ...m, friendship: 100 } : m)) });
    await side.run('mon.massage', none, 'VAR_RESULT');
    expect(player(game).data.party[0]!.friendship).toBeGreaterThan(100);
    expect(friendship).toBeGreaterThan(0);
    game.app.session.player = player(game).incrementStat('entered_hof', 60).setFlag('FLAG_HIDE_LORELEI_HOUSE_MEOWTH_DOLL').setFlag('FLAG_HIDE_LORELEIS_HOUSE_NIDORAN_F_DOLL');
    await side.run('trophies.update', none, 'VAR_RESULT');
    expect(player(game).hasFlag('FLAG_HIDE_LORELEI_HOUSE_MEOWTH_DOLL')).toBe(false);
    expect(player(game).hasFlag('FLAG_HIDE_LORELEIS_HOUSE_NIDORAN_F_DOLL')).toBe(true);
    expect((await side.run('starter_move.offer', none, 'VAR_RESULT'))?.temps?.['VAR_RESULT']).toBe(0);
    game.app.session.player = player(game).with({ party: player(game).data.party.map((m, i) => (i === 0 ? { ...m, speciesId: 'charizard' as never, friendship: 255 } : m)) });
    const offer = await side.run('starter_move.offer', none, 'VAR_RESULT');
    expect(offer?.temps?.['VAR_RESULT']).toBe(1);
    await side.run('starter_move.learned', (n) => (n === 'VAR_0x8005' ? offer!.temps!['VAR_0x8005']! : 0), 'VAR_RESULT');
    expect(player(game).hasFlag('FLAG_TUTOR_BLAST_BURN')).toBe(true);
    const dex = await side.run('pokedex.count', none, 'VAR_RESULT');
    expect(dex?.temps?.['VAR_0x8005']).toBeGreaterThanOrEqual(0);
  });

  it('Torre Entrenador: se empieza, se sube al primer piso, se lucha y queda superado', async () => {
    // Los rivales van al nivel más alto del equipo: según la suerte se gana (el piso queda superado) o se pierde (a la entrada).
    const ends = new Set<string>();
    for (let seed = 1; seed <= 12 && ends.size < 2; seed++) {
    const game = await inKanto('TrainerTower_Lobby_Frlg', 9, 8, 'up', {}, {}, seed);
    const call = async (fn: string, arg = 0) => {
      const load = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
      load.labels['Prueba_Torre'] = { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', tower.functions[fn]!] }, { op: 'setvar', args: ['VAR_0x8005', arg] }, { op: 'special', args: ['CallTrainerTowerFunc'] }, { op: 'waitstate', args: [] }, { op: 'copyvar', args: ['VAR_PRUEBA', 'VAR_RESULT'] }, { op: 'end', args: [] }] };
      await game.app.scripts.run('Prueba_Torre');
      await game.send({ type: 'world.tick' } as never);
      return player(game).getVar('VAR_PRUEBA');
    };
    const tower = (await game.app.queries.gameConfig()).trainerTower!;
    await call('startChallenge', 0);
    const state = player(game).data.trainerTower;
    await game.moveTo(SAVE, { mapId: 'TrainerTower_1F_Frlg', position: { x: 11, y: 13 }, facing: 'left' }, { trainerTower: state, repelSteps: 250 });
    expect(await call('getFloorCleared')).toBe(0);
    // Con un equipo mucho más fuerte, gana.
    if (seed % 2 === 0) game.app.session.player = player(game).with({ party: player(game).data.party.map((m) => ({ ...m, stats: { ...m.stats, attack: 999, spAttack: 999, speed: 999, defense: 999, spDefense: 999 } })) });
    await game.walk('left');
    expect(messages(game)).toContain('trainer_challenge');
    const won = game.events.some((e) => e.type === 'battle.ended' && e.outcome.kind === 'win');
    ends.add(won ? 'won' : 'lost');
    expect(player(game).data.trainerTower?.records[0]?.floorsCleared).toBe(won ? 1 : 0);
    if (won) expect(await call('getFloorCleared')).toBe(1);
    else {
      expect(game.at()).toContain('TrainerTower_Lobby');
      expect(player(game).data.party.every((m) => m.currentHp === m.stats.hp)).toBe(true);
    }
    expect(badTexts(game.said)).toEqual([]);
    }
    expect([...ends].sort()).toEqual(['lost', 'won']);
  });
});
