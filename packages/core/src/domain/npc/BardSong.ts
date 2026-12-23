/**
 * La voz del bardo (bard_music.c y BardSing / Task_BardSong de mauville_old_man.c): cada palabra del sistema de frases
 * tiene hasta seis fonemas, que se cantan con un tono por palabra mientras se escribe la letra.
 */
export interface BardVoiceData {
  /** Los fonemas que se cantan (PH_*_HELD), uno por cada tres identificadores. */
  readonly songs: readonly string[];
  /** Fotogramas de cada identificador de fonema (sPhonemeLengths); el último alarga el anterior (PREV_BARD_SOUND). */
  readonly lengths: readonly number[];
  /** Los cinco grupos de tonos que se usan (sPitch7_*), en 1/256 de semitono. */
  readonly pitches: readonly (readonly number[])[];
  /** Por palabra: su grupo de tonos y sus fonemas [identificador, ajuste de duración]. */
  readonly words: Readonly<Record<string, { readonly pitch: number; readonly sounds: readonly (readonly [number, number])[] }>>;
}

/** Un fonema: cuándo empieza y, fotograma a fotograma, su volumen (0-256) y su tono (1/256 de semitono). */
export interface BardPhoneme {
  readonly at: number;
  readonly song: string;
  readonly volume: readonly number[];
  readonly pitch: readonly number[];
}

export interface BardPerformance {
  /** Las dos estrofas; `reveal[estrofa][n]` es el fotograma en que aparece la letra n. */
  readonly pages: readonly string[];
  readonly reveal: readonly (readonly number[])[];
  readonly phonemes: readonly BardPhoneme[];
  readonly frames: number;
}

const BASE_VOLUME = 0x100;
const BASE_PITCH = 0x200;
/** CHAR_BARD_WORD_DELIMIT: el espacio de dentro de una palabra ("MATCH UP"). */
const INNER_SPACE = '\u0001';
/** El cambio de estrofa (EXT_CTRL_CODE_FILL_WINDOW). */
const NEW_PAGE = '\f';

/** Canta seis palabras: las dos máquinas de estados del original, fotograma a fotograma, desde que se calla la música. */
export const performBardSong = (words: readonly number[], texts: readonly string[], data: BardVoiceData): BardPerformance => {
  const t = texts.map((w) => w.replace(/ /g, INNER_SPACE));
  const text = `${t[0] ?? ''} ${t[1] ?? ''}\n${t[2] ?? ''}${NEW_PAGE}${t[3] ?? ''} ${t[4] ?? ''}\n${t[5] ?? ''}`;
  const pages = text.replaceAll(INNER_SPACE, ' ').split(NEW_PAGE);
  const reveal: number[][] = pages.map(() => []);
  const phonemes: { at: number; song: string; volume: number[]; pitch: number[] }[] = [];
  const holdId = data.songs.length * 3;

  type State = 'get_word' | 'pause' | 'handle' | 'wait';
  let state: State = 'get_word';
  let wordState = 0;
  let delay = 0;
  let char = 0;
  let page = 0;
  // La canción (struct BardSong).
  let lyric = 0;
  let sounds: { id: number; length: number; pitch: number }[] = [];
  let index = 0;
  let length = 0;
  let sound: 'start' | 'base' | 'play' | 'end' | 'wait' = 'wait';
  let timer = 0;
  let volume = BASE_VOLUME;
  let pitch = BASE_PITCH;
  let inflection = 0;
  let current: (typeof phonemes)[number] | null = null;

  const show = (frame: number): void => {
    reveal[page]?.push(frame);
  };
  let frame = 0;
  for (; frame < 60 * 120; frame++) {
    // BardSing.
    if (state === 'get_word') {
      const entry = data.words[String(words[lyric] ?? -1)];
      sounds = (entry?.sounds ?? []).map(([id, adjust], i) => ({ id, length: (data.lengths[id] ?? 0) + adjust, pitch: data.pitches[entry?.pitch ?? 0]?.[i] ?? 0 }));
      length = sounds.reduce((n, s) => n + s.length, 0);
      index = 0;
      inflection = 0;
      lyric++;
      sound = sounds.length > 0 ? 'start' : 'end';
      if (sound === 'end') timer = 2;
    } else if (state === 'handle' || state === 'wait') {
      const s = sounds[index];
      const starting = sound === 'start';
      if (sound === 'start' && s) {
        timer = s.length - 1;
        if (s.id < holdId) phonemes.push((current = { at: frame, song: data.songs[Math.floor(s.id / 3)] ?? '', volume: [], pitch: [] }));
        // Al empezar una canción, su volumen y su tono vuelven a los normales.
        const fresh = s.id < holdId;
        current?.volume.push(fresh ? BASE_VOLUME : Math.max(0, volume));
        current?.pitch.push(fresh ? 0 : pitch);
        sound = 'base';
      } else if (sound === 'base' && s) {
        sound = 'play';
        if (s.id < holdId) {
          volume = BASE_VOLUME;
          pitch = BASE_PITCH + s.pitch;
        }
      } else if (sound === 'play') {
        if (inflection > 10) volume -= 2;
        pitch += inflection & 1 ? 64 : -64;
        inflection++;
        if (--timer <= 0) {
          if (++index < sounds.length) sound = 'start';
          else {
            sound = 'end';
            timer = 2;
          }
        }
      } else if (sound === 'end' && --timer === 0) {
        current = null;
        sound = 'wait';
      }
      if (current && !starting) {
        current.volume.push(Math.max(0, volume));
        current.pitch.push(pitch);
      }
    }
    // Task_BardSong.
    if (state === 'get_word') {
      const rest = text.slice(char);
      const size = rest.search(/[ \n\f]/);
      length = Math.max(1, Math.floor(length / Math.max(1, size < 0 ? rest.length : size)));
      state = delay === 0 ? 'handle' : 'pause';
      wordState = 0;
    } else if (state === 'pause') {
      if (delay === 0) state = 'handle';
      else delay--;
    } else if (state === 'handle') {
      const c = text[char];
      if (c === undefined) break;
      if (c === ' ' || c === '\n') {
        show(frame);
        char++;
        delay = 0;
        state = 'get_word';
      } else if (c === NEW_PAGE) {
        page++;
        char++;
        delay = 8;
        state = 'get_word';
      } else if (c === INNER_SPACE) {
        show(frame);
        char++;
        delay = 0;
      } else if (wordState < 2) {
        if (wordState === 0) show(frame);
        wordState++;
      } else {
        char++;
        wordState = 0;
        delay = length;
        state = 'wait';
      }
    } else if (--delay === 0) state = 'handle';
  }
  return { pages, reveal, phonemes, frames: frame };
};
