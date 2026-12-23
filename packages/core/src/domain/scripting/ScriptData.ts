/** Formato serializado de los scripts de eventos (scripts.json, generado por el data-pipeline). */

/** Argumento de un comando: número ya resuelto o nombre simbólico (VAR_*, FLAG_*, etiquetas…). */
export type ScriptArg = number | string;

export interface ScriptCommand {
  readonly op: string;
  readonly args: readonly ScriptArg[];
}

export type ScriptLabel =
  | { readonly kind: 'script'; readonly commands: readonly ScriptCommand[] }
  | { readonly kind: 'movement'; readonly steps: readonly string[] }
  | { readonly kind: 'text'; readonly text: string; /** Texto en braille (.braille): los códigos de 6 puntos (−1 = salto de línea). */ readonly braille?: readonly number[] };

/** Entrada de una tabla de scripts de mapa: se ejecuta cuando la variable vale `value`. */
export interface MapScriptTableEntry {
  readonly variable: string;
  readonly value: number;
  readonly script: string;
  /** El valor es otra variable (map_script_2 VAR_TEMP_0, VAR_TEMP_0): se compara con su contenido. */
  readonly valueVar?: string;
}

/** map_script MAP_SCRIPT_* de cada mapa. */
export interface MapScripts {
  readonly onTransition: string | null;
  readonly onLoad: string | null;
  readonly onResume: string | null;
  /** Al volver al mapa sin cargarlo (de un combate): MAP_SCRIPT_ON_RETURN_TO_FIELD. */
  readonly onReturnToField?: string;
  readonly onFrame: readonly MapScriptTableEntry[];
  readonly onWarpInto: readonly MapScriptTableEntry[];
}

export interface ScriptData {
  readonly labels: Readonly<Record<string, ScriptLabel>>;
  /** Clave: id de mapa (p. ej. "LittlerootTown"). */
  readonly mapScripts: Readonly<Record<string, MapScripts>>;
  /** Opciones de cada menú multichoice (MULTI_* -> textos), de src/data/script_menu.h. */
  readonly multichoices?: Readonly<Record<string, readonly string[]>>;
  /** Valor numérico de las constantes ITEM_/SPECIES_/MOVE_/DECOR_ que usan los scripts (para guardarlas en variables). */
  readonly constants?: Readonly<Record<string, number>>;
  /** callstd: STD_* (y MSGBOX_*) -> etiqueta (gStdScripts). */
  readonly stdScripts?: Readonly<Record<string, string>>;
  /** Grupos de textos (programas de televisión: sTVNameRaterTextGroup…) -> etiquetas de texto en orden. */
  readonly textGroups?: Readonly<Record<string, readonly string[]>>;
}
