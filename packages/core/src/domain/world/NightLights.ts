/** Las luces que se encienden de noche: farolas y carteles del Centro y de la tienda (OBJ_EVENT_GFX_LIGHT_SPRITE, LIGHT_TYPE_*). */
export interface NightLight {
  readonly at: { readonly x: number; readonly y: number };
  readonly look: 'ball' | 'center_sign' | 'mart_sign';
  /** Con esta bandera, no está. */
  readonly hideFlag?: string;
}

/** Las que se ven ahora (UpdateLightSprite): solo de noche, y las que no esconde su bandera. */
export const shiningLights = (lights: readonly NightLight[] | undefined, night: boolean, hidden: (flag: string) => boolean): readonly NightLight[] =>
  night ? (lights ?? []).filter((light) => !light.hideFlag || !hidden(light.hideFlag)) : [];
