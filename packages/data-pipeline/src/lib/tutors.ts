import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceContext } from './SourceContext';

/**
 * Los movimientos de los tutores (gTutorMoves, make_tutors.py): los de `move_tutor` en cualquier script y, en los que abren la
 * elección de Pokémon de un tutor, los de VAR_0x8005 (los tutores del Frente Batalla).
 */
export const tutorMoves = (source: SourceContext): string[] => {
  const files = [
    ...readdirSync(join(source.root, 'data/scripts')).filter((f) => f.endsWith('.inc')).map((f) => `data/scripts/${f}`),
    ...readdirSync(join(source.root, 'data/maps')).map((m) => `data/maps/${m}/scripts.inc`).filter((f) => existsSync(join(source.root, f))),
  ];
  const out = new Set((JSON.parse(source.read('src/data/pokemon/special_movesets.json')) as { extraTutors?: readonly string[] }).extraTutors ?? []);
  for (const file of files) {
    const text = source.read(file);
    for (const m of text.matchAll(/\bmove_tutor (MOVE_[A-Z_]+)/g)) out.add(m[1] ?? '');
    if (/special ChooseMonForMoveTutor|chooseboxmon SELECT_PC_MON_MOVE_TUTOR/.test(text)) for (const m of text.matchAll(/setvar VAR_0x8005, (MOVE_[A-Z_]+)/g)) out.add(m[1] ?? '');
  }
  return [...out].sort();
};
