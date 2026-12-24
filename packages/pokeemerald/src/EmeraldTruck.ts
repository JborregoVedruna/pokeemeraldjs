import type { Phaser } from '@pokejs/pokeengine';
import { runOverworldCutscene, type OverworldCutscene } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';

type Truck = EmeraldIntroData['truck'];

/**
 * Secuencia del camión de la mudanza al empezar partida en Esmeralda (ExecuteTruckSequence y Task_Truck1-3
 * de field_special_scene.c): puerta cerrada, pantalla en negro, el camión arranca, la imagen y las cajas
 * botan, frena, descargan y se abre la puerta. Usa la API de escenas en el mapa del motor.
 */
export const playTruckSequence = (game: Phaser.Game, truck: Truck): Promise<void> => runOverworldCutscene(game, (c) => truckSequence(c, truck));

/** El viaje en el camión de la mudanza: se mueve, se para y se abre la puerta (truck_scene de field_special_scene.c). */
const truckSequence = (c: OverworldCutscene, truck: Truck): Promise<void> => {
  const door = (open: boolean): void =>
    c.setMetatiles(truck.door.ys.map((y, i) => ({ x: truck.door.x, y, metatile: (open ? truck.door.open : truck.door.closed)[i] ?? 0 })));
  // Las tres cajas que se mueven son objetos; su sprite va algo desplazado (BOXn_X/Y_OFFSET).
  const REST = [[3, 3], [0, -3], [-3, 0]] as const;
  const boxes = truck.boxes.map((id) => c.object(id));
  const base = boxes.map((b) => (b ? { x: b.x, y: b.y } : null));
  const placeBoxes = (dx: number, dy: readonly number[]): void =>
    boxes.forEach((b, i) => {
      const at = base[i];
      const rest = REST[i] ?? [0, 0];
      if (b && at) b.setPosition(at.x + rest[0] - dx, at.y + rest[1] + (dy[i] ?? 0));
    });
  const boxY = (t: number): number => ((t + 120) % 180 === 0 ? -1 : 0);
  const camY = (t: number): number => (t % 120 === 0 ? -1 : t % 10 <= 4 ? 1 : 0);
  const HORIZONTAL = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 2, 2, 2, -1, -1, -1, 0];
  const cam = c.camera;

  door(false);
  placeBoxes(0, [0, 0, 0]);
  cam.fadeOut(1, 0, 0, 0);
  // fadeOut empieza en alfa ~0: se fuerza el negro ya para que no se vea ni un fotograma.
  (cam.fadeEffect as unknown as { alpha: number }).alpha = 1;
  c.reveal();
  cam.stopFollow();
  cam.useBounds = false;
  const sx = cam.scrollX;
  const sy = cam.scrollY;
  const pan = (x: number, y: number): void => void cam.setScroll(sx + x, sy + y);

  let state = 0;
  let timer = 0;
  let bobbing = false; // Task_Truck1
  let t1 = 0;
  let braking: 0 | 2 | 3 = 0; // Task_Truck2 / Task_Truck3
  let hTimer = 0;
  let step = 0;
  let vTimer = 0;
  return c.everyFrame(() => {
    switch (state) {
      case 0:
        if (++timer === 90) { timer = 0; bobbing = true; state = 1; c.playSound(truck.sounds.move); }
        break;
      case 1:
        if (++timer === 150) { cam.fadeIn(270, 0, 0, 0); timer = 0; state = 2; }
        break;
      case 2:
        if (++timer > 300 && !cam.fadeEffect.isRunning) {
          timer = 0; bobbing = false; braking = 2; hTimer = 0; step = 0; vTimer = 0; state = 3; c.playSound(truck.sounds.stop);
        }
        break;
      case 3:
        if (braking === 0) { timer = 0; state = 4; }
        break;
      case 4:
        if (++timer === 90) { c.playSound(truck.sounds.unload); timer = 0; state = 5; }
        break;
      case 5:
        if (++timer === 120) { door(true); c.playSound(truck.sounds.door); placeBoxes(0, [0, 0, 0]); return true; }
        break;
    }
    if (bobbing) {
      placeBoxes(0, [boxY(t1 + 30) * 4, boxY(t1) * 2, boxY(t1) * 4]);
      if (++t1 === 30000) t1 = 0;
      pan(0, camY(t1));
    } else if (braking) {
      if (++hTimer > 5) { hTimer = 0; step++; }
      if (braking === 2) vTimer++;
      const dx = HORIZONTAL[step];
      if (dx === undefined) { braking = 0; pan(0, 0); }
      else {
        const vertical = braking === 2;
        if (dx === 2) braking = 3;
        pan(dx, vertical ? camY(vTimer) : 0);
        placeBoxes(dx, vertical ? [boxY(vTimer + 30) * 4, boxY(vTimer) * 2, boxY(vTimer) * 4] : [0, 0, 0]);
      }
    }
    return false;
  });
};
