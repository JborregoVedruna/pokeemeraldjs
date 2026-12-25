import { errorText, hasText, text as tr, type PokemonData } from '@pokejs/core';
import { runEasyChat } from './EasyChatScreen';
import { runGbaMenu } from './GbaMenu';
import { runReadMail } from './MailScreen';
import type { PartyStage } from './PartyScreen';
import { MENU_DEPTH, type MenuContext } from './ui';

/** Texto de un error de las cartas: MailService pone en el mensaje la clave del texto del original. */
const mailErrorText = (error: { readonly code: string; readonly message: string }): string => (hasText(error.message) ? tr(error.message) : errorText(error));

/**
 * Dar una carta a un Pokémon que no lleva nada (CB2_WriteMailToGiveMon): se escribe el mensaje con el sistema de frases y la
 * lleva. Devuelve si se ha dado: si se deja de escribir, no.
 * @param stage El equipo, que se quita mientras se escribe.
 */
export const giveMailTo = async (ctx: MenuContext, partyIndex: number, itemId: string, stage: PartyStage): Promise<boolean> => {
  const request = await ctx.app.mail.composeRequest();
  if (!request) return false;
  stage.hide();
  const words = await runEasyChat(ctx, request);
  const result = words && (await ctx.app.mail.give(partyIndex, itemId, words));
  await stage.show();
  if (!result) return false;
  if (!result.ok) await ctx.say(mailErrorText(result.error));
  return result.ok;
};

/**
 * CARTA en el menú del equipo (CursorCb_Mail): LEER, QUITAR o SALIR. Al quitarla se pregunta si mandarla al PC (con
 * su mensaje); si no, avisa de que se perderá el mensaje y vuelve a la MOCHILA. Devuelve true si vuelve a salir el
 * menú del Pokémon.
 */
export const mailMenu = async (ctx: MenuContext, partyIndex: number, mon: PokemonData, showMessage: (text: string) => void, stage: PartyStage): Promise<boolean> => {
  showMessage(tr('gText_DoWhatWithMail'));
  const picked = await runGbaMenu(ctx, [tr('party.read'), tr('party.take'), tr('gText_Cancel2')], { left: 23, top: 13, width: 6, height: 6, depth: MENU_DEPTH + 30 });
  if (picked !== 1) {
    if (picked === 0 && mon.mail) {
      stage.hide();
      await runReadMail(ctx, await ctx.app.mail.view(mon.mail));
    }
    return true;
  }
  if (await ctx.say(tr('gText_SendMailToPC'), true)) {
    const sent = await ctx.app.mail.take(partyIndex, true);
    await ctx.say(sent.ok ? tr('gText_MailSentToPC') : mailErrorText(sent.error));
    return false;
  }
  if (!(await ctx.say(tr('gText_MailMessageWillBeLost'), true))) return false;
  const taken = await ctx.app.mail.take(partyIndex, false);
  await ctx.say(taken.ok ? tr('gText_MailTakenFromPkmn') : mailErrorText(taken.error));
  return false;
};
