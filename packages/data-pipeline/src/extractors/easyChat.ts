import { join } from 'node:path';
import type { BardVoiceData, EasyChatData, EasyChatGroup, EasyChatScreen } from '@pokejs/core';
import { evalExpr } from '../lib/c/preprocessor';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';

const DIR = 'src/data/easy_chat';

/**
 * Palabras del sistema de frases (src/data/easy_chat/*.h) -> data/easy_chat.json.
 * Cada palabra se identifica como en el original: (grupo << EC_MASK_BITS) | índice;
 * en los grupos que son listas (Pokémon, movimientos) el índice es su posición.
 * También las pantallas (sEasyChatScreenTemplates) y la frase del Regalo Misterioso.
 */
export const easyChatExtractor: Extractor = {
  name: 'easyChat',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const { defines } = source.readWithDefines('include/constants/easy_chat.h');
    const value = (expr: string): number => evalExpr(expr, defines);
    const maskBits = value('EC_MASK_BITS');
    const groupsText = source.read(`${DIR}/easy_chat_groups.h`);

    // Nombres de movimientos (los de los grupos de movimientos, aunque no se exporten).
    const moveNames = new Map<string, string>();
    for (const m of source.read('src/data/moves_info.h').matchAll(/\[(MOVE_\w+)\]\s*=\s*\{\s*\.name\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) {
      moveNames.set(m[1] ?? '', m[2] ?? '');
    }

    // La voz del bardo: los fonemas de cada palabra (src/data/bard_music) y, para el tono, el número que tiene en el original.
    const phonemes = bardTables(source);
    const bardWords: Record<string, BardVoiceData['words'][string]> = {};
    const sing = (word: number, constant: string, original: number): void => {
      const sounds = phonemes.words.get(constant);
      // WORD_TO_PITCH_TABLE_INDEX.
      if (sounds?.length) bardWords[String(word)] = { pitch: (original % 4) + ((original >> 3) & 1), sounds };
    };
    const groups: EasyChatGroup[] = [];
    for (const { key, body } of designatedEntries(groupsText, 'EC_GROUP_[A-Z0-9_]+')) {
      const id = value(key);
      const f = parseFields(body);
      const name = stringLiterals(f.get('name') ?? '""');
      const wordData = f.get('wordData') ?? '';
      const list = /\.(words|valueList)\s*=\s*(\w+)/.exec(wordData);
      if (!list) continue;
      const symbol = list[2] ?? '';
      const file = `${DIR}/easy_chat_group_${groupFile(symbol)}.h`;
      const text = source.read(file);
      const words: EasyChatGroup['words'][number][] = [];
      if (list[1] === 'valueList') {
        // Listas de especies o movimientos: la palabra es el nombre.
        const body2 = new RegExp(`${symbol}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(text)?.[1] ?? '';
        const items = [...body2.matchAll(/(SPECIES|MOVE)_\w+/g)].map((m) => m[0]);
        items.forEach((constant, index) => {
          const word = (id << maskBits) | index;
          sing(word, constant, (id << maskBits) | (phonemes.numbers.get(constant) ?? 0));
          if (constant.startsWith('SPECIES_')) {
            const speciesName = ctx.state.speciesNames.get(constant);
            if (!speciesName) warnings.push(`Sin nombre para ${constant}`);
            words.push({ word, text: (speciesName ?? constToId(constant, 'SPECIES_')).toUpperCase(), speciesId: constToId(constant, 'SPECIES_') });
          } else {
            words.push({ word, text: (moveNames.get(constant) ?? constToId(constant, 'MOVE_')).toUpperCase() });
          }
        });
      } else {
        for (const entry of designatedEntries(text, 'EC_INDEX\\(EC_WORD_[A-Z0-9_]+\\)')) {
          const wf = parseFields(entry.body);
          if (/FALSE/.test(wf.get('enabled') ?? 'TRUE')) continue;
          const wordConst = /EC_WORD_[A-Z0-9_]+/.exec(entry.key)?.[0] ?? '';
          words.push({ word: value(wordConst), text: stringLiterals(wf.get('text') ?? '""') });
          sing(value(wordConst), wordConst, value(wordConst));
        }
      }
      groups.push({ id, key: constToId(key, 'EC_GROUP_'), name, words });
    }
    groups.sort((a, b) => a.id - b.id);

    // Pantallas: tipo -> palabras, columnas y título (sEasyChatScreenTemplates).
    const easyChatC = source.read('src/easy_chat.c');
    const strings = source.read('src/strings.c');
    const stringOf = (symbol: string): string => stringLiterals(new RegExp(`${symbol}\\[\\]\\s*=\\s*_\\(("[^"]*")\\)`).exec(strings)?.[1] ?? '""');
    const screens: Record<string, EasyChatScreen> = {};
    const templates = /sEasyChatScreenTemplates\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(easyChatC)?.[1] ?? '';
    for (const m of templates.matchAll(/\{([^{}]*)\}/g)) {
      const t = parseFields(m[1] ?? '');
      const type = t.get('type');
      if (!type || screens[String(value(type))]) continue;
      const columns = value(t.get('numColumns') ?? '2');
      const rows = value(t.get('numRows') ?? '1');
      const title = t.get('titleText') ?? 'NULL';
      screens[String(value(type))] = { words: columns * rows, columns, title: title === 'NULL' ? '' : stringOf(title) };
    }

    // Frase que activa el Regalo Misterioso en el cuestionario.
    const phrase = /sMysteryGiftPhrase\[[^\]]*\]\s*=\s*\{([^}]*)\}/.exec(easyChatC)?.[1] ?? '';
    const mysteryGiftPhrase = [...phrase.matchAll(/EC_WORD_\w+/g)].map((m) => value(m[0]));

    const data: EasyChatData = { maskBits, groups, screens, mysteryGiftPhrase, bard: { songs: phonemes.songs, lengths: phonemes.lengths, pitches: phonemes.pitches, words: bardWords } };
    const out = join(ctx.dataDir, 'easy_chat.json');
    writeJson(out, data);
    return { name: 'easyChat', outputs: [out], count: groups.reduce((n, g) => n + g.words.length, 0), warnings };
  },
};

/** gEasyChatGroup_TrendySaying -> trendy_saying (nombre del fichero). */
const groupFile = (symbol: string): string =>
  symbol
    .replace(/^gEasyChatGroup_/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Za-z])(\d)/g, '$1_$2')
    .toLowerCase()
    .replace(/^pokemon_2$/, 'pokemon2');

/** bard_music.c: los fonemas, sus duraciones, los tonos y los sonidos de cada palabra, especie y movimiento. */
const bardTables = (source: ExtractContext['source']) => {
  const code = source.read('src/bard_music.c');
  const ids = [...source.read('include/constants/songs.h').matchAll(/#define\s+(PH_\w+)\s+\d+/g)].map((m) => m[1] ?? '').filter((n) => /_(BLEND|HELD|SOLO)$/.test(n));
  const lengths = ids.map((id) => Number(new RegExp(`\\[PHONEME_ID\\(${id}\\)\\]\\s*=\\s*(\\d+)`).exec(code)?.[1] ?? 0));
  lengths.push(Number(/\[NUM_PHONEME_SONGS\]\s*=\s*(\d+)/.exec(code)?.[1] ?? 0));
  const pitches = [0, 1, 2, 3, 4].map((i) =>
    (new RegExp(`sPitch7_${i}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(code)?.[1] ?? '').split(',').map((v) => v.trim()).filter((v) => v && v !== 'PITCH_END').map((v) => (v.startsWith('-') ? -Number(v.slice(1)) : Number(v))),
  );
  const words = new Map<string, [number, number][]>();
  for (const [, file] of code.matchAll(/#include "data\/(bard_music\/\w+\.h)"/g)) {
    for (const m of source.read(`src/data/${file}`).matchAll(/\[(?:EC_INDEX\()?(EC_WORD_\w+|SPECIES_\w+|MOVE_\w+)\)?\]\s*=\s*\{([\s\S]*?)\n {4}\}/g)) {
      const sounds: [number, number][] = [];
      for (const line of (m[2] ?? '').split('\n')) {
        if (/NULL_BARD_SOUND/.test(line)) break;
        const adjust = Number(/\.lengthAdjustment\s*=\s*([+-]?\d+)/.exec(line)?.[1] ?? 0);
        const id = /PHONEME_ID\((PH_\w+)\)/.exec(line)?.[1];
        if (id) sounds.push([ids.indexOf(id), adjust]);
        else if (/PREV_BARD_SOUND/.test(line)) sounds.push([ids.length, adjust]);
      }
      words.set(m[1] ?? '', sounds);
    }
  }
  const numbers = new Map<string, number>([
    ...source.enumValues(source.read('include/constants/species.h'), 'SPECIES_NONE'),
    ...source.enumValues(source.read('include/constants/moves.h'), 'MOVE_NONE'),
  ]);
  return { songs: ids.filter((n) => n.endsWith('_HELD')).map((n) => n.toLowerCase()), lengths, pitches, words, numbers };
};
