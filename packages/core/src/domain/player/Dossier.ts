import { trainerFlag } from '../trainer/Trainer';
import type { PlayerState } from './PlayerState';

/** Cómo se ve a una persona en el fichero de famosos: aún no sale, solo su silueta o ya en color. */
export type DossierLook = 'hidden' | 'silhouette' | 'color';

/** Lo que se sabe de una persona: cómo se la ve y qué notas suyas se tienen (un bit por nota). */
export interface DossierEntry { readonly look: DossierLook; readonly notes: number }

/** El fichero de famosos de un juego (el Memorín, fame_checker.c): a quiénes puede tener y en qué orden salen. */
export interface DossierConfig {
  /** Las personas, por el número con que las nombran los scripts. */
  readonly people: readonly string[];
  /** Cuántas notas hay de cada una. */
  readonly notes: number;
  /** Las que ya se conocen al empezar. */
  readonly known: readonly string[];
  /** Quien cambia de sitio al vencer a ese entrenador (AdjustGiovanniIndexIfBeatenInGym). */
  readonly moved?: { readonly person: string; readonly after: string; readonly trainer: string };
}

/** FCPICKSTATE_*: el número con el que un script pide cómo ver a alguien. */
const LOOKS: readonly DossierLook[] = ['hidden', 'silhouette', 'color'];

/** Lo que se sabe de esa persona. */
export const dossierEntry = (player: PlayerState, config: DossierConfig, person: string): DossierEntry =>
  player.data.dossier?.[person] ?? { look: config.known.includes(person) ? 'color' : 'hidden', notes: 0 };

/** Guarda lo que se sabe de una persona. */
const withEntry = (player: PlayerState, person: string, entry: DossierEntry): PlayerState => player.with({ dossier: { ...player.data.dossier, [person]: entry } });

/** UpdatePickStateFromSpecialVar8005: cómo se la ve desde ahora. Quien ya está en color no vuelve a ser una silueta. */
export const setDossierLook = (player: PlayerState, config: DossierConfig, person: number, look: number): PlayerState => {
  const id = config.people[person];
  const next = LOOKS[look];
  if (!id || !next || next === 'hidden') return player;
  const entry = dossierEntry(player, config, id);
  return next === 'silhouette' && entry.look === 'color' ? player : withEntry(player, id, { ...entry, look: next });
};

/** SetFlavorTextFlagFromSpecialVars: una nota más de esa persona, que ya sale al menos en silueta. */
export const unlockDossierNote = (player: PlayerState, config: DossierConfig, person: number, note: number): PlayerState => {
  const id = config.people[person];
  if (!id || note < 0 || note >= config.notes) return player;
  const entry = dossierEntry(player, config, id);
  return setDossierLook(withEntry(player, id, { ...entry, notes: entry.notes | (1 << note) }), config, person, 1);
};

/** Las personas que salen en la lista, en su orden (FC_PopulateListMenu). */
export const dossierPeople = (player: PlayerState, config: DossierConfig): readonly string[] => {
  const { moved } = config;
  let order = [...config.people];
  if (moved && player.hasFlag(trainerFlag(moved.trainer))) {
    order = order.filter((p) => p !== moved.person);
    order.splice(order.indexOf(moved.after) + 1, 0, moved.person);
  }
  return order.filter((p) => dossierEntry(player, config, p).look !== 'hidden');
};

/** ¿Se tienen todas sus notas? (HasUnlockedAllFlavorTextsForCurrentPerson) */
export const dossierComplete = (player: PlayerState, config: DossierConfig, person: string): boolean =>
  dossierEntry(player, config, person).notes === (1 << config.notes) - 1;
