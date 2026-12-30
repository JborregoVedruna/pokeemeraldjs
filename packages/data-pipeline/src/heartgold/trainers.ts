/** Los entrenadores de HeartGold: sus equipos, sus frases y sus dibujos. */
import type { Trainer, TrainerSlideData, TrainerSlides } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { itemId, moveId, speciesId } from './ids';
import { bounds, cut, paintScanned, readPalette } from './pictures';
import { trainerCapsule } from './seals';
import { trainerPhone } from './phoneScripts';
import { trainerLabel } from './refs';
import type { AnyLabel } from './scripts';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';
import { defeatText, partnerOf } from './translate';

interface RawTrainer {
  readonly class: string;
  readonly name: string;
  readonly items: readonly string[];
  readonly ai_flags: number;
  readonly double: number | string;
  readonly party: readonly { readonly difficulty: number; readonly level: number; readonly species: string; readonly item?: string; readonly moves?: readonly string[]; readonly capsule?: number }[];
  readonly messages: readonly { readonly type: string; readonly message: string }[];
}

/** Un entrenador como lo lee el motor (`trainers.json`), y los dos textos que lleva su guion. */
export type TrainerEntry = Omit<Trainer, 'id'> & { readonly id: string };

const NARC_FRONT = 'a/0/5/8';
const NARC_BACK = 'a/0/0/6';
/** Lo que sale el resto si no está en su tabla (FieldBGM_GetEyesMeetForTrainer). */
const DEFAULT_MEET = 'SEQ_GS_EYE_J_SHOUNEN';

/** `TRAINER_AI_*`: cada bit es una rutina del combate de DS; las que tiene también el motor. */
const AI = ['check_bad_move', 'try_to_faint', 'check_viability', 'force_setup_first_turn', 'risky'] as const;

/** El archivo de dibujos de cada clase: cinco ficheros por clase, y el quinto lleva la imagen. */
export const painted = (source: HeartGoldSource, narc: string, index: number): Texture | null => {
  const files = source.narc(narc);
  const [image, palette] = [files[index * 5 + 4], files[index * 5 + 1]];
  return image && palette ? paintScanned(image, readPalette(palette)) : null;
};

const SIZE = 80;
/** Cuánto se sube como mucho para que los pies queden donde los de GBA. */
const LIFT = 7;

/** El dibujo de frente (el primero de los dos), centrado y con los pies a la altura de los de GBA; `side`, el lado del cuadro. */
export const frontOf = (picture: Texture, side = SIZE): Texture => {
  const first = cut(picture, 0, 0, SIZE, SIZE);
  const box = bounds(first);
  if (!box) return cut(first, 0, 0, side, side);
  const x = Math.round((box.left + box.right + 1) / 2) - side / 2;
  return cut(first, x, side === SIZE ? Math.min(box.top, LIFT) : Math.max(0, box.bottom + 1 - side), side, side);
};

/** Las dos posturas de espaldas en una hoja de cuadros de 64, sin perder la cabeza (lo que sobra por abajo lo tapa la caja de texto). */
export const backOf = (picture: Texture): Texture => {
  const out = new Uint8Array(128 * 64 * 4);
  for (const i of [0, 1]) {
    const frame = cut(picture, i * SIZE, 0, SIZE, SIZE);
    const box = bounds(frame);
    if (!box) continue;
    const piece = cut(frame, Math.max(0, Math.min(16, Math.round((box.left + box.right) / 2) - 32)), Math.min(16, box.top), 64, 64);
    for (let y = 0; y < 64; y++) out.set(piece.rgba.subarray(y * 256, (y + 1) * 256), (y * 128 + i * 64) * 4);
  }
  return { width: 128, height: 64, rgba: out };
};

/** Lo que sale de los entrenadores. */
export interface Trainers {
  readonly trainers: readonly TrainerEntry[];
  readonly partners: readonly TrainerEntry[];
  readonly pictures: readonly Picture[];
  /** Lo que dicen en mitad del combate (`trainer_slides-en.json`). */
  readonly slides: TrainerSlideData;
  /** Sus guiones (`Script_Trainer_*`) y sus textos, ya con los renglones de GBA. */
  readonly labels: Readonly<Record<string, AnyLabel>>;
}

export interface TrainerOptions {
  readonly source: HeartGoldSource;
  readonly machines: ReadonlyMap<string, string>;
  /** Los nombres de las clases, ya leídos. */
  readonly classNames: readonly string[];
  /** Pasa un texto a renglones de GBA. */
  readonly fit: (raw: string) => string;
  /** Los que dan su número de teléfono, y lo que hacen después de vencerlos. */
  readonly phones?: ReadonlySet<string>;
  /** ¿Existe ese objeto en el juego? Los que no, no se llevan. */
  readonly hasItem: (id: string) => boolean;
}

/** Las que llevan una vela en el gimnasio de Iris. */
const CANDLES: ReadonlySet<string> = new Set(['GEORGINA', 'GRACE', 'EDITH', 'MARTHA'].map((name) => `TRAINER_MEDIUM_${name}`));

/** Lo que pasa al vencerlas: medio segundo, suena la vela al apagarse y se quedan sin ella hasta que se vuelve a entrar. */
const candleOut = (name: string): Record<string, AnyLabel> => ({
  [name]: { kind: 'script', commands: [
    { op: 'delay', args: [30] }, { op: 'playse', args: ['SEQ_SE_GS_ROUSOKU_KIERU'] }, { op: 'applymovement', args: ['VAR_LAST_TALKED', `${name}_Out`] }, { op: 'waitmovement', args: [0] },
    { op: 'releaseall', args: [] }, { op: 'end', args: [] },
  ] },
  [`${name}_Out`]: { kind: 'movement', steps: ['transform_itako_'] },
});

/** El nombre de una canción en el motor. */
const song = (name: string): string => name.toLowerCase();

/** Todos los entrenadores, con sus dibujos y sus guiones. */
export const extractTrainers = ({ source, machines, classNames, fit, phones, hasItem }: TrainerOptions): Trainers => {
  const raw = source.json<{ readonly trainers: readonly RawTrainer[] }>('files/poketool/trainer/trainers.json').trainers;
  const classes = source.constants('include/constants/trainer_class.h');
  const ids = [...source.constants('include/constants/trainers.h')].filter(([name]) => name.startsWith('TRAINER_') && !/^TRAINER_(NONE|MAX|NUM)/.test(name));
  const byNumber = new Map(ids.map(([name, n]) => [n, name]));
  const table = (path: string, pattern: RegExp): Map<string, string> => new Map([...source.text(path).matchAll(pattern)].map((m) => [m[1] ?? '', m[2] ?? '']));
  const money = table('asm/overlay_12_battle_command.s', /\.short (TRAINERCLASS_\w+), (\d+)/g);
  const meet = table('src/field_bgm.c', /\{\s*(TRAINERCLASS_\w+),\s*(SEQ_\w+)/g);
  const genders = new Map([...source.text('src/trainer_data.c').matchAll(/TRAINER_(MALE|FEMALE|\w+),\s*\/\/ (TRAINERCLASS_\w+)/g)].map((m) => [m[2] ?? '', m[1] === 'FEMALE' ? 'female' : 'male'] as const));
  // Qué música lleva cada clase (battle_intro_config.c): un número de fila y, en otra tabla, la canción.
  const rows = [...source.text('src/battle_intro_config.c').matchAll(/\{\s*(?:0x\w+|\d+),\s*(SEQ_\w+)\s*\}/g)].map((m) => m[1] ?? '');
  const battle = new Map([...source.text('src/battle_intro_config.c').matchAll(/\{\s*(TRAINERCLASS_\w+),\s*(\d+)\s*\}/g)].map((m) => [m[1] ?? '', rows[Number(m[2])] ?? 'SEQ_GS_VS_TRAINER']));

  const labels: Record<string, AnyLabel> = {};
  const slides: Record<string, TrainerSlides> = {};
  const usedClasses = new Set<string>();
  const entries = raw.flatMap((t, n): (TrainerEntry & { readonly partner: boolean })[] => {
    const id = byNumber.get(n);
    if (!id || t.party.length === 0) return [];
    const short = id.replace('TRAINER_', '');
    const say = (...types: string[]): string | null => {
      const found = types.map((type) => t.messages.find((m) => m.type === type)).find((m) => m !== undefined);
      return found ? fit(found.message.replace(/\{TRNAME\}/g, '')) : null;
    };
    const [lose, only] = [say('TRMSG_LOSE', 'TRMSG_DBL_LOSE_1'), say('TRMSG_DBL_1POKE_1')];
    labels[defeatText(id)] = { kind: 'text', text: lose ?? '…' };
    /** El guion de quien reta al jugador. Con `alone` (lo que dice si solo se lleva un Pokémon), es de una pareja: el combate es doble. */
    const challenge = (suffix: string, intro: string | null, defeat: string, after: string | null, alone: string | null, again: string | null): void => {
      if (!intro) return;
      const [introText, afterText, aloneText] = [`Text_Intro_${short}${suffix}`, `Text_After_${short}${suffix}`, `Text_Alone_${short}${suffix}`];
      labels[introText] = { kind: 'text', text: intro };
      labels[afterText] = { kind: 'text', text: after ?? lose ?? '…' };
      if (alone) labels[aloneText] = { kind: 'text', text: alone };
      // Con su número en la agenda, lo que sigue al combate lo llevan los guiones del teléfono.
      const phone = phones?.has(id) ? trainerPhone(id, suffix) : null;
      // Las médium de Iris: al vencerlas se les apaga la vela (EcruteakGymmick_ExtinguishCandle).
      const candle = CANDLES.has(id) && !phone ? `${trainerLabel(id)}_Candle` : null;
      if (candle) Object.assign(labels, candleOut(candle));
      if (phone) labels[`Text_Rematch_${short}${suffix}`] = { kind: 'text', text: again ?? intro };
      labels[`${trainerLabel(id)}${suffix}`] = {
        kind: 'script',
        commands: [
          alone ? { op: 'trainerbattle_double', args: [id, introText, defeat, aloneText, ...(phone ? [phone.won] : [])] } : { op: 'trainerbattle_single', args: [id, introText, defeat, ...(phone ? [phone.won] : candle ? [candle] : [])] },
          ...(phone ? [{ op: 'goto', args: [phone.met] }] : [{ op: 'msgbox', args: [afterText, 'MSGBOX_AUTOCLOSE'] }, { op: 'end', args: [] }]),
        ],
      };
    };
    challenge('', say('TRMSG_INTRO', 'TRMSG_DBL_INTRO_1'), defeatText(id), say('TRMSG_AFTER', 'TRMSG_DBL_AFTER_1'), only, say('TRMSG_PHONE_REMATCH_INTRO', 'TRMSG_PHONE_REMATCH_DBL_INTRO_1'));
    const second = say('TRMSG_DBL_INTRO_2');
    if (second) {
      labels[`${defeatText(id)}_Second`] = { kind: 'text', text: say('TRMSG_DBL_LOSE_2') ?? lose ?? '…' };
      challenge('_Second', second, `${defeatText(id)}_Second`, say('TRMSG_DBL_AFTER_2'), say('TRMSG_DBL_1POKE_2') ?? only, say('TRMSG_PHONE_REMATCH_DBL_INTRO_2'));
    }
    usedClasses.add(t.class);
    // BattleSystem_CheckTrainerMessage: al salir su último Pokémon y cuando le queda la mitad de PS (y, si baja de golpe a menos de
    // un cuarto, también: el motor no repite la misma frase).
    const [last, half] = [say('TRMSG_LAST_POKE'), say('TRMSG_LAST_POKE_HALF')].map((text) => text?.replace(/\\p/g, '\n\n').replace(/\\[nl]/g, '\n'));
    if (last || half) slides[id] = { ...(last ? { self_last_switchin: last } : {}), ...(half ? { self_last_half_hp: half, self_last_low_hp: half } : {}) };
    return [{
      id, trainerClass: (classNames[classes.get(t.class) ?? -1] ?? '').toUpperCase(), name: t.name.replace(/\{TRNAME\}/g, '').toUpperCase(), gender: genders.get(t.class) ?? 'male',
      party: t.party.map((p) => {
        const each = Math.floor((p.difficulty * 31) / 255);
        const held = p.item && p.item !== 'ITEM_NONE' ? itemId(p.item, machines) : null;
        const capsule = trainerCapsule(source, p.capsule ?? 0);
        const moves = (p.moves ?? []).filter((m) => m !== 'MOVE_NONE').map(moveId);
        return {
          speciesId: speciesId(p.species), level: p.level, ivs: { hp: each, attack: each, defense: each, spAttack: each, spDefense: each, speed: each },
          ...(held && hasItem(held) ? { heldItemId: held } : {}), ...(moves.length > 0 ? { moves } : {}), ...(capsule ? { capsule } : {}),
        };
      }),
      items: t.items.filter((i) => i !== 'ITEM_NONE').map((i) => itemId(i, machines)).filter(hasItem),
      aiFlags: AI.filter((_, bit) => (t.ai_flags >> bit) & 1),
      doubleBattle: Number(t.double) !== 0,
      baseReward: Number(money.get(t.class) ?? 0),
      sprite: `trainers/hg_${t.class.replace('TRAINERCLASS_', '').toLowerCase()}.png`,
      introText: null, defeatText: null,
      encounterMusic: song(meet.get(t.class) ?? DEFAULT_MEET), battleMusic: song(battle.get(t.class) ?? 'SEQ_GS_VS_TRAINER'),
      partner: id.startsWith('TRAINER_PARTNER_') || id === 'TRAINER_PKMN_TRAINER_LANCE_LANCE',
    } as unknown as TrainerEntry & { readonly partner: boolean }];
  });

  const pictures: Picture[] = [];
  const save = (path: string, picture: Texture): void => void pictures.push({ path, png: encodeRgba(picture.width, picture.height, picture.rgba) });
  for (const name of usedClasses) {
    const picture = painted(source, NARC_FRONT, classes.get(name) ?? 0);
    if (picture) save(`trainers/hg_${name.replace('TRAINERCLASS_', '').toLowerCase()}.png`, frontOf(picture));
  }
  // El protagonista, de frente (en la ficha y el Salón de la Fama) y de espaldas; y quien puede acompañarlo.
  for (const [i, id] of [[0, 'ethan'], [1, 'lyra']] as const) {
    const picture = painted(source, NARC_FRONT, i);
    if (picture) save(`trainers/${id}.png`, frontOf(picture, 64));
  }
  for (const [i, id] of [[0, 'ethan'], [1, 'lyra'], [2, 'silver'], [3, 'lance']] as const) {
    const picture = painted(source, NARC_BACK, i);
    if (!picture) continue;
    save(`battle/trainer_back_${id}.png`, backOf(picture));
    if (i > 1) save(`trainers/back/${id}.png`, backOf(picture));
  }
  const clean = entries.map(({ partner: _partner, ...t }) => t as TrainerEntry);
  const partners = entries.filter((t) => t.partner).map(({ partner: _partner, ...t }) => ({
    ...t, id: partnerOf(t.id), backSprite: `trainers/back/${t.id.includes('LANCE') ? 'lance' : 'silver'}.png`,
  } as TrainerEntry));
  return { trainers: clean, partners, pictures, labels, slides };
};
