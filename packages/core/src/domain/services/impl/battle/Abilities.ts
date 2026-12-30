import { CHAMPIONS, gen } from '../../../config/BattleRules';
import type { BattlerRef, SideId } from '../../../battle/BattleTypes';
import type { Weather } from '../../../battle/Weather';
import { applyStatStage } from '../../../mechanics/StatStages';
import type { Move } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { NEUTRAL_STAGES, type BattleStat } from '../../../pokemon/Stats';
import type { MajorStatusKind } from '../../../pokemon/StatusCondition';
import type { RandomSource } from '../../RandomSource';
import type { AbilityFlag } from '../../../pokemon/Ability';
import type { BattleCatalog } from './BattleCatalog';
import { STRUGGLE } from './BattleCatalog';
import { opponentOf, refKey, type BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';
import { TERRAIN_TYPE } from './MoveEffects';
import { applyWeatherForms, revertWeatherForm } from './FormRules';

/**
 * Habilidades en combate (battle_util.c: AbilityBattleEffects y los modificadores de CalcMoveBasePowerAfterModifiers,
 * CalcAttackStat, CalcDefenseStat, CalcFinalModifier, accuracy, velocidad y prioridad). Como en la expansión con
 * B_ABILITY_POP_UP, al activarse sale el recuadro con la habilidad (evento battle.ability_popup) y luego su efecto.
 *
 * Las habilidades de cambio de forma (Cambio Táctico, Modo Daruma, Banco, Escudo Limitado, Agrupamiento, Disfraz,
 * Cara de Hielo, Fuerte Afecto, Tragamisil, Mutapetito, Cambio Heroico, Multitipo, Sistema Alfa, Mimetismo de forma,
 * Comandar y las de Teracristal) van con las mecánicas de formas de la FASE 24.
 */

/** Habilidades que no se pueden anular (Gas Reactivo, Rompemoldes…), como gAbilitiesInfo[].cantBeSuppressed. */
const UNSUPPRESSABLE = new Set([
  'multitype', 'zen_mode', 'stance_change', 'schooling', 'comatose', 'shields_down', 'disguise', 'rks_system', 'battle_bond',
  'power_construct', 'ice_face', 'gulp_missile', 'as_one_ice_rider', 'as_one_shadow_rider', 'zero_to_hero', 'commander',
  'tera_shift', 'tera_shell', 'teraform_zero', 'poison_puppeteer', 'neutralizing_gas',
]);

/** Las que Rompemoldes, Turbollama y Terravoltaje ignoran (gAbilitiesInfo[].breakable). */
const BREAKABLE = new Set([
  'battle_armor', 'shell_armor', 'clear_body', 'white_smoke', 'full_metal_body', 'damp', 'dry_skin', 'filter', 'solid_rock',
  'prism_armor', 'flash_fire', 'flower_gift', 'flower_veil', 'fluffy', 'friend_guard', 'fur_coat', 'grass_pelt', 'heatproof',
  'heavy_metal', 'light_metal', 'hyper_cutter', 'big_pecks', 'keen_eye', 'mind_eye', 'immunity', 'inner_focus', 'insomnia',
  'vital_spirit', 'leaf_guard', 'levitate', 'lightning_rod', 'storm_drain', 'limber', 'magic_bounce', 'magma_armor', 'marvel_scale',
  'mirror_armor', 'motor_drive', 'multiscale', 'oblivious', 'overcoat', 'own_tempo', 'pastel_veil', 'punk_rock', 'queenly_majesty',
  'dazzling', 'armor_tail', 'sand_veil', 'snow_cloak', 'sap_sipper', 'shield_dust', 'simple', 'contrary', 'soundproof', 'sticky_hold',
  'sturdy', 'suction_cups', 'sweet_veil', 'tangled_feet', 'telepathy', 'thick_fat', 'unaware', 'volt_absorb', 'water_absorb',
  'water_bubble', 'water_veil', 'wonder_guard', 'wonder_skin', 'aroma_veil', 'bulletproof', 'good_as_gold', 'ice_scales', 'purifying_salt',
  'thermal_exchange', 'well_baked_body', 'wind_rider', 'earth_eater', 'guard_dog', 'aura_break', 'tera_shell', 'disguise', 'ice_face',
]);

/** Las que no se pueden copiar (Calco, Imitación, Recibidor). */
const UNCOPYABLE = new Set([...UNSUPPRESSABLE, 'trace', 'receiver', 'power_of_alchemy', 'imposter', 'illusion', 'flower_gift', 'forecast', 'wonder_guard', 'hunger_switch']);

/** Inmunidad a estados por habilidad. */
const STATUS_IMMUNE: Readonly<Record<string, readonly MajorStatusKind[]>> = {
  limber: ['paralysis'], insomnia: ['sleep'], vital_spirit: ['sleep'], sweet_veil: ['sleep'], immunity: ['poison', 'toxic'],
  pastel_veil: ['poison', 'toxic'], water_veil: ['burn'], water_bubble: ['burn'], thermal_exchange: ['burn'], magma_armor: ['freeze', 'frostbite'],
  comatose: ['sleep', 'poison', 'toxic', 'burn', 'freeze', 'frostbite', 'paralysis'], purifying_salt: ['sleep', 'poison', 'toxic', 'burn', 'freeze', 'frostbite', 'paralysis'],
};

/** Absorben un tipo: cura 1/4 (o sube una estadística). */
const ABSORB: Readonly<Record<string, { type: PokemonType; heal?: boolean; stat?: BattleStat; amount?: number }>> = {
  volt_absorb: { type: 'electric', heal: true }, water_absorb: { type: 'water', heal: true }, dry_skin: { type: 'water', heal: true },
  earth_eater: { type: 'ground', heal: true }, motor_drive: { type: 'electric', stat: 'speed' }, lightning_rod: { type: 'electric', stat: 'spAttack' },
  storm_drain: { type: 'water', stat: 'spAttack' }, sap_sipper: { type: 'grass', stat: 'attack' }, well_baked_body: { type: 'fire', stat: 'defense', amount: 2 },
};

/** Climas primigenios (B_WEATHER_PRIMAL_ANY): el texto cuando otro clima intenta cambiarlos. */
export const PRIMAL_WEATHER_BLOCK: Readonly<Record<string, string>> = {
  harsh_sun: 'STRINGID_EXTREMELYHARSHSUNLIGHTWASNOTLESSENED', heavy_rain: 'STRINGID_NORELIEFROMHEAVYRAIN', strong_winds: 'STRINGID_MYSTERIOUSAIRCURRENTBLOWSON',
};
/** La habilidad que mantiene cada uno y el texto al acabarse. */
const PRIMAL_WEATHER: Readonly<Record<string, { readonly ability: string; readonly end: string }>> = {
  harsh_sun: { ability: 'desolate_land', end: 'STRINGID_EXTREMESUNLIGHTFADED' },
  heavy_rain: { ability: 'primordial_sea', end: 'STRINGID_HEAVYRAINLIFTED' },
  strong_winds: { ability: 'delta_stream', end: 'STRINGID_STRONGWINDSDISSIPATED' },
};

/** Velocidad ×2 con un clima o campo. */
const WEATHER_SPEED: Readonly<Record<string, readonly string[]>> = {
  swift_swim: ['rain', 'heavy_rain'], chlorophyll: ['sun', 'harsh_sun'], sand_rush: ['sandstorm'], slush_rush: ['hail', 'snow'],
};

const STAT_LABEL: Readonly<Record<string, string>> = { attack: 'Attack', defense: 'Defense', speed: 'Speed', spAttack: 'Sp. Atk', spDefense: 'Sp. Def', accuracy: 'accuracy', evasion: 'evasiveness' };

const BEST_STATS: readonly BattleStat[] = ['attack', 'defense', 'spAttack', 'spDefense', 'speed'];

/**
 * Las habilidades en combate (battle_util.c, AbilityBattleEffects): al entrar, al recibir golpes, al acabar el turno y lo que
 * cambian del daño, el tipo o la prioridad.
 */
export class Abilities {
  constructor(
    private readonly exec: MoveExecutor,
    private readonly catalog: BattleCatalog,
    private readonly random: RandomSource,
  ) {}

  // ------------------------------------------------------------- utilidades

  /** Nombre de la habilidad (abilities.json), o el id con mayúsculas si no hay datos. */
  name(id: string): string {
    return this.catalog.abilities?.get(id)?.name ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  /** Marca de gAbilitiesInfo (abilities.json); sin datos, lo que se sabe de memoria. */
  flagged(id: string, flag: AbilityFlag): boolean {
    const info = this.catalog.abilities?.get(id);
    if (info) return info.flags?.includes(flag) ?? false;
    if (flag === 'breakable') return BREAKABLE.has(id);
    if (flag === 'cantBeCopied' || flag === 'cantBeTraced') return UNCOPYABLE.has(id);
    return UNSUPPRESSABLE.has(id);
  }

  /**
   * OverwriteBattlerAbility + RemoveAbilityFlags: la habilidad pasa a ser otra ('none' = anulada; undefined = la suya) y
   * se olvida lo que la anterior tuviera a medias (Mutatipo ya usado, Liviano, Absorbe Fuego…). Quien recibe Ausente
   * después de haberse movido, vaguea en su próximo turno.
   */
  set(draft: BattleDraft, ref: BattlerRef, id: string | undefined): void {
    for (const key of ['protean', 'unburden', 'flashFire', 'slowStart', 'paradoxStat', 'truant']) draft.setVol(ref, key, undefined);
    draft.setVol(ref, 'ability', id);
    revertWeatherForm(draft, this.catalog, ref);
    if (this.raw(draft, ref) === 'truant' && draft.acted.has(refKey(ref)) && ((draft.battler(ref)?.turnsOnField ?? 0) > 0 || draft.turn <= 1)) draft.setVol(ref, 'truant', 1);
  }

  /** Mientras la Red Viscosa baja la Velocidad: quién la puso y si sigue en el campo. */
  webBy: { readonly ref: BattlerRef; readonly onField: boolean } | null = null;

  /** Recuadro de la habilidad (B_ABILITY_POP_UP). */
  popup(draft: BattleDraft, ref: BattlerRef, id = this.exec.abilityOf(draft, ref)): void {
    // La IA rival ya sabe cuál es (RecordAbilityBattle).
    const mon = draft.pokemon(ref);
    if (mon) draft.setField(`seenAbility:${mon.uid}`, id);
    draft.emit({ type: 'battle.ability_popup', battleId: draft.id, at: ref, pokemon: this.exec.nameOf(draft, ref), ability: this.name(id) });
  }

  /** Habilidad cruda (sin Gas Reactivo ni Rompemoldes). */
  raw(draft: BattleDraft, ref: BattlerRef): string {
    const v = draft.vol(ref, 'ability');
    return typeof v === 'string' ? v : String(draft.pokemon(ref)?.abilityId ?? '');
  }

  /** ¿Anulada por Gas Reactivo? */
  suppressed(draft: BattleDraft, ref: BattlerRef, ability: string): boolean {
    if (this.flagged(ability, 'cantBeSuppressed') || ability === 'neutralizing_gas') return false;
    if (this.exec.items.info(draft.pokemon(ref))?.effect === 'ability_shield') return false;
    return draft.activeRefs().some((r) => refKey(r) !== refKey(ref) && (draft.pokemon(r)?.currentHp ?? 0) > 0 && this.raw(draft, r) === 'neutralizing_gas');
  }

  /** ¿Se la salta quien tiene Rompemoldes? */
  breakable(ability: string): boolean {
    return this.flagged(ability, 'breakable');
  }

  /** Clima que cuenta (Aclimatación y Bucle Aire lo anulan). */
  weather(draft: BattleDraft): Weather {
    const off = draft.activeRefs().some((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0 && ['cloud_nine', 'air_lock'].includes(this.exec.abilityOf(draft, r)));
    return off ? 'none' : draft.weather.weather;
  }

  /** Clima para un Pokémon (el Paraguas Multiusos anula sol y lluvia para quien lo lleva). */
  weatherFor(draft: BattleDraft, ref: BattlerRef): Weather {
    const w = this.weather(draft);
    if (this.exec.items.info(draft.pokemon(ref))?.effect === 'utility_umbrella' && ['sun', 'harsh_sun', 'rain', 'heavy_rain'].includes(w)) return 'none';
    return w;
  }

  /** ¿Sigue en pie? */
  private alive(draft: BattleDraft, ref: BattlerRef): boolean {
    return (draft.pokemon(ref)?.currentHp ?? 0) > 0;
  }

  /** Cambia una característica por una habilidad. Devuelve si ha cambiado. */
  private stat(draft: BattleDraft, ref: BattlerRef, stat: BattleStat, amount: number, by: BattlerRef | null = null): boolean {
    return this.exec.changeStatBy(draft, ref, stat, amount, by);
  }

  /** Cambia el clima por una habilidad (5 turnos, 8 con su roca). */
  private setWeather(draft: BattleDraft, ref: BattlerRef, weather: Weather, text: string): void {
    if (draft.weather.weather === weather || this.exec.weatherFixed(draft)) return;
    const rocks: Readonly<Record<string, string>> = { rain: 'damp_rock', sun: 'heat_rock', sandstorm: 'smooth_rock', hail: 'icy_rock', snow: 'icy_rock' };
    this.popup(draft, ref);
    // Contra el clima primigenio, los demás no pueden (BattleScript_BlockedByPrimalWeather).
    const blocked = PRIMAL_WEATHER_BLOCK[draft.weather.weather];
    if (blocked) return draft.message(blocked, {});
    draft.weather = { weather, turnsLeft: gen(this.catalog, 'abilityWeather') < 6 ? null : this.exec.items.info(draft.pokemon(ref))?.effect === rocks[weather] ? 8 : 5 };
    draft.recordDuration('weather', ref.side, draft.weather.turnsLeft ?? 0);
    draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather });
    draft.message(text, this.exec.scr(draft, ref));
    if (weather === 'rain' || weather === 'sun' || weather === 'sandstorm' || weather === 'hail' || weather === 'snow') draft.anim(ref, weather);
    applyWeatherForms(draft, this.catalog);
  }

  /** Tierra del Ocaso, Mar del Albor y Ráfaga Delta: sin límite de turnos, mientras su dueño siga en el campo. */
  private setPrimalWeather(draft: BattleDraft, ref: BattlerRef, weather: Weather): void {
    if (draft.weather.weather === weather || this.exec.weatherFixed(draft)) return;
    this.popup(draft, ref);
    draft.weather = { weather, turnsLeft: null };
    draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather });
    draft.anim(ref, weather === 'heavy_rain' ? 'rain' : weather === 'harsh_sun' ? 'sun' : 'strong_winds');
    applyWeatherForms(draft, this.catalog);
  }

  /** BS_TryToClearPrimalWeather: sin nadie en pie con su habilidad, el clima primigenio se acaba. */
  clearPrimalWeather(draft: BattleDraft): void {
    const primal = PRIMAL_WEATHER[draft.weather.weather];
    if (!primal || draft.activeRefs().some((r) => this.alive(draft, r) && this.exec.abilityOf(draft, r) === primal.ability)) return;
    draft.weather = { weather: 'none', turnsLeft: null };
    draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: 'none', silent: true });
    draft.message(primal.end, {});
    applyWeatherForms(draft, this.catalog);
  }

  /** Pone un campo (Eléctrico, de Hierba…) si no está ya. */
  private setTerrain(draft: BattleDraft, ref: BattlerRef, terrain: string): void {
    if (this.exec.terrain(draft) === terrain) return;
    this.popup(draft, ref);
    draft.setField('terrain', terrain);
    draft.setField('terrainTurns', this.exec.items.info(draft.pokemon(ref))?.effect === 'terrain_extender' ? 8 : 5);
    draft.recordDuration('terrain', ref.side, draft.fieldNum('terrainTurns'));
    draft.emit({ type: 'battle.terrain_changed', battleId: draft.id, terrain });
    draft.message({ electric: 'STRINGID_TERRAINBECOMESELECTRIC', grassy: 'STRINGID_TERRAINBECOMESGRASSY', misty: 'STRINGID_TERRAINBECOMESMISTY', psychic: 'STRINGID_TERRAINBECOMESPSYCHIC' }[terrain] ?? '', {});
    this.terrainSeeds(draft);
  }

  /** Semillas (Eléctrica, Hierba, Niebla, Psíquica): +1 Def./Def. Esp. con su campo. */
  terrainSeeds(draft: BattleDraft): void {
    this.mimicry(draft);
    const terrain = this.exec.terrain(draft);
    for (const r of draft.activeRefs()) {
      const hold = this.exec.items.info(draft.pokemon(r));
      if (hold?.effect !== 'terrain_seed' || !terrain) continue;
      const seed: Readonly<Record<string, string>> = { electric_seed: 'electric', grassy_seed: 'grassy', misty_seed: 'misty', psychic_seed: 'psychic' };
      if (seed[String(hold.item.id)] !== terrain) continue;
      const stat: BattleStat = terrain === 'electric' || terrain === 'grassy' ? 'defense' : 'spDefense';
      if (this.exec.raiseByItem(draft, r)(stat, 1)) this.exec.items.consume(draft, r);
    }
  }

  // ------------------------------------------------------------ al entrar

  /** Lo que hacen al salir al campo (AbilityBattleEffects ABILITYEFFECT_ON_SWITCHIN). */
  onEntry(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const ability = this.exec.abilityOf(draft, ref);
    const foes = this.exec.foesOf(draft, ref);
    const scr = this.exec.scr(draft, ref);
    if (ability === 'mimicry') return this.mimicry(draft);
    switch (ability) {
      case 'drizzle':
        return this.setWeather(draft, ref, 'rain', 'STRINGID_PKMNMADEITRAIN');
      case 'drought':
      case 'orichalcum_pulse':
        return this.setWeather(draft, ref, 'sun', 'STRINGID_PKMNSXINTENSIFIEDSUN');
      case 'sand_stream':
        return this.setWeather(draft, ref, 'sandstorm', 'STRINGID_PKMNSXWHIPPEDUPSANDSTORM');
      case 'snow_warning':
        return gen(this.catalog, 'snowWarning') >= 9 ? this.setWeather(draft, ref, 'snow', 'STRINGID_SNOWWARNINGSNOW') : this.setWeather(draft, ref, 'hail', 'STRINGID_SNOWWARNINGHAIL');
      case 'desolate_land':
        return this.setPrimalWeather(draft, ref, 'harsh_sun');
      case 'primordial_sea':
        return this.setPrimalWeather(draft, ref, 'heavy_rain');
      case 'delta_stream':
        return this.setPrimalWeather(draft, ref, 'strong_winds');
      case 'electric_surge':
      case 'hadron_engine':
        return this.setTerrain(draft, ref, 'electric');
      case 'grassy_surge':
      case 'seed_sower':
        if (ability === 'grassy_surge') this.setTerrain(draft, ref, 'grassy');
        return;
      case 'misty_surge':
        return this.setTerrain(draft, ref, 'misty');
      case 'psychic_surge':
        return this.setTerrain(draft, ref, 'psychic');
      case 'intimidate':
        // Intimidación: -1 Ataque a los rivales (Corazón Firme, Despiste, Foco Interno y Ritmo Propio lo evitan).
        this.popup(draft, ref);
        for (const foe of foes) this.intimidated(draft, foe, ref);
        return;
      case 'supersweet_syrup':
        if (draft.num(ref, 'syrupUsed') > 0) return;
        draft.setVol(ref, 'syrupUsed', 1);
        this.popup(draft, ref);
        draft.message('STRINGID_SUPERSWEETAROMAWAFTS', { eff: this.exec.nameOf(draft, ref), effSide: ref.side });
        for (const foe of foes) this.stat(draft, foe, 'evasion', -1, ref);
        return;
      case 'pressure':
        this.popup(draft, ref);
        return void draft.message('STRINGID_PRESSUREENTERS', scr);
      case 'mold_breaker':
        this.popup(draft, ref);
        return void draft.message('STRINGID_MOLDBREAKERENTERS', scr);
      case 'teravolt':
        this.popup(draft, ref);
        return void draft.message('STRINGID_TERAVOLTENTERS', scr);
      case 'turboblaze':
        this.popup(draft, ref);
        return void draft.message('STRINGID_TURBOBLAZEENTERS', scr);
      case 'unnerve':
      case 'as_one_ice_rider':
      case 'as_one_shadow_rider':
        this.popup(draft, ref);
        if (ability !== 'unnerve') draft.message('STRINGID_ASONEENTERS', scr);
        return void draft.message('STRINGID_UNNERVEENTERS', { eff: '', effSide: opponentOf(ref.side) });
      case 'air_lock':
      case 'cloud_nine':
        this.popup(draft, ref);
        return void draft.message('STRINGID_AIRLOCKACTIVATES', {});
      case 'slow_start':
        draft.setVol(ref, 'slowStart', 5);
        this.popup(draft, ref);
        return void draft.message('STRINGID_SLOWSTARTENTERS', scr);
      case 'dark_aura':
      case 'fairy_aura':
      case 'aura_break':
        this.popup(draft, ref);
        return void draft.message(ability === 'dark_aura' ? 'STRINGID_DARKAURAENTERS' : ability === 'fairy_aura' ? 'STRINGID_FAIRYAURAENTERS' : 'STRINGID_AURABREAKENTERS', scr);
      case 'teraform_zero': {
        // Teraformación 0: fuera el clima y el campo, una vez por combate y solo en su forma Astral.
        const key = `teraformZero:${mon.uid}`;
        if (String(mon.speciesId) !== 'terapagos_stellar' || draft.fieldNum(key) > 0) return;
        draft.setField(key, 1);
        const sky = draft.weather.weather !== 'none' && !this.exec.weatherFixed(draft) && !PRIMAL_WEATHER_BLOCK[draft.weather.weather];
        if (!sky && !this.exec.terrain(draft)) return;
        this.popup(draft, ref);
        if (sky) {
          draft.weather = { weather: 'none', turnsLeft: 0 };
          draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: 'none' });
          applyWeatherForms(draft, this.catalog);
        }
        this.exec.clearTerrain(draft);
        return;
      }
      case 'neutralizing_gas':
        this.popup(draft, ref);
        return void draft.message('STRINGID_NEUTRALIZINGGASENTERS', {});
      case 'screen_cleaner': {
        // Antibarrera: fuera Reflejo, Pantalla de Luz y Velo Aurora de los dos lados.
        const any = (['player', 'opponent'] as const).some((s) => draft.conditions[s].reflectTurns || draft.conditions[s].lightScreenTurns || draft.conditions[s].auroraVeilTurns);
        if (!any) return;
        this.popup(draft, ref);
        for (const s of ['player', 'opponent'] as const) draft.conditions[s] = { ...draft.conditions[s], reflectTurns: 0, lightScreenTurns: 0, auroraVeilTurns: 0 };
        return void draft.message('STRINGID_SCREENCLEANERENTERS', {});
      }
      case 'trace': {
        // Calco: copia la habilidad de un rival al azar.
        const options = foes.filter((f) => !this.flagged(this.exec.abilityOf(draft, f), 'cantBeTraced'));
        const pick = options[this.random.nextInt(Math.max(1, options.length))];
        if (!pick) return;
        const copied = this.exec.abilityOf(draft, pick);
        this.popup(draft, ref);
        this.set(draft, ref, copied);
        draft.message('STRINGID_PKMNTRACED', { ...scr, buff1: this.exec.nameOf(draft, pick), buff2: this.name(copied) });
        return this.onEntry(draft, ref);
      }
      case 'download': {
        // Descarga: +1 Ataque o At. Esp. según qué defensa del rival sea más baja.
        let def = 0;
        let spd = 0;
        for (const f of foes) {
          const s = this.exec.statsOf(draft, f)!;
          const st = draft.battler(f)!.stages;
          def += applyStatStage(s.stats.defense, st.defense);
          spd += applyStatStage(s.stats.spDefense, st.spDefense);
        }
        if (foes.length === 0) return;
        this.popup(draft, ref);
        this.stat(draft, ref, def < spd ? 'attack' : 'spAttack', 1);
        return;
      }
      case 'intrepid_sword':
      case 'dauntless_shield':
        // Espada Indómita / Escudo Recio (Gen 9: una vez por combate).
        if (draft.fieldNum(`onceAbility:${ref.side}:${mon.uid}`) > 0 && gen(this.catalog, ability === 'intrepid_sword' ? 'intrepidSword' : 'dauntlessShield') >= 9) return;
        draft.setField(`onceAbility:${ref.side}:${mon.uid}`, 1);
        this.popup(draft, ref);
        this.stat(draft, ref, ability === 'intrepid_sword' ? 'attack' : 'defense', 1);
        return;
      case 'frisk':
        // Cacheo: revela los objetos de los rivales.
        for (const f of foes) {
          const item = draft.pokemon(f)?.heldItemId;
          if (!item) continue;
          this.popup(draft, ref);
          draft.message('STRINGID_FRISKACTIVATES', { scr: this.exec.nameOf(draft, f), scrSide: f.side, item: this.catalog.items.get(item)?.name ?? '' });
        }
        return;
      case 'anticipation': {
        // Anticipación: se estremece si un rival tiene un movimiento supereficaz o fulminante.
        const danger = foes.some((f) => draft.pokemon(f)!.moves.some((m) => {
          const move = this.catalog.moves.get(m.moveId);
          return !!move && move.category !== 'status' && (move.effect.kind === 'ohko' || this.catalog.typeChart.effectiveness(move.type, this.exec.typesOf(mon, draft, ref)) > 1);
        }));
        if (!danger) return;
        this.popup(draft, ref);
        return void draft.message('STRINGID_ANTICIPATIONACTIVATES', scr);
      }
      case 'forewarn': {
        // Alerta: el movimiento más potente de los rivales.
        let best: { foe: BattlerRef; name: string; power: number } | null = null;
        for (const f of foes) for (const m of draft.pokemon(f)!.moves) {
          const move = this.catalog.moves.get(m.moveId);
          if (!move) continue;
          const power = move.effect.kind === 'ohko' ? 150 : move.power <= 1 && move.category !== 'status' ? 80 : move.power;
          if (!best || power > best.power) best = { foe: f, name: move.name, power };
        }
        if (!best) return;
        this.popup(draft, ref);
        return void draft.message('STRINGID_FOREWARNACTIVATES', { ...scr, scrAbility: this.name(ability), eff: this.exec.nameOf(draft, best.foe), effSide: best.foe.side, buff1: best.name });
      }
      case 'imposter': {
        // Impostor: se transforma en el rival de enfrente.
        const target = foes.find((f) => f.slot === ref.slot) ?? foes[0];
        if (!target) return;
        this.popup(draft, ref);
        return this.exec.transformInto(draft, ref, target);
      }
      case 'curious_medicine': {
        const ally = this.exec.allyOf(draft, ref);
        if (!ally) return;
        this.popup(draft, ref);
        draft.updateBattler(ally, { stages: NEUTRAL_STAGES });
        return void draft.message('STRINGID_CURIOUSMEDICINEENTERS', { eff: this.exec.nameOf(draft, ally), effSide: ally.side });
      }
      case 'costar': {
        const ally = this.exec.allyOf(draft, ref);
        if (!ally) return;
        this.popup(draft, ref);
        draft.updateBattler(ref, { stages: { ...draft.battler(ally)!.stages } });
        return void draft.message('STRINGID_PKMNCOPIEDSTATCHANGES', { scr: this.exec.nameOf(draft, ref), scrSide: ref.side, eff: this.exec.nameOf(draft, ally), effSide: ally.side });
      }
      case 'hospitality': {
        const ally = this.exec.allyOf(draft, ref);
        const am = ally ? draft.pokemon(ally) : null;
        if (!ally || !am || am.currentHp === am.stats.hp) return;
        this.popup(draft, ref);
        this.exec.heal(draft, ally, Math.floor(am.stats.hp / 4), false, true);
        return void draft.message('STRINGID_HOSPITALITYRESTORATION', { scr: this.exec.nameOf(draft, ref), scrSide: ref.side, eff: this.exec.nameOf(draft, ally), effSide: ally.side });
      }
      case 'sword_of_ruin':
      case 'beads_of_ruin':
      case 'tablets_of_ruin':
      case 'vessel_of_ruin': {
        const stat = { sword_of_ruin: 'defense', beads_of_ruin: 'spDefense', tablets_of_ruin: 'attack', vessel_of_ruin: 'spAttack' }[ability]!;
        this.popup(draft, ref);
        return void draft.message('STRINGID_ABILITYWEAKENEDSURROUNDINGMONSSTAT', { ...scr, scrAbility: this.name(ability), buff1: STAT_LABEL[stat]! });
      }
      case 'embody_aspect_teal_mask':
      case 'embody_aspect_hearthflame_mask':
      case 'embody_aspect_wellspring_mask':
      case 'embody_aspect_cornerstone_mask': {
        const stat = ({ embody_aspect_teal_mask: 'speed', embody_aspect_hearthflame_mask: 'attack', embody_aspect_wellspring_mask: 'spDefense', embody_aspect_cornerstone_mask: 'defense' } as const)[ability];
        this.popup(draft, ref);
        this.stat(draft, ref, stat, 1);
        return;
      }
      case 'wind_rider':
        if (draft.conditions[ref.side].tailwindTurns > 0) {
          this.popup(draft, ref);
          this.stat(draft, ref, 'attack', 1);
        }
        return;
      case 'protosynthesis':
      case 'quark_drive':
        return this.checkParadox(draft, ref);
      default:
        return;
    }
  }

  /** Intimidación sobre un rival. */
  private intimidated(draft: BattleDraft, foe: BattlerRef, by: BattlerRef): void {
    if (!this.alive(draft, foe)) return;
    const fa = this.exec.abilityOf(draft, foe);
    if (draft.num(foe, 'substitute') > 0) return;
    const modern = gen(this.catalog, 'updatedIntimidate') >= 8;
    if (modern && ['inner_focus', 'own_tempo', 'oblivious', 'scrappy'].includes(fa)) {
      this.popup(draft, foe);
      return void draft.message('STRINGID_PKMNSXPREVENTSYLOSS', { ...this.exec.scr(draft, foe), buff1: STAT_LABEL['attack']! });
    }
    if (fa === 'guard_dog') {
      this.popup(draft, foe);
      this.stat(draft, foe, 'attack', 1);
      return;
    }
    this.stat(draft, foe, 'attack', -1, by);
    // Cobardía y Orbe Adrenalina: +1 Velocidad.
    if (fa === 'rattled' && modern) {
      this.popup(draft, foe);
      this.stat(draft, foe, 'speed', 1);
    }
    if (this.exec.items.info(draft.pokemon(foe))?.effect === 'adrenaline_orb' && this.exec.raiseByItem(draft, foe)('speed', 1)) this.exec.items.consume(draft, foe);
  }

  /** Paleosíntesis / Carga Cuark: con sol / Campo Eléctrico (o Energía Potenciadora), +30 % a su mejor estadística. */
  checkParadox(draft: BattleDraft, ref: BattlerRef): void {
    const ability = this.exec.abilityOf(draft, ref);
    if (ability !== 'protosynthesis' && ability !== 'quark_drive') return;
    if (draft.vol(ref, 'paradoxStat') !== undefined) return;
    const active = ability === 'protosynthesis' ? ['sun', 'harsh_sun'].includes(this.weather(draft)) : this.exec.terrain(draft) === 'electric';
    let booster = false;
    if (!active) {
      const hold = this.exec.items.info(draft.pokemon(ref));
      if (hold?.effect !== 'booster_energy') return;
      booster = true;
      this.exec.items.consume(draft, ref);
      draft.message('STRINGID_BOOSTERENERGYACTIVATES', { ...this.exec.scr(draft, ref), item: hold.item.name, scrAbility: this.name(ability) });
    }
    const mon = this.exec.statsOf(draft, ref)!;
    const st = draft.battler(ref)!.stages;
    const best = BEST_STATS.reduce((a, b) => (applyStatStage(mon.stats[b as 'attack'], st[b]) > applyStatStage(mon.stats[a as 'attack'], st[a]) ? b : a));
    draft.setVol(ref, 'paradoxStat', best);
    if (booster) draft.setVol(ref, 'paradoxBooster', 1);
    this.popup(draft, ref);
    if (!booster) draft.message(ability === 'protosynthesis' ? 'STRINGID_SUNLIGHTACTIVATEDABILITY' : 'STRINGID_ELECTRICTERRAINACTIVATEDABILITY', this.exec.scr(draft, ref));
    draft.message('STRINGID_STATWASHEIGHTENED', { ...this.exec.scr(draft, ref), buff1: STAT_LABEL[best]! });
  }

  /** Al cambiar el clima o el campo: Paleosíntesis/Carga Cuark se activan o se apagan. */
  onFieldChange(draft: BattleDraft): void {
    this.mimicry(draft);
    this.clearPrimalWeather(draft);
    for (const ref of draft.activeRefs()) {
      const ability = this.exec.abilityOf(draft, ref);
      if (ability !== 'protosynthesis' && ability !== 'quark_drive') continue;
      const active = ability === 'protosynthesis' ? ['sun', 'harsh_sun'].includes(this.weather(draft)) : this.exec.terrain(draft) === 'electric';
      if (!active && draft.vol(ref, 'paradoxStat') !== undefined && draft.num(ref, 'paradoxBooster') === 0) draft.setVol(ref, 'paradoxStat', undefined);
      else this.checkParadox(draft, ref);
    }
  }

  // ------------------------------------------------------------ al salir

  /** Cura Natural y Regeneración al retirarse. */
  onExit(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const ability = this.exec.abilityOf(draft, ref);
    if (gen(this.catalog, 'rageFist') >= CHAMPIONS) draft.setField(`rageFist:${mon.uid}`, undefined);
    if (ability === 'natural_cure' && mon.status.kind !== 'none') draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
    if (ability === 'regenerator') draft.updatePokemon(ref.side, mon.uid, { currentHp: Math.min(mon.stats.hp, mon.currentHp + Math.floor(mon.stats.hp / 3)) });
  }

  // ------------------------------------------------------------ fin de turno

  /** ABILITYEFFECT_ENDTURN: Impulso, Mudar, Hidratación, Cura Lluvia, Piel Seca, Gélido, Poder Solar, Malicioso… */
  endOfTurn(draft: BattleDraft, ref: BattlerRef): void {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp === 0) return;
    const ability = this.exec.abilityOf(draft, ref);
    const weather = this.weatherFor(draft, ref);
    const max = mon.stats.hp;
    const cure = (): void => {
      const kind = mon.status.kind;
      draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
      draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: kind });
    };
    switch (ability) {
      case 'speed_boost':
        // No el turno en que entra.
        if ((draft.battler(ref)?.turnsOnField ?? 0) > 0 && draft.battler(ref)!.stages.speed < 6) {
          this.popup(draft, ref);
          this.stat(draft, ref, 'speed', 1);
        }
        return;
      case 'moody': {
        // Veleta: +2 a una estadística y -1 a otra.
        const stats: BattleStat[] = ['attack', 'defense', 'spAttack', 'spDefense', 'speed', ...(gen(this.catalog, 'moodyAccEvasion') >= 8 ? [] : ['accuracy', 'evasion'] as const)];
        const st = draft.battler(ref)!.stages;
        const up = stats.filter((s) => st[s] < 6);
        const pickUp = up[this.random.nextInt(Math.max(1, up.length))];
        const down = stats.filter((s) => st[s] > -6 && s !== pickUp);
        const pickDown = down[this.random.nextInt(Math.max(1, down.length))];
        if (!pickUp && !pickDown) return;
        this.popup(draft, ref);
        if (pickUp) this.stat(draft, ref, pickUp, 2);
        if (pickDown) this.stat(draft, ref, pickDown, -1);
        return;
      }
      case 'shed_skin':
        if (mon.status.kind !== 'none' && (gen(this.catalog, 'abilityTriggerChance') === 4 ? this.random.nextInt(100) < 30 : this.random.nextInt(3) === 0)) {
          this.popup(draft, ref);
          cure();
        }
        return;
      case 'hydration':
        if (mon.status.kind !== 'none' && ['rain', 'heavy_rain'].includes(weather)) {
          this.popup(draft, ref);
          cure();
        }
        return;
      case 'healer': {
        // Alma Cura: 30 % de curar el estado del aliado.
        const ally = this.exec.allyOf(draft, ref);
        const am = ally ? draft.pokemon(ally) : null;
        if (ally && am && am.status.kind !== 'none' && this.random.nextInt(10) < (gen(this.catalog, 'healer') >= CHAMPIONS ? 5 : 3)) {
          this.popup(draft, ref);
          draft.updatePokemon(ally.side, am.uid, { status: { kind: 'none' } });
          draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ally, status: am.status.kind });
        }
        return;
      }
      case 'rain_dish':
      case 'dry_skin':
      case 'ice_body':
        if (mon.currentHp < max && ((ability !== 'ice_body' && ['rain', 'heavy_rain'].includes(weather)) || (ability === 'ice_body' && ['hail', 'snow'].includes(weather)))) {
          this.popup(draft, ref);
          this.exec.heal(draft, ref, Math.max(1, Math.floor(max / (ability === 'dry_skin' ? 8 : 16))), false, true);
          draft.message('STRINGID_PKMNSXRESTOREDHPALITTLE2', { atk: this.exec.nameOf(draft, ref), atkSide: ref.side });
        }
        if ((ability === 'dry_skin') && ['sun', 'harsh_sun'].includes(weather)) {
          this.popup(draft, ref);
          this.exec.indirect(draft, ref, Math.max(1, Math.floor(max / 8)));
        }
        return;
      case 'solar_power':
        if (['sun', 'harsh_sun'].includes(weather)) {
          this.popup(draft, ref);
          this.exec.indirect(draft, ref, Math.max(1, Math.floor(max / 8)));
          draft.message('STRINGID_SOLARPOWERHPDROP', { atk: this.exec.nameOf(draft, ref), atkSide: ref.side, atkAbility: this.name(ability) });
        }
        return;
      case 'bad_dreams':
        // Mal Sueño: 1/8 a los rivales dormidos.
        for (const foe of this.exec.foesOf(draft, ref)) {
          const fm = draft.pokemon(foe)!;
          if (fm.status.kind !== 'sleep' && this.exec.abilityOf(draft, foe) !== 'comatose') continue;
          this.popup(draft, ref);
          this.exec.indirect(draft, foe, Math.max(1, Math.floor(fm.stats.hp / 8)));
          draft.message('STRINGID_BADDREAMSDMG', { def: this.exec.nameOf(draft, foe), defSide: foe.side });
        }
        return;
      case 'ball_fetch': {
        // Recogebolas: la primera bola que ha fallado en el combate, si no lleva nada.
        const ball = draft.field['failedBall'];
        if (typeof ball !== 'string' || !ball || mon.heldItemId) break;
        draft.setField('failedBall', '');
        this.popup(draft, ref);
        draft.updatePokemon(ref.side, mon.uid, { heldItemId: ball });
        draft.message('STRINGID_FETCHEDPOKEBALL', { ...this.exec.scr(draft, ref), item: this.catalog.items.get(ball)?.name ?? '' });
        break;
      }
      case 'harvest':
      case 'cud_chew': {
        // Cosecha (50 %, 100 % al sol) recupera la baya; Rumia la vuelve a comer al turno siguiente.
        const eaten = draft.vol(ref, 'lastBerry');
        if (typeof eaten !== 'string' || mon.heldItemId) return;
        if (ability === 'harvest' && !['sun', 'harsh_sun'].includes(weather) && this.random.nextInt(2) === 0) return;
        if (ability === 'cud_chew') {
          if (draft.num(ref, 'cudChew') === 0) return void draft.setVol(ref, 'cudChew', 1);
          draft.setVol(ref, 'cudChew', undefined);
          draft.setVol(ref, 'lastBerry', undefined);
          this.popup(draft, ref);
          draft.updatePokemon(ref.side, mon.uid, { heldItemId: eaten });
          this.exec.checkBerriesForced(draft, ref);
          return;
        }
        this.popup(draft, ref);
        draft.updatePokemon(ref.side, mon.uid, { heldItemId: eaten });
        draft.setVol(ref, 'lastBerry', undefined);
        draft.message('STRINGID_HARVESTBERRY', { atk: this.exec.nameOf(draft, ref), atkSide: ref.side, item: this.catalog.items.get(eaten)?.name ?? '' });
        this.exec.checkBerries(draft, ref);
        return;
      }
      case 'pickup': {
        // Recogida: el objeto gastado por otro este turno.
        if (mon.heldItemId) return;
        // Lo suyo, solo contra un salvaje y desde la 9.ª.
        const own = draft.kind === 'wild' && gen(this.catalog, 'pickupWild') >= 9;
        const found = draft.activeRefs().filter((r) => own || refKey(r) !== refKey(ref)).map((r) => draft.vol(r, 'consumedThisTurn')).find((v): v is string => typeof v === 'string' && v !== '');
        if (!found) return;
        this.popup(draft, ref);
        draft.updatePokemon(ref.side, mon.uid, { heldItemId: found });
        return;
      }
      case 'slow_start': {
        const left = draft.num(ref, 'slowStart');
        if (left <= 0) return;
        draft.setVol(ref, 'slowStart', left - 1 || undefined);
        if (left - 1 === 0) draft.message('STRINGID_SLOWSTARTEND', { atk: this.exec.nameOf(draft, ref), atkSide: ref.side });
        return;
      }
      default:
        return;
    }
  }

  // ------------------------------------------------------------ al recibir un movimiento

  /**
   * ¿La habilidad del objetivo para el movimiento? (Absorbe Agua, Pararrayos, Insonorizar, Antibalas, Funda,
   * Cuerpo Vívido, Cola Armadura, Telepatía, Áurea Dorada, Cuerpo Horneado, Jinete del Viento…). Si lo para, hace
   * su efecto y devuelve true.
   */
  blocksMove(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, type: PokemonType): boolean {
    if (refKey(userRef) === refKey(targetRef)) return false;
    const ability = this.exec.abilityOf(draft, targetRef);
    const mon = draft.pokemon(targetRef);
    if (!mon) return false;
    const blocked = (text = 'STRINGID_PKMNSXMADEITINEFFECTIVE'): true => {
      this.popup(draft, targetRef);
      draft.message(text, { ...this.exec.scr(draft, targetRef), scrAbility: this.name(ability), move: move.name, def: this.exec.nameOf(draft, targetRef), defSide: targetRef.side });
      return true;
    };
    const absorb = ABSORB[ability];
    const attracts = ability === 'lightning_rod' || ability === 'storm_drain';
    if (absorb && absorb.type === type && (!attracts || gen(this.catalog, 'redirectAbilityImmunity') >= 5) && (move.category !== 'status' || move.target === 'selected')) {
      this.popup(draft, targetRef);
      if (absorb.heal) {
        if (mon.currentHp < mon.stats.hp) {
          this.exec.heal(draft, targetRef, Math.floor(mon.stats.hp / 4), false, true);
          draft.message('STRINGID_PKMNRESTOREDHPUSING', this.exec.scr(draft, targetRef));
        } else draft.message('STRINGID_PKMNSXMADEITINEFFECTIVE', this.exec.scr(draft, targetRef));
      } else if (absorb.stat && !this.stat(draft, targetRef, absorb.stat, absorb.amount ?? 1)) draft.message('STRINGID_PKMNSXMADEITINEFFECTIVE', this.exec.scr(draft, targetRef));
      return true;
    }
    if (ability === 'flash_fire' && type === 'fire' && (mon.status.kind !== 'freeze' || gen(this.catalog, 'flashFireFrozen') >= 5)) {
      this.popup(draft, targetRef);
      draft.setVol(targetRef, 'flashFire', 1);
      draft.message('STRINGID_PKMNRAISEDFIREPOWERWITH', this.exec.scr(draft, targetRef));
      return true;
    }
    if (ability === 'wind_rider' && this.isWind(move)) {
      this.popup(draft, targetRef);
      this.stat(draft, targetRef, 'attack', 1);
      return true;
    }
    if (ability === 'soundproof' && move.flags.sound) return blocked('STRINGID_PKMNSXBLOCKSY');
    if (ability === 'bulletproof' && (move.traits ?? []).includes('ballisticMove')) return blocked('STRINGID_PKMNSXBLOCKSY');
    if (ability === 'overcoat' && gen(this.catalog, 'powderOvercoat') >= 6 && (move.traits ?? []).includes('powderMove')) return blocked('STRINGID_PKMNSXBLOCKSY');
    // Los de polvo tampoco afectan a los de tipo Planta ni a quien lleva Gafas Protectoras.
    if ((move.traits ?? []).includes('powderMove') && ((this.exec.typesOf(mon, draft, targetRef).includes('grass') && gen(this.catalog, 'powderGrass') >= 6) || this.exec.items.info(mon)?.effect === 'safety_goggles')) {
      draft.message('STRINGID_ITDOESNTAFFECT', { def: this.exec.nameOf(draft, targetRef), defSide: targetRef.side });
      return true;
    }
    if (ability === 'telepathy' && targetRef.side === userRef.side && move.category !== 'status') return blocked('STRINGID_PKMNAVOIDEDATTACK');
    if (ability === 'good_as_gold' && move.category === 'status' && targetRef.side !== userRef.side) return blocked();
    // Cuerpo Vívido / Regia Presencia / Cola Armadura: los de prioridad no le tocan (ni a su aliado).
    const priorityGuard = [targetRef, ...(this.exec.allyOf(draft, targetRef) ? [this.exec.allyOf(draft, targetRef)!] : [])].find((r) => ['dazzling', 'queenly_majesty', 'armor_tail'].includes(this.exec.abilityOf(draft, r)));
    if (priorityGuard && targetRef.side !== userRef.side && this.priorityOf(draft, userRef, move) > 0) {
      this.popup(draft, priorityGuard);
      draft.message('STRINGID_PKMNPREVENTSUSAGE', { def: this.exec.nameOf(draft, priorityGuard), defSide: priorityGuard.side, defAbility: this.name(this.exec.abilityOf(draft, priorityGuard)), atk: this.exec.nameOf(draft, userRef), atkSide: userRef.side, move: move.name });
      return true;
    }
    // Bromista: los de estado no afectan a los de tipo Siniestro rivales.
    if (gen(this.catalog, 'pranksterDarkTypes') >= 7 && draft.num(userRef, 'pranksterBoost') > 0 && move.category === 'status' && targetRef.side !== userRef.side && this.exec.typesOf(mon, draft, targetRef).includes('dark')) {
      draft.message('STRINGID_ITDOESNTAFFECT', { def: this.exec.nameOf(draft, targetRef), defSide: targetRef.side });
      return true;
    }
    // Inmunidad de Levitación / Globo Helio al tipo Tierra (los de estado; los de daño ya los mira el cálculo).
    if (type === 'ground' && move.category === 'status' && move.target === 'selected' && !this.exec.grounded(draft, targetRef)) {
      draft.message('STRINGID_ITDOESNTAFFECT', { def: this.exec.nameOf(draft, targetRef), defSide: targetRef.side });
      return true;
    }
    return false;
  }

  /** ¿Es un movimiento de viento? (Energía Eólica, Surcavientos). */
  private isWind(move: Move): boolean {
    return (move.traits ?? []).includes('windMove');
  }

  /** Pararrayos / Colector: en dobles atraen los movimientos de un solo objetivo de su tipo. */
  redirect(draft: BattleDraft, userRef: BattlerRef, move: Move, type: PokemonType, target: BattlerRef): BattlerRef {
    if (!draft.isDouble || move.target !== 'selected') return target;
    if (['propeller_tail', 'stalwart'].includes(this.exec.abilityOf(draft, userRef)) || move.effect.kind === 'snipe_shot') return target;
    const wanted = type === 'electric' ? 'lightning_rod' : type === 'water' ? 'storm_drain' : null;
    if (!wanted) return target;
    const rod = draft.activeRefs().find((r) => refKey(r) !== refKey(userRef) && this.alive(draft, r) && this.exec.abilityOf(draft, r) === wanted && (r.side !== userRef.side || gen(this.catalog, 'redirectAbilityAllies') >= 4));
    return rod ?? target;
  }

  /** Prioridad efectiva (Bromista, Alas Vendaval, Primer Auxilio, Rapidez Fúngica…). */
  priorityOf(draft: BattleDraft, ref: BattlerRef, move: Move): number {
    const ability = this.exec.abilityOf(draft, ref);
    const mon = draft.pokemon(ref);
    let p = move.priority;
    if (ability === 'prankster' && move.category === 'status') p += 1;
    if (ability === 'gale_wings' && move.type === 'flying' && mon && (mon.currentHp === mon.stats.hp || gen(this.catalog, 'galeWings') < 7)) p += 1;
    if (ability === 'triage' && (move.traits ?? []).includes('healingMove')) p += 3;
    return p;
  }

  /** Bromista: los de estado que han ganado prioridad no afectan a los Siniestro (lo marca el motor al ordenar). */
  markPrankster(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    draft.setVol(ref, 'pranksterBoost', this.exec.abilityOf(draft, ref) === 'prankster' && move.category === 'status' ? 1 : undefined);
  }

  /** Multiplicador de Velocidad de la habilidad (Nado Rápido, Clorofila, Ímpetu Arena, Quitanieves, Surcavientos…). */
  speedMultiplier(draft: BattleDraft, ref: BattlerRef): number {
    const ability = this.exec.abilityOf(draft, ref);
    const weather = this.weatherFor(draft, ref);
    let m = 1;
    if ((WEATHER_SPEED[ability] ?? []).includes(weather)) m *= 2;
    if (ability === 'surge_surfer' && this.exec.terrain(draft) === 'electric') m *= 2;
    if (ability === 'unburden' && draft.num(ref, 'unburden') > 0) m *= 2;
    if (ability === 'slow_start' && draft.num(ref, 'slowStart') > 0) m *= 0.5;
    if (draft.vol(ref, 'paradoxStat') === 'speed') m *= 1.5;
    return m;
  }

  // ------------------------------------------------------------ al recibir un golpe

  /**
   * ABILITYEFFECT_MOVE_END del objetivo y del atacante: Elec. Estática, Cuerpo Llama, Punto Tóxico, Efecto Espora,
   * Gran Encanto, Piel Tosca, Punta Acero, Baba, Rizos Rebeldes, Momia, Cuerpo Maldito, Armadura Frágil, Firmeza,
   * Justiciero, Cobardía, Compactación, Combustible, Irascible, Coraza Ira, Cólera, Pelusa, Expulsarena, Sembrador,
   * Termoconversión, Capa Tóxica, Cambio Color, Electrogénesis, Energía Eólica… y del atacante, Toque Tóxico.
   */
  afterHit(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move, type: PokemonType, dealt: number, critical: boolean, hpBefore: number): void {
    const target = draft.pokemon(targetRef);
    const user = draft.pokemon(userRef);
    if (!target || !user || dealt <= 0 || refKey(userRef) === refKey(targetRef)) return;
    const ability = this.exec.abilityOf(draft, targetRef);
    const contact = this.exec.makesContact(draft, userRef, move);
    const alive = target.currentHp > 0;
    const max = target.stats.hp;
    const halfCrossed = hpBefore > Math.floor(max / 2) && target.currentHp <= Math.floor(max / 2) && target.currentHp > 0;
    // Potencia Bruta: con un movimiento al que afecta, estas no saltan (y algunas, solo hasta la 9.ª).
    const forced = this.exec.sheerForced(draft, userRef, move);
    const stopped = this.exec.sheerForceStops(draft, userRef, move);
    // B_ABILITY_TRIGGER_CHANCE: en la 3.ª, una de cada tres veces.
    const chance30 = (): boolean => (gen(this.catalog, 'abilityTriggerChance') >= 4 ? this.random.nextInt(100) < 30 : this.random.nextInt(3) === 0);
    switch (ability) {
      case 'static':
        if (contact && chance30() && this.exec.tryStatus(draft, userRef, 'paralysis', STRUGGLE, false, targetRef)) this.popup(draft, targetRef);
        break;
      case 'flame_body':
        if (contact && chance30() && this.exec.tryStatus(draft, userRef, 'burn', STRUGGLE, false, targetRef)) this.popup(draft, targetRef);
        break;
      case 'poison_point':
        if (contact && chance30() && this.exec.tryStatus(draft, userRef, 'poison', STRUGGLE, false, targetRef)) this.popup(draft, targetRef);
        break;
      case 'effect_spore': {
        if (!contact || this.exec.typesOf(user, draft, userRef).includes('grass') || this.exec.abilityOf(draft, userRef) === 'overcoat' || this.exec.items.info(user)?.effect === 'safety_goggles') break;
        const spores = gen(this.catalog, 'abilityTriggerChance');
        const r = this.random.nextInt(spores >= 4 ? 100 : 300);
        const low = spores >= 5 ? 9 : 10;
        const kind: MajorStatusKind | null = r < low ? 'poison' : r < low + 10 ? 'paralysis' : r < 30 ? 'sleep' : null;
        if (kind && this.exec.tryStatus(draft, userRef, kind, STRUGGLE, false, targetRef)) this.popup(draft, targetRef);
        break;
      }
      case 'cute_charm':
        if (contact && chance30() && user.gender !== 'genderless' && target.gender !== 'genderless' && user.gender !== target.gender && draft.vol(userRef, 'infatuatedWith') === undefined && this.exec.abilityOf(draft, userRef) !== 'oblivious') {
          this.popup(draft, targetRef);
          draft.setVol(userRef, 'infatuatedWith', refKey(targetRef));
          draft.message('STRINGID_PKMNFELLINLOVE', { def: this.exec.nameOf(draft, userRef), defSide: userRef.side });
        }
        break;
      case 'rough_skin':
      case 'iron_barbs':
        if (contact && user.currentHp > 0) {
          this.popup(draft, targetRef);
          this.exec.indirect(draft, userRef, Math.max(1, Math.floor(user.stats.hp / (gen(this.catalog, 'roughSkinDmg') >= 4 ? 8 : 16))));
          draft.message('STRINGID_PKMNHURTSWITH', { atk: this.exec.nameOf(draft, userRef), atkSide: userRef.side, def: this.exec.nameOf(draft, targetRef), defSide: targetRef.side, buff1: this.name(ability) });
        }
        break;
      case 'gooey':
      case 'tangling_hair':
        if (contact) {
          this.popup(draft, targetRef);
          this.stat(draft, userRef, 'speed', -1, targetRef);
        }
        break;
      case 'mummy':
      case 'lingering_aroma':
      case 'wandering_spirit': {
        const theirs = this.exec.abilityOf(draft, userRef);
        if (!contact || this.flagged(theirs, ability === 'wandering_spirit' ? 'cantBeSwapped' : 'cantBeSuppressed') || theirs === ability) break;
        this.popup(draft, targetRef);
        this.set(draft, userRef, ability);
        if (ability === 'wandering_spirit') this.set(draft, targetRef, theirs);
        draft.message('STRINGID_PKMNACQUIREDABILITY', { def: this.exec.nameOf(draft, userRef), defSide: userRef.side, defAbility: this.name(ability) });
        break;
      }
      case 'perish_body':
        if (contact && draft.num(userRef, 'perish') === 0) {
          this.popup(draft, targetRef);
          draft.setVol(userRef, 'perish', 4);
          if (draft.num(targetRef, 'perish') === 0) draft.setVol(targetRef, 'perish', 4);
          draft.message('STRINGID_PKMNSWILLPERISHIN3TURNS', {});
        }
        break;
      case 'cursed_body':
        if (chance30() && user.currentHp > 0 && draft.vol(userRef, 'disableMove') === undefined && draft.num(userRef, 'substitute') === 0) {
          this.popup(draft, targetRef);
          draft.setVol(userRef, 'disableMove', move.id);
          draft.setVol(userRef, 'disable', this.exec.disableTurns());
          draft.message('STRINGID_PKMNMOVEWASDISABLED', { def: this.exec.nameOf(draft, userRef), defSide: userRef.side, buff1: move.name });
        }
        break;
      case 'weak_armor':
        if (move.category === 'physical' && alive) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'defense', -1);
          this.stat(draft, targetRef, 'speed', gen(this.catalog, 'weakArmorSpeed') >= 7 ? 2 : 1);
        }
        break;
      case 'stamina':
        if (alive) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'defense', 1);
        }
        break;
      case 'justified':
        if (alive && type === 'dark') {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'attack', 1);
        }
        break;
      case 'rattled':
        if (alive && ['dark', 'bug', 'ghost'].includes(type)) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'speed', 1);
        }
        break;
      case 'water_compaction':
        if (alive && type === 'water') {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'defense', 2);
        }
        break;
      case 'steam_engine':
        if (alive && (type === 'water' || type === 'fire')) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'speed', 6);
        }
        break;
      case 'thermal_exchange':
        if (alive && type === 'fire') {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'attack', 1);
        }
        break;
      case 'anger_point':
        if (alive && critical) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'attack', 12);
        }
        break;
      case 'anger_shell':
        if (halfCrossed && !forced) {
          this.popup(draft, targetRef);
          for (const [s, n] of [['attack', 1], ['spAttack', 1], ['speed', 1], ['defense', -1], ['spDefense', -1]] as const) this.stat(draft, targetRef, s, n);
        }
        break;
      case 'berserk':
        if (halfCrossed && !forced) {
          this.popup(draft, targetRef);
          this.stat(draft, targetRef, 'spAttack', 1);
        }
        break;
      case 'electromorphosis':
      case 'wind_power':
        if (alive && (ability === 'electromorphosis' || this.isWind(move))) this.chargeUp(draft, targetRef, move);
        break;
      case 'cotton_down':
        this.popup(draft, targetRef);
        for (const r of draft.activeRefs()) if (refKey(r) !== refKey(targetRef) && this.alive(draft, r)) this.stat(draft, r, 'speed', -1, targetRef);
        break;
      case 'sand_spit':
        if (draft.weather.weather !== 'sandstorm') this.setWeather(draft, targetRef, 'sandstorm', 'STRINGID_PKMNSXWHIPPEDUPSANDSTORM');
        break;
      case 'seed_sower':
        this.setTerrain(draft, targetRef, 'grassy');
        break;
      case 'toxic_debris': {
        if (move.category !== 'physical') break;
        const foeSide = userRef.side;
        const c = draft.conditions[foeSide];
        if (c.toxicSpikesLayers < 2) {
          this.popup(draft, targetRef);
          draft.conditions[foeSide] = { ...c, toxicSpikesLayers: c.toxicSpikesLayers + 1 };
          draft.message('STRINGID_POISONSPIKESSCATTERED', { def: '', defSide: foeSide });
        }
        break;
      }
      case 'color_change':
        if (alive && !forced && !this.exec.typesOf(target, draft, targetRef).includes(type) && type !== 'mystery') {
          this.popup(draft, targetRef);
          draft.setVol(targetRef, 'types', type);
          draft.message('STRINGID_PKMNCHANGEDTYPEWITH', { eff: this.exec.nameOf(draft, targetRef), effSide: targetRef.side, buff1: type.toUpperCase() });
        }
        break;
      case 'innards_out':
        if (!alive && user.currentHp > 0) {
          this.popup(draft, targetRef);
          this.exec.indirect(draft, userRef, dealt);
        }
        break;
      case 'aftermath':
        if (!alive && contact && user.currentHp > 0 && !draft.activeRefs().some((r) => this.exec.abilityOf(draft, r) === 'damp')) {
          this.popup(draft, targetRef);
          this.exec.indirect(draft, userRef, Math.max(1, Math.floor(user.stats.hp / 4)));
        }
        break;
      case 'emergency_exit':
      case 'wimp_out':
        // Retirada / Huida: al bajar de la mitad se va.
        if (halfCrossed && !stopped) draft.emergencies.push(targetRef);
        break;
      case 'spicy_spray':
        // Rociado Picante: quema al que le golpea.
        if (alive && user.currentHp > 0 && this.exec.tryStatus(draft, userRef, 'burn', STRUGGLE, false, targetRef)) this.popup(draft, targetRef);
        break;
      case 'pickpocket':
        if (contact && alive && !stopped && !target.heldItemId && user.heldItemId && this.exec.abilityOf(draft, userRef) !== 'sticky_hold') {
          this.popup(draft, targetRef);
          draft.updatePokemon(targetRef.side, target.uid, { heldItemId: user.heldItemId });
          draft.updatePokemon(userRef.side, user.uid, { heldItemId: null });
          draft.message('STRINGID_PKMNSTOLEITEM', { atk: this.exec.nameOf(draft, targetRef), atkSide: targetRef.side, buff2: this.exec.nameOf(draft, userRef), item: this.catalog.items.get(user.heldItemId)?.name ?? '' });
        }
        break;
      default:
        break;
    }
    // Del atacante: Toque Tóxico (30 % de envenenar al tocar), Cadena Tóxica (30 % de envenenar gravemente), Ladrón (Magician).
    const atkAbility = this.exec.abilityOf(draft, userRef);
    // IsMoveEffectBlockedByTarget: Polvo Escudo y la Capa Furtiva del objetivo también paran Toque Tóxico y Cadena Tóxica.
    const guarded = ability === 'shield_dust' || this.exec.items.info(target)?.effect === 'covert_cloak';
    if (atkAbility === 'poison_touch' && contact && !guarded && target.currentHp > 0 && chance30() && this.exec.tryStatus(draft, targetRef, 'poison', STRUGGLE, false)) this.popup(draft, userRef);
    if (atkAbility === 'toxic_chain' && !guarded && target.currentHp > 0 && chance30() && this.exec.tryStatus(draft, targetRef, 'toxic', STRUGGLE, false)) this.popup(draft, userRef);
    if (atkAbility === 'magician' && !user.heldItemId && draft.pokemon(targetRef)?.heldItemId && this.exec.abilityOf(draft, targetRef) !== 'sticky_hold') {
      const item = draft.pokemon(targetRef)!.heldItemId!;
      this.popup(draft, userRef);
      draft.updatePokemon(userRef.side, user.uid, { heldItemId: item });
      draft.updatePokemon(targetRef.side, target.uid, { heldItemId: null });
      draft.message('STRINGID_PKMNSTOLEITEM', { atk: this.exec.nameOf(draft, userRef), atkSide: userRef.side, buff2: this.exec.nameOf(draft, targetRef), item: this.catalog.items.get(item)?.name ?? '' });
    }
  }

  /** Velo Aroma (suyo o de su aliado): ni Atracción, Mofa, Otra Vez, Tormento, Anulación ni Anticura. Enseña el recuadro si para algo. */
  aromaVeil(draft: BattleDraft, ref: BattlerRef): boolean {
    const ally = this.exec.allyOf(draft, ref);
    const holder = [ref, ...(ally ? [ally] : [])].find((r) => this.exec.abilityOf(draft, r) === 'aroma_veil');
    if (!holder) return false;
    this.popup(draft, holder);
    draft.message('STRINGID_AROMAVEILPROTECTED', { def: this.exec.nameOf(draft, ref), defSide: ref.side });
    return true;
  }

  /** Alguien se ha debilitado: Alma Corazón sube el Ataque Especial de quien la tenga. */
  onAnyFaint(draft: BattleDraft): void {
    for (const ref of draft.activeRefs()) {
      if (!this.alive(draft, ref) || this.exec.abilityOf(draft, ref) !== 'soul_heart' || (draft.battler(ref)?.stages.spAttack ?? 6) >= 6) continue;
      this.popup(draft, ref);
      this.stat(draft, ref, 'spAttack', 1);
    }
  }

  /** Mimetismo: el tipo del campo que haya (y el suyo cuando se acaba). */
  mimicry(draft: BattleDraft): void {
    const type = TERRAIN_TYPE[this.exec.terrain(draft) ?? ''];
    for (const ref of draft.activeRefs()) {
      const on = draft.vol(ref, 'mimicry') !== undefined;
      const has = this.alive(draft, ref) && this.exec.abilityOf(draft, ref) === 'mimicry';
      if (has && type && draft.vol(ref, 'mimicry') !== type) {
        draft.setVol(ref, 'mimicry', type);
        draft.setVol(ref, 'types', type);
        this.popup(draft, ref);
        draft.message('STRINGID_BATTLERTYPECHANGEDTO', { ...this.exec.scr(draft, ref), buff1: type.toUpperCase() });
      } else if (on && (!has || !type)) {
        draft.setVol(ref, 'mimicry', undefined);
        draft.setVol(ref, 'types', undefined);
      }
    }
  }

  /** Al debilitar a un rival: Autoestima, Relincho Blanco/Negro, Ultraimpulso, Unidad Ecuestre. */
  onKnockOut(draft: BattleDraft, userRef: BattlerRef): void {
    if (!this.alive(draft, userRef)) return;
    const ability = this.exec.abilityOf(draft, userRef);
    const stat: BattleStat | null = ability === 'moxie' || ability === 'chilling_neigh' || ability === 'as_one_ice_rider' ? 'attack'
      : ability === 'grim_neigh' || ability === 'as_one_shadow_rider' ? 'spAttack' : null;
    if (stat) {
      this.popup(draft, userRef);
      this.stat(draft, userRef, stat, 1);
      return;
    }
    // Vínculo (B_BATTLE_BOND, Gen 9+): una vez por combate, +1 a Ataque, At. Esp. y Velocidad al debilitar a uno.
    if (ability === 'battle_bond' && String(draft.pokemon(userRef)?.speciesId ?? '') === 'greninja_battle_bond') {
      const uid = draft.pokemon(userRef)?.uid ?? '';
      if (draft.field[`battleBondBoost:${userRef.side}:${uid}`] !== undefined) return;
      draft.setField(`battleBondBoost:${userRef.side}:${uid}`, 1);
      this.popup(draft, userRef);
      // Hasta la 8.ª se convertía en Greninja Ash (BattleScript_BattleBondActivatesOnMoveEndAttacker).
      if (gen(this.catalog, 'battleBond') < 9) {
        const who = { atk: this.exec.nameOf(draft, userRef), atkSide: userRef.side };
        draft.message('STRINGID_ATTACKERBECAMEFULLYCHARGED', who);
        if (this.exec.forms.tryChange(draft, userRef, ['battle_bond'])) draft.message('STRINGID_ATTACKERBECAMEASHSPECIES', who);
        return;
      }
      for (const st of ['attack', 'spAttack', 'speed'] as const) this.stat(draft, userRef, st, 1);
      return;
    }
    if (ability === 'beast_boost') {
      const mon = this.exec.statsOf(draft, userRef)!;
      const best = BEST_STATS.reduce((a, b) => (mon.stats[b as 'attack'] > mon.stats[a as 'attack'] ? b : a));
      this.popup(draft, userRef);
      this.stat(draft, userRef, best, 1);
    }
  }

  // ------------------------------------------------------------ cambios de estadística

  /**
   * Filtra un cambio de estadística por las habilidades (y objetos) del que lo recibe: Cuerpo Puro, Humo Blanco,
   * Guardia Metálica, Corte Fuerte, Vista Lince, Sacapecho, Velo Flor, Espejo Armadura, Respondón, Simple, Amuleto
   * Despejado… Devuelve el cambio que se aplica (0: nada) y, con Espejo Armadura, se lo devuelve al que lo causó.
   */
  filterStatChange(draft: BattleDraft, ref: BattlerRef, stat: BattleStat, amount: number, by: BattlerRef | null): number {
    const ability = this.exec.abilityOf(draft, ref);
    let n = amount;
    if (ability === 'contrary') n = -n;
    if (ability === 'simple') n *= 2;
    const fromOther = by !== null && refKey(by) !== refKey(ref);
    if (n < 0 && fromOther) {
      const blockedBy = (text: string, ab = ability, at = ref): number => {
        this.popup(draft, at, ab);
        draft.message(text, { ...this.exec.scr(draft, ref), buff1: STAT_LABEL[stat] ?? stat });
        return 0;
      };
      if (['clear_body', 'white_smoke', 'full_metal_body'].includes(ability)) return blockedBy('STRINGID_PKMNSXPREVENTSYLOSS');
      if ((ability === 'hyper_cutter' && stat === 'attack') || (ability === 'big_pecks' && stat === 'defense') || ((['keen_eye', 'minds_eye'].includes(ability) || (ability === 'illuminate' && gen(this.catalog, 'illuminateEffect') >= 9)) && stat === 'accuracy')) return blockedBy('STRINGID_PKMNSXPREVENTSYLOSS');
      const flowerVeil = [ref, ...(this.exec.allyOf(draft, ref) ? [this.exec.allyOf(draft, ref)!] : [])].find((r) => this.exec.abilityOf(draft, r) === 'flower_veil');
      if (flowerVeil && this.exec.typesOf(draft.pokemon(ref)!, draft, ref).includes('grass')) return blockedBy('STRINGID_PKMNSXPREVENTSYLOSS', 'flower_veil', flowerVeil);
      if (this.exec.items.info(draft.pokemon(ref))?.effect === 'clear_amulet') {
        draft.message('STRINGID_PKMNSXPREVENTSYLOSS', { ...this.exec.scr(draft, ref), buff1: STAT_LABEL[stat] ?? stat });
        return 0;
      }
      if (ability === 'mirror_armor' && by) {
        this.popup(draft, ref);
        // La Red Viscosa: desde la 9.ª no se devuelve; antes, solo a quien la puso si sigue en el campo.
        const back = !this.webBy ? by : gen(this.catalog, 'mirrorArmorStickyWeb') < 9 && this.webBy.onField ? this.webBy.ref : null;
        if (back) this.exec.changeStatBy(draft, back, stat, n, null);
        return 0;
      }
    }
    return n;
  }

  /** Tras bajar una estadística por otro: Competitivo (+2 At. Esp.) y Tenacidad (+2 Ataque), Mochila Escape. */
  afterStatDrop(draft: BattleDraft, ref: BattlerRef, by: BattlerRef | null): void {
    if (!by || refKey(by) === refKey(ref) || !this.alive(draft, ref)) return;
    const ability = this.exec.abilityOf(draft, ref);
    // En la 8.ª no saltaban con una Red Viscosa puesta por su propio lado (y cambiada de sitio con Cambio de Campo).
    if (this.webBy?.ref.side === ref.side && gen(this.catalog, 'defiantStickyWeb') < 9) return;
    if (ability === 'defiant' || ability === 'competitive') {
      this.popup(draft, ref);
      this.stat(draft, ref, ability === 'defiant' ? 'attack' : 'spAttack', 2);
    }
  }

  // ------------------------------------------------------------ estados

  /** ¿La habilidad impide ese estado? (Flexibilidad, Insomnio, Inmunidad, Velo Agua, Hoja Guardia al sol…). */
  statusImmune(draft: BattleDraft, ref: BattlerRef, kind: MajorStatusKind): boolean {
    const ability = this.exec.abilityOf(draft, ref);
    if ((STATUS_IMMUNE[ability] ?? []).includes(kind)) return true;
    // Escudo Limitado: en forma Meteoro (Minior con más de la mitad de PS) no sufre estados.
    if (ability === 'shields_down' && /^minior(_meteor_\w+)?$/.test(String(draft.pokemon(ref)?.speciesId ?? ''))) return true;
    if (ability === 'leaf_guard' && ['sun', 'harsh_sun'].includes(this.weatherFor(draft, ref))) return true;
    // Velo Pastel y Velo Dulce protegen también al aliado.
    const ally = this.exec.allyOf(draft, ref);
    if (ally) {
      const aa = this.exec.abilityOf(draft, ally);
      if (aa === 'pastel_veil' && (kind === 'poison' || kind === 'toxic')) return true;
      if (aa === 'sweet_veil' && kind === 'sleep') return true;
    }
    // Velo Flor: los de tipo Planta del lado.
    if ([ref, ...(ally ? [ally] : [])].some((r) => this.exec.abilityOf(draft, r) === 'flower_veil') && this.exec.typesOf(draft.pokemon(ref)!, draft, ref).includes('grass')) return true;
    return false;
  }

  /** Títere Tóxico (Pecharunt): a quien envenena con un movimiento, además lo confunde. */
  poisonPuppeteer(draft: BattleDraft, ref: BattlerRef, kind: MajorStatusKind, by: BattlerRef | null): void {
    if (!by || refKey(by) === refKey(ref) || (kind !== 'poison' && kind !== 'toxic') || this.exec.abilityOf(draft, by) !== 'poison_puppeteer') return;
    if (!String(draft.pokemon(by)?.speciesId).startsWith('pecharunt') || draft.num(ref, 'confusion') > 0) return;
    this.popup(draft, by);
    this.exec.confuse(draft, by, ref, false);
  }

  /** Sincronía: le pasa al que lo causó el veneno, la parálisis o la quemadura. */
  synchronize(draft: BattleDraft, ref: BattlerRef, kind: MajorStatusKind, by: BattlerRef | null): void {
    if (!by || refKey(by) === refKey(ref) || this.exec.abilityOf(draft, ref) !== 'synchronize') return;
    if (!['poison', 'toxic', 'paralysis', 'burn'].includes(kind)) return;
    this.popup(draft, ref);
    this.exec.tryStatus(draft, by, kind === 'toxic' && gen(this.catalog, 'synchronizeToxic') < 5 ? 'poison' : kind, STRUGGLE, false, ref);
  }

  // ------------------------------------------------------------ precisión y crítico

  /** Multiplicador de precisión por habilidades (Ojo Compuesto, Entusiasmo, Estrella Victoria, Velo Arena, Manto Níveo, Tumbos). */
  accuracyMultiplier(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef, move: Move): number {
    const atk = this.exec.abilityOf(draft, userRef);
    const def = this.exec.abilityOf(draft, targetRef);
    const w = this.weather(draft);
    let m = 1;
    if (atk === 'compound_eyes') m *= 1.3;
    if (atk === 'hustle' && move.category === 'physical') m *= 0.8;
    const allyStar = this.exec.allyOf(draft, userRef);
    if (atk === 'victory_star' || (allyStar && this.exec.abilityOf(draft, allyStar) === 'victory_star')) m *= 1.1;
    if (def === 'sand_veil' && w === 'sandstorm') m *= 0.8;
    if (def === 'snow_cloak' && (w === 'hail' || w === 'snow')) m *= 0.8;
    if (def === 'tangled_feet' && draft.num(targetRef, 'confusion') > 0) m *= 0.5;
    if (def === 'wonder_skin' && move.category === 'status') m = Math.min(m, 50 / Math.max(1, move.accuracy));
    return m;
  }

  /** ¿Acierta siempre? (Indefenso de cualquiera de los dos.) */
  alwaysHits(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): boolean {
    return this.exec.abilityOf(draft, userRef) === 'no_guard' || this.exec.abilityOf(draft, targetRef) === 'no_guard';
  }

  /** ¿Ignora la evasión del objetivo? (Vista Lince, Ojo Mental, Ignorante.) */
  ignoresEvasion(draft: BattleDraft, userRef: BattlerRef): boolean {
    const ability = this.exec.abilityOf(draft, userRef);
    return ['keen_eye', 'minds_eye', 'unaware'].includes(ability) || (ability === 'illuminate' && gen(this.catalog, 'illuminateEffect') >= 9);
  }

  /** Etapas de crítico (Afortunado) o null si no puede haber crítico (Armadura Batalla, Caparazón). */
  critStages(draft: BattleDraft, userRef: BattlerRef, targetRef: BattlerRef): number | 'never' | 'always' {
    if (['battle_armor', 'shell_armor'].includes(this.exec.abilityOf(draft, targetRef))) return 'never';
    const atk = this.exec.abilityOf(draft, userRef);
    const st = draft.pokemon(targetRef)?.status.kind;
    if (atk === 'merciless' && (st === 'poison' || st === 'toxic')) return 'always';
    return atk === 'super_luck' ? 1 : 0;
  }

  /** ¿Atrapa al rival? (Sombratrampa, Trampa Arena, Imán.) */
  trapsFoe(draft: BattleDraft, ref: BattlerRef): boolean {
    const mon = draft.pokemon(ref);
    if (!mon) return false;
    const types = this.exec.typesOf(mon, draft, ref);
    if ((types.includes('ghost') && gen(this.catalog, 'ghostsEscape') >= 6) || this.exec.items.info(mon)?.effect === 'shed_shell') return false;
    if (this.exec.abilityOf(draft, ref) === 'run_away' && gen(this.catalog, 'runAway') >= CHAMPIONS) return false;
    return this.exec.foesOf(draft, ref).some((f) => {
      const a = this.exec.abilityOf(draft, f);
      if (a === 'shadow_tag') return this.exec.abilityOf(draft, ref) !== 'shadow_tag' || gen(this.catalog, 'shadowTagEscape') < 4;
      if (a === 'arena_trap') return this.exec.grounded(draft, ref);
      if (a === 'magnet_pull') return types.includes('steel');
      return false;
    });
  }

  /** BattleScript_WindPowerActivates: el siguiente movimiento Eléctrico pega el doble. */
  private chargeUp(draft: BattleDraft, ref: BattlerRef, move: Move): void {
    this.popup(draft, ref);
    draft.setVol(ref, 'charged', 1);
    draft.message('STRINGID_BEINGHITCHARGEDPKMNWITHPOWER', { eff: this.exec.nameOf(draft, ref), effSide: ref.side, move: move.name });
  }

  /** BS_TryWindRiderPower: al levantarse Viento Afín, Surcavientos sube el ataque y Energía Eólica se carga, en todo el lado. */
  tailwindStarted(draft: BattleDraft, side: BattlerRef['side'], move: Move): void {
    for (const ref of draft.activeRefs(side)) {
      if (!this.alive(draft, ref)) continue;
      const ability = this.exec.abilityOf(draft, ref);
      if (ability === 'wind_rider') {
        this.popup(draft, ref);
        this.stat(draft, ref, 'attack', 1);
      } else if (ability === 'wind_power') this.chargeUp(draft, ref, move);
    }
  }

  /** Ventosas: no le pueden obligar a salir. */
  resistsForceOut(draft: BattleDraft, ref: BattlerRef): boolean {
    if (this.exec.abilityOf(draft, ref) === 'suction_cups') {
      this.popup(draft, ref);
      draft.message('STRINGID_PKMNANCHORSITSELFWITH', { eff: this.exec.nameOf(draft, ref), effSide: ref.side });
      return true;
    }
    return false;
  }

  /** Lados (para las habilidades de "todo el lado"). */
  sideHas(draft: BattleDraft, side: SideId, ability: string): boolean {
    return draft.activeRefs(side).some((r) => this.alive(draft, r) && this.exec.abilityOf(draft, r) === ability);
  }
}
