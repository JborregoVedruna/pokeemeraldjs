import { describe, expect, it } from 'vitest';
import { trainerSlides } from '../src/lib/trainerSlides';

/** Las frases de trainer_slide.c, de un fichero en miniatura con la misma forma. */
const CODE = `static const u8* const sTrainerSlides[DIFFICULTY_COUNT][TRAINER_PARTNER(PARTNER_COUNT)][TRAINER_SLIDE_COUNT] =
{
    [DIFFICULTY_NORMAL] =
    {
        [TRAINER_A] = { [TRAINER_SLIDE_BEFORE_FIRST_TURN] = COMPOUND_STRING("Hi!\\\\n" "You.\\\\pBye.{PAUSE_UNTIL_PRESS}"), [TRAINER_SLIDE_UNKNOWN] = COMPOUND_STRING("x"), },
        [TRAINER_PARTNER(PARTNER_B)] = { [TRAINER_SLIDE_SELF_TERA] = _("Now!"), },
        [TRAINER_EMPTY] = { },
    },
    [DIFFICULTY_HARD] = { [TRAINER_A] = { [TRAINER_SLIDE_SELF_TERA] = COMPOUND_STRING("Hard."), }, },
};

static const u8* const sFrontierTrainerSlides[DIFFICULTY_COUNT][FRONTIER_TRAINERS_COUNT][TRAINER_SLIDE_COUNT] =
{
    [DIFFICULTY_NORMAL] =
    {
        [FRONTIER_TRAINER_C] = { [TRAINER_SLIDE_SELF_Z_MOVE] = COMPOUND_STRING("Zed."), },
    },
};`.replace(/\\\\/g, '\\');

describe('lo que dicen los entrenadores en mitad del combate', () => {
  it('sale por entrenador, compañero, dificultad y rival del Frente', () => {
    expect(trainerSlides(CODE)).toEqual({
      TRAINER_A: { before_first_turn: 'Hi!\nYou.\n\nBye.' }, PARTNER_B: { self_tera: 'Now!' }, 'TRAINER_A@hard': { self_tera: 'Hard.' }, FRONTIER_TRAINER_C: { self_z_move: 'Zed.' },
    });
  });

  it('con las tablas vacías, como en expansion, no hay ninguna', () => {
    expect(trainerSlides('static const u8* const sTrainerSlides[A] =\n{\n    [DIFFICULTY_NORMAL] =\n    {\n    },\n};')).toEqual({});
  });
});
