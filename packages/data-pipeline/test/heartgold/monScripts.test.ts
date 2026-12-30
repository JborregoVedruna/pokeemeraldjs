import { describe, expect, it } from 'vitest';
import { FOSSIL_NAMES } from '../../src/heartgold/monScripts';
import { lineOf, single, translate } from './translate.kit';

/** Cada orden del original con lo que sale de ella. */
const ORDERS: readonly (readonly [string, string])[] = [
  // Elegir a uno.
  ['PartySelectUI', 'special ChoosePartyMon; waitstate; copyvar VAR_0x8011 VAR_0x8004'],
  ['ChoosePartyMonForTrade', 'special ChoosePartyMon; waitstate; copyvar VAR_0x8011 VAR_0x8004'],
  ['ChoosePartyMonForDayCare VAR_SPECIAL_RESULT', 'special ChoosePartyMon; waitstate; copyvar VAR_0x8011 VAR_0x8004; setvar VAR_RESULT 0'],
  ['GetPartySelection VAR_SPECIAL_x8002', 'copyvar VAR_0x8002 VAR_0x8011; call_if_eq VAR_0x8011 6 {setvar VAR_0x8002 255; return}'],
  ['GetDayCarePartySelection VAR_SPECIAL_x8000, VAR_SPECIAL_RESULT', 'copyvar VAR_0x8000 VAR_0x8011; call_if_eq VAR_0x8011 6 {setvar VAR_0x8000 255; return}; setvar VAR_RESULT 0'],
  // Cintas, amistad y concursos.
  ['MonHasRibbon VAR_SPECIAL_RESULT, VAR_SPECIAL_x8000, RIBBON_ALERT', 'mon has_ribbon VAR_RESULT VAR_0x8000 RIBBON_ALERT'],
  ['GiveRibbon VAR_SPECIAL_x8000, RIBBON_ALERT', 'mon give_ribbon 0 VAR_0x8000 RIBBON_ALERT'],
  ['MonGetFriendship VAR_SPECIAL_RESULT, VAR_TEMP_x4000', 'mon friendship VAR_RESULT VAR_TEMP_0'],
  ['MonAddFriendship 5, VAR_SPECIAL_x8000', 'mon add_friendship 0 VAR_0x8000 5'],
  ['MonSubtractFriendship 5, VAR_SPECIAL_x8000', 'mon add_friendship 0 VAR_0x8000 -5'],
  ['MonAddContestValue VAR_SPECIAL_x8000, 1, 32', 'mon add_condition 0 VAR_0x8000 1 32'],
  // Cómo es.
  ['MonGetGender VAR_SPECIAL_x8000, VAR_SPECIAL_RESULT', 'mon gender VAR_RESULT VAR_0x8000'],
  ['MonGetNature VAR_SPECIAL_RESULT, 0', 'mon nature VAR_RESULT 0'],
  ['GetMonTypes VAR_SPECIAL_x8004, VAR_SPECIAL_x8005, VAR_TEMP_x4000', 'mon type VAR_0x8004 VAR_TEMP_0 0; mon type VAR_0x8005 VAR_TEMP_0 1'],
  ['GetEVTotal VAR_SPECIAL_RESULT, 2', 'mon ev_total VAR_RESULT 2'],
  ['GetHiddenPowerType VAR_SPECIAL_x8000, VAR_SPECIAL_RESULT', 'mon hidden_power VAR_RESULT VAR_0x8000'],
  ['PartyMonIsMine 1, VAR_SPECIAL_RESULT', 'mon from_other VAR_RESULT 1'],
  ['FirstAliveMonHasType 11, VAR_SPECIAL_RESULT', 'mon lead_has_type VAR_RESULT 11'],
  // Cuáles hay.
  ['CheckMonSeen SPECIES_MEWTWO, VAR_TEMP_x4004', 'mon seen VAR_TEMP_4 SPECIES_MEWTWO'],
  ['PlayerHasSpecies VAR_SPECIAL_RESULT, SPECIES_HO_OH', 'mon count_species VAR_RESULT SPECIES_HO_OH; call_if_gt VAR_RESULT 1 {setvar VAR_RESULT 1; return}'],
  ['PartyHasSpecies SPECIES_DEOXYS, VAR_SPECIAL_RESULT', 'mon count_species VAR_RESULT SPECIES_DEOXYS; call_if_gt VAR_RESULT 1 {setvar VAR_RESULT 1; return}'],
  ['CountPartyMonsOfSpecies VAR_SPECIAL_RESULT, SPECIES_ROTOM', 'mon count_species VAR_RESULT SPECIES_ROTOM'],
  ['GetPartySlotWithSpecies VAR_SPECIAL_x8000, SPECIES_ROTOM', 'mon slot_species VAR_0x8000 SPECIES_ROTOM'],
  ['CountAliveMons VAR_SPECIAL_RESULT, 6', 'mon alive_without VAR_RESULT 6'],
  ['CountAliveMonsAndPC VAR_SPECIAL_RESULT', 'mon alive_and_stored VAR_RESULT'],
  ['CountUnownLettersRegistered VAR_SPECIAL_RESULT', 'mon letters VAR_RESULT'],
  ['CheckSeenAllLetterUnown VAR_SPECIAL_RESULT', 'mon alphabet VAR_RESULT'],
  // Formas.
  ['GetPartyMonForm VAR_SPECIAL_x8000, VAR_SPECIAL_x8004', 'mon form VAR_0x8004 VAR_0x8000'],
  ['GetPartyMonForm2 VAR_SPECIAL_x8000, VAR_SPECIAL_x8004', 'mon form VAR_0x8004 VAR_0x8000'],
  ['SetPartyDeoxysForm 2', 'mon change_species 0 SPECIES_DEOXYS 2'],
  ['CountTranformedRotomsInParty VAR_SPECIAL_x8003, VAR_SPECIAL_RESULT', 'mon changed_species VAR_0x8003 SPECIES_ROTOM; mon changed_slot_species VAR_RESULT SPECIES_ROTOM'],
  ['GetOwnedRotomForms VAR_TEMP_x4000, VAR_TEMP_x4001', 'mon owned_species VAR_TEMP_0 SPECIES_ROTOM 1; mon owned_species VAR_TEMP_1 SPECIES_ROTOM 2'],
  ['UpdateRotomForm VAR_SPECIAL_x8000, 1, VAR_SPECIAL_x8001, 3', 'mon set_form_move 0 VAR_0x8000 3 1 MOVE_THUNDER_SHOCK MOVE_OVERHEAT MOVE_HYDRO_PUMP MOVE_BLIZZARD MOVE_AIR_SLASH MOVE_LEAF_STORM'],
  // Movimientos.
  ['MonHasMove VAR_SPECIAL_RESULT, MOVE_HEADBUTT, VAR_SPECIAL_x8006', 'mon knows VAR_RESULT VAR_0x8006 MOVE_HEADBUTT'],
  ['CountMonMoves VAR_SPECIAL_RESULT, 2', 'mon count_moves VAR_RESULT 2'],
  ['MonGetMove VAR_SPECIAL_RESULT, 2, 1', 'mon move_at VAR_RESULT 2 1'],
  ['SetMonMove 2, 1, MOVE_HEADBUTT', 'mon set_move 0 2 1 MOVE_HEADBUTT'],
  ['MonForgetMove 2, 1', 'mon forget_move 0 2 1'],
  ['BufferPartyMonMoveName 1, 2, 3', 'mon move_name 0 2 3 1'],
  ['GetTutorMoveListPageCount VAR_SPECIAL_x8001, VAR_SPECIAL_x8000, VAR_SPECIAL_x8002', 'mon tutor_teaches VAR_0x8002 VAR_0x8001 VAR_0x8000'],
  ['MoveTutorChooseMove VAR_SPECIAL_x8001, MOVE_TUTOR_NPC_FRONTIER_TOP_RIGHT, 0, VAR_SPECIAL_RESULT', 'mon tutor_choose VAR_RESULT VAR_0x8001 1'],
  ['TutorMoveGetPrice VAR_SPECIAL_x8003, VAR_SPECIAL_x8005', 'mon tutor_price VAR_0x8005 0 VAR_0x8003'],
  ['TutorMoveTeachInSlot 0, 3, VAR_SPECIAL_x8003', 'mon set_move 0 0 3 VAR_0x8003'],
  ['MonCanLearnHeadbuttFromTutor 2, VAR_SPECIAL_RESULT', 'mon can_learn VAR_RESULT 2 MOVE_HEADBUTT'],
  ['MonHasRelearnableMoves VAR_SPECIAL_RESULT, 2', 'mon relearnable VAR_RESULT 2'],
  ['OpenLearnForgetMove 2', 'mon choose_move VAR_0x8017 2'],
  ['GetLearnForgetMoveResult VAR_SPECIAL_x8001', 'copyvar VAR_0x8001 VAR_0x8017'],
  ['PokemonSummaryScreen 1, 2, 29', 'mon choose_move VAR_0x8017 2 29 0 4'],
  ['PokemonSummaryScreen 0, 2, 0', ''],
  ['GetMoveSelection 1, VAR_SPECIAL_x8001', 'copyvar VAR_0x8001 VAR_0x8017'],
  ['GetMoveSelection 0, VAR_SPECIAL_RESULT', ''],
  ['MoveRelearnerInit 2', 'mon relearn VAR_0x8018 2'],
  ['MoveTutorInit 2, MOVE_HEADBUTT', 'mon teach VAR_0x8018 2 MOVE_HEADBUTT'],
  ['MoveRelearnerGetResult VAR_SPECIAL_RESULT', 'copyvar VAR_RESULT VAR_0x8018'],
  // Préstamos.
  ['GiveLoanMon 7, 20, 101', 'mon lend 0 7 20'],
  ['CheckReturnLoanMon 7, 2, VAR_SPECIAL_RESULT', 'mon loan_check VAR_RESULT 2 7'],
  ['ReturnLoanMon 2', 'mon give_back 0 2'],
  ['KenyaCheck VAR_SPECIAL_RESULT, 2, 0', 'mon has_mail VAR_RESULT 2'],
  ['KenyaCheck VAR_SPECIAL_RESULT, 2, 1', 'mon has_letter VAR_RESULT 2 7'],
  ['KenyaCheckPartyOrMailbox VAR_SPECIAL_RESULT', 'mon any_letter VAR_RESULT 7'],
  ['MonGiveMail 2', 'mon take_mail 0 2'],
  // La guardería.
  ['BufferDaycareMonNicks', 'special GetDaycareMonNicknames'],
  ['GetDaycareState VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT GetDaycareState'],
  ['CheckDaycareEgg VAR_TEMP_x4000', 'copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT GetDaycareState; copyvar VAR_0x801A VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; setvar VAR_TEMP_0 0; call_if_eq VAR_0x801A 1 {setvar VAR_TEMP_0 1; return}'],
  ['ResetDaycareEgg', 'special RejectEggFromDayCare'],
  ['GiveDaycareEgg', 'special GiveEggFromDaycare'],
  ['GetTailDaycareMonSpeciesAndNick VAR_SPECIAL_x8001', 'copyvar VAR_0x8001 VAR_0x8019'],
  ['BufferDaycareMonGrowth VAR_SPECIAL_RESULT, 1', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 1; specialvar VAR_RESULT GetNumLevelsGainedFromDaycare; copyvar VAR_0x8004 VAR_0x8012'],
  ['BufferDaycareWithdrawCost VAR_SPECIAL_x8004, 1', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 1; special GetDaycareCostAndPrepareString; copyvar VAR_0x8004 VAR_0x8012; copyvar VAR_0x8004 VAR_0x8005'],
  ['RetrieveDaycareMon VAR_SPECIAL_RESULT, 1', 'copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 1; specialvar VAR_RESULT TakePokemonFromDaycare; copyvar VAR_0x8004 VAR_0x8012'],
  ['UpdateDaycareMonObjects', 'getdaycaregfx VAR_OBJ_GFX_ID_D VAR_OBJ_GFX_ID_E VAR_0x801A VAR_0x801A; removeobject 250; call_if_ge VAR_RESULT 1 {addobject 250; return}; removeobject 251; call_if_ge VAR_RESULT 2 {addobject 251; return}'],
  ['EggHatchAnim', ''],
  // La bici.
  ['SetBikeStateLock 1', 'setflag FLAG_SYS_CYCLING_ROAD'],
  ['SetBikeStateLock 0', 'clearflag FLAG_SYS_CYCLING_ROAD'],
];

describe('lo que los guiones preguntan o hacen a los Pokémon', () => {
  it.each(ORDERS)('%s', (from, to) => expect(single(from)).toBe(to));

  it('el nombre de un tipo sale del banco de los tipos', () => {
    const line = single('BufferTypeName 0, VAR_SPECIAL_x8004');
    expect(line).toMatch(/^call_if_eq VAR_0x8004 0 \{bufferstring STR_VAR_1 Text_0735_000; return\}; /);
    expect(line).toMatch(/call_if_eq VAR_0x8004 17 \{bufferstring STR_VAR_1 Text_0735_017; return\}$/);
  });

  it('en la guardería: al dejarlo se apunta quién es, y lo bien que se llevan va de 0 a 3', () => {
    expect(single('PutMonInDaycare VAR_SPECIAL_x8000')).toMatch(/copyvar VAR_0x8004 VAR_0x8000; specialvar VAR_RESULT GetSelectedMonNicknameAndSpecies; .*copyvar VAR_0x8019 VAR_RESULT.*special StoreSelectedPokemonInDaycare/);
    expect(single('GetDaycareCompatibility VAR_SPECIAL_RESULT').split('; ').filter((one) => one.startsWith('call_if_eq'))).toEqual([70, 50, 20, 0].map((score, i) => `call_if_eq VAR_0x801A ${score} {setvar VAR_RESULT ${i}`));
  });

  it('en la guardería, la lista de los dos con su nivel es la del motor', () => {
    const { labels } = translate('scr_seq_T20_000:\n\tGetDaycareState VAR_SPECIAL_RESULT\n\tMenuInitStdGmm 1, 1, 0, 1, VAR_SPECIAL_x8001\n\tBufferDaycareMonStats 0, 1, 2, 0\n\tMenuItemAdd 136, 255, 0\n\tMenuExec\n\tEnd\n');
    expect(lineOf(labels, 'Script_T20_000')).toBe('specialvar VAR_RESULT GetDaycareState; copyvar VAR_0x8010 VAR_RESULT; specialvar VAR_RESULT ShowDaycareLevelMenu; copyvar VAR_0x8001 VAR_RESULT; copyvar VAR_RESULT VAR_0x8010; end');
  });

  it('en la bici: 1 en las dos', () => {
    expect(single('PlayerOnBikeCheck VAR_SPECIAL_RESULT')).toMatch(/specialvar VAR_RESULT GetPlayerAvatarBike; copyvar VAR_0x801A VAR_RESULT; .*setvar VAR_RESULT 0; call_if_ne VAR_0x801A 0 \{setvar VAR_RESULT 1; return\}$/);
  });

  it('los fósiles: cuántos hay, el primero que se tiene y lo que sale de cada uno', () => {
    const count = single('CountFossils VAR_SPECIAL_x8000');
    expect(count).toMatch(/^setvar VAR_0x8000 0; /);
    expect(count.match(/addvar VAR_0x8000 VAR_0x801A/g)).toHaveLength(FOSSIL_NAMES.count);
    // Se mira del último al primero para que quede el primero de la lista.
    const first = single('GetFossilMinimumAmount VAR_SPECIAL_x8002, VAR_SPECIAL_x8004, 1');
    expect(first.indexOf('ITEM_SKULL_FOSSIL')).toBeLessThan(first.indexOf('ITEM_OLD_AMBER'));
    expect(single('GetFossilPokemon VAR_UNK_407F, VAR_SPECIAL_x8002')).toContain('call_if_eq VAR_0x8002 ITEM_DOME_FOSSIL {setvar VAR_UNK_407F SPECIES_KABUTO; return}');
  });

  it('el menú de los fósiles se monta en varios trozos, con el nombre en una variable', () => {
    const { labels } = translate('scr_seq_T20_000:\n\tMenuInitStdGmm 1, 1, 0, 1, VAR_SPECIAL_x8000\n_0010:\n\tMenuItemAdd VAR_SPECIAL_x8006, 255, VAR_SPECIAL_x8004\n\tGoToIfEq _0010\n_0020:\n\tMenuItemAdd 45, 255, VAR_SPECIAL_x8004\n\tMenuExec\n\tEnd\n');
    expect(lineOf(labels, 'Script_T20_000')).toMatch(/^menuclear/);
    expect(lineOf(labels, 'Script_T20_At0010')).toContain('call_if_eq VAR_0x8006 159 {menuitem Text_0191_159 VAR_0x8004; return}');
    expect(lineOf(labels, 'Script_T20_At0020')).toMatch(/^menuitem Text_0191_045 VAR_0x8004; .*menushow 1; copyvar VAR_0x8000 VAR_RESULT/);
  });
});
