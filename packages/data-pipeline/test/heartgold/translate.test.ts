import { afterAll, describe, expect, it } from 'vitest';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { afterStatic, badgeFlag, defeatText, flagName, partnerOf, variableName } from '../../src/heartgold/translate';
import { cleanUp } from './nitro';
import { contextOf, lineOf, single, translate } from './translate.kit';

afterAll(cleanUp);

/** Cada orden del original y lo que sale de ella; entre llaves, los guiones de ayuda. */
const ORDERS: readonly (readonly [theirs: string, ours: string])[] = [
  ['SimpleNPCMsg msg_0014_00000', 'playse SE_SELECT; lockall; faceplayer; message Text_0014_000; waitmessage; waitbuttonpress; closemessage; releaseall'],
  ['LockAll', 'lockall'],
  ['NPCMsg msg_0014_00009', 'message Text_0014_009; waitmessage'],
  ['GetMenuChoice VAR_SPECIAL_RESULT', 'copyvar VAR_0x8010 VAR_RESULT; yesnobox 20 8; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_RESULT 1; subvar VAR_RESULT VAR_0x8011'],
  ['CloseMsg', 'closemessage'],
  ['ReleaseAll', 'releaseall'],
  ['PlaySE SEQ_SE_DP_SELECT', 'playse SE_SELECT'],
  ['WaitButton', 'waitbuttonpress'],
  ['FadeScreen 6, 1, 0, RGB_BLACK', 'fadescreen FADE_TO_BLACK'],
  ['SetVar VAR_SPECIAL_x8000, MOVE_TUTOR_NPC_FRONTIER_TOP_LEFT', 'setvar VAR_0x8000 0'],
  ['AddVar VAR_SPECIAL_x8004, VAR_TEMP_x400F', 'addvar VAR_0x8004 VAR_TEMP_F'],
  ['PartySelectUI', 'special ChoosePartyMon; waitstate; copyvar VAR_0x8011 VAR_0x8004'],
  ['GetPartySelection VAR_SPECIAL_x8001', 'copyvar VAR_0x8001 VAR_0x8011; call_if_eq VAR_0x8011 6 {setvar VAR_0x8001 255; return}'],
  ['GetPartyMonSpecies VAR_SPECIAL_x8001, VAR_SPECIAL_x8002', 'copyvar VAR_0x8010 VAR_RESULT; copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 VAR_0x8001; specialvar VAR_RESULT IsSelectedMonEgg; copyvar VAR_0x8016 VAR_RESULT; specialvar VAR_RESULT ScriptGetPartyMonSpecies; copyvar VAR_0x8004 VAR_0x8012; call_if_eq VAR_0x8016 1 {setvar VAR_RESULT 0; return}; copyvar VAR_0x8002 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['CopyVar VAR_SPECIAL_x8003, VAR_SPECIAL_RESULT', 'copyvar VAR_0x8003 VAR_RESULT'],
  ['BufferPartyMonNick 0, VAR_SPECIAL_x8001', 'bufferpartymonnick STR_VAR_1 VAR_0x8001'],
  ['BufferMoveName 1, VAR_SPECIAL_x8003', 'buffermovename STR_VAR_2 VAR_0x8003'],
  ['WaitSE SEQ_SE_DP_KON', 'waitse'],
  ['Wait 30, VAR_SPECIAL_RESULT', 'delay 30'],
  ['PlayFanfare SEQ_ME_LVUP', 'playfanfare SEQ_ME_LVUP'],
  ['WaitFanfare', 'waitfanfare'],
  ['FacePlayer', 'faceplayer'],
  ['GetCurrentTimeOfDay VAR_SPECIAL_RESULT', 'call Script_TimeOfDay'],
  ['GetPlayerState VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT GetPlayerLook'],
  ['SetAvatarBits PLAYER_TRANSITION_ROCKET', 'setflag FLAG_SYS_ROCKET_COSTUME'],
  ['SetAvatarBits PLAYER_TRANSITION_WALKING', 'clearflag FLAG_SYS_ROCKET_COSTUME; clearflag FLAG_ATHLETE_OUTFIT'],
  ['SetAvatarBits PLAYER_TRANSITION_HEAL', ''],
  ['UpdateAvatarState', 'special RefreshPlayerLook'],
  ['MagnetTrainRide 1, 1, MAP_CASA, 17, 31', 'fadescreen FADE_TO_BLACK; copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 1; special PlayFilm; waitstate; copyvar VAR_0x8004 VAR_0x8012; warpsilent Casa 7 11; waitstate'],
  ['MagnetTrainRide 0, 1, 999, 1, 1', ''],
  ['LegendCutsceneClearBellAnimBegin', ''],
  ['LegendCutsceneWaitCameraPan', 'waitstate'],
  ['Cinematic 2', ''],
  ['ApplyMovement obj_player, _0460', 'applymovement 255 Script_T20_At0460'],
  ['WaitMovement', 'waitmovement 0'],
  ['Call _0216', 'call Script_T20_At0216'],
  ['GoToIfUnset FLAG_WAS_TOLD_ABOUT_POKERUS, _034D', 'goto_if_unset FLAG_WAS_TOLD_ABOUT_POKERUS Script_T20_At034D'],
  ['PartyCountNotEgg VAR_SPECIAL_x8006', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT CountPartyNonEggMons; copyvar VAR_0x8006 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['HallOfFameAnim VAR_SPECIAL_RESULT', 'dofieldeffect FLDEFF_HALL_OF_FAME_RECORD_FRLG; waitfieldeffect FLDEFF_HALL_OF_FAME_RECORD_FRLG'],
  ['PokeCenAnim VAR_SPECIAL_x8006', 'dofieldeffect FLDEFF_POKECENTER_HEAL; waitfieldeffect FLDEFF_POKECENTER_HEAL'],
  ['GetPartyLeadAlive VAR_SPECIAL_x8008', 'specialvar VAR_0x8008 GetFirstAbleMon'],
  ['HealParty', 'special HealPlayerParty'],
  ['PartyHasPokerus VAR_SPECIAL_x8006', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT IsPokerusInParty; copyvar VAR_0x8006 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['SetFlag FLAG_WAS_TOLD_ABOUT_POKERUS', 'setflag FLAG_WAS_TOLD_ABOUT_POKERUS'],
  ['GoToIfSet FLAG_NURSE_NOTICED_CARD, _041D', 'goto_if_set FLAG_NURSE_NOTICED_CARD Script_T20_At041D'],
  ['BufferPlayersName 0', 'bufferstring STR_VAR_1 {PLAYER}'],
  ['Switch VAR_SPECIAL_RESULT', 'copyvar VAR_0x8008 VAR_RESULT'],
  ['Case 0, _04D6', 'goto_if_eq VAR_0x8008 0 Script_T20_At04D6'],
  ['GetPartyCount VAR_SPECIAL_x8004', 'copyvar VAR_0x8010 VAR_RESULT; getpartysize; copyvar VAR_0x8004 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['WaitABPress', 'waitbuttonpress'],
  ['FadeOutBGM 0, 10', 'fadeoutbgm 1'],
  ['ClearFlag FLAG_MAPTEMP_020', 'clearflag FLAG_TEMP_020'],
  ['CallIfSet FLAG_MAPTEMP_020, _0762', 'call_if_set FLAG_TEMP_020 Script_T20_At0762'],
  ['SaveGameNormal VAR_SPECIAL_RESULT', 'special SaveGame; waitstate'],
  ['WaitButtonOrDelay 30', 'delay 30'],
  ['GiveItem VAR_SPECIAL_x8004, VAR_SPECIAL_x8005, VAR_SPECIAL_RESULT', 'additem VAR_0x8004 VAR_0x8005'],
  ['BufferItemName 1, VAR_SPECIAL_x8004', 'bufferitemname STR_VAR_2 VAR_0x8004'],
  ['BufferItemNamePlural 0, VAR_SPECIAL_x8004', 'bufferitemname STR_VAR_1 VAR_0x8004'],
  ['BufferPocketName 2, VAR_SPECIAL_RESULT', 'bufferstring STR_VAR_3 BAG'],
  ['CallIfUnset FLAG_SYS_MET_BILL, _0A78', 'call_if_unset FLAG_SYS_MET_BILL Script_T20_At0A78'],
  ['NonNPCMsg msg_0040_00034', 'message Text_0040_034; waitmessage'],
  ['CheckBadge BADGE_ZEPHYR, VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 0; call_if_set FLAG_BADGE01_GET {setvar VAR_RESULT 1; return}'],
  ['HasItem ITEM_BICYCLE, 1, VAR_SPECIAL_RESULT', 'checkitem ITEM_BICYCLE 1'],
  ['YesNo VAR_SPECIAL_RESULT', 'copyvar VAR_0x8010 VAR_RESULT; yesnobox 20 8; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_RESULT 1; subvar VAR_RESULT VAR_0x8011'],
  ['StopBGM 0', 'fadeoutbgm 0'],
  ['GetPlayerGender VAR_SPECIAL_RESULT', 'checkplayergender'],
  ['TempBGM SEQ_GS_E_SUPPORT_F', 'playbgm SEQ_GS_E_SUPPORT_F 0'],
  ['ResetBGM', 'fadedefaultbgm'],
  ['GetFollowPokePartyIndex VAR_SPECIAL_x8005', 'setvar VAR_0x8005 0'],
  ['MakeObjectInvisible obj_player', 'applymovement 255 {set_invisible}; waitmovement 0'],
  ['GetPlayerCoords VAR_TEMP_x4000, VAR_TEMP_x4001', 'getplayerxy VAR_TEMP_0 VAR_TEMP_1; addvar VAR_TEMP_0 100; addvar VAR_TEMP_1 200'],
  ['MakeObjectVisible obj_player', 'applymovement 255 {set_visible}; waitmovement 0'],
  ['BufferSpeciesName 0, SPECIES_MEWTWO, 0, 0', 'bufferspeciesname STR_VAR_1 SPECIES_MEWTWO'],
  ['CallStd std_prompt_save', ''],
  ['CheckRegisteredPhoneNumber PHONE_CONTACT_BROCK, VAR_TEMP_x4001', 'setvar VAR_TEMP_1 0; call_if_set FLAG_PHONE_CONTACT_BROCK {setvar VAR_TEMP_1 1; return}'],
  ['GetCurrentHour VAR_TEMP_x4000', 'specialvar VAR_TEMP_0 GetCurrentHour'],
  ['RegisterGearNumber PHONE_CONTACT_BROCK', 'setflag FLAG_PHONE_CONTACT_BROCK'],
  ['GetWeekday VAR_SPECIAL_x8004', 'specialvar VAR_0x8004 GetWeekday'],
  ['LoadNPCTrade 11', 'setvar VAR_0x8014 11'],
  ['NPCTradeGetReqSpecies VAR_SPECIAL_RESULT', 'copyvar VAR_0x8005 VAR_0x8014; specialvar VAR_RESULT GetInGameTradeSpeciesInfo'],
  ['NPCTradeExec VAR_SPECIAL_x8004', 'copyvar VAR_0x8004 VAR_0x8004; copyvar VAR_0x8005 VAR_0x8014; special CreateInGameTradePokemon; special DoInGameTradeScene; waitstate'],
  ['NPCTradeEnd', ''],
  ['BufferRivalsName 1', 'bufferstring STR_VAR_2 {RIVAL}'],
  ['GetStarterChoice VAR_SPECIAL_RESULT', 'copyvar VAR_RESULT VAR_STARTER_SPECIES'],
  ['TrainerBattle TRAINER_RIVAL_SILVER_15, 0, 0, 0', 'trainerbattle_no_intro TRAINER_RIVAL_SILVER_15 Text_Defeat_RIVAL_SILVER_15'],
  ['CheckBattleWon VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 1'],
  ['WhiteOut', 'end'],
  ['PlayCry SPECIES_CLEFAIRY, 0', 'playmoncry SPECIES_CLEFAIRY 0'],
  ['HasSpaceForItem VAR_SPECIAL_x8004, VAR_SPECIAL_x8005, VAR_SPECIAL_RESULT', 'checkitemspace VAR_0x8004 VAR_0x8005'],
  ['WaitCry', 'waitmoncry'],
  ['WildBattle SPECIES_MEWTWO, 70, 0', 'setwildbattle SPECIES_MEWTWO 70; dowildbattle'],
  ['GetStaticEncounterOutcome VAR_TEMP_x4002', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT GetBattleOutcome; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; copyvar VAR_TEMP_2 VAR_0x8011; call_if_eq VAR_0x8011 4 {setvar VAR_TEMP_2 5; return}; call_if_eq VAR_0x8011 7 {setvar VAR_TEMP_2 4; return}'],
  ['PlayBGM SEQ_SILENCE_DUNGEON', 'playbgm SEQ_SILENCE_DUNGEON 0'],
  ['GetPlayerFacing VAR_SPECIAL_RESULT', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT GetPlayerFacingDirection; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; call_if_eq VAR_0x8011 1 {setvar VAR_RESULT 1; return}; call_if_eq VAR_0x8011 2 {setvar VAR_RESULT 0; return}; call_if_eq VAR_0x8011 3 {setvar VAR_RESULT 2; return}; call_if_eq VAR_0x8011 4 {setvar VAR_RESULT 3; return}'],
  ['GiveBadge BADGE_VOLCANO', 'setflag FLAG_BADGE15_GET'],
  ['GoToIfNoItemSpace ITEM_TM50, 1, _01AC', 'copyvar VAR_0x8004 ITEM_TM50; copyvar VAR_0x8005 1; checkitemspace ITEM_TM50 1; goto_if_eq VAR_RESULT 0 Script_T20_At01AC'],
  ['GiveItemNoCheck ITEM_TM70, 1', 'giveitem ITEM_TM70 1'],
  ['GetGameVersion VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 7'],
  ['CreateRoamer 0', 'setvar VAR_ROAMER_RELEASED 0; special InitRoamer'],
  ['BufferInt 0, VAR_BLUE_CARD_POINTS', 'buffernumberstring STR_VAR_1 VAR_BLUE_CARD_POINTS'],
  ['GetItemQuantity ITEM_BASEMENT_KEY, VAR_SPECIAL_RESULT', 'checkitem ITEM_BASEMENT_KEY 1'],
  ['GoToIfDefeated TRAINER_TEAM_ROCKET_F_GRUNT_4, _01F6', 'goto_if_defeated TRAINER_TEAM_ROCKET_F_GRUNT_4 Script_T20_At01F6'],
  ['SetTrainerFlag TRAINER_TEAM_ROCKET_F_GRUNT_4', 'settrainerflag TRAINER_TEAM_ROCKET_F_GRUNT_4'],
  ['ScreenShake 0, 2, 10, 6', 'setvar VAR_0x8004 0; setvar VAR_0x8005 2; setvar VAR_0x8006 8; setvar VAR_0x8007 4; special ShakeCamera; waitstate'],
  ['SetObjectFacingAndUpdateDraw 2, 2', 'turnobject 3 DIR_WEST'],
  ['TakeItem ITEM_SECRETPOTION, 1, VAR_SPECIAL_RESULT', 'removeitem ITEM_SECRETPOTION 1'],
  ['BufferMonSpeciesName 0, VAR_SPECIAL_RESULT', 'copyvar VAR_0x8010 VAR_RESULT; copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 VAR_RESULT; specialvar VAR_RESULT ScriptGetPartyMonSpecies; copyvar VAR_0x8004 VAR_0x8012; bufferspeciesname STR_VAR_1 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['Random VAR_SPECIAL_RESULT, 4', 'random 4'],
  ['PlayHideoutAlarm', 'playse SE_PIN'],
  ['SubVar VAR_TEMP_x4001, 1', 'subvar VAR_TEMP_1 1'],
  ['RocketTrapBattle SPECIES_KOFFING, 21', 'setwildbattle SPECIES_KOFFING 21; dowildbattle'],
  ['StaticWildWonOrCaughtCheck VAR_TEMP_x4000, 1', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT GetBattleOutcome; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_TEMP_0 1; call_if_eq VAR_0x8011 1 {setvar VAR_TEMP_0 0; return}; call_if_eq VAR_0x8011 7 {setvar VAR_TEMP_0 0; return}'],
  ['MultiBattle TRAINER_PKMN_TRAINER_LANCE_LANCE, TRAINER_EXECUTIVE_ARIANA_ARIANA_2, TRAINER_TEAM_ROCKET_GRUNT_25, 1', 'multi_2_vs_2 TRAINER_EXECUTIVE_ARIANA_ARIANA_2 Text_Defeat_EXECUTIVE_ARIANA_ARIANA_2 TRAINER_TEAM_ROCKET_GRUNT_25 Text_Defeat_TEAM_ROCKET_GRUNT_25 PARTNER_PKMN_TRAINER_LANCE_LANCE'],
  ['GoToIfNotDefeated TRAINER_TEAM_ROCKET_F_GRUNT_5, _004F', 'goto_if_not_defeated TRAINER_TEAM_ROCKET_F_GRUNT_5 Script_T20_At004F'],
  ['GetFriendSprite VAR_OBJ_0', 'copyvar VAR_0x8010 VAR_RESULT; checkplayergender; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; call_if_eq VAR_0x8011 0 {setvar VAR_OBJ_GFX_ID_0 SPRITE_HEROINE; return}; call_if_eq VAR_0x8011 1 {setvar VAR_OBJ_GFX_ID_0 SPRITE_HERO; return}'],
  ['SetOrCopyVar VAR_SPECIAL_x8006, VAR_SPECIAL_RESULT', 'copyvar VAR_0x8006 VAR_RESULT'],
  ['NicknameInput VAR_TEMP_x4009, VAR_TEMP_x400A', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 VAR_TEMP_9; special ChangePokemonNickname; waitstate; copyvar VAR_0x8004 VAR_0x8012; setvar VAR_TEMP_A 0'],
  ['ShowMoneyBox 20, 2', 'showmoneybox 0 0'],
  ['HasEnoughMoneyImmediate VAR_SPECIAL_RESULT, 500', 'checkmoney 500'],
  ['HideMoneyBox', 'hidemoneybox'],
  ['SubMoneyImmediate 500', 'removemoney 500'],
  ['UpdateMoneyBox', 'updatemoneybox'],
  ['ChangeObjectMovement 0, 9', 'setobjectmovementtype 1 MOVEMENT_TYPE_NONE'],
  ['GiveMon SPECIES_TYROGUE, 10, 0, 0, 0, VAR_SPECIAL_RESULT', 'givemon SPECIES_TYROGUE 10'],
  ['HOFCredits 1', 'special EnterHallOfFame; waitstate'],
  ['CountPCEmptySpace VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT ScriptCheckFreePokemonStorageSpace'],
  ['NatDexFlagAction 2, VAR_TEMP_x4000', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT IsNationalPokedexEnabled; copyvar VAR_TEMP_0 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['HasEnoughMoneyVar VAR_SPECIAL_RESULT, VAR_SPECIAL_x8001', 'checkmoney VAR_0x8001'],
  ['SubMoneyVar VAR_SPECIAL_x8001', 'removemoney VAR_0x8001'],
  ['BufferItemNameIndef 1, VAR_SPECIAL_x8004', 'bufferitemname STR_VAR_2 VAR_0x8004'],
  ['BufferTMHMMoveName 2, VAR_SPECIAL_x8004', 'buffermovename STR_VAR_3 VAR_0x8004'],
  ['GetPartySlotWithMove VAR_SPECIAL_RESULT, MOVE_CUT', 'checkpartymove MOVE_CUT'],
  ['StrengthFlagAction 2, VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 0; call_if_set FLAG_SYS_USE_STRENGTH {setvar VAR_RESULT 1; return}'],
  ['RockClimb VAR_SPECIAL_x8004', 'goto EventScript_UseRockClimb'],
  ['Surf VAR_SPECIAL_x8004', 'goto EventScript_UseSurf'],
  ['Waterfall VAR_SPECIAL_x8004', 'goto EventScript_UseWaterfall'],
  ['CountJohtoDexSeen VAR_SPECIAL_x8004', 'copyvar VAR_0x8011 VAR_0x8004; copyvar VAR_0x8012 VAR_0x8005; copyvar VAR_0x8013 VAR_0x8006; setvar VAR_0x8004 0; specialvar VAR_0x8010 ScriptGetPokedexInfo; copyvar VAR_0x8010 VAR_0x8005; copyvar VAR_0x8004 VAR_0x8011; copyvar VAR_0x8005 VAR_0x8012; copyvar VAR_0x8006 VAR_0x8013; copyvar VAR_0x8004 VAR_0x8010'],
  ['CountJohtoDexOwned VAR_SPECIAL_x8005', 'copyvar VAR_0x8011 VAR_0x8004; copyvar VAR_0x8012 VAR_0x8005; copyvar VAR_0x8013 VAR_0x8006; setvar VAR_0x8004 0; specialvar VAR_0x8010 ScriptGetPokedexInfo; copyvar VAR_0x8010 VAR_0x8006; copyvar VAR_0x8004 VAR_0x8011; copyvar VAR_0x8005 VAR_0x8012; copyvar VAR_0x8006 VAR_0x8013; copyvar VAR_0x8005 VAR_0x8010'],
  ['CheckJohtoDexComplete VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT HasAllHoennMons'],
  ['CountNationalDexSeen VAR_SPECIAL_x8004', 'copyvar VAR_0x8011 VAR_0x8004; copyvar VAR_0x8012 VAR_0x8005; copyvar VAR_0x8013 VAR_0x8006; setvar VAR_0x8004 1; specialvar VAR_0x8010 ScriptGetPokedexInfo; copyvar VAR_0x8010 VAR_0x8005; copyvar VAR_0x8004 VAR_0x8011; copyvar VAR_0x8005 VAR_0x8012; copyvar VAR_0x8006 VAR_0x8013; copyvar VAR_0x8004 VAR_0x8010'],
  ['CountNationalDexOwned VAR_SPECIAL_x8005', 'copyvar VAR_0x8011 VAR_0x8004; copyvar VAR_0x8012 VAR_0x8005; copyvar VAR_0x8013 VAR_0x8006; setvar VAR_0x8004 1; specialvar VAR_0x8010 ScriptGetPokedexInfo; copyvar VAR_0x8010 VAR_0x8006; copyvar VAR_0x8004 VAR_0x8011; copyvar VAR_0x8005 VAR_0x8012; copyvar VAR_0x8006 VAR_0x8013; copyvar VAR_0x8005 VAR_0x8010'],
  ['CheckNationalDexComplete VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT HasAllMons'],
  ['SetObjectFacing obj_P01R0101_seaman_2, DIR_SOUTH', 'turnobject obj_P01R0101_seaman_2 DIR_SOUTH'],
  ['FadeInBGM 10', 'fadedefaultbgm'],
  ['ClosePokemonPicWindow', 'hidemonpic'],
  ['NPCMsgAutoScrollInLink msg_0043_00211', 'message Text_0043_211; waitmessage'],
  ['DirectionSignpostEx 1, 4, msg_0319_R01_00000', 'lockall; msgbox Text_0319_000 MSGBOX_DEFAULT; releaseall'],
  ['TakeItemNoCheck ITEM_RED_SCALE, 1', 'removeitem ITEM_RED_SCALE 1'],
  ['GivePokedex', 'setflag FLAG_SYS_POKEDEX_GET'],
  ['SetObjectMovementType obj_R34_gsoldman1, 16', 'setobjectmovementtype obj_R34_gsoldman1 MOVEMENT_TYPE_FACE_LEFT'],
  ['ShowPokemonPicWindow SPECIES_BULBASAUR, 0', 'showmonpic SPECIES_BULBASAUR 10 3'],
  ['LatiCaughtCheck VAR_SPECIAL_RESULT', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT GetBattleOutcome; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_RESULT 1; call_if_eq VAR_0x8011 7 {setvar VAR_RESULT 0; return}'],
  ['GiveCoins 50', 'addcoins 50'],
  ['GetCoinAmount VAR_SPECIAL_x8006', 'copyvar VAR_0x8010 VAR_RESULT; checkcoins VAR_RESULT; copyvar VAR_0x8006 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['TakeCoins 2000', 'removecoins 2000'],
  ['CallIfNotDefeated TRAINER_LASS_LINDA, _0130', 'call_if_not_defeated TRAINER_LASS_LINDA Script_T20_At0130'],
  ['BufferFriendsName 0', 'bufferstring STR_VAR_1 {FRIEND}'],
  ['ChooseStarter', 'special ChooseStarter; waitstate'],
  ['SetStarterChoice VAR_TEMP_x4001', 'copyvar VAR_STARTER_SPECIES VAR_TEMP_1'],
  ['NameRival VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 0'],
  ['GiveRunningShoes', 'setflag FLAG_SYS_B_DASH'],
  ['GiveTogepiEgg', 'giveegg SPECIES_TOGEPI'],
  ['GiveEgg SPECIES_MAREEP, MAPLOC(METLOC_PRIMO)', 'giveegg SPECIES_MAREEP'],
  ['BufferTrainerClassNameIndef 0, VAR_SPECIAL_x8005', 'bufferstring STR_VAR_1 Text_Unknown'],
  ['AddMoney 300', 'addmoney 300'],
  ['EncounterMusic VAR_SPECIAL_x8004', ''],
  ['GoToIf eq, _01', 'goto_if_eq VAR_RESULT 0 Script_T20_At01'],
  ['CallIf ne, _01', 'call_if_ne VAR_RESULT 0 Script_T20_At01'],
  ['CallIfDefeated TRAINER_A, _01', 'call_if_defeated TRAINER_A Script_T20_At01'],
  ['ClearTrainerFlag TRAINER_A', 'cleartrainerflag TRAINER_A'],
  ['TrainerTips 3', 'lockall; msgbox Text_0542_003 MSGBOX_DEFAULT; releaseall'],
  ['DirectionSignpost msg_0319_R01_00004', 'lockall; msgbox Text_0319_004 MSGBOX_DEFAULT; releaseall'],
  ['WaitButtonOrWalkAway', 'waitbuttonpress'],
  ['GoToIfNoItemSpace2 ITEM_POTION, 2, _01', 'copyvar VAR_0x8004 ITEM_POTION; copyvar VAR_0x8005 2; checkitemspace ITEM_POTION 2; goto_if_eq VAR_RESULT 0 Script_T20_At01'],
  ['BufferVarNumber 4, VAR_TEMP_x4001', 'buffernumberstring STR_VAR_6 VAR_TEMP_1'],
  ['BufferTrainerName 0, 1', 'bufferstring STR_VAR_1 Text_Unknown'],
  ['BufferUnionRoomAvatarChoices', ''],
  ['BufferDeptStoreFloorNo 0, 0', 'bufferstring STR_VAR_1 Text_0191_122'],
  ['BufferDeptStoreFloorNo 1, 3', 'bufferstring STR_VAR_2 Text_0191_118'],
  ['GetDynamicWarpFloorNo VAR_ELEVATOR_LAST_FLOOR', 'special GetElevatorFloor; copyvar VAR_ELEVATOR_LAST_FLOOR VAR_ELEVATOR_FLOOR'],
  ['ElevatorCurFloorBox 20, 1, VAR_A, VAR_A', ''],
  ['NonNPCMsgExtern 0, 2', 'message Text_0752_002; waitmessage'],
  ['RestartCurrentScript', 'return'],
  ['GoTo _01', 'goto Script_T20_At01'],
  ['ShipVoyage 0, 0, MAP_CASA, 24, 29', 'warpsilent Casa 14 9'],
  ['ShipVoyage 0, 0, MAP_NADA, 24, 29', ''],
  ['Warp MAP_CASA, 0, VAR_TEMP_x4000, 30, 1', 'copyvar VAR_0x8012 VAR_TEMP_0; subvar VAR_0x8012 10; warpsilent Casa VAR_0x8012 10'],
  ['SetDynamicWarp MAP_NADA, 0, 1, 1, 1', ''],
  ['GiveMon SPECIES_EEVEE, 5, ITEM_ORAN_BERRY, 0, 0, VAR_TEMP_x4002', 'copyvar VAR_0x8010 VAR_RESULT; givemon SPECIES_EEVEE 5 ITEM_ORAN_BERRY; copyvar VAR_TEMP_2 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010'],
  ['WildBattle SPECIES_GYARADOS, 30, 1', 'setflag FLAG_SHINY_ENCOUNTER; setwildbattle SPECIES_GYARADOS 30; dowildbattle; clearflag FLAG_SHINY_ENCOUNTER'],
  ['StrengthFlagAction 1', 'setflag FLAG_SYS_USE_STRENGTH'],
  ['StrengthFlagAction 0', 'clearflag FLAG_SYS_USE_STRENGTH'],
  ['NatDexFlagAction 1', 'special EnableNationalPokedex'],
  ['PlayFanfare VAR_SPECIAL_RESULT', 'playfanfare SEQ_ME_HYOUKA1'],
  ['FadeScreen 6, 1, 1, RGB_WHITE', 'fadescreen FADE_FROM_WHITE'],
  ['ApplyMovement obj_partner_poke, _01', ''],
  ['ApplyMovement 243, _01', 'applymovement 243 Script_T20_At01'],
  ['ApplyMovement 0, _01', 'applymovement 1 Script_T20_At01'],
  ['MakeObjectInvisible obj_T20_stop_2', ''],
  ['MakeObjectVisible obj_partner_poke', ''],
  ['GetPersonCoords 6, VAR_TEMP_x4000, VAR_TEMP_x4001', 'getobjectxy 7 VAR_TEMP_0 VAR_TEMP_1; addvar VAR_TEMP_0 100; addvar VAR_TEMP_1 200'],
  ['PhoneCall PHONE_CONTACT_PROF__ELM, 0, 1', 'bufferstring STR_VAR_1 {PLAYER}; copyvar VAR_0x8010 VAR_RESULT; checkplayergender; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; call_if_eq VAR_0x8011 0 {pokenavcall Text_0716_035; return}; call_if_eq VAR_0x8011 1 {pokenavcall Text_0716_036; return}'],
  ['PhoneCall PHONE_CONTACT_MOTHER, 0, 0', 'bufferstring STR_VAR_1 {PLAYER}; message Text_0664_022; waitmessage; setflag FLAG_TALKED_TO_MOM_AFTER_NAMING_RIVAL; copyvar VAR_0x8010 VAR_RESULT; yesnobox 20 8; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; call_if_eq VAR_0x8011 1 {message Text_0664_025; waitmessage; setflag FLAG_SYS_MOMS_SAVINGS; return}; call_if_eq VAR_0x8011 0 {message Text_0664_026; waitmessage; clearflag FLAG_SYS_MOMS_SAVINGS; return}; waitbuttonpress; closemessage'],
  ['PhoneCall PHONE_CONTACT_NADIE, 0, 0', ''],
  ['GetDexEvalResult 1, VAR_SPECIAL_RESULT, 0', ''],
  ['SetSpecialSpawnWarp MAP_CASA, 1, 1', ''],
  ['CallStd std_receive_accessory', ''],
  ['CallStd std_give_item_verbose', 'giveitem VAR_0x8004 VAR_0x8005'],
  ['CallStd std_que_no_existe', ''],
  ['SetVar VAR_TEMP_x4000, MI_NUMERO', 'setvar VAR_TEMP_0 42'],
  ['SetVar VAR_TEMP_x4000, TRUE', 'setvar VAR_TEMP_0 1'],
  ['SetVar VAR_TEMP_x4000, FALSE', 'setvar VAR_TEMP_0 0'],
  ['SetVar VAR_TEMP_x4000, DIR_WEST', 'setvar VAR_TEMP_0 2'],
  ['SetVar VAR_TEMP_x4000, msg_0542_T20_00003', 'setvar VAR_TEMP_0 3'],
  ['SetVar VAR_TEMP_x4000, MAP_CASA', 'setvar VAR_TEMP_0 Casa'],
  ['SetVar VAR_TEMP_x4000, MAP_NADA', 'setvar VAR_TEMP_0 MAP_NADA'],
  ['SetVar VAR_TEMP_x4000, 0x10', 'setvar VAR_TEMP_0 16'],
  ['SetVar VAR_SPECIAL_LAST_TALKED, obj_T20_silver', 'setvar VAR_LAST_TALKED 3'],
  ['SetVar VAR_OBJ_10, obj_nadie', 'setvar VAR_OBJ_GFX_ID_A 0'],
  ['SetVar VAR_TEMP_x4000, obj_player', 'setvar VAR_TEMP_0 255'],
  ['SetFlag FLAG_GAME_CLEAR', 'setflag FLAG_SYS_GAME_CLEAR'],
  ['GiveBadge 8', 'setflag FLAG_BADGE09_GET'],
  ['HidePerson VAR_SPECIAL_x8004', 'removeobject VAR_0x8004'],
  ['MovePersonFacing obj_T20_mama, 105, 0, VAR_TEMP_x4000, DIR_NADA', 'copyvar VAR_0x8013 VAR_TEMP_0; subvar VAR_0x8013 200; setobjectxyperm obj_T20_mama 5 VAR_0x8013; copyvar VAR_0x8013 VAR_TEMP_0; subvar VAR_0x8013 200; setobjectxy obj_T20_mama 5 VAR_0x8013'],
  ['SetObjectFacing obj_T20_mama, 9', 'turnobject obj_T20_mama DIR_SOUTH'],
  ['OrdenPerdida 1, VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 0'],
  ['CheckFlag FLAG_UNK, VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0; call_if_set FLAG_UNK {setvar VAR_TEMP_0 1; return}'],
  ['Lock obj_T20_mama', ''],
  ['SpinObject obj_T20_mama', ''],
  ['ShowPerson obj_T20_mama', 'addobject obj_T20_mama'],
  ['MovePerson obj_T20_mama, 105, 210', 'setobjectxyperm obj_T20_mama 5 10; setobjectxy obj_T20_mama 5 10'],
  ['AlphPuzzle 2', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 2; special OpenTilePuzzle; waitstate; copyvar VAR_0x8004 VAR_0x8012'],
  ['OpenAlphHiddenRoom 1', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 1; special ShowPlaque; waitstate; copyvar VAR_0x8004 VAR_0x8012'],
  ['FollowMonIsActive VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0'],
  ['GetPhoneBookRematch PHONE_CONTACT_BROCK, VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0; call_if_set FLAG_PHONE_SEEKING_BROCK {setvar VAR_TEMP_0 1; return}'],
  ['ClearPhoneRematchSeeking PHONE_CONTACT_BROCK', 'clearflag FLAG_PHONE_SEEKING_BROCK'],
  ['SetPhoneCallTrigger 4', 'setflag FLAG_PHONE_4'],
  ['UnsetPhoneCallTrigger 4', 'clearflag FLAG_PHONE_4'],
  ['SetPokegearMapUnlockLevel 2', 'setvar VAR_POKEGEAR_MAP 2'],
  ['GetSaveFileState VAR_TEMP_x4000', 'setvar VAR_TEMP_0 1'],
  ['MsgFont3 msg_0014_00001', 'message Text_0014_001; waitmessage'],
  ['VermilionGymCanCheck 5, VAR_TEMP_x4000', 'call_if_eq VAR_MACHINE_GATE_1 0 {setvar VAR_TEMP_0 0; call_if_eq VAR_MACHINE_CAN_1 5 {setvar VAR_TEMP_0 1; return}; return}; call_if_eq VAR_MACHINE_GATE_1 1 {setvar VAR_TEMP_0 3; call_if_eq VAR_MACHINE_CAN_2 5 {setvar VAR_TEMP_0 2; return}; call_if_eq VAR_MACHINE_GATE_2 1 {setvar VAR_TEMP_0 4; return}; return}'],
  ['OrdenPerdida 1', ''],
  ['FollowMonFacePlayer', ''],
];

describe('las órdenes de HeartGold', () => {
  it.each(ORDERS)('%s', (theirs, ours) => {
    expect(single(theirs)).toBe(ours);
  });

  it('los interruptores de Carmín: el segundo cae en un cubo que toca al primero', () => {
    const line = single('ResampleVermilionGymCans');
    // Los quince cubos, en tres filas de cinco.
    for (let first = 0; first < 15; first++) {
      const from = line.indexOf(`call_if_eq VAR_MACHINE_CAN_1 ${first} {`);
      const next = line.indexOf(`call_if_eq VAR_MACHINE_CAN_1 ${first + 1} {`);
      const beside = [...line.slice(from, next < 0 ? undefined : next).matchAll(/VAR_MACHINE_CAN_2 (\d+)/g)].map((m) => Number(m[1]));
      const [x, y] = [first % 5, Math.floor(first / 5)];
      expect(beside).toEqual(Array.from({ length: 15 }, (_, i) => i).filter((i) => Math.abs((i % 5) - x) + Math.abs(Math.floor(i / 5) - y) === 1));
    }
  });

  it('alguien del teléfono dicho por su número', () => {
    const contacts = ['PHONE_CONTACT_MOTHER', 'PHONE_CONTACT_JOEY'];
    expect([1, 7].map((n) => single(`ClearPhoneRematchSeeking ${n}`, contextOf({ contacts })))).toEqual(['clearflag FLAG_PHONE_SEEKING_JOEY', 'clearflag FLAG_PHONE_SEEKING_']);
  });

  it('lo que no sabe hacer se apunta, salvo lo que en GBA no se ve', () => {
    const context = contextOf();
    single('OrdenPerdida 1, VAR_SPECIAL_RESULT', context);
    single('FollowMonFacePlayer', context);
    expect(context.lost).toEqual(['OrdenPerdida']);
  });
});

describe('los nombres', () => {
  it('variables, banderas, medallas y entrenadores', () => {
    expect(['VAR_SPECIAL_RESULT', 'VAR_SPECIAL_LAST_TALKED', 'VAR_SPECIAL_x8004', 'VAR_TEMP_x4000', 'VAR_TEMP_x400A', 'VAR_OBJ_15', 'VAR_SCENE_ELMS_LAB'].map(variableName))
      .toEqual(['VAR_RESULT', 'VAR_LAST_TALKED', 'VAR_0x8004', 'VAR_TEMP_0', 'VAR_TEMP_A', 'VAR_OBJ_GFX_ID_F', 'VAR_SCENE_ELMS_LAB']);
    expect(['FLAG_GAME_CLEAR', 'FLAG_MAPTEMP_001', 'FLAG_UNK'].map(flagName)).toEqual(['FLAG_SYS_GAME_CLEAR', 'FLAG_TEMP_001', 'FLAG_UNK']);
    expect(['0', 'BADGE_EARTH', '8'].map(badgeFlag)).toEqual(['FLAG_BADGE01_GET', 'FLAG_BADGE16_GET', 'FLAG_BADGE09_GET']);
    expect([defeatText('TRAINER_A'), defeatText(undefined), partnerOf('TRAINER_A'), partnerOf(undefined)]).toEqual(['Text_Defeat_A', 'Text_Defeat_', 'PARTNER_A', 'PARTNER_']);
  });
});

describe('un guion entero', () => {
  it('sigue por el de debajo si no acaba, y lo de detrás de un final no se lee', () => {
    const { labels } = translate('scr_seq_T20_000:\n\tLockAll\n_0010:\n\tGoToIfEq scr_seq_T20_farfetchd\n\tCall std_nurse_joy\n\tEnd\n\tReleaseAll\nscr_seq_T20_farfetchd:\n\tReleaseAll\n');
    expect(lineOf(labels, 'Script_T20_000')).toBe('lockall; goto Script_T20_At0010');
    expect(lineOf(labels, 'Script_T20_At0010')).toBe('goto_if_eq VAR_RESULT 0 Script_T20_farfetchd; call Script_0002_000; end');
    expect(lineOf(labels, 'Script_T20_farfetchd')).toBe('releaseall; end');
  });

  it('las comparaciones usan lo último que se ha comparado', () => {
    expect(lineOf(translate('_0:\n\tCompare VAR_SPECIAL_x8004, 3\n\tGoToIfGe _1\n\tCallIfLt _1\n').labels, 'Script_T20_At0')).toBe('goto_if_ge VAR_0x8004 3 Script_T20_At1; call_if_lt VAR_0x8004 3 Script_T20_At1; end');
  });

  it('un menú junta sus opciones, y lo elegido vale lo que valía', () => {
    const { labels, multichoices } = translate('_0:\n\tMenuInit 1, 1, 0, 1, VAR_TEMP_x4000\n\tMenuItemAdd msg_0191_00063, 255, 0\n\tMenuItemAdd 4, 255, 9\n\tMenuExec\n\tMenuExec\n');
    expect(multichoices).toEqual({ MULTI_T20_0: ['0191:63', '0542:4'] });
    expect(lineOf(labels, 'Script_T20_At0')).toBe('copyvar VAR_0x8010 VAR_RESULT; multichoice 0 0 MULTI_T20_0 0; copyvar VAR_0x8011 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; copyvar VAR_TEMP_0 VAR_0x8011; '
      + 'call_if_eq VAR_0x8011 1 {setvar VAR_TEMP_0 9; return}; call_if_eq VAR_0x8011 127 {setvar VAR_TEMP_0 65534; return}; end');
  });

  it('uno que no se puede cerrar con B y ya va en orden no necesita cambios', () => {
    const { labels, multichoices } = translate('_0:\n\tMultichoiceInitStdGmm 1, 1, 0, 0, VAR_SPECIAL_RESULT\n\tMultichoiceItemAdd 7, 0\n\tMultichoiceItemAdd 8, VAR_RARA\n\tMultichoiceExec\n');
    expect(multichoices).toEqual({ MULTI_T20_0: ['0191:7', '0191:8'] });
    expect(lineOf(labels, 'Script_T20_At0')).toBe('multichoice 0 0 MULTI_T20_0 1; end');
  });

  it('en un menú, los huecos se dejan: los rellena el motor al abrirlo', () => {
    const { multichoices } = translate('_0:\n\tMultichoiceInitStdGmm 1, 1, 0, 0, VAR_SPECIAL_RESULT\n\tMultichoiceItemAdd 7, 0\n\tMultichoiceExec\n', contextOf({ message: () => '{STR_VAR_1} CUP' }));
    expect(multichoices).toEqual({ MULTI_T20_0: ['{STR_VAR_1} CUP'] });
  });

  it('la valoración de la Pokédex elige el texto según los capturados, y luego lo dice', () => {
    const { labels } = translate('_0:\n\tGetDexEvalResult 0, VAR_SPECIAL_x8004, VAR_SPECIAL_x8000\n\tNonNPCMsgVar VAR_SPECIAL_x8004\n');
    const line = lineOf(labels, 'Script_T20_At0');
    expect(line).toContain('specialvar VAR_RESULT CountRatedRegional; copyvar VAR_0x8015 VAR_RESULT;');
    expect(line).toContain('setvar VAR_0x8004 7; call_if_eq VAR_0x8011 1 {setvar VAR_0x8004 8; return}; call_if_le VAR_0x8015 20 {setvar VAR_0x8004 6; return}; call_if_le VAR_0x8015 10 {setvar VAR_0x8004 5; return}');
    expect(line).toContain('call_if_eq VAR_0x8004 5 {message Text_0542_005; waitmessage; return}');
    expect(line).toContain('call_if_eq VAR_0x8004 8 {message Text_0542_008; waitmessage; return}');
  });

  it('los textos de fuera salen del último banco pedido', () => {
    expect(lineOf(translate('_0:\n\tGetStdMsgNaix 2, VAR_SPECIAL_RESULT\n\tMsgBoxExtern VAR_SPECIAL_RESULT, 1\n\tGetStdMsgNaix 9, VAR_SPECIAL_RESULT\n\tMsgBoxExtern VAR_SPECIAL_RESULT, 1\n').labels, 'Script_T20_At0'))
      .toBe('message Text_0030_001; waitmessage; message Text_0030_001; waitmessage; end');
  });

  it('las listas de pasos salen como movimientos', () => {
    const context = contextOf();
    expect(lineOf(translate('_0:\n\tWalkNormalNorth 2\n\tDelay8\n\tEmoteExclamationMark\n\tRaro\n\tEndMovement\n', context).labels, 'Script_T20_At0')).toBe('walk_up walk_up delay_8 emote_exclamation_mark');
    expect(context.lost).toEqual(['Raro']);
  });
});

describe('preguntar por alguien del mapa', () => {
  it('su casilla se pregunta al motor y se cuenta como en el original; quien sigue al jugador está donde él', () => {
    // De dónde se viene: los dos muelles, por el número de su cubierta; sin ellos, un cero.
    expect(single('GetPreviousMapId VAR_TEMP_x4000')).toBe('setvar VAR_TEMP_0 0');
    expect(single('GetPreviousMapId VAR_TEMP_x4000', contextOf({ map: (n) => (n === '330' ? { name: 'Muelle', origin: { x: 0, z: 0 } } : null) }))).toBe('setvar VAR_TEMP_0 0; camefrom VAR_TEMP_0 Muelle 330');
    expect(single('GetPersonCoords obj_T20_silver, VAR_TEMP_x4000, VAR_TEMP_x4001')).toBe('getobjectxy obj_T20_silver VAR_TEMP_0 VAR_TEMP_1; addvar VAR_TEMP_0 100; addvar VAR_TEMP_1 200');
    expect(single('GetPersonCoords obj_partner_poke, VAR_TEMP_x4000, VAR_TEMP_x4001')).toContain('getplayerxy VAR_TEMP_0 VAR_TEMP_1');
  });

  it('hacia dónde mira, con las direcciones del original', () => {
    expect(single('GetObjectFacing 4, VAR_TEMP_x4000')).toBe('getobjectfacing 5 VAR_0x8011; '
      + [[1, 1], [2, 0], [3, 2], [4, 3]].map(([ours, theirs]) => `call_if_eq VAR_0x8011 ${ours} {setvar VAR_TEMP_0 ${theirs}; return}`).join('; '));
  });
});

describe('tras un Pokémon quieto', () => {
  const text = 'scr_seq_T20_000:\n\tGoToIfSet FLAG_ENGAGING_STATIC_POKEMON, _10\n\tEnd\n_10:\n\tGoToIfSet FLAG_X, _20\n\tHidePerson obj_a\n_20:\n\tClearFlag FLAG_ENGAGING_STATIC_POKEMON\n\tEnd\nscr_seq_T20_001:\n\tWildBattle SPECIES_LUGIA, 45, 0\n\tEnd\n';

  it('se copia lo que lo quita al cargar el mapa, y se llama al acabar el combate', () => {
    expect(afterStatic(parseBlocks(text)).map((b) => `${b.name}: ${b.commands.map((c) => [c.op, ...c.args].join(' ')).join('; ')}`)).toEqual([
      '_AfterBattle: GoToIfSet FLAG_X _AfterBattle_20; HidePerson obj_a; GoTo _AfterBattle_20', '_AfterBattle_20: ClearFlag FLAG_ENGAGING_STATIC_POKEMON; Return',
    ]);
    const { labels } = translate(text);
    expect(lineOf(labels, 'Script_T20_001')).toBe('setwildbattle SPECIES_LUGIA 45; dowildbattle; call Script_T20_AtAfterBattle; end');
    expect(lineOf(labels, 'Script_T20_AtAfterBattle_20')).toBe('clearflag FLAG_ENGAGING_STATIC_POKEMON; return');
  });

  it('sin ninguno no hay nada que copiar', () => {
    expect(afterStatic(parseBlocks('_0:\n\tEnd\n'))).toEqual([]);
  });
});
