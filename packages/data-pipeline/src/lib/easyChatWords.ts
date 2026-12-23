import type { SourceContext } from './SourceContext';

/**
 * Palabras de Easy Chat de las frases fijas del código (EC_WORD_*, EC_MOVE(X), EC_MOVE2(X), EC_EMPTY_WORD) a su número:
 * EC_WORD_* por su valor y los movimientos por su puesto en su grupo (como en `trainers.ts`).
 */
export const easyChatWordId = (source: SourceContext): ((w: string) => number) => {
  const ec = source.read('include/constants/easy_chat.h');
  const groups = new Map([...ec.matchAll(/#define\s+(EC_GROUP_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const maskBits = Number(/#define\s+EC_MASK_BITS\s+(\d+)/.exec(ec)?.[1] ?? 9);
  const words = new Map([...ec.matchAll(/#define\s+(EC_WORD_\w+)\s+\(\((EC_GROUP_\w+)\s*<<\s*EC_MASK_BITS\)\s*\|\s*(\d+)\)/g)].map((m) => [m[1] ?? '', ((groups.get(m[2] ?? '') ?? 0) << maskBits) | Number(m[3])]));
  const moveList = (file: string): string[] => [...source.read(`src/data/easy_chat/${file}`).matchAll(/MOVE_\w+/g)].map((m) => m[0]);
  const move1 = moveList('easy_chat_group_move_1.h');
  const move2 = moveList('easy_chat_group_move_2.h');
  return (w: string): number => {
    const m = /^EC_MOVE(2?)\((\w+)\)$/.exec(w);
    if (m) {
      const list = m[1] ? move2 : move1;
      const group = groups.get(m[1] ? 'EC_GROUP_MOVE_2' : 'EC_GROUP_MOVE_1') ?? 0;
      const index = list.indexOf(`MOVE_${m[2]}`);
      return index < 0 ? 0xffff : (group << maskBits) | index;
    }
    return w === 'EC_EMPTY_WORD' ? 0xffff : words.get(w) ?? 0xffff;
  };
};
