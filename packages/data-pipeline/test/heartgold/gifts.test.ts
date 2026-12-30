import { afterAll, describe, expect, it } from 'vitest';
import { giftEvents, giftScripts, HANDOVER } from '../../src/heartgold/gifts';
import { cleanUp } from './nitro';
import { contextOf, lineOf, single } from './translate.kit';

afterAll(cleanUp);

describe('los eventos especiales de HeartGold', () => {
  const scripts = giftScripts();
  /** Un guion, en una línea. */
  const line = (name: string): string => lineOf(scripts as never, name);

  it('cada uno tiene su nombre, su pista, su guion y la flag que ese guion pone al entregarlo', () => {
    const events = giftEvents();
    expect(events.map((e) => e.id)).toEqual(['enigma_stone', 'colored_pichu', 'celebi', 'shaymin', 'arceus', 'origin_arceus']);
    for (const { id, name, hint, script, doneFlags } of events) {
      expect([name, hint]).toEqual([`event.${id}`, `event.hint.${id}`]);
      expect(line(script ?? '')).toContain(`setflag ${doneFlags?.[0]}`);
    }
  });

  it('el repartidor corre el guion de lo que tenga', () => {
    expect(line(HANDOVER)).toBe('trywondercardscript; closemessage; releaseall; end');
  });

  it('un Pokémon necesita sitio en el equipo y se apunta de dónde es', () => {
    const pichu = line('Script_EventGift_colored_pichu');
    expect(pichu).toMatch(/^getpartysize; goto_if_eq VAR_RESULT 6 Script_EventGift_Full; copyvar VAR_0x8009 VAR_RESULT; givemon SPECIES_PICHU 30 shinyMode = 1; setmonmetlocation VAR_0x8009 METLOC_FATEFUL_ENCOUNTER; setmodernfatefulencounter VAR_0x8009;/);
    // El Arceus de la Sala Origen se conoce por el sitio, no por la marca; el objeto no pide sitio.
    expect(line('Script_EventGift_origin_arceus')).toContain('METLOC_HALL_OF_ORIGIN; setflag');
    expect(line('Script_EventGift_enigma_stone')).toMatch(/^additem ITEM_ENIGMA_STONE 1; setflag/);
    expect(line('Script_EventGift_Full')).toBe('message Text_0209_004; waitmessage; waitbuttonpress; return');
  });
});

describe('sus órdenes de guion', () => {
  it.each([
    ['FollowerPokeIsEventTrigger EVENT_CELEBI, VAR_TEMP_x4000, VAR_TEMP_x4001', 'mon is_gift VAR_TEMP_1 VAR_TEMP_0 0 METLOC_FATEFUL_ENCOUNTER SPECIES_CELEBI'],
    ['GetPartySlotWithFatefulEncounter VAR_TEMP_x4000, 492', 'mon gift_slot VAR_TEMP_0 SPECIES_SHAYMIN'],
    ['CheckEventKey 3, VAR_SPECIAL_RESULT', 'setvar VAR_RESULT 1'],
    ['MysteryGift SCR_MG_HAS_GIFT, VAR_SPECIAL_RESULT', 'specialvar VAR_RESULT ValidateSavedWonderCard'],
    ['MysteryGift SCR_MG_END', ''],
    ['CelebiTimeTravel', 'playmoncry SPECIES_CELEBI 0; delay 30; fadescreen FADE_TO_WHITE'],
    ['UnownCircle', 'delay 60; fadescreen FADE_TO_BLACK'],
    ['SinjohGetEggCutscene 1', 'showmonpic SPECIES_EGG 10 3; delay 90; playmoncry SPECIES_PALKIA 0; waitmoncry; hidemonpic'],
    ['SinjohFreezeAllModels', ''],
  ])('%s', (theirs, ours) => expect(single(theirs)).toBe(ours));

  it('Pichu Picoreja viene con lo suyo', () => {
    expect(single('GiveSpikyEarPichu')).toMatch(/^givemon SPECIES_PICHU_SPIKY_EARED 30 ITEM_ZAP_PLATE nature = NATURE_NAUGHTY/);
  });

  it('un objeto dado por su número se escribe por su nombre, y Giratina viene en su forma Origen', () => {
    const context = contextOf({ itemName: (n) => (n === 112 ? 'ITEM_GRISEOUS_ORB' : undefined) });
    expect(single('GiveMon SPECIES_GIRATINA, 1, 112, 1, 0, VAR_SPECIAL_RESULT', context)).toBe('givemon SPECIES_GIRATINA_ORIGIN 1 ITEM_GRISEOUS_ORB');
  });
});
