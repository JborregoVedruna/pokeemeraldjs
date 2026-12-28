import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { text } from '@pokejs/core';
import { KANTO, badTexts, hasKanto, startGame, type Answers, type Game, type Spot } from './harness';

/** Rojo Fuego con todo lo que se dice y, por cada menú, sus opciones y lo que se elige. */
const inKanto = async (spot: Spot, patch: Record<string, unknown> = {}, picks: readonly string[] = [], answers: Answers = {}): Promise<{ game: Game; menus: string[][] }> => {
  const menus: string[][] = [];
  const left = [...picks];
  const game = await startGame(null, {
    showMessage: async () => true,
    choose: async (_prompt, options) => {
      menus.push([...options]);
      return options.indexOf(left.shift() ?? '');
    },
    ...answers,
  }, 7, {}, KANTO);
  await game.moveTo('05-gym-roxanne', spot, patch);
  return { game, menus };
};
const CENTER: Spot = { mapId: 'ViridianCity_PokemonCenter_1F_Frlg', position: { x: 11, y: 3 }, facing: 'up' };
const place = (game: Game): string | null | undefined => game.app.session.helpPlace;

describe.skipIf(!hasKanto)('lo de cada sitio de Kanto', () => {
  it('el PC: el menú de siempre y, con la Pokédex, el del PROF. OAK', async () => {
    const { game, menus } = await inKanto(CENTER, { flags: [] }, [text('gText_LogOff')]);
    await game.app.scripts.run('EventScript_PC');
    expect(menus).toEqual([[text('gText_SomeonesPC'), text('gText_PlayersPC').replace('{PLAYER}', game.app.session.requirePlayer().data.name), text('gText_LogOff')]]);
    const full = await inKanto(CENTER, { flags: ['FLAG_SYS_PC_LANETTE', 'FLAG_SYS_POKEDEX_GET', 'FLAG_SYS_GAME_CLEAR'] }, [text('gText_LogOff')]);
    await full.game.app.scripts.run('EventScript_PC');
    expect(full.menus[0]?.filter((_, i) => i !== 1)).toEqual(['gText_BillsPc', 'gText_ProfOakSPc', 'gText_HallOfFame', 'gText_LogOff'].map((k) => text(k)));
  });

  it('el PROF. OAK valora la Pokédex desde el PC y se vuelve al menú', async () => {
    const { game, menus } = await inKanto(CENTER, { flags: ['FLAG_SYS_POKEDEX_GET'], pokedex: { seen: ['pidgey', 'rattata'], caught: ['pidgey'] } }, [text('gText_ProfOakSPc'), text('gText_LogOff')]);
    await game.app.scripts.run('EventScript_PC');
    expect(menus).toHaveLength(2);
    const said = game.said.join(' ');
    expect(said).toMatch(/Link closed|closed/i);
    expect(said).toMatch(/\b2\b[\s\S]*\b1\b/);
    expect(badTexts(game.said)).toEqual([]);
    expect(game.app.session.requirePlayer().hasFlag('FLAG_OAKS_RATING_IS_VIA_PC')).toBe(false);
  });

  it('mientras el PC no da servicio en la Isla Primera, solo lo avisa', async () => {
    const { game, menus } = await inKanto(CENTER, { flags: ['FLAG_SYS_PC_STORAGE_DISABLED'] });
    await game.app.scripts.run('EventScript_PC');
    expect(menus).toEqual([]);
    expect(game.said).toHaveLength(1);
  });

  it('la ayuda sabe que se está en el PC y, al apagarlo, vuelve a la del mapa', async () => {
    const seen: (string | null | undefined)[] = [];
    let game: Game | null = null;
    ({ game } = await inKanto(CENTER, { flags: [] }, [], { choose: async (_p, options) => { seen.push(game ? place(game) : null); return options.length - 1; } }));
    const before = place(game);
    await game.app.scripts.run('EventScript_PC');
    expect(seen).toEqual(['pc']);
    expect(place(game)).not.toBe('pc');
    expect(before).toBeNull();
  });

  it('el errante es el que le toca a cada inicial', async () => {
    for (const [value, mon] of [[0, 'entei'], [1, 'raikou'], [2, 'suicune']] as const) {
      const { game } = await inKanto(CENTER, { vars: { VAR_STARTER_MON: value }, roamers: [] });
      const scripts = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
      scripts.labels['Prueba_Errante'] = { kind: 'script', commands: [{ op: 'special', args: ['InitRoamer'] }, { op: 'end', args: [] }] };
      await game.app.scripts.run('Prueba_Errante');
      expect(game.app.session.requirePlayer().data.roamers?.map((r) => [r.mon.speciesId, r.mon.level, r.active])).toEqual([[mon, 50, true]]);
      expect(game.app.session.roamerLocations[0]).toMatch(/_Frlg$/);
    }
  });

  it('el barco: sus destinos tienen nombre', async () => {
    const { game } = await inKanto(CENTER);
    const { travelMenu } = (await game.app.queries.gameConfig()).specials;
    expect(travelMenu?.places.map((k) => text(k))).toEqual(['VERMILION', 'ONE ISLAND', 'TWO ISLAND', 'THREE ISLAND', 'FOUR ISLAND', 'FIVE ISLAND', 'SIX ISLAND', 'SEVEN ISLAND']);
    expect([text(travelMenu?.other ?? ''), text(travelMenu?.exit ?? '')]).toEqual(['OTHER', 'EXIT']);
  });
});

describe('los fondos de los combates son de cada juego', () => {
  const PACKAGES = join(import.meta.dirname, '../../../packages');
  const setting = (game: string): { environments: string[]; environmentSlides: Record<string, number>; playerBacks: Record<string, string> } => JSON.parse(readFileSync(join(PACKAGES, game, 'public/data/battle_setting.json'), 'utf8'));

  it('el motor no trae ninguno', () => {
    expect(existsSync(join(PACKAGES, 'pokeengine/public/data/battle_setting.json'))).toBe(false);
    expect(existsSync(join(PACKAGES, 'pokeengine/public/assets/battle/env_plain.png'))).toBe(false);
  });
  it.each(['pokeemerald', ...(hasKanto ? ['pokefirered'] : [])])('%s trae los suyos, con sus personajes de espaldas', (game) => {
    const { environments, environmentSlides, playerBacks } = setting(game);
    const { trainerBacks } = JSON.parse(readFileSync(join(PACKAGES, 'pokeengine/public/data/battle_interface.json'), 'utf8')) as { trainerBacks: Record<string, unknown> };
    // El liso lo usa también la evolución.
    expect(environments).toContain('plain');
    for (const id of environments) {
      for (const file of [`env_${id}`, `env_slide_${id}`]) expect([file, existsSync(join(PACKAGES, game, `public/assets/battle/${file}.png`))]).toEqual([file, true]);
      expect(environmentSlides[id]).toBeGreaterThan(0);
    }
    for (const back of Object.values(playerBacks)) expect(trainerBacks).toHaveProperty(back);
  });
});
