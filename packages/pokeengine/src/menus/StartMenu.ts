import { activeContest, contestMinutesLeft, isFrontierPlace } from '@pokejs/core';
import { QUIET_WEATHER } from '../constants';
import { text as tr, feature } from '@pokejs/core';
import { runGbaMenu } from './GbaMenu';
import { MenuNote } from './MenuNote';
import { runBag } from './BagScreen';
import { runOptions } from './OptionsScreen';
import { runParty } from './PartyScreen';
import { runPokedex } from './PokedexScreen';
import { runPhoneDevice } from './PhoneScreen';
import { runPokenav } from './PokenavScreen';
import { runSave } from './SaveScreen';
import { runDexNav, type DexNavPick } from './DexNavScreen';
import { runTrainerCard } from './TrainerCardScreen';
import { runFrontierPass } from './FrontierPassScreen';
import { MENU_DEPTH, type MenuContext } from './ui';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';

type Entry = 'retire' | 'pokedex' | 'dexnav' | 'pokemon' | 'bag' | 'pokenav' | 'phone' | 'player' | 'save' | 'options' | 'exit' | 'rest' | 'pyramid_retire';

/**
 * Menú START (start_menu.c): POKéDEX y POKéNAV solo cuando se tienen, POKéMON con
 * equipo, MOCHILA, el nombre del jugador (su ficha), GUARDAR, OPCIONES y SALIR. El cursor
 * recuerda la última opción. Devuelve cuando se cierra (o cuando algo lo cierra solo).
 */
export const runStartMenu = async (ctx: MenuContext, remembered: { index: number }): Promise<'retire' | 'rest' | 'pyramid_retire' | DexNavPick | void> => {
  const config = await ctx.app.queries.gameConfig();
  for (;;) {
    const player = ctx.app.queries.player();
    if (!player) return;
    const has = (flag: string) => !!flag && player.flags.includes(flag);
    const entries: Entry[] = [];
    // BuildBattlePyramidStartMenu: POKéMON, MOCHILA (la de la Pirámide), JUGADOR, DESCANSAR, RETIRARSE, OPCIONES, SALIR.
    const pyramid = isFrontierPlace(config.frontier, ctx.app.session?.currentMap?.id, 'pyramidFloor', 'pyramidTop');
    if (pyramid) entries.push('pokemon', 'bag', 'player', 'rest', 'pyramid_retire', 'options', 'exit');
    // BuildSafariZoneStartMenu: RETIRARSE primero, sin POKéNAV ni GUARDAR.
    const safari = !!config.safari && has(config.safari.flag);
    // FieldSystem_GetStartMenuButtonInhibitFlags_BugContest: en un concurso de capturas, sin mochila ni guardar.
    const contest = activeContest(player, config.catchContest);
    if (!pyramid) {
      if (safari || contest) entries.push('retire');
      if (has(config.flags.pokedex)) entries.push('pokedex');
      if ((await ctx.app.dexNav.available()).inMenu) entries.push('dexnav');
      if (player.party.length > 0) entries.push('pokemon');
      if (!contest) entries.push('bag');
      if (!safari && has(config.flags.pokenav)) entries.push('pokenav');
      if (!safari && (await ctx.app.phone.available())) entries.push('phone');
      entries.push('player');
      if (!contest && (!safari || feature(config, 'overworld.safariSaving'))) entries.push('save');
      entries.push('options', 'exit');
    }
    const labels = entries.map((e) =>
      e === 'player'
        ? player.name
        : e === 'retire' || e === 'pyramid_retire'
          ? tr('gText_MenuRetire')
          : e === 'rest'
            ? tr('gText_MenuRest')
          : tr({ pokedex: 'gText_MenuPokedex', dexnav: 'gText_MenuDexNav', pokemon: 'gText_MenuPokemon', bag: 'gText_MenuBag', pokenav: 'gText_MenuPokenav', phone: 'phone.device', save: 'gText_MenuSave', options: 'gText_MenuOption', exit: 'gText_MenuExit' }[e]),
    );
    // AddStartMenuWindow: ventana 22,1 de 7 casillas y 2·n+2 de alto; filas de 16 px desde y=9 (InitMenuNormal).
    // ShowSafariBallsWindow: ventana 1,1 de 9×4 con "SAFARI BALLS / Stock: n".
    const ballsWindow: { destroy(): void }[] = [];
    if (safari) {
      ballsWindow.push(new GbaWindow(ctx.scene, { left: 1, top: 1, width: 9, height: 4 }, { depth: MENU_DEPTH + 10 }));
      ballsWindow.push(new GbaText(ctx.scene, 8, 8 + 1, tr('gText_SafariBallStock', { STR_VAR_1: String(player.safari?.balls ?? 0).padStart(2, ' ') }), { colors: TEXT_COLORS.dark }).setDepth(MENU_DEPTH + 11).setScrollFactor(0));
    }
    if (contest && config.catchContest) {
      // Las bolas y el tiempo que quedan.
      const left = { balls: String(contest.balls), minutes: String(contestMinutesLeft(contest, config.catchContest, Date.now())) };
      ballsWindow.push(new GbaWindow(ctx.scene, { left: 1, top: 1, width: 10, height: 4 }, { depth: MENU_DEPTH + 10 }));
      ballsWindow.push(new GbaText(ctx.scene, 8, 8 + 1, tr('contest.balls', left), { colors: TEXT_COLORS.dark }).setDepth(MENU_DEPTH + 11).setScrollFactor(0));
    }
    // La explicación de cada opción, si el juego las tiene.
    const notes = config.startMenuNotes;
    const note = notes ? new MenuNote(ctx.scene, MENU_DEPTH + 8) : null;
    // Con la barra debajo, el menú va más prieto para no pisarla (CreateStartMenuWindow: 2·n − 1 de alto y filas de 15).
    const layout = note ? { height: entries.length * 2 - 1, textTop: 1, rowHeight: 15 } : { height: entries.length * 2 + 2, textTop: 9 };
    const picked = await runGbaMenu(ctx, labels, {
      left: 22, top: 1, width: 7, ...layout, wrap: true, startCloses: true,
      initial: Math.min(remembered.index, labels.length - 1), depth: MENU_DEPTH + 10,
      onMove: (index) => {
        const key = contest && entries[index] === 'retire' ? 'contest.retire_note' : notes?.[entries[index] ?? ''];
        note?.show(key ? tr(key) : null);
      },
    });
    note?.destroy();
    for (const o of ballsWindow) o.destroy();
    if (picked < 0) return;
    remembered.index = picked;
    const entry = entries[picked];
    if (entry === 'exit' || !entry) return;
    if (entry === 'rest' || entry === 'pyramid_retire') return entry;
    if (entry === 'retire') {
      // StartMenuSafariZoneRetireCallback: se cierra el menú y luego la megafonía pregunta si salir.
      return 'retire';
    }
    if (entry === 'dexnav') {
      // Donde no sale nada, no se abre (MapHasNoEncounterData).
      if (!(await ctx.app.dexNav.available()).opens) continue;
      const pick = await runDexNav(ctx);
      if (pick) return pick;
      continue;
    }
    // Algunas pantallas cierran el menú del todo (usar un movimiento de campo, un objeto en el mundo…).
    let close = false;
    if (entry !== 'save') ctx.scene.game.events.emit(QUIET_WEATHER, true);
    if (entry === 'pokedex') await runPokedex(ctx);
    else if (entry === 'pokemon') close = await runParty(ctx, { mode: 'field' });
    else if (entry === 'bag') close = await runBag(ctx);
    else if (entry === 'pokenav') close = await runPokenav(ctx);
    else if (entry === 'phone') await runPhoneDevice(ctx);
    else if (entry === 'player') {
      // StartMenuPlayerNameCallback: con el Pase del Frente (FLAG_SYS_FRONTIER_PASS), el pase; si no, la ficha.
      if (config.flags.frontierPass && has(config.flags.frontierPass)) {
        const symbols = (config.frontier?.symbolFlags ?? []).map(([silver = '', gold = '']) => (has(silver) ? 1 : 0) + (has(gold) ? 1 : 0));
        await runFrontierPass(ctx, { symbols, battlePoints: player.frontier?.battlePoints ?? 0 });
      } else await runTrainerCard(ctx);
    }
    else if (entry === 'save') close = await runSave(ctx);
    else if (entry === 'options') await runOptions(ctx);
    ctx.scene.game.events.emit(QUIET_WEATHER, false);
    if (close) return;
  }
};
