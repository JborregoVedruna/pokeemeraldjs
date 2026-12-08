import { text } from '../../shared/Texts';
import { advanceTree, berryItemName, BerryStage, plantTree, waterTree, wateredStages, type BerryData, type BerryInfo, type BerryTreeState } from '../../domain/berries/BerryTree';
import { ItemId } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { BerryTreeAction, ScriptEngine, ScriptRun } from '../../domain/scripting/ScriptEngine';
import type { GameSession } from '../session/GameSession';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';

const MS_PER_MINUTE = 60_000;

/**
 * Árboles de bayas: crecimiento con el reloj real (BerryTreeTimeUpdate) y los
 * specials de BerryTreeScript (plantar, regar, recoger). El estado vive en el
 * jugador (berryTrees), así que se guarda con la partida.
 */
export class BerryService {
  private data: Promise<BerryData | null> | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IScriptPresenterPort,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
    private readonly clock: IClockPort | null,
  ) {}

  private load(): Promise<BerryData | null> {
    this.data ??= this.repository.getBerries().catch(() => null);
    return this.data;
  }

  private async berry(item: string): Promise<BerryInfo | null> {
    return (await this.load())?.berries.find((b) => b.item === item) ?? null;
  }

  /**
   * Hace crecer todos los árboles según el tiempo real pasado y deja crecer
   * los del mapa actual (el jugador ya los ha visto: SetBerryTreesSeen).
   */
  async update(): Promise<void> {
    const player = this.session.player;
    if (!player || !this.clock) return;
    const now = this.clock.now();
    const last = player.data.berryClockMs ?? now;
    const minutes = Math.floor((now - last) / MS_PER_MINUTE);
    const seen = new Set(
      (this.session.currentMap?.data.events ?? []).flatMap((e) => ('berryTreeId' in e && e.berryTreeId !== undefined ? [String(e.berryTreeId)] : [])),
    );
    const trees: Record<string, BerryTreeState> = {};
    for (const [id, tree] of Object.entries(player.data.berryTrees ?? {})) {
      const berry = await this.berry(tree.item);
      const grown = berry && minutes > 0 ? advanceTree(berry, tree, minutes, this.random) : tree;
      if (grown) trees[id] = seen.has(id) && grown.stopGrowth ? { ...grown, stopGrowth: false } : grown;
    }
    this.session.player = player.with({ berryTrees: trees, berryClockMs: minutes > 0 ? last + minutes * MS_PER_MINUTE : last });
  }

  /** Resuelve un special de BerryTreeScript y devuelve el script con sus resultados. */
  async handle(action: BerryTreeAction, run: ScriptRun, engine: ScriptEngine): Promise<ScriptRun> {
    const target = run.triggeredBy;
    const treeId = target === null ? undefined : this.session.objects.get(target)?.event.berryTreeId;
    if (treeId === undefined || target === null) return run;
    const key = String(treeId);
    let player = this.session.requirePlayer();
    const tree = player.data.berryTrees?.[key];
    const berry = tree ? await this.berry(tree.item) : null;
    const item = berry ? await this.repository.getItem(ItemId(berry.item)).catch(() => null) : null;
    const name = item?.name ?? berry?.name ?? '';
    const setTree = async (next: BerryTreeState | null): Promise<void> => {
      const trees = { ...(player.data.berryTrees ?? {}) };
      if (next) trees[key] = next;
      else delete trees[key];
      player = player.with({ berryTrees: trees });
      this.session.player = player;
      await this.presenter.updateBerryTree(target, next && next.stage > 0 ? { item: next.item, stage: next.stage } : null);
    };

    switch (action) {
      case 'data': {
        if (tree?.stopGrowth) await setTree({ ...tree, stopGrowth: false });
        const count = tree?.berryYield ?? 0;
        return engine.patch(run, {
          temps: { VAR_0x8004: tree?.stage ?? BerryStage.NoBerry, VAR_0x8005: tree ? wateredStages(tree) : 0, VAR_0x8006: count },
          strVars: { 0: berryItemName(name, count) },
        });
      }
      case 'name':
        return engine.patch(run, { strVars: { 0: name } });
      case 'count': {
        // Mientras crece, los textos hablan de una sola planta.
        const count = tree?.stage === BerryStage.Berries ? tree.berryYield : 1;
        return engine.patch(run, { temps: { VAR_RESULT: 0 }, strVars: { 0: berryItemName(name, count) } });
      }
      case 'choose': {
        const chosen = await this.chooseBerry();
        return engine.patch(run, { temps: { VAR_ITEM_ID: chosen ? 1 : 0 }, selectedItem: chosen });
      }
      case 'plant': {
        const chosen = run.selectedItem ? await this.berry(run.selectedItem.replace(/^ITEM_/, '').toLowerCase()) : null;
        if (!chosen) return run;
        await setTree(plantTree(chosen, BerryStage.Planted, true, this.random));
        const planted = await this.repository.getItem(ItemId(chosen.item)).catch(() => null);
        return engine.patch(run, { temps: { VAR_0x8004: BerryStage.Planted, VAR_0x8005: 0, VAR_0x8006: 0 }, strVars: { 0: planted?.name ?? chosen.name } });
      }
      case 'pick': {
        if (!tree || !item || tree.stage !== BerryStage.Berries) return engine.patch(run, { temps: { VAR_0x8004: 0 } });
        const added = player.inventory.add(item.pocket, item.id, tree.berryYield);
        if (!added.ok) return engine.patch(run, { temps: { VAR_0x8004: 0 } });
        this.commitPlayer(player.withInventory(added.value), item.id);
        player = this.session.requirePlayer();
        return engine.patch(run, { temps: { VAR_0x8004: 1 } });
      }
      case 'remove':
        await setTree(null);
        return run;
      case 'water': {
        const watered = tree ? waterTree(tree) : null;
        if (watered) await setTree(watered);
        return run;
      }
      case 'water_anim':
        await this.presenter.delay(600);
        return run;
    }
  }

  /** Bag_ChooseBerry: elegir una baya de la mochila (ITEM_* o null si se cancela). */
  private async chooseBerry(): Promise<string | null> {
    const player = this.session.requirePlayer();
    const stacks = player.inventory.pocket('berries');
    const items = await Promise.all(stacks.map((s) => this.repository.getItem(s.itemId).catch(() => null)));
    const rows = stacks.map((s, i) => ({ label: items[i]?.name ?? String(s.itemId), value: `×${s.quantity}`, description: items[i]?.description ?? '' }));
    const index = await this.presenter.chooseFromList({ title: text('bag.pocket_berries'), rows, cancellable: true });
    const stack = stacks[index];
    return stack ? `ITEM_${String(stack.itemId).toUpperCase()}` : null;
  }

  private commitPlayer(player: PlayerState, itemId: ItemId): void {
    this.session.player = player;
    this.events.publish({ type: 'inventory.changed', itemId, quantity: player.inventory.quantityOf(itemId), inventory: player.inventory.toJSON() });
  }
}
