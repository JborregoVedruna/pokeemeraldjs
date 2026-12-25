/** Una ventana (WindowTemplate), en casillas; `key`: el nombre de su índice en la tabla, si lo lleva. */
export interface TileWindow { readonly key: string | null; readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** Las ventanas de una tabla de WindowTemplate, o la única que hay, por el nombre de la variable. */
export const windowTemplates = (code: string, name: string): readonly TileWindow[] => {
  const body = new RegExp(String.raw`\b${name}(?:\[[^\]]*\])?\s*=\s*(\{[\s\S]*?\n?\});`).exec(code)?.[1] ?? '';
  return [...body.matchAll(/(?:\[(\w+)\]\s*=\s*)?\{(?:\s|\{)*(\.bg\s*=[^{}]*)\}/g)].map((m) => {
    const field = (f: string): number => Number(new RegExp(String.raw`\.${f}\s*=\s*(\d+)`).exec(m[2] ?? '')?.[1] ?? 0);
    return { key: m[1] ?? null, left: field('tilemapLeft'), top: field('tilemapTop'), width: field('width'), height: field('height') };
  });
};
