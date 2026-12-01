import type { Weather } from '../battle/Weather';

/**
 * Clima del mapa (WEATHER_* de include/constants/weather.h, en minúsculas y sin prefijo):
 * none, sunny_clouds, sunny, rain, snow, rain_thunderstorm, fog_horizontal, volcanic_ash,
 * sandstorm, fog_diagonal, underwater, shade, drought, downpour, underwater_bubbles,
 * abnormal, route119_cycle, route123_cycle…
 */
export type OverworldWeather = string;

/** Clima con el que empieza un combate según el del mapa (como en el original). */
export const battleWeatherFor = (weather: OverworldWeather | null | undefined): Weather => {
  switch (weather) {
    case 'rain':
    case 'rain_thunderstorm':
    case 'downpour':
    case 'abnormal':
    case 'route119_cycle':
    case 'route123_cycle':
      return 'rain';
    case 'drought':
      return 'sun';
    case 'sandstorm':
      return 'sandstorm';
    case 'snow':
      return 'hail';
    default:
      return 'none';
  }
};
