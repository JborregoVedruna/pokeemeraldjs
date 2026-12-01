import type Phaser from 'phaser';
import { fieldMovesOf, type PokemonData } from '@pokejs/core';
import { pickOption } from './CursorList';
import { runSummary } from './SummaryScreen';
import {
  COLORS, FONT, MENU_DEPTH, SMALL, STATUS_LABEL, background, destroyAll, frame, genderMark, hpBar, lightText, monName, text, textureKey, type MenuContext,
} from './ui';

const SLOT0 = { x: 4, y: 20, w: 86, h: 58 };
const SLOT = (i: number) => ({ x: 94, y: 4 + (i - 1) * 25, w: 142, h: 23 });
const CANCEL = { x: 182, y: 132, w: 54, h: 22 };
const MESSAGE = { x: 4, y: 130, w: 174, h: 26 };

export interface PartyChoice {
  readonly prompt: string;
  /** Etiqueta en la casilla (APTO / NO APTO para las MT) y si se puede elegir. */
  readonly tag?: (p: PokemonData) => { readonly label: string; readonly ok: boolean } | null;
}

/** Carga los iconos (2 fotogramas de 32×32) de los Pokémon del equipo. */
export const loadIcons = async (ctx: MenuContext, party: readonly PokemonData[]): Promise<void> => {
  await ctx.load(() => {
    for (const p of party) {
      const path = ctx.catalog.species.get(p.speciesId)?.sprites.icon;
      if (path && !ctx.scene.textures.exists(textureKey(path))) ctx.scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 32, frameHeight: 32 });
    }
  });
};

/**
 * Dibuja el equipo como en party_menu.c: el primero en grande a la izquierda y los demás
 * en filas a la derecha, con icono, nombre, nivel, barra y PS; y el botón SALIR.
 */
class PartyView {
  private objects: { destroy(): void }[] = [];
  private icons: Phaser.GameObjects.Sprite[] = [];
  private frameTimer: Phaser.Time.TimerEvent | null = null;

  constructor(private readonly ctx: MenuContext) {}

  draw(party: readonly PokemonData[], selected: number, message: string, tags: readonly ({ label: string; ok: boolean } | null)[] = [], swapping: number | null = null): void {
    const { scene, catalog } = this.ctx;
    this.clear();
    const o = this.objects;
    o.push(background(scene, 0x3d8f86, 0x55aaa0));
    party.forEach((p, i) => {
      const box = i === 0 ? SLOT0 : SLOT(i);
      const active = i === selected;
      const fainted = p.currentHp <= 0;
      const fill = swapping === i ? 0xf8d8a0 : fainted ? 0xe0a0a0 : active ? 0xa8e0f8 : 0x78b8d8;
      const g = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
      g.fillStyle(active ? COLORS.highlight : 0x305878).fillRoundedRect(box.x, box.y, box.w, box.h, 4);
      g.fillStyle(fill).fillRoundedRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4, 3);
      o.push(g);
      const iconPath = catalog.species.get(p.speciesId)?.sprites.icon;
      if (iconPath && scene.textures.exists(textureKey(iconPath))) {
        const icon = scene.add.sprite(box.x + (i === 0 ? 18 : 14), box.y + (i === 0 ? 18 : 9), textureKey(iconPath), 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
        if (fainted) icon.setTint(0x808080);
        icon.setData('active', active);
        this.icons.push(icon);
        o.push(icon);
      }
      const name = `${monName(catalog, p)}${genderMark(p)}`;
      const level = `Nv${p.level}`;
      const status = fainted ? 'DEB' : (STATUS_LABEL[p.status.kind] ?? '');
      const tag = tags[i];
      if (i === 0) {
        o.push(text(scene, box.x + 36, box.y + 6, name, FONT, MENU_DEPTH + 2));
        o.push(text(scene, box.x + 36, box.y + 18, status || level, SMALL, MENU_DEPTH + 2));
        if (tag) o.push(text(scene, box.x + 8, box.y + 38, tag.label, FONT, MENU_DEPTH + 2));
        else {
          o.push(hpBar(scene, box.x + 8, box.y + 36, box.w - 18, p.currentHp, p.stats.hp, MENU_DEPTH + 2));
          o.push(text(scene, box.x + box.w - 8, box.y + 43, `${p.currentHp}/${p.stats.hp}`, SMALL, MENU_DEPTH + 2).setOrigin(1, 0));
        }
      } else {
        o.push(text(scene, box.x + 30, box.y + 2, name, FONT, MENU_DEPTH + 2));
        o.push(text(scene, box.x + 30, box.y + 13, status || level, SMALL, MENU_DEPTH + 2));
        if (tag) o.push(text(scene, box.x + box.w - 8, box.y + 7, tag.label, FONT, MENU_DEPTH + 2).setOrigin(1, 0));
        else {
          o.push(hpBar(scene, box.x + 82, box.y + 4, 52, p.currentHp, p.stats.hp, MENU_DEPTH + 2));
          o.push(text(scene, box.x + box.w - 6, box.y + 12, `${p.currentHp}/${p.stats.hp}`, SMALL, MENU_DEPTH + 2).setOrigin(1, 0));
        }
      }
    });
    // Casillas vacías.
    for (let i = Math.max(1, party.length); i < 6; i++) {
      const box = SLOT(i);
      const g = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
      g.lineStyle(1, 0x2f6f68).strokeRoundedRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, 3);
      o.push(g);
    }
    const cancel = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
    cancel.fillStyle(selected === 6 ? COLORS.highlight : 0x305878).fillRoundedRect(CANCEL.x, CANCEL.y, CANCEL.w, CANCEL.h, 4);
    cancel.fillStyle(0x78b8d8).fillRoundedRect(CANCEL.x + 2, CANCEL.y + 2, CANCEL.w - 4, CANCEL.h - 4, 3);
    o.push(cancel, lightText(scene, CANCEL.x + CANCEL.w / 2, CANCEL.y + 5, 'SALIR', 10, MENU_DEPTH + 2).setOrigin(0.5, 0));
    o.push(frame(scene, MESSAGE.x, MESSAGE.y, MESSAGE.w, MESSAGE.h), text(scene, MESSAGE.x + 8, MESSAGE.y + 8, message, FONT, MENU_DEPTH + 2));
    // El icono elegido salta (dos fotogramas).
    let frameIndex = 0;
    this.frameTimer = scene.time.addEvent({
      delay: 160,
      loop: true,
      callback: () => {
        frameIndex = 1 - frameIndex;
        for (const icon of this.icons) if (icon.getData('active')) icon.setFrame(frameIndex);
      },
    });
  }

  clear(): void {
    this.frameTimer?.remove();
    this.frameTimer = null;
    destroyAll(this.objects);
    this.objects = [];
    this.icons = [];
  }
}

/** Movimiento del cursor por las casillas del equipo (6 = SALIR). */
const step = (index: number, button: string, count: number): number => {
  if (button === 'left') return index === 6 ? 6 : 0;
  if (button === 'right') return index === 0 ? Math.min(1, count - 1) || 6 : index;
  const order = [...Array(count).keys(), 6];
  const at = order.indexOf(index);
  if (button === 'up') return order[(at - 1 + order.length) % order.length] ?? 0;
  if (button === 'down') return order[(at + 1) % order.length] ?? 0;
  return index;
};

/** Elegir un Pokémon del equipo (para un objeto, una MT…): índice o -1. */
export const choosePartyMon = async (ctx: MenuContext, choice: PartyChoice, initial = 0): Promise<number> => {
  const view = new PartyView(ctx);
  const party = ctx.app.queries.player()?.party ?? [];
  await loadIcons(ctx, party);
  let index = Math.min(initial, Math.max(0, party.length - 1));
  try {
    for (;;) {
      const tags = party.map((p) => choice.tag?.(p) ?? null);
      view.draw(party, index, choice.prompt, tags);
      const button = await ctx.input.next();
      if (button === 'b') {
        ctx.sound('cancel');
        return -1;
      }
      if (button === 'a') {
        if (index === 6) return -1;
        if (tags[index] && !tags[index]?.ok) {
          ctx.sound('error');
          continue;
        }
        ctx.sound('select');
        return index;
      }
      const next = step(index, button, party.length);
      if (next !== index) ctx.sound('select');
      index = next;
    }
  } finally {
    view.clear();
  }
};

/**
 * Equipo desde el menú START: DATOS, movimientos de campo y CAMBIAR. Devuelve true si
 * hay que cerrar el menú (se ha usado un movimiento de campo).
 */
export const runParty = async (ctx: MenuContext, _options: { readonly mode: 'field' }): Promise<boolean> => {
  const view = new PartyView(ctx);
  const config = await ctx.app.queries.gameConfig();
  let index = 0;
  let swapping: number | null = null;
  try {
    for (;;) {
      const party = ctx.app.queries.player()?.party ?? [];
      if (party.length === 0) return false;
      await loadIcons(ctx, party);
      index = index === 6 ? 6 : Math.min(index, party.length - 1);
      view.draw(party, index, swapping !== null ? '¿Con cuál lo cambias?' : 'Elige un POKéMON.', [], swapping);
      const button = await ctx.input.next();
      if (button === 'b') {
        ctx.sound('cancel');
        if (swapping !== null) {
          swapping = null;
          continue;
        }
        return false;
      }
      if (button !== 'a') {
        const next = step(index, button, party.length);
        if (next !== index) ctx.sound('select');
        index = next;
        continue;
      }
      if (index === 6) return false;
      ctx.sound('select');
      const mon = party[index];
      if (!mon) continue;
      if (swapping !== null) {
        const [a, b] = [Math.min(swapping, index), Math.max(swapping, index)];
        swapping = null;
        if (a !== b) {
          // Intercambio = dos movimientos (party.reorder mueve una posición).
          await ctx.app.commands.dispatch({ type: 'party.reorder', from: b, to: a });
          await ctx.app.commands.dispatch({ type: 'party.reorder', from: a + 1, to: b });
        }
        continue;
      }
      const fieldMoves = ctx.app.session.mode === 'overworld' ? fieldMovesOf(mon, config) : [];
      const labels = ['DATOS', ...fieldMoves.map((k) => ctx.catalog.moves.get(config.fieldMoves[k]?.move as never)?.name.toUpperCase() ?? k.toUpperCase()), 'CAMBIAR', 'SALIR'];
      view.draw(party, index, `¿Qué hacer con ${monName(ctx.catalog, mon)}?`);
      const action = await pickOption(ctx, labels, 160, 130 - labels.length * 14 - 10);
      if (action < 0 || action === labels.length - 1) continue;
      if (action === 0) {
        view.clear();
        index = await runSummary(ctx, party, index);
        continue;
      }
      if (action === labels.length - 2) {
        swapping = index;
        continue;
      }
      const fieldMove = fieldMoves[action - 1];
      if (!fieldMove) continue;
      view.clear();
      const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'party.field_move', partyIndex: index, fieldMove }));
      if (result.ok) return true;
      await ctx.say(result.error.message);
    }
  } finally {
    view.clear();
  }
};
