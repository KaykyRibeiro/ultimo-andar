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
import troncoW002Png from '../../../assets/etapa2/p07-tronco-w002.png?url';
import troncoW002Json from '../../../assets/etapa2/p07-tronco-w002.json?url';
import troncoW003Png from '../../../assets/etapa2/p07-tronco-w003.png?url';
import troncoW003Json from '../../../assets/etapa2/p07-tronco-w003.json?url';
import lootPng from '../../../assets/etapa2/loot.png?url';
import lootJson from '../../../assets/etapa2/loot.json?url';
import interacaoPng from '../../../assets/etapa2/interacao.png?url';
import interacaoJson from '../../../assets/etapa2/interacao.json?url';
import manifesto2Json from '../../../assets/etapa2/manifesto.json?url';
import {
  PICKUP_EXPIRY_WARNING_SECONDS,
  WORLD_TO_SCREEN_OFFSET,
  type EnemyStateName,
  type GameEvent,
  type GameSnapshot,
  type QaAction,
  type WeaponId,
} from '../../shared/contract';
import type { GameController } from '../controller';
import { buildArena } from '../core/arena';
import { WEAPON_SHORT_NAMES } from '../hud';
import { KEY_ACTIONS, KeyEdgeFilter } from '../keyEdges';
import { RunRenderer } from './RunRenderer';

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
/** E002: 48 × 48, pivô (24, 38) (design/arte/guia-etapa3.md). */
const E002_ORIGIN = { x: 0.5, y: 38 / 48 };
/** Atlas loot: 40 × 40, pivô (20, 32). */
const LOOT_ORIGIN = { x: 0.5, y: 0.8 };

/** Tronco por arma ativa (assets/etapa2/manifesto.json, weaponTorso); nomes de quadro preservados. */
const TORSO_ATLAS: Record<WeaponId, string> = { W001: 'p07-tronco', W002: 'p07-tronco-w002', W003: 'p07-tronco-w003' };
/** Anel de progresso: 16 quadros, índice = floor(progresso × 15) (guia T09). */
const HOLD_RING_STEPS = 15;

const ENEMY_ANIM: Partial<Record<EnemyStateName, string>> = {
  IDLE: 'idle',
  CHASE: 'move',
  REPOSITION: 'move',
  TELEGRAPH: 'preparacao',
  ATTACK: 'ataque',
  RECOVERY: 'recuperacao',
};

/** E002 (assets/etapa3: idle, voo, preparacao, ataque, recuperacao, morte). */
const E002_ANIM: Partial<Record<EnemyStateName, string>> = {
  IDLE: 'idle',
  APPROACH: 'voo',
  REPOSITION: 'voo',
  TELEGRAPH: 'preparacao',
  DIVE: 'ataque',
  LANDED: 'recuperacao',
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
  E: Phaser.Input.Keyboard.Key;
}

/** Pool de sprites que cresce com os registros (nenhum pickup fica invisível por teto fixo). */
class GrowingPool<T extends Phaser.GameObjects.Components.Visible> {
  readonly items: T[] = [];
  constructor(private readonly make: () => T) {}

  get(i: number): T {
    while (this.items.length <= i) this.items.push(this.make().setVisible(false) as T);
    return this.items[i] as T;
  }

  hideFrom(i: number): void {
    for (; i < this.items.length; i++) this.items[i]?.setVisible(false);
  }
}

export class ArenaScene extends Phaser.Scene {
  private keys!: MoveKeys;
  private readonly keyEdges = new KeyEdgeFilter();
  private legs!: Phaser.GameObjects.Sprite;
  private torso!: Phaser.GameObjects.Sprite;
  private enemySprites: Phaser.GameObjects.Sprite[] = [];
  private projectileSprites: Phaser.GameObjects.Image[] = [];
  private capsuleSprites!: GrowingPool<Phaser.GameObjects.Image>;
  private heartSprites!: GrowingPool<Phaser.GameObjects.Sprite>;
  private groundWeaponSprites!: GrowingPool<Phaser.GameObjects.Image>;
  private crateSprites = new Map<string, Phaser.GameObjects.Sprite>();
  private interactKey!: Phaser.GameObjects.Image;
  private holdRing!: Phaser.GameObjects.Image;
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
  /** Arena fixa das Etapas 1–2 (oculta no stage 3, que desenha a sala ativa). */
  private staticArena!: Phaser.GameObjects.Container;
  private runRenderer!: RunRenderer;
  /** Tipo por ID do último retrato (o evento de morte não traz o tipo). */
  private enemyKinds = new Map<number, string>();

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
    this.load.atlas('p07-tronco-w002', troncoW002Png, troncoW002Json);
    this.load.atlas('p07-tronco-w003', troncoW003Png, troncoW003Json);
    this.load.atlas('loot', lootPng, lootJson);
    this.load.atlas('interacao', interacaoPng, interacaoJson);
    this.load.json('manifesto-etapa2', manifesto2Json);
    RunRenderer.preload(this.load);
  }

  create(): void {
    const manifest = this.cache.json.get('manifesto') as { animations: ManifestAnimation[] };
    const manifest2 = this.cache.json.get('manifesto-etapa2') as { animations: ManifestAnimation[] };
    for (const anim of [...manifest.animations, ...manifest2.animations]) {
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
    this.runRenderer = new RunRenderer(this);
    this.runRenderer.create();

    this.legs = this.add.sprite(0, 0, 'p07-pernas', 'p07-pernas/parado/d00/f00').setOrigin(P07_ORIGIN.x, P07_ORIGIN.y);
    this.torso = this.add.sprite(0, 0, 'p07-tronco', 'p07-tronco/idle/d00/f00').setOrigin(P07_ORIGIN.x, P07_ORIGIN.y);
    const sim = this.ctrl.sim;
    for (let i = 0; i < sim.enemies.length; i++) {
      this.enemySprites.push(this.add.sprite(0, 0, 'e001', 'e001/idle/d00/f00').setOrigin(E001_ORIGIN.x, E001_ORIGIN.y).setVisible(false));
    }
    for (let i = 0; i < 96; i++) {
      this.projectileSprites.push(this.add.image(0, 0, 'objetos', 'objetos/projetil-aliado').setVisible(false));
    }
    this.capsuleSprites = new GrowingPool(() => this.add.image(0, 0, 'objetos', 'objetos/capsula-municao'));
    this.heartSprites = new GrowingPool(() => this.add.sprite(0, 0, 'loot', 'loot/coracao/idle/f00').setOrigin(LOOT_ORIGIN.x, LOOT_ORIGIN.y));
    this.groundWeaponSprites = new GrowingPool(() => this.add.image(0, 0, 'loot', 'loot/arma/w001/idle/f00').setOrigin(LOOT_ORIGIN.x, LOOT_ORIGIN.y));
    // Pré-aloca para o pool inicial do contrato (32) e cresce junto com os registros.
    this.capsuleSprites.get(sim.capsuleCapacity - 1);
    this.interactKey = this.add.image(0, 0, 'interacao', 'interacao/tecla-e/normal').setDepth(19_000).setVisible(false);
    this.holdRing = this.add.image(0, 0, 'interacao', 'interacao/progresso/f00').setDepth(19_001).setVisible(false);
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

  /** Arena fixa das Etapas 1–2, desenhada uma vez da configuração base (mesma geometria nos dois stages). */
  private drawArena(): void {
    const arena = buildArena(this.ctrl.cfg);
    const ts = arena.tileSize;
    const layer = this.add.container(0, 0);
    const floor = this.add.container(0, 0).setDepth(-20);
    for (let ty = 0; ty < arena.heightTiles; ty++) {
      for (let tx = 0; tx < arena.widthTiles; tx++) {
        floor.add(this.add.image(tx * ts, ty * ts, 'tiles', 'tiles/chao').setOrigin(0, 0));
      }
    }
    layer.add(floor);
    for (const v of arena.visuals) {
      const frame =
        v.kind === 'wall' ? 'tiles/parede-estrutural' : v.kind === 'void' ? 'tiles/fosso' : v.id === 'table' ? 'tiles/mesa-phaseable' : 'tiles/caixa-phaseable';
      for (let y = v.rect.y; y < v.rect.y + v.rect.h; y += ts) {
        for (let x = v.rect.x; x < v.rect.x + v.rect.w; x += ts) {
          // Profundidade própria por imagem: fora de um contêiner com profundidade fixa.
          this.add.image(x, y, 'tiles', frame).setOrigin(0, 0).setDepth(v.kind === 'phaseable' ? y : -10).setData('staticArena', true);
        }
      }
    }
    this.staticArena = layer;
  }

  private setStaticArenaVisible(visible: boolean): void {
    if (this.staticArena.visible === visible) return;
    this.staticArena.setVisible(visible);
    for (const obj of this.children.list) if (obj.getData('staticArena')) (obj as Phaser.GameObjects.Image).setVisible(visible);
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (!kb) throw new Error('Teclado indisponível no Phaser');
    this.keys = kb.addKeys('W,A,S,D,E') as MoveKeys;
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
      ['E', k.E.isDown],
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
      // Esc pausa e cancela comparação/hold de E sem confirmar troca.
      if (this.opts.escapeTogglesPause && ctrl.inputEnabled && sim.player.alive) sim.setPaused(!sim.paused, 'escape');
      return;
    }
    if (ev.code === 'Enter') {
      // Etapa 3: Enter confirma a confirmação aberta (arena, retorno, saída da cabine); clique nunca confirma.
      // Na cabine (só pelo balcão, D-022), Enter abre a saída.
      const run = sim.cfg.stage === 3 ? sim.snapshot().run : undefined;
      if (ctrl.inputEnabled && run?.confirmation) sim.confirm();
      else if (ctrl.inputEnabled && run?.flowState === 'CABINE') sim.requestDeparture();
      else if (this.opts.fallbackOverlay && ctrl.inputEnabled && !sim.player.alive) {
        if (sim.cfg.stage === 3) ctrl.newRun();
        else ctrl.restart();
      }
      return;
    }
    if (ev.code === 'Backspace') {
      if (ctrl.inputEnabled) sim.cancelPending();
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
      interact: !sim.paused && this.isHeld('E', k.E.isDown),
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
          const bat = this.enemyKinds.get(e.enemyId) === 'E002';
          slot.sprite
            .setTexture(bat ? 'e002' : 'e001')
            .setOrigin(bat ? E002_ORIGIN.x : E001_ORIGIN.x, bat ? E002_ORIGIN.y : E001_ORIGIN.y)
            .setPosition(e.x, e.y)
            .setDepth(e.y)
            .setVisible(true)
            .play(`${bat ? 'e002' : 'e001'}/morte/d${pad2(e.facing)}`);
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
      case 'crateOpened':
        this.crateSprites.get(e.crateId)?.play('loot/caixa/abrindo');
        break;
      case 'restarted':
        this.shotPoseUntil = 0;
        for (const c of this.crateSprites.values()) c.destroy();
        this.crateSprites.clear();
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
    const active = s.slots[p.activeWeaponSlot];
    const torsoAtlas = TORSO_ATLAS[active?.id ?? 'W001'];
    // disparo/f00 é o quadro da emissão (D-019); o recuo seguinte não arrasta o projétil.
    const torsoKey = `${torsoAtlas}/${shooting ? 'disparo' : 'idle'}/d${pad2(p.aimSector)}`;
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
    const room = s.run?.activeRoomId ?? '';
    if (s.stage === 3) {
      this.setStaticArenaVisible(false);
      this.runRenderer.render(s, this.ctrl.sim.arena, settings, now);
    } else {
      this.setStaticArenaVisible(true);
      this.runRenderer.hide();
    }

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
      this.enemyKinds.set(e.id, e.kind);
      const bat = e.kind === 'E002';
      const anim = (bat ? E002_ANIM[e.state] : ENEMY_ANIM[e.state]) ?? 'idle';
      if (sprite.texture.key !== (bat ? 'e002' : 'e001')) {
        sprite.anims.stop();
        sprite.setTexture(bat ? 'e002' : 'e001').setOrigin(bat ? E002_ORIGIN.x : E001_ORIGIN.x, bat ? E002_ORIGIN.y : E001_ORIGIN.y);
      }
      sprite.setVisible(true).setPosition(e.x, e.y).setDepth(e.y);
      this.playKeepingFrame(sprite, `${bat ? 'e002' : 'e001'}/${anim}/d${pad2(e.facing)}`);
      if (e.diveLine) {
        // Trajetória real do mergulho (fixa no telegráfico) e sombra no ponto final.
        const l = e.diveLine;
        fx.lineStyle(4, COLORS.outline, 1).lineBetween(l.from.x, l.from.y, l.to.x, l.to.y);
        fx.lineStyle(2, COLORS.danger, e.state === 'DIVE' ? 1 : 0.4 + 0.5 * e.stateProgress).lineBetween(l.from.x, l.from.y, l.to.x, l.to.y);
        fx.fillStyle(COLORS.outline, 0.35).fillEllipse(l.to.x, l.to.y, 2 * e.radius + 8 * e.stateProgress, e.radius + 4 * e.stateProgress);
      }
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
    if (this.enemyKinds.size > 256) for (const id of [...this.enemyKinds.keys()]) if (!byId.has(id)) this.enemyKinds.delete(id);

    for (const d of this.deathFx) if (d.until <= now && d.sprite.visible) d.sprite.setVisible(false);

    // Projéteis.
    i = 0;
    for (const q of s.projectiles) {
      const img = this.projectileSprites[i++];
      if (!img) break;
      img.setVisible(true).setPosition(q.x, q.y).setRotation(Phaser.Math.DegToRad(q.angleDeg)).setDepth(q.y + 1);
    }
    for (; i < this.projectileSprites.length; i++) this.projectileSprites[i]?.setVisible(false);

    // Cápsulas: piscam nos últimos 5 s ativos (o tempo restante congela com a idade). Só a sala ativa.
    s.capsules.filter((c) => c.roomId === room).forEach((c, k) => {
      const ending = c.remainingSeconds <= PICKUP_EXPIRY_WARNING_SECONDS;
      this.capsuleSprites
        .get(k)
        .setVisible(true)
        .setPosition(c.x, c.y)
        .setDepth(c.y - 1)
        .setAlpha(ending && !settings.reduceFlashes && blink(200) ? 0.4 : 1);
    });
    this.capsuleSprites.hideFrom(s.capsules.filter((c) => c.roomId === room).length);

    // Corações: ampulheta nos últimos 5 s; reduzir flashes usa o quadro estático.
    const hearts = s.hearts.filter((h) => h.roomId === room);
    hearts.forEach((h, k) => {
      const ending = h.remainingSeconds <= PICKUP_EXPIRY_WARNING_SECONDS;
      const sprite = this.heartSprites.get(k).setVisible(true).setPosition(h.x, h.y).setDepth(h.y - 1);
      if (ending && settings.reduceFlashes) {
        sprite.anims.stop();
        sprite.setFrame('loot/coracao/expirando/f00');
      } else {
        this.playKeepingFrame(sprite, ending ? 'loot/coracao/expirando' : 'loot/coracao/idle');
      }
    });
    this.heartSprites.hideFrom(hearts.length);

    // Armas no chão (estáticas) e caixas; o alvo de E ganha contorno.
    const ground = s.groundWeapons.filter((g) => g.roomId === room);
    ground.forEach((g, k) => {
      this.groundWeaponSprites
        .get(k)
        .setVisible(true)
        .setFrame(`loot/arma/${g.id.toLowerCase()}/idle/f00`)
        .setPosition(g.x, g.y)
        .setDepth(g.y - 1);
    });
    this.groundWeaponSprites.hideFrom(ground.length);
    for (const sprite of this.crateSprites.values()) sprite.setVisible(false);
    for (const c of s.crates) {
      if (c.roomId !== room) continue;
      let sprite = this.crateSprites.get(c.instanceId);
      if (!sprite) {
        sprite = this.add.sprite(c.x, c.y, 'loot', c.opened ? 'loot/caixa/vazia/f00' : 'loot/caixa/fechada/f00').setOrigin(LOOT_ORIGIN.x, LOOT_ORIGIN.y);
        this.crateSprites.set(c.instanceId, sprite);
      }
      sprite.setVisible(true).setPosition(c.x, c.y).setDepth(c.y - 1).setAlpha(c.unlocked ? 1 : 0.45);
      // Vazia é pose terminal: depois de abrir, não reinicia.
      if (c.opened && !sprite.anims.isPlaying) sprite.setFrame('loot/caixa/vazia/f00');
    }
    this.renderInteraction(s);

    this.renderOverlay(s);
  }

  /** Contorno do alvo de E; tecla e anel só com o overlay mínimo (o HUD DOM desenha o rótulo e o anel). */
  private renderInteraction(s: GameSnapshot): void {
    const t = s.interaction.target;
    if (!t) {
      this.interactKey.setVisible(false);
      this.holdRing.setVisible(false);
      return;
    }
    this.fx.lineStyle(1, COLORS.ally, 0.9).strokeCircle(t.x, t.y - 8, 14);
    if (!this.opts.fallbackOverlay) return;
    const held = s.interaction.holdActive;
    this.interactKey
      .setVisible(true)
      .setPosition(t.x, t.y - 34)
      .setFrame(held ? 'interacao/tecla-e/pressionada' : 'interacao/tecla-e/normal');
    const frame = Math.floor(Math.max(0, Math.min(1, s.interaction.holdProgress)) * HOLD_RING_STEPS);
    this.holdRing.setVisible(held).setPosition(t.x, t.y - 34).setFrame(`interacao/progresso/f${pad2(frame)}`);
  }

  private renderOverlay(s: GameSnapshot): void {
    if (!this.overlay || !this.banner) return;
    if (s.run) {
      this.renderRunOverlay(s);
      return;
    }
    const p = s.player;
    const weapons = s.slots
      .map((w, slot) => {
        if (!w) return ` [${slot + 1}] —`;
        const mark = w.active ? '>' : ' ';
        const reload = w.reload === 'reloading' ? ` R${Math.round(w.reloadProgress * 100)}%` : w.reload === 'waiting-cadence' ? ' R…' : '';
        return `${mark}[${slot + 1}] ${WEAPON_SHORT_NAMES[w.id]} ${w.magazine}/${w.reserve}${reload}`;
      })
      .join('  ');
    const it = s.interaction;
    let interact = '';
    if (it.comparison) {
      const g = s.groundWeapons.find((k) => k.instanceId === it.comparison?.instanceId);
      interact = g ? `\nSegure E: trocar por ${WEAPON_SHORT_NAMES[g.id]} ${g.magazine}/${g.reserve} (${Math.round(it.holdProgress * 100)}%)` : '';
    } else if (it.target) {
      const g = it.target.kind === 'weapon' ? s.groundWeapons.find((k) => k.instanceId === it.target?.id) : null;
      interact = g ? `\nE: pegar ${WEAPON_SHORT_NAMES[g.id]} ${g.magazine}/${g.reserve}` : '\nE: abrir caixa';
    }
    const wave = s.wave;
    this.overlay.setText(
      `VIDA ${Math.ceil(p.health)}/${p.maxHealth}  FRASCOS ${p.flasks}/${p.maxFlasks}${p.healing ? ' (curando)' : ''}  DASH ${p.dashCharges}/${p.dashMaxCharges}  ONDA ${Math.max(1, wave.currentWave)}/${wave.totalWaves} ${wave.phase}\n${weapons}${interact}`,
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

  /** Texto mínimo do ciclo (Etapa 3) enquanto a UI DOM da T20 não existe. */
  private renderRunOverlay(s: GameSnapshot): void {
    const overlay = this.overlay;
    const banner = this.banner;
    const r = s.run;
    if (!overlay || !banner || !r) return;
    const p = s.player;
    const room = r.rooms.find((k) => k.roomId === r.activeRoomId);
    const w = s.slots.map((k, i) => (k ? `${k.active ? '>' : ' '}[${i + 1}] ${WEAPON_SHORT_NAMES[k.id]} ${k.magazine}/${k.reserve}` : ` [${i + 1}] —`)).join('  ');
    const enc = room ? `  ONDA ${room.encounter.waveIndex}/${room.encounter.totalWaves} ${room.encounter.phase}` : '';
    const boss = r.boss && !r.boss.defeated ? `\nB001 ${Math.ceil(r.boss.health)}/${r.boss.maxHealth} fase ${r.boss.phase} ${r.boss.state}` : '';
    const t = s.interaction.target;
    const hint = t ? `\nE: ${t.kind === 'door' ? 'porta' : t.kind === 'return' ? 'retornar' : t.kind === 'terminal' ? 'restaurar energia' : t.kind === 'container' ? 'abrir recipiente' : t.kind === 'crate' ? 'abrir caixa' : 'pegar arma'}` : '';
    overlay.setText(
      `${r.flowState} · andar ${r.floor} · ${r.activeRoomId}${enc}  MOEDAS ${r.coins}  PONTOS ${r.score.total} (${r.score.label})\nVIDA ${Math.ceil(p.health)}/${p.maxHealth}  FRASCOS ${p.flasks}/${p.maxFlasks}  DASH ${p.dashCharges}/${p.dashMaxCharges}\n${w}${boss}${hint}`,
    );
    let text = '';
    if (s.phase === 'paused') text = 'PAUSA';
    else if (r.confirmation) text = `${r.confirmation.kind === 'enter-arena' ? 'Entrar na arena?' : r.confirmation.kind === 'return' ? 'Retornar à cabine?' : 'Sair da cabine?'}${r.confirmation.warning ? `\n${r.confirmation.warning}` : ''}\nEnter confirma · Backspace cancela`;
    else if (r.flowState === 'MORTE' && r.death) text = `P07 CAIU — andar ${r.death.floor}${r.death.bossPresent ? ' (B001)' : ''}\n${r.death.cause ? `${r.death.cause.attackName} (${r.death.cause.enemyName})` : ''}\nseed ${r.death.rootSeed} · ${r.death.score} pontos neste dispositivo\nEnter: nova tentativa`;
    else if (r.flowState === 'FIM_FATIA') text = `${r.sliceEnd?.message ?? ''}\n${r.score.total} pontos neste dispositivo`;
    else if (r.flowState === 'SAQUE' && r.lootUnlockTick !== null && s.tick < r.lootUnlockTick) text = 'B001 DERROTADO';
    else if (r.flowState === 'CABINE' && r.visit) text = `O Ascensorista\n${r.visit.hintText}\nEnter: sair pela porta do elevador`;
    banner.setText(text).setVisible(text !== '');
  }
}
