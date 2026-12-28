import { text as tr } from '@pokejs/pokeengine';
import type { ProfessorIntroData } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';

/**
 * La presentación de Esmeralda para `runProfessorIntro` del motor: el profesor Birch, Lotad como Pokémon de
 * muestra, y BRENDAN (chico) y MAY (chica) con sus sprites y los nombres propuestos del original.
 */
export const emeraldProfessor = (intro: EmeraldIntroData): ProfessorIntroData => {
  const b = intro.birch;
  return {
    music: b.music,
    background: b.background,
    platform: b.platform,
    professor: b.birch,
    demoSpecies: b.lotad.replace(/^SPECIES_/, '').toLowerCase(),
    // Los textos del juego se cargan después que esto: se piden al enseñarlos.
    characters: [
      { gender: 'male', get label() { return tr('gText_Boy'); }, sprite: b.players.male, presetNames: b.presetNames.male },
      { gender: 'female', get label() { return tr('gText_Girl'); }, sprite: b.players.female, presetNames: b.presetNames.female },
    ],
    texts: {
      welcome: b.texts.welcome,
      thisIsAPokemon: b.texts.thisIsAPokemon,
      mainSpeech: b.texts.mainSpeech,
      andYouAre: b.texts.andYouAre,
      chooseCharacter: b.texts.boyOrGirl,
      whatsYourName: b.texts.whatsYourName,
      soItsPlayer: b.texts.soItsPlayer,
      yourePlayer: b.texts.yourePlayer,
      areYouReady: b.texts.areYouReady,
    },
  };
};
