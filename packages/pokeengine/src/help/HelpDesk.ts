import type { HelpConfig, HelpPlace } from '@pokejs/core';
import type { PadButton } from '../input/VirtualPad';

/** Los dos botones que abren la ayuda. */
export type HelpButton = 'l' | 'r';

/** El sitio de una pantalla: `null` si ni en ella ni en lo que se abra encima se puede abrir la ayuda; `undefined` si vale el de lo que haya debajo. */
export type HelpSpot = HelpPlace | null | undefined;

/** Lo que dice de sí una pantalla abierta. Se mira al pulsar, así que puede ir cambiando. */
export interface HelpStay {
  readonly place?: () => HelpSpot;
  /** ¿Usa ella ese botón? Entonces no abre la ayuda. */
  readonly owns?: (button: HelpButton) => boolean;
  /** ¿Está apartada, con otra cosa a la vista? Es como si no estuviera. */
  readonly aside?: () => boolean;
}

/** Lo que pone el motor. */
export interface HelpHost {
  /** Cómo es la ayuda del juego; `null` si no tiene. */
  config(): HelpConfig | null;
  /** ¿Se está jugando una partida? Sin ella solo hay ayuda donde lo diga una pantalla. */
  playing(): boolean;
  /** ¿Está abierta la ayuda? */
  isOpen(): boolean;
  /** La abre en ese sitio (`undefined`: el del mapa). */
  open(place: HelpPlace | undefined): void;
  /** Un botón, con ella abierta. */
  turn(button: PadButton): void;
  /** Aquí no se puede abrir: suena el error. */
  refuse(): void;
}

/** Sabe en qué pantalla se está y qué hacen L y R en ella (SetHelpContext y RunHelpSystemCallback de help_system.c). */
export class HelpDesk {
  /** Las pantallas abiertas, de abajo arriba. */
  private readonly stays: HelpStay[] = [];

  constructor(private readonly host: HelpHost) {}

  /** Apunta una pantalla. Devuelve cómo quitarla. */
  enter(stay: HelpStay): () => void {
    this.stays.push(stay);
    return () => {
      const at = this.stays.indexOf(stay);
      if (at >= 0) this.stays.splice(at, 1);
    };
  }

  /** ¿Está abierta la ayuda? */
  get isOpen(): boolean {
    return this.host.isOpen();
  }

  /** El sitio que dicen las pantallas; las que se abren desde un combate (`keptInBattle`) no cambian el suyo. */
  place(): HelpSpot {
    const spots = this.shown().map((s) => s.place?.()).filter((p) => p !== undefined);
    if (spots.includes(null)) return null;
    const kept = this.host.config()?.keptInBattle ?? [];
    const fighting = (above: number): boolean => spots.slice(0, above).some((p) => p?.startsWith('battle.') ?? false);
    return spots.findLast((p, i) => p !== null && !(kept.includes(p) && fighting(i)));
  }

  /** Mira un botón recién pulsado antes que el juego. Devuelve si se lo queda. */
  press(button: PadButton): boolean {
    if (this.isOpen) {
      this.host.turn(button);
      return true;
    }
    if (button !== 'l' && button !== 'r') return false;
    if (!this.host.config() || this.shown().at(-1)?.owns?.(button)) return false;
    const place = this.place();
    if (place === null || (place === undefined && !this.host.playing())) this.host.refuse();
    else this.host.open(place);
    return true;
  }

  /** Las que se ven. */
  private shown(): readonly HelpStay[] {
    return this.stays.filter((s) => !s.aside?.());
  }
}
