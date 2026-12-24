import { EMPTY_CONDITION, text as tr, type ConditionStat, type PokemonData } from '@pokejs/core';
import { measureText } from '../../gba/GbaFonts';
import { conditionSparkles, drawGraph, loadConditionIcons } from '../conditionGraph';
import { conditionGraphPoints, EMPTY_GRAPH, graphStep, type GraphPoint } from '../conditionLogic';
import { Layer, runFrames } from '../frameScreen';
import { loadMarkings, markingsTexture, runMarkingsMenu } from '../markings';
import { everyFrame } from '../screenFx';
import { runMonList } from './monListPage';
import { monPicture, monTextPieces } from './monText';
import { DEPTH, type PokenavShell } from './shell';

type Found = ReturnType<PokenavShell['ctx']['app']['pokenav']['searchCondition']>[number];

const PICTURE = { x: 38, y: 104, hidden: -80, step: 24 } as const;

/**
 * El gráfico de condición (pokenav_conditions.c): el del equipo, con la lista de la derecha y su CANCELAR, o el de los
 * resultados de BUSCAR (`found`), con su puesto, su caja y sus marcas. Devuelve por dónde iba.
 */
const runGraph = async (shell: PokenavShell, party: readonly PokemonData[], found: Found[] | null, start: number): Promise<number> => {
  const { ctx, data: { condition: colors } } = shell;
  const { scene } = ctx;
  const mons = found ? found.map((e) => e.mon) : party;
  const background = found ? 'cond_graph_search' : 'cond_graph';
  await ctx.load(() => {
    loadConditionIcons(ctx);
    if (found) loadMarkings(ctx, 'pokenav');
    if (!scene.textures.exists(`pokenav:${background}`)) scene.load.image(`pokenav:${background}`, ctx.asset(`pokenav/${background}.png`));
  });
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  layer.image(background, 0, 0, DEPTH.back, 0);
  const graph = layer.keep(scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.device));
  const picture = layer.keep(scene.add.image(PICTURE.x + PICTURE.hidden, PICTURE.y, '__DEFAULT').setDepth(DEPTH.sprites).setScrollFactor(0));
  let index = start;
  // Las opciones: al buscar, solo los Pokémon; en el equipo, también CANCELAR.
  const count = mons.length + (found ? 0 : 1);

  // ---- a la derecha, la lista del equipo; al buscar, las marcas
  const balls = found ? [] : mons.map((_m, i) => layer.image('cond_ball', 226, i * 20 + 8, DEPTH.sprites));
  const cancel = found ? null : layer.image('cond_cancel_1', 222, 6 * 20 + 8, DEPTH.sprites);
  if (!found) for (let i = mons.length; i < 6; i++) layer.image('cond_placeholder', 230, i * 20 + 8, DEPTH.sprites);
  const marks = found ? layer.keep(scene.add.image(192, 32, markingsTexture('pokenav'), 0).setDepth(DEPTH.device).setScrollFactor(0)) : null;
  const showList = (): void => {
    balls.forEach((b, i) => b.setFrame(i === index ? 0 : 1));
    cancel?.setTexture(`pokenav:cond_cancel_${index === mons.length ? 0 : 1}`);
    marks?.setFrame(mons[index]?.markings ?? 0);
  };

  let texts = new Layer(scene, 'pokenav', DEPTH.text);
  const showTexts = (): void => {
    texts.destroy();
    texts = new Layer(scene, 'pokenav', DEPTH.text);
    const mon = mons[index];
    if (!mon) return;
    for (const p of monTextPieces(ctx, mon, { ...colors.text, male: colors.male, female: colors.female }, 57)) texts.text(p.text, 104 + p.x, 9, { colors: p.colors, ...(p.font ? { font: p.font } : {}) });
    const entry = found?.[index];
    if (!entry) return;
    texts.text(entry.box ?? tr('gText_InParty'), 104, 25, { colors: colors.text });
    texts.text(tr('gText_Number'), 12, 49, { colors: colors.text });
    texts.text(String(entry.rank), 8 + 52 - measureText('normal', String(entry.rank)), 49, { colors: colors.text });
  };

  let points: readonly GraphPoint[] = EMPTY_GRAPH;
  const pointsOf = (mon: PokemonData | undefined): readonly GraphPoint[] => (mon ? conditionGraphPoints({ ...EMPTY_CONDITION, ...mon.condition }) : EMPTY_GRAPH);
  let sparkles: { destroy(): void } | null = null;
  /** El gráfico cambia en diez fotogramas mientras el Pokémon sale y entra otro por la izquierda. */
  const change = async (to: readonly GraphPoint[], { out, enter }: { readonly out: boolean; readonly enter: PokemonData | undefined }): Promise<void> => {
    sparkles?.destroy();
    sparkles = null;
    const key = enter ? await monPicture(ctx, enter) : null;
    const from = points;
    points = to;
    let leaving = out;
    let x = out ? 0 : PICTURE.hidden;
    const swap = (): void => {
      showTexts();
      if (key) picture.setTexture(key, 0);
    };
    if (!out) swap();
    await everyFrame(scene, (f) => {
      drawGraph(graph, graphStep(from, to, f));
      if (leaving) {
        x = Math.max(PICTURE.hidden, x - PICTURE.step);
        if (x === PICTURE.hidden) {
          leaving = false;
          swap();
        }
      } else if (enter) x = Math.min(0, x + PICTURE.step);
      picture.setX(PICTURE.x + x);
      return f >= 9 && !leaving && (!enter || x === 0);
    }).done;
    if (enter) sparkles = conditionSparkles(picture, enter.condition?.sheen ?? 0, 'pokenav:cond_sparkle');
  };

  showList();
  showTexts();
  shell.setHelp(found ? 'condition_mon_status' : 'none');
  await Promise.all([shell.fade('in'), ...(found ? [] : [shell.showMain('condition', { top: 16 }), shell.showSub('party', { top: 16 })])]);
  await change(pointsOf(mons[index]), { out: false, enter: mons[index] });
  for (;;) {
    const button = await runFrames(ctx, (b) => {
      if (b.held('up') && (!found || index > 0)) return 'up';
      if (b.held('down') && (!found || index < count - 1)) return 'down';
      if (b.new('b')) return 'b';
      return b.new('a') && (found || index === mons.length) ? 'a' : undefined;
    });
    ctx.audio?.playSound('se_select');
    if (button === 'b' || (button === 'a' && !found)) break;
    if (button === 'a') {
      const entry = found?.[index];
      if (!entry) continue;
      shell.setHelp('condition_markings');
      const markings = await runMarkingsMenu(ctx, 176, 32, DEPTH.icons, entry.mon.markings ?? 0);
      ctx.app.pokenav.setMarkings(entry.loc, markings);
      if (found) found[index] = { ...entry, mon: { ...entry.mon, markings } };
      (mons as PokemonData[])[index] = { ...entry.mon, markings };
      showList();
      shell.setHelp('condition_mon_status');
      continue;
    }
    const before = mons[index];
    index = (index + (button === 'up' ? count - 1 : 1)) % count;
    showList();
    await change(pointsOf(mons[index]), { out: !!before, enter: mons[index] });
  }
  await change(EMPTY_GRAPH, { out: !!mons[index], enter: undefined });
  await Promise.all([shell.fade('out'), found ? null : shell.slideHeader('down')]);
  if (!found) shell.clearLeft();
  texts.destroy();
  layer.destroy();
  return index;
};

/** CONDICIÓN > EQUIPO. */
export const runPartyCondition = async (shell: PokenavShell, party: readonly PokemonData[]): Promise<void> => {
  await runGraph(shell, party.filter((m) => !m.isEgg), null, 0);
};

/** CONDICIÓN > BUSCAR (pokenav_conditions_search_results.c): la lista, de mayor a menor, y el gráfico de cada uno. */
export const runConditionSearch = async (shell: PokenavShell, stat: ConditionStat): Promise<void> => {
  const found = [...shell.ctx.app.pokenav.searchCondition(stat)];
  const { list, info } = shell.data.condition;
  let start = 0;
  for (let first = true; ; first = false) {
    shell.setHelp('condition_mon_list');
    const picked = await runMonList(shell, {
      image: 'cond_results', mons: found.map((e) => e.mon), start, colors: list, info,
      describe: (i) => [{ text: tr('gText_Number'), x: 4 }, { text: String(found[i]?.rank ?? ''), right: 52 }],
      headers: () => (first ? Promise.all([shell.showMain('condition', { top: 16 }), shell.showSub(stat, { top: 16 })]) : Promise.resolve()),
    });
    if (picked === null) return;
    start = await runGraph(shell, [], found, picked);
  }
};
