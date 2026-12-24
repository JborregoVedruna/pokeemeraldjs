import Phaser from 'phaser';
import type { Direction, TileBehavior, TilePositionData } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH, TILE_SIZE } from '../constants';
import type { FieldEffectSheet, GrassFx } from './GrassFx';
import { bridgeOffset, footprint, groundEffects, groundState, reflectionOf, waterWobble, wheelTrack, type GroundEffect, type GroundState, type Tracks } from './groundEffects';

type Actor = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;

/** Por debajo de los personajes: los reflejos y las ondas van bajo lo que tapa el agua (capa `cover`), y las huellas, encima. */
export const GROUND_DEPTH = { reflection: 1, ripple: 1.5, cover: 2, tracks: 3 } as const;

const FRAME_MS = 1000 / 60;
const SHEETS = ['sand_footprints', 'deep_sand_footprints', 'bike_tire_tracks', 'slither_tracks', 'spot_tracks', 'bug_tracks', 'short_grass', 'hot_springs_water', 'splash', 'sand_pile', 'ripple', 'bubbles'] as const;
type Sheet = (typeof SHEETS)[number];
type Frames = readonly (readonly [frame: number, duration: number])[];

/** Lo que va pegado a alguien mientras siga en ese suelo (o hasta que acabe su animación). */
interface Attached {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly actor: Actor;
  /** Mientras esto siga; sin él, hasta acabar la animación. */
  readonly while?: keyof GroundState;
  readonly frames: Frames;
  readonly loop?: boolean;
  /** Vuelve a empezar cada vez que se mueve (hierba corta, montón de arena). */
  readonly onMove?: boolean;
  /** Centro del dibujo, en píxeles sobre los pies. */
  readonly up: number;
  frame: number;
  elapsed: number;
  x: number;
  y: number;
}

/** Lo que se queda en el suelo: huellas (con parpadeo al irse), ondas y burbujas. */
interface Loose {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly kind: 'track' | 'anim' | 'bubbles';
  readonly frames: Frames;
  elapsed: number;
}

interface Reflection {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly actor: Actor;
  readonly kind: 'ice' | 'water';
  bridge: number | null;
}

export interface GroundFxHost {
  sheets(): Readonly<Record<string, FieldEffectSheet>> | undefined;
  behaviorAt(tile: TilePositionData): TileBehavior;
  tracksOf(actor: Actor): Tracks | undefined;
  /** Los salvajes a la vista no se reflejan (IsOverworldWildEncounter). */
  reflects(actor: Actor): boolean;
  playEffect(name: string, at: TilePositionData, dy: number): void;
  playSound(id: string): void;
}

/** De dónde a dónde va y hacia dónde miraba y mira. */
interface Step {
  readonly moment: 'spawn' | 'begin' | 'finish';
  readonly from: TilePositionData;
  readonly to: TilePositionData;
  readonly facing: Direction;
  readonly came: Direction;
  readonly jumping: boolean;
}

/**
 * Los efectos del suelo del mapa (DoGroundEffects_* de event_object_movement.c y sus FldEff_* de field_effect_helpers.c): reflejos
 * en el agua y el hielo, huellas en la arena, ondas, charcos, agua poco profunda, montones de arena, hierba corta, aguas termales,
 * burbujas de las algas y lo que se levanta al caer de un salto. La hierba alta la lleva GrassFx.
 */
export class GroundFx {
  private readonly states = new WeakMap<Actor, GroundState>();
  private attached: Attached[] = [];
  private loose: Loose[] = [];
  private reflections: Reflection[] = [];
  /** Fotogramas desde que se cargó: el temblor es el mismo para todos. */
  private clock = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly host: GroundFxHost, private readonly grass: GrassFx) {}

  /** Pone a cargar las hojas de los efectos. */
  queue(): void {
    const sheets = this.host.sheets();
    for (const name of SHEETS) {
      const info = sheets?.[name];
      if (info && !this.scene.textures.exists(`field_effect:${name}`)) this.scene.load.spritesheet(`field_effect:${name}`, info.sheet, { frameWidth: info.frameWidth, frameHeight: info.frameHeight });
    }
  }

  /** ¿Está en algo que le quita la sombra (UpdateShadowFieldEffect)? */
  hidesShadow(actor: Actor): boolean {
    const state = this.states.get(actor);
    return !!state && (state.hotSprings || state.sandPile);
  }

  /** Al ponerlo en el mapa. */
  spawn(actor: Actor, tile: TilePositionData): void {
    this.states.set(actor, groundState());
    this.drop(actor);
    this.run(actor, { moment: 'spawn', from: tile, to: tile, facing: 'down', came: 'down', jumping: false });
  }

  /** Al empezar un paso (o media parte de un salto); `came` es hacia dónde miraba antes. */
  begin(actor: Actor, from: TilePositionData, to: TilePositionData, facing: Direction, came: Direction, jumping = false): void {
    this.run(actor, { moment: 'begin', from, to, facing, came, jumping });
    // UpdateFeetInFlowingWaterFieldEffect: chapotea cada vez que cambia de casilla dentro del agua.
    if (this.states.get(actor)?.flowingWater) this.puddleSound(actor);
  }

  /** Al acabarlo; `landing`, si cae de un salto. */
  finish(actor: Actor, tile: TilePositionData, landing = false): void {
    if (actor.active) this.run(actor, { moment: 'finish', from: tile, to: tile, facing: 'down', came: 'down', jumping: landing });
  }

  /** Lo que hace el suelo cuando alguien da un paso. */
  private run(actor: Actor, step: Step): void {
    let state = this.states.get(actor);
    if (!state) this.states.set(actor, (state = groundState()));
    const { moment, from, to, jumping } = step;
    const tracks = this.host.tracksOf(actor);
    const previous = this.host.behaviorAt(from);
    const current = this.host.behaviorAt(to);
    const reflection = moment === 'finish' ? null : this.nearbyReflection(actor, from, to);
    const effects = groundEffects(state, { moment, previous, current, reflection, tracks, jumping });
    const bridge = bridgeOffset(previous) ?? bridgeOffset(current);
    const mine = moment === 'finish' ? undefined : this.reflections.find((r) => r.actor === actor);
    if (mine) mine.bridge = bridge;
    for (const effect of effects) this.start(effect, actor, step, bridge, tracks);
  }

  /** ObjectEventGetNearbyReflectionType: las casillas de debajo de sus pies, tantas filas como mide de alto. */
  private nearbyReflection(actor: Actor, from: TilePositionData, to: TilePositionData): 'ice' | 'water' | null {
    const width = Math.max(1, (actor.width + 8) >> 4);
    const height = (actor.height + 8) >> 4;
    for (let i = 1; i <= height; i++) {
      for (let j = 0; j < width; j++) {
        for (const [tile, dx] of [[to, j], [to, -j], [from, j], [from, -j]] as const) {
          const found = reflectionOf(this.host.behaviorAt({ x: tile.x + dx, y: tile.y + i }));
          if (found) return found;
        }
      }
    }
    return null;
  }

  /** Empieza un efecto del suelo. */
  private start(effect: GroundEffect, actor: Actor, step: Step, bridge: number | null, tracks: Tracks | undefined): void {
    const { from, to, facing } = step;
    switch (effect) {
      case 'tall_grass':
      case 'long_grass':
        return this.grass.enter(actor, to, step.moment === 'begin');
      case 'ice_reflection':
      case 'water_reflection':
        if (this.host.reflects(actor)) {
          const sprite = this.scene.add.sprite(actor.x, actor.y, actor.texture.key).setOrigin(0.5, 0).setFlipY(true).setDepth(GROUND_DEPTH.reflection).setAlpha(13 / 16);
          this.reflections.push({ sprite, actor, kind: effect === 'ice_reflection' ? 'ice' : 'water', bridge });
        }
        return;
      case 'sand':
      case 'deep_sand': {
        if (tracks === 'bike' || tracks === 'slither') {
          if (from.x === to.x && from.y === to.y) return;
          const mark = wheelTrack(step.came, facing);
          return this.track(tracks === 'bike' ? 'bike_tire_tracks' : 'slither_tracks', from, mark.frame, mark.flipX, false);
        }
        const mark = footprint(facing);
        // El original las tiene cruzadas: TRACKS_SPOT deja FLDEFF_TRACKS_BUG y TRACKS_BUG, FLDEFF_TRACKS_SPOT.
        const sheet: Sheet = tracks === 'spot' ? 'bug_tracks' : tracks === 'bug' ? 'spot_tracks' : effect === 'sand' ? 'sand_footprints' : 'deep_sand_footprints';
        return this.track(sheet, from, mark.frame, mark.flipX, mark.flipY);
      }
      case 'ripple':
        return this.leave('ripple', actor.x, this.groundY(actor) - 2, GROUND_DEPTH.ripple, 'anim');
      case 'seaweed':
        return this.leave('bubbles', to.x * TILE_SIZE + TILE_SIZE / 2, to.y * TILE_SIZE, DEPTH.overhead + 0.5, 'bubbles');
      case 'puddle':
        this.attach(actor, 'splash', { up: 4, frames: this.anim('splash') });
        return this.puddleSound(actor);
      case 'flowing_water':
        return this.attach(actor, 'splash', { up: 4, while: 'flowingWater', loop: true, frames: [[0, 4], [1, 4], [0, 6], [1, 6], [0, 8], [1, 8], [0, 6], [1, 6]] });
      case 'sand_pile':
        return this.attach(actor, 'sand_pile', { up: 2, while: 'sandPile', onMove: true, frames: this.anim('sand_pile') });
      case 'short_grass':
        return this.attach(actor, 'short_grass', { up: 8, while: 'shortGrass', onMove: true, frames: this.anim('short_grass') });
      case 'hot_springs':
        return this.attach(actor, 'hot_springs_water', { up: 8, while: 'hotSprings', frames: this.anim('hot_springs_water') });
      case 'land_tall_grass':
        this.host.playEffect('jump_tall_grass', to, 4);
        if (!this.grass.has(actor, to)) this.grass.enter(actor, to, false);
        return;
      case 'land_long_grass':
        return this.host.playEffect('jump_long_grass', to, 0);
      case 'land_shallow_water':
        return this.host.playEffect('jump_small_splash', to, 4);
      case 'land_deep_water':
        return this.host.playEffect('jump_big_splash', to, 0);
      case 'land_ground':
        return this.host.playEffect('ground_impact_dust', to, 4);
    }
  }

  /** Los fotogramas de un efecto, con lo que dura cada uno. */
  private anim(name: Sheet): Frames {
    const info = this.host.sheets()?.[name];
    return (info?.durations ?? []).map((d, i) => [info?.frames?.[i] ?? i, d] as const);
  }

  /** Pone el dibujo de un efecto; `null` si no está. */
  private sprite(name: Sheet, x: number, y: number): Phaser.GameObjects.Sprite | null {
    return this.scene.textures.exists(`field_effect:${name}`) ? this.scene.add.sprite(x, y, `field_effect:${name}`, 0) : null;
  }

  /** Deja una huella. */
  private track(name: Sheet, at: TilePositionData, frame: number, flipX: boolean, flipY: boolean): void {
    const sprite = this.sprite(name, at.x * TILE_SIZE + TILE_SIZE / 2, at.y * TILE_SIZE + TILE_SIZE / 2);
    if (sprite) this.loose.push({ sprite: sprite.setFrame(frame).setFlip(flipX, flipY).setDepth(GROUND_DEPTH.tracks), kind: 'track', frames: [], elapsed: 0 });
  }

  /** Deja un efecto suelto en el suelo. */
  private leave(name: Sheet, x: number, y: number, depth: number, kind: 'anim' | 'bubbles'): void {
    const sprite = this.sprite(name, x, y);
    if (sprite) this.loose.push({ sprite: sprite.setDepth(depth), kind, frames: this.anim(name), elapsed: 0 });
  }

  /** Pega un efecto a quien lo provoca (la hierba, la ola…). */
  private attach(actor: Actor, name: Sheet, options: Pick<Attached, 'frames' | 'up' | 'while' | 'loop' | 'onMove'>): void {
    const sprite = this.sprite(name, actor.x, actor.y);
    if (!sprite) return;
    const one: Attached = { ...options, sprite, actor, frame: options.onMove ? options.frames.length - 1 : 0, elapsed: 0, x: actor.x, y: this.groundY(actor) };
    this.attached.push(one);
    this.place(one);
  }

  /** Lo alto que va en un salto. */
  private hop(actor: Actor): number {
    return (actor.getData('hop') as number | undefined) ?? 0;
  }

  /** Los pies, sin lo que sube al saltar. */
  private groundY(actor: Actor): number {
    return actor.y + this.hop(actor);
  }

  /** Coloca un efecto pegado, por delante de su dueño. */
  private place(a: Attached): void {
    const depth = a.actor.depth + (a.actor.depth >= DEPTH.overhead ? 0.00001 : 0.3);
    a.sprite.setFrame(a.frames[a.frame]?.[0] ?? 0).setPosition(a.actor.x, this.groundY(a.actor) - a.up).setDepth(depth).setVisible(a.actor.visible);
  }

  /** El chapoteo, si quien pisa el charco se ve en pantalla. */
  private puddleSound(actor: Actor): void {
    const view = this.scene.cameras.main.worldView;
    if (actor.visible && Math.abs(actor.x - view.centerX) <= SCREEN_WIDTH / 2 + TILE_SIZE && Math.abs(actor.y - view.centerY) <= SCREEN_HEIGHT / 2 + TILE_SIZE) this.host.playSound('se_puddle');
  }

  /** Avanza todos los efectos. */
  update(delta: number): void {
    const frames = delta / FRAME_MS;
    this.clock += frames;
    this.attached = this.attached.filter((a) => this.updateAttached(a, frames) || (a.sprite.destroy(), false));
    this.loose = this.loose.filter((l) => this.updateLoose(l, frames) || (l.sprite.destroy(), false));
    this.reflections = this.reflections.filter((r) => {
      const alive = r.actor.active && this.states.get(r.actor)?.reflection === true;
      if (alive) this.reflect(r);
      else r.sprite.destroy();
      return alive;
    });
  }

  /** Avanza uno pegado. Devuelve si sigue. */
  private updateAttached(a: Attached, frames: number): boolean {
    if (!a.actor.active || (a.while && !this.states.get(a.actor)?.[a.while])) return false;
    const last = a.frames.length - 1;
    const duration = (): number => a.frames[a.frame]?.[1] ?? 1;
    a.elapsed += frames;
    while (a.elapsed >= duration() && (a.frame < last || a.loop)) {
      a.elapsed -= duration();
      a.frame = a.frame >= last ? 0 : a.frame + 1;
    }
    const ended = a.frame >= last && !a.loop && a.elapsed >= duration();
    if (ended && !a.while) return false;
    const y = this.groundY(a.actor);
    if (a.onMove && ended && (a.actor.x !== a.x || y !== a.y)) {
      a.frame = 0;
      a.elapsed = 0;
    }
    a.x = a.actor.x;
    a.y = y;
    this.place(a);
    return true;
  }

  /** Avanza uno suelto. Devuelve si sigue. */
  private updateLoose(l: Loose, frames: number): boolean {
    const before = l.elapsed;
    l.elapsed += frames;
    if (l.kind === 'track') {
      // FadeFootprintsTireTracks: 40 fotogramas quieta y 16 parpadeando.
      l.sprite.setVisible(l.elapsed <= 40 || Math.floor(l.elapsed) % 2 === 0);
      return l.elapsed < 56;
    }
    let t = l.elapsed;
    let i = 0;
    while (i < l.frames.length && t >= (l.frames[i]?.[1] ?? 1)) t -= l.frames[i++]?.[1] ?? 1;
    if (i >= l.frames.length) return false;
    l.sprite.setFrame(l.frames[i]?.[0] ?? 0);
    // Las burbujas suben un píxel cada dos fotogramas.
    if (l.kind === 'bubbles') l.sprite.y -= Math.floor(l.elapsed / 2) - Math.floor(before / 2);
    return true;
  }

  /** UpdateObjectReflectionSprite: el mismo dibujo del revés, dos píxeles por encima de los pies, con sus colores más azules. */
  private reflect(r: Reflection): void {
    const { actor, sprite } = r;
    const texture = this.tinted(actor.texture, r.bridge !== null ? 'bridge' : r.kind);
    if (sprite.texture.key !== texture || sprite.frame.name !== actor.frame.name) sprite.setTexture(texture, actor.frame.name);
    sprite.setFlipX(actor.flipX).setPosition(actor.x, this.groundY(actor) - 2 + (r.bridge ?? 0) + this.hop(actor));
    sprite.setScale(r.kind === 'water' ? waterWobble(Math.floor(this.clock)) : 1, 1).setVisible(actor.visible);
  }

  /** ApplyPondFilter (+10 de azul), ApplyIceFilter (−5, +3, +16) o el azul liso de los puentes altos (0x55C9). */
  private tinted(source: Phaser.Textures.Texture, kind: 'ice' | 'water' | 'bridge'): string {
    const textures = this.scene.textures;
    const key = `reflection:${kind}:${source.key}`;
    if (textures.exists(key)) return key;
    const image = source.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const canvas = textures.createCanvas(key, image.width, image.height);
    if (!canvas) return source.key;
    canvas.context.drawImage(image, 0, 0);
    const data = canvas.context.getImageData(0, 0, image.width, image.height);
    const px = data.data;
    const [dr, dg, db] = kind === 'ice' ? [-41, 25, 132] : [0, 0, 82];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) continue;
      if (kind === 'bridge') px.set([74, 115, 173], i);
      else px.set([(px[i] ?? 0) + dr, (px[i + 1] ?? 0) + dg, (px[i + 2] ?? 0) + db], i);
    }
    canvas.context.putImageData(data, 0, 0);
    for (const name of source.getFrameNames()) {
      const f = source.get(name);
      canvas.add(name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
    }
    canvas.refresh();
    return key;
  }

  /** Quita los efectos de alguien que ya no está. */
  private drop(actor: Actor): void {
    for (const list of [this.attached, this.reflections]) for (const one of list) if (one.actor === actor) one.sprite.destroy();
    this.attached = this.attached.filter((a) => a.actor !== actor);
    this.reflections = this.reflections.filter((r) => r.actor !== actor);
  }

  /** Los quita todos. */
  clear(): void {
    for (const { sprite } of [...this.attached, ...this.loose, ...this.reflections]) sprite.destroy();
    this.attached = [];
    this.loose = [];
    this.reflections = [];
  }
}
