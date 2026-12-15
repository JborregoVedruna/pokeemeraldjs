import type { PlayerState } from '../player/PlayerState';

export type MatchCallContactKind = 'npc' | 'leader' | 'rival' | 'wally' | 'birch';

/** Una línea de conversación de un contacto especial (match_call_text_data_t). */
export interface MatchCallTextRule {
  readonly text: string;
  /** Flag que la habilita (null = siempre disponible). */
  readonly requires: string | null;
  /** REMATCH_CALL_START: empiezan los textos de revancha de un líder de gimnasio. */
  readonly rematchStart: boolean;
  /** Flag que se activa al escucharla. */
  readonly sets: string | null;
}

/** Contacto especial (mamá, papá, el rival, líderes…: pokenav_match_call_data.c). */
export interface MatchCallSpecialContact {
  readonly id: string;
  readonly kind: MatchCallContactKind;
  readonly name: string;
  readonly desc: string;
  readonly mapSec: string | null;
  /** Flag con la que aparece en la lista (null = siempre). */
  readonly flag: string | null;
  /** Solo para el rival: aparece si el jugador es de este género. */
  readonly playerGender?: 'male' | 'female';
  readonly texts: readonly MatchCallTextRule[];
  /** Wally: dónde está según la historia (la primera cuya flag aún no se ha activado). */
  readonly locationOverrides?: readonly { readonly flag: string | null; readonly mapSec: string | null }[];
}

/** Texto de un tema de conversación y qué rellena cada STR_VAR. */
export interface MatchCallTopicText {
  readonly text: string;
  readonly vars: readonly ('trainer' | 'map' | 'route_species' | 'party_species' | 'facility' | 'streak' | null)[];
}

/** Entrenador normal que se puede registrar (match_call.c: sMatchCallTrainers). */
export interface MatchCallTrainer {
  readonly trainerId: string;
  readonly name: string;
  readonly trainerClass: string;
  readonly mapSec: string | null;
  readonly mapName: string;
  readonly battleTexts: readonly { readonly topic: string; readonly index: number }[];
  readonly generalText: { readonly topic: string; readonly index: number } | null;
  /** Petición de revancha en la misma ruta y desde otra (sameRoute/differentRouteMatchCallTextId). */
  readonly requestTexts?: { readonly same: { readonly topic: string; readonly index: number }; readonly different: { readonly topic: string; readonly index: number } };
  readonly routeSpecies: readonly string[];
  readonly partySpecies: readonly string[];
}

export interface MatchCallData {
  readonly special: readonly MatchCallSpecialContact[];
  readonly trainers: readonly MatchCallTrainer[];
  readonly topics: Readonly<Record<string, readonly MatchCallTopicText[]>>;
  readonly birch: { readonly intro: string; readonly seenCaught: string; readonly ratings: readonly string[] };
  /** Textos originales por etiqueta (con {STR_VAR_1}, {PLAYER}…). */
  readonly texts: Readonly<Record<string, string>>;
}

/** Contacto tal y como se ve en la lista del POKéNAV. */
export interface MatchCallEntry {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  readonly mapSec: string | null;
}

/** Flag con la que se registra un entrenador normal (RegisterTrainerInMatchCall). */
export const matchCallFlag = (trainerId: string): string => `FLAG_MATCH_CALL_${trainerId.replace(/^TRAINER_/, '')}`;

const trainerEntryId = (t: MatchCallTrainer): string => `trainer:${t.trainerId}`;

const wallyLocation = (contact: MatchCallSpecialContact, player: PlayerState): string | null => {
  for (const o of contact.locationOverrides ?? []) if (o.flag === null || !player.hasFlag(o.flag)) return o.mapSec;
  return contact.mapSec;
};

const specialEnabled = (c: MatchCallSpecialContact, player: PlayerState): boolean => {
  if (c.playerGender && c.playerGender !== player.data.gender) return false;
  return c.flag === null || player.hasFlag(c.flag);
};

/** Lista del MATCH CALL: contactos especiales activos y entrenadores registrados, en el orden del original. */
export const matchCallEntries = (data: MatchCallData, player: PlayerState): MatchCallEntry[] => [
  ...data.special
    .filter((c) => specialEnabled(c, player))
    .map((c) => ({ id: c.id, name: c.name, desc: c.desc, mapSec: c.kind === 'wally' ? wallyLocation(c, player) : c.mapSec })),
  ...data.trainers
    .filter((t) => player.hasFlag(matchCallFlag(t.trainerId)))
    .map((t) => ({ id: trainerEntryId(t), name: t.name, desc: t.trainerClass, mapSec: t.mapSec })),
];

export interface MatchCallMessage {
  /** Texto original (sin expandir): el que lo muestre lo formatea con `strVars`. */
  readonly text: string;
  readonly strVars: readonly string[];
  /** Flag que hay que activar al terminar la llamada. */
  readonly sets: string | null;
}

/** MatchCall_BufferCallMessageText: la última línea cuya flag está activa (o la primera). */
const npcMessage = (rules: readonly MatchCallTextRule[], player: PlayerState): MatchCallTextRule | undefined => {
  for (let i = rules.length - 1; i > 0; i--) {
    const rule = rules[i];
    if (rule?.requires && player.hasFlag(rule.requires)) return rule;
  }
  return rules[0];
};

/**
 * MatchCall_BufferCallMessageTextByRematchTeam: los líderes dicen la última
 * línea de historia ya desbloqueada; desde REMATCH_CALL_START, que se están
 * preparando (antes de terminar el juego) o lo que corresponda después.
 */
const leaderMessage = (rules: readonly MatchCallTextRule[], player: PlayerState, gameClearFlag: string): MatchCallTextRule | undefined => {
  let i = 0;
  for (; i < rules.length; i++) {
    const rule = rules[i];
    if (!rule || rule.rematchStart) break;
    if (rule.requires && !player.hasFlag(rule.requires)) break;
  }
  if (!rules[i]?.rematchStart) return rules[Math.max(0, i - 1)];
  // Sin revanchas aún: tras terminar el juego, "felicidades, sigo preparándome" (i + 1).
  return gameClearFlag && player.hasFlag(gameClearFlag) ? (rules[i + 1] ?? rules[i]) : rules[i];
};

const pick = <T>(list: readonly T[], random: () => number): T | undefined => list[Math.floor(random() * list.length)];

/**
 * Mensaje de una llamada (MatchCall_GetMessage / SelectMatchCallMessage).
 * `random` devuelve un número en [0, 1). `caughtCount` es la cuenta de la
 * POKéDEX para la valoración del PROF. BIRCH.
 */
export const matchCallMessage = (
  data: MatchCallData,
  player: PlayerState,
  entryId: string,
  random: () => number,
  pokedex: { readonly seen: number; readonly caught: number; readonly total: number },
  /** Flag de juego terminado (cambia lo que dicen los líderes). */
  gameClearFlag = '',
  /** SelectMatchCallMessage: el entrenador pide revancha (en su misma ruta o desde otra). */
  request: 'same' | 'different' | null = null,
): MatchCallMessage[] => {
  const special = data.special.find((c) => c.id === entryId);
  if (special) {
    if (special.kind === 'birch') {
      const ratings = data.birch.ratings;
      const index = Math.min(ratings.length - 1, Math.floor((pokedex.caught * (ratings.length - 1)) / Math.max(1, pokedex.total)));
      const vars = [String(pokedex.seen), String(pokedex.caught), ''];
      return [
        { text: data.birch.intro, strVars: vars, sets: null },
        { text: data.birch.seenCaught, strVars: vars, sets: null },
        { text: ratings[index] ?? '', strVars: vars, sets: null },
      ];
    }
    const rule = special.kind === 'leader' ? leaderMessage(special.texts, player, gameClearFlag) : npcMessage(special.texts, player);
    return rule ? [{ text: rule.text, strVars: ['', '', ''], sets: rule.sets }] : [];
  }
  const trainer = data.trainers.find((t) => trainerEntryId(t) === entryId);
  if (!trainer) return [];
  // Pide revancha; si no, 2 de cada 3 veces habla de un combate y si no, de otro tema.
  const ref = request && trainer.requestTexts
    ? trainer.requestTexts[request]
    : random() < 2 / 3 ? pick(trainer.battleTexts, random) : (trainer.generalText ?? pick(trainer.battleTexts, random));
  const topic = ref ? data.topics[ref.topic]?.[ref.index] : undefined;
  if (!topic) return [];
  const strVars = topic.vars.map((v) => {
    switch (v) {
      case 'trainer': return trainer.name;
      case 'map': return trainer.mapName;
      case 'route_species': return pick(trainer.routeSpecies, random) ?? '';
      case 'party_species': return pick(trainer.partySpecies, random) ?? '';
      default: return '';
    }
  });
  return [{ text: topic.text, strVars, sets: null }];
};
