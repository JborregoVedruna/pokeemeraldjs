/**
 * Reglas de combate que han cambiado de una generación a otra: cada una es la función `rules.<nombre>` y su valor es la
 * generación cuya versión se usa (de la 1 a la 9; 10, la de Pokémon Champions). Lo que hace cada una lo cuenta su `#define`
 * en include/config/battle.h (`critChance`, B_CRIT_CHANCE).
 */
export const BATTLE_RULES = [
  // Cálculo
  'critChance', 'critMultiplier', 'paralysisSpeed', 'confusionSelfDmgChance', 'multiHitChance', 'whiteoutMoney', 'lightBallAttackBoost', 'paralysisChance', 'hpRestorationRounding',
  // Experiencia
  'expCatch', 'trainerExpMultiplier', 'splitExp', 'scaledExp', 'unevolvedExpMultiplier', 'maxLevelEvGains', 'levelUpNotification', 'recalculateStats', 'transformBattleRewards',
  // Daño
  'burnDamage', 'burnFacadeDmg', 'bindingDamage', 'psywaveDmg', 'paybackSwitchBoost', 'hiddenPowerDmg', 'roughSkinDmg', 'knockOffDmg', 'sportDmgReduction', 'explosionDefense', 'parentalBondDmg', 'multipleTargetsDmg', 'struggleRecoil', 'recoilIfMissDmg', 'returnFrustrationDmg', 'saltCureDamage',
  // Tipos
  'ghostsEscape', 'paralyzeElectric', 'powderGrass', 'pranksterDarkTypes', 'sheerColdImmunity', 'roostPureFlying', 'statusTypeImmunity', 'fixedDmgIgnoresType', 'physicalSpecialSplit',
  // Turnos
  'bindingTurns', 'uproarTurns', 'uproarIgnoreSoundproof', 'disableTurns', 'tailwindTurns', 'sleepTurns', 'tauntTurns', 'encoreTurns', 'sportTurns', 'freezeTurns', 'recalcTurnAfterActions', 'megaEvoTurnOrder', 'faintSwitchIn', 'rampageConfusion', 'uproar', 'afterYouTurnOrder', 'encorePriority',
  // Precisión
  'protectFailureRate', 'toxicNeverMiss', 'minimizeDmgAcc', 'blizzardHail', 'sheerColdAcc',
  // Características
  'fellStingerStatRaise', 'kingsShieldLowerAtk', 'speedBuffingRapidSpin', 'chargeSpdefRaise', 'minimizeEvasion', 'growthStatRaise', 'focusEnergyCritRatio', 'psychUpCritRatio',
  // Movimientos
  'ppReducedBySpite', 'canSpiteFail', 'hiddenPowerCounter', 'incinerateGems', 'crashIfTargetImmune', 'mementoFail', 'partingShotSwitch', 'glareGhost', 'skillSwap', 'wishHpSource', 'rootedGrounding', 'teleportBehavior', 'darkVoidFail', 'hitThaw', 'healingWishSwitch', 'defogEffectClearing', 'hazeFocusEnergy', 'stockpileRaisesDefs', 'transformTargetFail', 'transformUserFail', 'transformSubstituteFail', 'transformShiny', 'wideGuard', 'quickGuard', 'imprison', 'tauntMeFirst', 'allySwitchFailChance', 'healBellSoundproof', 'charge', 'powderStatusHeavyRain', 'destinyBondFail', 'foresightFail', 'miracleEyeFail', 'pursuitTarget', 'skipRecharge', 'dreamEaterLiquidOoze', 'dreamEaterSubstitute', 'counterMirrorCoatAlly', 'counterTryHitPartner', 'absorbMessage', 'updatedConversion', 'rageFist',
  // Elegir
  'firstTurnMove', 'belchSelectable', 'stuffCheeksSelectable', 'spitUpSelectable', 'movesThatRemoveType', 'lastResortSelectable',
  // Habilidades
  'galeWings', 'shadowTagEscape', 'moodyAccEvasion', 'flashFireFrozen', 'synchronizeToxic', 'updatedIntimidate', 'obliviousTaunt', 'sturdy', 'plusMinusInteraction', 'redirectAbilityImmunity', 'redirectAbilityAllies', 'leafGuardPreventsRest', 'transistorBoost', 'illuminateEffect', 'weakArmorSpeed', 'proteanLibero', 'intrepidSword', 'dauntlessShield', 'disguiseHpLoss', 'abilityTriggerChance', 'pickupWild', 'ateMultiplier', 'powderOvercoat', 'infiltratorSubstitute', 'healer', 'unseenFistPiercingDrill', 'runAway',
  // Objetos
  'confuseBerriesHeal', 'xItemsBuff', 'mentalHerb', 'stealWildItems', 'restoreHeldBattleItems', 'soulDewBoost', 'ironBall',
  // Bolas
  'netBallModifier', 'nestBallModifier', 'repeatBallModifier', 'timerBallModifier', 'duskBallModifier', 'quickBallModifier', 'lureBallModifier', 'heavyBallModifier', 'dreamBallModifier', 'friendBallModifier',
  // Clima
  'abilityWeather', 'sandstormSpdefBoost', 'sandstormSolarBeam', 'snowWarning', 'terrainTypeBoost',
  // Captura
  'incapacitatedCatchBonus', 'lowLevelCatchBonus', 'missingBadgeCatchMalus', 'criticalCaptureIfOwned', 'catchSwapIntoParty', 'trainerClassPokeBalls', 'toxicReversal',
  // Según el sitio, las medallas y el resto del equipo
  'secretPowerEffect', 'naturePowerMoves', 'camouflageTypes', 'beatUp', 'metronomeMoves', 'sereneGraceBoost', 'badgeBoost', 'obedienceMechanics', 'evolutionAfterWhiteout', 'pressureAllies', 'brickBreak', 'quashTurnOrder', 'snatch', 'rageBuilds',
  // Lo que cambia por dentro de cada movimiento
  'updatedConversion_2', 'modernTrickChoiceLock', 'klutzFlingInteraction', 'batonPassTrapping', 'healBlocking', 'autotomizeFormChange', 'transformSemiInvFail', 'transformFormChanges', 'knockOffRemoval', 'encoreTarget', 'timeOfDayHealingMoves', 'focusPunchFailure', 'checkUserFailure', 'faintMoveEffectTiming', 'sheerForceTiming', 'moveEffectsBeforeMoves', 'queuedSwitchTimings', 'returnStolenNpcItems',
  // Y de cada habilidad
  'truant', 'stanceChangeFail', 'weatherForms', 'symbiosisGems', 'magicGuard', 'battleBond', 'defiantStickyWeb', 'mirrorArmorStickyWeb', 'dancerOrder', 'emergencyExit', 'faintingKeepsForm',
  // El clima y el campo que trae el mapa
  'overworldFog', 'overworldSnow', 'overworldWeatherOverride',
  // Al lanzar una bola y al perder en compañía
  'diveBallModifier', 'transformCatchRate', 'semiInvulnerableCatch', 'tryCatchTrainerBall', 'multiBattleWhiteout',
  // Lo que se ve
  'hpbarColorThreshold', 'enemyThrowBalls', 'enemyThrowBallsSound', 'playerThrowBallsSound', 'enemyMonShadowStyle', 'moveRearrangementInBattle', 'secretPowerAnimation',
  // Los datos de los movimientos, los tipos y las habilidades (battle_generations.json)
  'updatedMoveData', 'updatedMoveTypes', 'updatedMoveFlags', 'sketchBans', 'updatedTypeMatchups', 'updatedAbilityData',
] as const;

export type BattleRule = (typeof BATTLE_RULES)[number];
export const LATEST_GENERATION = 9;
/** Las reglas de Pokémon Champions (GEN_CHAMPIONS). */
export const CHAMPIONS = 10;

type RuleSpecs = { readonly [K in BattleRule as `rules.${K}`]: { readonly kind: 'number'; readonly default: number } };
export const RULE_FEATURES = Object.fromEntries(BATTLE_RULES.map((id) => [`rules.${id}`, { kind: 'number', default: LATEST_GENERATION }])) as unknown as RuleSpecs;

interface RuleSource {
  readonly features?: { readonly [K in keyof RuleSpecs]?: number };
}
/** La generación que toca en una regla (GetConfig). */
export const gen = (from: RuleSource | null | undefined, id: BattleRule): number => from?.features?.[`rules.${id}`] ?? LATEST_GENERATION;
