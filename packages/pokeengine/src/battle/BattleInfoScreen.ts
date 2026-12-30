import Phaser from 'phaser';
import { battleInfoEffects, battlerTypes, illusionOf, shownPokemon, hasText, text as tr, type BattleCatalog, type BattleInfoConfig, type BattleInfoEffect, type BattlerRef, type BattleState, type PokemonData, feature } from '@pokejs/core';
import { fontHeight, fontToFit, measureText, wrapText, type GbaFontId } from '../gba/GbaFonts';
import { GbaText, type TextColors } from '../gba/GbaText';
import type { PadButton } from '../input/VirtualPad';
import { FRAME_MS, tween } from '../menus/screenFx';
import { lookSpecies, textureKey } from '../menus/ui';

/** La clave de un dibujo de esta pantalla. */
const IMG = (name: string): string => `battle_info:${name}`;
const DATA_KEY = 'battle_info';
const IMAGES = ['overview', 'details', 'cursor', 'scrollbar', 'pip_none', 'pip_up', 'pip_down', 'endcap_left', 'endcap_right'] as const;
/** Fila de cada estado en party_menu/status_icons.png (AILMENT_* − 1). */
const STATUS_ROW: Readonly<Record<string, number>> = { poison: 0, toxic: 0, paralysis: 1, sleep: 2, freeze: 3, burn: 4, frostbite: 7 };
const STATS = ['attack', 'defense', 'spAttack', 'spDefense', 'speed', 'accuracy', 'evasion'] as const;

// constants/battle_info.h: las tarjetas (8×7 casillas), sus filas y la de los rótulos de abajo.
const CARD_W = 64;
const ROW_Y = { opponent: 24, player: 80 } as const;
const LABEL_BOTTOM = 17;
const VISIBLE_ROWS = 6;
/** La primera casilla de cada pieza de 3×3 (B_INFO_BG_TILE_*). */
const TILE = {
  fill: 0x01,
  header: { player: 0x02, opponent: 0x2d },
  card: { player: { off: 0x0b, on: 0x14 }, opponent: { off: 0x36, on: 0x3f } },
  lane: 0x4e, laneTop: 0x4f,
} as const;
/** El marco de la ficha: arriba, el lado (el de los rótulos) y abajo. */
const DETAIL = {
  player: { top: [0x22, 0x23, 0x24], side: [0x05, 0x06, 0x07], bottom: [0x25, 0x26, 0x27] },
  opponent: { top: [0x48, 0x49, 0x4a], side: [0x30, 0x31, 0x32], bottom: [0x4b, 0x4c, 0x4d] },
} as const;

interface InfoColors {
  readonly text: TextColors;
  readonly male: TextColors;
  readonly female: TextColors;
}

export interface BattleInfoOptions {
  readonly state: BattleState;
  readonly catalog: BattleCatalog;
  readonly config: BattleInfoConfig;
  readonly playerName: string;
  /** El dibujo de la mecánica activa de un combatiente (mega, dynamax, tera_<tipo>…), o null. */
  indicator(ref: BattlerRef, mon: PokemonData): string | null;
  nameOf(mon: PokemonData): string;
  sound(): void;
  /** Quién recibe los botones mientras está abierta. */
  hook(handler: ((button: PadButton) => void) | null): void;
}

/**
 * El menú de información del combate (battle_info.c, L al elegir acción): la vista general, con una tarjeta por
 * combatiente, y la ficha de cada uno: tipos, estado, objeto y habilidad (los del jugador), los cambios de
 * características y los efectos activos con lo que les queda y su descripción.
 */
export class BattleInfoScreen {
  private readonly objects: { destroy(): void }[] = [];
  private readonly timers: Phaser.Time.TimerEvent[] = [];
  private readonly refs: readonly BattlerRef[];
  private selected = 0;
  private effects: readonly BattleInfoEffect[] = [];
  private cursor = 0;
  private scroll = 0;

  private constructor(private readonly scene: Phaser.Scene, private readonly depth: number, private readonly o: BattleInfoOptions) {
    // GetBattlerFromSlot: arriba los rivales (en dobles, primero el de la derecha del rival) y abajo los del jugador.
    this.refs = o.state.format === 'double'
      ? [{ side: 'opponent', slot: 1 }, { side: 'opponent', slot: 0 }, { side: 'player', slot: 0 }, { side: 'player', slot: 1 }]
      : [{ side: 'opponent', slot: 0 }, { side: 'player', slot: 0 }];
  }

  /** Abre el menú y espera a que se cierre. */
  static async run(scene: Phaser.Scene, depth: number, options: BattleInfoOptions): Promise<void> {
    const screen = new BattleInfoScreen(scene, depth, options);
    const black = scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(depth + 10).setAlpha(0);
    const fade = (alpha: number): Promise<void> => tween(scene, { targets: black, alpha, duration: 16 * FRAME_MS });
    options.hook(() => undefined);
    try {
      await Promise.all([fade(1), screen.load()]);
      screen.drawOverview();
      await fade(0);
      await screen.loop();
      options.hook(() => undefined);
      await fade(1);
      screen.clear();
      await fade(0);
    } finally {
      screen.clear();
      black.destroy();
      options.hook(null);
    }
  }

  /** Carga lo que le falta. */
  private async load(): Promise<void> {
    const { scene } = this;
    const { load, textures } = scene;
    let pending = 0;
    const image = (key: string, path: string): void => {
      if (textures.exists(key)) return;
      load.image(key, path);
      pending++;
    };
    const sheet = (key: string, path: string, frameWidth: number, frameHeight: number): void => {
      if (textures.exists(key)) return;
      load.spritesheet(key, path, { frameWidth, frameHeight });
      pending++;
    };
    for (const name of IMAGES) image(IMG(name), `battle_info/${name}.png`);
    sheet(IMG('tiles'), 'battle_info/tiles.png', 8, 8);
    sheet(IMG('status'), 'party_menu/status_icons.png', 32, 8);
    if (!scene.cache.json.exists(DATA_KEY)) {
      load.json(DATA_KEY, '../data/battle_info.json');
      pending++;
    }
    for (const ref of this.refs) {
      const mon = this.monOf(ref);
      if (!mon) continue;
      const icon = lookSpecies(this.o.catalog, mon)?.sprites.icon;
      if (icon) sheet(textureKey(icon), icon, 32, 32);
      for (const type of this.typesOf(ref, mon)) image(`battle_info:type:${type}`, `ui/types/${type}.png`);
    }
    if (pending === 0) return;
    await new Promise<void>((resolve) => {
      load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      load.start();
    });
  }

  /** Los colores de la letra. */
  private colors(): InfoColors {
    const white = { fg: 0xffffff, shadow: 0x636363 };
    return (this.scene.cache.json.get(DATA_KEY) as InfoColors | undefined) ?? { text: white, male: white, female: white };
  }

  /** El combatiente de un hueco, si sigue en pie (CanViewCard). */
  private monOf(ref: BattlerRef): PokemonData | null {
    const mon = shownPokemon(this.o.state, ref);
    return mon && mon.currentHp > 0 ? mon : null;
  }

  /** Los tipos que se ven; el de la Teracristalización, si la lleva. */
  private typesOf(ref: BattlerRef, mon: PokemonData): readonly string[] {
    const tera = /^tera_(\w+)$/.exec(this.o.indicator(ref, mon) ?? '')?.[1];
    if (tera && tera !== 'stellar') return [tera];
    // Con una Ilusión, los de quien aparenta ser (GetBattlerVisualSpecies).
    const other = illusionOf(this.o.state, ref);
    if (other) return (this.o.catalog.species.get(other.speciesId)?.types ?? ['normal']).slice(0, 2);
    return battlerTypes(this.o.state, ref, this.o.catalog.species.get(mon.speciesId)?.types ?? ['normal']).slice(0, 2);
  }

  // ------------------------------------------------------------- piezas

  /** Apunta un dibujo para quitarlo luego. */
  private keep<T extends { destroy(): void }>(object: T): T {
    this.objects.push(object);
    return object;
  }

  /** Quita todo lo dibujado. */
  private clear(): void {
    for (const t of this.timers.splice(0)) t.remove(false);
    for (const o of this.objects.splice(0)) o.destroy();
  }

  /** Pone un dibujo. */
  private image(key: string, x: number, y: number, layer: number, frame?: number): Phaser.GameObjects.Image {
    return this.keep(this.scene.add.image(x, y, key, frame).setDepth(this.depth + layer));
  }

  /** Pone una casilla de 8×8. */
  private tile(tx: number, ty: number, frame: number): void {
    this.image(IMG('tiles'), tx * 8, ty * 8, 1, frame).setOrigin(0);
  }

  /** DrawHeaderBoxRow: esquina, relleno y esquina. */
  private row(tiles: readonly number[], x: number, y: number, width: number): void {
    for (let i = 0; i < width; i++) this.tile(x + i, y, tiles[i === 0 ? 0 : i === width - 1 ? 2 : 1] ?? 0);
  }

  /** Un recuadro con las nueve piezas que empiezan en `first`. */
  private box(first: number, x: number, y: number, width: number, height: number): void {
    for (let r = 0; r < height; r++) {
      const line = first + (r === 0 ? 0 : r === height - 1 ? 6 : 3);
      this.row([line, line + 1, line + 2], x, y + r, width);
    }
  }

  /** Escribe un texto. */
  private put(x: number, y: number, value: string, font: GbaFontId, colors: TextColors = this.colors().text): GbaText {
    return this.keep(new GbaText(this.scene, x, y, value, { font, colors }).setDepth(this.depth + 3));
  }

  /** Pone el símbolo del sexo. */
  private gender(mon: PokemonData, x: number, y: number): void {
    if (mon.gender === 'genderless') return;
    this.put(x, y, mon.gender === 'male' ? '♂' : '♀', 'small', this.colors()[mon.gender]);
  }

  /** Pone el icono del Pokémon. */
  private icon(mon: PokemonData, x: number, y: number): void {
    const path = lookSpecies(this.o.catalog, mon)?.sprites.icon;
    if (!path || !this.scene.textures.exists(textureKey(path))) return;
    const sprite = this.image(textureKey(path), x, y, 2, 0);
    let frame = 0;
    // SpriteCB_MonIcon con sAnim_0: los dos dibujos, 6 fotogramas cada uno.
    this.timers.push(this.scene.time.addEvent({ delay: 6 * FRAME_MS, loop: true, callback: () => sprite.setFrame((frame = 1 - frame)) }));
  }

  /** Pone el icono de su problema de estado. */
  private status(mon: PokemonData, x: number, y: number): void {
    const row = STATUS_ROW[mon.status.kind];
    if (row !== undefined) this.image(IMG('status'), x, y, 3, row);
  }

  /** Pone la señal de su mecánica especial. */
  private indicator(ref: BattlerRef, mon: PokemonData, x: number, y: number): void {
    const id = this.o.indicator(ref, mon);
    if (id && this.scene.textures.exists(`battle:indicator_${id}`)) this.image(`battle:indicator_${id}`, x, y, 3);
  }

  /** La barra de PS (`segments` trozos de 8 px desde `x`) con sus extremos. */
  private hpBar(mon: PokemonData, x: number, y: number, segments: number): void {
    const width = segments * 8;
    const max = Math.max(1, mon.stats.hp);
    const filled = Math.max(1, Math.floor((mon.currentHp * width) / max));
    // GetHPBarLevel mira la barra de 48 px.
    const level = Math.floor((mon.currentHp * 48) / max);
    const color = level > 24 ? 'green' : level > 9 ? 'yellow' : 'red';
    this.keep(this.scene.add.tileSprite(x, y, width, 8, 'battle:hp_empty').setOrigin(0).setDepth(this.depth + 2));
    this.keep(this.scene.add.tileSprite(x, y, filled, 8, `battle:hp_${color}`).setOrigin(0).setDepth(this.depth + 2));
    this.image(IMG('endcap_left'), x - 8, y, 2).setOrigin(0);
    this.image(IMG('endcap_right'), x + width, y, 2).setOrigin(0);
  }

  // ------------------------------------------------------ la vista general

  /** Dónde va la tarjeta de cada combatiente. */
  private cardAt(i: number): { x: number; y: number; ref: BattlerRef } {
    const ref = this.refs[i]!;
    const perSide = this.refs.length / 2;
    const start = Math.floor((30 - (perSide * 8 + perSide - 1)) / 2);
    return { ref, x: (start + (i % perSide) * 8) * 8, y: ROW_Y[ref.side] };
  }

  /** Dibuja la vista general, con una tarjeta por combatiente. */
  private drawOverview(): void {
    this.clear();
    this.image(IMG('overview'), 0, 0, 0).setOrigin(0);
    // Las filas de las tarjetas y las de los rótulos, con el fondo liso.
    for (const [top, height] of [[3, 7], [10, 7], [0, 3], [LABEL_BOTTOM, 3]] as const)
      this.keep(this.scene.add.tileSprite(8, top * 8, 28 * 8, height * 8, IMG('tiles'), TILE.fill).setOrigin(0).setDepth(this.depth + 0.5));
    this.refs.forEach((ref, i) => {
      const { x, y } = this.cardAt(i);
      this.box(TILE.card[ref.side][i === this.selected ? 'on' : 'off'], x / 8, y / 8, 8, 7);
      const mon = this.monOf(ref);
      if (mon) this.drawCard(ref, mon, x, y);
    });
    this.drawTrainerNames();
    const at = this.cardAt(this.selected);
    this.image(IMG('cursor'), at.x + 2, at.y + 30, 4);
  }

  /** Dibuja la tarjeta de un combatiente. */
  private drawCard(ref: BattlerRef, mon: PokemonData, x: number, y: number): void {
    const name = this.o.nameOf(mon);
    const room = CARD_W - 6 - (mon.gender === 'genderless' ? 0 : 12);
    this.put(x + 6, y + 1, name, fontToFit(name, 'normal', room));
    this.gender(mon, x + CARD_W - 10, y);
    this.indicator(ref, mon, x + 9, y + 15);
    this.icon(mon, x + 32, y + 26);
    this.status(mon, x + 45, y + 40);
    this.hpBar(mon, x + 8, y + 44, 6);
  }

  /** Overview_DrawNameBoxes: los entrenadores, cada uno sobre los suyos si son dos. */
  private drawTrainerNames(): void {
    const { state, config, playerName } = this.o;
    if (config.trainerNames !== 'always') return;
    const { player, opponent } = state.sides;
    const label = (value: string, side: 'player' | 'opponent', center: number, limit: number): void => {
      const top = side === 'player' ? LABEL_BOTTOM : 0;
      const width = measureText('small', value);
      const tiles = Math.max(1, Math.ceil(width / 8));
      const boxWidth = Math.min(limit, tiles + (tiles % 2) + 2);
      const left = Math.max(1, Math.min(31 - boxWidth, Math.floor((center - boxWidth * 4) / 8)));
      this.box(TILE.header[side], left, top, boxWidth, 3);
      this.put(left * 8 + Math.floor((boxWidth * 8 - width) / 2), top * 8 + Math.floor((24 - fontHeight('small')) / 2) - 2, value, 'small');
    };
    const names = (side: 'player' | 'opponent', first: string, second: string | undefined): void => {
      const cards = this.refs.map((_r, i) => this.cardAt(i)).filter((c) => c.ref.side === side);
      if (second !== undefined) for (const c of cards) label(c.ref.slot === 1 ? second : first, side, c.x + CARD_W / 2, 8);
      else label(first, side, (Math.min(...cards.map((c) => c.x)) + Math.max(...cards.map((c) => c.x + CARD_W))) / 2, 30);
    };
    if (state.kind === 'trainer') names('opponent', opponent.trainer?.name ?? '', opponent.trainerB?.name);
    names('player', playerName, player.trainerB?.name);
  }

  // -------------------------------------------------------------- la ficha

  /** Dibuja la ficha del combatiente elegido. */
  private drawDetail(): void {
    this.clear();
    const ref = this.refs[this.selected]!;
    const mon = this.monOf(ref);
    if (!mon) return;
    const active = this.o.state.sides[ref.side].active[ref.slot]!;
    this.image(IMG('details'), 0, 0, 0).setOrigin(0);
    const frame = DETAIL[ref.side];
    this.row(frame.top, 1, 0, 15);
    this.row(frame.side, 1, 1, 15);
    for (let y = 10; y < 19; y++) this.row(frame.side, 1, y, 15);
    this.row(frame.bottom, 1, 19, 15);

    // La cabecera (ventana de 120 px desde x = 8): mote, nivel y sexo.
    const levelX = 110 - 2 - measureText('small', '{LV_2}999');
    const name = this.o.nameOf(mon);
    this.put(12, 2, name, fontToFit(name, 'normal', levelX - 4));
    this.gender(mon, 118, 2);
    this.put(8 + levelX, 2, `{LV_2}${mon.level}`, 'small');
    this.indicator(ref, mon, 14, 41);
    this.typesOf(ref, mon).forEach((type, i) => this.scene.textures.exists(`battle_info:type:${type}`) && this.image(`battle_info:type:${type}`, i === 0 ? 77 : 110, 25, 3));
    this.icon(mon, 33, 52);
    this.hpBar(mon, 13, 70, 5);
    this.status(mon, 46, 66);
    if (ref.side === 'player' || feature(this.o.catalog, 'battleUi.foeInfo')) {
      const none = tr('battle_info.none');
      const item = mon.heldItemId ? this.o.catalog.items.get(mon.heldItemId)?.name ?? none : none;
      // La habilidad también es la de quien aparenta ser.
      const id = String(illusionOf(this.o.state, ref)?.abilityId ?? active.vol?.['ability'] ?? mon.abilityId);
      const ability = this.o.catalog.abilities?.get(id)?.name ?? none;
      for (const [y, label, value] of [[33, 'battle_info.held_item', item], [56, 'battle_info.ability', ability]] as const) {
        this.put(58, y, tr(label), 'short_narrow');
        this.put(58, y + 10, value, fontToFit(value, 'small', 66));
      }
    }
    // L y R, que cambian de combatiente.
    this.put(9, 77, '{L_BUTTON}', 'short_narrow');
    this.put(126 - measureText('short_narrow', '{R_BUTTON}'), 77, '{R_BUTTON}', 'short_narrow');

    STATS.forEach((stat, i) => {
      const y = 72 + 15 + i * 9 + (i >= 5 ? 3 : 0);
      this.put(12, y, tr(`battle_info.stat_${i}`), 'small_narrow');
      const stage = active.stages[stat];
      for (let k = 0; k < 6; k++) this.image(IMG(k < Math.abs(stage) ? (stage > 0 ? 'pip_up' : 'pip_down') : 'pip_none'), 64 + k * 8, y + 8, 3);
    });
    this.drawEffects();
  }

  /** Lo que se lee a la derecha de un efecto: los turnos que quedan, las capas… */
  private durationText({ id, remaining, total }: BattleInfoEffect): string {
    if (remaining === undefined || total === undefined) return '';
    if (id === 'perishing') return `${remaining}${tr('battle_info.turns')}`;
    if (id === 'stockpiling' || id === 'spikes' || id === 'toxic_spikes') return `+${remaining}`;
    return `${remaining}/${total}`;
  }

  /** "Active States and Effects" (13×12 casillas desde (16, 0)) y la descripción del que está marcado (debajo). */
  private drawEffects(): void {
    const left = 128;
    this.put(left + 6, 2, tr('battle_info.title'), 'narrower');
    for (let r = 0; r < VISIBLE_ROWS; r++) {
      const effect = this.effects[this.scroll + r];
      if (!effect) break;
      const y = 16 + r * 12;
      if (this.scroll + r === this.cursor) this.put(left + 2, y, tr('gText_SelectorArrow2'), 'small_narrower');
      const duration = this.durationText(effect);
      const x = Math.max(10, 104 - 8 - measureText('small_narrower', duration));
      let name = tr(`battle_info.${effect.id}.name`);
      while (duration && name && measureText('short_narrower', name) > x - 12) name = name.slice(0, -1);
      this.put(left + 10, y, name, 'short_narrower');
      if (duration) this.put(left + x, y, duration, 'small_narrower');
    }
    if (this.effects.length > VISIBLE_ROWS) {
      this.tile(28, 2, TILE.laneTop);
      for (let y = 3; y < 11; y++) this.tile(28, y, TILE.lane);
      const last = this.effects.length - VISIBLE_ROWS;
      this.image(IMG('scrollbar'), left + 99, 23 + Math.floor((this.scroll * 63 + Math.floor(last / 2)) / last), 3);
    }
    const shown = this.effects[this.cursor];
    if (!shown) return;
    const move = shown.id === 'encore' ? tr('battle_info.last_move') : shown.id === 'move_disabled' ? tr('battle_info.a_move') : '';
    const lines = Math.floor(61 / fontHeight('small_narrower'));
    const body = wrapText('small_narrower', tr(`battle_info.${shown.id}.description`).replace('{STR_VAR_1}', move), 98).split('\n').slice(0, lines);
    this.put(left + 4, 98, body.join('\n'), 'small_narrower');
  }

  // --------------------------------------------------------------- botones

  /** Abre la ficha del elegido. */
  private open(): void {
    const ref = this.refs[this.selected]!;
    const mon = this.monOf(ref);
    // Sin texto no hay nada que enseñar (INFO_SLOW_START no lo tiene en el original).
    // Los tipos añadidos (Halloween…) se miran con su especie de verdad.
    const own = this.o.state.sides[ref.side].party.find((p) => p.uid === mon?.uid);
    this.effects = mon && own ? battleInfoEffects(this.o.state, ref, this.o.config, this.o.catalog.species.get(own.speciesId)?.types ?? []).filter((e) => hasText(`battle_info.${e.id}.name`)) : [];
    this.cursor = 0;
    this.scroll = 0;
    this.drawDetail();
  }

  /** Pasa al siguiente combatiente en pie. */
  private cycle(step: 1 | -1): void {
    do this.selected = (this.selected + step + this.refs.length) % this.refs.length;
    while (!this.monOf(this.refs[this.selected]!));
    this.open();
  }

  /** Atiende los botones hasta que se cierra. */
  private loop(): Promise<void> {
    let detail = false;
    return new Promise((resolve) => {
      this.o.hook((button) => {
        if (detail) {
          if (button === 'b') {
            this.o.sound();
            detail = false;
            this.drawOverview();
          } else if (button === 'l' || button === 'r') {
            this.o.sound();
            this.cycle(button === 'l' ? -1 : 1);
          } else if (button === 'up' || button === 'down') {
            const next = this.cursor + (button === 'up' ? -1 : 1);
            if (next < 0 || next >= this.effects.length) return;
            this.o.sound();
            this.cursor = next;
            this.scroll = Math.max(Math.min(this.scroll, next), next - VISIBLE_ROWS + 1);
            this.drawDetail();
          }
          return;
        }
        const double = this.refs.length === 4;
        if (button === 'up' || button === 'down' || (double && (button === 'left' || button === 'right'))) {
          this.o.sound();
          this.selected ^= double && (button === 'up' || button === 'down') ? 2 : 1;
          this.drawOverview();
        } else if (button === 'a' && this.monOf(this.refs[this.selected]!)) {
          this.o.sound();
          detail = true;
          this.open();
        } else if (button === 'b') {
          this.o.sound();
          resolve();
        }
      });
    });
  }
}

const HINT_HIDDEN = -14;
const HINT_SHOWN = 14;

/** El recuadro de "L" (TryToAddBattleStatusHint): entra y sale por la izquierda, un píxel por fotograma. */
export class BattleInfoHint {
  private readonly image: Phaser.GameObjects.Image;
  private readonly timer: Phaser.Time.TimerEvent;
  private leaving = false;

  /** `low`: debajo de la última bola o en dobles (BATTLE_SPRITE_HINT_Y_DOUBLE). */
  constructor(scene: Phaser.Scene, low: boolean, depth: number) {
    this.image = scene.add.image(HINT_HIDDEN, low ? 102 : 92, IMG('hint')).setDepth(depth);
    this.timer = scene.time.addEvent({
      delay: FRAME_MS, loop: true,
      callback: () => {
        if (this.leaving ? this.image.x > HINT_HIDDEN : this.image.x < HINT_SHOWN) this.image.x += this.leaving ? -1 : 1;
        else if (this.leaving) this.destroy();
      },
    });
  }

  /** Se va por el lado y se quita. */
  hide(): void {
    this.leaving = true;
  }

  /** Quita el aviso. */
  private destroy(): void {
    this.timer.remove(false);
    this.image.destroy();
  }
}
