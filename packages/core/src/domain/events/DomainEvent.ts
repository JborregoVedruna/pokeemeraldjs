import type { BattleAction, BattleId, BattleOutcome, BattlerRef, BattleState, SideId } from '../battle/BattleTypes';
import type { Weather } from '../battle/Weather';
import type { ItemId } from '../items/Item';
import type { InventoryData } from '../items/Inventory';
import type { PlayerStateData } from '../player/PlayerState';
import type { MoveId } from '../pokemon/Move';
import type { PokemonData, PokemonUid } from '../pokemon/PokemonInstance';
import type { BattleStat } from '../pokemon/Stats';
import type { MajorStatusKind } from '../pokemon/StatusCondition';
import type { Direction } from '../world/Direction';
import type { TilePositionData } from '../world/TilePosition';
import type { EncounterMethod, MapId } from '../world/WorldMap';

/**
 * Eventos de dominio. Son el único canal por el que el núcleo comunica
 * cambios hacia fuera (Phaser los anima; la UI de Astro los refleja).
 * Todos son datos planos serializables.
 */
/** Animaciones generales del combate (las que no son de un movimiento). */
export type BattleAnim =
  | 'z_move' | 'sleep' | 'freeze' | 'paralysis' | 'poison' | 'burn' | 'frostbite' | 'confusion' | 'infatuation' | 'nightmare' | 'curse' | 'leech_seed' | 'trapped' | 'ingrain' | 'aqua_ring' | 'wish'
  | 'simple_heal' | 'held_item' | 'held_berry' | 'item_steal' | 'item_knockoff' | 'snatch' | 'focus_punch' | 'shell_trap' | 'beak_blast' | 'salt_cure' | 'syrup_bomb' | 'protected' | 'hung_on' | 'affection' | 'smoke_ball'
  | 'mon_scared' | 'ghost_get_out' | 'safari_watching' | 'safari_angry' | 'safari_eating'
  | 'rain' | 'sun' | 'sandstorm' | 'hail' | 'snow' | 'strong_winds'
  // Lo que ya está puesto al empezar el combate.
  | 'trick_room' | 'magic_room' | 'wonder_room' | 'tailwind' | 'rainbow' | 'sea_of_fire' | 'swamp' | 'totem_flare';
/** Animación de un cambio de forma en combate. */
export type FormChangeAnim = 'mega' | 'primal' | 'ultra_burst' | 'dynamax' | 'tera' | 'illusion_off';

export type DomainEvent = OverworldEvent | BattleEvent | GameEvent;
export type DomainEventType = DomainEvent['type'];
export type DomainEventOf<T extends DomainEventType> = Extract<DomainEvent, { type: T }>;

// ---------- Overworld ----------
export type OverworldEvent =
  | { readonly type: 'player.turned'; readonly facing: Direction }
  /** frames/still: paso forzado por la casilla (corriente, hielo…) con su duración y sin animar los pies. */
  | { readonly type: 'player.moved'; readonly from: TilePositionData; readonly to: TilePositionData; readonly facing: Direction; readonly running: boolean; readonly frames?: number; readonly still?: boolean; /** Dando vueltas (PlayerGoSpin). */ readonly spin?: true }
  | { readonly type: 'player.blocked'; readonly at: TilePositionData; readonly facing: Direction }
  | { readonly type: 'player.jumped_ledge'; readonly from: TilePositionData; readonly to: TilePositionData; readonly facing: Direction }
  /** Empieza o deja de hacer Surf saltando a/desde el agua. */
  | { readonly type: 'player.surf_mounted'; readonly from: TilePositionData; readonly to: TilePositionData; readonly facing: Direction }
  | { readonly type: 'player.surf_dismounted'; readonly from: TilePositionData; readonly to: TilePositionData; readonly facing: Direction }
  /** Resbala por una cuesta de barro (o rueda cuesta abajo en el Camino Bici). */
  | { readonly type: 'player.slid'; readonly from: TilePositionData; readonly to: TilePositionData; readonly facing: Direction }
  /** Sube o baja de la bici (Carrera o Acrobática). */
  | { readonly type: 'player.bike_changed'; readonly mode: 'walk' | 'mach_bike' | 'acro_bike' }
  /** Un objeto empujado con Fuerza. */
  | { readonly type: 'object.pushed'; readonly localId: number; readonly from: TilePositionData; readonly to: TilePositionData; readonly direction: Direction }
  | { readonly type: 'map.changed'; readonly from: MapId; readonly to: MapId; readonly position: TilePositionData; readonly facing: Direction; readonly via: 'warp' | 'connection' | 'load' }
  | { readonly type: 'encounter.triggered'; readonly mapId: MapId; readonly method: EncounterMethod; readonly speciesId: string; readonly level: number }
  | { readonly type: 'script.triggered'; readonly mapId: MapId; readonly scriptId: string; readonly source: 'interact' | 'coord' | 'sign'; readonly localId?: number; /** Objeto escondido que se recoge. */ readonly hiddenItem?: { readonly item: string; readonly quantity: number; readonly flag: string } }
  | { readonly type: 'script.finished'; readonly scriptId: string }
  | { readonly type: 'script.unsupported'; readonly op: string; readonly detail: string }
  | { readonly type: 'trainer.spotted'; readonly mapId: MapId; readonly trainerId: string; readonly localId: number };

// ---------- Combate ----------
export type BattleEvent =
  | { readonly type: 'battle.started'; readonly battleId: BattleId; readonly state: BattleState }
  | { readonly type: 'battle.awaiting_action'; readonly battleId: BattleId; readonly actor: BattlerRef; readonly turn: number }
  | { readonly type: 'battle.awaiting_replacement'; readonly battleId: BattleId; readonly side: 'player' }
  /** Plegaria Vital del jugador: elige a qué debilitado revive (lo aplica BattleEngine.revive). */
  | { readonly type: 'battle.revive_choice'; readonly battleId: BattleId; readonly at: BattlerRef }
  /** BattleScript_HandleFaintedMonSingles con ESTILO CAMBIO: el rival va a sacar a este. */
  | { readonly type: 'battle.catch_offer'; readonly battleId: BattleId }
  | { readonly type: 'battle.shift_offer'; readonly battleId: BattleId; readonly pokemon: PokemonData }
  | { readonly type: 'battle.action_rejected'; readonly battleId: BattleId; readonly action: BattleAction; readonly reason: string }
  | { readonly type: 'battle.pokemon_sent_out'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemon: PokemonData; /** Cómo se le ve, si lleva puesta una Ilusión. */ readonly shown?: PokemonData }
  | { readonly type: 'battle.pokemon_withdrawn'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemonUid: PokemonUid }
  | { readonly type: 'battle.move_used'; readonly battleId: BattleId; readonly user: BattlerRef; readonly moveId: MoveId; readonly targets: readonly BattlerRef[] }
  /**
   * La animación del movimiento (attackanimation), una por golpe y solo si acierta. `turn`, gAnimMoveTurn: qué golpe es, o
   * el turno de los que tardan dos.
   */
  | {
    readonly type: 'battle.move_animation'; readonly battleId: BattleId; readonly user: BattlerRef; readonly target: BattlerRef; readonly moveId: MoveId; readonly turn: number;
    readonly damage: number; readonly power: number; readonly moveType: string; readonly category: 'physical' | 'special' | 'status'; readonly weather: Weather; readonly friendship: number;
  }
  | { readonly type: 'battle.move_missed'; readonly battleId: BattleId; readonly user: BattlerRef; readonly target: BattlerRef }
  /** Arena Batalla: el juicio (por categoría, para el jugador: 2 gana, 1 empata, 0 pierde) y el marcador. */
  | { readonly type: 'battle.arena_judgment'; readonly battleId: BattleId; readonly categories: readonly number[]; readonly playerScore: number; readonly opponentScore: number; readonly playerMon: string; readonly opponentMon: string }
  | { readonly type: 'battle.damage_dealt'; readonly battleId: BattleId; readonly target: BattlerRef; readonly amount: number; readonly hpBefore: number; readonly hpAfter: number; readonly maxHp: number; readonly effectiveness: number; readonly critical: boolean }
  | { readonly type: 'battle.healed'; readonly battleId: BattleId; readonly target: BattlerRef; readonly hpBefore: number; readonly hpAfter: number; readonly maxHp: number; /** Con su texto propio ('X recuperó PS'): objetos de la mochila. El resto lleva su mensaje aparte. */ readonly announce?: boolean }
  | { readonly type: 'battle.stat_changed'; readonly battleId: BattleId; readonly target: BattlerRef; readonly stat: BattleStat; readonly delta: number; readonly newStage: number; /** Objeto que la ha subido (bayas, Seguro Debilidad…). */ readonly item?: string }
  | { readonly type: 'battle.status_applied'; readonly battleId: BattleId; readonly target: BattlerRef; readonly status: MajorStatusKind }
  | { readonly type: 'battle.status_cured'; readonly battleId: BattleId; readonly target: BattlerRef; readonly status: MajorStatusKind }
  | { readonly type: 'battle.weather_changed'; readonly battleId: BattleId; readonly weather: Weather; /** Sin su texto (el motor pone otro). */ readonly silent?: boolean }
  /** Cambio de forma en combate (Predicción de Castform…): `pokemon` ya con la forma nueva. */
  | { readonly type: 'battle.form_changed'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemon: PokemonData; /** Sin el texto "¡X se transformó!" (Transformación lleva el suyo). */ readonly silent?: boolean; /** Animación propia (B_ANIM_MEGA_EVOLUTION, _PRIMAL_REVERSION, _ULTRA_BURST…). */ readonly anim?: FormChangeAnim; /** Teracristalización: su teratipo. */ readonly teraType?: string }
  /**
   * Una animación general sobre un combatiente (B_ANIM_ZMOVE_ACTIVATE, un estado que le hace daño, el objeto que usa…). `from`:
   * el otro que participa (a quien le quitan el objeto, el de las Drenadoras); `move`: el movimiento que la causa (Atadura).
   */
  /** El profesor habla durante el combate (PrintOakTextWithMainBgDarkened): el fondo se oscurece menos el recuadro de `light`. */
  | { readonly type: 'battle.coach'; readonly battleId: BattleId; readonly lines: readonly { readonly key: string; readonly light?: BattlerRef }[] }
  /** El entrenador de ese puesto entra en escena, dice algo y se va (trainer_slide.c). */
  | { readonly type: 'battle.trainer_slide'; readonly battleId: BattleId; readonly at: BattlerRef; readonly text: string }
  /** El fantasma enseña quién es (B_ANIM_SILPH_SCOPED). */
  | { readonly type: 'battle.ghost_unveiled'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemon: PokemonData }
  | { readonly type: 'battle.general_anim'; readonly battleId: BattleId; readonly at: BattlerRef; readonly anim: BattleAnim; readonly from?: BattlerRef; readonly move?: string; readonly item?: string }
  /** Recuadro de la habilidad (B_ABILITY_POP_UP): "<pokemon>'s" y el nombre de la habilidad. */
  | { readonly type: 'battle.ability_popup'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemon: string; readonly ability: string }
  /** Cambio Banda: los dos del lado se cambian de sitio. */
  | { readonly type: 'battle.ally_switched'; readonly battleId: BattleId; readonly side: SideId }
  /** Campo Eléctrico, de Hierba, de Niebla o Psíquico (o 'none' al acabarse). */
  | { readonly type: 'battle.terrain_changed'; readonly battleId: BattleId; readonly terrain: string }
  /** Vuelo, Excavar, Buceo…: el Pokémon desaparece (hidden) o vuelve a verse. */
  | { readonly type: 'battle.semi_invulnerable'; readonly battleId: BattleId; readonly at: BattlerRef; readonly hidden: boolean }
  /** Sustituto: aparece (active) o se rompe/desaparece el muñeco. */
  | { readonly type: 'battle.substitute'; readonly battleId: BattleId; readonly at: BattlerRef; readonly active: boolean }
  | { readonly type: 'battle.ability_activated'; readonly battleId: BattleId; readonly at: BattlerRef; readonly abilityId: string }
  | { readonly type: 'battle.pokemon_fainted'; readonly battleId: BattleId; readonly at: BattlerRef; readonly pokemonUid: PokemonUid }
  | { readonly type: 'battle.exp_gained'; readonly battleId: BattleId; readonly pokemonUid: PokemonUid; readonly amount: number; readonly expBefore: number; readonly expAfter: number; /** `team`: "el resto del equipo…", una sola vez; `none`: sin mensaje. */ readonly message?: 'team' | 'none' }
  | { readonly type: 'battle.level_up'; readonly battleId: BattleId; readonly pokemonUid: PokemonUid; readonly newLevel: number }
  | { readonly type: 'battle.move_learn_prompt'; readonly battleId: BattleId; readonly pokemonUid: PokemonUid; readonly moveId: MoveId }
  | { readonly type: 'battle.pokeblock_thrown'; readonly battleId: BattleId; /** Una roca en vez de comida. */ readonly rock?: true; readonly color: number }
  | { readonly type: 'battle.capture_attempted'; readonly battleId: BattleId; readonly ballId: ItemId; readonly shakes: number; readonly success: boolean; /** Captura crítica: la bola salta de lado a lado y se agita una vez. */ readonly critical?: boolean; /** El entrenador la aparta de un golpe (BALL_TRAINER_BLOCK). */ readonly blocked?: boolean; /** Apartada y perdida (B_TRY_CATCH_TRAINER_BALL, hasta la 3.ª generación). */ readonly spent?: true }
  /** Un salvaje capturado: la ficha de la Pokédex, el mote y si entra en el equipo (BattleScript_SuccessBallThrow). */
  | { readonly type: 'battle.caught'; readonly battleId: BattleId; readonly pokemonUid: PokemonUid }
  | { readonly type: 'battle.escape_attempted'; readonly battleId: BattleId; readonly success: boolean }
  | { readonly type: 'battle.message'; readonly battleId: BattleId; readonly key: string; readonly params: Readonly<Record<string, string | number>> }
  | { readonly type: 'battle.turn_ended'; readonly battleId: BattleId; readonly turn: number }
  | { readonly type: 'battle.ended'; readonly battleId: BattleId; readonly outcome: BattleOutcome };

// ---------- Partida / UI ----------
export type GameEvent =
  | { readonly type: 'game.saved'; readonly slot: string; readonly savedAt: string }
  | { readonly type: 'game.loaded'; readonly slot: string; readonly player: PlayerStateData }
  | { readonly type: 'game.new_game'; readonly player: PlayerStateData }
  | { readonly type: 'party.changed'; readonly party: readonly PokemonData[] }
  | { readonly type: 'inventory.changed'; readonly itemId: ItemId; readonly quantity: number; readonly inventory: InventoryData }
  | { readonly type: 'save.deleted'; readonly slot: string }
  | { readonly type: 'save.imported'; readonly slot: string }
  | { readonly type: 'player.updated'; readonly player: PlayerStateData }
  | { readonly type: 'item.used'; readonly itemId: ItemId; readonly targetUid: PokemonUid | null; readonly context: 'field' | 'battle' }
  | { readonly type: 'menu.opened'; readonly menu: GameMenu }
  | { readonly type: 'menu.closed'; readonly menu: GameMenu }
  | { readonly type: 'game.error'; readonly code: string; readonly message: string };

export type GameMenu = 'start' | 'party' | 'bag' | 'pokedex' | 'save' | 'options' | 'trainer_card';
