/** El campo de las pruebas de las competiciones de Pokémon: pinta lo que cuenta la prueba (`AthleticEvent.view`) y le pasa los botones. */
import { ATHLETIC_FPS, type AthleticActor, type AthleticButton, type AthleticsScreen, type AthleticTeamView, type AthleticThing, type AthleticView, monSprites } from '@pokejs/core';
import Phaser from 'phaser';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { characterFrame } from '../graphics/CharacterSprites';
import type { PadButton } from '../input/VirtualPad';
import { BLACK, ScreenFade, disposables, everyFrame, wait } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/** La ruta de un dibujo de las competiciones. */
export const athleticsPath = (name: string): string => `athletics/${name}.png`;
/** Las tiras de dibujos y lo que mide cada uno. */
export const ATHLETIC_STRIPS: Readonly<Record<string, number>> = {
  hurdle: 64, item: 64, obstacle: 48, pennant: 32, carried: 32, zone: 72, points: 32, brick: 72, spot: 40, disc: 32, lamp: 24, bigWall: 72, wall: 40, mud: 72, hit: 64, snowball: 40, splash: 64, ball: 32, bigBall: 48, net: 64, post: 32,
  stunned: 40, tired: 48, rush: 72, count: 72, rings: 40, shadow: 32, digits: 16, chosen: 24, medals: 32, stars: 16, crown: 32,
};
/** Los fondos de cada prueba. */
const FIELDS: readonly (readonly string[])[] = [
  ['hurdle_0', 'hurdle_1', 'hurdle_2', 'hurdle_goal'], ['pennant_field'], ['circle_field'], ['block_field'], ['disc_sea', 'disc_field'], ['lamp_top', 'lamp_bottom', 'lamp_posts'], ['relay', 'relay_stands', 'relay_front'], ['ring_field'], ['snow_field'], ['goal_field'],
];
/** Las pruebas que se pintan de forma distinta. */
const [HURDLES, LAMPS, RELAY, GOALS] = [0, 5, 6, 9] as const;

/** La prueba se piensa en una pantalla de 256 × 192: se ve el centro, y arriba y abajo lo que haga falta. */
const SCREEN = { left: 8, spare: 32, width: 240, height: 160, bar: 14 } as const;
/** Las capas: el fondo, las bases, el campo (ordenado por altura), lo que va encima y los marcadores. */
const [GROUND, BASES, FIELD, ABOVE, HUD] = [MENU_DEPTH, MENU_DEPTH + 5, MENU_DEPTH + 10, MENU_DEPTH + 300, MENU_DEPTH + 310] as const;
/** El color de cada equipo. */
export const TEAM_COLORS = [0xe84048, 0x4090f0, 0x30b048, 0xf0c020] as const;
/** De la pista de vallas: dónde está pintada la salida y el trozo liso que se repite. */
const LANES = { start: 412, runner: 136, plain: 128, tile: 256, left: 8, width: 80 } as const;
/** De la de relevos: la meta pintada y el trozo liso. */
const OVAL = { line: 80, thick: 16, plain: 256 } as const;
/** Las porterías, una por equipo: el centro, lo girado que va el dibujo y dónde se clavan sus dos postes. */
const NETS = [
  { x: 32, y: 48, angle: 0, posts: [[64, 24], [8, 80]] }, { x: 224, y: 48, angle: 90, posts: [[192, 24], [248, 80]] },
  { x: 32, y: 160, angle: 270, posts: [[64, 184], [8, 128]] }, { x: 224, y: 160, angle: 180, posts: [[192, 184], [248, 128]] },
] as const;
/** El dibujo de cada puntuación, en las tiras que las llevan. */
const POINTS = [1, 2, 3, 5] as const;
/** Lo que se ve encima de un Pokémon según cómo esté. */
const MARKS: Readonly<Record<string, string>> = { tired: 'tired', spent: 'tired', stunned: 'stunned', boost: 'rush', top: 'rush', charge: 'rush', full: 'rush' };
/** Los botones que entienden las pruebas. */
const BUTTONS: readonly PadButton[] = ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r'];

/** Cómo se llama la hoja de un Pokémon o de un personaje, la misma que en el mapa. */
export const walkerKey = (id: string): string => `char:${id}`;
/** El dibujo del mapa de un Pokémon de un equipo. */
export const monWalker = (mon: AthleticTeamView['mons'][number]): string => `mon:${mon.species}${mon.female ? ':f' : ''}${mon.shiny ? ':shiny' : ''}`;

/** Carga las tiras, los fondos que se digan y los dibujos de los equipos. Devuelve el personaje de cada uno. */
export const loadAthletics = async (ctx: MenuContext, pictures: readonly string[], teams: readonly AthleticTeamView[]): Promise<string[]> => {
  const { scene, catalog } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists('characters')) scene.load.json('characters', ctx.asset('characters/index.json'));
    for (const name of pictures) if (!scene.textures.exists(textureKey(athleticsPath(name)))) scene.load.image(textureKey(athleticsPath(name)), ctx.asset(athleticsPath(name)));
    for (const [name, size] of Object.entries(ATHLETIC_STRIPS)) {
      const key = textureKey(athleticsPath(name));
      // Las cifras son más estrechas que altas de casilla: su tira va aparte.
      if (!scene.textures.exists(key)) scene.load.spritesheet(key, ctx.asset(athleticsPath(name)), { frameWidth: size, frameHeight: size });
    }
  });
  // Quién es el jugador en el mapa lo dice el índice de personajes.
  const index = scene.cache.json.get('characters') as { readonly sprites: Readonly<Record<string, { readonly sheet: string; readonly frameWidth: number; readonly frameHeight: number }>>; readonly player: Readonly<Record<string, Readonly<Record<string, string>>>> } | undefined;
  const own = index?.player[ctx.app.session.player?.data.gender ?? 'male']?.['normal'] ?? '';
  const people = teams.map((team) => team.picture ?? own);
  await ctx.load(() => {
    for (const id of new Set(people)) {
      const sheet = index?.sprites[id];
      if (sheet && !scene.textures.exists(walkerKey(id))) scene.load.spritesheet(walkerKey(id), ctx.asset(sheet.sheet), { frameWidth: sheet.frameWidth, frameHeight: sheet.frameHeight });
    }
    for (const mon of teams.flatMap((team) => team.mons)) {
      const species = catalog.species.get(mon.species);
      const sprites = species ? monSprites(species, mon.female ? { gender: 'female' } : {}) : undefined;
      const path = mon.shiny ? sprites?.overworldShiny : sprites?.overworld;
      const size = sprites?.overworldSize ?? 32;
      if (path && !scene.textures.exists(walkerKey(monWalker(mon)))) scene.load.spritesheet(walkerKey(monWalker(mon)), ctx.asset(path), { frameWidth: size, frameHeight: size });
    }
  });
  return people;
};

/** Dibujos que se vuelven a colocar en cada fotograma: los que no se usan, se esconden. */
class Stamps {
  private readonly images: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Empieza un fotograma. */
  begin(): void {
    this.used = 0;
  }

  /** Pone un dibujo, centrado donde se diga. Sin su textura, nada. */
  put(texture: string, frame: number, x: number, y: number, depth: number, origin: readonly [number, number] = [0.5, 0.5]): Phaser.GameObjects.Image | null {
    if (!this.scene.textures.exists(texture)) return null;
    const image = this.images[this.used] ?? this.scene.add.image(0, 0, texture).setScrollFactor(0);
    this.images[this.used++] = image;
    return image.setTexture(texture, frame).setPosition(Math.round(x), Math.round(y)).setOrigin(...origin).setDepth(depth).setScale(1).setAngle(0).setAlpha(1).setCrop().setVisible(true);
  }

  /** Acaba el fotograma: se esconde lo que ha sobrado. */
  end(): void {
    this.images.forEach((image, i) => { if (i >= this.used) image.setVisible(false); });
  }

  /** Los quita todos. */
  destroy(): void {
    for (const image of this.images) image.destroy();
  }
}

/** El campo de una prueba, dibujado. */
export class AthleticsField {
  private readonly kept = disposables();
  private readonly stamps: Stamps;
  private readonly dents: Phaser.GameObjects.Graphics;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly clock: GbaText;
  private readonly scores: readonly GbaText[];
  /** Los fondos que se mueven. */
  private readonly backs: (Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite)[] = [];
  /** Lo que se ha bajado la vista. */
  private drop: number = SCREEN.spare / 2;
  private frame = 0;

  /** Pone el fondo de la prueba y los marcadores. */
  constructor(private readonly ctx: MenuContext, private readonly index: number, private readonly teams: readonly AthleticTeamView[]) {
    const { scene } = ctx;
    this.stamps = new Stamps(scene);
    this.background();
    this.dents = this.kept.add(scene.add.graphics().setScrollFactor(0).setDepth(BASES - 1));
    // Los marcadores: el tiempo a la izquierda, y lo que lleva cada equipo, con su color.
    this.bars = this.kept.add(scene.add.graphics().setScrollFactor(0).setDepth(HUD));
    /** Un texto pequeño de los marcadores. */
    const label = (x: number, y: number): GbaText => this.kept.add(new GbaText(scene, x, y, '', { font: 'small', colors: TEXT_COLORS.white })).setDepth(HUD + 1).setScrollFactor(0);
    this.clock = label(4, 1);
    this.scores = teams.map((_, team) => label(64 + team * 44, 1));
  }

  /** La clave de un dibujo. */
  private key(name: string): string {
    return textureKey(athleticsPath(name));
  }

  /** Los fondos de cada prueba; los que corren sin fin repiten su trozo liso. */
  private background(): void {
    const { scene } = this.ctx;
    /** Un trozo de un dibujo, para repetirlo. */
    const part = (name: string, x: number, y: number, width: number, height: number): string => {
      const texture = scene.textures.get(this.key(name));
      if (!texture.has('plain')) texture.add('plain', 0, x, y, width, height);
      return 'plain';
    };
    /** Añade un fondo que se repite. */
    const tile = (name: string, frame: string | undefined, y: number, height: number, depth: number): void => {
      this.backs.push(this.kept.add(scene.add.tileSprite(0, y, SCREEN.width, height, this.key(name), frame).setOrigin(0).setScrollFactor(0).setDepth(depth)));
    };
    if (this.index === HURDLES) {
      for (const lane of [0, 1, 2]) tile(`hurdle_${lane}`, part(`hurdle_${lane}`, 0, LANES.plain, 256, LANES.tile), 0, SCREEN.height, GROUND + lane);
      return;
    }
    if (this.index === RELAY) {
      tile('relay', part('relay', OVAL.plain, 0, 256, 192), 0, 192, GROUND);
      tile('relay_stands', undefined, 0, 256, GROUND + 1);
      tile('relay_front', undefined, 0, 256, ABOVE - 1);
      return;
    }
    (FIELDS[this.index] ?? []).forEach((name, i) => this.backs.push(this.kept.add(scene.add.image(0, 0, this.key(name)).setOrigin(0).setScrollFactor(0).setDepth(GROUND + i))));
  }

  /** Pinta un fotograma. `clock`: los segundos que se enseñan; `scores`: lo que lleva cada equipo. */
  paint(view: AthleticView, clock: string, scores: readonly string[]): void {
    this.frame++;
    this.stamps.begin();
    const shift = this.follow(view);
    this.moveBacks(view, shift);
    this.dents.clear();
    if (this.index === GOALS) this.nets(shift);
    for (const thing of view.things) this.thing(thing, shift);
    for (const actor of view.actors) this.actor(actor, shift);
    this.gauges(view);
    this.stamps.end();
    this.clock.setText(clock);
    scores.forEach((score, team) => this.scores[team]?.setText(score));
  }

  /** Lo que hay que restar a un punto del campo para ponerlo en pantalla: la vista baja o sube con el elegido, y deja libre la franja de los marcadores. */
  private follow(view: AthleticView): { readonly x: number; readonly y: number } {
    const seen = view.actors.find(({ chosen }) => chosen) ?? view.actors[0];
    // Con las lámparas manda lo alto que se vaya; si no, se intenta tener al elegido en medio.
    const wanted = this.index === LAMPS ? view.camera.y / 4 : Phaser.Math.Clamp((seen?.y ?? 0) - view.camera.y - SCREEN.height / 2, -SCREEN.bar, SCREEN.spare);
    this.drop += Phaser.Math.Clamp(wanted - this.drop, -2, 2);
    return { x: Math.round(view.camera.x) + SCREEN.left, y: Math.round(view.camera.y + this.drop) };
  }

  /** Mueve los fondos. */
  private moveBacks(view: AthleticView, shift: { readonly x: number; readonly y: number }): void {
    this.backs.forEach((back, i) => {
      if (back instanceof Phaser.GameObjects.TileSprite) {
        // Cada calle corre a su paso; la de relevos, con la cámara.
        if (this.index === HURDLES) back.setTilePosition(SCREEN.left, LANES.start - LANES.runner - (view.lanes?.[i] ?? 0) + shift.y - LANES.plain);
        else back.setTilePosition(shift.x, 0).setY(-shift.y);
        return;
      }
      // El mar se mueve despacio; el suelo de las lámparas va debajo del cielo.
      const down = this.index === LAMPS && i > 0 ? 128 : 0;
      back.setPosition(-shift.x, down - shift.y);
    });
  }

  /** Las porterías: los postes, en el suelo; la red, por delante de los Pokémon. */
  private nets(shift: { readonly x: number; readonly y: number }): void {
    NETS.forEach(({ x, y, angle, posts }, team) => {
      posts.forEach(([postX, postY], i) => this.stamps.put(this.key('post'), team * 2 + i, postX - shift.x, postY - shift.y, BASES));
      this.stamps.put(this.key('net'), 0, x - shift.x, y - shift.y, ABOVE - 1)?.setAngle(angle);
    });
  }

  /** Una cosa del campo. */
  private thing({ kind, x, y, lift = 0, frame = 0 }: AthleticThing, shift: { readonly x: number; readonly y: number }): void {
    const [left, top] = [x - shift.x, y - shift.y];
    const depth = FIELD + top / 2;
    if (kind === 'dent') return this.dent(left, top, frame);
    if (kind === 'aim') {
      this.dents.fillStyle(0xe84048, 1).fillRect(left - 1, top - 1, 3, 3);
      return;
    }
    if (kind === 'finish') return this.finish(left, top);
    if (kind === 'points') return this.points(left, top, frame);
    if (kind === 'zone') {
      this.stamps.put(this.key('zone'), Math.max(0, POINTS.indexOf(frame as 1)), left, top, BASES - 1);
      return;
    }
    // El obstáculo de los banderines tiene otro nombre en sus dibujos, y lo que se lleva va encima de quien lo lleva.
    const name = kind === 'block' ? 'obstacle' : kind;
    if (kind === 'carried') {
      this.stamps.put(this.key('pennant'), 0, left + 6, top - 34, depth + 1);
      this.stamps.put(this.key('carried'), Math.min(9, frame), left - 8, top - 34, depth + 1);
      return;
    }
    if (lift > 0) this.stamps.put(this.key('shadow'), 0, left, top, BASES);
    this.stamps.put(this.key(name), kind === 'splash' ? Math.floor(this.frame / 2) % 4 : kind === 'spot' ? Math.floor(this.frame / 8) % 2 : frame, left, top - lift, kind === 'mud' ? BASES - 1 : kind === 'spot' ? depth + 60 : depth);
  }

  /** Unos puntos que se acaban de ganar: con su dibujo o, si son otros, con cifras. */
  private points(x: number, y: number, amount: number): void {
    const drawn = POINTS.indexOf(amount as 1);
    if (drawn >= 0) {
      this.stamps.put(this.key('points'), drawn, x, y - 20, ABOVE);
      return;
    }
    [...String(amount)].forEach((digit, i, all) => this.stamps.put(this.key('digits'), Number(digit), x + (i - (all.length - 1) / 2) * 10, y - 16, ABOVE));
  }

  /** La línea de meta: en las vallas, la de cada calle; en los relevos, la de cuadros. */
  private finish(x: number, y: number): void {
    if (this.index === HURDLES) {
      const lane = Math.round((x + SCREEN.left - LANES.runner / 3) / LANES.width);
      const from = LANES.left + lane * LANES.width;
      this.stamps.put(this.key('hurdle_goal'), 0, -SCREEN.left, y - 16, GROUND + 4, [0, 0])?.setCrop(from + 10, 0, LANES.width - 20, 32);
      return;
    }
    this.stamps.put(this.key('relay'), 0, x - OVAL.line - OVAL.thick / 2, y - 100, GROUND + 1, [0, 0])?.setCrop(OVAL.line, 18, OVAL.thick, 160);
  }

  /** El suelo que se hunde bajo quien cae en él. */
  private dent(x: number, y: number, deep: number): void {
    this.dents.fillStyle(0x209838, 1).fillEllipse(x, y + deep / 2, 40, 6 + deep);
    this.dents.fillStyle(0x187028, 1).fillEllipse(x, y + deep / 2 + 1, 30, 3 + deep);
  }

  /** Un Pokémon con su base, su sombra y su señal. */
  private actor(actor: AthleticActor, shift: { readonly x: number; readonly y: number }): void {
    const mon = this.teams[actor.team]?.mons[actor.member];
    if (!mon) return;
    const [x, y] = [actor.x - shift.x, actor.y - shift.y];
    const depth = FIELD + y / 2;
    // El aro del color del equipo, y la sombra cuando salta.
    this.stamps.put(this.key('rings'), actor.team, x, y, BASES);
    if (actor.lift > 0) this.stamps.put(this.key('shadow'), 0, x, y, BASES + 1);
    const step = Math.floor(this.frame / 8) % 4;
    const body = this.stamps.put(walkerKey(monWalker(mon)), characterFrame(actor.facing, step === 1 ? 1 : step === 3 ? 2 : 0), x, y + 6 - actor.lift, depth, [0.5, 1]);
    if (body && actor.scale) body.setScale(actor.scale);
    const mark = actor.mark ? MARKS[actor.mark] : undefined;
    if (mark === 'rush') this.stamps.put(this.key('rush'), Math.floor(this.frame / 4) % 2, x, y - 8 - actor.lift, depth - 0.1);
    else if (mark) this.stamps.put(this.key(mark), Math.floor(this.frame / 6) % 3, x, y - 26 - actor.lift, depth + 0.1);
    if (actor.chosen) this.stamps.put(this.key('chosen'), 0, x, y - 36 - actor.lift - (Math.floor(this.frame / 12) % 2), ABOVE);
  }

  /** Las barras: el aguante de los tres a la izquierda y, si la hay, la de la fuerza a la derecha; y la franja de los marcadores. */
  private gauges(view: AthleticView): void {
    const bars = this.bars.clear();
    bars.fillStyle(0x202838, 1).fillRect(0, 0, SCREEN.width, SCREEN.bar);
    this.teams.forEach((_, team) => bars.fillStyle(TEAM_COLORS[team] ?? 0xffffff, 1).fillRect(56 + team * 44, 4, 6, 6));
    const chosen = view.actors.find((actor) => actor.chosen)?.member;
    let row = 0;
    for (const { kind, member, value } of view.gauges) {
      const share = Phaser.Math.Clamp(value, 0, 1);
      if (kind === 'power') {
        bars.fillStyle(0x202838, 1).fillRect(226, 40, 8, 84).fillStyle(0xf0c020, 1).fillRect(228, 42 + Math.round(80 * (1 - share)), 4, Math.round(80 * share));
        continue;
      }
      // El que se mueve, con el borde blanco.
      const y = SCREEN.height - 8 * (3 - row++);
      bars.fillStyle(member === chosen ? 0xffffff : 0x202838, 1).fillRect(3, y, 44, 6).fillStyle(0x505868, 1).fillRect(4, y + 1, 42, 4);
      bars.fillStyle(share > 0.5 ? 0x40c850 : share > 0.2 ? 0xf0c020 : 0xe84048, 1).fillRect(4, y + 1, Math.round(42 * share), 4);
    }
  }

  /** Lo quita todo. */
  destroy(): void {
    this.stamps.destroy();
    for (const o of this.kept.all) o.destroy();
  }
}

/** Los segundos que marca el reloj de una prueba, con décimas. */
export const clockText = (frames: number): string => `${Math.floor(frames / ATHLETIC_FPS)}.${Math.floor(((frames % ATHLETIC_FPS) * 10) / ATHLETIC_FPS)}`;

/** Una prueba entera: la cuenta atrás, el juego a treinta fotogramas por segundo y el final. */
export const runAthleticEvent = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'event' }>): Promise<null> => {
  const { scene } = ctx;
  const { event, index, teams, sounds, units } = screen;
  await loadAthletics(ctx, [...(FIELDS[index] ?? []), 'finish'], teams);
  const fade = new ScreenFade(scene, BLACK, 1);
  const field = new AthleticsField(ctx, index, teams);
  const kept = disposables();
  // Los botones de L y R son de la prueba, no de la ayuda.
  const unhelp = ctx.help(null);
  /** Suena algo, si el juego dice qué. */
  const play = (name: string): void => { const id = sounds[name]; if (id) ctx.audio?.playSound(id); };
  /** Lo que se enseña de cada equipo: en la carrera de vallas no hay nada que contar hasta el final. */
  const scores = (): string[] => event.scores().map((score) => (units === 'time' ? '' : units === 'laps' ? (score / 1024).toFixed(1) : String(score)));
  /** Pinta la prueba como está. */
  const paint = (): void => field.paint(event.view(), clockText(event.clock), scores());
  paint();
  try {
    await fade.to(BLACK, 0);
    // Tres, dos, uno.
    const number = kept.add(scene.add.image(120, 76, textureKey(athleticsPath('count')), 0).setScrollFactor(0).setDepth(HUD + 5));
    for (const at of [0, 1, 2]) {
      number.setFrame(at);
      play('count');
      await wait(scene, 45);
    }
    number.setVisible(false);
    play('start');
    // Lo que se pulsa se guarda hasta el fotograma siguiente de la prueba.
    let pressed = new Set<AthleticButton>();
    let listening = true;
    /** Va apuntando cada botón: primero se espera, y luego se mira en qué conjunto toca, que cambia con cada fotograma. */
    const listen = async (): Promise<void> => {
      while (listening) {
        const button = await ctx.input.next(BUTTONS) as AthleticButton;
        pressed.add(button);
      }
    };
    void listen().catch(() => { listening = false; });
    await everyFrame(scene, (tick) => {
      // La prueba va a la mitad que la pantalla.
      if (tick % 2 === 1) return false;
      const held = new Set(BUTTONS.filter((button) => ctx.held?.(button)) as AthleticButton[]);
      event.step({ pressed, held });
      pressed = new Set();
      for (const name of new Set(event.sounds.splice(0))) play(name);
      paint();
      return event.over;
    }).done;
    listening = false;
    ctx.input.cancel();
    // Se acabó.
    play('finish');
    kept.add(scene.add.image(120, 80, textureKey(athleticsPath('finish'))).setScrollFactor(0).setDepth(HUD + 5));
    await wait(scene, 90);
    await fade.to(BLACK, 1);
    return null;
  } finally {
    unhelp();
    for (const o of kept.all) o.destroy();
    field.destroy();
    fade.destroy();
  }
};
