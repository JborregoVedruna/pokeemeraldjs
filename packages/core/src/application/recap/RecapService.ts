import type { BattleState } from '../../domain/battle/BattleTypes';
import type { GameConfig } from '../../domain/config/GameConfig';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import type { Item } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { addWild, placeLeft, placeLine, type RecapConfig, type RecapLine, type RecapScene, type RecapStage, type RecapStep, type RecapWilds } from '../../domain/recap/Recap';
import {
  addTrade, arrivedLine, boughtLine, boxesLine, fieldMoveLine, gaveItemLine, groupLine, pcItemLine, reorderLine, restedLine, soldLine, storyItemLine, tookItemLine, trainerLines, usedItemLine, type RecapTrade,
} from '../../domain/recap/RecapLines';
import type { MovementStep } from '../../domain/scripting/Movement';
import { boxName } from '../../domain/storage/PokemonStorage';
import type { TrainerId } from '../../domain/trainer/Trainer';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/**
 * Cuándo puede empezar una escena con algo: siempre, nunca (solo se cuenta si ya se está grabando), tras pasarse el juego o cuando el juego deja
 * contar los objetos (ShouldRegisterEvent_HandlePartyActions).
 */
type Opens = 'always' | 'never' | 'cleared' | 'items';

/** Una escena mientras se graba. */
interface Recording {
  readonly stage: RecapStage;
  readonly steps: RecapStep[];
}

const FRAME_MS = 1000 / 60;
/** Lo que se espera como mucho entre una cosa y la siguiente: en el original se repite el rato entero. */
const LONGEST_WAIT = 120;
/** Lo que se graba de lo que se enseña en el mapa. */
const SHOWN = /^(player\.(turned|moved|blocked|jumped_ledge|surf_mounted|surf_dismounted|slid|bike_changed)|object\.pushed)$/;

/**
 * Graba lo último que se ha hecho para contarlo al continuar la partida (quest_log.c y quest_log_events.c). Lo que se cuenta y lo que no lo
 * decide cada juego (`GameConfig.recap`); sin eso, no hace nada.
 */
export class RecapService {
  private game: GameConfig | null = null;
  private list: Recording[] = [];
  /** La que se graba ahora. */
  private scene: Recording | null = null;
  /** Los salvajes que se están sumando: en qué escena y en qué paso. */
  private wilds: { readonly scene: Recording; readonly index: number } | null = null;
  /** Cuándo empezó lo último grabado. */
  private last = 0;
  /** El sitio del que se está saliendo, y el último que se contó. */
  private leaving: string | null = null;
  private left: string | null = null;
  private played = false;
  /** Se está haciendo algo que se contará entero al acabar: mientras, no se graba. */
  private held = false;
  /** Las llegadas que ya se conocían. */
  private known = new Set<string>();
  /** El combate que acaba de terminar, hasta que se vuelve al mapa. */
  private fought: { readonly state: BattleState; readonly outcome: string; readonly trainer: string | null } | null = null;
  private trades: { bought: RecapTrade | null; sold: RecapTrade | null } = { bought: null, sold: null };

  constructor(private readonly session: GameSession, private readonly data: Pick<IDataRepositoryPort, 'getGameConfig' | 'getTrainer'>, private readonly clock: Pick<IClockPort, 'now'>) {
    void data.getGameConfig().then((config) => (this.game = config), () => undefined);
  }

  /** Las reglas del juego; `null`, si no tiene resumen. */
  private get config(): RecapConfig | null {
    return this.game?.recap ?? null;
  }

  /** Lo grabado, para guardarlo con la partida. Lo que se estaba grabando acaba aquí (QuestLog_CutRecording). */
  scenes(): readonly RecapScene[] {
    this.finish();
    return this.list.map(({ stage, steps }) => ({ stage, steps: [...steps] }));
  }

  /** Empieza de cero con las escenas de la partida que se ha cargado (o ninguna). */
  reset(): void {
    this.list = (this.session.player?.data.recap ?? []).map((s) => ({ stage: s.stage, steps: [...s.steps] }));
    this.scene = null;
    this.wilds = null;
    this.leaving = null;
    this.left = null;
    this.played = false;
    this.held = false;
    this.fought = null;
    this.trades = { bought: null, sold: null };
    this.known = new Set(this.arrivals());
  }

  /** La misma pantalla, apuntando lo que se mueve en el mapa mientras se graba. */
  tap(renderer: IRendererPort): IRendererPort {
    const shown = {
      play: (event: DomainEvent): Promise<void> => {
        this.saw(event);
        return renderer.play(event);
      },
      playSequence: (events: readonly DomainEvent[]): Promise<void> => {
        for (const event of events) this.saw(event);
        return renderer.playSequence(events);
      },
      moveObject: (target: 'player' | number, steps: readonly MovementStep[]): Promise<void> => {
        if (this.session.mode === 'overworld' && !this.held) this.add({ kind: 'object', target, steps });
        return renderer.moveObject(target, steps);
      },
    } as const;
    return new Proxy(renderer, {
      get: (target, name) => {
        if (name in shown) return shown[name as keyof typeof shown];
        const value = Reflect.get(target, name, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  }

  /**
   * Hace algo que se cuenta sin enseñar cómo pasa (los viajes y los movimientos fuera de combate) y, si `tell` no lo impide, lo cuenta donde
   * empezó; ahí acaba la escena (STEP_RECORDING_MODE_DISABLED).
   * @param tell Qué se cuenta, con dónde se estaba; no se llama si lo que se hace falla.
   */
  async during<T extends { readonly ok: boolean }>(act: () => Promise<T>, tell: (before: RecapStage) => void): Promise<T> {
    if (!this.config || !this.session.currentMap) return act();
    const before = this.stage();
    this.held = true;
    const result = await act().finally(() => (this.held = false));
    if (result.ok) tell(before);
    return result;
  }

  // ------------------------------------------------------------------ lo que pasa

  /** Dos del equipo se han cambiado de sitio. */
  reordered(a: PokemonData, b: PokemonData): void {
    this.tell('cleared', [reorderLine(this.player, a, b)]);
  }

  /** Se ha usado un objeto. Con `from`, uno que lleva a otra parte: se cuenta donde se usó y ahí acaba la escena. */
  usedItem(item: Item, target?: PokemonData, forgot?: string, from?: RecapStage): void {
    this.tell('items', [usedItemLine(this.player, item, from?.map ?? this.map, target, forgot)], from);
  }

  /** Se le ha dado un objeto a un Pokémon, y llevaba ese otro. */
  gaveItem(mon: PokemonData, item: string, taken: string | null, from: 'party' | 'bag' | 'pc'): void {
    this.tell('items', [gaveItemLine(this.player, mon, item, taken, from)]);
  }

  /** Se le ha quitado un objeto a un Pokémon. */
  tookItem(mon: PokemonData, item: string): void {
    this.tell('items', [tookItemLine(mon, item)]);
  }

  /** Se ha curado al equipo en un Centro. */
  rested(): void {
    this.tell('never', [restedLine()]);
  }

  /** Un objeto guardado en el PC, o sacado de él. */
  movedItem(item: string, stored: boolean): void {
    this.tell('always', [pcItemLine(this.player, item, stored)]);
  }

  /** Un Pokémon ha cambiado de sitio en el PC. `null`: el equipo. */
  movedMon(mon: PokemonData, from: number | null, to: number | null, swapped: PokemonData | null = null): void {
    const line = boxesLine(mon, from, to, swapped, (box) => boxName(this.player, box));
    if (line) this.tell(from === null || to === null ? 'items' : 'always', [line]);
  }

  /** Se han movido varios de golpe. */
  movedGroup(from: number, to: number): void {
    this.tell('always', [groupLine(from, to, (box) => boxName(this.player, box))]);
  }

  /** Un movimiento usado fuera de combate: acaba la escena. */
  usedFieldMove(mon: PokemonData, move: string, from: RecapStage): void {
    // Excavar cuenta de dónde se sale; Vuelo y Teletransporte, adónde se llega.
    const line = this.config ? fieldMoveLine(this.config, mon, move, move === 'FIELD_MOVE_DIG' ? from.map : this.map) : null;
    if (line) this.tell('never', [line], from);
  }

  /** Una compra o una venta: se cuentan todas juntas al salir de la tienda. */
  traded(what: 'bought' | 'sold', item: string, quantity: number, price: number): void {
    this.trades = { ...this.trades, [what]: addTrade(this.trades[what], item, quantity, price) };
  }

  /** Se sale de la tienda. */
  leftShop(): void {
    const { bought, sold } = this.trades;
    this.trades = { bought: null, sold: null };
    if (bought) this.tell('always', [boughtLine(this.map, bought)]);
    if (sold) this.tell('always', [soldLine(this.player, this.map, sold)]);
  }

  /** Se ha jugado a las tragaperras. */
  playedSlots(): void {
    this.played = true;
  }

  /** Se ha conseguido un objeto: solo se cuentan los de la historia, y solo si no se está grabando ya. */
  obtained(item: string): void {
    const story = this.config?.storyItems.find((s) => s.item === item);
    if (!story || this.scene || (story.map && story.map !== this.map)) return;
    this.tell('always', [storyItemLine(this.player, this.map, item)]);
  }

  /** Un combate ha terminado. Se cuenta al volver al mapa (`backFromBattle`). */
  battleEnded(state: BattleState, outcome: string): void {
    const trainer = this.session.pendingTrainerBattle;
    const own = trainer && !trainer.frontier && !trainer.facility;
    this.fought = (outcome === 'win' || outcome === 'caught') && (own || state.kind === 'wild') ? { state, outcome, trainer: own ? trainer.trainerId : null } : null;
    // Perder corta lo que se estaba grabando.
    if (outcome === 'lose') this.finish();
  }

  /** Se ha vuelto al mapa tras un combate (TrySetQuestLogBattleEvent). */
  async backFromBattle(): Promise<void> {
    const { fought, config, game } = this;
    this.fought = null;
    if (!fought || !config || !game) return;
    if (fought.trainer === null) return this.metWild(config, String(fought.state.sides.opponent.party[0]?.speciesId ?? ''), fought.outcome === 'caught');
    const trainer = await this.data.getTrainer(fought.trainer as TrainerId).catch(() => null);
    if (!trainer) return;
    const { leader, elite, champion, story } = config.classes;
    const opens = [leader, elite, champion, ...story].includes(trainer.trainerClass) ? 'always' : 'cleared';
    this.tell(opens, trainerLines({ rivalName: game.rivalName, recap: config }, this.player, this.map, trainer, fought.state));
    this.finish();
  }

  /** Se ha cambiado de mapa. */
  changedMap(from: string, to: string): void {
    const { config } = this;
    if (!config) return;
    if (this.held) {
      this.leaving = null;
      this.known = new Set(this.arrivals());
      return;
    }
    if (config.quietMaps.includes(to)) return this.finish();
    if (this.scene) this.add({ kind: 'map', stage: this.stage() });
    if (config.places.some((p) => p.inside === from)) this.leaving = from;
    const place = this.leaving === null ? null : placeLeft(config.places, this.leaving, to);
    if (place) this.leftPlace(place);
    const known = this.arrivals();
    if (known.some((flag) => !this.known.has(flag))) this.tell('always', [arrivedLine(to)]);
    this.known = new Set(known);
  }

  // ------------------------------------------------------------------ cómo se graba

  /** Se ha salido de un sitio. Dos veces seguidas del mismo no abren otra escena. */
  private leftPlace(place: RecapConfig['places'][number]): void {
    this.leaving = null;
    const { played } = this;
    this.played = false;
    if (place.afterSlots && !played) return;
    const id = `${place.inside}>${place.outside}`;
    const again = !this.scene && this.left === id;
    if (!again) this.tell('always', [placeLine(place, this.player)]);
    this.left = id;
  }

  /** Un salvaje vencido o capturado: se suma a los anteriores mientras no pase otra cosa. */
  private metWild(config: RecapConfig, species: string, caught: boolean): void {
    if (config.quietSpecies.includes(species) || config.quietMaps.includes(this.map)) return;
    const { wilds } = this;
    const step = wilds?.scene.steps[wilds.index];
    if (wilds && step?.kind === 'wilds') {
      wilds.scene.steps[wilds.index] = { ...step, wilds: { ...addWild(step.wilds, species, caught), map: this.map } };
      return;
    }
    if (!this.open('cleared')) return;
    const none: RecapWilds = { map: this.map, defeated: null, defeats: 0, caught: null, catches: 0 };
    const { scene } = this;
    this.left = null;
    this.add({ kind: 'wilds', wilds: addWild(none, species, caught) }, true);
    if (scene) this.wilds = { scene, index: scene.steps.length - 1 };
  }

  /** Cuenta algo, si se puede: en la escena que se graba o abriendo otra. Con `from` (`during`), donde se empezó, y ahí acaba la escena. */
  private tell(opens: Opens, lines: readonly RecapLine[], from?: RecapStage): void {
    const { config } = this;
    if (!config || config.quietMaps.includes(from?.map ?? this.map) || !this.open(opens, from)) return;
    this.wilds = null;
    this.left = null;
    for (const line of lines) this.add({ kind: 'line', line }, true);
    if (from) this.finish();
  }

  /** Abre una escena si no la hay y eso puede empezarla. Devuelve si se está grabando. */
  private open(opens: Opens, from?: RecapStage): boolean {
    if (this.scene) return true;
    const { config, player } = this;
    if (!config || opens === 'never' || (opens === 'cleared' && !player.hasFlag(config.clearFlag)) || (opens === 'items' && !player.hasFlag(config.itemsFlag))) return false;
    this.scene = { stage: from ?? this.stage(), steps: [] };
    this.wilds = null;
    this.list = [...this.list, this.scene].slice(-config.scenes);
    this.last = this.clock.now();
    return true;
  }

  /** Acaba la escena que se graba. */
  private finish(): void {
    this.scene = null;
  }

  /** Apunta algo que se ha visto en el mapa. */
  private saw(event: DomainEvent): void {
    if (!this.held && SHOWN.test(event.type)) this.add({ kind: 'player', event });
  }

  /** Añade algo a la escena; si se llena, acaba. `whole`: aunque ya no quepa (las frases que van juntas). */
  private add(step: RecapStep extends infer S ? (S extends RecapStep ? Omit<S, 'after'> : never) : never, whole = false): void {
    const { scene, config } = this;
    if (!scene || !config) return;
    const now = this.clock.now();
    const after = Math.max(0, Math.min(LONGEST_WAIT, Math.round((now - this.last) / FRAME_MS)));
    this.last = now;
    scene.steps.push({ ...step, after } as RecapStep);
    if (!whole && scene.steps.length >= config.steps) this.finish();
  }

  /** Cómo está ahora el mapa. */
  private stage(): RecapStage {
    const { player, session } = this;
    const { x, y } = player.position;
    const tiles = [...session.tileOverrides.values()];
    return {
      map: this.map, at: { x, y }, facing: player.facing, mode: player.data.movementMode,
      actors: [...session.objects].flatMap(([id, o]) => (o.visible ? [{ id, x: o.x, y: o.y, facing: o.facing }] : [])),
      ...(tiles.length > 0 ? { tiles } : {}),
      ...(session.weather !== 'none' ? { weather: session.weather } : {}),
      ...(session.flashLevel > 0 ? { flash: session.flashLevel } : {}),
    };
  }

  /** Las flags de llegada que ya están puestas. */
  private arrivals(): readonly string[] {
    const player = this.session.player;
    return (this.config?.arrivals ?? []).filter((flag) => player?.hasFlag(flag));
  }

  /** El jugador. */
  private get player(): PlayerState {
    return this.session.requirePlayer();
  }

  /** El mapa en el que se está. */
  private get map(): string {
    return String(this.session.currentMap?.id ?? '');
  }
}
