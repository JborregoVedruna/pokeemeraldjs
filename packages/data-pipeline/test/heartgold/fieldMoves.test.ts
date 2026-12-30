import { describe, expect, it } from 'vitest';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { translateBank } from '../../src/heartgold/translate';
import { contextOf, lineOf } from './translate.kit';
import { FIELD_SCRIPTS, fieldMoveScripts } from '../../src/heartgold/fieldMoves';

describe('los guiones de Torbellino y Golpe Cabeza', () => {
  const labels = fieldMoveScripts();
  const line = (name: string): string => {
    const label = labels[name];
    return label?.kind === 'script' ? label.commands.map((c) => [c.op, ...c.args].join(' ')).join('; ') : '';
  };

  it('preguntan, avisan y hacen el efecto, si alguien lo sabe y se tiene la medalla', () => {
    expect(line(FIELD_SCRIPTS.whirlpool)).toBe('lockall; checkfieldmove FIELD_MOVE_WHIRLPOOL 1; goto_if_eq VAR_RESULT 6 EventScript_UseWhirlpool_Cannot; bufferpartymonnick STR_VAR_1 VAR_RESULT; setfieldeffectargument 0 VAR_RESULT; msgbox Text_0211_029 MSGBOX_YESNO; goto_if_eq VAR_RESULT NO EventScript_UseWhirlpool_End; msgbox Text_0211_030 MSGBOX_DEFAULT; closemessage; dofieldeffect FLDEFF_USE_WHIRLPOOL; waitstate; goto EventScript_UseWhirlpool_End');
  });

  it('tras el cabezazo se mira si cae alguien; sin nadie que lo sepa, solo se describe', () => {
    expect(line(FIELD_SCRIPTS.headbutt)).toContain('dofieldeffect FLDEFF_SHAKE_TREE; waitstate; special TryHeadbuttEncounter; goto');
    expect(line(`${FIELD_SCRIPTS.headbutt}_Cannot`)).toBe('msgbox Text_0211_034 MSGBOX_DEFAULT; goto EventScript_UseHeadbutt_End');
    expect(line(`${FIELD_SCRIPTS.headbutt}_End`)).toBe('releaseall; end');
  });

  it('el de Chatot lleva al del original con el puesto de quien lo usa', () => {
    expect(line(FIELD_SCRIPTS.voice)).toBe('copyvar VAR_0x8000 VAR_0x8004; goto Script_0165_000');
    const bank = (code: string): string => {
      const { labels: found } = translateBank({ code, blocks: parseBlocks('scr_seq_X_000:\n\tShowPartyMonPic VAR_SPECIAL_x8000\n\tChatotHasCry VAR_SPECIAL_RESULT\n\tAddWaitingIcon\n\tChatotStartRecording VAR_SPECIAL_RESULT\n\tChatotStopRecording\n\tChatotSaveRecording\n\tAnimateMonPic\n\tEnd\n') } as never, contextOf());
      return lineOf(found, Object.keys(found)[0]!);
    };
    expect(bank('0165')).toBe('showmonpic SPECIES_CHATOT 10 3; voicecry has VAR_RESULT; voicecry open 0; voicecry record VAR_RESULT; end');
    // En los demás, el icono de espera no pide el micrófono.
    expect(bank('0003')).not.toContain('open');
  });
});
