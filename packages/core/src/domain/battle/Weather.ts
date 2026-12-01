/** B_WEATHER_* de pokeemerald-expansion. */
export type Weather = 'none' | 'rain' | 'sun' | 'sandstorm' | 'hail' | 'snow' | 'fog' | 'heavy_rain' | 'harsh_sun' | 'strong_winds';

export interface WeatherState {
  readonly weather: Weather;
  /** null = permanente (p. ej. Drizzle en generaciones antiguas o clima del mapa). */
  readonly turnsLeft: number | null;
}
