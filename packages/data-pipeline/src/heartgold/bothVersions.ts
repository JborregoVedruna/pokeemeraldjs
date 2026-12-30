/**
 * Lo que en el original solo pasa en una versión y aquí pasa en la misma partida: Groudon además de Kyogre en la Torre Oculta (y por eso Rayquaza),
 * y Latios además de Latias. Se cambia en el texto de sus guiones, antes de traducirlos.
 */

/** La bandera de que Groudon se fue: en el original es la misma que la de Kyogre, porque solo sale uno. */
export const GROUDON_GONE = 'FLAG_BEAT_OR_ESCAPED_FROM_GROUDON';
/** La de Kyogre, que se queda con la del original. */
const KYOGRE_GONE = 'FLAG_BEAT_OR_ESCAPED_FROM_GROUDON_OR_KYOGRE';

/** Unas órdenes, una por renglón, como van en el fichero. */
const lines = (...orders: readonly string[]): string => orders.map((order) => (order.endsWith(':') ? order : `\t${order}`)).join('\n');

/** Las entradas de la torre, con HeartGold: la de Kyogre en la puerta. Si Kyogre ya no está, se sigue por las de SoulSilver, con la de Groudon. */
const tower = (groudon: string): readonly [string, string] => {
  const kyogre = lines(`GoToIfNe ${groudon}`, 'MoveWarp 4, 87, 385');
  return [kyogre, lines(`GoToIfSet FLAG_CAUGHT_KYOGRE, ${groudon}`, `GoToIfSet ${KYOGRE_GONE}, ${groudon}`, 'MoveWarp 4, 87, 385')];
};

/** Lo que cambia en cada guion, por su código: cada trozo y por cuál se cambia. */
const CHANGES: Readonly<Record<string, readonly (readonly [from: string, to: string])[]>> = {
  // Don Pokémon da los dos orbes, uno detrás de otro.
  R30R0201: [[
    lines('SetVar VAR_SPECIAL_x8004, 535', 'GoTo _02B6'),
    lines('SetVar VAR_SPECIAL_x8004, 535', 'SetVar VAR_SPECIAL_x8005, 1', 'CallStd std_give_item_verbose', 'CloseMsg', 'GoTo _02B0'),
  ]],
  R47: [tower('_004F'), tower('_0148')],
  // Groudon está si se tiene su orbe y no se ha ido ni se ha capturado.
  D52R0101: [
    [
      lines('Compare VAR_SCENE_EMBEDDED_TOWER, 4', 'GoToIfGe _007C', 'GetGameVersion VAR_TEMP_x4000', 'Compare VAR_TEMP_x4000, 7', 'GoToIfNe _0038', 'GoTo _0040'),
      lines('GoToIfSet FLAG_CAUGHT_GROUDON, _007C', 'GoTo _004A'),
    ],
    [`GoToIfSet ${KYOGRE_GONE}`, `GoToIfSet ${GROUDON_GONE}`], [`SetFlag ${KYOGRE_GONE}`, `SetFlag ${GROUDON_GONE}`],
  ],
  // A Kyogre no lo esconde haber capturado a Groudon.
  D52R0102: [[lines('Compare VAR_SCENE_EMBEDDED_TOWER, 4', 'GoToIfGe _007C'), lines('GoToIfSet FLAG_CAUGHT_KYOGRE, _007C')]],
  // El Prof. Oak ya no dice que el otro solo sale en la otra versión: repite que tiene que andar cerca.
  T01R0301: [
    ['GoToIfSet FLAG_UNK_0BC, _03DE', 'GoToIfSet FLAG_UNK_0BC, _03FE'],
    [lines('GetGameVersion VAR_SPECIAL_RESULT', 'Compare VAR_SPECIAL_RESULT, 8', 'GoToIfEq _03FE', 'BufferPlayersName 0', 'GenderMsgBox msg_0451_T01R0301_00015, msg_0451_T01R0301_00016', 'CloseMsg'), ''],
    [lines('BufferPlayersName 0', 'GenderMsgBox msg_0451_T01R0301_00017, msg_0451_T01R0301_00018'), lines('NPCMsg msg_0451_T01R0301_00014')],
  ],
  // Máximo habla de Latias y, después, de Latios: los dos corren por Kanto.
  T06: [[lines('NPCMsg msg_0483_T06_00021', 'CloseMsg', 'GoTo _013F'), lines('NPCMsg msg_0483_T06_00021', 'CloseMsg', 'GoTo _0109')]],
  // Tras entrar en el Salón de la Fama vuelve el que se fue sin que lo capturaran.
  T10R0701: [[lines('_023A:', 'GoToIfSet FLAG_CAUGHT_KYOGRE, _0133'), lines('_0239:', `ClearFlag ${GROUDON_GONE}`, 'Return', '', '_023A:', 'CallIfUnset FLAG_CAUGHT_GROUDON, _0239', 'GoToIfSet FLAG_CAUGHT_KYOGRE, _0133').replace('\n\t\n', '\n\n')]],
};

/** El texto de un guion, con lo de las dos versiones. Lo que no se encuentra se queda como está. */
export const withBothVersions = (code: string, text: string): string => (CHANGES[code] ?? []).reduce((all, [from, to]) => all.replace(from, () => to), text.replace(/\r\n/g, '\n'));
/** Los trozos que se cambian en un guion, para poder comprobar que están. */
export const versionChanges = (code: string): readonly string[] => (CHANGES[code] ?? []).map(([from]) => from);
/** Los guiones que cambian. */
export const VERSION_BANKS: readonly string[] = Object.keys(CHANGES);
