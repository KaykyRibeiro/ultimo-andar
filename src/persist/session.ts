// Liga a tentativa viva (GameHandle) ao armazenamento: quando salvar, transações com ACK, falhas e fim.
//
// Política (spec-ciclo.md "Frequência e janela aceita", D-021):
// - imediato: pedido do jogo (saveRequested: economia, transição, morte, fase, caixa, coleta, objetivo, morte
//   elegível), agrupado num candidato por passo (microtarefa); suspensão (aba oculta, sair para o menu);
// - sujo (tiro, dano): no máximo 1 s de simulação ativa depois do último commit;
// - periódico: 5 s de simulação em EXPLORACAO/BOSS.
// Transação: o jogo aplica em memória; o commit é o ACK. Se o commit falhar, a tentativa volta ao último envelope
// confirmado (restoreRun) e "Tentar de novo" reenvia o MESMO pedido (mesmo id): nada é cobrado duas vezes.
import type { DeathSummary, EconomicTxKind, GameEvent, GameHandle, HudSnapshot, RunEnvelope, TransactionRequest, TransactionResult } from '../shared/contract';
import type { PersistFailureCode } from './kv';
import type { RunSummary } from './profile';
import type { RunStore } from './runStore';

export type TerminalSaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'unsaved';
export type FailureContext = 'snapshot' | 'transaction' | 'new-run' | 'terminal' | 'suspend';

export interface PersistFailure {
  code: PersistFailureCode;
  attempts: number;
  context: FailureContext;
  txKind: EconomicTxKind | null;
  detail: string;
}

export interface PersistStatus {
  armed: boolean;
  /** "Sessão sem salvar" (D-022): armazenamento negado; nada é gravado e a tentativa fica fora dos recordes. */
  unsaved: boolean;
  runId: string | null;
  lastCommitAt: number | null;
  lastCommitTick: number | null;
  lastCommitRevision: number | null;
  lastBytes: number;
  commits: number;
  failure: PersistFailure | null;
  terminal: TerminalSaveState;
  pendingTx: { txId: string; kind: EconomicTxKind } | null;
}

export interface SessionOptions {
  now?: () => number;
  stepHz?: number;
  periodicSeconds?: number;
  dirtyFlushSeconds?: number;
  mode?: string;
  /** Atraso artificial do commit de transação (QA: provar "Salvando…" e saldo congelado até o ACK). */
  writeDelayMs?: number;
}

export type TransactOutcome =
  | { phase: 'rejected'; result: TransactionResult }
  | { phase: 'committed'; result: TransactionResult }
  | { phase: 'pending'; result: TransactionResult }
  | { phase: 'save-failed'; result: TransactionResult }
  | { phase: 'busy' };

const PRESSURE_STATES = new Set(['EXPLORACAO', 'BOSS']);
const DIRTY_EVENTS = new Set<GameEvent['type']>(['shotFired', 'damageTaken', 'damageBlocked', 'healCompleted', 'reloadCompleted']);

export class RunSession {
  private listeners = new Set<(s: PersistStatus) => void>();
  private txListeners = new Set<(e: { txId: string; kind: EconomicTxKind; ok: boolean }) => void>();
  private status: PersistStatus = {
    armed: false,
    unsaved: false,
    runId: null,
    lastCommitAt: null,
    lastCommitTick: null,
    lastCommitRevision: null,
    lastBytes: 0,
    commits: 0,
    failure: null,
    terminal: 'idle',
    pendingTx: null,
  };
  private lastCommitted: RunEnvelope | null = null;
  private dirty = false;
  private immediateQueued = false;
  private failedTx: TransactionRequest | null = null;
  private failedTerminal: { env: RunEnvelope; summary: RunSummary } | null = null;
  private readonly now: () => number;
  private readonly stepHz: number;
  private readonly periodicTicks: number;
  private readonly dirtyTicks: number;
  writeDelayMs: number;
  /** true durante a reversão interna de uma transação sem ACK (o evento runRestored não é uma restauração do jogador). */
  reverting = false;
  /** Chamado quando uma falha bloqueante aparece (a UI pausa o mundo). */
  onBlockingFailure: (f: PersistFailure) => void = () => {};

  constructor(
    private readonly game: GameHandle,
    readonly store: RunStore,
    readonly opts: SessionOptions = {},
  ) {
    this.now = opts.now ?? (() => performance.now());
    this.stepHz = opts.stepHz ?? 60;
    this.periodicTicks = Math.round((opts.periodicSeconds ?? 5) * this.stepHz);
    this.dirtyTicks = Math.round((opts.dirtyFlushSeconds ?? 1) * this.stepHz);
    this.writeDelayMs = opts.writeDelayMs ?? 0;
  }

  get state(): Readonly<PersistStatus> {
    return this.status;
  }

  get committed(): RunEnvelope | null {
    return this.lastCommitted;
  }

  subscribe(listener: (s: PersistStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onTransaction(listener: (e: { txId: string; kind: EconomicTxKind; ok: boolean }) => void): () => void {
    this.txListeners.add(listener);
    return () => this.txListeners.delete(listener);
  }

  private set(patch: Partial<PersistStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  /** Segundos desde o último commit (null antes do primeiro). */
  lastCommitAge(): number | null {
    return this.status.lastCommitAt === null ? null : Math.max(0, (this.now() - this.status.lastCommitAt) / 1000);
  }

  // ---------------------------------------------------------------- ciclo de vida

  /** Liga a gravação à tentativa viva (nova ou restaurada). committed = envelope já gravado (restauração). */
  arm(runId: string, committed: RunEnvelope | null, unsaved = false): void {
    this.lastCommitted = committed;
    this.dirty = false;
    this.failedTx = null;
    this.failedTerminal = null;
    const tick = this.game.getHudSnapshot().tick;
    this.set({
      armed: true,
      unsaved,
      runId,
      failure: null,
      terminal: 'idle',
      pendingTx: null,
      lastCommitTick: committed ? tick : null,
      lastCommitAt: committed ? this.now() : null,
      lastCommitRevision: committed ? committed.revision : null,
    });
  }

  disarm(): void {
    this.set({ armed: false, runId: null, pendingTx: null, failure: null, terminal: 'idle' });
    this.lastCommitted = null;
    this.failedTx = null;
    this.failedTerminal = null;
  }

  /**
   * Começa uma tentativa: abandona a viva salva (D-022), cria a nova e grava o primeiro commit (ACK).
   * stored = tentativa viva lida do armazenamento no menu (a sessão já foi desligada ao sair para o menu).
   */
  startNewRun(seed: number | undefined, unsaved: boolean, stored: RunEnvelope | null = null): boolean {
    if (stored && !unsaved && stored.status === 'active' && stored.runId !== this.status.runId) this.abandonEnvelope(stored);
    else this.abandonCurrent();
    this.game.newRun(seed);
    const env = this.game.serializeRun();
    if (!env) return false;
    this.arm(env.runId, null, unsaved);
    return this.save('new-run');
  }

  /** Grava a tentativa viva confirmada como 'abandoned' (resumo no perfil, sem continuação). */
  abandonCurrent(): boolean {
    const env = this.lastCommitted;
    // Tentativa já encerrada (morte/fim, mesmo com gravação falhando) nunca vira 'abandoned'.
    if (!this.status.armed || this.status.unsaved || !env || env.status !== 'active' || this.status.terminal !== 'idle') return true;
    return this.abandonEnvelope(env);
  }

  private abandonEnvelope(env: RunEnvelope): boolean {
    const abandoned: RunEnvelope = { ...env, status: 'abandoned' };
    const summary = summaryFromEnvelope(abandoned, this.store.opts.expected, this.opts.mode ?? 'normal');
    const r = this.store.commitTerminal(abandoned, summary);
    if (r.ok) this.lastCommitted = r.envelope;
    return r.ok;
  }

  /** Restaura um envelope lido do armazenamento. */
  restore(env: RunEnvelope): ReturnType<GameHandle['restoreRun']> {
    const res = this.game.restoreRun(env);
    if (res.ok) this.arm(env.runId, env);
    return res;
  }

  // ---------------------------------------------------------------- eventos e quadros

  handleEvent(e: GameEvent): void {
    if (!this.status.armed) return;
    if (e.type === 'saveRequested') this.requestImmediate();
    else if (DIRTY_EVENTS.has(e.type)) this.dirty = true;
    else if (e.type === 'runDied') this.queueTerminal('dead', e.summary);
    else if (e.type === 'sliceCompleted') this.queueTerminal('completed-slice', null);
  }

  /** A cada quadro: intervalo mínimo do sujo e periódico em combate. */
  frame(hud: HudSnapshot): void {
    const s = this.status;
    if (!s.armed || s.failure || s.pendingTx || s.terminal !== 'idle' || !hud.run) return;
    if (!PRESSURE_STATES.has(hud.run.flowState)) return;
    const since = s.lastCommitTick === null || hud.tick < s.lastCommitTick ? Infinity : hud.tick - s.lastCommitTick;
    if (since >= this.periodicTicks) this.save('periodic');
    else if (this.dirty && since >= this.dirtyTicks) this.save('dirty');
  }

  private requestImmediate(): void {
    if (this.immediateQueued) return;
    this.immediateQueued = true;
    queueMicrotask(() => {
      if (!this.immediateQueued) return;
      this.immediateQueued = false;
      this.save('immediate');
    });
  }

  // ---------------------------------------------------------------- gravação

  /** Candidato completo agora. Tentativa encerrada vai pelo caminho terminal. */
  save(reason: 'immediate' | 'periodic' | 'dirty' | 'new-run' | 'suspend' | 'retry'): boolean {
    const s = this.status;
    if (!s.armed || s.pendingTx) return false;
    if (s.failure && reason !== 'retry') return false;
    this.immediateQueued = false;
    const env = this.game.serializeRun();
    if (!env || env.status !== 'active') return false;
    if (s.unsaved) {
      this.dirty = false;
      this.game.markSaved();
      return true;
    }
    const r = this.store.commit(env);
    if (r.ok) {
      this.committedOk(r.envelope, r.bytes);
      return true;
    }
    const context: FailureContext = reason === 'new-run' ? 'new-run' : reason === 'suspend' ? 'suspend' : (s.failure?.context ?? 'snapshot');
    this.fail(r.code, r.detail, context, null);
    return false;
  }

  private committedOk(env: RunEnvelope, bytes: number): void {
    this.lastCommitted = env;
    this.dirty = false;
    this.game.markSaved();
    this.set({
      lastCommitAt: this.now(),
      lastCommitTick: this.game.getHudSnapshot().tick,
      lastCommitRevision: env.revision,
      lastBytes: bytes,
      commits: this.status.commits + 1,
      failure: null,
    });
  }

  private fail(code: PersistFailureCode, detail: string, context: FailureContext, txKind: EconomicTxKind | null): void {
    const prev = this.status.failure;
    const failure: PersistFailure = { code, detail, context, txKind, attempts: (prev?.attempts ?? 0) + 1 };
    this.set({ failure });
    if (context !== 'terminal') this.onBlockingFailure(failure);
  }

  // ---------------------------------------------------------------- transações

  transact(req: TransactionRequest): TransactOutcome {
    const s = this.status;
    if (!s.armed || s.pendingTx || (s.failure && this.failedTx?.id !== req.id)) return { phase: 'busy' };
    // Estado de antes da transação (inclui o que ainda não foi gravado, como a pista marcada): a falha volta a ele.
    const before = this.game.serializeRun() ?? this.lastCommitted;
    const result = this.game.applyTransaction(req);
    if (result.status !== 'committed') return { phase: 'rejected', result };
    if (result.repeated && this.lastCommitted && this.lastCommitted.revision >= (result.appliedRevision ?? 0)) {
      this.failedTx = null;
      return { phase: 'committed', result };
    }
    const env = this.game.serializeRun();
    if (!env) return { phase: 'rejected', result };
    const kind = req.kind;
    this.set({ pendingTx: { txId: req.id, kind } });
    const finish = (): boolean => {
      if (this.status.pendingTx?.txId !== req.id) return false;
      if (s.unsaved) {
        this.set({ pendingTx: null });
        this.game.markSaved();
        this.emitTx(req.id, kind, true);
        return true;
      }
      const r = this.store.commit(env);
      if (r.ok) {
        this.failedTx = null;
        this.set({ pendingTx: null });
        this.committedOk(r.envelope, r.bytes);
        this.emitTx(req.id, kind, true);
        return true;
      }
      // Sem ACK: a compra/venda não aconteceu. Volta ao último commit, guardando o pedido para repetir com o mesmo id.
      if (before) {
        this.reverting = true;
        try {
          this.game.restoreRun(before);
        } finally {
          this.reverting = false;
        }
      }
      this.failedTx = req;
      this.set({ pendingTx: null });
      this.fail(r.code, r.detail, 'transaction', kind);
      this.emitTx(req.id, kind, false);
      return false;
    };
    if (this.writeDelayMs > 0) {
      setTimeout(finish, this.writeDelayMs);
      return { phase: 'pending', result };
    }
    return finish() ? { phase: 'committed', result } : { phase: 'save-failed', result };
  }

  private emitTx(txId: string, kind: EconomicTxKind, ok: boolean): void {
    for (const l of this.txListeners) l({ txId, kind, ok });
  }

  // ---------------------------------------------------------------- fim da tentativa

  private queueTerminal(status: 'dead' | 'completed-slice', death: DeathSummary | null): void {
    if (this.status.terminal === 'saving' || this.status.terminal === 'saved') return;
    this.set({ terminal: 'saving' });
    queueMicrotask(() => this.saveTerminal(status, death));
  }

  private saveTerminal(status: 'dead' | 'completed-slice', death: DeathSummary | null): void {
    const env = this.game.serializeRun();
    if (!env) {
      this.set({ terminal: 'failed' });
      return;
    }
    const expected = this.store.opts.expected;
    const mode = this.opts.mode ?? 'normal';
    const snap = this.game.getSnapshot();
    const summary =
      status === 'dead' && death
        ? summaryFromDeath(death, expected, mode, snap.player.flasks)
        : summaryFromSlice(env, snap, expected, mode);
    // A tentativa fica encerrada na memória mesmo se a escrita falhar (spec: "RAM continua morta").
    const terminalEnv: RunEnvelope = { ...env, status: status === 'dead' ? 'dead' : 'completed-slice' };
    this.commitTerminal(terminalEnv, summary);
  }

  private commitTerminal(env: RunEnvelope, summary: RunSummary): void {
    if (this.status.unsaved) {
      this.set({ terminal: 'unsaved' });
      return;
    }
    const r = this.store.commitTerminal(env, summary);
    if (r.ok) {
      this.failedTerminal = null;
      this.lastCommitted = r.envelope;
      this.game.markSaved();
      this.set({ terminal: 'saved', failure: null, lastCommitAt: this.now(), lastCommitRevision: env.revision, commits: this.status.commits + 1, lastBytes: r.bytes });
    } else {
      this.failedTerminal = { env, summary };
      this.set({ terminal: 'failed' });
      this.fail(r.code, r.detail, 'terminal', null);
    }
  }

  /** "Tentar de novo": mesmo candidato, mesmo pedido de transação, mesmo resumo terminal. */
  retry(): boolean {
    const f = this.status.failure;
    if (!f) return true;
    if (f.context === 'terminal' && this.failedTerminal) {
      this.set({ terminal: 'saving' });
      this.commitTerminal(this.failedTerminal.env, this.failedTerminal.summary);
      return this.status.terminal === 'saved';
    }
    if (f.context === 'transaction' && this.failedTx) {
      const out = this.transact(this.failedTx);
      return out.phase === 'committed' || out.phase === 'pending';
    }
    return this.save('retry');
  }

  /** Desiste da falha (sair para o menu): o último commit fica como está. */
  dismissFailure(): void {
    this.failedTx = null;
    this.set({ failure: null });
  }
}

// ------------------------------------------------------------------ resumos

type Expected = RunStore['opts']['expected'];

export function summaryFromDeath(d: DeathSummary, v: Expected, mode: string, flasks: number | null = null): RunSummary {
  return {
    runId: d.runId,
    status: 'dead',
    mode,
    scoreVersion: v.scoreVersion,
    contentVersion: v.contentVersion,
    floor: d.floor,
    floorsCompleted: Math.max(0, d.floor - 1),
    environmentName: d.environmentName,
    bossName: d.bossPresent ? d.bossName : null,
    bossDefeatedSameStep: d.bossDefeatedSameStep,
    noDamage: d.noDamage,
    causeLabel: d.cause ? (d.cause.label ?? d.cause.attackName) : null,
    causeSource: d.cause?.enemyName ?? null,
    causeAmount: d.cause?.amount ?? null,
    topSource: d.topDamageLast5s?.enemyName ?? null,
    topTotal: d.topDamageLast5s?.total ?? null,
    topHits: d.topDamageLast5s?.hits ?? null,
    score: d.score,
    activeSeconds: d.activeSeconds,
    rootSeed: d.rootSeed,
    build: d.build.map((b) => (b ? { slot: b.slot, definitionId: b.definitionId, magazine: b.magazine, reserve: b.reserve } : null)),
    flasks,
    coins: d.coins,
    coinsCollected: d.coinsCollected,
    coinsLost: d.coinsLostOnGround,
    capsulesCollected: d.capsulesCollected,
    capsulesLost: d.capsulesLostOnGround,
    kills: d.kills,
    breakdown: [],
    endedAt: Date.now(),
  };
}

/** Composição da pontuação (o jogo calcula; a UI só lista as parcelas que valem). */
export function scoreBreakdown(score: { kills: number; bossPoints: number; settlementPoints: number; noDamageBonus: number; optionalPoints: number; total: number }): Array<{ label: string; points: number }> {
  const killPoints = Math.max(0, score.total - score.bossPoints - score.settlementPoints - score.noDamageBonus - score.optionalPoints);
  return [
    { label: 'Abates', points: killPoints },
    { label: 'Boss', points: score.bossPoints },
    { label: 'Andar concluído', points: score.settlementPoints },
    { label: 'Sem dano', points: score.noDamageBonus },
    { label: 'Opcional', points: score.optionalPoints },
  ].filter((b) => b.points > 0);
}

export function summaryFromSlice(env: RunEnvelope, snap: ReturnType<GameHandle['getSnapshot']>, v: Expected, mode: string): RunSummary {
  const run = snap.run;
  const score = run?.score;
  return {
    runId: env.runId,
    status: 'completed-slice',
    mode,
    scoreVersion: v.scoreVersion,
    contentVersion: v.contentVersion,
    floor: 1,
    floorsCompleted: 1,
    environmentName: null,
    bossName: 'Zelador das Chaves',
    bossDefeatedSameStep: false,
    noDamage: (score?.noDamageBonus ?? 0) > 0,
    causeLabel: null,
    causeSource: null,
    causeAmount: null,
    topSource: null,
    topTotal: null,
    topHits: null,
    score: score?.total ?? 0,
    activeSeconds: run?.activeCombatSeconds ?? 0,
    rootSeed: run?.rootSeed ?? 0,
    build: snap.slots.map((w, i) => (w ? { slot: i, definitionId: w.id, magazine: w.magazine, reserve: w.reserve } : null)),
    flasks: snap.player.flasks,
    coins: run?.coins ?? 0,
    coinsCollected: 0,
    coinsLost: 0,
    capsulesCollected: 0,
    capsulesLost: 0,
    kills: score?.kills ?? 0,
    breakdown: score ? scoreBreakdown(score) : [],
    endedAt: Date.now(),
  };
}

/** Resumo mínimo de uma tentativa abandonada, a partir do envelope confirmado (campos defensivos). */
export function summaryFromEnvelope(env: RunEnvelope, v: Expected, mode: string): RunSummary {
  const p = env.payload as Record<string, unknown>;
  const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  const score = (p.score ?? {}) as Record<string, unknown>;
  return {
    runId: env.runId,
    status: 'abandoned',
    mode,
    scoreVersion: v.scoreVersion,
    contentVersion: v.contentVersion,
    floor: Math.max(1, Math.floor(num(p.floor))),
    floorsCompleted: 0,
    environmentName: null,
    bossName: null,
    bossDefeatedSameStep: false,
    noDamage: false,
    causeLabel: null,
    causeSource: null,
    causeAmount: null,
    topSource: null,
    topTotal: null,
    topHits: null,
    score: Math.floor(num(score.total)),
    activeSeconds: num(p.activeCombatTime) / 60,
    rootSeed: Math.floor(num(p.rootSeed)),
    build: [],
    flasks: null,
    coins: Math.floor(num(p.coins)),
    coinsCollected: 0,
    coinsLost: 0,
    capsulesCollected: 0,
    capsulesLost: 0,
    kills: Math.floor(num(score.kills)),
    breakdown: [],
    endedAt: Date.now(),
  };
}
