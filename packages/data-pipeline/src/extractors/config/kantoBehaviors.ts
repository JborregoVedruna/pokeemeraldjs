import type { BehaviorScripts } from '@pokejs/core';
import { resolveConditionals } from '../../lib/c/preprocessor';
import type { ExtractContext } from '../../lib/Extractor';

/** Los que en el motor no se llaman como su MetatileBehavior_Is… */
const BEHAVIOR_OF_TEST: Readonly<Record<string, string>> = {
  PlayerFacingTVScreen: 'television', PC: 'pc', RegionMap: 'region_map', RunningShoesManual: 'running_shoes_manual', PictureBookShelf: 'picture_bookshelf', BookShelf: 'bookshelf',
  PokeCenterBookShelf: 'pokecenter_bookshelf', Vase: 'vase', TrashCan: 'trash_can', ShopShelf: 'shop_shelf', Blueprint: 'blueprint', Questionnaire: 'questionnaire', Food: 'food',
  ImpressiveMachine: 'impressive_machine', Blueprints: 'blueprints', VideoGame: 'video_game', Burglary: 'burglary', TrainerTowerMonitor: 'tower_monitor', Computer: 'computer',
  Cabinet: 'cabinet', Kitchen: 'kitchen', Dresser: 'dresser', Snacks: 'snacks', Painting: 'painting', PowerPlantMachine: 'power_machine', Telephone: 'telephone',
  AdvertisingPoster: 'advertising_poster', TastyFood: 'tasty_food', Cup: 'cup', BlinkingLights: 'blinking_lights', NeatlyLinedUpTools: 'lined_up_tools',
  PlayerFacingCableClubWirelessMonitor: 'wireless_monitor', PlayerFacingBattleRecords: 'battle_records', IndigoPlateauSign1: 'indigo_sign_1', IndigoPlateauSign2: 'indigo_sign_2',
  PokeMartSign: 'pokemart_sign', PokemonCenterSign: 'pokemon_center_sign',
};

/** GetInteractedMetatileScript (field_control_avatar.c): el script de cada casilla con la que se interactúa en Kanto. */
export const kantoBehaviorScripts = (source: ExtractContext['source']): BehaviorScripts => {
  const src = source.read('src/field_control_avatar.c').replace(/\r/g, '');
  const start = src.indexOf('static const u8 *GetInteractedMetatileScript(struct MapPosition *position, u8 metatileBehavior, enum Direction direction)\n{');
  const body = resolveConditionals(src.slice(start, src.indexOf('\n}', start)), new Map(source.defines)).replace(/if \(IS_FRLG\)\s*return (\w+);\s*else\s*return \w+;/g, 'return $1;');
  const out: Record<string, { script: string; facing?: 'up' }> = {};
  for (const m of body.matchAll(/if \(MetatileBehavior_Is(\w+)\(metatileBehavior(, direction)?\) == TRUE\)\s*\{?([\s\S]*?)return (\w+);/g)) {
    const [, name = '', facing, between = '', script = ''] = m;
    // Los que solo valen de frente devuelven NULL si no se mira hacia arriba, y su script va después.
    const real = script === 'NULL' ? new RegExp(`MetatileBehavior_Is${name}\\([\\s\\S]*?return NULL;[\\s\\S]*?return (\\w+);`).exec(body)?.[1] ?? '' : script;
    const behavior = BEHAVIOR_OF_TEST[name];
    if (behavior && real) out[behavior] = { script: real, ...(facing || script === 'NULL' || /DIR_NORTH/.test(between) ? { facing: 'up' as const } : {}) };
  }
  return out as BehaviorScripts;
};