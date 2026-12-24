import { gen } from '../../../config/BattleRules';
import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Item } from '../../../items/Item';
import type { Move } from '../../../pokemon/Move';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { BattleStat } from '../../../pokemon/Stats';
import { clampStage } from '../../../pokemon/Stats';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import type { RandomSource } from '../../RandomSource';
import type { BattleCatalog } from './BattleCatalog';
import type { BattleDraft } from './BattleDraft';

/** Efecto al llevarlo de un objeto (HOLD_EFFECT_* sin prefijo, en minúsculas) con sus parámetros. */
export interface HoldInfo {
  readonly item: Item;
  readonly effect: string;
  readonly param: number;
  readonly type: string | null;
}

/** Lo que el cálculo de daño necesita saber de los objetos del atacante y del defensor. */
export interface DamageItems {
  readonly attacker: HoldInfo | null;
  readonly defender: HoldInfo | null;
}

/** Estadística que sube cada baya de pellizco (HOLD_EFFECT_*_UP). */
const PINCH_STAT: Readonly<Record<string, BattleStat>> = {
  attack_up: 'attack', defense_up: 'defense', speed_up: 'speed', sp_attack_up: 'spAttack', sp_defense_up: 'spDefense',
};

/** Estados que cura cada baya (HOLD_EFFECT_CURE_*) y el texto del original. */
const CURE_BERRY: Readonly<Record<string, { readonly status: readonly MajorStatusKind[]; readonly text: string }>> = {
  cure_par: { status: ['paralysis'], text: 'STRINGID_PKMNSITEMCUREDPARALYSIS' },
  cure_slp: { status: ['sleep'], text: 'STRINGID_PKMNSITEMWOKEIT' },
  cure_psn: { status: ['poison', 'toxic'], text: 'STRINGID_PKMNSITEMCUREDPOISON' },
  cure_brn: { status: ['burn'], text: 'STRINGID_PKMNSITEMHEALEDBURN' },
  cure_frz: { status: ['freeze', 'frostbite'], text: 'STRINGID_PKMNSITEMDEFROSTEDIT' },
};

/** Sabores que no le gustan a cada naturaleza (las bayas que confunden): la que baja la estadística. */
const DISLIKED_FLAVOR: Readonly<Record<string, string>> = { attack: 'spicy', defense: 'sour', speed: 'sweet', spAttack: 'dry', spDefense: 'bitter' };

/**
 * Objetos equipados en combate (battle_util.c: ItemBattleEffects y los modificadores de daño, velocidad,
 * precisión y crítico). El motor los consulta en cada momento en que el original los mira.
 */
export class HeldItems {
  constructor(
    private readonly catalog: BattleCatalog,
    private readonly random: RandomSource,
  ) {}

  /** Zona Mágica: los objetos no hacen nada mientras dura (lo pone el motor al empezar cada acción). */
  suppressed = false;
  /** El combate que se está mirando (para Embargo). */
  private draft: BattleDraft | null = null;

  /** Se fija en lo que quita los objetos en este combate: Zona Mágica y Embargo. */
  look(draft: BattleDraft): void {
    this.draft = draft;
    this.suppressed = draft.fieldNum('magicRoom') > 0;
  }

  /** Embargo: no puede usar su objeto. */
  private embargoed(mon: PokemonData): boolean {
    return this.draft?.activeRefs().some((r) => this.draft!.num(r, 'embargo') > 0 && this.draft!.battler(r)?.pokemonUid === mon.uid) ?? false;
  }

  /** Lo que se necesita de las habilidades y del ejecutor (Nerviosismo, Gula, Maduración, Carrillo, Simbiosis…). */
  hooks: {
    ability(draft: BattleDraft, ref: BattlerRef): string;
    heal(draft: BattleDraft, ref: BattlerRef, amount: number): void;
    popup(draft: BattleDraft, ref: BattlerRef): void;
    unnerved(draft: BattleDraft, ref: BattlerRef): boolean;
    ally(draft: BattleDraft, ref: BattlerRef): BattlerRef | null;
  } | null = null;

  /** Su objeto, si puede usarlo ahora. `clumsy`: también el que no puede por ser Torpe. */
  info(mon: PokemonData | null | undefined, clumsy = false): HoldInfo | null {
    // Zoquete: no usa su objeto.
    if (!mon?.heldItemId || mon.isEgg || this.suppressed || (mon.abilityId === 'klutz' && !clumsy) || this.embargoed(mon)) return null;
    const item = this.catalog.items.get(mon.heldItemId);
    if (!item?.holdEffect) return null;
    return { item, effect: item.holdEffect, param: item.holdParam ?? 0, type: item.holdType ?? null };
  }

  /** HOLD_EFFECT del Pokémon de ese hueco, o null. */
  effectOf(draft: BattleDraft, ref: BattlerRef): string | null {
    return this.info(draft.pokemon(ref))?.effect ?? null;
  }

  /** ¿Es una baya? */
  private isBerry(item: Item): boolean {
    return item.pocket === 'berries';
  }

  /** Gasta el objeto (bayas, gemas, Banda Focus…). `later`: Simbiosis espera a que acabe el movimiento (passPending). */
  consume(draft: BattleDraft, ref: BattlerRef, later = false): void {
    const mon = draft.pokemon(ref);
    if (!mon?.heldItemId) return;
    const id = String(mon.heldItemId);
    const item = this.catalog.items.get(id);
    draft.updatePokemon(ref.side, mon.uid, { heldItemId: null });
    // Para Reciclaje, Recogida, Cosecha, Rumia, Eructo y Liviano.
    draft.setField(`consumed:${ref.side}:${mon.uid}`, id);
    draft.setVol(ref, 'consumedThisTurn', id);
    draft.setVol(ref, 'unburden', 1);
    const hooks = this.hooks;
    if (item && this.isBerry(item)) {
      draft.setVol(ref, 'lastBerry', id);
      draft.setVol(ref, 'ateBerry', 1);
      // Carrillo: un tercio de sus PS al comerse una baya.
      if (hooks?.ability(draft, ref) === 'cheek_pouch') {
        hooks.popup(draft, ref);
        hooks.heal(draft, ref, Math.floor(mon.stats.hp / 3));
      }
    }
    if (later) draft.setVol(ref, 'symbiosisPending', 1);
    else this.passItem(draft, ref);
  }

  /** Lo que Simbiosis tenía pendiente de pasar al acabar el movimiento (MoveEndSymbiosis). */
  passPending(draft: BattleDraft, ref: BattlerRef): void {
    if (draft.num(ref, 'symbiosisPending') === 0) return;
    draft.setVol(ref, 'symbiosisPending', undefined);
    if (!draft.pokemon(ref)?.heldItemId) this.passItem(draft, ref);
  }

  /** Simbiosis: el aliado le pasa su objeto a quien acaba de quedarse sin el suyo. */
  private passItem(draft: BattleDraft, ref: BattlerRef): void {
    const hooks = this.hooks;
    const mon = draft.pokemon(ref);
    if (!mon) return;
    const ally = hooks?.ally(draft, ref);
    const allyMon = ally ? draft.pokemon(ally) : null;
    if (hooks && ally && allyMon?.heldItemId && hooks.ability(draft, ally) === 'symbiosis') {
      hooks.popup(draft, ally);
      draft.updatePokemon(ref.side, mon.uid, { heldItemId: allyMon.heldItemId });
      draft.updatePokemon(ally.side, allyMon.uid, { heldItemId: null });
      draft.message('STRINGID_SYMBIOSISITEMPASS', { scr: allyMon.nickname ?? '', scrSide: ally.side, eff: mon.nickname ?? '', effSide: ref.side, item: this.catalog.items.get(allyMon.heldItemId)?.name ?? '' });
      draft.setVol(ref, 'unburden', undefined);
    }
  }

  // ------------------------------------------------------------ modificadores

  /** GetBattlerTotalSpeedStat: Pañuelo Elegido ×1,5; Bola Férrea, Brazal Firme y los Recios ×0,5; Polvo Veloz ×2 (Ditto). */
  speedMultiplier(mon: PokemonData): number {
    const hold = this.info(mon);
    switch (hold?.effect) {
      case 'choice_scarf':
        return 1.5;
      case 'iron_ball':
      case 'macho_brace':
      case 'power_item':
        return 0.5;
      case 'quick_powder':
        return mon.speciesId === 'ditto' ? 2 : 1;
      default:
        return 1;
    }
  }

  /** CalcCritChanceStage: Periscopio/Garra Afilada +1, Puño Suerte +2 (Chansey), Puerro +2 (Farfetch'd y Sirfetch'd). */
  critStages(mon: PokemonData): number {
    const hold = this.info(mon);
    if (hold?.effect === 'scope_lens') return 1;
    if (hold?.effect === 'lucky_punch' && mon.speciesId === 'chansey') return 2;
    if (hold?.effect === 'leek' && (mon.speciesId === 'farfetchd' || mon.speciesId.startsWith('farfetchd_') || mon.speciesId === 'sirfetchd')) return 2;
    return 0;
  }

  /**
   * GetTotalAccuracy: Lupa (+10 %), Telescopio (+20 % si el objetivo ya ha actuado) y, del objetivo, Polvo Brillo
   * e Incienso Lento (−10 %).
   */
  accuracyMultiplier(user: PokemonData, target: PokemonData, targetActed: boolean): number {
    let mult = 1;
    const mine = this.info(user);
    if (mine?.effect === 'wide_lens') mult *= 1 + (mine.param || 10) / 100;
    if (mine?.effect === 'zoom_lens' && targetActed) mult *= 1 + (mine.param || 20) / 100;
    const theirs = this.info(target);
    if (theirs?.effect === 'evasion_up') mult *= (100 - (theirs.param || 10)) / 100;
    return mult;
  }

  /** Garra Rápida (HOLD_EFFECT_QUICK_CLAW): el porcentaje de veces que actúa primero en su prioridad. */
  quickClaw(mon: PokemonData): boolean {
    const hold = this.info(mon);
    return hold?.effect === 'quick_claw' && this.random.nextInt(100) < (hold.param || 20);
  }

  /** Cola Plúmbea / Incienso Lento-Pleno: actúa el último dentro de su prioridad. */
  movesLast(mon: PokemonData): boolean {
    return this.info(mon)?.effect === 'lagging_tail';
  }

  /** Objetos de elección: el movimiento al que obligan, si ya lo usó. */
  choiceLocked(mon: PokemonData, lastMoveId: string | null): string | null {
    const effect = this.info(mon)?.effect;
    if (!lastMoveId || (effect !== 'choice_band' && effect !== 'choice_specs' && effect !== 'choice_scarf')) return null;
    return mon.moves.some((m) => m.moveId === lastMoveId) ? lastMoveId : null;
  }

  // -------------------------------------------------------------- al recibir

  /**
   * Cinta Focus (10 % de veces) y Banda Focus (con los PS al máximo): se queda con 1 PS. Devuelve el
   * daño que se hace de verdad.
   */
  endure(draft: BattleDraft, ref: BattlerRef, amount: number, name: () => Record<string, string>): number {
    const mon = draft.pokemon(ref);
    if (!mon || amount < mon.currentHp) return amount;
    const hold = this.info(mon);
    if (hold?.effect === 'focus_band' && this.random.nextInt(100) < (hold.param || 10)) {
      draft.anim(ref, 'hung_on');
      draft.message('STRINGID_PKMNHUNGONWITHX', { ...name(), item: hold.item.name });
      return mon.currentHp - 1;
    }
    if (hold?.effect === 'focus_sash' && mon.currentHp === mon.stats.hp) {
      draft.anim(ref, 'hung_on');
      draft.message('STRINGID_PKMNHUNGONWITHX', { ...name(), item: hold.item.name });
      this.consume(draft, ref);
      return mon.currentHp - 1;
    }
    return amount;
  }

  // ------------------------------------------------------ bayas y curaciones

  /**
   * ItemBattleEffects(ITEMEFFECT_NORMAL): las bayas que miran los PS o el estado, cuando toca (al recibir daño, al
   * final del turno o al cambiar el estado). Devuelve si se gastó algo.
   */
  checkBerries(draft: BattleDraft, ref: BattlerRef, heal: (amount: number) => void, who: () => Record<string, string>, raise: (stat: BattleStat, amount: number) => boolean, force = false): boolean {
    const mon = draft.pokemon(ref);
    const hold = this.info(mon);
    if (!mon || !hold || mon.currentHp === 0) return false;
    const { effect, item } = hold;
    // Nerviosismo: los rivales no pueden comerse las bayas.
    if (this.isBerry(item) && !force && this.hooks?.unnerved(draft, ref)) return false;
    // Maduración: el doble de efecto de las bayas; Gula: las de pellizco a la mitad de los PS.
    const ripen = this.isBerry(item) && this.hooks?.ability(draft, ref) === 'ripen' ? 2 : 1;
    const gluttony = this.hooks?.ability(draft, ref) === 'gluttony';
    const param = effect.endsWith('_up') || effect === 'critical_up' || effect === 'random_stat_up' ? (gluttony ? 2 : hold.param) : hold.param;
    const rawHeal = heal;
    heal = (n: number) => rawHeal(n * ripen);
    const max = mon.stats.hp;
    // `force`: se la come ya (Picadura, Atiborramiento, Hora del Té, Lanzamiento) aunque no le haga falta.
    // Con Anticura no se come las que curan PS (desde la 5.ª).
    if (['restore_hp', 'restore_pct_hp', 'confuse_flavor'].includes(effect) && this.healBlocked(draft, ref)) return false;
    const quarter = force || mon.currentHp <= Math.floor(max / 4);
    const half = force || mon.currentHp <= Math.floor(max / 2);
    const params = { ...who(), item: item.name };
    switch (effect) {
      case 'restore_hp':
        // Baya Aranja (10 PS), Zumo de Baya (20): a la mitad de los PS.
        if (!half) return false;
        this.anim(draft, ref, item, true);
        heal(param || 10);
        draft.message('STRINGID_PKMNSITEMRESTOREDHEALTH', params);
        this.consume(draft, ref);
        return true;
      case 'restore_pct_hp':
        // Baya Zidra: un 25 % de los PS máximos a la mitad.
        if (!half) return false;
        this.anim(draft, ref, item, true);
        heal(Math.floor((max * (param || 25)) / 100));
        draft.message('STRINGID_PKMNSITEMRESTOREDHEALTH', params);
        this.consume(draft, ref);
        return true;
      case 'confuse_flavor': {
        // B_CONFUSE_BERRIES_HEAL Gen 8+: a una cuarta parte, cura un tercio; confunde si no le gusta el sabor.
        // En la 7.ª, media vida; antes, 1/8 a la mitad de los PS.
        const berries = gen(this.catalog, 'confuseBerriesHeal');
        if (berries >= 7 ? !quarter : !half) return false;
        this.anim(draft, ref, item, true);
        heal(Math.floor(max / (berries >= 8 ? param || 3 : berries === 7 ? 2 : 8)));
        draft.message('STRINGID_PKMNSITEMRESTOREDHEALTH', params);
        this.consume(draft, ref);
        // Si la naturaleza le baja la estadística de ese sabor, no le gusta y se confunde.
        const lowered = natureLowers(mon.nature);
        if (lowered && DISLIKED_FLAVOR[lowered] === item.holdFlavor && !draft.hasVolatile(ref, 'confusion')) {
          draft.addVolatile(ref, 'confusion');
          draft.setVol(ref, 'confusion', 2 + this.random.nextInt(4));
          draft.message('STRINGID_PKMNWASCONFUSED', params);
        }
        return true;
      }
      case 'attack_up':
      case 'defense_up':
      case 'speed_up':
      case 'sp_attack_up':
      case 'sp_defense_up': {
        // Bayas de pellizco: a una cuarta parte de los PS (param 4), +1 a su estadística.
        if (!force && mon.currentHp > Math.floor(max / (param || 4))) return false;
        const stat = PINCH_STAT[effect];
        if (!stat || !raise(stat, 1)) return false;
        this.consume(draft, ref);
        return true;
      }
      case 'micle_berry':
        // Baya Lagro: a una cuarta parte, el siguiente movimiento con más precisión.
        if (!force && mon.currentHp > Math.floor(max / (param || 4))) return false;
        draft.setVol(ref, 'micle', 1);
        this.anim(draft, ref, item);
        draft.message('STRINGID_MICLEBERRYACTIVATES', params);
        this.consume(draft, ref);
        return true;
      case 'berserk_gene':
        // Gen Berserker: +2 Ataque y confusión al salir.
        if (!raise('attack', 2)) return false;
        if (!draft.hasVolatile(ref, 'confusion') && this.hooks?.ability(draft, ref) !== 'own_tempo') {
          draft.addVolatile(ref, 'confusion');
          draft.setVol(ref, 'confusion', 2 + this.random.nextInt(4));
          draft.message('STRINGID_PKMNWASCONFUSED', { eff: who()['scr'] ?? '', effSide: who()['scrSide'] ?? '' });
        }
        this.consume(draft, ref);
        return true;
      case 'critical_up':
        // Baya Zonlan: a una cuarta parte, prepara críticos (+2, como Foco Energía).
        if ((!force && mon.currentHp > Math.floor(max / (param || 4))) || draft.hasVolatile(ref, 'focus_energy')) return false;
        draft.addVolatile(ref, 'focus_energy');
        this.anim(draft, ref, item);
        draft.message('STRINGID_PKMNUSEDXTOGETPUMPED', params);
        this.consume(draft, ref);
        return true;
      case 'random_stat_up': {
        // Baya Arabol: +2 a una estadística al azar que pueda subir.
        if (!force && mon.currentHp > Math.floor(max / (param || 4))) return false;
        const stats: BattleStat[] = ['attack', 'defense', 'speed', 'spAttack', 'spDefense'];
        const stages = draft.battler(ref)?.stages;
        const candidates = stats.filter((s) => (stages?.[s] ?? 0) < 6);
        const pick = candidates[this.random.nextInt(Math.max(1, candidates.length))];
        if (!pick || !raise(pick, 2)) return false;
        this.consume(draft, ref);
        return true;
      }
      case 'restore_pp': {
        // Baya Zanama: 10 PP al movimiento que se ha quedado sin ninguno.
        const index = mon.moves.findIndex((m) => m.pp === 0);
        if (index < 0) return false;
        const slot = mon.moves[index]!;
        const move = this.catalog.moves.get(slot.moveId);
        const maxPp = move ? Math.floor(move.pp * (5 + (slot.ppUps ?? 0)) / 5) : param || 10;
        draft.updatePokemon(ref.side, mon.uid, { moves: mon.moves.map((m, i) => (i === index ? { ...m, pp: Math.min(maxPp, param || 10) } : m)) });
        this.anim(draft, ref, item);
        draft.message('STRINGID_PKMNSITEMRESTOREDPP', { ...params, buff1: move?.name ?? String(slot.moveId) });
        this.consume(draft, ref);
        return true;
      }
      default:
        return this.checkStatusBerry(draft, ref, params);
    }
  }

  /** B_HEAL_BLOCKING: desde la 5.ª, Anticura también para lo que curan los objetos. */
  private healBlocked(draft: BattleDraft, ref: BattlerRef): boolean {
    return draft.num(ref, 'healBlock') > 0 && gen(this.catalog, 'healBlocking') >= 5;
  }

  /** El objeto que se usa (B_ANIM_HELD_ITEM_EFFECT o _BERRY) y, si cura, el brillo de curarse. */
  private anim(draft: BattleDraft, ref: BattlerRef, item: Item, heals = false): void {
    // La IA rival ya sabe qué lleva (RecordItemEffectBattle).
    const mon = draft.pokemon(ref);
    if (mon) draft.setField(`seenItem:${mon.uid}`, String(item.id));
    draft.anim(ref, this.isBerry(item) ? 'held_berry' : 'held_item');
    if (heals) draft.anim(ref, 'simple_heal');
  }

  /** Bayas que curan un estado (y Baya Ziuela, todos). */
  private checkStatusBerry(draft: BattleDraft, ref: BattlerRef, params: Record<string, string>): boolean {
    const mon = draft.pokemon(ref);
    const hold = this.info(mon);
    if (!mon || !hold) return false;
    const status = mon.status.kind;
    if (hold.effect === 'cure_confusion' || (hold.effect === 'cure_status' && draft.hasVolatile(ref, 'confusion') && status === 'none')) {
      if (!draft.hasVolatile(ref, 'confusion')) return false;
      draft.removeVolatile(ref, 'confusion');
      draft.setVol(ref, 'confusion', undefined);
      this.anim(draft, ref, hold.item);
      draft.message('STRINGID_PKMNSITEMSNAPPEDOUT', params);
      this.consume(draft, ref);
      return true;
    }
    if (status === 'none') return false;
    const cure = CURE_BERRY[hold.effect];
    if (hold.effect !== 'cure_status' && !cure?.status.includes(status)) return false;
    draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
    draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status });
    if (hold.effect === 'cure_status') {
      draft.removeVolatile(ref, 'confusion');
      draft.setVol(ref, 'confusion', undefined);
    }
    this.anim(draft, ref, hold.item);
    draft.message(cure?.text ?? 'STRINGID_PKMNSITEMNORMALIZEDSTATUS', params);
    this.consume(draft, ref);
    return true;
  }

  /** Hierba Blanca: deja en 0 las estadísticas que han bajado. */
  whiteHerb(draft: BattleDraft, ref: BattlerRef, who: () => Record<string, string>): void {
    const hold = this.info(draft.pokemon(ref));
    const b = draft.battler(ref);
    if (hold?.effect !== 'white_herb' || !b) return;
    const lowered = Object.entries(b.stages).filter(([, v]) => v < 0);
    if (lowered.length === 0) return;
    draft.updateBattler(ref, { stages: Object.fromEntries(Object.entries(b.stages).map(([k, v]) => [k, Math.max(0, v)])) as never });
    this.anim(draft, ref, hold.item);
    draft.message('STRINGID_PKMNSITEMRESTOREDSTATUS', { ...who(), item: hold.item.name });
    this.consume(draft, ref);
  }

  // ------------------------------------------------------------- fin de turno

  /**
   * Fin del turno (ENDTURN_ITEMS1/2 y los orbes): Restos y Lodo Negro, Toxiorbe y Llamasorbe, Toxiestrella… y las
   * bayas que hayan quedado pendientes.
   */
  endOfTurn(draft: BattleDraft, ref: BattlerRef, ops: {
    heal: (amount: number) => void;
    hurt: (amount: number) => void;
    status: (kind: MajorStatusKind) => boolean;
    types: readonly string[];
    who: () => Record<string, string>;
  }): void {
    const mon = draft.pokemon(ref);
    const hold = this.info(mon);
    if (!mon || !hold || mon.currentHp === 0) return;
    const params = { ...ops.who(), item: hold.item.name };
    const max = mon.stats.hp;
    switch (hold.effect) {
      case 'leftovers':
        if (mon.currentHp >= max || this.healBlocked(draft, ref)) return;
        this.anim(draft, ref, hold.item, true);
        ops.heal(Math.max(1, Math.floor(max / 16)));
        draft.message('STRINGID_PKMNSITEMRESTOREDHPALITTLE', params);
        return;
      case 'black_sludge':
        if (ops.types.includes('poison')) {
          if (mon.currentHp >= max || this.healBlocked(draft, ref)) return;
          this.anim(draft, ref, hold.item, true);
          ops.heal(Math.max(1, Math.floor(max / 16)));
          draft.message('STRINGID_PKMNSITEMRESTOREDHPALITTLE', params);
        } else {
          ops.hurt(Math.max(1, Math.floor(max / 8)));
          draft.message('STRINGID_HURTBYITEM', params);
        }
        return;
      case 'sticky_barb':
        ops.hurt(Math.max(1, Math.floor(max / 8)));
        draft.message('STRINGID_HURTBYITEM', params);
        return;
      case 'toxic_orb':
        // El aviso lo da el propio estado.
        if (mon.status.kind === 'none') ops.status('toxic');
        return;
      case 'flame_orb':
        if (mon.status.kind === 'none') ops.status('burn');
        return;
      default:
        return;
    }
  }

  // ------------------------------------------------------------- tras golpear

  /** Concha Campana: cura una octava parte del daño hecho; Vidasfera: pierde una décima de sus PS. */
  afterAttack(draft: BattleDraft, ref: BattlerRef, dealt: number, ops: { heal: (n: number) => void; hurt: (n: number) => void; who: () => Record<string, string> }): void {
    const mon = draft.pokemon(ref);
    const hold = this.info(mon);
    if (!mon || !hold || mon.currentHp === 0 || dealt <= 0) return;
    const params = { ...ops.who(), item: hold.item.name };
    if (hold.effect === 'shell_bell' && mon.currentHp < mon.stats.hp && !this.healBlocked(draft, ref)) {
      this.anim(draft, ref, hold.item, true);
      ops.heal(Math.max(1, Math.floor(dealt / (hold.param || 8))));
      draft.message('STRINGID_PKMNSITEMRESTOREDHPALITTLE', params);
    }
    if (hold.effect === 'life_orb') {
      ops.hurt(Math.max(1, Math.floor(mon.stats.hp / 10)));
      draft.message('STRINGID_HURTBYITEM', params);
    }
  }

  /** Roca del Rey / Colmillo Agudo: a veces hace retroceder (param %). */
  flinches(mon: PokemonData, times = 1): boolean {
    const hold = this.info(mon);
    return hold?.effect === 'flinch' && this.random.nextInt(100) < (hold.param || 10) * times;
  }

  /**
   * Al recibir un golpe (ITEMEFFECT_TARGET): Casco Dentado, bayas Jaboca/Magost (dañan al atacante), Biglia/Maranga
   * (+Def/+DefEsp), Baya Enigma (cura si es supereficaz), Seguro Debilidad, Tubérculo, Pila, Musgo Brillante y Bola
   * de Nieve.
   */
  onHit(draft: BattleDraft, targetRef: BattlerRef, move: Move, effectiveness: number, ops: {
    hurtAttacker: (amount: number) => void;
    heal: (amount: number) => void;
    raise: (stat: BattleStat, amount: number) => boolean;
    who: () => Record<string, string>;
    attackerWho: () => Record<string, string>;
    attackerMaxHp: number;
  }): void {
    const mon = draft.pokemon(targetRef);
    const hold = this.info(mon);
    if (!mon || !hold) return;
    const params = { ...ops.who(), item: hold.item.name };
    const physical = move.category === 'physical';
    switch (hold.effect) {
      case 'rocky_helmet':
        if (!move.flags.makesContact) return;
        ops.hurtAttacker(Math.max(1, Math.floor(ops.attackerMaxHp / 6)));
        draft.message('STRINGID_HURTBYITEM', { ...ops.attackerWho(), item: hold.item.name });
        return;
      case 'jaboca_berry':
      case 'rowap_berry':
        if (physical !== (hold.effect === 'jaboca_berry') || mon.currentHp === 0) return;
        ops.hurtAttacker(Math.max(1, Math.floor(ops.attackerMaxHp / 8)));
        draft.message('STRINGID_HURTBYITEM', { ...ops.attackerWho(), item: hold.item.name });
        this.consume(draft, targetRef);
        return;
      case 'kee_berry':
      case 'maranga_berry':
        if (physical !== (hold.effect === 'kee_berry') || mon.currentHp === 0) return;
        if (ops.raise(hold.effect === 'kee_berry' ? 'defense' : 'spDefense', 1)) this.consume(draft, targetRef);
        return;
      case 'enigma_berry':
        if (effectiveness <= 1 || mon.currentHp === 0 || this.healBlocked(draft, targetRef)) return;
        this.anim(draft, targetRef, hold.item, true);
        ops.heal(Math.floor(mon.stats.hp / 4));
        draft.message('STRINGID_PKMNSITEMRESTOREDHEALTH', params);
        this.consume(draft, targetRef);
        return;
      case 'weakness_policy':
        if (effectiveness <= 1 || mon.currentHp === 0) return;
        {
          const attack = ops.raise('attack', 2);
          const spAttack = ops.raise('spAttack', 2);
          if (attack || spAttack) this.consume(draft, targetRef);
        }
        return;
      case 'absorb_bulb':
      case 'cell_battery':
      case 'luminous_moss':
      case 'snowball': {
        const wanted = { absorb_bulb: ['water', 'spAttack'], cell_battery: ['electric', 'attack'], luminous_moss: ['water', 'spDefense'], snowball: ['ice', 'attack'] }[hold.effect] as [string, BattleStat];
        if (move.type !== wanted[0] || mon.currentHp === 0) return;
        if (ops.raise(wanted[1], 1)) this.consume(draft, targetRef);
        return;
      }
      default:
        return;
    }
  }

  /** Sube una estadística por un objeto ("El X subió el Ataque de Y") y devuelve si cambió. */
  static raiseStat(draft: BattleDraft, ref: BattlerRef, stat: BattleStat, amount: number, item: string): boolean {
    const b = draft.battler(ref);
    if (!b) return false;
    const current = b.stages[stat];
    const next = clampStage(current + amount);
    if (next === current) return false;
    draft.updateBattler(ref, { stages: { ...b.stages, [stat]: next } });
    draft.emit({ type: 'battle.stat_changed', battleId: draft.id, target: ref, stat, delta: next - current, newStage: next, item });
    return true;
  }

  /** ¿Es una baya el objeto con ese identificador? */
  isBerryItem(id: string | null | undefined): boolean {
    const item = id ? this.catalog.items.get(id) : undefined;
    return !!item && this.isBerry(item);
  }
}

/** La estadística que baja la naturaleza (para el sabor que no le gusta), o null si es neutra. */
const NATURE_LOWERS: Readonly<Record<string, string>> = {
  lonely: 'defense', mild: 'defense', gentle: 'defense', hasty: 'defense',
  adamant: 'spAttack', impish: 'spAttack', careful: 'spAttack', jolly: 'spAttack',
  naughty: 'spDefense', lax: 'spDefense', rash: 'spDefense', naive: 'spDefense',
  brave: 'speed', relaxed: 'speed', quiet: 'speed', sassy: 'speed',
  bold: 'attack', modest: 'attack', calm: 'attack', timid: 'attack',
};
/** La característica que baja esa naturaleza, o `null`: por ella no le gusta un sabor. */
const natureLowers = (nature: string): string | null => NATURE_LOWERS[nature] ?? null;
