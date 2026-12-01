import type { ActiveBattler, BattleId, BattleOutcome, BattlePhase, BattlerRef, BattleSide, BattleState, SideId } from '../../../battle/BattleTypes';
import type { WeatherState } from '../../../battle/Weather';
import type { DomainEvent } from '../../../events/DomainEvent';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import { NEUTRAL_STAGES } from '../../../pokemon/Stats';
import type { VolatileStatus } from '../../../pokemon/StatusCondition';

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
  readonly participants: Record<string, PokemonUid[]>;
  readonly events: DomainEvent[] = [];
  /** Combatientes que ya han actuado este turno (para Retroceso). */
  readonly acted = new Set<string>();

  constructor(private readonly base: BattleState) {
    this.id = base.id;
    this.phase = base.phase;
    this.turn = base.turn;
    this.weather = base.weather;
    this.escapeAttempts = base.escapeAttempts;
    this.outcome = base.outcome;
    this.parties = { player: [...base.sides.player.party], opponent: [...base.sides.opponent.party] };
    this.active = { player: [...base.sides.player.active], opponent: [...base.sides.opponent.active] };
    this.participants = Object.fromEntries(Object.entries(base.participants).map(([k, v]) => [k, [...v]]));
  }

  get kind(): BattleState['kind'] {
    return this.base.kind;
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
    return this.parties[side].filter((p) => p.currentHp > 0).length;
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

  toState(): BattleState {
    const side = (id: SideId): BattleSide => ({ ...this.base.sides[id], party: this.parties[id], active: this.active[id] });
    return {
      ...this.base,
      phase: this.phase,
      turn: this.turn,
      weather: this.weather,
      escapeAttempts: this.escapeAttempts,
      outcome: this.outcome,
      sides: { player: side('player'), opponent: side('opponent') },
      participants: this.participants,
    };
  }
}
