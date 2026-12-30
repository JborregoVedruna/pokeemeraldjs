import { ATHLETIC_STAT } from '../../domain/athletics/AthleticEvent';
import { dayStats, performanceOf } from '../../domain/athletics/AthleticDay';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { MAX_FRIENDSHIP } from '../../domain/pokemon/Friendship';
import type { Direction } from '../../domain/world/Direction';
import { calmerMood, changedMood, pickScene, type FollowerGesture, type FollowerScene, type FollowerTalkData, type FollowerTalkSituation } from '../../domain/world/FollowerTalk';
import { isHiddenItemLeft } from '../../domain/world/HiddenItems';
import { wildEncounterMethod, type TileBehavior } from '../../domain/world/TileBehavior';
import type { MapHiddenItemEvent } from '../../domain/world/WorldMap';
import { textPages } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/** Los dos textos de cuando da una hoja: la da, o ya la tenía. */
const TOKEN_TEXTS = ['follower_talk.token', 'follower_talk.token_again'] as const;
/** El orden en que se comparan las competiciones: con dos iguales, vale la primera (FollowMonSituation_SetBestPokeathlonStat). */
const BEST_ORDER = [ATHLETIC_STAT.power, ATHLETIC_STAT.stamina, ATHLETIC_STAT.jump, ATHLETIC_STAT.skill, ATHLETIC_STAT.speed];

/** El Pokémon que sigue al jugador, donde está ahora. */
export interface TalkingFollower {
  readonly id: number;
  readonly index: number;
  readonly at: { readonly x: number; readonly y: number };
  readonly facing: Direction;
}

/** Habla con el Pokémon que sigue al jugador, en los juegos que traen sus propias escenas (Task_FollowMonInteract). */
export class FollowerTalk {
  private data: Promise<FollowerTalkData | null> | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
    private readonly env: {
      hour(): number;
      day(): number;
      behaviorAt(x: number, y: number): TileBehavior | null;
      playSound(id: string): void;
      playCry(species: string): Promise<void>;
      fanfare(id: string): void;
      /** Da un accesorio y dice qué ha pasado. */
      giveAccessory(id: number): Promise<void>;
    },
  ) {}

  /** Le habla: la escena entera, y si pregunta, la que siga. Con los datos sin leer, no hace nada. */
  async talk(who: TalkingFollower): Promise<void> {
    this.data ??= this.repository.getFollowerTalk?.().catch(() => null) ?? Promise.resolve(null);
    const data = await this.data;
    let scene = data && pickScene(data, await this.situation(who, data), (n) => this.random.nextInt(n));
    while (data && scene) {
      const answer = await this.play(who, data, scene);
      await this.finish(who, scene, data);
      const next = answer === null ? undefined : answer ? scene.ask?.yes : scene.ask?.no;
      scene = next === undefined ? null : (data.scenes[next] ?? null);
    }
  }

  /** El ánimo del que sigue al jugador; al cambiar de Pokémon empieza de cero (FollowMonMood_SetMon). */
  mood(mon: PokemonData): number {
    const kept = this.session.requirePlayer().data.followerMood;
    return kept?.uid === mon.uid ? kept.value : 0;
  }

  /** Le cambia el ánimo a ese Pokémon. */
  addMood(mon: PokemonData, by: number): void {
    this.setMood(mon, changedMood(this.mood(mon), by));
  }

  /** Un paso con él detrás: se le va pasando. */
  step(mon: PokemonData): void {
    const mood = this.mood(mon);
    if (mood !== 0) this.setMood(mon, calmerMood(mood));
  }

  /** Guarda su ánimo. */
  private setMood(mon: PokemonData, value: number): void {
    const player = this.session.requirePlayer();
    this.session.player = player.with({ followerMood: { uid: mon.uid, value } });
  }

  /** Lo que miran las reglas (FollowMon_GetSituation). */
  private async situation({ index, at, facing }: TalkingFollower, { kinds }: FollowerTalkData): Promise<FollowerTalkSituation> {
    const player = this.session.requirePlayer();
    const mon = player.data.party[index] as PokemonData;
    const map = this.session.effectiveMap();
    const [species, held, athletics] = await Promise.all([
      this.repository.getSpecies(mon.speciesId),
      mon.heldItemId ? this.repository.getItem(mon.heldItemId as never).catch(() => null) : null,
      this.repository.getAthletics?.().catch(() => null) ?? null,
    ]);
    // Con dos iguales se queda la primera.
    const stats = athletics ? dayStats(performanceOf(athletics.performance, mon.speciesId), mon, this.env.day(), athletics.natures) : [];
    const best = BEST_ORDER.reduce((top, stat) => ((stats[stat] ?? 0) > (stats[top] ?? 0) ? stat : top));
    const { x, y } = player.position;
    // La gente que toca al jugador, también en diagonal, sin contar al que lo sigue.
    const near = [...this.session.objects.entries()].filter(([id, o]) => id !== this.session.followerId && o.visible && Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1).length;
    const behavior = this.env.behaviorAt(at.x, at.y);
    return {
      mon, types: species.types, mood: this.mood(mon), held: mon.heldItemId ? (kinds?.[mon.heldItemId] ?? held?.pocket ?? null) : null, best,
      map: String(map.id), zone: map.data.regionMapSection ?? null, weather: this.session.weather, hour: this.env.hour(),
      behavior, wild: behavior !== null && wildEncounterMethod(behavior, 'land') !== null, facing, near,
      hidden: map.data.events.filter((e): e is MapHiddenItemEvent => e.kind === 'hidden_item' && isHiddenItemLeft(e, player)).length,
      hasFlag: (flag) => player.hasFlag(flag),
    };
  }

  /** Los pasos de una escena (FollowMonInteraction_Run). Devuelve lo que se contesta, o `null` si no pregunta. */
  private async play(who: TalkingFollower, data: FollowerTalkData, scene: FollowerScene): Promise<boolean | null> {
    const mon = this.session.requirePlayer().data.party[who.index] as PokemonData;
    const texts = await this.names(mon);
    let answer: boolean | null = null;
    for (const [i, { move, emote, text, sound, wait }] of scene.steps.entries()) {
      // Primero el gesto, luego el bocadillo y después lo que se dice.
      const noise = (): void => { if (typeof sound === 'string') this.env.playSound(sound); else if (sound) void this.env.playCry(mon.speciesId); };
      if (move !== undefined) await this.gesture(who, data.moves[move] ?? [], noise);
      if (emote) await this.presenter.moveObject(who.id, [{ kind: 'emote', emote }]);
      if (text) {
        // Solo pregunta el último texto.
        const asks = scene.ask !== undefined && i === scene.steps.length - 1;
        const said = await this.presenter.showMessage(textPages(text, texts), { ask: asks ? 'yesno' : 'none' });
        await this.presenter.closeMessage();
        if (asks) answer = said;
      }
      if (wait) await this.presenter.moveObject(who.id, [{ kind: 'delay', frames: wait }]);
    }
    return answer;
  }

  /** Un gesto: cada momento se suma al anterior, y al acabar vuelve a su sitio y a mirar adonde miraba. */
  private async gesture({ id, facing }: TalkingFollower, moments: readonly FollowerGesture[], noise: () => void): Promise<void> {
    let [x, y] = [0, 0];
    for (const moment of moments) {
      x += moment.x;
      y += moment.y;
      if (moment.sound) noise();
      await this.presenter.moveObject(id, [...(moment.face ? [{ kind: 'face' as const, direction: moment.face }] : []), { kind: 'shift', x, y, frames: moment.frames }]);
    }
    await this.presenter.moveObject(id, [{ kind: 'shift', x: 0, y: 0, frames: 0 }, { kind: 'face', direction: facing }]);
  }

  /** Lo que se pone en los textos (FollowMon_PlaceholdersSet): su mote, su especie, el jugador, el sitio y lo que lleva. */
  private async names(mon: PokemonData): Promise<Readonly<Record<string, string>>> {
    const [species, held, region] = await Promise.all([
      this.repository.getSpecies(mon.speciesId),
      mon.heldItemId ? this.repository.getItem(mon.heldItemId as never).catch(() => null) : null,
      this.repository.getRegionMap().catch(() => null),
    ]);
    const zone = this.session.effectiveMap().data.regionMapSection ?? '';
    return {
      STR_VAR_1: mon.nickname ?? species.name, STR_VAR_2: species.name, STR_VAR_3: this.session.requirePlayer().data.name,
      STR_VAR_5: region?.sections[zone]?.name ?? '', STR_VAR_6: held?.name ?? '',
    };
  }

  /** Lo que pasa al acabar: su ánimo, su amistad y lo que da (FollowMon_ApplyInteractionEffects). */
  private async finish(who: TalkingFollower, scene: FollowerScene, data: FollowerTalkData): Promise<void> {
    const mon = this.session.requirePlayer().data.party[who.index] as PokemonData;
    if (scene.mood) this.addMood(mon, scene.mood);
    if (scene.friendship) this.change(who.index, { friendship: Math.max(0, Math.min(MAX_FRIENDSHIP, mon.friendship + scene.friendship)) });
    // La pregunta va antes que los regalos: con ella no da nada.
    if (scene.ask) return;
    if (scene.accessory !== undefined) return this.env.giveAccessory(scene.accessory);
    if (scene.token === undefined) return;
    const has = mon.tokens?.includes(scene.token) === true;
    if (!has) {
      this.change(who.index, { tokens: [...(mon.tokens ?? []), scene.token].sort((a, b) => a - b) });
      if (data.tokenFlag) this.session.player = this.session.requirePlayer().setFlag(data.tokenFlag);
      if (data.fanfare) this.env.fanfare(data.fanfare);
    }
    const { STR_VAR_3: player = '', STR_VAR_1: name = '' } = await this.names(mon);
    await this.presenter.showMessage(textPages(TOKEN_TEXTS[has ? 1 : 0], { STR_VAR_1: player, STR_VAR_2: name }), { ask: 'none' });
    await this.presenter.closeMessage();
  }

  /** Cambia algo del Pokémon de ese hueco. */
  private change(index: number, patch: Partial<PokemonData>): void {
    const player = this.session.requirePlayer();
    this.session.player = player.with({ party: player.data.party.map((mon, i) => (i === index ? { ...mon, ...patch } : mon)) });
  }
}
