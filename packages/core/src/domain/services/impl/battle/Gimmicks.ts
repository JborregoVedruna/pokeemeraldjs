import { dropIllusion } from './Illusions';
import { slidesOnGimmick } from './SlideCues';
import { feature } from '../../../config/Features';
import { monStats } from '../../../pokemon/MonStats';
import { GIMMICK_KINDS, type BattlerRef, type BattleState, type GimmickKind } from '../../../battle/BattleTypes';
import { formChangeTarget, hasFormChangeMethod, revertedForm, withForm } from '../../../pokemon/FormChanges';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import type { BattleCatalog } from './BattleCatalog';
import { BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';
import type { Move } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { BattleStat } from '../../../pokemon/Stats';

/** Z_EFFECT_<ESTADÍSTICA>_UP_N. */
const Z_STATS: Readonly<Record<string, BattleStat>> = { atk: 'attack', def: 'defense', spd: 'speed', spatk: 'spAttack', spdef: 'spDefense', acc: 'accuracy', evsn: 'evasion' };

/*
 * Las mecánicas que se activan al elegir el movimiento (gGimmicksInfo de battle_gimmick.c). Cada entrenador usa cada una
 * una vez por combate y un Pokémon no puede tener dos a la vez.
 */

/** Quién la gasta: el entrenador del Pokémon (con dos en un lado, cada uno la suya; Dinamax, una por lado). */
const ownerOf = (draft: BattleDraft, ref: BattlerRef, kind?: GimmickKind): number => (draft.side(ref.side).owners && kind !== 'dynamax' ? ref.slot : 0);

/** GetActiveGimmick: la que tiene activa ese Pokémon (sigue aunque se retire y vuelva), o null. */
export const activeGimmickOf = (draft: BattleDraft, side: BattlerRef['side'], uid: PokemonUid): GimmickKind | null => {
  const v = draft.field[`gimmick:${side}:${uid}`];
  return typeof v === 'string' ? (v as GimmickKind) : null;
};

/** La mecánica especial que tiene activa (Mega, Dinamax, Teracristal…), o `null` (GetActiveGimmick). */
export const activeGimmick = (draft: BattleDraft, ref: BattlerRef): GimmickKind | null => {
  const uid = draft.battler(ref)?.pokemonUid;
  return uid ? activeGimmickOf(draft, ref.side, uid) : null;
};

/** HasTrainerUsedGimmick. */
export const hasUsedGimmick = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): boolean => draft.fieldNum(`gimmickUsed:${ref.side}:${ownerOf(draft, ref, kind)}:${kind}`) > 0;

/** ¿Lleva el jugador el objeto clave (Mega Aro, Pulsera Z…)? A los rivales y al compañero no se les pide. */
const hasKeyItem = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): boolean =>
  ref.side !== 'player' || (!!draft.side('player').trainerB && ref.slot === 1) || draft.fieldNum(`gimmickItem:${kind}`) > 0;

/** ¿Está transformado en otro? */
const isTransformed = (draft: BattleDraft, ref: BattlerRef): boolean => draft.vol(ref, 'transformedInto') !== undefined || draft.num(ref, 'transformed') > 0;

/** ¿Tiene su especie un cambio de forma por ese método? */
const formBy = (mon: PokemonData, method: string, catalog: BattleCatalog): boolean => {
  const species = catalog.species.get(mon.speciesId);
  if (!species || !hasFormChangeMethod(species, method)) return false;
  const into = formChangeTarget(species, method, { heldItemId: mon.heldItemId ? String(mon.heldItemId) : null, moves: mon.moves.map((m) => String(m.moveId)) });
  return into !== species.id && !!catalog.species.get(into);
};

/** GetUsableZMove para ver si puede: el exclusivo de su especie, cristal y movimiento, o el del tipo del cristal. */
export const zMoveFor = (mon: PokemonData, move: Move, catalog: BattleCatalog, dynamicType: string = move.type): Move | null => {
  const item = mon.heldItemId ? catalog.items.get(mon.heldItemId) : undefined;
  if (!item || item.holdEffect !== 'z_crystal' || move.id === 'struggle') return null;
  const special = [...catalog.moves.values()].filter((m) => m.special?.kind === 'z');
  const signature = special.find((m) => m.special!.signature?.some((s) => s.species === String(mon.speciesId) && s.item === String(item.id) && s.move === String(move.id)));
  if (signature) return signature;
  if (item.holdType !== move.type) return null;
  // La Bola Clima Z cambia de tipo con el clima; Poder Oculto y los de Piel…, no.
  const type = move.effect.kind === 'weather_ball' ? dynamicType : move.type;
  return special.find((m) => m.special!.byType && m.type === type) ?? special.find((m) => m.special!.byType && m.type === 'normal') ?? null;
};

/** GetZMovePower. */
export const zMovePower = (move: Move): number => {
  if (move.category === 'status') return 0;
  if (move.effect.kind === 'ohko') return 180;
  if (move.z?.power) return move.z.power;
  const p = move.power;
  return p >= 140 ? 200 : p >= 130 ? 195 : p >= 120 ? 190 : p >= 110 ? 185 : p >= 100 ? 180 : p >= 90 ? 175 : p >= 80 ? 160 : p >= 70 ? 140 : p >= 60 ? 120 : 100;
};

/** Z_EFFECT_CURSE: curarse si es Fantasma y +1 Ataque si no. */
export const zEffectOf = (move: Move, ghost: boolean): string => {
  const e = move.z?.effect ?? 'none';
  return e === 'curse' ? (ghost ? 'recover_hp' : 'atk_up_1') : e;
};

/** Lo que piden CanMegaEvolve y CanUltraBurst (y, cuando estén, las demás mecánicas). */
const canActivate = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind, catalog: BattleCatalog): boolean => {
  const mon = draft.pokemon(ref);
  if (!mon || mon.currentHp <= 0) return false;
  if (!hasKeyItem(draft, ref, kind) || hasUsedGimmick(draft, ref, kind)) return false;
  // Con otra activa no se puede (Ultra-Necrozma sí puede usar su movimiento Z).
  const active = activeGimmick(draft, ref);
  if (active !== null && !(kind === 'z_move' && active === 'ultra_burst')) return false;
  const holdEffect = mon.heldItemId ? catalog.items.get(mon.heldItemId)?.holdEffect : undefined;
  const zCrystal = holdEffect === 'z_crystal';
  switch (kind) {
    case 'mega':
      return !isTransformed(draft, ref) && !zCrystal && (formBy(mon, 'battle_mega_evolution_item', catalog) || formBy(mon, 'battle_mega_evolution_move', catalog));
    case 'z_move':
      return zCrystal && draft.fieldNum('safari') === 0;
    case 'ultra_burst':
      return !isTransformed(draft, ref) && zCrystal && formBy(mon, 'battle_ultra_burst', catalog);
    case 'dynamax': {
      // CanDynamax: ni los salvajes, ni Zacian, Zamazenta y Eternatus, ni con cristal Z o megapiedra; la IA, si su Pokémon lo indica.
      if (!allowedFor(draft, ref, mon.dynamaxLevel !== undefined || !!mon.gigantamaxFactor)) return false;
      const species = catalog.species.get(mon.speciesId);
      return !NO_DYNAMAX.has(String(species?.baseSpecies ?? species?.id)) && !zCrystal && holdEffect !== 'mega_stone';
    }
    case 'tera':
      // CanTerastallize: como Dinamax (Terapagos no, transformado).
      return allowedFor(draft, ref, mon.teraType !== undefined) && !zCrystal && holdEffect !== 'mega_stone' && !(isTransformed(draft, ref) && String(mon.speciesId).startsWith('terapagos'));
    default:
      return false;
  }
};

/** MON_DATA_TERA_TYPE: el obligado de su especie, el suyo o, si no se ha cambiado, uno de sus tipos según su personalidad. */
export const teraTypeOf = (mon: PokemonData, catalog: Pick<BattleCatalog, 'species'>): PokemonType => {
  const species = catalog.species.get(mon.speciesId);
  if (species?.forceTeraType) return species.forceTeraType as PokemonType;
  if (mon.teraType) return mon.teraType as PokemonType;
  const types = species?.types ?? ['normal' as const];
  return ((mon.personality & 1) === 0 ? types[0] : types[1] ?? types[0]) ?? 'normal';
};

const NO_DYNAMAX = new Set(['zacian', 'zamazenta', 'eternatus']);

/** ShouldTrainerBattlerUseGimmick: el jugador elige; la IA solo con los Pokémon preparados para ello, y los salvajes no. */
const allowedFor = (draft: BattleDraft, ref: BattlerRef, prepared: boolean): boolean => {
  if (ref.side === 'player' && !(draft.side('player').trainerB && ref.slot === 1)) return true;
  return draft.kind === 'trainer' && prepared;
};

/** DYNAMAX_TURNS_COUNT. */
const DYNAMAX_TURNS = 3;
/** GetDynamaxLevelHPMultiplier en punto fijo 4.12 (UQ_4_12: truncado). */
const dynamaxMultiplier = (level: number, inverse = false): number => Math.floor((inverse ? 1 / (1.5 + 0.05 * level) : 1.5 + 0.05 * level) * 4096);
/** Multiplica con los decimales de 12 bits del original (UQ_4_12), redondeando. */
const fixed = (value: number, multiplier: number, extra = 0): number => (value * multiplier + extra + 2048) >> 12;
/** Shedinja no gana PS (HasShedinjaHPHandling). */
const hasFixedHp = (mon: PokemonData): boolean => String(mon.speciesId) === 'shedinja';

/** ApplyDynamaxHPMultiplier. */
export const withDynamaxHp = (mon: PokemonData): PokemonData => {
  if (hasFixedHp(mon)) return mon;
  const m = dynamaxMultiplier(mon.dynamaxLevel ?? 0);
  return { ...mon, currentHp: fixed(mon.currentHp, m), stats: { ...mon.stats, hp: fixed(mon.stats.hp, m) } };
};

/** GetNonDynamaxMaxHP y compañía: una cantidad (fracción de sus PS) sin el aumento de Dinamax. */
export const withoutDynamax = (mon: PokemonData, amount: number): number => (hasFixedHp(mon) ? amount : (amount * dynamaxMultiplier(mon.dynamaxLevel ?? 0, true)) / 4096);

/** La forma Gigamax a la que cambiaría (o en la que está), si puede. */
const gigantamaxOf = (mon: PokemonData, catalog: BattleCatalog): string | null => {
  const species = catalog.species.get(mon.speciesId);
  if (!species || !mon.gigantamaxFactor) return null;
  if (species.formKind === 'gigantamax') return String(species.id);
  const into = formChangeTarget(species, 'battle_gigantamax', { gmaxFactor: true });
  return into !== species.id ? String(into) : null;
};

/** GetMaxMove: Maxibarrera con los de estado; si no, el de Gigamax de su especie y tipo o el del tipo. */
export const maxMoveFor = (mon: PokemonData, base: Move, catalog: BattleCatalog, type: string = base.type): Move => {
  if (base.id === 'struggle') return base;
  const special = [...catalog.moves.values()].filter((m) => m.special?.kind === 'max');
  if (base.category === 'status') return special.find((m) => m.id === 'max_guard') ?? base;
  const gmax = gigantamaxOf(mon, catalog);
  const own = gmax ? special.find((m) => m.special!.gmax?.some((g) => g.species === gmax && g.type === type)) : undefined;
  const move = own ?? special.find((m) => m.special!.byType && m.type === type) ?? special.find((m) => m.special!.byType && m.type === 'normal');
  return move ? { ...move, power: maxMovePower(base, move), category: base.category } : base;
};

const TIER_2 = new Set(['bide', 'fixed_percent_damage', 'level_damage', 'psywave', 'reflect_damage', 'present', 'beat_up', 'weather_ball', 'fling', 'electro_ball', 'terrain_pulse', 'punishment', 'trump_card', 'fixed_hp_damage', 'spit_up', 'natural_gift', 'final_gambit']);
const TIER_5 = new Set(['ohko', 'return', 'frustration', 'heat_crash', 'stored_power', 'gyro_ball']);

/** GetMaxPowerTier. */
const maxPowerTier = (m: Move): number => {
  const p = m.power;
  if (m.strikeCount && m.strikeCount >= 2 && m.strikeCount <= 5) return p <= 25 ? 2 : p <= 30 ? 3 : p <= 35 ? 4 : p <= 50 ? 5 : 6;
  if (m.multiHit) return p <= 15 ? 1 : p <= 18 ? 2 : p <= 20 ? 4 : 5;
  const e = m.effect.kind;
  if (TIER_2.has(e)) return 2;
  if (TIER_5.has(e)) return 5;
  if (e === 'magnitude' || e === 'power_based_on_target_hp') return 6;
  if (e === 'flail' || e === 'low_kick') return 7;
  return p <= 40 ? 1 : p <= 50 ? 2 : p <= 60 ? 3 : p <= 70 ? 4 : p <= 100 ? 5 : p <= 140 ? 6 : 8;
};

/** GetMaxMovePower: por tramos de la potencia del de base; Lucha y Veneno, menos. */
export const maxMovePower = (base: Move, move: Move): number => {
  if (move.secondaryEffects.some((e) => e.kind === 'fixed_power')) return 160;
  const own = ({ triple_kick: 80, gear_grind: 100, dual_wingbeat: 100, triple_axel: 140 } as Record<string, number>)[String(base.id)];
  if (own) return own;
  const tier = maxPowerTier(base) - 1;
  const low = base.type === 'fighting' || base.type === 'poison' || base.id === 'multi_attack';
  return (low ? [70, 75, 80, 85, 90, 95, 100, 100] : [90, 100, 110, 120, 130, 140, 130, 150])[tier] ?? 90;
};

/** gBattleStruct->gimmick.usableGimmick: la que puede activar este combatiente ahora, o null. La usan el motor y el menú. */
export const usableGimmickIn = (draft: BattleDraft, ref: BattlerRef, catalog: BattleCatalog): GimmickKind | null =>
  GIMMICK_KINDS.find((k) => canActivate(draft, ref, k, catalog)) ?? null;

/** La mecánica especial que podría usar ahora, o `null`. */
export const usableGimmick = (state: BattleState, ref: BattlerRef, catalog: BattleCatalog): GimmickKind | null => usableGimmickIn(new BattleDraft(state), ref, catalog);

/** Activa las mecánicas elegidas (ActivateGimmick) y hace la regresión primigenia. */
export class Gimmicks {
  constructor(
    private readonly exec: MoveExecutor,
    private readonly catalog: BattleCatalog,
  ) {}

  /** Apunta que ese Pokémon ya la tiene activa. */
  private mark(draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): void {
    draft.setField(`gimmick:${ref.side}:${draft.battler(ref)!.pokemonUid}`, kind);
    draft.setField(`gimmickUsed:${ref.side}:${ownerOf(draft, ref, kind)}:${kind}`, 1);
  }

  /** Nombre del entrenador de ese combatiente ({B_ATK_TRAINER_NAME}). */
  private trainerName(draft: BattleDraft, ref: BattlerRef): string {
    const side = draft.side(ref.side);
    if (side.owners && ref.slot === 1) return side.trainerB?.name ?? '';
    return ref.side === 'player' ? String(draft.field['playerName'] ?? '') : side.trainer?.name ?? '';
  }

  /** TryActivateGimmick: la que eligió, si todavía puede. */
  activate(draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): void {
    if (!canActivate(draft, ref, kind, this.catalog)) return;
    // ActivateZMove: solo queda preparado; se gasta al usarlo (CancelerZMoves).
    if (kind === 'z_move') return draft.setField(`gimmick:${ref.side}:${draft.battler(ref)!.pokemonUid}`, kind);
    // Su entrenador, o el rival, puede decir algo antes.
    slidesOnGimmick(draft, ref, kind);
    const mon = draft.pokemon(ref)!;
    const atk = {
      atk: this.exec.nameOf(draft, ref), atkSide: ref.side, atkTrainer: this.trainerName(draft, ref),
      item: mon.heldItemId ? this.catalog.items.get(mon.heldItemId)?.name ?? '' : '',
    };
    this.mark(draft, ref, kind);
    if (kind === 'mega') {
      // ActivateMegaEvolution: con un movimiento (Rayquaza y Ascenso Draco) o con su piedra.
      const wish = this.exec.forms.wouldChange(draft, ref, ['battle_mega_evolution_move']);
      draft.message(wish ? 'STRINGID_FERVENTWISHREACHED' : 'STRINGID_MEGAEVOREACTING', atk);
      this.exec.forms.tryChange(draft, ref, [wish ? 'battle_mega_evolution_move' : 'battle_mega_evolution_item'], {}, 'mega');
      draft.message('STRINGID_MEGAEVOEVOLVED', { ...atk, buff1: this.catalog.species.get(draft.pokemon(ref)!.speciesId)?.name ?? '' });
      this.afterFormChange(draft, ref);
    } else if (kind === 'ultra_burst') {
      draft.message('STRINGID_ULTRABURSTREACTING', atk);
      this.exec.forms.tryChange(draft, ref, ['battle_ultra_burst'], {}, 'ultra_burst');
      draft.message('STRINGID_ULTRABURSTCOMPLETED', atk);
      this.afterFormChange(draft, ref);
    } else if (kind === 'dynamax') this.dynamax(draft, ref);
    else if (kind === 'tera') this.terastallize(draft, ref, atk);
  }

  /** ActivateTera: su tipo pasa a ser el teratipo (y Ogerpon y Terapagos cambian de forma, con su habilidad nueva). */
  private terastallize(draft: BattleDraft, ref: BattlerRef, atk: Record<string, string>): void {
    const type = this.teraType(draft, ref);
    draft.message('STRINGID_PKMNSTORINGENERGY', atk);
    // BattleScript_IllusionOffAndTerastallization: si aparenta ser uno que cambia de forma al teracristalizar, no puede fingirlo.
    const looks = draft.illusion(ref);
    if (looks && this.catalog.species.get(looks.speciesId)?.formChanges?.some((c) => c.method === 'battle_terastallization')) {
      dropIllusion(draft, this.exec, ref);
      atk = { ...atk, atk: this.exec.nameOf(draft, ref) };
    }
    const events = draft.events.length;
    const changed = this.exec.forms.tryChange(draft, ref, ['battle_terastallization'], { teraType: type });
    draft.events.length = events;
    draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: draft.pokemon(ref)!, silent: true, anim: 'tera', teraType: type });
    draft.message('STRINGID_PKMNTERASTALLIZEDINTO', { ...atk, buffType: type });
    if (changed) this.afterFormChange(draft, ref);
  }

  /** GetBattlerTeraType. */
  teraType(draft: BattleDraft, ref: BattlerRef): PokemonType {
    return teraTypeOf(draft.pokemon(ref)!, this.catalog);
  }

  /** El teratipo si está teracristalizado; null si no. */
  activeTera(draft: BattleDraft, ref: BattlerRef): PokemonType | null {
    return draft.pokemon(ref) && activeGimmick(draft, ref) === 'tera' ? this.teraType(draft, ref) : null;
  }

  /** IsTypeStellarBoosted: con el teratipo Astral, cada tipo se potencia una vez (Terapagos Astral, siempre). */
  stellarBoosted(draft: BattleDraft, ref: BattlerRef, type: PokemonType): boolean {
    return !String(draft.field[`stellarUsed:${ref.side}:${ownerOf(draft, ref)}`] ?? '').split(',').includes(type);
  }

  /** ExpendTypeStellarBoost, al acabar el movimiento. */
  expendStellar(draft: BattleDraft, ref: BattlerRef, type: PokemonType): void {
    if (this.activeTera(draft, ref) !== 'stellar' || String(draft.pokemon(ref)!.speciesId) === 'terapagos_stellar' || !this.stellarBoosted(draft, ref, type)) return;
    const key = `stellarUsed:${ref.side}:${ownerOf(draft, ref)}`;
    draft.setField(key, [String(draft.field[key] ?? ''), type].filter(Boolean).join(','));
  }

  /** ActivateDynamax: tres turnos con más PS, sin sustituto ni Minimización ni el bloqueo de los objetos de elección. */
  private dynamax(draft: BattleDraft, ref: BattlerRef): void {
    const uid = draft.battler(ref)!.pokemonUid;
    draft.setField(`dynamaxTurns:${ref.side}:${uid}`, DYNAMAX_TURNS);
    if (draft.num(ref, 'substitute') > 0) {
      draft.setVol(ref, 'substitute', undefined);
      draft.emit({ type: 'battle.substitute', battleId: draft.id, at: ref, active: false });
    }
    draft.setVol(ref, 'minimized', undefined);
    draft.updateBattler(ref, { lastMoveId: null });
    const giga = !isTransformed(draft, ref) && gigantamaxOf(draft.pokemon(ref)!, this.catalog) !== null;
    draft.message(giga ? 'STRINGID_TIMETOGIGANTAMAX' : 'STRINGID_TIMETODYNAMAX', {});
    // El recuadro cambia de PS y el sprite de forma en el mismo evento.
    const events = draft.events.length;
    if (giga) this.exec.forms.tryChange(draft, ref, ['battle_gigantamax'], { gmaxFactor: true });
    draft.events.length = events;
    const grown = draft.updatePokemon(ref.side, uid, withDynamaxHp(draft.pokemon(ref)!));
    draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: grown, silent: true, anim: 'dynamax' });
    if (feature(this.catalog, 'battleUi.dynamaxMessage')) draft.message(giga ? 'STRINGID_PKMNGIGANTAMAXED' : 'STRINGID_PKMNDYNAMAXED', { atk: this.exec.nameOf(draft, ref), atkSide: ref.side });
  }

  /** UndoDynamax: vuelve a sus PS y a su forma (al tercer turno, al retirarse, al debilitarse o al acabar). */
  undoDynamax(draft: BattleDraft, side: BattlerRef['side'], uid: PokemonUid, announce: BattlerRef | null = null): void {
    if (activeGimmickOf(draft, side, uid) !== 'dynamax') return;
    draft.setField(`gimmick:${side}:${uid}`, undefined);
    draft.setField(`dynamaxTurns:${side}:${uid}`, undefined);
    let mon = draft.pokemonByUid(side, uid);
    if (!mon) return;
    if (!hasFixedHp(mon)) {
      const hp = mon.currentHp <= 0 ? 0 : fixed(mon.currentHp, dynamaxMultiplier(mon.dynamaxLevel ?? 0, true), 1);
      const species = this.catalog.species.get(mon.speciesId);
      const max = species ? monStats(species, mon).hp : mon.stats.hp;
      mon = draft.updatePokemon(side, uid, { currentHp: Math.min(hp, max), stats: { ...mon.stats, hp: max } });
    }
    const species = this.catalog.species.get(mon.speciesId);
    const back = species?.formKind === 'gigantamax' ? this.catalog.species.get(revertedForm(species, 'end_battle') ?? '') : undefined;
    if (species && back) mon = draft.updatePokemon(side, uid, withForm(mon, species, back));
    if (announce) draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: announce, pokemon: mon, silent: true });
  }

  /** HandleEndTurnDynamax: cuenta los turnos. */
  endOfTurn(draft: BattleDraft): void {
    for (const ref of draft.activeRefs()) {
      const uid = draft.battler(ref)!.pokemonUid;
      const key = `dynamaxTurns:${ref.side}:${uid}`;
      const left = draft.fieldNum(key);
      if (left <= 0) continue;
      draft.setField(key, left - 1);
      if (left - 1 === 0) this.undoDynamax(draft, ref.side, uid, ref);
    }
  }

  /** El movimiento Dinamax que sale en vez del suyo. */
  maxMove(draft: BattleDraft, ref: BattlerRef, base: Move): Move {
    if (activeGimmick(draft, ref) !== 'dynamax') return base;
    return maxMoveFor(draft.pokemon(ref)!, base, this.catalog, this.exec.moveType(draft, ref, base));
  }

  /** switchinabilities + effectsafterformchange: la habilidad nueva hace lo suyo como si acabara de salir. */
  private afterFormChange(draft: BattleDraft, ref: BattlerRef): void {
    this.exec.abilities.onEntry(draft, ref);
    this.exec.abilities.clearPrimalWeather(draft);
    this.exec.abilities.onFieldChange(draft);
  }

  /** SetActiveGimmick(GIMMICK_NONE) al acabar el movimiento. */
  clearZMove(draft: BattleDraft, ref: BattlerRef, uid: PokemonUid): void {
    if (activeGimmickOf(draft, ref.side, uid) === 'z_move') draft.setField(`gimmick:${ref.side}:${uid}`, undefined);
  }

  /**
   * CancelerZMoves: "se rodea de Poder Z" y, si hace daño, el movimiento Z ("¡desata toda su fuerza!") con la potencia y
   * la categoría del de base; si es de estado, su efecto Z y después el movimiento tal cual.
   */
  unleashZMove(draft: BattleDraft, ref: BattlerRef, base: Move): Move {
    if (activeGimmick(draft, ref) !== 'z_move') return base;
    const mon = draft.pokemon(ref)!;
    const zMove = zMoveFor(mon, base, this.catalog, this.exec.moveType(draft, ref, base));
    if (!zMove) return base;
    slidesOnGimmick(draft, ref, 'z_move');
    draft.setField(`gimmickUsed:${ref.side}:${ownerOf(draft, ref)}:z_move`, 1);
    const atk = { ...this.exec.scr(draft, ref), atk: this.exec.nameOf(draft, ref), atkSide: ref.side };
    draft.message('STRINGID_ZPOWERSURROUNDS', atk);
    draft.emit({ type: 'battle.general_anim', battleId: draft.id, at: ref, anim: 'z_move' });
    if (base.category === 'status') {
      this.zEffect(draft, ref, base);
      // Extremo Evoboost sustituye a Última Baza (de daño); los de estado siguen siendo ellos mismos.
      return { ...base, special: { kind: 'z' } };
    }
    draft.message('STRINGID_ZMOVEUNLEASHED', atk);
    if (zMove.category === 'status') return zMove;
    return zMove.special?.byType ? { ...zMove, power: zMovePower(base), category: base.category } : zMove;
  }

  /** SetZEffect. */
  private zEffect(draft: BattleDraft, ref: BattlerRef, base: Move): void {
    const mon = draft.pokemon(ref)!;
    const effect = zEffectOf(base, this.exec.typesOf(mon, draft, ref).includes('ghost'));
    const scr = this.exec.scr(draft, ref);
    const stages = draft.battler(ref)!.stages;
    switch (effect) {
      case 'reset_stats':
        draft.updateBattler(ref, { stages: Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, Math.max(0, v)])) as unknown as typeof stages });
        return draft.message('STRINGID_ZMOVERESETSSTATS', scr);
      case 'all_stats_up_1': {
        const all = ['attack', 'defense', 'spAttack', 'spDefense', 'speed'] as const;
        if (all.every((s) => stages[s] >= 6)) return;
        draft.message('STRINGID_ZMOVEALLSTATSUP', scr);
        for (const s of all) this.exec.changeStatBy(draft, ref, s, 1, ref);
        return;
      }
      case 'boost_crits':
        if (draft.hasVolatile(ref, 'focus_energy')) return;
        draft.addVolatile(ref, 'focus_energy');
        return draft.message('STRINGID_ZMOVEZBOOSTCRIT', scr);
      case 'follow_me':
        draft.followMe[ref.side] = ref;
        return draft.message('STRINGID_PKMNCENTERATTENTION', { def: this.exec.nameOf(draft, ref), defSide: ref.side });
      case 'recover_hp':
        if (mon.currentHp >= mon.stats.hp) return;
        this.exec.heal(draft, ref, mon.stats.hp);
        return draft.message('STRINGID_ZMOVERESTOREHP', scr);
      case 'restore_replacement_hp':
        // El que salga en su sitio se cura del todo (lo mira sendOut, como Deseo Cura).
        draft.setField(`healingWish:${ref.side}:${ref.slot}`, 3);
        return draft.message('STRINGID_ZMOVEHPTRAP', scr);
      default: {
        const m = /^(atk|def|spd|spatk|spdef|acc|evsn)_up_(\d)$/.exec(effect);
        const stat = m ? Z_STATS[m[1] ?? ''] : undefined;
        if (stat) this.exec.changeStatBy(draft, ref, stat, Number(m![2]), ref);
      }
    }
  }

  /** TryPrimalReversion: Groudon con el Orbe Rojo y Kyogre con el Orbe Azul, al salir (antes que su habilidad). */
  primalReversion(draft: BattleDraft, ref: BattlerRef): void {
    if (!this.exec.forms.tryChange(draft, ref, ['battle_primal_reversion'], {}, 'primal')) return;
    draft.message('STRINGID_PKMNREVERTEDTOPRIMAL', this.exec.scr(draft, ref));
  }
}
