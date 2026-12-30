import type { MailView } from '@pokejs/core';
import { text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, type TextColors } from '../gba/GbaText';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

/** data/mail.json (pipeline: mail.c). */
interface MailData {
  readonly window: { readonly x: number; readonly y: number };
  readonly lines: readonly { readonly words: number; readonly x: number; readonly height: number }[];
  readonly mails: Readonly<Record<string, {
    readonly image: string;
    readonly text: TextColors;
    readonly signatureY: number;
    readonly signatureWidth: number;
    readonly wordsY: number;
    readonly wordsX: number;
    readonly icon: { readonly x: number; readonly y: number } | null;
  }>>;
}

const DATA_KEY = 'mail:data';

/**
 * Leer una carta (mail.c, ReadMail): el fondo de la carta (con las barras del color del jugador), el mensaje en sus
 * líneas (sMailLayouts_Tall: 2, 2, 2, 2 y 1 palabras), la firma "From NOMBRE" centrada y, en las cartas Bead y Dream,
 * el icono del Pokémon. Sin mensaje (`hasText` = false, al usar una carta desde la MOCHILA) solo se ve el papel.
 * Se cierra con A o B.
 */
export const runReadMail = async (ctx: MenuContext, view: MailView, hasText = true): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/mail.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as MailData | undefined;
  const mail = data?.mails[view.itemId];
  if (!data || !mail) return;
  const image = `${mail.image}_${view.playerGender}`;
  const key = `asset:${image}`;
  await ctx.load(() => {
    if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(`${image}.png`));
  });
  const objects: { destroy(): void }[] = [];
  objects.push(scene.add.image(0, 0, key).setOrigin(0).setDepth(MENU_DEPTH + 50).setScrollFactor(0));
  const put = (x: number, y: number, value: string): void => {
    objects.push(new GbaText(scene, data.window.x + x, data.window.y + y, value, { colors: mail.text }).setDepth(MENU_DEPTH + 51).setScrollFactor(0));
  };
  if (hasText) {
    // BufferMailText / PrintMailText: cada línea con sus palabras; las vacías no ocupan sitio.
    let word = 0;
    let y = 0;
    for (const [i, line] of data.lines.entries()) {
      // Un mensaje ya escrito trae sus renglones hechos.
      const text = view.lines ? view.lines[i] : view.words.slice(word, word + line.words).filter(Boolean).join(' ');
      word += line.words;
      if (!text) continue;
      put(line.x + mail.wordsX, y + mail.wordsY, text);
      y += line.height;
    }
    // Firma: "From NOMBRE" centrada en signatureWidth desde x = 104.
    const signature = `${tr('mail.sText_FromSpace')}${view.author}`;
    put(Math.floor((mail.signatureWidth - measureText('normal', signature)) / 2) + 104, mail.signatureY + 88, signature);
    // Bead y Dream: el icono del Pokémon (CreateMonIconNoPersonality).
    const icon = mail.icon ? ctx.catalog.species.get(view.species as never)?.sprites.icon : null;
    if (mail.icon && icon) {
      await ctx.load(() => {
        if (!scene.textures.exists(textureKey(icon))) scene.load.spritesheet(textureKey(icon), ctx.asset(icon), { frameWidth: 32, frameHeight: 32 });
      });
      if (scene.textures.exists(textureKey(icon))) {
        const sprite = scene.add.sprite(mail.icon.x, mail.icon.y, textureKey(icon), 0).setDepth(MENU_DEPTH + 52).setScrollFactor(0);
        objects.push(sprite);
        const timer = scene.time.addEvent({ delay: 1000 / 60 * 10, loop: true, callback: () => sprite.setFrame(sprite.frame.name === '0' ? 1 : 0) });
        objects.push({ destroy: () => timer.remove() });
      }
    }
  }
  try {
    for (;;) {
      const button = await ctx.input.next();
      if (button === 'a' || button === 'b') {
        ctx.sound('select');
        return;
      }
    }
  } finally {
    destroyAll(objects);
  }
};
