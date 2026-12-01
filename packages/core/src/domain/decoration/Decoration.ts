/** Adorno de las bases secretas (gDecorations de src/data/decoration/header.h). */
export interface Decoration {
  /** mudkip_doll */
  readonly id: string;
  /** DECOR_MUDKIP_DOLL y su número (para guardarlo en variables). */
  readonly constant: string;
  readonly num: number;
  readonly name: string;
  /** desk, chair, plant, ornament, mat, poster, doll, cushion (DECORCAT_*). */
  readonly category: string;
  readonly price: number;
  readonly description: string;
}

/** Adornos del juego y cuántos caben de cada categoría (sDecorationInventory). */
export interface DecorationData {
  readonly decorations: readonly Decoration[];
  readonly capacity: Readonly<Record<string, number>>;
  /** Nombre de cada categoría (DESK, DOLL…). */
  readonly categoryNames?: Readonly<Record<string, string>>;
}

/** Adornos que tiene el jugador, por categoría (DecorationAdd / DecorationCheckSpace). */
export const decorationCount = (owned: readonly string[], data: DecorationData, category: string): number =>
  owned.filter((id) => data.decorations.find((d) => d.id === id)?.category === category).length;

export const hasDecorationSpace = (owned: readonly string[], data: DecorationData, id: string): boolean => {
  const decor = data.decorations.find((d) => d.id === id);
  if (!decor) return false;
  return decorationCount(owned, data, decor.category) < (data.capacity[decor.category] ?? 0);
};
