import { ALWAYS, FEATURES, type FeatureConfig, type FeatureId } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';

/**
 * De qué `#define` de include/config sale cada función opcional del motor. `choices`: el valor del motor de cada valor
 * del original (los que no están, el del catálogo).
 */
type Rule = string | { readonly define: string; readonly choices: Readonly<Record<string, string>> };
export const FEATURE_DEFINES: Readonly<Record<FeatureId, Rule>> = {
  'followers.enabled': 'OW_FOLLOWERS_ENABLED',
  'followers.bobbing': 'OW_FOLLOWERS_BOBBING',
  'followers.pokeballs': 'OW_FOLLOWERS_POKEBALLS',
  'followers.weatherForms': 'OW_FOLLOWERS_WEATHER_FORMS',
  'followers.copyWild': 'OW_FOLLOWERS_COPY_WILD_PKMN',
  'followers.disabledFlag': 'B_FLAG_FOLLOWERS_DISABLED',
  'followers.allowedSpecies': 'OW_FOLLOWERS_ALLOWED_SPECIES',
  'followers.allowedMetLevel': 'OW_FOLLOWERS_ALLOWED_MET_LVL',
  'followers.allowedMetLocation': 'OW_FOLLOWERS_ALLOWED_MET_LOC',
  'followerNpc.enabled': 'FNPC_ENABLE_NPC_FOLLOWERS',
  'followerNpc.healAfterBattle': 'FNPC_FLAG_HEAL_AFTER_FOLLOWER_BATTLE',
  'followerNpc.partnerInWildBattles': 'FNPC_FLAG_PARTNER_WILD_BATTLES',
  'followerNpc.wildVersusTwo': 'FNPC_NPC_FOLLOWER_WILD_BATTLE_VS_2',
  'followerNpc.partyPreview': 'FNPC_NPC_FOLLOWER_PARTY_PREVIEW',
  'followerNpc.faceOnDoorExit': 'FNPC_FACE_NPC_FOLLOWER_ON_DOOR_EXIT',
  'followerNpc.showAfterLeaving': 'FNPC_NPC_FOLLOWER_SHOW_AFTER_LEAVE_ROUTE',
};

/** El nombre de la flag o la variable que el juego ha puesto en un `#define` (0 = ninguna). */
const symbolOf = (source: ExtractContext['source'], define: string): string | null => {
  const text = (source.defines.get(define) ?? '0').replace(/^\((.*)\)$/, '$1').trim();
  if (/_ALWAYS$/.test(text)) return ALWAYS;
  return /^(FLAG|VAR)_\w+$/.test(text) ? text : null;
};

/** Los ajustes que en la configuración de expansion no valen lo mismo que en el catálogo del motor. */
export const extractFeatures = (source: ExtractContext['source']): FeatureConfig => {
  const out: Record<string, unknown> = {};
  for (const [id, rule] of Object.entries(FEATURE_DEFINES) as [FeatureId, Rule][]) {
    const spec = FEATURES[id] as { readonly kind: string; readonly default: unknown };
    const define = typeof rule === 'string' ? rule : rule.define;
    if (!source.defines.has(define)) throw new Error(`No está ${define} en include/config (${id})`);
    const number = (): number => source.number(define);
    let value: unknown;
    if (spec.kind === 'flag') value = symbolOf(source, define);
    else if (spec.kind === 'var') value = symbolOf(source, define) ?? (number() || null);
    else if (typeof rule !== 'string') value = Object.entries(rule.choices).find(([name]) => source.number(name) === number())?.[1] ?? spec.default;
    else value = spec.kind === 'switch' ? number() !== 0 : number();
    if (value !== spec.default) out[id] = value;
  }
  return out as FeatureConfig;
};
