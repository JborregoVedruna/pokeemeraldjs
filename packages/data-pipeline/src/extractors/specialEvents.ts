import type { SpecialEvent } from '@pokejs/core';
import type { ExtractContext } from '../lib/Extractor';
import type { OriginalSource } from '../lib/OriginalSource';

/** Los guiones con los que el repartidor entrega cada cosa en Rojo Fuego: expansion solo trae los de Esmeralda, que hablan de Hoenn. */
export const KANTO_GIFT_SCRIPTS = 'data/mystery_event_msg.s';

/** Un evento y la etiqueta de su guion. */
type EventScript = readonly [id: string, label: string];

/** Los de Esmeralda (data/scripts/cable_club.inc y gift_*.inc), en el orden en el que se enseñan y se entregan. */
const HOENN: readonly EventScript[] = [
  ['eon_ticket', 'CableClub_EventScript_DistributeEonTicket'],
  ['mystic_ticket', 'MysteryGiftScript_MysticTicket'],
  ['aurora_ticket', 'MysteryGiftScript_AuroraTicket'],
  ['old_sea_map', 'MysteryGiftScript_OldSeaMap'],
  ['surf_pichu', 'MysteryGiftScript_SurfPichu'],
  ['altering_cave', 'MysteryGiftScript_AlteringCave'],
];
/** Los de Rojo Fuego (KANTO_GIFT_SCRIPTS). */
const KANTO: readonly EventScript[] = [
  ['mystic_ticket', 'MysteryEventScript_MysticTicket'],
  ['aurora_ticket', 'MysteryEventScript_AuroraTicket'],
  ['surf_pichu', 'MysteryEventScript_SurfPichu'],
  ['altering_cave', 'MysteryEventScript_AlteringCave'],
];
/** Los ficheros de los que salen los de Esmeralda. */
const HOENN_FILES = ['cable_club', 'gift_mystic_ticket', 'gift_aurora_ticket', 'gift_old_sea_map', 'gift_pichu', 'gift_altering_cave'].map((name) => `data/scripts/${name}.inc`);

/**
 * Los eventos especiales de Esmeralda o de Rojo Fuego: los que en su día llegaban por el Regalo Misterioso y no necesitan a otro
 * jugador. El propio guion dice cuándo ya se ha recibido: las flags y los objetos que mira antes de dar nada.
 */
export const specialEvents = (source: ExtractContext['source'], original?: OriginalSource): readonly SpecialEvent[] => {
  const text = original ? original.read(KANTO_GIFT_SCRIPTS) : HOENN_FILES.map((file) => source.read(file)).join('\n');
  return (original ? KANTO : HOENN).map(([id, script]) => {
    // El guion va desde su etiqueta hasta la siguiente.
    const body = new RegExp(`^${script}::?\\s*$([\\s\\S]*?)^\\w+:`, 'm').exec(text)?.[1];
    if (body === undefined) throw new Error(`Falta el guion del evento ${id} (${script})`);
    const flags = [...body.matchAll(/^\s*v?goto_if_(?:un)?set\s+(FLAG_\w+)/gm)].map((m) => m[1] ?? '');
    const items = [...body.matchAll(/^\s*checkitem\s+ITEM_(\w+)/gm)].map((m) => (m[1] ?? '').toLowerCase());
    return {
      id, script, name: `event.${id}`, hint: 'event.hint.deliveryman',
      ...(flags.length > 0 ? { doneFlags: flags } : {}),
      ...(items.length > 0 ? { doneItems: items } : {}),
    };
  });
};
