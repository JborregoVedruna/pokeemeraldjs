import type { ExtractContext } from './Extractor';

/** Lo que suena con cada clase de entrenador (TRAINER_CLASS_*) y con las demás. */
export interface ClassMusic {
  readonly byClass: ReadonlyMap<string, string>;
  readonly usual: string;
}

/** El cuerpo de una función de C. */
const body = (code: string, signature: string): string => {
  const start = code.indexOf(signature);
  return start < 0 ? '' : code.slice(start, code.indexOf('\n}', start));
};

/**
 * Las músicas de un `switch` por clase: cada `case TRAINER_CLASS_*:` con el primer `return MUS_*` o `PlayBGM(MUS_*)` que le sigue.
 * @param rename Cómo se llaman la clase y la canción en el juego que se extrae.
 */
export const musicSwitch = (code: string, rename: { readonly ofClass?: (id: string) => string; readonly song?: (id: string) => string } = {}): ClassMusic => {
  const ofClass = rename.ofClass ?? ((id) => id);
  const song = rename.song ?? ((id) => id.toLowerCase());
  const byClass = new Map<string, string>();
  let usual = '';
  let pending: string[] = [];
  for (const m of code.matchAll(/case (TRAINER_CLASS_\w+):|(default):|(?:return |PlayBGM\()(MUS_\w+)/g)) {
    if (m[1] || m[2]) pending.push(m[1] ?? '');
    else {
      for (const id of pending) {
        if (id) byClass.set(ofClass(id), song(m[3] ?? ''));
        else usual = song(m[3] ?? '');
      }
      pending = [];
    }
  }
  return { byClass, usual };
};

/**
 * La música de los combates (GetBattleBGM de pokemon.c) y la de haber ganado (HandleEndTurn_BattleWon de battle_main.c), por clase de
 * entrenador. La de Kanto al ganar no está en expansion: sale de pokefirered, cuyas clases aquí acaban en _FRLG y cuyas canciones son MUS_RG_*.
 */
export const trainerMusic = ({ source, original }: Pick<ExtractContext, 'source' | 'original'>): { readonly battle: ClassMusic; readonly victory: ClassMusic } => {
  const kanto = source.version === 'firered';
  const battle = body(source.read('src/pokemon.c').replace(/\r/g, ''), 'u16 GetBattleBGM(void)\n{')
    .replace(/if \(GetCurrentRegion\(\) == REGION_KANTO\)\s*return (\w+);\s*else\s*return (\w+);/g, kanto ? 'return $1;' : 'return $2;');
  const won = (code: string): string => /BattleScript_LocalTrainerBattleWon;[\s\S]*?switch \([^{]*\{([\s\S]*?)\n        \}/.exec(code)?.[1] ?? '';
  const victory = kanto && original
    ? musicSwitch(won(original.read('src/battle_main.c')), { ofClass: (id) => `${id}_FRLG`, song: (id) => id.toLowerCase().replace(/^mus_/, 'mus_rg_') })
    : musicSwitch(won(source.read('src/battle_main.c').replace(/\r/g, '')));
  return { battle: musicSwitch(battle.slice(battle.indexOf('switch (trainerClass)'))), victory };
};

/** gTrainerApproachMusicStyles (trainer_approach_music.h): la de acercarse, por el estilo que pone su ficha («Serious», «Female»…). */
export const approachMusic = (source: ExtractContext['source']): ReadonlyMap<string, string> =>
  new Map([...source.read('src/data/trainer_approach_music.h').matchAll(/\[TRAINER_ENCOUNTER_MUSIC_(\w+)\]\s*=\s*(MUS_\w+)/g)].map((m) => [(m[1] ?? '').toLowerCase(), (m[2] ?? '').toLowerCase()]));
