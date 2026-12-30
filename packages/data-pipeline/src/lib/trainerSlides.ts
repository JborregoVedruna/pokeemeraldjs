import { TRAINER_SLIDES, type TrainerSlide, type TrainerSlideData } from '@pokejs/core';
import { designatedEntries } from './c/structs';
import { joinLiterals } from './c/texts';

const KNOWN: ReadonlySet<string> = new Set(TRAINER_SLIDES);

/** El cuerpo de una tabla de C, desde su nombre hasta su cierre. */
const tableOf = (code: string, name: string): string => new RegExp(`${name}\\[[\\s\\S]*?=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';

/** Las frases de un entrenador: `[TRAINER_SLIDE_X] = COMPOUND_STRING("…")`. */
const linesOf = (body: string): Partial<Record<TrainerSlide, string>> =>
  Object.fromEntries([...body.matchAll(/\[TRAINER_SLIDE_(\w+)\]\s*=\s*(?:COMPOUND_STRING|_)\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)].flatMap((m) => {
    const slide = (m[1] ?? '').toLowerCase();
    // En el motor cada página espera ya a que se pulse un botón.
    const text = joinLiterals(m[2] ?? '').replace(/\{PAUSE_UNTIL_PRESS\}/g, '').replace(/\\p/g, '\n\n').replace(/\\l/g, '\n').trim();
    return KNOWN.has(slide) ? [[slide, text]] : [];
  }));

/** Lo que dicen los entrenadores en mitad del combate (trainer_slide.c): los normales, los compañeros y los del Frente, por dificultad. */
export const trainerSlides = (code: string): TrainerSlideData => {
  const out: Record<string, Partial<Record<TrainerSlide, string>>> = {};
  for (const table of ['sTrainerSlides', 'sFrontierTrainerSlides']) {
    for (const level of designatedEntries(tableOf(code, table), 'DIFFICULTY_\\w+')) {
      const difficulty = level.key.replace('DIFFICULTY_', '').toLowerCase();
      for (const trainer of designatedEntries(level.body, '(?:TRAINER_PARTNER\\(\\w+\\)|\\w+)')) {
        const id = trainer.key.replace(/^TRAINER_PARTNER\((\w+)\)$/, '$1');
        const lines = linesOf(trainer.body);
        if (Object.keys(lines).length > 0) out[difficulty === 'normal' ? id : `${id}@${difficulty}`] = lines;
      }
    }
  }
  return out;
};
