import { MENU_DEPTH, Phaser, textureKey, type MenuContext } from '@pokejs/pokeengine';

/**
 * Escena de Rayquaza (rayquaza_scene.c), con sus cinco animaciones portadas fotograma a fotograma:
 *  - RAY_ANIM_DUO_FIGHT(_PRE): Groudon y Kyogre frente a frente bajo la tormenta (nubes con scanlines, lluvia, rayos).
 *  - RAY_ANIM_TAKES_FLIGHT: Rayquaza volando (fondo afín que se acerca y flota) entre humo.
 *  - RAY_ANIM_DESCENDS: el rayo de luz que se abre entre las nubes y Rayquaza bajando.
 *  - RAY_ANIM_CHARGES: Rayquaza de cerca, temblando y lanzándose.
 *  - RAY_ANIM_CHASES_AWAY: Rayquaza sobre Groudon y Kyogre, su grito (anillos) y los dos que se van.
 * Script_DoRayquazaScene: con `full` falso solo la pelea (DUO_FIGHT_PRE y termina); con `full`, todo seguido.
 * El hardware se imita así: cada fondo es una capa (con su prioridad), los sprites se cortan por número de tile y
 * BlendPalettes se hace con una copia de cada capa rellena de blanco (fondos) o tintando de negro (sprites).
 */

const DIR = 'rayquaza_scene';
const FRAME_MS = 1000 / 60;
const W = 240;
const H = 160;

type Cmd = readonly [tile: number, duration: number];
interface Anim {
  readonly frames: readonly Cmd[];
  /** ANIMCMD_JUMP(0) (repetir) o ANIMCMD_END. */
  readonly loop: boolean;
}

/** Un sprite del original: posición (centro) + desplazamiento, su animación y su prioridad. */
interface RSprite {
  readonly img: Phaser.GameObjects.Image;
  readonly sheet: string;
  readonly w: number;
  readonly h: number;
  x: number;
  y: number;
  x2: number;
  y2: number;
  anims: readonly Anim[];
  animNum: number;
  animCmdIndex: number;
  animDelayCounter: number;
  priority: number;
  sub: number;
  hFlip: boolean;
  /** Escala de la animación afín (1 = normal). */
  scale: number;
  /** Mezcla con el modo de objeto semitransparente (ST_OAM_OBJ_BLEND). */
  alpha: number;
  callback: ((s: RSprite) => void) | null;
  data: number[];
  dead: boolean;
}

/** Un fondo: su imagen (256×256, o la afín) y la copia blanca para los relámpagos. */
interface Layer {
  readonly objects: Phaser.GameObjects.Components.Transform[];
  readonly base: (Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image)[];
  readonly white: (Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image)[];
  /** Copias negras de una capa que se mezcla (blendLayer). */
  readonly dim: (Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image)[];
  x: number;
  y: number;
  visible: boolean;
}

const DEPTH = MENU_DEPTH + 30;

/** Lo que mueve la escena: capas, sprites y tareas, fotograma a fotograma, como en la consola. */
class SceneRuntime {
  readonly objects: { destroy(): void }[] = [];
  readonly sprites: RSprite[] = [];
  readonly tasks = new Set<() => void>();
  /** Fundido normal (BeginNormalPaletteFade a o desde negro): y de 0 a 16. */
  fade = { y: 0, target: 0, delay: 0, counter: 0, active: false };
  /** BlendPalettes / BlendPalettesGradually: los fondos hacia blanco y los sprites hacia negro (0..16). */
  bgWhite = 0;
  objBlack = 0;
  private readonly fadeRect: Phaser.GameObjects.Rectangle;
  /** Las copias blancas de los fondos (su alpha es la mezcla con blanco). */
  private readonly whites: (Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image)[] = [];

  constructor(readonly ctx: MenuContext) {
    const { scene } = ctx;
    this.fadeRect = scene.add.rectangle(0, 0, W, H, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(DEPTH + 900).setAlpha(0);
    this.objects.push(this.fadeRect);
  }

  /** Profundidad de una capa o sprite de prioridad `p` (0 delante, 3 detrás): los sprites van sobre los fondos de su prioridad. */
  depthOf(priority: number, sprite = false, sub = 0): number {
    return DEPTH + (3 - priority) * 100 + (sprite ? 50 + (255 - sub) / 10 : 0);
  }

  /** Pone el color del fondo de todo. */
  backdrop(color: number): void {
    this.objects.push(this.ctx.scene.add.rectangle(0, 0, W, H, color).setOrigin(0).setScrollFactor(0).setDepth(DEPTH - 10));
  }

  /** Bandas negras arriba y abajo (SetWindowsHideVertBorders: solo se ve de la línea 24 a la 136). */
  letterbox(): void {
    const { scene } = this.ctx;
    for (const [y, h] of [[0, 24], [H - 24, 24]] as const) {
      this.objects.push(scene.add.rectangle(0, y, W, h, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(DEPTH + 800));
    }
  }

  /** Un fondo de texto (256×256 que se repite) de prioridad `priority`; `bands` lo parte en franjas horizontales. */
  textLayer(name: string, priority: number, bands: readonly (readonly [y: number, h: number])[] = [[0, H]]): Layer {
    const { scene } = this.ctx;
    const key = textureKey(`${DIR}/${name}.png`);
    const layer: Layer = { objects: [], base: [], white: [], dim: [], x: 0, y: 0, visible: true };
    for (const [y, h] of bands) {
      const base = scene.add.tileSprite(0, y, W, h, key).setOrigin(0).setScrollFactor(0).setDepth(this.depthOf(priority));
      const white = scene.add.tileSprite(0, y, W, h, key).setOrigin(0).setScrollFactor(0).setDepth(this.depthOf(priority) + 1).setTintFill(0xffffff).setAlpha(0);
      layer.base.push(base);
      layer.white.push(white);
      this.whites.push(white);
      this.objects.push(base, white);
    }
    return layer;
  }

  /** Un fondo afín (no se repite): centro de la textura (sx, sy) en el punto de pantalla (dx, dy), a escala 256/param. */
  affineLayer(name: string, priority: number): Layer {
    const { scene } = this.ctx;
    const key = textureKey(`${DIR}/${name}.png`);
    const base = scene.add.image(0, 0, key).setScrollFactor(0).setDepth(this.depthOf(priority));
    const white = scene.add.image(0, 0, key).setScrollFactor(0).setDepth(this.depthOf(priority) + 1).setTintFill(0xffffff).setAlpha(0);
    this.objects.push(base, white);
    this.whites.push(white);
    return { objects: [], base: [base], white: [white], dim: [], x: 0, y: 0, visible: true };
  }

  /** SetBgAffine(bg, srcX << 8, srcY << 8, dispX, dispY, scale, scale, 0). */
  setAffine(layer: Layer, srcX: number, srcY: number, dispX: number, dispY: number, scaleParam: number): void {
    const zoom = 256 / Math.max(1, scaleParam);
    for (const img of [...layer.base, ...layer.white] as Phaser.GameObjects.Image[]) {
      img.setOrigin(srcX / img.width, srcY / img.height).setPosition(dispX, dispY).setScale(zoom);
    }
  }

  /** Recoloca los fondos de texto (BGnHOFS / BGnVOFS: lo que se ve empieza en (x, y) del mapa). */
  scrollLayer(layer: Layer, bands?: readonly number[]): void {
    layer.base.forEach((b, i) => {
      if (!(b instanceof Phaser.GameObjects.TileSprite)) return;
      const bandX = bands?.[i] ?? layer.x;
      b.tilePositionX = bandX;
      b.tilePositionY = layer.y + b.y;
      const w = layer.white[i] as Phaser.GameObjects.TileSprite;
      w.tilePositionX = b.tilePositionX;
      w.tilePositionY = b.tilePositionY;
      (layer.dim[i] as Phaser.GameObjects.TileSprite | undefined)?.setTilePosition(b.tilePositionX, b.tilePositionY);
    });
  }

  /**
   * BLDALPHA: la capa se mezcla con lo de debajo, capa · eva/16 + debajo · evb/16. Donde la capa tiene dibujo, una copia negra
   * oscurece lo de debajo (1 - evb/16) y la capa se suma encima con eva/16.
   */
  blendLayer(layer: Layer, eva: number, evb: number): void {
    if (layer.dim.length === 0) {
      for (const b of layer.base as Phaser.GameObjects.TileSprite[]) {
        const dim = this.ctx.scene.add.tileSprite(b.x, b.y, b.width, b.height, b.texture.key).setOrigin(0).setScrollFactor(0).setDepth(b.depth - 0.5).setTintFill(0);
        dim.setTilePosition(b.tilePositionX, b.tilePositionY);
        layer.dim.push(dim);
        this.objects.push(dim);
      }
      for (const b of layer.base) b.setBlendMode(Phaser.BlendModes.ADD);
    }
    for (const b of layer.base) b.setAlpha(Math.min(16, eva) / 16);
    for (const d of layer.dim) d.setAlpha(1 - Math.min(16, evb) / 16);
  }

  /** Enseña o esconde una capa. */
  setLayerVisible(layer: Layer, visible: boolean): void {
    layer.visible = visible;
    for (const o of [...layer.base, ...layer.white, ...layer.dim]) o.setVisible(visible);
  }

  /** Recorta las capas a las líneas [from, to) (las ventanas y el HBlank que revela la luz). */
  cropLayer(layer: Layer, from: number, to: number): void {
    for (const o of [...layer.base, ...layer.white, ...layer.dim] as Phaser.GameObjects.TileSprite[]) {
      const top = Math.max(0, from - o.y);
      o.setCrop(0, top, W, Math.max(0, to - o.y - top));
    }
  }

  /** CreateSprite: un sprite de w×h píxeles de la hoja `sheet` en (x, y) con sus animaciones. */
  sprite(sheet: string, w: number, h: number, x: number, y: number, anims: readonly Anim[], sub = 0, priority = 2): RSprite {
    const img = this.ctx.scene.add.image(0, 0, '__DEFAULT').setScrollFactor(0);
    const s: RSprite = {
      img, sheet, w, h, x, y, x2: 0, y2: 0, anims, animNum: 0, animCmdIndex: 0, animDelayCounter: 0, priority, sub, hFlip: false,
      scale: 1, alpha: 1, callback: null, data: new Array(16).fill(0), dead: false,
    };
    this.objects.push(img);
    this.sprites.push(s);
    this.startAnim(s, 0);
    return s;
  }

  /** Empieza una animación de un sprite (StartSpriteAnim). */
  startAnim(s: RSprite, animNum: number): void {
    s.animNum = animNum;
    s.animCmdIndex = 0;
    const cmd = s.anims[animNum]?.frames[0];
    s.animDelayCounter = cmd ? Math.max(0, cmd[1] - 1) : 0;
    this.setFrame(s);
  }

  /** El fotograma: w×h píxeles con los tiles seguidos a partir del tile de la animación (OBJ en modo 1D). */
  private setFrame(s: RSprite): void {
    const tile = s.anims[s.animNum]?.frames[s.animCmdIndex]?.[0] ?? 0;
    const key = `ray:${s.sheet}:${tile}:${s.w}x${s.h}`;
    const { scene } = this.ctx;
    if (!scene.textures.exists(key)) {
      const src = scene.textures.get(textureKey(`${DIR}/${s.sheet}.png`)).getSourceImage() as HTMLImageElement;
      const canvas = scene.textures.createCanvas(key, s.w, s.h);
      const c2d = canvas?.getContext();
      if (canvas && c2d) {
        const perRow = src.width / 8;
        const tw = s.w / 8;
        for (let i = 0; i < tw * (s.h / 8); i++) {
          const t = tile + i;
          c2d.drawImage(src, (t % perRow) * 8, Math.floor(t / perRow) * 8, 8, 8, (i % tw) * 8, Math.floor(i / tw) * 8, 8, 8);
        }
        canvas.refresh();
      }
    }
    s.img.setTexture(key);
  }

  /** Quita un sprite (DestroySprite). */
  destroySprite(s: RSprite): void {
    s.dead = true;
    s.img.setVisible(false);
  }

  /** BeginNormalPaletteFade(PALETTES_ALL, delay, from, to, RGB_BLACK). */
  beginFade(delay: number, from: number, to: number): void {
    this.fade = { y: from, target: to, delay, counter: delay, active: true };
  }

  /** BlendPalettesGradually: fondos (blanco) u objetos (negro) del coeficiente `from` a `to`, un paso cada delay+1. */
  blendGradually(target: 'bg' | 'obj', delay: number, from: number, to: number): void {
    let coeff = from;
    let timer = 0;
    const step = from < to ? 1 : -1;
    const apply = (): void => {
      if (target === 'bg') this.bgWhite = coeff;
      else this.objBlack = coeff;
    };
    const task = (): void => {
      if (++timer <= delay) return;
      timer = 0;
      apply();
      if (coeff === to) {
        this.tasks.delete(task);
        return;
      }
      coeff += step;
      if ((step > 0 && coeff > to) || (step < 0 && coeff < to)) coeff = to;
    };
    this.tasks.add(task);
    task();
  }

  /** Un fotograma: tareas, sprites (callbacks y animaciones), fundido y dibujo. */
  async frame(): Promise<void> {
    for (const t of [...this.tasks]) t();
    for (const s of this.sprites) {
      if (s.dead) continue;
      s.callback?.(s);
      this.animate(s);
    }
    this.updateFade();
    this.draw();
    await new Promise<void>((resolve) => this.ctx.scene.time.delayedCall(FRAME_MS, resolve));
  }

  /** Espera ese número de fotogramas. */
  async frames(n: number): Promise<void> {
    for (let i = 0; i < n; i++) await this.frame();
  }

  /** Espera a que acabe el fundido. */
  async waitFade(): Promise<void> {
    while (this.fade.active) await this.frame();
  }

  /** Un fotograma de la animación de un sprite. */
  private animate(s: RSprite): void {
    const anim = s.anims[s.animNum];
    if (!anim) return;
    if (s.animDelayCounter > 0) {
      s.animDelayCounter--;
      return;
    }
    let next = s.animCmdIndex + 1;
    if (next >= anim.frames.length) {
      if (!anim.loop) return;
      next = 0;
    }
    s.animCmdIndex = next;
    s.animDelayCounter = Math.max(0, (anim.frames[next]?.[1] ?? 1) - 1);
    this.setFrame(s);
  }

  /** UpdateNormalPaletteFade: la y cambia de 2 en 2 cada delay+1 fotogramas. */
  private updateFade(): void {
    const f = this.fade;
    if (!f.active) return;
    if (f.counter < f.delay) {
      f.counter++;
      return;
    }
    f.counter = 0;
    if (f.y === f.target) {
      f.active = false;
      return;
    }
    f.y = f.y < f.target ? Math.min(f.target, f.y + 2) : Math.max(f.target, f.y - 2);
  }

  /** Lleva a la pantalla las posiciones y las mezclas de este fotograma. */
  private draw(): void {
    this.fadeRect.setAlpha(this.fade.y / 16);
    for (const o of this.whites) o.setAlpha(this.bgWhite / 16);
    const gray = Math.round(255 * (1 - this.objBlack / 16));
    for (const s of this.sprites) {
      if (s.dead) continue;
      s.img
        .setPosition(Math.round(s.x + s.x2), Math.round(s.y + s.y2))
        .setDepth(this.depthOf(s.priority, true, s.sub))
        .setFlipX(s.hFlip)
        .setScale(s.scale)
        .setAlpha(s.alpha)
        .setTint(gray << 16 | gray << 8 | gray);
    }
  }

  /** Quita todo lo de la escena. */
  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.tasks.clear();
  }
}

/** Una animación de un solo dibujo. */
const once = (tile: number): Anim => ({ frames: [[tile, 1]], loop: false });
/** Una animación que se repite. */
const loop = (...frames: Cmd[]): Anim => ({ frames, loop: true });

// ---- RAY_ANIM_DUO_FIGHT_PRE / RAY_ANIM_DUO_FIGHT ------------------------------------------------------------------

/** Las animaciones de Groudon; `d`, lo que dura cada dibujo. */
const groudonAnims = (d: number): Anim[] => [loop([0, d], [64, d], [128, d], [64, d]), loop([192, d], [256, d], [320, d], [256, d])];
/** Las animaciones de Kyogre; `d`, lo que dura cada dibujo. */
const kyogreAnims = (d: number): Anim[] => [
  once(0), once(8), once(16), once(24), once(32), once(40),
  loop([48, d], [64, d], [80, d], [64, d]), loop([56, d], [72, d], [88, d], [72, d]), loop([96, d], [104, d], [112, d], [104, d]),
];

/** La pelea de Groudon y Kyogre (RAY_ANIM_DUO_FIGHT). `pre`: la corta, sin Rayquaza. */
const duoFight = async (rt: SceneRuntime, pre: boolean): Promise<void> => {
  const { ctx } = rt;
  // BG1 (prioridad 2): nubes del fondo partidas en las franjas del efecto de scanlines (líneas 24 a 91).
  const bands: (readonly [number, number])[] = [[0, 24], [24, 24], [48, 16], [64, 12], [76, 8], [84, 4], [88, 4], [92, 68]];
  const bg1 = rt.textLayer('duo_bg1', 2, bands);
  const bg2 = rt.textLayer('duo_bg2', 1);
  const bg0 = rt.textLayer('duo_bg0', 0);
  const d = pre ? 30 : 20;
  const kd = pre ? 36 : 24;
  const dx = pre ? 0 : 10;
  // Groudon: cabeza, cuerpo, hombro y garra.
  const gHead = rt.sprite('duo_groudon', 64, 64, 88 + dx, 72, groudonAnims(d), 3);
  const gBody = rt.sprite('duo_groudon', 64, 64, 56 + dx, 104, groudonAnims(d), 3);
  const gShoulder = rt.sprite('duo_groudon_shoulder', 32, 32, 75 + dx, 101, [once(0)], 0);
  const gClaw = rt.sprite('duo_groudon_claw', 64, 32, 109 + dx, 114, [once(0)], 1);
  rt.startAnim(gBody, 1);
  const groudon = [gHead, gBody, gShoulder, gClaw];
  // Kyogre: 10 piezas de 32×16 y las dos aletas.
  const k = (x: number, y: number, anim: number, sub: number): ReturnType<SceneRuntime['sprite']> => {
    const s = rt.sprite('duo_kyogre', 32, 16, x - dx, y, kyogreAnims(kd), sub);
    rt.startAnim(s, anim);
    return s;
  };
  const kMain = k(136, 96, 0, 1);
  const kyogre = [
    kMain, k(168, 96, 1, 1), k(136, 112, 2, 1), k(168, 112, 3, 1), k(136, 128, 4, 1), k(168, 128, 5, 1), k(104, 128, 6, 2), k(136, 128, 7, 2), k(184, 128, 8, 0),
  ];
  const pectoral = rt.sprite('duo_kyogre_pectoral_fin', 16, 8, 208 - dx, 132, [loop([0, kd], [2, kd], [4, kd], [2, kd])], 0);
  const dorsal = rt.sprite('duo_kyogre_dorsal_fin', 32, 32, 200 - dx, 120, [once(0)], 1);
  kyogre.push(pectoral, dorsal);
  // SpriteCB_DuoFight(Pre)_Groudon / _Kyogre: se acercan un píxel cada 32 (o cada 8) fotogramas y se mecen.
  const mask = pre ? 0x1f : 0xf;
  let gTimer = 0;
  let kTimer = 0;
  gHead.callback = (s) => {
    gTimer = (gTimer + 1) & mask;
    const move = pre ? gTimer === 0 : (gTimer & 7) === 0;
    if (move && s.x !== 72) for (const p of groudon) p.x--;
    const off = [[0, 0, 0, 0], [-1, 0, -1, 0], [-1, 1, -2, 1], [-1, 0, -1, 0]][s.animCmdIndex] ?? [0, 0, 0, 0];
    gShoulder.x2 = off[0]!;
    gShoulder.y2 = off[1]!;
    gClaw.x2 = off[2]!;
    gClaw.y2 = off[3]!;
  };
  // Las piezas de Kyogre en el orden de su data[]: la pectoral izquierda (104,128) marca el balanceo.
  const swayRef = kyogre[6]!;
  kMain.callback = (s) => {
    kTimer = (kTimer + 1) & mask;
    const move = pre ? kTimer === 0 : (kTimer & 7) === 0;
    if (move && s.x !== 152) for (const p of kyogre) p.x++;
    const idx = swayRef.animCmdIndex;
    const y2 = idx === 0 ? 0 : idx === 2 ? 2 : 1;
    // En el caso 2 el original no mueve todas las piezas (se queda con el valor anterior).
    const moved = idx === 2 ? [kMain, kyogre[1], kyogre[2], kyogre[3], kyogre[4], kyogre[5], kyogre[6], dorsal] : kyogre;
    for (const p of moved) if (p) p.y2 = y2;
  };
  // Task_DuoFight_AnimateClouds: cada franja de nubes avanza a su velocidad (8.8 en coma fija).
  const speeds = pre ? [448, 384, 320, 256, 192, 128] : [768, 640, 512, 384, 256, 128];
  const acc = [0, 0, 0, 0, 0, 0];
  let scanlines = true;
  const clouds = (): void => {
    const hofs = acc.map((a) => a >> 8);
    rt.scrollLayer(bg1, scanlines ? [0, hofs[0]!, hofs[1]!, hofs[2]!, hofs[3]!, hofs[4]!, hofs[5]!, 0] : [0, 0, 0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < 6; i++) acc[i] = (acc[i]! + speeds[i]!) & 0xffff;
  };
  rt.tasks.add(clouds);
  // DuoFight_AnimateRain: la lluvia (BG2) avanza 4 a la derecha y sube 8.
  const rain = (): void => {
    bg2.x = (bg2.x + 4) & 0xff;
    bg2.y = (bg2.y - 8) & 0xff;
    rt.scrollLayer(bg2);
  };
  rt.scrollLayer(bg0);
  if (!pre) ctx.audio?.stopMusic();
  rt.beginFade(0, 16, 0);
  ctx.audio?.playSound('se_downpour');
  const lightning1 = (): void => {
    ctx.audio?.playSound('se_thunder');
    rt.blendGradually('bg', 0, 16, 0);
    rt.blendGradually('obj', 0, 16, 0);
  };
  const lightning2 = (): void => {
    ctx.audio?.playSound('se_thunder');
    rt.blendGradually('bg', 0, 16, 16);
    rt.blendGradually('obj', 0, 16, 16);
  };
  const lightningLong = (): void => {
    rt.blendGradually('bg', 4, 16, 0);
    rt.blendGradually('obj', 4, 16, 0);
  };
  let timer = 0;
  let panTimer = -1;
  for (;;) {
    rain();
    if (!rt.fade.active) {
      if (pre) {
        if (timer === 64) lightning1();
        else if (timer === 144) lightning2();
        else if (timer === 148) lightningLong();
        else if (timer === 328) break;
      } else {
        if (timer === 32 || timer === 112) lightning1();
        else if (timer === 216) lightning2();
        else if (timer === 220) lightningLong();
        else if (timer === 412) break;
        else if (timer === 380) {
          // DuoFight_PanOffScene: la cámara sube (los dos bajan 8 píxeles por fotograma y las nubes bajan) y la
          // lluvia se funde.
          scanlines = false;
          panTimer = 0;
        }
      }
      timer++;
    }
    if (panTimer >= 0) {
      // DuoFight_SlideGroudonDown / DuoFight_SlideKyogreDown.
      if (gHead.y <= H) for (const p of groudon) p.y += 8;
      if (kMain.y <= H) for (const p of kyogre) p.y += 8;
      bg1.y = (bg1.y - 4) & 0xff;
      if (panTimer !== 16) {
        panTimer++;
        for (const o of bg2.base) o.setAlpha((16 - panTimer) / 16);
      }
    }
    await rt.frame();
  }
  // DuoFightEnd: deja de llover y se funde a negro.
  ctx.audio?.playSound('se_downpour_stop');
  rt.beginFade(pre ? 0 : 2, 0, 16);
  while (rt.fade.active) {
    rain();
    await rt.frame();
  }
};

// ---- RAY_ANIM_TAKES_FLIGHT ----------------------------------------------------------------------------------------

/** sTakesFlight_SmokeCoords. */
const SMOKE: readonly (readonly [number, number])[] = [[-1, 5], [-3, -4], [5, -3], [-7, 2], [-9, -1], [1, -5], [3, 4], [-5, 3], [7, -2], [9, 1]];

/** Rayquaza echa a volar (RAY_ANIM_TAKES_FLIGHT). */
const takesFlight = async (rt: SceneRuntime): Promise<void> => {
  const { ctx } = rt;
  ctx.audio?.playMusic('mus_rayquaza_appears');
  const bg1 = rt.textLayer('flight_bg1', 2);
  const ray = rt.affineLayer('flight_rayquaza', 1);
  const bg0 = rt.textLayer('flight_bg0', 0);
  rt.scrollLayer(bg1);
  rt.scrollLayer(bg0);
  rt.fade = { y: 16, target: 16, delay: 0, counter: 0, active: false };
  // Task_TakesFlight_CreateSmoke: una nube de humo cada 4 fotogramas (10), semitransparente (BLDALPHA 8/8), que
  // se agranda (escala afín 192 -> 640 en 14 fotogramas) y se aleja de su punto; cada 16 fotogramas vuelve a empezar.
  let smokeId = 0;
  let smokeTimer = 0;
  const createSmoke = (): void => {
    if ((smokeTimer & 3) === 0) {
      const [cx, cy] = SMOKE[smokeId]!;
      const s = rt.sprite('flight_smoke', 32, 16, cx * 4 + 120, cy * 4 + 80, [once(0)], 0, 2);
      s.alpha = 0.5;
      let t = 0;
      let affine = 0;
      let xs = 256;
      s.callback = (sp) => {
        if (t === 0) {
          sp.x2 = 0;
          sp.y2 = 0;
        } else {
          sp.x2 += cx;
          sp.y2 += cy;
        }
        t = (t + 1) & 0xf;
        // sAffineAnim_TakesFlight_Smoke: -64 (1 fotograma), +32 (14), y vuelta a 256.
        if (affine === 0) xs -= 64;
        else if (affine <= 14) xs += 32;
        else xs = 256;
        affine = (affine + 1) % 16;
        sp.scale = xs / 256;
      };
      if (smokeId === SMOKE.length - 1) {
        rt.tasks.delete(createSmoke);
        return;
      }
      smokeId++;
    }
    smokeTimer++;
  };
  rt.tasks.add(createSmoke);
  let state = 0;
  let timer = 0;
  let scale = 0;
  let scaleSpeed = 0;
  let yCoord = 0;
  let ySpeed = 0;
  let yOffset = 0;
  let yOffsetDir = 0;
  rt.setAffine(ray, 120, 24, 120, 32, 1);
  rt.setLayerVisible(ray, false);
  for (;;) {
    if (state === 0) {
      if (timer === 8) {
        rt.beginFade(0, 16, 0);
        scale = 0;
        scaleSpeed = 30;
        yCoord = 0;
        ySpeed = 7;
        timer = 0;
        state++;
        rt.setLayerVisible(ray, true);
      } else timer++;
    } else if (state === 1) {
      scale += scaleSpeed;
      yCoord += ySpeed;
      if (scaleSpeed > 3) scaleSpeed -= 3;
      if (ySpeed !== 0) ySpeed--;
      if (scale > 255) {
        scale = 256;
        scaleSpeed = 0;
        yOffset = 12;
        yOffsetDir = -1;
        timer = 0;
        state++;
      }
      rt.setAffine(ray, 120, 24, 120, yCoord + 32, scale);
    } else if (state === 2) {
      timer++;
      rt.setAffine(ray, 120, 24, 120, yCoord + 32 + (yOffset >> 2), scale);
      yOffset += yOffsetDir;
      if (yOffset === 12 || yOffset === -12) {
        yOffsetDir *= -1;
        if (timer > 295) {
          state++;
          rt.beginFade(6, 0, 16);
        }
      }
    } else {
      scale += 16;
      rt.setAffine(ray, 120, 24, 120, yCoord + 32, scale);
      if (!rt.fade.active) break;
    }
    await rt.frame();
  }
};

// ---- RAY_ANIM_DESCENDS --------------------------------------------------------------------------------------------

/** Rayquaza baja del cielo (RAY_ANIM_DESCENDS). */
const descends = async (rt: SceneRuntime): Promise<void> => {
  // El color 0 de la paleta es blanco (el cielo detrás de todo).
  rt.backdrop(0xffffff);
  const bg3 = rt.textLayer('descends_bg3', 3);
  const bg1 = rt.textLayer('descends_bg1', 1);
  const light = rt.textLayer('descends_light', 0);
  for (const l of [bg3, bg1, light]) rt.scrollLayer(l);
  // BLDALPHA: la luz (BG0) solo se ve en las líneas ya reveladas (HBlankCB_RayDescends: 8/16 de luz y 13/16 de lo de debajo).
  rt.blendLayer(light, 8, 13);
  rt.cropLayer(light, 24, 24);
  rt.fade = { y: 16, target: 16, delay: 0, counter: 0, active: false };
  let revealed = -1;
  const reveal = (): void => {
    if (revealed < 0) return;
    if (revealed <= 0x1fff) revealed += revealed <= 39 ? 4 : revealed <= 79 ? 2 : 1;
    rt.cropLayer(light, 24, Math.min(136, 24 + revealed + 1));
  };
  rt.tasks.add(reveal);
  let state = 0;
  let timer = 0;
  for (;;) {
    if (state === 0) {
      if (timer === 8) {
        rt.beginFade(0, 16, 0);
        timer = 0;
        state++;
      } else timer++;
    } else if (state === 1) {
      if (!rt.fade.active) {
        if (timer === 10) {
          timer = 0;
          state++;
          revealed = 0;
        } else timer++;
      }
    } else if (state === 2) {
      if (timer === 80) {
        timer = 0;
        state++;
        // CreateDescendsRayquazaSprite: Rayquaza y su cola detrás de las nubes (prioridad 3).
        const ray = rt.sprite('descends_rayquaza', 64, 64, 160, 0, [loop([0, 32], [64, 32])], 0, 3);
        const tail = rt.sprite('descends_rayquaza_tail', 16, 32, 184, -48, [loop([0, 32], [8, 32])], 0, 3);
        let t = 0;
        let xp = 12;
        let yp = 8;
        const periods: Readonly<Record<number, readonly [number, number]>> = { 0: [12, 8], 256: [9, 7], 268: [8, 6], 280: [7, 5], 292: [6, 4], 304: [5, 3], 320: [4, 2] };
        ray.callback = (s) => {
          const p = periods[t];
          if (p) [xp, yp] = p;
          if (t % xp === 0) {
            s.x2--;
            tail.x2--;
          }
          if (t % yp === 0) {
            s.y2++;
            tail.y2++;
          }
          t++;
        };
      } else timer++;
    } else if (state === 3) {
      if (++timer === 368) {
        timer = 0;
        state++;
      }
    } else {
      rt.beginFade(0, 0, 16);
      await rt.waitFade();
      break;
    }
    await rt.frame();
  }
};

// ---- RAY_ANIM_CHARGES ---------------------------------------------------------------------------------------------

/** Rayquaza carga contra los dos (RAY_ANIM_CHARGES). */
const charges = async (rt: SceneRuntime): Promise<void> => {
  const { ctx } = rt;
  rt.backdrop(0x000000);
  const bg3 = rt.textLayer('charges_bg', 3);
  const bg2 = rt.textLayer('charges_streaks', 2);
  const bg1 = rt.textLayer('charges_rayquaza', 1);
  const bg0 = rt.textLayer('charges_orbs', 0);
  rt.scrollLayer(bg3);
  rt.letterbox();
  rt.fade = { y: 16, target: 16, delay: 0, counter: 0, active: false };
  // RayCharges_AnimateBg: BG2 4 píxeles y BG0 8 píxeles por fotograma en diagonal.
  const animateBg = (): void => {
    bg2.x = (bg2.x - 4) & 0xff;
    bg2.y = (bg2.y + 4) & 0xff;
    bg0.x = (bg0.x - 8) & 0xff;
    bg0.y = (bg0.y + 8) & 0xff;
    rt.scrollLayer(bg2);
    rt.scrollLayer(bg0);
  };
  // Task_RayCharges_ShakeRayquaza: cada 4 fotogramas, un desplazamiento al azar de -4 a 3.
  let shakeTimer = 0;
  const shake = (): void => {
    if ((shakeTimer & 3) === 0) {
      bg1.x = Math.floor(Math.random() * 8) - 4;
      bg1.y = Math.floor(Math.random() * 8) - 4;
      rt.scrollLayer(bg1);
    }
    shakeTimer++;
  };
  rt.tasks.add(shake);
  let flyState = 0;
  let offset = 0;
  let dir = 0;
  const flyOff = (): void => {
    if (flyState === 0) {
      bg1.x = 0;
      bg1.y = 0;
      flyState++;
      offset = 10;
      dir = -1;
    } else {
      bg1.x -= offset;
      bg1.y += offset;
      offset += dir;
      if (offset === -10) dir *= -1;
    }
    rt.scrollLayer(bg1);
  };
  let state = 0;
  let timer = 0;
  let soundTimer = 0;
  for (;;) {
    animateBg();
    if ((soundTimer & 7) === 0 && state <= 1 && timer <= 89) ctx.audio?.playSound('se_intro_blast');
    soundTimer++;
    if (state === 0) {
      if (timer === 8) {
        rt.beginFade(0, 16, 0);
        timer = 0;
        state++;
      } else timer++;
    } else if (state === 1) {
      if (timer === 127) {
        timer = 0;
        state++;
        rt.tasks.delete(shake);
        rt.tasks.add(flyOff);
      } else timer++;
    } else if (state === 2) {
      if (timer === 12) {
        timer = 0;
        state++;
      } else timer++;
    } else {
      rt.beginFade(0, 0, 16);
      while (rt.fade.active) {
        animateBg();
        await rt.frame();
      }
      break;
    }
    await rt.frame();
  }
};

// ---- RAY_ANIM_CHASES_AWAY -----------------------------------------------------------------------------------------

/** Rayquaza los separa y se van (RAY_ANIM_CHASES_AWAY). */
const chasesAway = async (rt: SceneRuntime): Promise<void> => {
  const { ctx } = rt;
  rt.backdrop(0x000000);
  const bg1 = rt.textLayer('chase_bg', 2);
  const light = rt.textLayer('chase_light', 1);
  const ring = rt.affineLayer('chase_ring', 0);
  rt.scrollLayer(bg1);
  rt.scrollLayer(light);
  rt.setLayerVisible(ring, false);
  rt.letterbox();
  rt.fade = { y: 16, target: 16, delay: 0, counter: 0, active: false };
  // Task_ChasesAway_AnimateBg: la luz parpadea (BLDALPHA de 9/14 a 12/11) cada 16 fotogramas.
  let bgTimer = 0;
  let hi = 0;
  let lo = 0;
  let hiDir = 1;
  let loDir = 1;
  const applyLight = (): void => {
    rt.blendLayer(light, lo + 9, hi + 14);
  };
  applyLight();
  rt.tasks.add(() => {
    if ((bgTimer & 0xf) === 0) {
      applyLight();
      hi -= hiDir;
      lo += loDir;
      if (hi === -3 || hi === 0) hiDir *= -1;
      if (lo === 3 || lo === 0) loDir *= -1;
    }
    bgTimer++;
  });

  const groudonAnimsChase: Anim[] = [once(0), loop([0, 48], [64, 32], [0, 48], [128, 32])];
  const kyogreChase: Anim[] = [once(0), once(16), once(32)];
  const rayAnims: Anim[] = [once(0), once(64), once(128), once(192)];
  const rayTailAnims: Anim[] = [once(0), once(16), once(32), once(48)];
  let groudon: RSprite | null = null;
  let groudonTail: RSprite | null = null;
  let kyogre: RSprite[] = [];
  let rayquaza: RSprite | null = null;
  let rayFloating = false;
  const createTrio = (): void => {
    groudon = rt.sprite('chase_groudon', 64, 64, 64, 120, groudonAnimsChase, 0, 1);
    groudonTail = rt.sprite('chase_groudon_tail', 16, 16, 16, 130, [once(0)], 0, 1);
    kyogre = [160, 192, 224].map((x, i) => {
      const s = rt.sprite('chase_kyogre', 32, 32, x, 128, kyogreChase, 1, 1);
      rt.startAnim(s, i);
      return s;
    });
    const ray = rt.sprite('chase_rayquaza', 64, 64, 120, -65, rayAnims, 0, 1);
    const tail = rt.sprite('chase_rayquaza_tail', 32, 32, 120, -113, rayTailAnims, 0, 1);
    rayquaza = ray;
    let yOffset = 0;
    let yOffsetDir = 0;
    let floatTimer = 0;
    let tailDelay = 0;
    let tailPeak = 0;
    let t = 0;
    const setAnim = (anim: number, x: number, y: number): void => {
      tail.x = ray.x + x;
      tail.y = ray.y + y;
      tail.x2 = ray.x2;
      tail.y2 = ray.y2;
      rt.startAnim(ray, anim);
      rt.startAnim(tail, anim);
    };
    // SpriteCB_ChasesAway_RayquazaFloat.
    const float = (): void => {
      if (!(floatTimer & tailDelay)) {
        ray.y2 += yOffset;
        tail.y2 += yOffset;
        yOffset += yOffsetDir;
        if (yOffset >= tailPeak || yOffset <= -tailPeak) {
          if (yOffset > tailPeak) yOffset = tailPeak;
          else if (yOffset < -tailPeak) yOffset = -tailPeak;
          yOffsetDir *= -1;
        }
      }
      floatTimer++;
    };
    // SpriteCB_ChasesAway_Rayquaza: baja, flota, grita (anillos) y empuja a los dos.
    ray.callback = (s) => {
      const frame = t;
      if (frame <= 64) {
        s.y2 += 2;
        tail.y2 += 2;
        if (t === 64) {
          setAnim(1, 0, -48);
          yOffset = 5;
          yOffsetDir = -1;
          tailDelay = 3;
          tailPeak = 5;
        }
      } else if (frame <= 111) {
        float();
        if (yOffset === 0) ctx.audio?.playSound('se_mugshot');
        if (yOffset === -3) setAnim(2, 48, 16);
      } else if (frame === 112) {
        tailDelay = 7;
        tailPeak = 3;
        float();
      } else if (frame <= 327) {
        float();
      } else if (frame === 328) {
        float();
        setAnim(3, 48, 16);
        s.x2 = 1;
        tail.x2 = 1;
        void ctx.audio?.playCry('rayquaza');
        startRing();
      } else if (frame === 376) {
        s.x2 = 0;
        tail.x2 = 0;
        float();
        setAnim(2, 48, 16);
        s.callback = () => float();
        rayFloating = true;
        return;
      } else if (frame === 352) {
        pushBack();
      }
      if (t > 328 && (t & 1) === 0) {
        s.x2 *= -1;
        tail.x2 = s.x2;
      }
      t++;
    };
  };
  // Task_ChasesAway_AnimateRing: dos anillos que crecen desde (120, 64).
  const startRing = (): void => {
    let state = 0;
    let scale = 0;
    let rings = 0;
    let scaleTimer = 0;
    let scaleSpeed = 0;
    let soundTimer = 0;
    const task = (): void => {
      if (state === 0) {
        rt.setAffine(ring, 64, 64, 120, 64, 256);
        rt.setLayerVisible(ring, true);
        scaleSpeed = 16;
        state++;
      } else if (state === 1) {
        if (soundTimer === 8) ctx.audio?.playSound('se_sliding_door');
        if (rings === 2) state++;
        else {
          scale += scaleSpeed;
          soundTimer++;
          if (scaleTimer % 3 === 0 && scaleSpeed !== 4) scaleSpeed -= 2;
          scaleTimer++;
          rt.setAffine(ring, 64, 64, 120, 64, 256 - scale);
          if (scale > 255) {
            scale = 0;
            scaleTimer = 0;
            soundTimer = 0;
            scaleSpeed = 16;
            rings++;
          }
        }
      } else {
        rt.setLayerVisible(ring, false);
        rt.tasks.delete(task);
      }
    };
    rt.tasks.add(task);
  };
  // ChasesAway_PushDuoBack / SpriteCB_ChasesAway_DuoRingPush.
  const pushBack = (): void => {
    const push = (main: RSprite, parts: readonly RSprite[], sign: number): void => {
      let timer = 0;
      let decel = 0;
      let speed = 4;
      main.callback = () => {
        if ((timer & 7) === 0) {
          for (const p of [main, ...parts]) p.x += sign * speed;
          decel++;
          speed -= decel;
          if (decel === 3) {
            main.callback = null;
            return;
          }
        }
        timer++;
      };
    };
    if (groudon && groudonTail) push(groudon, [groudonTail], -1);
    const [k0, k1, k2] = kyogre;
    if (k0 && k1 && k2) push(k0, [k1, k2], 1);
  };
  const groudonLeave = (): void => {
    const g = groudon;
    const tail = groudonTail;
    if (!g || !tail) return;
    rt.startAnim(g, 1);
    // SpriteCB_ChasesAway_GroudonLeave: retrocede con las patas y la cola sube y baja.
    g.callback = (s) => {
      if (s.animCmdIndex === 0 || s.animCmdIndex === 2) {
        if (s.animDelayCounter % 12 === 0) {
          s.x -= 2;
          tail.x -= 2;
        }
        tail.y2 = 0;
      } else {
        tail.y2 = -2;
        if ((s.animDelayCounter & 15) === 0) {
          s.y++;
          tail.y++;
        }
      }
    };
  };
  const kyogreLeave = (): void => {
    for (const s of kyogre) {
      const data = { t: 0, sink: 0, depth: 0 };
      s.callback = (sp) => {
        if ((data.t & 3) === 0) sp.x2 = sp.x2 === 1 ? -1 : 1;
        if (data.sink === 128) {
          rt.sprite('chase_kyogre_splash', 32, 8, 152, 132, [loop([0, 8], [4, 8], [8, 8], [12, 8], [16, 8], [20, 8])], 0, 1);
          const right = rt.sprite('chase_kyogre_splash', 32, 8, 224, 132, [loop([0, 8], [4, 8], [8, 8], [12, 8], [16, 8], [20, 8])], 0, 1);
          right.hFlip = true;
          data.sink++;
        }
        if (data.sink > 127) {
          if (sp.y2 !== 32) {
            data.depth++;
            sp.y2 = data.depth >> 4;
          }
        } else data.sink++;
        if (data.t % 64 === 0) ctx.audio?.playSound('se_m_whirlpool');
        data.t++;
      };
    }
  };

  let state = 0;
  let timer = 0;
  for (;;) {
    if (state === 0) {
      if (timer === 8) {
        createTrio();
        rt.beginFade(0, 16, 0);
        timer = 0;
        state++;
      } else timer++;
    } else if (state === 1) {
      if (rayFloating) {
        if (timer === 64) {
          kyogreLeave();
          groudonLeave();
          timer = 0;
          state++;
        } else timer++;
      }
    } else if (state === 2) {
      if (timer === 448) {
        timer = 0;
        state++;
      } else {
        timer++;
        if (timer % 144 === 0) {
          rt.blendGradually('bg', 0, 16, 0);
          rt.blendGradually('obj', 0, 16, 0);
        }
      }
    } else {
      rt.beginFade(4, 0, 16);
      await rt.waitFade();
      ctx.audio?.stopMusic();
      await rt.frames(32);
      break;
    }
    await rt.frame();
  }
  void rayquaza;
};

const ASSETS = [
  'duo_bg0', 'duo_bg1', 'duo_bg2', 'duo_groudon', 'duo_groudon_shoulder', 'duo_groudon_claw', 'duo_kyogre', 'duo_kyogre_pectoral_fin', 'duo_kyogre_dorsal_fin',
  'flight_bg0', 'flight_bg1', 'flight_rayquaza', 'flight_smoke',
  'descends_light', 'descends_bg1', 'descends_bg3', 'descends_rayquaza', 'descends_rayquaza_tail',
  'charges_orbs', 'charges_rayquaza', 'charges_streaks', 'charges_bg',
  'chase_bg', 'chase_light', 'chase_ring', 'chase_groudon', 'chase_groudon_tail', 'chase_kyogre', 'chase_rayquaza', 'chase_rayquaza_tail', 'chase_kyogre_splash',
];

/** DoRayquazaScene: `full` falso = solo la pelea de Groudon y Kyogre (RAY_ANIM_DUO_FIGHT_PRE, endEarly). */
export const runRayquazaScene = async (ctx: MenuContext, full: boolean): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    for (const name of ASSETS) {
      const key = textureKey(`${DIR}/${name}.png`);
      if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(`${DIR}/${name}.png`));
    }
  });
  const steps: ((rt: SceneRuntime) => Promise<void>)[] = full
    ? [(rt) => duoFight(rt, false), takesFlight, descends, charges, chasesAway]
    : [(rt) => duoFight(rt, true)];
  // Fondo negro mientras se cambia de animación.
  const black = scene.add.rectangle(0, 0, W, H, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(DEPTH - 20);
  try {
    for (const step of steps) {
      const rt = new SceneRuntime(ctx);
      try {
        await step(rt);
      } finally {
        rt.destroy();
      }
    }
  } finally {
    black.destroy();
  }
};
