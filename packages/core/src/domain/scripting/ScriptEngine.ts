import { activeSafari, enterSafari, leaveSafari } from '../safari/SafariZones';
import type { BringPickRequest } from '../battle/BringPick';
import type { BattleOpening } from '../battle/BattleOpening';
import { moreOrder, moreSpecial } from './MoreOrders';
import { readGift, type GiftDetails } from './GiftMon';
import { fieldMoveExists } from '../world/FieldInteraction';
import { feature, featureNumber } from '../config/Features';
import { chooseVoice, type SpeechChoice } from '../config/SpeechColors';
import type { DemoBattleConfig } from '../battle/DemoBattle';
import { isPokeNewsActive } from '../tv/TvNews';
import { feederAt, flavorRelation } from '../pokeblock/Pokeblock';
import { isMiragePresent } from '../world/Mirage';
import { lapPuzzleStep } from '../world/LapPuzzle';
import { DEFAULT_SIZE_RECORD, compareSize, formatSizeRecord, monSize } from '../pokemon/SizeRecord';
import { cardBadges, trainerStars } from '../player/TrainerCard';
import type { SpecialAction } from './SpecialActions';
import type { PokedexSummary } from '../pokedex/Pokedex';
import { PlayerState } from '../player/PlayerState';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Direction } from '../world/Direction';
import { initialFacingOf, npcMovementOf, type NpcMovement } from '../world/NpcMovement';
import { directionTo } from '../world/Follower';
import { parseMovementStep, type MovementStep } from './Movement';
import type { ScriptArg, ScriptCommand, ScriptData } from './ScriptData';
import { formatScriptText } from './ScriptText';
import { text as gameText, rawText } from '../../shared/Texts';
import { ItemId } from '../items/Item';
import { MAX_STACK } from '../items/Inventory';
import { pyramidBagFull } from '../frontier/Pyramid';
import type { RotatingNpcAction } from '../npc/RotatingNpc';
import type { TrendyPhraseAction } from '../easychat/TrendyPhrase';
import { slotMachineLuck } from '../gamecorner/SlotMachine';
import { waldaWallpaper } from '../storage/Wallpaper';

/** MAX_TOTAL_EVS (pokemon.h). */
const MAX_TOTAL_EVS = 510;
import { MAX_MONEY } from '../shop/Mart';
import { hasDecorationSpace, type DecorationData } from '../decoration/Decoration';
import { trainerFlag } from '../trainer/Trainer';
import type { MetatileChange } from '../world/WorldMap';
import * as Storage from '../storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, genderedValue, rivalNameOf, type GameConfig } from '../config/GameConfig';
import { matchCallFlag } from '../pokenav/MatchCall';
import { isReadyForRematch, rematchRowOf, shouldTryRematchBattle } from '../trainer/Rematch';

/** A quién afecta un efecto de objeto: el jugador o un objeto del mapa (local id numérico o LOCALID_*). */
export type ObjectRef = 'player' | number | string;

/** Los objetos virtuales (createvobject) van entre los del mapa con este id de más (nunca chocan con los locales). */
export const VIRTUAL_OBJECT_BASE = 1000;

/** Un sprite que cae por la pantalla y se deshace (ver GameConfig.specials.fallingSprites). */
export type FallingSprite = { readonly graphic: string; readonly x: number; readonly fromY: number; readonly toY: number; readonly pixelsPerFrame: number; readonly disintegratePixels: number; readonly disintegratePerFrame: number };

export type MessageStyle = 'default' | 'npc' | 'sign';

/** Lo que el motor pide a la aplicación. La ejecución se detiene hasta que se resuelve. */
/** Qué hace el script si el jugador gana: terminar, seguir tras el trainerbattle o saltar a otra etiqueta. */
export type TrainerBattleAfter =
  | { readonly kind: 'end' }
  | { readonly kind: 'continue' }
  /** Sigue con VAR_RESULT = resultado del combate (B_OUTCOME_WON = 1), como los combates especiales. */
  | { readonly kind: 'result' }
  | { readonly kind: 'goto'; readonly label: string };

/** fade_out_music / fade_in_music: `id` = la velocidad de fadeoutbgm / fadeinbgm (FadeOutBGM: 16 pasos de `speed` fotogramas). */
export type AudioAction = 'music' | 'default_music' | 'fade_music' | 'fade_default_music' | 'sound' | 'fanfare' | 'wait_fanfare' | 'cry' | 'wait_cry' | 'fade_out_music' | 'fade_in_music';

export type ScriptEffect =
  /** Guardería y crianza (daycare.c): special que necesita los catálogos; `resultVar` = la variable del specialvar. */
  | { readonly kind: 'daycare'; readonly action: SpecialAction; readonly resultVar: string | null }
  /** Una llamada del POKéNAV (pokenavcall). */
  | { readonly kind: 'match_call'; readonly pages: readonly string[] }
  /** setspeaker: el nombre que sale encima de lo que se diga (null: ninguno). */
  | { readonly kind: 'speaker'; readonly name: string | null }
  | {
      readonly kind: 'message';
      /** Quién lo dice, si el texto empieza por {SPEAKER …}. */
      readonly speaker?: string | null;
      readonly pages: readonly string[];
      readonly style: MessageStyle;
      readonly ask: 'none' | 'yesno';
      /** `message` (sin msgbox) no espera a A en la última página: suele ir seguido de un menú. */
      readonly waitForButton?: boolean;
    }
  | { readonly kind: 'close_message' }
  | { readonly kind: 'move'; readonly target: ObjectRef; readonly steps: readonly MovementStep[] }
  | { readonly kind: 'wait_movement' }
  | { readonly kind: 'object_visible'; readonly target: ObjectRef; readonly visible: boolean; readonly permanent: boolean; /** addobject: se crea de nuevo (lee otra vez VAR_OBJ_GFX_ID). */ readonly create?: boolean }
  | { readonly kind: 'object_position'; readonly target: ObjectRef; readonly x: number; readonly y: number; /** setobjectxyperm: la posición de aparición (no mueve al que ya está en pantalla). */ readonly perm?: boolean }
  | { readonly kind: 'object_face'; readonly target: ObjectRef; readonly direction: Direction | 'player' }
  /** createvobject (CreateVirtualObject): un objeto sin evento (el público del Domo), con su id virtual. */
  | { readonly kind: 'virtual_object'; readonly id: number; readonly graphicsId: string; readonly x: number; readonly y: number; readonly direction: Direction }
  /** Audio: música (playbgm), música del mapa (fadedefaultbgm), sonido (playse), fanfarria y gritos. */
  | { readonly kind: 'audio'; readonly action: AudioAction; readonly id: string | null }
  /** special ChangePokemonNickname: poner mote al Pokémon del equipo indicado (null = el último recibido en la caja). */
  | { readonly kind: 'nickname'; readonly mon: ChosenMon | null }
  /** trainerbattle_*: combate contra un entrenador (ya comprobado que no estaba derrotado). */
  | {
      readonly kind: 'trainer_battle';
      /** El tiempo con el que empieza, si no es el del mapa. */
      readonly weather?: string;
      readonly trainer: string;
      readonly intro: readonly string[] | null;
      readonly defeat: readonly string[] | null;
      readonly after: TrainerBattleAfter;
      /** El entrenador se gira hacia el jugador antes de hablar. */
      readonly facePlayer: boolean;
      /** trainerbattle_earlyrival: si al perder se cura y se sigue, si el profesor guía el combate y lo que dice el rival al ganar. */
      readonly earlyRival?: { readonly heals: boolean; readonly coached: boolean; readonly victory: readonly string[] | null };
      /** trainerbattle_double: combate doble (también si el entrenador es de combate doble). */
      readonly double?: boolean;
      /** multi_2_vs_2: el segundo rival y su texto de derrota. */
      readonly trainerB?: string;
      readonly defeatB?: readonly string[] | null;
      /** Con el equipo entero de cada uno, y no con tres. */
      readonly whole?: true;
      /** ai_vs_ai_battle: antes, el jugador se queda con el equipo de este entrenador. */
      readonly borrow?: string;
      /** multi_2_vs_*: el compañero del jugador (PARTNER_*). */
      readonly partner?: string;
      /** trainerbattle_rematch: se lucha contra su siguiente equipo de revancha (GetRematchTrainerId). */
      readonly rematch?: boolean;
      /** Un combate amistoso: los del jugador no pasan de este nivel, y al acabar vuelven a estar como antes. */
      readonly levelCap?: number;
      /** Combate de instalación (FacilityTrainerBattle: la Colina Entrenador): sin dinero ni desmayo al perder. */
      readonly facility?: boolean;
      /** De qué instalación es, para su transición de entrada (GetSpecialBattleTransition). */
      readonly transition?: string;
      /** Combate del Frente Batalla: el script sigue también al perder. */
      readonly frontier?: boolean;
      /** Palacio Batalla (y la Carpa de Verdanturf): los Pokémon eligen sus movimientos. */
      readonly palace?: boolean;
      /** Arena Batalla (y la Carpa de Fallarbor): tres turnos y juicio. */
      readonly arena?: boolean;
    }
  /** createmon: uno con todos sus datos, para el jugador (en ese hueco; fuera del equipo, donde quepa) o para el próximo rival salvaje. */
  | { readonly kind: 'create_mon'; readonly foe: boolean; readonly slot: number; readonly species: string; readonly level: number; readonly details: GiftDetails }
  /** setwilddoubleflag: el próximo combate salvaje es contra dos. */
  | { readonly kind: 'wild_double' }
  /** Órdenes sobre el mundo (WorldOrders.ts). */
  | { readonly kind: 'world_order'; readonly name: string; readonly args: readonly (number | string)[] }
  /** Puertas que se abren o se cierran, y esperar a que acaben. */
  | { readonly kind: 'door'; readonly doors: readonly { readonly x: number; readonly y: number }[]; readonly look: import('../../application/ports/driven/IScriptPresenterPort').DoorLook }
  | { readonly kind: 'wait_door' }
  /** `cant_see`: con esto, el entrenador cuyo guion se está mirando no ve al jugador. */
  | { readonly kind: 'cannot_see' }
  /** Un combate en pareja contra los salvajes que ha preparado `createmon`. */
  | { readonly kind: 'multi_wild'; readonly partner: string; readonly whole: boolean }
  /** pickpartymon: VAR_0x8004, el hueco del primero del equipo que vale para eso (`chooseboxmon`), o PARTY_SLOT_CANCEL. */
  | { readonly kind: 'pick_party_mon'; readonly mode: number }
  /** EnterCode: el jugador escribe un código, que queda en STR_VAR_2. */
  | { readonly kind: 'enter_code' }
  /** GetCodeFeedback: lo que da el código escrito (VAR_RESULT; 0, no es ninguno). */
  | { readonly kind: 'check_code'; readonly code: string }
  /** setstartingstatus y settotemboost: lo que tendrá puesto el próximo combate. */
  | { readonly kind: 'battle_opening'; readonly opening: BattleOpening }
  /** signmsg / normalmsg: los mensajes, con el marco de los carteles o con el normal. */
  | { readonly kind: 'sign_frame'; readonly on: boolean }
  /** bringxpicky: elegir equipo y combatir. */
  | { readonly kind: 'bring_pick'; readonly request: BringPickRequest }
  /** setmetatile (y specials que abren puertas): cambian casillas del mapa actual. */
  | { readonly kind: 'set_metatiles'; readonly tiles: readonly MetatileChange[]; readonly sound: string | null }
  /** La casilla de delante, si es una de `known`, pasa a ser `metatile`; con `flicker`, yendo y viniendo de `other`. */
  | { readonly kind: 'front_metatile'; readonly metatile: number; readonly other: number; readonly known: readonly number[]; readonly flicker?: { readonly times: number; readonly frames: number } }
  /**
   * Puzle de casillas giratorias (rotating_tile_puzzle.c): init (con el de la Casa Trampa o no), mover los objetos
   * que estén sobre las flechas del color `puzzle`, girarlos y liberar el puzle.
   */
  /** Flag según la hora (UpdateShoalTideFlag): `hours[h]` = 1 la pone; con fromOutdoors, solo si se llegó desde fuera. */
  | { readonly kind: 'hour_flag'; readonly flag: string; readonly hours: readonly number[]; readonly fromOutdoors: boolean }
  /** setdivewarp: destino fijo de Buceo (sFixedDiveWarp). */
  | { readonly kind: 'dive_warp'; readonly mapConstant: string; readonly x: number; readonly y: number }
  /** setmaplayoutindex: el mapa pasa a usar otro de sus layouts (WorldMapData.layouts). */
  | { readonly kind: 'map_layout'; readonly layout: string }
  /** `movewarp <entrada> <x> <y>`: cambia de sitio una entrada del mapa mientras se está en él. */
  | { readonly kind: 'move_warp'; readonly index: number; readonly x: number; readonly y: number }
  | { readonly kind: 'rotating_tiles'; readonly action: 'init'; readonly trickHouse: boolean }
  | { readonly kind: 'rotating_tiles'; readonly action: 'move'; readonly puzzle: number }
  | { readonly kind: 'rotating_tiles'; readonly action: 'turn' | 'free' }
  /** Menú de opciones (multichoice): la elección queda en VAR_RESULT (127 = cancelado con B). */
  /** `initial: 'keep'`: donde diga `scrollMenuStart` (el ascensor empieza en su piso). */
  | { readonly kind: 'multichoice'; readonly options: readonly string[]; readonly cancellable: boolean; /** El dibujo de la opción marcada, al lado del menú: el objeto o el Pokémon de cada una. */ readonly pictures?: MenuPictures; readonly initial: number | 'keep'; /** Su esquina y las filas que se ven a la vez (los menús que monta el guion). */ readonly anchor?: { readonly left: number; readonly top: number }; readonly visible?: number; /** Lo que devuelve cada opción (sin poner, su posición). */ readonly values?: readonly number[]; /** ShowScrollableMultichoice: la lista SCROLL_MULTI_* (su ventana y lo que la acompaña). */ readonly scrollMenu?: number }
  /** Clima: setweather lo pone en cola, doweather lo aplica, resetweather vuelve al del mapa. */
  | { readonly kind: 'weather'; readonly action: 'set' | 'apply' | 'reset'; readonly weather: string | null }
  /** setflashlevel / animateflash: oscuridad del mapa (0 = luz normal … 8 = a oscuras). */
  | { readonly kind: 'flash'; readonly level: number; readonly animate: boolean }
  /** Efecto de un movimiento de campo; `partySlot` es el Pokémon que lo usa. */
  | { readonly kind: 'field_effect'; readonly effect: FieldEffect; readonly partySlot: number; /** Sin la pose del jugador (lo hace el Pokémon que lo sigue). */ readonly noPose?: true }
  /** Encuentro salvaje especial (romper una roca con Golpe Roca…); VAR_RESULT = 1 si hay combate. */
  | { readonly kind: 'wild_encounter'; readonly method: 'rock_smash' | 'shake_tree' }
  /** showitemdescription y hideitemdescription: el objeto (null: se quita). */
  | { readonly kind: 'item_description'; readonly item: string | null }
  /** Specials de los árboles de bayas: los resuelve la aplicación con el estado del árbol. */
  | { readonly kind: 'berry_tree'; readonly action: BerryTreeAction; readonly resultVar?: string }
  /** PC de almacenamiento de Pokémon (ShowPokemonStorageSystemPC). */
  | { readonly kind: 'pokemon_storage' }
  /** PC del jugador: objetos y buzón; el de la habitación añade DECORACIÓN. */
  | { readonly kind: 'player_pc'; readonly bedroom: boolean }
  /** Abrir el POKéNAV (tutorial del MATCH CALL). */
  | { readonly kind: 'pokenav' }
  /** Mapa de la región (mapas de pared y POKéNAV). */
  | { readonly kind: 'region_map' }
  /** pokemart: tienda con esos objetos (ITEM_*), en orden. */
  /** `decor`: tienda de adornos (MART_TYPE_DECOR / _DECOR2, con los textos del dependiente de cada una). */
  | { readonly kind: 'shop'; readonly items: readonly string[]; readonly decor?: 1 | 2 }
  /** Combate que solo se mira (specials.demoBattles de la configuración). */
  | { readonly kind: 'demo_battle'; readonly demo: DemoBattleConfig }
  /** Valoración de la Pokédex del profesor (ShowPokedexRatingMessage) para tantos capturados. */
  | { readonly kind: 'pokedex_rating'; readonly caught: number }
  /** Sistema de frases (easy_chat.c): pantalla o perfil. */
  | { readonly kind: 'easy_chat'; readonly action: 'easy_chat.screen' | 'easy_chat.profile'; readonly type: number; readonly index?: number }
  /** Frase de moda (`TrendyPhrase`): la acción que el juego asocia al special. */
  | { readonly kind: 'trendy_phrase'; readonly action: TrendyPhraseAction }
  /** Televisión (tv.c): `resultVar` es la variable del specialvar (null en los special). */
  | { readonly kind: 'tv'; readonly action: SpecialAction; readonly resultVar: string | null }
  /** Bases secretas y adornos (secret_base.c, decoration.c). */
  | { readonly kind: 'secret_base'; readonly action: SpecialAction; readonly resultVar: string | null }
  /** Animación de un efecto de campo con su sonido (Poder Secreto, el PC de la base al encenderse…). */
  | { readonly kind: 'field_animation'; readonly name: string; readonly partySlot: number }
  /** Sucesos diarios pendientes (dotimebasedevents). */
  | { readonly kind: 'time_events' }
  /** Reloj de pared: verlo o ponerlo en hora (el motor usa la hora del sistema). */
  | { readonly kind: 'wall_clock'; readonly set: boolean }
  /** finditem: recoger un objeto del suelo (y quitar la Poké Ball del mapa). */
  | { readonly kind: 'find_item'; readonly item: string; readonly quantity: number }
  | { readonly kind: 'remove_item'; readonly item: string; readonly quantity: number }
  /** additem: a la mochila sin mensaje (VAR_RESULT ya dice si cabía). */
  | { readonly kind: 'add_item'; readonly item: string; readonly quantity: number }
  /** Casillas que cambian según su metatile actual (specials.metatileRemaps); `selected` = VAR del interruptor. */
  | { readonly kind: 'metatile_remap'; readonly special: string; readonly selected: number }
  /** Elegir un Pokémon del equipo (chooseboxmon / ChoosePartyMon): VAR_0x8004 = posición o PARTY_SLOT_CANCEL. */
  /** `party`: el menú del equipo (ChoosePartyMon, ChooseContestMon); los demás, el PC (chooseboxmon). */
  | { readonly kind: 'choose_party_mon'; readonly mode: PickMode | 'party'; readonly move: string | null; /** VAR_RESULT dice si el elegido es de esa especie (checkspecies_choose). */ readonly species?: string; /** Cuántos movimientos puede recordar, en VAR_0x8005. */ readonly relearn?: boolean }
  /** Elegir la mitad del equipo para un combate con pareja (VAR_RESULT = 1 si se eligió) u olvidar la elección. */
  | { readonly kind: 'half_party'; readonly action: 'choose' | 'clear' }
  /** giverandomberry: una baya al azar entre dos (por orden de bayas), a la mochila (VAR_RESULT = cabe). */
  | { readonly kind: 'random_berry'; readonly from: string; readonly to: string }
  /** setwildbattle + dowildbattle: combate salvaje de guion (Voltorb de Nuevo Mauville…). */
  | { readonly kind: 'scripted_wild'; /** StartMarowakBattle: el fantasma. */ readonly ghost?: true; readonly species: string; readonly level: number; readonly item: string | null; readonly legendary?: true; readonly music?: string; readonly fateful?: true; /** El segundo salvaje, si el combate es doble. */ readonly second?: { readonly species: string; readonly level: number; readonly item: string | null } }
  /** dowildbattle con el salvaje ya preparado por otro (el DexNav). */
  | { readonly kind: 'prepared_wild' }
  /** CreateInGameTradePokemon: cambia el Pokémon elegido por el del intercambio; DoInGameTradeScene: la escena. */
  | { readonly kind: 'ingame_trade'; readonly trade: number; readonly mon: ChosenMon | null }
  | { readonly kind: 'trade_scene' }
  /** TryPutNameRaterShowOnTheAir: el mote anterior (STR_VAR_3) y el Pokémon (VAR_0x8004). */
  | { readonly kind: 'name_rater_show'; readonly previous: string; readonly mon: ChosenMon | null }
  /** Reto del Camino Bici: empezar, terminar (resultado en VAR_RESULT) o leer el récord. */
  | { readonly kind: 'cycling_road'; readonly action: 'begin' | 'finish' | 'record' | 'update' }
  /** Specials del anciano de Mauville (los resuelve la aplicación con su estado). */
  | { readonly kind: 'rotating_npc'; readonly action: RotatingNpcAction }
  /** Casino: jugar a la tragaperras (suerte de la máquina) o a la ruleta (mesa y tarifa especial). */
  | { readonly kind: 'slot_machine'; readonly machine: number }
  /** Cuadro del polvo de bayas (null = quitarlo) y récords del Machaca Bayas. */
  | { readonly kind: 'powder_box'; readonly amount: number | null }
  | { readonly kind: 'berry_crush_rankings' }
  /** Pantalla para escribir la frase de Walda (DoWaldaNamingScreen). */
  | { readonly kind: 'walda_naming' }
  | { readonly kind: 'roulette'; readonly table: number; readonly specialRate: boolean }
  /** setstepcallback STEP_CB_*: lo que pasa en cada paso en este mapa (suelo agrietado…). */
  | { readonly kind: 'step_callback'; readonly callback: string }
  /** showmonpic / hidemonpic: enseña enmarcado un Pokémon (con la ventana en esa casilla), o lo quita. */
  | { readonly kind: 'mon_pic'; readonly pic: { readonly species: string; readonly left: number; readonly top: number } | null }
  /** setholewarp: a dónde se cae por los agujeros; warphole: caer (map null = el de setholewarp). */
  | { readonly kind: 'hole_warp'; readonly mapConstant: string }
  | { readonly kind: 'warp_hole'; readonly mapConstant: string | null }
  /** Cuadro del dinero o de las fichas (null = quitarlo). */
  | { readonly kind: 'money_box'; readonly amount: number | null }
  | { readonly kind: 'coins_box'; readonly amount: number | null }
  /** setobjectmovementtype MOVEMENT_TYPE_FACE_*: orientación de reposo (a la que vuelve con face_original). */
  | { readonly kind: 'object_home_facing'; readonly target: ObjectRef; readonly direction: Direction; readonly movement?: NpcMovement }
  /** teleport: warpmossdeepgym (DoMossdeepGymWarp), con los objetos del mapa donde estaban y sus sonidos. */
  | { readonly kind: 'warp'; readonly mapConstant: string; readonly warpId: number | null; readonly x: number | null; readonly y: number | null; readonly teleport?: true; readonly white?: true; /** Con el efecto de una casilla especial. */ readonly effect?: 'spin'; /** Entrando por la puerta de delante. */ readonly door?: true }
  /** dofieldeffectsparkle / waitfieldeffect FLDEFF_SPARKLE. */
  | { readonly kind: 'sparkle'; readonly x: number; readonly y: number }
  | { readonly kind: 'wait_sparkle' }
  /** FldEff_PokecenterHeal: las bolas en la máquina, el monitor y la sintonía; y esperar a que acabe. */
  /** Ventana de récords de un minijuego (specials.recordBoards). */
  | { readonly kind: 'records_board'; readonly board: string }
  /** Contraseñas: escribir dos palabras (`vars`: dónde se dejan), leer el premio de unas (`words`) o quedarse con el fondo de caja que dan. */
  | { readonly kind: 'password'; readonly action: 'write' | 'check' | 'wallpaper'; readonly resultVar: string; readonly vars: readonly string[]; readonly args: readonly number[] }
  /** Partículas sobre el mapa: soltar las de un emisor, esperar a que acaben o quitar las de su grupo. */
  | { readonly kind: 'particles'; readonly action: 'play' | 'wait' | 'clear'; readonly group: string; readonly emitter: string; readonly mirrored: boolean }
  | { readonly kind: 'heal_machine'; readonly machine: string }
  /** braillemessage / braillemsgbox: el texto en braille en su ventana; con `wait`, espera A o B y la cierra. */
  | { readonly kind: 'braille'; readonly codes: readonly number[]; readonly wait: boolean }
  | { readonly kind: 'braille_close' }
  /** La flecha que dice que el cartel en braille sigue: dónde sale, o `null` si se quita. */
  | { readonly kind: 'braille_cursor'; readonly at: { readonly x: number; readonly y: number } | null }
  /** Un ciclo de casillas del mapa y las flags que lo llevan (specials.tileCycles). */
  | { readonly kind: 'tile_cycle'; readonly special: string }
  | { readonly kind: 'wait_heal_machine' }
  | { readonly kind: 'wait_button' }
  | { readonly kind: 'set_warp'; readonly mapConstant: string; readonly warpId: number | null; readonly x: number | null; readonly y: number | null }
  | { readonly kind: 'give_mon'; readonly species: string; readonly level: number ; /** giveegg: un huevo. */ readonly egg?: boolean; /** Lo demás que diga givemon: objeto, bola, naturaleza, movimientos… */ readonly details?: GiftDetails }
  | { readonly kind: 'give_item'; readonly item: string; readonly quantity: number }
  /** Elegir el Pokémon inicial entre estos (SPECIES_*). */
  | { readonly kind: 'choose_starter'; readonly species: readonly string[] }
  | { readonly kind: 'heal_party' }
  | { readonly kind: 'delay'; readonly frames: number }
  /** setobjectmovementtype MOVEMENT_TYPE_BURIED: el objeto queda escondido (enterrado) hasta que sale. */
  | { readonly kind: 'object_buried'; readonly target: ObjectRef }
  /** Reporteros de la televisión: lo resuelve el runner con el último combate (BattleSummary). */
  | { readonly kind: 'interviewers'; readonly action: SpecialAction; readonly resultVar: string }
  /** Flag al azar (GameConfig.specials.randomFlags): la pone el runner con su azar. */
  | { readonly kind: 'random_flag'; readonly flag: string; readonly chance: number }
  /** Especiales con animación o azar que hace el runner (ascensor, ordenador de la lotería, perder fans). */
  /** `resultVar`: la variable de `specialvar` (si no, cada acción deja su resultado donde lo deja el original). */
  /** Un salvaje a la vista (VisibleWildService): se acerca al jugador o empieza el combate con él. */
  | { readonly kind: 'visible_wild'; readonly op: 'approach' | 'battle'; readonly target: ObjectRef }
  /** facetogether: se miran el uno al otro. */
  | { readonly kind: 'face_each_other'; readonly one: ObjectRef; readonly two: ObjectRef }
  /** Quien sigue al jugador (FollowerService): hablar con el Pokémon, y poner, quitar o mover al personaje que lo acompaña. */
  | { readonly kind: 'follower'; readonly op: 'talk' | 'wait_emote' | 'hide' | 'npc_destroy' | 'npc_face' }
  | { readonly kind: 'follower'; readonly op: 'npc_set'; readonly target: ObjectRef; readonly flags: number; readonly script: string | null; readonly partner: string | null }
  | { readonly kind: 'follower'; readonly op: 'npc_create'; readonly graphicsId: string; readonly flags: number; readonly script: string | null; readonly partner: string | null }
  | { readonly kind: 'follower'; readonly op: 'mood'; readonly by: number }
  | { readonly kind: 'follower'; readonly op: 'npc_partner'; readonly partner: string | null }
  | { readonly kind: 'follower'; readonly op: 'npc_hide'; readonly speed: 'slow' | 'normal' | 'fast' | 'faster' }
  | { readonly kind: 'field_special'; readonly action: SpecialAction; readonly resultVar?: string; /** El argumento del comando (dofacilitytrainerbattle). */ readonly arg?: number }
  /** `challenge <función> <variable> <números…>`: los retos de combates seguidos (ChallengeService). */
  | { readonly kind: 'challenge'; readonly name: string; readonly resultVar: string | null; readonly args: readonly number[] }
  /** `athletics <función> <variable> <números…>`: las competiciones de Pokémon (AthleticsService). */
  | { readonly kind: 'athletics'; readonly name: string; readonly resultVar: string | null; readonly args: readonly number[] }
  /** `mon <función> <variable> <argumentos…>`: consultas y cambios sobre los Pokémon del jugador (MonOrders). Las constantes van por su nombre. */
  | { readonly kind: 'mon_order'; readonly name: string; readonly resultVar: string | null; readonly args: readonly (number | string)[] }
  /** `wardrobe <orden> <variable> <argumentos…>`: los accesorios y los fondos para vestir a los Pokémon (WardrobeService). */
  | { readonly kind: 'wardrobe'; readonly name: string; readonly resultVar: string | null; readonly args: readonly number[] }
  /** `voicecry <has|open|record> <variable>`: la voz con la que grita un Pokémon (si la hay, pedir el micrófono y grabarla). */
  | { readonly kind: 'voice_cry'; readonly name: string; readonly resultVar: string | null }
  /** showcontestpainting: el cuadro de un ganador (CONTEST_WINNER_*). */
  | { readonly kind: 'contest_painting'; readonly id: number }
  /** La dama de Lilycove (lady.c). */
  | { readonly kind: 'lady'; readonly action: string; readonly resultVar: string | null }
  /** El Olvida-movimientos (party_menu.c): con el Pokémon de VAR_0x8004 y el hueco de VAR_0x8005. */
  | { readonly kind: 'move_deleter'; readonly action: SpecialAction }
  /** Puertas giratorias: preparar el puzle del mapa o dibujarlo. */
  | { readonly kind: 'rotating_gate'; readonly show: boolean }
  /** ¿Hay en el equipo un Pokémon (no huevo) de ese tipo? VAR_RESULT. */
  | { readonly kind: 'party_has_type'; readonly type: string }
  /** `random N`: VAR_RESULT al azar entre 0 y N-1 (lo pone el runner con su azar). */
  | { readonly kind: 'random_result'; readonly max: number }
  /** Recordador de Movimientos: ¿hay algo que recordar? (query) o enseñar uno (teach); VAR_RESULT = sí/no. */
  | { readonly kind: 'move_relearner'; readonly action: 'query' | 'teach' }
  /** Teleférico (CableCar): la escena del viaje y la llegada a la otra estación. */
  | { readonly kind: 'cable_car'; readonly down: boolean }
  /** ShakeCamera: la cámara se mueve ±vertical/±horizontal `shakes` veces, cada `delay` fotogramas (con SE_M_STRENGTH). */
  | { readonly kind: 'camera_shake'; readonly vertical: number; readonly horizontal: number; readonly shakes: number; readonly delay: number; readonly sound?: string | null }
  /** Un objeto baja hasta la altura del jugador (specials.objectDescents). */
  | { readonly kind: 'object_descend'; readonly target: ObjectRef; readonly pixelsPerFrame: number }
  /** Un sprite cae y se deshace (specials.fallingSprites). */
  /** tryspecialevo EVO_TRIGGER_*: evoluciona el primero del equipo al que le vale (o todos). VAR_RESULT: EVO_EVENT_* o cuántos. */
  | { readonly kind: 'special_evolution'; readonly trigger: string; readonly canStop: boolean; readonly multiple: boolean }
  /** Un sonido repetido (LoopWingFlapSE): el script no lo espera. */
  | { readonly kind: 'sound_loop'; readonly sound: string; readonly times: number; readonly frames: number }
  /** Un objeto que estalla (GameConfig.field.shatters) y su espera (waitfieldeffect). */
  | { readonly kind: 'shatter'; readonly effect: string; readonly target: ObjectRef }
  | { readonly kind: 'wait_shatter' }
  | { readonly kind: 'falling_sprite'; readonly sprite: FallingSprite }
  /** fadescreen / fadescreenspeed: a negro (o a blanco) o de vuelta; `speed` = el retraso de la paleta (0 por defecto). */
  | { readonly kind: 'fade'; readonly to: 'black' | 'clear'; readonly white?: true; readonly speed?: number }
  | { readonly kind: 'wait_state' }
  | { readonly kind: 'unsupported'; readonly op: string; readonly detail: string };

/** Estado de una ejecución en curso (serializable). */
export interface ScriptRun {
  readonly stack: readonly { readonly label: string; readonly pc: number }[];
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: readonly string[];
  /** Objeto con el que se habló (para faceplayer y MSGBOX_NPC). */
  readonly triggeredBy: number | null;
  readonly done: boolean;
  /** Objeto elegido en la mochila (gSpecialVar_ItemId), p. ej. la baya a plantar. */
  readonly selectedItem?: string | null;
  /** Hacia dónde miraba el jugador al empezar el script (gSpecialVar_Facing: no cambia al girarse). */
  readonly facing?: Direction;
  /** Pokémon salvaje preparado con setwildbattle. */
  readonly scriptedWild?: { readonly species: string; readonly level: number; readonly item: string | null; readonly fateful?: true; /** El segundo salvaje, si el combate es doble. */ readonly second?: { readonly species: string; readonly level: number; readonly item: string | null } } | null;
  /** Entrenador del último trainerbattle (TRAINER_BATTLE_PARAM.opponentA: ShouldTryRematchBattle, revanchas). */
  readonly trainer?: string;
  /** La voz que ha pedido el guion con `textcolor` (solo si el juego da color a cada una). */
  readonly speech?: SpeechChoice;
  /** Texto preparado para `message 0x0` (el banco 0 del script). */
  readonly loadedText?: string;
  /** El menú que se está montando con `menuitem`: sus opciones, ya escritas, y lo que vale cada una. */
  readonly menu?: readonly { readonly text: string; readonly value: number }[];
  /** Lo que ha dejado dicho `setmultitrainerbattle`: los dos entrenadores con su texto y el compañero. */
  readonly multi?: readonly (ScriptArg | undefined)[];
}

export interface ScriptEnvironment {
  /** Solo se está mirando si el entrenador ve al jugador: cuentan los `cant_see`. */
  readonly sight?: true;
  /** El Pokémon que sigue al jugador: su hueco en el equipo y si se le ve; y dónde está cada objeto. */
  readonly follower?: { readonly index: number; readonly visible: boolean };
  /** El número de especie del salvaje a la vista con ese local id (0: no es uno). */
  readonly wildSpecies?: (target: ObjectRef) => number;
  readonly positionOf?: (target: ObjectRef) => { readonly x: number; readonly y: number } | null;
  /** Hacia dónde mira cada objeto. */
  readonly facingOf?: (target: ObjectRef) => Direction | null;
  readonly player: PlayerState;
  readonly speciesName: (speciesConstant: string) => string;
  /** Local id numérico de un LOCALID_* del mapa actual (para usarlo como valor). */
  readonly localIdOf?: (name: string) => number | undefined;
  /** Especie (SPECIES_*) del último Pokémon enviado al PC (config.vars.transferredSpecies). */
  readonly transferredSpecies?: string | null;
  /** Cuentas de la Pokédex (ScriptGetPokedexInfo, HasAllHoennMons). */
  readonly pokedex?: () => PokedexSummary;
  /** El guion del evento especial que espera al jugador (`waitingEvent`), o `null`. */
  readonly eventGift?: () => string | null;
  /** El mapa del que se viene por la última puerta. */
  readonly cameFrom?: string | null;
  /** Nombre de un objeto por su id (potion -> POTION). */
  readonly itemName?: (itemId: string) => string;
  /** Nombre de un movimiento por su id. */
  readonly moveName?: (moveId: string) => string;
  /** CopyItemNameHandlePlural: el nombre del objeto para `quantity` (su plural propio, o con "s"). */
  readonly itemNamePlural?: (itemId: string, quantity: number) => string;
  /** GetItemPocket: el bolsillo del objeto (POCKET_*: 0 objetos, 1 Balls, 2 MT/MO, 3 bayas, 4 objetos clave). */
  readonly itemPocket?: (itemId: string) => number;
  /** Resultado del último combate (B_OUTCOME_*: 1 ganado, 2 perdido, 3 empate, 4 huida, 6 huyó el rival, 7 capturado). */
  readonly battleOutcome?: number;
  /** Altura de la especie en decímetros (los récords de tamaño). */
  readonly speciesHeight?: (speciesId: string) => number;
  /** Número de especie (SPECIES_*) de un id de especie, para guardarlo en variables. */
  readonly speciesNumber?: (speciesId: string) => number;
  /** Adornos del juego (nombres, categorías y capacidad). */
  readonly decorations?: DecorationData;
  /** Nombre del movimiento que enseña una MT/MO (null si el objeto no es una). */
  readonly tmMoveName?: (itemId: string) => string | null;
}

export interface ScriptStep {
  readonly run: ScriptRun;
  readonly player: PlayerState;
  /** null = el script ha terminado. */
  readonly effect: ScriptEffect | null;
}

/** Para qué se elige un Pokémon (enum PcMonSelectionType, SELECT_PC_MON_*): quién vale en cada caso. */
export const PICK_MODES = ['normal', 'trade', 'daycare', 'move_tutor', 'move_deleter', 'relearner', 'evolution'] as const;
export type PickMode = (typeof PICK_MODES)[number];

/** Acciones que necesitan el reloj o la escena y las resuelve el runner (con `resultVar` si vienen de un specialvar). */
const RUNNER_ACTIONS: ReadonlySet<string> = new Set([
  'help.set', 'help.backup', 'help.restore', 'help.from_map',
  'recap.rest', 'phone.prepare', 'phone.box_space', 'radio.playing', 'savings.box', 'savings.move', 'savings.gift', 'savings.collect', 'items.look', 'items.choose', 'items.total', 'catch_contest.start', 'catch_contest.end', 'catch_contest.judge', 'catch_contest.entry', 'catch_contest.entered', 'catch_contest.time_left', 'catch_contest.mon_name', 'catch_contest.rename', 'party.first_able', 'player.look_state', 'player.refresh_look', 'film.play', 'map_effect.show', 'map_effect.hide', 'camera.pan_to', 'object.descend', 'machine.ride', 'machine.move', 'photos.take', 'photos.full', 'seals.count', 'seals.give', 'seals.give_random', 'seals.name', 'safari_areas.check', 'safari_areas.place', 'safari_areas.front', 'safari_areas.remove', 'safari_areas.name', 'safari_areas.customize', 'safari_areas.passed', 'safari_areas.wait', 'safari_areas.leave', 'safari_areas.news',
  'fruit_tree.look', 'fruit_tree.pick', 'party.field_poison', 'sky_battle.try', 'mining.play', 'tile_puzzle.open', 'plaque.show', 'scratch_cards.play', 'trash_cans.set', 'teleporter.housing', 'teleporter.cable', 'ferry.number', 'ferry.left_of_sailor', 'ferry.sail', 'cruise_ship.depart', 'exhibit.open', 'exhibit.close', 'trainer_tower.call', 'trainer_tower.outside_lobby', 'pokedex.mark_seen', 'dossier.unlock_note', 'dossier.set_look', 'pokedex.is_national', 'party.has_species', 'party.has_own_species', 'mon.massage', 'request.sample', 'trophies.update', 'starter_move.offer', 'starter_move.learned', 'slots.random_machine', 'starter.species', 'trainer_card.brags', 'pokedex.count', 'player.mount_bike', 'player.start_surfing', 'player.stop_surfing', 'player.fall',
  'item_ball.load', 'rock_smash.roll', 'rock_smash.item', 'dowsing.quiet', 'dowsing.update',
  'clock.week_count', 'clock.weekday', 'clock.hour', 'battle.white_out', 'music.fade_out', 'orb_effect.start', 'orb_effect.fade_out', 'camera.spawn', 'camera.place', 'camera.remove',
  'follower.update', 'follower.remove', 'event_ticket.give', 'puzzle.step_limit', 'puzzle.step_limit_show', 'hide_and_seek.above_grass', 'hide_and_seek.clear_grass',
  'scene.play', 'thin_ice.restore', 'weekly_gift.days_left', 'weekly_gift.set_received',
  'spray.last_type', 'spray.count', 'spray.first', 'spray.menu', 'spray.apply',
  'fan_club.gain_from_counter', 'game.clear', 'game.credits', 'frontier.banned_list', 'hall_of_fame.pc', 'trainer_card.photo', 'cruise.porthole', 'diploma.show', 'roamer.init', 'abnormal_weather.create', 'abnormal_weather.map_name_type', 'trainer_hill.call', 'trainer_hill.records', 'trainer_hill.battle', 'save.game', 'frontier.util', 'frontier.get_points', 'frontier.give_points', 'frontier.take_points', 'frontier.points_window', 'frontier.close_points_window', 'frontier.choose_party', 'camera.offset_for_battle', 'tower.call', 'tower.elevator_floors', 'tower.hide_reporter', 'palace.call', 'arena.call', 'factory.call', 'dome.call', 'dome.confetti', 'pike.call', 'pike.curtain', 'frontier.tutor_move_name', 'frontier.ranking_hall_show', 'frontier.ranking_hall_scroll', 'frontier.maniac_message', 'frontier.gambler_looking', 'frontier.gambler_go', 'frontier.nature_girl', 'frontier.iv_rater', 'apprentice.call', 'pyramid.call', 'pyramid.lobby_hint', 'pyramid.mons_have_items', 'pyramid.store_items', 'pyramid.choose_items', 'pyramid.toss_items', 'map.name_popup', 'tent.palace', 'tent.arena', 'tent.factory',
]);

/** Acciones de la televisión (las resuelve TvService). */
const isTvAction = (action: SpecialAction | undefined): action is SpecialAction => !!action?.startsWith('tv.');
/** ¿Es una acción de las bases secretas o de los adornos? */
const isSecretBaseAction = (action: SpecialAction | undefined): action is SpecialAction => !!action?.startsWith('secret_base.') || action === 'decoration.menu';

/** OBJ_EVENT_MON y OBJ_EVENT_MON_SHINY (include/constants/event_objects.h): gráfico de mapa de un Pokémon. */
export const OBJ_EVENT_MON = 1 << 14;
export const OBJ_EVENT_MON_SHINY = 1 << 13;

/** Acciones de la guardería y la crianza (las resuelve DaycareService). */
export const isDaycareAction = (action: SpecialAction | undefined): action is SpecialAction =>
  !!action && (action.startsWith('daycare.') || action === 'egg.hatch');

/** Acciones que solo se resuelven como consulta dentro del propio specialvar. */
const SPECIALVAR_QUERIES: ReadonlySet<SpecialAction> = new Set<SpecialAction>([
  'special_event.waiting',   'pokedex.info', 'pokedex.rated_regional', 'pokedex.rated_national', 'trainer_card.stars', 'pokedex.regional_complete', 'pokedex.national_complete', 'travel.selected', 'player.facing', 'party.has_starter',
  'party.has_pokerus', 'berry.has_any', 'berry.can_water', 'berry.has_mulch', 'berry.has_weed', 'berry.has_pests', 'trade.requested_species', 'trade.chosen_species',
  'party.count', 'party.count_non_egg', 'party.count_alive', 'party.count_alive_except_0x8004', 'money.enough_for_0x8005',
]);

/** Lo que ocupa cada letra en braille, y a cuánto del borde sale la flecha que las sigue (BrailleCursorToggle). */
const BRAILLE_WIDTH = 16;
const BRAILLE_CURSOR_X = 27;

/** Valor propio de una tabla por nombre (sin mirar el prototipo: un special llamado "toString" no cuenta). */
const ownValue = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

export type FieldEffect = 'cut_tree' | 'cut_grass' | 'rock_smash' | 'strength' | 'surf' | 'waterfall' | 'dive' | 'rock_climb' | 'defog' | 'whirlpool' | 'shake_tree';

const FIELD_EFFECTS: Readonly<Record<string, FieldEffect>> = {
  FLDEFF_USE_CUT_ON_TREE: 'cut_tree',
  FLDEFF_USE_CUT_ON_GRASS: 'cut_grass',
  FLDEFF_USE_ROCK_SMASH: 'rock_smash',
  FLDEFF_USE_STRENGTH: 'strength',
  FLDEFF_USE_SURF: 'surf',
  FLDEFF_USE_WATERFALL: 'waterfall',
  FLDEFF_USE_DIVE: 'dive',
  FLDEFF_USE_ROCK_CLIMB: 'rock_climb',
  FLDEFF_DEFOG: 'defog',
  FLDEFF_USE_WHIRLPOOL: 'whirlpool',
  FLDEFF_SHAKE_TREE: 'shake_tree',
};

export type BerryTreeAction = 'data' | 'name' | 'count' | 'choose' | 'plant' | 'pick' | 'remove' | 'water' | 'water_anim'
  | 'can_water' | 'has_mulch' | 'choose_mulch' | 'apply_mulch' | 'has_weed' | 'pull_weed' | 'has_pests';

const BERRY_ACTIONS: Partial<Record<SpecialAction, BerryTreeAction>> = {
  'berry.data': 'data', 'berry.name': 'name', 'berry.count': 'count', 'berry.choose': 'choose', 'berry.plant': 'plant',
  'berry.pick': 'pick', 'berry.remove': 'remove', 'berry.water': 'water', 'berry.water_anim': 'water_anim',
  'berry.can_water': 'can_water', 'berry.has_mulch': 'has_mulch', 'berry.choose_mulch': 'choose_mulch', 'berry.apply_mulch': 'apply_mulch',
  'berry.has_weed': 'has_weed', 'berry.pull_weed': 'pull_weed', 'berry.has_pests': 'has_pests',
};

/** Casilla "delante" del jugador para los specials de PC: arriba, o en diagonal arriba si mira de lado. */
const frontOffset = (facing: Direction): { dx: number; dy: number } =>
  facing === 'left' ? { dx: -1, dy: -1 } : facing === 'right' ? { dx: 1, dy: -1 } : facing === 'up' ? { dx: 0, dy: -1 } : { dx: 0, dy: 0 };

const SYMBOLS: Readonly<Record<string, number>> = {
  FALSE: 0, TRUE: 1, NO: 0, YES: 1, MALE: 0, FEMALE: 1,
  DIR_NONE: 0, DIR_SOUTH: 1, DIR_NORTH: 2, DIR_WEST: 3, DIR_EAST: 4,
  LOCALID_PLAYER: 255, OBJ_EVENT_ID_PLAYER: 255,
  // VAR_0x8004 = PC_MON_CHOSEN (0xFF): el Pokémon está en el PC, en VAR_MON_BOX_ID / VAR_MON_BOX_POS.
  PC_MON_CHOSEN: 0xff,
  PARTY_SIZE: 6,
  // Ningún Pokémon elegido (enum PartySlot de global.h).
  PARTY_SLOT_CANCEL: 6, PARTY_SLOT_NONE: 6,
};
/** Dirección -> DIR_* (DIR_SOUTH = 1, NORTH = 2, WEST = 3, EAST = 4). */
const DIR_VALUE: Readonly<Record<Direction, number>> = { down: 1, up: 2, left: 3, right: 4 };
const DIRECTION_OF: Readonly<Record<string, Direction>> = {
  1: 'down', 2: 'up', 3: 'left', 4: 'right', DIR_SOUTH: 'down', DIR_NORTH: 'up', DIR_WEST: 'left', DIR_EAST: 'right',
};
/** ITEM_POTION -> potion */
/** CheckBagHasSpace, con los límites de la Mochila de la Pirámide si se está dentro. */
export const fitsInBag = (player: PlayerState, itemId: ItemId, quantity: number): boolean =>
  player.inventory.quantityOf(itemId) + quantity <= MAX_STACK && !pyramidBagFull(player, String(itemId), quantity);

/** El objeto de un argumento de script (`ITEM_POTION` → `potion`). */
const itemIdOf = (arg: ScriptArg | undefined): ItemId => ItemId(String(arg ?? '').replace(/^ITEM_/, '').toLowerCase());
/** Variables temporales: no se guardan en la partida. */
export const isTempVar = (name: string): boolean => /^VAR_(RESULT|0x8\w{3}|TEMP_\w+|FACING|ITEM_ID|SPECIAL_\w+|MON_BOX_ID|MON_BOX_POS)$/.test(name);

/** PC_MON_CHOSEN (global.h): VAR_0x8004 cuando el Pokémon elegido está en el PC. */
export const PC_MON_CHOSEN = 0xff;
/** PARTY_SLOT_CANCEL: VAR_0x8004 cuando se sale sin elegir a ninguno. */
export const PARTY_SLOT_CANCEL = 6;

/** El Pokémon elegido por un script: un hueco del equipo o uno del PC (VAR_MON_BOX_ID / VAR_MON_BOX_POS). */
export type ChosenMon = { readonly area: 'party'; readonly index: number } | { readonly area: 'box'; readonly box: number; readonly index: number };

const MAX_INSTRUCTIONS = 10_000;
/** De qué es el dibujo de cada opción de un menú y quién es (por su identificador; null, ninguno). */
export interface MenuPictures {
  readonly of: 'item' | 'species';
  readonly ids: readonly (string | null)[];
}
/** DYN_MULTICHOICE_CB_SHOW_ITEM y _SHOW_PKMN: los menús que enseñan lo que se marca (por su nombre o por su número). */
const PICTURED_MENUS: Readonly<Record<string, { readonly of: MenuPictures['of']; readonly prefix: string }>> = {
  DYN_MULTICHOICE_CB_SHOW_ITEM: { of: 'item', prefix: 'ITEM_' }, 1: { of: 'item', prefix: 'ITEM_' },
  DYN_MULTICHOICE_CB_SHOW_PKMN: { of: 'species', prefix: 'SPECIES_' }, 2: { of: 'species', prefix: 'SPECIES_' },
};
/** DYN_MULTICHOICE_DEFAULT_MAX_BEFORE_SCROLL. */
const DYNAMIC_ROWS = 6;

/**
 * Intérprete de scripts de eventos de pokeemerald. Es puro: no anima, no dibuja,
 * no espera. Ejecuta comandos de control (flags, variables, saltos…) y se detiene
 * en cada efecto que necesita a la aplicación (mensajes, movimientos, warps…).
 */
/** Temporal donde `compare` deja su resultado (gComparisonResult). */
const COMPARISON_RESULT = 'COMPARISON_RESULT';

/**
 * La máquina que ejecuta los scripts de los mapas (scrcmd.c), sin dibujar: avanza hasta que necesita algo de fuera (un
 * mensaje, una pregunta, un combate) y devuelve el efecto con el estado para seguir.
 */
export class ScriptEngine {
  constructor(
    private readonly data: ScriptData,
    /** Lo propio del juego (iniciales, rival, specials que solo necesitan datos…). */
    private readonly config: GameConfig = EMPTY_GAME_CONFIG,
  ) {}

  /** La acción genérica de un special del juego (o undefined si el juego no le asocia ninguna). */
  specialAction(name: string): SpecialAction | undefined {
    return ownValue(this.config.specials.actions, name);
  }

  /** DECOR_MUDKIP_DOLL (o su número) -> mudkip_doll. */
  private decorationId(arg: ScriptArg | undefined): string {
    if (typeof arg === 'number') return this.constantName('DECOR_', arg)?.replace(/^DECOR_/, '').toLowerCase() ?? String(arg);
    return String(arg ?? '').replace(/^DECOR_/, '').toLowerCase();
  }

  private reverseConstants: Map<string, Map<number, string>> | null = null;

  /** Valor de una constante de los scripts (ITEM_*, FLAG_HIDDEN_ITEM_*…). */
  constant(name: string): number | undefined {
    return this.data.constants?.[name] ?? this.extra.get(name);
  }

  /** Los números de las especies, los objetos y los movimientos que no nombra ningún guion: los puede dejar uno en una variable. */
  private readonly extra = new Map<string, number>();
  /** Apunta el número de una constante; si los guiones ya le dan otro, vale el suyo. */
  know(name: string, value: number): void {
    if (this.data.constants?.[name] !== undefined) return;
    this.extra.set(name, value);
    this.reverseConstants = null;
  }

  /** El número de una constante de los guiones; 0 si no se conoce. */
  numberOf(name: string): number {
    return this.data.constants?.[name] ?? this.extra.get(name) ?? 0;
  }

  /** Nombre de la constante con ese prefijo y ese valor (ITEM_, 732 -> ITEM_LETTER). */
  constantName(prefix: string, value: number): string | undefined {
    if (!this.reverseConstants) {
      this.reverseConstants = new Map();
      for (const [name, v] of [...Object.entries(this.data.constants ?? {}), ...this.extra]) {
        const p = name.slice(0, name.indexOf('_') + 1);
        if (!this.reverseConstants.has(p)) this.reverseConstants.set(p, new Map());
        const byValue = this.reverseConstants.get(p)!;
        if (!byValue.has(v)) byValue.set(v, name);
      }
    }
    return this.reverseConstants.get(prefix)?.get(value);
  }

  /** ¿Existe un script con esa etiqueta? */
  has(label: string): boolean {
    return this.data.labels[label]?.kind === 'script';
  }

  /**
   * Prepara un script para ejecutarlo. `triggeredBy`: el personaje con quien se habla; `temps`: variables temporales con
   * valor de entrada.
   */
  start(label: string, triggeredBy: number | null = null, temps: Readonly<Record<string, number>> = {}): ScriptRun {
    return { stack: [{ label, pc: 0 }], temps, strVars: ['', '', ''], triggeredBy, done: !this.has(label) };
  }

  /** Respuesta a un Sí/No (o elección): queda en VAR_RESULT. */
  answer(run: ScriptRun, value: number): ScriptRun {
    return { ...run, temps: { ...run.temps, VAR_RESULT: value } };
  }

  /** Deja en VAR_RESULT la respuesta a lo que pidió el script. */
  setResult(run: ScriptRun, value: number): ScriptRun {
    return this.answer(run, value);
  }

  /** Resultados de un special resuelto fuera del intérprete (variables, STR_VAR y objeto elegido). */
  patch(run: ScriptRun, patch: { readonly temps?: Readonly<Record<string, number>>; readonly strVars?: Readonly<Record<number, string>>; readonly selectedItem?: string | null; readonly scriptedWild?: NonNullable<ScriptRun['scriptedWild']> }): ScriptRun {
    const strVars = [...run.strVars];
    for (const [i, text] of Object.entries(patch.strVars ?? {})) strVars[Number(i)] = text;
    return {
      ...run,
      temps: { ...run.temps, ...(patch.temps ?? {}) },
      strVars,
      ...(patch.selectedItem !== undefined ? { selectedItem: patch.selectedItem } : {}),
      ...(patch.scriptedWild ? { scriptedWild: patch.scriptedWild } : {}),
    };
  }

  /** Llama a otra etiqueta con un texto preparado (ScriptCall): al acabar, sigue donde estaba. */
  call(run: ScriptRun, label: string, loadedText?: string): ScriptRun {
    if (!this.has(label)) return run;
    return { ...run, stack: [...run.stack, { label, pc: 0 }], ...(loadedText !== undefined ? { loadedText } : {}) };
  }

  /** PARTNER_* llega como número (es un #define): se vuelve a su nombre, la clave de battle_partners.json (0: ninguno). */
  private partnerName(arg: ScriptArg | undefined): string | null {
    if (arg === undefined || arg === 0 || arg === 'PARTNER_NONE') return null;
    return typeof arg === 'number' ? this.constantName('PARTNER_', arg) ?? String(arg) : String(arg);
  }

  /** Tras ganar un combate de entrenador: termina, sigue o salta a la etiqueta indicada. */
  afterTrainerBattle(run: ScriptRun, after: TrainerBattleAfter): ScriptRun {
    if (after.kind === 'continue') return run;
    if (after.kind === 'result') return { ...run, temps: { ...run.temps, VAR_RESULT: 1 } };
    if (after.kind === 'end' || !this.has(after.label)) return { ...run, stack: [], done: true };
    return { ...run, stack: [...run.stack.slice(0, -1), { label: after.label, pc: 0 }], done: false };
  }

  /** Avanza hasta el siguiente efecto (o hasta el final). */
  next(run: ScriptRun, env: ScriptEnvironment): ScriptStep {
    const stack = run.stack.map((f) => ({ ...f }));
    const temps: Record<string, number> = { ...run.temps };
    const strVars = [...run.strVars];
    let player = env.player;
    const facing = run.facing ?? env.player.facing;
    let scriptedWild: { species: string; level: number; item: string | null; fateful?: true; second?: { species: string; level: number; item: string | null } } | null = run.scriptedWild ?? null;
    let lastTrainer = run.trainer;
    let { speech } = run;
    let menu = run.menu ?? [];
    let multi: readonly (ScriptArg | undefined)[] = run.multi ?? [];
    /** {SPEAKER …} al principio de un texto: quién lo dice. */
    let speaks: string | null | undefined;
    const finish = (effect: ScriptEffect | null, done = false): ScriptStep => ({
      run: {
        stack, temps, strVars, triggeredBy: run.triggeredBy, done, facing,
        ...(run.selectedItem !== undefined ? { selectedItem: run.selectedItem } : {}),
        ...(scriptedWild ? { scriptedWild } : {}),
        ...(run.loadedText !== undefined ? { loadedText: run.loadedText } : {}),
        ...(lastTrainer ? { trainer: lastTrainer } : {}),
        ...(speech ? { speech } : {}),
        ...(menu.length > 0 ? { menu } : {}),
        ...(multi.length > 0 ? { multi } : {}),
      },
      player,
      effect: effect?.kind === 'message' && speaks !== undefined ? { ...effect, speaker: speaks } : effect,
    });

    const value = (arg: ScriptArg | undefined): number => {
      if (arg === undefined) return 0;
      if (typeof arg === 'number') return arg;
      // Variables especiales de solo lectura (gSpecialVar_Facing, gSpecialVar_LastTalked).
      if (arg === 'VAR_FACING') return DIR_VALUE[facing];
      if (arg === 'VAR_LAST_TALKED') return run.triggeredBy ?? 0;
      if (arg.startsWith('VAR_')) return isTempVar(arg) ? (temps[arg] ?? 0) : player.getVar(arg);
      if (arg in SYMBOLS) return SYMBOLS[arg] as number;
      const constant = this.constant(arg);
      if (constant !== undefined) return constant;
      if (arg.startsWith('LOCALID_')) return env.localIdOf?.(arg) ?? Number.NaN;
      // Constante desconocida: NaN para que nunca coincida en una comparación.
      return Number.NaN;
    };
    const setVar = (name: ScriptArg | undefined, v: number): void => {
      if (typeof name !== 'string') return;
      if (isTempVar(name)) temps[name] = v;
      else player = player.setVar(name, Number.isNaN(v) ? 0 : v);
    };
    const flag = (arg: ScriptArg | undefined): boolean => typeof arg === 'string' && player.hasFlag(arg);
    // VAR_0x8004: posición en el equipo o PC_MON_CHOSEN (caja y hueco en VAR_MON_BOX_ID / VAR_MON_BOX_POS).
    const chosenLoc = (): ChosenMon | null => {
      const slot = value('VAR_0x8004');
      if (slot === PC_MON_CHOSEN) return { area: 'box', box: value('VAR_MON_BOX_ID'), index: value('VAR_MON_BOX_POS') };
      return slot >= 0 && slot < 6 ? { area: 'party', index: slot } : null;
    };
    const target = (arg: ScriptArg | undefined): ObjectRef => {
      if (arg === 255 || arg === 'LOCALID_PLAYER' || arg === 'OBJ_EVENT_ID_PLAYER') return 'player';
      // OBJ_EVENT_ID_CAMERA (127): el objeto invisible que sigue la cámara (SpawnCameraObject).
      if (arg === 127 || arg === 'LOCALID_CAMERA' || arg === 'OBJ_EVENT_ID_CAMERA') return 'camera';
      // removeobject VAR_LAST_TALKED…: el objeto es el valor de la variable.
      if (typeof arg === 'string' && arg.startsWith('VAR_')) {
        const id = value(arg);
        return id === 255 ? 'player' : id;
      }
      return arg ?? 'player';
    };
    const pages = (raw: string): string[] => formatScriptText(raw, {
      playerName: player.data.name,
      rivalName: rivalNameOf(this.config, player.data),
      strVars,
    });
    const text = (label: ScriptArg | undefined): string[] => {
      const entry = typeof label === 'string' ? this.data.labels[label] : undefined;
      // gStringVar4 (msgbox gStringVar4): el texto preparado por un special (la presentación del rival del Frente).
      const raw = entry?.kind === 'text' ? entry.text : label === 'gStringVar4' ? strVars[3] ?? '' : String(label ?? '');
      const tag = /^\{SPEAKER (\w+)\}/.exec(raw)?.[1];
      if (tag) speaks = speakerName(`SP_${tag}`);
      return pages(raw);
    };
    /** SetSpeaker: un nombre de la lista del juego (SP_NAME_*) o un texto suelto. */
    const speakerName = (arg: ScriptArg | undefined): string | null => {
      if (arg === undefined || arg === 0 || arg === 'NULL' || arg === 'SP_NAME_NONE') return null;
      const key = `speaker.${String(arg).replace(/^SP_NAME_/, '').toLowerCase()}`;
      return pages(rawText(key) ?? (this.data.labels[String(arg)]?.kind === 'text' ? (this.data.labels[String(arg)] as { text: string }).text : String(arg)))[0] ?? null;
    };
    const jump = (label: ScriptArg | undefined, call: boolean): void => {
      if (typeof label !== 'string' || !this.has(label)) return;
      if (!call) stack.pop();
      stack.push({ label, pc: 0 });
    };
    /** Algunos special siguen en otra etiqueta al volver (el gFieldCallback que vuelve a abrir un menú o apaga el PC). */
    const jumpAfter = (special: ScriptArg | undefined): void => {
      const after = typeof special === 'string' ? this.config.specials.continueAt?.[special] : undefined;
      if (after) jump(typeof after === 'string' ? after : genderedValue(after, player.data.gender), false);
    };
    // VAR_ITEM_ID guarda el objeto elegido en la mochila (Bag_ChooseBerry…).
    /** Constante (ITEM_LETTER…) guardada en una variable: su nombre a partir del número. */
    const named = (prefix: string, arg: ScriptArg | undefined): ScriptArg | undefined => {
      if (typeof arg !== 'string' || !arg.startsWith('VAR_')) return arg;
      const n = value(arg);
      return this.constantName(prefix, n) ?? arg;
    };
    const itemArg = (arg: ScriptArg | undefined): ScriptArg | undefined => (arg === 'VAR_ITEM_ID' ? (run.selectedItem ?? 'ITEM_NONE') : named('ITEM_', arg));
    const compare = (op: string, a: number, b: number): boolean => {
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      switch (op) {
        case 'eq': return a === b;
        case 'ne': return a !== b;
        case 'lt': return a < b;
        case 'le': return a <= b;
        case 'gt': return a > b;
        case 'ge': return a >= b;
        default: return false;
      }
    };

    for (let guard = 0; guard < MAX_INSTRUCTIONS; guard++) {
      const frame = stack[stack.length - 1];
      if (!frame) return finish(null, true);
      const label = this.data.labels[frame.label];
      let cmd: ScriptCommand | undefined = label?.kind === 'script' ? label.commands[frame.pc] : undefined;
      // specialvar VAR_RESULT, X: como special X (que deja su resultado en VAR_RESULT), salvo los
      // que solo se resuelven aquí como consulta.
      const sv = cmd?.op === 'specialvar' ? cmd.args[1] : undefined;
      const svAction = typeof sv === 'string' ? this.specialAction(sv) : undefined;
      if (cmd && typeof sv === 'string' && cmd.args[0] === 'VAR_RESULT' && !(svAction && SPECIALVAR_QUERIES.has(svAction)) && !this.config.specials.conditionals[sv] && !isTvAction(svAction) && !this.config.specials.mapLocalIds[sv]) {
        temps['VAR_RESULT'] = 0;
        cmd = { op: 'special', args: [sv] };
      }
      // trainerbattle_lavaridge (los entrenadores escondidos en la arena del gimnasio de Lavacalda): un combate
      // individual con el local id delante y un script para después.
      if (cmd?.op === 'trainerbattle_buried') cmd = { op: 'trainerbattle_single', args: cmd.args.slice(1, 5) };
      // callnative de una función que el juego asocia a una acción (DrawSprayMenu…): como un special.
      if (cmd?.op === 'callnative' && typeof cmd.args[0] === 'string' && (this.specialAction(cmd.args[0]) || this.config.specials.constantResults?.[cmd.args[0]] !== undefined)) cmd = { op: 'special', args: [cmd.args[0]] };
      if (!cmd) {
        // Fin de etiqueta sin "end": se comporta como return.
        stack.pop();
        continue;
      }
      frame.pc++;
      const [a0, a1, a2] = cmd.args;

      // textcolor, en los juegos que dan un color a cada voz.
      if (cmd.op === 'textcolor' && this.config.speechColors) {
        speech = chooseVoice(this.config.speechColors, speech, a0);
        continue;
      }
      // compare (compare_var_to_value / _var): guarda el resultado (gComparisonResult: 0 menor, 1 igual, 2 mayor) para
      // los goto_if_* / call_if_* de un solo argumento que vienen detrás (la forma antigua, sin trycompare).
      if (cmd.op === 'compare') {
        const a = value(a0);
        const b = value(a1);
        temps[COMPARISON_RESULT] = a < b ? 0 : a === b ? 1 : 2;
        continue;
      }
      // goto_if_between / notbetween (y call_): los dos extremos cuentan.
      const range = /^(goto|call)_if_(not)?between$/.exec(cmd.op);
      if (range) {
        const v = value(a0);
        const inside = v >= value(a1) && v <= value(a2);
        if (inside !== (range[2] === 'not')) jump(cmd.args[3], range[1] === 'call');
        continue;
      }
      const cond = /^(goto|call)_if_(eq|ne|lt|le|gt|ge|set|unset)$/.exec(cmd.op);
      if (cond) {
        const [, kind, op = ''] = cond;
        if (op !== 'set' && op !== 'unset' && cmd.args.length === 1) {
          const r = temps[COMPARISON_RESULT] ?? 1;
          const ok = { eq: r === 1, ne: r !== 1, lt: r === 0, le: r !== 2, gt: r === 2, ge: r !== 0 }[op] ?? false;
          if (ok) jump(a0, kind === 'call');
          continue;
        }
        const ok = op === 'set' ? flag(a0) : op === 'unset' ? !flag(a0) : compare(op, value(a0), value(a1));
        if (ok) jump(op === 'set' || op === 'unset' ? a1 : a2, kind === 'call');
        continue;
      }

      switch (cmd.op) {
        // ---- flujo
        case 'end':
          stack.length = 0;
          return finish({ kind: 'close_message' }, true);
        case 'return':
          stack.pop();
          continue;
        case 'goto':
          jump(a0, false);
          continue;
        case 'call':
          jump(a0, true);
          continue;
        // ---- estado
        case 'setvar':
          setVar(a0, value(a1));
          continue;
        case 'addvar':
          setVar(a0, value(a0) + value(a1));
          continue;
        case 'subvar':
          setVar(a0, value(a0) - value(a1));
          continue;
        case 'copyvar':
          setVar(a0, value(a1));
          continue;
        case 'setflag': {
          if (typeof a0 !== 'string') continue;
          player = player.setFlag(a0);
          // Las medallas son flags (las que enseña la ficha, en orden); además quedan en la lista de medallas.
          const badge = cardBadges(this.config).indexOf(a0) + 1;
          if (badge > 0 && !player.data.badges.includes(`badge${badge}`)) player = player.with({ badges: [...player.data.badges, `badge${badge}`] });
          continue;
        }
        case 'clearflag':
          if (typeof a0 === 'string') player = player.clearFlag(a0);
          continue;
        case 'checkplayergender':
          temps['VAR_RESULT'] = player.data.gender === 'male' ? 0 : 1;
          continue;
        case 'getpartysize':
          temps['VAR_RESULT'] = player.data.party.length;
          continue;
        case 'challenge':
          return finish({ kind: 'challenge', name: String(a0), resultVar: typeof a1 === 'string' ? a1 : null, args: cmd.args.slice(2).map(value) });
        case 'friendlybattle': {
          // Un combate del que no queda nada: ni experiencia, ni daño, ni desmayo al perder.
          lastTrainer = String(a0);
          return finish({ kind: 'trainer_battle', trainer: lastTrainer, intro: null, defeat: text(String(a1)), after: { kind: 'continue' }, facePlayer: false, facility: true, frontier: true, levelCap: value(cmd.args[2]) });
        }
        // Las órdenes sueltas sobre un Pokémon del equipo (ScrCmd_setmonmove, setmonmetlocation y set/checkmodernfatefulencounter).
        case 'setmonmove':
          return finish({ kind: 'mon_order', name: 'set_move', resultVar: null, args: [value(a0), value(a1), named('MOVE_', cmd.args[2]) ?? 0] });
        case 'setmonmetlocation':
          return finish({ kind: 'mon_order', name: 'set_met', resultVar: null, args: [value(a0), String(a1)] });
        case 'setmodernfatefulencounter':
          return finish({ kind: 'mon_order', name: 'set_fateful', resultVar: null, args: [value(a0)] });
        case 'checkmodernfatefulencounter':
          return finish({ kind: 'mon_order', name: 'fateful', resultVar: 'VAR_RESULT', args: [value(a0)] });
        // trywondercardscript: el guion del evento que espera, si lo hay; al volver (returnram), sigue el del repartidor.
        case 'trywondercardscript':
          jump(env.eventGift?.() ?? undefined, true);
          continue;
        // Contraseñas (Passwords.ts): <write|check|wallpaper> <resultado> <variables o números…>.
        case 'password':
          return finish({ kind: 'password', action: a0 as 'write' | 'check' | 'wallpaper', resultVar: String(a1), vars: cmd.args.slice(2).map(String), args: cmd.args.slice(2).map(value) });
        // Partículas: <play|wait|clear> [grupo] [emisor] [en espejo]. El emisor puede venir en una variable.
        case 'particles':
          return finish({ kind: 'particles', action: a0 as 'play' | 'wait' | 'clear', group: String(a1 ?? ''), emitter: String(value(cmd.args[2])), mirrored: value(cmd.args[3]) === 1 });
        // De dónde se viene (ScrCmd_GetPreviousMapId): <variable> <mapa> <valor si es ese>.
        case 'camefrom':
          if (env.cameFrom === String(a1)) setVar(a0, value(cmd.args[2]));
          continue;
        case 'mon':
          return finish({ kind: 'mon_order', name: String(a0), resultVar: typeof a1 === 'string' ? a1 : null, args: cmd.args.slice(2).map((arg) => (typeof arg === 'string' && !arg.startsWith('VAR_') ? arg : value(arg))) });
        // Los accesorios para vestir a los Pokémon: qué se hace, la variable para el resultado (0, ninguna) y lo demás.
        case 'wardrobe':
          return finish({ kind: 'wardrobe', name: String(a0), resultVar: typeof a1 === 'string' ? a1 : null, args: cmd.args.slice(2).map(value) });
        // La voz grabada: qué se hace y la variable para el resultado (0, ninguna).
        case 'voicecry':
          return finish({ kind: 'voice_cry', name: String(a0), resultVar: typeof a1 === 'string' ? a1 : null });
        case 'athletics':
          return finish({ kind: 'athletics', name: String(a0), resultVar: typeof a1 === 'string' ? a1 : null, args: cmd.args.slice(2).map(value) });
        case 'specialvar': {
          // Comprobaciones descritas por el juego (game_config.json).
          const conditional = typeof a1 === 'string' ? this.config.specials.conditionals[a1] : undefined;
          if (conditional) {
            const applies = (!conditional.mapId || conditional.mapId === player.mapId) && (!conditional.unlessFlag || !player.hasFlag(conditional.unlessFlag));
            const hit = applies ? conditional.cases.find((c) => player.hasFlag(c.flag)) : undefined;
            if (hit?.setVar) setVar(hit.setVar.name, hit.setVar.value);
            setVar(a0, hit ? 1 : 0);
            continue;
          }
          const action1 = typeof a1 === 'string' ? this.specialAction(a1) : undefined;
          if (isTvAction(action1) && typeof a0 === 'string') return finish({ kind: 'tv', action: action1, resultVar: a0 });
          if (String(action1 ?? '').startsWith('lady.') && typeof a0 === 'string') return finish({ kind: 'lady', action: String(action1), resultVar: a0 });
          if (isDaycareAction(action1) && typeof a0 === 'string') return finish({ kind: 'daycare', action: action1, resultVar: a0 });
          if ((String(action1 ?? '').startsWith('contest.') || RUNNER_ACTIONS.has(String(action1 ?? ''))) && typeof a0 === 'string') {
            return finish({ kind: 'field_special', action: action1 as SpecialAction, resultVar: a0 });
          }
          // Cuentas del equipo (party_menu.c / field_specials.c): los huevos no cuentan como luchadores.
          {
            const party = player.data.party;
            const alive = (m: PokemonData): boolean => !m.isEgg && m.currentHp > 0;
            const counts: Partial<Record<SpecialAction, () => number>> = {
              'party.count': () => party.length,
              'party.count_non_egg': () => party.filter((m) => !m.isEgg).length,
              'party.count_alive': () => party.filter(alive).length,
              'party.count_alive_except_0x8004': () => party.filter((m, i) => alive(m) && i !== value('VAR_0x8004')).length,
              'money.enough_for_0x8005': () => (player.data.money >= value('VAR_0x8005') ? 1 : 0),
            };
            const count = action1 ? counts[action1] : undefined;
            if (count) {
              setVar(a0, count());
              continue;
            }
          }
          // Pokédex (birch_pc.c, pokedex.c): 0x8004 = 0 regional, 1 nacional; devuelve si la nacional está activa.
          if (action1 === 'pokedex.info') {
            const dex = env.pokedex?.();
            const count = value('VAR_0x8004') === 0 ? dex?.regional : dex?.national;
            setVar('VAR_0x8005', count?.seen ?? 0);
            setVar('VAR_0x8006', count?.caught ?? 0);
            setVar(a0, this.config.pokedex.nationalFlag && player.hasFlag(this.config.pokedex.nationalFlag) ? 1 : 0);
            continue;
          }
          // ValidateSavedWonderCard: ¿hay algún evento para el jugador?
          if (action1 === 'special_event.waiting') {
            setVar(a0, env.eventGift?.() ? 1 : 0);
            continue;
          }
          if (action1 === 'trainer_card.stars') {
            const dex = env.pokedex?.();
            setVar(a0, dex ? trainerStars(player, this.config, dex) : 0);
            continue;
          }
          // Los capturados que valora el profesor: los singulares no cuentan.
          if (action1 === 'pokedex.rated_regional' || action1 === 'pokedex.rated_national') {
            const dex = env.pokedex?.();
            setVar(a0, (action1 === 'pokedex.rated_national' ? dex?.nationalRatingCaught : dex?.ratingCaught) ?? 0);
            continue;
          }
          if (action1 === 'pokedex.regional_complete') {
            setVar(a0, env.pokedex?.().regionalComplete ? 1 : 0);
            continue;
          }
          // HasAllMons: todos los de la nacional menos los singulares.
          if (action1 === 'pokedex.national_complete') {
            setVar(a0, env.pokedex?.().nationalComplete ? 1 : 0);
            continue;
          }
          // GetSelectedSeagallopDestination: el menú ya deja en VAR_RESULT el destino elegido.
          if (action1 === 'travel.selected') {
            setVar(a0, value('VAR_RESULT'));
            continue;
          }
          // Specials genéricos que solo consultan el estado.
          if (action1 === 'player.facing') {
            // DIR_SOUTH = 1, DIR_NORTH, DIR_WEST, DIR_EAST.
            setVar(a0, { down: 1, up: 2, left: 3, right: 4 }[player.facing]);
            continue;
          }
          if (action1 === 'party.has_starter') {
            const starter = this.config.starters[value(this.config.vars.starterMon)] ?? '';
            const id = starter.replace(/^SPECIES_/, '').toLowerCase();
            setVar(a0, id && player.data.party.some((m) => m.speciesId === id) ? 1 : 0);
            continue;
          }
          // Intercambios (trade.c): especie pedida (y nombres en STR_VAR_1/2) y la del Pokémon elegido.
          if (action1 === 'trade.requested_species') {
            const trade = this.config.inGameTrades[value('VAR_0x8005')];
            strVars[0] = trade ? env.speciesName(`SPECIES_${trade.requestedSpecies.toUpperCase()}`) : '';
            strVars[1] = trade ? env.speciesName(`SPECIES_${trade.species.toUpperCase()}`) : '';
            setVar(a0, trade ? env.speciesNumber?.(trade.requestedSpecies) ?? 0 : 0);
            continue;
          }
          if (action1 === 'trade.chosen_species') {
            const loc = chosenLoc();
            const mon = loc ? (loc.area === 'party' ? player.data.party[loc.index] : player.data.boxes[loc.box]?.[loc.index]) : undefined;
            setVar(a0, mon ? env.speciesNumber?.(mon.speciesId) ?? 0 : 0);
            continue;
          }
          if (action1 === 'party.has_pokerus') {
            setVar(a0, player.data.party.some((m) => (m.pokerus?.daysLeft ?? 0) > 0) ? 1 : 0);
            continue;
          }
          if (typeof a1 === 'string' && this.config.specials.mapLocalIds[a1]) {
            // El personaje de este mapa que hace algo (p. ej. el dependiente de la tienda).
            const name = this.config.specials.mapLocalIds[a1]?.[player.mapId];
            setVar(a0, name ? env.localIdOf?.(name) ?? 0 : 0);
            continue;
          }
          // Specials que solo consultan el estado (bayas); el resto devuelve 0.
          if (action1 === 'berry.has_any') setVar(a0, player.inventory.pocket('berries').length > 0 ? 1 : 0);
          else if (action1 && BERRY_ACTIONS[action1]) return finish({ kind: 'berry_tree', action: BERRY_ACTIONS[action1], resultVar: String(a0) });
          else setVar(a0, 0);
          continue;
        }
        // ---- movimientos de campo (field_move_scripts.inc)
        case 'checkfieldmove':
        case 'checkpartymove': {
          // checkfieldmove FIELD_MOVE_X[, comprobar medalla] / checkpartymove MOVE_X: primer Pokémon que lo conoce.
          const info = cmd.op === 'checkfieldmove' && typeof a0 === 'string' && fieldMoveExists(this.config, a0) ? this.config.fieldMoves[a0] : undefined;
          const moveId = cmd.op === 'checkpartymove' ? String(a0 ?? '').replace(/^MOVE_/, '').toLowerCase() : info?.move;
          const locked = cmd.op === 'checkfieldmove' && value(a1) !== 0 && !!info?.unlockFlag && !player.hasFlag(info.unlockFlag);
          const slot = !moveId || locked ? -1 : player.data.party.findIndex((m) => m.moves.some((mv) => mv.moveId === moveId));
          temps['VAR_RESULT'] = slot < 0 ? 6 : slot;
          temps['VAR_0x8004'] = slot < 0 ? 0 : slot;
          continue;
        }
        // IsFollowerFieldMoveUser: el Pokémon que sigue al jugador, a la vista, es el que usa el movimiento de campo.
        case 'isfollowerfieldmoveuser':
          setVar(a0, env.follower?.visible && env.follower.index === (temps['FIELD_EFFECT_ARG_0'] ?? 0) ? 1 : 0);
          continue;
        // GetDirectionToFaceScript: hacia dónde tendría que mirar uno para ver al otro.
        case 'getdirectiontoface': {
          const from = env.positionOf?.(target(a1));
          const to = env.positionOf?.(target(a2));
          const facing = from && to ? directionTo(from, to) : null;
          setVar(a0, facing ? DIR_VALUE[facing] : 0);
          continue;
        }
        // Salvajes a la vista (InteractWithOverworldWildEncounter).
        case 'overworldwildencounterapproach':
        case 'tryoverworldwildencounter':
          return finish({ kind: 'visible_wild', op: cmd.op === 'tryoverworldwildencounter' ? 'battle' : 'approach', target: a0 === undefined ? run.triggeredBy ?? 'player' : target(a0) });
        case 'getoverworldwildencounterspecies':
          setVar(a0, env.wildSpecies?.(a1 === undefined ? run.triggeredBy ?? 'player' : target(a1)) ?? 0);
          continue;
        case 'facetogether':
          return finish({ kind: 'face_each_other', one: a0 === undefined ? 'player' : target(a0), two: a1 === undefined ? run.triggeredBy ?? 'player' : target(a1) });
        case 'bufferlivemonnickname':
        case 'playfirstmoncry': {
          const mon = player.data.party[env.follower?.index ?? -1] ?? player.data.party.find((m) => !m.isEgg && m.currentHp > 0);
          if (cmd.op === 'playfirstmoncry') {
            if (!mon) continue;
            return finish({ kind: 'audio', action: 'cry', id: String(mon.speciesId) });
          }
          strVars[Number(String(a0).replace('STR_VAR_', '')) - 1] = mon ? mon.nickname ?? env.speciesName(mon.speciesId) : '';
          continue;
        }
        case 'getfolloweraction':
          return finish({ kind: 'follower', op: 'talk' });
        case 'hidefollower':
          return finish({ kind: 'follower', op: 'hide' });
        // Personajes que acompañan al jugador (macros setfollowernpc… de event.inc).
        case 'checkfollowernpc':
          temps['VAR_RESULT'] = player.data.npcFollower ? 1 : 0;
          continue;
        case 'setfollowernpc':
          return finish({ kind: 'follower', op: 'npc_set', target: target(a0), flags: value(a1), script: typeof a2 === 'string' ? a2 : null, partner: this.partnerName(cmd.args[3]) });
        case 'createfollowernpc':
          return finish({ kind: 'follower', op: 'npc_create', graphicsId: String(a0).replace(/^OBJ_EVENT_GFX_/, '').toLowerCase(), flags: value(a1), script: typeof a2 === 'string' ? a2 : null, partner: this.partnerName(cmd.args[3]) });
        case 'destroyfollowernpc':
          return finish({ kind: 'follower', op: 'npc_destroy' });
        case 'facefollowernpc':
          return finish({ kind: 'follower', op: 'npc_face' });
        case 'changefollowerbattler':
          return finish({ kind: 'follower', op: 'npc_partner', partner: this.partnerName(a0) });
        // El que sigue al jugador se pone más (o menos) contento.
        case 'followermood':
          return finish({ kind: 'follower', op: 'mood', by: value(a0) });
        case 'updatefollowingmon':
          return finish({ kind: 'field_special', action: 'follower.update' });
        case 'setfieldeffectargument':
          temps[`FIELD_EFFECT_ARG_${value(a0)}`] = value(a1);
          continue;
        case 'hidefollowernpc':
          return finish({ kind: 'follower', op: 'npc_hide', speed: (['slow', 'normal', 'fast', 'faster'] as const)[a0 === undefined ? 1 : value(a0)] ?? 'normal' });
        case 'bufferspeciesname': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const species = a1 === this.config.vars.transferredSpecies && env.transferredSpecies
            ? env.transferredSpecies
            : String(named('SPECIES_', a1) ?? '');
          strVars[n] = env.speciesName(species);
          continue;
        }
        case 'bufferboxname': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          strVars[n] = Storage.boxName(player, value(a1));
          continue;
        }
        case 'bufferleadmonspeciesname': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          // GetLeadMonIndex: el primero que no es huevo.
          const lead = player.data.party.find((m) => !m.isEgg) ?? player.data.party[0];
          strVars[n] = lead ? env.speciesName(lead.speciesId) : '';
          continue;
        }
        case 'buffernumberstring': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          strVars[n] = String(value(a1));
          continue;
        }
        // ---- mensajes
        case 'msgbox': {
          const style = a1 === 'MSGBOX_SIGN' ? 'sign' : a1 === 'MSGBOX_NPC' ? 'npc' : 'default';
          return finish({ kind: 'message', pages: text(a0), style, ask: a1 === 'MSGBOX_YESNO' ? 'yesno' : 'none' });
        }
        case 'message':
        // messageautoscroll (el texto avanza solo) y messageinstant (sin escribirse letra a letra): como message, sin
        // esperar botón; los usan las salas por cable.
        case 'messageautoscroll':
        case 'messageinstant':
          return finish({ kind: 'message', pages: a0 === 0 && run.loadedText !== undefined ? pages(run.loadedText) : text(a0), style: 'default', ask: 'none', waitForButton: false });
        case 'closemessage':
        case 'release':
        case 'releaseall':
          return finish({ kind: 'close_message' });
        // ScrCmd_braillemessage (y la macro braillemsgbox: braillemessage, waitbuttonpress, closebraillemessage).
        case 'braillemessage':
        case 'braillemsgbox': {
          const label = typeof a0 === 'string' ? this.data.labels[a0] : undefined;
          const codes = label?.kind === 'text' ? (label.braille ?? []) : [];
          return finish({ kind: 'braille', codes, wait: cmd.op === 'braillemsgbox' });
        }
        case 'closebraillemessage':
          return finish({ kind: 'braille_close' });
        // ScrCmd_getbraillestringwidth: lo que ocupa la línea más larga (16 px por letra), en VAR_0x8004.
        case 'getbraillestringwidth': {
          const label = typeof a0 === 'string' ? this.data.labels[a0] : undefined;
          const lines = (label?.kind === 'text' ? label.braille ?? [] : []).reduce<number[]>((all, code) => (code < 0 ? [...all, 0] : [...all.slice(0, -1), (all[all.length - 1] ?? 0) + 1]), [0]);
          setVar('VAR_0x8004', Math.max(...lines) * BRAILLE_WIDTH);
          continue;
        }
        case 'yesnobox':
          return finish({ kind: 'message', pages: [], style: 'default', ask: 'yesno' });
        case 'multichoice':
        case 'multichoicedefault':
        case 'multichoicegrid': {
          // Una opción puede llevar huecos, como los textos.
          const options = (this.data.multichoices?.[String(a2)] ?? []).map((option) => (option.includes('{STR_VAR_') ? formatScriptText(option, { playerName: player.data.name, rivalName: rivalNameOf(this.config, player.data), strVars })[0] ?? '' : option));
          if (options.length === 0) {
            temps['VAR_RESULT'] = 0;
            continue;
          }
          const ignoreB = value(cmd.op === 'multichoice' ? cmd.args[3] : cmd.args[4]) !== 0;
          const initial = cmd.op === 'multichoicedefault' ? value(cmd.args[3]) : 0;
          return finish({ kind: 'multichoice', options, cancellable: !ignoreB, initial });
        }
        // ---- menús que se montan opción a opción
        case 'menuclear':
          menu = [];
          continue;
        case 'menuitem': {
          // `menuitem <texto> <valor>`: lo que vale es lo que deja en VAR_RESULT.
          const label = this.data.labels[String(a0)];
          const text = label?.kind === 'text' ? label.text : '';
          const [page] = formatScriptText(text, { playerName: player.data.name, rivalName: rivalNameOf(this.config, player.data), strVars });
          menu = [...menu, { text: page ?? '', value: value(a1) }];
          continue;
        }
        case 'menushow': {
          // `menushow <se puede salir con B>`: enseña lo montado y lo olvida.
          const shown = menu;
          menu = [];
          if (shown.length === 0) {
            temps['VAR_RESULT'] = 0;
            continue;
          }
          return finish({ kind: 'multichoice', options: shown.map((item) => item.text), cancellable: value(a0) !== 0, initial: 0, values: shown.map((item) => item.value) });
        }
        // dynmultipush <texto>, <número>: apunta una opción para dynmultistack.
        case 'dynmultipush':
          menu = [...menu, { text: text(a0)[0] ?? '', value: value(a1) }];
          continue;
        // dynmultichoice/dynmultistack <x>, <y>, <¿no vale B?>, <filas a la vez>, [ordenadas,] <la primera marcada>, <quién avisa> [, opciones…].
        case 'dynmultichoice':
        case 'dynmultistack': {
          const stacked = cmd.op === 'dynmultistack';
          const [ignoreB, rows, start] = [value(a2) !== 0, value(cmd.args[3]), value(cmd.args[stacked ? 5 : 4])];
          let shown = stacked ? menu : cmd.args.slice(6).map((arg, i) => ({ text: text(arg)[0] ?? '', value: i }));
          if (stacked) {
            // DynamicMultichoiceSortList: por su número.
            if (value(cmd.args[4]) !== 0) shown = [...shown].sort((a, b) => a.value - b.value);
            menu = [];
          }
          // Sin nada que enseñar, sigue como si nada.
          if (shown.length === 0) continue;
          const perPage = rows === 0xff || rows === 0 ? DYNAMIC_ROWS : rows;
          // sDynamicListMenuEventCollections: al lado, el objeto o el Pokémon que lleva el número de cada opción.
          const pictured = PICTURED_MENUS[String(cmd.args[stacked ? 6 : 5])];
          const ids = pictured && shown.map((item) => this.constantName(pictured.prefix, item.value)?.slice(pictured.prefix.length).toLowerCase() ?? null);
          return finish({
            kind: 'multichoice', options: shown.map((item) => item.text), cancellable: !ignoreB, initial: Math.max(0, shown.findIndex((item) => item.value === start)),
            values: shown.map((item) => item.value), anchor: { left: value(a0), top: value(a1) }, ...(pictured && ids ? { pictures: { of: pictured.of, ids } } : {}), ...(shown.length > perPage ? { visible: perPage } : {}),
          });
        }
        // Las del ascensor antiguo: en expansion no hacen nada.
        case 'addelevmenuitem':
        case 'showelevmenu':
          continue;
        // cant_see y cant_see_if_*: solo cuentan cuando se mira si el entrenador ve al jugador (Script_EndTrainerCanSeeIf).
        case 'cant_see':
        case 'cant_see_if':
        case 'cant_see_if_set':
        case 'cant_see_if_unset':
        case 'cant_see_if_trainerflag_set':
        case 'cant_see_if_trainerflag_unset':
        case 'cant_see_if_lt':
        case 'cant_see_if_eq':
        case 'cant_see_if_gt':
        case 'cant_see_if_le':
        case 'cant_see_if_ge':
        case 'cant_see_if_ne': {
          if (!env.sight) continue;
          const how = cmd.op.replace(/^cant_see_?/, '').replace(/^if_?/, '');
          const last = temps[COMPARISON_RESULT] ?? 1;
          const blind = cmd.op === 'cant_see' ? true
            : how === '' ? ([last === 0, last === 1, last === 2, last !== 2, last !== 0, last !== 1][value(a0)] ?? false)
              : how.endsWith('unset') ? !(how.startsWith('trainer') ? player.hasFlag(trainerFlag(String(a0))) : flag(a0))
                : how.endsWith('set') ? (how.startsWith('trainer') ? player.hasFlag(trainerFlag(String(a0))) : flag(a0))
                  : compare(how, value(a0), value(a1));
          if (blind) return finish({ kind: 'cannot_see' }, true);
          continue;
        }
        // ---- tiendas
        case 'pokemart':
        case 'pokemartdecoration':
        case 'pokemartdecoration2': {
          const list = typeof a0 === 'string' ? this.data.labels[a0] : undefined;
          const items = list?.kind === 'script'
            ? list.commands.filter((c) => c.op === 'hword').map((c) => c.args[0]).filter((i): i is string => typeof i === 'string' && i !== 'ITEM_NONE' && i !== 'DECOR_NONE')
            : [];
          if (cmd.op === 'pokemart') return finish({ kind: 'shop', items });
          return finish({ kind: 'shop', items, decor: cmd.op === 'pokemartdecoration' ? 1 : 2 });
        }
        case 'hword':
          continue;
        // ---- objetos
        case 'faceplayer':
          if (run.triggeredBy !== null) return finish({ kind: 'object_face', target: run.triggeredBy, direction: 'player' });
          continue;
        case 'turnobject':
          return finish({ kind: 'object_face', target: target(a0), direction: DIRECTION_OF[String(a1)] ?? 'down' });
        // Objetos virtuales (event_object_movement.c: CreateVirtualObject / TurnVirtualObject): sin evento ni script;
        // se citan por su id virtual (aquí, VIRTUAL_OBJECT_BASE + id entre los objetos del mapa).
        case 'createvobject':
          return finish({
            kind: 'virtual_object', id: value(a1), graphicsId: String(a0).replace(/^OBJ_EVENT_GFX_/, '').toLowerCase(),
            x: value(a2), y: value(cmd.args[3]), direction: DIRECTION_OF[String(cmd.args[5] ?? 'DIR_SOUTH')] ?? 'down',
          });
        case 'turnvobject':
          return finish({ kind: 'object_face', target: VIRTUAL_OBJECT_BASE + value(a0), direction: DIRECTION_OF[String(a1)] ?? 'down' });
        case 'applymovement': {
          const movement = typeof a1 === 'string' ? this.data.labels[a1] : undefined;
          const steps = movement?.kind === 'movement' ? movement.steps.map(parseMovementStep) : [];
          return finish({ kind: 'move', target: target(a0), steps });
        }
        case 'waitmovement':
          return finish({ kind: 'wait_movement' });
        case 'setobjectxy':
          return finish({ kind: 'object_position', target: target(a0), x: value(a1), y: value(a2) });
        case 'setobjectxyperm':
          return finish({ kind: 'object_position', target: target(a0), x: value(a1), y: value(a2), perm: true });
        case 'addobject':
          return finish({ kind: 'object_visible', target: target(a0), visible: true, permanent: false, create: true });
        case 'removeobject':
          return finish({ kind: 'object_visible', target: target(a0), visible: false, permanent: true });
        case 'hideobjectat':
          return finish({ kind: 'object_visible', target: target(a0), visible: false, permanent: false });
        // ---- mundo y partida
        // warpdoor: el jugador está delante de una puerta y entra por ella.
        case 'warpdoor':
        case 'warp':
        case 'warpsilent':
        // warpspinenter: el warp al Salón Unión girando (por cable, FASE MULTIJUGADOR).
        case 'warpspinenter':
          return finish({
            kind: 'warp',
            mapConstant: String(a0),
            warpId: cmd.args.length === 2 ? value(a1) : null,
            x: cmd.args.length >= 3 ? value(a1) : null,
            y: cmd.args.length >= 3 ? value(a2) : null,
            ...(cmd.op === 'warpdoor' ? { door: true as const } : {}),
          });
        // warpwhitefade: como warp, con el fundido a blanco.
        case 'warpwhitefade':
          return finish({
            kind: 'warp', mapConstant: String(a0), warpId: cmd.args.length === 2 ? value(a1) : null,
            x: cmd.args.length >= 3 ? value(a1) : null, y: cmd.args.length >= 3 ? value(a2) : null, white: true,
          });
        case 'warp_in_place':
          return finish({ kind: 'warp', mapConstant: String(a0), warpId: null, x: value(a1), y: value(a2), teleport: true });
        case 'setwarp':
          // setwarp MAP, x, y (o MAP, warp): adónde lleva el próximo WarpIntoMap (p. ej. al acabar un combate).
          return finish({
            kind: 'set_warp',
            mapConstant: String(a0),
            warpId: cmd.args.length === 2 ? value(a1) : null,
            x: cmd.args.length >= 3 ? value(cmd.args[cmd.args.length - 2]) : null,
            y: cmd.args.length >= 3 ? value(cmd.args[cmd.args.length - 1]) : null,
          });
        case 'setdynamicwarp':
          player = player.with({
            dynamicWarp: {
              mapConstant: String(a0),
              warpId: cmd.args.length === 2 ? value(a1) : null,
              x: cmd.args.length >= 3 ? value(cmd.args[cmd.args.length - 2]) : null,
              y: cmd.args.length >= 3 ? value(cmd.args[cmd.args.length - 1]) : null,
            },
          });
          continue;
        case 'random':
          return finish({ kind: 'random_result', max: Math.max(1, value(a0)) });
        case 'giverandomberry': {
          const berry = (arg: ScriptArg | undefined) => `${String(arg ?? '').replace(/^BERRY_ID_/, '').toLowerCase()}_berry`;
          return finish({ kind: 'random_berry', from: berry(a0), to: berry(a1) });
        }
        case 'setwildbattle': {
          // Con un segundo Pokémon (species2, level2, item2), el combate será doble (CreateScriptedDoubleWildMon).
          const [, , , otherSpecies, otherLevel, otherItem] = cmd.args;
          const other = otherSpecies && otherSpecies !== 'SPECIES_NONE' ? { species: String(named('SPECIES_', otherSpecies)), level: value(otherLevel), item: otherItem && otherItem !== 'ITEM_NONE' ? String(otherItem) : null } : null;
          scriptedWild = { species: String(named('SPECIES_', a0)), level: value(a1), item: a2 && a2 !== 'ITEM_NONE' ? String(a2) : null, ...(other ? { second: other } : {}) };
          continue;
        }
        // seteventmon (CreateEnemyEventMon): el salvaje de un evento, con su marca de encuentro fatídico.
        case 'seteventmon':
          scriptedWild = { species: String(named('SPECIES_', a0)), level: value(a1), item: a2 && a2 !== 'ITEM_NONE' ? String(a2) : null, fateful: true };
          continue;
        case 'dowildbattle':
          return finish(scriptedWild ? { kind: 'scripted_wild', ...scriptedWild } : { kind: 'prepared_wild' });
        // getdaycaregfx (GetDaycareGraphics): el gráfico de mapa de los de la guardería en las VAR_OBJ_GFX_ID_n
        // (OBJ_EVENT_MON + especie, con el bit de variocolor) y en VAR_RESULT cuántos hay.
        case 'getdaycaregfx': {
          const slots = player.data.daycare?.slots ?? [];
          let count = 0;
          for (let i = 0; i < 2; i++) {
            const mon = slots[i]?.mon;
            if (!mon) break;
            setVar(i === 0 ? a0 : a1, OBJ_EVENT_MON + (env.speciesNumber?.(mon.speciesId) ?? 0) + (mon.shiny ? OBJ_EVENT_MON_SHINY : 0));
            setVar(i === 0 ? a2 : cmd.args[3], 0);
            count++;
          }
          temps['VAR_RESULT'] = count;
          continue;
        }
        // ---- concursos (contest.c, contest_util.c)
        case 'choosecontestmon':
          // ChooseContestMon: el Pokémon que se inscribe (VAR_0x8004, PARTY_SLOT_CANCEL si no se elige).
          return finish({ kind: 'choose_party_mon', mode: 'party', move: null });
        case 'startcontest':
          return finish({ kind: 'field_special', action: 'contest.start' as SpecialAction });
        case 'showcontestpainting':
          return finish({ kind: 'contest_painting', id: value(a0) });
        case 'showcontestresults':
          return finish({ kind: 'field_special', action: 'contest.results' as SpecialAction });
        case 'buffercontestname': {
          // BufferContestName: el nombre del concurso de la categoría (sContestLadyValues[].contestName).
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const names = ['gText_CoolnessContest', 'gText_BeautyContest', 'gText_CutenessContest', 'gText_SmartnessContest', 'gText_ToughnessContest'];
          strVars[n] = gameText(names[value(a1)] ?? names[0]!);
          continue;
        }
        case 'chooseboxmon': {
          // SELECT_PC_MON_*: 1 intercambio, 3 tutor de movimientos (el movimiento está en VAR_0x8005).
          // SELECT_PC_MON_DAYCARE (2): no se pueden elegir huevos.
          const mode = PICK_MODES[value(a0)] ?? 'normal';
          return finish({ kind: 'choose_party_mon', mode, move: mode === 'move_tutor' ? this.constantName('MOVE_', value('VAR_0x8005')) ?? null : null });
        }
        case 'setstepcallback':
          return finish({ kind: 'step_callback', callback: String(a0) });
        // Qué movimientos enseña el Recordador (MOVE_RELEARNER_*): los de subir de nivel, huevo, MT o tutor.
        case 'setmoverelearnerstate':
          temps['MOVE_RELEARNER_STATE'] = typeof a0 === 'number' ? a0 : Math.max(0, ['LEVEL_UP', 'EGG', 'TM', 'TUTOR'].findIndex((k) => String(a0) === `MOVE_RELEARNER_${k}_MOVES`));
          continue;
        case 'setholewarp':
          return finish({ kind: 'hole_warp', mapConstant: String(a0) });
        case 'warphole':
          return finish({ kind: 'warp_hole', mapConstant: a0 === 'MAP_UNDEFINED' || a0 === undefined ? null : String(a0) });
        case 'givemon':
          temps['VAR_RESULT'] = 0;
          {
            // Detrás de la especie y el nivel puede ir cualquier otro dato, por orden o por su nombre.
            const details = readGift(cmd.args.slice(2), (arg, prefix) => {
              const given = typeof arg === 'string' && arg.startsWith('VAR_') ? value(arg) : arg;
              return typeof given === 'number' && prefix ? this.constantName(prefix, given) ?? given : given;
            });
            return finish({ kind: 'give_mon', species: String(named('SPECIES_', a0)), level: value(a1), ...(details.isEgg ? { egg: true } : {}), ...(Object.keys(details).length > 0 ? { details } : {}) });
          }
        // giveegg (ScriptGiveEgg): un huevo de esa especie.
        case 'giveegg':
          temps['VAR_RESULT'] = 0;
          return finish({ kind: 'give_mon', species: String(named('SPECIES_', a0)), level: 0, egg: true });
        case 'giveitem':
          temps['VAR_RESULT'] = 1;
          return finish({ kind: 'give_item', item: String(itemArg(a0)), quantity: Math.max(1, value(a1) || 1) });
        case 'special':
          if (typeof a0 !== 'string') continue;
          // La acción genérica que el juego asocia a este special (GameConfig.specials.actions).
          const action = this.specialAction(a0);
          // Los que solo traducen sus variables a otra orden (MoreOrders.ts).
          const extra = action ? moreSpecial(action, value) : null;
          if (extra) return finish(extra.kind === 'check_code' ? { ...extra, code: strVars[1] ?? '' } : extra);
          {
            // Specials que el juego describe con datos (game_config.json).
            const specials = this.config.specials;
            if (specials.ignored.includes(a0)) continue;
            const gendered = specials.genderedStrings[a0];
            if (gendered) {
              strVars[gendered.strVar] = genderedValue(gendered, player.data.gender);
              continue;
            }
            const menu = specials.menus[a0];
            if (menu) {
              const shown = menu.options.filter(
                (o) =>
                  (!o.flag || player.hasFlag(o.flag)) && (!o.unlessFlag || !player.hasFlag(o.unlessFlag)) &&
                  (!o.item || player.inventory.quantityOf(o.item as never) > 0) && (!o.whenVar || value(o.whenVar.name) === o.whenVar.value),
              );
              for (const o of shown) if (o.setFlag) player = player.setFlag(o.setFlag);
              const options = shown.map((o) => (o.text.startsWith('gText_') ? gameText(o.text, { PLAYER: player.data.name }) : o.text.replace(/\{PLAYER\}/g, player.data.name)));
              const values = shown.some((o) => o.value !== undefined) ? shown.map((o, i) => o.value ?? i) : undefined;
              const initial = menu.initial < 0 ? options.length - 1 : menu.initial;
              return finish({ kind: 'multichoice', options, cancellable: true, initial, ...(values ? { values } : {}) });
            }
            const remap = specials.metatileRemaps?.[a0];
            if (remap) return finish({ kind: 'metatile_remap', special: a0, selected: remap.select ? value(remap.select.variable) : -1 });
            const table = specials.metatileTables[a0];
            if (table) return finish({ kind: 'set_metatiles', tiles: table.tables[String(value(table.variable))] ?? [], sound: table.sound });
            const front = specials.frontMetatile[a0];
            if (front) {
              const at = String(value(front.variable));
              const metatile = front.metatiles[at] ?? front.metatiles['0'];
              if (metatile === undefined) continue;
              const known = [...Object.values(front.metatiles), ...Object.values(front.other)];
              return finish({ kind: 'front_metatile', metatile, other: front.other[at] ?? front.other['0'] ?? metatile, known, ...(front.flicker ? { flicker: front.flicker } : {}) });
            }
            const cycle = specials.weatherCycles?.[a0];
            if (cycle) return finish({ kind: 'weather', action: 'set', weather: cycle });
            if (specials.tileCycles?.[a0]) return finish({ kind: 'tile_cycle', special: a0 });
            const warpVar = specials.dynamicWarpVars?.[a0];
            if (warpVar) {
              const target = player.data.dynamicWarp?.mapConstant;
              const v = target !== undefined ? warpVar.values[target] : undefined;
              if (v !== undefined) {
                if (isTempVar(warpVar.variable)) temps[warpVar.variable] = v;
                else player = player.setVar(warpVar.variable, v);
              }
              continue;
            }
            const hasType = specials.partyHasType?.[a0];
            if (hasType) return finish({ kind: 'party_has_type', type: hasType });
            const random = specials.randomFlags?.[a0];
            if (random) {
              if (random.unlessVar && value(random.unlessVar) !== 0) {
                player = player.clearFlag(random.flag);
                continue;
              }
              if (random.forceFlag && player.hasFlag(random.forceFlag)) {
                player = player.setFlag(random.flag);
                continue;
              }
              return finish({ kind: 'random_flag', flag: random.flag, chance: random.chance });
            }
            const shake = specials.cameraShakes?.[a0];
            if (shake) return finish({ kind: 'camera_shake', ...shake });
            const descent = specials.objectDescents?.[a0];
            if (descent) return finish({ kind: 'object_descend', target: target(descent.localId), pixelsPerFrame: descent.pixelsPerFrame });
            const falling = specials.fallingSprites?.[a0];
            if (falling) return finish({ kind: 'falling_sprite', sprite: falling });
            const loop = specials.soundLoops?.[a0];
            if (loop) return finish({ kind: 'sound_loop', sound: loop, times: value('VAR_0x8004'), frames: value('VAR_0x8005') });
            const demo = specials.demoBattles[a0];
            if (demo) return finish({ kind: 'demo_battle', demo });
          }
          // Bicis (field_specials.c): qué bici se lleva (acrobática 1, carrera 2), cambiar la registrada
          // y el reto del Camino Bici.
          if (action === 'bike.current') {
            const mode = player.data.movementMode;
            temps['VAR_RESULT'] = mode === 'acro_bike' ? 1 : mode === 'mach_bike' ? 2 : 0;
            continue;
          }
          if (action === 'bike.swap_registered') {
            const { mach, acro } = this.config.bikes.items;
            const reg = player.data.registeredItem;
            if (reg === mach || reg === acro) player = player.with({ registeredItem: reg === mach ? acro : mach });
            continue;
          }
          if (action?.startsWith('cycling_road.')) return finish({ kind: 'cycling_road', action: action.slice('cycling_road.'.length) as 'begin' | 'finish' | 'record' | 'update' });
          // Specials del motor (funciones genéricas que el juego invoca por nombre).
          const respawn = this.config.specials.respawnResets[a0];
          if (respawn) {
            if (player.data.respawn === respawn.from) player = player.with({ respawn: respawn.to });
            continue;
          }
          if (isDaycareAction(action)) return finish({ kind: 'daycare', action, resultVar: null });
          // SubtractMoneyFromVar0x8005: paga lo que dice VAR_0x8005 (la guardería).
          // GetMonsStateToDoubles: 0 = dos que pueden luchar, 1 = un solo Pokémon, 2 = uno solo que puede luchar.
          if (action === 'party.double_battle_state') {
            const party = player.data.party;
            const usable = party.filter((m) => !m.isEgg && m.currentHp > 0).length;
            temps['VAR_RESULT'] = feature(this.config, 'overworld.doublesWithOneMon') ? 0 : party.length === 1 ? 1 : usable > 1 ? 0 : 2;
            continue;
          }
          // HasAtLeastOneBerry: alguna baya en la mochila.
          if (action === 'berry.has_any') {
            temps['VAR_RESULT'] = player.inventory.pocket('berries').length > 0 ? 1 : 0;
            continue;
          }
          // Combates con pareja (SavePlayerParty, ChooseHalfPartyForBattle, LoadPlayerParty…): el equipo entero no se
          // toca; solo se recuerda qué mitad lucha.
          if (action === 'party.save' || action === 'party.reduce_selected') continue;
          // CableCarWarp solo prepara el destino, que depende de VAR_0x8004 como el viaje (CableCar).
          if (action === 'cable_car.warp') continue;
          if (action && String(action).startsWith('interviewers.')) return finish({ kind: 'interviewers', action: action as SpecialAction, resultVar: 'VAR_RESULT' });
          if (action === 'move_relearner.has_move' || action === 'move_relearner.teach') {
            return finish({ kind: 'move_relearner', action: action === 'move_relearner.teach' ? 'teach' : 'query' });
          }
          if (action === 'cable_car.ride') return finish({ kind: 'cable_car', down: value('VAR_0x8004') !== 0 });
          if (action === 'camera.shake') {
            return finish({ kind: 'camera_shake', vertical: value('VAR_0x8004'), horizontal: value('VAR_0x8005'), shakes: value('VAR_0x8006'), delay: Math.max(1, value('VAR_0x8007')) });
          }
          // Revanchas (battle_setup.c, field_specials.c): del último trainerbattle, o el de VAR_0x8004.
          if (action === 'trainer.rematch_ready' || action === 'trainer.should_rematch' || action === 'trainer.registered') {
            const config = this.config.rematch;
            const who = action === 'trainer.registered' ? this.constantName('TRAINER_', value('VAR_0x8004')) ?? '' : lastTrainer ?? '';
            temps['VAR_RESULT'] = !config || !who
              ? 0
              : action === 'trainer.rematch_ready'
                ? isReadyForRematch(player, config, who) ? 1 : 0
                : action === 'trainer.should_rematch'
                  ? shouldTryRematchBattle(player, config, who) ? 1 : 0
                  : rematchRowOf(config, who) >= 0 && player.hasFlag(matchCallFlag(config.entries[rematchRowOf(config, who)]?.trainers[0] ?? who)) ? 1 : 0;
            continue;
          }
          if (action === 'party.choose_half') return finish({ kind: 'half_party', action: 'choose' });
          if (action === 'party.load') return finish({ kind: 'half_party', action: 'clear' });
          // ---- Zona Safari (safari_zone.c) y el PC
          if ((action as string | undefined) === 'safari.enter' && this.config.safari) {
            player = enterSafari(player, this.config.safari);
            continue;
          }
          if ((action as string | undefined) === 'safari.feeder_in_front') {
            // GetPokeblockFeederInFront: el comedero delante (VAR_RESULT, o 0xFFFF) y el nombre de su Pokécubo.
            const { dx, dy } = frontOffset(player.facing);
            const feeders = player.data.safari?.feeders ?? [];
            const i = feature(this.config, 'feeders.disabled') ? -1 : feederAt(feeders, String(player.mapId), player.position.x + dx, player.position.y + dy);
            setVar('VAR_RESULT', i < 0 ? 0xffff : i);
            if (i >= 0) strVars[0] = gameText(`gPokeblockNames_${feeders[i]!.pokeblock.color}`);
            continue;
          }
          // StorePlayerCoordsInVars: la casilla del jugador en VAR_0x8004 / VAR_0x8005.
          if ((action as string | undefined) === 'player.store_coords') {
            setVar('VAR_0x8004', player.position.x);
            setVar('VAR_0x8005', player.position.y);
            continue;
          }
          // El menú de destinos de un barco (DrawSeagallopDestinationMenu).
          const travel = this.config.specials.travelMenu;
          if (action === 'travel.menu' && travel) {
            const from = value('VAR_0x8004');
            const page = travel.pages[value('VAR_0x8005')] ?? travel.pages[0];
            const places: number[] = [];
            for (let id = page?.first[from] ?? 0; places.length < (page?.count ?? 0); id = (id + 1) % travel.places.length) if (id !== from) places.push(id);
            return finish({
              kind: 'multichoice', options: [...places.map((p) => travel.places[p] ?? ''), travel.other, travel.exit].map((key) => gameText(key)), cancellable: true, initial: 0,
              values: [...places, travel.more, travel.cancel],
            });
          }
          // BrailleCursorToggle.
          if (action === 'braille.cursor') return finish({ kind: 'braille_cursor', at: value('VAR_0x8006') === 0 ? { x: value('VAR_0x8004') + BRAILLE_CURSOR_X, y: value('VAR_0x8005') } : null });
          // GetProfOaksRatingMessage: su mensaje, y en VAR_RESULT si ya están todos.
          const ratings = this.config.pokedex.ratings;
          if (action === 'pokedex.rate_count' && ratings) {
            const uncounted = player.data.pokedex.caught.includes(ratings.uncounted as never) ? 1 : 0;
            const count = Math.max(0, value('VAR_0x8004') - uncounted);
            const step = ratings.steps.find((s) => count < s.below);
            temps['VAR_RESULT'] = step ? 0 : 1;
            return finish({ kind: 'message', pages: text(step?.text ?? ratings.complete), style: 'default', ask: 'none', waitForButton: false });
          }
          // ChooseMonForMoveRelearner.
          if (action === 'party.choose_for_relearner') return finish({ kind: 'choose_party_mon', mode: 'party', move: null, relearn: true });
          if ((action as string | undefined) === 'battle.ghost' && scriptedWild) return finish({ kind: 'scripted_wild', ...scriptedWild, ghost: true });
          // Los menús de elegir Pokémon que aquí abre un special (ChooseMonForMoveTutor, ChooseSendDaycareMon).
          if ((action as string | undefined) === 'party.choose_for_tutor') return finish({ kind: 'choose_party_mon', mode: 'move_tutor', move: this.constantName('MOVE_', value('VAR_0x8005')) ?? null });
          if ((action as string | undefined) === 'party.choose_for_daycare') return finish({ kind: 'choose_party_mon', mode: 'daycare', move: null });
          // BattleSetup_StartLegendaryBattle: el Pokémon de setwildbattle, con la música y la transición de su especie.
          if ((action as string | undefined) === 'battle.legendary' && scriptedWild) {
            const music = typeof a0 === 'string' ? this.config.specials.battleMusic?.[a0] : undefined;
            return finish({ kind: 'scripted_wild', ...scriptedWild, legendary: true, ...(music ? { music } : {}) });
          }
          if ((action as string | undefined) === 'pokeblock.first_free_slot') {
            // GetFirstFreePokeblockSlot: el primer hueco libre del estuche (-1 = 0xFFFF si está lleno).
            const used = (player.data.pokeblocks ?? []).length;
            setVar('VAR_RESULT', used < 40 ? used : 0xffff);
            continue;
          }
          {
            const name = String(action ?? '');
            if (name.startsWith('contest.')) return finish({ kind: 'field_special', action: name as SpecialAction });
            if (name === 'blender.start' || name === 'blender.show_records' || name === 'records.hide') return finish({ kind: 'field_special', action: name as SpecialAction });
          }
          if ((action as string | undefined) === 'safari.feeder_place') return finish({ kind: 'field_special', action: 'safari.feeder_place' as SpecialAction });
          if ((action as string | undefined) === 'safari.exit' && this.config.safari) {
            player = leaveSafari(player, this.config.safari);
            continue;
          }
          if ((action as string | undefined) === 'storage.has_free_space') {
            // ScriptCheckFreePokemonStorageSpace: ¿queda algún hueco libre en las cajas del PC?
            temps['VAR_RESULT'] = player.data.boxes.some((box) => box.some((m) => !m)) || player.data.boxes.length < 14 || player.data.boxes.some((box) => box.length < 30) ? 1 : 0;
            continue;
          }
          if (action === 'money.subtract_0x8005') {
            player = player.with({ money: Math.max(0, player.data.money - value('VAR_0x8005')) });
            continue;
          }
          if (action === 'clock.view' || action === 'clock.set') return finish({ kind: 'wall_clock', set: action === 'clock.set' });
          // ---- ascensor, ordenador de la lotería y perder fans: con animación o azar, los hace el runner
          {
            const name = String(action ?? '');
            if (name.startsWith('elevator.') || name.startsWith('lottery.computer_') || name === 'fan_club.lose_from_play_time' || RUNNER_ACTIONS.has(name)) {
              jumpAfter(a0);
              return finish({ kind: 'field_special', action: name as SpecialAction });
            }
          }
          // ---- SetSSTidalFlag / ResetSSTidalFlag: empieza el viaje (con los pasos a 0) o se acaba.
          if ((action as string | undefined) === 'cruise.start' && this.config.cruise) {
            player = player.setFlag(this.config.cruise.flag).setVar(this.config.cruise.stepVar, 0);
            continue;
          }
          if ((action as string | undefined) === 'cruise.end' && this.config.cruise) {
            player = player.clearFlag(this.config.cruise.flag);
            continue;
          }
          // ---- ShouldDoBrailleRegicePuzzle: la casilla del jugador cuenta para la vuelta (VAR_RESULT: completado).
          if ((action as string | undefined) === 'puzzle.lap_step') {
            let done = false;
            for (const puzzle of this.config.field.lapPuzzles ?? []) {
              const step = lapPuzzleStep(player, puzzle, String(player.mapId), player.position.x, player.position.y);
              player = step.player;
              done ||= step.done;
            }
            temps['VAR_RESULT'] = done ? 1 : 0;
            continue;
          }
          // ---- club de fans de Lilycove (field_specials.c)
          const fanClub = this.config.fanClub;
          if (fanClub && String(action ?? '').startsWith('fan_club.')) {
            const bits = player.getVar(fanClub.counterVar);
            const isFan = (member: number): boolean => ((bits >> (fanClub.firstMemberBit + member)) & 1) === 1;
            const fans = Array.from({ length: fanClub.members }, (_, i) => i).filter(isFan).length;
            const name = String(action as unknown);
            if (name === 'fan_club.game_clear') {
              // UpdateTrainerFanClubGameClear: la primera vez, los tres primeros fans, el temporizador para perderlos, los
              // miembros del club a la vista y el club "abierto".
              const clear = fanClub.gameClear;
              if (clear && ((bits >> clear.gotFirstFansBit) & 1) === 0) {
                let next = bits | (1 << clear.gotFirstFansBit);
                for (const m of clear.initialFans) next |= 1 << (fanClub.firstMemberBit + m);
                player = player.setVar(fanClub.counterVar, next).setVar(fanClub.timerVar, Math.floor(player.data.playTimeMs / 3_600_000)).setVar(clear.stateVar, clear.state);
                for (const f of clear.clearFlags) player = player.clearFlag(f);
              }
              continue;
            }
            if (name === 'fan_club.is_fan') temps['VAR_RESULT'] = (bits >> (value('VAR_0x8004') + (fanClub.fromZero ? fanClub.firstMemberBit : 0))) & 1;
            else if (name === 'fan_club.count') temps['VAR_RESULT'] = fans;
            else if (name === 'fan_club.buffer_trainer_name') {
              const who = fanClub.trainerNames[value('VAR_0x8004') - (fanClub.fromZero ? 0 : fanClub.firstMemberBit)] ?? fanClub.trainerNames[0] ?? '';
              strVars[0] = who === 'rival' ? rivalNameOf(this.config, player.data) : gameText(who);
            }
            continue;
          }
          // ---- lotería (lottery_corner.c) y el último dígito del ID (el de las bayas de la Ruta 120)
          if ((action as string | undefined) === 'player.trainer_id_ones_digit') {
            temps['VAR_RESULT'] = (player.data.trainerId & 0xffff) % 10;
            continue;
          }
          const lottery = this.config.lottery;
          if (lottery && (action as string | undefined) === 'lottery.number') {
            temps['VAR_RESULT'] = player.getVar(lottery.lowVar) & 0xffff;
            continue;
          }
          if ((action as string | undefined) === 'lottery.buffer_number') {
            strVars[0] = String(value('VAR_RESULT') % 100000).padStart(5, '0');
            continue;
          }
          if (lottery && (action as string | undefined) === 'lottery.pick') {
            // PickLotteryCornerTicket: el Pokémon (no huevo) cuyo ID coincide en más cifras finales (2 o más).
            const win = value('VAR_RESULT') & 0xffff;
            const matching = (otId: number): number => {
              let a = win;
              let b = otId & 0xffff;
              let n = 0;
              for (let i = 0; i < 5 && a % 10 === b % 10; i++, a = Math.floor(a / 10), b = Math.floor(b / 10)) n++;
              return n;
            };
            let best = 0;
            let where = 0;
            let name = '';
            const consider = (mon: PokemonData | null | undefined, inPc: boolean): void => {
              if (!mon || mon.isEgg) return;
              const digits = matching(mon.originalTrainer?.id ?? player.data.trainerId);
              if (digits > best && digits > 1) {
                best = digits;
                where = inPc ? 1 : 0;
                name = mon.nickname ?? env.speciesName(`SPECIES_${String(mon.speciesId).toUpperCase()}`);
              }
            };
            for (const mon of player.data.party) consider(mon, false);
            for (const box of player.data.boxes) for (const mon of box) consider(mon, true);
            const tier = best > 0 ? best - 1 : 0;
            temps['VAR_0x8004'] = tier;
            if (tier > 0) {
              temps['VAR_0x8005'] = this.data.constants?.[`ITEM_${(lottery.prizes[tier - 1] ?? '').toUpperCase()}`] ?? 0;
              temps['VAR_0x8006'] = where;
              strVars[0] = name;
            }
            continue;
          }
          if (String(action ?? '').startsWith('lady.')) return finish({ kind: 'lady', action: String(action), resultVar: null });
          if (String(action ?? '').startsWith('move_deleter.')) return finish({ kind: 'move_deleter', action: action as unknown as SpecialAction });
          if (isTvAction(action)) return finish({ kind: 'tv', action, resultVar: null });
          if (isSecretBaseAction(action)) return finish({ kind: 'secret_base', action, resultVar: null });
          if (action === 'rotating_gate.init' || action === 'rotating_gate.show') return finish({ kind: 'rotating_gate', show: action === 'rotating_gate.show' });
          if (action === 'easy_chat.screen' || action === 'easy_chat.profile') return finish({ kind: 'easy_chat', action, type: value('VAR_0x8004'), index: value('VAR_0x8006') });
          if (action === 'pokedex.rating') return finish({ kind: 'pokedex_rating', caught: value('VAR_0x8004') });
          if (action === 'pokedex.enable_national') {
            if (this.config.pokedex.nationalFlag) player = player.setFlag(this.config.pokedex.nationalFlag);
            continue;
          }
          if (action === 'starter.choose') return finish({ kind: 'choose_starter', species: this.config.starters });
          if (action === 'pc.storage') return finish({ kind: 'pokemon_storage' });
          if (action === 'pc.player' || action === 'pc.bedroom') {
            jumpAfter(a0);
            return finish({ kind: 'player_pc', bedroom: action === 'pc.bedroom' });
          }
          if (action === 'region_map.show') return finish({ kind: 'region_map' });
          if (action === 'pokenav.tutorial') return finish({ kind: 'pokenav' });
          // ---- árboles de bayas (berry.c)
          const berry = action ? BERRY_ACTIONS[action] : undefined;
          if (berry) return finish({ kind: 'berry_tree', action: berry });
          if (action === 'party.heal') return finish({ kind: 'heal_party' });
          if (action === 'wild.rock_smash') return finish({ kind: 'wild_encounter', method: 'rock_smash' });
          if (action === 'wild.shake_tree') return finish({ kind: 'wild_encounter', method: 'shake_tree' });
          // Personaje que cambia de papel y frase de moda: el juego dice qué acción hace cada special.
          const npcAction = ownValue(this.config.rotatingNpc.specials, a0);
          if (npcAction) return finish({ kind: 'rotating_npc', action: npcAction });
          const trendyAction = ownValue(this.config.easyChat.trendyPhrase.specials, a0);
          if (trendyAction) return finish({ kind: 'trendy_phrase', action: trendyAction });
          // ---- Menú con desplazamiento (ShowScrollableMultichoice: la lista SCROLL_MULTI_* de VAR_0x8004)
          if (action === 'menu.scrollable') {
            const options = this.config.specials.scrollableMultichoices?.[String(value('VAR_0x8004'))] ?? [];
            if (options.length > 0) return finish({ kind: 'multichoice', options, cancellable: true, initial: 'keep', scrollMenu: value('VAR_0x8004') });
            temps['VAR_RESULT'] = 0;
            continue;
          }
          // ---- Polvo de bayas (berry_powder.c): se consigue en el Machaca Bayas, que es solo por cable.
          if (action === 'berry_powder.has_enough') {
            temps['VAR_RESULT'] = (player.data.berryPowder ?? 0) >= value('VAR_0x8004') ? 1 : 0;
            continue;
          }
          if (action === 'berry_powder.take') {
            const cost = value('VAR_0x8004');
            const have = player.data.berryPowder ?? 0;
            if (have >= cost) player = player.with({ berryPowder: have - cost });
            continue;
          }
          if (action === 'berry_powder.show' || action === 'berry_powder.show') return finish({ kind: 'powder_box', amount: player.data.berryPowder ?? 0 });
          if (action === 'berry_powder.hide') return finish({ kind: 'powder_box', amount: null });
          if (action === 'berry_crush.rankings') return finish({ kind: 'berry_crush_rankings' });
          // ---- La frase de Walda (walda_phrase.c)
          if (action === 'wallpaper_phrase.buffer') {
            const phrase = player.data.walda?.phrase ?? '';
            if (phrase) strVars[0] = phrase;
            temps['VAR_RESULT'] = phrase ? 1 : 0;
            continue;
          }
          if (action === 'wallpaper_phrase.naming') return finish({ kind: 'walda_naming' });
          if (action === 'wallpaper_phrase.unlock') {
            const current = player.data.walda ?? { phrase: '', colors: [0, 0] as const, iconId: 0, patternId: 0, unlocked: false };
            const wallpaper = waldaWallpaper(this.config.wallpapers.walda, current.phrase, player.data.trainerId);
            player = player.with({ walda: wallpaper ? { ...current, ...wallpaper, unlocked: true } : { ...current, unlocked: false } });
            temps['VAR_RESULT'] = wallpaper ? 1 : 0;
            continue;
          }
          // ---- Casino (GetSlotMachineId, PlayRoulette, BufferTMHMMoveName)
          if (action === 'slots.machine_luck') {
            // Día de servicio: con la noticia del Casino en su día (IsPokeNewsActive(POKENEWS_GAME_CORNER)).
            const gc = this.config.gameCorner;
            const serviceDay = isPokeNewsActive(player.data.tv?.pokeNews ?? [], this.config.tv.pokeNews?.gameCorner ?? -1);
            temps['VAR_RESULT'] = gc ? slotMachineLuck(gc.slots, value('VAR_0x8004'), player.data.trendyPhrases?.[0] ?? null, serviceDay) : 0;
            continue;
          }
          if (action === 'roulette.play') {
            const v = value('VAR_0x8004');
            return finish({ kind: 'roulette', table: v & 1, specialRate: ((v >> (this.config.gameCorner?.specialRateBit ?? 7)) & 1) === 1 });
          }
          // SetHiddenItemFlag: VAR_0x8004 lleva la flag del objeto escondido.
          if (action === 'hidden_item.taken') {
            const flag = this.constantName('FLAG_', value('VAR_0x8004'));
            if (flag) player = player.setFlag(flag);
            continue;
          }
          // CheckAddCoins (coins.c): si caben las fichas encontradas (VAR_0x8009).
          if (action === 'coins.can_add') {
            temps['VAR_RESULT'] = (player.data.coins ?? 0) + value('VAR_0x8009') <= this.config.maxCoins ? 1 : 0;
            continue;
          }
          if (action === 'tm.buffer_move_name') {
            const item = this.constantName('ITEM_', value('VAR_0x8004'));
            const move = item ? env.tmMoveName?.(item.replace(/^ITEM_/, '').toLowerCase()) ?? null : null;
            if (move) strVars[1] = move;
            temps['VAR_RESULT'] = move ? 1 : 0;
            continue;
          }
          // ShowFieldMessageStringVar4: el texto preparado en gStringVar4 (STR_VAR_4 aquí: el cuarto hueco).
          if (action === 'message.string_var_4') {
            return finish({ kind: 'message', pages: formatScriptText(strVars[3] ?? '', { playerName: player.data.name, rivalName: rivalNameOf(this.config, player.data), strVars }), style: 'default', ask: 'none', waitForButton: false });
          }
          // ---- el Pokémon elegido (GetSelectedBoxMonFromPcOrParty: del equipo o, con PC_MON_CHOSEN, del PC)
          {
            const loc = chosenLoc();
            const chosen = loc ? (loc.area === 'party' ? player.data.party[loc.index] : player.data.boxes[loc.box]?.[loc.index]) : undefined;
            if (action === 'chosen_mon.is_egg') {
              temps['VAR_RESULT'] = chosen?.isEgg ? 1 : 0;
              continue;
            }
            if (action === 'chosen_mon.species') {
              temps['VAR_RESULT'] = chosen ? env.speciesNumber?.(chosen.speciesId) ?? 0 : 0;
              continue;
            }
            if (action === 'chosen_mon.nickname') {
              strVars[0] = chosen ? chosen.nickname ?? env.speciesName(`SPECIES_${String(chosen.speciesId).toUpperCase()}`) : '';
              continue;
            }
            if (action === 'chosen_mon.ot_id_not_player') {
              temps['VAR_RESULT'] = chosen && (chosen.originalTrainer?.id ?? player.data.trainerId) !== player.data.trainerId ? 1 : 0;
              continue;
            }
            if (action === 'chosen_mon.ot_name_not_player') {
              temps['VAR_RESULT'] = chosen && (chosen.originalTrainer?.name ?? player.data.name) !== player.data.name ? 1 : 0;
              continue;
            }
            if (action === 'name_rater.show') return finish({ kind: 'name_rater_show', previous: strVars[2] ?? '', mon: chosenLoc() });
            if (action === 'party.choose_mon') return finish({ kind: 'choose_party_mon', mode: 'party', move: null });
            if (action === 'trade.create') return finish({ kind: 'ingame_trade', trade: value('VAR_0x8005'), mon: chosenLoc() });
            if (action === 'trade.scene') return finish({ kind: 'trade_scene' });
          }
          // ---- el primer Pokémon que no es huevo (GetLeadMonIndex)
          {
            const lead = player.data.party.find((m) => !m.isEgg) ?? player.data.party[0];
            const constant = this.config.specials.constantResults?.[a0];
            if (constant !== undefined) {
              temps['VAR_RESULT'] = constant;
              continue;
            }
            // CheckRelicanthWailord: el primero del equipo y el último (los huevos no son ninguna especie).
            const order = this.config.specials.partyOrder?.[a0];
            if (order) {
              const party = player.data.party;
              const speciesOf = (m: PokemonData | undefined): string | undefined => (m && !m.isEgg ? m.speciesId : undefined);
              temps['VAR_RESULT'] = speciesOf(party[0]) === order.first && speciesOf(party[party.length - 1]) === order.last ? 1 : 0;
              continue;
            }
            if (this.config.specials.recordBoards?.[a0]) return finish({ kind: 'records_board', board: a0 });
            // Récords de tamaño (CompareSeedotSize, GetLotadSizeRecordInfo…).
            const sizeRecord = this.config.specials.sizeRecords?.[a0];
            if (sizeRecord) {
              const speciesId = sizeRecord.species.replace(/^SPECIES_/, '').toLowerCase();
              const height = env.speciesHeight?.(speciesId) ?? 0;
              const record = player.data.vars[sizeRecord.variable] ?? DEFAULT_SIZE_RECORD;
              if (sizeRecord.action === 'compare') {
                // CompareMonSize: sin elegir (VAR_RESULT = PARTY_SLOT_CANCEL) no hay Pokémon.
                const loc = chosenLoc();
                const picked = loc ? (loc.area === 'party' ? player.data.party[loc.index] : player.data.boxes[loc.box]?.[loc.index]) : undefined;
                const mon = value('VAR_RESULT') === PARTY_SLOT_CANCEL ? null : picked ?? null;
                const out = compareSize(mon, speciesId, height, record);
                if (out.size !== null) strVars[1] = out.size;
                if (out.record !== record) player = player.setVar(sizeRecord.variable, out.record);
                temps['VAR_RESULT'] = out.result;
              } else {
                // GetMonSizeRecordInfo: la especie, quién tiene el récord (Marco si es el de partida) y el tamaño.
                strVars[2] = formatSizeRecord(monSize(height, record));
                strVars[0] = env.speciesName(sizeRecord.species);
                if (speciesId !== 'magikarp') strVars[1] = record === DEFAULT_SIZE_RECORD ? gameText(this.config.specials.sizeRecordHolder ?? '') : player.data.name;
              }
              continue;
            }
            const hourFlag = this.config.specials.hourFlags?.[a0];
            if (hourFlag) return finish({ kind: 'hour_flag', flag: hourFlag.flag, hours: hourFlag.hours, fromOutdoors: hourFlag.fromOutdoors });
            const flagSpecial = this.config.specials.flagSpecials?.[a0];
            if (flagSpecial) {
              if (flagSpecial.action === 'set') player = player.setFlag(flagSpecial.flag);
              else if (flagSpecial.action === 'clear') player = player.clearFlag(flagSpecial.flag);
              else temps['VAR_RESULT'] = player.hasFlag(flagSpecial.flag) ? 1 : 0;
              continue;
            }
            const notAt = this.config.specials.notAtMap?.[a0];
            if (notAt !== undefined) {
              temps['VAR_RESULT'] = player.mapId !== notAt ? 1 : 0;
              continue;
            }
            if (action === 'battle.outcome') {
              temps['VAR_RESULT'] = env.battleOutcome ?? 0;
              continue;
            }
            if ((action as string | undefined) === 'mirage.is_present') {
              // IsMirageIslandPresent: algún Pokémon del equipo con los 16 bits bajos de la personalidad iguales a la
              // mitad alta del número de la isla.
              temps['VAR_RESULT'] = isMiragePresent(player, this.config.specials.mirage) ? 1 : 0;
              continue;
            }
            if ((action as string | undefined) === 'lead_mon.favorite_pokeblock_name') {
              // CopyMonFavoritePokeblockName: el primer sabor que le gusta a su naturaleza (0 si es neutra).
              const flavor = lead ? [0, 1, 2, 3, 4].find((f) => flavorRelation(lead.nature, f) > 0) : undefined;
              if (flavor !== undefined) strVars[0] = gameText(`gPokeblockNames_${flavor + 1}`);
              temps['VAR_RESULT'] = flavor !== undefined ? 1 : 0;
              continue;
            }
            if (action === 'lead_mon.friendship') {
              // GetMonFriendshipScore: 0 (nada) … 6 (al máximo).
              const f = lead?.friendship ?? 0;
              temps['VAR_RESULT'] = f >= 255 ? 6 : f >= 200 ? 5 : f >= 150 ? 4 : f >= 100 ? 3 : f >= 50 ? 2 : f >= 1 ? 1 : 0;
              continue;
            }
            const conditionCheck = ({ 'lead_mon.cool': 'cool', 'lead_mon.beauty': 'beauty', 'lead_mon.cute': 'cute', 'lead_mon.smart': 'smart', 'lead_mon.tough': 'tough' } as const)[(action ?? '') as 'lead_mon.cool'];
            if (conditionCheck) {
              temps['VAR_RESULT'] = (lead?.condition?.[conditionCheck] ?? 0) >= 200 ? 1 : 0;
              continue;
            }
            if (action === 'lead_mon.nicknamed') {
              temps['VAR_RESULT'] = lead?.nickname ? 1 : 0;
              continue;
            }
            if (action === 'lead_mon.has_effort_ribbon') {
              temps['VAR_RESULT'] = lead?.ribbons?.includes('effort') ? 1 : 0;
              continue;
            }
            if (action === 'lead_mon.evs_maxed') {
              const evs = lead ? Object.values(lead.evs).reduce((a, b) => a + b, 0) : 0;
              temps['VAR_RESULT'] = evs >= MAX_TOTAL_EVS ? 1 : 0;
              continue;
            }
            if (action === 'lead_mon.give_effort_ribbon' && lead) {
              player = player.with({ party: player.data.party.map((m, i) => (i === 0 ? { ...m, ribbons: [...(m.ribbons ?? []), 'effort'] } : m)) }).incrementStat('received_ribbons');
              if (this.config.flags.ribbonGet) player = player.setFlag(this.config.flags.ribbonGet);
              continue;
            }
            if (action === 'pc.box_to_send') {
              temps['VAR_RESULT'] = value(this.config.vars.pcBoxToSendMon);
              continue;
            }
            if (action === 'pc.box_full_message') {
              const shown = this.config.flags.boxFullShown;
              const show = !!shown && !player.hasFlag(shown) && (player.data.currentBox ?? 0) !== value(this.config.vars.pcBoxToSendMon);
              if (show && shown) player = player.setFlag(shown);
              temps['VAR_RESULT'] = show ? 1 : 0;
              continue;
            }
          }
          if (action === 'chosen_mon.rename') {
            return finish({ kind: 'nickname', mon: chosenLoc() });
          }
          return finish({ kind: 'unsupported', op: 'special', detail: String(a0) });
        case 'delay':
          return finish({ kind: 'delay', frames: value(a0) });
        // ---- entrenadores
        case 'trainerbattle_single':
        case 'trainerbattle_double':
        case 'trainerbattle_rematch':
        case 'trainerbattle_rematch_double':
        case 'trainerbattle_no_intro':
        case 'trainerbattle_earlyrival':
        case 'trainerbattle_two_trainers': {
          const trainer = String(a0);
          const op = cmd.op;
          lastTrainer = trainer;
          // trainerbattle_rematch sin revancha pendiente: sigue el script (EventSnippet_GotoPostBattleScript).
          const rematchConfig = this.config.rematch;
          if (op.startsWith('trainerbattle_rematch') && (!rematchConfig || !isReadyForRematch(player, rematchConfig, trainer))) continue;
          // Los combates "normales" no se repiten: si ya se ganó, el script sigue (charla de después).
          const checksFlag = op === 'trainerbattle_single' || op === 'trainerbattle_double';
          if (checksFlag && player.hasFlag(trainerFlag(trainer))) continue;
          const args = cmd.args;
          const double = op === 'trainerbattle_double' || op === 'trainerbattle_rematch_double';
          // EventScript_TryDoDoubleTrainerBattle: con menos de dos Pokémon que puedan luchar, el entrenador lo dice y no hay combate.
          if (double && player.data.party.filter((m) => !m.isEgg && m.currentHp > 0).length < 2) {
            const notEnough = typeof args[3] === 'string' && args[3] !== 'NULL' ? args[3] : null;
            stack.length = 0;
            return finish(notEnough ? { kind: 'message', pages: text(notEnough), style: 'default', ask: 'none' } : { kind: 'close_message' }, true);
          }
          const label = (arg: ScriptArg | undefined): string | null => (typeof arg === 'string' && arg !== 'NULL' && arg !== '0' ? arg : null);
          const intro = op === 'trainerbattle_no_intro' || op === 'trainerbattle_earlyrival' || op === 'trainerbattle_two_trainers' ? null : label(args[1]);
          const defeat =
            op === 'trainerbattle_no_intro' || op === 'trainerbattle_two_trainers' ? label(args[1]) : op === 'trainerbattle_earlyrival' ? label(args[2]) : label(args[2]);
          const beaten = op === 'trainerbattle_single' ? label(args[3]) : op === 'trainerbattle_double' ? label(args[4]) : null;
          const after: TrainerBattleAfter = beaten
            ? { kind: 'goto', label: beaten }
            : checksFlag || op.startsWith('trainerbattle_rematch')
              ? { kind: 'end' }
              : { kind: 'continue' };
          return finish({
            kind: 'trainer_battle',
            trainer,
            intro: intro ? text(intro) : null,
            defeat: defeat ? text(defeat) : null,
            after,
            facePlayer: checksFlag || op.startsWith('trainerbattle_rematch'),
            ...(double ? { double } : {}),
            ...(op.startsWith('trainerbattle_rematch') ? { rematch: true } : {}),
            // RIVAL_BATTLE_HEAL_AFTER (1) y RIVAL_BATTLE_TUTORIAL (3), que se mira con &.
            ...(op === 'trainerbattle_earlyrival' ? { earlyRival: { heals: (value(args[1]) & 1) !== 0, coached: (value(args[1]) & 3) !== 0, victory: label(args[3]) ? text(label(args[3])!) : null } } : {}),
          });
        }
        // multi_2_vs_2 / multi_2_vs_1 (battle_tower.inc): con el compañero contra uno o dos entrenadores; el
        // script sigue con VAR_RESULT = resultado.
        case 'multi_2_vs_2':
        case 'multi_2_vs_1': {
          const two = cmd.op === 'multi_2_vs_2';
          const textOf = (arg: ScriptArg | undefined): readonly string[] | null => (typeof arg === 'string' && arg !== 'NULL' && arg !== '0' ? text(arg) : null);
          const partnerArg = two ? cmd.args[4] : cmd.args[2];
          const partner = this.partnerName(partnerArg) ?? String(partnerArg);
          return finish({
            kind: 'trainer_battle', trainer: String(a0), intro: null, defeat: textOf(a1), after: { kind: 'result' }, facePlayer: false, double: true, partner,
            ...(two ? { trainerB: String(a2), defeatB: textOf(cmd.args[3]) } : {}),
          });
        }
        // Lo mismo por partes: con quién y contra quién, y luego el combate. Los `fixed`, con los equipos enteros.
        case 'setmultitrainerbattle':
          multi = cmd.args;
          continue;
        case 'multi_fixed_2_vs_2':
        case 'multi_fixed_2_vs_1':
        case 'multi_wild':
        case 'multi_fixed_wild':
        case 'multi_do':
        case 'multi_do_fixed': {
          const none = (arg: ScriptArg | undefined): boolean => arg === undefined || /^(0|NULL|TRAINER_NONE|)$/.test(String(arg));
          const whole = cmd.op.includes('fixed');
          // Todas acaban en: entrenador, texto, segundo, texto y compañero.
          const all: readonly (ScriptArg | undefined)[] = cmd.op.startsWith('multi_do') ? multi
            : cmd.op.endsWith('2_vs_2') ? cmd.args : cmd.op.endsWith('2_vs_1') ? [a0, a1, undefined, undefined, a2] : [undefined, undefined, undefined, undefined, a0];
          multi = [];
          const [one, oneSays, two, twoSays, ally] = all;
          const partner = this.partnerName(ally) ?? String(ally);
          if (none(one)) return finish({ kind: 'multi_wild', partner, whole });
          return finish({
            kind: 'trainer_battle', trainer: String(one), intro: null, defeat: none(oneSays) ? null : text(oneSays), after: { kind: 'result' }, facePlayer: false, double: true, partner,
            ...(whole ? { whole: true as const } : {}), ...(none(two) ? {} : { trainerB: String(two), defeatB: none(twoSays) ? null : text(twoSays) }),
          });
        }
        // ai_vs_ai_battle: el jugador se queda con el equipo del primero y los lleva la IA a los dos.
        case 'ai_vs_ai_battle': {
          const own = feature(this.config, 'battle.aiPlaysFlag');
          if (own && own !== '*') player = player.setFlag(own);
          return finish({ kind: 'trainer_battle', trainer: String(a1), intro: null, defeat: null, after: { kind: 'continue' }, facePlayer: false, borrow: String(a0) });
        }
        // bringxpicky tipo, llevar, elegir, entrenador, texto [, segundo, texto, compañero].
        case 'bringxpicky': {
          const [, , pick, trainer, defeat, trainerB, defeatB, partner] = cmd.args;
          const named = (arg: ScriptArg | undefined): string | null => (arg === undefined || /^(|0|NULL|TRAINER_NONE|PARTNER_NONE)$/.test(String(arg)) ? null : String(arg));
          const textOf = (arg: ScriptArg | undefined): readonly string[] | null => (named(arg) ? text(String(arg)) : null);
          const ally = named(partner) ? (this.partnerName(partner) ?? String(partner)) : null;
          return finish({
            kind: 'bring_pick',
            request: {
              double: a0 === 'BXPY_BATTLE_DOUBLE' || value(a0) === 1, bring: value(a1), pick: value(pick), trainer: String(trainer), defeat: textOf(defeat),
              ...(named(trainerB) ? { trainerB: String(trainerB), defeatB: textOf(defeatB) } : {}), ...(ally ? { partner: ally } : {}),
            },
          });
        }
        case 'goto_if_defeated':
        case 'goto_if_not_defeated':
        case 'call_if_defeated':
        case 'call_if_not_defeated': {
          const defeated = player.hasFlag(trainerFlag(String(a0)));
          if (cmd.op.endsWith('_not_defeated') ? !defeated : defeated) jump(a1, cmd.op.startsWith('call'));
          continue;
        }
        // setworldmapflag: el sitio queda como visto (también para su vista previa).
        case 'setworldmapflag':
          player = player.setFlag(String(a0));
          continue;
        case 'signmsg':
        case 'normalmsg':
          return finish({ kind: 'sign_frame', on: cmd.op === 'signmsg' });
        case 'checktrainerflag':
          temps['VAR_RESULT'] = player.hasFlag(trainerFlag(String(a0))) ? 1 : 0;
          continue;
        case 'settrainerflag':
          player = player.setFlag(trainerFlag(String(a0)));
          continue;
        case 'cleartrainerflag':
          player = player.clearFlag(trainerFlag(String(a0)));
          continue;
        // ---- switch / case (macros sobre VAR_0x8000)
        case 'switch':
          temps['VAR_0x8000'] = value(a0);
          continue;
        case 'case':
          if ((temps['VAR_0x8000'] ?? 0) === value(a0)) jump(a1, false);
          continue;
        // ---- objetos de la mochila
        case 'checkitem':
          temps['VAR_RESULT'] = player.inventory.quantityOf(itemIdOf(itemArg(a0))) >= Math.max(1, value(a1) || 1) ? 1 : 0;
          continue;
        case 'removeitem':
          return finish({ kind: 'remove_item', item: String(itemArg(a0)), quantity: Math.max(1, value(a1) || 1) });
        case 'finditem':
          return finish({ kind: 'find_item', item: String(itemArg(a0)), quantity: Math.max(1, value(a1) || 1) });
        // ---- textos
        case 'bufferstring': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          strVars[n] = text(a1).join(' ');
          continue;
        }
        case 'bufferpartymonnick': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const mon = player.data.party[value(a1)];
          strVars[n] = mon ? (mon.nickname ?? env.speciesName(mon.speciesId)) : '';
          continue;
        }
        case 'buffermovename': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          // En una variable va su número: el nombre es el de los datos. Si lo que lleva es una máquina, el movimiento que enseña.
          if (typeof a1 === 'string' && a1.startsWith('VAR_')) {
            const move = this.constantName('MOVE_', value(a1))?.replace('MOVE_', '').toLowerCase();
            const machine = this.constantName('ITEM_', value(a1))?.replace('ITEM_', '').toLowerCase();
            strVars[n] = (move !== undefined ? env.moveName?.(move) : env.tmMoveName?.(machine ?? '')) ?? '';
            continue;
          }
          strVars[n] = String(a1 ?? '').replace(/^MOVE_/, '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
          continue;
        }
        // ---- dónde reaparecer al perder (Centro Pokémon, casa…)
        case 'setrespawn':
          player = player.with({ respawn: String(a0) });
          continue;
        case 'setweather':
          return finish({ kind: 'weather', action: 'set', weather: String(a0).replace(/^WEATHER_/, '').toLowerCase() });
        case 'doweather':
          return finish({ kind: 'weather', action: 'apply', weather: null });
        case 'resetweather':
          return finish({ kind: 'weather', action: 'reset', weather: null });
        case 'setflashlevel':
        case 'animateflash':
          return finish({ kind: 'flash', level: Math.max(0, Math.min(8, value(a0))), animate: cmd.op === 'animateflash' });
        case 'showobjectat':
          return finish({ kind: 'object_visible', target: target(a0), visible: true, permanent: false });
        case 'pokenavcall':
          return finish({ kind: 'match_call', pages: text(a0) });
        // bufferstdstring STR_VAR_n, STDSTRING_*: uno de los textos fijos del juego (gStdStrings).
        case 'bufferstdstring': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          strVars[n] = gameText(`gStdStrings_${value(a1)}`);
          continue;
        }
        case 'bufferitemname': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const item = String(itemArg(a1) ?? '');
          strVars[n] = env.itemName?.(itemIdOf(item)) ?? item.replace(/^ITEM_/, '').replace(/_/g, ' ');
          continue;
        }
        // ---- dinero y fichas (checkmoney, removemoney, addcoins…)
        case 'checkmoney':
          temps['VAR_RESULT'] = player.data.money >= value(a0) ? 1 : 0;
          continue;
        case 'addmoney':
          player = player.with({ money: Math.min(MAX_MONEY, player.data.money + value(a0)) });
          continue;
        case 'removemoney':
          player = player.with({ money: Math.max(0, player.data.money - value(a0)) });
          continue;
        case 'showmoneybox':
        case 'updatemoneybox':
          return finish({ kind: 'money_box', amount: player.data.money });
        case 'hidemoneybox':
          return finish({ kind: 'money_box', amount: null });
        case 'playslotmachine':
          return finish({ kind: 'slot_machine', machine: value(a0) });
        case 'checkcoins':
          setVar(a0, player.data.coins ?? 0);
          continue;
        case 'addcoins': {
          // AddCoins: falla (VAR_RESULT = TRUE) si se pasaría del máximo.
          const coins = (player.data.coins ?? 0) + value(a0);
          const okAdd = coins <= this.config.maxCoins;
          if (okAdd) player = player.with({ coins });
          temps['VAR_RESULT'] = okAdd ? 0 : 1;
          continue;
        }
        case 'removecoins': {
          const coins = (player.data.coins ?? 0) - value(a0);
          if (coins >= 0) player = player.with({ coins });
          temps['VAR_RESULT'] = coins >= 0 ? 0 : 1;
          continue;
        }
        case 'showcoinsbox':
        case 'updatecoinsbox':
          return finish({ kind: 'coins_box', amount: player.data.coins ?? 0 });
        case 'hidecoinsbox':
          return finish({ kind: 'coins_box', amount: null });
        // ---- objetos sin mensaje y en el PC
        case 'checkitemspace':
          temps['VAR_RESULT'] = fitsInBag(player, itemIdOf(itemArg(a0)), Math.max(1, value(a1) || 1)) ? 1 : 0;
          continue;
        case 'additem': {
          const quantity = Math.max(1, value(a1) || 1);
          temps['VAR_RESULT'] = fitsInBag(player, itemIdOf(itemArg(a0)), quantity) ? 1 : 0;
          if (!temps['VAR_RESULT']) continue;
          return finish({ kind: 'add_item', item: String(itemArg(a0)), quantity });
        }
        case 'checkpcitem': {
          const id = itemIdOf(itemArg(a0));
          temps['VAR_RESULT'] = (player.data.pcItems ?? []).some((s) => s.itemId === id && s.quantity >= Math.max(1, value(a1) || 1)) ? 1 : 0;
          continue;
        }
        // ---- adornos (adddecoration, checkdecorspace, givedecoration…)
        case 'adddecoration':
        case 'checkdecorspace':
        case 'checkdecor': {
          const id = this.decorationId(named('DECOR_', a0));
          const owned = player.data.decorations ?? [];
          if (cmd.op === 'checkdecor') {
            temps['VAR_RESULT'] = owned.includes(id) ? 1 : 0;
            continue;
          }
          const space = !!env.decorations && hasDecorationSpace(owned, env.decorations, id);
          temps['VAR_RESULT'] = space ? 1 : 0;
          if (cmd.op === 'adddecoration' && space) player = player.with({ decorations: [...owned, id] });
          continue;
        }
        case 'removedecoration': {
          // DecorationRemove: solo uno, si lo hay.
          const owned = [...(player.data.decorations ?? [])];
          const at = owned.indexOf(this.decorationId(named('DECOR_', a0)));
          temps['VAR_RESULT'] = at >= 0 ? 1 : 0;
          if (at >= 0) player = player.with({ decorations: owned.filter((_, i) => i !== at) });
          continue;
        }
        case 'bufferdecorationname': {
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const id = this.decorationId(named('DECOR_', a1));
          strVars[n] = env.decorations?.decorations.find((d) => d.id === id)?.name ?? id.toUpperCase().replace(/_/g, ' ');
          continue;
        }
        case 'givedecoration': {
          // setorcopyvar VAR_0x8000, decoración + callstd STD_OBTAIN_DECORATION.
          const decor = named('DECOR_', a0);
          setVar('VAR_0x8000', value(decor));
          const std = this.data.stdScripts?.['STD_OBTAIN_DECORATION'];
          if (std) jump(std, true);
          continue;
        }
        // loadword 0, texto: lo que dirá el `message NULL` de la rutina de después (msgreceiveditem).
        case 'loadword': {
          const entry = value(a0) === 0 ? this.data.labels[String(a1)] : undefined;
          if (entry?.kind === 'text') run = { ...run, loadedText: entry.text };
          continue;
        }
        case 'callstd': {
          const std = typeof a0 === 'string' ? this.data.stdScripts?.[a0] : Object.values(this.data.stdScripts ?? {})[value(a0)];
          if (std) jump(std, true);
          continue;
        }
        case 'setescapewarp': {
          // setescapewarp MAP, [warp,] x, y: salida de Excavar/Cuerda Huida.
          const xy = cmd.args.length >= 4 ? 2 : 1;
          if (typeof a0 === 'string') player = player.with({ escape: { mapId: a0, x: value(cmd.args[xy]), y: value(cmd.args[xy + 1]) } });
          continue;
        }
        // setdivewarp MAP, [warp,] x, y (SetFixedDiveWarp): adónde se bucea o emerge si el mapa no tiene esa conexión.
        case 'setdivewarp': {
          const xy = cmd.args.length >= 4 ? 2 : 1;
          return finish({ kind: 'dive_warp', mapConstant: String(a0), x: value(cmd.args[xy]), y: value(cmd.args[xy + 1]) });
        }
        case 'nop':
        case 'nop1':
          continue;
        // Cambia el layout del mapa al cargarlo (en ON_TRANSITION / ON_LOAD, antes de dibujarlo).
        case 'setmaplayoutindex':
          return finish({ kind: 'map_layout', layout: String(a0) });
        case 'movewarp':
          return finish({ kind: 'move_warp', index: value(a0), x: value(a1), y: value(cmd.args[2]) });
        case 'initrotatingtilepuzzle':
          return finish({ kind: 'rotating_tiles', action: 'init', trickHouse: value(a0) !== 0 });
        case 'moverotatingtileobjects':
          return finish({ kind: 'rotating_tiles', action: 'move', puzzle: value(a0) });
        case 'turnrotatingtileobjects':
          return finish({ kind: 'rotating_tiles', action: 'turn' });
        case 'freerotatingtilepuzzle':
          return finish({ kind: 'rotating_tiles', action: 'free' });
        case 'setmetatile':
          return finish({
            kind: 'set_metatiles',
            tiles: [{ x: value(a0), y: value(a1), metatile: value(a2), impassable: value(cmd.args[3]) !== 0 }],
            sound: null,
          });
        // Registrar a un entrenador en el MATCH CALL del POKéNAV.
        case 'register_matchcall':
          if (typeof a0 === 'string') player = player.setFlag(matchCallFlag(a0));
          continue;
        case 'showberrydescription':
        case 'showitemdescription': {
          if (feature(this.config, 'items.showDescription') === 'never') continue;
          const shown = named('ITEM_', 'VAR_0x8006');
          return finish({ kind: 'item_description', item: String(shown) });
        }
        case 'hideitemdescription':
          if (feature(this.config, 'items.showDescription') === 'never') continue;
          return finish({ kind: 'item_description', item: null });
        // Los niveles de dificultad (difficulty.c): 0 fácil, 1 normal, 2 difícil.
        case 'getdifficulty':
        case 'setdifficulty':
        case 'increasedifficulty':
        case 'decreasedifficulty': {
          const name = feature(this.config, 'difficulty.variable');
          const now = name === null ? 1 : featureNumber(this.config, 'difficulty.variable', player);
          if (cmd.op === 'getdifficulty') temps['VAR_RESULT'] = now;
          else if (typeof name === 'string') {
            const wanted = cmd.op === 'setdifficulty' ? (typeof a0 === 'string' ? ['DIFFICULTY_EASY', 'DIFFICULTY_NORMAL', 'DIFFICULTY_HARD'].indexOf(a0) : value(a0)) : now + (cmd.op === 'increasedifficulty' ? 1 : -1);
            player = player.setVar(name, Math.max(0, Math.min(2, wanted)));
          }
          continue;
        }
        case 'setspeaker':
          return finish({ kind: 'speaker', name: speakerName(a0) });
        case 'callnative':
        case 'vsseeker_rematchid':
        // Las posiciones de los objetos ya se guardan al moverlos; la prioridad de dibujo no afecta.
        case 'copyobjectxytoperm':
        case 'setobjectsubpriority':
        case 'resetobjectsubpriority':
          continue;
        case 'getpokenewsactive': {
          // IsPokeNewsActive + ShouldApplyPokeNewsEffect: algunas solo valen en un sitio, o hablando con alguien.
          const kind = value(a0);
          const place = this.config.tv.pokeNews?.places.find((p) => p.kind === kind);
          let active = isPokeNewsActive(player.data.tv?.pokeNews ?? [], kind);
          if (active && place) active = String(player.mapId) === place.mapId && (!place.localIdName || env.localIdOf?.(place.localIdName) === run.triggeredBy);
          temps['VAR_RESULT'] = active ? 1 : 0;
          continue;
        }
        case 'facilitytrainerbattle':
          // FacilityTrainerBattle: el combate del entrenador de instalación que habla (la Colina Entrenador); lo hace el
          // runner con sus datos. Los de la Pirámide Batalla son de la FASE 23.
          return finish({ kind: 'field_special', action: 'trainer_hill.battle' });
        case 'dofacilitytrainerbattle':
          // DoFacilityTrainerBattle: el combate de la instalación con su rival de ahora (TRAINER_BATTLE_PARAM); lo hace el
          // runner.
          return finish({ kind: 'field_special', action: 'frontier.facility_battle', arg: value(a0) });
        case 'frontier_get':
          // GetFrontierData: de momento solo FRONTIER_DATA_BATTLE_OUTCOME (gBattleOutcome), lo que mira la Colina
          // Entrenador al volver de un combate; el resto de datos del Frente Batalla son de la FASE 23.
          temps['VAR_RESULT'] = value(a0) === (this.config.frontier?.battleOutcomeData ?? -1) ? env.battleOutcome ?? 0 : 0;
          continue;
        case 'getplayerxy':
          setVar(a0, player.position.x);
          setVar(a1, player.position.y);
          continue;
        // La casilla de alguien del mapa y hacia dónde mira; si no está, las del jugador.
        case 'getobjectxy': {
          const at = env.positionOf?.(target(a0)) ?? player.position;
          setVar(a1, at.x);
          setVar(a2, at.y);
          continue;
        }
        case 'getobjectfacing':
        case 'getobjectfacingdirection':
          setVar(a1, DIR_VALUE[env.facingOf?.(target(a0)) ?? player.facing]);
          continue;
        case 'setorcopyvar':
          setVar(a0, value(a1));
          continue;
        // Efectos de campo: la máquina del Centro Pokémon suena con su sintonía (MUS_HEAL).
        case 'dofieldeffect':
          // Las máquinas de bolas (Centro Pokémon, Salón de la Fama); sin la del Centro, solo su sintonía.
          if (typeof a0 === 'string' && this.config.field.ballMachines?.[a0]) return finish({ kind: 'heal_machine', machine: a0 });
          if (typeof a0 === 'string' && this.config.field.shatters?.[a0]) return finish({ kind: 'shatter', effect: a0, target: temps['FIELD_EFFECT_ARG_0'] ?? 0 });
          if (a0 === 'FLDEFF_POKECENTER_HEAL') return finish({ kind: 'audio', action: 'fanfare', id: this.config.audio.heal || null });
          if (typeof a0 === 'string' && a0 in FIELD_EFFECTS) {
            return finish({ kind: 'field_effect', effect: FIELD_EFFECTS[a0] as FieldEffect, partySlot: temps['FIELD_EFFECT_ARG_0'] ?? 0, ...(temps['FIELD_EFFECT_ARG_3'] ? { noPose: true as const } : {}) });
          }
          // Efectos con animación que describe el juego (Poder Secreto, encender el PC de la base).
          if (typeof a0 === 'string' && (this.config.secretBases?.fieldEffects[a0] || a0 === 'FLDEFF_PCTURN_ON' || a0 === this.config.secretBases?.decorationEffects?.sandPillar.trigger)) {
            return finish({ kind: 'field_animation', name: a0, partySlot: temps['FIELD_EFFECT_ARG_0'] ?? 0 });
          }
          continue;
        case 'tryspecialevo':
          return finish({ kind: 'special_evolution', trigger: String(a0 ?? '').replace(/^EVO_TRIGGER_/, '').toLowerCase(), canStop: a1 !== 0 && a1 !== 'FALSE', multiple: a2 === 1 || a2 === 'TRUE' });
        case 'waitfieldeffect':
          if (typeof a0 === 'string' && this.config.field.ballMachines?.[a0]) return finish({ kind: 'wait_heal_machine' });
          if (a0 === 'FLDEFF_POKECENTER_HEAL') return finish({ kind: 'audio', action: 'wait_fanfare', id: null });
          if (typeof a0 === 'string' && this.config.field.shatters?.[a0]) return finish({ kind: 'wait_shatter' });
          if (a0 === 'FLDEFF_SPARKLE') return finish({ kind: 'wait_sparkle' });
          if (a0 === 'FLDEFF_EMOTE') return finish({ kind: 'follower', op: 'wait_emote' });
          continue;
        case 'fadescreenswapbuffers':
        // DoTimeBasedEvents: aplica los sucesos diarios pendientes (frases de moda…).
        case 'dotimebasedevents':
          return finish({ kind: 'time_events' });
        case 'fadescreen':
        case 'fadescreenspeed': {
          const mode = String(a0);
          return finish({
            kind: 'fade',
            to: mode.includes('TO_BLACK') || mode.includes('TO_WHITE') ? 'black' : 'clear',
            ...(mode.includes('WHITE') ? { white: true as const } : {}),
            ...(cmd.op === 'fadescreenspeed' ? { speed: value(a1) } : {}),
          });
        }
        case 'fadeoutbgm':
          return finish({ kind: 'audio', action: 'fade_out_music', id: String(value(a0)) });
        case 'fadeinbgm':
          return finish({ kind: 'audio', action: 'fade_in_music', id: String(value(a0)) });
        // dofieldeffectsparkle x, y, prioridad (FLDEFF_SPARKLE): el destello en esa casilla.
        case 'dofieldeffectsparkle':
          return finish({ kind: 'sparkle', x: value(a0), y: value(a1) });
        case 'waitstate':
          return finish({ kind: 'wait_state' });
        // ---- sin efecto en el dominio (audio, puertas, decoración…)
        case 'waitbuttonpress':
          // Espera A o B (con el mensaje de `message` a la vista).
          return finish({ kind: 'wait_button' });
        case 'lock':
        case 'lockall':
        case 'waitmessage':
        case 'waitse':
        case 'savebgm':
          continue;
        // Las puertas del mapa (ScrCmd_opendoor…): las dos primeras se mueven y suenan; las otras dos, de golpe.
        // safari_zone_enter <zona> (EnterSafariMode): la partida de Safari empieza con las reglas de esa zona.
        case 'safari_zone_enter':
          if (this.config.safari) player = enterSafari(player, this.config.safari, value(a0));
          continue;
        // safari_zone_exit <0 o 1> (ScrCmd_safari_exit): se acaba y se va a su salida; con 0, solo queda dicho adónde.
        case 'safari_zone_exit': {
          const exit = activeSafari(this.config, player)?.exit ?? this.config.safari?.exit;
          if (this.config.safari) player = leaveSafari(player, this.config.safari);
          if (!exit) continue;
          return finish({ kind: value(a0) === 0 ? 'set_warp' : 'warp', mapConstant: exit.map, warpId: exit.warp, x: null, y: null });
        }
        // getactivesafari: el número de la zona en la que está, o 0.
        case 'getactivesafari':
          setVar('VAR_RESULT', activeSafari(this.config, player)?.number ?? 0);
          continue;
        case 'opendoor':
        case 'closedoor':
        case 'setdooropen':
        case 'setdoorclosed': {
          const look = ({ opendoor: 'open', closedoor: 'close', setdooropen: 'opened', setdoorclosed: 'closed' } as const)[cmd.op];
          const doors = [{ x: value(a0), y: value(a1) }];
          // ShouldUseMultiCorridorDoor: con su flag, la del compañero se mueve a la vez.
          const twin = this.config.field.twinDoor;
          if (twin && player.hasFlag(twin.flag) && String(player.mapId) === twin.map) doors.push({ x: value('VAR_0x8004'), y: value('VAR_0x8005') });
          return finish({ kind: 'door', doors, look });
        }
        case 'waitdooranim':
          return finish({ kind: 'wait_door' });
        // ---- audio
        case 'playbgm':
          return finish({ kind: 'audio', action: 'music', id: String(a0).toLowerCase() });
        // La nueva, después de apagar la que suena.
        case 'fadenewbgm':
          return finish({ kind: 'audio', action: 'fade_music', id: String(a0).toLowerCase() });
        case 'fadedefaultbgm':
          return finish({ kind: 'audio', action: 'fade_default_music', id: null });
        case 'playdefaultbgm':
          return finish({ kind: 'audio', action: 'default_music', id: null });
        case 'playse':
          return finish({ kind: 'audio', action: 'sound', id: String(a0).toLowerCase() });
        case 'playfanfare':
          return finish({ kind: 'audio', action: 'fanfare', id: String(a0).toLowerCase() });
        case 'waitfanfare':
          return finish({ kind: 'audio', action: 'wait_fanfare', id: null });
        case 'playmoncry': {
          const species = typeof a0 === 'string' && a0.startsWith('VAR_') ? String(value(a0)) : String(a0 ?? '');
          return finish({ kind: 'audio', action: 'cry', id: species.replace(/^SPECIES_/, '').toLowerCase() });
        }
        case 'waitmoncry':
          return finish({ kind: 'audio', action: 'wait_cry', id: null });
        case 'setobjectmovementtype': {
          // MOVEMENT_TYPE_BURIED: escondido bajo la arena hasta que ve al jugador.
          if (a1 === 'MOVEMENT_TYPE_BURIED') return finish({ kind: 'object_buried', target: target(a0) });
          const movement = npcMovementOf(String(a1));
          return finish({ kind: 'object_home_facing', target: target(a0), direction: initialFacingOf(String(a1)), ...(movement ? { movement } : {}) });
        }
        case 'incrementgamestat':
          if (typeof a0 === 'string') player = player.incrementStat(a0.replace(/^GAME_STAT_/, '').toLowerCase());
          continue;
        // ScriptMenu_ShowPokemonPic / HidePokemonPic: el Pokémon en su ventana.
        case 'showmonpic':
          return finish({ kind: 'mon_pic', pic: { species: String(named('SPECIES_', a0)).replace(/^SPECIES_/, '').toLowerCase(), left: value(a1), top: value(a2) } });
        case 'hidemonpic':
          return finish({ kind: 'mon_pic', pic: null });
        // ScrCmd_erasebox: "Nopped in Emerald"; textcolor solo cambia el color en Rojo Fuego/Verde Hoja.
        case 'erasebox':
        case 'textcolor':
          continue;
        case 'bufferitemnameplural': {
          // ScrCmd_bufferitemnameplural STR_VAR_n, objeto, cantidad.
          const n = Number(String(a0).replace('STR_VAR_', '')) - 1;
          const item = String(itemArg(a1)).replace(/^ITEM_/, '').toLowerCase();
          const qty = value(cmd.args[2]);
          strVars[n] = env.itemNamePlural?.(item, qty) ?? env.itemName?.(item) ?? item.toUpperCase();
          continue;
        }
        case 'checkitemtype':
          // ScrCmd_checkitemtype: VAR_RESULT = el bolsillo del objeto.
          temps['VAR_RESULT'] = env.itemPocket?.(String(itemArg(a0)).replace(/^ITEM_/, '').toLowerCase()) ?? 0;
          continue;
        default: {
          // Las que solo traducen sus argumentos (MoreOrders.ts).
          const more = moreOrder(cmd.op, cmd.args, { value, named: (prefix, arg) => (typeof arg === 'number' ? this.constantName(prefix, arg) ?? arg : named(prefix, arg)) });
          if (more) return finish(more);
          return finish({ kind: 'unsupported', op: cmd.op, detail: cmd.args.join(', ') });
        }
      }
    }
    throw new Error(`Script en bucle infinito: ${run.stack[0]?.label ?? '?'}`);
  }
}
