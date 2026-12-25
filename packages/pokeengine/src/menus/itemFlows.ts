import { errorText, featureOn, isMailItem, text as tr, textPages, type DomainError, type Item, type MartSellController, type PokemonData, type Result } from '@pokejs/core';
import { MoneyBox } from '../overworld/MoneyBox';
import { openCase } from './BagScreen';
import { runDossier } from './DossierScreen';
import { runLessons } from './LessonsScreen';
import { runFormItem } from './FormItemScreen';
import { runGbaMenu } from './GbaMenu';
import { askYesNoOnMon } from './itemQuestions';
import { giveMailTo } from './mailFlows';
import { runReadMail } from './MailScreen';
import { choosePartyMon, type PartyStage } from './PartyScreen';
import { pokeblockCaseScreen } from './PokeblockCaseScreen';
import { Curtain, wait } from './screenFx';
import { askMoveToForget, sayLearned } from './teachMove';
import { MENU_DEPTH, cryIfTransformed, monName, type MenuContext } from './ui';

/** Lo que se hace con un objeto desde la mochila o desde un estuche: usarlo, darlo a un Pokémon y venderlo. */

/** Objetos que se usan sin elegir Pokémon (y fuera del menú). */
const NO_TARGET = new Set(['escape', 'fishing', 'bike', 'itemfinder', 'vs_seeker', 'honey', 'field_script']);
/** Los que abren una pantalla propia. */
const OPENS_SCREEN = new Set(['pokeblock_case', 'dossier', 'lessons', 'case']);
/** Los que solo dicen algo, sin salir de la mochila. */
const STAYS = new Set(['counter', 'encounter_flute', 'repel', 'lure', 'exp_share', 'poke_flute']);

/** Vende un objeto: pide cuántos, dice el precio y cobra. */
export const sellItem = async (ctx: MenuContext, seller: MartSellController, item: Item, owned: number): Promise<void> => {
  const ask = seller.ask(String(item.id), owned);
  if (ask.max <= 0) {
    await ctx.say(ask.message);
    return;
  }
  // DisplayCurrentMoneyWindow: ventana 1,1 con la etiqueta MONEY.
  const money = new MoneyBox(ctx.scene, 'money', MENU_DEPTH + 30);
  money.show(seller.money());
  try {
    let quantity = 1;
    if (!ask.single) {
      await ctx.dialog.show([ask.message], 'none', false);
      quantity = await ctx.dialog.chooseQuantity({ max: ask.max, unitPrice: ask.unitPrice });
      if (quantity <= 0) return;
    }
    const confirm = ask.single ? ask.message : seller.confirmText(String(item.id), quantity);
    if (!(await ctx.dialog.show([confirm], 'yesno'))) return;
    const result = await seller.sell(String(item.id), quantity);
    money.show(seller.money());
    for (const m of result.messages) await ctx.dialog.show([m], 'none');
  } finally {
    ctx.dialog.close();
    money.destroy();
  }
};

/**
 * Da un objeto a un Pokémon del equipo (TryGiveItemOrMailToSelectedMon): si ya lleva uno, pregunta si cambiarlos; con una carta, hay que
 * quitársela antes. Las cartas se escriben al darlas; si se deja de escribir, todo queda como estaba y devuelve false.
 */
export const giveTo = async (ctx: MenuContext, partyIndex: number, item: Item, stage: PartyStage): Promise<boolean> => {
  const { catalog } = ctx;
  const mon = ctx.app.queries.player()?.party[partyIndex];
  if (!mon) return true;
  const { mail } = await ctx.app.queries.gameConfig();
  const before = mon.heldItemId ?? null;
  const beforeName = before ? catalog.items.get(before)?.name ?? before : '';
  if (before && isMailItem(mail, before)) {
    await ctx.say(tr('gText_RemoveMailBeforeItem'));
    return true;
  }
  if (before && !(await ctx.say(textPages('gText_PkmnAlreadyHoldingItemSwitch', { STR_VAR_1: monName(catalog, mon), STR_VAR_2: beforeName }).join('\n\n'), true))) return true;
  const give = (itemId: string): Promise<Result<void>> => ctx.app.commands.dispatch({ type: 'party.give_item', partyIndex, itemId });
  let error: DomainError | null = null;
  if (isMailItem(mail, String(item.id))) {
    const taken = before ? await ctx.app.commands.dispatch({ type: 'party.take_item', partyIndex }) : null;
    if (taken && !taken.ok) error = taken.error;
    else if (!(await giveMailTo(ctx, partyIndex, String(item.id), stage))) {
      if (before) await give(before);
      return false;
    }
  } else {
    const result = await give(String(item.id));
    if (!result.ok) error = result.error;
  }
  cryIfTransformed(ctx, mon);
  if (error) await ctx.say(errorText(error));
  else await ctx.say(before ? tr('gText_SwitchedPkmnItem', { STR_VAR_1: item.name, STR_VAR_2: beforeName }) : tr('gText_PkmnWasGivenItem', { STR_VAR_1: monName(catalog, mon), STR_VAR_2: item.name }));
  return true;
};

/** ¿Hay a quién dárselo o en quién usarlo? Si no, avisa (Task_Give_PrintThereIsNoPokemon). */
const someoneToUseIt = async (ctx: MenuContext): Promise<boolean> => {
  if ((ctx.app.queries.player()?.party.length ?? 0) > 0) return true;
  await ctx.say(tr('gText_NoPokemon'));
  return false;
};

/**
 * DAR desde la mochila o un estuche (CB2_ChooseMonToGiveItem): a quién. Las MO y lo importante no se pueden llevar.
 * @param leave Deja paso al equipo.
 */
export const giveItem = async (ctx: MenuContext, item: Item, leave: () => Promise<void>): Promise<void> => {
  if (item.important) {
    await ctx.say(tr('bag.cant_be_held', { STR_VAR_1: item.name }));
    return;
  }
  if (!(await someoneToUseIt(ctx))) return;
  await leave();
  await choosePartyMon(ctx, { prompt: tr('gText_GiveToWhichPokemon') }, 0, async (index, stage) => {
    await giveTo(ctx, index, item, stage);
    return 'done';
  });
};

/**
 * USAR desde la mochila o un estuche. Devuelve true si hay que cerrar el menú.
 * @param leave Deja paso a otra pantalla. (Lo que se usa en el mundo no lo necesita: mientras tanto el menú no se ve, y si no se puede, se dice encima.)
 */
export const useFromBag = async (ctx: MenuContext, item: Item, leave: () => Promise<void>): Promise<boolean> => {
  // La regadera o una baya con lo que hay delante (ItemUseOutOfBattle_WailmerPail, ItemUseOutOfBattle_Berry).
  if (await ctx.app.queries.hasItemTarget(item)) {
    const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null }));
    if (!result.ok) await ctx.say(errorText(result.error));
    return result.ok;
  }
  if (item.usage !== 'field' && item.usage !== 'both') {
    await ctx.say(tr('error.item.cant_use'));
    return false;
  }
  // USAR una carta (ItemUseOutOfBattle_Mail): se ve el papel en blanco.
  if (isMailItem((await ctx.app.queries.gameConfig()).mail, String(item.id))) {
    await leave();
    await runReadMail(ctx, { itemId: String(item.id), words: [], author: '', species: '', playerGender: ctx.app.queries.player()?.gender ?? 'male' }, false);
    return false;
  }
  const { kind } = item.effect;
  if (!NO_TARGET.has(kind) && !STAYS.has(kind)) {
    if (!OPENS_SCREEN.has(kind) && !(await someoneToUseIt(ctx))) return false;
    await leave();
  }
  return useItem(ctx, item);
};

/** SELECT en el mapa con un objeto registrado: si abre una pantalla, el mundo se va a negro y vuelve al cerrarla. */
export const useRegisteredItem = async (ctx: MenuContext, item: Item): Promise<void> => {
  if (!OPENS_SCREEN.has(item.effect.kind)) {
    await useItem(ctx, item, true);
    return;
  }
  const curtain = new Curtain(ctx);
  await curtain.close();
  curtain.back();
  await useItem(ctx, item, true);
  await curtain.open();
};

/** Lo que dicen el Monedero, el Bote de Polvo y las flautas Blanca y Negra. */
const itemNotice = (item: Item, player: { readonly name: string; readonly coins?: number; readonly berryPowder?: number } | null): string => {
  if (item.effect.kind === 'counter') {
    return item.effect.of === 'coins'
      ? tr('item_use.sText_CoinCase', { STR_VAR_1: player?.coins ?? 0 })
      : tr('item_use.sText_PowderQty', { STR_VAR_1: player?.berryPowder ?? 0 });
  }
  const lured = item.effect.kind === 'encounter_flute' && item.effect.rate === 'up';
  return tr(lured ? 'item_use.sText_UsedVar2WildLured' : 'item_use.sText_UsedVar2WildRepelled', { PLAYER: player?.name ?? '', STR_VAR_2: item.name });
};

/** gText_* con el nombre de cada estadística (ItemEffectToStatString). */
const EV_STAT_TEXT = { hp: 'gText_HP3', attack: 'gText_Attack3', defense: 'gText_Defense3', speed: 'gText_Speed2', spAttack: 'gText_SpAtk3', spDefense: 'gText_SpDef3' } as const;

/** Nombres de habilidad para el aviso de la Cápsula y el Parche Habilidad. */
const abilityNames = new Map<string, string>();

/** Mensaje tras usar un objeto en un Pokémon (según lo que ha cambiado). */
const resultMessage = (ctx: MenuContext, item: Item, before: PokemonData | undefined, after: PokemonData | undefined): string => {
  const used = tr('gText_PlayerUsedVar2', { PLAYER: ctx.app.queries.player()?.name ?? '', STR_VAR_2: item.name });
  if (!before || !after) return used;
  const name = monName(ctx.catalog, after);
  // ItemUseCB_ReduceEV.
  if (item.effect.kind === 'ev_reduce') {
    const { stat } = item.effect;
    const fell = after.evs[stat] !== before.evs[stat];
    const key = after.friendship === before.friendship ? 'gText_PkmnAdoresBaseVar2Fell' : fell ? 'gText_PkmnFriendlyBaseVar2Fell' : 'gText_PkmnFriendlyBaseVar2CantFall';
    return tr(key, { STR_VAR_1: name, STR_VAR_2: tr(EV_STAT_TEXT[stat]) });
  }
  if (before.currentHp === 0 && after.currentHp > 0) return tr('gText_PkmnHPRestoredByVar2', { STR_VAR_1: name, STR_VAR_2: after.currentHp });
  if (after.currentHp > before.currentHp) return tr('gText_PkmnHPRestoredByVar2', { STR_VAR_1: name, STR_VAR_2: after.currentHp - before.currentHp });
  if (before.status.kind !== 'none' && after.status.kind === 'none') return tr(({ poison: 'gText_PkmnCuredOfPoison', toxic: 'gText_PkmnCuredOfPoison', sleep: 'gText_PkmnWokeUp2', burn: 'gText_PkmnBurnHealed', freeze: 'gText_PkmnThawedOut', paralysis: 'gText_PkmnCuredOfParalysis', frostbite: 'gText_PkmnFrostbiteHealed' } as Record<string, string>)[before.status.kind] ?? 'gText_PPWasRestored', { STR_VAR_1: name });
  if (after.level > before.level) return tr('STRINGID_PKMNGREWTOLV', { B_BUFF1: name, B_BUFF2: after.level });
  if (item.effect.kind === 'ev_reset') return tr('party_menu.sText_BasePointsResetToZero', { STR_VAR_1: name });
  if (item.effect.kind === 'mint') return tr('party_menu.Task_Mint.sText_doneText', { STR_VAR_1: name, STR_VAR_2: item.name });
  if (item.effect.kind === 'dynamax_candy') return tr('party_menu.Task_DynamaxCandy.sText_doneText', { STR_VAR_1: name });
  if (item.effect.kind === 'ability') return tr('party_menu.sText_doneText', { STR_VAR_1: name, STR_VAR_2: abilityNames.get(String(after.abilityId)) ?? String(after.abilityId) });
  const pp = (p: PokemonData) => p.moves.reduce((n, m) => n + m.pp, 0);
  if (pp(after) > pp(before)) return tr('gText_PPWasRestored');
  return used;
};

/**
 * Usar un objeto desde la mochila. Devuelve true si hay que cerrar el menú.
 * @param registered Se usa con SELECT desde el mapa, sin pasar por la mochila.
 */
export const useItem = async (ctx: MenuContext, item: Item, registered = false): Promise<boolean> => {
  const { catalog } = ctx;
  // ItemUseOutOfBattle_PokeblockCase: el estuche en modo campo y luego otra vez la mochila.
  if (item.effect.kind === 'pokeblock_case') {
    await pokeblockCaseScreen(ctx, 'field');
    return false;
  }
  if (item.effect.kind === 'dossier') {
    await runDossier(ctx, registered);
    return false;
  }
  if (item.effect.kind === 'lessons') {
    await runLessons(ctx, registered);
    return false;
  }
  if (item.effect.kind === 'case') return (await openCase(ctx, item, 'field', { registered })) === true;
  if (item.effect.kind === 'counter' || item.effect.kind === 'encounter_flute') {
    const result = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    if (!result.ok) await ctx.say(errorText(result.error));
    else {
      if (item.effect.kind === 'encounter_flute') ctx.audio?.playSound('se_glass_flute');
      await ctx.say(itemNotice(item, ctx.app.queries.player()));
    }
    return false;
  }
  // Repelentes y cebos (Task_StartUseRepel): el aviso y se sigue en la mochila.
  if (item.effect.kind === 'repel' || item.effect.kind === 'lure') {
    const result = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    if (result.ok) ctx.audio?.playSound('se_repel');
    await ctx.say(result.ok ? tr('gText_PlayerUsedVar2', { PLAYER: ctx.app.queries.player()?.name ?? '', STR_VAR_2: item.name }) : errorText(result.error));
    return false;
  }
  // Repartir Experiencia como objeto clave: se enciende o se apaga.
  if (item.effect.kind === 'exp_share') {
    const done = await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    const player = ctx.app.session.player;
    if (done.ok && player) await ctx.say(tr(featureOn(ctx.catalog, 'expShare.teamFlag', player) ? 'gText_ExpShareOn' : 'gText_ExpShareOff'));
    else if (!done.ok) await ctx.say(errorText(done.error));
    return false;
  }
  // Poké Flauta: su melodía y quién se despierta.
  if (item.effect.kind === 'poke_flute') {
    const asleep = (ctx.app.queries.player()?.party ?? []).some((p) => p.status.kind === 'sleep' && !p.isEgg);
    if (!asleep) {
      await ctx.say(tr('item_use.sText_PlayedPokeFluteCatchy'));
      return false;
    }
    void ctx.audio?.playFanfare('mus_rg_poke_flute');
    await ctx.say(tr('item_use.sText_PlayedPokeFlute'));
    await ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null });
    await wait(ctx.scene, 60);
    await ctx.say(tr('item_use.sText_PokeFluteAwakenedMon'));
    return false;
  }
  if (NO_TARGET.has(item.effect.kind)) {
    const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: null }));
    if (result.ok) return true;
    await ctx.say(errorText(result.error));
    return false;
  }
  if (item.effect.kind === 'form_change' || item.effect.kind === 'form_menu' || item.effect.kind === 'fusion') {
    await runFormItem(ctx, item);
    return false;
  }
  const teach = item.effect.kind === 'teach_move' ? item.effect.moveId : null;
  // BootUpSoundTMHM.
  if (teach) ctx.audio?.playSound('se_pc_login');
  // Después de usarlo se sigue eligiendo mientras queden (Task_ReturnToChooseMonAfterText).
  const left = (): 'again' | 'done' => ((ctx.app.queries.player()?.inventory[item.pocket] ?? []).some((s) => s.itemId === item.id) && !teach ? 'again' : 'done');
  await choosePartyMon(ctx, {
    prompt: tr(teach ? 'gText_TeachWhichPokemon' : 'gText_UseOnWhichPokemon'),
    ...(teach
      ? {
          tag: (p: PokemonData) => {
            if (p.moves.some((m) => m.moveId === teach)) return { label: tr('gText_Learned'), ok: false };
            const able = catalog.species.get(p.speciesId)?.teachableMoves?.includes(teach as never) ?? false;
            return able ? { label: tr('gText_Able'), ok: true } : { label: tr('gText_NotAble'), ok: false };
          },
        }
      : {}),
  }, 0, async (index, stage) => {
    const mon = ctx.app.queries.player()?.party[index];
    return mon ? useOnMon(ctx, item, mon, stage).then((used) => (used ? left() : 'again')) : 'done';
  });
  return false;
};

/** Usa el objeto en ese Pokémon, con sus preguntas y mensajes. Devuelve si se ha usado. */
const useOnMon = async (ctx: MenuContext, item: Item, mon: PokemonData, stage: PartyStage): Promise<boolean> => {
  const { catalog } = ctx;
  const teach = item.effect.kind === 'teach_move' ? item.effect.moveId : null;
  // Mentas, Cápsula y Parche Habilidad: preguntan antes.
  if (item.effect.kind === 'mint' || item.effect.kind === 'ability') {
    if (!(await askYesNoOnMon(ctx, item, mon))) return false;
  }
  let forgetMoveIndex: number | null = null;
  let moveIndex: number | null = null;
  const moveName = (id: string): string => catalog.moves.get(id as never)?.name ?? id;
  if (teach && mon.moves.length >= 4) {
    forgetMoveIndex = await askMoveToForget(ctx, mon, teach, stage);
    if (forgetMoveIndex === null) return false;
  }
  if ((item.effect.kind === 'restore_pp' && !item.effect.allMoves) || item.effect.kind === 'pp_up') {
    moveIndex = await runGbaMenu(ctx, mon.moves.map((m) => moveName(String(m.moveId))), { left: 19, top: 1, width: 10, depth: MENU_DEPTH + 40 });
    if (moveIndex < 0) return false;
  }
  // Las evoluciones y los caramelos llevan su escena en el mundo; lo demás se ve en la pantalla del equipo.
  const use = () => ctx.app.commands.dispatch({ type: 'item.use', itemId: item.id, targetUid: mon.uid, forgetMoveIndex, moveIndex });
  const scene = item.effect.kind === 'evolution' || item.effect.kind === 'level_up' || item.effect.kind === 'exp_candy';
  const result = scene ? await ctx.inWorld(use) : await use();
  if (!result.ok) {
    await ctx.say(errorText(result.error));
    return false;
  }
  const after = ctx.app.queries.player()?.party.find((p) => p.uid === mon.uid);
  if (teach) {
    await sayLearned(ctx, mon, teach);
  }
  else {
    // La escena de los caramelos y las piedras ya lo ha dicho.
    if (scene) return true;
    // Las flautas de cristal no se gastan (IsItemFlute).
    ctx.audio?.playSound(item.reusable ? 'se_glass_flute' : 'se_use_item');
    await stage.show();
    if (item.effect.kind === 'ability' && after) abilityNames.set(String(after.abilityId), (await ctx.app.queries.ability(String(after.abilityId)))?.name ?? '');
    await ctx.say(resultMessage(ctx, item, mon, after));
  }
  return true;
};
