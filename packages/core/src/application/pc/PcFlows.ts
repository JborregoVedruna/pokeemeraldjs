import { fieldGen, type FieldRuled } from '../../domain/config/FieldRules';
import { MailService } from '../mail/MailService';
import { text as t, texts } from '../../shared/Texts';
import type { Item } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { ItemId } from '../../domain/items/Item';
import * as Storage from '../../domain/storage/PokemonStorage';
import { defaultWallpaper, friendsWallpaperId, wallpaperName, wallpaperThemes, type WallpaperRules } from '../../domain/storage/Wallpaper';
import type { MoveId } from '../../domain/pokemon/Move';
import type { Species, SpeciesId } from '../../domain/pokemon/Species';
import { fusionRole, type FusionRule } from '../../domain/pokemon/Fusion';
import type { HelpPlace } from '../../domain/config/Help';
import type { RecapService } from '../recap/RecapService';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import { ok } from '../../shared/Result';
import type { IScriptPresenterPort, ListRow, StorageController, StorageMode, StorageResult, StorageSpot } from '../ports/driven/IScriptPresenterPort';

interface PcDeps {
  readonly session: GameSession;
  readonly repository: IDataRepositoryPort;
  readonly presenter: IScriptPresenterPort;
  readonly audio: IAudioPort;
  readonly events: IEventPublisherPort;
  /** Las especies, para los cambios de forma al mover Pokémon y objetos. */
  readonly species?: ReadonlyMap<SpeciesId, Species>;
  /** Fusiones: un Pokémon fusionado no se puede liberar. */
  readonly fusions?: readonly FusionRule[];
  /** La generación de cada regla de las cajas. */
  readonly rules?: FieldRuled;
  /** Fondos de las cajas (menú FONDO). */
  readonly wallpapers?: WallpaperRules;
  /** El PC de adornos de la habitación (decoration.c, DoPlayerRoomDecorationMenu); sin él, el juego no tiene adornos. */
  readonly decorationMenu?: () => Promise<void>;
  /** El álbum de fotos, si el juego lo tiene y hay alguna. */
  readonly photoAlbum?: () => Promise<void>;
  /** Las cápsulas con sellos, si el juego las tiene: si no hay ningún sello, `false`. */
  readonly sealCase?: () => Promise<boolean>;
  /** Lo que se cuenta al continuar la partida. */
  readonly recap?: Pick<RecapService, 'movedMon' | 'movedGroup' | 'movedItem' | 'gaveItem' | 'tookItem'>;
}

/** La caja de un sitio del almacén; `null`, el equipo. */
const boxOf = (spot: StorageSpot): number | null => ('box' in spot ? spot.box : null);
/** ¿Es el mismo sitio? */
const sameSpot = (a: StorageSpot, b: StorageSpot): boolean => boxOf(a) === boxOf(b) && a.index === b.index;

/** Utilidades comunes a los dos PC: mensajes, nombres y guardar cambios. */
abstract class PcFlow {
  constructor(protected readonly deps: PcDeps) {}

  /** El jugador de la partida. */
  protected get player(): PlayerState {
    return this.deps.session.requirePlayer();
  }

  /** Guarda al jugador; las formas que solo duran en el equipo se deshacen al entrar en una caja. */
  protected commit(next: PlayerState): void {
    const species = this.deps.species;
    const player = species ? Storage.settleForms(this.player, next, (id) => species.get(id as SpeciesId)) : next;
    this.deps.session.player = player;
    this.deps.events.publish({ type: 'party.changed', party: player.data.party });
    this.deps.events.publish({ type: 'inventory.changed', itemId: ItemId(''), quantity: 0, inventory: player.inventory.toJSON() });
    this.deps.events.publish({ type: 'player.updated', player: player.toJSON() });
  }

  /** Lo que se hace en un sitio, con la ayuda que le toca (SetHelpContext). */
  protected async at<T>(place: HelpPlace, work: () => Promise<T>): Promise<T> {
    const { session } = this.deps;
    const before = session.helpPlace;
    session.helpPlace = place;
    try {
      return await work();
    } finally {
      session.helpPlace = before;
    }
  }

  /** Dice un texto y espera a que se lea. */
  protected say(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'none' });
  }

  /** Hace una pregunta de SÍ o NO. */
  protected ask(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'yesno' });
  }

  /** Mensaje que se queda en pantalla para el menú que viene detrás. */
  protected prompt(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'none', waitForButton: false });
  }

  /** Un objeto por su identificador, o `null`. */
  protected item(id: string): Promise<Item | null> {
    return this.deps.repository.getItem(ItemId(id)).catch(() => null);
  }

  /** La línea de un Pokémon en una lista: nombre, nivel y objeto. */
  protected async monRow(mon: PokemonData): Promise<ListRow> {
    const name = await this.nameOf(mon);
    const held = mon.heldItemId ? ' ◆' : '';
    return { label: `${name}${held}`, value: t('ui.level', { level: mon.level }), description: t('ui.hp_of', { hp: mon.currentHp, maxHp: mon.stats.hp }) };
  }

  /** Su mote o el nombre de la especie. */
  protected async nameOf(mon: PokemonData): Promise<string> {
    if (mon.nickname) return mon.nickname;
    const species = await this.deps.repository.getSpecies(mon.speciesId).catch(() => null);
    return species?.name.toUpperCase() ?? String(mon.speciesId).toUpperCase();
  }
}

// ---------------------------------------------------------------------------

/** Sistema de almacenamiento de Pokémon (ShowPokemonStorageSystemPC). */
export class PokemonStorageFlow extends PcFlow {
  private static readonly MENU = ['pc.withdraw_pokemon', 'pc.deposit_pokemon', 'pc.move_pokemon', 'pc.move_items', 'pc.boxes', 'pc.see_ya'];

  /** Abre el almacén: la pantalla de cajas o, si el anfitrión no la tiene, los menús. */
  run(): Promise<void> {
    return this.at('pc.pokemon', () => this.open());
  }

  /** La pantalla de cajas o los menús. */
  private async open(): Promise<void> {
    if (this.deps.presenter.runPokemonStorage) return this.runOriginal(this.deps.presenter.runPokemonStorage.bind(this.deps.presenter));
    let choice = 0;
    for (;;) {
      await this.prompt(t('gText_WhatWouldYouLike'));
      choice = await this.deps.presenter.choose('', texts(PokemonStorageFlow.MENU), { cancellable: true, initial: choice });
      if (choice === 0) await this.withdrawMenu();
      else if (choice === 1) await this.depositMenu();
      else if (choice === 2) await this.moveMenu();
      else if (choice === 3) await this.itemsMenu();
      else if (choice === 4) await this.boxesMenu();
      else return;
    }
  }

  /**
   * Menú del original (Task_PCMainMenu): SACAR, DEJAR, MOVER POKéMON, MOVER OBJETOS y ¡HASTA LUEGO!, con la
   * descripción de cada opción; las cuatro primeras abren la pantalla de las cajas.
   */
  private async runOriginal(open: (c: StorageController) => Promise<void>): Promise<void> {
    // OW_PC_MOVE_ORDER: desde la 7.ª generación, MOVER POKéMON, DEJAR y SACAR; de la 4.ª a la 6.ª, DEJAR, SACAR y MOVER; antes, SACAR,
    // DEJAR y MOVER. Detrás, siempre MOVER OBJETOS y ¡HASTA LUEGO!
    const generation = fieldGen(this.deps.rules, 'pcMenuOrder');
    const first = generation >= 7 ? ['move', 'deposit', 'withdraw'] as const : generation >= 4 ? ['deposit', 'withdraw', 'move'] as const : ['withdraw', 'deposit', 'move'] as const;
    const options = [...first, 'items'] as const;
    const labels = [...options, 'exit'] as const;
    let choice = 0;
    for (;;) {
      await this.prompt(t('gText_WhatWouldYouLike'));
      choice = await this.deps.presenter.choose('', texts(labels.map((o) => `storage.menu_${o}`)), {
        cancellable: true,
        initial: choice,
        window: { left: 1, top: 1, width: 17, height: 10 },
        descriptions: texts(labels.map((o) => `storage.desc_${o}`)),
      });
      const mode = options[choice];
      if (!mode) return;
      // Sin nada que sacar o con el equipo lleno/con uno solo, el original avisa sin abrir la pantalla.
      if (mode === 'withdraw' && this.player.data.party.length >= 6) {
        await this.say(t('pokemon_storage_system.gText_PartyFull'));
        continue;
      }
      if (mode === 'deposit' && this.player.data.party.length <= 1) {
        await this.say(t('pokemon_storage_system.gText_JustOnePkmn'));
        continue;
      }
      await this.deps.presenter.closeMessage();
      await open(this.controller(mode));
    }
  }

  /**
   * chooseboxmon (ChooseMonFromStorage, OW_CHOOSE_FROM_PC_AND_PARTY): abre las cajas en modo ELEGIR y devuelve
   * el sitio elegido (null si se sale). `excluded` = IsBoxMonExcluded; con `strict` no se pueden elegir.
   */
  async chooseMon(excluded: (mon: PokemonData) => boolean, strict: boolean): Promise<StorageSpot | null> {
    const open = this.deps.presenter.runPokemonStorage?.bind(this.deps.presenter);
    if (!open) return null;
    let chosen: StorageSpot | null = null;
    await open({
      ...this.controller('select'),
      excluded,
      selectable: (mon) => !strict || !excluded(mon),
      select: (spot) => {
        chosen = spot;
      },
    });
    return chosen;
  }

  /** Lo que la pantalla de las cajas puede hacer, con las reglas de PokemonStorage. */
  private controller(mode: StorageMode): StorageController {
    let held: { mon: PokemonData; from: StorageSpot } | null = null;
    let group: readonly (PokemonData | null)[] | null = null;
    let groupFrom = 0;
    const { recap, wallpapers: rules } = this.deps;
    const done = (messages: string[] = []): StorageResult => ({ ok: true, messages });
    const fail = (message: string): StorageResult => ({ ok: false, messages: [message] });
    const errorOf = (code: string): string =>
      t(code === 'storage.last_pokemon' ? 'pc.last_pokemon' : code === 'storage.party_full' ? 'pokemon_storage_system.gText_PartyFull' : 'pc.box_full');
    const wallpaperOf = (box: number): number => this.player.data.boxWallpapers?.[box] ?? (rules ? defaultWallpaper(rules, box) : 0);
    return {
      mode,
      // OW_PC_PRESS_B: hasta la 3.ª generación, B no deja al que se lleva en la mano.
      ...(fieldGen(this.deps.rules, 'pcButtonB') < 4 ? { keepsHeldOnB: true } : {}),
      boxCount: Storage.TOTAL_BOXES,
      current: () => Storage.currentBox(this.player),
      setCurrent: (box) => this.commit(this.player.with({ currentBox: box })),
      boxName: (box) => Storage.boxName(this.player, box),
      wallpaper: (box) => {
        const id = wallpaperOf(box);
        return rules && id === friendsWallpaperId(rules) ? 16 : id;
      },
      boxMons: (box) => Storage.boxSlots(this.player, box),
      party: () => this.player.data.party,
      holding: () => held?.mon ?? null,
      withdraw: async (box, index) => {
        const mon = Storage.monAtSlot(this.player, box, index);
        const result = Storage.withdraw(this.player, box, index);
        if (!result.ok) return fail(errorOf(result.error.code));
        this.commit(result.value);
        if (mon) recap?.movedMon(mon, box, null);
        return done();
      },
      store: async (partyIndex, box) => {
        const mon = this.player.data.party[partyIndex];
        const result = Storage.deposit(this.player, partyIndex, box);
        if (!result.ok) return fail(errorOf(result.error.code));
        this.commit(result.value);
        if (mon) recap?.movedMon(mon, null, box);
        return done(mon ? [t('storage.was_deposited', { name: await this.nameOf(mon) })] : []);
      },
      pickUp: async (spot) => {
        const result = Storage.takeMon(this.player, spot);
        if (!result.ok) return fail(errorOf(result.error.code));
        this.commit(result.value.player);
        held = { mon: result.value.mon, from: spot };
        return done();
      },
      place: async (spot) => {
        if (!held) return fail('');
        const { mon, from } = held;
        const result = Storage.putMon(this.player, held.mon, spot);
        if (!result.ok) return fail(errorOf(result.error.code));
        this.commit(result.value.player);
        const { swapped } = result.value;
        held = swapped ? { mon: swapped, from: spot } : null;
        if (swapped || !sameSpot(from, spot)) recap?.movedMon(mon, boxOf(from), boxOf(spot), swapped);
        return done();
      },
      grabArea: (area) => {
        const taken = Storage.takeArea(this.player, Storage.currentBox(this.player), area);
        this.commit(taken.player);
        group = taken.mons;
        groupFrom = Storage.currentBox(this.player);
      },
      heldArea: () => group,
      placeArea: (area) => {
        const placed = group ? Storage.putArea(this.player, Storage.currentBox(this.player), area, group) : null;
        if (!placed?.ok) return false;
        this.commit(placed.value);
        group = null;
        recap?.movedGroup(groupFrom, Storage.currentBox(this.player));
        return true;
      },
      release: async (spot) => {
        const mon = spot === 'held' ? held?.mon : Storage.monAt(this.player, spot);
        if (!mon) return fail('');
        if (mon.isEgg) return fail(t('storage.cant_release_egg'));
        if (fusionRole(mon.speciesId, this.deps.fusions ?? []) === 'fused') return fail(t('storage.cant_release_fused'));
        const taken = spot === 'held' ? ok({ player: this.player, mon }) : Storage.takeMon(this.player, spot);
        if (!taken.ok) return fail(errorOf(taken.error.code));
        if (spot === 'held') held = null;
        // OW_PC_RELEASE_ITEM: desde la 8.ª generación, el objeto que llevaba vuelve a la mochila.
        let after = taken.value.player;
        const carried = mon.heldItemId && fieldGen(this.deps.rules, 'pcReleasedItem') >= 8 ? await this.item(mon.heldItemId) : null;
        if (carried) {
          const back = after.inventory.add(carried.pocket, carried.id, 1);
          if (back.ok) after = after.withInventory(back.value);
        }
        this.commit(after);
        const name = await this.nameOf(mon);
        return done([t('pc.was_released', { name }), t('pc.bye_bye', { name })]);
      },
      mark: (spot, markings) => {
        if (spot !== 'held') this.commit(Storage.setMarkingsAt(this.player, spot, markings));
        else if (held) held = { ...held, mon: { ...held.mon, markings } };
      },
      takeItem: async (spot) => {
        const mon = Storage.monAt(this.player, spot);
        const item = mon?.heldItemId ? await this.item(mon.heldItemId) : null;
        if (!mon || !item) return fail('');
        const added = this.player.inventory.add(item.pocket, item.id, 1);
        if (!added.ok) return fail(t('storage.bag_full'));
        this.commit(Storage.setHeldItemAt(this.player.withInventory(added.value), spot, null));
        recap?.tookItem(mon, String(item.id));
        return done([t('storage.placed_in_bag')]);
      },
      giveItem: async (spot, itemId) => {
        const mon = Storage.monAt(this.player, spot);
        const item = await this.item(itemId);
        if (!mon || !item) return fail('');
        const removed = this.player.inventory.remove(item.pocket, item.id, 1);
        if (!removed.ok) return fail('');
        let player = this.player.withInventory(removed.value);
        // Si ya llevaba algo, vuelve a la mochila.
        if (mon.heldItemId) {
          const old = await this.item(mon.heldItemId);
          if (old) {
            const back = player.inventory.add(old.pocket, old.id, 1);
            if (!back.ok) return fail(t('storage.bag_full'));
            player = player.withInventory(back.value);
          }
        }
        this.commit(Storage.setHeldItemAt(player, spot, item.id));
        recap?.gaveItem(mon, String(item.id), mon.heldItemId ?? null, 'pc');
        return done([t('storage.item_is_held', { item: item.name })]);
      },
      wallpaperThemes: () => (rules ? wallpaperThemes(rules, this.player.data) : []),
      setWallpaper: (box, id) => {
        if (!rules) return;
        const list = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => wallpaperOf(i));
        list[box] = id;
        this.commit(this.player.with({ boxWallpapers: list }));
      },
      rename: (box, name) => {
        const names = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => Storage.boxName(this.player, i));
        names[box] = name;
        this.commit(this.player.with({ boxNames: names }));
      },
    };
  }

  /** SACAR POKéMON, con menús. */
  private async withdrawMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox(t('pc.from_which_box'), true);
      if (box < 0) return;
      for (;;) {
        const index = await this.chooseBoxMon(box);
        if (index < 0) break;
        const mon = Storage.monAtSlot(this.player, box, index);
        if (!mon) break;
        const name = await this.nameOf(mon);
        await this.prompt(t('pc.what_to_do_with', { name }));
        const action = await this.deps.presenter.choose('', texts(['pc.menu_withdraw', 'gText_Summary', 'pc.menu_release', 'gText_Cancel']), { cancellable: true });
        if (action === 0) {
          const result = Storage.withdraw(this.player, box, index);
          if (!result.ok) await this.say(t('pokemon_storage_system.gText_PartyFull'));
          else {
            this.commit(result.value);
            await this.say(t('pc.withdrew_mon', { name }));
          }
        } else if (action === 1) await this.summary(mon);
        else if (action === 2) await this.releaseFlow(box, index, mon);
      }
    }
  }

  /** DEJAR POKéMON, con menús. */
  private async depositMenu(): Promise<void> {
    for (;;) {
      const index = await this.chooseParty(t('pc.deposit_which'));
      if (index < 0) return;
      const mon = this.player.data.party[index];
      if (!mon) return;
      const name = await this.nameOf(mon);
      await this.prompt(t('pc.what_to_do_with', { name }));
      const action = await this.deps.presenter.choose('', texts(['pc.menu_store', 'gText_Summary', 'gText_Cancel']), { cancellable: true });
      if (action === 1) {
        await this.summary(mon);
        continue;
      }
      if (action !== 0) continue;
      const box = await this.chooseBox(t('pc.deposit_in_which_box'), false);
      if (box < 0) continue;
      const result = Storage.deposit(this.player, index, box);
      if (!result.ok) {
        await this.say(t(result.error.code === 'storage.last_pokemon' ? 'pc.last_pokemon' : 'pc.box_full'));
        continue;
      }
      this.commit(result.value);
      await this.say(t('pc.was_deposited', { name, box: Storage.boxName(this.player, box) }));
    }
  }

  /** MOVER POKéMON, con menús. */
  private async moveMenu(): Promise<void> {
    for (;;) {
      const from = await this.chooseBox(t('pc.from_which_box'), true);
      if (from < 0) return;
      const index = await this.chooseBoxMon(from);
      if (index < 0) continue;
      const mon = Storage.monAtSlot(this.player, from, index);
      if (!mon) continue;
      const name = await this.nameOf(mon);
      const to = await this.chooseBox(t('pc.move_to_which_box', { name }), false);
      if (to < 0) continue;
      const result = Storage.moveBetweenBoxes(this.player, from, index, to);
      if (!result.ok) await this.say(t('pc.box_full'));
      else {
        this.commit(result.value.with({ currentBox: to }));
        await this.say(t('pc.mon_now_in_box', { name, box: Storage.boxName(this.player, to) }));
      }
    }
  }

  /**
   * Opciones de una caja (las del título de la caja en el original): cambiar el fondo
   * (por grupos; FRIENDS si Walda ya tiene el suyo) y el nombre.
   */
  private async boxesMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox(t('pc.jump_to_which_box'), false);
      if (box < 0) return;
      const rules = this.deps.wallpapers;
      const current = this.player.data.boxWallpapers?.[box] ?? (rules ? defaultWallpaper(rules, box) : 0);
      await this.prompt(rules ? t('pc.box_with_wallpaper', { box: Storage.boxName(this.player, box), wallpaper: wallpaperName(rules, current) }) : Storage.boxName(this.player, box));
      const action = await this.deps.presenter.choose('', texts(rules ? ['pc.menu_wallpaper', 'pc.menu_name', 'gText_Cancel'] : ['pc.menu_name', 'gText_Cancel']), { cancellable: true });
      if (rules && action === 0) {
        const themes = wallpaperThemes(rules, this.player.data);
        await this.prompt(t('pc.pick_a_theme'));
        const chosen = themes[await this.deps.presenter.choose('', themes.map(({ name }) => name), { cancellable: true })];
        if (!chosen) continue;
        // El grupo de Walda solo tiene uno: no se pregunta cuál.
        const alone = chosen.wallpapers[0]?.id === friendsWallpaperId(rules);
        const id = chosen.wallpapers[alone ? 0 : await this.deps.presenter.choose('', chosen.wallpapers.map(({ name }) => name), { cancellable: true })]?.id;
        if (id === undefined) continue;
        const list = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => this.player.data.boxWallpapers?.[i] ?? defaultWallpaper(rules, i));
        list[box] = id;
        this.commit(this.player.with({ boxWallpapers: list }));
        await this.say(t('pc.wallpaper_changed', { box: Storage.boxName(this.player, box), wallpaper: wallpaperName(rules, id) }));
      } else if (action === (rules ? 1 : 0)) {
        const name = await this.deps.presenter.askText('', { initial: '', maxLength: 8, naming: { kind: 'box' } });
        // Vacío o solo espacios: se queda como estaba (SaveInputText).
        if (!name.trim()) continue;
        const names = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => Storage.boxName(this.player, i));
        names[box] = name;
        this.commit(this.player.with({ boxNames: names }));
      }
    }
  }

  /** Quitar o dar objetos a los Pokémon de las cajas. */
  private async itemsMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox(t('pc.from_which_box'), true);
      if (box < 0) return;
      for (;;) {
        const index = await this.chooseBoxMon(box);
        if (index < 0) break;
        const mon = Storage.monAtSlot(this.player, box, index);
        if (!mon) break;
        const name = await this.nameOf(mon);
        if (mon.heldItemId) {
          const held = await this.item(mon.heldItemId);
          if (!held || !(await this.ask(t('pc.put_in_bag', { name, item: held.name })))) continue;
          const result = Storage.takeHeldItem(this.player, box, index, held);
          if (!result.ok) await this.say(t('player_pc.sText_NoRoomInBag'));
          else {
            this.commit(result.value);
            await this.say(t('pc.placed_in_bag', { item: held.name }));
          }
        } else {
          const given = await this.chooseBagItem(t('pc.give_which_item', { name }));
          if (!given) continue;
          const removed = this.player.inventory.remove(given.pocket, given.id, 1);
          if (!removed.ok) continue;
          this.commit(Storage.setHeldItemAt(this.player.withInventory(removed.value), { area: 'box', box, index }, given.id));
          await this.say(t('pc.item_is_held', { name, item: given.name }));
        }
      }
    }
  }

  /** Libera a uno, preguntando antes. */
  private async releaseFlow(box: number, index: number, mon: PokemonData): Promise<void> {
    const name = await this.nameOf(mon);
    if (!(await this.ask(t('pc.release_poke')))) return;
    const result = Storage.release(this.player, box, index);
    if (!result.ok) return;
    this.commit(result.value);
    await this.say(t('pc.was_released', { name }));
    await this.say(t('pc.bye_bye', { name }));
  }

  /** Abre su ficha. */
  private async summary(mon: PokemonData): Promise<void> {
    const species = await this.deps.repository.getSpecies(mon.speciesId).catch(() => null);
    const moves = await Promise.all(mon.moves.map((m) => this.deps.repository.getMove(m.moveId as MoveId).then((mv) => mv.name).catch(() => String(m.moveId))));
    const held = mon.heldItemId ? (await this.item(mon.heldItemId))?.name ?? mon.heldItemId : t('pc.summary_no_item');
    const s = mon.stats;
    await this.deps.presenter.showMessage(
      [
        t('pc.summary_1', { name: await this.nameOf(mon), species: species?.name ?? mon.speciesId, level: mon.level, nature: t(`nature.${mon.nature}`), item: held }),
        t('pc.summary_2', { hp: mon.currentHp, maxHp: s.hp, attack: s.attack, defense: s.defense, spAttack: s.spAttack, spDefense: s.spDefense, speed: s.speed }),
        t('pc.summary_3', { moves: moves.join(', ') }),
      ],
      { ask: 'none' },
    );
  }

  /** Pide una caja; −1 si se cancela. `onlyWithPokemon`: solo las que tienen a alguien. */
  private async chooseBox(text: string, onlyWithPokemon: boolean): Promise<number> {
    await this.prompt(text);
    const rows: ListRow[] = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => {
      const count = Storage.boxContents(this.player, i).length;
      return { label: Storage.boxName(this.player, i), value: `${count}/${Storage.BOX_SIZE}`, description: text, disabled: onlyWithPokemon && count === 0 };
    });
    const box = await this.deps.presenter.chooseFromList({ rows, cancellable: true, initial: Storage.currentBox(this.player) });
    if (box >= 0) this.deps.session.player = this.player.with({ currentBox: box });
    return box;
  }

  /** Elige un Pokémon de la lista de una caja; devuelve su hueco (-1 si se cancela). */
  private async chooseBoxMon(box: number): Promise<number> {
    const slots = Storage.boxSlots(this.player, box).flatMap((m, i) => (m ? [{ m, i }] : []));
    if (slots.length === 0) return -1;
    const rows = await Promise.all(slots.map(({ m }) => this.monRow(m)));
    const pick = await this.deps.presenter.chooseFromList({ title: Storage.boxName(this.player, box), rows, cancellable: true });
    return slots[pick]?.i ?? -1;
  }

  /** Pide uno del equipo; −1 si se cancela. */
  private async chooseParty(text: string): Promise<number> {
    await this.prompt(text);
    const rows = await Promise.all(this.player.data.party.map((m) => this.monRow(m)));
    return this.deps.presenter.chooseFromList({ title: t('pc.party'), rows, cancellable: true });
  }

  /** Pide un objeto de la mochila para equiparlo, o `null`. */
  private async chooseBagItem(text: string): Promise<Item | null> {
    await this.prompt(text);
    const items: Item[] = [];
    const inventory = this.player.inventory;
    for (const pocket of ['items', 'poke_balls', 'berries'] as const) {
      for (const stack of inventory.pocket(pocket)) {
        const item = await this.item(stack.itemId);
        if (item) items.push(item);
      }
    }
    if (items.length === 0) {
      await this.say(t('pc.no_items_to_give'));
      return null;
    }
    const index = await this.deps.presenter.chooseFromList({
      rows: items.map((i) => ({ label: i.name, value: `×${inventory.quantityOf(i.id)}`, description: i.description })),
      cancellable: true,
    });
    return items[index] ?? null;
  }

}

// ---------------------------------------------------------------------------

/** PC del jugador (PlayerPC / BedroomPC): almacén de objetos, buzón y decoración. */
export class PlayerPcFlow extends PcFlow {
  /** El PC del jugador. `bedroom`: el de su habitación, que además tiene los adornos, si el juego los usa. */
  async run(bedroom: boolean): Promise<void> {
    const options = ['pc.item_storage', 'player_pc.sText_Mailbox', ...(bedroom && this.deps.decorationMenu ? ['pc.decoration'] : []), ...(this.deps.sealCase ? ['pc.seal_case'] : []), ...(this.deps.photoAlbum ? ['pc.photo_album'] : []), 'pc.turn_off'];
    for (;;) {
      await this.prompt(t('gText_WhatWouldYouLike'));
      const choice = await this.deps.presenter.choose('', texts(options), { cancellable: true });
      const option = options[choice];
      if (option === 'pc.item_storage') await this.at(bedroom ? 'pc.bedroom_items' : 'pc.items', () => this.itemStorage());
      else if (option === 'player_pc.sText_Mailbox') await this.at(bedroom ? 'pc.bedroom_mail' : 'pc.mail', () => this.mailbox());
      else if (option === 'pc.decoration') await this.deps.decorationMenu?.();
      else if (option === 'pc.seal_case') {
        await this.deps.presenter.closeMessage();
        if (!(await this.deps.sealCase?.())) await this.say(t('seals.none'));
      }
      else if (option === 'pc.photo_album') {
        await this.deps.presenter.closeMessage();
        await this.deps.photoAlbum?.();
        // Si se han borrado todas, ya no hay álbum que abrir.
        if ((this.player.data.photos ?? []).length === 0) options.splice(choice, 1);
      }
      else return;
    }
  }

  /**
   * BUZÓN (PlayerPC_Mailbox): la lista de cartas por quien las escribió; cada una se puede LEER, pasar A LA MOCHILA
   * ("Se perderá el mensaje. ¿Seguro?") o DAR a un Pokémon del equipo sin objeto.
   */
  private async mailbox(): Promise<void> {
    const mail = new MailService(this.deps.session, this.deps.repository, this.deps.events);
    for (;;) {
      const list = mail.mailbox();
      if (list.length === 0) {
        await this.say(t('gText_NoMailHere'));
        return;
      }
      const rows = [...list.map((m) => ({ label: m.author })), { label: t('gText_Cancel') }];
      const pick = await this.deps.presenter.chooseFromList({ title: t('player_pc.sText_Mailbox'), rows, cancellable: true });
      const chosen = list[pick];
      if (pick < 0 || !chosen) return;
      await this.prompt(t('gText_WhatToDoWithVar1sMail', { STR_VAR_1: chosen.author }));
      const options = texts(['pc.mail_read', 'pc.mail_move_to_bag', 'gMenuText_Give', 'gText_Cancel2']);
      const option = await this.deps.presenter.choose('', options, { cancellable: true });
      if (option === 0) {
        await this.deps.presenter.closeMessage();
        await this.deps.presenter.readMail(await mail.view(chosen));
      } else if (option === 1) {
        if (!(await this.ask(t('gText_MessageWillBeLost')))) continue;
        const moved = await mail.mailboxToBag(pick);
        await this.say(t(moved.ok ? 'gText_MailToBagMessageErased' : moved.error.message));
      } else if (option === 2) {
        const party = this.player.data.party;
        if (party.length === 0) continue;
        const rows = await Promise.all(party.map((p) => this.monRow(p)));
        const target = await this.deps.presenter.chooseFromList({ title: t('pc.party'), rows, cancellable: true });
        if (target < 0) continue;
        const given = await mail.mailboxGive(pick, target);
        await this.say(t(given.ok ? 'gText_MailTransferredFromMailbox' : given.error.message));
      }
    }
  }

  /** El menú de los objetos del PC. */
  private async itemStorage(): Promise<void> {
    const options = texts(['player_pc.sText_WithdrawItem', 'player_pc.sText_DepositItem', 'player_pc.sText_TossItem', 'gText_Cancel']);
    for (;;) {
      await this.prompt(t('gText_WhatWouldYouLike'));
      const choice = await this.deps.presenter.choose('', options, { cancellable: true });
      if (choice === 0) await this.fromPc('withdraw');
      else if (choice === 1) await this.deposit();
      else if (choice === 2) await this.fromPc('toss');
      else return;
    }
  }

  /** Saca o tira objetos del PC hasta que se cancela. */
  private async fromPc(mode: 'withdraw' | 'toss'): Promise<void> {
    for (;;) {
      const stacks = Storage.pcItems(this.player);
      if (stacks.length === 0) {
        await this.say(t('gText_NoItems'));
        return;
      }
      const items = (await Promise.all(stacks.map(async (s) => ({ stack: s, item: await this.item(s.itemId) })))).filter((e): e is { stack: typeof e.stack; item: Item } => e.item !== null);
      const index = await this.deps.presenter.chooseFromList({
        rows: items.map(({ item, stack }) => ({ label: item.name, value: `×${stack.quantity}`, description: item.description })),
        cancellable: true,
      });
      const entry = items[index];
      if (!entry) return;
      await this.prompt(t(mode === 'withdraw' ? 'player_pc.sText_WithdrawHowManyItems' : 'gText_TossHowManyVar1s', { STR_VAR_1: entry.item.name }));
      const quantity = await this.deps.presenter.chooseQuantity({ max: entry.stack.quantity });
      if (quantity <= 0) continue;
      if (mode === 'withdraw') {
        const result = Storage.withdrawItem(this.player, entry.item, quantity);
        if (!result.ok) await this.say(t('player_pc.sText_NoRoomInBag'));
        else {
          this.commit(result.value);
          this.deps.recap?.movedItem(String(entry.item.id), false);
          await this.say(t('player_pc.sText_WithdrawXItems', { STR_VAR_1: entry.item.name, STR_VAR_2: quantity }));
        }
      } else {
        if (!(await this.ask(t('pc.toss_confirm', { quantity, item: entry.item.name })))) continue;
        const result = Storage.tossPcItem(this.player, entry.item, quantity);
        if (result.ok) {
          this.commit(result.value);
          await this.say(t('pc.tossed', { quantity, item: entry.item.name }));
        }
      }
    }
  }

  /** Guarda objetos en el PC hasta que se cancela. */
  private async deposit(): Promise<void> {
    for (;;) {
      const inventory = this.player.inventory;
      const items: Item[] = [];
      for (const pocket of ['items', 'poke_balls', 'tm_hm', 'berries'] as const) {
        for (const stack of inventory.pocket(pocket)) {
          const item = await this.item(stack.itemId);
          if (item) items.push(item);
        }
      }
      if (items.length === 0) {
        await this.say(t('gText_NoItems'));
        return;
      }
      await this.prompt(t('pc.deposit_which_item'));
      const index = await this.deps.presenter.chooseFromList({
        rows: items.map((i) => ({ label: i.name, value: `×${inventory.quantityOf(i.id)}`, description: i.description })),
        cancellable: true,
      });
      const item = items[index];
      if (!item) return;
      await this.prompt(t('item_menu.sText_DepositHowManyVar1', { STR_VAR_1: item.name }));
      const quantity = await this.deps.presenter.chooseQuantity({ max: inventory.quantityOf(item.id) });
      if (quantity <= 0) continue;
      const result = Storage.depositItem(this.player, item, quantity);
      if (!result.ok) await this.say(t('item_menu.sText_NoRoomForItems'));
      else {
        this.commit(result.value);
        this.deps.recap?.movedItem(String(item.id), true);
        await this.say(t('item_menu.sText_DepositedVar2Var1s', { STR_VAR_1: item.name, STR_VAR_2: quantity }));
      }
    }
  }
}
