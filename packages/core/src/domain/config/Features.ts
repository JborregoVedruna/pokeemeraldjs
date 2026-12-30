import { RULE_FEATURES } from './BattleRules';
import { FIELD_FEATURES } from './FieldRules';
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

/** Una función que se enciende o se apaga. */
export const onOff = (value = false): SwitchSpec => ({ kind: 'switch', default: value });
/** Una función cuyo ajuste es un número. */
export const amount = (value: number): NumberSpec => ({ kind: 'number', default: value });
/** Una función que va con una flag del juego (`null`: apagada). */
const flag = (): FlagSpec => ({ kind: 'flag', default: null });
/** Una función que va con una variable del juego, o con un valor fijo (`null`: apagada). */
const variable = (value: string | number | null = null): VarSpec => ({ kind: 'var', default: value });
/** Una función que se elige entre varios valores. */
export const choice = <T extends string>(value: NoInfer<T>, values: readonly T[]): ChoiceSpec<T> => ({ kind: 'choice', default: value, values });

/** En un ajuste `flag`: encendido siempre, sin ninguna flag del juego. */
export const ALWAYS = '*';

export const FEATURES = {
  // ---- la generación de cada regla de combate
  ...RULE_FEATURES,
  // ---- y la de cada regla de fuera del combate (FieldRules.ts)
  ...FIELD_FEATURES,
  /** Los comederos del Safari: que no sirvan y la probabilidad (%) de que influyan en la naturaleza. */
  'feeders.disabled': onOff(),
  'feeders.natureChance': amount(80),
  /** En el Safari puede haber capturas críticas. */
  'safari.criticalCapture': onOff(true),
  /** chooseboxmon enseña también las cajas; si no, solo el equipo. */
  'pc.chooseFromBoxes': onOff(true),
  /** Al gastarse el Repelente se elige cuál usar; si no, se ofrece el primero. Con una variable, el último que se usó. */
  'items.sprayMenu': onOff(true),
  'items.lastSprayVariable': variable(),
  /** Los que solo tienen 1 PS de base se tratan todos como Shedinja: siempre 1 PS. */
  'pokemon.singleHp': onOff(),
  /** Las medidas de la Pokédex, en pies y libras o en metros y kilos. */
  'pokedex.units': choice('imperial', ['imperial', 'metric']),
  /** Los huecos de la Pokédex: se ven todos, uno por grupo, los de al lado de uno visto o ninguno. */
  'pokedex.gaps': choice('all', ['all', 'one', 'around', 'none']),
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
  // ---- encuentros salvajes
  /** Encuentros al azar al andar (WE_VANILLA_RANDOM). */
  'encounters.random': onOff(true),
  'encounters.disabledFlag': flag(),
  /** Tablas distintas a cada hora; `fallback`: la hora cuyas tablas valen donde no hay de la de ahora (salvo `strict`). */
  'encounters.byTime': onOff(),
  'encounters.byTimeFallback': choice('morning', ['morning', 'day', 'evening', 'night']),
  'encounters.byTimeStrict': onOff(),
  /** Dos salvajes a la vez: con qué probabilidad (%), y si hace falta tener dos que luchen. */
  'wild.doubleChance': amount(0),
  'wild.doubleNeedsTwo': onOff(),
  'wild.forceDoubleFlag': flag(),
  'wild.naturalEnemies': onOff(true),
  'wild.smartFlag': flag(),
  'wild.extraAiFlags': variable(),
  'wild.noCatchingFlag': flag(),
  'wild.noRunningFlag': flag(),
  // ---- variocolor
  'shiny.alwaysFlag': flag(),
  'shiny.neverFlag': flag(),
  'shiny.onlyObtainable': onOff(),
  'shiny.needsPokeballs': onOff(),
  // ---- pesca
  'fishing.followerBoost': onOff(),
  'fishing.chain': onOff(),
  'fishing.proximity': onOff(),
  'fishing.timeOfDayBoost': onOff(),
  // ---- DexNav (dexnav.h)
  'dexnav.enabled': onOff(),
  /** Con ella sale en el menú START y con esta otra funciona el modo detector. */
  'dexnav.menuFlag': flag(),
  'dexnav.detectorFlag': flag(),
  'dexnav.searchLevels': onOff(),
  // ---- salvajes a la vista en el mapa
  'visibleWild.enabled': onOff(),
  'visibleWild.disabledFlag': flag(),
  'visibleWild.specialOnly': onOff(),
  'visibleWild.inPike': onOff(true),
  'visibleWild.inPyramid': onOff(true),
  /** No salen de su clase de casilla ni de su mapa (salvo, con `chaseAnywhere`, cuando ven al jugador). */
  'visibleWild.stayInTiles': onOff(true),
  'visibleWild.stayInMap': onOff(true),
  'visibleWild.chaseAnywhere': onOff(),
  'visibleWild.replaceOldest': onOff(),
  'visibleWild.fleeDespawn': onOff(true),
  'visibleWild.shinySparkle': onOff(),
  'visibleWild.rareFishingSpots': onOff(),
  'visibleWild.despawnSound': onOff(),
  'visibleWild.approachForBattle': onOff(true),
  'visibleWild.keepShiny': onOff(),
  'visibleWild.keepRareFishing': onOff(),
  'visibleWild.keepAgainstMovement': onOff(true),
  'visibleWild.despawnInTowns': onOff(true),
  'visibleWild.repelStopsCollision': onOff(),
  // ---- Pokédex al estilo HeartGold y SoulSilver (pokedex_plus_hgss.h)
  'pokedex.hgss': onOff(),
  'pokedex.hgssLowercase': onOff(),
  'pokedex.hgssDark': onOff(),
  'pokedex.hideUnseenEvolutions': onOff(),
  'pokedex.hideUnownedMethods': onOff(),
  'pokedex.machinesByNumber': onOff(),
  'pokedex.eggMovesForEvolutions': onOff(),
  // ---- bayas (OW_BERRY_*)
  'berries.mutations': onOff(),
  'berries.mutationChance': amount(25),
  'berries.moisture': onOff(),
  'berries.alwaysWaterable': onOff(),
  'berries.drainRate': choice('gen6oras', ['gen4', 'gen6xy', 'gen6oras']),
  'berries.mulch': onOff(),
  'berries.weeds': onOff(),
  'berries.pests': onOff(),
  'berries.sixStages': onOff(),
  'berries.immortal': onOff(),
  'berries.growthRate': choice('gen3', ['gen3', 'gen4', 'gen5', 'gen6xy', 'gen6oras', 'gen7']),
  'berries.yieldRate': choice('gen3', ['gen3', 'gen4', 'gen5', 'gen6xy', 'gen6oras', 'gen7']),
  'berries.colors': choice('gen6oras', ['gen6xy', 'gen6oras']),
  // ---- mapa, reloj y textos
  'overworld.hideRepeatPopup': onOff(),
  'overworld.slowStairs': onOff(),
  /** Los Pokémon del mapa que van de un lado a otro mueven las patas también mientras esperan. */
  'overworld.restlessPokemon': onOff(true),
  /** Lo oscura que es la sombra de los personajes: de 0 (no se ve) a 16 (negra). */
  'overworld.shadowIntensity': amount(4),
  /** Los combates dobles valen con un solo Pokémon. */
  'overworld.doublesWithOneMon': onOff(),
  /** Con ella, los entrenadores no retan al jugador hasta que les habla. */
  'overworld.noTrainerSightFlag': flag(),
  'overworld.safariSaving': onOff(),
  /** Una sola semilla al día para la lotería y la isla que solo aparece a veces. */
  'overworld.dailySeed': onOff(),
  /** El reloj del juego corre solo mientras se juega, con estos segundos por cada uno de verdad. */
  'clock.playTime': onOff(),
  'clock.ratio': choice('20', ['1', '20', '60']),
  'clock.pausedFlag': flag(),
  /** Los salvajes de la Pirámide, al azar entre los que cumplen el tema de la ronda. */
  'pyramid.randomEncounters': onOff(),
  /** El cartel con el nombre del mapa: el de siempre o las dos franjas de Blanco y Negro, con la hora si se quiere. */
  'mapPopup.style': choice('classic', ['classic', 'bw']),
  'mapPopup.time': choice('none', ['none', '12h', '24h']),
  'mapPopup.color': choice('black', ['black', 'white']),
  'mapPopup.transparent': onOff(),
  /** El texto sale de golpe (siempre o con una flag) o pasa solo tras unos fotogramas. */
  'text.instant': onOff(),
  'text.instantFlag': flag(),
  'text.autoScroll': onOff(),
  'text.autoScrollFrames': amount(49),
  /** El recuadro con el nombre del que habla: solo con setspeaker, o también los entrenadores. */
  'nameBox.trainers': onOff(),
  'nameBox.suppressFlag': flag(),
  'nameBox.dynamicWidth': onOff(true),
  'nameBox.maxWidth': amount(8),
  /** Treparrocas y Despejar fuera de combate. */
  'fieldMoves.rockClimb': onOff(),
  'fieldMoves.defog': onOff(),
  /** Con ella, R en el mapa de la región vuela al sitio marcado sin hacer falta Vuelo. */
  'fly.fromMapFlag': flag(),
  /** Objetos al romper rocas, y con qué probabilidad (%) con las reglas de la 4.ª generación. */
  'rockSmash.items': choice('none', ['none', 'gen4', 'gen6']),
  'rockSmash.itemChance': amount(10),
  /** Al conseguir un objeto, su dibujo y qué hace. */
  'items.showDescription': choice('never', ['never', 'first', 'always']),
  /** El Buscapelea funciona si el juego le da una flag, que está puesta mientras busca. */
  'vsSeeker.chargingFlag': flag(),
  /** El Zahorí de Rubí Omega y Zafiro Alfa: se lleva puesto (con su flag) y avisa de los objetos escondidos al andar. */
  'dowsing.flag': flag(),
  'dowsing.sounds': onOff(true),
  /** Las MT no se gastan, como las MO. */
  'machines.reusable': onOff(),
  /** Los objetos con los que evolucionan al intercambiarlos (Electrizador…) también se usan desde la mochila. */
  'items.heldEvolution': onOff(),
  /** Las MO se pueden olvidar. */
  'moves.forgetHidden': onOff(),
  /** "¿Dejar de aprenderlo?" antes de renunciar a un movimiento. */
  'moves.confirmStop': onOff(),
  /** En la ficha y en combate se ve el tipo que tiene ahora cada movimiento (Poder Oculto, Meteorobola…). */
  'moves.dynamicTypes': onOff(),
  /** Sin datos de concurso en la ficha ni al recordar movimientos. */
  'contest.hideData': onOff(),
  /** Recordar movimientos: también los huevo, los de MT y los de tutor. */
  'relearner.all': onOff(),
  'relearner.sorted': onOff(),
  'relearner.preEvolution': onOff(),
  'relearner.anyLevel': onOff(),
  'relearner.machines': onOff(),
  'relearner.allMachines': onOff(),
  'relearner.eggFlag': flag(),
  'relearner.tutorFlag': flag(),
  'relearner.inSummary': onOff(true),
  'relearner.fullPp': onOff(true),
  /** La ficha de un Pokémon: cambiarle el mote, colores de la naturaleza, IV y EV (con A), y teratipo. */
  'summary.rename': onOff(true),
  'summary.natureColors': onOff(true),
  'summary.ivEv': onOff(),
  'summary.ivEvFlag': flag(),
  'summary.ivEvBoxOnly': onOff(),
  'summary.ivEvLabels': onOff(),
  'summary.ivValues': onOff(),
  'summary.hyperTrained': onOff(true),
  'summary.ivOnly': onOff(),
  'summary.evOnly': onOff(),
  'summary.teraType': onOff(),
  /** El Pokérus (pokerus.h). */
  'pokerus.enabled': onOff(true),
  'pokerus.infectionOdds': amount(3),
  'pokerus.spreadOdds': amount(21846),
  'pokerus.strains': choice('gen4', ['gen2', 'gen3', 'gen4']),
  'pokerus.spreadBothSides': onOff(true),
  'pokerus.spreadKeepsDays': onOff(true),
  'pokerus.onlyWhenHealthy': onOff(true),
  'pokerus.visibleOnEgg': onOff(),
  'pokerus.infectEggs': onOff(),
  'pokerus.flag': flag(),
  'pokerus.herdImmunity': onOff(),
  'pokerus.weakVariant': onOff(),
  /** Los dibujos de los Pokémon de Game Boy Advance, sus iconos y sus huellas. */
  'graphics.gbaSprites': onOff(),
  'graphics.gbaIcons': onOff(),
  'graphics.gbaFootprints': onOff(),
  /** Topes de nivel (caps.h): qué pasa al llegar (nada, no se gana experiencia o se gana menos) y de dónde sale el tope. */
  'caps.expGain': choice('normal', ['normal', 'none', 'reduced']),
  'caps.levelFrom': choice('none', ['none', 'milestones', 'variable']),
  'caps.levelVariable': variable(),
  'caps.rareCandy': onOff(),
  'caps.moreExpBelow': onOff(),
  /** Topes de EV. */
  'caps.evsFrom': choice('none', ['none', 'milestones', 'variable', 'noGain']),
  'caps.evVariable': variable(8),
  'caps.evItems': onOff(),
  /** Con ella, todo el equipo gana experiencia; y el Repartir Experiencia como objeto clave que la enciende y la apaga. */
  'expShare.teamFlag': flag(),
  'expShare.keyItem': onOff(),
  /** La variable del nivel de dificultad (0 fácil, 1 normal, 2 difícil): cada entrenador puede tener un equipo para cada uno. */
  'difficulty.variable': variable(),
  /** La habilidad de los Pokémon de entrenador que no la tienen puesta: la primera, una al azar o también la oculta. */
  'trainers.randomAbility': choice('first', ['first', 'normal', 'any']),
  /** Equipos sacados de un grupo (trainer_pools.c): si salen siempre los mismos y qué no se puede repetir. */
  'pools.sameEachTime': onOff(),
  'pools.fixedSeed': onOff(),
  'pools.seed': amount(0x1d4127),
  'pools.speciesClause': onOff(),
  'pools.formsAreDifferent': onOff(),
  'pools.itemClause': onOff(),
  'pools.itemExceptions': onOff(),
  'pools.megaStoneClause': onOff(),
  'pools.zCrystalClause': onOff(),
  /** Sin mochila en combate: 1, contra entrenadores; 2, nunca. */
  'battle.noBagVariable': variable(),
  /** Perder contra un entrenador no lleva al Centro Pokémon: la historia sigue (y el equipo no se cura). */
  'battle.noWhiteoutFlag': flag(),
  /** Al perder se apagan las flags y variables de combate de estas funciones. */
  'battle.resetAfterWhiteout': onOff(true),
  /** Ajustes de la IA (ai.h): cuándo se retira y qué evita. */
  // ---- vista previa de los sitios al entrar (map_preview_screen.c)
  'mapPreview.enabled': onOff(),
  'mapPreview.framesFirst': amount(120),
  'mapPreview.framesLater': amount(40),
  'mapPreview.framesWithoutFlag': amount(40),
  // ---- minería: cuántos objetos y piedras hay en la pared
  'mining.minItems': amount(2),
  'mining.maxItems': amount(4),
  'mining.ownMessageBox': onOff(),
  'mining.stones': amount(2),
  // ---- elegir equipo antes de combatir (BXPY)
  /** La flag que está puesta mientras dura; sin ella no se puede usar. */
  'bringPick.flag': flag(),
  'bringPick.minimumMons': onOff(true),
  'bringPick.itemClause': onOff(true),
  'bringPick.speciesClause': onOff(true),
  'bringPick.specialClause': onOff(true),
  'bringPick.heal': choice('never', ['never', 'before', 'after', 'always']),
  /** El equipo vuelve como queda tras el combate; si no, como estaba. */
  'bringPick.retainChanges': onOff(),
  /** La hoja de equipo: mirar la ficha de los rivales, y qué se ve en ella. */
  'bringPick.teamSheet': onOff(true),
  'bringPick.showAbility': onOff(true),
  'bringPick.showItem': choice('full', ['hidden', 'held', 'full']),
  'bringPick.showNature': onOff(true),
  'bringPick.showEvs': onOff(),
  'bringPick.showIvs': onOff(),
  'bringPick.showTera': onOff(true),
  'bringPick.showMoves': onOff(true),
  'bringPick.showSpecies': choice('full', ['hidden', 'base', 'full']),
  'bringPick.showGender': onOff(true),
  'bringPick.showLevel': onOff(true),
  /** Lo que puntúa la IA de cada Pokémon contra cada rival para elegir a los suyos. */
  'bringPick.defensePoints': amount(2),
  'bringPick.offensePoints': amount(2),
  'bringPick.speedPoints': amount(1),
  'bringPick.winPoints': amount(5),
  'bringPick.skin': choice('classic', ['classic', 'champions']),
  'bringPick.scrolling': onOff(true),
  'ai.badMovesIgnoreStatus': onOff(),
  'ai.badMovesNeedSwitchin': onOff(),
  'ai.badScoresNeedSwitchin': onOff(),
  'ai.lastMonSpares': onOff(),
  'ai.switchLosing': amount(0),
  'ai.boostIntoHaze': amount(0),
  'ai.attacksPartnerFirst': onOff(),
  /** Combate inverso: lo que era muy eficaz es poco eficaz y al revés. */
  'battle.inverseFlag': flag(),
  /** Cláusula del sueño: no se puede dormir a dos del mismo lado; siempre, o con una flag. */
  'battle.sleepClause': onOff(),
  'battle.sleepClauseFlag': flag(),
  /** Los movimientos que congelan causan una quemadura por frío (gasta PS y baja a la mitad el daño especial). */
  'battle.frostbite': onOff(),
  /** Con dos entrenadores en un lado, cada uno lleva tres Pokémon como mucho. */
  'battle.halfTeams': onOff(),
  /** La IA lucha por el jugador (y no se gana experiencia). */
  'battle.aiPlaysFlag': flag(),
  /** Tras debilitar a un salvaje se le puede lanzar una Poké Ball: captura segura o según lo difícil que sea. */
  'battle.catchAfterWinFlag': flag(),
  'battle.catchAfterWinRandomFlag': flag(),
  /** Combates aéreos: solo luchan los que vuelan. La variable apunta quiénes son; `strict`, los que valían en X e Y. */
  'skyBattle.flag': flag(),
  'skyBattle.variable': variable(),
  'skyBattle.strict': onOff(),
  /** Cuándo puede usar Dinamax el jugador; y el Teraorbe: cuándo tiene carga y si la gasta. */
  'dynamax.flag': flag(),
  'tera.chargedFlag': flag(),
  'tera.freeFlag': flag(),
  'tera.alwaysCharged': onOff(),
  /** La amistad sube hasta un 10 % las estadísticas (menos los PS). */
  'stats.friendshipBoost': onOff(),
  /** Los tipos de cada uno junto a su recuadro mientras se elige el movimiento, y la eficacia de cada movimiento. */
  'battleUi.types': choice('never', ['never', 'always', 'caught', 'seen']),
  'battleUi.effectiveness': choice('seen', ['never', 'always', 'caught', 'seen']),
  /** Los PS del rival en tanto por ciento (en dobles, con START). */
  'battleUi.foeHpPercent': onOff(),
  /** Qué movimiento va a usar el compañero y contra quién, al elegir la acción. */
  'battleUi.partnerTarget': onOff(),
  /** Otros fondos para los campos (Eléctrico, de Hierba, de Niebla y Psíquico). */
  'battleUi.newTerrains': onOff(),
  /** Sin el deslizamiento del principio, y el indicador del clima ya en su sitio. */
  'battleUi.noIntroSlide': onOff(),
  'battleUi.instantWeather': onOff(),
  /** Contra un salvaje, B en el menú lleva el cursor a HUIR. */
  'battleUi.cursorToRun': onOff(),
  /** Un mensaje más al crecer con Dinamax y "Sin efecto adicional" en los movimientos Z que no lo tienen. */
  'battleUi.dynamaxMessage': onOff(),
  'battleUi.uselessZInfo': onOff(),
  /** El menú de información enseña también el objeto y la habilidad de los rivales. */
  'battleUi.foeInfo': onOff(),
  /** Lo que esperan los textos (16, lo del original; menos, más rápido). */
  'battleUi.waitTime': amount(16),
  /** Los Pokémon que saca el compañero quedan vistos en la Pokédex. */
  'battle.partnerMonsSeen': onOff(),
  /** Otros dibujos para las animaciones de los movimientos. */
  'particles.sword': onOff(),
  'particles.leechSeed': onOff(),
  'particles.hornAttack': onOff(),
  'particles.rocks': onOff(),
  'particles.leaf': onOff(),
  'particles.ember': onOff(),
  'particles.meanLook': onOff(),
  'particles.teeth': onOff(),
  'particles.handsFeet': onOff(),
  'particles.spikes': onOff(),
  'particles.flyBubble': onOff(),
  'particles.curseNail': onOff(),
  'particles.batonPassBall': onOff(),
  'particles.morningSunStar': onOff(),
  'particles.impact': onOff(),
  'particles.surf': onOff(),
} as const;

export type FeatureId = keyof typeof FEATURES;
type Widen<S> = S extends { readonly kind: 'switch' } ? boolean : S extends { readonly kind: 'choice'; readonly values: readonly (infer T)[] } ? T
  : S extends { readonly kind: 'number' } ? number : S extends { readonly kind: 'flag' } ? string | null : string | number | null;
export type FeatureValue<K extends FeatureId> = Widen<(typeof FEATURES)[K]>;
/** Lo que cambia un juego; lo que falta vale lo del catálogo. */
export type FeatureConfig = { readonly [K in FeatureId]?: FeatureValue<K> };

/** ¿Trae el juego su propio valor para esta función? */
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

/** ¿Es el nombre de una función del catálogo? */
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
