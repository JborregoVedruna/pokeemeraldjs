import { describe, expect, it } from 'vitest';
import {
  EMPTY_GAME_CONFIG,
  PlayerState,
  ScriptEngine,
  migrateLegacyFields,
  newRotatingNpc,
  resetRotatingNpcDaily,
  rotatingNpcRoleFor,
  type GameConfig,
  type PlayerStateData,
  type ScriptData,
} from '../src';
import { makePlayer } from './helpers';

// Funcionalidades genéricas que Esmeralda usa con su anciano de Mauville y su frase de moda de Dewford:
// core no conoce esos nombres; los datos y qué `special` hace cada acción llegan en GameConfig.

const NPC_CONFIG: GameConfig['rotatingNpc'] = {
  ...EMPTY_GAME_CONFIG.rotatingNpc,
  bardLyrics: [1, 2, 3, 4, 5, 6],
  traderItems: [{ name: 'ANNA', decoration: 'doll' }],
};

describe('personaje que cambia de papel', () => {
  it('el papel sale de la última cifra de los 16 bits bajos del ID (SetMauvilleOldMan)', () => {
    expect([0, 2, 4, 6, 8].map(rotatingNpcRoleFor)).toEqual(['bard', 'hipster', 'trader', 'storyteller', 'giddy']);
    expect(rotatingNpcRoleFor(0x10003)).toBe('hipster');
  });

  it('empieza con los datos de su papel y cada día puede volver a actuar', () => {
    expect(newRotatingNpc(0, NPC_CONFIG)).toEqual({ kind: 'bard', lyrics: [1, 2, 3, 4, 5, 6], songChanged: false });
    expect(newRotatingNpc(4, NPC_CONFIG)).toEqual({ kind: 'trader', traderItems: [{ name: 'ANNA', decoration: 'doll' }], traded: false });
    expect(resetRotatingNpcDaily({ kind: 'trader', traded: true })).toEqual({ kind: 'trader', traded: false });
    expect(resetRotatingNpcDaily({ kind: 'giddy', taleCounter: 3 })).toEqual({ kind: 'giddy', taleCounter: 3 });
  });
});

describe('partidas guardadas antes de generalizar', () => {
  it('oldMan pasa a rotatingNpc y dewfordTrends a trendyPhrases', () => {
    const base = makePlayer({ x: 0, y: 0 }, 'down', []).data;
    const trend = { words: [1, 2] as const, trendiness: 40, maxTrendiness: 50, gainingTrendiness: true, rand: 0 };
    const legacy = { ...base, oldMan: { kind: 'bard', songChanged: true }, dewfordTrends: [trend] } as unknown as PlayerStateData;
    const player = PlayerState.fromJSON(legacy);
    expect(player.data.rotatingNpc).toEqual({ kind: 'bard', songChanged: true });
    expect(player.data.trendyPhrases).toEqual([trend]);
    expect('oldMan' in player.data || 'dewfordTrends' in player.data).toBe(false);
    // Una partida ya nueva no cambia.
    expect(migrateLegacyFields(base)).toBe(base);
  });
});

describe('specials de estas funcionalidades en los scripts', () => {
  const scripts: ScriptData = {
    labels: {
      Npc: { kind: 'script', commands: [{ op: 'special', args: ['Script_GetCurrentMauvilleMan'] }, { op: 'end', args: [] }] },
      Trend: { kind: 'script', commands: [{ op: 'special', args: ['GetDewfordHallPaintingNameIndex'] }, { op: 'end', args: [] }] },
      Proto: { kind: 'script', commands: [{ op: 'special', args: ['toString'] }, { op: 'end', args: [] }] },
    },
    mapScripts: {},
  };
  const env = (player: PlayerState) => ({ player, speciesName: (s: string) => s, localIdOf: () => undefined, transferredSpecies: null });
  const player = makePlayer({ x: 0, y: 0 }, 'down', []);

  it('el juego dice qué acción hace cada special', () => {
    const config: GameConfig = {
      ...EMPTY_GAME_CONFIG,
      rotatingNpc: { ...EMPTY_GAME_CONFIG.rotatingNpc, specials: { Script_GetCurrentMauvilleMan: 'current_role' } },
      easyChat: { ...EMPTY_GAME_CONFIG.easyChat, trendyPhrase: { ...EMPTY_GAME_CONFIG.easyChat.trendyPhrase, specials: { GetDewfordHallPaintingNameIndex: 'phrase_variant' } } },
    };
    const engine = new ScriptEngine(scripts, config);
    expect(engine.next(engine.start('Npc'), env(player)).effect).toEqual({ kind: 'rotating_npc', action: 'current_role' });
    expect(engine.next(engine.start('Trend'), env(player)).effect).toEqual({ kind: 'trendy_phrase', action: 'phrase_variant' });
    // Un nombre del prototipo de los objetos no es un special del juego.
    expect(engine.next(engine.start('Proto'), env(player)).effect?.kind).not.toBe('rotating_npc');
  });

  it('sin la tabla del juego, esos specials no hacen nada', () => {
    const engine = new ScriptEngine(scripts, EMPTY_GAME_CONFIG);
    expect(engine.next(engine.start('Npc'), env(player)).effect?.kind).not.toBe('rotating_npc');
    expect(engine.next(engine.start('Trend'), env(player)).effect?.kind).not.toBe('trendy_phrase');
  });
});
