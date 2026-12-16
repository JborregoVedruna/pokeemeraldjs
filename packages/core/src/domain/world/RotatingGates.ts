import type { Direction } from './Direction';

/** Una puerta giratoria de un mapa (RotatingGatePuzzle de rotating_gate.c): su centro, su forma y su orientación inicial. */
export interface RotatingGate {
  readonly x: number;
  readonly y: number;
  readonly shape: number;
  readonly orientation: number;
}

/** Las tablas de rotating_gate.c (las saca el pipeline). */
export interface RotatingGatesConfig {
  /** Puertas de cada mapa con puzle. */
  readonly puzzles: Readonly<Record<string, readonly RotatingGate[]>>;
  /** sRotatingGate_ArmLayout: por forma, los brazos (norte, este, sur, oeste; corto y largo). */
  readonly armLayout: readonly (readonly number[])[];
  /**
   * sRotatingGate_RotationInfo*: por dirección del paso, la casilla de destino en el cuadro 4×4 alrededor del centro
   * (fila·4 + columna) -> GATE_ROT(sentido, brazo, largo) o 255.
   */
  readonly rotationInfo: Readonly<Record<Direction, readonly number[]>>;
  /** sRotatingGate_ArmPositions*Rotation: lo que barre cada brazo al girar (relativo al centro). */
  readonly armPositions: { readonly clockwise: readonly (readonly [number, number])[]; readonly anticlockwise: readonly (readonly [number, number])[] };
  /** Sprite de cada forma (graphics/rotating_gates) y si es la grande (64×64) o la normal (32×32). */
  readonly sprites: readonly { readonly sheet: string; readonly size: number }[];
}

export type GateRotation = 'clockwise' | 'anticlockwise';

/** Lo que pasa al intentar entrar en una casilla: nada, choque o la puerta gira (y se pasa). */
export type GateCheck = { readonly kind: 'none' } | { readonly kind: 'blocked' } | { readonly kind: 'rotate'; readonly gate: number; readonly rotation: GateRotation };

const ROT_NONE = 255;
const CLOCKWISE = 2;

/** RotatingGate_HasArm: ¿hay brazo (corto o largo) en esa dirección con la orientación actual? */
const hasArm = (cfg: RotatingGatesConfig, gate: RotatingGate, orientation: number, armInfo: number): boolean => {
  const arm = armInfo >> 1;
  const isLong = armInfo & 1;
  const armOrientation = (arm - orientation + 4) % 4;
  return (cfg.armLayout[gate.shape]?.[armOrientation * 2 + isLong] ?? 0) !== 0;
};

/** RotatingGate_CanRotate: ningún brazo choca con el mapa al barrer. */
const canRotate = (cfg: RotatingGatesConfig, gate: RotatingGate, orientation: number, rotation: GateRotation, blockedAt: (x: number, y: number) => boolean): boolean => {
  const positions = cfg.armPositions[rotation];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      if (!cfg.armLayout[gate.shape]?.[2 * i + j]) continue;
      const pos = positions[2 * ((orientation + i) % 4) + j];
      if (pos && blockedAt(gate.x + pos[0], gate.y + pos[1])) return false;
    }
  }
  return true;
};

/**
 * CheckForRotatingGatePuzzleCollision: el paso en `direction` hacia (x, y). Si empuja un brazo, la puerta gira (si
 * puede) y se pasa; si no puede girar, se choca.
 */
export const checkRotatingGates = (
  cfg: RotatingGatesConfig,
  gates: readonly RotatingGate[],
  orientations: readonly number[],
  direction: Direction,
  x: number,
  y: number,
  blockedAt: (x: number, y: number) => boolean,
): GateCheck => {
  for (let i = 0; i < gates.length; i++) {
    const gate = gates[i];
    if (!gate) continue;
    if (x < gate.x - 2 || x > gate.x + 1 || y < gate.y - 2 || y > gate.y + 1) continue;
    const info = cfg.rotationInfo[direction]?.[(y - gate.y + 2) * 4 + (x - gate.x + 2)] ?? ROT_NONE;
    if (info === ROT_NONE) continue;
    const orientation = orientations[i] ?? gate.orientation;
    if (!hasArm(cfg, gate, orientation, info & 0xf)) continue;
    const rotation: GateRotation = info >> 4 === CLOCKWISE ? 'clockwise' : 'anticlockwise';
    return canRotate(cfg, gate, orientation, rotation, blockedAt) ? { kind: 'rotate', gate: i, rotation } : { kind: 'blocked' };
  }
  return { kind: 'none' };
};

/** RotatingGate_RotateInDirection. */
export const rotateOrientation = (orientation: number, rotation: GateRotation): number => (rotation === 'clockwise' ? (orientation + 1) % 4 : (orientation + 3) % 4);
