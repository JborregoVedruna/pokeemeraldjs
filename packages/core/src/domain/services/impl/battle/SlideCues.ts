import type { BattlerRef, GimmickKind } from '../../../battle/BattleTypes';
import type { Trainer } from '../../../trainer/Trainer';
import type { TrainerSlide } from '../../../trainer/TrainerSlides';
import { canBattle } from '../../../pokemon/PokemonInstance';
import { opponentOf, refKey, type BattleDraft } from './BattleDraft';

/** Las frases que los entrenadores dicen en mitad del combate (trainer_slide.c). */

/** Lo que ha pasado con un golpe y puede dar que hablar. */
export type HitNote = 'critical_hit' | 'super_effective_hit' | 'stab_move' | 'ineffective';

/** De quién es el que combate ahí (GetBattlerTrainer); del jugador, `null`. */
const trainerOf = (draft: BattleDraft, ref: BattlerRef): Trainer | null => {
  const side = draft.side(ref.side);
  // En el lado del jugador solo habla el compañero.
  if (ref.side === 'player') return ref.slot === 1 ? side.trainerB ?? null : null;
  return (ref.slot === 1 ? side.trainerB : null) ?? side.trainer;
};

/** Los Pokémon del equipo de quien combate ahí: con dos entrenadores en el lado, solo los suyos (GetPartyMonCount). */
const teamOf = (draft: BattleDraft, ref: BattlerRef) => {
  const { owners } = draft.side(ref.side);
  return draft.parties[ref.side].filter((p, i) => !p.isEgg && (!owners || owners[i] === ref.slot));
};
/** Cuántos de los suyos siguen en pie. */
const alive = (draft: BattleDraft, ref: BattlerRef): number => teamOf(draft, ref).filter((p) => p.currentHp > 0).length;
/** ¿Siguen todos en pie? */
const untouched = (draft: BattleDraft, ref: BattlerRef): boolean => alive(draft, ref) === teamOf(draft, ref).length;
/** ¿Ya no le queda nadie en el banquillo? */
const lastOne = (draft: BattleDraft, ref: BattlerRef): boolean => !teamOf(draft, ref).some((p) => canBattle(p) && !draft.active[ref.side].some((b) => b?.pokemonUid === p.uid));

/** Dónde se apunta que ha pasado algo que puede comentar. */
const noted = (ref: BattlerRef, slide: TrainerSlide): string => `slideNoted:${refKey(ref)}:${slide}`;
/** Dónde se apunta que ya lo ha dicho. */
const played = (ref: BattlerRef, slide: TrainerSlide): string => `slidePlayed:${refKey(ref)}:${slide}`;
/** ¿Hay alguien en este combate con algo que decir? */
const talkative = (draft: BattleDraft): boolean => (['player', 'opponent'] as const).some((id) => !!draft.side(id).trainer?.slides || !!draft.side(id).trainerB?.slides);

/** Al último de ese equipo le quedan pocos PS: entre la mitad y un cuarto, o menos de un cuarto. */
const lastHurt = (draft: BattleDraft, ref: BattlerRef, low: boolean): boolean => {
  const mon = draft.pokemon(ref);
  if (!mon || alive(draft, ref) !== 1) return false;
  const quarter = Math.floor(mon.stats.hp / 4);
  return low ? mon.currentHp <= quarter : mon.currentHp > quarter && mon.currentHp <= Math.floor(mon.stats.hp / 2);
};

/** Los dos puestos del otro lado, el de enfrente primero. */
const foesOf = (draft: BattleDraft, ref: BattlerRef): BattlerRef[] => {
  const side = opponentOf(ref.side);
  return draft.isDouble ? [{ side, slot: ref.slot }, { side, slot: 1 - ref.slot }] : [{ side, slot: 0 }];
};

/** Lo que tiene que cumplirse en cada momento (ShouldRunTrainerSlide*). `fainted`: el que acaba de caer. */
const isTime = (draft: BattleDraft, ref: BattlerRef, slide: TrainerSlide, fainted?: BattlerRef): boolean => {
  const pending = draft.fieldNum(noted(ref, slide)) > 0;
  const standing = (draft.pokemon(ref)?.currentHp ?? 0) > 0;
  switch (slide) {
    case 'attacker_lands_first_critical_hit':
    case 'defender_takes_first_critical_hit':
      return pending;
    // En el original, además, depende de quién atacó el último: no es la intención de la frase, y aquí no se mira.
    case 'attacker_lands_first_super_effective_hit':
    case 'defender_takes_first_super_effective_hit':
      return pending && standing;
    case 'attacker_lands_first_stab_move':
    case 'defender_takes_first_stab_move':
    case 'attacker_lands_first_ineffective':
    case 'defender_takes_first_ineffective':
      return pending && untouched(draft, ref);
    case 'attacker_faints_first_mon':
      return !!fainted && alive(draft, fainted) === teamOf(draft, fainted).length - 1;
    case 'defender_loses_first_mon':
      return alive(draft, ref) === teamOf(draft, ref).length - 1;
    case 'self_last_switchin':
      return lastOne(draft, ref);
    case 'opponent_last_switchin':
      return foesOf(draft, ref).every((foe) => lastOne(draft, foe));
    case 'self_last_half_hp':
      return lastHurt(draft, ref, false);
    case 'self_last_low_hp':
      return standing && lastHurt(draft, ref, true);
    case 'opponent_last_half_hp':
      return foesOf(draft, ref).some((foe) => lastHurt(draft, foe, false));
    case 'opponent_last_low_hp':
      return standing && foesOf(draft, ref).some((foe) => lastHurt(draft, foe, true));
    // Antes del primer turno y las mecánicas: siempre que llega el momento.
    default:
      return true;
  }
};

/** ShouldDoTrainerSlide: si el entrenador de ese puesto tiene algo que decir ahora, lo dice (una vez por combate). */
const speak = (draft: BattleDraft, ref: BattlerRef, slide: TrainerSlide, fainted?: BattlerRef): boolean => {
  if (draft.kind !== 'trainer' || (ref.slot > 0 && !draft.isDouble)) return false;
  const text = trainerOf(draft, ref)?.slides?.[slide];
  if (!text || draft.fieldNum(played(ref, slide)) > 0 || !isTime(draft, ref, slide, fainted)) return false;
  // La misma frase puesta en dos momentos se dice solo en el primero.
  for (const [other, line] of Object.entries(trainerOf(draft, ref)?.slides ?? {})) if (line === text) draft.setField(played(ref, other as TrainerSlide), 1);
  // Con los dos puestos del mismo entrenador, la dice solo una vez.
  const ally: BattlerRef = { side: ref.side, slot: 1 - ref.slot };
  if (draft.isDouble && trainerOf(draft, ally) === trainerOf(draft, ref)) draft.setField(played(ally, slide), 1);
  draft.emit({ type: 'battle.trainer_slide', battleId: draft.id, at: ref, text });
  return true;
};

/** Los tres que pueden hablar, en su orden: los rivales y el compañero. */
const SPEAKERS: readonly BattlerRef[] = [{ side: 'opponent', slot: 0 }, { side: 'opponent', slot: 1 }, { side: 'player', slot: 1 }];
/** Lo que se mira al acabar cada turno, por orden: cada uno dice como mucho una cosa (TryEndTurnTrainerSlide). */
const AT_TURN_END: readonly TrainerSlide[] = [
  'self_last_low_hp', 'opponent_last_low_hp', 'self_last_half_hp', 'opponent_last_half_hp', 'defender_takes_first_critical_hit', 'attacker_lands_first_critical_hit',
  'defender_takes_first_super_effective_hit', 'attacker_lands_first_super_effective_hit', 'defender_takes_first_stab_move', 'attacker_lands_first_stab_move',
  'attacker_lands_first_ineffective', 'defender_takes_first_ineffective',
];

/** Apunta lo que ha hecho un golpe, para comentarlo al acabar el turno (TryInitializeTrainerSlide*). */
export const noteHit = (draft: BattleDraft, user: BattlerRef, target: BattlerRef, note: HitNote): void => {
  if (user.side === target.side || !talkative(draft)) return;
  const end = note === 'ineffective' ? 'ineffective' : note;
  draft.setField(noted(user, `attacker_lands_first_${end}`), 1);
  draft.setField(noted(target, `defender_takes_first_${end}`), 1);
};

/** FIRST_TURN_EVENTS_TRAINER_SLIDE_*: antes de elegir nada. */
export const slidesAtStart = (draft: BattleDraft): void => {
  for (const ref of SPEAKERS) speak(draft, ref, 'before_first_turn');
};

/** HandleEndTurnTrainer*Slides: al acabar el turno, lo que toque de cada uno. */
export const slidesAtTurnEnd = (draft: BattleDraft): void => {
  if (!talkative(draft)) return;
  for (const ref of SPEAKERS) AT_TURN_END.some((slide) => speak(draft, ref, slide));
};

/** FAINTED_EFFECTS_BLOCK_TRAINER_SLIDE: ha caído uno. Habla su entrenador o, si no tiene nada que decir, uno del otro lado. */
export const slidesOnFaint = (draft: BattleDraft, fainted: BattlerRef): void => {
  if (speak(draft, fainted, 'defender_loses_first_mon')) return;
  [0, 1].some((slot) => speak(draft, { side: opponentOf(fainted.side), slot }, 'attacker_faints_first_mon', fainted));
};

/** BS_TryTrainerSlideMsgLastOn: ha salido otro en lugar del que cayó, y puede ser el último. */
export const slidesOnReplacement = (draft: BattleDraft, entered: BattlerRef): void => {
  if (speak(draft, entered, 'self_last_switchin')) return;
  [0, 1].some((slot) => speak(draft, { side: opponentOf(entered.side), slot }, 'opponent_last_switchin'));
};

/** El nombre de cada mecánica en las frases: la Ultraexplosión cuenta como Megaevolución (gGimmicksInfo). */
const GIMMICK_SLIDE = { mega: 'mega_evolution', ultra_burst: 'mega_evolution', z_move: 'z_move', dynamax: 'dynamax', tera: 'tera' } as const satisfies Record<GimmickKind, string>;

/** TryTrainerSlideGimmick: alguien va a usar su mecánica especial. */
export const slidesOnGimmick = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): void => {
  if (speak(draft, ref, `self_${GIMMICK_SLIDE[kind]}`)) return;
  foesOf(draft, ref).some((foe) => speak(draft, foe, `opponent_${GIMMICK_SLIDE[kind]}`));
};
