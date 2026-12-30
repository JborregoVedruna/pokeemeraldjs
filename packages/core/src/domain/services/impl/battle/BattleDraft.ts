import { disguisedAs, ILLUSION } from '../../../battle/Illusion';
import { coachAfter } from './Coach';
import type { ActiveBattler, BattleId, BattleOutcome, BattlePhase, BattlerRef, BattleSide, BattleState, SideConditions, SideId } from '../../../battle/BattleTypes';
import type { WeatherState } from '../../../battle/Weather';
import type { BattleAnim, DomainEvent } from '../../../events/DomainEvent';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import { durationKeys } from '../../../battle/BattleInfo';
import { NEUTRAL_STAGES } from '../../../pokemon/Stats';
import type { VolatileStatus } from '../../../pokemon/StatusCondition';
import { canBattle } from '../../../pokemon/PokemonInstance';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type MoveAnimationEvent = Extract<DomainEvent, { type: 'battle.move_animation' }>;

/** Textos de un movimiento que no llega a hacer nada: no se anima. */
const MOVE_FAILED: ReadonlySet<string> = new Set([
  'STRINGID_BUTITFAILED', 'but_it_failed', 'doesnt_affect', 'no_target', 'hp_full', 'protected', 'item_no_effect', 'move_not_implemented', 'STRINGID_ITDOESNTAFFECT', 'STRINGID_PKMNPROTECTEDBYMIST', 'STRINGID_PKMNUSEDSAFEGUARD',
  'STRINGID_PKMNHASSUBSTITUTE', 'STRINGID_TOOWEAKFORSUBSTITUTE', 'STRINGID_PKMNALREADYCONFUSED', 'STRINGID_PKMNIGNOREDX', 'STRINGID_PKMNSXMADEITINEFFECTIVE', 'STRINGID_PKMNSXPREVENTSYLOSS', 'STRINGID_PKMNPREVENTSUSAGE',
  'STRINGID_PKMNAVOIDEDATTACK', 'STRINGID_PKMNANCHORSITSELFWITH', 'STRINGID_PSYCHICTERRAINPREVENTS', 'STRINGID_PKMNPREVENTEDFROMHEALING', 'STRINGID_HEALBLOCKPREVENTSUSAGE', 'STRINGID_PKMNSTATUSNORMAL',
]);
/** Textos que solo salen si el golpe ha llegado. */
const HIT_TEXTS: ReadonlySet<string> = new Set(['STRINGID_SUBSTITUTEDAMAGED', 'STRINGID_PKMNENDUREDHIT', 'STRINGID_PKMNDISGUISEWASBUSTED']);

/** El otro lado del combate. */
export const opponentOf = (side: SideId): SideId => (side === 'player' ? 'opponent' : 'player');
/** Un combatiente como texto, para usarlo de clave. */
export const refKey = (ref: BattlerRef): string => `${ref.side}:${ref.slot}`;

/** Un Pokémon recién salido: sin cambios de características ni efectos. */
export const freshBattler = (uid: PokemonUid): ActiveBattler => ({
  pokemonUid: uid,
  stages: NEUTRAL_STAGES,
  volatiles: [],
  turnsOnField: 0,
  lastMoveId: null,
});

/**
 * Copia de trabajo mutable de un BattleState durante una transición.
 * El motor la modifica y al final la congela en un nuevo BattleState inmutable.
 */
export class BattleDraft {
  readonly id: BattleId;
  phase: BattlePhase;
  turn: number;
  weather: WeatherState;
  escapeAttempts: number;
  outcome: BattleOutcome | null;
  readonly parties: Record<SideId, PokemonData[]>;
  readonly active: Record<SideId, (ActiveBattler | null)[]>;
  /** Condiciones de cada lado (pantallas, púas…), modificables durante la transición. */
  readonly conditions: Record<SideId, SideConditions>;
  /** Lo que ha elegido cada combatiente este turno (Golpe Bajo, Puño Certero, Yo Primero). */
  readonly planned = new Map<string, { readonly kind: string; readonly moveId?: string }>();
  readonly participants: Record<string, PokemonUid[]>;
  readonly events: DomainEvent[] = [];
  /** Combatientes que ya han actuado este turno (para Retroceso). */
  readonly acted = new Set<string>();
  /** Combatientes a los que la Garra Rápida ha adelantado este turno (para su aviso). */
  readonly quickClaw = new Set<string>();
  /** Datos del campo que duran entre turnos (Deseo, Premonición, Día de Pago, último movimiento usado…). */
  readonly field: Record<string, number | string>;
  /** Señuelo / Polvo Ira de este turno, por lado. */
  readonly followMe: Partial<Record<SideId, BattlerRef>> = {};
  /** Rugido / Remolino / Cola Dragón contra un entrenador: quién sale a la fuerza. */
  forcedSwitch: { readonly ref: BattlerRef; readonly uid: PokemonUid } | null = null;
  /** Rugido / Teletransporte en un combate salvaje: se acaba. */
  forcedEnd: 'fled' | 'opponent_fled' | null = null;
  /** Ida y Vuelta, Relevo, Última Palabra…: quién se retira al acabar el movimiento (y qué pasa al que entra). */
  switchOut: { readonly ref: BattlerRef; readonly batonPass: boolean; readonly shedTail: boolean } | null = null;
  /** Otros que se retiran por el mismo movimiento: los demás con Retirada, o quien ataca con Ida y Vuelta (reglas de Champions). */
  moreSwitchOuts: { readonly ref: BattlerRef; readonly batonPass: boolean; readonly shedTail: boolean }[] = [];
  /** Con Retirada o Huida que han bajado de la mitad por el movimiento en marcha; se resuelve al acabarlo. */
  emergencies: BattlerRef[] = [];
  /** Los que aún tienen que usar un movimiento este turno, por orden. */
  upcoming: readonly BattlerRef[] = [];
  /** Cede Paso (el objetivo actúa ahora) y Último Lugar (al final). */
  reorder: { readonly ref: BattlerRef; readonly to: 'next' | 'last' } | null = null;
  /** Cambio Banda: el lado cuyos dos Pokémon se acaban de cambiar de sitio. */
  swapped: SideId | null = null;
  /** Turno a medias (fase awaiting_switch). */
  pending: BattleState['pending'] | null;

  constructor(private readonly base: BattleState) {
    this.id = base.id;
    this.phase = base.phase;
    this.turn = base.turn;
    this.weather = base.weather;
    this.escapeAttempts = base.escapeAttempts;
    this.outcome = base.outcome;
    this.parties = { player: [...base.sides.player.party], opponent: [...base.sides.opponent.party] };
    this.active = { player: [...base.sides.player.active], opponent: [...base.sides.opponent.active] };
    this.conditions = { player: { ...base.sides.player.conditions }, opponent: { ...base.sides.opponent.conditions } };
    this.field = { ...(base.field ?? {}) };
    this.pending = base.pending ?? null;
    this.participants = Object.fromEntries(Object.entries(base.participants).map(([k, v]) => [k, [...v]]));
  }

  /** Ya no se hace nada más: se ha acabado o espera a que se lance la bola (`awaiting_catch`). */
  get over(): boolean {
    return this.phase === 'finished' || this.phase === 'awaiting_catch';
  }

  /** Clase de combate: salvaje, entrenador… */
  get kind(): BattleState['kind'] {
    return this.base.kind;
  }

  /** Lo que hace falta para capturar en este combate. */
  get capture(): BattleState['capture'] {
    return this.base.capture;
  }

  /** El ID del jugador (el Pokémon ajeno puede desobedecer). */
  get playerTrainerId(): number | undefined {
    return this.base.playerTrainerId;
  }

  /** ¿Es un combate doble? */
  get isDouble(): boolean {
    return this.base.format === 'double';
  }

  /** Un lado del combate, tal y como empezó el turno. */
  side(id: SideId): BattleSide {
    return this.base.sides[id];
  }

  /** La animación del movimiento en marcha, a la espera de saber si hace algo. */
  private animation: { readonly event: MoveAnimationEvent; readonly damageOnly: boolean } | null = null;
  /** Si el movimiento en marcha ya se ha animado. */
  animated = false;
  /** Lo que se ve al acabar la animación (el que vuelve de Vuelo o Excavar). */
  private after: DomainEvent[] = [];

  /**
   * Deja preparada la animación de un movimiento: sale justo antes de lo primero que haga (daño, un cambio de
   * características, su texto…) y no sale si falla. `damageOnly`: solo si llega a golpear.
   */
  armAnimation(event: MoveAnimationEvent, damageOnly: boolean): void {
    this.animation = { event, damageOnly };
  }

  /** Lo que se tiene que ver después de la animación, si la hay. */
  afterAnimation(event: DomainEvent): void {
    this.after.push(event);
  }

  /** Saca ya la animación preparada (los movimientos que llaman a otro). */
  playAnimation(): void {
    if (this.animation) this.events.push(this.animation.event);
    this.animation = null;
  }

  /** El movimiento ha acabado: lo que quede pendiente ya no se anima. */
  endAnimation(): void {
    this.animation = null;
    this.events.push(...this.after.splice(0));
  }

  /** Quien lleva una Ilusión sale y cambia de forma con el aspecto que enseña, no con el suyo. */
  private disguise(event: DomainEvent): DomainEvent {
    if (event.type !== 'battle.pokemon_sent_out' && event.type !== 'battle.form_changed') return event;
    const other = this.illusion(event.at);
    if (!other) return event;
    const shown = disguisedAs(event.pokemon, other);
    // Al salir se guardan los dos: la Pokédex apunta al de verdad.
    return event.type === 'battle.pokemon_sent_out' ? { ...event, shown } : { ...event, pokemon: shown };
  }

  /** El compañero cuyo aspecto lleva puesto ese combatiente (Ilusión), o `null`. */
  illusion(ref: BattlerRef): PokemonData | null {
    const uid = this.vol(ref, ILLUSION);
    return typeof uid === 'string' ? this.pokemonByUid(ref.side, uid as PokemonUid) : null;
  }

  /** Apunta un suceso para que la pantalla lo cuente. */
  emit(told: DomainEvent): void {
    const event = this.disguise(told);
    if (event.type !== 'battle.ability_popup' && event.type !== 'battle.move_used') this.releaseAnimation(event);
    this.events.push(event);
    if (this.field['coach'] !== undefined) coachAfter(this, event);
  }

  /** Suelta la animación del movimiento que estaba preparada, salvo que lo siguiente sea que ha fallado. */
  private releaseAnimation(next: DomainEvent): void {
    const armed = this.animation;
    if (armed) {
      const failed = next.type === 'battle.move_missed' || (next.type === 'battle.message' && MOVE_FAILED.has(next.key)) || (next.type === 'battle.stat_changed' && next.delta === 0);
      const hit = next.type === 'battle.damage_dealt' || next.type === 'battle.healed' || next.type === 'battle.form_changed' || (next.type === 'battle.message' && HIT_TEXTS.has(next.key));
      if (failed) this.animation = null;
      else if (hit || !armed.damageOnly) {
        this.animation = null;
        this.animated = true;
        this.events.push(next.type === 'battle.damage_dealt' ? { ...armed.event, damage: next.amount } : armed.event);
      } else return;
    }
    if (this.after.length > 0) this.events.push(...this.after.splice(0));
  }

  /** Apunta un mensaje del combate, por su clave. */
  message(key: string, params: Record<string, string | number> = {}): void {
    this.emit({ type: 'battle.message', battleId: this.id, key, params });
  }

  /** Una animación general sobre un combatiente. */
  anim(at: BattlerRef, anim: BattleAnim, extra: { readonly from?: BattlerRef; readonly move?: string; readonly item?: string } = {}): void {
    this.emit({ type: 'battle.general_anim', battleId: this.id, at, anim, ...extra });
  }

  /** Quien ocupa ese sitio, o `null`. */
  battler(ref: BattlerRef): ActiveBattler | null {
    return this.active[ref.side][ref.slot] ?? null;
  }

  /** En qué lugar del equipo va ese Pokémon. */
  partyIndex(side: SideId, uid: PokemonUid): number {
    return this.parties[side].findIndex((p) => p.uid === uid);
  }

  /** El Pokémon de quien ocupa ese sitio, o `null`. */
  pokemon(ref: BattlerRef): PokemonData | null {
    const b = this.battler(ref);
    if (!b) return null;
    return this.parties[ref.side][this.partyIndex(ref.side, b.pokemonUid)] ?? null;
  }

  /** Un Pokémon del equipo por su identificador, esté o no en el campo. */
  pokemonByUid(side: SideId, uid: PokemonUid): PokemonData | null {
    return this.parties[side][this.partyIndex(side, uid)] ?? null;
  }

  /** Le cambia datos a un Pokémon y devuelve cómo queda. */
  updatePokemon(side: SideId, uid: PokemonUid, patch: Partial<PokemonData>): PokemonData {
    const i = this.partyIndex(side, uid);
    const current = this.parties[side][i];
    if (!current) throw new Error(`Pokémon ${uid} no está en el equipo ${side}`);
    const next = { ...current, ...patch } as Mutable<PokemonData>;
    this.parties[side][i] = next;
    return next;
  }

  /** Le cambia datos al combatiente (lo que se pierde al retirarlo). */
  updateBattler(ref: BattlerRef, patch: Partial<ActiveBattler>): void {
    const b = this.battler(ref);
    if (b) this.active[ref.side][ref.slot] = { ...b, ...patch };
  }

  /** Un dato de los estados del combatiente (ActiveBattler.vol). */
  vol(ref: BattlerRef, key: string): number | string | undefined {
    return this.battler(ref)?.vol?.[key];
  }

  /** Un contador suyo que dura mientras esté en el campo; 0 si no lo tiene. */
  num(ref: BattlerRef, key: string): number {
    const v = this.vol(ref, key);
    return typeof v === 'number' ? v : 0;
  }

  /** Pone (o quita, con undefined) un dato de los estados del combatiente. */
  setVol(ref: BattlerRef, key: string, value: number | string | undefined): void {
    const b = this.battler(ref);
    if (!b) return;
    const vol = { ...(b.vol ?? {}) };
    if (value === undefined) delete vol[key];
    else vol[key] = value;
    this.updateBattler(ref, { vol });
  }

  /** Un contador del campo; 0 si no lo hay. */
  fieldNum(key: string): number {
    const v = this.field[key];
    return typeof v === 'number' ? v : 0;
  }

  /** Guarda un dato del campo que dura varios turnos; sin valor, lo quita. */
  setField(key: string, value: number | string | undefined): void {
    if (value === undefined) delete this.field[key];
    else this.field[key] = value;
  }

  /** Apunta cuántos turnos dura algo y qué lado lo ha puesto (weatherDurationTotal y weatherSide, terrainTimerTotal…): lo enseña el menú de información. */
  recordDuration(what: string, side: SideId, turns: number): void {
    const keys = durationKeys(what);
    this.setField(keys.total, turns);
    this.setField(keys.side, side);
  }

  /** Dinero de Día de Pago acumulado (se cobra al ganar). */
  get payDay(): number {
    return this.fieldNum('payDay');
  }

  /** Guarda el dinero que ha soltado Día de Pago. */
  set payDay(value: number) {
    this.setField('payDay', value || undefined);
  }

  /** Último movimiento usado por cualquiera (Copión). */
  get lastMoveUsed(): string | null {
    const v = this.field['lastMove'];
    return typeof v === 'string' ? v : null;
  }

  /** Guarda el último movimiento usado por cualquiera (Copión). */
  set lastMoveUsed(value: string | null) {
    this.setField('lastMove', value ?? undefined);
  }

  /** Combatiente activo a partir de su clave ("player:0"). */
  refOf(key: string): BattlerRef | null {
    const [side, slot] = key.split(':');
    if (side !== 'player' && side !== 'opponent') return null;
    const ref = { side, slot: Number(slot) } as BattlerRef;
    return this.battler(ref) ? ref : null;
  }

  /** ¿Tiene ese efecto pasajero? */
  hasVolatile(ref: BattlerRef, v: VolatileStatus): boolean {
    return this.battler(ref)?.volatiles.includes(v) ?? false;
  }

  /** Le pone un efecto pasajero. */
  addVolatile(ref: BattlerRef, v: VolatileStatus): void {
    const b = this.battler(ref);
    if (b && !b.volatiles.includes(v)) this.updateBattler(ref, { volatiles: [...b.volatiles, v] });
  }

  /** Le quita un efecto pasajero. */
  removeVolatile(ref: BattlerRef, v: VolatileStatus): void {
    const b = this.battler(ref);
    if (b) this.updateBattler(ref, { volatiles: b.volatiles.filter((x) => x !== v) });
  }

  /** Los sitios ocupados del campo, de un lado o de los dos. */
  activeRefs(side?: SideId): BattlerRef[] {
    const sides: SideId[] = side ? [side] : ['player', 'opponent'];
    return sides.flatMap((s) => this.active[s].map((b, slot) => (b ? { side: s, slot } : null)).filter((r): r is BattlerRef => r !== null));
  }

  /** Cuántos de ese equipo pueden combatir todavía. */
  ableCount(side: SideId): number {
    return this.parties[side].filter(canBattle).length;
  }

  /** Registra que los activos de ambos lados se han enfrentado (reparto de experiencia). */
  recordParticipation(): void {
    for (const opp of this.activeRefs('opponent')) {
      const oppMon = this.pokemon(opp);
      if (!oppMon) continue;
      const list = (this.participants[oppMon.uid] ??= []);
      for (const mine of this.activeRefs('player')) {
        const uid = this.battler(mine)?.pokemonUid;
        if (uid && !list.includes(uid)) list.push(uid);
      }
    }
  }

  /** Las reglas de instalación del combate (el Palacio…). */
  get rules(): BattleState['rules'] {
    return this.base.rules;
  }

  /** El combate tal y como queda, ya sin poder cambiarse. */
  toState(): BattleState {
    const side = (id: SideId): BattleSide => ({ ...this.base.sides[id], party: this.parties[id], active: this.active[id], conditions: this.conditions[id] });
    const { pending: _old, ...base } = this.base;
    return {
      ...base,
      ...(this.pending ? { pending: this.pending } : {}),
      phase: this.phase,
      turn: this.turn,
      weather: this.weather,
      escapeAttempts: this.escapeAttempts,
      outcome: this.outcome,
      sides: { player: side('player'), opponent: side('opponent') },
      participants: this.participants,
      field: this.field,
    };
  }
}
