import { disguisedAs } from '../../../battle/Illusion';
import { checkIllusions, illusionTarget, putOnIllusion } from './Illusions';
import { evsPerStat } from '../../../pokemon/Stats';
import { slidesAtStart, slidesAtTurnEnd, slidesOnFaint, slidesOnReplacement } from './SlideCues';
import { PERMANENT } from '../../../battle/BattleOpening';
import { applyOpening } from './OpeningEffects';
import { coached, coachOnce, coachStart, DEMO_RULES } from './Coach';
import { CHAMPIONS, gen } from '../../../config/BattleRules';
import { feature } from '../../../config/Features';
import { err, ok, domainError, type Result } from '../../../../shared/Result';
import { BattleId, type BattleAction, type BattlerRef, type BattleState, type SideConditions } from '../../../battle/BattleTypes';
import type { Species } from '../../../pokemon/Species';
import { ballModifier, caughtInBall } from '../../../mechanics/PokeBalls';
import { attemptCapture } from '../../../mechanics/Capture';
import { tryEscape } from '../../../mechanics/Escape';
import { cappedExp, type ExpCap } from '../../../mechanics/Caps';
import { addEffortValues, effortGain, experienceGain, expForLevel, levelForExp } from '../../../mechanics/Experience';
import { adjustFriendship, affectionHearts, itemFriendship, soothingItems } from '../../../pokemon/Friendship';
import { monStats } from '../../../pokemon/MonStats';
import { BattleTypeChart } from './BattleTypeChart';
import { applyStatStage } from '../../../mechanics/StatStages';
import type { Item, ItemId } from '../../../items/Item';
import { maxPp, type Move, type MoveId, type MoveSlot } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { MAX_MOVES, type PokemonData, type PokemonUid } from '../../../pokemon/PokemonInstance';
import type { BattleEngine, BattleSetup, BattleTransition } from '../../BattleEngine';
import type { DamageCalculator } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import { STEADY_RANDOM } from './AiMind';
import { BattleAi } from './BattleAi';
import { STRUGGLE, STRUGGLE_SLOT, type BattleCatalog } from './BattleCatalog';
import { BattleDraft, freshBattler, opponentOf, refKey } from './BattleDraft';
import { MoveExecutor } from './MoveExecutor';
import { activeGimmick, activeGimmickOf, maxMoveFor, withDynamaxHp, usableGimmickIn, zEffectOf, zMoveFor } from './Gimmicks';
import { isCommanding, releaseCommander, tryCommander } from './Commander';
import { forcedMoveSlot, isTrappedIn, moveBlockReason } from './BattleRestrictions';
import { palaceCandidates, palaceFallback, palaceGroupFor, palaceTarget } from './PalaceStyle';
import { arenaCategory, arenaMindDelta, arenaSkillDelta } from './ArenaStyle';
import type { Weather } from '../../../battle/Weather';
import type { BattleAnim } from '../../../events/DomainEvent';
import { applyBeginBattleForms, applyWeatherForms, revertAllForms, revertForm } from './FormRules';
import { canBattle } from '../../../pokemon/PokemonInstance';

/** Origen de los estados que causan los objetos (Llamasorbe, Toxiorbe): sin inmunidad de tipo de movimiento. */
const STATUS_SOURCE = STRUGGLE;

const NO_CONDITIONS: SideConditions = {
  reflectTurns: 0, lightScreenTurns: 0, safeguardTurns: 0, mistTurns: 0, tailwindTurns: 0,
  spikesLayers: 0, toxicSpikesLayers: 0, stealthRock: false,
};

/** Prioridad de cada tipo de acción antes de mirar la del movimiento. */
// En la Zona Safari el jugador actúa primero y luego el salvaje (observa o huye).
const ACTION_BRACKET: Readonly<Record<BattleAction['kind'], number>> = { safari_ball: 4, safari_pokeblock: 4, safari_bait: 4, safari_rock: 4, safari_go_near: 4, run: 3, switch: 2, item: 2, fight: 0, safari_watch: 0 };
/** sGoNearCounterToCatchFactor / sGoNearCounterToEscapeFactor y sPkblToEscapeFactor (battle_util.c). */
const GO_NEAR_CATCH = [4, 3, 2, 1];
const GO_NEAR_ESCAPE = [4, 4, 4, 4];
const PKBL_TO_ESCAPE = [[0, 0, 0], [3, 5, 0], [2, 3, 0], [1, 2, 0], [1, 1, 0]];

const PLAYER: BattlerRef = { side: 'player', slot: 0 };

/** ¿El objeto haría algo sobre ese Pokémon? (Si no, no se gasta, como en el original.) */
const itemHasEffect = (effect: Item['effect'], target: PokemonData, moveIndex?: number, catalog?: BattleCatalog, vol: Readonly<Record<string, unknown>> = {}): boolean => {
  if (target.isEgg) return false;
  const cures = (list: readonly string[] | 'all' | undefined): boolean => list !== undefined && target.status.kind !== 'none' && (list === 'all' || list.includes(target.status.kind));
  const confused = Number(vol['confusion'] ?? 0) > 0;
  const infatuated = vol['infatuatedWith'] !== undefined;
  switch (effect.kind) {
    case 'heal_hp':
      return target.currentHp > 0 && (target.currentHp < target.stats.hp || cures(effect.cure) || (effect.cure === 'all' && (confused || infatuated)));
    case 'cure_status':
      return cures(effect.statuses) || (effect.statuses === 'all' && target.currentHp > 0 && (confused || infatuated));
    case 'cure_volatile':
      return target.currentHp > 0 && (effect.what === 'confusion' ? confused : infatuated);
    case 'revive':
      return target.currentHp === 0;
    case 'restore_pp': {
      const max = (i: number): number => maxPp(catalog?.moves.get(target.moves[i]!.moveId) ?? { pp: target.moves[i]!.pp }, target.moves[i]!.ppUps);
      return effect.allMoves ? target.moves.some((m, i) => m.pp < max(i)) : moveIndex !== undefined && !!target.moves[moveIndex] && target.moves[moveIndex]!.pp < max(moveIndex);
    }
    case 'poke_flute':
      return true;
    case 'all_stats':
    case 'stat_boost':
    case 'dire_hit':
    case 'guard_spec':
    case 'battle_escape':
      return target.currentHp > 0;
    default:
      return false;
  }
};

/**
 * ¿Serviría de algo ese objeto ahora? (CannotUseItemsInBattle). Las Poké Balls van aparte.
 * @param use `slot`: quién lo usa; `targetPartyIndex`: en quién (`null`, en él); `moveIndex`: en qué movimiento.
 */
export const battleItemWorks = (state: BattleState, item: Pick<Item, 'effect'>, use: { readonly slot: number; readonly targetPartyIndex: number | null; readonly moveIndex?: number }, catalog?: BattleCatalog): boolean => {
  const { active, party } = state.sides.player;
  const target = use.targetPartyIndex !== null ? party[use.targetPartyIndex] : party.find((p) => p.uid === active[use.slot]?.pokemonUid);
  if (!target || (item.effect.kind === 'battle_escape' && state.kind !== 'wild')) return false;
  // La confusión y el enamoramiento solo los tiene el que está en el campo.
  return itemHasEffect(item.effect, target, use.moveIndex, catalog, active.find((b) => b?.pokemonUid === target.uid)?.vol);
};
const OPPONENT: BattlerRef = { side: 'opponent', slot: 0 };

/**
 * Motor de combate por turnos (individuales). Es una máquina de estados pura:
 * recibe un BattleState y devuelve el siguiente junto con los eventos en orden.
 * Fases: intro → awaiting_actions ⇄ resolving_turn → (awaiting_replacement) → finished.
 */
/** BattleScript_AffectionBasedStatusHeal: el texto de cada estado. */
const AFFECTION_CURE_TEXT: Readonly<Record<string, string>> = {
  poison: 'STRINGID_ATTACKEREXPELLEDTHEPOISON', toxic: 'STRINGID_ATTACKEREXPELLEDTHEPOISON', sleep: 'STRINGID_ATTACKERSHOOKITSELFAWAKE',
  paralysis: 'STRINGID_ATTACKERBROKETHROUGHPARALYSIS', burn: 'STRINGID_ATTACKERHEALEDITSBURN', freeze: 'STRINGID_ATTACKERMELTEDTHEICE', frostbite: 'STRINGID_ATTACKERHEALEDITSFROSTBITE',
};

/** Lo que se dice y se ve cada turno mientras dura un clima (gBattleWeatherInfo). */
const WEATHER_CONTINUES: Partial<Record<Weather, { readonly text: string; readonly anim: BattleAnim }>> = {
  rain: { text: 'STRINGID_RAINCONTINUES', anim: 'rain' },
  heavy_rain: { text: 'STRINGID_RAINCONTINUES', anim: 'rain' },
  sun: { text: 'STRINGID_SUNLIGHTSTRONG', anim: 'sun' },
  harsh_sun: { text: 'STRINGID_SUNLIGHTSTRONG', anim: 'sun' },
  sandstorm: { text: 'STRINGID_SANDSTORMRAGES', anim: 'sandstorm' },
  hail: { text: 'STRINGID_HAILCONTINUES', anim: 'hail' },
  snow: { text: 'STRINGID_SNOWCONTINUES', anim: 'snow' },
  strong_winds: { text: 'STRINGID_MYSTERIOUSAIRCURRENTBLOWSON', anim: 'strong_winds' },
};

/** Turnos de un campo que no se acaba (el que trae el clima del mapa). */
const PERMANENT_TERRAIN = PERMANENT;

/** ¿Lucha la IA por el jugador? (IsAiVsAiBattle) */
const aiPlays = (state: BattleState): boolean => Number(state.field?.['aiPlays'] ?? 0) > 0;

/**
 * El combate por turnos (battle_main.c). No guarda nada entre llamadas: recibe un estado y devuelve el siguiente con los
 * sucesos que han pasado.
 */
export class TurnBasedBattleEngine implements BattleEngine {
  private readonly moves: MoveExecutor;
  private readonly ai: BattleAi;

  private readonly catalog: BattleCatalog;
  private readonly chart: BattleTypeChart;

  constructor(
    base: BattleCatalog,
    damage: DamageCalculator,
    private readonly random: RandomSource,
  ) {
    this.chart = new BattleTypeChart(base.typeChart);
    const catalog = (this.catalog = { ...base, typeChart: this.chart });
    this.moves = new MoveExecutor(catalog, damage, random);
    this.ai = new BattleAi({ catalog, random, moves: new MoveExecutor(catalog, damage, STEADY_RANDOM), speed: (draft, ref) => this.effectiveSpeed(draft, ref) });
  }

  /** Un borrador para trabajar sobre un estado, con la tabla de tipos que le toca (combate inverso). */
  private draftOf(state: BattleState): BattleDraft {
    this.chart.inverted = Number(state.field?.['inverse'] ?? 0) > 0;
    return new BattleDraft(state);
  }

  /** Empieza un combate: saca a los primeros y aplica lo que pasa al entrar. */
  start(setup: BattleSetup): BattleTransition {
    this.chart.inverted = Number(setup.progress?.['inverse'] ?? 0) > 0;
    // En dobles salen los dos primeros que pueden luchar de cada lado (si solo hay uno, lucha solo).
    const leads = (party: readonly PokemonData[], owners?: readonly number[]) =>
      owners
        ? [0, 1].flatMap((owner) => party.filter((p, i) => owners[i] === owner && canBattle(p)).slice(0, 1))
        : party.filter(canBattle).slice(0, setup.format === 'double' ? 2 : 1);
    const playerLeads = leads(setup.playerParty, setup.playerPartner ? setup.playerOwners : undefined);
    const opponentLeads = leads(setup.opponentParty, setup.opponentOwners);
    if (playerLeads.length === 0 || opponentLeads.length === 0) throw new Error('Ambos lados necesitan al menos un Pokémon en condiciones');

    const state: BattleState = {
      id: BattleId(`battle-${this.random.nextUint32().toString(16)}`),
      kind: setup.kind,
      format: setup.format,
      phase: 'intro',
      turn: 1,
      sides: {
        player: {
          id: 'player', party: setup.playerParty, active: playerLeads.map((m) => freshBattler(m.uid)), conditions: NO_CONDITIONS, trainer: null,
          ...(setup.playerPartner && setup.playerOwners ? { trainerB: setup.playerPartner, owners: setup.playerOwners } : {}),
        },
        opponent: {
          id: 'opponent', party: setup.opponentParty, active: opponentLeads.map((m) => freshBattler(m.uid)), conditions: NO_CONDITIONS, trainer: setup.opponentTrainer,
          ...(setup.opponentTrainerB ? { trainerB: setup.opponentTrainerB } : {}),
          ...(setup.opponentOwners ? { owners: setup.opponentOwners } : {}),
        },
      },
      weather: setup.initialWeather,
      escapeAttempts: 0,
      canEscape: setup.canEscape ?? true,
      participants: {},
      outcome: null,
      ...(setup.capture ? { capture: setup.capture } : {}),
      ...(setup.playerTrainerId !== undefined ? { playerTrainerId: setup.playerTrainerId } : {}),
      ...(setup.palace || setup.arena ? { rules: { ...(setup.palace ? { palace: setup.palace } : {}), ...(setup.arena ? { arena: true } : {}) } } : {}),
    };
    const draft = new BattleDraft(state);
    if (setup.shiftStyle) draft.setField('shiftStyle', 1);
    if (setup.roamer) draft.setField('roamer', 1);
    if (setup.wild?.noRunning) draft.setField('noRunning', 1);
    if (setup.wild?.noCatching) draft.setField('noCatching', 1);
    if (setup.wild?.contest) {
      draft.setField('contestBall', setup.wild.contest.ball);
      draft.setField('contestBalls', setup.wild.contest.balls);
    }
    if (setup.wild?.smart) draft.setField('smartWild', 1);
    if (setup.kind === 'wild' && opponentLeads.length > 1) {
      const enemies = setup.wild?.naturalEnemies ?? {};
      opponentLeads.forEach((m, slot) => {
        if (enemies[String(m.speciesId)] === String(opponentLeads[1 - slot]?.speciesId)) draft.setField(`naturalEnemy:${slot}`, 1);
      });
    }
    if (setup.facility) draft.setField('facility', 1);
    for (const [key, value] of Object.entries(setup.progress ?? {})) draft.setField(key, value);
    if (setup.playerName) draft.setField('playerName', setup.playerName);
    for (const kind of setup.gimmicks ?? []) draft.setField(`gimmickItem:${kind}`, 1);
    if (setup.environment) draft.setField('environment', setup.environment);
    if (setup.safari) {
      // Zona Safari: safariCatchFactor = ratio de captura × 100 / 1275 y safariEscapeFactor = 3.
      const wild = this.catalog.species.get(opponentLeads[0]!.speciesId);
      draft.setField('safari', 1);
      draft.setField('safariBalls', setup.safari.balls);
      draft.setField('safariBall', setup.safari.ball);
      draft.setField('safariPlayer', setup.safari.playerName);
      draft.setField('safariCatch', Math.floor(((wild?.catchRate ?? 0) * 100) / 1275));
      draft.setField('safariEscape', 3);
      draft.setField('safariMultiplier', setup.safari.catchMultiplier ?? 100);
      draft.setField('safariGoNear', 0);
      draft.setField('safariPkbl', 0);
      draft.setField('safariPkblThrows', 0);
      if (setup.safari.baitAndRocks) draft.setField('safariBaits', 1);
    }
    if (setup.ghost) draft.setField('ghost', setup.ghost === 'unknown' ? 1 : 2);
    if (setup.ghost) draft.setField('ghostName', opponentLeads[0]?.nickname ?? '');
    if (setup.coach) draft.setField('coach', JSON.stringify(setup.coach));
    if (setup.demo) draft.setField('demo', DEMO_RULES[setup.demo]);
    // FORM_CHANGE_BEGIN_BATTLE / _BEGIN_WILD_ENCOUNTER, antes de que salgan (el combate empieza ya con esas formas).
    applyBeginBattleForms(draft, this.catalog, setup.kind === 'wild');
    for (const ref of draft.activeRefs()) putOnIllusion(draft, ref);
    draft.emit({ type: 'battle.started', battleId: state.id, state: draft.toState() });
    draft.message(setup.ghost ? (setup.ghost === 'unknown' ? 'battle_message.sText_GhostAppearedCantId' : 'battle_message.sText_TheGhostAppeared') : setup.kind === 'wild' ? (opponentLeads.length > 1 ? 'two_wild_appeared' : 'wild_appeared') : setup.opponentTrainerB ? 'two_trainers_challenge' : 'trainer_challenge', {
      pokemon: this.moves.nameOf(draft, OPPONENT),
      ...(opponentLeads.length > 1 ? { pokemon2: this.moves.nameOf(draft, { side: 'opponent', slot: 1 }) } : {}),
      trainer: setup.opponentTrainer?.name ?? '',
      trainerClass: setup.opponentTrainer?.trainerClass ?? '',
      ...(setup.opponentTrainerB ? { trainer2: setup.opponentTrainerB.name, trainerClass2: setup.opponentTrainerB.trainerClass } : {}),
    });
    opponentLeads.forEach((mon, slot) => draft.emit({ type: 'battle.pokemon_sent_out', battleId: state.id, at: { side: 'opponent', slot }, pokemon: draft.pokemonByUid('opponent', mon.uid) ?? mon }));
    // BattleScript_SilphScopeUnveiled: con la Scope Silph se ve quién era el fantasma.
    if (setup.ghost === 'unveiled') {
      draft.message('STRINGID_SILPHSCOPEUNVEILED', {});
      draft.updatePokemon('opponent', opponentLeads[0]!.uid, { nickname: null });
      draft.emit({ type: 'battle.ghost_unveiled', battleId: state.id, at: OPPONENT, pokemon: draft.pokemon(OPPONENT)! });
      draft.message('STRINGID_GHOSTWASMAROWAK', {});
    }
    // En la Zona Safari el jugador no saca a ningún Pokémon.
    if (!setup.safari) playerLeads.forEach((mon, slot) => draft.emit({ type: 'battle.pokemon_sent_out', battleId: state.id, at: { side: 'player', slot }, pokemon: draft.pokemonByUid('player', mon.uid) ?? mon }));
    coachStart(draft);
    draft.recordParticipation();
    if (setup.initialWeather.weather !== 'none') {
      // B_OVERWORLD_WEATHER_OVERRIDE: desde la 9.ª, el clima del mapa no se quita en todo el combate.
      if (gen(this.catalog, 'overworldWeatherOverride') >= 9) draft.setField('overworldWeather', 1);
      draft.emit({ type: 'battle.weather_changed', battleId: state.id, weather: setup.initialWeather.weather });
    }
    // Lo que trae puesto el sitio: Espacio Raro desde el principio.
    if (setup.trickRoom) draft.setField('trickRoom', setup.trickRoom);
    applyWeatherForms(draft, this.catalog);
    // FIELD_EFFECT_OVERWORLD_TERRAIN: la tormenta del mapa trae Campo Eléctrico y la niebla, Campo de Niebla, sin fin.
    if (setup.initialTerrain) {
      draft.setField('terrain', setup.initialTerrain);
      draft.setField('terrainTurns', PERMANENT_TERRAIN);
      draft.message({ electric: 'STRINGID_ELECTRICCURRENTISRUNNING', misty: 'STRINGID_MISTSWIRLSAROUND', psychic: 'STRINGID_SEEMSWEIRD', grassy: 'STRINGID_ISCOVEREDWITHGRASS' }[setup.initialTerrain], {});
      draft.emit({ type: 'battle.terrain_changed', battleId: state.id, terrain: setup.initialTerrain });
      this.moves.abilities.onFieldChange(draft);
    }
    // Lo que pide un guion o el propio entrenador: campos, zonas, viento, trampas, tiempo y niveles de los dominantes.
    if (setup.opening) applyOpening(draft, this.moves, this.catalog, setup.opening);
    // Las trampas que ya había hieren también a los que empiezan.
    if (setup.opening?.statuses) for (const ref of draft.activeRefs()) this.moves.entryHazards(draft, ref);
    for (const ref of draft.activeRefs()) this.moves.forms.onSwitchIn(draft, ref);
    // Al salir: habilidades (por orden de Velocidad), Globo Helio y las bayas de quien ya viene con pocos PS o un estado.
    this.switchInEffects(draft, draft.activeRefs());
    // Arena Batalla: el árbitro abre el primer enfrentamiento (BattleScript_ArenaTurnBeginning).
    if (setup.arena) this.arenaMatchup(draft);
    // FIRST_TURN_FAINTED_BATTLERS: puede caer alguno con las trampas, antes de elegir nada.
    if (setup.opening?.statuses && draft.activeRefs().some((ref) => draft.pokemon(ref)?.currentHp === 0)) {
      this.checkFaints(draft);
      if (!draft.over) {
        // Todavía es el primer turno: `advance` lo cuenta.
        draft.turn--;
        this.advance(draft);
      }
      return { state: draft.toState(), events: draft.events };
    }
    this.awaitActions(draft);
    return { state: draft.toState(), events: draft.events };
  }

  /** A quiénes llevaría la IA de su equipo, por su lugar en él (`bringPick.*`). */
  pickTeam(setup: BattleSetup, ref: BattlerRef, count: number): readonly number[] {
    const { state } = this.start(setup);
    // Se juzga con el clima y el campo del lugar, no con lo que hagan los primeros al salir.
    const draft = this.draftOf({ ...state, weather: setup.initialWeather, field: { ...state.field, terrain: setup.initialTerrain ?? '' } });
    const scores = this.ai.teamScores(draft, ref).map((score, index) => ({ score, index, tie: this.random.nextInt(1000) }));
    return scores.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.tie - b.tie).slice(0, count).map((s) => s.index);
  }

  /** ABILITYEFFECT_ON_SWITCHIN y los objetos al salir, en orden de Velocidad (el más rápido primero). */
  private switchInEffects(draft: BattleDraft, refs: readonly BattlerRef[]): void {
    const ordered = [...refs].sort((a, b) => this.effectiveSpeed(draft, b) - this.effectiveSpeed(draft, a));
    for (const ref of ordered) {
      const mon = draft.pokemon(ref);
      if (!mon || mon.currentHp === 0) continue;
      if (this.moves.items.info(mon)?.effect === 'air_balloon') draft.message('STRINGID_AIRBALLOONFLOAT', this.moves.scr(draft, ref));
      // TryPrimalReversion: justo antes de su habilidad.
      this.moves.gimmicks.primalReversion(draft, ref);
      this.moves.abilities.onEntry(draft, ref);
      // Gas Reactivo al salir él, o ya en el campo: a los demás se les caen por orden de Velocidad.
      this.revealIllusions(draft);
    }
    // ABILITYEFFECT_DEPENDS_ON_ALLY: el que sale puede ser quien da las órdenes o quien las recibe.
    tryCommander(draft, this.moves);
    for (const ref of ordered) this.moves.checkBerries(draft, ref);
    this.moves.abilities.terrainSeeds(draft);
  }

  /** Se les cae la Ilusión a los que ya no tienen esa habilidad, del más rápido al más lento. */
  private revealIllusions(draft: BattleDraft): void {
    // Casi nunca hay ninguna: así no se calculan las Velocidades para nada.
    const wearing = draft.activeRefs().filter((ref) => draft.illusion(ref));
    if (wearing.length === 0) return;
    checkIllusions(draft, this.moves, wearing.sort((a, b) => this.effectiveSpeed(draft, b) - this.effectiveSpeed(draft, a)));
  }

  /** Todo lo que ese combatiente puede hacer este turno. */
  legalActions(state: BattleState, actor: BattlerRef): readonly BattleAction[] {
    const draft = this.draftOf(state);
    const mon = draft.pokemon(actor);
    if (!mon || mon.currentHp === 0) return [];
    // Objetivo por defecto: el rival de enfrente (o el otro, si ese ya no está).
    const foes = draft.activeRefs(opponentOf(actor.side)).filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
    const target = foes.find((f) => f.slot === actor.slot) ?? foes[0] ?? { side: opponentOf(actor.side), slot: 0 };
    // Golpe, Rodar, el segundo turno de Vuelo, Otra Vez o la recarga: no hay elección.
    const forced = forcedMoveSlot(state, actor);
    if (forced !== null) return [{ kind: 'fight', actor, moveSlot: forced, target }];
    const actions: BattleAction[] = [];
    // Objetos de elección, Anulación, Mofa, Tormento y sin PP: esos no.
    const last = draft.num(actor, 'choiceFree') > 0 ? null : draft.battler(actor)?.lastMoveId ?? null;
    // Objetos de elección y Monotema (Gorila Tozudo).
    const locked = this.moves.items.choiceLocked(mon, last) ?? (this.moves.abilityOf(draft, actor) === 'gorilla_tactics' && last && mon.moves.some((m) => m.moveId === last) ? last : null);
    mon.moves.forEach((_m, i) => {
      if (moveBlockReason(state, actor, i, this.catalog, locked) === null) actions.push({ kind: 'fight', actor, moveSlot: i, target });
    });
    if (actions.length === 0) actions.push({ kind: 'fight', actor, moveSlot: STRUGGLE_SLOT, target });
    // Atrapado (Atadura, Mal de Ojo, Arraigo…): ni cambiar ni huir.
    if (isTrappedIn(state, actor, this.catalog) || this.moves.abilities.trapsFoe(draft, actor)) return actions;
    // Arena Batalla: no se cambia (PARTY_ACTION_CANT_SWITCH); solo entra otro cuando cae el de ahora.
    if (state.rules?.arena) return actions;
    draft.parties[actor.side].forEach((p, i) => {
      // No se puede cambiar por uno que ya está en el campo.
      const onField = draft.active[actor.side].some((b) => b?.pokemonUid === p.uid);
      // Con dos entrenadores en un lado, cada uno solo cambia por los suyos.
      const owners = state.sides[actor.side].owners;
      if (canBattle(p) && !onField && (!owners || owners[i] === actor.slot)) actions.push({ kind: 'switch', actor, partyIndex: i });
    });
    if (state.kind === 'wild' && state.canEscape && actor.side === 'player') actions.push({ kind: 'run', actor });
    // Contra un entrenador, HUIR es rendirse (BattleScript_AskIfWantsToForfeitMatch y B_RUN_TRAINER_BATTLE).
    if (state.kind === 'trainer' && actor.side === 'player') actions.push({ kind: 'run', actor });
    return actions;
  }

  /** Lo que ya ha decidido el compañero para ese estado (B_SHOW_PARTNER_TARGET lo enseña antes de elegir). */
  private readonly partnerChoices = new WeakMap<BattleState, BattleAction>();

  /** Lo que va a hacer el compañero que lleva la IA, decidido antes de que elija el jugador; `null` si no ataca. */
  partnerPlan(state: BattleState): { readonly moveId: MoveId; readonly target: BattlerRef } | null {
    const side = state.sides.player;
    const ref: BattlerRef = { side: 'player', slot: 1 };
    const draft = this.draftOf(state);
    const mon = draft.pokemon(ref);
    if (state.phase !== 'awaiting_actions' || !side.trainerB || !side.owners || !mon || mon.currentHp === 0) return null;
    let action = this.partnerChoices.get(state);
    if (!action) this.partnerChoices.set(state, (action = this.withGimmick(draft, this.ai.chooseAction(draft, ref, this.legalActions(state, ref)))));
    const moveId = action.kind === 'fight' ? mon.moves[action.moveSlot]?.moveId : undefined;
    return moveId && action.kind === 'fight' ? { moveId, target: action.target } : null;
  }

  /** Juega un turno con las acciones del jugador; las del rival las elige la IA. Falla si alguna no es legal. */
  submitActions(state: BattleState, actions: readonly BattleAction[]): Result<BattleTransition> {
    if (state.phase !== 'awaiting_actions') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    // Una acción por cada Pokémon del jugador en el campo (dos en dobles).
    const draftView = this.draftOf(state);
    // Con compañero (BATTLE_TYPE_INGAME_PARTNER), el hueco 1 lo elige la IA.
    const partnered = !!state.sides.player.trainerB && !!state.sides.player.owners;
    // Con `battle.aiPlaysFlag`, también al jugador lo lleva la IA.
    const byAi = (r: BattlerRef): boolean => aiPlays(state) || (partnered && r.slot === 1);
    const playerRefs = draftView.activeRefs('player').filter((r) => (draftView.pokemon(r)?.currentHp ?? 0) > 0 && !byAi(r) && !isCommanding(state, r));
    const playerActions: BattleAction[] = [];
    for (const ref of playerRefs) {
      const action = actions.find((a) => a.actor.side === 'player' && a.actor.slot === ref.slot);
      if (!action) return err(domainError('battle.missing_action', 'Falta la acción del jugador'));
      const validation = this.validate(state, action);
      if (!validation.ok) return validation;
      playerActions.push(action);
    }
    // La mecánica elegida tiene que poder usarse, y la misma no la pueden usar los dos a la vez.
    const gimmicks = playerActions.flatMap((a) => (a.kind === 'fight' && a.gimmick ? [a] : []));
    if (gimmicks.some((a) => usableGimmickIn(draftView, a.actor, this.catalog) !== a.gimmick) || new Set(gimmicks.map((a) => a.gimmick)).size !== gimmicks.length) {
      return err(domainError('battle.illegal_action', 'Esa mecánica no se puede usar ahora'));
    }
    // Los dos no pueden cambiar por el mismo Pokémon.
    const switches = playerActions.filter((a): a is Extract<BattleAction, { kind: 'switch' }> => a.kind === 'switch').map((a) => a.partyIndex);
    if (new Set(switches).size !== switches.length) return err(domainError('battle.illegal_action', 'Ese Pokémon ya va a salir'));

    const draft = this.draftOf({ ...state, phase: 'resolving_turn' });
    this.moves.items.look(draft);
    // AI_Safari: el salvaje huye con probabilidad safariEscapeFactor × 5 % y si no, observa.
    const safari = draft.fieldNum('safari') > 0;
    // AI_Roaming: el errante huye salvo que lo tengan atrapado.
    const roamer = draft.fieldNum('roamer') > 0;
    const opponentActions = draft.activeRefs('opponent')
      .filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0 && !isCommanding(state, r))
      // En los combates que solo se miran, el rival también sigue su guion.
      .map((ref): BattleAction => actions.find((a) => a.actor.side === 'opponent' && a.actor.slot === ref.slot) ?? (safari
        ? this.random.nextInt(100) < draft.fieldNum('safariEscape') * 5 ? { kind: 'run', actor: ref } : { kind: 'safari_watch', actor: ref }
        : roamer && !isTrappedIn(state, ref, this.catalog) && !this.moves.abilities.trapsFoe(draft, ref)
          ? { kind: 'run', actor: ref }
          : this.withGimmick(draft, this.ai.chooseAction(draft, ref, this.legalActions(state, ref)))));
    const partnerActions = draft.activeRefs('player').filter((r) => byAi(r) && (draft.pokemon(r)?.currentHp ?? 0) > 0 && !isCommanding(state, r))
      .map((ref) => this.partnerChoices.get(state) ?? this.withGimmick(draft, this.ai.chooseAction(draft, ref, this.legalActions(state, ref).filter((a) => a.kind !== 'run'))));
    // Palacio Batalla: cada uno usa lo que le pide su naturaleza (ChooseMoveAndTargetInBattlePalace).
    const palace = state.rules?.palace;
    const styled = (list: readonly BattleAction[]): BattleAction[] => (palace ? list.map((a) => (a.kind === 'fight' ? this.palaceSelect(draft, state, a, palace) : a)) : [...list]);
    const ordered = this.order(draft, [...styled(playerActions), ...styled(partnerActions), ...styled(opponentActions)]);
    // Lo que va a hacer cada uno (Golpe Bajo, Persecución).
    for (const action of ordered.map((a) => this.encoreTarget(draft, a))) {
      if (action.kind !== 'fight') continue;
      const moveId = draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId;
      draft.planned.set(refKey(action.actor), { kind: 'fight', ...(moveId ? { moveId } : {}) });
    }
    return this.runActions(draft, ordered.map((a) => this.encoreTarget(draft, a)));
  }

  /** B_ENCORE_TARGET: hasta la 4.ª, a quien obligan con Otra Vez no elige a quién ataca. */
  private encoreTarget(draft: BattleDraft, action: BattleAction): BattleAction {
    if (action.kind !== 'fight' || !draft.isDouble || gen(this.catalog, 'encoreTarget') >= 5 || draft.num(action.actor, 'encore') === 0) return action;
    const foes = draft.activeRefs(opponentOf(action.actor.side)).filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
    const key = `encoreTarget:${refKey(action.actor)}`;
    if (draft.fieldNum(`${key}:turn`) !== draft.turn) {
      draft.setField(`${key}:turn`, draft.turn);
      draft.setField(key, this.random.nextInt(Math.max(1, foes.length)));
    }
    const target = foes[draft.fieldNum(key)];
    return target ? { ...action, target } : action;
  }

  /** La IA de los entrenadores activa siempre la mecánica que puede (BattleAI_ChooseMoveIndex con USE_GIMMICK). */
  private withGimmick(draft: BattleDraft, action: BattleAction): BattleAction {
    if (draft.kind !== 'trainer' || action.kind !== 'fight') return action;
    const kind = usableGimmickIn(draft, action.actor, this.catalog);
    if (!kind) return action;
    if (kind === 'z_move' && !this.shouldUseZMove(draft, action)) return action;
    if (kind === 'tera' && !this.ai.wantsTera(draft, action.actor, action)) return action;
    return { ...action, gimmick: kind };
  }

  /** ShouldUseZMove (battle_ai_util.c), simplificado: con daño, si el normal no debilita ya; con estado, si su efecto Z sirve. */
  private shouldUseZMove(draft: BattleDraft, action: Extract<BattleAction, { kind: 'fight' }>): boolean {
    const mon = draft.pokemon(action.actor);
    const move = this.catalog.moves.get(mon?.moves[action.moveSlot]?.moveId ?? '');
    const z = mon && move ? zMoveFor(mon, move, this.catalog) : null;
    if (!mon || !move || !z) return false;
    const stages = draft.battler(action.actor)!.stages;
    if (move.category === 'status') {
      const effect = zEffectOf(move, this.moves.typesOf(mon, draft, action.actor).includes('ghost'));
      if (effect === 'reset_stats') return Object.values(stages).filter((v) => v < 0).length > 1;
      if (effect === 'recover_hp') return mon.currentHp <= mon.stats.hp / 2;
      return effect === 'boost_crits' || effect === 'all_stats_up_1' || /_up_/.test(effect);
    }
    const target = draft.pokemon(action.target);
    // No se gasta en romper un Disfraz o una Cara de Hielo.
    if (!target || this.moves.forms.negatesDamage(draft, action.target, move)) return false;
    if (z.category === 'status') return true;
    return !this.ai.wouldFaint(draft, action.actor, action.target, move);
  }

  /**
   * Antes del primer movimiento del turno, tras los cambios y los objetos (TryDoGimmicksBeforeMoves y
   * TryDoMoveEffectsBeforeMoves): por Velocidad, las mecánicas elegidas (Megaevolución…); después se vuelve a mirar el
   * orden (B_MEGA_EVO_TURN_ORDER, Gen 7+) y los que se preparan avisan (Puño Certero, Pico Cañón, Trampa Coraza).
   */
  private beforeMoves(draft: BattleDraft, queue: BattleAction[]): BattleAction[] {
    const trickRoom = draft.fieldNum('trickRoom') > 0 ? -1 : 1;
    const speed = (a: BattleAction): number => this.effectiveSpeed(draft, a.actor) * trickRoom;
    const alive = (a: BattleAction): boolean => (draft.pokemon(a.actor)?.currentHp ?? 0) > 0;
    let changed = false;
    for (const action of [...queue].sort((a, b) => speed(b) - speed(a))) {
      if (action.kind !== 'fight' || !action.gimmick || !alive(action)) continue;
      this.activateGimmick(draft, action);
      changed = true;
    }
    let next = queue.map((a) => {
      if (a.kind !== 'fight' || !a.gimmick) return a;
      const { gimmick: _done, ...rest } = a;
      return rest;
    });
    if (changed && gen(this.catalog, 'megaEvoTurnOrder') >= 7) next = this.reorderFights(draft, next);
    for (const action of [...next].sort((a, b) => speed(b) - speed(a))) {
      if (action.kind !== 'fight' || !alive(action)) continue;
      const moveId = draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId;
      const move = moveId ? this.catalog.moves.get(moveId) : undefined;
      if (move && !draft.hasVolatile(action.actor, 'recharging')) this.moves.chargeUp(draft, action.actor, move);
    }
    return next;
  }

  /** TryActivateGimmick (con Forcejeo, noValidMoves, no). */
  private activateGimmick(draft: BattleDraft, action: BattleAction): void {
    if (action.kind === 'fight' && action.gimmick && action.moveSlot !== STRUGGLE_SLOT) this.moves.gimmicks.activate(draft, action.actor, action.gimmick);
  }

  /** TryChangeTurnOrder: los que faltan por usar un movimiento, otra vez por prioridad y Velocidad (sin nuevas tiradas). */
  private reorderFights(draft: BattleDraft, queue: BattleAction[]): BattleAction[] {
    const trickRoom = draft.fieldNum('trickRoom') > 0 ? -1 : 1;
    const key = (action: BattleAction) => {
      const mon = draft.pokemon(action.actor);
      // B_ENCORE_PRIORITY: en Champions cuenta la prioridad del que le obligan a repetir, no la del que había elegido.
      const encored = gen(this.catalog, 'encorePriority') >= CHAMPIONS && draft.num(action.actor, 'encore') > 0 ? mon?.moves.find((m) => m.moveId === draft.vol(action.actor, 'encoreMove')) : undefined;
      const slot = action.kind === 'fight' ? encored ?? mon?.moves[action.moveSlot] : undefined;
      const base = slot ? this.catalog.moves.get(slot.moveId) : undefined;
      const move = base && mon && base.category !== 'status' && activeGimmick(draft, action.actor) === 'z_move' ? zMoveFor(mon, base, this.catalog) ?? base : base && mon && activeGimmick(draft, action.actor) === 'dynamax' ? maxMoveFor(mon, base, this.catalog) : base;
      const ability = this.moves.abilityOf(draft, action.actor);
      const last = !!mon && (this.moves.items.movesLast(mon) || ability === 'stall' || (ability === 'mycelium_might' && move?.category === 'status'));
      return {
        priority: move ? this.moves.abilities.priorityOf(draft, action.actor, move) : 0,
        quick: draft.quickClaw.has(refKey(action.actor)) ? 1 : last ? -1 : 0,
        speed: this.effectiveSpeed(draft, action.actor),
      };
    };
    const fights = queue.filter((a) => a.kind === 'fight').map((action) => ({ action, ...key(action) }));
    fights.sort((a, b) => b.priority - a.priority || b.quick - a.quick || trickRoom * (b.speed - a.speed));
    let i = 0;
    return queue.map((a) => (a.kind === 'fight' ? fights[i++]!.action : a));
  }

  /**
   * Resuelve las acciones en orden; si alguien del jugador tiene que retirarse a mitad de turno (Ida y Vuelta,
   * Relevo…), se para en la fase awaiting_switch con las que faltan.
   */
  /**
   * UpdateStallMons: si el movimiento de un rival no le hace nada al que el jugador acaba de sacar, lo apunta
   * (AI_FLAG_PP_STALL_PREVENTION). Devuelve lo que hay que comprobar después del golpe.
   */
  private stallTarget(draft: BattleDraft, action: BattleAction): (() => void) | null {
    if (action.kind !== 'fight' || action.actor.side !== 'opponent' || action.target.side !== 'player') return null;
    const mon = draft.pokemon(action.target);
    const move = this.catalog.moves.get(draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId ?? '');
    if (!mon || !move || move.category === 'status' || (draft.isDouble && move.target !== 'selected')) return null;
    if (draft.fieldNum(`switchedInTurn:player:${action.target.slot}`) !== draft.turn) return null;
    if (this.moves.estimate(draft, action.actor, action.target, move).effectiveness > 0) return null;
    return () => draft.setField(`stallMons:${mon.uid}`, draft.fieldNum(`stallMons:${mon.uid}`) + 1);
  }

  /** Ordena las acciones y las ejecuta hasta acabar el turno. */
  private runActions(draft: BattleDraft, actions: readonly BattleAction[]): Result<BattleTransition> {
    let queue = [...actions];
    let fixedOrder = false;
    while (queue.length > 0) {
      if (draft.over) break;
      const waiting = this.fillGaps(draft, queue);
      if (waiting) return waiting;
      queue = queue.filter((a) => (draft.pokemon(a.actor)?.currentHp ?? 0) > 0);
      if (queue.length === 0) break;
      if (queue[0]!.kind === 'fight' && draft.fieldNum('beforeMovesTurn') !== draft.turn) {
        draft.setField('beforeMovesTurn', draft.turn);
        queue = this.beforeMoves(draft, queue);
      }
      const action = queue.shift()!;
      const actor = draft.pokemon(action.actor);
      if (!actor || actor.currentHp === 0) continue;
      if (action.kind === 'fight' && draft.acted.has(refKey(action.actor))) continue;
      // Persecución: golpea al que se retira antes de que se vaya (con el doble de potencia).
      if (action.kind === 'switch') this.pursuit(draft, action.actor, queue);
      if ((draft.pokemon(action.actor)?.currentHp ?? 0) === 0) {
        this.checkFaints(draft);
        continue;
      }
      this.moves.items.look(draft);
      const missed = this.stallTarget(draft, action);
      draft.upcoming = queue.filter((a) => a.kind === 'fight').map((a) => a.actor);
      this.perform(draft, action);
      queue = this.afterAllySwitch(draft, queue);
      missed?.();
      if (action.kind === 'switch') draft.setField(`switchedInTurn:${action.actor.side}:${action.actor.slot}`, draft.turn);
      this.afterForcedEffects(draft);
      this.moves.abilities.onFieldChange(draft);
      // Cede Paso / Último Lugar: el objetivo pasa a actuar ahora o al final.
      const reorder = draft.reorder;
      draft.reorder = null;
      // Velocidad dinámica (8.ª en adelante): lo que ha pasado cambia el orden de los que faltan, salvo con Cede Paso o Último Lugar.
      if (reorder) fixedOrder = true;
      else if (!fixedOrder && !draft.over && draft.fieldNum('safari') === 0 && queue.filter((a) => a.kind === 'fight').length > 1 && gen(this.catalog, 'recalcTurnAfterActions') >= 8) queue = this.reorderFights(draft, queue);
      if (reorder) {
        const i = queue.findIndex((a) => a.actor.side === reorder.ref.side && a.actor.slot === reorder.ref.slot);
        if (i >= 0) {
          const [moved] = queue.splice(i, 1);
          if (reorder.to === 'next') queue.unshift(moved!);
          else {
            // Último Lugar: desde la 8.ª, los relegados van entre ellos por velocidad.
            draft.setVol(reorder.ref, 'quashed', 1);
            const speed = this.effectiveSpeed(draft, reorder.ref);
            const at = gen(this.catalog, 'quashTurnOrder') < 8 ? -1 : queue.findIndex((a) => draft.num(a.actor, 'quashed') > 0 && this.effectiveSpeed(draft, a.actor) < speed);
            if (at >= 0) queue.splice(at, 0, moved!);
            else queue.push(moved!);
          }
        }
      }
      const outs = [...(draft.switchOut ? [draft.switchOut] : []), ...draft.moreSwitchOuts];
      draft.switchOut = null;
      draft.moreSwitchOuts = [];
      const paused = this.leave(draft, outs, queue);
      if (paused) return paused;
      this.checkFaints(draft);
    }
    if (!draft.over) {
      const waiting = this.fillGaps(draft, []);
      if (waiting) return waiting;
      this.endOfTurn(draft);
      this.checkFaints(draft);
      if (!draft.over) slidesAtTurnEnd(draft);
    }
    if (!draft.over && draft.rules?.palace) this.palaceFlavor(draft, draft.rules.palace);
    if (!draft.over && draft.rules?.arena) {
      // HandleEndTurnArenaTurnEnd: en el tercer turno del enfrentamiento, con los dos en pie, el juicio.
      const turn = draft.fieldNum('arenaTurn') + 1;
      draft.setField('arenaTurn', turn);
      const p = draft.activeRefs('player')[0];
      const o = draft.activeRefs('opponent')[0];
      if (turn >= 2 && p && o && (draft.pokemon(p)?.currentHp ?? 0) > 0 && (draft.pokemon(o)?.currentHp ?? 0) > 0) {
        this.arenaJudgment(draft, p, o);
        this.checkFaints(draft);
      }
    }
    if (!draft.over) this.advance(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Los que se retiran al acabar un movimiento, uno a uno. Si le toca elegir al jugador, el turno espera (fase awaiting_switch). */
  private leave(draft: BattleDraft, outs: readonly NonNullable<BattleDraft['switchOut']>[], queue: readonly BattleAction[]): Result<BattleTransition> | null {
    for (const [i, out] of outs.entries()) {
      if ((draft.pokemon(out.ref)?.currentHp ?? 0) === 0 || draft.over) continue;
      // El compañero (hueco 1 con BATTLE_TYPE_INGAME_PARTNER) elige solo, como el rival.
      const partnerSlot = out.ref.side === 'player' && ((out.ref.slot === 1 && !!draft.side('player').trainerB) || draft.fieldNum('aiPlays') > 0);
      if (out.ref.side === 'player' && !partnerSlot) {
        this.checkFaints(draft);
        if (draft.over) return null;
        return this.pause(draft, { actor: out.ref, batonPass: out.batonPass, shedTail: out.shedTail, remaining: queue, next: outs.slice(i + 1) });
      }
      this.switchMidTurn(draft, out.ref, this.ai.chooseReplacement(draft, out.ref), out.batonPass, out.shedTail);
    }
    return null;
  }

  /** El jugador tiene que elegir a quién saca; el resto del turno queda guardado. */
  private pause(draft: BattleDraft, pending: NonNullable<BattleState['pending']>): Result<BattleTransition> {
    draft.phase = 'awaiting_switch';
    draft.pending = pending;
    draft.emit({ type: 'battle.awaiting_replacement', battleId: draft.id, side: 'player' });
    return ok({ state: draft.toState(), events: draft.events });
  }

  /**
   * B_FAINT_SWITCH_IN: hasta la 3.ª, en cuanto cae uno sale el siguiente, sin esperar al final del turno. Devuelve la transición si
   * le toca elegir al jugador.
   */
  private fillGaps(draft: BattleDraft, queue: readonly BattleAction[]): Result<BattleTransition> | null {
    if (gen(this.catalog, 'faintSwitchIn') >= 4 || draft.over || draft.rules?.arena) return null;
    // Con ESTILO CAMBIO, antes de que el rival saque a otro se pregunta: eso va al acabar el turno (advance).
    const asks = !draft.isDouble && draft.kind === 'trainer' && draft.fieldNum('shiftStyle') > 0 && draft.fieldNum('aiPlays') === 0;
    this.refill(draft, !asks);
    const slot = this.emptyPlayerSlot(draft);
    if (slot === null || draft.fieldNum('aiPlays') > 0) return null;
    return this.pause(draft, { actor: { side: 'player', slot }, batonPass: false, shedTail: false, remaining: queue.filter((a) => (draft.pokemon(a.actor)?.currentHp ?? 0) > 0) });
  }

  /** BattleArena_InitPoints y el aviso del árbitro al empezar cada enfrentamiento ("¡a luchar!"). */
  private arenaMatchup(draft: BattleDraft): void {
    const p = draft.activeRefs('player')[0];
    const o = draft.activeRefs('opponent')[0];
    if (!p || !o) return;
    draft.setField('arenaTurn', -1);
    for (const [side, ref] of [['player', p], ['opponent', o]] as const) {
      draft.setField(`arenaMind:${side}`, 0);
      draft.setField(`arenaSkill:${side}`, 0);
      draft.setField(`arenaStartHp:${side}`, Math.max(1, draft.pokemon(ref)?.currentHp ?? 1));
    }
    draft.message('STRINGID_REF_COMMENCE_BATTLE', { playerMon: this.moves.nameOf(draft, p), opponentMon: this.moves.nameOf(draft, o) });
  }

  /** Mente y técnica del que acaba de usar un movimiento (lo que pasó desde `from` en los eventos). */
  private arenaScore(draft: BattleDraft, ref: BattlerRef, from: number): void {
    const events = draft.events.slice(from);
    const used = events.find((e) => e.type === 'battle.move_used' && e.user.side === ref.side && e.user.slot === ref.slot);
    const moveId = used && used.type === 'battle.move_used' ? used.moveId : null;
    const move = moveId ? this.catalog.moves.get(moveId) : undefined;
    if (move) draft.setField(`arenaMind:${ref.side}`, draft.fieldNum(`arenaMind:${ref.side}`) + arenaMindDelta(move));
    draft.setField(`arenaSkill:${ref.side}`, draft.fieldNum(`arenaSkill:${ref.side}`) + arenaSkillDelta(events, !!move));
  }

  /**
   * BattleScript_ArenaDoJudgment: mente, técnica y cuerpo (2 puntos por ganar cada una, 1 por empatar); el que pierde
   * cae (los dos, si empatan).
   */
  private arenaJudgment(draft: BattleDraft, p: BattlerRef, o: BattlerRef): void {
    const pm = draft.pokemon(p)!;
    const om = draft.pokemon(o)!;
    const body = (side: 'player' | 'opponent', hp: number) => Math.floor((hp * 100) / Math.max(1, draft.fieldNum(`arenaStartHp:${side}`)));
    const categories = [
      arenaCategory(draft.fieldNum('arenaMind:player'), draft.fieldNum('arenaMind:opponent')),
      arenaCategory(draft.fieldNum('arenaSkill:player'), draft.fieldNum('arenaSkill:opponent')),
      arenaCategory(body('player', pm.currentHp), body('opponent', om.currentHp)),
    ];
    const playerScore = categories.reduce((a, c) => a + c, 0);
    const opponentScore = categories.reduce((a, c) => a + (2 - c), 0);
    const names = { playerMon: this.moves.nameOf(draft, p), opponentMon: this.moves.nameOf(draft, o) };
    draft.message('STRINGID_REF_THATS_IT', names);
    draft.emit({ type: 'battle.arena_judgment', battleId: draft.id, categories, playerScore, opponentScore, ...names });
    draft.message('STRINGID_REF_JUDGE_MIND', names);
    draft.message('STRINGID_REF_JUDGE_SKILL', names);
    draft.message('STRINGID_REF_JUDGE_BODY', names);
    const trainer = draft.toState().sides.opponent.trainer?.name ?? '';
    const score = { buff1: String(playerScore), buff2: String(opponentScore), trainer1: trainer, playerName: String(draft.field['playerName'] ?? '') };
    const lose = (ref: BattlerRef) => draft.updatePokemon(ref.side, draft.pokemon(ref)!.uid, { currentHp: 0 });
    if (playerScore > opponentScore) {
      draft.message('STRINGID_REF_PLAYER_WON', { ...names, ...score });
      draft.message('STRINGID_DEFEATEDOPPONENTBYREFEREE', names);
      lose(o);
    } else if (playerScore < opponentScore) {
      draft.message('STRINGID_REF_OPPONENT_WON', { ...names, ...score });
      draft.message('STRINGID_LOSTTOOPPONENTBYREFEREE', names);
      lose(p);
    } else {
      draft.message('STRINGID_REF_DRAW', names);
      draft.message('STRINGID_TIEDOPPONENTBYREFEREE', names);
      lose(p);
      lose(o);
    }
  }

  /** El Pokémon con la mitad de PS o menos y despierto pasa a su segundo estilo (palaceFlags). */
  private palaceLow(draft: BattleDraft, ref: BattlerRef): boolean {
    const mon = draft.pokemon(ref);
    return !!mon && mon.currentHp > 0 && mon.currentHp <= Math.floor(mon.stats.hp / 2) && mon.status.kind !== 'sleep';
  }

  /** BattleScript_PalacePrintFlavorTextRet: al acabar el turno, la frase de la naturaleza del que acaba de bajar de la mitad. */
  private palaceFlavor(draft: BattleDraft, natures: NonNullable<NonNullable<BattleState['rules']>['palace']>): void {
    for (const side of ['player', 'opponent'] as const) {
      for (const ref of draft.activeRefs(side)) {
        const mon = draft.pokemon(ref);
        if (!mon || draft.fieldNum(`palaceLow:${mon.uid}`) > 0 || !this.palaceLow(draft, ref)) continue;
        draft.setField(`palaceLow:${mon.uid}`, 1);
        const flavor = natures[String(mon.nature)]?.flavor;
        if (flavor) draft.message(flavor, this.moves.scr(draft, ref));
      }
    }
  }

  /**
   * ChooseMoveAndTargetInBattlePalace: el grupo (ataque, defensa o apoyo) lo decide la naturaleza; la IA elige entre los
   * de ese grupo; sin ninguno, uno al azar con un 50 % de no poder usarlo. En dobles, el objetivo según la naturaleza.
   */
  private palaceSelect(draft: BattleDraft, state: BattleState, action: Extract<BattleAction, { kind: 'fight' }>, natures: NonNullable<NonNullable<BattleState['rules']>['palace']>): BattleAction {
    const ref = action.actor;
    const mon = draft.pokemon(ref);
    if (!mon || forcedMoveSlot(state, ref) !== null) return action;
    const style = natures[String(mon.nature)];
    if (!style) return action;
    const roll = (n: number): number => this.random.nextInt(Math.max(1, n));
    const legal = this.legalActions(state, ref).filter((a): a is Extract<BattleAction, { kind: 'fight' }> => a.kind === 'fight');
    const moveOf = (f: Extract<BattleAction, { kind: 'fight' }>) => {
      const id = mon.moves[f.moveSlot]?.moveId;
      return id ? this.catalog.moves.get(id) : undefined;
    };
    const ppOf = (f: Extract<BattleAction, { kind: 'fight' }>) => mon.moves[f.moveSlot]?.pp ?? 0;
    const low = draft.fieldNum(`palaceLow:${mon.uid}`) > 0;
    const group = palaceGroupFor(style.percents, low, roll(100));
    const candidates = palaceCandidates(legal, moveOf, ppOf, group);
    let chosen: Extract<BattleAction, { kind: 'fight' }> | null = null;
    let loaf = false;
    if (candidates.length > 0) {
      const ai = this.ai.chooseAction(draft, ref, candidates);
      chosen = ai.kind === 'fight' ? ai : candidates[0] ?? null;
    } else {
      const fallback = palaceFallback(legal, moveOf, roll);
      chosen = fallback.action;
      loaf = fallback.loaf;
    }
    if (!chosen) return { ...action, loaf: true };
    if (loaf) return { ...chosen, loaf: true };
    // GetBattlePalaceTarget (solo para los de un objetivo elegido).
    const move = moveOf(chosen);
    if (move?.target === 'selected' && draft.isDouble) {
      const foeSide = ref.side === 'player' ? 'opponent' : 'player';
      const foes = draft.activeRefs(foeSide).map((r) => ({ ref: r, hp: draft.pokemon(r)?.currentHp ?? 0 })).filter((f) => f.hp > 0);
      const target = palaceTarget(foes, style.target, roll);
      if (target) return { ...chosen, target };
    }
    return chosen;
  }

  /** El tipo que tendría ahora ese movimiento, con habilidades, clima y objetos. */
  moveType(state: BattleState, user: BattlerRef, moveId: MoveId): PokemonType | null {
    const move = this.catalog.moves.get(moveId);
    return move ? this.moves.moveType(this.draftOf(state), user, move) : null;
  }

  /** Los tipos que tiene ahora ese combatiente. */
  typesOf(state: BattleState, ref: BattlerRef): readonly PokemonType[] {
    const draft = this.draftOf(state);
    const mon = draft.pokemon(ref);
    return mon ? this.moves.typesOf(mon, draft, ref) : [];
  }

  /** Cambio a mitad de turno (Ida y Vuelta, Relevo…): sale el elegido y, con Relevo, hereda lo que toca. */
  private switchMidTurn(draft: BattleDraft, ref: BattlerRef, uid: PokemonUid | null, batonPass: boolean, shedTail: boolean): void {
    if (!uid) return;
    const passed = this.moves.passedState(draft, ref, batonPass, shedTail);
    // El rival entrenador dice a quién saca.
    if (ref.side === 'opponent') {
      const owners = draft.side('opponent').owners;
      const trainer = owners && ref.slot === 1 ? draft.side('opponent').trainerB : draft.side('opponent').trainer;
      const next = draft.pokemonByUid('opponent', uid);
      if (next) draft.message('trainer_sent_out', { trainer: trainer?.name ?? '', trainerClass: trainer?.trainerClass ?? '', pokemon: this.moves.entryName(draft, ref, next) });
    }
    this.sendOut(draft, ref, uid, batonPass);
    if (passed.stages) draft.updateBattler(ref, { stages: passed.stages });
    if (passed.volatiles.length > 0) draft.updateBattler(ref, { volatiles: passed.volatiles });
    for (const [k, v] of Object.entries(passed.vol)) draft.setVol(ref, k, v);
    if (passed.vol['substitute'] !== undefined) draft.emit({ type: 'battle.substitute', battleId: draft.id, at: ref, active: true });
  }

  /** Saca al que sustituye a uno debilitado. */
  submitReplacement(state: BattleState, partyIndex: number): Result<BattleTransition> {
    if (state.phase !== 'awaiting_replacement' && state.phase !== 'awaiting_switch') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    const replacement = state.sides.player.party[partyIndex];
    if (!replacement || !canBattle(replacement)) return err(domainError('battle.invalid_replacement', 'Ese Pokémon no puede combatir'));
    if (state.sides.player.active.some((b) => b?.pokemonUid === replacement.uid)) return err(domainError('battle.invalid_replacement', 'Ese Pokémon ya está combatiendo'));
    if (state.phase === 'awaiting_switch' && state.pending) return this.continueTurn(state, replacement.uid);
    const draft = this.draftOf(state);
    const slot = this.emptyPlayerSlot(draft);
    if (slot === null) return err(domainError('battle.wrong_phase', 'No hay hueco que cubrir'));
    this.sendOut(draft, { side: 'player', slot }, replacement.uid);
    // En dobles puede quedar otro hueco por cubrir.
    if (this.emptyPlayerSlot(draft) !== null) {
      draft.emit({ type: 'battle.awaiting_replacement', battleId: draft.id, side: 'player' });
      return ok({ state: draft.toState(), events: draft.events });
    }
    this.awaitActions(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Revive a uno del equipo con Plegaria Vital. */
  revive(state: BattleState, partyIndex: number): Result<BattleTransition> {
    const mon = state.sides.player.party[partyIndex];
    const owners = state.sides.player.trainerB ? state.sides.player.owners : undefined;
    if (!mon || mon.isEgg || mon.currentHp > 0 || (owners && owners[partyIndex] !== 0)) return err(domainError('battle.invalid_revive', 'Ese Pokémon no está debilitado'));
    const draft = this.draftOf(state);
    draft.updatePokemon('player', mon.uid, { currentHp: Math.max(1, Math.floor(mon.stats.hp / 2)), status: { kind: 'none' } });
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Con el estilo CAMBIO, cambia de Pokémon antes de que el rival saque al siguiente (`null`: no cambia). */
  submitShift(state: BattleState, partyIndex: number | null): Result<BattleTransition> {
    if (state.phase !== 'awaiting_shift') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    const draft = this.draftOf({ ...state, phase: 'resolving_turn' });
    if (partyIndex !== null) {
      const mon = state.sides.player.party[partyIndex];
      if (!mon || !canBattle(mon) || state.sides.player.active.some((b) => b?.pokemonUid === mon.uid)) {
        return err(domainError('battle.invalid_replacement', 'Ese Pokémon no puede combatir'));
      }
      this.sendOut(draft, { side: 'player', slot: 0 }, mon.uid);
      this.switchInEffects(draft, [{ side: 'player', slot: 0 }]);
    }
    // El rival saca al que había elegido.
    const nextUid = String(draft.field['shiftNext'] ?? '');
    draft.setField('shiftNext', undefined);
    const next = draft.parties.opponent.find((p) => String(p.uid) === nextUid && canBattle(p)) ?? draft.parties.opponent.find((p) => canBattle(p));
    if (next) {
      const trainer = draft.side('opponent').trainer;
      draft.message('trainer_sent_out', { trainer: trainer?.name ?? '', trainerClass: trainer?.trainerClass ?? '', pokemon: this.moves.entryName(draft, OPPONENT, next) });
      this.sendOut(draft, { side: 'opponent', slot: 0 }, next.uid);
      this.switchInEffects(draft, [{ side: 'opponent', slot: 0 }]);
    }
    this.checkFaints(draft);
    if (!draft.over) this.awaitActions(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Le enseña un movimiento aprendido en el combate, en el hueco elegido. */
  learnMove(state: BattleState, uid: PokemonUid, moveId: MoveId, slot: number): Result<BattleTransition> {
    const draft = this.draftOf(state);
    const mon = draft.pokemonByUid('player', uid);
    const move = this.catalog.moves.get(moveId);
    if (!mon || !move || slot < 0 || slot >= MAX_MOVES || !mon.moves[slot]) return err(domainError('battle.invalid_move_learn', 'No se puede aprender ahí'));
    const learned: MoveSlot = { moveId, pp: maxPp(move, 0), ppUps: 0 };
    // Transformado o con Mimético (MOVE_IS_PERMANENT): lo aprende su forma de verdad, que vuelve al retirarse.
    const key = `original:player:${uid}`;
    const original = draft.field[key];
    if (typeof original === 'string') {
      const saved = JSON.parse(original) as { moves: MoveSlot[] };
      draft.setField(key, JSON.stringify({ ...saved, moves: saved.moves.map((m, i) => (i === slot ? learned : m)) }));
    } else {
      draft.updatePokemon('player', uid, { moves: mon.moves.map((m, i) => (i === slot ? learned : m)) });
    }
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Cambia de sitio dos movimientos con SELECT. */
  swapMoves(state: BattleState, slot: number, a: number, b: number): Result<BattleTransition> {
    const draft = this.draftOf(state);
    const mon = draft.pokemon({ side: 'player', slot });
    if (gen(this.catalog, 'moveRearrangementInBattle') >= 4 || state.phase !== 'awaiting_actions' || !mon?.moves[a] || !mon.moves[b]) return err(domainError('battle.illegal_action', 'No se pueden cambiar de sitio'));
    const swap = (moves: readonly MoveSlot[]): MoveSlot[] => moves.map((m, i) => (i === a ? moves[b]! : i === b ? moves[a]! : m));
    draft.updatePokemon('player', mon.uid, { moves: swap(mon.moves) });
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Sigue el turno tras elegir quién entra a mitad de turno (fase awaiting_switch). */
  private continueTurn(state: BattleState, uid: PokemonUid): Result<BattleTransition> {
    const pending = state.pending!;
    const owners = state.sides.player.owners;
    if (owners && owners[state.sides.player.party.findIndex((p) => p.uid === uid)] !== pending.actor.slot) return err(domainError('battle.invalid_replacement', 'Ese Pokémon no es tuyo'));
    const draft = this.draftOf({ ...state, phase: 'resolving_turn' });
    draft.pending = null;
    // Ya han actuado todos los que no están en la cola.
    for (const ref of draft.activeRefs()) if (!pending.remaining.some((a) => a.actor.side === ref.side && a.actor.slot === ref.slot)) draft.acted.add(refKey(ref));
    for (const action of pending.remaining) {
      if (action.kind !== 'fight') continue;
      const moveId = draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId;
      draft.planned.set(refKey(action.actor), { kind: 'fight', ...(moveId ? { moveId } : {}) });
    }
    this.switchMidTurn(draft, pending.actor, uid, pending.batonPass, pending.shedTail);
    this.checkFaints(draft);
    const paused = this.leave(draft, pending.next ?? [], pending.remaining);
    if (paused) return paused;
    return this.runActions(draft, pending.remaining);
  }

  /** Primer hueco del jugador vacío que se puede cubrir con un Pokémon del banquillo. */
  private emptyPlayerSlot(draft: BattleDraft): number | null {
    // Con compañero, el jugador solo cubre su hueco (el 0) con los suyos.
    const owners = draft.side('player').trainerB ? draft.side('player').owners : undefined;
    const bench = draft.parties.player.filter((p, i) => canBattle(p) && !draft.active.player.some((b) => b?.pokemonUid === p.uid) && (!owners || owners[i] === 0));
    if (bench.length === 0) return null;
    const slots = owners ? [0] : draft.isDouble ? [0, 1] : [0];
    return slots.find((i) => !draft.active.player[i]) ?? null;
  }

  // ----------------------------------------------------------------------- turno

  /** ¿Es legal la acción? Si no, por qué. */
  private validate(state: BattleState, action: BattleAction): Result<void> {
    // Zona Safari: solo BALL, POKéCUBO, ACERCARSE y HUIR.
    const safari = Number(state.field?.['safari'] ?? 0) > 0;
    if (safari) {
      return [...(Number(state.field?.['safariBaits'] ?? 0) > 0 ? ['safari_bait', 'safari_rock'] : ['safari_pokeblock', 'safari_go_near']), 'safari_ball', 'run'].includes(action.kind)
        ? ok(undefined)
        : err(domainError('battle.illegal_action', `Acción no permitida en la Zona Safari: ${action.kind}`));
    }
    if (action.kind.startsWith('safari_')) return err(domainError('battle.illegal_action', 'Solo en la Zona Safari'));
    // Con un movimiento Z o Dinamax elegidos, los bloqueos (Anulación, objetos de elección…) no cuentan igual.
    if (action.kind === 'fight' && (action.gimmick === 'z_move' || action.gimmick === 'dynamax') && forcedMoveSlot(state, action.actor) === null) {
      const mon = state.sides.player.party.find((p) => p.uid === state.sides.player.active[action.actor.slot]?.pokemonUid);
      const move = this.catalog.moves.get(mon?.moves[action.moveSlot]?.moveId ?? '');
      const usable = !!mon && !!move && moveBlockReason(state, action.actor, action.moveSlot, this.catalog, null, action.gimmick) === null && (action.gimmick === 'dynamax' || zMoveFor(mon, move, this.catalog) !== null);
      return usable ? ok(undefined) : err(domainError('battle.illegal_action', 'Ese movimiento no se puede usar así'));
    }
    const legal = this.legalActions(state, action.actor);
    const allowed = legal.some((l) => {
      if (l.kind !== action.kind) return false;
      if (l.kind === 'fight' && action.kind === 'fight') return l.moveSlot === action.moveSlot;
      if (l.kind === 'switch' && action.kind === 'switch') return l.partyIndex === action.partyIndex;
      return true;
    });
    if (action.kind === 'item') {
      if (Number(state.field?.['noBag'] ?? 0) > 0) return err(domainError('battle.no_bag', 'No se puede usar la mochila'));
      const item = this.catalog.items.get(action.itemId);
      if (!item || (item.usage !== 'battle' && item.usage !== 'both')) return err(domainError('battle.item_not_usable', `No se puede usar ${action.itemId} en combate`));
      const hidden = state.sides.opponent.active.some((b) => b && b.vol?.['semi'] !== undefined && (state.sides.opponent.party.find((p) => p.uid === b.pokemonUid)?.currentHp ?? 0) > 0);
      // B_SEMI_INVULNERABLE_CATCH: desde la 4.ª no se le puede lanzar una bola mientras está bajo tierra o en el aire.
      if (item.effect.kind === 'poke_ball' && hidden && gen(this.catalog, 'semiInvulnerableCatch') >= 4) return err(domainError('battle.cannot_catch_hidden', 'No hay ningún Pokémon a la vista'));
      if (item.effect.kind === 'poke_ball' && Number(state.field?.['noCatching'] ?? 0) > 0) return err(domainError('battle.cannot_catch', 'Ahora no se pueden usar Poké Balls'));
      const { targetPartyIndex, moveIndex } = action;
      if (item.effect.kind !== 'poke_ball' && !battleItemWorks(state, item, { slot: action.actor.slot, targetPartyIndex, ...(moveIndex !== undefined ? { moveIndex } : {}) }, this.catalog)) {
        return err(domainError('battle.item_no_effect', 'No tendría ningún efecto.'));
      }
      return ok(undefined);
    }
    return allowed ? ok(undefined) : err(domainError('battle.illegal_action', `Acción no permitida: ${action.kind}`));
  }

  /** Orden del turno: huir → cambios/objetos → movimientos por prioridad y Velocidad (empates al azar). */
  private order(draft: BattleDraft, actions: BattleAction[]): BattleAction[] {
    const keyed = actions.map((action) => {
      let priority = 0;
      let fightMove: Move | undefined;
      if (action.kind === 'fight') {
        const slot = draft.pokemon(action.actor)?.moves[action.moveSlot];
        fightMove = slot ? this.catalog.moves.get(slot.moveId) : undefined;
        // GetBattleMovePriority: un movimiento Z de daño tiene la prioridad del Z (0).
        if (fightMove && action.gimmick === 'z_move' && fightMove.category !== 'status') fightMove = zMoveFor(draft.pokemon(action.actor)!, fightMove, this.catalog) ?? fightMove;
        if (fightMove && (action.gimmick === 'dynamax' || activeGimmick(draft, action.actor) === 'dynamax')) fightMove = maxMoveFor(draft.pokemon(action.actor)!, fightMove, this.catalog);
        priority = fightMove ? this.moves.abilities.priorityOf(draft, action.actor, fightMove) : 0;
        if (fightMove) this.moves.abilities.markPrankster(draft, action.actor, fightMove);
      }
      // Garra Rápida: a veces actúa primero dentro de su prioridad; Cola Plúmbea, el último.
      const mon = draft.pokemon(action.actor);
      let quick = 0;
      if (action.kind === 'fight' && mon) {
        const ability = this.moves.abilityOf(draft, action.actor);
        // Baya Chiri: a una cuarta parte de los PS (la mitad con Gula), actúa primero.
        const custap = this.moves.items.info(mon)?.effect === 'custap_berry' && mon.currentHp <= Math.floor(mon.stats.hp / (ability === 'gluttony' ? 2 : 4));
        if (this.moves.items.quickClaw(mon) || custap || (ability === 'quick_draw' && fightMove?.category !== 'status' && this.random.nextInt(10) < 3)) {
          quick = 1;
          draft.quickClaw.add(refKey(action.actor));
          if (custap) draft.setVol(action.actor, 'custap', 1);
          if (ability === 'quick_draw' && !custap && !this.moves.items.info(mon)) draft.setVol(action.actor, 'quickDraw', 1);
        } else if (this.moves.items.movesLast(mon) || ability === 'stall' || (ability === 'mycelium_might' && fightMove?.category === 'status')) quick = -1;
      }
      return { action, bracket: ACTION_BRACKET[action.kind], priority, quick, speed: this.effectiveSpeed(draft, action.actor), tie: this.random.nextInt(65536) };
    });
    // Espacio Raro: dentro de la misma prioridad, el más lento primero.
    const trickRoom = draft.fieldNum('trickRoom') > 0 ? -1 : 1;
    // Zona Safari: primero el jugador y luego el salvaje (observa o huye).
    if (draft.fieldNum('safari') > 0) for (const k of keyed) if (k.action.actor.side === 'player') k.bracket += 10;
    keyed.sort((a, b) => b.bracket - a.bracket || b.priority - a.priority || b.quick - a.quick || trickRoom * (b.speed - a.speed) || a.tie - b.tie);
    return keyed.map((k) => k.action);
  }

  /** La velocidad con todo lo que la cambia (GetBattlerTotalSpeedStat). */
  effectiveSpeed(draft: BattleDraft, ref: BattlerRef): number {
    const mon = draft.pokemon(ref);
    const b = draft.battler(ref);
    if (!mon || !b) return 0;
    let speed = applyStatStage(this.moves.statsOf(draft, ref)?.stats.speed ?? mon.stats.speed, b.stages.speed);
    // Pañuelo Elegido, Bola Férrea, Brazal Firme, los Recios y Polvo Veloz.
    speed = Math.floor(speed * this.moves.items.speedMultiplier(mon));
    // Nado Rápido, Clorofila, Ímpetu Arena, Quitanieves, Surcavientos, Liviano, Inicio Lento, Paleosíntesis…
    speed = Math.floor(speed * this.moves.abilities.speedMultiplier(draft, ref));
    const quickFeet = this.moves.abilityOf(draft, ref) === 'quick_feet' && mon.status.kind !== 'none';
    if (quickFeet) speed = Math.floor(speed * 1.5);
    if (mon.status.kind === 'paralysis' && !quickFeet) speed = Math.floor(speed / (gen(this.catalog, 'paralysisSpeed') >= 7 ? 2 : 4));
    // Viento Afín: el doble.
    if (draft.conditions[ref.side].tailwindTurns > 0) speed *= 2;
    // El pantano de los Votos: la cuarta parte.
    if (draft.fieldNum(`swamp:${ref.side}`) > 0) speed = Math.floor(speed / 4);
    return speed;
  }

  /**
   * Cambio Banda: a los que faltan por actuar les sigue su acción a su sitio nuevo (gBattlerByTurnOrder). Los rivales atacan al
   * sitio que habían elegido, salvo los que no se dejan despistar (Acérrimo, Hélice Caudal y Disparo Certero), que van a por quien era.
   */
  private afterAllySwitch(draft: BattleDraft, queue: BattleAction[]): BattleAction[] {
    const side = draft.swapped;
    if (!side) return queue;
    draft.swapped = null;
    const across = (ref: BattlerRef): BattlerRef => ({ side: ref.side, slot: 1 - ref.slot });
    return queue.map((action) => {
      // El del mismo lado: actúa él, desde donde está ahora.
      if (action.actor.side === side) return { ...action, actor: across(action.actor) };
      if (action.kind !== 'fight' || action.target.side !== side) return action;
      const move = this.catalog.moves.get(draft.pokemon(action.actor)?.moves[action.moveSlot]?.moveId ?? '');
      const steady = move?.effect.kind === 'snipe_shot' || ['stalwart', 'propeller_tail'].includes(this.moves.abilityOf(draft, action.actor));
      return steady ? { ...action, target: across(action.target) } : action;
    });
  }

  /** Persecución de los rivales que aún no han actuado contra el que se retira. */
  private pursuit(draft: BattleDraft, leaving: BattlerRef, ordered: readonly BattleAction[]): void {
    // (`ordered`: las acciones que aún faltan.)
    for (const other of ordered) {
      if (other.kind !== 'fight' || other.actor.side === leaving.side || draft.acted.has(refKey(other.actor))) continue;
      const moveId = draft.pokemon(other.actor)?.moves[other.moveSlot]?.moveId;
      if (!moveId || this.catalog.moves.get(moveId)?.effect.kind !== 'pursuit' || (draft.pokemon(other.actor)?.currentHp ?? 0) === 0) continue;
      // Hasta la 3.ª, solo si iba a por él.
      if (gen(this.catalog, 'pursuitTarget') < 4 && draft.isDouble && refKey(other.target) !== refKey(leaving)) continue;
      draft.setVol(leaving, 'switchingOut', 1);
      // Con Persecución, quien la usa activa su mecánica ahora.
      this.activateGimmick(draft, other);
      this.moves.execute(draft, other.actor, other.moveSlot, leaving);
      this.revealIllusions(draft);
      draft.setVol(leaving, 'switchingOut', undefined);
    }
  }

  /** Rugido / Remolino / Cola Dragón: sale otro a la fuerza o, contra un salvaje, se acaba el combate. */
  private afterForcedEffects(draft: BattleDraft): void {
    if (draft.forcedEnd) {
      const outcome = draft.forcedEnd;
      draft.forcedEnd = null;
      this.finish(draft, { kind: outcome });
      return;
    }
    const forced = draft.forcedSwitch;
    if (!forced) return;
    draft.forcedSwitch = null;
    this.sendOut(draft, forced.ref, forced.uid);
    draft.message('STRINGID_PKMNWASDRAGGEDOUT', { def: this.moves.nameOf(draft, forced.ref), defSide: forced.ref.side });
  }

  /** Ejecuta una acción: luchar, cambiar, usar un objeto o huir. */
  private perform(draft: BattleDraft, action: BattleAction): void {
    switch (action.kind) {
      case 'fight': {
        if (draft.quickClaw.delete(refKey(action.actor))) {
          const item = this.moves.items.info(draft.pokemon(action.actor))?.item.name ?? '';
          // Mano Rápida (habilidad) o Garra Rápida / Baya Chiri (objeto).
          if (draft.num(action.actor, 'quickDraw') > 0) {
            draft.setVol(action.actor, 'quickDraw', undefined);
            this.moves.abilities.popup(draft, action.actor);
          } else {
            draft.anim(action.actor, draft.num(action.actor, 'custap') > 0 ? 'held_berry' : 'held_item');
            draft.message('STRINGID_CANACTFASTERTHANKSTO', { ...this.moves.scr(draft, action.actor), buff1: item });
          }
          if (draft.num(action.actor, 'custap') > 0) {
            draft.setVol(action.actor, 'custap', undefined);
            this.moves.items.consume(draft, action.actor);
          }
        }
        if (action.loaf) {
          this.moves.palaceLoaf(draft, action.actor);
          return;
        }
        const from = draft.events.length;
        this.moves.execute(draft, action.actor, action.moveSlot, action.target);
        // Bilis, Abatidoras, Intercambio…: si su habilidad ya es otra, se le ve como es.
        this.revealIllusions(draft);
        if (draft.rules?.arena) this.arenaScore(draft, action.actor, from);
        return;
      }
      case 'switch': {
        const next = draft.parties[action.actor.side][action.partyIndex];
        if (next) this.sendOut(draft, action.actor, next.uid);
        return;
      }
      case 'safari_watch':
        this.safariWatch(draft, action.actor);
        return;
      case 'safari_bait':
      case 'safari_rock': {
        // HandleAction_ThrowBait / _ThrowRock: el cebo lo entretiene de 2 a 6 turnos, pero cuesta más capturarlo; la roca lo
        // enfada (huye más) y es más fácil de capturar. Una cosa quita la otra.
        const bait = action.kind === 'safari_bait';
        const [mine, other] = bait ? ['safariBait', 'safariRock'] : ['safariRock', 'safariBait'];
        draft.setField(mine, Math.min(6, draft.fieldNum(mine) + this.random.nextInt(5) + 2));
        draft.setField(other, 0);
        const factor = draft.fieldNum('safariCatch');
        draft.setField('safariCatch', bait ? (factor >> 1 <= 2 ? 3 : factor >> 1) : Math.min(20, factor * 2));
        const opponentMon = this.moves.nameOf(draft, draft.activeRefs('opponent')[0] ?? OPPONENT);
        draft.message(bait ? 'STRINGID_THREWBAIT' : 'STRINGID_THREWROCK', { opponentMon, playerName: String(draft.field['safariPlayer'] ?? '') });
        draft.emit({ type: 'battle.pokeblock_thrown', battleId: draft.id, color: 0, ...(bait ? {} : { rock: true as const }) });
        return;
      }
      case 'safari_go_near': {
        // HandleAction_GoNear: se acerca (más fácil de capturar, pero más fácil que huya), hasta 3 veces.
        const step = draft.fieldNum('safariGoNear');
        draft.setField('safariCatch', Math.min(20, draft.fieldNum('safariCatch') + (GO_NEAR_CATCH[step] ?? 1)));
        draft.setField('safariEscape', Math.min(20, draft.fieldNum('safariEscape') + (GO_NEAR_ESCAPE[step] ?? 4)));
        const opponentMon = this.moves.nameOf(draft, draft.activeRefs('opponent')[0] ?? OPPONENT);
        const playerName = String(draft.field['safariPlayer'] ?? '');
        if (step < 3) {
          draft.setField('safariGoNear', step + 1);
          draft.message('STRINGID_CREPTCLOSER', { opponentMon, playerName });
        } else draft.message('STRINGID_CANTGETCLOSER', { opponentMon, playerName });
        return;
      }
      case 'safari_pokeblock': {
        // HandleAction_ThrowPokeblock: según el gusto, el salvaje tiene menos ganas de huir (con el fallo del
        // original: el factor de huida puede quedarse en 0).
        const opponentMon = this.moves.nameOf(draft, draft.activeRefs('opponent')[0] ?? OPPONENT);
        draft.setField('safariPkblThrows', draft.fieldNum('safariPkblThrows') + 1);
        const throws = Math.min(3, draft.fieldNum('safariPkbl') + 1);
        draft.setField('safariPkbl', throws);
        const escape = draft.fieldNum('safariEscape');
        if (escape > 1) {
          const drop = PKBL_TO_ESCAPE[throws]?.[action.reaction] ?? 0;
          draft.setField('safariEscape', escape < drop ? 1 : escape - drop);
        }
        draft.message('STRINGID_THREWPOKEBLOCKATPKMN', { opponentMon, playerName: String(draft.field['safariPlayer'] ?? '') });
        draft.emit({ type: 'battle.pokeblock_thrown', battleId: draft.id, color: action.color ?? 0 });
        const result = ['STRINGID_PKMNCURIOUSABOUTX', 'STRINGID_PKMNENTHRALLEDBYX', 'STRINGID_PKMNIGNOREDX'][action.reaction] ?? 'STRINGID_PKMNIGNOREDX';
        draft.message(result, { opponentMon, buff1: action.name });
        return;
      }
      case 'safari_ball':
        this.throwSafariBall(draft);
        return;
      case 'run': {
        // HandleEndTurn_RanFromBattle en un combate de instalación: "Se abandonó el combate." (B_OUTCOME_FORFEITED).
        if (draft.kind === 'trainer' && draft.fieldNum('facility') > 0 && action.actor.side === 'player') {
          draft.message('STRINGID_FORFEITEDMATCH');
          this.finish(draft, { kind: 'forfeited' });
          return;
        }
        // B_RUN_TRAINER_BATTLE: rendirse contra un entrenador es como perder (BattleScript_ForfeitBattleGaveMoney).
        if (draft.kind === 'trainer' && action.actor.side === 'player') {
          this.finish(draft, { kind: 'lose', forfeited: true });
          return;
        }
        // El salvaje de la Zona Safari que huye (AI_Flee); el jugador huye siempre (HandleAction_SafariZoneRun).
        // El salvaje que huye (el errante, AI_Roaming): "¡El POKéMON salvaje huyó!".
        if (draft.fieldNum('roamer') > 0 && action.actor.side === 'opponent') {
          draft.message('STRINGID_WILDPKMNFLED', { buff1: this.moves.nameOf(draft, action.actor) });
          this.finish(draft, { kind: 'opponent_fled' });
          return;
        }
        if (draft.fieldNum('safari') > 0) {
          if (action.actor.side === 'opponent') {
            draft.message('STRINGID_WILDPKMNFLED', { buff1: this.moves.nameOf(draft, action.actor) });
            this.finish(draft, { kind: 'opponent_fled' });
          } else {
            draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: true });
            draft.message('got_away_safely');
            this.finish(draft, { kind: 'fled' });
          }
          return;
        }
        // Bola Humo (HOLD_EFFECT_CAN_ALWAYS_RUN): siempre escapa ("X huyó gracias a su Bola Humo").
        const smoke = this.moves.items.info(draft.pokemon(action.actor));
        if (smoke?.effect === 'can_always_run') {
          draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: true });
          draft.anim(action.actor, 'smoke_ball');
          draft.message('STRINGID_PKMNFLEDUSINGITS', { ...this.moves.scr(draft, action.actor), item: smoke.item.name });
          this.finish(draft, { kind: 'fled' });
          return;
        }
        // IsGhostBattleWithoutScope: del fantasma se huye siempre.
        if (draft.fieldNum('ghost') === 1) {
          draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: true });
          draft.message('got_away_safely');
          this.finish(draft, { kind: 'fled' });
          return;
        }
        const escaped = tryEscape(
          this.effectiveSpeed(draft, action.actor), this.effectiveSpeed(draft, draft.activeRefs('opponent')[0] ?? OPPONENT), draft.escapeAttempts, this.random,
          { isGhost: this.moves.typesOf(draft.pokemon(action.actor)!).includes('ghost') && gen(this.catalog, 'ghostsEscape') >= 6, hasRunAway: draft.pokemon(action.actor)?.abilityId === 'run_away' },
        );
        draft.escapeAttempts++;
        draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: escaped });
        if (escaped) {
          draft.message('got_away_safely');
          this.finish(draft, { kind: 'fled' });
        } else draft.message('cant_escape');
        return;
      }
      case 'item':
        this.useItem(draft, action);
        return;
    }
  }

  /** HandleAction_WatchesCarefully: con cebo y rocas, además come o sigue enfadado, y se le va pasando. */
  private safariWatch(draft: BattleDraft, ref: BattlerRef): void {
    const opponentMon = this.moves.nameOf(draft, ref);
    if (draft.fieldNum('safariBaits') === 0) return draft.message('STRINGID_PKMNWATCHINGCAREFULLY', { opponentMon });
    let mood: 'watching' | 'angry' | 'eating' = 'watching';
    const rocks = draft.fieldNum('safariRock');
    const baits = draft.fieldNum('safariBait');
    if (rocks > 0) {
      draft.setField('safariRock', rocks - 1);
      if (rocks > 1) mood = 'angry';
      else {
        const wild = draft.pokemon(ref);
        draft.setField('safariCatch', Math.floor(((this.catalog.species.get(wild?.speciesId as never)?.catchRate ?? 0) * 100) / 1275));
      }
    } else if (baits > 0) {
      draft.setField('safariBait', baits - 1);
      if (baits > 1) mood = 'eating';
    }
    draft.message(({ watching: 'STRINGID_PKMNWATCHINGCAREFULLY', angry: 'STRINGID_PKMNANGRY', eating: 'STRINGID_PKMNEATING' } as const)[mood], { opponentMon });
    draft.anim(ref, `safari_${mood}`);
  }

  /**
   * HandleAction_SafariZoneBallThrow + handleballthrow: una Safari Ball menos; el ratio de captura es
   * safariCatchFactor × 1275 / 100. Si se escapa y no quedan bolas, la megafonía acaba el juego.
   */
  private throwSafariBall(draft: BattleDraft): void {
    const ball = this.catalog.items.get(String(draft.field['safariBall'] ?? 'safari_ball') as never);
    const wildRef = draft.activeRefs('opponent')[0] ?? OPPONENT;
    const wild = draft.pokemon(wildRef);
    const species = wild ? this.catalog.species.get(wild.speciesId) : undefined;
    if (!wild || !species || !ball) return;
    const balls = Math.max(0, draft.fieldNum('safariBalls') - 1);
    draft.setField('safariBalls', balls);
    // sSafariZones[].catchMultiplier (150 en Hoenn): se aplica sobre el ratio de la zona.
    const caught = this.throwAt(draft, ball, wild, species, (Math.floor((draft.fieldNum('safariCatch') * 1275) / 100) * draft.fieldNum('safariMultiplier')) / 100);
    if (caught) return;
    if (balls === 0) {
      draft.message('STRINGID_OUTOFSAFARIBALLS', {});
      this.finish(draft, { kind: 'no_safari_balls' });
    }
  }

  /** SetBallThrowShakes y BattleScript_SuccessBallThrow / ShakeBallThrow: lanza la bola; true si se queda dentro. */
  private throwAt(draft: BattleDraft, ball: Item, wild: PokemonData, species: Species, catchRate: number, wildRef: BattlerRef = OPPONENT, actor?: BattlerRef, sure = false): boolean {
    const context = draft.capture ?? {};
    const base = ball.effect.kind === 'poke_ball' ? ball.effect.catchMultiplier : 1;
    const { multiplier, flatBonus } = ballModifier({
      ballId: String(ball.id), base, wild, wildSpecies: species, wildTypes: this.moves.typesOf(wild, draft, wildRef), rules: this.catalog,
      player: actor ? draft.pokemon(actor) ?? null : null, turns: draft.turn - 1, context,
    });
    const result = attemptCapture(
      {
        maxHp: wild.stats.hp, currentHp: wild.currentHp, level: wild.level, catchRate, status: wild.status, ballMultiplier: multiplier, flatBonus, guaranteed: sure || base >= 255,
        rules: this.catalog,
        ...(context.badges !== undefined ? { badges: context.badges } : {}),
        // OW_ALLOW_CRITICAL_CAPTURE_SAFARI.
        ...(context.dexSize && (draft.field['safariBalls'] === undefined || feature(this.catalog, 'safari.criticalCapture')) ? { critical: { caught: context.caught ?? 0, dexSize: context.dexSize, charm: context.charm ?? false, owned: context.owned ?? false } } : {}),
      },
      this.random,
    );
    draft.emit({ type: 'battle.capture_attempted', battleId: draft.id, ballId: ball.id, shakes: Math.min(3, result.shakes), success: result.success, ...(result.critical ? { critical: true } : {}) });
    if (!result.success) {
      // La primera que falla se la puede quedar quien tenga Recogebolas ('' = ya recogida).
      if (draft.field['failedBall'] === undefined) draft.setField('failedBall', String(ball.id));
      // gBallEscapeStringIds: según las veces que se ha agitado (en la crítica, siempre "¡Por qué poco!").
      const texts = ['STRINGID_PKMNBROKEFREE', 'STRINGID_ITAPPEAREDCAUGHT', 'STRINGID_AARGHALMOSTHADIT', 'STRINGID_SHOOTSOCLOSE'] as const;
      draft.message(texts[result.critical ? 3 : Math.min(3, result.shakes)]!, {});
      return false;
    }
    const fullPp = (mon: PokemonData): PokemonData['moves'] => mon.moves.map((m) => {
      const move = this.catalog.moves.get(m.moveId);
      return move ? { ...m, pp: maxPp(move, m.ppUps ?? 0) } : m;
    });
    // RestoreCaughtWildMonHeldItem: si se le había robado, lo recupera.
    const stolen = String(draft.field['stolenItems'] ?? '').split(',')[0];
    if (stolen) {
      draft.updatePokemon('opponent', wild.uid, { heldItemId: stolen });
      draft.setField('stolenItems', undefined);
    }
    draft.updatePokemon('opponent', wild.uid, { caughtBall: ball.id, ...caughtInBall(wild, String(ball.id), fullPp, this.catalog) });
    draft.message('gotcha', { pokemon: species.name });
    // Generación 6+: también da experiencia al capturar (en la Zona Safari, no).
    if (actor && gen(this.catalog, 'expCatch') >= 6) this.awardExperience(draft, wild);
    draft.emit({ type: 'battle.caught', battleId: draft.id, pokemonUid: wild.uid });
    this.finish(draft, { kind: 'caught', pokemonUid: wild.uid });
    return true;
  }

  /** Quita la confusión y el enamoramiento, con su texto. */
  private cureVolatiles(draft: BattleDraft, ref: BattlerRef, confusion: boolean, infatuation: boolean): void {
    if (confusion && draft.num(ref, 'confusion') > 0) {
      draft.setVol(ref, 'confusion', undefined);
      draft.removeVolatile(ref, 'confusion');
      draft.message('STRINGID_PKMNHEALEDCONFUSION', this.moves.scr(draft, ref));
    }
    if (infatuation && draft.vol(ref, 'infatuatedWith') !== undefined) {
      draft.setVol(ref, 'infatuatedWith', undefined);
      draft.message('STRINGID_PKMNGOTOVERITSINFATUATION', this.moves.scr(draft, ref));
    }
  }

  /** Usa un objeto de la mochila en el combate. */
  private useItem(draft: BattleDraft, action: Extract<BattleAction, { kind: 'item' }>): void {
    const item = this.catalog.items.get(action.itemId);
    if (!item) return;
    const effect = item.effect;
    if (effect.kind === 'poke_ball') {
      // B_TRY_CATCH_TRAINER_BALL (4.ª generación en adelante): el entrenador la aparta y no se gasta.
      if (draft.kind === 'trainer') {
        // Hasta la 3.ª, la bola se perdía igual.
        draft.emit({ type: 'battle.capture_attempted', battleId: draft.id, ballId: item.id, shakes: 0, success: false, blocked: true, ...(gen(this.catalog, 'tryCatchTrainerBall') < 4 ? { spent: true as const } : {}) });
        draft.message('STRINGID_TRAINERBLOCKEDBALL', {});
        draft.message('STRINGID_DONTBEATHIEF', {});
        return;
      }
      // BattleScript_GhostBallDodge.
      if (draft.fieldNum('ghost') > 0) {
        draft.emit({ type: 'battle.capture_attempted', battleId: draft.id, ballId: item.id, shakes: 0, success: false, blocked: true });
        draft.message('STRINGID_ITDODGEDBALL', {});
        return;
      }
      // GetCatchingBattler: el primero que quede en pie.
      const wildRef = draft.activeRefs('opponent').find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0) ?? OPPONENT;
      const wild = draft.pokemon(wildRef);
      const species = wild ? this.catalog.species.get(wild.speciesId) : undefined;
      if (wild && species) this.throwAt(draft, item, wild, species, this.copiedRewards(draft, wildRef.side, wild, 'transformCatchRate')?.catchRate ?? species.catchRate, wildRef, action.actor);
      return;
    }
    // PrintOakText_KeepAnEyeOnHP: al ir a usar la poción.
    if (coached(draft) && action.actor.side === 'player' && String(item.id) === (JSON.parse(String(draft.field['coach'])) as { potion: string }).potion) coachOnce(draft, 'hp', action.actor);
    // Objetos de la mochila del jugador o del entrenador rival (pociones, Restaurar Todo, objetos X…).
    const side = action.actor.side;
    const index = action.targetPartyIndex ?? draft.partyIndex(side, draft.battler(action.actor)?.pokemonUid ?? ('' as PokemonUid));
    const target = draft.parties[side][index];
    if (!target) return;
    const activeRef = draft.activeRefs(side).find((r) => draft.battler(r)?.pokemonUid === target.uid) ?? null;
    if (side === 'opponent') {
      // STRINGID_TRAINER1USEDITEM: "{entrenador} usó {objeto}".
      const owners = draft.side('opponent').owners;
      const trainer = owners && action.actor.slot === 1 ? draft.side('opponent').trainerB : draft.side('opponent').trainer;
      draft.message('STRINGID_TRAINER1USEDITEM', { atkTrainer: [trainer?.trainerClass, trainer?.name].filter(Boolean).join(' '), item: item.name });
      draft.setField(`trainerItemUsed:${action.actor.slot}:${action.itemId}:${draft.fieldNum(`trainerItemCount:${action.actor.slot}:${action.itemId}`)}`, 1);
      draft.setField(`trainerItemCount:${action.actor.slot}:${action.itemId}`, draft.fieldNum(`trainerItemCount:${action.actor.slot}:${action.itemId}`) + 1);
    }
    const cure = (list: readonly string[] | 'all' | undefined): void => {
      const kind = draft.pokemonByUid(side, target.uid)?.status.kind ?? 'none';
      // ItemHealMonVolatile: solo los que curan todo (Cura Total, Restaurar Todo, Polvo Curación…) quitan también la
      // confusión y el enamoramiento; el Antídoto y los de un estado, no.
      if (list === 'all' && activeRef) this.cureVolatiles(draft, activeRef, true, true);
      if (list === undefined || kind === 'none' || (list !== 'all' && !list.includes(kind))) return;
      draft.updatePokemon(side, target.uid, { status: { kind: 'none' } });
      if (activeRef) draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: activeRef, status: kind });
    };
    const friendship = (change?: readonly [number, number, number]): void => {
      const mon = draft.pokemonByUid(side, target.uid);
      if (change && mon) draft.updatePokemon(side, target.uid, { friendship: itemFriendship(mon, change, { soothing: soothingItems(this.catalog.items.values()) }).friendship });
    };
    switch (effect.kind) {
      case 'heal_hp': {
        if (target.currentHp === 0) return;
        const amount = effect.amount === 'full' ? target.stats.hp : effect.fraction ? Math.floor(target.stats.hp * effect.fraction) : effect.amount;
        if (activeRef) this.moves.heal(draft, activeRef, amount, true);
        else draft.updatePokemon(side, target.uid, { currentHp: Math.min(target.stats.hp, target.currentHp + amount) });
        cure(effect.cure);
        friendship(effect.friendship);
        break;
      }
      case 'cure_status':
        cure(effect.statuses);
        friendship(effect.friendship);
        break;
      case 'revive':
        if (target.currentHp > 0) return;
        draft.updatePokemon(side, target.uid, { currentHp: Math.max(1, Math.floor(target.stats.hp * effect.hpFraction)) });
        friendship(effect.friendship);
        break;
      case 'restore_pp': {
        const slots = effect.allMoves ? target.moves.map((_m, i) => i) : [action.moveIndex ?? 0];
        draft.updatePokemon(side, target.uid, {
          moves: target.moves.map((m, i) => {
            if (!slots.includes(i)) return m;
            const max = maxPp(this.catalog.moves.get(m.moveId) ?? { pp: m.pp }, m.ppUps);
            return { ...m, pp: effect.amount === 'full' ? max : Math.min(max, m.pp + effect.amount) };
          }),
        });
        draft.message('pp_restored', { pokemon: target.nickname ?? this.catalog.species.get(target.speciesId)?.name ?? '' });
        break;
      }
      case 'cure_volatile':
        // Flauta Amarilla (confusión) y Flauta Roja (enamoramiento): no se gastan.
        if (activeRef) this.cureVolatiles(draft, activeRef, effect.what === 'confusion', effect.what === 'infatuation');
        break;
      case 'stat_boost':
        // Objetos X: +2 (B_X_ITEMS_BUFF Gen 7+); también suben la amistad (FRIENDSHIP_EVENT_X_ITEM).
        if (activeRef) this.moves.changeStatBy(draft, activeRef, effect.stat, gen(this.catalog, 'xItemsBuff') >= 7 ? effect.stages : 1, null);
        draft.updatePokemon(side, target.uid, { friendship: adjustFriendship(draft.pokemonByUid(side, target.uid)!, 'battle_item', { soothing: soothingItems(this.catalog.items.values()) }).friendship });
        break;
      case 'all_stats':
        // Setas Máximas: +1 a las cinco (sin precisión ni evasión).
        if (activeRef) for (const stat of ['attack', 'defense', 'spAttack', 'spDefense', 'speed'] as const) this.moves.changeStatBy(draft, activeRef, stat, 1, null);
        break;
      case 'poke_flute': {
        // Cmd_checkpokeflute: despierta a todos los del combate y a los dos equipos (menos a quien tiene Insonorizar).
        const player = draft.side('player').trainer?.name ?? '';
        let woke = false;
        for (const s of ['player', 'opponent'] as const) {
          for (const mon of draft.parties[s]) {
            if (mon.status.kind !== 'sleep' || String(mon.abilityId) === 'soundproof') continue;
            woke = true;
            draft.updatePokemon(s, mon.uid, { status: { kind: 'none' } });
            const ref = draft.activeRefs(s).find((r) => draft.battler(r)?.pokemonUid === mon.uid);
            if (ref) {
              draft.setVol(ref, 'nightmare', undefined);
              draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status: 'sleep' });
            }
          }
        }
        draft.message(woke ? 'STRINGID_POKEFLUTE' : 'STRINGID_POKEFLUTECATCHY', { B_PLAYER_NAME: player, B_LAST_ITEM: item.name });
        if (woke) draft.message('STRINGID_MONHEARINGFLUTEAWOKE', {});
        break;
      }
      case 'dire_hit':
        if (activeRef && !draft.hasVolatile(activeRef, 'focus_energy')) {
          draft.addVolatile(activeRef, 'focus_energy');
          draft.message('getting_pumped', this.moves.who(draft, activeRef));
        } else draft.message('STRINGID_BUTITFAILED', {});
        break;
      case 'guard_spec':
        if (draft.conditions[side].mistTurns > 0) {
          draft.message('STRINGID_BUTITFAILED', {});
          break;
        }
        draft.conditions[side] = { ...draft.conditions[side], mistTurns: 5 };
        draft.message('STRINGID_PKMNSHROUDEDINMIST', { atk: this.moves.nameOf(draft, action.actor), atkSide: side });
        break;
      case 'battle_escape':
        // Muñeco Poké: se huye seguro de un salvaje.
        draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: true });
        draft.message('got_away_safely');
        draft.emit({ type: 'item.used', itemId: item.id, targetUid: target.uid, context: 'battle' });
        this.finish(draft, { kind: 'fled' });
        return;
      default:
        draft.message('item_no_effect', { item: item.name });
        return;
    }
    draft.emit({ type: 'item.used', itemId: item.id, targetUid: target.uid, context: 'battle' });
  }


  // ----------------------------------------------------------- fin de turno

  /**
   * Fin de turno en el orden de ENDTURN_* de la expansión: clima, Premonición, Deseo, objetos, Acua Aro, Arraigo,
   * Drenadoras, estados, Pesadilla, Maldición, Atadura, Mofa, Otra Vez, Anulación, Bostezo, Canto Mortal y, por
   * último, lo que se acaba en cada lado (Reflejo, Pantalla de Luz, Velo Aurora, Neblina, Velo Sagrado, Viento Afín).
   */
  private endOfTurn(draft: BattleDraft): void {
    draft.setField('endingTurn', draft.turn);
    const alive = (): BattlerRef[] => draft.activeRefs().filter((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
    const m = this.moves;
    const atk = (ref: BattlerRef) => ({ atk: m.nameOf(draft, ref), atkSide: ref.side });
    // EndOrContinueWeather: lo primero, si el clima se acaba o sigue (con su texto y su animación).
    if (draft.weather.weather !== 'none') {
      const left = draft.weather.turnsLeft === null ? null : draft.weather.turnsLeft - 1;
      if (left !== null && left <= 0) {
        draft.weather = { weather: 'none', turnsLeft: null };
        draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: 'none' });
        applyWeatherForms(draft, this.catalog);
      } else {
        const going = WEATHER_CONTINUES[draft.weather.weather];
        draft.weather = { ...draft.weather, turnsLeft: left };
        const first = draft.activeRefs()[0];
        if (going) draft.message(going.text, {});
        if (going?.anim && first) draft.anim(first, going.anim);
      }
    }
    const weather = m.abilities.weather(draft);
    // Clima (Funda, Gafas Protectoras y las habilidades de arena/nieve lo evitan)
    for (const ref of alive()) {
      const mon = draft.pokemon(ref)!;
      const types = m.typesOf(mon, draft, ref);
      const max = mon.stats.hp;
      const ab = m.abilityOf(draft, ref);
      if (ab === 'overcoat' || m.items.info(mon)?.effect === 'safety_goggles') continue;
      if (weather === 'sandstorm' && !types.some((t) => t === 'rock' || t === 'ground' || t === 'steel') && !['sand_veil', 'sand_rush', 'sand_force'].includes(ab)) {
        m.indirect(draft, ref, Math.max(1, Math.floor(max / 16)));
        draft.message('buffeted_by_sandstorm', m.who(draft, ref));
      } else if (weather === 'hail' && !types.includes('ice') && !['ice_body', 'snow_cloak'].includes(ab)) {
        m.indirect(draft, ref, Math.max(1, Math.floor(max / 16)));
        draft.message('pelted_by_hail', m.who(draft, ref));
      }
    }
    // HandleEndTurnAffection: con 4 corazones o más, un 20 % de las veces se cura solo el estado.
    for (const ref of alive()) {
      const mon = draft.pokemon(ref)!;
      const cured = AFFECTION_CURE_TEXT[mon.status.kind];
      if (!cured || m.affection(draft, ref) < 4 || this.random.nextInt(100) >= 20) continue;
      draft.message(cured, atk(ref));
      const status = mon.status.kind;
      draft.updatePokemon(ref.side, mon.uid, { status: { kind: 'none' } });
      if (status !== 'none') draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: ref, status });
    }
    // Premonición / Deseo Oculto y Deseo, por posición (también las que se han quedado vacías).
    const places = (['player', 'opponent'] as const).flatMap((side) => (draft.isDouble ? [0, 1] : [0]).map((slot) => ({ side, slot })));
    for (const ref of places) {
      const key = `future:${refKey(ref)}`;
      const left = draft.fieldNum(key);
      if (left > 0) {
        if (left > 1) draft.setField(key, left - 1);
        else {
          const moveId = String(draft.field[`${key}:move`] ?? '');
          const user = String(draft.field[`${key}:user`] ?? '');
          for (const k of [key, `${key}:move`, `${key}:user`]) draft.setField(k, undefined);
          // Si en ese sitio ya no hay nadie, va al de al lado.
          const other = draft.isDouble ? { side: ref.side, slot: 1 - ref.slot } : ref;
          const at = [ref, other].find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0);
          if (at) m.futureAttack(draft, at, user, moveId);
        }
      }
      const wish = `wish:${refKey(ref)}`;
      const wishLeft = draft.fieldNum(wish);
      if (wishLeft > 0) {
        if (wishLeft > 1) draft.setField(wish, wishLeft - 1);
        else {
          const hp = draft.fieldNum(`${wish}:hp`) || Math.floor((draft.pokemon(ref)?.stats.hp ?? 0) / 2);
          const name = String(draft.field[`${wish}:name`] ?? '');
          for (const k of [wish, `${wish}:hp`, `${wish}:name`]) draft.setField(k, undefined);
          const mon = draft.pokemon(ref);
          if (mon && mon.currentHp > 0 && mon.currentHp < mon.stats.hp) {
            draft.anim(ref, 'wish');
            draft.message('STRINGID_PKMNWISHCAMETRUE', { buff1: name });
            m.heal(draft, ref, hp);
            draft.message('STRINGID_PKMNREGAINEDHEALTH', { def: m.nameOf(draft, ref), defSide: ref.side });
          }
        }
      }
    }
    this.moves.fieldEffects.endOfTurn(draft);
    // El mar de fuego de los Votos: 1/8 a los que no son de tipo Fuego.
    for (const ref of alive()) {
      const mon = draft.pokemon(ref)!;
      if (draft.fieldNum(`seaOfFire:${ref.side}`) <= 0 || m.typesOf(mon, draft, ref).includes('fire') || m.abilityOf(draft, ref) === 'magic_guard') continue;
      draft.message('STRINGID_HURTBYTHESEAOFFIRE', atk(ref));
      m.indirect(draft, ref, Math.max(1, m.fraction(draft, ref, mon.stats.hp / 8)));
    }
    this.checkFaints(draft);
    if (draft.over) return;
    // Campo de Hierba: 1/16 a los que pisan el suelo.
    if (m.terrain(draft) === 'grassy') {
      for (const ref of alive()) {
        const mon = draft.pokemon(ref)!;
        if (!m.grounded(draft, ref) || mon.currentHp === mon.stats.hp || draft.num(ref, 'healBlock') > 0) continue;
        draft.anim(ref, 'simple_heal');
        draft.message('STRINGID_GRASSYTERRAINHEALS', atk(ref));
        m.heal(draft, ref, m.fraction(draft, ref, mon.stats.hp / 16));
      }
    }
    // Objetos (Restos, Lodo Negro, orbes…) y bayas pendientes.
    for (const ref of alive()) {
      const mon = draft.pokemon(ref)!;
      m.items.endOfTurn(draft, ref, {
        heal: (n) => m.heal(draft, ref, m.fraction(draft, ref, n), false, true),
        hurt: (n) => m.indirect(draft, ref, n),
        status: (kind) => m.tryStatus(draft, ref, kind, STATUS_SOURCE, false),
        types: m.typesOf(mon, draft, ref),
        who: () => m.scr(draft, ref),
      });
      m.checkBerries(draft, ref);
    }
    // Habilidades del fin de turno (Impulso, Mudar, Hidratación, Cura Lluvia, Piel Seca, Poder Solar, Mal Sueño…).
    for (const ref of alive()) m.abilities.endOfTurn(draft, ref);
    this.checkFaints(draft);
    if (draft.over) return;
    const bigRoot = (ref: BattlerRef): number => (m.items.info(draft.pokemon(ref))?.effect === 'big_root' ? 1.3 : 1);
    for (const ref of alive()) {
      const max = draft.pokemon(ref)!.stats.hp;
      const hurt = (fraction: number): void => void m.indirect(draft, ref, Math.max(1, Math.floor(max * fraction)));
      // Acua Aro y Arraigo: 1/16.
      for (const [key, text] of [['aquaRing', 'STRINGID_AQUARINGHEAL'], ['ingrain', 'STRINGID_PKMNABSORBEDNUTRIENTS']] as const) {
        const mon = draft.pokemon(ref)!;
        if (draft.num(ref, key) > 0 && mon.currentHp > 0 && mon.currentHp < max) {
          draft.anim(ref, key === 'ingrain' ? 'ingrain' : 'aqua_ring');
          draft.message(text, atk(ref));
          m.heal(draft, ref, m.fraction(draft, ref, (max / 16) * bigRoot(ref)));
        }
      }
      // Drenadoras: 1/8 para el que está en el sitio de quien la plantó.
      const seeder = draft.vol(ref, 'leechSeedBy');
      if (typeof seeder === 'string') {
        const to = draft.refOf(seeder);
        if (to && (draft.pokemon(to)?.currentHp ?? 0) > 0) {
          draft.anim(ref, 'leech_seed', { from: to });
          const dealt = m.indirect(draft, ref, Math.max(1, Math.floor(max / 8)));
          draft.message('STRINGID_PKMNSAPPEDBYLEECHSEED', m.scr(draft, ref));
          m.heal(draft, to, Math.floor(dealt * bigRoot(to)));
        }
      }
      // Estados (quemadura 1/16 desde la 7.ª generación, veneno 1/8, tóxico n/16)
      const current = draft.pokemon(ref)!;
      if (current.currentHp === 0) continue;
      const status = current.status;
      if (status.kind === 'burn' || status.kind === 'frostbite') {
        draft.message(status.kind === 'burn' ? 'hurt_by_burn' : 'hurt_by_frostbite', m.who(draft, ref));
        draft.anim(ref, status.kind);
        // B_BURN_DAMAGE: 1/8 de la 2.ª a la 6.ª generación.
        const burn = gen(this.catalog, 'burnDamage');
        hurt(burn === 1 || burn >= 7 ? 1 / 16 : 1 / 8);
      } else if ((status.kind === 'poison' || status.kind === 'toxic') && m.abilityOf(draft, ref) === 'poison_heal') {
        // Antídoto: el veneno le cura 1/8.
        if (current.currentHp < max) {
          m.abilities.popup(draft, ref);
          draft.anim(ref, 'poison');
          draft.anim(ref, 'simple_heal');
          m.heal(draft, ref, m.fraction(draft, ref, max / 8));
          draft.message('STRINGID_POISONHEALHPUP', atk(ref));
        }
      } else if (status.kind === 'poison') {
        draft.message('hurt_by_poison', m.who(draft, ref));
        draft.anim(ref, 'poison');
        hurt(1 / 8);
      } else if (status.kind === 'toxic') {
        const counter = Math.min(15, status.counter + 1);
        draft.updatePokemon(ref.side, current.uid, { status: { kind: 'toxic', counter } });
        draft.message('hurt_by_poison', m.who(draft, ref));
        draft.anim(ref, 'poison');
        m.indirect(draft, ref, Math.max(1, Math.floor((max * counter) / 16)));
      }
      if ((draft.pokemon(ref)?.currentHp ?? 0) === 0) continue;
      // Pesadilla (mientras duerme) y Maldición: 1/4.
      if (draft.num(ref, 'nightmare') > 0) {
        if (draft.pokemon(ref)!.status.kind === 'sleep') {
          draft.message('STRINGID_PKMNLOCKEDINNIGHTMARE', atk(ref));
          draft.anim(ref, 'nightmare');
          hurt(1 / 4);
        } else draft.setVol(ref, 'nightmare', undefined);
      }
      if ((draft.pokemon(ref)?.currentHp ?? 0) > 0 && draft.num(ref, 'cursed') > 0) {
        draft.message('STRINGID_PKMNAFFLICTEDBYCURSE', atk(ref));
        draft.anim(ref, 'curse');
        hurt(1 / 4);
      }
      // Atadura y compañía: 1/8 (1/6 con Banda Atadura) mientras dure; luego se suelta.
      const wrap = draft.num(ref, 'wrapTurns');
      if ((draft.pokemon(ref)?.currentHp ?? 0) > 0 && wrap > 0) {
        const name = String(draft.vol(ref, 'wrapMove') ?? '');
        if (wrap - 1 <= 0) {
          m.clearWrap(draft, ref);
          draft.message('STRINGID_PKMNFREEDFROM', { ...atk(ref), buff1: name });
        } else {
          draft.setVol(ref, 'wrapTurns', wrap - 1);
          const by = draft.vol(ref, 'wrapBy');
          const band = typeof by === 'string' && m.items.info(draft.pokemon(draft.refOf(by) ?? ref))?.effect === 'binding_band';
          const move = [...this.catalog.moves.values()].find((x) => x.name === name)?.id;
          draft.anim(ref, 'trapped', move ? { move } : {});
          draft.message('STRINGID_PKMNHURTBY', { ...atk(ref), buff1: name });
          hurt(gen(this.catalog, 'bindingDamage') >= 6 ? (band ? 1 / 6 : 1 / 8) : band ? 1 / 8 : 1 / 16);
        }
      }
    }
    // Pulpoceración (-1 Def. y Def. Esp.), Salazón (1/8; 1/4 a Agua y Acero) y Bomba Caramelo (-1 Velocidad).
    for (const ref of alive()) {
      if (draft.num(ref, 'octolock') > 0) {
        const by = draft.vol(ref, 'trappedBy');
        if (typeof by === 'string' && draft.refOf(by)) {
          m.changeStat(draft, ref, 'defense', -1);
          m.changeStat(draft, ref, 'spDefense', -1);
        } else draft.setVol(ref, 'octolock', undefined);
      }
      if (draft.num(ref, 'saltCure') > 0 && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
        const mon = draft.pokemon(ref)!;
        const types = m.typesOf(mon, draft, ref);
        draft.anim(ref, 'salt_cure');
        m.indirect(draft, ref, Math.max(1, Math.floor(mon.stats.hp / ((types.includes('water') || types.includes('steel') ? 4 : 8) * (gen(this.catalog, 'saltCureDamage') >= CHAMPIONS ? 2 : 1)))));
        draft.message('STRINGID_TARGETISHURTBYSALTCURE', { ...atk(ref), buff1: this.catalog.moves.get('salt_cure')?.name ?? 'Salt Cure' });
      }
      const syrup = draft.num(ref, 'syrupBomb');
      if (syrup > 0 && (draft.pokemon(ref)?.currentHp ?? 0) > 0) {
        draft.setVol(ref, 'syrupBomb', syrup - 1 || undefined);
        m.changeStat(draft, ref, 'speed', -1);
      }
    }
    this.checkFaints(draft);
    if (draft.over) return;
    this.endTurnLocks(draft, alive());
    // Contadores: Mofa, Otra Vez, Anulación, Levitón, Fijar Blanco, Bostezo y Canto Mortal.
    const countdown = (ref: BattlerRef, key: string, ended: () => void): void => {
      const n = draft.num(ref, key);
      if (n <= 0) return;
      if (n - 1 <= 0) {
        draft.setVol(ref, key, undefined);
        ended();
      } else draft.setVol(ref, key, n - 1);
    };
    for (const ref of alive()) {
      countdown(ref, 'taunt', () => draft.message('STRINGID_PKMNSHOOKOFFTHETAUNT', m.scr(draft, ref)));
      // Otra Vez también se acaba si a ese movimiento no le quedan PP.
      const encoreMove = draft.vol(ref, 'encoreMove');
      if (draft.num(ref, 'encore') > 0 && !draft.pokemon(ref)!.moves.some((s) => s.moveId === encoreMove && s.pp > 0)) draft.setVol(ref, 'encore', 1);
      countdown(ref, 'encore', () => {
        draft.setVol(ref, 'encoreMove', undefined);
        draft.message('STRINGID_PKMNENCOREENDED', m.scr(draft, ref));
      });
      countdown(ref, 'disable', () => {
        draft.setVol(ref, 'disableMove', undefined);
        draft.message('STRINGID_PKMNMOVEDISABLEDNOMORE', m.scr(draft, ref));
      });
      countdown(ref, 'magnetRise', () => {});
      countdown(ref, 'telekinesis', () => draft.message('STRINGID_TELEKINESISENDS', atk(ref)));
      countdown(ref, 'embargo', () => draft.message('STRINGID_EMBARGOENDS', atk(ref)));
      countdown(ref, 'lockOn', () => {});
      countdown(ref, 'laserFocus', () => {});
      countdown(ref, 'healBlock', () => draft.message('STRINGID_HEALBLOCKEDNOMORE', m.scr(draft, ref)));
      countdown(ref, 'throatChop', () => draft.message('STRINGID_THROATCHOPENDS', atk(ref)));
      countdown(ref, 'yawn', () => {
        if (draft.pokemon(ref)?.status.kind === 'none') m.tryStatus(draft, ref, 'sleep', STATUS_SOURCE, false);
      });
      const perish = draft.num(ref, 'perish');
      if (perish > 0) {
        draft.setVol(ref, 'perish', perish - 1);
        draft.message('STRINGID_PKMNPERISHCOUNTFELL', { ...atk(ref), buff1: String(perish - 1) });
        if (perish - 1 === 0) m.dealDamage(draft, ref, draft.pokemon(ref)!.currentHp, 1, false);
      }
    }
    // Lo que se acaba en cada lado.
    for (const side of ['player', 'opponent'] as const) {
      const c = draft.conditions[side];
      const next = { ...c };
      const team = { atk: '', atkSide: side, def: '', defSide: side };
      const wear = (key: 'reflectTurns' | 'lightScreenTurns' | 'auroraVeilTurns' | 'mistTurns' | 'safeguardTurns' | 'tailwindTurns', text: string, buff1 = ''): void => {
        const n = c[key] ?? 0;
        if (n <= 0 || n === PERMANENT) return;
        next[key] = n - 1;
        if (n - 1 === 0) draft.message(text, { ...team, buff1 });
      };
      wear('reflectTurns', 'STRINGID_REFLECTWOREOFF');
      wear('lightScreenTurns', 'STRINGID_LIGHTSCREENWOREOFF');
      wear('auroraVeilTurns', 'STRINGID_AURORAVEILWOREOFF');
      wear('mistTurns', 'STRINGID_PKMNSXWOREOFF', this.catalog.moves.get('mist')?.name ?? 'Mist');
      wear('safeguardTurns', 'STRINGID_PKMNSAFEGUARDEXPIRED');
      wear('tailwindTurns', 'STRINGID_TAILWINDENDS');
      draft.conditions[side] = next;
      const chant = draft.fieldNum(`luckyChant:${side}`);
      if (chant > 0) {
        draft.setField(`luckyChant:${side}`, chant - 1 || undefined);
        if (chant - 1 === 0) draft.message('STRINGID_LUCKYCHANTENDS', team);
      }
      // Lo que dejan los Votos combinados.
      for (const [key, gone] of [['rainbow', 'STRINGID_THERAINBOWDISAPPEARED'], ['seaOfFire', 'STRINGID_THESEAOFFIREDISAPPEARED'], ['swamp', 'STRINGID_THESWAMPDISAPPEARED']] as const) {
        const left = draft.fieldNum(`${key}:${side}`);
        if (left <= 0 || left === PERMANENT) continue;
        draft.setField(`${key}:${side}`, left - 1 || undefined);
        if (left === 1) draft.message(gone, team);
      }
    }
    // Lo que dura en el campo: Espacio Raro, Zona Extraña, Zona Mágica, Gravedad, Chapoteo Lodo, Hidrochorro,
    // Cerrojo Feérico y el campo (Eléctrico, Hierba, Niebla, Psíquico).
    const fieldTimers: [string, string | null][] = [
      ['trickRoom', 'STRINGID_TRICKROOMENDS'], ['wonderRoom', 'STRINGID_WONDERROOMENDS'], ['magicRoom', 'STRINGID_MAGICROOMENDS'],
      ['gravity', 'STRINGID_GRAVITYENDS'], ['mudSport', 'STRINGID_MUDSPORTENDS'], ['waterSport', 'STRINGID_WATERSPORTENDS'], ['fairyLock', null],
    ];
    for (const [key, text] of fieldTimers) {
      const n = draft.fieldNum(key);
      if (n <= 0 || n === PERMANENT_TERRAIN) continue;
      draft.setField(key, n - 1 || undefined);
      if (n - 1 === 0 && text) draft.message(text, {});
    }
    const terrainTurns = draft.fieldNum('terrainTurns');
    if (terrainTurns > 0) {
      if (terrainTurns - 1 === 0) m.clearTerrain(draft);
      else if (terrainTurns < PERMANENT_TERRAIN) draft.setField('terrainTurns', terrainTurns - 1);
    }
    this.moves.items.look(draft);
    m.abilities.onFieldChange(draft);
    // Lo que dura un turno (retroceso, Protección, Aguante, Refuerzo, los golpes recibidos…).
    const PER_TURN = [
      'hitThisTurn', 'physicalTaken', 'specialTaken', 'enduring', 'helpingHand', 'roosting', 'switchingOut', 'rolledPower',
      'protectMethod', 'magicCoat', 'snatch', 'electrified', 'meFirst', 'shellTrapHit', 'beakBlast', 'chargedUp', 'usedItem', 'fusionBoost', 'roundBoost',
      'consumedThisTurn', 'pranksterBoost',
    ];
    for (const ref of draft.activeRefs()) {
      const b = draft.battler(ref);
      if (!b) continue;
      for (const key of PER_TURN) draft.setVol(ref, key, undefined);
      const after = draft.battler(ref)!;
      draft.updateBattler(ref, {
        volatiles: after.volatiles.filter((v) => v !== 'flinch' && v !== 'protect'),
        turnsOnField: after.turnsOnField + 1,
      });
    }
    this.moves.gimmicks.endOfTurn(draft);
    // HandleEndTurnFormChange: Modo Daruma, Agrupamiento, Escudo Limitado, Banco y Mutapetito.
    for (const ref of draft.activeRefs()) this.moves.forms.endOfTurn(draft, ref);
    draft.setField('endedTurn', draft.turn);
    draft.emit({ type: 'battle.turn_ended', battleId: draft.id, turn: draft.turn });
  }

  /**
   * THIRD_EVENT_BLOCK_UPROAR, FIRST_EVENT_BLOCK_THRASH y Ausente al final del turno: el Alboroto que sigue o se acaba (y, hasta la
   * 4.ª, despierta a todos), la cuenta de Golpe y Enfado de antes de la 5.ª y el turno que Ausente descansaba entonces.
   */
  private endTurnLocks(draft: BattleDraft, refs: readonly BattlerRef[]): void {
    const m = this.moves;
    for (const ref of refs) {
      if (draft.vol(ref, 'uproaring') !== undefined) {
        if (gen(this.catalog, 'uproar') < 5) for (const other of refs) if (draft.pokemon(other)?.status.kind === 'sleep' && m.wokenByUproar(draft, other)) m.wakeInUproar(draft, other);
        const left = draft.num(ref, 'lockTurns') - 1;
        draft.setVol(ref, 'lockTurns', left > 0 ? left : undefined);
        if (left <= 0) for (const key of ['lockMove', 'uproaring']) draft.setVol(ref, key, undefined);
        draft.message(left > 0 ? 'STRINGID_PKMNMAKINGUPROAR' : 'STRINGID_PKMNCALMEDDOWN', { atk: m.nameOf(draft, ref), atkSide: ref.side });
      }
      if (draft.num(ref, 'rampage') > 0 && gen(this.catalog, 'rampageConfusion') < 5) {
        const left = draft.num(ref, 'lockTurns') - 1;
        if (left <= 0) m.endRampage(draft, ref, true);
        else draft.setVol(ref, 'lockTurns', left);
      }
      if (gen(this.catalog, 'truant') < 5 && m.abilityOf(draft, ref) === 'truant') draft.setVol(ref, 'truant', draft.num(ref, 'truant') > 0 ? undefined : 1);
    }
  }

  /** Procesa debilitados: experiencia, fin de combate o cambios forzosos. */
  private checkFaints(draft: BattleDraft): void {
    if (this.offerCatch(draft)) return;
    for (const ref of draft.activeRefs()) {
      const mon = draft.pokemon(ref);
      const battler = draft.battler(ref);
      if (!mon || !battler || mon.currentHp > 0) continue;
      // Antes de deshacer la Transformación: con la 3.ª y la 4.ª se gana lo de la especie copiada.
      const rewards = this.copiedRewards(draft, ref.side, mon, 'transformBattleRewards');
      draft.emit({ type: 'battle.pokemon_fainted', battleId: draft.id, at: ref, pokemonUid: mon.uid });
      draft.message('fainted', this.moves.who(draft, ref));
      draft.setField(`faintedAtEnd:${refKey(ref)}`, draft.fieldNum('endingTurn') === draft.turn ? 1 : undefined);
      releaseCommander(draft, this.moves, ref);
      draft.active[ref.side][ref.slot] = null;
      this.moves.restoreOriginal(draft, ref.side, mon.uid);
      // Represalia: el turno siguiente pega el doble.
      draft.setField(`faintedTurn:${ref.side}`, draft.turn);
      // Receptor / Reacción Química: el aliado copia su habilidad.
      const ally = draft.isDouble ? { side: ref.side, slot: 1 - ref.slot } : null;
      const fainted = String(mon.abilityId);
      if (ally && (draft.pokemon(ally)?.currentHp ?? 0) > 0 && ['receiver', 'power_of_alchemy'].includes(this.moves.abilityOf(draft, ally)) && !['trace', 'receiver', 'power_of_alchemy', 'wonder_guard', 'imposter', 'illusion'].includes(fainted)) {
        this.moves.abilities.popup(draft, ally);
        this.moves.abilities.set(draft, ally, fainted);
        draft.message('STRINGID_RECEIVERABILITYTAKEOVER', { ...this.moves.scr(draft, ally), scrAbility: this.moves.abilities.name(fainted) });
      }
      this.moves.abilities.onAnyFaint(draft);
      this.moves.gimmicks.undoDynamax(draft, ref.side, mon.uid);
      revertForm(draft, this.catalog, ref.side, mon.uid, 'faint');
      slidesOnFaint(draft, ref);
      if (ref.side === 'opponent') this.awardExperience(draft, mon, rewards ?? undefined);
    }
    this.moves.abilities.clearPrimalWeather(draft);
    // B_MULTI_BATTLE_WHITEOUT: hasta la 3.ª, con compañero se pierde en cuanto caen los del jugador.
    const owners = draft.side('player').trainerB ? draft.side('player').owners : undefined;
    const alone = !!owners && gen(this.catalog, 'multiBattleWhiteout') < 4 && !draft.parties.player.some((p, i) => owners[i] === 0 && canBattle(p));
    if (draft.ableCount('player') === 0 || alone) return this.finish(draft, { kind: 'lose' });
    if (draft.ableCount('opponent') === 0) return this.finish(draft, { kind: 'win' });
  }

  /**
   * La especie de verdad de un transformado (volatiles.transformedMonSpecies), si es la que cuenta para la experiencia o el ratio de
   * captura: en la 3.ª y la 4.ª contaba la copiada (B_TRANSFORM_BATTLE_REWARDS y B_TRANSFORM_CATCH_RATE).
   */
  private copiedRewards(draft: BattleDraft, side: BattlerRef['side'], mon: PokemonData, rule: 'transformBattleRewards' | 'transformCatchRate'): Species | null {
    const saved = draft.field[`original:${side}:${mon.uid}`];
    if (typeof saved !== 'string' || [3, 4].includes(gen(this.catalog, rule))) return null;
    return this.catalog.species.get((JSON.parse(saved) as { speciesId: string }).speciesId) ?? null;
  }

  /**
   * FAINTED_EFFECTS_BLOCK_VICTORY_CATCH: el último salvaje, a punto de debilitarse, se queda con 1 PS y se pregunta si se
   * le lanza una Poké Ball (fase awaiting_catch).
   */
  private offerCatch(draft: BattleDraft): boolean {
    if (draft.over || draft.kind !== 'wild' || draft.fieldNum('catchAfterWin') === 0 || draft.ableCount('player') === 0 || draft.ableCount('opponent') > 0) return false;
    const refs = draft.activeRefs('opponent').filter((r) => draft.battler(r) && draft.pokemon(r));
    const ref = refs[refs.length - 1];
    const wild = ref ? draft.pokemon(ref) : null;
    if (!ref || !wild || refs.length > 1) return false;
    draft.updatePokemon('opponent', wild.uid, { currentHp: 1 });
    draft.phase = 'awaiting_catch';
    draft.message('STRINGID_VICTORYCATCH', { B_DEF_NAME: this.moves.nameOf(draft, ref) });
    draft.emit({ type: 'battle.catch_offer', battleId: draft.id });
    return true;
  }

  /** Tras ganar, lanza una bola al salvaje debilitado, o no (`battle.catchAfterWin*`). */
  submitCatch(state: BattleState, ballId: ItemId | null): Result<BattleTransition> {
    if (state.phase !== 'awaiting_catch') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    const ball = ballId === null ? undefined : this.catalog.items.get(ballId);
    if (ball && ball.effect.kind !== 'poke_ball') return err(domainError('battle.illegal_action', 'Eso no es una Poké Ball'));
    const draft = this.draftOf({ ...state, phase: 'resolving_turn' });
    const ref = draft.activeRefs('opponent').find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0) ?? OPPONENT;
    const wild = draft.pokemon(ref);
    const species = wild ? this.catalog.species.get(wild.speciesId) : undefined;
    const sure = draft.fieldNum('catchAfterWin') > 1;
    draft.setField('catchAfterWin', undefined);
    const actor = draft.activeRefs('player').find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0) ?? PLAYER;
    if (ball && wild && species && this.throwAt(draft, ball, wild, species, species.catchRate, ref, actor, sure)) return ok({ state: draft.toState(), events: draft.events });
    if (wild) draft.updatePokemon('opponent', wild.uid, { currentHp: 0 });
    this.checkFaints(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  /** Tras los debilitados, decide cómo sigue: acaba el combate, se pide relevo o empieza otro turno. */
  private advance(draft: BattleDraft): void {
    // ESTILO CAMBIO (individuales contra entrenador): antes de que el rival saque al siguiente, si el del jugador sigue
    // en pie y tiene otro que puede luchar, se le pregunta si cambia (STRINGID_ENEMYABOUTTOSWITCHPKMN).
    const foeRef: BattlerRef = { side: 'opponent', slot: 0 };
    if (!draft.isDouble && draft.kind === 'trainer' && draft.fieldNum('shiftStyle') > 0 && draft.fieldNum('aiPlays') === 0 && !draft.battler(foeRef)) {
      const mine = draft.pokemon({ side: 'player', slot: 0 });
      const bench = draft.parties.player.some((p) => canBattle(p) && !draft.active.player.some((b) => b?.pokemonUid === p.uid));
      const chosen = this.ai.chooseReplacement(draft, foeRef);
      const next = (chosen ? draft.pokemonByUid('opponent', chosen) : null) ?? draft.parties.opponent.find((p) => canBattle(p));
      if (next && mine && mine.currentHp > 0 && bench) {
        draft.setField('shiftNext', String(next.uid));
        // Se anuncia con el aspecto con el que va a salir.
        const disguise = illusionTarget(draft, OPPONENT, next);
        draft.phase = 'awaiting_shift';
        draft.turn++;
        draft.emit({ type: 'battle.shift_offer', battleId: draft.id, pokemon: disguise ? disguisedAs(next, disguise) : next });
        return;
      }
    }
    this.refill(draft, true);
    if (this.emptyPlayerSlot(draft) !== null) {
      draft.phase = 'awaiting_replacement';
      draft.turn++;
      draft.emit({ type: 'battle.awaiting_replacement', battleId: draft.id, side: 'player' });
      return;
    }
    draft.turn++;
    this.awaitActions(draft);
  }

  /** Saca a otro en cada hueco que no cubre el jugador: los del rival (`foes`), los de su compañero y, si juega la IA, también los suyos. */
  private refill(draft: BattleDraft, foes: boolean): void {
    // El rival entrenador saca al siguiente en cuanto se debilita el suyo (en dobles, uno por hueco).
    const slots = !foes ? [] : draft.isDouble ? [0, 1] : [0];
    for (const slot of slots) {
      const ref: BattlerRef = { side: 'opponent', slot };
      if (draft.battler(ref)) continue;
      // Con dos entrenadores, cada uno saca a los suyos en su hueco (sText_Trainer2SentOutPkmn).
      const owners = draft.side('opponent').owners;
      // La IA elige el que mejor encaja contra los del jugador (GetMostSuitableMonToSwitchInto).
      const chosen = this.ai.chooseReplacement(draft, ref);
      const next = (chosen ? draft.pokemonByUid('opponent', chosen) : null) ?? draft.parties.opponent.find((p, i) => canBattle(p) && (!owners || owners[i] === slot) && !draft.active.opponent.some((b) => b?.pokemonUid === p.uid));
      if (!next) continue;
      const trainer = owners && slot === 1 ? draft.side('opponent').trainerB : draft.side('opponent').trainer;
      draft.message('trainer_sent_out', { trainer: trainer?.name ?? '', trainerClass: trainer?.trainerClass ?? '', pokemon: this.moves.entryName(draft, ref, next) });
      this.sendOut(draft, ref, next.uid);
    }
    // El compañero saca al siguiente de los suyos en su hueco (como un entrenador rival).
    const playerSide = draft.side('player');
    if (playerSide.trainerB && playerSide.owners && !draft.battler({ side: 'player', slot: 1 })) {
      const ref: BattlerRef = { side: 'player', slot: 1 };
      const chosen = this.ai.chooseReplacement(draft, ref);
      const next = (chosen ? draft.pokemonByUid('player', chosen) : null) ?? draft.parties.player.find((p, i) => canBattle(p) && playerSide.owners?.[i] === 1 && !draft.active.player.some((b) => b?.pokemonUid === p.uid));
      if (next) {
        draft.message('trainer_sent_out', { trainer: playerSide.trainerB.name, trainerClass: playerSide.trainerB.trainerClass, pokemon: this.moves.entryName(draft, ref, next) });
        this.sendOut(draft, ref, next.uid);
      }
    }
    if (draft.fieldNum('aiPlays') > 0) {
      for (let slot = this.emptyPlayerSlot(draft); slot !== null; slot = this.emptyPlayerSlot(draft)) {
        const ref: BattlerRef = { side: 'player', slot };
        const uid = this.ai.chooseReplacement(draft, ref) ?? draft.parties.player.find((p) => canBattle(p) && !draft.active.player.some((b) => b?.pokemonUid === p.uid))?.uid;
        if (!uid) break;
        this.sendOut(draft, ref, uid);
      }
    }
  }

  /** Deja el combate esperando las acciones del turno siguiente. */
  private awaitActions(draft: BattleDraft): void {
    // Antes del primer turno, los entrenadores pueden decir algo (y ya no lo repiten).
    if (draft.turn <= 1) slidesAtStart(draft);
    draft.phase = 'awaiting_actions';
    draft.acted.clear();
    for (const r of draft.activeRefs()) if (draft.num(r, 'quashed') > 0) draft.setVol(r, 'quashed', undefined);
    const first = draft.activeRefs('player').find((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0) ?? PLAYER;
    draft.emit({ type: 'battle.awaiting_action', battleId: draft.id, actor: first, turn: draft.turn });
  }

  /** Sale al campo ese Pokémon (y se va el que hubiera), con todo lo que pasa al entrar. */
  private sendOut(draft: BattleDraft, ref: BattlerRef, uid: PokemonUid, batonPass = false): void {
    // Palacio: el que entra con la mitad de PS o menos (y despierto) usa ya su segundo estilo.
    const palaceMon = draft.pokemonByUid(ref.side, uid);
    if (draft.rules?.palace && palaceMon && palaceMon.currentHp > 0 && palaceMon.currentHp <= Math.floor(palaceMon.stats.hp / 2) && palaceMon.status.kind !== 'sleep') draft.setField(`palaceLow:${uid}`, 1);
    const previous = draft.battler(ref);
    if (previous && previous.pokemonUid !== uid) {
      draft.emit({ type: 'battle.pokemon_withdrawn', battleId: draft.id, at: ref, pokemonUid: previous.pokemonUid });
      // Tóxico vuelve a contar desde 1 al cambiar.
      const prevMon = draft.pokemonByUid(ref.side, previous.pokemonUid);
      if (prevMon?.status.kind === 'toxic') draft.updatePokemon(ref.side, prevMon.uid, { status: { kind: 'toxic', counter: 0 } });
      this.moves.gimmicks.undoDynamax(draft, ref.side, previous.pokemonUid);
      revertForm(draft, this.catalog, ref.side, previous.pokemonUid, 'battle_switch_out');
      // Transformación y Mimético solo duran en el campo; Cura Natural y Regeneración al retirarse.
      this.moves.abilities.onExit(draft, ref);
      this.moves.restoreOriginal(draft, ref.side, previous.pokemonUid);
      if (this.moves.abilities.raw(draft, ref) === 'neutralizing_gas' && draft.pokemonByUid(ref.side, previous.pokemonUid)?.currentHp) draft.message('STRINGID_NEUTRALIZINGGASOVER', {});
    }
    // Lo que los demás tenían por él (Mal de Ojo, Atracción, Atadura) se acaba.
    this.moves.forgetBattler(draft, ref, batonPass);
    releaseCommander(draft, this.moves, ref);
    draft.active[ref.side][ref.slot] = freshBattler(uid);
    // Hasta la 4.ª, Ausente avanza al acabar el turno: el que sale antes de eso se prepara para no perder su primer turno. En la
    // 3.ª, el que sustituye a uno que ha caído al final del turno sí lo pierde (Cmd_switchineffects).
    if (gen(this.catalog, 'truant') < 5 && this.moves.abilities.raw(draft, ref) === 'truant') {
      const pending = draft.phase === 'resolving_turn' && draft.fieldNum('endedTurn') !== draft.turn;
      if (pending !== (gen(this.catalog, 'truant') === 3 && !pending && draft.fieldNum(`faintedAtEnd:${refKey(ref)}`) > 0)) draft.setVol(ref, 'truant', 1);
    }
    putOnIllusion(draft, ref);
    const mon = draft.pokemonByUid(ref.side, uid);
    if (mon) draft.emit({ type: 'battle.pokemon_sent_out', battleId: draft.id, at: ref, pokemon: mon });
    draft.recordParticipation();
    // El hueco estaba vacío: sale en lugar de uno que ha caído.
    if (!previous) slidesOnReplacement(draft, ref);
    // Arena: un enfrentamiento nuevo cuando los dos tienen ya a su Pokémon en el campo.
    if (draft.rules?.arena && draft.activeRefs('player').every((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0) && draft.activeRefs('opponent').every((r) => (draft.pokemon(r)?.currentHp ?? 0) > 0)) this.arenaMatchup(draft);
    applyWeatherForms(draft, this.catalog);
    // Deseo Cura / Danza Lunar: el que entra en su sitio sale curado (y con los PP, Danza Lunar).
    const wish = draft.fieldNum(`healingWish:${refKey(ref)}`);
    const entering = draft.pokemon(ref);
    // Desde la 8.ª, Deseo Cura espera a uno que lo necesite.
    const needsIt = !!entering && (entering.currentHp < entering.stats.hp || entering.status.kind !== 'none');
    if (wish > 0 && entering && (needsIt || gen(this.catalog, 'healingWishSwitch') < 8)) {
      draft.setField(`healingWish:${refKey(ref)}`, undefined);
      draft.message(wish === 3 ? 'STRINGID_ZMOVEHPTRAP' : 'STRINGID_HEALINGWISHCAMETRUE', this.moves.scr(draft, ref));
      draft.anim(ref, 'wish');
      this.moves.heal(draft, ref, entering.stats.hp);
      // El efecto Z solo cura los PS.
      if (wish !== 3) draft.updatePokemon(ref.side, entering.uid, {
        status: { kind: 'none' },
        ...(wish === 2 ? { moves: entering.moves.map((m) => ({ ...m, pp: maxPp(this.catalog.moves.get(m.moveId) ?? { pp: m.pp }, m.ppUps) })) } : {}),
      });
      if (wish !== 3) draft.message('STRINGID_HEALINGWISHHEALED', this.moves.scr(draft, ref));
    }
    this.moves.entryHazards(draft, ref);
    // ABILITYEFFECT_SWITCH_IN_FORM_CHANGE (Agrupamiento, Escudo Limitado) y Teracambio.
    this.moves.forms.onSwitchIn(draft, ref);
    this.moves.abilities.clearPrimalWeather(draft);
    this.switchInEffects(draft, [ref]);
    // Al salir con pocos PS o con un estado, sus bayas actúan en seguida.
    this.moves.checkBerries(draft, ref);
  }

  /** Acaba el combate con ese resultado y deshace lo que solo duraba en él. */
  private finish(draft: BattleDraft, outcome: NonNullable<BattleState['outcome']>): void {
    // B_TOXIC_REVERSAL: el veneno grave se queda en normal al acabar.
    if (gen(this.catalog, 'toxicReversal') >= 5) for (const p of draft.parties.player) if (p.status.kind === 'toxic') draft.updatePokemon('player', p.uid, { status: { kind: 'poison' } });
    for (const side of ['player', 'opponent'] as const) for (const p of draft.parties[side]) {
      this.moves.gimmicks.undoDynamax(draft, side, p.uid);
      this.moves.restoreOriginal(draft, side, p.uid);
    }
    revertAllForms(draft, this.catalog);
    this.settleItems(draft);
    this.recalculate(draft);
    draft.phase = 'finished';
    draft.outcome = outcome;
    draft.emit({ type: 'battle.ended', battleId: draft.id, outcome });
  }

  /** TryRestoreHeldItems: lo que se han quitado o tirado durante el combate vuelve a su dueño. */
  private settleItems(draft: BattleDraft): void {
    for (const side of ['player', 'opponent'] as const) {
      for (const mon of [...draft.parties[side]]) {
        const knocked = draft.field[`knockedOff:${side}:${mon.uid}`];
        const borrowed = draft.field[`borrowed:${mon.uid}`];
        const lost = draft.field[`lost:${mon.uid}`];
        if (typeof knocked === 'string') draft.updatePokemon(side, mon.uid, { heldItemId: knocked });
        else if (typeof lost === 'string') draft.updatePokemon(side, mon.uid, { heldItemId: lost });
        else if (typeof borrowed === 'string' && String(mon.heldItemId) === borrowed) draft.updatePokemon(side, mon.uid, { heldItemId: null });
      }
    }
  }

  /** B_RECALCULATE_STATS: desde la 5.ª, los puntos de esfuerzo ganados se notan al acabar el combate y no al subir de nivel. */
  private recalculate(draft: BattleDraft): void {
    if (gen(this.catalog, 'recalculateStats') < 5) return;
    for (const mon of [...draft.parties.player]) {
      const species = draft.fieldNum(`trained:${mon.uid}`) > 0 ? this.catalog.species.get(mon.speciesId) : undefined;
      if (!species) continue;
      const stats = monStats(species, mon);
      draft.updatePokemon('player', mon.uid, { stats, currentHp: mon.currentHp === 0 ? 0 : Math.max(1, mon.currentHp + stats.hp - mon.stats.hp) });
    }
  }

  // ------------------------------------------------------------ experiencia

  /** La experiencia y los puntos de esfuerzo de vencer (o capturar) a uno. `real`: la especie que cuenta, si no es la que parece. */
  private awardExperience(draft: BattleDraft, defeated: PokemonData, real?: Species): void {
    // BattleTypeAllowsExp: en la Colina Entrenador y el Frente Batalla no se gana experiencia.
    if (draft.fieldNum('facility') > 0 || draft.fieldNum('aiPlays') > 0) return;
    const species = real ?? this.catalog.species.get(defeated.speciesId);
    if (!species) return;
    // Los del compañero no ganan experiencia (no son del jugador).
    const owners = draft.side('player').trainerB ? draft.side('player').owners : undefined;
    const mine = (uid: PokemonUid): boolean => !owners || owners[draft.parties.player.findIndex((p) => p.uid === uid)] === 0;
    const participants = (draft.participants[defeated.uid] ?? []).filter((uid) => (draft.pokemonByUid('player', uid)?.currentHp ?? 0) > 0 && mine(uid));
    // Repartir Exp. (I_EXP_SHARE_ITEM Gen 5, B_SPLIT_EXP Gen 6+): los que lo llevan y no han luchado reciben la mitad.
    // Con `expShare.teamFlag`, todos.
    const team = draft.fieldNum('expShareTeam') > 0;
    const holds = (p: PokemonData): boolean => this.moves.items.info(p)?.effect === 'exp_share';
    const able = draft.parties.player.filter((p) => p.currentHp > 0 && !p.isEgg && mine(p.uid));
    const sharers = able.filter((p) => !participants.includes(p.uid) && (team || holds(p))).map((p) => p.uid);
    const cap: ExpCap = { level: draft.fieldNum('levelCap') || 100, gain: (draft.field['expCapGain'] ?? 'normal') as ExpCap['gain'], more: draft.fieldNum('expCapMore') > 0 };
    const pokerus = feature(this.catalog, 'pokerus.enabled');
    const evLimit = draft.field['evCap'] === undefined ? undefined : draft.fieldNum('evCap');
    const allSharers = able.filter((p) => team || holds(p)).map((p) => p.uid);
    let teamTold = false;
    // Primero los que han luchado y luego los demás, por su sitio en el equipo.
    for (const uid of [...able.filter((p) => participants.includes(p.uid)).map((p) => p.uid), ...sharers]) {
      const mon = draft.pokemonByUid('player', uid);
      if (!mon) continue;
      draft.setField(`trained:${uid}`, 1);
      const evs = addEffortValues(mon.evs, effortGain(species.evYield, mon.heldItemId ? this.catalog.items.get(mon.heldItemId) : undefined, pokerus && !!mon.pokerus), evLimit, evsPerStat(this.catalog));
      // B_MAX_LEVEL_EV_GAINS: al nivel 100 aún gana EV.
      if (mon.level >= 100) {
        if (gen(this.catalog, 'maxLevelEvGains') >= 5) draft.updatePokemon('player', uid, { evs });
        continue;
      }
      // ApplyExperienceMultipliers: Huevo Suerte, intercambiado y Amuleto Experiencia (×1,5 cada uno); sin evolucionar pasado su
      // nivel y mucho afecto (×4915/4096). B_TRAINER_EXP_MULTIPLIER Gen 8+: ya no hay ×1,5 contra entrenadores.
      const traded = draft.playerTrainerId !== undefined && !!mon.originalTrainer && mon.originalTrainer.id !== draft.playerTrainerId;
      const own = this.catalog.species.get(mon.speciesId);
      const late = gen(this.catalog, 'unevolvedExpMultiplier') >= 6 && !!own?.evolutions.some((e) => e.method.kind === 'level' && e.method.level <= mon.level);
      let amount = experienceGain({
        baseExpYield: species.baseExpYield, defeatedLevel: defeated.level, receiverLevel: mon.level, shared: sharers.includes(uid), scaled: ![1, 2, 3, 4, 6].includes(gen(this.catalog, 'scaledExp')),
        // Hasta la 6.ª, ×1,5 contra entrenadores; hasta la 5.ª, se reparte entre los que han luchado y los que llevan Repartir Experiencia.
        trainer: draft.kind === 'trainer' && gen(this.catalog, 'trainerExpMultiplier') < 7,
        ...(gen(this.catalog, 'splitExp') < 6 ? { split: { fought: participants.includes(uid) ? participants.length : 0, sharers: allSharers.length, holds: allSharers.includes(uid) } } : {}), cap: (exp) => cappedExp(mon.level, exp, cap),
        boosts: (this.moves.items.info(mon)?.effect === 'lucky_egg' ? 1 : 0) + (traded ? 1 : 0) + draft.fieldNum('expCharm'),
        smallBoosts: (late ? 1 : 0) + (affectionHearts(mon.friendship) >= 4 ? 1 : 0),
      });
      if (cap.gain === 'none' && own) amount = mon.level >= cap.level ? 0 : Math.min(amount, expForLevel(own.growthRate, cap.level) - mon.experience);
      const expAfter = mon.experience + amount;
      draft.updatePokemon('player', uid, { experience: expAfter, evs });
      const silent = team && sharers.includes(uid) && !holds(mon);
      draft.emit({ type: 'battle.exp_gained', battleId: draft.id, pokemonUid: uid, amount, expBefore: mon.experience, expAfter, ...(silent ? { message: teamTold ? 'none' as const : 'team' as const } : {}) });
      teamTold ||= silent;
      this.levelUp(draft, uid);
    }
  }

  /** Sube los niveles que le dé la experiencia, con sus características y movimientos. */
  private levelUp(draft: BattleDraft, uid: PokemonUid): void {
    const mon = draft.pokemonByUid('player', uid);
    const species = mon ? this.catalog.species.get(mon.speciesId) : undefined;
    if (!mon || !species) return;
    const newLevel = levelForExp(species.growthRate, mon.experience);
    if (newLevel <= mon.level) return;

    const plain = monStats(species, { ...mon, level: newLevel });
    const stats = activeGimmickOf(draft, 'player', uid) === 'dynamax' ? withDynamaxHp({ ...mon, stats: plain }).stats : plain;
    const hpGain = stats.hp - mon.stats.hp;
    let moves: MoveSlot[] = [...mon.moves];
    // B_LEVEL_UP_NOTIFICATION: desde la 9.ª, si sube varios niveles de golpe se dice una sola vez.
    const once = gen(this.catalog, 'levelUpNotification') >= 9;
    if (once) draft.emit({ type: 'battle.level_up', battleId: draft.id, pokemonUid: uid, newLevel });
    for (let level = mon.level + 1; level <= newLevel; level++) {
      if (!once) draft.emit({ type: 'battle.level_up', battleId: draft.id, pokemonUid: uid, newLevel: level });
      for (const learn of species.levelUpMoves.filter((m) => m.level === level)) {
        if (moves.some((m) => m.moveId === learn.moveId)) continue;
        const move = this.catalog.moves.get(learn.moveId);
        if (moves.length < MAX_MOVES && move) {
          moves = [...moves, { moveId: learn.moveId, pp: maxPp(move, 0), ppUps: 0 }];
          draft.message('learned_move', { pokemon: mon.nickname ?? species.name, move: move.name });
        } else {
          draft.emit({ type: 'battle.move_learn_prompt', battleId: draft.id, pokemonUid: uid, moveId: learn.moveId });
        }
      }
    }
    draft.updatePokemon('player', uid, {
      level: newLevel,
      stats,
      currentHp: mon.currentHp === 0 ? 0 : Math.min(stats.hp, mon.currentHp + hpGain),
      moves,
    });
  }
}

