import { afterEach, describe, expect, it } from 'vitest';
import { dossierComplete, dossierEntry, dossierPeople, registerTexts, setDossierLook, setTextLanguage, styledPages, trainerFlag, unlockDossierNote, type DossierConfig } from '../src/index';
import { makePlayer } from './helpers';

const config: DossierConfig = {
  people: ['oak', 'daisy', 'blaine', 'lorelei', 'giovanni'], notes: 3, known: ['oak'],
  moved: { person: 'giovanni', after: 'blaine', trainer: 'TRAINER_LEADER_GIOVANNI' },
};
const start = makePlayer({ x: 0, y: 0 }, 'down');
/** Conoce a todos, en silueta. */
const all = config.people.reduce((p, _, i) => setDossierLook(p, config, i, 1), start);

describe('lo que se sabe de los famosos', () => {
  it('al empezar solo se conoce a uno, sin notas', () => {
    expect(dossierPeople(start, config)).toEqual(['oak']);
    expect(dossierEntry(start, config, 'oak')).toEqual({ look: 'color', notes: 0 });
    expect(dossierEntry(start, config, 'daisy')).toEqual({ look: 'hidden', notes: 0 });
  });

  it('una nota nueva saca a la persona en silueta; la misma nota dos veces no cambia nada', () => {
    const one = unlockDossierNote(start, config, 1, 2);
    expect(dossierEntry(one, config, 'daisy')).toEqual({ look: 'silhouette', notes: 0b100 });
    expect(dossierPeople(one, config)).toEqual(['oak', 'daisy']);
    expect(dossierEntry(unlockDossierNote(one, config, 1, 2), config, 'daisy').notes).toBe(0b100);
    // Y no toca a quien ya estaba en color.
    expect(dossierEntry(unlockDossierNote(start, config, 0, 0), config, 'oak')).toEqual({ look: 'color', notes: 1 });
  });

  it('con todas las notas está completa', () => {
    const two = [0, 1].reduce((p, n) => unlockDossierNote(p, config, 0, n), start);
    expect(dossierComplete(two, config, 'oak')).toBe(false);
    expect(dossierComplete(unlockDossierNote(two, config, 0, 2), config, 'oak')).toBe(true);
  });

  it('verla en persona le pone el color, y una silueta ya no se lo quita', () => {
    const seen = setDossierLook(start, config, 1, 2);
    expect(dossierEntry(seen, config, 'daisy').look).toBe('color');
    expect(setDossierLook(seen, config, 1, 1)).toBe(seen);
  });

  it('no hace nada con una persona, una nota o un aspecto que no existen', () => {
    expect(setDossierLook(start, config, 9, 2)).toBe(start);
    expect(setDossierLook(start, config, 1, 0)).toBe(start);
    expect(setDossierLook(start, config, 1, 7)).toBe(start);
    expect(unlockDossierNote(start, config, 9, 0)).toBe(start);
    expect(unlockDossierNote(start, config, 1, 3)).toBe(start);
    expect(unlockDossierNote(start, config, 1, -1)).toBe(start);
  });

  it('salen en su orden, y quien cambia de sitio, detrás de quien toca al vencerle', () => {
    expect(dossierPeople(all, config)).toEqual(['oak', 'daisy', 'blaine', 'lorelei', 'giovanni']);
    expect(dossierPeople(all.setFlag(trainerFlag('TRAINER_LEADER_GIOVANNI')), config)).toEqual(['oak', 'daisy', 'blaine', 'giovanni', 'lorelei']);
    const { moved: _, ...fixed } = config;
    expect(dossierPeople(all.setFlag(trainerFlag('TRAINER_LEADER_GIOVANNI')), fixed)).toEqual(config.people);
  });
});

describe('textos con colores por página', () => {
  afterEach(() => setTextLanguage('en'));

  it('cada página lleva su color, que vale hasta que cambie, y el texto va sin códigos', () => {
    registerTexts('en', { 'test.styled': '{COLOR BLUE}{SHADOW LIGHT_BLUE}From: {WHO}\\nTo: you\\p{FONT_MALE}{COLOR DARK_GRAY}Hello.\\pBye.' });
    expect(styledPages('test.styled', { WHO: 'OAK' })).toEqual([
      { text: 'From: OAK\nTo: you', color: 'BLUE' }, { text: 'Hello.', color: 'DARK_GRAY' }, { text: 'Bye.', color: 'DARK_GRAY' },
    ]);
  });

  it('sin color no dice ninguno, y sin texto se ve la clave', () => {
    expect(styledPages('test.not_there')).toEqual([{ text: 'test.not_there', color: null }]);
  });
});
