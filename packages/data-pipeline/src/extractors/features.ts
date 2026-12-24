import { ALWAYS, FEATURES, type FeatureConfig, type FeatureId } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';

/**
 * De qué `#define` de include/config sale cada función opcional del motor. `choices`: el valor del motor de cada valor
 * del original (los que no están, el del catálogo). `from` y `to`: encendida si su generación está entre esas dos.
 */
type Rule = string | { readonly define: string; readonly choices: Readonly<Record<string, string>> } | { readonly define: string; readonly from: string; readonly to?: string };
/** Los GEN_* que cambian algo por generación. */
const GENERATIONS = { GEN_3: 'gen3', GEN_4: 'gen4', GEN_5: 'gen5', GEN_6_XY: 'gen6xy', GEN_6_ORAS: 'gen6oras', GEN_7: 'gen7' } as const;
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
  'encounters.random': 'WE_VANILLA_RANDOM',
  'encounters.disabledFlag': 'WE_FLAG_NO_ENCOUNTER',
  'encounters.byTime': 'OW_TIME_OF_DAY_ENCOUNTERS',
  'encounters.byTimeFallback': { define: 'OW_TIME_OF_DAY_FALLBACK', choices: { TIME_MORNING: 'morning', TIME_DAY: 'day', TIME_EVENING: 'evening', TIME_NIGHT: 'night' } },
  'encounters.byTimeStrict': 'OW_TIME_OF_DAY_DISABLE_FALLBACK',
  'wild.doubleChance': 'WE_DOUBLE_WILD_CHANCE',
  'wild.doubleNeedsTwo': 'WE_DOUBLE_WILD_REQUIRE_2_MONS',
  'wild.forceDoubleFlag': 'WE_FLAG_FORCE_DOUBLE_WILD',
  'wild.naturalEnemies': 'WE_WILD_NATURAL_ENEMIES',
  'wild.smartFlag': 'WE_SMART_WILD_AI_FLAG',
  'wild.extraAiFlags': 'B_VAR_WILD_AI_FLAGS',
  'wild.noCatchingFlag': 'WE_FLAG_NO_CATCHING',
  'wild.noRunningFlag': 'WE_FLAG_NO_RUNNING',
  'shiny.alwaysFlag': 'P_FLAG_FORCE_SHINY',
  'shiny.neverFlag': 'P_FLAG_FORCE_NO_SHINY',
  'shiny.onlyObtainable': 'P_ONLY_OBTAINABLE_SHINIES',
  'shiny.needsPokeballs': 'P_NO_SHINIES_WITHOUT_POKEBALLS',
  'fishing.followerBoost': 'I_FISHING_FOLLOWER_BOOST',
  'fishing.chain': 'I_FISHING_CHAIN',
  'fishing.proximity': 'I_FISHING_PROXIMITY',
  'fishing.timeOfDayBoost': 'I_FISHING_TIME_OF_DAY_BOOST',
  'dexnav.enabled': 'DEXNAV_ENABLED',
  'dexnav.menuFlag': 'DN_FLAG_DEXNAV_GET',
  'dexnav.detectorFlag': 'DN_FLAG_DETECTOR_MODE',
  'dexnav.searchLevels': 'USE_DEXNAV_SEARCH_LEVELS',
  'visibleWild.enabled': 'WE_OW_ENCOUNTERS',
  'visibleWild.disabledFlag': 'WE_OWE_FLAG_DISABLED',
  'visibleWild.specialOnly': 'WE_OWE_SPECIAL_ONLY',
  'visibleWild.inPike': 'WE_OWE_BATTLE_PIKE',
  'visibleWild.inPyramid': 'WE_OWE_BATTLE_PYRAMID',
  'visibleWild.stayInTiles': 'WE_OWE_RESTRICT_METATILE',
  'visibleWild.stayInMap': 'WE_OWE_RESTRICT_MAP',
  'visibleWild.chaseAnywhere': 'WE_OWE_UNRESTRICT_SIGHT',
  'visibleWild.replaceOldest': 'WE_OWE_SPAWN_REPLACEMENT',
  'visibleWild.fleeDespawn': 'WE_OWE_FLEE_DESPAWN',
  'visibleWild.shinySparkle': 'WE_OWE_SHINY_SPARKLE',
  'visibleWild.rareFishingSpots': 'WE_OWE_FEEBAS_SPOTS',
  'visibleWild.despawnSound': 'WE_OWE_DESPAWN_SOUND',
  'visibleWild.approachForBattle': 'WE_OWE_APPROACH_FOR_BATTLE',
  'visibleWild.keepShiny': 'WE_OWE_PREVENT_SHINY_DESPAWN',
  'visibleWild.keepRareFishing': 'WE_OWE_PREVENT_FEEBAS_DESPAWN',
  'visibleWild.keepAgainstMovement': 'WE_OWE_PREVENT_SPECIAL_MOVEMENT_DESPAWN',
  'visibleWild.despawnInTowns': 'WE_OWE_DESPAWN_ON_ENTER_TOWN',
  'visibleWild.repelStopsCollision': 'WE_OWE_NO_REPEL_DEXNAV_COLLISION',
  'pokedex.hgss': 'POKEDEX_PLUS_HGSS',
  'pokedex.hgssLowercase': 'HGSS_DECAPPED',
  'pokedex.hgssDark': 'HGSS_DARK_MODE',
  'pokedex.hideUnseenEvolutions': 'HGSS_HIDE_UNSEEN_EVOLUTION_NAMES',
  'pokedex.hideUnownedMethods': 'HGSS_HIDE_UNOWNED_EVOLUTION_METHODS',
  'pokedex.machinesByNumber': 'HGSS_SORT_TMS_BY_NUM',
  'pokedex.eggMovesForEvolutions': 'HGSS_SHOW_EGG_MOVES_FOR_EVOS',
  'berries.mutations': 'OW_BERRY_MUTATIONS',
  'berries.mutationChance': 'OW_BERRY_MUTATION_CHANCE',
  'berries.moisture': 'OW_BERRY_MOISTURE',
  'berries.alwaysWaterable': 'OW_BERRY_ALWAYS_WATERABLE',
  'berries.drainRate': { define: 'OW_BERRY_DRAIN_RATE', choices: GENERATIONS },
  'berries.mulch': 'OW_BERRY_MULCH_USAGE',
  'berries.weeds': 'OW_BERRY_WEEDS',
  'berries.pests': 'OW_BERRY_PESTS',
  'berries.sixStages': 'OW_BERRY_SIX_STAGES',
  'berries.immortal': 'OW_BERRY_IMMORTAL',
  'berries.growthRate': { define: 'OW_BERRY_GROWTH_RATE', choices: GENERATIONS },
  'berries.yieldRate': { define: 'OW_BERRY_YIELD_RATE', choices: GENERATIONS },
  'berries.colors': { define: 'OW_BERRY_COLORS', choices: GENERATIONS },
  'overworld.hideRepeatPopup': 'OW_HIDE_REPEAT_MAP_POPUP',
  'overworld.slowStairs': 'SLOW_MOVEMENT_ON_STAIRS',
  'overworld.doublesWithOneMon': 'OW_DOUBLE_APPROACH_WITH_ONE_MON',
  'overworld.noTrainerSightFlag': 'OW_FLAG_NO_TRAINER_SEE',
  'overworld.safariSaving': 'OW_ALLOW_SAFARI_SAVING',
  'overworld.dailySeed': 'OW_USE_DAILY_SEED_FOR_VANILLA_VARIABLES',
  'clock.playTime': 'OW_USE_FAKE_RTC',
  'clock.ratio': { define: 'OW_ALTERED_TIME_RATIO', choices: { GEN_8_PLA: '60', GEN_9: '20', TIME_DEBUG: '1' } },
  'clock.pausedFlag': 'OW_FLAG_PAUSE_TIME',
  'pyramid.randomEncounters': 'BATTLE_PYRAMID_RANDOM_ENCOUNTERS',
  'mapPopup.style': { define: 'OW_POPUP_GENERATION', choices: { GEN_3: 'classic', GEN_5: 'bw' } },
  'mapPopup.time': { define: 'OW_POPUP_BW_TIME_MODE', choices: { OW_POPUP_BW_TIME_NONE: 'none', OW_POPUP_BW_TIME_12_HR: '12h', OW_POPUP_BW_TIME_24_HR: '24h' } },
  'mapPopup.color': { define: 'OW_POPUP_BW_COLOR', choices: { OW_POPUP_BW_COLOR_BLACK: 'black', OW_POPUP_BW_COLOR_WHITE: 'white' } },
  'mapPopup.transparent': 'OW_POPUP_BW_ALPHA_BLEND',
  'text.instant': 'TEXT_SPEED_INSTANT',
  'text.instantFlag': 'FLAG_TEXT_SPEED_INSTANT',
  'text.autoScroll': 'AUTO_SCROLL_TEXT',
  'text.autoScrollFrames': 'NUM_FRAMES_AUTO_SCROLL_DELAY',
  'nameBox.trainers': 'OW_NAME_BOX_NPC_TRAINER',
  'nameBox.suppressFlag': 'OW_FLAG_SUPPRESS_NAME_BOX',
  'nameBox.dynamicWidth': 'OW_NAME_BOX_USE_DYNAMIC_WIDTH',
  'nameBox.maxWidth': 'OW_NAME_BOX_DEFAULT_WIDTH',
  'fieldMoves.rockClimb': 'OW_ROCK_CLIMB_FIELD_MOVE',
  'fieldMoves.defog': 'OW_DEFOG_FIELD_MOVE',
  'fly.fromMapFlag': 'OW_FLAG_POKE_RIDER',
  'rockSmash.items': { define: 'OW_ROCK_SMASH_ITEMS', choices: { GEN_3: 'none', GEN_4: 'gen4', GEN_5: 'gen4', GEN_6: 'gen6', GEN_7: 'gen6', GEN_8: 'gen6', GEN_9: 'gen6' } },
  'rockSmash.itemChance': 'OW_ROCK_SMASH_ITEMS_USE_DEFAULT_CHANCE',
  'items.showDescription': { define: 'OW_SHOW_ITEM_DESCRIPTIONS', choices: { OW_ITEM_DESCRIPTIONS_OFF: 'never', OW_ITEM_DESCRIPTIONS_FIRST_TIME: 'first', OW_ITEM_DESCRIPTIONS_ALWAYS: 'always' } },
  'vsSeeker.chargingFlag': 'I_VS_SEEKER_CHARGING',
  'dowsing.flag': 'I_ORAS_DOWSING_FLAG',
  'dowsing.sounds': 'I_ORAS_DOWSING_SOUNDS',
  'machines.reusable': 'I_REUSABLE_TMS',
  'items.heldEvolution': 'I_USE_EVO_HELD_ITEMS_FROM_BAG',
  'moves.forgetHidden': 'P_CAN_FORGET_HIDDEN_MOVE',
  'moves.confirmStop': 'P_ASK_MOVE_CONFIRMATION',
  'moves.dynamicTypes': 'P_SHOW_DYNAMIC_TYPES',
  'contest.hideData': 'C_HIDE_CONTEST_DATA',
  'relearner.all': 'P_ENABLE_MOVE_RELEARNERS',
  'relearner.sorted': 'P_SORT_MOVES',
  'relearner.preEvolution': 'P_PRE_EVO_MOVES',
  'relearner.anyLevel': 'P_ENABLE_ALL_LEVEL_UP_MOVES',
  'relearner.machines': 'P_TM_MOVES_RELEARNER',
  'relearner.allMachines': 'P_ENABLE_ALL_TM_MOVES',
  'relearner.eggFlag': 'P_FLAG_EGG_MOVES',
  'relearner.tutorFlag': 'P_FLAG_TUTOR_MOVES',
  'relearner.inSummary': 'P_SUMMARY_SCREEN_MOVE_RELEARNER',
  'relearner.fullPp': 'P_SUMMARY_MOVE_RELEARNER_FULL_PP',
  'summary.rename': 'P_SUMMARY_SCREEN_RENAME',
  'summary.natureColors': 'P_SUMMARY_SCREEN_NATURE_COLORS',
  'summary.ivEv': 'P_SUMMARY_SCREEN_IV_EV_INFO',
  'summary.ivEvFlag': 'P_FLAG_SUMMARY_SCREEN_IV_EV_INFO',
  'summary.ivEvBoxOnly': 'P_SUMMARY_SCREEN_IV_EV_BOX_ONLY',
  'summary.ivEvLabels': 'P_SUMMARY_SCREEN_IV_EV_TILESET',
  'summary.ivValues': 'P_SUMMARY_SCREEN_IV_EV_VALUES',
  'summary.ivOnly': 'P_SUMMARY_SCREEN_IV_ONLY',
  'summary.evOnly': 'P_SUMMARY_SCREEN_EV_ONLY',
  'summary.teraType': { define: 'P_SHOW_TERA_TYPE', from: 'GEN_9' },
  'pokerus.enabled': 'P_POKERUS_ENABLED',
  'pokerus.infectionOdds': 'P_POKERUS_INFECTION_ODDS',
  'pokerus.spreadOdds': 'P_POKERUS_SPREAD_ODDS',
  'pokerus.strains': { define: 'P_POKERUS_STRAIN_DISTRIBUTION', choices: { GEN_2: 'gen2', GEN_3: 'gen3' } },
  'pokerus.spreadBothSides': { define: 'P_POKERUS_SPREAD_ADJACENCY', from: 'GEN_3' },
  'pokerus.spreadKeepsDays': { define: 'P_POKERUS_SPREAD_DAYS_LEFT', from: 'GEN_3' },
  'pokerus.onlyWhenHealthy': { define: 'P_POKERUS_INFECT_AGAIN', from: 'GEN_3' },
  'pokerus.visibleOnEgg': { define: 'P_POKERUS_VISIBLE_ON_EGG', from: 'GEN_3', to: 'GEN_6' },
  'pokerus.infectEggs': 'P_POKERUS_INFECT_EGG',
  'pokerus.flag': 'P_POKERUS_FLAG_INFECTION',
  'pokerus.herdImmunity': 'P_POKERUS_HERD_IMMUNITY',
  'pokerus.weakVariant': 'P_POKERUS_WEAK_VARIANT',
  'graphics.gbaSprites': 'P_GBA_STYLE_SPECIES_GFX',
  'graphics.gbaIcons': 'P_GBA_STYLE_SPECIES_ICONS',
  'graphics.gbaFootprints': 'P_GBA_STYLE_SPECIES_FOOTPRINTS',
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
    else if (typeof rule !== 'string' && 'from' in rule) value = number() >= source.number(rule.from) && (!rule.to || number() <= source.number(rule.to));
    else if (typeof rule !== 'string') value = Object.entries(rule.choices).find(([name]) => (source.defines.get(define) ?? '').trim() === name || (source.defines.has(name) && source.number(name) === number()))?.[1] ?? spec.default;
    else value = spec.kind === 'switch' ? number() !== 0 : number();
    if (value !== spec.default) out[id] = value;
  }
  return out as FeatureConfig;
};
