import { gen } from '../../../config/BattleRules';
import type { BattlerRef } from '../../../battle/BattleTypes';
import type { FormChangeAnim } from '../../../events/DomainEvent';
import type { Move } from '../../../pokemon/Move';
import { formChangeTarget, hasFormChangeMethod, withForm, type FormChangeContext } from '../../../pokemon/FormChanges';
import type { BattleCatalog } from './BattleCatalog';
import type { BattleDraft } from './BattleDraft';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import { activeGimmick, withDynamaxHp } from './Gimmicks';
import type { MoveExecutor } from './MoveExecutor';

/**
 * Los cambios de forma en combate de las tablas del original (TryBattleFormChange con FORM_CHANGE_BATTLE_*): al final
 * del turno (Modo Daruma, Agrupamiento, Escudo Limitado, Agrupamiento, Mutapetito), al salir (Agrupamiento y Escudo
 * Limitado, Teracambio), antes y después de un movimiento (Cambio Táctico, Canto Arcaico), al recibir un golpe (Disfraz,
 * Cara de Hielo, Tragamisil), al herirse por la confusión, al empezar el combate (Zacian y Zamazenta con su objeto,
 * Xerneas, Minior) y durante un movimiento (Tragamisil con Surf o Buceo).
 */
export class BattleForms {
  constructor(
    private readonly exec: MoveExecutor,
    private readonly catalog: BattleCatalog,
  ) {}

  /** Lo que hace falta saber para decidir un cambio de forma (clima, objeto, PS…). */
  private ctx(draft: BattleDraft, ref: BattlerRef, extra: Partial<FormChangeContext> = {}): FormChangeContext {
    const mon = draft.pokemon(ref);
    return {
      heldItemId: mon?.heldItemId ? String(mon.heldItemId) : null,
      abilityId: this.exec.abilityOf(draft, ref),
      status: mon?.status.kind ?? 'none',
      hp: mon?.currentHp ?? 0,
      maxHp: mon?.stats.hp ?? 1,
      level: mon?.level ?? 1,
      moves: (mon?.moves ?? []).map((m) => String(m.moveId)),
      ...extra,
    };
  }

  /** CanBattlerFormChange: transformado no cambia de forma (desde la 5.ª, B_TRANSFORM_FORM_CHANGES). */
  private locked(draft: BattleDraft, ref: BattlerRef): boolean {
    return draft.num(ref, 'transformed') > 0 && gen(this.catalog, 'transformFormChanges') >= 5;
  }

  /**
   * TryBattleFormChange: con el primer método que cambia la forma, la nueva forma (misma naturaleza, IV, EV; la habilidad
   * de su hueco). No cambia si está transformado. Guarda la especie de antes (changedSpecies) para volver al acabar.
   */
  tryChange(draft: BattleDraft, ref: BattlerRef, methods: readonly string[], extra: Partial<FormChangeContext> = {}, anim?: FormChangeAnim): boolean {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp <= 0) return false;
    if (this.locked(draft, ref)) return false;
    const species = this.catalog.species.get(mon.speciesId);
    if (!species) return false;
    for (const method of methods) {
      if (!hasFormChangeMethod(species, method)) continue;
      const into = formChangeTarget(species, method, this.ctx(draft, ref, extra));
      if (into === species.id) continue;
      const target = this.catalog.species.get(into);
      if (!target) continue;
      if (draft.field[`changedSpecies:${ref.side}:${mon.uid}`] === undefined) draft.setField(`changedSpecies:${ref.side}:${mon.uid}`, String(species.id));
      const changed = draft.updatePokemon(ref.side, mon.uid, this.keepDynamaxHp(draft, ref, mon, withForm(mon, species, target)));
      // La habilidad de la forma nueva. Si es la misma de antes (Meloetta, los de Gigamax), sigue la que le hayan puesto
      // (Intercambio, Abatidoras…); al megaevolucionar, siempre la de la megaevolución.
      const mega = /mega/.test(target.formKind ?? '');
      if (mega || String(changed.abilityId) !== String(mon.abilityId)) this.exec.abilities.set(draft, ref, undefined);
      // RecalcBattlerStats: estadísticas y tipos de la forma nueva (Truco Fuerza, Cambiavelocidad o Anegar dejan de contar).
      for (const key of ['stat:attack', 'stat:defense', 'stat:speed', 'stat:spAttack', 'stat:spDefense', 'types']) draft.setVol(ref, key, undefined);
      // Desde la 6.ª, cambiar de forma le devuelve el peso que se había quitado con Aligerar.
      if (gen(this.catalog, 'autotomizeFormChange') >= 6) draft.setVol(ref, 'weightCut', undefined);
      // Los textos los pone cada guion (BattleScript_*), no la escena.
      draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: changed, silent: true, ...(anim ? { anim } : {}) });
      return true;
    }
    return false;
  }

  /** RecalcBattlerStats con Dinamax activo: la forma nueva también tiene los PS aumentados. */
  private keepDynamaxHp(draft: BattleDraft, ref: BattlerRef, before: PokemonData, after: PokemonData): PokemonData {
    if (activeGimmick(draft, ref) !== 'dynamax' || draft.fieldNum(`dynamaxTurns:${ref.side}:${before.uid}`) <= 0 || this.catalog.species.get(after.speciesId)?.formKind === 'gigantamax') return after;
    const max = withDynamaxHp({ ...after, currentHp: after.stats.hp }).stats.hp;
    return { ...after, currentHp: Math.min(max, before.currentHp + Math.max(0, max - before.stats.hp)), stats: { ...after.stats, hp: max } };
  }

  /** HandleEndTurnFormChange: Mutapetito, y Modo Daruma, Banco, Escudo Limitado y Agrupamiento por sus PS. */
  endOfTurn(draft: BattleDraft, ref: BattlerRef): void {
    const ability = this.exec.abilityOf(draft, ref);
    // Teracristalizado no cambia al final del turno (CanBattlerFormChange).
    if (activeGimmick(draft, ref) === 'tera') return;
    const scr = this.exec.scr(draft, ref);
    if (ability === 'power_construct') {
      if (!this.wouldChange(draft, ref, ['battle_turn_end', 'battle_hp_percent_turn_end'])) return;
      // BattleScript_PowerConstruct.
      draft.message('STRINGID_POWERCONSTRUCTPRESENCEOFMANY', {});
      this.exec.abilities.popup(draft, ref, ability);
      this.tryChange(draft, ref, ['battle_turn_end', 'battle_hp_percent_turn_end']);
      draft.message('STRINGID_POWERCONSTRUCTTRANSFORM', { atk: scr['scr'] ?? '', atkSide: ref.side });
      return;
    }
    if (ability === 'hunger_switch') {
      // BattleScript_BattlerFormChangeNoPopup.
      this.tryChange(draft, ref, ['battle_turn_end', 'battle_hp_percent_turn_end']);
      return;
    }
    if (!this.wouldChange(draft, ref, ['battle_turn_end', 'battle_hp_percent_turn_end'])) return;
    this.exec.abilities.popup(draft, ref, ability);
    this.tryChange(draft, ref, ['battle_turn_end', 'battle_hp_percent_turn_end']);
    if (ability === 'zen_mode') {
      // gZenModeStringIds: "¡Se activó el Modo Daruma!" en la forma Daruma, "¡Terminó!" al volver.
      const zen = String(draft.pokemon(ref)?.speciesId ?? '').includes('_zen');
      draft.message(zen ? 'STRINGID_ZENMODETRIGGERED' : 'STRINGID_ZENMODEENDED', { ...scr, scrAbility: this.exec.abilities.name(ability) });
    }
  }

  /** Al salir: ABILITYEFFECT_SWITCH_IN_FORM_CHANGE (Agrupamiento, Escudo Limitado) y Teracambio (con su texto). */
  onSwitchIn(draft: BattleDraft, ref: BattlerRef): void {
    const ability = this.exec.abilityOf(draft, ref);
    // Cambio Heroico: la primera vez que Palafin vuelve en su forma Heroica, lo anuncia.
    const mon = draft.pokemon(ref);
    if (ability === 'zero_to_hero' && mon && String(mon.speciesId) === 'palafin_hero' && draft.field[`heroAnnounced:${ref.side}:${mon.uid}`] === undefined) {
      draft.setField(`heroAnnounced:${ref.side}:${mon.uid}`, 1);
      this.exec.abilities.popup(draft, ref, ability);
      draft.message('STRINGID_ZEROTOHEROTRANSFORMATION', this.exec.scr(draft, ref));
    }
    if (this.wouldChange(draft, ref, ['battle_hp_percent_send_out'])) {
      this.exec.abilities.popup(draft, ref, ability);
      this.tryChange(draft, ref, ['battle_hp_percent_send_out']);
    }
    if (this.wouldChange(draft, ref, ['battle_switch_in'])) {
      this.exec.abilities.popup(draft, ref, ability);
      this.tryChange(draft, ref, ['battle_switch_in']);
      draft.message('STRINGID_PKMNTRANSFORMED', this.exec.scr(draft, ref));
    }
  }

  /** TryFormChangeBeforeMove: Cambio Táctico (Escudo Real a la forma Escudo; un ataque a la forma Filo). */
  beforeMove(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    const extra = { move: String(move.id), moveCategory: move.category };
    if (!this.wouldChange(draft, ref, ['battle_before_move', 'battle_before_move_category'], extra)) return;
    // BattleScript_BattlerFormChange: el recuadro de la habilidad y el cambio.
    this.exec.abilities.popup(draft, ref, this.exec.abilityOf(draft, ref));
    this.tryChange(draft, ref, ['battle_before_move', 'battle_before_move_category'], extra);
  }

  /** FORM_CHANGE_BATTLE_AFTER_MOVE (Meloetta con Canto Arcaico) y _HP_PERCENT_DURING_MOVE (Tragamisil con Surf o Buceo). */
  afterMove(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    const extra = { move: String(move.id), moveCategory: move.category };
    if (this.tryChange(draft, ref, ['battle_after_move'], extra)) draft.message('STRINGID_PKMNTRANSFORMED', this.exec.scr(draft, ref));
    this.tryChange(draft, ref, ['battle_hp_percent_during_move'], extra);
  }

  /** DoesBattlerNegateDamage: Disfraz con Mimikyu disfrazado, Cara de Hielo con Eiscue con hielo ante un golpe físico. */
  negatesDamage(draft: BattleDraft, ref: BattlerRef, move: Move): boolean {
    if (this.locked(draft, ref)) return false;
    const ability = this.exec.abilityOf(draft, ref);
    const species = String(draft.pokemon(ref)?.speciesId ?? '');
    if (ability === 'disguise' && (species === 'mimikyu' || species === 'mimikyu_totem_disguised')) return true;
    return ability === 'ice_face' && species === 'eiscue' && move.category === 'physical';
  }

  /**
   * ABILITYEFFECT_FORM_CHANGE_ON_HIT: el que recibe el golpe cambia de forma por su categoría. Disfraz pierde 1/8 de sus PS
   * (B_DISGUISE_HP_LOSS, Gen 8+) y "¡El disfraz ha servido de señuelo!"; Cara de Hielo, "transformado"; Tragamisil escupe
   * su presa al atacante (1/4 de sus PS y, con Arrastrado, baja su Defensa; con Engullido, lo paraliza).
   */
  onHit(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): void {
    const ability = this.exec.abilityOf(draft, targetRef);
    const before = String(draft.pokemon(targetRef)?.speciesId ?? '');
    if (!this.wouldChange(draft, targetRef, ['battle_hit_by_move_category'], { moveCategory: move.category })) return;
    this.exec.abilities.popup(draft, targetRef, ability);
    this.tryChange(draft, targetRef, ['battle_hit_by_move_category'], { moveCategory: move.category });
    if (ability === 'disguise') {
      draft.message('STRINGID_PKMNDISGUISEWASBUSTED', this.exec.scr(draft, targetRef));
      const mon = draft.pokemon(targetRef);
      if (mon && gen(this.catalog, 'disguiseHpLoss') >= 8) this.exec.indirect(draft, targetRef, Math.max(1, Math.floor(mon.stats.hp / 8)));
    } else if (ability === 'ice_face') {
      draft.message('STRINGID_PKMNTRANSFORMED', this.exec.scr(draft, targetRef));
    } else if (ability === 'gulp_missile') {
      const attacker = draft.pokemon(userRef);
      if (!attacker || attacker.currentHp <= 0) return;
      if (this.exec.abilityOf(draft, userRef) !== 'magic_guard') this.exec.indirect(draft, userRef, Math.max(1, Math.floor(attacker.stats.hp / 4)));
      if ((draft.pokemon(userRef)?.currentHp ?? 0) <= 0) return;
      if (before.includes('gorging')) this.exec.tryStatus(draft, userRef, 'paralysis', move, false, targetRef);
      else if (before.includes('gulping')) this.exec.changeStatBy(draft, userRef, 'defense', -1, targetRef);
    }
  }

  /** FORM_CHANGE_BATTLE_HIT_BY_CONFUSION_SELF_DMG: Disfraz y Cara de Hielo también caen al herirse por la confusión. */
  onConfusionHit(draft: BattleDraft, ref: BattlerRef): boolean {
    const ability = this.exec.abilityOf(draft, ref);
    if (!this.wouldChange(draft, ref, ['battle_hit_by_confusion_self_dmg'])) return false;
    this.exec.abilities.popup(draft, ref, ability);
    this.tryChange(draft, ref, ['battle_hit_by_confusion_self_dmg']);
    if (ability === 'disguise') {
      draft.message('STRINGID_PKMNDISGUISEWASBUSTED', this.exec.scr(draft, ref));
      const mon = draft.pokemon(ref);
      if (mon && gen(this.catalog, 'disguiseHpLoss') >= 8) this.exec.indirect(draft, ref, Math.max(1, Math.floor(mon.stats.hp / 8)));
    }
    return true;
  }

  /** ¿Cambiaría de forma por alguno de estos métodos? */
  wouldChange(draft: BattleDraft, ref: BattlerRef, methods: readonly string[], extra: Partial<FormChangeContext> = {}): boolean {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp <= 0 || this.locked(draft, ref)) return false;
    const species = this.catalog.species.get(mon.speciesId);
    if (!species) return false;
    return methods.some((m) => hasFormChangeMethod(species, m) && formChangeTarget(species, m, this.ctx(draft, ref, extra)) !== species.id && !!this.catalog.species.get(formChangeTarget(species, m, this.ctx(draft, ref, extra))));
  }
}
