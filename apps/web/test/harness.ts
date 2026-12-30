import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  forcedMoveSlot,
  InMemoryEventPublisher,
  InMemorySaveStorage,
  SeededRandom,
  createGameApplication,
  registerTexts,
  type BattleAction,
  type BattleState,
  type DomainEvent,
  type FeatureConfig,
  type GameApplication,
  type GameCommand,
  type IAudioPort,
  type IRendererPort,
  type PokemonData,
} from '@pokejs/core';
import { FetchDataRepository } from '../../../packages/pokeengine/src/boot/FetchDataRepository';
import { layeredFile } from '../../../packages/pokeengine/files/layers.mjs';
import { loadDomainServices } from '../../../packages/pokeengine/src/boot/domainServices';

/** La carpeta `public` de un paquete. */
const publicOf = (name: string): string => fileURLToPath(new URL(`../../../packages/${name}/public`, import.meta.url));
/** Lo de cada juego, por su `public`; lo común lo pone el motor. */
export const GAMES = { emerald: publicOf('pokeemerald'), firered: publicOf('pokefirered'), heartgold: publicOf('pokeheartgold') };
const savesOf = (name: string): URL => new URL(`../../../packages/${name}/saves/`, import.meta.url);
const SAVES = savesOf('pokeemerald');
const KANTO_SAVES = savesOf('pokefirered');
const JOHTO_SAVES = savesOf('pokeheartgold');

/** `fetch` que lee los JSON del disco: el repositorio es el mismo que usa la web. */
globalThis.fetch = (async (url: string) => {
  try {
    const path = String(url);
    const [game, rest] = path.startsWith(KANTO) ? [GAMES.firered, path.slice(KANTO.length)] : path.startsWith(JOHTO) ? [GAMES.heartgold, path.slice(JOHTO.length)] : [GAMES.emerald, path];
    const file = layeredFile(game, `data/${rest}`);
    const body = readFileSync(file ?? '', 'utf8');
    return { ok: true, json: async () => JSON.parse(body) as unknown };
  } catch {
    return { ok: false, json: async () => null };
  }
}) as unknown as typeof fetch;

/** Un solo repositorio para todas las partidas: los datos se leen una vez. */
export const data = new FetchDataRepository('');
export const saveNames = readdirSync(SAVES).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
/** Las de Rojo Fuego llevan delante `kanto/`. */
export const kantoSaveNames = readdirSync(KANTO_SAVES).filter((f) => f.endsWith('.json')).map((f) => `kanto/${f.slice(0, -5)}`).sort();
/** Las de HeartGold llevan delante `johto/`. */
export const johtoSaveNames = readdirSync(JOHTO_SAVES).filter((f) => f.endsWith('.json')).map((f) => `johto/${f.slice(0, -5)}`).sort();
const saves = new Map<string, string>();
export const readSave = (name: string): unknown => {
  const text = saves.get(name) ?? readFileSync(name.startsWith('kanto/') ? new URL(`${name.slice(6)}.json`, KANTO_SAVES) : name.startsWith('johto/') ? new URL(`${name.slice(6)}.json`, JOHTO_SAVES) : new URL(`${name}.json`, SAVES), 'utf8');
  saves.set(name, text);
  return JSON.parse(text);
};

/** Lo que hace el jugador ante cada pantalla; por defecto dice que sí, elige lo primero y cierra las demás. */
export type Answers = Partial<IRendererPort> & {
  /** Las pantallas que no tiene quien dibuja: el juego se las tiene que arreglar sin ellas. */
  readonly without?: readonly (keyof IRendererPort)[];
  /** Lo que hace en su turno de combate; sin nada, ataca. */
  readonly turn?: (battle: BattleState) => BattleAction[] | null;
};

const defaults: Answers = {
  battleAsk: async () => false,
  battleAskName: async () => '',
  battleChooseFainted: async () => 0,
  battleChooseForBox: async () => -1,
  chooseStarter: async () => 0,
  chooseFromList: async () => -1,
  chooseQuantity: async () => 0,
  chooseMoveToForget: async () => 4,
  chooseHalfParty: async (max, rules) => (rules?.eligible ?? [0, 1, 2, 3, 4, 5]).slice(0, max),
  choosePartyMon: async () => 0,
  choosePokeblock: async () => -1,
  chooseFlyDestination: async () => -1,
  chooseBagItem: async () => null,
  factorySelect: async () => [0, 1, 2],
  factorySwap: async () => null,
  askText: async (_prompt, { initial }) => initial,
  composeEasyChat: async () => null,
  pickDecorationSpot: async () => null,
  playEvolution: async () => true,
  playFishing: async () => 'escaped' as never,
  saveGame: async (write) => write('e2e'),
  showHallOfFame: async (_view, hooks) => hooks.save(),
};

export interface Spot {
  readonly mapId: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly facing: 'up' | 'down' | 'left' | 'right';
}

export interface Game {
  readonly app: GameApplication;
  /** Todo lo que se ha dicho, por orden. */
  readonly said: string[];
  /** Lo que se ha pedido a la presentación: el nombre de cada método. */
  readonly calls: string[];
  /** La música que ha sonado, por orden. */
  readonly songs: string[];
  readonly events: DomainEvent[];
  /** Da una orden y juega los combates que salgan; falla si la orden revienta. */
  send(command: GameCommand): Promise<boolean>;
  /** Vuelve a cargar la partida `save`, en otro sitio y, si hace falta, con otras flags, variables… */
  moveTo(save: string, spot: Spot, patch?: Record<string, unknown>): Promise<void>;
  walk(...directions: ('up' | 'down' | 'left' | 'right')[]): Promise<void>;
  /** Va andando hasta una casilla por el camino más corto, sin pisar a nadie; false si no puede. */
  goTo(x: number, y: number): Promise<boolean>;
  /** Un solo paso hacia una casilla por el camino más corto. */
  goTo1(x: number, y: number): Promise<void>;
  /** Se ha reiniciado (DoSoftReset, tras los créditos): ya no hay a quién dar órdenes. */
  readonly over: boolean;
  /** Pasa el rato: el reloj avanza esos minutos. */
  wait(minutes: number): void;
  /** Por dónde va: "Mapa x,y". */
  at(): string;
}

/** A qué hora empiezan las partidas; una prueba puede ponerlo en otra (y dejarlo como estaba al acabar). */
export const startTime = { at: Date.UTC(2026, 11, 23, 12) };

const STEPS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]] as const;
/** El primer paso del camino más corto hasta (x, y). */
const firstStep = (app: GameApplication, x: number, y: number): Spot['facing'] | null => {
  const map = app.session.effectiveMap();
  const people = new Set(map.data.events.filter((e) => ['npc', 'trainer', 'item_ball'].includes(e.kind)).map((e) => `${e.at.x},${e.at.y}`));
  const start = app.session.requirePlayer().data.location.position;
  const seen = new Set([`${start.x},${start.y}`]);
  let front: { x: number; y: number; first: Spot['facing'] | null }[] = [{ ...start, first: null }];
  while (front.length > 0) {
    const next: typeof front = [];
    for (const at of front)
      for (const [direction, dx, dy] of STEPS) {
        const to = { x: at.x + dx, y: at.y + dy, first: at.first ?? direction };
        const key = `${to.x},${to.y}`;
        const goal = to.x === x && to.y === y;
        if (seen.has(key) || to.x < 0 || to.y < 0 || to.x >= map.data.width || to.y >= map.data.height) continue;
        seen.add(key);
        if (!goal && (people.has(key) || map.data.tiles[to.y * map.data.width + to.x]?.collision === 1)) continue;
        if (goal) return to.first;
        next.push(to);
      }
    front = next;
  }
  return null;
};

const MAX_TURNS = 400;
const MAX_CALLS = 20_000;

/** Lo extraído como Rojo Fuego (npm run data:extract:firered), si está: no se publica con Esmeralda. */
export const KANTO = 'firered/data/';
export const hasKanto = existsSync(join(GAMES.firered, 'data/game_config.json'));
/** Lo extraído de HeartGold (npm run data:extract:heartgold), si está. */
export const JOHTO = 'heartgold/data/';
export const hasJohto = existsSync(join(GAMES.heartgold, 'data/game_config.json'));

/** Las mismas partidas con funciones opcionales encendidas (`features`). */
const repositories = new Map<string, FetchDataRepository>([['{}', data]]);
export const dataWith = (features: FeatureConfig, base = ''): FetchDataRepository => {
  const key = base + JSON.stringify(features);
  const found = repositories.get(key) ?? new FetchDataRepository(base, features);
  repositories.set(key, found);
  return found;
};

export const startGame = async (save: string | null, answers: Answers = {}, seed = 7, features: FeatureConfig = {}, base = ''): Promise<Game> => {
  const data = dataWith(features, base);
  const said: string[] = [];
  const calls: string[] = [];
  const events: DomainEvent[] = [];
  // En los menús, cada vez una opción (para no dar vueltas en uno) y, al acabarlas, se sale; a las preguntas, que sí tres veces.
  const asked = new Map<string, number>();
  const times = (key: string): number => {
    const n = asked.get(key) ?? 0;
    asked.set(key, n + 1);
    return n;
  };
  const turns: Answers = {
    showMessage: async (pages) => times(`msg:${pages.join('|')}`) < 3,
    choose: async (_prompt, options, settings) => {
      const n = times(`menu:${options.join('|')}`);
      return n < options.length ? n : settings?.cancellable ? -1 : options.length - 1;
    },
  };
  const chosen = { ...defaults, ...turns, ...answers } as Record<string, ((...args: unknown[]) => unknown) | undefined>;
  const hear = (value: unknown): void => {
    if (typeof value === 'string') said.push(value);
    else if (Array.isArray(value)) value.forEach(hear);
    // Las líneas de una ventana de texto.
    else if (value && typeof value === 'object' && 'text' in value) hear(value.text);
  };
  const SPEAKING = new Set(['showMessage', 'battleMessage', 'battleAsk', 'choose', 'showWhiteoutMessage', 'showMatchCall', 'showTextWindow']);
  // Las pantallas que aquí no se abren: así los casos de uso siguen por los menús sencillos.
  const missing = new Set<string>(['then', 'runMartBuy', 'runMartSell', 'runPokemonStorage']);
  const without = new Set<string>(answers.without ?? []);
  const renderer = new Proxy({}, {
    get: (_t, name) => {
      // Esta contesta en el momento, sin esperas.
      if (name === 'openRecap') return chosen[name];
      if (typeof name !== 'string' || without.has(name) || (missing.has(name) && !chosen[name])) return undefined;
      return async (...args: unknown[]) => {
        calls.push(name);
        if (calls.length > MAX_CALLS) throw new Error(`No acaba nunca: ${calls.slice(-6).join(', ')} (${said.slice(-2).join(' / ')})`);
        if (SPEAKING.has(name)) args.slice(0, 2).forEach(hear);
        return chosen[name]?.(...args);
      };
    },
  }) as IRendererPort;
  const songs: string[] = [];
  const audio = new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : async (id: string) => void (name === 'playMusic' && songs.push(id))) }) as IAudioPort;
  const random = new SeededRandom(seed);
  const { services, catalog } = await loadDomainServices(data, random);
  registerTexts('en', await data.getStrings());
  const publisher = new InMemoryEventPublisher();
  publisher.subscribeAll((e) => events.push(e));
  // El reloj no se para: hay esperas (la TV, las bayas, las llamadas) que se miden con él.
  let now = startTime.at;
  const clock = { now: () => (now += 10), isoNow: () => new Date(now).toISOString() };
  const app = createGameApplication({ renderer, audio, data, storage: new InMemorySaveStorage(), events: publisher, random, clock }, services);

  let over = false;
  chosen['softReset'] ??= async () => {
    over = true;
    throw new Error('Reinicio');
  };
  const dispatch = async (command: GameCommand): Promise<boolean> => {
    if (over) return true;
    const result = await app.commands.dispatch(command);
    if (over) return true;
    if (!result.ok && result.error.code === 'command.failed') throw new Error(`${command.type}: ${result.error.message}`);
    return result.ok;
  };
  const target = { side: 'opponent', slot: 0 } as const;
  /** Los ataques de un Pokémon, por orden: el que más daño hace a los de enfrente, primero. */
  const attacks = (mon: PokemonData, foes: readonly PokemonData[]): number[] => {
    const score = (i: number): number => {
      const move = catalog.moves.get(mon.moves[i]!.moveId);
      const foe = foes[0] ? catalog.species.get(foes[0].speciesId) : undefined;
      const stab = move && catalog.species.get(mon.speciesId)?.types.includes(move.type) ? 1.5 : 1;
      return move ? (move.power ?? 0) * stab * (foe ? catalog.typeChart.effectiveness(move.type, foe.types) : 1) : 0;
    };
    return mon.moves.flatMap((m, i) => (m.pp > 0 ? [i] : [])).sort((a, b) => score(b) - score(a));
  };
  /** Juega el combate en curso con el mejor ataque de cada uno; si cae, sale el primero que pueda. */
  const fight = async (): Promise<void> => {
    for (let turn = 0; app.session.mode === 'battle' && app.session.battle; turn++) {
      const battle = app.session.battle;
      if (battle.phase === 'finished') return;
      if (turn > MAX_TURNS) throw new Error(`El combate no acaba (${battle.phase})`);
      // La Poké Ball que se le puede lanzar al salvaje ya vencido, si la hay.
      if (battle.phase === 'awaiting_catch') {
        if (!(await dispatch({ type: 'battle.catch', itemId: 'poke_ball' as never }))) await dispatch({ type: 'battle.catch', itemId: null });
      } else if (battle.phase === 'awaiting_shift') await dispatch({ type: 'battle.shift', partyIndex: null });
      else if (battle.phase === 'awaiting_replacement' || battle.phase === 'awaiting_switch') {
        let sent = false;
        for (let i = 0; i < battle.sides.player.party.length && !sent; i++) sent = await dispatch({ type: 'battle.replace', partyIndex: i });
        if (!sent) throw new Error('Nadie puede salir a combatir');
      } else {
        const own = answers.turn?.(battle);
        if (own) {
          if (!(await dispatch({ type: 'battle.submit_actions', actions: own }))) throw new Error('No se acepta la acción');
          continue;
        }
        // Contra lo que no se puede atacar (el fantasma sin el Scope Silph), se huye.
        if (turn > 60 && battle.canEscape && (await dispatch({ type: 'battle.submit_actions', actions: [{ kind: 'run', actor: { side: 'player', slot: 0 } }] }))) continue;
        const actors = battle.sides.player.active.flatMap((active, slot) => {
          const mon = battle.sides.player.party.find((p) => p.uid === active?.pokemonUid);
          return mon && mon.currentHp > 0 && active?.vol?.['semi'] !== 'STATE_COMMANDER' ? [{ mon, actor: { side: 'player', slot } as const }] : [];
        });
        const foes = battle.sides.opponent.active.flatMap((active) => battle.sides.opponent.party.filter((p) => p.uid === active?.pokemonUid && p.currentHp > 0));
        // Se prueban por orden: puede que alguno esté anulado, o que el rival de delante ya no esté; al final, Forcejeo.
        const options = (n: number): BattleAction[] => actors.map(({ mon, actor }) => {
          const usable = attacks(mon, foes);
          return { kind: 'fight', actor, moveSlot: forcedMoveSlot(battle, actor) ?? (n >= 8 ? -1 : usable[Math.floor(n / 2) % Math.max(1, usable.length)] ?? -1), target: n % 2 === 0 ? target : { side: 'opponent', slot: 1 } } as BattleAction;
        });
        let done = false;
        for (let n = 0; n < 10 && !done; n++) done = await dispatch({ type: 'battle.submit_actions', actions: options(n) });
        if (!done) throw new Error(`No se acepta ningún ataque: ${JSON.stringify({ phase: battle.phase, format: battle.format, rules: battle.rules, actors: actors.map((a) => [a.mon.speciesId, a.actor.slot, a.mon.moves]), active: battle.sides.player.active, foe: battle.sides.opponent.active })}`);
      }
    }
  };
  const send = async (command: GameCommand): Promise<boolean> => {
    const ok = await dispatch(command);
    await fight();
    return ok;
  };
  const game: Game = {
    app, said, calls, songs, events, send,
    wait: (minutes) => void (now += minutes * 60_000),
    get over() {
      return over;
    },
    moveTo: async (name, spot, patch = {}) => {
      const base = readSave(name) as { player: Record<string, unknown> };
      await send({ type: 'game.import_save', slot: 'x', data: { ...base, player: { ...base.player, movementMode: 'walk', ...patch, location: spot } } });
      await send({ type: 'game.load', slot: 'x' });
    },
    walk: async (...directions) => {
      for (const direction of directions) await send({ type: 'player.move', direction, running: false });
    },
    goTo: async (x, y) => {
      for (let tries = 0; tries < 200; tries++) {
        const { mapId, position } = app.session.requirePlayer().data.location;
        if (position.x === x && position.y === y) return true;
        const direction = firstStep(app, x, y);
        if (!direction) return false;
        await game.walk(direction);
        if (over || app.session.requirePlayer().data.location.mapId !== mapId) return true;
      }
      return false;
    },
    goTo1: async (x, y) => {
      const direction = firstStep(app, x, y);
      if (direction) await game.walk(direction);
    },
    at: () => {
      const { mapId, position } = app.session.requirePlayer().data.location;
      return `${String(mapId)} ${position.x},${position.y}`;
    },
  };
  if (save) {
    if (!(await dispatch({ type: 'game.import_save', slot: 'e2e', data: readSave(save) }))) throw new Error(`No se importa ${save}`);
    if (!(await send({ type: 'game.load', slot: 'e2e' }))) throw new Error(`No se carga ${save}`);
  }
  return game;
};

/** Textos que se han quedado sin rellenar: una clave sin traducir ("pc.algo", "Ruta_Text_Algo") o una variable del original. */
export const badTexts = (said: readonly string[]): string[] => said.filter((t) => /^[a-z_]+(\.\w+)+$|_Text_/.test(t) || /\{(?:STR_VAR|DYNAMIC|B_\w+|PLAYER|RIVAL)|\bg?s?Text_\w+|undefined|\[object|NaN/.test(t));

/** Deja respirar a Vitest en los recorridos largos: sin esto su proceso deja de contestar y da la tanda por fallida. */
export const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
