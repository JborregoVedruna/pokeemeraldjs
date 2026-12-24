import { dexMoves, feature, text as tr, type DexMove, type Move } from '@pokejs/core';
import { measureText, wrapText, type GbaFontId } from '../../gba/GbaFonts';
import { TEXT_COLORS } from '../../gba/GbaText';
import { Layer } from '../frameScreen';
import { catchText, eggGroupsText, friendshipText, genderText, hatchText, hgssText } from './hgssLogic';
import { Icons, showPage, type Destination } from './hgssPages';
import { queueTypes, typeIcon, type PageHost } from './infoPages';
import { DEPTH, dexColors, look, pic } from './shared';

/** data/contest.json (el atractivo y la interferencia de cada efecto). */
const CONTEST_DATA = 'contest:data';
/** El orden de summary/category_icons.png. */
const CATEGORIES = ['physical', 'special', 'status'];

/** Cifras alineadas a la derecha en `digits` huecos (STR_CONV_MODE_RIGHT_ALIGN). */
const right = (value: number, digits: number): string => '{UNK_SPACER}'.repeat(Math.max(0, digits - String(value).length)) + value;

/** ESTADÍSTICAS (Task_LoadStatsScreen): los datos de cría y combate y todos sus movimientos. A cambia a lo que da y a los concursos. */
export const statsPage = async (host: PageHost): Promise<Destination> => {
  const { dex, entry, species } = host;
  const { ctx } = dex;
  const { scene, catalog } = ctx;
  const colors = dexColors(dex);
  const machines = new Map([...catalog.items.values()].flatMap((i) => (i.effect.kind === 'teach_move' ? [[String(i.effect.moveId), i] as const] : [])));
  const moves = dexMoves(species, catalog.species, {
    eggMovesForEvolutions: feature(dex.config, 'pokedex.eggMovesForEvolutions'),
    machinesByNumber: feature(dex.config, 'pokedex.machinesByNumber'),
    machineOf: (id) => (machines.has(id) ? machines.get(id)?.number ?? 0 : undefined),
  });
  /** Lo que se enseña al lado de cada movimiento: huevo, caramelo, máquina o tutor. */
  const itemOf = ({ from, moveId }: DexMove): string => ({ egg: 'lucky_egg', level: 'rare_candy', machine: machines.get(moveId)?.id ?? '', tutor: 'teachy_tv' })[from];
  const itemKey = (id: string): string => `pokedex:item:${id}`;
  const base = new Layer(scene, 'pokedex', DEPTH.text);
  const icons = new Icons(host, base);
  await icons.load([species]);
  const known = moves.flatMap((m) => catalog.moves.get(m.moveId) ?? []);
  await ctx.load(() => {
    queueTypes(ctx, known.flatMap((m) => [m.type, ...(m.contest ? [`contest_${m.contest.category}`] : [])]));
    for (const id of new Set(moves.map(itemOf))) {
      const icon = catalog.items.get(id)?.icon;
      if (icon && !scene.textures.exists(itemKey(id))) scene.load.image(itemKey(id), ctx.asset(icon));
    }
    if (!scene.textures.exists('summary:category_icons')) scene.load.spritesheet('summary:category_icons', ctx.asset('summary/category_icons.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.cache.json.exists(CONTEST_DATA)) scene.load.json(CONTEST_DATA, ctx.asset('../data/contest.json'));
  });
  const effects = (scene.cache.json.get(CONTEST_DATA) as { effects?: Record<string, { appeal: number; jam: number }> } | undefined)?.effects;

  /** Escribe en una ventana que empieza en (ox, oy). */
  const writer = (layer: Layer, ox: number, oy: number) => (value: string, x: number, y: number, white = false, font: GbaFontId = 'small'): void =>
    void layer.text(value, ox + x, oy + y, { font, colors: white ? colors.white : colors.text });
  base.image(pic(dex.skin, `stats${entry.owned ? '' : '_unowned'}_${look(dex)}`), 0, 0, DEPTH.back, 0);
  icons.add(species, 18, 31);
  base.text(hgssText(dex.skin?.lowercase ? 'Stats_Buttons_Decapped' : 'Stats_Buttons'), 9, 144, { font: 'small', colors: TEXT_COLORS.white });
  // PrintStatsScreen_NameGender
  const title = writer(base, 0, 16);
  title(species.name, 38, 0, false, measureText('small', species.name) <= 55 ? 'small' : 'small_narrower');
  title(`{NO}${String(entry.number).padStart(4, '0')}`, 38, 10);
  title(genderText(species.genderRatio), 38, 20);

  /** Con A: lo que da al vencerlo, su cría y los concursos. */
  let extra = false;
  let selected = 0;
  const row = (i: number): number => 5 + 11 * i;
  const drawSide = (layer: Layer): void => {
    const put = writer(layer, 0, 48);
    const toRight = (value: string, y: number): void => put(value, 93 - measureText('small', value), y);
    const { baseStats: s, evYield: ev } = species;
    // PrintStatsScreen_Left
    if (!extra) {
      ([['HP', s.hp, 'Speed', s.speed], ['Attack', s.attack, 'SpAttack', s.spAttack], ['Defense', s.defense, 'SpDefense', s.spDefense]] as const).forEach(([a, first, b, second], i) => {
        put(hgssText(`Stats_${a}`), 8, row(i));
        put(right(first, 3), 31, row(i));
        put(hgssText(`Stats_${b}`), 51, row(i));
        put(right(second, 3), 78, row(i));
      });
      put(hgssText('Stats_CatchRate'), 8, row(3));
      put(catchText(species.catchRate), 51, row(3));
      put(hgssText('Stats_Growthrate'), 8, row(4));
      toRight(hgssText(`Stats_${species.growthRate.toUpperCase()}`), row(4));
    } else {
      const given = ([['HP', ev.hp], ['Speed', ev.speed], ['Attack', ev.attack], ['SpAttack', ev.spAttack], ['Defense', ev.defense], ['SpDefense', ev.spDefense]] as const).filter(([, n]) => n > 0);
      given.forEach(([name, n], i) => put(hgssText(`Stats_${name}`) + hgssText(`Stats_EV_Plus${Math.min(3, n)}`), 8 + (given.length < 3 ? 43 : 29) * i, row(0)));
      put(hgssText('Stats_ExpYield'), 8, row(1));
      put(right(species.baseExpYield, 3), 78, row(1));
      put(hgssText('Stats_Friendship'), 8, row(2));
      toRight(friendshipText(species.baseFriendship), row(2));
      const hatch = hatchText(species.eggCycles, species.eggGroups ?? []);
      put(hgssText('Stats_EggCycles'), 8, row(3));
      put(hatch.text, hatch.x, row(3));
      put(eggGroupsText(species.eggGroups ?? []), 8, row(4));
    }
    // PrintStatsScreen_Abilities: las normales o, con A, la oculta.
    const ability = writer(layer, 96, 96);
    const own = extra ? [species.hiddenAbility] : [...new Set(species.abilities)].slice(0, 2);
    own.forEach((id, i) => {
      const info = id ? catalog.abilities?.get(id) : undefined;
      ability(info?.name ?? tr('gText_ThreeDashes'), 5, 3 + 30 * i, true);
      ability(info?.description ?? '', 5, 17 + 30 * i);
    });
  };
  const drawContest = (layer: Layer, move: Move): void => {
    const effect = move.contest && effects?.[move.contest.effect];
    const hearts = (n = 0): number => (n === 0xff ? 0 : Math.floor(n / 10));
    typeIcon(layer, `contest_${move.contest?.category ?? 'cool'}`, 151, 20);
    if (move.contest) writer(layer, 96, 48)(tr(`contest_effect.${move.contest.effect}`), 5, 5);
    const bottom = writer(layer, 96, 80);
    bottom(tr('gText_Appeal'), 8, 3);
    bottom(`${hgssText('PlusSymbol')}${hearts(effect?.appeal)}`, 53, 3);
    bottom(tr('gText_Jam'), 74, 3);
    bottom(`${hgssText('Stats_Minus')}${hearts(effect?.jam)}`, 127, 3);
  };
  const drawBattle = (layer: Layer, move: Move): void => {
    const number = (n: number, from: number): string => (n < from ? tr('gText_ThreeDashes') : right(n, 3));
    typeIcon(layer, move.type, 151, 20);
    writer(layer, 96, 48)(wrapText('small', move.description, 136), 5, 5);
    const bottom = writer(layer, 96, 80);
    bottom(tr('gText_Power'), 8, 3);
    bottom(number(move.power, 2), 53, 3);
    layer.keep(scene.add.image(139, 90, 'summary:category_icons', CATEGORIES.indexOf(move.category)).setDepth(DEPTH.over).setScrollFactor(0));
    bottom(tr('gText_Accuracy2'), 74, 3);
    bottom(number(move.accuracy, 1), 122, 3);
  };
  const drawMove = (layer: Layer): void => {
    const shown = moves[selected];
    const move = shown && catalog.moves.get(shown.moveId);
    if (!shown || !move) return;
    const top = writer(layer, 96, 16);
    top(hgssText('Stats_MoveSelectedMax', { STR_VAR_1: right(selected + 1, 3), STR_VAR_2: right(moves.length, 3) }), 4, 4, true);
    if (shown.from === 'level') {
      top(hgssText('Stats_MoveLevel'), 118, 6);
      top(String(shown.level ?? 0), 118, 17);
    } else top(shown.from === 'machine' ? machines.get(shown.moveId)?.name ?? '' : tr('gText_ThreeDashes'), 118, 12);
    top(move.name, 5, 20);
    const item = itemKey(itemOf(shown));
    if (scene.textures.exists(item)) layer.keep(scene.add.image(187, 23, item).setOrigin(0).setDepth(DEPTH.over).setScrollFactor(0));
    (extra ? drawContest : drawBattle)(layer, move);
  };

  let side = new Layer(scene, 'pokedex', DEPTH.text);
  let detail = new Layer(scene, 'pokedex', DEPTH.text);
  const refresh = (all: boolean): void => {
    if (all) {
      side.destroy();
      drawSide((side = new Layer(scene, 'pokedex', DEPTH.text)));
    }
    detail.destroy();
    drawMove((detail = new Layer(scene, 'pokedex', DEPTH.text)));
  };
  refresh(true);
  const se = (id: string): void => ctx.audio?.playSound(id);
  const next = await showPage(host, base, (b, frame) => {
    icons.animate(frame);
    if (b.new('a')) {
      se('se_dex_page');
      extra = !extra;
      refresh(true);
    }
    if (b.new('b')) return se('se_pc_off'), 'exit';
    const to = selected + (b.repeat('up') ? -1 : b.repeat('down') ? 1 : 0);
    if (to !== selected && to >= 0 && to < moves.length) {
      selected = to;
      se('se_select');
      refresh(false);
    }
    if (b.new('left')) return se('se_pin'), 'area';
    if (b.new('right')) {
      if (entry.owned) return se('se_pin'), 'evolutions';
      se('se_failure');
    }
    return undefined;
  });
  side.destroy();
  detail.destroy();
  return next;
};
