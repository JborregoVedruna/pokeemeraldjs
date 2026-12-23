import { describe, expect, it } from 'vitest';
import { affectionHearts, battleTerrainFor, battleWeatherFor } from '../src';

describe('opciones de combate de expansion', () => {
  it('corazones de afecto según la amistad (GetMonAffectionHearts)', () => {
    expect([0, 80, 130, 180, 220, 254, 255].map(affectionHearts)).toEqual([0, 1, 2, 3, 4, 4, 5]);
  });

  it('la tormenta del mapa trae Campo Eléctrico y la niebla, Campo de Niebla', () => {
    expect(battleTerrainFor('rain_thunderstorm')).toBe('electric');
    expect(battleTerrainFor('fog_horizontal')).toBe('misty');
    expect(battleTerrainFor('rain')).toBeNull();
    expect(battleWeatherFor('snow')).toBe('snow');
  });
});
