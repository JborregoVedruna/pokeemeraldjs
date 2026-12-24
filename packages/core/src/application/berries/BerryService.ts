import { text } from '../../shared/Texts';
import { berryRules, CLASSIC_BERRY_RULES, type BerryRules } from '../../domain/berries/BerryRules';
import { addBonus, advanceTree, berryFor, berryItemName, BerryStage, canWater, pestBonus, plantTree, tryMutation, waterTree, wateredStages, weedBonus, type BerryData, type BerryInfo, type BerryTreeState } from '../../domain/berries/BerryTree';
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

/** Los abonos (ITEM_GROWTH_MULCH…ITEM_AMAZE_MULCH). */
const isMulch = (id: string): boolean => id.endsWith('_mulch');
/** La tierra sin nada plantado. */
const EMPTY_SOIL: BerryTreeState = { item: '', stage: BerryStage.NoBerry, minutesUntilNextStage: 0, berryYield: 0, watered: 0, regrowthCount: 0, stopGrowth: false };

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

  /** Los datos de las bayas, leídos una sola vez; `null` si el juego no los tiene. */
  private load(): Promise<BerryData | null> {
    this.data ??= this.repository.getBerries().catch(() => null);
    return this.data;
  }

  /** Cómo crecen las bayas en este juego. */
  private async rules(): Promise<BerryRules> {
    const config = await (this.repository.getGameConfig?.() ?? Promise.resolve(null)).catch(() => null);
    return config ? berryRules(config) : CLASSIC_BERRY_RULES;
  }

  /** La ficha de una baya por su objeto, o `null`. */
  private async berry(item: string): Promise<BerryInfo | null> {
    const found = (await this.load())?.berries.find((b) => b.item === item);
    return found ? berryFor(found, await this.rules()) : null;
  }

  /** Las bayas plantadas en las casillas de al lado de un árbol (TryForMutation). */
  private neighbours(target: number): string[] {
    const own = this.session.objects.get(target);
    if (!own) return [];
    return [...this.session.objects.values()].flatMap((o) => {
      const id = o.event.berryTreeId;
      const tree = id === undefined ? undefined : this.session.requirePlayer().data.berryTrees?.[String(id)];
      return tree && tree.stage !== BerryStage.NoBerry && Math.abs(o.x - own.x) + Math.abs(o.y - own.y) === 1 ? [tree.item] : [];
    });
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
    const rules = await this.rules();
    const trees: Record<string, BerryTreeState> = {};
    for (const [id, tree] of Object.entries(player.data.berryTrees ?? {})) {
      const berry = await this.berry(tree.item);
      const grown = berry && minutes > 0 ? advanceTree(berry, tree, minutes, this.random, rules) : tree;
      if (grown) trees[id] = seen.has(id) && grown.stopGrowth ? { ...grown, stopGrowth: false } : grown;
    }
    this.session.player = player.with({ berryTrees: trees, berryClockMs: minutes > 0 ? last + minutes * MS_PER_MINUTE : last });
  }

  /** Resuelve un special de BerryTreeScript y devuelve el script con sus resultados. */
  async handle(action: BerryTreeAction, run: ScriptRun, engine: ScriptEngine, resultVar = 'VAR_RESULT'): Promise<ScriptRun> {
    const rules = await this.rules();
    // PlayerHasMulch: no depende del árbol.
    if (action === 'has_mulch') return engine.patch(run, { temps: { [resultVar]: rules.mulch && this.mulches().length > 0 ? 1 : 0 } });
    const target = run.triggeredBy;
    const treeId = target === null ? undefined : this.session.objects.get(target)?.event.berryTreeId;
    if (treeId === undefined || target === null) return run;
    const key = String(treeId);
    let player = this.session.requirePlayer();
    const tree = player.data.berryTrees?.[key];
    const berry = tree ? await this.berry(tree.item) : null;
    const item = berry ? await this.repository.getItem(ItemId(berry.item)).catch(() => null) : null;
    const name = item?.name ?? berry?.name ?? '';
    const answer = (value: number): ScriptRun => engine.patch(run, { temps: { [resultVar]: value } });
    const nameOf = async (id: string): Promise<string> => (await this.repository.getItem(ItemId(id)).catch(() => null))?.name ?? id;
    // Los árboles que ya estaban no mutan (GetTreeMutationValue).
    const mutation = rules.mutations && tree?.mutation && !tree.stopGrowth ? tree.mutation : null;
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
        return engine.patch(run, { temps: { VAR_RESULT: mutation ? 1 : 0 }, strVars: { 0: berryItemName(name, count), ...(mutation ? { 2: await nameOf(mutation) } : {}) } });
      }
      case 'choose': {
        const chosen = await this.chooseItem('berries', () => true);
        return engine.patch(run, { temps: { VAR_ITEM_ID: chosen ? 1 : 0 }, selectedItem: chosen });
      }
      case 'choose_mulch': {
        const chosen = await this.chooseItem('items', isMulch);
        return engine.patch(run, { temps: { VAR_ITEM_ID: chosen ? 1 : 0 }, selectedItem: chosen });
      }
      case 'apply_mulch': {
        const mulch = run.selectedItem?.replace(/^ITEM_/, '').toLowerCase();
        if (!mulch) return run;
        await setTree({ ...(tree ?? EMPTY_SOIL), mulch });
        return engine.patch(run, { strVars: { 0: await nameOf(mulch) } });
      }
      case 'can_water':
        return answer(canWater(tree, rules) ? 1 : 0);
      case 'has_weed':
        return answer(rules.weeds && tree?.weeds ? 1 : 0);
      case 'pull_weed':
        if (tree && berry) await setTree(addBonus(berry, { ...tree, weeds: false }, weedBonus(berry)));
        return run;
      case 'has_pests': {
        // ObjectEventInteractionBerryHasPests: el Pokémon que atrae su color, del 14 al 16, y se va del árbol.
        const species = rules.pests && tree?.pests && berry?.color ? (await this.load())?.pests?.[berry.color] : undefined;
        if (!tree || !berry || !species) return answer(0);
        await setTree(addBonus(berry, { ...tree, pests: false }, pestBonus(berry)));
        return engine.patch(run, { temps: { [resultVar]: 1 }, scriptedWild: { species: `SPECIES_${species.toUpperCase()}`, level: 14 + this.random.nextInt(3), item: null } });
      }
      case 'plant': {
        const chosen = run.selectedItem ? await this.berry(run.selectedItem.replace(/^ITEM_/, '').toLowerCase()) : null;
        if (!chosen) return run;
        const planned = tryMutation(chosen.item, this.neighbours(target), (await this.load())?.mutations, tree?.mulch, this.random, rules);
        await setTree({ ...plantTree(chosen, BerryStage.Planted, true, this.random, rules, tree), ...(planned ? { mutation: planned } : {}) });
        const planted = await this.repository.getItem(ItemId(chosen.item)).catch(() => null);
        return engine.patch(run, { temps: { VAR_0x8004: BerryStage.Planted, VAR_0x8005: 0, VAR_0x8006: 0 }, strVars: { 0: planted?.name ?? chosen.name } });
      }
      case 'pick': {
        if (!tree || !item || tree.stage !== BerryStage.Berries) return engine.patch(run, { temps: { VAR_0x8004: 0 } });
        const added = player.inventory.add(item.pocket, item.id, tree.berryYield);
        const extra = mutation ? await this.repository.getItem(ItemId(mutation)).catch(() => null) : null;
        const both = added.ok && extra ? added.value.add(extra.pocket, extra.id, 1) : added;
        // Con una mutación, 2 si no caben las dos y 3 si sí.
        if (!both.ok) return engine.patch(run, { temps: { VAR_0x8004: extra ? 2 : 0 } });
        this.commitPlayer(player.withInventory(both.value), item.id);
        player = this.session.requirePlayer();
        return engine.patch(run, { temps: { VAR_0x8004: extra ? 3 : 1 } });
      }
      case 'remove':
        await setTree(null);
        return run;
      case 'water': {
        const watered = tree ? waterTree(tree, rules, berry ?? undefined) : null;
        if (watered) await setTree(watered);
        return run;
      }
      case 'water_anim':
        await this.presenter.delay(600);
        return run;
    }
  }

  /** Los abonos que lleva en la mochila. */
  private mulches(): readonly { readonly itemId: ItemId; readonly quantity: number }[] {
    return this.session.requirePlayer().inventory.pocket('items').filter((s) => isMulch(String(s.itemId)));
  }

  /** Bag_ChooseBerry y Bag_ChooseMulch: elegir algo de un bolsillo (ITEM_* o null si se cancela). */
  private async chooseItem(pocket: 'berries' | 'items', fits: (id: string) => boolean): Promise<string | null> {
    const player = this.session.requirePlayer();
    const stacks = player.inventory.pocket(pocket).filter((s) => fits(String(s.itemId)));
    const items = await Promise.all(stacks.map((s) => this.repository.getItem(s.itemId).catch(() => null)));
    const rows = stacks.map((s, i) => ({ label: items[i]?.name ?? String(s.itemId), value: `×${s.quantity}`, description: items[i]?.description ?? '' }));
    const index = await this.presenter.chooseFromList({ title: text(`bag.pocket_${pocket}`), rows, cancellable: true });
    const stack = stacks[index];
    return stack ? `ITEM_${String(stack.itemId).toUpperCase()}` : null;
  }

  /** Guarda al jugador y avisa de que ha cambiado su mochila. */
  private commitPlayer(player: PlayerState, itemId: ItemId): void {
    this.session.player = player;
    this.events.publish({ type: 'inventory.changed', itemId, quantity: player.inventory.quantityOf(itemId), inventory: player.inventory.toJSON() });
  }
}
