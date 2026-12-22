/**
 * AUDIO (extra propio de pokejs, CLAUDE.md sección 8): con sonido o en silencio todo el juego, sin tocar las
 * opciones de MÚSICA y EFECTOS. Por defecto, con sonido.
 */
export const DEFAULT_AUDIO = true;

/** El volumen de cada canal según AUDIO, MÚSICA y EFECTOS (0 o 1). */
export const channelVolumes = (o: { readonly audio: boolean; readonly music: boolean; readonly sounds: boolean }): { readonly music: number; readonly sfx: number } => ({
  music: o.audio && o.music ? 1 : 0,
  sfx: o.audio && o.sounds ? 1 : 0,
});
