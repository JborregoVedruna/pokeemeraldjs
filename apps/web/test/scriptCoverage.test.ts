import { describe, expect, it } from 'vitest';
import type { ScriptCommand, ScriptEngine, ScriptRun } from '@pokejs/core';
import { JOHTO, KANTO, hasJohto, hasKanto, startGame } from './harness';

/**
 * Todo lo que piden los scripts extraídos sabe hacerlo el intérprete: cada orden distinta se ejecuta una vez, con los
 * argumentos de la primera que sale. Una orden que nadie trata se salta sin decir nada, y con ella lo que hacía.
 */
/** Del juego en red y del salón (FASE MULTIJUGADOR), marcas del final de una tabla y dos guiones que nadie llama. */
const KNOWN = ['contestlinktransfer', 'trywondercardscript', 'pokemartlistend', 'gotobeatenscript', 'buffertrainerclassname', 'buffertrainername'];
/** Funciones en C que aquí no tienen nada que hacer: las cubre el propio motor. */
const NATIVE_KNOWN = [
  // El que acompaña al jugador ya cambia de aspecto y de sitio solo (MovePlayerUseCase).
  'SetFollowerNPCSurfSpriteAfterDive', 'FollowerNPC_WarpSetEnd',
];

describe.each([['Esmeralda', '', '', true], ['Rojo Fuego', KANTO, 'PalletTown_Frlg', hasKanto], ['HeartGold', JOHTO, 'NewBark', hasJohto]] as const)('los scripts de %s', (_name, base, town, there) => {
  it.skipIf(!there)('no piden ninguna orden que no se trate', async () => {
    const game = await startGame(base ? null : '08-slateport', {}, 7, {}, base);
    if (base) await game.moveTo('05-gym-roxanne', { mapId: town, position: { x: 6, y: 8 }, facing: 'down' });
    const runner = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, { kind: string; commands?: ScriptCommand[] }>; textGroups?: Record<string, readonly string[]> }>; engineReady(): Promise<ScriptEngine> };
    const { labels } = await runner.load();
    const engine = await runner.engineReady();
    const config = await game.app.queries.gameConfig();
    const seen = new Set<string>();
    const natives = new Set<string>();
    const missing: string[] = [];
    const env = { player: game.app.session.requirePlayer(), random: () => 0 } as never;
    for (const [label, script] of Object.entries(labels)) for (const command of script.commands ?? []) {
      if (command.op === 'callnative' && typeof command.args[0] === 'string') natives.add(command.args[0]);
      if (seen.has(command.op) || KNOWN.includes(command.op)) continue;
      seen.add(command.op);
      labels['Prueba_Orden'] = { kind: 'script', commands: [command, { op: 'end', args: [] }] };
      try {
        const { effect } = engine.next({ stack: [{ label: 'Prueba_Orden', pc: 0 }], temps: {}, strVars: ['', '', ''], triggeredBy: null, done: false } as unknown as ScriptRun, env);
        if (effect?.kind === 'unsupported' && effect.op === command.op) missing.push(`${command.op} (${label})`);
      } catch {
        // Le falta algo del mapa: se trata, que es lo que se mira.
      }
    }
    delete labels['Prueba_Orden'];
    // Todos los textos que enseñan los guiones están.
    const shown = Object.values(labels).flatMap(({ commands = [] }) => commands.flatMap(({ args }) => args.filter((a): a is string => typeof a === 'string' && /_Text_|^gText_/.test(a))));
    expect([...new Set(shown)].filter((name) => !(name in labels))).toEqual([]);
    // Y los de la tele: ningún grupo vacío, y cada texto existe.
    const groups = Object.entries((await runner.load()).textGroups ?? {});
    expect(groups.filter(([, texts]) => texts.length === 0 || texts.some((t) => t && !(t in labels)))).toEqual([]);
    expect(seen.size).toBeGreaterThan(100);
    expect(missing).toEqual([]);
    const { actions, ignored = [], constantResults = {} } = config.specials;
    expect([...natives].filter((n) => !(n in actions) && !ignored.includes(n) && !(n in constantResults) && !NATIVE_KNOWN.includes(n))).toEqual([]);
  });
});

it('Frente Batalla: dice cuántas de las capturadas están prohibidas, cuáles se llevan y enseña la lista', async () => {
  const lists: string[][] = [];
  const game = await startGame('23-battle-frontier', { chooseFromList: async (r) => (lists.push(r.rows.map((x) => x.label)), -1) });
  const player = game.app.session.requirePlayer();
  const mon = player.data.party[0]!;
  game.app.session.player = player.with({ party: [{ ...mon, speciesId: 'mewtwo' as never }, { ...mon, speciesId: 'lugia' as never }], pokedex: { ...player.data.pokedex, caught: ['mewtwo', 'lugia', 'ho_oh', 'pikachu'] as never } });
  const frontier = (await game.app.queries.gameConfig()).frontier!;
  const scripts = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
  scripts.labels['Prueba_Prohibidos'] = { kind: 'script', commands: [
    { op: 'setvar', args: ['VAR_RESULT', 0] }, { op: 'setvar', args: ['VAR_0x8004', frontier.functions!['checkIneligible']!] }, { op: 'special', args: ['CallFrontierUtilFunc'] },
    { op: 'msgbox', args: ['BattleFrontier_BattleArenaLobby_Text_NotEnoughValidMonsLv50', 'MSGBOX_DEFAULT'] },
    { op: 'call', args: ['BattleFrontier_ShowCaughtBannedSpecies'] }, { op: 'end', args: [] },
  ] };
  await game.app.scripts.run('Prueba_Prohibidos');
  const said = game.said.join(' ');
  expect(said).toContain('and 3 of the POKéMON species');
  expect(said).toContain('Mewtwo and Lugia');
  expect(lists).toEqual([['Mewtwo', 'Lugia', 'Ho-Oh']]);
});
