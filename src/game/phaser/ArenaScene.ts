// Cena Phaser: lê dispositivos, entrega ao GameController e desenha o estado. Nenhuma regra de jogo aqui.
import Phaser from 'phaser';
import troncoPng from '../../../assets/etapa1/p07-tronco.png?url';
import troncoJson from '../../../assets/etapa1/p07-tronco.json?url';
import pernasPng from '../../../assets/etapa1/p07-pernas.png?url';
import pernasJson from '../../../assets/etapa1/p07-pernas.json?url';
import e001Png from '../../../assets/etapa1/e001.png?url';
import e001Json from '../../../assets/etapa1/e001.json?url';
import objetosPng from '../../../assets/etapa1/objetos.png?url';
import objetosJson from '../../../assets/etapa1/objetos.json?url';
import tilesPng from '../../../assets/etapa1/tiles.png?url';
import tilesJson from '../../../assets/etapa1/tiles.json?url';
import manifestoJson from '../../../assets/etapa1/manifesto.json?url';
import { WORLD_TO_SCREEN_OFFSET, type EnemyStateName, type GameEvent, type GameSnapshot, type QaAction } from '../../shared/contract';
import type { GameController } from '../controller';
import { WEAPON_SHORT_NAMES } from '../hud';
import { KEY_ACTIONS, KeyEdgeFilter } from '../keyEdges';

interface ManifestAnimation {
  key: string;
  atlas: string;
  frameRate: number;
  repeat: number;
  frames: string[];
}

export interface ArenaSceneOptions {
  fallbackOverlay: boolean;
  escapeTogglesPause: boolean;
}

const COLORS = {
  background: 0x0b101b,
  outline: 0x141c2b,
  danger: 0xf59b52,
  dangerLight: 0xffd28a,
  ally: 0x69e1e8,
  white: 0xf5fbef,
};

/** Origem dos sprites pelos pivôs do atlas (design/arte/guia-v0.md). */
const P07_ORIGIN = { x: 0.5, y: 0.90625 };
const E001_ORIGIN = { x: 0.5, y: 0.71875 };

const ENEMY_ANIM: Partial<Record<EnemyStateName, string>> = {
  IDLE: 'idle',
  CHASE: 'move',
  REPOSITION: 'move',
  TELEGRAPH: 'preparacao',
  ATTACK: 'ataque',
  RECOVERY: 'recuperacao',
};

const SHOT_POSE_MS = (4 / 24) * 1000;
const WHEEL_MIN_INTERVAL_MS = 100;
const DEATH_FX_MS = 600;

const pad2 = (n: number) => String(n).padStart(2, '0');

interface MoveKeys {
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
}

export class ArenaScene extends Phaser.Scene {
  private keys!: MoveKeys;
  private readonly keyEdges = new KeyEdgeFilter();
  private legs!: Phaser.GameObjects.Sprite;
  private torso!: Phaser.GameObjects.Sprite;
  private enemySprites: Phaser.GameObjects.Sprite[] = [];
  private projectileSprites: Phaser.GameObjects.Image[] = [];
  private capsuleSprites: Phaser.GameObjects.Image[] = [];
  private deathFx: Array<{ sprite: Phaser.GameObjects.Sprite; until: number }> = [];
  private fx!: Phaser.GameObjects.Graphics;
  private overlay: Phaser.GameObjects.Text | null = null;
  private banner: Phaser.GameObjects.Text | null = null;
  private pendingActions: QaAction[] = [];
  private lastWheelAt = -Infinity;
  private shotPoseUntil = 0;
  private enemyFlashUntil = new Map<number, number>();
  /** Após retomar/fechar menu, ignora botões que já estavam pressionados até serem soltos. */
  private suppressed = new Set<string>();
  private captureEnabled = true;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly ctrl: GameController,
    private readonly opts: ArenaSceneOptions,
  ) {
    super('arena');
  }

  preload(): void {
    this.load.atlas('p07-tronco', troncoPng, troncoJson);
    this.load.atlas('p07-pernas', pernasPng, pernasJson);
    this.load.atlas('e001', e001Png, e001Json);
    this.load.atlas('objetos', objetosPng, objetosJson);
    this.load.atlas('tiles', tilesPng, tilesJson);
    this.load.json('manifesto', manifestoJson);
  }

  create(): void {
    const manifest = this.cache.json.get('manifesto') as { animations: ManifestAnimation[] };
    for (const anim of manifest.animations) {
      if (this.anims.exists(anim.key)) continue;
      this.anims.create({
        key: anim.key,
        frames: anim.frames.map((frame) => ({ key: anim.atlas, frame })),
        frameRate: anim.frameRate,
        repeat: anim.repeat,
      });
    }

    const cam = this.cameras.main;
    cam.setBackgroundColor(COLORS.background);
    cam.setScroll(-WORLD_TO_SCREEN_OFFSET.x, -WORLD_TO_SCREEN_OFFSET.y);

    this.drawArena();

    this.legs = this.add.sprite(0, 0, 'p07-pernas', 'p07-pernas/parado/d00/f00').setOrigin(P07_ORIGIN.x, P07_ORIGIN.y);
    this.torso = this.add.sprite(0, 0, 'p07-tronco', 'p07-tronco/idle/d00/f00').setOrigin(P07_ORIGIN.x, P07_ORIGIN.y);
    const sim = this.ctrl.sim;
    for (let i = 0; i < sim.enemies.length; i++) {
      this.enemySprites.push(this.add.sprite(0, 0, 'e001', 'e001/idle/d00/f00').setOrigin(E001_ORIGIN.x, E001_ORIGIN.y).setVisible(false));
    }
    for (let i = 0; i < 96; i++) {
      this.projectileSprites.push(this.add.image(0, 0, 'objetos', 'objetos/projetil-aliado').setVisible(false));
    }
    for (let i = 0; i < 32; i++) {
      this.capsuleSprites.push(this.add.image(0, 0, 'objetos', 'objetos/capsula-municao').setVisible(false));
    }
    for (let i = 0; i < 8; i++) {
      this.deathFx.push({ sprite: this.add.sprite(0, 0, 'e001', 'e001/morte/d00/f00').setOrigin(E001_ORIGIN.x, E001_ORIGIN.y).setVisible(false), until: 0 });
    }
    this.fx = this.add.graphics().setDepth(10_000);

    if (this.opts.fallbackOverlay) {
      const style = { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '8px', color: '#f5fbef', backgroundColor: '#0b101bd9' };
      this.overlay = this.add.text(8, 6, '', style).setScrollFactor(0).setDepth(20_000).setPadding(2, 1, 2, 1);
      this.banner = this.add
        .text(320, 180, '', { ...style, fontSize: '12px', align: 'center' })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(20_001)
        .setPadding(6, 4, 6, 4)
        .setVisible(false);
    }

    this.setupInput();
    this.unsubscribe = sim.onEvent((e) => this.onGameEvent(e));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());
  }

  private drawArena(): void {
    const arena = this.ctrl.sim.arena;
    const ts = arena.tileSize;
    for (let ty = 0; ty < arena.heightTiles; ty++) {
      for (let tx = 0; tx < arena.widthTiles; tx++) {
        this.add.image(tx * ts, ty * ts, 'tiles', 'tiles/chao').setOrigin(0, 0).setDepth(-20);
      }
    }
    for (const v of arena.visuals) {
      const frame =
        v.kind === 'wall' ? 'tiles/parede-estrutural' : v.kind === 'void' ? 'tiles/fosso' : v.id === 'table' ? 'tiles/mesa-phaseable' : 'tiles/caixa-phaseable';
      for (let y = v.rect.y; y < v.rect.y + v.rect.h; y += ts) {
        for (let x = v.rect.x; x < v.rect.x + v.rect.w; x += ts) {
          this.add.image(x, y, 'tiles', frame).setOrigin(0, 0).setDepth(v.kind === 'phaseable' ? y : -10);
        }
      }
    }
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (!kb) throw new Error('Teclado indisponível no Phaser');
    this.keys = kb.addKeys('W,A,S,D') as MoveKeys;
    // Só para impedir rolagem/atalhos da página enquanto o jogo tem a entrada.
    kb.addCapture('R,Q,SPACE,ONE,TWO,THREE');
    // Bordas por evento: um toque curto (descer e subir no mesmo quadro) não se perde.
    kb.on('keydown', (ev: KeyboardEvent) => this.onKeyDown(ev));
    this.input.mouse?.disableContextMenu();
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (!this.ctrl.inputEnabled || this.ctrl.sim.paused || dy === 0) return;
      // No máximo uma troca a cada 100 ms (etapa1-hud.md §5).
      if (this.time.now - this.lastWheelAt < WHEEL_MIN_INTERVAL_MS) return;
      this.lastWheelAt = this.time.now;
      this.pendingActions.push(dy > 0 ? 'weapon-next' : 'weapon-prev');
    });
  }

  private beginSuppression(): void {
    const k = this.keys;
    const held: Array<[string, boolean]> = [
      ['fire', this.input.activePointer.leftButtonDown()],
      ['W', k.W.isDown],
      ['A', k.A.isDown],
      ['S', k.S.isDown],
      ['D', k.D.isDown],
    ];
    for (const [name, down] of held) if (down) this.suppressed.add(name);
  }

  private isHeld(name: string, down: boolean): boolean {
    if (!down) {
      this.suppressed.delete(name);
      return false;
    }
    return !this.suppressed.has(name);
  }

  private onKeyDown(ev: KeyboardEvent): void {
    // Repetição automática não conta (segurar uma tecla desde a pausa não age ao retomar), e o mesmo
    // KeyboardEvent reentregue pelo Phaser no quadro conta uma única vez (ver keyEdges.ts).
    if (!this.keyEdges.accept(ev)) return;
    const ctrl = this.ctrl;
    const sim = ctrl.sim;
    if (ev.code === 'Escape') {
      if (this.opts.escapeTogglesPause && ctrl.inputEnabled && sim.player.alive) sim.setPaused(!sim.paused);
      return;
    }
    if (ev.code === 'Enter') {
      if (this.opts.fallbackOverlay && ctrl.inputEnabled && !sim.player.alive) ctrl.restart();
      return;
    }
    const action = KEY_ACTIONS[ev.code];
    if (action && ctrl.inputEnabled && !sim.paused) this.pendingActions.push(action);
  }

  override update(_time: number, delta: number): void {
    const ctrl = this.ctrl;
    const sim = ctrl.sim;
    const kb = this.input.keyboard;
    if (kb && this.captureEnabled !== ctrl.inputEnabled) {
      // Com menus DOM abertos, Espaço/Enter/setas precisam chegar aos botões.
      this.captureEnabled = ctrl.inputEnabled;
      if (ctrl.inputEnabled) {
        kb.enableGlobalCapture();
        this.beginSuppression();
      } else {
        kb.disableGlobalCapture();
      }
    }

    const k = this.keys;
    const pointer = this.input.activePointer;
    const world = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    const actions = this.pendingActions;
    this.pendingActions = [];
    if (sim.paused) actions.length = 0;
    const moveX = (this.isHeld('D', k.D.isDown) ? 1 : 0) - (this.isHeld('A', k.A.isDown) ? 1 : 0);
    const moveY = (this.isHeld('S', k.S.isDown) ? 1 : 0) - (this.isHeld('W', k.W.isDown) ? 1 : 0);
    ctrl.frame(delta, {
      moveX,
      moveY,
      aimWorld: { x: world.x, y: world.y },
      pointerScreen: { x: pointer.x, y: pointer.y },
      fire: !sim.paused && this.isHeld('fire', pointer.leftButtonDown()),
      actions,
    });
    this.render(sim.snapshot());
  }

  private onGameEvent(e: GameEvent): void {
    const now = this.time.now;
    switch (e.type) {
      case 'shotFired':
        this.shotPoseUntil = now + SHOT_POSE_MS;
        break;
      case 'enemyDamaged':
        this.enemyFlashUntil.set(e.enemyId, now + 70);
        break;
      case 'enemyDied': {
        const slot = this.deathFx.find((d) => d.until <= now) ?? this.deathFx[0];
        if (slot) {
          slot.until = now + DEATH_FX_MS;
          slot.sprite.setPosition(e.x, e.y).setDepth(e.y).setVisible(true).play(`e001/morte/d${pad2(e.facing)}`);
        }
        this.enemyFlashUntil.delete(e.enemyId);
        break;
      }
      case 'damageTaken':
        if (!this.ctrl.settings.reduceShake) this.cameras.main.shake(90, 0.004);
        break;
      case 'paused':
        break;
      case 'resumed':
        this.beginSuppression();
        break;
      case 'restarted':
        this.shotPoseUntil = 0;
        this.enemyFlashUntil.clear();
        for (const d of this.deathFx) {
          d.until = 0;
          d.sprite.setVisible(false);
        }
        break;
      default:
        break;
    }
  }

  private playKeepingFrame(sprite: Phaser.GameObjects.Sprite, key: string): void {
    if (sprite.anims.currentAnim?.key === key) return;
    const prev = sprite.anims.currentFrame?.index ?? 1;
    const anim = this.anims.get(key);
    const startFrame = anim && anim.repeat === -1 ? (prev - 1) % anim.frames.length : 0;
    sprite.play({ key, startFrame });
  }

  private render(s: GameSnapshot): void {
    const now = this.time.now;
    const settings = this.ctrl.settings;
    const p = s.player;
    const blink = (periodMs: number) => Math.floor(now / periodMs) % 2 === 0;

    // P07: pernas (8 rumos, deslocamento) sob o tronco (16 setores, mira).
    this.legs.setPosition(p.x, p.y).setDepth(p.y);
    this.torso.setPosition(p.x, p.y).setDepth(p.y + 0.01);
    this.playKeepingFrame(this.legs, `p07-pernas/${p.moving && !p.dashing ? 'locomocao' : 'parado'}/d${pad2(p.legsDirection)}`);
    const shooting = now < this.shotPoseUntil && !settings.reduceFlashes;
    const torsoKey = `p07-tronco/${shooting ? 'disparo' : 'idle'}/d${pad2(p.aimSector)}`;
    if (shooting && this.torso.anims.currentAnim?.key !== torsoKey) this.torso.play(torsoKey);
    else this.playKeepingFrame(this.torso, torsoKey);
    let alpha = 1;
    if (!p.alive) alpha = 0.35;
    else if (p.dashInvulnerable) alpha = 0.55;
    else if (p.postDamageProtected) alpha = settings.reduceFlashes ? 0.7 : blink(80) ? 0.45 : 1;
    this.legs.setAlpha(alpha);
    this.torso.setAlpha(alpha);

    const fx = this.fx;
    fx.clear();

    // Inimigos.
    const byId = new Map(s.enemies.map((e) => [e.id, e]));
    let i = 0;
    for (const e of s.enemies) {
      const sprite = this.enemySprites[i++];
      if (!sprite) break;
      if (e.state === 'SPAWN_WARNING') {
        sprite.setVisible(false);
        const r = 6 + 6 * e.stateProgress;
        fx.lineStyle(3, COLORS.outline, 1).strokeCircle(e.x, e.y, r);
        fx.lineStyle(1, COLORS.danger, settings.reduceFlashes || blink(150) ? 1 : 0.4).strokeCircle(e.x, e.y, r);
        continue;
      }
      const anim = ENEMY_ANIM[e.state] ?? 'idle';
      sprite.setVisible(true).setPosition(e.x, e.y).setDepth(e.y);
      this.playKeepingFrame(sprite, `e001/${anim}/d${pad2(e.facing)}`);
      const flashing = (this.enemyFlashUntil.get(e.id) ?? 0) > now && !settings.reduceFlashes;
      if (flashing) sprite.setTintFill(COLORS.white);
      else sprite.clearTint();
      if (e.attackArea) {
        const a = e.attackArea;
        const fill = e.state === 'ATTACK' ? 0.6 : 0.15 + 0.3 * e.stateProgress;
        fx.fillStyle(COLORS.danger, fill).fillCircle(a.x, a.y, a.radius);
        fx.lineStyle(3, COLORS.outline, 1).strokeCircle(a.x, a.y, a.radius);
        fx.lineStyle(1, COLORS.danger, 1).strokeCircle(a.x, a.y, a.radius);
      }
    }
    for (; i < this.enemySprites.length; i++) this.enemySprites[i]?.setVisible(false);
    for (const id of this.enemyFlashUntil.keys()) if (!byId.has(id)) this.enemyFlashUntil.delete(id);

    for (const d of this.deathFx) if (d.until <= now && d.sprite.visible) d.sprite.setVisible(false);

    // Projéteis.
    i = 0;
    for (const q of s.projectiles) {
      const img = this.projectileSprites[i++];
      if (!img) break;
      img.setVisible(true).setPosition(q.x, q.y).setRotation(Phaser.Math.DegToRad(q.angleDeg)).setDepth(q.y + 1);
    }
    for (; i < this.projectileSprites.length; i++) this.projectileSprites[i]?.setVisible(false);

    // Cápsulas: piscam nos últimos 5 s de vida.
    i = 0;
    for (const c of s.capsules) {
      const img = this.capsuleSprites[i++];
      if (!img) break;
      const ending = c.lifetimeSeconds - c.ageSeconds < 5;
      img
        .setVisible(true)
        .setPosition(c.x, c.y)
        .setDepth(c.y - 1)
        .setAlpha(ending && !settings.reduceFlashes && blink(200) ? 0.4 : 1);
    }
    for (; i < this.capsuleSprites.length; i++) this.capsuleSprites[i]?.setVisible(false);

    this.renderOverlay(s);
  }

  private renderOverlay(s: GameSnapshot): void {
    if (!this.overlay || !this.banner) return;
    const p = s.player;
    const weapons = s.weapons
      .map((w) => {
        const mark = w.active ? '>' : ' ';
        const reload = w.reload === 'reloading' ? ` R${Math.round(w.reloadProgress * 100)}%` : w.reload === 'waiting-cadence' ? ' R…' : '';
        return `${mark}[${w.slot + 1}] ${WEAPON_SHORT_NAMES[w.id]} ${w.magazine}/${w.reserve}${reload}`;
      })
      .join('  ');
    const wave = s.wave;
    this.overlay.setText(
      `VIDA ${Math.ceil(p.health)}/${p.maxHealth}  FRASCOS ${p.flasks}/${p.maxFlasks}${p.healing ? ' (curando)' : ''}  DASH ${p.dashCharges}/${p.dashMaxCharges}  ONDA ${Math.max(1, wave.currentWave)}/${wave.totalWaves} ${wave.phase}\n${weapons}`,
    );
    if (s.phase === 'dead') {
      this.banner.setText('P07 CAIU\nEnter para tentar novamente').setVisible(true);
    } else if (s.phase === 'paused') {
      this.banner.setText(this.opts.escapeTogglesPause ? 'PAUSA\nEsc para continuar' : 'PAUSA').setVisible(true);
    } else if (wave.phase === 'loot') {
      this.banner.setText('ARENA LIMPA').setVisible(true);
    } else {
      this.banner.setVisible(false);
    }
  }
}
