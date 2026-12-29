import { bringPickExtractor } from './bringPick';
import { kantoExtractor } from './kanto';
import { fireRedExtractor } from './fireRed';
import { miningExtractor } from './mining';
import { dexNavExtractor } from './dexnav';
import { charactersExtractor } from './characters';
import type { Extractor } from '../lib/Extractor';
import { abilitiesExtractor } from './abilities';
import { audioExtractor } from './audio';
import { berriesExtractor } from './berries';
import { itemsExtractor } from './items';
import { mapsExtractor } from './maps';
import { movesExtractor } from './moves';
import { newGameExtractor } from './newGame';
import { gameConfigExtractor } from './gameConfig';
import { pokenavExtractor } from './pokenav';
import { scriptsExtractor } from './scripts';
import { speciesExtractor } from './species';
import { fieldPropsExtractor } from './fieldProps';
import { easyChatExtractor } from './easyChat';
import { decorationsExtractor } from './decorations';
import { trainersExtractor } from './trainers';
import { typeChartExtractor } from './typeChart';
import { generationsExtractor } from './generations';
import { introExtractor } from './intro';
import { stringsExtractor } from './strings';
import { namingScreenExtractor } from './namingScreen';
import { uiExtractor } from './ui';
import { partyMenuExtractor } from './partyMenu';
import { bagExtractor } from './bag';
import { pokeblockExtractor } from './pokeblock';
import { berryBlenderExtractor } from './berryBlender';
import { contestGraphicsExtractor } from './contestGraphics';
import { rayquazaSceneExtractor } from './rayquazaScene';
import { summaryScreenExtractor } from './summaryScreen';
import { pokedexScreenExtractor } from './pokedexScreen';
import { pokenavScreensExtractor } from './pokenavScreens';
import { trainerCardExtractor } from './trainerCard';
import { monMarkingsExtractor } from './monMarkings';
import { shopExtractor } from './shop';
import { battleTransitionsExtractor } from './battleTransitions';
import { evolutionSceneExtractor } from './evolutionScene';
import { tradeSceneExtractor } from './tradeScene';
import { battleInterfaceExtractor } from './battleInterface';
import { factoryScreenExtractor } from './factoryScreen';
import { domeScreenExtractor } from './domeScreen';
import { frontierPassExtractor } from './frontierPass';
import { mapPopupExtractor } from './mapPopup';
import { fieldEmotesExtractor } from './fieldEmotes';
import { hallOfFameExtractor } from './hallOfFame';
import { creditsExtractor } from './credits';
import { pokemonStorageExtractor } from './pokemonStorage';
import { optionMenuExtractor } from './optionMenu';
import { flyMapExtractor } from './flyMap';
import { mailExtractor } from './mail';
import { battleAnimsExtractor } from './battleAnims';
import { battleInfoExtractor } from './battleInfo';
import { cableCarExtractor } from './cableCar';
import { bagCasesExtractor } from './bagCases';
import { dossierExtractor } from './dossier';
import { lessonsExtractor } from './lessons';
import { lineSlotsExtractor } from './lineSlots';
import { helpExtractor } from './help';
import { contestExtractor } from './contest';
import { weatherExtractor } from './weather';

/**
 * Orden relevante: los mapas declaran las especies de sus encuentros,
 * las especies declaran los movimientos y habilidades que hay que exportar.
 */
export const EXTRACTORS: readonly Extractor[] = [
  mapsExtractor,
  // Antes que especies y movimientos: los equipos de los entrenadores los declaran.
  trainersExtractor,
  // Los rivales de los concursos declaran sus especies y movimientos.
  contestExtractor,
  speciesExtractor,
  movesExtractor,
  abilitiesExtractor,
  typeChartExtractor,
  // Lo que cambian de ellos las reglas de otras generaciones.
  generationsExtractor,
  newGameExtractor,
  gameConfigExtractor,
  stringsExtractor,
  namingScreenExtractor,
  uiExtractor,
  partyMenuExtractor,
  bagExtractor,
  pokeblockExtractor,
  berryBlenderExtractor,
  contestGraphicsExtractor,
  rayquazaSceneExtractor,
  summaryScreenExtractor,
  pokedexScreenExtractor,
  pokenavScreensExtractor,
  monMarkingsExtractor,
  trainerCardExtractor,
  shopExtractor,
  battleInterfaceExtractor,
  battleInfoExtractor,
  dexNavExtractor,
  bringPickExtractor,
  miningExtractor,
  kantoExtractor,
  battleTransitionsExtractor,
  evolutionSceneExtractor,
  tradeSceneExtractor,
  factoryScreenExtractor,
  domeScreenExtractor,
  frontierPassExtractor,
  mapPopupExtractor,
  fieldEmotesExtractor,
  hallOfFameExtractor,
  creditsExtractor,
  pokemonStorageExtractor,
  optionMenuExtractor,
  flyMapExtractor,
  mailExtractor,
  cableCarExtractor,
  dossierExtractor,
  lessonsExtractor,
  lineSlotsExtractor,
  helpExtractor,
  bagCasesExtractor,
  weatherExtractor,
  // Después de los movimientos y antes del audio (sus efectos de sonido).
  battleAnimsExtractor,
  fireRedExtractor,
  introExtractor,
  itemsExtractor,
  berriesExtractor,
  // Antes que los objetos del mapa: los muñecos y cojines también lo son.
  decorationsExtractor,
  // Después de los mapas: sprites de los objetos inanimados que aparecen en ellos.
  fieldPropsExtractor,
  // Después de especies (nombres de los grupos de Pokémon).
  easyChatExtractor,
  // Mapa de Hoenn y MATCH CALL.
  pokenavExtractor,
  scriptsExtractor,
  // Después de mapas y scripts: personas y Pokémon de los mapas y los que ponen los scripts.
  charactersExtractor,
  // Después de mapas, especies y scripts: de ellos salen las canciones y gritos necesarios.
  audioExtractor,
];
