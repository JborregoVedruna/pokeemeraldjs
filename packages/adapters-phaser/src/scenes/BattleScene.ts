import Phaser from 'phaser';
import {
  type IAudioPort,
  expForLevel,
  type BattleAction,
  type BattleCatalog,
  type BattlerRef,
  type BattleState,
  type BattleViewContext,
  type DomainEvent,
  type IGameCommandBus,
  type Item,
  type PokemonData,
  type SideId,
} from '@pokejs/core';
import { BattleHud } from '../battle/BattleHud';
import type { VirtualPad } from '../input/VirtualPad';
import { BattleMenu, type MenuOption } from '../battle/BattleMenu';
import { battleMessage, statChangeText, statusAppliedText, TYPE_LABEL, WEATHER_TEXT } from '../battle/battleTexts';
import { DEPTH, REGISTRY_KEYS, SCENE_KEYS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { EventPlayable } from './EventPlayable';

const PLAYER: BattlerRef = { side: 'player', slot: 0 };
const OPPONENT: BattlerRef = { side: 'opponent', slot: 0 };
const TEXT_Y = SCREEN_HEIGHT - 44;
/** Posición de los pies de cada sprite (origen 0.5, 1). */
const SPOT: Readonly<Record<SideId, { x: number; y: number }>> = { opponent: { x: 176, y: 78 }, player: { x: 62, y: TEXT_Y + 2 } };
const BALL_TEXTURE = 'pokejs.battle.ball';

/**
 * Escena de combate. Solo reacciona a eventos del BattleEngine (animaciones y textos)
 * y, cuando el motor espera una decisión, muestra los menús y envía comandos al bus.
 */
export class BattleScene extends Phaser.Scene implements EventPlayable {
  private bus: IGameCommandBus | null = null;
  private catalog: BattleCatalog | null = null;
  private state: BattleState | null = null;
  private context: BattleViewContext | null = null;
  private readonly sprites: Partial<Record<SideId, Phaser.GameObjects.Sprite>> = {};
  /** Sprite del entrenador rival: visible al empezar y al final, fuera mientras combate su Pokémon. */
  private trainerSprite: Phaser.GameObjects.Image | null = null;
  /** Bolas del equipo rival que se ven al principio de un combate de entrenador. */
  private partyBalls: Phaser.GameObjects.GameObject[] = [];
  private readonly huds: Partial<Record<SideId, BattleHud>> = {};
  /** Pokémon en el campo según los eventos ya reproducidos (para nombres y PS). */
  private readonly onField: Partial<Record<SideId, PokemonData>> = {};
  private text: Phaser.GameObjects.Text | null = null;
  private menu: BattleMenu | null = null;
  private advance: (() => void) | null = null;
  private menuToken = 0;

  constructor() {
    super({ key: SCENE_KEYS.battle });
  }

  create(): void {
    this.bus = (this.registry.get(REGISTRY_KEYS.commandBus) as IGameCommandBus | undefined) ?? null;
    this.catalog = (this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined) ?? null;
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base);
    this.ensureBallTexture();

    // Fondo original: cielo, suelo y dos plataformas.
    const g = this.add.graphics();
    g.fillGradientStyle(0xbfe3f0, 0xbfe3f0, 0xeaf6e0, 0xeaf6e0, 1).fillRect(0, 0, SCREEN_WIDTH, TEXT_Y);
    g.fillStyle(0xcfe8b0, 1).fillRect(0, 70, SCREEN_WIDTH, TEXT_Y - 70);
    g.fillStyle(0xa8d088, 1).fillEllipse(SPOT.opponent.x, SPOT.opponent.y - 4, 104, 22);
    g.fillStyle(0xa8d088, 1).fillEllipse(SPOT.player.x + 4, SPOT.player.y - 6, 120, 24);

    this.huds.opponent = new BattleHud(this, 8, 10, false);
    this.huds.player = new BattleHud(this, SCREEN_WIDTH - 112, TEXT_Y - 44, true);
    this.add.rectangle(0, TEXT_Y, SCREEN_WIDTH, 44, 0x283048).setOrigin(0).setDepth(DEPTH.ui);
    this.add.rectangle(3, TEXT_Y + 3, SCREEN_WIDTH - 6, 38, 0x384868).setOrigin(0).setStrokeStyle(1, 0xd0a040).setDepth(DEPTH.ui);
    this.text = this.add
      .text(10, TEXT_Y + 7, '', { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff', wordWrap: { width: SCREEN_WIDTH - 20 }, lineSpacing: 3 })
      .setDepth(DEPTH.ui + 1);
    this.menu = new BattleMenu(this, DEPTH.ui + 10);

    const kb = this.input.keyboard;
    if (kb) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      // Las escenas de Phaser se reutilizan entre combates y conservan sus teclas:
      // se quitan los oyentes al cerrar para que cada pulsación cuente una sola vez.
      const keys: Phaser.Input.Keyboard.Key[] = [];
      const on = (codes: number[], fn: () => void) =>
        codes.forEach((c) => {
          const key = kb.addKey(c);
          key.on('down', fn);
          keys.push(key);
        });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => keys.forEach((k) => k.removeAllListeners('down')));
      on([K.UP], () => this.menu?.move(0, -1));
      on([K.DOWN], () => this.menu?.move(0, 1));
      on([K.LEFT], () => this.menu?.move(-1, 0));
      on([K.RIGHT], () => this.menu?.move(1, 0));
      on([K.Z, K.ENTER, K.SPACE], () => this.confirm());
      on([K.X, K.ESC, K.BACKSPACE], () => this.menu?.cancel());
    }
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    const stopPad = pad?.onPress((button) => {
      if (button === 'up') this.menu?.move(0, -1);
      else if (button === 'down') this.menu?.move(0, 1);
      else if (button === 'left') this.menu?.move(-1, 0);
      else if (button === 'right') this.menu?.move(1, 0);
      else if (button === 'a') this.confirm();
      else if (button === 'b') this.menu?.cancel();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stopPad?.());
    this.input.on('pointerdown', () => {
      if (!this.menu?.isOpen) this.confirm();
    });
  }

  // ------------------------------------------------------------ API renderer

  async showBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    this.state = state;
    this.context = context;
    this.huds.player?.hide();
    this.huds.opponent?.hide();
    this.clearTrainer();
    await this.loadSprites(state);
    const trainer = state.sides.opponent.trainer;
    if (state.kind === 'trainer' && trainer) {
      const key = this.trainerKey(trainer.sprite);
      const spot = SPOT.opponent;
      this.trainerSprite = this.add.image(spot.x - 140, spot.y, this.textures.exists(key) ? key : '__MISSING').setOrigin(0.5, 1);
      void this.tween({ targets: this.trainerSprite, x: spot.x, duration: 500, ease: 'Quad.easeOut' });
      this.showPartyBalls(state);
    }
  }

  private trainerKey(path: string): string {
    return `trainer:${path}`;
  }

  /** Una bola por Pokémon del rival (gris si está debilitado), como en el original. */
  private showPartyBalls(state: BattleState): void {
    const party = state.sides.opponent.party;
    party.forEach((p, i) => {
      const ball = this.add
        .circle(16 + i * 11, 30, 4, p.currentHp > 0 ? 0xe63946 : 0x8d99ae)
        .setStrokeStyle(1, 0x1d1d2b)
        .setDepth(DEPTH.ui - 1);
      this.partyBalls.push(ball);
    });
  }

  private clearTrainer(): void {
    this.trainerSprite?.destroy();
    this.trainerSprite = null;
    for (const b of this.partyBalls) b.destroy();
    this.partyBalls = [];
  }

  /** El entrenador vuelve a escena (al perder, para su frase de derrota). */
  private async trainerComesBack(): Promise<void> {
    const trainer = this.state?.sides.opponent.trainer;
    if (!trainer || this.trainerSprite) return;
    const spot = SPOT.opponent;
    const key = this.trainerKey(trainer.sprite);
    this.trainerSprite = this.add.image(spot.x + 120, spot.y, this.textures.exists(key) ? key : '__MISSING').setOrigin(0.5, 1);
    await this.tween({ targets: this.trainerSprite, x: spot.x, duration: 450, ease: 'Quad.easeOut' });
  }

  updateBattle(state: BattleState, context: BattleViewContext): void {
    this.state = state;
    this.context = context;
    for (const side of ['player', 'opponent'] as const) {
      const mon = this.activeOf(state, side);
      if (mon) this.onField[side] = mon;
    }
    if (state.phase === 'awaiting_actions') void this.chooseAction();
    else if (state.phase === 'awaiting_replacement') void this.chooseReplacement();
  }

  private audio(): IAudioPort | null {
    return (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
  }

  async playEvent(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'battle.pokemon_sent_out':
        void this.audio()?.playCry(event.pokemon.speciesId);
        return this.sendOut(event.at.side, event.pokemon);
      case 'battle.pokemon_withdrawn':
        await this.say(`¡${this.nameOf('player')}, vuelve!`);
        await this.recall(event.at.side);
        return;
      case 'battle.move_used': {
        const move = this.catalog?.moves.get(event.moveId);
        await this.say(`¡${this.who(event.user.side)} usó ${move?.name ?? event.moveId}!`);
        return this.lunge(event.user.side);
      }
      case 'battle.move_missed':
        return this.say(`¡El ataque de ${this.who(event.user.side)} falló!`);
      case 'battle.damage_dealt':
        if (event.effectiveness > 0) {
          this.audio()?.playSfx(event.effectiveness > 1 ? 'hit_super_effective' : event.effectiveness < 1 ? 'hit_not_very_effective' : 'hit_normal');
        }
        await this.blink(event.target.side);
        this.updateHp(event.target.side, event.hpAfter);
        return this.huds[event.target.side]?.animateHp(event.hpAfter, event.maxHp);
      case 'battle.healed':
        this.updateHp(event.target.side, event.hpAfter);
        await this.huds[event.target.side]?.animateHp(event.hpAfter, event.maxHp);
        return this.say(`¡${this.who(event.target.side)} recuperó PS!`);
      case 'battle.stat_changed':
        return this.say(statChangeText(this.who(event.target.side), event.stat, event.delta));
      case 'battle.status_applied':
        this.huds[event.target.side]?.setStatus(event.status);
        return this.say(statusAppliedText(this.who(event.target.side), event.status));
      case 'battle.status_cured':
        this.huds[event.target.side]?.setStatus('none');
        return;
      case 'battle.weather_changed':
        return this.say(WEATHER_TEXT[event.weather]);
      case 'battle.pokemon_fainted': {
        const fainted = this.onField[event.at.side];
        if (fainted) await this.audio()?.playCry(fainted.speciesId);
        this.audio()?.playSfx('faint');
        return this.faint(event.at.side);
      }
      case 'battle.escape_attempted':
        if (event.success) this.audio()?.playSfx('flee');
        return;
      case 'battle.exp_gained':
        return this.gainExp(event.pokemonUid, event.amount, event.expBefore, event.expAfter);
      case 'battle.level_up': {
        const mon = this.playerMon(event.pokemonUid);
        if (this.onField.player?.uid === event.pokemonUid) this.huds.player?.setLevel(event.newLevel);
        this.audio()?.playSfx('level_up');
        return this.say(`¡${mon ? this.nameOfMon(mon) : 'Tu Pokémon'} subió al nivel ${event.newLevel}!`);
      }
      case 'battle.move_learn_prompt': {
        const mon = this.playerMon(event.pokemonUid);
        const move = this.catalog?.moves.get(event.moveId);
        return this.say(`${mon ? this.nameOfMon(mon) : 'Tu Pokémon'} quiere aprender ${move?.name ?? event.moveId}, pero ya conoce cuatro movimientos.`);
      }
      case 'battle.capture_attempted':
        return this.throwBall(event.shakes, event.success);
      case 'item.used': {
        const item = this.catalog?.items.get(event.itemId);
        if (item?.effect.kind === 'poke_ball') return;
        return this.say(`¡Has usado ${item?.name ?? event.itemId}!`);
      }
      case 'battle.message':
        return this.say(battleMessage(event.key, event.params));
      case 'battle.ended': {
        const trainer = this.state?.sides.opponent.trainer;
        if (event.outcome.kind === 'win' && this.state?.kind === 'trainer' && trainer) {
          await this.trainerComesBack();
          return this.say(battleMessage('trainer_defeated', { trainer: trainer.name, trainerClass: trainer.trainerClass }));
        }
        return this.wait(300);
      }
      default:
        return;
    }
  }

  // ------------------------------------------------------------------ menús

  private async chooseAction(): Promise<void> {
    const token = ++this.menuToken;
    const state = this.state;
    const menu = this.menu;
    if (!state || !menu) return;
    const mine = this.activeOf(state, 'player');
    const prompt = `¿Qué debería hacer ${mine ? this.nameOfMon(mine) : 'tu Pokémon'}?`;
    this.text?.setWordWrapWidth(104);
    this.setText(prompt);
    for (;;) {
      const choice = await menu.open(
        [{ label: 'LUCHAR' }, { label: 'MOCHILA' }, { label: 'POKéMON' }, { label: 'HUIR', disabled: state.kind !== 'wild' || !state.canEscape }],
        { x: 120, y: TEXT_Y, width: 120, height: 44, columns: 2, rowHeight: 18, fontSize: 9 },
        false,
      );
      if (token !== this.menuToken) return;
      this.text?.setWordWrapWidth(SCREEN_WIDTH - 20);
      let action: BattleAction | null = null;
      if (choice === 0) action = await this.chooseMove();
      else if (choice === 1) action = await this.chooseItem();
      else if (choice === 2) action = await this.chooseSwitch();
      else if (choice === 3) action = { kind: 'run', actor: PLAYER };
      if (token !== this.menuToken) return;
      if (action) {
        await this.submit({ type: 'battle.submit_actions', actions: [action] });
        return;
      }
      this.text?.setWordWrapWidth(104);
      this.setText(prompt);
    }
  }

  private async chooseMove(): Promise<BattleAction | null> {
    const mon = this.state ? this.activeOf(this.state, 'player') : null;
    if (!mon || !this.menu) return null;
    if (mon.moves.every((m) => m.pp === 0)) {
      await this.say(`¡A ${this.nameOfMon(mon)} no le quedan movimientos!`);
      return { kind: 'fight', actor: PLAYER, moveSlot: -1, target: OPPONENT };
    }
    const options: MenuOption[] = mon.moves.map((slot) => {
      const move = this.catalog?.moves.get(slot.moveId);
      const max = move ? move.pp : slot.pp;
      return {
        label: (move?.name ?? slot.moveId).slice(0, 12),
        disabled: slot.pp === 0,
        detail: `PP ${slot.pp}/${max}\n${move ? TYPE_LABEL[move.type] : ''}`,
      };
    });
    this.setText('');
    const index = await this.menu.open(options, {
      x: 0, y: TEXT_Y, width: SCREEN_WIDTH, height: 44, columns: 2, rowHeight: 18,
      detail: { x: 172, y: TEXT_Y + 7, width: 64 },
    });
    return index === null ? null : { kind: 'fight', actor: PLAYER, moveSlot: index, target: OPPONENT };
  }

  private async chooseItem(): Promise<BattleAction | null> {
    const menu = this.menu;
    const inventory = this.context?.inventory;
    if (!menu || !inventory || !this.catalog) return null;
    const usable = [...inventory.poke_balls, ...inventory.items]
      .map((stack) => ({ stack, item: this.catalog?.items.get(stack.itemId) }))
      .filter((x): x is { stack: typeof x.stack; item: Item } => !!x.item && (x.item.usage === 'battle' || x.item.usage === 'both'));
    if (usable.length === 0) {
      await this.say('No tienes objetos que usar en combate.');
      return null;
    }
    const index = await menu.open(
      [...usable.map(({ item, stack }) => ({ label: `${item.name.slice(0, 13)} x${stack.quantity}`, detail: item.description })), { label: 'Salir' }],
      { x: 8, y: 8, width: SCREEN_WIDTH - 16, height: TEXT_Y - 4, columns: 1, rowHeight: 14, detail: { x: 136, y: 14, width: 92 } },
    );
    const chosen = index === null ? undefined : usable[index];
    if (!chosen) return null;
    if (chosen.item.effect.kind === 'poke_ball') {
      if (this.state?.kind !== 'wild') {
        await this.say('¡No puedes capturar el Pokémon de otro entrenador!');
        return null;
      }
      return { kind: 'item', actor: PLAYER, itemId: chosen.item.id, targetPartyIndex: null };
    }
    const target = await this.choosePartyMember(`¿En quién usar ${chosen.item.name}?`, () => true);
    return target === null ? null : { kind: 'item', actor: PLAYER, itemId: chosen.item.id, targetPartyIndex: target };
  }

  private async chooseSwitch(): Promise<BattleAction | null> {
    const activeUid = this.state?.sides.player.active[0]?.pokemonUid;
    const index = await this.choosePartyMember('¿A quién quieres sacar?', (p) => p.currentHp > 0 && p.uid !== activeUid);
    return index === null ? null : { kind: 'switch', actor: PLAYER, partyIndex: index };
  }

  private async chooseReplacement(): Promise<void> {
    const token = ++this.menuToken;
    const index = await this.choosePartyMember('¡Elige otro Pokémon!', (p) => p.currentHp > 0, false);
    if (token !== this.menuToken || index === null) return;
    await this.submit({ type: 'battle.replace', partyIndex: index });
  }

  private async choosePartyMember(prompt: string, allowed: (p: PokemonData) => boolean, cancellable = true): Promise<number | null> {
    const party = this.state?.sides.player.party ?? [];
    if (!this.menu) return null;
    this.setText(prompt);
    const options: MenuOption[] = party.map((p) => ({
      label: `${this.nameOfMon(p).slice(0, 10).padEnd(10)} Nv${String(p.level).padEnd(3)} ${p.currentHp}/${p.stats.hp}`,
      disabled: !allowed(p),
    }));
    if (cancellable) options.push({ label: 'Salir' });
    const index = await this.menu.open(options, { x: 8, y: 8, width: SCREEN_WIDTH - 16, height: TEXT_Y - 4, columns: 1, rowHeight: 14 }, cancellable);
    return index === null || index >= party.length ? null : index;
  }

  private async submit(command: Parameters<IGameCommandBus['dispatch']>[0]): Promise<void> {
    const bus = this.bus;
    if (!bus) return;
    const result = await bus.dispatch(command);
    if (!result.ok) {
      await this.say(result.error.message);
      if (this.state) this.updateBattle(this.state, this.context ?? { inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] } });
    }
  }

  private confirm(): void {
    if (this.menu?.isOpen) this.menu.confirm();
    else this.advance?.();
  }

  // ------------------------------------------------------------- animaciones

  private async loadSprites(state: BattleState): Promise<void> {
    const wanted = new Map<string, string>();
    for (const p of state.sides.opponent.party) {
      const s = this.catalog?.species.get(p.speciesId);
      if (s) wanted.set(this.spriteKey(p, 'opponent'), p.shiny ? s.sprites.frontShiny : s.sprites.front);
    }
    for (const p of state.sides.player.party) {
      const s = this.catalog?.species.get(p.speciesId);
      if (s) wanted.set(this.spriteKey(p, 'player'), p.shiny ? s.sprites.backShiny : s.sprites.back);
    }
    let pending = 0;
    for (const [key, path] of wanted) {
      if (this.textures.exists(key)) continue;
      this.load.spritesheet(key, path, { frameWidth: 64, frameHeight: 64 });
      pending++;
    }
    const trainer = state.kind === 'trainer' ? state.sides.opponent.trainer : null;
    if (trainer?.sprite && !this.textures.exists(this.trainerKey(trainer.sprite))) {
      this.load.image(this.trainerKey(trainer.sprite), trainer.sprite);
      pending++;
    }
    if (pending === 0) return;
    await new Promise<void>((resolve) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
  }

  private spriteKey(p: PokemonData, side: SideId): string {
    return `pkmn:${p.speciesId}:${side === 'opponent' ? 'front' : 'back'}${p.shiny ? ':shiny' : ''}`;
  }

  private async sendOut(side: SideId, mon: PokemonData): Promise<void> {
    this.onField[side] = mon;
    this.sprites[side]?.destroy();
    const spot = SPOT[side];
    const key = this.spriteKey(mon, side);
    const sprite = this.add.sprite(spot.x, spot.y, this.textures.exists(key) ? key : '__MISSING', 0).setOrigin(0.5, 1);
    this.sprites[side] = sprite;
    if (side === 'player') {
      await this.say(`¡Adelante, ${this.nameOfMon(mon)}!`);
      sprite.setScale(0).setAlpha(0);
      await this.tween({ targets: sprite, scale: 1, alpha: 1, duration: 300, ease: 'Back.easeOut' });
    } else {
      // Primer Pokémon de un entrenador: "¡X sacó a Y!" y el entrenador sale de escena.
      const trainer = this.state?.kind === 'trainer' ? this.state.sides.opponent.trainer : null;
      if (trainer && this.trainerSprite) {
        sprite.setVisible(false);
        await this.say(`¡${trainer.name} sacó a ${this.nameOfMon(mon)}!`);
        for (const b of this.partyBalls) b.destroy();
        this.partyBalls = [];
        await this.tween({ targets: this.trainerSprite, x: spot.x + 140, duration: 350, ease: 'Quad.easeIn' });
        this.trainerSprite.destroy();
        this.trainerSprite = null;
        sprite.setVisible(true);
      }
      sprite.setX(spot.x + 120);
      await this.tween({ targets: sprite, x: spot.x, duration: 450, ease: 'Quad.easeOut' });
      // Pequeña animación de entrada usando los frames de la hoja frontal, si los hay.
      if (sprite.texture.frameTotal > 2) {
        sprite.setFrame(1);
        await this.wait(180);
        sprite.setFrame(0);
      }
    }
    this.huds[side]?.set({
      name: this.nameOfMon(mon),
      level: mon.level,
      hp: mon.currentHp,
      maxHp: mon.stats.hp,
      status: mon.status.kind,
      ...(side === 'player' ? { expRatio: this.expRatio(mon) } : {}),
    });
  }

  private async recall(side: SideId): Promise<void> {
    const sprite = this.sprites[side];
    if (!sprite) return;
    await this.tween({ targets: sprite, scale: 0, alpha: 0, duration: 250 });
    sprite.destroy();
    delete this.sprites[side];
    this.huds[side]?.hide();
  }

  private async lunge(side: SideId): Promise<void> {
    const sprite = this.sprites[side];
    if (!sprite) return;
    const dx = side === 'player' ? 10 : -10;
    await this.tween({ targets: sprite, x: sprite.x + dx, duration: 90, yoyo: true });
  }

  private async blink(side: SideId): Promise<void> {
    const sprite = this.sprites[side];
    if (!sprite) return;
    for (let i = 0; i < 3; i++) {
      sprite.setVisible(false);
      await this.wait(60);
      sprite.setVisible(true);
      await this.wait(60);
    }
  }

  private async faint(side: SideId): Promise<void> {
    const sprite = this.sprites[side];
    if (sprite) {
      await this.tween({ targets: sprite, y: sprite.y + 48, alpha: 0, duration: 400, ease: 'Quad.easeIn' });
      sprite.destroy();
      delete this.sprites[side];
    }
    this.huds[side]?.hide();
  }

  private async gainExp(uid: string, amount: number, before: number, after: number): Promise<void> {
    const mon = this.playerMon(uid);
    await this.say(`¡${mon ? this.nameOfMon(mon) : 'Tu Pokémon'} ganó ${amount} puntos de experiencia!`);
    if (!mon || this.onField.player?.uid !== uid) return;
    const species = this.catalog?.species.get(mon.speciesId);
    if (!species) return;
    const base = expForLevel(species.growthRate, mon.level);
    const next = expForLevel(species.growthRate, mon.level + 1);
    const ratio = (exp: number) => (next > base ? (exp - base) / (next - base) : 1);
    await this.huds.player?.animateExp(Math.max(0, ratio(before)), ratio(after));
  }

  private async throwBall(shakes: number, success: boolean): Promise<void> {
    const target = this.sprites.opponent;
    const spot = SPOT.opponent;
    const ball = this.add.image(20, TEXT_Y - 10, BALL_TEXTURE).setDepth(DEPTH.ui - 1);
    this.audio()?.playSfx('ball_throw');
    await this.say('¡Has lanzado una Ball!');
    await this.tween({ targets: ball, x: spot.x, y: spot.y - 40, duration: 450, ease: 'Quad.easeOut' });
    if (target) await this.tween({ targets: target, scale: 0, alpha: 0, duration: 250 });
    await this.tween({ targets: ball, y: spot.y - 8, duration: 250, ease: 'Bounce.easeOut' });
    for (let i = 0; i < Math.min(3, shakes); i++) {
      await this.wait(250);
      this.audio()?.playSfx('ball_shake');
      await this.tween({ targets: ball, angle: i % 2 ? 20 : -20, duration: 120, yoyo: true });
    }
    await this.wait(300);
    if (success) {
      ball.setTint(0xb0b0b0);
      return;
    }
    ball.destroy();
    if (target) await this.tween({ targets: target, scale: 1, alpha: 1, duration: 200 });
  }

  // --------------------------------------------------------------- texto

  /** Escribe el texto letra a letra; Z/Intro o un toque lo completan y avanzan. */
  private say(raw: string): Promise<void> {
    // Mayúscula al inicio de frase ("¡el Poochyena…" -> "¡El Poochyena…").
    const message = raw.replace(/^(¡|¿)?(\p{Ll})/u, (_m, open: string | undefined, first: string) => `${open ?? ''}${first.toUpperCase()}`);
    const text = this.text;
    if (!text) return Promise.resolve();
    return new Promise((resolve) => {
      let shown = 0;
      let done = false;
      const timer = this.time.addEvent({
        delay: 18,
        repeat: message.length - 1,
        callback: () => {
          shown++;
          text.setText(message.slice(0, shown));
          if (shown >= message.length) finishTyping();
        },
      });
      const finish = () => {
        if (done) return;
        done = true;
        this.advance = null;
        hold.remove(false);
        resolve();
      };
      let hold = this.time.delayedCall(10_000, finish);
      const finishTyping = () => {
        timer.remove(false);
        text.setText(message);
        hold.remove(false);
        hold = this.time.delayedCall(900, finish);
        this.advance = finish;
      };
      this.advance = finishTyping;
      if (message.length === 0) finishTyping();
    });
  }

  private setText(message: string): void {
    this.text?.setText(message);
  }

  // ------------------------------------------------------------ utilidades

  private activeOf(state: BattleState, side: SideId): PokemonData | null {
    const uid = state.sides[side].active[0]?.pokemonUid;
    return state.sides[side].party.find((p) => p.uid === uid) ?? null;
  }

  private playerMon(uid: string): PokemonData | undefined {
    return this.state?.sides.player.party.find((p) => p.uid === uid) ?? (this.onField.player?.uid === uid ? this.onField.player : undefined);
  }

  private updateHp(side: SideId, hp: number): void {
    const mon = this.onField[side];
    if (mon) this.onField[side] = { ...mon, currentHp: hp };
  }

  private nameOfMon(mon: PokemonData): string {
    return mon.nickname ?? this.catalog?.species.get(mon.speciesId)?.name ?? mon.speciesId;
  }

  private nameOf(side: SideId): string {
    const mon = this.onField[side];
    return mon ? this.nameOfMon(mon) : '';
  }

  /** "Torchic" / "el Poochyena salvaje" / "el Poochyena enemigo". */
  private who(side: SideId): string {
    const name = this.nameOf(side);
    if (side === 'player') return name;
    return this.state?.kind === 'wild' ? `el ${name} salvaje` : `el ${name} enemigo`;
  }

  private expRatio(mon: PokemonData): number {
    const species = this.catalog?.species.get(mon.speciesId);
    if (!species) return 0;
    const base = expForLevel(species.growthRate, mon.level);
    const next = expForLevel(species.growthRate, mon.level + 1);
    return next > base ? Math.max(0, Math.min(1, (mon.experience - base) / (next - base))) : 1;
  }

  /** Bola genérica original (no reproduce ningún diseño de marca). */
  private ensureBallTexture(): void {
    if (this.textures.exists(BALL_TEXTURE)) return;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x1d1d2b, 1).fillCircle(6, 6, 6);
    g.fillStyle(0x2a9d8f, 1).fillCircle(6, 6, 5);
    g.fillStyle(0xf4d35e, 1).fillCircle(6, 6, 2);
    g.fillStyle(0xffffff, 0.8).fillCircle(4, 4, 1);
    g.generateTexture(BALL_TEXTURE, 12, 12);
    g.destroy();
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...config, onComplete: () => resolve() }));
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, () => resolve()));
  }
}
