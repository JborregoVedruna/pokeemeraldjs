/** Los guiones que no son de ningún mapa de HeartGold pero hacen falta: la enfermera, dónde se despierta y qué ciudades se han visitado. */
import type { HealLocation, ScriptCommand, WorldMapData } from '@pokejs/core';
import { CLOCK, badgeFlag } from './translate';
import type { AnyLabel, MapScripts } from './scripts';

/** Una orden de guion del motor. */
const cmd = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args }) as ScriptCommand;
/** Un guion con esas órdenes. */
const script = (...commands: ScriptCommand[]): AnyLabel => ({ kind: 'script', commands });

/** La bandera de haber estado en un sitio al que se puede volar. */
export const visitedFlag = (heal: string): string => heal.replace(/^HEAL_LOCATION_/, 'FLAG_VISITED_');

/** Un guion de la base con unos nombres cambiados por otros. */
const adapted = (label: AnyLabel | undefined, names: Readonly<Record<string, string>>): AnyLabel | null =>
  label?.kind === 'script' ? script(...label.commands.map((c) => cmd(c.op, ...c.args.map((a) => (typeof a === 'string' ? (names[a] ?? a) : a))))) : null;

const HEAL = 'EventScript_AfterWhiteOutHeal_Frlg';
const HOME = 'EventScript_AfterWhiteOutMomHeal';

/** La enfermera (`nurse`: cómo se llama su guion en HeartGold) y lo que dicen ella y mamá tras una derrota, con los nombres de aquí. */
export const healScripts = (base: Readonly<Record<string, AnyLabel>>, nurse: string, mom: string): Record<string, AnyLabel> => {
  const [heal, home] = [adapted(base[HEAL], { FLAG_DEFEATED_BROCK: badgeFlag('0') }), adapted(base[HOME], { LOCALID_PLAYERS_HOUSE_1F_MOM: mom })];
  return {
    [nurse]: script(cmd('lock'), cmd('faceplayer'), cmd('call', 'EventScript_PkmnCenterNurse_Frlg'), cmd('release'), cmd('return')),
    ...(heal ? { [HEAL]: heal } : {}), ...(home ? { [HOME]: home } : {}),
  };
};

/** Desde qué hora es cada momento del día, de la última a la primera (`sTimeOfDayByHour` de gf_rtc.c). Antes de la primera, madrugada. */
const MOMENTS: readonly (readonly [hour: number, moment: number])[] = [[20, 3], [17, 2], [10, 1], [4, 0]];
const LATE = 4;

/** El guion que dice qué momento del día es, a partir de la hora del dispositivo: lo deja en VAR_RESULT. */
export const clockScripts = (): Record<string, AnyLabel> => ({
  [CLOCK.moment]: script(
    cmd('specialvar', 'VAR_RESULT', CLOCK.hour),
    // El primero cuya hora ya ha llegado.
    ...MOMENTS.map(([hour, moment]) => cmd('goto_if_ge', 'VAR_RESULT', hour, `${CLOCK.moment}_${moment}`)),
    cmd('setvar', 'VAR_RESULT', LATE), cmd('return'),
  ),
  ...Object.fromEntries(MOMENTS.map(([, moment]) => [`${CLOCK.moment}_${moment}`, script(cmd('setvar', 'VAR_RESULT', moment), cmd('return'))])),
});

/**
 * Al entrar en cada Centro (o en casa) se apunta que se despierta allí, y al entrar en cada ciudad, que se puede volver volando. HeartGold lo hace
 * desde el código; en el motor lo hacen los guiones de los mapas. También al entrar en un piso con ascensor (un mapa del que se sale por
 * donde se entró): así, al subir, el ascensor sabe de cuál se viene y, si no se elige otro, deja en el mismo.
 */
export const visitScripts = (
  heals: readonly HealLocation[], mapScripts: Readonly<Record<string, MapScripts>>, maps: readonly Pick<WorldMapData, 'name' | 'warps'>[] = [],
): { readonly labels: Record<string, AnyLabel>; readonly mapScripts: Record<string, MapScripts> } => {
  const labels: Record<string, AnyLabel> = {};
  const out: Record<string, MapScripts> = { ...mapScripts };
  const before = (map: string, name: string, command: ScriptCommand): void => {
    const old = out[map] ?? { onTransition: null, onLoad: null, onResume: null, onFrame: [], onWarpInto: [] };
    labels[name] = script(command, old.onTransition ? cmd('goto', old.onTransition) : cmd('end'));
    out[map] = { ...old, onTransition: name };
  };
  for (const heal of heals) {
    const short = heal.id.replace('HEAL_LOCATION_', '');
    if (heal.healer) before(heal.mapId, `Script_Respawn_${short}`, cmd('setrespawn', heal.id));
    if (heal.fly) before(heal.fly.mapId, `Script_Visit_${short}`, cmd('setflag', visitedFlag(heal.id)));
  }
  const lifts = new Set(maps.filter((m) => m.warps.some((w) => String(w.destinationMap) === 'MAP_DYNAMIC')).map((m) => m.name));
  for (const { name, warps } of maps) {
    const door = warps.find((w) => lifts.has(String(w.destinationMap)))?.at;
    if (door) before(name, `Script_Lift_${name}`, cmd('setdynamicwarp', name, door.x, door.y + 1));
  }
  return { labels, mapScripts: out };
};
