import type Phaser from 'phaser';
import { PlayerState, pokedexSummary, type RegionMapData, type Species } from '@pokejs/core';
import { pickFromList, pickOption } from './CursorList';
import { FONT, MENU_DEPTH, SMALL, background, destroyAll, frame, lightText, text, textureKey, type MenuContext } from './ui';

const pad3 = (n: number): string => String(n).padStart(3, '0');

/**
 * POKéDEX (pokedex.c): lista por número hasta el último visto, con vistos y capturados
 * arriba y el Pokémon marcado a la izquierda; la ficha (INFO con su grito y ÁREA en el
 * mapa) con A. Con la nacional activada se elige antes qué POKéDEX ver.
 */
export const runPokedex = async (ctx: MenuContext): Promise<void> => {
  const { scene, catalog } = ctx;
  const config = await ctx.app.queries.gameConfig();
  const regionMap = await ctx.app.queries.regionMap();
  const playerData = ctx.app.queries.player();
  if (!playerData) return;
  const state = PlayerState.fromJSON(playerData);
  const all = [...catalog.species.values()];
  const summary = pokedexSummary(state, all, config.regionalDexSize);
  const seen = new Set(playerData.pokedex.seen as readonly string[]);
  const caught = new Set(playerData.pokedex.caught as readonly string[]);
  const nationalOn = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
  let objects: { destroy(): void }[] = [];
  for (;;) {
    let mode: 'regional' | 'national' = 'regional';
    if (nationalOn) {
      const bg = background(scene, 0xc03028, 0xd04838);
      const choice = await pickOption(ctx, [`POKéDEX ${config.pokedex.regionalName.toUpperCase()}`, 'POKéDEX NACIONAL'], 40, 50);
      bg.destroy();
      if (choice < 0) return;
      mode = choice === 0 ? 'regional' : 'national';
    }
    const numberOf = (s: Species): number | undefined => (mode === 'regional' ? s.regionalDex : s.nationalDex);
    const byNumber = new Map<number, Species>();
    for (const s of all) {
      const n = numberOf(s);
      if (n !== undefined && n > 0) byNumber.set(n, s);
    }
    const last = Math.max(0, ...[...byNumber].filter(([, s]) => seen.has(s.id)).map(([n]) => n));
    const counts = mode === 'regional' ? summary.regional : summary.national;
    const labels = Array.from({ length: Math.max(1, last) }, (_, i) => {
      const s = byNumber.get(i + 1);
      const known = s && seen.has(s.id);
      return `${pad3(i + 1)} ${known && s ? s.name.toUpperCase() : '----------'}`;
    });
    const values = Array.from({ length: labels.length }, (_, i) => {
      const s = byNumber.get(i + 1);
      return s && caught.has(s.id) ? '●' : '';
    });
    let index = 0;
    for (;;) {
      destroyAll(objects);
      const o: { destroy(): void }[] = [];
      o.push(background(scene, 0xc03028, 0xd04838));
      o.push(lightText(scene, 6, 4, mode === 'regional' ? `POKéDEX ${config.pokedex.regionalName.toUpperCase()}` : 'POKéDEX NACIONAL'));
      o.push(frame(scene, 4, 18, 92, 26), text(scene, 10, 22, `VISTOS  ${pad3(counts.seen)}`, SMALL, MENU_DEPTH + 2), text(scene, 10, 32, `CAPTUR. ${pad3(counts.caught)}`, SMALL, MENU_DEPTH + 2));
      o.push(frame(scene, 4, 48, 92, 92));
      o.push(frame(scene, 100, 18, 138, 140));
      const spriteHolder: { img: Phaser.GameObjects.Image | null } = { img: null };
      o.push({ destroy: () => spriteHolder.img?.destroy() });
      objects = o;
      const showSprite = async (i: number): Promise<void> => {
        spriteHolder.img?.destroy();
        spriteHolder.img = null;
        const s = byNumber.get(i + 1);
        if (!s || !seen.has(s.id)) return;
        const path = s.sprites.front;
        await ctx.load(() => {
          if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
        });
        if (scene.textures.exists(textureKey(path))) spriteHolder.img = scene.add.image(50, 94, textureKey(path), 0).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
        if (!caught.has(s.id)) spriteHolder.img?.setTint(0x303030);
      };
      if (last === 0) {
        o.push(text(scene, 108, 26, 'Aún no has visto\nningún POKéMON.', FONT, MENU_DEPTH + 2));
        await ctx.input.next(['a', 'b']);
        destroyAll(objects);
        objects = [];
        if (!nationalOn) return;
        break;
      }
      const picked = await pickFromList(ctx, labels, {
        x: 100, y: 20, width: 138, visibleRows: 9, rowHeight: 15, bare: true, values, initial: index,
        onMove: (i) => void showSprite(i),
      });
      if (typeof picked !== 'number' || picked < 0) {
        destroyAll(objects);
        objects = [];
        if (!nationalOn) return;
        break;
      }
      index = picked;
      const s = byNumber.get(picked + 1);
      if (!s || !seen.has(s.id)) {
        ctx.sound('error');
        continue;
      }
      destroyAll(objects);
      objects = [];
      await runEntry(ctx, s, mode === 'regional' ? (s.regionalDex ?? 0) : s.nationalDex, caught.has(s.id), regionMap);
    }
  }
};

/** Ficha de una especie: INFO (A = grito) y ÁREA, con izquierda/derecha. */
const runEntry = async (ctx: MenuContext, s: Species, number: number, owned: boolean, map: RegionMapData | null): Promise<void> => {
  const { scene } = ctx;
  let page = 0;
  let objects: { destroy(): void }[] = [];
  const draw = async (): Promise<void> => {
    destroyAll(objects);
    const o: { destroy(): void }[] = [];
    o.push(background(scene, 0xc03028, 0xd04838));
    o.push(lightText(scene, 6, 4, page === 0 ? 'INFO' : 'ÁREA'), lightText(scene, 234, 4, '◀ INFO · ÁREA ▶', 8).setOrigin(1, 0));
    if (page === 0) {
      const path = s.sprites.front;
      await ctx.load(() => {
        if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
      });
      o.push(frame(scene, 4, 18, 80, 80));
      if (scene.textures.exists(textureKey(path))) o.push(scene.add.image(44, 58, textureKey(path), 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
      o.push(frame(scene, 88, 18, 150, 80));
      o.push(text(scene, 96, 24, `Nº${pad3(number)} ${s.name.toUpperCase()}`, FONT, MENU_DEPTH + 2));
      o.push(text(scene, 96, 38, s.category ? `POKéMON ${s.category.toUpperCase()}` : '', SMALL, MENU_DEPTH + 2));
      o.push(text(scene, 96, 56, `ALT.  ${owned ? `${(s.heightDm / 10).toLocaleString('es-ES')} m` : '??? m'}`, SMALL, MENU_DEPTH + 2));
      o.push(text(scene, 96, 68, `PESO  ${owned ? `${(s.weightHg / 10).toLocaleString('es-ES')} kg` : '??? kg'}`, SMALL, MENU_DEPTH + 2));
      o.push(text(scene, 96, 80, owned ? `TIPO  ${s.types.map((t) => t.toUpperCase()).join('/')}` : '', SMALL, MENU_DEPTH + 2));
      o.push(frame(scene, 4, 102, 234, 56));
      o.push(text(scene, 12, 108, owned && s.description ? s.description : '', { ...SMALL, wordWrap: { width: 218 }, lineSpacing: 2 }, MENU_DEPTH + 2));
    } else {
      o.push(frame(scene, 4, 18, 234, 140));
      const sections = (s.areas ?? []).map((a) => map?.sections[map.aliases[a] ?? a]).filter((x): x is NonNullable<typeof x> => !!x);
      if (map) {
        const key = textureKey(map.image);
        await ctx.load(() => {
          if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(map.image));
        });
        if (scene.textures.exists(key)) {
          const img = scene.add.image(8, 22, key).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
          const scale = Math.min(226 / img.width, 116 / img.height);
          img.setScale(scale);
          o.push(img);
          const g = scene.add.graphics().setDepth(MENU_DEPTH + 3).setScrollFactor(0);
          g.fillStyle(0xf83838, 0.7);
          for (const sec of sections) {
            g.fillRect(8 + (map.origin.x + sec.x) * map.cellSize * scale, 22 + (map.origin.y + sec.y) * map.cellSize * scale, sec.width * map.cellSize * scale, sec.height * map.cellSize * scale);
          }
          o.push(g);
          scene.tweens.add({ targets: g, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
        }
      }
      const names = [...new Set(sections.map((sec) => sec.name))];
      o.push(text(scene, 10, 142, names.length > 0 ? names.join(' · ').slice(0, 70) : 'ÁREA DESCONOCIDA', SMALL, MENU_DEPTH + 4));
    }
    objects = o;
  };
  await draw();
  void ctx.audio?.playCry(String(s.id));
  try {
    for (;;) {
      const b = await ctx.input.next();
      if (b === 'b') {
        ctx.sound('cancel');
        return;
      }
      if (b === 'a' && page === 0) void ctx.audio?.playCry(String(s.id));
      if ((b === 'left' && page > 0) || (b === 'right' && page < 1)) {
        page = b === 'left' ? 0 : 1;
        ctx.sound('select');
        await draw();
      }
    }
  } finally {
    destroyAll(objects);
  }
};
