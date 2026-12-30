import type { PlayerState } from '../../domain/player/PlayerState';
import { TilePosition } from '../../domain/world/TilePosition';
import type { DoorArt, WorldMap } from '../../domain/world/WorldMap';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { DoorLook, DoorView, IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';
import type { GameSession } from '../session/GameSession';

/** Lo que falta por hacer al llegar por una puerta: dónde se pinta al jugador mientras está en negro y cómo sale. */
export interface DoorArrival {
  /** El jugador, aún dentro de la puerta. */
  readonly inside: PlayerState;
  /** La puerta, abierta y sin el jugador; con el mapa recién dibujado, antes de que se vea. */
  hide(): Promise<void>;
  /** El jugador sale andando y la puerta se cierra. */
  comeOut(): Promise<void>;
}

/** Las puertas que se abren y se cierran al pasar (field_door.c, Task_DoDoorWarp y Task_ExitDoor). */
export class Doors {
  /** La que se está moviendo: hasta que acaba no empieza otra. */
  private moving: Promise<void> = Promise.resolve();

  constructor(
    private readonly session: GameSession,
    private readonly screen: Pick<IScriptPresenterPort, 'drawDoor' | 'moveObject'>,
    private readonly audio: Pick<IAudioPort, 'playSound'> | null,
  ) {}

  /** La puerta de una casilla del mapa, contando lo que haya cambiado un guion; `null`, no es de las que se abren. */
  private at(map: WorldMap, x: number, y: number): DoorView | null {
    const { width, doors, metatileIds } = map.data;
    if (!doors || !map.contains(TilePosition.of(x, y))) return null;
    // Los cambios de los guiones son del mapa en el que se está.
    const changed = this.session.currentMap?.id === map.id ? this.session.tileOverrides.get(`${x},${y}`)?.metatile : undefined;
    const art: DoorArt | undefined = doors[String(changed ?? metatileIds?.[y * width + x])];
    return art ? { ...art, x, y } : null;
  }

  /** Abre, cierra o deja puesta una puerta del mapa en el que se está. Con `sound`, suena. */
  async move(x: number, y: number, look: DoorLook, sound = false): Promise<void> {
    const door = this.session.currentMap && this.at(this.session.currentMap, x, y);
    if (!door) return;
    if (sound) this.audio?.playSound(door.sound);
    const before = this.moving;
    this.moving = before.then(async () => this.screen.drawDoor?.(door, look));
    await this.moving;
  }

  /** waitdooranim: hasta que la puerta acabe de moverse. */
  wait(): Promise<void> {
    return this.moving;
  }

  /** Entrar por una puerta: se abre, el jugador pasa (`walk`) y se cierra tras él. Si no es de las que se abren, solo pasa. */
  async enter(map: WorldMap, x: number, y: number, walk: () => Promise<unknown>): Promise<void> {
    const door = this.at(map, x, y);
    if (!door || !this.screen.drawDoor) return void await walk();
    this.audio?.playSound(door.sound);
    await this.screen.drawDoor(door, 'open');
    await walk();
    // Ya está dentro: deja de verse y la puerta se cierra.
    await this.screen.moveObject('player', [{ kind: 'visibility', visible: false }]);
    await this.screen.drawDoor(door, 'close');
  }

  /**
   * Llegar por una puerta: el jugador ya está delante de ella, pero en pantalla sale de dentro. `null`, no ha llegado así.
   * Las que no se abren (una boca de cueva) son iguales, sin la puerta (Task_ExitNonAnimDoor).
   */
  arrival(map: WorldMap, player: PlayerState): DoorArrival | null {
    const behind = player.position.step('up');
    if (player.facing !== 'down' || !map.contains(behind) || map.tileAt(behind).behavior !== 'door' || !map.warpAt(behind)) return null;
    const door = this.at(map, behind.x, behind.y);
    return {
      inside: player.moveTo(player.mapId, behind, 'down'),
      hide: async () => {
        await this.screen.moveObject('player', [{ kind: 'visibility', visible: false }]);
        if (door) await this.screen.drawDoor?.(door, 'opened');
      },
      comeOut: async () => {
        await this.screen.moveObject('player', [{ kind: 'visibility', visible: true }, { kind: 'walk', direction: 'down', speed: 'normal' }]);
        if (door) await this.screen.drawDoor?.(door, 'close');
      },
    };
  }
}
