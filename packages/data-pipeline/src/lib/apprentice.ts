import type { SourceContext } from './SourceContext';

/**
 * El Aprendiz (apprentice.c, src/data/battle_frontier/apprentice.h): los 16 aprendices (nombre en inglés, otId, clase,
 * sus diez especies, su frase al perder), sus textos (etiquetas de data/text/apprentice.inc), las preguntas posibles, los
 * primeros aprendices, los menús (CreateApprenticeMenu) y las rachas en las que salen en la Torre
 * (sApprenticeChallengeThreshold de battle_tower.c).
 */
export const readApprentice = (source: SourceContext, camel: (s: string) => string, wordId: (w: string) => number) => {
  const h = source.read('src/data/battle_frontier/apprentice.h');
  const c = source.read('src/apprentice.c');
  const k = source.read('include/constants/apprentice.h');
  const named = (prefix: string) => Object.fromEntries([...k.matchAll(new RegExp(String.raw`#define\s+${prefix}(\w+)\s+(\d+)`, 'g'))].map((m) => [camel(m[1] ?? ''), Number(m[2])]));
  const qIds = Object.fromEntries([...k.matchAll(/#define\s+(QUESTION_ID_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const block = (name: string): string => new RegExp(String.raw`${name}\[[^\]]*\](?:\[[^\]]*\])*\s*=\s*\{([\s\S]*?)\n\};`).exec(h)?.[1] ?? '';
  const rows = (name: string): string[][] => [...block(name).matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/\b(gText_\w+)\b/g)].map((x) => x[1] ?? ''));
  const apprentices = [...block('gApprentices').matchAll(/\{\s*\.name\s*=\s*\{([^}]*)\},\s*\.otId\s*=\s*(\d+),\s*\.facilityClass\s*=\s*(FACILITY_CLASS_\w+),\s*\.species\s*=\s*\{([^}]*)\},\s*\.id\s*=\s*(\d+),\s*\.speechLost\s*=\s*\{([^}]*)\}/g)]
    .map((m) => ({
      // Los nombres en sus seis idiomas (japonés, inglés, francés, italiano, alemán, español): el inglés.
      name: [...(m[1] ?? '').matchAll(/_\("([^"]*)"\)/g)].map((x) => x[1] ?? '')[1] ?? '',
      otId: Number(m[2]),
      facilityClass: m[3] ?? '',
      species: [...(m[4] ?? '').matchAll(/SPECIES_(\w+)/g)].map((x) => (x[1] ?? '').toLowerCase()),
      speechLost: [...(m[6] ?? '').matchAll(/(EC_\w+(?:\([^)]*\))?)/g)].map((x) => wordId(x[1] ?? '')),
    }));
  // CreateApprenticeMenu: la esquina de cada menú (antes de ScriptMenu_AdjustLeftCoordFromWidth) y sus textos fijos.
  const menuFn = /static void CreateApprenticeMenu\(u8 menu\)\s*\{([\s\S]*?)\n\}/.exec(c)?.[1] ?? '';
  const menus = Object.fromEntries([...menuFn.matchAll(/case (APPRENTICE_ASK_\w+):([\s\S]*?)break;/g)].map((m) => {
    const b = m[2] ?? '';
    return [camel((m[1] ?? '').replace(/^APPRENTICE_ASK_/, '')), {
      left: Number(/left\s*=\s*(\d+)/.exec(b)?.[1] ?? 0),
      top: Number(/top\s*=\s*(\d+)/.exec(b)?.[1] ?? 0),
      strings: [...b.matchAll(/strings\[\d\]\s*=\s*(gText_\w+)/g)].map((x) => x[1] ?? ''),
    }];
  }));
  const threshold = (/sApprenticeChallengeThreshold\[[^\]]*\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/battle_tower.c'))?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
  return {
    functions: named('APPRENTICE_FUNC_'),
    messages: named('APPRENTICE_MSG_'),
    questions: named('APPRENTICE_QUESTION_'),
    asks: named('APPRENTICE_ASK_'),
    buffs: named('APPRENTICE_BUFF_'),
    questionIds: { winSpeech: qIds['QUESTION_ID_WIN_SPEECH'] ?? 0, whatItem: qIds['QUESTION_ID_WHAT_ITEM'] ?? 1, whichMove: qIds['QUESTION_ID_WHICH_MOVE'] ?? 2, whichFirst: qIds['QUESTION_ID_WHICH_FIRST'] ?? 3 },
    numWhichMoveQuestions: Number(/#define\s+NUM_WHICH_MOVE_QUESTIONS\s+(\d+)/.exec(k)?.[1] ?? 5),
    count: Number(/#define\s+APPRENTICE_COUNT\s+(\d+)/.exec(source.read('include/constants/global.h'))?.[1] ?? 4),
    apprentices,
    texts: {
      firstMeeting: rows('sApprenticeFirstMeetingTexts'),
      whichMon: rows('sApprenticeWhichMonTexts'),
      heldItem: rows('sApprenticeHeldItemTexts'),
      whichMove: rows('sApprenticeWhichMoveTexts'),
      whichMonFirst: rows('sApprenticeWhichMonFirstTexts'),
      pickWinSpeech: rows('sApprenticePickWinSpeechTexts'),
      challenge: [...block('sApprenticeChallengeTexts').matchAll(/\b(gText_\w+)\b/g)].map((m) => m[1] ?? ''),
    },
    questionPossibilities: [...block('sQuestionPossibilities').matchAll(/\b(QUESTION_ID_\w+)\b/g)].map((m) => qIds[m[1] ?? ''] ?? 0),
    initialIds: (/sInitialApprenticeIds\[\d+\]\s*=\s*\{([^}]*)\}/.exec(h)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v)),
    challengeThreshold: threshold,
    menus,
  };
};
