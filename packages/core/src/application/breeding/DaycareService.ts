import { levelCap } from '../../domain/mechanics/Caps';
import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import {
  DAYCARE_MON_COUNT,
  DEFAULT_BREEDING_RULES,
  EMPTY_DAYCARE,
  compatibility,
  compatibilityTextIndex,
  createDaycareEgg,
  daycareCost,
  daycareState,
  daycareStep,
  depositInDaycare,
  eggCycleStep,
  hatchEgg,
  levelsGained,
  withdrawFromDaycare,
  type BreedingCatalog,
  type BreedingRules,
  type DaycareData,
  type DaycareSlot,
} from '../../domain/breeding/Daycare';
import { EMPTY_GAME_CONFIG, type BreedingConfig, type GameConfig } from '../../domain/config/GameConfig';
import { markCaught } from '../../domain/pokedex/Pokedex';
import { PokemonInstance, type PokemonData } from '../../domain/pokemon/PokemonInstance';
import * as Storage from '../../domain/storage/PokemonStorage';
import { PC_MON_CHOSEN } from '../../domain/scripting/ScriptEngine';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import { pokedexId } from '../pokemon/pokedexIds';
import { expandGlyphs } from '../../domain/scripting/ScriptText';

/** Lo que devuelve un special de la guardería al script. */
export interface DaycareOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly messageOpen: boolean;
}

/** Tras un paso: si toca eclosionar, la posición del huevo en el equipo (para EventScript_EggHatch). */
export interface DaycareStepOutcome {
  readonly hatchIndex: number | null;
}

/** DAYCARE_EXITED_LEVEL_MENU: se salió del menú de niveles sin elegir. */
const EXITED_LEVEL_MENU = 2;

/**
 * Guardería de la Ruta 117 y huevos (daycare.c y egg_hatch.c): los specials de sus scripts y lo que pasa
 * en cada paso (experiencia de los que están dentro, huevo nuevo y ciclos de eclosión).
 */
export class DaycareService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
    private readonly audio: IAudioPort,
  ) {}

  private config: GameConfig | null = null;
  private catalogCache: BreedingCatalog | null = null;
  private stringsCache: Readonly<Record<string, string>> | null = null;

  /** Los datos del juego, leídos una sola vez. */
  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  /** Lo que el juego dice de la guardería, y las reglas de crianza de la generación elegida. */
  private async breeding(): Promise<{ config: BreedingConfig | null; rules: BreedingRules }> {
    const { breeding: config = null, features } = await this.gameConfig();
    return { config, rules: config ? { eggCycleLength: config.eggCycleLength, hatchLevel: config.hatchLevel, incubatorAbilities: config.incubatorAbilities, scatterbugForm: config.scatterbugForm, specialMoveItems: config.specialMoveItems ?? DEFAULT_BREEDING_RULES.specialMoveItems, ...(config.incenseBabies ? { incenseBabies: config.incenseBabies } : {}), ...(features ? { features } : {}) } : DEFAULT_BREEDING_RULES };
  }

  /** Especies, movimientos y objetos, que hacen falta para criar. */
  private async catalog(): Promise<BreedingCatalog> {
    if (!this.catalogCache) {
      const [species, moves, items] = await Promise.all([
        this.repository.getAllSpecies(),
        this.repository.getAllMoves(),
        this.repository.getAllItems().catch(() => new Map()),
      ]);
      this.catalogCache = { species: species as BreedingCatalog['species'], moves: moves as BreedingCatalog['moves'], items: items as BreedingCatalog['items'] };
    }
    return this.catalogCache;
  }

  /** Los textos sueltos de los scripts, leídos una sola vez. */
  private async strings(): Promise<Readonly<Record<string, string>>> {
    this.stringsCache ??= (await this.repository.getStrings?.().catch(() => ({}))) ?? {};
    return this.stringsCache;
  }

  /** Un texto por su clave, con sus símbolos; vacío si no hay clave. */
  private async text(key: string | undefined): Promise<string> {
    return key ? expandGlyphs((await this.strings())[key] ?? '') : '';
  }

  /** La guardería de la partida; vacía si no se ha usado. */
  private daycareOf(player: PlayerState): DaycareData {
    return player.data.daycare ?? EMPTY_DAYCARE;
  }

  /** ¿Hay un huevo esperando a que lo recojan? */
  private async eggPending(player: PlayerState): Promise<boolean> {
    const flag = (await this.breeding()).config?.pendingEggFlag;
    return !!flag && player.hasFlag(flag);
  }

  /** Nombre como lo muestra el juego (GetBoxMonNickname): el mote, o el de la especie; un huevo, "EGG". */
  private async nameOf(mon: PokemonData): Promise<string> {
    if (mon.isEgg) return (await this.text((await this.breeding()).config?.texts.eggName)) || 'EGG';
    return mon.nickname ?? (await this.catalog()).species.get(mon.speciesId)?.name.toUpperCase() ?? String(mon.speciesId).toUpperCase();
  }

  /** El número de la especie, como lo piden los scripts. */
  private async speciesNumber(mon: PokemonData): Promise<number> {
    return (await this.catalog()).species.get(mon.speciesId)?.nationalDex ?? 0;
  }

  /** El jugador con la guardería cambiada. */
  private setDaycare(player: PlayerState, daycare: DaycareData): PlayerState {
    return player.with({ daycare });
  }

  /** La guardería de uno solo (route5DayCareMon): lo mismo que la otra, con su propio hueco. */
  private static readonly SINGLE: Readonly<Record<string, SpecialAction>> = {
    'daycare.single_store': 'daycare.store_mon', 'daycare.single_levels': 'daycare.levels_gained', 'daycare.single_cost': 'daycare.cost', 'daycare.single_take': 'daycare.take_mon',
  };

  /** Hace un `special` de la guardería y guarda al jugador. Devuelve lo que el script tiene que saber. */
  async run(special: SpecialAction, temps: Readonly<Record<string, number>>, resultVar: string | null): Promise<DaycareOutcome> {
    const single = this.session.requirePlayer().data.singleDaycare ?? EMPTY_DAYCARE;
    if (special === 'daycare.single_has') return { temps: { [resultVar ?? 'VAR_RESULT']: single.slots.length > 0 ? 1 : 0 }, strVars: {}, messageOpen: false };
    const same = DaycareService.SINGLE[special];
    if (!same) return this.runOn(special, temps, resultVar);
    if (same === 'daycare.store_mon' && single.slots.length > 0) return { temps: {}, strVars: {}, messageOpen: false };
    // Se cambian los sitios mientras dura: el resto no sabe de cuál de las dos se trata.
    const usual = this.daycareOf(this.session.requirePlayer());
    this.session.player = this.setDaycare(this.session.requirePlayer(), single);
    const out = await this.runOn(same, temps, resultVar);
    const after = this.session.requirePlayer();
    this.session.player = this.setDaycare(after, usual).with({ singleDaycare: this.daycareOf(after) });
    return out;
  }

  /** El `special` de la guardería, según su nombre (dejar, recoger, coste, compatibilidad, huevo…). */
  private async runOn(special: SpecialAction, temps: Readonly<Record<string, number>>, resultVar: string | null): Promise<DaycareOutcome> {
    const catalog = await this.catalog();
    const { config, rules } = await this.breeding();
    const cap = levelCap(await this.gameConfig(), this.session.requirePlayer());
    let player = this.session.requirePlayer();
    const daycare = this.daycareOf(player);
    const none: DaycareOutcome = { temps: {}, strVars: {}, messageOpen: false };
    const result = (value: number, strVars: Readonly<Record<number, string>> = {}): DaycareOutcome => ({ temps: { [resultVar ?? 'VAR_RESULT']: value }, strVars, messageOpen: false });
    const selected = temps['VAR_0x8004'] ?? 0;
    // VAR_0x8004 = PC_MON_CHOSEN: el elegido está en el PC (VAR_MON_BOX_ID / VAR_MON_BOX_POS).
    const selectedLoc: Storage.StorageLoc =
      selected === PC_MON_CHOSEN ? { area: 'box', box: temps['VAR_MON_BOX_ID'] ?? 0, index: temps['VAR_MON_BOX_POS'] ?? 0 } : { area: 'party', index: selected };
    const slot = (index: number): DaycareSlot | undefined => daycare.slots[index];

    switch (special) {
      case 'daycare.state':
        return result(daycareState(daycare, await this.eggPending(player)));
      // gStringVar1/2 = los motes; gStringVar3 = el entrenador del primero.
      case 'daycare.mon_nicknames': {
        const strVars: Record<number, string> = {};
        const first = slot(0);
        const second = slot(1);
        if (first) {
          strVars[0] = await this.nameOf(first.mon);
          strVars[2] = first.mon.originalTrainer?.name ?? player.data.name;
        }
        if (second) strVars[1] = await this.nameOf(second.mon);
        return { ...none, strVars };
      }
      case 'daycare.selected_mon_name': {
        const mon = Storage.monAt(player, selectedLoc);
        return mon ? result(await this.speciesNumber(mon), { 0: await this.nameOf(mon) }) : result(0);
      }
      case 'daycare.store_mon': {
        // Con PC_MON_CHOSEN sale de la caja (RemoveSelectedPcMon); si no, del equipo.
        const mon = Storage.monAt(player, selectedLoc);
        if (!mon || daycare.slots.length >= DAYCARE_MON_COUNT) return none;
        let without: PlayerState;
        if (selectedLoc.area === 'box') without = Storage.clearSlot(player, selectedLoc.box, selectedLoc.index);
        else {
          const updated = player.withParty(player.data.party.filter((_, i) => i !== selectedLoc.index).map((p) => PokemonInstance.create(p)));
          if (!updated.ok) return none;
          without = updated.value;
        }
        this.session.player = this.setDaycare(this.forgetVoice(without), depositInDaycare(daycare, mon, catalog, await this.gameConfig()));
        return none;
      }
      // gStringVar1 = mote, gStringVar2 = coste; VAR_0x8005 = coste.
      case 'daycare.cost': {
        const s = slot(selected);
        if (!s) return none;
        const cost = daycareCost(s, catalog, cap);
        return { temps: { VAR_0x8005: cost }, strVars: { 0: await this.nameOf(s.mon), 1: String(cost) }, messageOpen: false };
      }
      case 'daycare.levels_gained': {
        const s = slot(selected);
        if (!s) return result(0);
        const levels = levelsGained(s, catalog, cap);
        return result(levels, { 0: await this.nameOf(s.mon), 1: String(levels) });
      }
      case 'daycare.take_mon': {
        const taken = withdrawFromDaycare(daycare, selected, catalog, cap);
        if (!taken || player.data.party.length >= 6) return result(0);
        const updated = player.withParty([...player.data.party, taken.mon].map((p) => PokemonInstance.create(p)));
        if (!updated.ok) return result(0);
        this.session.player = this.setDaycare(updated.value, taken.daycare);
        return result(await this.speciesNumber(taken.mon), { 0: await this.nameOf(taken.mon) });
      }
      // Menú con los dos y su nivel tras los pasos, y SALIR (sDaycareListMenuLevelTemplate).
      case 'daycare.level_menu': {
        const lv = (await this.text('gText_Lv')) || 'Lv';
        const options: string[] = [];
        // DaycarePrintMonNickname: el mote con su símbolo de sexo (AppendMonGenderSymbol).
        const symbol = (mon: PokemonData): string => (mon.gender === 'male' ? '♂' : mon.gender === 'female' ? '♀' : '');
        for (const s of daycare.slots) options.push(`${await this.nameOf(s.mon)}${symbol(s.mon)}  ${lv}${s.mon.level + levelsGained(s, catalog, cap)}`);
        options.push((await this.text('gText_Exit')) || 'EXIT');
        const index = await this.presenter.choose('', options, { cancellable: true });
        return result(index >= 0 && index < daycare.slots.length ? index : EXITED_LEVEL_MENU);
      }
      // gStringVar4 = el texto de compatibilidad; VAR_RESULT = la puntuación (como en expansion).
      case 'daycare.compatibility': {
        const score = compatibility(daycare.slots, catalog);
        const key = config?.texts.compatibility[compatibilityTextIndex(score)];
        return { temps: { VAR_RESULT: score }, strVars: { 3: await this.text(key) }, messageOpen: false };
      }
      case 'daycare.reject_egg':
        this.session.player = this.clearEgg(player, config);
        return none;
      case 'daycare.give_egg': {
        const egg = createDaycareEgg(daycare.slots, { name: player.data.name, id: player.data.trainerId }, catalog, this.random, rules);
        if (egg && player.data.party.length < 6) {
          const updated = player.withParty([...player.data.party, egg].map((p) => PokemonInstance.create(p)));
          if (updated.ok) player = updated.value;
        }
        this.session.player = this.clearEgg(player, config);
        return none;
      }
      // Sin correo en la guardería todavía (el correo llega con las cartas de la FASE MULTIJUGADOR).
      case 'daycare.mail_check':
        return result(0);
      case 'egg.hatch':
        return this.hatch(selected, config);
      default:
        return none;
    }
  }

  /** RemoveEggFromDayCare: ya no hay huevo pendiente y el contador del ciclo vuelve a 0. */
  private clearEgg(player: PlayerState, config: BreedingConfig | null): PlayerState {
    const cleared = config ? player.clearFlag(config.pendingEggFlag) : player;
    return this.setDaycare(cleared, { ...this.daycareOf(cleared), stepCounter: 0 });
  }

  /**
   * Cada paso (TryStartStepCountScript): la experiencia de los de la guardería, quizá un huevo nuevo, y los
   * ciclos de los huevos del equipo. Devuelve el huevo que eclosiona, si alguno.
   */
  async step(): Promise<DaycareStepOutcome> {
    let player = this.session.requirePlayer();
    // IncrementDaycareSteps: el de la guardería de uno también gana experiencia.
    const alone = player.data.singleDaycare;
    if (alone && alone.slots.length > 0) {
      player = player.with({ singleDaycare: { ...alone, slots: alone.slots.map((s) => ({ ...s, steps: s.steps + 1 })) } });
      this.session.player = player;
    }
    const hasEggs = player.data.party.some((p) => p.isEgg);
    const daycare = this.daycareOf(player);
    if (daycare.slots.length === 0 && !hasEggs) return { hatchIndex: null };
    const catalog = await this.catalog();
    const { config, rules } = await this.breeding();
    const pending = await this.eggPending(player);
    const hasCharm = !!config && player.inventory.quantityOf(config.ovalCharm as never) > 0;
    const stepped = daycareStep(daycare, pending, hasCharm, catalog, this.random);
    if (stepped.eggTriggered && config) player = player.setFlag(config.pendingEggFlag);
    const cycle = eggCycleStep(stepped.daycare.stepCounter, player.data.party, rules);
    player = this.setDaycare(player, { ...stepped.daycare, stepCounter: cycle.stepCounter });
    if (cycle.party !== player.data.party) {
      const updated = player.withParty(cycle.party.map((p) => PokemonInstance.create(p)));
      if (updated.ok) player = updated.value;
    }
    if (cycle.hatchIndex !== null) player = player.incrementStat('hatched_eggs');
    this.session.player = player;
    return { hatchIndex: cycle.hatchIndex };
  }

  /**
   * EggHatch (egg_hatch.c): la escena, "¡X ha salido del huevo!" con la fanfarria de evolución, el registro en
   * la Pokédex y, si el jugador quiere, ponerle mote.
   */
  private async hatch(index: number, config: BreedingConfig | null): Promise<DaycareOutcome> {
    const none: DaycareOutcome = { temps: {}, strVars: {}, messageOpen: false };
    let player = this.session.requirePlayer();
    const egg = player.data.party[index];
    if (!egg?.isEgg) return none;
    const hatched = hatchEgg(egg, { name: player.data.name, id: player.data.trainerId }, this.session.currentMap?.data.regionMapSection ?? null);
    await this.presenter.playEggHatch?.(hatched.speciesId, hatched.shiny, hatched.personality, hatched.gender);
    const updated = player.withParty(player.data.party.map((p, i) => PokemonInstance.create(i === index ? hatched : p)));
    if (!updated.ok) return none;
    player = markCaught(updated.value, await pokedexId(this.repository, hatched.speciesId));
    this.session.player = player;
    const name = await this.nameOf(hatched);
    const fill = (text: string): string => text.replace(/\{STR_VAR_1\}/g, name);
    const evolved = (await this.gameConfig()).audio.evolved;
    const fanfare = evolved ? this.audio.playFanfare(evolved) : null;
    await this.presenter.showMessage([fill(await this.text(config?.texts.hatched))], { ask: 'none' });
    await fanfare;
    const rename = await this.presenter.showMessage([fill(await this.text(config?.texts.nicknamePrompt))], { ask: 'yesno' });
    await this.presenter.closeMessage();
    if (rename) {
      const nickname = (await this.presenter.askText('', { initial: '', maxLength: 12, naming: { kind: 'mon', speciesId: hatched.speciesId, speciesName: name, gender: hatched.gender } })).trim();
      if (nickname && nickname !== name) {
        const renamed = this.session.requirePlayer().withParty(
          this.session.requirePlayer().data.party.map((p, i) => PokemonInstance.create(i === index ? { ...p, nickname } : p)),
        );
        if (renamed.ok) this.session.player = renamed.value;
      }
    }
    return { ...none, strVars: { 0: name } };
  }

  /** Si en el equipo ya no queda quien gritaba con la voz grabada, se olvida (DaycareMon_CopyFromPartySlot). */
  private forgetVoice(player: PlayerState): PlayerState {
    const { voiceCry, ...rest } = player.data;
    return voiceCry && !rest.party.some((mon) => String(mon.speciesId) === voiceCry.species) ? player.keep(rest) : player;
  }
}
