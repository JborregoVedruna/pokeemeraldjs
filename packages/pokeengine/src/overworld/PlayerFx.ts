import Phaser from 'phaser';
import type { Direction, IAudioPort, WarpEffect } from '@pokejs/core';
import { CHARACTER_FRAME, characterFrame } from '../graphics/CharacterSprites';
import { DEPTH, SCREEN_HEIGHT } from '../constants';
import { everyFrame, wait } from '../menus/screenFx';

/**
 * Los efectos del jugador al usar un movimiento de campo o al cambiar de mapa de una forma especial (field_effect.c):
 * la pose, la franja con el Pokémon, girar con la Cuerda Huida o Teletransporte, volar, caer y salir de la arena.
 */
export interface PlayerFxHost {
  readonly scene: Phaser.Scene;
  readonly audio: IAudioPort | null;
  readonly player: Phaser.GameObjects.Sprite;
  readonly gender: 'male' | 'female';
  /** Texturas del avatar: andar, montado y la pose de movimiento de campo. */
  readonly look: { readonly normal: string; readonly riding: string; readonly pose: string };
  load(enqueue: () => void): Promise<void>;
  face(direction: Direction): void;
  facing(): Direction;
  /** Un efecto de field_effects/index.json en la casilla del jugador. */
  effect(name: string): void;
  /** Anda sin moverse del sitio (WalkInPlace) esos milisegundos. */
  march(direction: Direction, ms: number): Promise<void>;
  /** Salta una casilla. */
  jump(direction: Direction): Promise<void>;
  /** Deja quieta la cámara (CameraObjectFreeze) y, con false, vuelve a seguir al jugador. */
  freeze(on: boolean): void;
  /** SetCameraPanning. */
  pan(y: number): void;
}

/** spinDirections: hacia dónde se gira desde cada lado. */
const SPIN: Readonly<Record<Direction, Direction>> = { down: 'left', left: 'up', up: 'right', right: 'down' };
/** El seno del original: ángulo de 0 a 255, con esa amplitud. */
const sin = (a: number, amplitude: number): number => Math.trunc(Math.sin((a * Math.PI) / 128) * amplitude);
/** El coseno del original: ángulo de 0 a 255, con esa amplitud. */
const cos = (a: number, amplitude: number): number => Math.trunc(Math.cos((a * Math.PI) / 128) * amplitude);

/** Lo que hay que subir al jugador para que quede justo por encima de la pantalla. */
const overTheTop = ({ scene, player }: PlayerFxHost): number => player.y - scene.cameras.main.scrollY;

/** SetPlayerAvatarFieldMove: se quita la gorra (4 dibujos de 4 fotogramas y el último, 8). Devuelve cómo volver a estar normal. */
export const fieldMovePose = async (host: PlayerFxHost): Promise<() => void> => {
  const { player, scene, look } = host;
  if (!scene.textures.exists(look.pose)) return () => undefined;
  const before = { key: player.texture.key, frame: player.frame.name };
  player.setTexture(look.pose, 0);
  await everyFrame(scene, (n) => {
    player.setFrame(Math.min(4, Math.floor(n / 4)));
    return n >= 23;
  }).done;
  return () => {
    if (player.active) player.setTexture(before.key, before.frame);
  };
};

/**
 * FldEff_FieldMoveShowMon: la franja con el Pokémon, que entra por la derecha, grita y se va por la izquierda. Al aire libre
 * se abre desde la derecha y se cierra hacia el centro; en interiores entra y sale por la izquierda.
 */
export const showMonBand = async (scene: Phaser.Scene, options: { readonly mon: string; readonly outdoors: boolean; readonly cry: () => void }): Promise<void> => {
  const depth = DEPTH.ui + 5;
  const key = options.outdoors ? 'field:streaks' : 'field:streaks_indoors';
  const band = scene.add.tileSprite(0, 40, 240, 80, key).setOrigin(0).setScrollFactor(0).setDepth(depth);
  const shape = scene.make.graphics({}, false).setScrollFactor(0);
  const mask = shape.createGeometryMask();
  band.setMask(mask);
  const mon = scene.add.sprite(320, 80, options.mon, 0).setScrollFactor(0).setDepth(depth + 1);
  const window = (x: number, y: number, w: number, h: number): void => void shape.clear().fillStyle(0xffffff).fillRect(x, y, w, h);
  /** Las rayas van hacia la derecha, 16 píxeles por fotograma. */
  const step = (): void => void (band.tilePositionX -= 16);
  try {
    window(0, 0, 0, 0);
    await everyFrame(scene, (n) => {
      step();
      if (options.outdoors) {
        const left = Math.max(0, 240 - 16 * (n + 1));
        const half = Math.min(40, 2 * (n + 1));
        window(left, 80 - half, 240 - left, half * 2);
        return left === 0 && half === 40;
      }
      window(0, 40, Math.min(240, 16 * (n + 1)), 80);
      return n >= 15;
    }).done;
    let cried = 0;
    await everyFrame(scene, () => {
      step();
      if (cried === 0) {
        mon.x = Math.max(120, mon.x - 20);
        if (mon.x === 120) {
          cried = 1;
          options.cry();
        }
      } else if (cried <= 30) cried++;
      else mon.x -= 20;
      return mon.x < -64;
    }).done;
    await everyFrame(scene, (n) => {
      step();
      if (options.outdoors) {
        const half = Math.max(0, 40 - 6 * (n + 1));
        window(0, 80 - half, 240, half * 2);
        return half === 0;
      }
      const left = Math.min(240, 16 * (n + 1));
      window(left, 40, 240 - left, 80);
      return left === 240;
    }).done;
  } finally {
    band.clearMask(true);
    band.destroy();
    shape.destroy();
    mon.destroy();
  }
};

/** El efecto en marcha tras el fundido (la Cuerda Huida sigue girando mientras se oscurece). */
let turning: { stop(): void } | null = null;
/** Para el giro que haya a medias. */
const stopTurning = (): void => {
  turning?.stop();
  turning = null;
};

/** Al irse: resuelve cuando toca el fundido. */
export const leaveWith = async (host: PlayerFxHost, effect: WarpEffect): Promise<void> => {
  stopTurning();
  switch (effect) {
    case 'escape_rope': return spinAway(host);
    case 'teleport': return teleportAway(host);
    case 'fly': return flyAway(host);
    case 'ash': return sinkInAsh(host);
    case 'geyser': return launchFromAsh(host);
    case 'fall':
    case 'spin': return;
    case 'hole': return dropThroughHole(host);
    case 'escalator_up':
    case 'escalator_down': return escalatorAway(host, effect === 'escalator_up');
    default: return stairsAway(host, effect);
  }
};

/** Al llegar, con el mapa ya a la vista y el jugador oculto. */
export const arriveWith = async (host: PlayerFxHost, effect: WarpEffect): Promise<void> => {
  stopTurning();
  try {
    switch (effect) {
      case 'escape_rope': return await spinBack(host);
      case 'teleport': return await teleportBack(host);
      case 'fly': return await flyIn(host);
      case 'spin': return await teleportBack(host);
      case 'hole':
      case 'fall':
      case 'ash': return await fallIn(host);
      case 'escalator_up':
      case 'escalator_down': return await escalatorBack(host, effect === 'escalator_up');
      case 'geyser': return await popOut(host);
      default: return await stairsBack(host, effect);
    }
  } finally {
    host.player.setVisible(true);
    host.freeze(false);
  }
};

/** EventScript_FallDownHoleMtPyre: a los 20 fotogramas desaparece y, a los 60 siguientes, el fundido. */
const dropThroughHole = async (host: PlayerFxHost): Promise<void> => {
  await wait(host.scene, 20);
  host.player.setVisible(false);
  host.audio?.playSound('se_fall');
  await wait(host.scene, 60);
};

/** GetStairsMovementDirection: lo que se mueve cada fotograma, en 32avos de píxel. */
const STAIRS: Partial<Record<WarpEffect, readonly [number, number]>> = { stairs_up_right: [16, -10], stairs_up_left: [-17, -10], stairs_down_right: [17, 3], stairs_down_left: [-17, 3] };

/** Task_StairWarp: anda hacia la escalera y se va con ella; a los 12 fotogramas empieza el fundido. */
const stairsAway = (host: PlayerFxHost, effect: WarpEffect): Promise<void> =>
  new Promise((resolve) => {
    const [vx, vy] = STAIRS[effect] ?? [0, 0];
    const { x, y } = host.player;
    const side: Direction = vx > 0 ? 'right' : 'left';
    let dy = 0;
    host.audio?.playSound('se_exit');
    host.freeze(true);
    turning = everyFrame(host.scene, (n) => {
      if (!host.player.active) return true;
      if (n % 16 === 0) void host.march(side, (16 * 1000) / 60);
      if (vy > 0 || n > 6) dy += vy;
      host.player.setPosition(x + ((vx * (n + 1)) >> 5), y + (dy >> 5));
      if (n === 12) resolve();
      return n > 60;
    });
  });

/** Task_ExitStairs: 16 fotogramas desde el escalón hasta la casilla, de espaldas a la escalera. */
const stairsBack = async (host: PlayerFxHost, effect: WarpEffect): Promise<void> => {
  const [vx, vy] = STAIRS[effect] ?? [0, 0];
  const { player } = host;
  const { x, y } = player;
  host.freeze(true);
  player.setVisible(true).setPosition(x + ((vx * 16) >> 5), y + ((vy * 16) >> 5));
  const walk = host.march(vx > 0 ? 'left' : 'right', (32 * 1000) / 60);
  await everyFrame(host.scene, (n) => {
    const left = 15 - n;
    player.setPosition(x + ((vx * left) >> 5), y + ((vy * left) >> 5));
    return left <= 0;
  }).done;
  await walk;
  player.setPosition(x, y);
};

/** RideUpEscalatorOut y RideDownEscalatorOut: dónde está tras subir `n` medios píxeles. */
const onEscalator = (n: number, up: boolean): readonly [number, number] => (up ? [cos(0x84, n), sin(0x94, n)] : [cos(0x7c, n), sin(0x76, n)]);

/** El jugador se va por la escalera mecánica. */
const escalatorAway = (host: PlayerFxHost, up: boolean): Promise<void> =>
  new Promise((resolve) => {
    const { x, y } = host.player;
    host.freeze(true);
    turning = everyFrame(host.scene, (n) => {
      if (!host.player.active) return true;
      const [dx, dy] = onEscalator(Math.floor(n / 2), up);
      host.player.setPosition(x + dx, y + dy);
      if (n === 8) resolve();
      return n > 60;
    });
  });

/** Task_EscalatorWarpIn: llega desde 16 píxeles más allá, mirando a la derecha. */
const escalatorBack = async (host: PlayerFxHost, up: boolean): Promise<void> => {
  const { player } = host;
  const { x, y } = player;
  host.freeze(true);
  host.face('right');
  player.setVisible(true);
  await everyFrame(host.scene, (n) => {
    // Subiendo se llega por la escalera que baja, y al revés.
    const [dx, dy] = onEscalator(Math.max(0, 16 - Math.floor(n / 2)), !up);
    player.setPosition(x + dx, y + dy);
    return n >= 32;
  }).done;
  player.setPosition(x, y);
};

/** Gira un cuarto de vuelta. */
const turn = (host: PlayerFxHost): void => host.face(SPIN[host.facing()]);

/** EscapeRopeWarpOutEffect_Spin: gira cada vez más deprisa; a los 64 fotogramas empieza el fundido. */
const spinAway = (host: PlayerFxHost): Promise<void> =>
  new Promise((resolve) => {
    let delay = 0;
    let turns = 0;
    turning = everyFrame(host.scene, (n) => {
      if (!host.player.active) return true;
      if (n === 64) resolve();
      if (delay === 0 || --delay === 0) {
        turn(host);
        turns = Math.min(12, turns + 1);
        delay = 8 >> (turns >> 2);
      }
      return false;
    });
  });

/** EscapeRopeWarpInEffect_Spin: aparece parpadeando y deja de girar poco a poco. */
const spinBack = async (host: PlayerFxHost): Promise<void> => {
  const start = host.facing();
  let delay = 0;
  let turns = 0;
  await everyFrame(host.scene, (n) => {
    if (delay === 0 || --delay === 0) {
      if (turns >= 32 && host.facing() === start) return true;
      turn(host);
      turns = Math.min(32, turns + 1);
      delay = turns >> 2;
    }
    host.player.setVisible(n % 2 === 0);
    return false;
  }).done;
};

/** TeleportWarpOut: gira en el suelo y se va hacia arriba. */
const teleportAway = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  const start = host.facing();
  host.freeze(true);
  let turns = 0;
  await everyFrame(scene, (n) => {
    if (n % 8 === 0) {
      turn(host);
      turns++;
    }
    return turns > 7 && host.facing() === start;
  }).done;
  audio?.playSound('se_warp_in');
  let speed = 1;
  let risen = 0;
  let next = 8;
  player.setDepth(DEPTH.overhead + 5);
  await everyFrame(scene, (n) => {
    if (n % 4 === 3) turn(host);
    player.y -= speed;
    risen += speed;
    if (--next <= 0) {
      next = 4;
      if (speed < 8) speed *= 2;
    }
    return risen >= SCREEN_HEIGHT + 8;
  }).done;
};

/** TeleportWarpIn: baja girando, frena al final y da unas vueltas en el suelo. */
const teleportBack = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  const start = host.facing();
  const home = { y: player.y, depth: player.depth };
  let offset = -overTheTop(host);
  host.freeze(true);
  player.setY(home.y + offset).setVisible(true).setDepth(DEPTH.overhead + 5);
  audio?.playSound('se_warp_in');
  let speed = 8;
  await everyFrame(scene, (n) => {
    offset = Math.min(0, offset + speed);
    player.y = home.y + offset;
    if (offset >= -8) player.setDepth(home.depth);
    if (offset >= -48 && speed > 1 && !(offset & 1)) speed--;
    if (n % 4 === 0) turn(host);
    return offset === 0;
  }).done;
  let turns = 0;
  await everyFrame(scene, (n) => {
    if (n % 8 !== 0) return false;
    turn(host);
    return ++turns > 4 && host.facing() === start;
  }).done;
};

/** FallWarpEffect: cae desde arriba y el suelo tiembla. */
const fallIn = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  const home = { y: player.y, depth: player.depth };
  let offset = -overTheTop(host);
  host.freeze(true);
  player.setY(home.y + offset).setVisible(true).setDepth(DEPTH.overhead + 5);
  audio?.playSound('se_fall');
  let speed = 1;
  let total = 0;
  await everyFrame(scene, () => {
    offset = Math.min(0, offset + speed);
    player.y = home.y + offset;
    if (speed < 8) {
      total += speed;
      if (total & 0xf) speed *= 2;
    }
    if (offset >= -16) player.setDepth(home.depth);
    return offset === 0;
  }).done;
  audio?.playSound('se_m_strength');
  let shake = 4;
  await everyFrame(scene, (n) => {
    host.pan(shake);
    shake = -shake;
    if ((n + 1) % 4 === 0) shake >>= 1;
    return shake === 0;
  }).done;
  host.pan(0);
};

/** LavaridgeGym1FWarpEffect: patalea sobre la arena y se hunde entre una nube de ceniza. */
const sinkInAsh = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  for (let i = 0; i < 4; i++) {
    audio?.playSound('se_lavaridge_fall_warp');
    player.setFrame(characterFrame(host.facing(), i % 2 === 0 ? 1 : 2));
    await wait(scene, 4);
  }
  host.face(host.facing());
  host.effect('ash_puff');
  await wait(scene, 12);
  player.setVisible(false);
  await wait(scene, 18);
};

/** LavaridgeGymB1FWarpEffect: el suelo tiembla y un chorro lo lanza hacia arriba. */
const launchFromAsh = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  host.freeze(true);
  await everyFrame(scene, (n) => {
    host.pan(n % 2 === 0 ? 1 : -1);
    return n >= 7;
  }).done;
  host.effect('ash_launch');
  audio?.playSound('se_m_explosion');
  const top = overTheTop(host);
  let speed = 1;
  let risen = 0;
  let shake = 1;
  await everyFrame(scene, (n) => {
    const t = n + 1;
    host.pan(shake);
    shake = -shake;
    if (t <= 17) {
      if (!(t & 1) && shake <= 3) shake *= 2;
    } else if (!(t & 4) && shake > 0) shake >>= 1;
    if (t > 6 && risen < top) {
      player.y -= speed;
      risen += speed;
      speed = Math.min(8, speed + 1);
    }
    if (risen > 16) player.setDepth(DEPTH.overhead + 5);
    return shake === 0 && risen >= top;
  }).done;
  host.pan(0);
};

/** LavaridgeGymB1FWarpExit: sale de la arena de un salto hacia la derecha. */
const popOut = async (host: PlayerFxHost): Promise<void> => {
  host.effect('ash_puff');
  await wait(host.scene, 12);
  host.player.setVisible(true);
  host.audio?.playSound('se_m_dig');
  await host.jump('right');
};

/** La clave del pájaro en el que vuela. */
const birdKey = (host: PlayerFxHost): string => `field:bird_${host.gender}`;

/** El pájaro de Vuelo: en coordenadas de pantalla. */
const createBird = (host: PlayerFxHost): Phaser.GameObjects.Image => host.scene.add.image(-64, -64, birdKey(host)).setScrollFactor(0).setDepth(DEPTH.ui - 2);

/** SpriteCB_FlyBirdSwoopDown: cruza la pantalla de derecha a izquierda bajando en arco; `carried`, a quien lleva encima. */
const swoop = (host: PlayerFxHost, bird: Phaser.GameObjects.Image, carried: (n: number) => boolean): Promise<void> => {
  const { player, scene } = host;
  const camera = scene.cameras.main;
  return everyFrame(scene, (n) => {
    const at = { x: 120 + cos(n * 4, 140), y: sin(n * 4, 72) };
    bird.setPosition(at.x, at.y);
    // El sprite del jugador cuelga de sus pies: 16 píxeles por debajo de su centro.
    if (carried(n)) player.setPosition(camera.scrollX + at.x, camera.scrollY + at.y - 8 + CHARACTER_FRAME.height / 2).setDepth(DEPTH.ui - 1);
    return n >= 32;
  }).done;
};

/** Le pone el dibujo de ir montado. */
const ride = ({ player, look, scene }: PlayerFxHost): void => {
  if (scene.textures.exists(look.riding)) player.setTexture(look.riding, characterFrame('left'));
};

/** FlyOut: el pájaro sale de su bola, vuelve en picado, el jugador se le sube y se van. */
const flyAway = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, audio } = host;
  await host.load(() => {
    if (!scene.textures.exists(birdKey(host))) scene.load.image(birdKey(host), `field_effects/bird_${host.gender}.png`);
  });
  const bird = createBird(host);
  let angle = 64;
  let speed = 0x100;
  await everyFrame(scene, (n) => {
    angle += speed >> 8;
    if (speed < 0x800) speed += 0x60;
    bird.setPosition(118 + cos(angle, 120), -48 + sin(angle, 120)).setScale((8 + 28 * n) / 256).setRotation((30 * Math.PI) / 128);
    return angle > 0x81;
  }).done;
  bird.setScale(1).setRotation(0);
  host.face('left');
  await wait(scene, 16);
  audio?.playSound('se_m_fly');
  host.freeze(true);
  const ground = player.y;
  await swoop(host, bird, (n) => {
    if (n === 8) ride(host);
    // MOVEMENT_ACTION_JUMP_IN_PLACE_LEFT: salta para subirse.
    if (n >= 8 && n < 18) player.y = ground - Math.round(Math.sin(((n - 8) / 16) * Math.PI) * 8);
    return n >= 18;
  });
  bird.destroy();
  player.setVisible(false);
};

/** sYPositions de FlyInFieldEffect_JumpOffBird. */
const JUMP_OFF = [-2, -4, -5, -6, -7, -8, -8, -8, -7, -7, -6, -5, -3, -2, 0, 2, 4, 8] as const;

/** FlyIn: llega montado, salta y guarda al pájaro. */
const flyIn = async (host: PlayerFxHost): Promise<void> => {
  const { player, scene, look } = host;
  const home = { x: player.x, y: player.y, depth: player.depth };
  const bird = createBird(host);
  host.freeze(true);
  ride(host);
  player.setVisible(true);
  let off = 0;
  await swoop(host, bird, (n) => {
    if (n < 17) return true;
    if (n === 17) off = player.y;
    player.y = off + (JUMP_OFF[Math.min(JUMP_OFF.length - 1, n - 17)] ?? 0);
    return false;
  });
  player.setPosition(home.x, home.y).setDepth(home.depth).setTexture(look.normal, characterFrame('down'));
  host.face('down');
  const restore = await fieldMovePose(host);
  let angle = 0xf0;
  let speed = 0x800;
  let slow = 0x80;
  let travelled = 0;
  await everyFrame(scene, (n) => {
    angle = (angle + (speed >> 8)) & 0xff;
    travelled += speed >> 8;
    bird.setPosition(94 + cos(angle, 32), -32 + sin(angle, 120)).setScale(Math.max(36, 256 - 10 * n) / 256).setRotation((-64 * Math.PI) / 128);
    if (speed > 0x100) speed -= slow;
    if (slow < 0x100) slow += 24;
    speed = Math.max(0x100, speed);
    return travelled >= 60;
  }).done;
  bird.destroy();
  await wait(scene, 16);
  restore();
  host.face('down');
};
