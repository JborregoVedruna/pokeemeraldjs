/**
 * Los eventos especiales de HeartGold: lo que en su día llegaba por el Regalo Misterioso (`src/mystery_gift.c`). Lo entrega el repartidor de las
 * tiendas, y lo que pasa después ya está en los guiones del original: la Piedra Misteriosa trae a Latios a Ciudad Plateada; el Pichu de color, a Pichu
 * Picoreja al Encinar; Celebi, a Giovanni; Shaymin, la Gracídea; y cada Arceus abre las Ruinas Sinjoh. El original no trae los Pokémon que se repartían: aquí van con los
 * movimientos de su nivel.
 */
import type { ScriptCommand, SpecialEvent } from '@pokejs/core';
import { textLabel } from './refs';
import type { AnyLabel } from './scripts';

/** Los textos del repartidor. */
const [BANK, TEXT] = ['0209', { full: 4, item: 9, mon: 7, bye: 20 }] as const;
/** Donde se entrega, en el guion del repartidor (scr_seq_0144.s). */
export const HANDOVER = 'Script_0144_At0121';
/** Cómo se sabe que un Pokémon es de un evento: por su marca o por dónde se consiguió. */
export const MET = { gift: 'METLOC_FATEFUL_ENCOUNTER', origin: 'METLOC_HALL_OF_ORIGIN' } as const;
/** El hueco del equipo en el que ha caído. */
const SLOT = 'VAR_0x8009';

/** Un regalo: un objeto, o un Pokémon con lo que se diga de él. */
type Gift = { readonly item: string } | { readonly species: string; readonly level: number; readonly more?: readonly string[]; readonly met: string };
/** Los que hay, en el orden en que se enseñan y se entregan. */
const GIFTS: Readonly<Record<string, Gift>> = {
  enigma_stone: { item: 'ITEM_ENIGMA_STONE' },
  colored_pichu: { species: 'SPECIES_PICHU', level: 30, more: ['shinyMode = 1'], met: MET.gift },
  celebi: { species: 'SPECIES_CELEBI', level: 50, met: MET.gift },
  shaymin: { species: 'SPECIES_SHAYMIN', level: 50, met: MET.gift },
  arceus: { species: 'SPECIES_ARCEUS', level: 100, met: MET.gift },
  origin_arceus: { species: 'SPECIES_ARCEUS', level: 80, met: MET.origin },
};

/** Una orden de guion. */
const cmd = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args });
/** La marca de que ya se ha entregado. */
const flagOf = (id: string): string => `FLAG_EVENT_GIFT_${id.toUpperCase()}`;
/** La etiqueta de su guion. */
const labelOf = (id: string): string => `Script_EventGift_${id}`;

/** La lista de eventos del juego. */
export const giftEvents = (): readonly SpecialEvent[] =>
  Object.keys(GIFTS).map((id) => ({ id, name: `event.${id}`, hint: `event.hint.${id}`, script: labelOf(id), doneFlags: [flagOf(id)] }));

/** Dice que se ha recibido, con su fanfarria, y apunta la entrega. */
const received = (id: string, name: ScriptCommand, text: number): readonly ScriptCommand[] => [
  cmd('setflag', flagOf(id)), cmd('bufferstring', 'STR_VAR_1', '{PLAYER}'), name, cmd('playfanfare', 'SEQ_ME_ITEM'), cmd('message', textLabel(BANK, text)), cmd('waitmessage'), cmd('waitfanfare'),
  cmd('message', textLabel(BANK, TEXT.bye)), cmd('waitmessage'), cmd('waitbuttonpress'), cmd('return'),
];

/** Los guiones que entregan cada cosa, y el sitio del guion del repartidor desde el que se llaman. */
export const giftScripts = (): Readonly<Record<string, AnyLabel>> => {
  const script = (...commands: readonly ScriptCommand[]): AnyLabel => ({ kind: 'script', commands });
  const full = 'Script_EventGift_Full';
  return {
    [HANDOVER]: script(cmd('trywondercardscript'), cmd('closemessage'), cmd('releaseall'), cmd('end')),
    [full]: script(cmd('message', textLabel(BANK, TEXT.full)), cmd('waitmessage'), cmd('waitbuttonpress'), cmd('return')),
    ...Object.fromEntries(Object.entries(GIFTS).map(([id, gift]) => [labelOf(id), 'item' in gift
      ? script(cmd('additem', gift.item, 1), ...received(id, cmd('bufferitemname', 'STR_VAR_2', gift.item), TEXT.item))
      // Sin sitio en el equipo se queda esperando; con él, cae en el primer hueco libre.
      : script(
        cmd('getpartysize'), cmd('goto_if_eq', 'VAR_RESULT', 6, full), cmd('copyvar', SLOT, 'VAR_RESULT'),
        cmd('givemon', gift.species, gift.level, ...(gift.more ?? [])), cmd('setmonmetlocation', SLOT, gift.met),
        ...(gift.met === MET.gift ? [cmd('setmodernfatefulencounter', SLOT)] : []),
        ...received(id, cmd('bufferspeciesname', 'STR_VAR_2', gift.species), TEXT.mon),
      )])),
  };
};

/** Lo que tiene que ser el Pokémon de cada evento (MonMetadataMatchesEvent y ScrCmd_FollowerPokeIsEventTrigger): variocolor o no, de dónde y de qué especie. */
export const EVENT_MONS: Readonly<Record<string, readonly [shiny: number, met: string, ...species: string[]]>> = {
  EVENT_SPIKY_EARED_PICHU: [1, MET.gift, 'SPECIES_PICHU', 'SPECIES_PIKACHU', 'SPECIES_RAICHU'],
  EVENT_ARCEUS_HALL_OF_ORIGIN: [0, MET.origin, 'SPECIES_ARCEUS'],
  EVENT_ARCEUS_MOVIE_GIFT: [0, MET.gift, 'SPECIES_ARCEUS'],
  EVENT_CELEBI: [0, MET.gift, 'SPECIES_CELEBI'],
};

/** GiveSpikyEarPichu (src/field/scrcmd_pokemon_misc.c): hembra, pícara, de nivel 30, con su Tabla Trueno y sus cuatro movimientos. */
export const SPIKY_EARED_PICHU: ScriptCommand = cmd(
  'givemon', 'SPECIES_PICHU_SPIKY_EARED', 30, 'ITEM_ZAP_PLATE', 'nature = NATURE_NAUGHTY', 'abilityNum = 0', 'gender = MON_FEMALE',
  'move1 = MOVE_HELPING_HAND', 'move2 = MOVE_VOLT_TACKLE', 'move3 = MOVE_SWAGGER', 'move4 = MOVE_PAIN_SPLIT',
);
