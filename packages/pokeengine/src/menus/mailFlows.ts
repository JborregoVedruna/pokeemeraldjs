import { errorText, hasText, text as tr, type PokemonData } from '@pokejs/core';
import { runEasyChat } from './EasyChatScreen';
import { runGbaMenu } from './GbaMenu';
import { runReadMail } from './MailScreen';
import { MENU_DEPTH, monName, type MenuContext } from './ui';

/** Texto de un error de las cartas: MailService pone en el mensaje la clave del texto del original. */
const mailErrorText = (error: { readonly code: string; readonly message: string }): string => (hasText(error.message) ? tr(error.message) : errorText(error));

/**
 * Dar una carta a un Pokémon (party_menu.c: CB2_WriteMailToGiveMon): si ya lleva un objeto no puede; si no, se
 * escribe el mensaje con el sistema de frases y la lleva. Devuelve si se ha dado.
 */
export const giveMailTo = async (ctx: MenuContext, partyIndex: number, itemId: string): Promise<boolean> => {
  const mon = ctx.app.queries.player()?.party[partyIndex];
  if (!mon) return false;
  if (mon.heldItemId) {
    await ctx.say(tr('gText_PkmnHoldingItemCantHoldMail'));
    return false;
  }
  const request = await ctx.app.mail.composeRequest();
  if (!request) return false;
  const words = await runEasyChat(ctx, request);
  if (!words) return false;
  const result = await ctx.app.mail.give(partyIndex, itemId, words);
  if (!result.ok) {
    await ctx.say(mailErrorText(result.error));
    return false;
  }
  await ctx.say(tr('gText_PkmnWasGivenItem', { STR_VAR_1: monName(ctx.catalog, mon), STR_VAR_2: ctx.catalog.items.get(itemId as never)?.name ?? itemId }));
  return true;
};

/**
 * CARTA en el menú del equipo (CursorCb_Mail): LEER, QUITAR o SALIR. Al quitarla se pregunta si mandarla al PC (con
 * su mensaje); si no, avisa de que se perderá el mensaje y vuelve a la MOCHILA.
 */
export const mailMenu = async (ctx: MenuContext, partyIndex: number, mon: PokemonData, showMessage: (text: string) => void): Promise<void> => {
  showMessage(tr('gText_DoWhatWithMail'));
  const picked = await runGbaMenu(ctx, [tr('party.read'), tr('party.take'), tr('gText_Cancel2')], { left: 23, top: 13, width: 6, height: 6, depth: MENU_DEPTH + 30 });
  if (picked === 0) {
    if (!mon.mail) return;
    await runReadMail(ctx, await ctx.app.mail.view(mon.mail));
    return;
  }
  if (picked !== 1) return;
  if (await ctx.say(tr('gText_SendMailToPC'), true)) {
    const sent = await ctx.app.mail.take(partyIndex, true);
    await ctx.say(sent.ok ? tr('gText_MailSentToPC') : mailErrorText(sent.error));
    return;
  }
  if (!(await ctx.say(tr('gText_MailMessageWillBeLost'), true))) return;
  const taken = await ctx.app.mail.take(partyIndex, false);
  await ctx.say(taken.ok ? tr('gText_MailTakenFromPkmn') : mailErrorText(taken.error));
};
