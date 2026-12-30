import type { IAudioPort } from '@pokejs/core';

/**
 * El sonido que se le da al núcleo antes de que exista el de Phaser: hasta entonces no suena nada.
 * @param audio Da el sonido de Phaser (o `null` si aún no ha arrancado).
 */
export const audioProxy = (audio: () => IAudioPort | null): IAudioPort => ({
  playMusic: (t, o) => audio()?.playMusic(t, o),
  stopMusic: (ms) => audio()?.stopMusic(ms),
  playSfx: (s) => audio()?.playSfx(s),
  fadeOutUnless: (t, ms) => audio()?.fadeOutUnless?.(t, ms),
  fadeMusic: (d, ms) => audio()?.fadeMusic?.(d, ms) ?? Promise.resolve(),
  waitMusicEnd: () => audio()?.waitMusicEnd?.() ?? Promise.resolve(),
  playSound: (s, o) => audio()?.playSound(s, o),
  stopSound: (s) => audio()?.stopSound?.(s),
  playFanfare: (t) => audio()?.playFanfare(t) ?? Promise.resolve(),
  playCry: (s, o) => audio()?.playCry(s, o) ?? Promise.resolve(),
  openMicrophone: () => audio()?.openMicrophone?.() ?? Promise.resolve(false),
  recordVoice: () => audio()?.recordVoice?.() ?? Promise.resolve(null),
  stopCry: () => audio()?.stopCry?.(),
  cryWave: (s) => audio()?.cryWave?.(s) ?? Promise.resolve(null),
  setMusicLevel: (l) => audio()?.setMusicLevel?.(l),
  setVolume: (c, v) => audio()?.setVolume(c, v),
});
