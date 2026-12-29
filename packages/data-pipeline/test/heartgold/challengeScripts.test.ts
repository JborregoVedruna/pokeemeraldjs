import { afterAll, describe, expect, it } from 'vitest';
import { splitMenu, withoutLink } from '../../src/heartgold/challengeScripts';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { cleanUp } from './nitro';
import { contextOf, single } from './translate.kit';

afterAll(cleanUp);

/** Lo del Frente en una línea, sin las variables que solo se guardan y se devuelven. */
const lobby = contextOf({ map: (c) => (c === 'MAP_BATTLE_TOWER' ? { name: 'BattleTower', origin: { x: 1, z: 2 } } : null) });

describe('los mostradores del Frente Batalla', () => {
  it.each([
    ['FrontierFieldSystemInit 0, 2, VAR_TEMP_x4000', 'challenge open 0 0 2 0'], ['FrontierFieldSystemInit 1, 0, VAR_TEMP_x4000', 'challenge resume 0'],
    ['BattleTowerAction 1, 1, VAR_TEMP_x4000', 'challenge can_enter VAR_TEMP_0 1'], ['BattleTowerAction 30, 0, 0', 'challenge choose 0'], ['BattleTowerAction 99, 0, VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0'], ['BattleTowerAction 99, 0, 0', ''],
    ['BattleTowerGetRecordMilestone VAR_TEMP_x4000', 'challenge next_trophy VAR_TEMP_0'], ['BattleTowerClaimRecordMilestone VAR_TEMP_x4000', 'challenge trophy VAR_TEMP_0'],
    ['BattleTowerGetAllyMonSpeciesAndMove 0, 1, VAR_TEMP_x4000, VAR_TEMP_x4001', 'challenge ally_mon VAR_TEMP_0 0 1 0; challenge ally_mon VAR_TEMP_1 0 1 1'],
    ['GetBattlePoints VAR_TEMP_x4000', 'challenge battle_points VAR_TEMP_0'], ['GiveBattlePoints 3', 'challenge give_points 0 3'], ['TakeBattlePoints VAR_TEMP_x4000', 'challenge take_points 0 VAR_TEMP_0'], ['CheckBattlePoints 16, VAR_TEMP_x4000', 'challenge has_points VAR_TEMP_0 16'],
    ['ShowPointsBox 0, 0', 'special ShowBattlePointsWindow'], ['UpdatePointsBox', 'special UpdateBattlePointsWindow'], ['HidePointsBox', 'special CloseBattlePointsWindow'],
    ['GetItemPocket ITEM_POTION, VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0'], ['DaycareSanitizeMon 0, VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0'],
    ['StatJudge 2, VAR_TEMP_x4000, VAR_TEMP_x4001, VAR_TEMP_x4002', 'challenge judge VAR_TEMP_0 2 0; challenge judge VAR_TEMP_1 2 1; challenge judge VAR_TEMP_2 2 2'],
    ['BattleHallCountUsedSpecies VAR_TEMP_x4000', 'challenge used_species VAR_TEMP_0'], ['BattleHallGetTotalStreak VAR_TEMP_x4000', 'challenge total_streak VAR_TEMP_0'],
    ['BattleFactoryResetStreak 1, 0', 'challenge break 0 1 1 0'], ['BattleCastleGetPartySelection VAR_TEMP_x4000, VAR_TEMP_x4001', 'challenge chosen VAR_TEMP_0 0; challenge chosen VAR_TEMP_1 1'],
    ['BattleHallAction 0, 1, VAR_TEMP_x4000', 'challenge can_hall VAR_TEMP_0 1'], ['BattleHallAction 3, 1, VAR_TEMP_x4000', 'challenge break VAR_TEMP_0 2 1'], ['BattleHallAction 9, 1, VAR_TEMP_x4000', ''],
    ['BattleArcadeAction 0, 3, VAR_TEMP_x4000', 'challenge can_enter VAR_TEMP_0 3'], ['BattleArcadeAction 1, 3, VAR_TEMP_x4000', 'challenge choose VAR_TEMP_0 3'],
    // Lo que necesita a otra consola contesta que no, o nada.
    ['CommClubEnter', ''], ['BattleTowerCheckLinkPartner VAR_TEMP_x4000', 'setvar VAR_TEMP_0 0'],
  ])('%s', (theirs, ours) => {
    expect(single(theirs, lobby)).toBe(ours);
  });

  it('los huecos de los textos', () => {
    expect(single('MsgBoxFrontierBannedSpecies 4, 12', lobby)).toMatch(/^buffernumberstring STR_VAR_1 12; .*message/);
    expect(single('BufferBattleHallStreak 0, 1, 2, 3, VAR_TEMP_x4000, VAR_TEMP_x4001', lobby)).toMatch(/^challenge hall_prize VAR_TEMP_1 VAR_TEMP_0 \d \d \d \d; challenge hall_prizes VAR_TEMP_0$/);
  });

  it('se va a la sala y se vuelve a donde se estaba, con lo que ella lee al entrar; de la Torre, al vestíbulo', () => {
    const [hall, tower, nowhere] = [single('LaunchFrontier 9', lobby), single('LaunchFrontier 5', lobby), single('LaunchFrontier 5')];
    expect(hall).toMatch(/^getplayerxy VAR_ROOM_RETURN_X VAR_ROOM_RETURN_Y; setdynamicwarp \S* VAR_ROOM_RETURN_X VAR_ROOM_RETURN_Y; copyvar VAR_ROOM_ENTRY_2 VAR_TEMP_2; .*challenge enter 0; call Room_Start9; challenge leave 0; warpsilent \S* VAR_ROOM_RETURN_X VAR_ROOM_RETURN_Y; waitstate; copyvar VAR_TEMP_2 VAR_ROOM_ENTRY_2/);
    expect(tower).toContain('setdynamicwarp BattleTower 14 4;');
    expect(tower).not.toContain('warpsilent');
    // Si el vestíbulo no se ha sacado, a donde se estaba.
    expect(nowhere).toContain('VAR_ROOM_RETURN_X VAR_ROOM_RETURN_Y; copyvar');
  });

  it('sin las opciones de jugar con otros', () => {
    const items = (code: string, name: string, lines: string): string[] => withoutLink(code, parseBlocks(`${name}:\n${lines}`)).flatMap((b) => b.commands.map(({ op, args }) => [op, ...args].join(' ')));
    const menu = '\tMenuItemAdd 143, 255, 1\n\tMenuItemAdd 5, 255, 4\n\tMenuExec\n';
    expect(items('D31R0201', '_0903', menu)).toEqual(['MenuItemAdd 5 255 4', 'MenuExec']);
    expect(items('D31R0201', '_09C1', menu)).toEqual(['MenuItemAdd 5 255 4', 'MenuExec']);
    expect(items('D31R0201', '_1', menu)).toHaveLength(3);
    expect(items('D31R0201', '_0C39', menu)).toEqual(['GoTo _0C55']);
    expect(items('D32R0301', '_1', menu)).toEqual(['MenuItemAdd 143 255 1', 'MenuExec']);
    expect(items('T20', '_1', menu)).toHaveLength(3);
  });

  it('un menú que se monta entre dos trozos', () => {
    const [block] = parseBlocks('_1:\n\tMenuInit 1, 1, 0, 1, VAR_A\n\tReturn\n');
    const [whole] = parseBlocks('_1:\n\tMenuInit 1, 1, 0, 1, VAR_A\n\tMenuExec\n');
    expect([splitMenu(block!), splitMenu(whole!)]).toEqual([true, false]);
  });
});
