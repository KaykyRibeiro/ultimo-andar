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
// Versão 3 (Etapa 3, T18): também só acrescenta (stage 3, fluxo da tentativa, salas, E002, B001, moedas,
// pontuação). Uniões só foram alargadas; stage 1 e stage 2 continuam produzindo exatamente o que produziam.

export const CONTRACT_VERSION = 3;

export type WeaponId = 'W001' | 'W002' | 'W003';

export type EnemyStateName =
  | 'SPAWN_WARNING'
  | 'IDLE'
  | 'CHASE'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'RECOVERY'
  | 'REPOSITION'
  | 'DEAD'
  // --- v3: E002 (Morcego de Duto)
  | 'APPROACH'
  | 'DIVE'
  | 'LANDED';

/** running: simulação avançando; paused: congelada; dead: P07 morreu, aguarda reinício explícito. */
export type GamePhase = 'running' | 'paused' | 'dead';

/**
 * initial-delay: antes da primeira onda; active: onda em curso; inter-wave: espera entre ondas;
 * loot: última onda limpa (cápsulas param de expirar); stopped: cancelada pela morte; disabled: desligada pelo QA.
 */
export type WavePhase = 'initial-delay' | 'active' | 'inter-wave' | 'loot' | 'stopped' | 'disabled';

export type ReloadPhase = 'none' | 'waiting-cadence' | 'reloading';

/** 1 = fixture de regressão da Etapa 1; 2 = sobrevivência (padrão do jogo); 3 = ciclo (v3). */
export type StageId = 1 | 2 | 3;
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
  // --- v3 (Etapa 3): ausente nas Etapas 1–2
  run?: HudRun;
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
  // --- v3
  kind: EnemyKind;
  /** Sala dona (Etapa 3); vazio nas Etapas 1–2. */
  roomId: string;
  /** E002 em TELEGRAPH/DIVE: trajetória anunciada (origem e fim já resolvido contra sólidos). */
  diveLine: { from: Vec2; to: Vec2 } | null;
}

export type EnemyKind = 'E001' | 'E002';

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
  source: 'enemy' | 'crate' | 'qa' | 'boss';
  enemyId: number | null;
  crateId: string | null;
  /** Primeiro tick em que pode ser coletada (caixa: tick do commit + 1). */
  collectableFromTick: number;
  /** v3: sala dona (vazio nas Etapas 1–2). Só a sala ativa coleta; todas envelhecem pelo relógio do andar. */
  roomId: string;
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
  /** v3 */
  roomId: string;
}

export interface GroundWeaponView extends Omit<WeaponView, 'slot' | 'active' | 'reload' | 'reloadProgress'> {
  pickupId: string;
  x: number;
  y: number;
  /** v3 */
  roomId: string;
}

export interface CrateView {
  instanceId: string;
  x: number;
  y: number;
  opened: boolean;
  /** IDs das seis cápsulas criadas na abertura (vazio enquanto fechada). */
  capsuleIds: number[];
  // --- v3
  roomId: string;
  /** Caixa de B001 por limiar: false até a vida do boss cruzar o limiar. */
  unlocked: boolean;
  /** Lote fixo (6 nas caixas de rota; 12 nas de B001). */
  capsules: number;
}

/** v3: alvos de E além de arma/caixa (spec-ciclo.md, ordem de desempate). */
export type InteractionTargetKind = 'weapon' | 'crate' | 'container' | 'terminal' | 'door' | 'return';

export interface InteractionView {
  /** v3 alarga kind (InteractionTargetKind); nas Etapas 1–2 continua só 'weapon' | 'crate'. */
  target: { kind: InteractionTargetKind; id: string; pickupId: string | null; x: number; y: number; distance: number } | null;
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
  // --- v3 (Etapa 3): ausente nas Etapas 1–2
  run?: RunView;
}

// =====================================================================================
// v3 — Etapa 3: fluxo da tentativa, salas, B001, moedas e pontuação (design/etapa3/spec-ciclo.md)
// =====================================================================================

export type FlowState = 'MENU' | 'CABINE' | 'ENTRADA' | 'EXPLORACAO' | 'BOSS' | 'SAQUE' | 'RETORNO' | 'MORTE' | 'FIM_FATIA';
export type ConfirmationKind = 'enter-arena' | 'return' | 'depart';
export type RoomEncounterPhase = 'none' | 'idle' | 'entry-delay' | 'active' | 'between-waves' | 'cleared';
export type WirePhase = 'warning' | 'active' | 'rest' | 'off';
export type BossStateName =
  | 'INTRO'
  | 'APPROACH'
  | 'PREPARE_A'
  | 'SWING_A'
  | 'ARM_PINNED'
  | 'FOLLOW_THROUGH'
  | 'PREPARE_B'
  | 'THROW_B'
  | 'RECOVERY'
  | 'WAIT'
  | 'PHASE_TRANSITION'
  | 'DEAD';

export interface PendingTransitionView {
  id: string;
  from: FlowState;
  to: FlowState;
  event: string;
  requestedTick: number;
}

export interface ConfirmationView {
  id: string;
  kind: ConfirmationKind;
  /** Ex.: itens que ficarão no chão ao retornar. */
  warning: string | null;
}

export interface WireView {
  id: string;
  rect: Rect;
  phase: WirePhase;
  /** 0…1 dentro da fase atual. */
  progress: number;
}

export interface DoorView {
  id: string;
  port: 'W' | 'E' | 'N' | 'S';
  /** Sala de destino (ou 'CABINE'/'RETORNO' para as portas especiais). */
  to: string;
  locked: boolean;
  /** normal: troca de sala numa pressão; arena/exit exigem confirmação. */
  kind: 'normal' | 'arena' | 'exit';
  anchor: Vec2;
  opening: Rect;
}

export interface RoomView {
  roomId: string;
  role: 'entry' | 'mandatory' | 'optional' | 'boss' | 'cabin';
  templateId: string;
  transform: 'identity' | 'mirror-y';
  visited: boolean;
  objective: string;
  objectiveComplete: boolean;
  doorsLocked: boolean;
  encounter: {
    phase: RoomEncounterPhase;
    /** 1-based; 0 antes da primeira onda. */
    waveIndex: number;
    totalWaves: number;
    pendingEmissions: number;
    spawnWarnings: number;
    alive: number;
    /** Emissões materializadas (finitas; nunca renovadas). */
    materialized: number;
    killed: number;
    budget: number;
  };
}

export interface CoinView {
  id: number;
  key: string;
  roomId: string;
  x: number;
  y: number;
  value: number;
  remainingSeconds: number;
  lifetimeSeconds: number;
}

export interface BossAttackView {
  kind: 'A' | 'B';
  attackId: number;
  /** telegraph: preparação; active: execução. */
  stage: 'telegraph' | 'active';
  origin: Vec2;
  directionDeg: number;
  /** A: raio e abertura do cone. B: comprimento da linha. */
  radius: number;
  coneDegrees: number;
}

export interface BossView {
  instanceId: string;
  x: number;
  y: number;
  radius: number;
  health: number;
  maxHealth: number;
  state: BossStateName;
  phase: 1 | 2;
  pendingPhase: boolean;
  armor: number;
  stateProgress: number;
  facing: number;
  attack: BossAttackView | null;
  armPinPoint: Vec2 | null;
  residual: { origin: Vec2; directionDeg: number; radius: number; coneDegrees: number; remainingSeconds: number } | null;
  falseDoors: Rect[];
  key: { id: number; x: number; y: number; angleDeg: number; radius: number } | null;
  reinforcements: { issued: number; alive: number; queued: number; simultaneousCap: number; lifetimeCap: number; batchesTriggered: number };
  defeated: boolean;
}

export interface ScoreView {
  version: string;
  /** "neste dispositivo" (regra candidata; sem ranking global). */
  label: string;
  total: number;
  saturated: boolean;
  streak: number;
  /** Multiplicador atual × 10 (inteiro): 10 + min(10, streak). */
  multiplierTenths: number;
  kills: number;
  bossPoints: number;
  optionalPoints: number;
  settlementPoints: number;
  noDamageBonus: number;
  /** Perdeu vida por fio ou inimigo neste andar (golpe bloqueado não conta). */
  damagedThisFloor: boolean;
  accuracy: { activations: number; activationsWithHit: number };
}

export interface DeathSummary {
  runId: string;
  floor: number;
  environmentName: string;
  bossPresent: boolean;
  bossName: string | null;
  /** Boss e P07 mortos no mesmo passo: derrota registrada, sem recompensa (UI §7.1). */
  bossDefeatedSameStep: boolean;
  /** Andar sem perda de vida até a morte. */
  noDamage: boolean;
  cause: DeathCause | null;
  topDamageLast5s: DamageContributor | null;
  rootSeed: number;
  activeSeconds: number;
  score: number;
  scoreLabel: string;
  roomId: string;
  build: Array<{ slot: number; instanceId: string; definitionId: WeaponId; magazine: number; reserve: number } | null>;
  coins: number;
  coinsCollected: number;
  coinsLostOnGround: number;
  capsulesCollected: number;
  capsulesLostOnGround: number;
  kills: number;
}

export interface CabinVisitView {
  visitId: string;
  preparingFloor: number;
  visitIndex: number;
  environmentId: string;
  hintId: string;
  hintText: string;
  /** Cabine do andar 2: prévia de encerramento; compra e venda desativadas (D-022). */
  readOnly: boolean;
  sliceEndMessage: string | null;
  // --- T19
  /** markHintShown já registrou a previsão (compras só depois, U45). */
  hintShown: boolean;
  /** Primeira visita ao ambiente: símbolo adicional do fio. */
  firstEncounterSymbol: 'wire' | null;
  refreshIndex: number;
  offers: OfferView[];
  services: Record<ServiceKind, { price: number; remaining: number; blockedReason: TransactionRejectReason | null }>;
  /** Armas descartadas no chão da cabine (recolher grátis até a saída; não se vendem do chão). */
  discardedWeaponIds: string[];
  sellQuotes: SellQuoteView[];
  departureWarnings: Array<{ id: string; kind: 'no-weapon' | 'discarded-weapons' | 'hint-not-shown' }>;
  nextFloorPlanId: string;
}

export type ServiceKind = 'ammo' | 'flask' | 'bandage' | 'refresh';

export interface OfferView {
  offerId: string;
  slotIndex: number;
  definitionId: WeaponId;
  /** ID reservado da instância criada pela compra (estável no reload). */
  instanceId: string;
  price: number;
  purchased: boolean;
  /** Motivo pelo qual a compra seria recusada agora (avaliação sem efeito); null = disponível. Com três armas: 'replace-slot-required'. */
  blockedReason: TransactionRejectReason | null;
}

export interface SellQuoteView {
  slot: number;
  instanceId: string;
  definitionId: WeaponId;
  value: number;
  origin: 'initial' | 'found' | 'purchased' | 'qa';
  pricePaid: number | null;
  blockedReason: TransactionRejectReason | null;
}

// --- T19: transações econômicas (spec-ciclo.md, "Transações")

export type EconomicTxKind = 'buy-weapon' | 'sell-weapon' | 'buy-ammo' | 'buy-flask' | 'bandage' | 'refresh' | 'pickup-discard';
/** Tipos do ledger: os econômicos + os do sistema (recompensa, liquidação, fim da fatia). */
export type LedgerKind = EconomicTxKind | 'reward' | 'return-settlement' | 'finish-slice';

/**
 * Pedido de transação. A UI cria o id (único na tentativa) e manda a revisão que viu. Mesmo id + mesmo corpo
 * devolve o resultado original sem efeito novo; mesmo id com outro corpo é 'id-conflict'.
 */
export interface TransactionRequest {
  id: string;
  kind: EconomicTxKind;
  expectedRevision: number;
  visitId: string;
  offerId?: string;
  /** Compra/recolha com três armas: espaço substituído (a antiga vai ao chão da cabine). */
  replaceSlot?: number;
  slot?: number;
  instanceId?: string;
  pickupId?: string;
}

export type TransactionRejectReason =
  | 'invalid-request'
  | 'id-conflict'
  | 'stale-revision'
  | 'state'
  | 'visit-mismatch'
  | 'preview-readonly'
  | 'hint-not-shown'
  | 'offer-unavailable'
  | 'insufficient-coins'
  | 'replace-slot-required'
  | 'invalid-slot'
  | 'no-uses-left'
  | 'reserve-space'
  | 'flasks-full'
  | 'full-health'
  | 'no-weapon'
  | 'not-found'
  | 'ledger-full';

export interface TransactionEffects {
  coinsDelta: number;
  coinsAfter: number;
  createdInstanceIds: string[];
  removedInstanceIds: string[];
  discardedInstanceIds: string[];
  equippedSlot: number | null;
  charges: number;
  flasks: number;
  health: number;
  offerIds: string[];
}

export interface TransactionResult {
  txId: string;
  kind: LedgerKind;
  status: 'committed' | 'rejected';
  reason: TransactionRejectReason | null;
  /** true quando o mesmo id + corpo já estava no ledger: nada foi aplicado de novo. */
  repeated: boolean;
  expectedRevision: number;
  appliedRevision: number | null;
  /** Revisão econômica depois da chamada. */
  revision: number;
  effects: TransactionEffects | null;
}

export interface RunView {
  runId: string;
  rootSeed: number;
  contentVersion: string;
  /** T19: revisão econômica (cresce 1 por transação aplicada, inclusive recompensa/liquidação/fim). */
  revision: number;
  /** T19: pedido de gravação (spec "Frequência e janela aceita"); o WEB grava e chama markSaved(). */
  save: { immediateReason: string | null; dirtySinceTick: number | null; lastSavedTick: number | null };
  flowState: FlowState;
  previousState: FlowState | null;
  floor: number;
  pendingTransition: PendingTransitionView | null;
  autoAckTransitions: boolean;
  confirmation: ConfirmationView | null;
  map: { id: string; variant: string; attempt: number; fallback: boolean; attemptsTried: number } | null;
  activeRoomId: string;
  rooms: RoomView[];
  doors: DoorView[];
  wires: WireView[];
  terminal: { roomId: string; x: number; y: number; active: boolean; used: boolean } | null;
  container: { id: string; roomId: string; x: number; y: number; unlocked: boolean; opened: boolean } | null;
  coins: number;
  coinPickups: CoinView[];
  boss: BossView | null;
  /** SAQUE: coleta/E liberadas a partir deste tick (1 s após a entrada). */
  lootUnlockTick: number | null;
  rewardIds: string[];
  score: ScoreView;
  /** Relógio de combate ativo do andar (pickups expiram por ele). */
  activeCombatSeconds: number;
  death: DeathSummary | null;
  visit: CabinVisitView | null;
  sliceEnd: { message: string; summaryCommitted: boolean } | null;
}

export type ObjectivePhase = 'sealed' | 'wave' | 'between-waves' | 'terminal' | 'complete' | null;

/** v3: projeção da tentativa para o HUD (ausente nas Etapas 1–2). */
export interface HudRun {
  flowState: FlowState;
  floor: number;
  environmentId: string;
  environmentName: string;
  roomId: string;
  /** Texto proposto do objetivo (a UI pode montar o seu a partir de objectiveKind/objectivePhase). */
  objective: string;
  objectiveKind: string | null;
  objectivePhase: ObjectivePhase;
  objectiveComplete: boolean;
  /** Lado da saída de R0 (seta do objetivo). */
  exitSide: 'N' | 'S' | 'E' | 'W' | null;
  coins: number;
  boss: {
    name: string;
    affinity: string;
    health: number;
    maxHealth: number;
    phase: 1 | 2;
    state: BossStateName;
    phaseThresholdFraction: number;
    /** Armadura 0 (ARM_PINNED/FOLLOW_THROUGH/RECOVERY). */
    armorOpen: boolean;
    supplyThresholds: Array<{ id: string; fraction: number; unlocked: boolean }>;
  } | null;
  /** SAQUE: o que fica no chão da sala ao retornar (diálogo de retorno). */
  leftBehind: { capsules: number; coins: number; weapons: Array<{ name: string; rarity: string }> } | null;
  confirmation: ConfirmationView | null;
  /** E e coleta bloqueadas no primeiro segundo de SAQUE. */
  lootLockedSeconds: number;
  interactionTarget: { kind: InteractionTargetKind; id: string; screen: Vec2 } | null;
  score: { total: number; label: string; multiplierTenths: number };
  death: DeathSummary | null;
  visit: CabinVisitView | null;
  /** T19: cabine no formato da UI (design/ui/etapa3-ciclo.md §15.1), só em CABINE. */
  cabin: HudCabin | null;
}

/** T19: dados da cabine para o balcão (UI §15.1 CabinView). pendingTx e textos de diálogo ficam com o WEB. */
export interface HudCabin {
  visitId: string;
  preparingFloor: number;
  preview: boolean;
  revision: number;
  coins: number;
  hint: { hintId: string; text: string; firstEncounterSymbol: 'wire' | null; shown: boolean };
  closingNotice: string | null;
  freeSlot: number | null;
  offers: Array<{ offerId: string; weapon: HudWeapon; price: number; available: boolean; blockedReason: TransactionRejectReason | null }>;
  services: Record<
    ServiceKind,
    { price: number; remaining: number; blockedReason: TransactionRejectReason | null; target?: { slot: number; reserve: number; reserveCapacity: number } }
  >;
  sellQuotes: Array<{ slot: number; instanceId: string; value: number; origin: SellQuoteView['origin']; pricePaid: number | null; blockedReason: TransactionRejectReason | null }>;
  floorWeapons: Array<{ pickupId: string; weapon: HudWeapon }>;
  departureWarnings: CabinVisitView['departureWarnings'];
}

/**
 * T19: retrato serializável da tentativa (lista permitida em src/game/core/persistence.ts). O envelope (checksum,
 * staging, backup, marcador terminal) é do WEB; RunEnvelope descreve os campos.
 */
export type RunPayload = Record<string, unknown>;
export type RunStatus = 'active' | 'dead' | 'completed-slice' | 'abandoned';

export interface RunEnvelope {
  schemaVersion: number;
  contentVersion: string;
  scoreVersion: string;
  runId: string;
  revision: number;
  status: RunStatus;
  payload: RunPayload;
  checksum?: string;
}

export interface RestoreResult {
  ok: boolean;
  errors: string[];
}

export interface QaGenerateMapResult {
  ok: boolean;
  error: string | null;
  attemptsTried: number;
  failures: Array<{ attempt: number; errors: string[] }>;
  map: QaMapListing | null;
}

export interface QaMapListing {
  id: string;
  variant: string;
  attempt: number;
  fallback: boolean;
  rooms: Array<{
    roomId: string;
    templateId: string;
    transform: 'identity' | 'mirror-y';
    ports: Array<'W' | 'E' | 'N' | 'S'>;
    objective: string;
    budget: number;
    waves: Array<{ E001: number; E002: number; emissionIds: string[] }>;
  }>;
  edges: Array<{ from: string; port: 'W' | 'E' | 'N' | 'S'; to: string; toPort: 'W' | 'E' | 'N' | 'S' }>;
}

export interface QaValidationReport {
  ok: boolean;
  checks: Record<string, boolean>;
  errors: string[];
}

// =====================================================================================
// Eventos (etapa1-hud.md §9.2 + extras). Entregues em ordem, por passo de simulação.
// =====================================================================================

/** 'weapon-transfer' (v2): recolher com auto-equipar ou confirmar substituição. */
export type ReloadCancelReason = 'weapon-switch' | 'dash' | 'death' | 'heal-start' | 'weapon-transfer';
/** 'no-target' é extra em relação à T10 (pressão sem alvo ao alcance). */
/**
 * v3 (nomes de design/ui/etapa3-ciclo.md §5.4): 'locked' (porta de sala em combate / retorno travado),
 * 'objective-pending' (arena, terminal ou recipiente antes do objetivo), 'loot-locked' (primeiro segundo de SAQUE),
 * 'state' (estado do fluxo sem E).
 */
export type InteractRejectReason =
  | 'dash'
  | 'heal'
  | 'dead'
  | 'paused'
  | 'requiresRelease'
  | 'no-target'
  | 'locked'
  | 'objective-pending'
  | 'loot-locked'
  | 'state';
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
  /** v3 (D-022): rótulo da causa vindo do dado do jogo (a UI não inventa nomes). Igual a attackName. */
  label?: string;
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
      source: 'enemy' | 'crate' | 'qa' | 'boss';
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
  | { type: 'assetError'; resource: string; detail: string }
  // --- v3 (Etapa 3)
  | { type: 'flowTransitionRequested'; transitionId: string; from: FlowState; to: FlowState; event: string }
  /** Outra transição já pendente, estado incompatível ou P07 morta. */
  | { type: 'flowTransitionRejected'; to: FlowState; event: string; reason: 'pending' | 'state' | 'dead' | 'map-error' }
  | { type: 'flowStateChanged'; transitionId: string; from: FlowState; to: FlowState; event: string }
  | { type: 'confirmationOpened'; confirmationId: string; kind: ConfirmationKind; warning: string | null }
  | { type: 'confirmationCancelled'; confirmationId: string; kind: ConfirmationKind; reason: 'cancel' | 'death' | 'state' }
  | { type: 'confirmationAccepted'; confirmationId: string; kind: ConfirmationKind }
  | { type: 'mapGenerated'; mapId: string; attempt: number; fallback: boolean; attemptsTried: number }
  | { type: 'mapGenerationFailed'; error: string }
  | { type: 'roomEntered'; roomId: string; fromRoomId: string | null; port: string | null }
  | { type: 'roomDoorsLocked'; roomId: string }
  | { type: 'roomDoorsUnlocked'; roomId: string }
  | { type: 'doorRejected'; doorId: string; reason: 'locked' | 'arena-unavailable' | 'combat' }
  | { type: 'roomWaveStarted'; roomId: string; waveIndex: number; emissions: number }
  | { type: 'roomWaveCleared'; roomId: string; waveIndex: number }
  | { type: 'roomObjectiveCompleted'; roomId: string; objective: string }
  | { type: 'terminalActivated'; roomId: string }
  | { type: 'terminalRejected'; reason: 'waves-pending' | 'used' }
  | { type: 'weaponContainerOpened'; containerId: string; instanceId: string; definitionId: WeaponId; position: Vec2 }
  | { type: 'weaponContainerRejected'; containerId: string; reason: 'locked' | 'opened' }
  | { type: 'coinSpawned'; coinId: number; key: string; value: number; x: number; y: number }
  | { type: 'coinCollected'; coinId: number; value: number; coins: number }
  | { type: 'coinExpired'; coinId: number }
  | { type: 'bossSpawned'; instanceId: string; x: number; y: number; health: number }
  | { type: 'bossStateChanged'; from: BossStateName; to: BossStateName; phase: 1 | 2; attackId: number }
  | { type: 'bossDamaged'; amount: number; health: number; armor: number; projectileId: number; activationId: number; critical: boolean }
  | { type: 'bossPhaseChanged'; phase: 1 | 2 }
  | { type: 'bossAttackFailed'; attackId: number; reason: 'key-blocked' }
  | { type: 'bossReinforcementsQueued'; thresholdFraction: number; queued: number }
  | { type: 'bossCrateUnlocked'; crateId: string; health: number }
  | { type: 'bossDefeated'; playerAlive: boolean; rewarded: boolean; retiredEnemies: number }
  | { type: 'rewardGranted'; rewardId: string; capsules: number; coins: number; hearts: number; weaponInstanceId: string | null }
  /** Mesmo rewardId de novo: nada é concedido outra vez. */
  | { type: 'rewardRepeatIgnored'; rewardId: string }
  | { type: 'lootUnlocked' }
  | { type: 'floorSettled'; settlementId: string; floorPoints: number; noDamageBonus: number; discardedWeapons: number }
  | { type: 'scoreChanged'; total: number; delta: number; reason: 'kill' | 'boss' | 'optional' | 'settlement' | 'no-damage' }
  | { type: 'runDied'; summary: DeathSummary }
  /** D-022: nova tentativa com outra viva grava a anterior como terminal 'abandoned' (sem resumo de morte). */
  | { type: 'runAbandoned'; runId: string; flowState: FlowState; floor: number; score: number }
  // --- T19
  | { type: 'transactionCommitted'; txId: string; kind: LedgerKind; revision: number; coins: number }
  | { type: 'transactionRejected'; txId: string; kind: EconomicTxKind; reason: TransactionRejectReason }
  | { type: 'hintShown'; visitId: string; hintId: string }
  /** Gravação imediata pedida (spec: economia, transição, morte, fase do boss, caixa, coleta, objetivo, morte elegível). */
  | { type: 'saveRequested'; reason: string }
  | { type: 'runRestored'; runId: string; revision: number; flowState: FlowState }
  | { type: 'sliceCompleted'; message: string; score: number };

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
  // --- v3 (Etapa 3)
  /** Confirma a confirmação aberta (arena, retorno, saída da cabine). Vale com o jogo pausado. */
  confirm(): void;
  cancelConfirmation(): void;
  /** Nova tentativa do ciclo (seed aleatória local se omitida). Uma tentativa viva vira 'abandoned'. */
  newRun(seed?: number): void;
  /** Cabine só pelo balcão (D-022): abre a confirmação de saída / confirma a saída da visita. */
  requestDeparture(): boolean;
  confirmDeparture(visitId?: string): boolean;
  confirmArenaEntry(): boolean;
  confirmReturn(): boolean;
  // --- T19 (economia e persistência; o armazenamento é do WEB)
  applyTransaction(request: TransactionRequest): TransactionResult;
  /** Avalia sem aplicar (mesmas regras; nunca muda estado). */
  previewTransaction(request: TransactionRequest): TransactionResult;
  markHintShown(visitId: string, hintId: string): boolean;
  serializeRun(): RunEnvelope | null;
  validateRun(envelope: RunEnvelope): RestoreResult;
  /** Restaura a tentativa (começa pausada; entrada/hold/comparação limpos). Recusa sem mudar nada se inválido. */
  restoreRun(envelope: RunEnvelope): RestoreResult;
  /** O WEB confirma o commit; limpa o pedido de gravação. */
  markSaved(): void;
  // --- T20b
  /**
   * Ação de borda (mesmos nomes de QaAction: 'reload', 'dash', 'heal', 'weapon-1'…'weapon-3', 'weapon-next',
   * 'weapon-prev', 'interact', 'confirm', 'cancel') para o próximo passo, como uma tecla. As regras de estado são
   * as do teclado (ex.: dash recusado na cabine, R sem reserva recusado). Pausado ou nome desconhecido: descartada
   * e retorna false.
   */
  action(name: QaAction): boolean;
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
  | 'interact'
  /** v3: confirma / cancela a confirmação aberta (arena, retorno, saída da cabine). */
  | 'confirm'
  | 'cancel';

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
  spawnEnemy(x: number, y: number, options?: { health?: number; frozen?: boolean; kind?: EnemyKind }): number | null;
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
  // --- v3 (Etapa 3; sem efeito fora do stage 3, salvo generateMap/validateMap)
  /** Nova tentativa do ciclo (stage 3) com a seed informada ou uma aleatória local. */
  newRun(seed?: number): GameSnapshot;
  /** Gera (sem aplicar) o mapa do andar 1 da seed; rejectAttempts força a reserva. */
  generateMap(seed: number, options?: { rejectAttempts?: number; corruptFallback?: boolean }): QaGenerateMapResult;
  /** Mapa da tentativa atual (null antes da ENTRADA). */
  listMap(): QaMapListing | null;
  /** Revalida o mapa da tentativa atual com o mesmo contrato da geração. */
  validateMap(): QaValidationReport | null;
  /** Atalho de QA: leva a tentativa ao estado (gera mapa/boss/recompensa quando preciso). */
  goToState(state: FlowState): GameSnapshot;
  /** Atalho de QA: entra na sala do mapa atual (objetivos anteriores ficam como estão). */
  goToRoom(roomId: string): boolean;
  /** Atalho de QA: resolve a sala (zera a fila e os vivos sem recompensa) e conclui o objetivo. */
  completeRoom(roomId?: string): boolean;
  killBoss(): boolean;
  setBossHealth(health: number): boolean;
  confirm(): void;
  cancelConfirmation(): void;
  /** Cabine (só pelo balcão, D-022): abre a confirmação de saída. */
  requestDeparture(): boolean;
  /** Confirma a saída da visita (abre e aceita a confirmação 'depart'); visitId diferente é recusado. */
  confirmDeparture(visitId?: string): boolean;
  confirmArenaEntry(): boolean;
  confirmReturn(): boolean;
  /** Com false, transições aguardam ackTransition (persistência do WEB). Padrão true. */
  setAutoAckTransitions(enabled: boolean): void;
  ackTransition(transitionId: string): boolean;
  /** Próximas rolagens da substream loot/boss-reward (arma 35%). */
  setNextBossRewardRolls(values: number[]): void;
  // --- T19
  applyTransaction(request: TransactionRequest): TransactionResult;
  markHintShown(visitId: string, hintId: string): boolean;
  /** Envelope completo da tentativa (sem checksum) — a T22 mede o tamanho daqui. */
  serializeRun(): RunEnvelope | null;
  /** Recusa com erros quando o envelope/payload é inválido ou fora dos limites; aceito, restaura pausado. */
  restoreRun(envelope: RunEnvelope): RestoreResult;
  validateRun(envelope: RunEnvelope): RestoreResult;
  setCoins(coins: number): void;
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

/**
 * Diferenças da v3 em relação à proposta de design/ui/etapa3-ciclo.md §15 (T17; avisar T20). Detalhes em src/game/README.md.
 * - Os campos de §15.1 ficam em HudSnapshot.run (HudRun), não na raiz: flowState (flow.state), objective/objectiveKind/
 *   objectivePhase/exitSide (room.objective), boss.armorOpen e supplyThresholds, leftBehind, lootLockedSeconds
 *   (loot.interactionLockRemaining). pausedReason, contagem de 3 s e persistência são do WEB; CabinView é da T19.
 * - HudSnapshot.interaction.target segue só arma/caixa, para o HUD da Etapa 2 não interpretar alvos novos; no stage 3
 *   o alvo de porta/terminal/recipiente/retorno está em run.interactionTarget. GameSnapshot.interaction.target traz todos.
 * - ConfirmationKind 'enter-arena' | 'return' | 'depart' (proposta: 'arena-entry' | 'return'); a cabine é só pelo
 *   balcão (D-022), então a saída usa requestDeparture/confirmDeparture em vez de porta no mundo.
 * - Eventos com nomes próprios: roomDoorsLocked (roomSealed), roomWaveCleared (roomCleared), roomObjectiveCompleted
 *   (objectiveCompleted), bossCrateUnlocked (bossSupplyUnlocked), bossDefeated.playerAlive (survived), runAbandoned
 *   (D-022, terminal 'abandoned'). interactionRejected ganhou 'locked' | 'objective-pending' | 'loot-locked'.
 * - DeathCause.label (D-022) é opcional no tipo para não quebrar literais da v1; no stage 3 vem sempre preenchido.
 */

/**
 * T19 (economia e snapshot), diferenças em relação à UI §15 e a etapa3.json/persistence:
 * - Comandos econômicos únicos: applyTransaction({ id, kind, expectedRevision, visitId, ... }); o id é da UI (a §15.5 propunha
 *   que o jogo gerasse o txId). buyWeapon/buyService/sellWeapon/pickupCabinWeapon da §15.5 = kinds 'buy-weapon',
 *   'buy-ammo'|'buy-flask'|'bandage'|'refresh', 'sell-weapon', 'pickup-discard' (este último não está no ledger do JSON).
 * - RunPayload: só campos de topo de allowedPayloadFields; registros com campos extras para continuação idêntica
 *   (EXTRA_FIELDS em src/game/core/persistence.ts). checksum fica com o WEB (envelopeChecksum disponível).
 */
