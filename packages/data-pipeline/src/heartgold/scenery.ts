import { cutWalls } from './cuts';
import { HEALING, HEALING_PROPS, MACHINE_PROPS } from './props';
import { LAND_SIZE, UNITS, groundUnder, onWall, type Land, type Plate } from './land';
import { NO_LAND, type Place } from './matrix';
import { readModel, type Material, type Model } from './model';
import { pieceGrounds, solidPlates } from './pieces';
import { emptyView, project, type Placed, type View } from './project';
import { texturesOf, type Texture, type TextureSet } from './textures';
import { readWaves, waving, type Wave } from './waves';
import type { HeartGoldWorld } from './world';

/** Cuánto sube en pantalla cada unidad de altura. */
const RISE = 0.75;
/** Lo que levanta menos que esto de una máquina se queda detrás del mostrador que tiene delante. */
const SKIRT = 4;
/** Adornos que no son del mapa sino efectos que se mueven por encima (viento, luces, sombras de los árboles). */
const EFFECTS = /^(wind|dmybox|time_anime|snap_camera)|kokage|light$/;

/** Edificios que el juego cuenta como cuevas: por dentro son como los demás interiores. */
export const BUILT_CAVES = /^(TeamRocketHeadquarters|OlivineLighthouse)/;

/** Los modelos de las cascadas. */
const WATERFALL = /^fall_/;
/**
 * Las cuevas con paredes largas que pasan por suelos a distinta altura: se cortan donde cambia el suelo (cuts.ts). Elegidas mirándolas una a una: en las demás no se
 * nota o sale peor. Con cada una, hasta dónde se busca el suelo de lo que queda fuera de ellos.
 */
const CUT_CAVES: Readonly<Record<string, number>> = {
  TohjoFalls: 96, WhirlIslandsB2F: Infinity, CeruleanCave1F: Infinity, CeruleanCaveB1F: Infinity, MountSilverCave1F: Infinity, MountSilverCave3F: Infinity, MountMortar1FBack: Infinity,
  MountMortar1FEntrance: Infinity, DragonsDen: Infinity, VictoryRoad1F: Infinity, VictoryRoad2F: Infinity, CliffEdgeGate: Infinity, RockTunnel1F: Infinity, RockTunnelB1F: Infinity,
};

/** Dibuja los mapas de HeartGold como los vería un juego de GBA. */
export class Scenery {
  private readonly models = new Map<string, { model: Model; own: TextureSet | null }>();
  private readonly sets = new Map<string, TextureSet | null>();
  private readonly painted = new Map<TextureSet, Map<string, Texture | null>>();

  private readonly pieces = new Map<number, ReturnType<typeof pieceGrounds>>();
  private readonly waves: ReadonlyMap<string, Wave>;

  constructor(private readonly world: HeartGoldWorld) {
    this.waves = readWaves(world.source);
  }

  /** Lo que se ve de un mapa, y a qué fila de casillas pertenece lo que se ve en cada punto. `from`: solo desde esa fila de casillas para abajo. */
  draw(place: Place, from = 0): View {
    const skipped = from * UNITS;
    const whole = this.placed(place);
    // Para dibujar solo las de abajo se sube todo lo que mide lo que se salta.
    const placed = skipped === 0 ? whole : whole.map((one): Placed => ({ ...one, at: [one.at[0], one.at[1], one.at[2] - skipped], ground: (x, y, z) => one.ground(x, y, z + skipped) }));
    const [width, height] = [place.columns * LAND_SIZE * UNITS, place.rows * LAND_SIZE * UNITS - skipped];
    const view = project(emptyView(width, height), placed, RISE);
    // Las rendijas que deja subir cada cosa por su lado se tapan con lo que hay justo ahí visto desde arriba.
    const flat = project(emptyView(width, height, view.recipes), placed, 0);
    for (let i = 0; i < width * height; i++) {
      if (view.rgba[i * 4 + 3] !== 0 || flat.rgba[i * 4 + 3] === 0) continue;
      view.rgba.set(flat.rgba.subarray(i * 4, i * 4 + 4), i * 4);
      view.depth[i] = flat.depth[i] ?? 0;
      view.moving[i] = flat.moving[i] ?? 0;
    }
    return view;
  }

  /** El terreno y los edificios del mapa y de los trozos de alrededor, que pueden asomar dentro. */
  private placed(place: Place): Placed[] {
    const { world } = this;
    const header = world.byNumber.get(place.header);
    const matrix = world.matrix(place.matrix);
    const area = world.source.narc('a/0/4/2')[Number(header?.fields['areaDataBank'] ?? 0)] ?? Buffer.alloc(8);
    const [buildingSet, landSet] = [this.set('a/0/7/0', area.readUInt16LE(0)), this.set('a/0/4/4', area.readUInt16LE(2))];
    const archive = area[6] === 0 ? 'a/1/4/8' : 'a/0/4/0';
    // En las cuevas de roca no: sus paredes son una sola pieza y saldrían con cortes.
    const inside = header?.fields['mapType'] === 'MAP_TYPE_INTERIOR' || BUILT_CAVES.test(place.name);
    const reach = CUT_CAVES[place.name];
    const out: Placed[] = [];
    for (let row = place.row - 1; row <= place.row + place.rows; row++) for (let column = place.column - 1; column <= place.column + place.columns; column++) {
      if (row < 0 || column < 0 || row >= matrix.height || column >= matrix.width) continue;
      const id = matrix.lands[row * matrix.width + column] ?? NO_LAND;
      if (id === NO_LAND || (matrix.headers !== null && !world.byNumber.has(matrix.headers[row * matrix.width + column] ?? 0))) continue;
      const land = world.land(id);
      const half = (LAND_SIZE * UNITS) / 2;
      const [ox, oz] = [(column - place.column) * LAND_SIZE * UNITS + half, (row - place.row) * LAND_SIZE * UNITS + half];
      // En un edificio, sin contar las escaleras mecánicas; fuera y en las cuevas todo sigue el suelo, que es lo que dibuja los riscos.
      const plates = inside ? solidPlates(land) : land.plates;
      const ground = (x: number, y: number, z: number): number => groundUnder(plates, x - ox, y, z - oz) ?? y;
      const terrain = this.model(`land/${id}`, () => land.model);
      const cuts = terrain && reach !== undefined ? cutWalls(terrain.model, plates, reach) : null;
      const pieces = cuts ? cuts.grounds : terrain && inside ? this.piecesOf(id, terrain.model, land, plates) : null;
      if (terrain) out.push({ model: cuts?.model ?? terrain.model, at: [ox, 0, oz], scale: [1, 1, 1], paint: this.painter(terrain.own, landSet), ground, ...(pieces ? { pieces } : {}) });
      // ¿Tapa la pared del piso de arriba lo de curar?
      const hidden = archive === 'a/1/4/8' && land.buildings.some((b) => HEALING_PROPS.has(b.id) && onWall(land.plates, ...b.at));
      for (const b of land.buildings) {
        // Los que se mueven van aparte (machines.ts).
        if (archive === 'a/1/4/8' && MACHINE_PROPS.has(b.id)) continue;
        const building = this.model(`${archive}/${b.id}`, () => world.source.narc(archive)[b.id]);
        if (!building || EFFECTS.test(building.model.name)) continue;
        // Una cascada, vista desde arriba: subida como lo demás, la taparía el agua de la que cae.
        if (cuts && WATERFALL.test(building.model.name)) {
          out.push({ model: building.model, at: [ox + b.at[0], b.at[1], oz + b.at[2]], scale: b.scale, paint: this.painter(building.own, buildingSet), ground: (_x, y) => y, front: -Infinity });
          continue;
        }
        // La pantalla de curar cuelga de la pared; lo demás está de pie en su sitio.
        const wall = hidden && b.id === HEALING.screen ? onWall(land.plates, ...b.at) : null;
        const at = [ox + b.at[0], b.at[1], oz + (wall?.z ?? b.at[2])] as const;
        const base = wall?.ground ?? ground(...at);
        out.push({ model: building.model, at, scale: b.scale, paint: this.painter(building.own, buildingSet), ground: () => base, ...(hidden && HEALING_PROPS.has(b.id) ? { front: wall ? -Infinity : base + SKIRT } : {}) });
      }
    }
    return out;
  }

  /** Las piezas de un trozo de terreno que se suben enteras. */
  private piecesOf(id: number, model: Model, land: Land, plates: readonly Plate[]): ReturnType<typeof pieceGrounds> {
    let known = this.pieces.get(id);
    if (!known) this.pieces.set(id, (known = pieceGrounds(model, land, plates)));
    return known;
  }

  /** Un modelo con sus texturas propias, si las lleva. */
  private model(key: string, file: () => Buffer | undefined): { model: Model; own: TextureSet | null } | null {
    const known = this.models.get(key);
    if (known) return known;
    const data = file();
    if (!data || data.toString('latin1', 0, 4) !== 'BMD0') return null;
    const entry = { model: readModel(data), own: texturesOf(data) };
    this.models.set(key, entry);
    return entry;
  }

  /** Un juego de texturas del cartucho. */
  private set(archive: string, index: number): TextureSet | null {
    const key = `${archive}/${index}`;
    if (!this.sets.has(key)) {
      const file = this.world.source.narc(archive)[index];
      this.sets.set(key, file && file.toString('latin1', 0, 4) === 'BTX0' ? texturesOf(file) : null);
    }
    return this.sets.get(key) ?? null;
  }

  /** Cómo se pinta cada material: con las texturas del modelo o, si no las lleva, con las de la zona. */
  private painter(...sets: readonly (TextureSet | null)[]): (material: Material) => Texture | null {
    return ({ texture, palette }) => {
      if (!texture) return null;
      for (const set of sets) {
        if (!set?.textures.has(texture)) continue;
        let done = this.painted.get(set);
        if (!done) this.painted.set(set, (done = new Map()));
        const key = `${texture}|${palette}`;
        if (!done.has(key)) done.set(key, waving(this.waves, texture, set.paint(texture, palette), set.colorsOf(texture, palette)));
        return done.get(key) ?? null;
      }
      return null;
    };
  }
}
