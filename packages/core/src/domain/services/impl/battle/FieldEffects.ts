import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Weather } from '../../../battle/Weather';
import type { Move, MoveEffect } from '../../../pokemon/Move';
import { PRIMAL_WEATHER_BLOCK } from './Abilities';
import { opponentOf, refKey, type BattleDraft } from './BattleDraft';
import { applyWeatherForms } from './FormRules';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import { statusFromEffect } from './StatusRules';
import type { BattleCatalog } from './BattleCatalog';
import type { MoveExecutor } from './MoveExecutor';
import { activeGimmick } from './Gimmicks';
import { STRUGGLE } from './BattleCatalog';
import type { RandomSource } from '../../RandomSource';

const WEATHER: Readonly<Record<string, Weather>> = { sun: 'sun', rain: 'rain', sandstorm: 'sandstorm', hail: 'hail' };
const TERRAIN: Readonly<Record<string, string>> = { electric_terrain: 'electric', grassy_terrain: 'grassy', misty_terrain: 'misty', psychic_terrain: 'psychic' };
const TERRAIN_TEXT: Readonly<Record<string, string>> = {
  electric: 'STRINGID_TERRAINBECOMESELECTRIC', grassy: 'STRINGID_TERRAINBECOMESGRASSY', misty: 'STRINGID_TERRAINBECOMESMISTY', psychic: 'STRINGID_TERRAINBECOMESPSYCHIC',
};
/** SIDE_STATUS_DAMAGE_NON_TYPES: el texto al empezar y el de cada turno, según el tipo del movimiento Gigamax. */
const NON_TYPES: Readonly<Record<string, readonly [string, string]>> = {
  grass: ['STRINGID_TEAMTRAPPEDWITHVINES', 'STRINGID_PKMNHURTBYVINES'],
  water: ['STRINGID_TEAMCAUGHTINVORTEX', 'STRINGID_PKMNHURTBYVORTEX'],
  fire: ['STRINGID_TEAMSURROUNDEDBYFIRE', 'STRINGID_PKMNBURNINGUP'],
  rock: ['STRINGID_TEAMSURROUNDEDBYROCKS', 'STRINGID_PKMNHURTBYROCKSTHROWN'],
};

/**
 * Efectos añadidos que cambian el campo o un lado entero (battle_set_effect.c): el clima y el campo de los movimientos
 * Dinamax y Z, y los de Gigamax (daño por turnos, estados a los dos rivales, Velo Aurora, trampas…). Pasan aunque el
 * objetivo se haya debilitado.
 */
export class FieldEffects {
  constructor(
    private readonly exec: MoveExecutor,
    private readonly catalog: BattleCatalog,
    private readonly random: RandomSource,
  ) {}

  /** Pone un clima, si no está ya ni manda uno primigenio. */
  private startWeather(draft: BattleDraft, ref: BattlerRef, weather: Weather): void {
    if (draft.weather.weather === weather || PRIMAL_WEATHER_BLOCK[draft.weather.weather] || this.exec.weatherFixed(draft)) return;
    const rock = ({ rain: 'damp_rock', sun: 'heat_rock', sandstorm: 'smooth_rock', hail: 'icy_rock' } as Record<string, string>)[weather];
    draft.weather = { weather, turnsLeft: this.exec.items.info(draft.pokemon(ref))?.effect === rock ? 8 : 5 };
    draft.recordDuration('weather', ref.side, draft.weather.turnsLeft ?? 0);
    draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather });
    applyWeatherForms(draft, this.catalog);
  }

  /** Pone un campo (Eléctrico, de Hierba…), si no está ya. */
  private startTerrain(draft: BattleDraft, ref: BattlerRef, terrain: string): void {
    if (this.exec.terrain(draft) === terrain) return;
    draft.setField('terrain', terrain);
    draft.setField('terrainTurns', this.exec.items.info(draft.pokemon(ref))?.effect === 'terrain_extender' ? 8 : 5);
    draft.recordDuration('terrain', ref.side, draft.fieldNum('terrainTurns'));
    draft.emit({ type: 'battle.terrain_changed', battleId: draft.id, terrain });
    draft.message(TERRAIN_TEXT[terrain] ?? '', {});
    this.exec.abilities.terrainSeeds(draft);
  }

  /** Aplica el efecto si es de los de campo o de lado; false si no lo es. */
  apply(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, effect: MoveEffect): boolean {
    const e = this.exec;
    const weather = WEATHER[effect.kind];
    if (weather) return this.startWeather(draft, userRef, weather), true;
    const terrain = TERRAIN[effect.kind];
    if (terrain) return this.startTerrain(draft, userRef, terrain), true;
    const foeSide = targetRef.side;
    const alive = (r: BattlerRef): boolean => (draft.pokemon(r)?.currentHp ?? 0) > 0;
    const foes = draft.activeRefs(foeSide).filter(alive);
    const allies = draft.activeRefs(userRef.side).filter(alive);
    const pairOf = (r: BattlerRef) => ({ atk: e.nameOf(draft, userRef), atkSide: userRef.side, def: e.nameOf(draft, r), defSide: r.side, eff: e.nameOf(draft, r), effSide: r.side, scr: e.nameOf(draft, r), scrSide: r.side });
    const status = (r: BattlerRef, kind: MajorStatusKind): void => {
      if (draft.conditions[r.side].safeguardTurns === 0) e.tryStatus(draft, r, kind, STRUGGLE, false);
    };
    // .onSide: pasa a todo el lado del objetivo (o del usuario con .self); la probabilidad se tira una sola vez.
    if (effect.params?.['onSide'] === true) {
      const refs = effect.params['self'] === true ? allies : foes;
      const lucky = effect.chance === null || effect.chance >= 100 || this.random.nextInt(100) < effect.chance;
      const each = this.sideEffect(draft, userRef, effect, status);
      if (!each) return false;
      if (lucky) for (const r of refs) each(r);
      return true;
    }
    switch (effect.kind) {
      case 'vine_lash':
      case 'wildfire':
      case 'cannonade':
      case 'volcalith':
        if (draft.fieldNum(`nonTypes:${foeSide}`) > 0) return true;
        draft.setField(`nonTypes:${foeSide}`, 5);
        draft.setField(`nonTypes:${foeSide}:type`, move.type);
        draft.message(NON_TYPES[move.type]?.[0] ?? 'STRINGID_TEAMTRAPPEDWITHVINES', { eff: '', effSide: foeSide });
        return true;
      case 'fire_spin_side':
      case 'sand_tomb_side': {
        const wrap = this.catalog.moves.get(effect.kind === 'fire_spin_side' ? 'fire_spin' : 'sand_tomb');
        const claw = e.items.info(draft.pokemon(userRef))?.effect === 'grip_claw';
        for (const r of foes) {
          if (draft.num(r, 'wrapTurns') > 0) continue;
          draft.setVol(r, 'wrapTurns', claw ? 7 : 4 + this.random.nextInt(2));
          // Sigue aunque quien lo hizo se retire (wrappedBy = el propio objetivo).
          draft.setVol(r, 'wrapBy', refKey(r));
          draft.setVol(r, 'wrapMove', wrap?.name ?? '');
        }
        return true;
      }
      case 'aurora_veil': {
        const c = draft.conditions[userRef.side];
        if ((c.auroraVeilTurns ?? 0) > 0) return true;
        draft.conditions[userRef.side] = { ...c, auroraVeilTurns: e.items.info(draft.pokemon(userRef))?.effect === 'light_clay' ? 8 : 5 };
        draft.recordDuration(`auroraVeil:${userRef.side}`, userRef.side, draft.conditions[userRef.side].auroraVeilTurns ?? 5);
        draft.message('STRINGID_PKMNAURORAVEIL', { atk: e.nameOf(draft, userRef), atkSide: userRef.side });
        return true;
      }
      case 'aromatherapy':
        for (const r of allies) {
          const was = draft.pokemon(r)!.status.kind;
          if (was !== 'none') draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: r, status: was });
        }
        for (const p of [...draft.parties[userRef.side]]) if (p.status.kind !== 'none') draft.updatePokemon(userRef.side, p.uid, { status: { kind: 'none' } });
        return true;
      case 'spite':
        for (const r of foes) {
          const last = draft.battler(r)?.lastMoveId;
          const mon = draft.pokemon(r)!;
          const i = last ? mon.moves.findIndex((m) => m.moveId === last && m.pp > 0) : -1;
          if (i < 0) continue;
          const cut = Math.min(2, mon.moves[i]!.pp);
          draft.updatePokemon(r.side, mon.uid, { moves: mon.moves.map((m, j) => (j === i ? { ...m, pp: m.pp - cut } : m)) });
          draft.message('STRINGID_PKMNREDUCEDPP', { ...pairOf(r), buff1: this.catalog.moves.get(last!)?.name ?? '', buff2: String(cut) });
        }
        return true;
      case 'gravity':
        if (draft.fieldNum('gravity') > 0) return true;
        draft.setField('gravity', 5);
        draft.message('STRINGID_GRAVITYINTENSIFIED', {});
        for (const r of draft.activeRefs()) draft.setVol(r, 'magnetRise', undefined);
        return true;
      case 'defog': {
        const c = draft.conditions[foeSide];
        draft.conditions[foeSide] = { ...c, reflectTurns: 0, lightScreenTurns: 0, auroraVeilTurns: 0 };
        for (const side of [foeSide, opponentOf(foeSide)] as const) e.clearHazards(draft, userRef, side);
        e.clearTerrain(draft);
        return true;
      }
      case 'steelsurge':
        if (draft.conditions[foeSide].steelsurge) return true;
        draft.conditions[foeSide] = { ...draft.conditions[foeSide], steelsurge: true };
        draft.message('STRINGID_SHARPSTEELFLOATS', { def: '', defSide: foeSide });
        return true;
      case 'stealth_rock':
        if (draft.conditions[foeSide].stealthRock) return true;
        draft.conditions[foeSide] = { ...draft.conditions[foeSide], stealthRock: true };
        draft.message('STRINGID_POINTEDSTONESFLOAT', { def: '', defSide: foeSide });
        return true;
      default:
        return false;
    }
  }

  /** Lo que hace un efecto de todo el lado a cada uno (null si no es de los de aquí: los de estadísticas siguen su camino). */
  private sideEffect(draft: BattleDraft, userRef: BattlerRef, effect: MoveEffect, status: (r: BattlerRef, kind: MajorStatusKind) => void): ((r: BattlerRef) => void) | null {
    const e = this.exec;
    const texts = (r: BattlerRef) => ({ atk: e.nameOf(draft, userRef), atkSide: userRef.side, def: e.nameOf(draft, r), defSide: r.side, eff: e.nameOf(draft, r), effSide: r.side, scr: e.nameOf(draft, r), scrSide: r.side });
    const major = statusFromEffect(effect.kind);
    if (major) return (r) => status(r, major);
    switch (effect.kind) {
      case 'random_from_list':
        return (r) => {
          const kind = e.randomStatus(effect);
          if (kind) status(r, kind);
        };
      case 'confusion':
        return (r) => void e.confuse(draft, userRef, r, false);
      case 'attract':
        return (r) => {
          const user = draft.pokemon(userRef);
          const mon = draft.pokemon(r)!;
          if (!user || user.gender === 'genderless' || mon.gender === 'genderless' || user.gender === mon.gender || draft.vol(r, 'infatuatedWith') !== undefined || e.abilityOf(draft, r) === 'oblivious') return;
          if (e.abilities.aromaVeil(draft, r)) return;
          draft.setVol(r, 'infatuatedWith', refKey(userRef));
          draft.message('STRINGID_PKMNFELLINLOVE', texts(r));
        };
      case 'torment':
        return (r) => {
          if (draft.num(r, 'torment') > 0 || activeGimmick(draft, r) === 'dynamax' || e.abilities.aromaVeil(draft, r)) return;
          draft.setVol(r, 'torment', 1);
          draft.message('STRINGID_PKMNSUBJECTEDTOTORMENT', texts(r));
        };
      case 'prevent_escape':
        return (r) => {
          if (draft.vol(r, 'trappedBy') !== undefined) return;
          draft.setVol(r, 'trappedBy', refKey(userRef));
          draft.message('STRINGID_TARGETCANTESCAPENOW', texts(r));
        };
      case 'crit_plus':
        return (r) => {
          draft.setVol(r, 'bonusCrit', Math.min(3, draft.num(r, 'bonusCrit') + 1));
          draft.message('STRINGID_PKMNGETTINGPUMPED', texts(r));
        };
      case 'recycle':
        // G-Maxirreserva: cada uno recupera el último objeto que gastó.
        return (r) => {
          const mon = draft.pokemon(r)!;
          const key = `consumed:${r.side}:${mon.uid}`;
          const id = draft.field[key];
          if (mon.heldItemId || typeof id !== 'string') return;
          draft.updatePokemon(r.side, mon.uid, { heldItemId: id });
          draft.setField(key, undefined);
          draft.message('STRINGID_XFOUNDONEY', { ...texts(r), atk: e.nameOf(draft, r), atkSide: r.side, item: this.catalog.items.get(id)?.name ?? '' });
        };
      case 'restore_hp_dynamax':
        return (r) => {
          const mon = draft.pokemon(r)!;
          if (mon.currentHp >= mon.stats.hp) return;
          e.heal(draft, r, Math.floor(mon.stats.hp / Number(effect.params?.['argument.maxHpFraction'] ?? 6)));
          draft.message('STRINGID_PKMNREGAINEDHEALTH', texts(r));
        };
      default:
        return null;
    }
  }

  /** FIRST_EVENT_BLOCK_GMAX_MOVE_RESIDUAL: 1/6 a los que no son de ese tipo, cuatro turnos. */
  endOfTurn(draft: BattleDraft): void {
    for (const side of ['player', 'opponent'] as const) {
      const left = draft.fieldNum(`nonTypes:${side}`);
      if (left <= 0) continue;
      const type = String(draft.field[`nonTypes:${side}:type`] ?? 'grass');
      if (left - 1 > 0) {
        for (const r of draft.activeRefs(side)) {
          const mon = draft.pokemon(r);
          if (!mon || mon.currentHp === 0 || this.exec.typesOf(mon, draft, r).includes(type as never) || this.exec.abilityOf(draft, r) === 'magic_guard') continue;
          this.exec.indirect(draft, r, Math.max(1, Math.floor(mon.stats.hp / 6)));
          draft.message(NON_TYPES[type]?.[1] ?? 'STRINGID_PKMNHURTBYVINES', this.exec.scr(draft, r));
        }
      }
      draft.setField(`nonTypes:${side}`, left - 1 || undefined);
    }
  }
}
