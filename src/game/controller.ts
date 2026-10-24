// Liga a simulação às fontes de entrada (dispositivos ou QA), ao laço de passo fixo e aos ouvintes externos.
// Sem Phaser: a cena só fornece entrada e desenha.
import type {
  GameHandle,
  GameSnapshot,
  HudSettingKey,
  HudSettings,
  HudSnapshot,
  QaAction,
  QaInput,
  RestartOptions,
  UltimoAndarQaHook,
  Vec2,
} from '../shared/contract';
import { CONTRACT_VERSION } from '../shared/contract';
import { loadConfig, type GameConfig } from './config';
import { Simulation } from './core/simulation';
import { buildHudSnapshot, DEFAULT_SETTINGS } from './hud';

/** Máximo de tempo real absorvido por quadro (evita espiral após aba em segundo plano). */
const MAX_FRAME_SECONDS = 0.25;

export interface DeviceInput {
  moveX: number;
  moveY: number;
  aimWorld: Vec2;
  pointerScreen: Vec2 | null;
  fire: boolean;
  /** E segurado (nível); a borda chega em actions como 'interact'. Omitido = solto. */
  interact?: boolean;
  actions: QaAction[];
}

export class GameController {
  readonly sim: Simulation;
  settings: HudSettings = { ...DEFAULT_SETTINGS };
  inputEnabled = true;
  manualStepping = false;
  private qaInput: QaInput | null = null;
  /** Nível de E imposto pelo QA (null = dispositivo). */
  private qaInteract: boolean | null = null;
  private pointerScreen: Vec2 | null = null;
  private accumulator = 0;
  private readonly hudListeners = new Set<(s: HudSnapshot) => void>();

  constructor(
    public cfg: GameConfig,
    seed: number = cfg.seed,
  ) {
    this.sim = new Simulation(cfg, seed);
  }

  /** Um quadro de renderização: aplica entrada e avança passos fixos pelo tempo real decorrido. */
  frame(deltaMs: number, device: DeviceInput): void {
    this.applyInput(device);
    if (!this.manualStepping && !this.sim.paused) {
      this.accumulator += Math.min(deltaMs / 1000, MAX_FRAME_SECONDS);
      const dt = this.sim.dt;
      while (this.accumulator >= dt) {
        this.sim.step();
        this.accumulator -= dt;
      }
    } else {
      this.accumulator = 0;
    }
    if (this.hudListeners.size > 0) {
      const hud = this.hudSnapshot();
      for (const l of this.hudListeners) l(hud);
    }
  }

  private applyInput(device: DeviceInput): void {
    const input = this.sim.input;
    input.interact = this.qaInteract ?? (this.qaInput === null && this.inputEnabled && device.interact === true);
    if (this.qaInput) {
      input.moveX = this.qaInput.move.x;
      input.moveY = this.qaInput.move.y;
      input.aimX = this.qaInput.aim.x;
      input.aimY = this.qaInput.aim.y;
      input.fire = this.qaInput.fire;
      this.pointerScreen = null;
      return;
    }
    this.pointerScreen = device.pointerScreen;
    if (!this.inputEnabled) {
      input.moveX = 0;
      input.moveY = 0;
      input.fire = false;
      return;
    }
    input.moveX = device.moveX;
    input.moveY = device.moveY;
    input.aimX = device.aimWorld.x;
    input.aimY = device.aimWorld.y;
    input.fire = device.fire;
    for (const a of device.actions) this.sim.queueAction(a);
  }

  hudSnapshot(): HudSnapshot {
    return buildHudSnapshot(this.sim.snapshot(), {
      cfg: this.cfg,
      aimWorld: { x: this.sim.input.aimX, y: this.sim.input.aimY },
      pointerScreen: this.pointerScreen,
      settings: this.settings,
    });
  }

  onHudSnapshot(listener: (s: HudSnapshot) => void): () => void {
    this.hudListeners.add(listener);
    return () => this.hudListeners.delete(listener);
  }

  /** Reinício completo. options troca etapa/loadout antes da nova tentativa (nunca no meio dela). */
  restart(seed?: number, options?: RestartOptions): void {
    this.accumulator = 0;
    if (options && (options.stage !== undefined || options.loadout !== undefined)) {
      const stage = options.stage ?? this.cfg.stage;
      const lab = options.loadout !== undefined ? options.loadout === 'lab' : this.cfg.survival.labLoadout;
      this.cfg = loadConfig({ stage, labLoadout: lab });
      this.sim.reconfigure(this.cfg);
    }
    this.sim.reset(seed ?? this.sim.seed);
  }

  setInteractHeld(held: boolean): void {
    const was = this.sim.input.interact;
    this.qaInteract = held;
    this.sim.input.interact = held;
    // Como a tecla real: descer gera a borda de pressão.
    if (held && !was) this.sim.queueAction('interact');
  }

  setQaInput(partial: Partial<QaInput> | null): void {
    if (partial === null) {
      this.qaInput = null;
      this.qaInteract = null;
      return;
    }
    const base: QaInput = this.qaInput ?? {
      move: { x: 0, y: 0 },
      aim: { x: this.sim.input.aimX, y: this.sim.input.aimY },
      fire: false,
    };
    this.qaInput = {
      move: partial.move ? { ...partial.move } : base.move,
      aim: partial.aim ? { ...partial.aim } : base.aim,
      fire: partial.fire ?? base.fire,
    };
    this.applyInput({ moveX: 0, moveY: 0, aimWorld: this.qaInput.aim, pointerScreen: null, fire: false, interact: false, actions: [] });
  }

  step(count: number, force: boolean): GameSnapshot {
    const wasPaused = this.sim.paused;
    if (force && wasPaused) this.sim.paused = false;
    for (let i = 0; i < count; i++) this.sim.step();
    if (force && wasPaused) this.sim.paused = true;
    return this.sim.snapshot();
  }

  createHandle(destroy: () => void): GameHandle {
    return {
      getHudSnapshot: () => this.hudSnapshot(),
      onHudSnapshot: (l) => this.onHudSnapshot(l),
      onEvent: (l) => this.sim.onEvent(l),
      pause: () => this.sim.setPaused(true),
      resume: () => this.sim.setPaused(false),
      isPaused: () => this.sim.paused,
      restart: (seed, options) => this.restart(seed, options),
      setSetting: <K extends HudSettingKey>(key: K, value: HudSettings[K]) => {
        this.settings = { ...this.settings, [key]: value };
      },
      setInputEnabled: (enabled) => {
        this.inputEnabled = enabled;
      },
      getSnapshot: () => this.sim.snapshot(),
      destroy,
    };
  }

  createQaHook(): UltimoAndarQaHook {
    const sim = this.sim;
    const ctrl = this;
    return {
      contractVersion: CONTRACT_VERSION,
      get seed() {
        return sim.seed;
      },
      stepHz: this.cfg.stepHz,
      getState: () => sim.snapshot(),
      getHudState: () => this.hudSnapshot(),
      getEvents: (since = 0) => sim.eventsSince(since),
      commands: {
        restart: (seed, options) => {
          ctrl.restart(seed, options);
          return sim.snapshot();
        },
        pause: () => sim.setPaused(true),
        resume: () => sim.setPaused(false),
        setManualStepping: (enabled) => {
          ctrl.manualStepping = enabled;
        },
        step: (count = 1, force = false) => ctrl.step(count, force),
        setInput: (input) => ctrl.setQaInput(input),
        action: (name) => sim.queueAction(name),
        setPlayerPosition: (x, y) => sim.setPlayerPosition(x, y),
        setPlayerHealth: (h) => sim.setPlayerHealth(h),
        setAim: (x, y) => {
          if (ctrl.qaInput) ctrl.qaInput.aim = { x, y };
          sim.setAim(x, y);
        },
        setWeaponAmmo: (slot, magazine, reserve) => sim.setWeaponAmmo(slot, magazine, reserve),
        setDashCharges: (n) => sim.setDashCharges(n),
        setFlasks: (n) => sim.setFlasks(n),
        setCriticalEnabled: (enabled) => {
          sim.criticalEnabled = enabled;
        },
        setPlayerInvulnerable: (enabled) => {
          sim.playerInvulnerable = enabled;
        },
        setWavesEnabled: (enabled) => sim.setWavesEnabled(enabled),
        spawnEnemy: (x, y, options) => sim.spawnTestEnemy(x, y, options),
        killEnemy: (id) => sim.killTestEnemy(id),
        clearEnemies: () => sim.clearEnemies(),
        spawnCapsule: (x, y) => sim.spawnTestCapsule(x, y),
        spawnWeapon: (x, y, options) => sim.spawnTestWeapon(x, y, options),
        spawnCrate: (x, y, options) => sim.spawnTestCrate(x, y, options),
        spawnHeart: (x, y) => sim.spawnTestHeart(x, y),
        interact: () => sim.queueAction('interact'),
        setInteractHeld: (held) => ctrl.setInteractHeld(held),
        advanceTime: (seconds, force = false) => ctrl.step(Math.max(0, Math.ceil(seconds * sim.cfg.stepHz - 1e-9)), force),
        setNextHeartRolls: (values) => sim.setNextHeartRolls(values),
      },
    };
  }
}
