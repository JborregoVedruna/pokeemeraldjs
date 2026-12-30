import type { GameConfig } from '../../domain/config/GameConfig';
import { feature } from '../../domain/config/Features';
import type { MetatileChange, WorldMap } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Lo que necesita del intérprete de scripts. */
export interface FieldScenesHost {
  config(): Promise<GameConfig>;
  /** Cambia casillas del mapa a la vista. */
  setTiles(changes: readonly MetatileChange[]): Promise<void>;
  /** El nombre de una zona del mapa de la región. */
  sectionName(section: string): Promise<string>;
  warp(mapId: string, x: number, y: number): Promise<void>;
  /** La especie de un número (SPECIES_*), o `null`. */
  speciesOf(number: number): Promise<string | null>;
}

/** Lo que cambia tras una escena: variables del script (VAR_RESULT…) o nada. */
export type SceneResult = Readonly<Record<string, number>> | null;

/**
 * Escenas y mecanismos del mapa que solo usan algunos juegos: la vista previa de los sitios al entrar, los cubos de basura con
 * interruptores, el teletransportador, los barcos rápidos entre islas, el gran barco que zarpa y los pisos del ascensor.
 */
export class FieldScenes {
  constructor(
    private readonly session: GameSession,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly random: IRandomPort,
    private readonly host: FieldScenesHost,
  ) {}

  /** Espera ese número de fotogramas de la consola (60 por segundo). */
  private frames(n: number): Promise<void> {
    return this.presenter.delay((n * 1000) / 60);
  }

  /** `vars`: las variables especiales del script (VAR_0x8004…). */
  async handle(action: string, vars: (name: string) => number): Promise<SceneResult> {
    const config = await this.host.config();
    switch (action) {
      case 'trash_cans.set': {
        // SetVermilionTrashCans: el primer interruptor en uno cualquiera y el segundo en uno de al lado.
        const cans = config.field.trashCans;
        if (!cans) return null;
        const first = this.random.nextInt(cans.count);
        const column = first % cans.columns;
        const near = [
          ...(first >= cans.columns ? [first - cans.columns] : []), ...(first + cans.columns < cans.count ? [first + cans.columns] : []),
          ...(column > 0 ? [first - 1] : []), ...(column < cans.columns - 1 ? [first + 1] : []),
        ];
        return { VAR_0x8004: first + 1, VAR_0x8005: near[this.random.nextInt(near.length)]! + 1 };
      }
      case 'teleporter.housing':
      case 'teleporter.cable': {
        const teleporter = config.field.teleporter;
        // Se mueve mientras sigue el script (son tareas aparte en el original).
        if (teleporter) void (action === 'teleporter.housing' ? this.teleporterHousing(teleporter, vars('VAR_0x8004') === 0) : this.teleporterCable(teleporter));
        return null;
      }
      case 'elevator.current_floor': {
        // GetElevatorFloor: por qué piso se ha entrado (el destino que dejó puesto la puerta).
        const floors = config.elevator?.floorOfMap;
        const from = this.session.requirePlayer().data.dynamicWarp?.mapConstant ?? '';
        if (floors && config.elevator?.floorVar) this.session.player = this.session.requirePlayer().setVar(config.elevator.floorVar, floors[from] ?? config.elevator.defaultFloor ?? 0);
        return null;
      }
      case 'elevator.menu_position': {
        const from = this.session.requirePlayer().data.dynamicWarp?.mapConstant ?? '';
        const at = config.elevator?.menuPositionOfMap?.[from] ?? { scroll: 0, cursor: 0 };
        this.session.scrollMenuStart = at.scroll + at.cursor;
        return { VAR_RESULT: at.cursor };
      }
      case 'ferry.number':
        return { VAR_RESULT: this.ferryNumber(config, vars('VAR_0x8004'), vars('VAR_0x8006')) };
      case 'ferry.left_of_sailor': {
        const pier = config.ferry?.sailor;
        const { mapId, position } = this.session.requirePlayer().data.location;
        return { VAR_RESULT: pier && String(mapId) === pier.mapId && position.x < pier.x ? 1 : 0 };
      }
      case 'ferry.sail': {
        const ferry = config.ferry;
        if (!ferry) return null;
        const from = vars('VAR_0x8004');
        const to = ferry.ports[vars('VAR_0x8006')] ?? ferry.ports[0];
        if (!to) return null;
        await this.presenter.playFerry?.({ eastbound: ferry.eastbound[from]?.includes(vars('VAR_0x8006')) ?? true, sound: ferry.sound });
        this.audio.playSound(config.field.warpSounds?.stairs ?? '');
        await this.host.warp(to.mapId, to.x, to.y);
        return null;
      }
      case 'exhibit.open': {
        // OpenMuseumFossilPic: el cuadro de VAR_0x8004 (una especie), con la ventana en esa casilla.
        const species = await this.host.speciesOf(vars('VAR_0x8004'));
        if (species) await this.presenter.showExhibit?.({ id: species, left: vars('VAR_0x8005'), top: vars('VAR_0x8006') });
        return null;
      }
      case 'exhibit.close':
        await this.presenter.hideExhibit?.();
        return null;
      case 'cruise_ship.depart':
        if (config.departingShip) {
          this.audio.playSound(config.departingShip.horn);
          await this.frames(50);
          await this.presenter.playShipDeparture?.(config.departingShip.localId);
          this.audio.playSound(config.departingShip.horn);
          await this.frames(40);
        }
        return null;
      default:
        return null;
    }
  }

  /** GetSeagallopNumber: qué barco cubre ese trayecto. */
  private ferryNumber(config: GameConfig, from: number, to: number): number {
    const rules = config.ferry?.numbers ?? [];
    const hit = rules.find((r) => (r.either ? r.either.includes(from) || r.either.includes(to) : r.both.includes(from) && r.both.includes(to)));
    return hit?.number ?? config.ferry?.otherNumber ?? 0;
  }

  /** Task_DrawTeleporterHousing: la luz cambia de color y la puerta brilla, trece veces cada 16 fotogramas. */
  private async teleporterHousing(t: NonNullable<GameConfig['field']['teleporter']>, right: boolean): Promise<void> {
    const at = this.session.requirePlayer().position;
    const x = at.x + (right ? 6 : -1);
    const y = at.y - 5;
    const put = (light: number, door: number): Promise<void> => this.host.setTiles([{ x, y, metatile: light, impassable: true }, { x, y: y + 2, metatile: door, impassable: true }]);
    for (let i = 0; i < 13; i++) {
      await put(t.lights[i % 2]!, t.glow[i % 2]!);
      await this.frames(16);
    }
    await put(t.idleLight, t.door);
  }

  /** Task_DrawTeleporterCable: la bola de luz recorre el cable, de derecha a izquierda. */
  private async teleporterCable(t: NonNullable<GameConfig['field']['teleporter']>): Promise<void> {
    const at = this.session.requirePlayer().position;
    const y = at.y - 5;
    for (let i = 0; i < 4; i++) {
      const x = at.x + 4 - i;
      const put = (tiles: readonly [number, number]): Promise<void> => this.host.setTiles([{ x, y, metatile: tiles[0], impassable: true }, { x, y: y + 1, metatile: tiles[1], impassable: true }]);
      await put(t.ball);
      await this.frames(4);
      await put(t.cable);
    }
  }

  /** mappreview: la foto del sitio donde se está, esos fotogramas; si no tiene, nada. */
  async showPreview(frames: number): Promise<void> {
    const section = this.session.requireMap().data.regionMapSection;
    const preview = (await this.host.config()).mapPreviews?.find((p) => p.section === section);
    if (!section || !preview || !this.presenter.showMapPreview) return;
    // Se va a negro, sale la foto y, al quitarse, vuelve el mapa.
    await this.presenter.fadeOut(250);
    await this.presenter.showMapPreview({ image: preview.image, name: preview.named ? await this.host.sectionName(section) : null, style: 'basic', frames });
  }

  /**
   * La vista previa de un sitio al entrar en él (map_preview_screen.c): la primera vez dura más. Devuelve true si la ha enseñado (y
   * entonces el mapa ya está a la vista).
   */
  async preview(map: WorldMap, fromSection: string | null): Promise<boolean> {
    const config = await this.host.config();
    const section = map.data.regionMapSection;
    if (!feature(config, 'mapPreview.enabled') || !section || section === fromSection || !this.presenter.showMapPreview) return false;
    const player = this.session.requirePlayer();
    if (config.field.hidePopupFlag && player.hasFlag(config.field.hidePopupFlag)) return false;
    const preview = config.mapPreviews?.find((p) => p.section === section);
    if (!preview) return false;
    const first = !!preview.flag && !player.hasFlag(preview.flag);
    const frames = !preview.flag ? feature(config, 'mapPreview.framesWithoutFlag') : first ? feature(config, 'mapPreview.framesFirst') : feature(config, 'mapPreview.framesLater');
    if (first && preview.flag) this.session.player = player.setFlag(preview.flag);
    await this.presenter.showMapPreview({ image: preview.image, name: preview.named ? await this.host.sectionName(section) : null, style: preview.style, frames, ...(preview.fade ? { fade: preview.fade } : {}) });
    return true;
  }
}
