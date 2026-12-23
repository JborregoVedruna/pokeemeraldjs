import type { ActiveBattler, BattleId, BattleOutcome, BattlePhase, BattlerRef, BattleSide, BattleState, SideConditions, SideId } from '../../../battle/BattleTypes';
import type { WeatherState } from '../../../battle/Weather';
import type { DomainEvent } from '../../../events/DomainEvent';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import { NEUTRAL_STAGES } from '../../../pokemon/Stats';
import type { VolatileStatus } from '../../../pokemon/StatusCondition';
import { canBattle } from '../../../pokemon/PokemonInstance';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export const opponentOf = (side: SideId): SideId => (side === 'player' ? 'opponent' : 'player');
export const refKey = (ref: BattlerRef): string => `${ref.side}:${ref.slot}`;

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
  /** Cede Paso (el objetivo actúa ahora) y Último Lugar (al final). */
  reorder: { readonly ref: BattlerRef; readonly to: 'next' | 'last' } | null = null;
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

  get kind(): BattleState['kind'] {
    return this.base.kind;
  }

  get capture(): BattleState['capture'] {
    return this.base.capture;
  }

  get playerTrainerId(): number | undefined {
    return this.base.playerTrainerId;
  }

  get isDouble(): boolean {
    return this.base.format === 'double';
  }

  side(id: SideId): BattleSide {
    return this.base.sides[id];
  }

  emit(event: DomainEvent): void {
    this.events.push(event);
  }

  message(key: string, params: Record<string, string | number> = {}): void {
    this.emit({ type: 'battle.message', battleId: this.id, key, params });
  }

  battler(ref: BattlerRef): ActiveBattler | null {
    return this.active[ref.side][ref.slot] ?? null;
  }

  partyIndex(side: SideId, uid: PokemonUid): number {
    return this.parties[side].findIndex((p) => p.uid === uid);
  }

  pokemon(ref: BattlerRef): PokemonData | null {
    const b = this.battler(ref);
    if (!b) return null;
    return this.parties[ref.side][this.partyIndex(ref.side, b.pokemonUid)] ?? null;
  }

  pokemonByUid(side: SideId, uid: PokemonUid): PokemonData | null {
    return this.parties[side][this.partyIndex(side, uid)] ?? null;
  }

  updatePokemon(side: SideId, uid: PokemonUid, patch: Partial<PokemonData>): PokemonData {
    const i = this.partyIndex(side, uid);
    const current = this.parties[side][i];
    if (!current) throw new Error(`Pokémon ${uid} no está en el equipo ${side}`);
    const next = { ...current, ...patch } as Mutable<PokemonData>;
    this.parties[side][i] = next;
    return next;
  }

  updateBattler(ref: BattlerRef, patch: Partial<ActiveBattler>): void {
    const b = this.battler(ref);
    if (b) this.active[ref.side][ref.slot] = { ...b, ...patch };
  }

  /** Un dato de los estados del combatiente (ActiveBattler.vol). */
  vol(ref: BattlerRef, key: string): number | string | undefined {
    return this.battler(ref)?.vol?.[key];
  }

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

  fieldNum(key: string): number {
    const v = this.field[key];
    return typeof v === 'number' ? v : 0;
  }

  setField(key: string, value: number | string | undefined): void {
    if (value === undefined) delete this.field[key];
    else this.field[key] = value;
  }

  /** Dinero de Día de Pago acumulado (se cobra al ganar). */
  get payDay(): number {
    return this.fieldNum('payDay');
  }

  set payDay(value: number) {
    this.setField('payDay', value || undefined);
  }

  /** Último movimiento usado por cualquiera (Copión). */
  get lastMoveUsed(): string | null {
    const v = this.field['lastMove'];
    return typeof v === 'string' ? v : null;
  }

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

  hasVolatile(ref: BattlerRef, v: VolatileStatus): boolean {
    return this.battler(ref)?.volatiles.includes(v) ?? false;
  }

  addVolatile(ref: BattlerRef, v: VolatileStatus): void {
    const b = this.battler(ref);
    if (b && !b.volatiles.includes(v)) this.updateBattler(ref, { volatiles: [...b.volatiles, v] });
  }

  removeVolatile(ref: BattlerRef, v: VolatileStatus): void {
    const b = this.battler(ref);
    if (b) this.updateBattler(ref, { volatiles: b.volatiles.filter((x) => x !== v) });
  }

  activeRefs(side?: SideId): BattlerRef[] {
    const sides: SideId[] = side ? [side] : ['player', 'opponent'];
    return sides.flatMap((s) => this.active[s].map((b, slot) => (b ? { side: s, slot } : null)).filter((r): r is BattlerRef => r !== null));
  }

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
