import type { DossierConfig } from '@pokejs/core';
import { cTexts, incTexts } from './c/texts';
import type { OriginalSource } from './OriginalSource';

/** Una nota sobre alguien: qué dibujo la representa (OBJ_EVENT_GFX_*) y sus textos. */
interface NoteSource { readonly graphics: string; readonly text: string; readonly place: string; readonly from: string }

/** Una persona del Memorín tal como la da el original: quién es, su dibujo y los nombres de sus textos. */
export interface PersonSource {
  readonly id: string;
  /** TRAINER_* del que sale su nombre, o el texto que lo dice. */
  readonly name: { readonly trainer: string } | { readonly text: string };
  /** El dibujo de un entrenador (TRAINER_PIC_*) o uno propio. */
  readonly picture: { readonly trainer: string } | { readonly file: string };
  /** Lo que se dice de ella y, con todas sus notas, lo que dice ella. */
  readonly intro: string;
  readonly quote: string;
  readonly notes: readonly NoteSource[];
}

/** Los elementos de una tabla de C, sin comentarios. */
const items = (code: string, table: string): string[] =>
  (new RegExp(String.raw`\b${table}\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n?\};`).exec(code)?.[1] ?? '').replace(/\/\/[^\n]*/g, '').split(',').map((s) => s.trim()).filter(Boolean);

/** El valor de cada persona en una tabla de C con índices ([FAMECHECKER_X] = …). */
const byPerson = (code: string, table: string): ReadonlyMap<string, string> =>
  new Map(items(code, table).flatMap((row) => {
    const m = /^\[FAMECHECKER_(\w+)\]\s*=\s*(\w+)$/.exec(row);
    return m ? [[(m[1] ?? '').toLowerCase(), m[2] ?? ''] as const] : [];
  }));

/** Las personas del Memorín, en su orden (fame_checker.c). */
export const dossierPeople = (original: OriginalSource): readonly PersonSource[] => {
  const code = original.read('src/fame_checker.c');
  const ids = [...original.read('include/constants/fame_checker.h').matchAll(/#define FAMECHECKER_(\w+)\s+(\d+)/g)].sort((a, b) => Number(a[2]) - Number(b[2])).map((m) => (m[1] ?? '').toLowerCase());
  const trainers = byPerson(code, 'sTrainerIdxs');
  const pictures = byPerson(code, 'sFameCheckerTrainerPicIdxs');
  // Quien no es entrenador: su número (FAME_CHECKER_*) es el de su nombre.
  const others = new Map([...code.matchAll(/#define (FAME_CHECKER_\w+)\s+\(FC_NONTRAINER_START \+ (\d+)\)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const otherNames = items(code, 'sNonTrainerNamePointers');
  const ownPictures = new Map([...code.matchAll(/fcPersonIdx == FAMECHECKER_(\w+)\)\s*\{\s*spriteId = CreateSprite\(&s(\w+)SpriteTemplate/g)].map((m) => [(m[1] ?? '').toLowerCase(), new RegExp(String.raw`s${m[2]}SpriteGfx\[\]\s*=\s*INCBIN_U8\("([^"]+)\.4bpp"\)`).exec(code)?.[1] ?? '']));
  const lines = items(code, 'sFameCheckerNameAndQuotesPointers');
  const [texts, graphics, places, from] = ['sFameCheckerFlavorTextPointers', 'sFameCheckerArrayNpcGraphicsIds', 'sFlavorTextOriginLocationTexts', 'sFlavorTextOriginObjectNameTexts'].map((table) => items(code, table)) as [string[], string[], string[], string[]];
  const each = texts.length / ids.length;
  return ids.map((id, i) => {
    const trainer = trainers.get(id) ?? '';
    const other = others.get(trainer);
    const file = ownPictures.get(id);
    return {
      id,
      name: other === undefined ? { trainer } : { text: otherNames[other] ?? '' },
      picture: file ? { file: `${file}.png` } : { trainer: pictures.get(id) ?? '' },
      intro: lines[i] ?? '', quote: lines[ids.length + i] ?? '',
      notes: Array.from({ length: each }, (_, n) => i * each + n).map((k) => ({ graphics: graphics[k] ?? '', text: texts[k] ?? '', place: places[k] ?? '', from: from[k] ?? '' })),
    };
  });
};

/** Quién puede salir en el Memorín y quién se conoce ya (ResetFameChecker, AdjustGiovanniIndexIfBeatenInGym). */
export const dossierConfig = (original: OriginalSource): DossierConfig => {
  const code = original.read('src/fame_checker.c');
  const people = dossierPeople(original);
  const known = [...(/void ResetFameChecker\(void\)\s*\{([\s\S]*?)\n\}/.exec(code)?.[1] ?? '').matchAll(/fameChecker\[FAMECHECKER_(\w+)\]\.pickState = FCPICKSTATE_COLORED/g)].map((m) => (m[1] ?? '').toLowerCase());
  const moved = /HasTrainerBeenFought\((\w+)\) == TRUE\)\s*\{\s*if \(a0 == (\d+)\)\s*return FAMECHECKER_(\w+);/.exec(code);
  return {
    people: people.map((p) => p.id), notes: people[0]?.notes.length ?? 0, known,
    ...(moved ? { moved: { person: (moved[3] ?? '').toLowerCase(), after: people[Number(moved[2]) - 1]?.id ?? '', trainer: moved[1] ?? '' } } : {}),
  };
};

/** Los textos del Memorín con el nombre que les da el motor (`dossier.<persona>.name`, `.intro`, `.quote`, `.note_<n>`, `.place_<n>` y `.from_<n>`). */
export const dossierStrings = (original: OriginalSource): Readonly<Record<string, string>> => {
  const texts = new Map([...incTexts(original.read('data/text/fame_checker.inc')), ...cTexts(original.read('src/strings.c'))]);
  const trainers = original.read('src/data/trainers.h');
  const nameOf = (person: PersonSource): string => 'text' in person.name ? texts.get(person.name.text) ?? '' : new RegExp(String.raw`\[${person.name.trainer}\] = \{[^}]*?\.trainerName = _\("([^"]*)"\)`).exec(trainers)?.[1] ?? '';
  const out: Record<string, string> = {
    'dossier.help.list': texts.get('gFameCheckerText_MainScreenUI') ?? '', 'dossier.help.picture': texts.get('gFameCheckerText_PickScreenUI') ?? '', 'dossier.help.notes': texts.get('gFameCheckerText_FlavorTextUI') ?? '',
    'dossier.cancel': texts.get('gFameCheckerText_Cancel') ?? '', 'dossier.will_close': texts.get('gFameCheckerText_FameCheckerWillBeClosed') ?? '',
  };
  for (const person of dossierPeople(original)) {
    const key = `dossier.${person.id}`;
    out[`${key}.name`] = nameOf(person);
    out[`${key}.intro`] = texts.get(person.intro) ?? '';
    out[`${key}.quote`] = texts.get(person.quote) ?? '';
    person.notes.forEach((note, i) => {
      out[`${key}.note_${i}`] = texts.get(note.text) ?? '';
      out[`${key}.place_${i}`] = texts.get(note.place) ?? '';
      out[`${key}.from_${i}`] = texts.get(note.from) ?? '';
    });
  }
  return out;
};
