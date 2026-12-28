import { text as tr } from '@pokejs/pokeengine';
import type { GameDefinition, ProfessorIntroData } from '@pokejs/pokeengine';
import type { HeartGoldData } from './HeartGoldData';
import { heartGoldTitle } from './HeartGoldTitle';

/**
 * Pokémon HeartGold hecho con el motor. El original es de Nintendo DS; aquí se ve y se juega como uno de GBA: una pantalla, casillas de
 * 16×16 y los menús de siempre. Como los demás juegos, solo usa la API pública del motor.
 */
export type { HeartGoldData } from './HeartGoldData';

/** Con qué nombre se guardan sus partidas: las suyas, aparte de las de los otros juegos. */
const SAVES = 'heartgold';

/** La bienvenida de Oak: Eco (chico) o Lira (chica), y Marill de muestra. */
const professor = ({ oak }: HeartGoldData): ProfessorIntroData => ({
  music: oak.music,
  background: oak.background,
  platform: oak.platform,
  professor: oak.portrait,
  demoSpecies: oak.species,
  // Los textos se cargan después que esto: se piden al enseñarlos.
  characters: [
    { gender: 'male', get label() { return tr('gText_Boy'); }, sprite: oak.characters.male, presetNames: oak.names.male },
    { gender: 'female', get label() { return tr('gText_Girl'); }, sprite: oak.characters.female, presetNames: oak.names.female },
  ],
  texts: oak.texts,
});

/** La definición de HeartGold a partir de sus datos de presentación (`data/heartgold.json`). */
export const heartGoldGame = (data: HeartGoldData): GameDefinition => ({
  saves: SAVES,
  title: heartGoldTitle(data),
  professor: professor(data),
  starterScreen: data.starter,
  // Las banderas con las que empieza la historia van en new_game.json.
  start: { mapId: data.start.mapId, position: { x: data.start.x, y: data.start.y }, facing: data.start.facing, money: 3000 },
});

/** Carga `heartgold.json` de `dataBaseUrl` y devuelve la definición; sin datos, el juego arranca sin presentación. */
export const loadHeartGoldGame = async (dataBaseUrl: string): Promise<GameDefinition> => {
  try {
    const response = await fetch(`${dataBaseUrl}heartgold.json`);
    if (!response.ok) return { saves: SAVES };
    return heartGoldGame((await response.json()) as HeartGoldData);
  } catch {
    return { saves: SAVES };
  }
};
