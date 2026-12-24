import type { PlayerState } from '../player/PlayerState';

/**
 * Funciones opcionales del motor: vienen hechas y apagadas, y cada juego enciende las que quiere en
 * `GameConfig.features`. Aquí está el catálogo, con el valor que tienen si el juego no dice nada.
 *
 * Clases de ajuste:
 *  - `switch`: encendido o apagado;
 *  - `number`: un número (un porcentaje, un nivel…);
 *  - `choice`: uno de varios valores;
 *  - `flag`: la flag del juego con la que se enciende y se apaga mientras se juega. Sin ella, apagado;
 *    `ALWAYS`, encendido siempre;
 *  - `var`: la variable del juego que lleva el valor (o un número fijo). Sin ella, 0.
 */
interface Spec<K extends string, T> {
  readonly kind: K;
  readonly default: T;
}
type SwitchSpec = Spec<'switch', boolean>;
type NumberSpec = Spec<'number', number>;
type FlagSpec = Spec<'flag', string | null>;
type VarSpec = Spec<'var', string | number | null>;
interface ChoiceSpec<T extends string> extends Spec<'choice', T> {
  readonly values: readonly T[];
}
type AnySpec = SwitchSpec | NumberSpec | FlagSpec | VarSpec | ChoiceSpec<string>;

export const onOff = (value = false): SwitchSpec => ({ kind: 'switch', default: value });
export const amount = (value: number): NumberSpec => ({ kind: 'number', default: value });
const flag = (): FlagSpec => ({ kind: 'flag', default: null });
const variable = (): VarSpec => ({ kind: 'var', default: null });
export const choice = <T extends string>(value: NoInfer<T>, values: readonly T[]): ChoiceSpec<T> => ({ kind: 'choice', default: value, values });

/** En un ajuste `flag`: encendido siempre, sin ninguna flag del juego. */
export const ALWAYS = '*';

export const FEATURES = {
  // ---- quien sigue al jugador: su Pokémon (OW_FOLLOWERS_*) o un personaje (follower_npc.h)
  'followers.enabled': onOff(),
  'followers.bobbing': onOff(true),
  'followers.pokeballs': onOff(true),
  'followers.weatherForms': onOff(),
  'followers.copyWild': onOff(),
  'followers.disabledFlag': flag(),
  'followers.allowedSpecies': variable(),
  'followers.allowedMetLevel': variable(),
  'followers.allowedMetLocation': variable(),
  'followerNpc.enabled': onOff(),
  'followerNpc.healAfterBattle': flag(),
  'followerNpc.partnerInWildBattles': flag(),
  'followerNpc.wildVersusTwo': onOff(true),
  'followerNpc.partyPreview': onOff(true),
  'followerNpc.faceOnDoorExit': onOff(true),
  'followerNpc.showAfterLeaving': onOff(true),
} as const satisfies Record<string, AnySpec>;

export type FeatureId = keyof typeof FEATURES;
type Widen<S> = S extends SwitchSpec ? boolean : S extends ChoiceSpec<infer T> ? T : S extends NumberSpec ? number : S extends FlagSpec ? string | null : string | number | null;
export type FeatureValue<K extends FeatureId> = Widen<(typeof FEATURES)[K]>;
/** Lo que cambia un juego; lo que falta vale lo del catálogo. */
export type FeatureConfig = { readonly [K in FeatureId]?: FeatureValue<K> };

const owns = (features: FeatureConfig | undefined, id: FeatureId): boolean => !!features && Object.hasOwn(features, id);

/** El valor de un ajuste. */
export const feature = <K extends FeatureId>(from: { readonly features?: FeatureConfig } | null | undefined, id: K): FeatureValue<K> =>
  (owns(from?.features, id) ? from!.features![id] : FEATURES[id].default) as FeatureValue<K>;

type IdsOf<S> = { [K in FeatureId]: (typeof FEATURES)[K] extends S ? K : never }[FeatureId];

/** ¿Está encendido ahora un ajuste de los que van con una flag del juego? */
export const featureOn = (from: { readonly features?: FeatureConfig } | null | undefined, id: IdsOf<FlagSpec>, player: PlayerState): boolean => {
  const name = feature(from, id);
  return name === ALWAYS || (typeof name === 'string' && player.hasFlag(name));
};

/** El valor que tiene ahora un ajuste de los que van con una variable del juego. */
export const featureNumber = (from: { readonly features?: FeatureConfig } | null | undefined, id: IdsOf<VarSpec>, player: PlayerState): number => {
  const name = feature(from, id) as string | number | null;
  return typeof name === 'number' ? name : name ? player.getVar(name) : 0;
};

const isFeatureId = (id: string): id is FeatureId => Object.hasOwn(FEATURES, id);

/**
 * Lee ajustes escritos a mano (`followers.enabled,wild.doubleChance=50,encounters.off=FLAG_X`), para encenderlos en
 * desarrollo. Sin valor: encendido (en los de flag, siempre). Devuelve también los que no ha entendido.
 */
export const parseFeatures = (text: string): { readonly features: FeatureConfig; readonly unknown: readonly string[] } => {
  const features: Record<string, unknown> = {};
  const unknown: string[] = [];
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const at = part.indexOf('=');
    const id = at < 0 ? part : part.slice(0, at);
    const raw = at < 0 ? null : part.slice(at + 1);
    const spec = (isFeatureId(id) ? FEATURES[id] : undefined) as AnySpec | undefined;
    const number = raw !== null && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
    let value: unknown;
    if (spec?.kind === 'switch') value = raw === null || raw === 'true' || raw === '1' ? true : raw === 'false' || raw === '0' ? false : undefined;
    else if (spec?.kind === 'number') value = number ?? undefined;
    else if (spec?.kind === 'choice') value = raw !== null && spec.values.includes(raw) ? raw : undefined;
    else if (spec?.kind === 'flag') value = raw ?? ALWAYS;
    else if (spec?.kind === 'var') value = number ?? raw ?? undefined;
    if (value === undefined) unknown.push(part);
    else features[id] = value;
  }
  return { features: features as FeatureConfig, unknown };
};
