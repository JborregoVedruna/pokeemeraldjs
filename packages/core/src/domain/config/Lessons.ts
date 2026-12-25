import type { DemoBag, DemoBattleConfig, DemoScript } from '../battle/DemoBattle';
import { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';

/** Lo que se enseña en una lección: un combate que se mira o la mochila en manos de quien la da. */
export type LessonDemo =
  | { readonly kind: 'battle'; readonly battle: DemoBattleConfig }
  | { readonly kind: 'bag'; readonly bag: DemoBag; readonly script: DemoScript };

/** Una lección: cómo se llama en la lista, lo que dice quien la da antes y después (claves de texto) y lo que enseña. */
export interface Lesson {
  readonly title: string;
  /** Solo sale con este objeto en la mochila. */
  readonly needs?: string;
  readonly before: string;
  readonly after: string;
  readonly demo: LessonDemo;
}

/** El aparato de las lecciones de un juego (el Poké Tele, teachy_tv.c): cuáles da, con qué saluda quien las da y cómo suena. */
export interface LessonsConfig {
  readonly lessons: readonly Lesson[];
  readonly greeting: string;
  /** La opción de salir. */
  readonly cancel: string;
  readonly music: { readonly list: string; readonly lesson: string };
}

/** Las lecciones que salen en la lista: sin lo que piden algunas, esas no están (sListMenuItems_NoTMCase). */
export const availableLessons = (player: PlayerState, config: LessonsConfig): readonly Lesson[] =>
  config.lessons.filter((lesson) => !lesson.needs || player.inventory.quantityOf(ItemId(lesson.needs)) > 0);
