/** Los textos de HeartGold (msgdata/msg/*.gmm), pasados al cuadro de texto de GBA: dos renglones y su letra. */
import type { HeartGoldSource } from './source';

const DIR = 'files/msgdata/msg';

/** Lo ancho que es el renglón del cuadro de texto de GBA. */
export const BOX_WIDTH = 208;

const ENTITIES: Readonly<Record<string, string>> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };

/** Los textos de un fichero, por su número. */
export const parseMessages = (xml: string): string[] => {
  const out: string[] = [];
  for (const m of xml.matchAll(/<row id="[^"]*" index="(\d+)">([\s\S]*?)<\/row>/g)) {
    const text = /<language name="English">([\s\S]*?)<\/language>/.exec(m[2] ?? '')?.[1] ?? '';
    out[Number(m[1])] = text.replace(/&\w+;/g, (e) => ENTITIES[e] ?? e);
  }
  return out;
};

/** Todos los ficheros de textos, por su número (`0542`). */
export class Messages {
  private readonly files: ReadonlyMap<string, string>;
  private readonly banks = new Map<string, string[]>();

  constructor(private readonly source: HeartGoldSource) {
    this.files = new Map(source.list(DIR).flatMap((f) => {
      const number = /^msg_(\d{4})(?:_\w+)?\.gmm$/.exec(f)?.[1];
      return number ? [[number, f] as const] : [];
    }));
  }

  /** Los textos del banco `number`. */
  bank(number: string): readonly string[] {
    let bank = this.banks.get(number);
    if (!bank) {
      const file = this.files.get(number);
      this.banks.set(number, (bank = file ? parseMessages(this.source.text(`${DIR}/${file}`)) : []));
    }
    return bank;
  }
}

/** El hueco del motor para el `n` del original. El cuarto del motor es para los textos ya montados (gStringVar4): los de más van detrás de él. */
export const textSlot = (n: number): string => `STR_VAR_${n < 3 ? n + 1 : n + 2}`;

/** Las marcas de un texto en las del motor. Los colores, la alineación y los tamaños no tienen sitio en el cuadro de GBA. */
export const convertTags = (text: string): string => text
  .replace(/\{STRVAR_\w+ \w+, (\d+), \w+\}/g, (_, slot: string) => `{${textSlot(Number(slot))}}`)
  .replace(/\{(?:PAUSE|WAIT) (\d+)\}/g, '{PAUSE $1}')
  .replace(/\{(?!STR_VAR_|PAUSE |PLAYER\})[^}]*\}/g, '');

/** Lo que se reserva para lo que se pone después en el texto (un nombre, un objeto). */
const FILLED_WIDTH = 60;

/** Lo que ocupa un trozo de texto con la letra del motor. */
export const measure = (text: string, widths: ReadonlyMap<string, number>): number => {
  let width = 0;
  for (const m of text.matchAll(/\{STR_VAR_\d+\}|\{[^}]*\}|[^{]/g)) width += m[0].startsWith('{STR_VAR_') ? FILLED_WIDTH : m[0].startsWith('{') ? 0 : (widths.get(m[0]) ?? 6);
  return width;
};

/**
 * Un texto con los renglones rehechos: los de DS son más anchos. `\p` empieza otro cuadro y `\l` sube el texto un renglón, como en GBA. Los que ya
 * cabían se quedan como estaban.
 */
export const fitText = (raw: string, widths: ReadonlyMap<string, number>): string => {
  const paragraphs = convertTags(raw).replace(/\\f/g, '\\n').split('\\r');
  while (paragraphs.length > 1 && !paragraphs.at(-1)?.trim()) paragraphs.pop();
  return paragraphs.map((paragraph) => {
    const lines = paragraph.replace(/(?:\\n)+$/, '').split('\\n');
    const fits = lines.every((l) => measure(l, widths) <= BOX_WIDTH);
    const out: string[] = [];
    if (fits) out.push(...lines);
    else {
      let line = '';
      for (const word of lines.join(' ').split(' ').filter(Boolean)) {
        const longer = line ? `${line} ${word}` : word;
        if (line && measure(longer, widths) > BOX_WIDTH) {
          out.push(line);
          line = word;
        } else line = longer;
      }
      out.push(line);
    }
    return out.map((l, i) => (i === 0 ? l : `${i === 1 ? '\\n' : '\\l'}${l}`)).join('');
  }).join('\\p');
};
