import type { PlayerState } from '../../domain/player/PlayerState';
import { readingFrames, wildsLine, type RecapLine, type RecapScene, type RecapStage, type RecapWord } from '../../domain/recap/Recap';
import { savedLine } from '../../domain/recap/RecapLines';
import type { SpeciesId } from '../../domain/pokemon/Species';
import type { MapId, WorldMap } from '../../domain/world/WorldMap';
import { ItemId } from '../../domain/items/Item';
import { MoveId } from '../../domain/pokemon/Move';
import type { TrainerId } from '../../domain/trainer/Trainer';
import { TilePosition } from '../../domain/world/TilePosition';
import { text } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { RecapPress, RecapScreen } from '../ports/driven/IScriptPresenterPort';
import { GameSession } from '../session/GameSession';

const FRAME_MS = 1000 / 60;
/** Lo que sigue a la vista un texto cuando el mapa ya se mueve otra vez. */
const OVERLAP = 15;
/** Lo que dura el fundido al pasar de escena. */
const FADE_MS = 250;
/** Lo que se espera al final, con el texto de dónde se guardó. */
const LAST_WAIT = 127;

/** Enseña el resumen de la aventura al continuar: las escenas grabadas, una tras otra (Task_BeginQuestLogPlayback y siguientes). */
export class RecapPlayer {
  constructor(
    private readonly renderer: IRendererPort,
    private readonly data: Pick<IDataRepositoryPort, 'getMap' | 'getSpecies' | 'getItem' | 'getMove' | 'getTrainer'>,
  ) {}

  /** Enseña las escenas. Devuelve cómo acabar cuando ya se vea la partida, o `null` si no hay nada que enseñar o con qué. */
  async play(player: PlayerState): Promise<((resume: () => void) => Promise<void>) | null> {
    const scenes = player.data.recap ?? [];
    const screen = scenes.length > 0 ? this.renderer.openRecap?.() : null;
    if (!screen) return null;
    let stopped = false;
    for (const [i, scene] of scenes.entries()) {
      stopped = (await this.scene(screen, player, scene, scenes.length - i)) === 'stop';
      if (stopped) break;
    }
    return (resume) => this.end(screen, player, stopped, resume);
  }

  /** Una escena, hasta que acaba o se pulsa algo. */
  private async scene(screen: RecapScreen, player: PlayerState, scene: RecapScene, remaining: number): Promise<RecapPress | null> {
    let press: RecapPress | null = null;
    // Lo que se pulse mientras se carga cuenta: la escena no llega a empezar.
    const pressed = screen.press().then((p) => (press = p));
    const cut = (): boolean => press !== null;
    const pause = (frames: number): Promise<unknown> => (frames > 0 && !cut() ? Promise.race([this.renderer.delay(frames * FRAME_MS), pressed]) : Promise.resolve());
    await this.show(player, scene.stage);
    screen.header(remaining);
    await this.renderer.fadeIn(FADE_MS);
    /** Lo que está haciendo cada uno: lo siguiente suyo espera. */
    const busy = new Map<string, Promise<void>>();
    const queue = (who: string, act: () => Promise<void>): void => void busy.set(who, (busy.get(who) ?? Promise.resolve()).then(() => (cut() ? undefined : act())));
    const settle = (): Promise<unknown> => Promise.all(busy.values());
    let closing: Promise<void> | null = null;
    for (const step of scene.steps) {
      await pause(step.after);
      if (cut()) break;
      if (step.kind === 'player') queue('player', () => this.renderer.play(step.event));
      else if (step.kind === 'object') queue(String(step.target), () => this.renderer.moveObject(step.target, step.steps));
      else {
        await settle();
        await closing;
        closing = null;
        if (step.kind === 'map') {
          await this.renderer.fadeOut(FADE_MS);
          await this.show(player, step.stage);
          await this.renderer.fadeIn(FADE_MS);
          continue;
        }
        const said = await this.say(step.kind === 'wilds' ? wildsLine(step.wilds, player.data.name) : step.line);
        if (cut()) break;
        screen.describe(said);
        await pause(readingFrames(said));
        closing = pause(OVERLAP).then(() => (cut() ? undefined : screen.describe(null)));
      }
    }
    await settle();
    await closing;
    await this.renderer.fadeOut(FADE_MS);
    screen.describe(null);
    return press;
  }

  /** Con la partida ya a la vista: dónde se guardó y, al irse las bandas, vuelve el color (Task_QuestLogScene_SavedGame, Task_EndQuestLog). */
  private async end(screen: RecapScreen, player: PlayerState, stopped: boolean, resume: () => void): Promise<void> {
    screen.header(0);
    await this.renderer.fadeIn(FADE_MS);
    if (!stopped) {
      screen.describe(await this.say(savedLine(player)));
      await Promise.race([screen.press(), this.renderer.delay(LAST_WAIT * FRAME_MS)]);
      screen.describe(null);
    }
    resume();
    await screen.close({ mapName: stopped });
  }

  /** Pone el mapa como estaba en ese momento. */
  private async show(player: PlayerState, stage: RecapStage): Promise<void> {
    const map = await this.data.getMap(stage.map as MapId);
    const then = player.with({ movementMode: stage.mode }).moveTo(map.id, TilePosition.fromJSON(stage.at), stage.facing);
    await this.renderer.showMap(this.staged(map, then, stage), then);
  }

  /** El mapa con cada uno en su sitio. */
  private staged(map: WorldMap, player: PlayerState, stage: RecapStage): WorldMap {
    const session = new GameSession();
    session.player = player;
    session.currentMap = map;
    session.resetObjects(map, player);
    for (const [id, o] of session.objects) {
      const actor = stage.actors.find((a) => a.id === id);
      o.visible = actor !== undefined;
      if (actor) Object.assign(o, { x: actor.x, y: actor.y, facing: actor.facing });
    }
    for (const tile of stage.tiles ?? []) session.tileOverrides.set(`${tile.x},${tile.y}`, tile);
    session.weather = stage.weather ?? 'none';
    session.flashLevel = stage.flash ?? 0;
    session.recapping = true;
    return session.effectiveMap();
  }

  /** Una frase con sus nombres, en el idioma de ahora. */
  private async say(line: RecapLine): Promise<string> {
    const vars = await Promise.all(Object.entries(line.vars).map(async ([name, word]) => [name, await this.word(word)] as const));
    return text(line.key, Object.fromEntries(vars));
  }

  /** Cómo se llama algo. */
  private async word(word: RecapWord): Promise<string> {
    if (typeof word !== 'object') return String(word);
    const { of, id } = word;
    if (of === 'text') return text(id);
    if (of === 'map') return this.data.getMap(id as MapId).then((m) => m.data.regionName ?? id, () => id);
    const named: Promise<{ readonly name: string }> =
      of === 'species' ? this.data.getSpecies(id as SpeciesId) : of === 'item' ? this.data.getItem(ItemId(id)) : of === 'move' ? this.data.getMove(MoveId(id)) : this.data.getTrainer(id as TrainerId);
    return named.then((n) => n.name, () => id);
  }
}
