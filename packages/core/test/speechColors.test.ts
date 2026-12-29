import { describe, expect, it } from 'vitest';
import { chooseVoice, PREVIOUS_VOICE, speechInk, type SpeechColorsConfig } from '../src';

const blue = { fg: 1, shadow: 3 };
const red = { fg: 2, shadow: 3 };
const config: SpeechColorsConfig = { voices: { boy: 'male', 7: 'female', pikachu: 'mon' }, codes: ['male', 'female', 'mon', 'neutral'], inks: { male: blue, female: red } };

describe('el color del texto según quién habla', () => {
  it('el del personaje, por nombre o por número; sin nadie o desconocido, el de siempre', () => {
    expect(['boy', 7, 'pikachu', 'cartel', null].map((g) => speechInk(config, undefined, g))).toEqual([blue, red, null, null, null]);
  });

  it('lo que pide el guion manda sobre quien habla, y se puede volver a lo de antes', () => {
    const neutral = chooseVoice(config, undefined, 3);
    expect(speechInk(config, neutral, 'boy')).toBeNull();
    expect(speechInk(config, chooseVoice(config, neutral, PREVIOUS_VOICE), 'boy')).toEqual(blue);
    const woman = chooseVoice(config, undefined, 1);
    expect(speechInk(config, chooseVoice(config, chooseVoice(config, woman, 3), PREVIOUS_VOICE), 'boy')).toEqual(red);
    expect(speechInk(config, chooseVoice(config, woman, 255), 'boy')).toEqual(blue);
    expect(chooseVoice(config, undefined, PREVIOUS_VOICE)).toEqual({ now: null, before: null });
  });
});
