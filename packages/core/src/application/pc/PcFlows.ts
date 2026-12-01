import type { Item } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { ItemId } from '../../domain/items/Item';
import * as Storage from '../../domain/storage/PokemonStorage';
import { defaultWallpaper, friendsWallpaperId, wallpaperName, type WallpaperRules } from '../../domain/storage/Wallpaper';
import type { MoveId } from '../../domain/pokemon/Move';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IScriptPresenterPort, ListRow } from '../ports/driven/IScriptPresenterPort';

interface PcDeps {
  readonly session: GameSession;
  readonly repository: IDataRepositoryPort;
  readonly presenter: IScriptPresenterPort;
  readonly audio: IAudioPort;
  readonly events: IEventPublisherPort;
  /** Fondos de las cajas (menú FONDO). */
  readonly wallpapers?: WallpaperRules;
}

/** Utilidades comunes a los dos PC: mensajes, nombres y guardar cambios. */
abstract class PcFlow {
  constructor(protected readonly deps: PcDeps) {}

  protected get player(): PlayerState {
    return this.deps.session.requirePlayer();
  }

  protected commit(player: PlayerState): void {
    this.deps.session.player = player;
    this.deps.events.publish({ type: 'party.changed', party: player.data.party });
    this.deps.events.publish({ type: 'inventory.changed', itemId: ItemId(''), quantity: 0, inventory: player.inventory.toJSON() });
    this.deps.events.publish({ type: 'player.updated', player: player.toJSON() });
  }

  protected say(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'none' });
  }

  protected ask(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'yesno' });
  }

  /** Mensaje que se queda en pantalla para el menú que viene detrás. */
  protected prompt(text: string): Promise<boolean> {
    return this.deps.presenter.showMessage([text], { ask: 'none', waitForButton: false });
  }

  protected item(id: string): Promise<Item | null> {
    return this.deps.repository.getItem(ItemId(id)).catch(() => null);
  }
}

// ---------------------------------------------------------------------------

/** Sistema de almacenamiento de Pokémon (ShowPokemonStorageSystemPC). */
export class PokemonStorageFlow extends PcFlow {
  private static readonly MENU = ['SACAR POKéMON', 'DEJAR POKéMON', 'MOVER POKéMON', 'MOVER OBJETOS', 'CAJAS', '¡HASTA LUEGO!'];

  async run(): Promise<void> {
    let choice = 0;
    for (;;) {
      await this.prompt('¿Qué quieres hacer?');
      choice = await this.deps.presenter.choose('', PokemonStorageFlow.MENU, { cancellable: true, initial: choice });
      if (choice === 0) await this.withdrawMenu();
      else if (choice === 1) await this.depositMenu();
      else if (choice === 2) await this.moveMenu();
      else if (choice === 3) await this.itemsMenu();
      else if (choice === 4) await this.boxesMenu();
      else return;
    }
  }

  private async withdrawMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox('¿De qué caja?', true);
      if (box < 0) return;
      for (;;) {
        const index = await this.chooseBoxMon(box);
        if (index < 0) break;
        const mon = Storage.boxContents(this.player, box)[index];
        if (!mon) break;
        const name = await this.nameOf(mon);
        await this.prompt(`¿Qué hacer con ${name}?`);
        const action = await this.deps.presenter.choose('', ['SACAR', 'DATOS', 'LIBERAR', 'CANCELAR'], { cancellable: true });
        if (action === 0) {
          const result = Storage.withdraw(this.player, box, index);
          if (!result.ok) await this.say('¡Tu equipo está completo!');
          else {
            this.commit(result.value);
            await this.say(`Has sacado a ${name}.`);
          }
        } else if (action === 1) await this.summary(mon);
        else if (action === 2) await this.releaseFlow(box, index, mon);
      }
    }
  }

  private async depositMenu(): Promise<void> {
    for (;;) {
      const index = await this.chooseParty('¿Qué POKéMON quieres dejar?');
      if (index < 0) return;
      const mon = this.player.data.party[index];
      if (!mon) return;
      const name = await this.nameOf(mon);
      await this.prompt(`¿Qué hacer con ${name}?`);
      const action = await this.deps.presenter.choose('', ['DEJAR', 'DATOS', 'CANCELAR'], { cancellable: true });
      if (action === 1) {
        await this.summary(mon);
        continue;
      }
      if (action !== 0) continue;
      const box = await this.chooseBox(`¿En qué caja dejas a ${name}?`, false);
      if (box < 0) continue;
      const result = Storage.deposit(this.player, index, box);
      if (!result.ok) {
        await this.say(result.error.code === 'storage.last_pokemon' ? '¡Es tu último POKéMON!' : '¡La caja está llena!');
        continue;
      }
      this.commit(result.value);
      await this.say(`Has dejado a ${name} en ${Storage.boxName(this.player, box)}.`);
    }
  }

  private async moveMenu(): Promise<void> {
    for (;;) {
      const from = await this.chooseBox('¿De qué caja?', true);
      if (from < 0) return;
      const index = await this.chooseBoxMon(from);
      if (index < 0) continue;
      const mon = Storage.boxContents(this.player, from)[index];
      if (!mon) continue;
      const name = await this.nameOf(mon);
      const to = await this.chooseBox(`¿A qué caja mueves a ${name}?`, false);
      if (to < 0) continue;
      const result = Storage.moveBetweenBoxes(this.player, from, index, to);
      if (!result.ok) await this.say('¡La caja está llena!');
      else {
        this.commit(result.value.with({ currentBox: to }));
        await this.say(`${name} está ahora en ${Storage.boxName(this.player, to)}.`);
      }
    }
  }

  /**
   * Opciones de una caja (las del título de la caja en el original): cambiar el fondo
   * (por grupos; FRIENDS si Walda ya tiene el suyo) y el nombre.
   */
  private async boxesMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox('¿Qué caja?', false);
      if (box < 0) return;
      const rules = this.deps.wallpapers;
      const current = this.player.data.boxWallpapers?.[box] ?? (rules ? defaultWallpaper(rules, box) : 0);
      await this.prompt(`${Storage.boxName(this.player, box)}${rules ? ` (fondo: ${wallpaperName(rules, current)})` : ''}`);
      const action = await this.deps.presenter.choose('', rules ? ['FONDO', 'NOMBRE', 'CANCELAR'] : ['NOMBRE', 'CANCELAR'], { cancellable: true });
      if (rules && action === 0) {
        const friends = this.player.data.walda?.unlocked === true;
        const sets = [...rules.sets.map((s) => s.name), ...(friends ? [rules.friendsName] : [])];
        await this.prompt('¿Qué fondo?');
        const set = await this.deps.presenter.choose('', sets, { cancellable: true });
        if (set < 0) continue;
        let id: number;
        if (set >= rules.sets.length) id = friendsWallpaperId(rules);
        else {
          const chosen = rules.sets[set];
          if (!chosen) continue;
          const pick = await this.deps.presenter.choose('', chosen.wallpapers, { cancellable: true });
          if (pick < 0) continue;
          id = rules.sets.slice(0, set).reduce((n, s) => n + s.wallpapers.length, 0) + pick;
        }
        const list = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => this.player.data.boxWallpapers?.[i] ?? defaultWallpaper(rules, i));
        list[box] = id;
        this.commit(this.player.with({ boxWallpapers: list }));
        await this.say(`${Storage.boxName(this.player, box)}: fondo ${wallpaperName(rules, id)}.`);
      } else if (action === (rules ? 1 : 0)) {
        const name = await this.deps.presenter.askText(`Nombre de ${Storage.boxName(this.player, box)}`, { initial: Storage.boxName(this.player, box), maxLength: 8 });
        if (!name) continue;
        const names = Array.from({ length: Storage.TOTAL_BOXES }, (_, i) => Storage.boxName(this.player, i));
        names[box] = name;
        this.commit(this.player.with({ boxNames: names }));
      }
    }
  }

  /** Quitar o dar objetos a los Pokémon de las cajas. */
  private async itemsMenu(): Promise<void> {
    for (;;) {
      const box = await this.chooseBox('¿De qué caja?', true);
      if (box < 0) return;
      for (;;) {
        const index = await this.chooseBoxMon(box);
        if (index < 0) break;
        const mon = Storage.boxContents(this.player, box)[index];
        if (!mon) break;
        const name = await this.nameOf(mon);
        if (mon.heldItemId) {
          const held = await this.item(mon.heldItemId);
          if (!held || !(await this.ask(`${name} lleva ${held.name}. ¿Lo guardas en la MOCHILA?`))) continue;
          const result = Storage.takeHeldItem(this.player, box, index, held);
          if (!result.ok) await this.say('No hay sitio en la MOCHILA.');
          else {
            this.commit(result.value);
            await this.say(`Has guardado ${held.name} en la MOCHILA.`);
          }
        } else {
          const given = await this.chooseBagItem(`¿Qué objeto le das a ${name}?`);
          if (!given) continue;
          const removed = this.player.inventory.remove(given.pocket, given.id, 1);
          if (!removed.ok) continue;
          const boxes = this.player.data.boxes.map((b, i) => (i === box ? b.map((m, j) => (j === index ? { ...m, heldItemId: given.id as string } : m)) : b));
          this.commit(this.player.withInventory(removed.value).with({ boxes }));
          await this.say(`${name} lleva ahora ${given.name}.`);
        }
      }
    }
  }

  private async releaseFlow(box: number, index: number, mon: PokemonData): Promise<void> {
    const name = await this.nameOf(mon);
    if (!(await this.ask(`¿Seguro que quieres liberar a ${name}?`))) return;
    const result = Storage.release(this.player, box, index);
    if (!result.ok) return;
    this.commit(result.value);
    await this.say(`Has liberado a ${name}.`);
    await this.say(`¡Adiós, ${name}!`);
  }

  private async summary(mon: PokemonData): Promise<void> {
    const species = await this.deps.repository.getSpecies(mon.speciesId).catch(() => null);
    const moves = await Promise.all(mon.moves.map((m) => this.deps.repository.getMove(m.moveId as MoveId).then((mv) => mv.name).catch(() => String(m.moveId))));
    const held = mon.heldItemId ? (await this.item(mon.heldItemId))?.name ?? mon.heldItemId : 'ninguno';
    const s = mon.stats;
    await this.deps.presenter.showMessage(
      [
        `${await this.nameOf(mon)} (${species?.name ?? mon.speciesId}) Nv.${mon.level}\nNaturaleza: ${mon.nature}. Objeto: ${held}.`,
        `PS ${mon.currentHp}/${s.hp}  ATQ ${s.attack}  DEF ${s.defense}\nAT.ESP ${s.spAttack}  DEF.ESP ${s.spDefense}  VEL ${s.speed}`,
        `Movimientos: ${moves.join(', ')}.`,
      ],
      { ask: 'none' },
    );
  }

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

  private async chooseBoxMon(box: number): Promise<number> {
    const contents = Storage.boxContents(this.player, box);
    if (contents.length === 0) return -1;
    const rows = await Promise.all(contents.map((m) => this.monRow(m)));
    return this.deps.presenter.chooseFromList({ title: Storage.boxName(this.player, box), rows, cancellable: true });
  }

  private async chooseParty(text: string): Promise<number> {
    await this.prompt(text);
    const rows = await Promise.all(this.player.data.party.map((m) => this.monRow(m)));
    return this.deps.presenter.chooseFromList({ title: 'EQUIPO', rows, cancellable: true });
  }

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
      await this.say('No tienes objetos que dar.');
      return null;
    }
    const index = await this.deps.presenter.chooseFromList({
      rows: items.map((i) => ({ label: i.name, value: `×${inventory.quantityOf(i.id)}`, description: i.description })),
      cancellable: true,
    });
    return items[index] ?? null;
  }

  private async monRow(mon: PokemonData): Promise<ListRow> {
    const name = await this.nameOf(mon);
    const held = mon.heldItemId ? ' ◆' : '';
    return { label: `${name}${held}`, value: `Nv${mon.level}`, description: `PS ${mon.currentHp}/${mon.stats.hp}` };
  }

  private async nameOf(mon: PokemonData): Promise<string> {
    if (mon.nickname) return mon.nickname;
    const species = await this.deps.repository.getSpecies(mon.speciesId).catch(() => null);
    return species?.name.toUpperCase() ?? String(mon.speciesId).toUpperCase();
  }
}

// ---------------------------------------------------------------------------

/** PC del jugador (PlayerPC / BedroomPC): almacén de objetos, buzón y decoración. */
export class PlayerPcFlow extends PcFlow {
  async run(bedroom: boolean): Promise<void> {
    const options = ['ALMACÉN OBJETOS', 'BUZÓN', ...(bedroom ? ['DECORACIÓN'] : []), 'APAGAR'];
    for (;;) {
      await this.prompt('¿Qué quieres hacer?');
      const choice = await this.deps.presenter.choose('', options, { cancellable: true });
      const option = options[choice];
      if (option === 'ALMACÉN OBJETOS') await this.itemStorage();
      // Las cartas se escriben con el sistema de frases (Easy Chat); sin él, el buzón siempre está vacío.
      else if (option === 'BUZÓN') await this.say('No hay CARTAS.');
      // Las decoraciones llegan con las bases secretas (FASE 17).
      else if (option === 'DECORACIÓN') await this.say('No tienes decoraciones.');
      else return;
    }
  }

  private async itemStorage(): Promise<void> {
    const options = ['SACAR OBJETO', 'DEJAR OBJETO', 'TIRAR OBJETO', 'CANCELAR'];
    for (;;) {
      await this.prompt('¿Qué quieres hacer?');
      const choice = await this.deps.presenter.choose('', options, { cancellable: true });
      if (choice === 0) await this.fromPc('withdraw');
      else if (choice === 1) await this.deposit();
      else if (choice === 2) await this.fromPc('toss');
      else return;
    }
  }

  private async fromPc(mode: 'withdraw' | 'toss'): Promise<void> {
    for (;;) {
      const stacks = Storage.pcItems(this.player);
      if (stacks.length === 0) {
        await this.say('No hay objetos guardados.');
        return;
      }
      const items = (await Promise.all(stacks.map(async (s) => ({ stack: s, item: await this.item(s.itemId) })))).filter((e): e is { stack: typeof e.stack; item: Item } => e.item !== null);
      const index = await this.deps.presenter.chooseFromList({
        rows: items.map(({ item, stack }) => ({ label: item.name, value: `×${stack.quantity}`, description: item.description })),
        cancellable: true,
      });
      const entry = items[index];
      if (!entry) return;
      await this.prompt(mode === 'withdraw' ? `¿Cuántos ${entry.item.name} sacas?` : `¿Cuántos ${entry.item.name} tiras?`);
      const quantity = await this.deps.presenter.chooseQuantity({ max: entry.stack.quantity });
      if (quantity <= 0) continue;
      if (mode === 'withdraw') {
        const result = Storage.withdrawItem(this.player, entry.item, quantity);
        if (!result.ok) await this.say('No hay sitio en la MOCHILA.');
        else {
          this.commit(result.value);
          await this.say(`Has sacado ${quantity} ${entry.item.name}.`);
        }
      } else {
        if (!(await this.ask(`¿Tirar ${quantity} ${entry.item.name}?`))) continue;
        const result = Storage.tossPcItem(this.player, entry.item, quantity);
        if (result.ok) {
          this.commit(result.value);
          await this.say(`Has tirado ${quantity} ${entry.item.name}.`);
        }
      }
    }
  }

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
        await this.say('No tienes objetos que guardar.');
        return;
      }
      await this.prompt('¿Qué objeto quieres dejar?');
      const index = await this.deps.presenter.chooseFromList({
        rows: items.map((i) => ({ label: i.name, value: `×${inventory.quantityOf(i.id)}`, description: i.description })),
        cancellable: true,
      });
      const item = items[index];
      if (!item) return;
      await this.prompt(`¿Cuántos ${item.name} dejas?`);
      const quantity = await this.deps.presenter.chooseQuantity({ max: inventory.quantityOf(item.id) });
      if (quantity <= 0) continue;
      const result = Storage.depositItem(this.player, item, quantity);
      if (!result.ok) await this.say('No queda sitio en el PC.');
      else {
        this.commit(result.value);
        await this.say(`Has dejado ${quantity} ${item.name} en el PC.`);
      }
    }
  }
}
