import './text';
// Un juego solo depende del motor: el núcleo y Phaser le llegan por aquí.
export * from '@pokejs/core';
export { default as Phaser } from 'phaser';
export * from './constants';
export * from './createPhaserGame';
export * from './adapters/PhaserRenderer';
export * from './adapters/PhaserAudio';
export * from './input/KeyboardInput';
export * from './scenes/EventPlayable';
export * from './scenes/BootScene';
export * from './scenes/OverworldScene';
export * from './scenes/BattleScene';
export * from './scenes/MenuScene';
export * from './graphics/CharacterSprites';
export * from './input/VirtualPad';
export { isFastForwardToggled, onFastForwardChange, toggleFastForward } from './input/KeyMap';
export * from './menus/settings';
// Poner en marcha un juego: datos, partida, pantalla y título.
export { newGameInput, runGame, type RunGameOptions, type RunningGame } from './boot/runGame';
// API para crear un juego con el motor (ejemplo: ./emerald, punto de entrada '@pokejs/pokeemerald').
export type { GameDefinition, NewGameStart, TitleSequence } from './game/GameDefinition';
export { releaseFromBall, returnToBall, runProfessorIntro, type ProfessorCharacter, type ProfessorIntroData } from './menus/ProfessorIntro';
export type { StarterScreenData } from './menus/StarterScreen';
export { defaultProfile, type NewGameProfile, type TitleChoice } from './menus/TitleScreen';
export * from './menus/screenFx';
export { measureText } from './gba/GbaFonts';
export { GbaText, TEXT_COLORS } from './gba/GbaText';
export { PRESSED, RESET, TIMEOUT } from './gba/ScreenMachine';
export { paintStory, playStoryboard, type StoryAssets } from './cinema/StoryPlayer';
export { playScreen, type PlayScreenOptions } from './gba/ScreenPlayer';
export { animateFront } from './battle/MonAnimation';
export { shinyStars } from './battle/BattleIntro';
export { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './menus/ui';
