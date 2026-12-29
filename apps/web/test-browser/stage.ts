import { EMPTY_GAME_CONFIG, GbaText, VirtualPad, getOptions, runGame, setOptions, type BattleState, type FeatureConfig, type GameDefinition, type PadButton, type RunningGame } from '@pokejs/pokeengine';
import { loadEmeraldGame } from '@pokejs/pokeemerald';
import { loadFireRedGame } from '@pokejs/pokefirered';
import { loadHeartGoldGame } from '@pokejs/pokeheartgold';

/** El juego entero en el navegador, con su pantalla de verdad y el tiempo en manos de la prueba. */
export interface Stage extends RunningGame {
  /** Los errores que se han escrito en la consola. */
  readonly errors: string[];
  /** Avanza esos fotogramas, tan deprisa como se pueda. */
  run(frames: number): Promise<void>;
  /** Avanza hasta que se cumpla; falla si no pasa en esos fotogramas. */
  until(what: string, test: () => unknown, frames?: number): Promise<void>;
  /** Pulsa botones del mando, uno tras otro. */
  press(...buttons: PadButton[]): Promise<void>;
  /** Todo lo escrito en la pantalla. */
  texts(): string[];
  /** Lo mismo, con dónde está cada texto: de lo que está más al fondo a lo que está encima. */
  labels(): readonly Label[];
  /** Juega al azar (con semilla) esos fotogramas, con los botones que se digan. */
  explore(frames: number, seed?: number, buttons?: readonly PadButton[]): Promise<void>;
  /** Cierra menús, textos y combates hasta volver al mapa. */
  backToMap(): Promise<void>;
  /** Espera a que lo pedido acabe, sin parar el juego. */
  finish<T>(what: string, promise: Promise<T>, frames?: number): Promise<T>;
  destroy(): void;
}

/** Un texto de la pantalla. */
export interface Label { readonly text: string; readonly x: number; readonly y: number }

const saves = import.meta.glob('../../../packages/pokeemerald/saves/*.json', { import: 'default' });
/** Las de HeartGold se piden con `johto/` delante. */
const johtoSaves = import.meta.glob('../../../packages/pokeheartgold/saves/*.json', { import: 'default' });
export const saveNames = Object.keys(saves).map((f) => f.split('/').pop()!.replace('.json', '')).sort();
/** Una partida de prueba por su nombre. */
export const readSave = async (name: string): Promise<{ player: Record<string, unknown> }> => {
  const load = name.startsWith('johto/') ? johtoSaves[`../../../packages/pokeheartgold/saves/${name.slice(6)}.json`] : saves[`../../../packages/pokeemerald/saves/${name}.json`];
  if (!load) throw new Error(`No existe la partida ${name}`);
  return structuredClone(await load()) as { player: Record<string, unknown> };
};

export interface StageOptions {
  readonly save?: string;
  /** Lo que se cambia de la partida (equipo, flags…). */
  readonly player?: (player: Record<string, unknown>) => Record<string, unknown>;
  readonly at?: readonly [mapId: string, x: number, y: number, facing?: string];
  readonly features?: FeatureConfig;
  readonly firered?: boolean;
  /** Con HeartGold. */
  readonly heartgold?: boolean;
  readonly game?: GameDefinition;
}
void EMPTY_GAME_CONFIG;

/** El tiempo del juego, en milisegundos: también el del sonido, para que una fanfarria no dure de verdad. */
let clock = 100_000;
// Phaser mide las transiciones con la hora del dispositivo: mientras hay juego, es la suya.
const realNow = Date.now.bind(Date);
const started = realNow();
let playing = 0;
Date.now = () => (playing > 0 ? started + Math.floor(clock) : realNow());
const realPerformance = performance.now.bind(performance);
performance.now = () => (playing > 0 ? clock : realPerformance());
/** Lo que se repite cada cierto tiempo (el sintetizador): va con el reloj del juego. */
const intervals = new Map<number, { readonly fn: () => void; readonly every: number; next: number }>();
let intervalId = 1_000_000;
const realSetInterval = window.setInterval.bind(window);
const realClearInterval = window.clearInterval.bind(window);
window.setInterval = ((fn: () => void, every = 0) => {
  if (playing === 0) return realSetInterval(fn, every);
  intervals.set(++intervalId, { fn, every, next: clock + every });
  return intervalId;
}) as typeof window.setInterval;
window.clearInterval = ((id: number) => (intervals.delete(id) ? undefined : realClearInterval(id))) as typeof window.clearInterval;
const runIntervals = (): void => {
  for (const timer of [...intervals.values()]) if (clock >= timer.next) { timer.next = clock + timer.every; timer.fn(); }
};
Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { configurable: true, get: () => clock / 1000 });
/** Lo que suena, con la hora del juego a la que se acaba: de verdad no suena nada. */
const sounding = new Map<AudioScheduledSourceNode, number>();
const startSound = function start(this: AudioScheduledSourceNode, when = 0): void {
  const { buffer, loop, detune } = this as Partial<AudioBufferSourceNode>;
  const length = buffer && !loop ? (buffer.duration * 1000) / 2 ** ((detune?.value ?? 0) / 1200) : Infinity;
  sounding.set(this, Math.max(when * 1000, clock) + length);
};
AudioScheduledSourceNode.prototype.start = startSound;
AudioBufferSourceNode.prototype.start = startSound;
AudioScheduledSourceNode.prototype.stop = function stop(this: AudioScheduledSourceNode, when = 0): void {
  const end = sounding.get(this);
  // A lo que ya se ha acabado no hay que pararlo.
  if (end !== undefined) sounding.set(this, Math.min(end, Math.max(when * 1000, clock)));
};
const endSounds = (): void => {
  for (const [node, end] of sounding) if (clock >= end) { sounding.delete(node); node.dispatchEvent(new Event('ended')); }
};
// Sin nadie que elija un fichero, es como si se cancelara.
HTMLInputElement.prototype.click = function click(this: HTMLInputElement) { setTimeout(() => this.dispatchEvent(new Event('cancel'))); };

// Los ficheros de pruebas van a la vez y en la misma página: cada uno, con sus propias partidas guardadas.
const own = Math.random().toString(36).slice(2);
const openDatabase = indexedDB.open.bind(indexedDB);
indexedDB.open = (name, version) => openDatabase(`${name}-${own}`, version);
/** Lo que se está leyendo de la red o descifrando ahora mismo: va a su ritmo y el juego lo espera. */
let fetching = 0;
const waited = async <T>(work: Promise<T>): Promise<T> => {
  fetching++;
  try { return await work; } finally { fetching--; }
};
const realFetch = window.fetch.bind(window);
window.fetch = async (...args) => {
  const response = await waited(realFetch(...args));
  for (const how of ['json', 'text', 'arrayBuffer', 'blob'] as const) {
    const read = response[how].bind(response) as () => Promise<never>;
    response[how] = () => waited(read());
  }
  return response;
};
const realDecode = BaseAudioContext.prototype.decodeAudioData;
BaseAudioContext.prototype.decodeAudioData = function decode(this: BaseAudioContext, ...args) { return waited(realDecode.apply(this, args)); };

const nextTask = (): Promise<void> => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(); }; c.port2.postMessage(0); });

/**
 * Un combate jugado al azar puede no acabar nunca (quien solo tiene Contoneo no hace daño): a los rivales les queda 1 PS y a los propios, un ataque
 * que siempre acierta. Solo para volver al mapa cuando ya se ha jugado un rato.
 */
const shorten = (session: { battle: BattleState | null }): void => {
  const battle = session.battle;
  if (!battle) return;
  const { player, opponent } = battle.sides;
  session.battle = {
    ...battle,
    sides: {
      ...battle.sides,
      player: { ...player, party: player.party.map((m) => ({ ...m, moves: m.moves.map(() => ({ moveId: 'swift' as never, pp: 20, ppUps: 0 })) })) },
      opponent: { ...opponent, party: opponent.party.map((m) => ({ ...m, currentHp: Math.min(m.currentHp, 1) })) },
    },
  } as BattleState;
};

/** Pone en marcha el juego. Sin partida, se queda en el título. */
export const startStage = async (options: StageOptions = {}): Promise<Stage> => {
  const errors: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { errors.push(args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')); original(...args); };
  let save: unknown;
  if (options.save) {
    const read = await readSave(options.save);
    const [mapId, x, y, facing] = options.at ?? [];
    const player = { ...read.player, ...(mapId ? { location: { mapId, position: { x, y }, facing: facing ?? 'down' } } : {}) };
    save = { ...read, player: options.player ? options.player(player) : player };
  }
  const parent = document.createElement('div');
  parent.style.cssText = 'width:480px;height:320px';
  document.body.append(parent);
  setOptions({ ...getOptions(), textSpeed: 'fast' } as never);
  const pad = new VirtualPad();
  let stage: RunningGame | null = null;
  let time = 0;
  let drawn = 0;
  /** El juego ha vuelto al título (al acabar los créditos). */
  let over = false;
  const running = runGame({
    parent, pad, baseUrl: options.heartgold ? '/heartgold/' : options.firered ? '/firered/' : '/', game: options.game ?? (options.heartgold ? loadHeartGoldGame : options.firered ? loadFireRedGame : loadEmeraldGame),
    ...(options.features ? { features: options.features } : {}), ...(save !== undefined ? { save } : {}),
    onReset: () => (over = true),
    onReady: (ready) => { stage = ready; ready.phaser.loop.stop(); time = performance.now(); playing++; },
  });
  running.catch((e: unknown) => errors.push(String(e)));
  while (!stage && errors.length === 0) await new Promise((r) => setTimeout(r, 10));
  if (!stage) throw new Error(errors.join('\n'));
  const { app, phaser } = stage as RunningGame;
  // Con muchos ficheros, Phaser pide los siguientes en el fotograma de después: solo se espera a los que ya están en camino.
  const loading = (): boolean => phaser.scene.getScenes(true).some(({ load }) => load.isLoading() && load.inflight.size + load.queue.size > 0);
  const run = async (count: number): Promise<void> => {
    for (let i = 0; i < count; i++) {
      time += 1000 / 60;
      clock += 1000 / 60;
      runIntervals();
      endSounds();
      // Se dibuja uno de cada veinte: lo que tarda es dibujar.
      if (++drawn % 20 === 0) phaser.step(time, 1000 / 60);
      else phaser.headlessStep(time, 1000 / 60);
      await nextTask();
      // Lo que se carga por la red va con su propio reloj: el juego espera.
      for (let n = 0; n < 5000 && (fetching > 0 || loading()); n++) await new Promise((r) => setTimeout(r, 2));
    }
  };
  const until = async (what: string, test: () => unknown, limit = 6000): Promise<void> => {
    for (let i = 0; i < limit; i++) {
      if (test()) return;
      await run(1);
    }
    throw new Error(`No ha pasado: ${what}. En pantalla: ${texts().join(' / ')}. Errores: ${errors.join('\n')}`);
  };
  const labels = (): readonly Label[] => phaser.scene.getScenes(true).flatMap((scene) => {
    const read = (list: readonly unknown[], depth: number): (Label & { readonly depth: number })[] => list.flatMap((o) => {
      const { visible, list: inner, depth: own } = o as { visible?: boolean; list?: unknown[]; depth: number };
      if (visible === false) return [];
      if (o instanceof GbaText) return o.text ? [{ text: o.text, x: o.x, y: o.y, depth: depth + own }] : [];
      return inner ? read(inner, depth + own) : [];
    });
    return scene.cameras.main.visible ? read(scene.children.list, 0).sort((a, b) => a.depth - b.depth) : [];
  });
  const texts = (): string[] => labels().map((l) => l.text);
  const press = async (...buttons: PadButton[]): Promise<void> => {
    for (const b of buttons) { pad.press(b); await run(3); pad.release(b); await run(6); }
  };
  const explore = async (count: number, seed = 1, buttons: readonly PadButton[] = ['a', 'a', 'a', 'b', 'up', 'down', 'left', 'right', 'start', 'select', 'l', 'r']): Promise<void> => {
    let state = seed;
    const next = (max: number): number => {
      state = (Math.imul(state, 1103515245) + 24691) >>> 0;
      return (state >>> 16) % max;
    };
    for (let used = 0; used < count;) {
      const button = buttons[next(buttons.length)]!;
      const hold = 2 + next(6);
      const wait = 4 + next(14);
      pad.press(button);
      await run(hold);
      pad.release(button);
      await run(wait);
      used += hold + wait;
    }
  };
  const backToMap = async (): Promise<void> => {
    const free = (): boolean => over || (app.session.mode === 'overworld' && !phaser.scene.isActive('MenuScene') && !phaser.scene.isActive('EvolutionScene') && !(app.commands as { busy?: boolean }).busy);
    let last = '';
    let same = 0;
    let state = 1;
    for (let i = 0; i < 6000; i++) {
      if (free()) {
        await run(30);
        if (free()) return;
      }
      if (i % 40 === 39) shorten(app.session);
      const seen = texts().join('|');
      same = seen === last ? same + 1 : 0;
      last = seen;
      state = (Math.imul(state, 1103515245) + 24691) >>> 0;
      // En un combate se ataca y, en lo demás, B cierra; de vez en cuando, otro botón: así se sale de un menú que siempre lleva al mismo sitio.
      const buttons = app.session.mode === 'battle' ? (['a', 'a', 'a', 'a', 'down', 'a', 'up', 'b'] as const) : (['b', 'b', 'b', 'a', 'b', 'start', 'b', 'down'] as const);
      await press(buttons[(state >>> 16) % buttons.length]!);
      if (seen === '' || same > 6) await run(60);
    }
    throw new Error(`No se puede volver al mapa. En pantalla: ${texts().join(' / ')}`);
  };
  const finish = async <T>(what: string, promise: Promise<T>, limit?: number): Promise<T> => {
    let done = false;
    let value!: T;
    promise.then((v) => { value = v; done = true; }, (e: unknown) => { errors.push(String(e)); done = true; });
    await until(what, () => done, limit);
    return value;
  };
  const out: Stage = { app, phaser, pad, errors, run, until, press, texts, labels, explore, backToMap, finish, destroy: () => { if (!parent.isConnected) return; playing--; console.error = original; phaser.destroy(true); parent.remove(); } };
  if (save !== undefined) await until('empieza la partida', () => app.session.currentMap && phaser.scene.isActive('OverworldScene'));
  return out;
};
