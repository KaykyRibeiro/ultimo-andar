// Contrato entre o jogo (src/game) e as camadas externas: HUD/menus (src/ui, WEB) e QA (tests/e2e).
// Somente tipos e constantes; nada aqui depende de Phaser.
//
// Dois retratos:
// - HudSnapshot: nomes de design/ui/etapa1-hud.md §9.1, lido pelo HUD a cada quadro.
// - GameSnapshot: estado completo da simulação (inimigos, projéteis, relógios), usado pelo QA.
// Eventos (GameEvent) usam os nomes de etapa1-hud.md §9.2, mais eventos extras de inimigo/cápsula.
// Diferenças em relação à proposta de T04 estão em HUD_CONTRACT_MAPPING, no fim do arquivo.

export const CONTRACT_VERSION = 1;

export type WeaponId = 'W001' | 'W002' | 'W003';

export type EnemyStateName =
  | 'SPAWN_WARNING'
  | 'IDLE'
  | 'CHASE'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'RECOVERY'
  | 'REPOSITION'
  | 'DEAD';

/** running: simulação avançando; paused: congelada; dead: P07 morreu, aguarda reinício explícito. */
export type GamePhase = 'running' | 'paused' | 'dead';

/**
 * initial-delay: antes da primeira onda; active: onda em curso; inter-wave: espera entre ondas;
 * loot: última onda limpa (cápsulas param de expirar); stopped: cancelada pela morte; disabled: desligada pelo QA.
 */
export type WavePhase = 'initial-delay' | 'active' | 'inter-wave' | 'loot' | 'stopped' | 'disabled';

export type ReloadPhase = 'none' | 'waiting-cadence' | 'reloading';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Mundo (0,0) → tela lógica (0, 4): arena 640 × 352 centrada em 640 × 360. */
export const WORLD_TO_SCREEN_OFFSET: Readonly<Vec2> = { x: 0, y: 4 };

// =====================================================================================
// Retrato do HUD (etapa1-hud.md §9.1). Coordenadas de tela em unidades lógicas (u).
// =====================================================================================

export type HudMode = 'COMBAT' | 'PAUSED' | 'DEAD';
export type HudArenaPhase = 'PRE_WAVE' | 'WAVE' | 'BETWEEN_WAVES' | 'LOOT';
export type HudReloadState = 'idle' | 'waiting-cadence' | 'reloading';
export type FireBlockedReason = 'dash' | 'heal' | 'reload' | 'empty' | 'paused' | 'dead';

export interface HudSettings {
  /** 0…100; placeholder até existir áudio. */
  volume: number;
  /** Desliga tremor de câmera do jogo. */
  reduceShake: boolean;
  /** Omite o quadro de flash do disparo e piscadas no canvas. */
  reduceFlashes: boolean;
}

export type HudSettingKey = keyof HudSettings;

export type BindingAction =
  | 'move'
  | 'aim'
  | 'fire'
  | 'reload'
  | 'weapon1'
  | 'weapon2'
  | 'weapon3'
  | 'cycleWeapon'
  | 'dash'
  | 'heal'
  | 'pause';

export interface HudWeapon {
  slot: number;
  id: WeaponId;
  shortName: string;
  name: string;
  element: string;
  magazine: number;
  magazineCapacity: number;
  reserve: number;
  reserveCapacity: number;
}

export interface HudSnapshot {
  contractVersion: number;
  tick: number;
  mode: HudMode;
  player: {
    health: number;
    maxHealth: number;
    shield: number;
    flasks: number;
    maxFlasks: number;
    screenFeet: Vec2;
    /** Caixa do sprite 48 × 64 (pivô nos pés), em tela. */
    screenBounds: Rect;
    protected: boolean;
  };
  heal: { active: boolean; progress: number };
  dash: { charges: number; maxCharges: number; rechargeProgress: number | null; active: boolean };
  activeSlot: number;
  weapons: HudWeapon[];
  /** Somente da arma ativa. */
  reload: { state: HudReloadState; progress: number };
  fire: { canFire: boolean; blockedReason: FireBlockedReason | null; cooldownProgress: number };
  aim: { screen: Vec2; angleDegrees: number; inDeadZone: boolean };
  arena: { phase: HudArenaPhase; waveIndex: number; waveCount: number; remaining: number };
  threats: Array<{ screenBounds: Rect }>;
  capsules: Array<{ screen: Vec2 }>;
  bindings: Record<BindingAction, string>;
  settings: HudSettings;
}

// =====================================================================================
// Retrato completo (QA). Coordenadas de mundo.
// =====================================================================================

export interface WeaponView {
  slot: number;
  id: WeaponId;
  name: string;
  active: boolean;
  magazine: number;
  magazineCapacity: number;
  reserve: number;
  reserveCapacity: number;
  /** Segundos até a cadência permitir nova ativação (continua correndo com a arma inativa). */
  cooldownRemaining: number;
  reload: ReloadPhase;
  /** 0…1 durante 'reloading'; 0 nos demais estados. */
  reloadProgress: number;
  reloadSeconds: number;
}

export interface PlayerView {
  x: number;
  y: number;
  radius: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  /** Ângulo contínuo da mira em graus: 0 = leste, crescendo no sentido horário. */
  aimAngleDeg: number;
  /** Setor do tronco, 0…15 (pose p07-tronco dNN). */
  aimSector: number;
  /** Rumo das pernas, 0…7 (pose p07-pernas dNN). */
  legsDirection: number;
  moving: boolean;
  dashing: boolean;
  dashCharges: number;
  dashMaxCharges: number;
  /** 0…1 do relógio da próxima carga; 0 com cargas cheias. */
  dashRechargeProgress: number;
  /** Janela inicial de invulnerabilidade do dash. */
  dashInvulnerable: boolean;
  /** Proteção pós-dano ativa. */
  postDamageProtected: boolean;
  healing: boolean;
  healProgress: number;
  flasks: number;
  maxFlasks: number;
  activeWeaponSlot: number;
}

export interface EnemyView {
  id: number;
  state: EnemyStateName;
  x: number;
  y: number;
  radius: number;
  health: number;
  maxHealth: number;
  /** Rumo 0…7 para o atlas e001 dNN. */
  facing: number;
  /** Área anunciada (TELEGRAPH) ou ativa (ATTACK). */
  attackArea: { x: number; y: number; radius: number } | null;
  /** Progresso 0…1 do estado atual quando ele tem duração fixa. */
  stateProgress: number;
  spawnPointId: string | null;
  frozen: boolean;
}

export interface ProjectileView {
  id: number;
  activationId: number;
  weaponId: WeaponId;
  x: number;
  y: number;
  angleDeg: number;
  traveled: number;
}

export interface CapsuleView {
  id: number;
  x: number;
  y: number;
  ageSeconds: number;
  lifetimeSeconds: number;
}

export interface WaveView {
  phase: WavePhase;
  /** 1-based; 0 antes da primeira onda. */
  currentWave: number;
  totalWaves: number;
  aliveEnemies: number;
  spawnWarnings: number;
  pendingEmissions: number;
  /** Segundos até a próxima onda em initial-delay / inter-wave; 0 nos demais. */
  nextWaveInSeconds: number;
  /** E001 materializados na tentativa (ondas + QA). */
  spawnedTotal: number;
  killedTotal: number;
}

export interface GameSnapshot {
  contractVersion: number;
  seed: number;
  tick: number;
  timeSeconds: number;
  phase: GamePhase;
  player: PlayerView;
  weapons: WeaponView[];
  enemies: EnemyView[];
  projectiles: ProjectileView[];
  capsules: CapsuleView[];
  wave: WaveView;
}

// =====================================================================================
// Eventos (etapa1-hud.md §9.2 + extras). Entregues em ordem, por passo de simulação.
// =====================================================================================

export type ReloadCancelReason = 'weapon-switch' | 'dash' | 'death' | 'heal-start';
export type ReloadRejectReason = 'full' | 'noReserve' | 'state';
export type HealInterruptReason = 'damage' | 'dash' | 'fullHealth' | 'death';
export type HealRejectReason = 'fullHealth' | 'noFlask' | 'dash' | 'state';

export interface DeathCause {
  attackName: string;
  enemyName: string;
  amount: number;
}

export interface DamageContributor {
  enemyName: string;
  total: number;
  hits: number;
}

export type GameEventBody =
  // --- HUD (§9.2)
  | {
      type: 'shotFired';
      slot: number;
      activationId: number;
      weaponId: WeaponId;
      projectiles: number;
      critical: boolean;
      muzzle: Vec2;
      angleDeg: number;
    }
  /** Ao apertar o disparo: 'empty' = carregador sem carga; 'blocked' = dash/cura/recarga em curso. */
  | { type: 'shotRejected'; slot: number; reason: 'empty' | 'blocked' }
  /** Segmento pés → cano interceptado por cobertura: não emite nem consome carga. */
  | { type: 'shotBlockedByWall'; slot: number }
  | { type: 'weaponSwitched'; from: number; to: number; weaponId: WeaponId }
  | { type: 'reloadStarted'; slot: number; waitingCadence: boolean }
  | { type: 'reloadCancelled'; slot: number; reason: ReloadCancelReason }
  | { type: 'reloadCompleted'; slot: number; transferred: number }
  | { type: 'reloadRejected'; slot: number; reason: ReloadRejectReason }
  | { type: 'dashStarted'; chargesLeft: number; from: Vec2; to: Vec2; shortened: boolean }
  | { type: 'dashRejected'; chargesLeft: number }
  | { type: 'dashChargeRecovered'; chargesLeft: number }
  | { type: 'healStarted' }
  | { type: 'healInterrupted'; reason: HealInterruptReason }
  | { type: 'healCompleted'; healed: number; flasks: number; health: number }
  | { type: 'healRejected'; reason: HealRejectReason }
  | {
      type: 'damageTaken';
      amount: number;
      sourceName: string;
      attackName: string;
      attackId: number;
      enemyId: number;
      healthAfter: number;
    }
  | { type: 'capsuleCollected'; slot: number; capsuleId: number; weaponId: WeaponId; reserve: number }
  | { type: 'capsuleRejectedReserveFull'; capsuleId: number; slot: number }
  | { type: 'waveStarted'; waveIndex: number; enemies: number }
  | { type: 'waveCleared'; waveIndex: number }
  | { type: 'lootStarted'; waveIndex: number }
  | {
      type: 'playerDied';
      cause: DeathCause | null;
      topDamageLast5s: DamageContributor | null;
      waveIndex: number;
      kills: number;
      totalEnemies: number;
      activeSeconds: number;
      seed: number;
    }
  | { type: 'paused' }
  | { type: 'resumed' }
  | { type: 'restarted'; seed: number }
  // --- extras (renderização / QA)
  /** Ataque encontrou proteção (dash inicial ou pós-dano): consumiu o teste, sem dano. */
  | { type: 'damageBlocked'; attackId: number; enemyId: number }
  | {
      type: 'enemyDamaged';
      enemyId: number;
      amount: number;
      critical: boolean;
      health: number;
      projectileId: number;
      activationId: number;
    }
  | { type: 'enemyDied'; enemyId: number; x: number; y: number; facing: number }
  | { type: 'enemySpawnWarning'; enemyId: number; x: number; y: number; spawnPointId: string }
  | { type: 'enemySpawnRescheduled'; enemyId: number; spawnPointId: string }
  | { type: 'enemyMaterialized'; enemyId: number; x: number; y: number }
  | { type: 'enemyTelegraph'; enemyId: number; x: number; y: number; radius: number }
  | { type: 'enemyAttack'; enemyId: number; attackId: number }
  | { type: 'capsuleSpawned'; capsuleId: number; enemyId: number | null; x: number; y: number }
  | { type: 'capsuleExpired'; capsuleId: number };

export type GameEvent = GameEventBody & { tick: number };
export type GameEventType = GameEvent['type'];

// =====================================================================================
// API pública: startGame(parent, options) → GameHandle
// =====================================================================================

/** Retornado por startGame(parent). O WEB usa para HUD, pausa e tela de morte (comandos §9.3). */
export interface GameHandle {
  getHudSnapshot(): HudSnapshot;
  /** Chamado a cada quadro renderizado com o retrato do HUD. Retorna função para cancelar. */
  onHudSnapshot(listener: (snapshot: HudSnapshot) => void): () => void;
  /** Eventos discretos, na ordem da simulação. Retorna função para cancelar. */
  onEvent(listener: (event: GameEvent) => void): () => void;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  /** Recria o estado inicial com a mesma seed (ou a informada). */
  restart(seed?: number): void;
  setSetting<K extends HudSettingKey>(key: K, value: HudSettings[K]): void;
  /** Com false, o jogo ignora teclado/mouse (menu aberto). Não pausa sozinho. */
  setInputEnabled(enabled: boolean): void;
  /** Estado completo (mesmo de window.__ULTIMO_ANDAR__.getState()). */
  getSnapshot(): GameSnapshot;
  destroy(): void;
}

export interface StartGameOptions {
  /** Texto mínimo no canvas (vida, munição, pausa, morte) enquanto o HUD DOM não existe. Padrão: true. */
  fallbackOverlay?: boolean;
  /** Esc alterna pausa dentro do jogo. Padrão: true. Passar false se o WEB tratar Esc. */
  escapeTogglesPause?: boolean;
  /** Instala window.__ULTIMO_ANDAR__. Padrão: true. */
  exposeQaHook?: boolean;
  /** Seed da simulação. Padrão: simulation.seed de src/data/etapa1.json. */
  seed?: number;
}

// =====================================================================================
// Gancho de QA: window.__ULTIMO_ANDAR__
// =====================================================================================

export type QaAction =
  | 'reload'
  | 'dash'
  | 'heal'
  | 'weapon-1'
  | 'weapon-2'
  | 'weapon-3'
  | 'weapon-next'
  | 'weapon-prev';

export interface QaInput {
  /** Vetor bruto de movimento (como WASD: -1, 0 ou 1 por eixo; é normalizado). */
  move: Vec2;
  /** Cursor em coordenadas de mundo. */
  aim: Vec2;
  fire: boolean;
}

export interface QaEventPage {
  events: Array<GameEvent & { index: number }>;
  nextIndex: number;
}

export interface QaCommands {
  /** Reinício explícito; ajustes de teste (crítico, invulnerável, ondas) voltam ao padrão. */
  restart(seed?: number): GameSnapshot;
  pause(): void;
  resume(): void;
  /** Com true o laço em tempo real para; a simulação só avança por step(). */
  setManualStepping(enabled: boolean): void;
  /** Avança n passos fixos (1/stepHz s). Pausado não avança, salvo force=true. */
  step(count?: number, force?: boolean): GameSnapshot;
  /** Substitui a entrada real (teclado/mouse); campos omitidos mantêm o valor anterior. null devolve o controle. */
  setInput(input: Partial<QaInput> | null): void;
  /** Enfileira uma ação de borda para o próximo passo. */
  action(name: QaAction): void;
  setPlayerPosition(x: number, y: number): boolean;
  setPlayerHealth(health: number): void;
  /** Mira imediata em coordenadas de mundo (aplica raio morto e histerese). */
  setAim(x: number, y: number): void;
  setWeaponAmmo(slot: number, magazine: number, reserve: number): void;
  setDashCharges(charges: number): void;
  setFlasks(flasks: number): void;
  setCriticalEnabled(enabled: boolean): void;
  setPlayerInvulnerable(enabled: boolean): void;
  setWavesEnabled(enabled: boolean): void;
  /** Materializa um E001 de teste (sem aviso, fora das ondas). frozen=true desliga a IA. */
  spawnEnemy(x: number, y: number, options?: { health?: number; frozen?: boolean }): number | null;
  killEnemy(id: number): boolean;
  clearEnemies(): void;
  spawnCapsule(x: number, y: number): number | null;
}

export interface UltimoAndarQaHook {
  contractVersion: number;
  readonly seed: number;
  stepHz: number;
  getState(): GameSnapshot;
  getHudState(): HudSnapshot;
  getEvents(sinceIndex?: number): QaEventPage;
  commands: QaCommands;
}

declare global {
  interface Window {
    __ULTIMO_ANDAR__?: UltimoAndarQaHook;
  }
}

/**
 * Diferenças em relação à proposta de etapa1-hud.md §9 (T04 permite renomear; avisar T06):
 * - arena.phase: initial-delay → PRE_WAVE, active → WAVE, inter-wave → BETWEEN_WAVES, loot → LOOT.
 *   A onda cancelada pela morte ('stopped') aparece como WAVE; ondas desligadas pelo QA ('disabled') como PRE_WAVE.
 *   O valor bruto fica em GameSnapshot.wave.phase.
 * - shotRejected { reason: 'empty' | 'blocked' } só é emitido na borda de apertar o disparo, para não repetir a 60 Hz.
 * - shotBlockedByWall é emitido na transição para bloqueado (não a cada passo).
 * - reloadCancelled.reason e healInterrupted.reason incluem 'death'; healRejected.reason inclui 'state'
 *   (dash/cura já em curso, morto) e reloadRejected usa 'state' para dash/cura em curso.
 * - capsuleRejectedReserveFull é emitido uma vez por cápsula ao entrar no alcance com a reserva da ativa cheia,
 *   e de novo após trocar de arma ou sair e voltar ao alcance.
 * - damageTaken.attackName / playerDied.cause.attackName = 'Mordida' (nome proposto pela tela de morte de T04).
 * - playerDied.topDamageLast5s: janela de 5 s de tempo ativo (CONC 09, Morte e estatísticas); kills conta só E001 de onda.
 * - Campos extras: damageTaken.enemyId, capsuleCollected.{capsuleId, weaponId, reserve}, shotFired.{weaponId, …}.
 */
