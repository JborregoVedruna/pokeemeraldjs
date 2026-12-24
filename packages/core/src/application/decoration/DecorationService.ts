import { textPages } from '../../shared/Texts';
import type { DecorationData } from '../../domain/decoration/Decoration';
import { canPlaceDecoration, decorationIndexAt, decorationUses, ownedInCategory, type PlacementMap } from '../../domain/decoration/Decorating';
import type { PlacedDecoration } from '../../domain/secretbase/SecretBase';
import type { SecretBasesConfig, GenderedText } from '../../domain/config/GameConfig';
import { TilePosition } from '../../domain/world/TilePosition';
import type { GameSession } from '../session/GameSession';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { DecorationController } from '../ports/driven/IScriptPresenterPort';

/** Lo que el PC de adornos necesita del servicio de bases (volver a pintar los adornos al cambiarlos). */
export interface DecorationHost {
  /** El gráfico del jugador decorando, según su sexo. */
  readonly playerGraphics: GenderedText;
  redrawDecorations(): Promise<void>;
}

const CATEGORIES = ['desk', 'chair', 'plant', 'ornament', 'mat', 'poster', 'doll', 'cushion'] as const;

/**
 * El PC de adornos (decoration.c) de la base secreta o de la habitación: las listas, colocar (eligiendo sitio en el
 * mapa con CanPlaceDecoration), guardar (el cursor de caja) y tirar. En la habitación solo muñecos y cojines.
 */
export class DecorationService {
  constructor(
    private readonly session: GameSession,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly data: DecorationData,
    private readonly cfg: SecretBasesConfig,
    private readonly host: DecorationHost,
  ) {}

  /** Lo que necesita la pantalla del PC de adornos: listas, sitio que ocupan y qué hacer con cada uno. */
  controller(isPlayerRoom: boolean): DecorationController {
    return {
      isPlayerRoom,
      menuDescriptions: () => ['gText_PutOutSelectedDecorItem', 'gText_StoreChosenDecorInPC', 'gText_ThrowAwayUnwantedDecors', 'gText_GoBackPrevMenu'].map((k) => textPages(k).join('\n')),
      categories: () =>
        CATEGORIES.map((id) => ({
          id,
          name: this.data.categoryNames?.[id] ?? id.toUpperCase(),
          owned: ownedInCategory(this.owned(), this.data, id).length,
          capacity: this.data.capacity[id] ?? 0,
          disabled: isPlayerRoom && id !== 'doll' && id !== 'cushion',
        })),
      items: (category) => {
        const ids = ownedInCategory(this.owned(), this.data, category);
        const uses = decorationUses(ids, this.base(), this.room());
        return ids.map((id, i) => {
          const d = this.data.decorations.find((x) => x.id === id);
          return { id, name: d?.name ?? id, description: d?.description ?? '', use: uses[i] ?? null };
        });
      },
      checkAny: () => (this.owned().length === 0 ? textPages('gText_NoDecorations').join('\n') : null),
      checkPlace: (category, index) => this.checkPlace(isPlayerRoom, category, index),
      place: (category, index) => this.place(isPlayerRoom, category, index),
      checkToss: (category, index) => {
        const ids = ownedInCategory(this.owned(), this.data, category);
        const uses = decorationUses(ids, this.base(), this.room());
        const d = this.data.decorations.find((x) => x.id === ids[index]);
        if (uses[index]) return { ok: false, message: textPages('gText_CantThrowAwayInUse').join('\n') };
        return { ok: true, message: textPages('gText_DecorationWillBeDiscarded', { STR_VAR_1: d?.name ?? '' }).join('\n') };
      },
      toss: (category, index) => {
        const ids = ownedInCategory(this.owned(), this.data, category);
        const id = ids[index];
        const d = this.data.decorations.find((x) => x.id === id);
        // Se quita uno de ese tipo que no esté puesto (el de la lista: los marcados en uso no se pueden tirar).
        const owned = [...this.owned()];
        let seen = 0;
        const target = ids.slice(0, index + 1).filter((x) => x === id).length;
        const at = owned.findIndex((x) => x === id && ++seen === target);
        if (at >= 0) owned.splice(at, 1);
        this.session.player = this.session.requirePlayer().with({ decorations: owned });
        return textPages('gText_DecorationThrownAway', { STR_VAR_1: d?.name ?? '' }).join('\n');
      },
      checkPutAway: () => (this.placed(isPlayerRoom).length === 0 ? textPages('gText_NoDecorationsInUse').join('\n') : null),
      putAway: () => this.putAway(isPlayerRoom),
    };
  }

  /** Los adornos que tiene. */
  private owned(): readonly string[] {
    return this.session.requirePlayer().data.decorations ?? [];
  }

  /** Los colocados en la base secreta. */
  private base(): readonly PlacedDecoration[] {
    return this.session.requirePlayer().data.secretBase?.decorations ?? [];
  }

  /** Los colocados en su habitación. */
  private room(): readonly PlacedDecoration[] {
    return this.session.requirePlayer().data.roomDecorations ?? [];
  }

  /** Los colocados donde está decorando. */
  private placed(isPlayerRoom: boolean): readonly PlacedDecoration[] {
    return isPlayerRoom ? this.room() : this.base();
  }

  /** Guarda los colocados donde está decorando. */
  private setPlaced(isPlayerRoom: boolean, placed: readonly PlacedDecoration[]): void {
    const player = this.session.requirePlayer();
    if (isPlayerRoom) this.session.player = player.with({ roomDecorations: placed });
    else if (player.data.secretBase) this.session.player = player.with({ secretBase: { ...player.data.secretBase, decorations: placed } });
  }

  /** DecorationItemsMenuAction_AttemptPlace: en la habitación solo muñecos y cojines, que no esté puesto y que quepa. */
  private checkPlace(isPlayerRoom: boolean, category: string, index: number): string | null {
    if (isPlayerRoom && category !== 'doll' && category !== 'cushion') return textPages('gText_CantPlaceInRoom').join('\n');
    const ids = ownedInCategory(this.owned(), this.data, category);
    if (decorationUses(ids, this.base(), this.room())[index]) return textPages('gText_InUseAlready').join('\n');
    const size = isPlayerRoom ? this.cfg.maxRoomDecorations : this.cfg.maxDecorations;
    if (this.placed(isPlayerRoom).length >= size) {
      return textPages(isPlayerRoom ? 'gText_NoMoreDecorations2' : 'gText_NoMoreDecorations', { STR_VAR_1: String(size) }).join('\n');
    }
    return null;
  }

  /** El gráfico del jugador mientras decora. */
  private playerGraphics(): string {
    return this.host.playerGraphics[this.session.requirePlayer().data.gender];
  }

  /** Lo que CanPlaceDecoration mira del mapa (con los adornos ya puestos). */
  private placementMap(): PlacementMap {
    const map = this.session.effectiveMap();
    const player = this.session.requirePlayer();
    return {
      behaviorAt: (x, y) => {
        const pos = TilePosition.of(x, y);
        return map.contains(pos) ? map.tileAt(pos).behavior : undefined;
      },
      layerOf: (metatile) => map.data.metatiles?.[String(metatile)]?.layer ?? 0,
      objectAt: (x, y, includingPlayer) =>
        (includingPlayer && player.position.x === x && player.position.y === y)
        || map.data.events.some((e) => (e.kind === 'npc' || e.kind === 'trainer' || e.kind === 'item_ball') && !e.invisible && e.at.x === x && e.at.y === y),
    };
  }

  /** Objetos libres para muñecos y cojines (FLAG_DECORATION_* todavía sin usar). */
  private freeSpriteSlots(isPlayerRoom: boolean): number {
    const used = this.placed(isPlayerRoom).filter((p) => this.data.decorations.find((d) => d.id === p.id)?.permission === 'sprite').length;
    const map = this.session.requireMap();
    const slots = map.data.events.filter((e) => (e.kind === 'npc' || e.kind === 'trainer') && 'hideFlag' in e && !!e.hideFlag && this.cfg.decorationFlags.includes(e.hideFlag)).length;
    return slots - used;
  }

  /** Dice un texto, con sus variables, y espera a que se lea. */
  private async say(key: string, vars: Record<string, string> = {}): Promise<void> {
    await this.presenter.showMessage(textPages(key, vars), { ask: 'none' });
    await this.presenter.closeMessage();
  }

  /** Hace una pregunta de SÍ o NO. */
  private async ask(key: string): Promise<boolean> {
    const yes = await this.presenter.showMessage(textPages(key), { ask: 'yesno' });
    await this.presenter.closeMessage();
    return yes;
  }

  /** Task_PlaceDecoration / Task_SelectLocation: elegir sitio, comprobarlo y confirmarlo. */
  private async place(isPlayerRoom: boolean, category: string, index: number): Promise<void> {
    const id = ownedInCategory(this.owned(), this.data, category)[index];
    const d = this.data.decorations.find((x) => x.id === id);
    if (!d) return;
    const player = this.session.requirePlayer();
    const initial = { x: player.position.x, y: player.position.y };
    // SetUpDecorationShape: el de 1x3 empieza una casilla más abajo.
    let at = { x: initial.x, y: initial.y + ((d.width ?? 1) === 1 && (d.height ?? 1) === 3 ? 1 : 0) };
    const request = {
      mode: 'place' as const,
      decoration: { ...(d.metatiles ? { metatiles: d.metatiles } : {}), ...(d.graphicsId ? { graphicsId: d.graphicsId } : {}), width: d.width ?? 1, height: d.height ?? 1 },
      playerGraphics: this.playerGraphics(),
    };
    try {
      for (;;) {
        const spot = await this.presenter.pickDecorationSpot({ ...request, start: at });
        if (!spot) {
          if (await this.ask('gText_CancelDecorating')) return;
          continue;
        }
        at = spot;
        if (!canPlaceDecoration(d, spot.x, spot.y, this.placementMap(), initial, this.freeSpriteSlots(isPlayerRoom))) {
          this.audio.playSound('se_failure');
          await this.say('gText_CantBePlacedHere');
          continue;
        }
        if (!(await this.ask('gText_PlaceItHere'))) continue;
        this.setPlaced(isPlayerRoom, [...this.placed(isPlayerRoom), { id: d.id, x: spot.x, y: spot.y }]);
        await this.host.redrawDecorations();
        return;
      }
    } finally {
      await this.presenter.endDecorationSpot();
    }
  }

  /**
   * GUARDAR (Task_ContinuePuttingAwayDecorations): el cursor de caja; sobre un adorno, "¿Devolverlo al PC?" (un mueble
   * se lleva también los muñecos y cojines que tenga encima); sobre el PC o con B, "¿Dejar de guardar?".
   */
  private async putAway(isPlayerRoom: boolean): Promise<void> {
    const player = this.session.requirePlayer();
    let at = { x: player.position.x, y: player.position.y };
    try {
      for (;;) {
        const spot = await this.presenter.pickDecorationSpot({ mode: 'put_away', start: at, playerGraphics: this.playerGraphics() });
        if (!spot) {
          if (await this.ask('gText_StopPuttingAwayDecorations')) return;
          continue;
        }
        at = spot;
        const placed = this.placed(isPlayerRoom);
        const index = decorationIndexAt(placed, this.data, spot.x, spot.y);
        if (index < 0) {
          const pos = TilePosition.of(spot.x, spot.y);
          const map = this.session.effectiveMap();
          const behavior = map.contains(pos) ? map.tileAt(pos).behavior : undefined;
          if (behavior === 'secret_base_pc' || behavior === 'pc') {
            if (await this.ask('gText_StopPuttingAwayDecorations')) return;
          } else await this.say('gText_NoDecorationHere');
          continue;
        }
        if (!(await this.ask('gText_ReturnDecorationToPC'))) continue;
        const removed = placed[index];
        const d = this.data.decorations.find((x) => x.id === removed?.id);
        // MarkSpriteDecorsInBoundsForRemoval: los muñecos y cojines que estaban encima del mueble.
        const inBounds = (p: PlacedDecoration): boolean => {
          if (!removed || !d || d.permission === 'sprite') return false;
          const pd = this.data.decorations.find((x) => x.id === p.id);
          return pd?.permission === 'sprite' && p.x >= removed.x && p.x < removed.x + (d.width ?? 1) && p.y <= removed.y && p.y > removed.y - (d.height ?? 1);
        };
        this.setPlaced(isPlayerRoom, placed.filter((p, i) => i !== index && !inBounds(p)));
        await this.host.redrawDecorations();
        await this.say('gText_DecorationReturnedToPC');
      }
    } finally {
      await this.presenter.endDecorationSpot();
    }
  }
}
