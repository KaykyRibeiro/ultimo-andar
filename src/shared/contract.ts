// Contrato entre o jogo (src/game) e as camadas externas: HUD/menus (src/ui, WEB) e QA (tests/e2e).
// Somente tipos e constantes; nada aqui depende de Phaser.
//
// Dois retratos:
// - HudSnapshot: nomes de design/ui/etapa1-hud.md §9.1, lido pelo HUD a cada quadro.
// - GameSnapshot: estado completo da simulação (inimigos, projéteis, relógios), usado pelo QA.
// Eventos (GameEvent) usam os nomes de etapa1-hud.md §9.2, mais eventos extras de inimigo/cápsula.
// Diferenças em relação à proposta de T04 estão no comentário do fim do arquivo.
//
// Versão 2 (Etapa 2, T11): só acrescenta campos, eventos e comandos. Nenhum nome da versão 1 mudou de
// significado; weapons[] continua indexado pelo espaço (os espaços ocupados são sempre um prefixo 0…n−1).

export const CONTRACT_VERSION = 2;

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

/** 1 = fixture de regressão da Etapa 1; 2 = sobrevivência (padrão do jogo). */
export type StageId = 1 | 2;
export type LoadoutMode = 'normal' | 'lab';

/** Chaves de área/assinatura (etapa2.json/comparison/areaSources). */
export type WeaponAreaKind = 'single-target' | 'pierce-two-distinct-targets' | 'six-pellets-fifty-degree-fan';
/** Significado do dano por ativação (etapa2.json/comparison/damageMeaning). */
export type WeaponDamageMeaning = 'one-impact' | 'first-target-plus-sixty-percent-second' | 'sum-of-six-pellets';

export type WeaponLocationView = { kind: 'slot'; slotIndex: number } | { kind: 'ground'; position: Vec2 };

/**
 * Números da definição para o painel de comparação (etapa2.json/comparison/fields; design/ui/etapa2-inventario.md §6.2).
 * Sem DPS único: dano por ativação, intervalo, custo e assinatura ficam separados.
 */
export interface WeaponStats {
  damagePerActivation: number;
  damageMeaning: WeaponDamageMeaning;
  intervalSeconds: number;
  ammoCost: number;
  range: number;
  area: WeaponAreaKind;
  /** Efeitos extras: lista vazia = "nenhum" nesta fatia. */
  effects: string[];
  // --- detalhes da assinatura (valores da definição)
  projectiles: number;
  /** Abertura total do leque (W003: 50); 0 para projétil único. */
  fanDegrees: number;
  maxDistinctTargets: number;
  /** Dano de cada projétil antes de modificadores (W001: 20; W002: 48 no 1º alvo; W003: 9 por pellet). */
  damagePerProjectile: number;
  /** W002: 0,6 (28,8 no 2º alvo); 1 nas demais. */
  secondTargetMultiplier: number;
  /** Eficiência por carga (dano por ativação ÷ custo): a "troca de sinergia" desta fatia. */
  damagePerCharge: number;
}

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
  | 'pause'
  | 'interact';

/** Segundos finais em que a UI pode indicar expiração (etapa2.json/capsules|hearts/groundVisualWarningSeconds). */
export const PICKUP_EXPIRY_WARNING_SECONDS = 5;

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
  // --- v2
  instanceId: string;
  family: string;
  rarity: string;
  upgradeLevel: number;
  /** Nomes de exibição; lista vazia nesta etapa. */
  affixes: string[];
  stats: WeaponStats;
}

/** Arma no chão: etiqueta discreta e rótulo completo (nome, classe, elemento e comando). */
export interface HudGroundWeapon {
  pickupId: string;
  instanceId: string;
  definitionId: WeaponId;
  shortName: string;
  rarity: string;
  screen: Vec2;
  /** Unidades de mundo até os pés de P07. */
  distance: number;
  /** Instância completa com munição viva (nome, família, elemento, stats). */
  weapon: HudWeapon;
}

export interface HudCrate {
  id: string;
  screen: Vec2;
  opened: boolean;
}

export interface HudTimedPickup {
  id: number;
  screen: Vec2;
  /** Segundos de combate ativo restantes (congela em pausa, LOOT e morte). */
  remainingSeconds: number;
}

export type InteractionBlockedReason = 'dash' | 'heal' | 'dead' | 'paused';

export interface HudInteraction {
  /** Alvo único de E: arma no chão ou caixa fechada, a <= 32 dos pés com acesso livre (ordem do spec). */
  target: {
    kind: 'weapon' | 'crate';
    /** instanceId da arma ou da caixa. */
    id: string;
    screen: Vec2;
    /** Caixa do sprite do pickup (40 × 40, pivô em 20,32). */
    screenBounds: Rect;
    action: 'pickup' | 'compare' | 'open';
    /** Espaço que receberá a arma com espaço livre; null com inventário cheio ou caixa. */
    freeSlot: number | null;
    weapon: HudWeapon | null;
  } | null;
  /** E recusado agora (o jogo também emite interactionRejected na pressão). */
  blockedReason: InteractionBlockedReason | null;
  /** E ainda segurado após transação, cancelamento ou bloqueio: precisa soltar e apertar de novo. */
  requiresRelease: boolean;
  /** 0…1 em tempo de simulação (0,5 s). */
  hold: { active: boolean; progress: number };
  /** Painel de comparação (inventário cheio). Não pausa o jogo; slot travado; valores vivos. */
  comparison: { pickupId: string; slot: number; current: HudWeapon; incoming: HudWeapon } | null;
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
  /** v2 acrescenta id e remainingSeconds (aviso nos últimos 5 s). */
  capsules: Array<{ screen: Vec2; id: number; remainingSeconds: number }>;
  bindings: Record<BindingAction, string>;
  settings: HudSettings;
  // --- v2 (Etapa 2)
  /**
   * Os três espaços, índice = espaço, null = vazio. weapons[] (acima) mantém só os ocupados, que formam sempre
   * um prefixo 0…n−1 (recolher usa o menor vazio e a troca nunca esvazia espaço); por isso weapons[slot] segue válido.
   */
  slots: Array<HudWeapon | null>;
  groundWeapons: HudGroundWeapon[];
  crates: HudCrate[];
  hearts: HudTimedPickup[];
  interaction: HudInteraction;
}

// =====================================================================================
// Retrato completo (QA). Coordenadas de mundo.
// =====================================================================================

export interface WeaponView {
  slot: number;
  id: WeaponId;
  // --- v2: identidade da instância
  instanceId: string;
  family: string;
  element: string;
  rarity: string;
  upgradeLevel: number;
  affixes: unknown[];
  /** Instante absoluto de simulação em que a cadência libera (preservado ao trocar/largar). */
  nextActivationAt: number;
  // ---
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
  /** v2: referência da mira (Etapa 2: ombro lógico pés + (0, −25); Etapa 1: pés). */
  aimReference: Vec2;
  /** v2: origem do próximo disparo da arma ativa no setor atual (Etapa 2: cano medido; null = anchor ausente). */
  muzzle: Vec2 | null;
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
  // --- v2
  /** Tempo restante exato (passos inteiros restantes ÷ stepHz); use este, não lifetimeSeconds − ageSeconds. */
  remainingSeconds: number;
  /** ID estável: 'enemy-<id>', '<caixa>:<índice>' ou 'qa-<n>'. capsuleId (número) continua único e crescente. */
  key: string;
  source: 'enemy' | 'crate' | 'qa';
  enemyId: number | null;
  crateId: string | null;
  /** Primeiro tick em que pode ser coletada (caixa: tick do commit + 1). */
  collectableFromTick: number;
}

export interface HeartView {
  id: number;
  key: string;
  x: number;
  y: number;
  health: number;
  ageSeconds: number;
  lifetimeSeconds: number;
  /** Tempo restante exato (passos inteiros restantes ÷ stepHz). */
  remainingSeconds: number;
  enemyId: number | null;
}

export interface GroundWeaponView extends Omit<WeaponView, 'slot' | 'active' | 'reload' | 'reloadProgress'> {
  pickupId: string;
  x: number;
  y: number;
}

export interface CrateView {
  instanceId: string;
  x: number;
  y: number;
  opened: boolean;
  /** IDs das seis cápsulas criadas na abertura (vazio enquanto fechada). */
  capsuleIds: number[];
}

export interface InteractionView {
  target: { kind: 'weapon' | 'crate'; id: string; pickupId: string | null; x: number; y: number; distance: number } | null;
  comparison: {
    pickupId: string;
    /** Instância no chão (entrada). */
    instanceId: string;
    /** Espaço travado na abertura; a arma dele é a que sai. */
    slot: number;
    openedAt: number;
  } | null;
  /** E segurado (nível) visto no último passo. */
  held: boolean;
  /** Pressão consumida (transação, cancelamento ou bloqueio) com E ainda segurado. */
  requiresRelease: boolean;
  holdActive: boolean;
  /** Início do hold em tempo de simulação, ou null. */
  holdStartedAt: number | null;
  holdProgress: number;
  holdSeconds: number;
}

export interface PoolView {
  capacity: number;
  live: number;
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
  // --- v2 (Etapa 2)
  stage: StageId;
  loadout: LoadoutMode;
  slotCount: number;
  /** Todos os espaços, null = vazio. */
  slots: Array<WeaponView | null>;
  groundWeapons: GroundWeaponView[];
  crates: CrateView[];
  hearts: HeartView[];
  interaction: InteractionView;
  capsulePool: PoolView;
  heartPool: PoolView;
}

// =====================================================================================
// Eventos (etapa1-hud.md §9.2 + extras). Entregues em ordem, por passo de simulação.
// =====================================================================================

/** 'weapon-transfer' (v2): recolher com auto-equipar ou confirmar substituição. */
export type ReloadCancelReason = 'weapon-switch' | 'dash' | 'death' | 'heal-start' | 'weapon-transfer';
/** 'no-target' é extra em relação à T10 (pressão sem alvo ao alcance). */
export type InteractRejectReason = 'dash' | 'heal' | 'dead' | 'paused' | 'requiresRelease' | 'no-target';
export type ComparisonCancelReason =
  | 'target-invalid'
  | 'out-of-range'
  | 'line-of-sight-lost'
  | 'active-slot-change'
  | 'dash-start'
  | 'heal-start'
  | 'pause'
  | 'death'
  | 'escape';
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
  | {
      type: 'capsuleSpawned';
      capsuleId: number;
      enemyId: number | null;
      x: number;
      y: number;
      // --- v2
      /** ID estável: 'enemy-<id>', '<caixa>:<índice>' ou 'qa-<n>'. */
      key: string;
      source: 'enemy' | 'crate' | 'qa';
      crateId: string | null;
    }
  /** Só por idade de combate ativo (v2: nunca por falta de espaço no pool). */
  | { type: 'capsuleExpired'; capsuleId: number }
  // --- v2 (Etapa 2; nomes de design/ui/etapa2-inventario.md §11.2)
  /** 1/2/3 num espaço vazio: ativa não muda, nada é criado. */
  | { type: 'emptySlotSelected'; slot: number }
  /** E rejeitado sem fila (dash, cura, morte) ou sem alvo ao alcance. */
  | { type: 'interactionRejected'; reason: InteractRejectReason }
  | { type: 'comparisonOpened'; pickupId: string; slot: number; instanceId: string }
  | { type: 'comparisonCancelled'; reason: ComparisonCancelReason; pickupId: string }
  /** Hold de E começou a contar (abertura da comparação ou nova pressão com o painel aberto). */
  | { type: 'interactionHoldStarted'; pickupId: string }
  /** Soltou E antes de 0,5 s: progresso zerado, painel mantido. */
  | { type: 'interactionHoldReleased'; pickupId: string; progress: number }
  /** Recolhida para espaço livre (auto-equipada). */
  | { type: 'weaponPickedUp'; slot: number; instanceId: string; definitionId: WeaponId; pickupId: string }
  /** Substituição confirmada: a ativa vai ao chão no ponto do pickup recebido. */
  | {
      type: 'weaponReplaced';
      slot: number;
      pickedInstanceId: string;
      pickedDefinitionId: WeaponId;
      droppedInstanceId: string;
      droppedDefinitionId: WeaponId;
      droppedPickupId: string;
      position: Vec2;
    }
  | { type: 'crateOpened'; crateId: string; x: number; y: number; capsuleIds: number[]; capsuleKeys: string[] }
  | { type: 'heartSpawned'; heartId: number; enemyId: number | null; x: number; y: number }
  | { type: 'heartCollected'; heartId: number; healed: number; health: number }
  /** Vida cheia ao alcance: o coração fica no chão (uma vez por entrada no alcance). */
  | { type: 'heartRejectedFullHealth'; heartId: number }
  | { type: 'heartExpired'; heartId: number }
  /** Pool autoritativo cresceu (×2); nenhum item é descartado. */
  | { type: 'pickupPoolGrown'; pool: 'capsule' | 'heart'; capacity: number }
  /** Recurso inválido (ex.: anchor de cano ausente): a ação é rejeitada, sem fallback silencioso. */
  | { type: 'assetError'; resource: string; detail: string };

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
  /** Recria o estado inicial com a mesma seed (ou a informada). v2: options troca etapa/loadout no reinício. */
  restart(seed?: number, options?: RestartOptions): void;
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
  /** v2. Padrão 2 (sobrevivência). 1 = fixture de regressão da Etapa 1 (três armas, origem antiga do tiro). */
  stage?: StageId;
  /** v2. Somente Etapa 2: 'lab' = três armas (fixture de QA). Padrão 'normal' (só W001). */
  loadout?: LoadoutMode;
}

/** v2: opções aplicadas somente num reinício completo (nunca alternam armas no meio da tentativa). */
export interface RestartOptions {
  stage?: StageId;
  loadout?: LoadoutMode;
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
  | 'weapon-prev'
  /** v2: borda de pressão de E (o nível segurado vem de setInteractHeld / tecla). */
  | 'interact';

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

export interface QaSpawnWeaponOptions {
  definitionId: WeaponId;
  /** Padrão: munição inicial da ficha. Fora de [0, capacidade] ou não inteira = rejeitado (null). */
  magazine?: number;
  reserve?: number;
  /** Afixos opacos (fixture de preservação; sem efeito). */
  affixes?: unknown[];
  /** Padrão: 'qa-w<n>'. Repetido na tentativa = rejeitado. */
  instanceId?: string;
}

export interface QaCommands {
  /** Reinício explícito; ajustes de teste (crítico, invulnerável, ondas) voltam ao padrão. v2: options = etapa/loadout. */
  restart(seed?: number, options?: RestartOptions): GameSnapshot;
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
  // --- v2 (Etapa 2)
  /** Arma no chão (instância nova). Retorna instanceId ou null (posição/munição/ID inválidos). */
  spawnWeapon(x: number, y: number, options: QaSpawnWeaponOptions): string | null;
  /** Caixa fechada de seis cápsulas. Retorna o ID ou null. */
  spawnCrate(x: number, y: number, options?: { instanceId?: string }): string | null;
  /** Coração de 10 de vida. Retorna o ID ou null. */
  spawnHeart(x: number, y: number): number | null;
  /** Toque em E: uma borda de pressão no próximo passo, sem manter segurado. */
  interact(): void;
  /** Nível de E segurado. false → true também gera a borda de pressão (como a tecla real). */
  setInteractHeld(held: boolean): void;
  /** Avança ceil(segundos × stepHz) passos fixos (mesma regra de pausa de step). */
  advanceTime(seconds: number, force?: boolean): GameSnapshot;
  /** Próximas rolagens da stream loot-heart (valores em [0,1)); vazia = volta à stream determinística. */
  setNextHeartRolls(values: number[]): void;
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
 * Etapa 2 (v2), resumo para WEB/QA (detalhes em src/game/README.md):
 * - Início normal só com W001; weapons[] lista os espaços ocupados (sempre prefixo), slots[] inclui os vazios.
 * - E: 'interact' (borda) + nível segurado. Espaço livre recolhe na pressão; inventário cheio abre comparação e
 *   o hold de 0,5 s de simulação confirma uma vez. Pausa, dash, Q, morte, troca de espaço, alcance e visão cancelam.
 * - Mira da Etapa 2 medida do ombro (player.aimReference); shotFired.muzzle = cano medido (D-019).
 *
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

/**
 * Diferenças da v2 em relação à proposta de design/ui/etapa2-inventario.md §11 (T10; avisar T12):
 * - HudSnapshot.weapons NÃO ganhou null: continua só com os espaços ocupados, que são sempre o prefixo 0…n−1,
 *   então weapons[slot] segue válido para o código atual do WEB. A lista com null para vazio é slots[] (comprimento 3).
 * - capsuleId continua número (único e crescente). O ID estável em texto é CapsuleView.key / capsuleSpawned.key
 *   ('supply-01:0'…'supply-01:5', 'enemy-<id>', 'qa-<n>'); crateOpened traz capsuleIds (número) e capsuleKeys (texto).
 * - HudCapsule ganhou id e remainingSeconds, sem remover screen. HudGroundWeapon ganhou weapon (HudWeapon vivo).
 * - HudWeapon.stats acrescenta detalhes da assinatura (projectiles, fanDegrees, maxDistinctTargets, damagePerProjectile,
 *   secondTargetMultiplier) e damagePerCharge (troca de eficiência por carga); effects é [] nesta fatia.
 * - Eventos com os nomes da T10. Extras: comparisonOpened.instanceId, comparisonCancelled.pickupId,
 *   weaponReplaced.{pickedDefinitionId, droppedDefinitionId}, interactionRejected.reason 'no-target' (pressão sem alvo),
 *   pickupPoolGrown e assetError. weaponPickedUp é seguido de weaponSwitched (a ativa muda para o espaço novo).
 * - comparisonCancelled 'escape' só sai quando o Esc do próprio jogo pausa (escapeTogglesPause); handle.pause() dá 'pause'.
 * - heartRejectedFullHealth: uma vez por entrada no alcance (como capsuleRejectedReserveFull).
 * - interactionRejected 'paused' e 'requiresRelease' existem no tipo, mas não são emitidos: pausado não há passo,
 *   e uma pressão nova só existe depois de soltar (repetição automática do teclado é ignorada).
 */
