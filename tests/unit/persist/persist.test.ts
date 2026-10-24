import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/game/config';
import { GameController } from '../../../src/game/controller';
import { signEnvelope, readEnvelope } from '../../../src/persist/envelope';
import { FaultyKV, MemoryKV, probeWritable, classifyStorageError, type KV } from '../../../src/persist/kv';
import { addSummary, emptyProfile, parseProfile, serializeProfile, type RunSummary } from '../../../src/persist/profile';
import { DEFAULT_KEYS, RunStore } from '../../../src/persist/runStore';
import { RunSession, summaryFromEnvelope } from '../../../src/persist/session';
import type { GameHandle, RunEnvelope, TransactionRequest } from '../../../src/shared/contract';

const cfg = loadConfig({ stage: 3 });
const P = cfg.run!.persistence;
const expected = { schemaVersion: P.schemaVersion, contentVersion: P.contentVersion, scoreVersion: cfg.run!.score.version };
const storeOpts = { expected, runMaxBytes: P.runMaxBytes, profileMaxBytes: P.profileMaxBytes, historyLimit: 20, terminalLimit: 20 };
const okValidate = () => ({ ok: true, errors: [] });

function env(runId = 'run-a', revision = 0, status: RunEnvelope['status'] = 'active', payload: Record<string, unknown> = { floor: 1 }): RunEnvelope {
  return { ...expected, runId, revision, status, payload };
}

function summary(runId: string, score = 100, status: RunSummary['status'] = 'dead'): RunSummary {
  return {
    runId, status, mode: 'normal', scoreVersion: expected.scoreVersion, contentVersion: expected.contentVersion, floor: 1, floorsCompleted: 0,
    environmentName: 'Saguão Esquecido', bossName: null, bossDefeatedSameStep: false, noDamage: false, causeLabel: 'Mordida', causeSource: 'E001',
    causeAmount: 8, topSource: 'E001', topTotal: 16, topHits: 2, score, activeSeconds: 30, rootSeed: 7, build: [null, null, null], flasks: 0, coins: 40,
    coinsCollected: 0, coinsLost: 0, capsulesCollected: 0, capsulesLost: 0, kills: 3, breakdown: [], endedAt: 1,
  };
}

/** Jogo real (sem Phaser) no stage 3 + loja/sessão sobre um KV em memória. */
function setup(seed = 4242, kv: KV = new FaultyKV(new MemoryKV())) {
  const ctrl = new GameController(cfg, seed);
  const game: GameHandle = ctrl.createHandle(() => {});
  const store = new RunStore(kv, storeOpts);
  const session = new RunSession(game, store, { now: () => 0 });
  game.onEvent((e) => session.handleEvent(e));
  return { ctrl, game, store, session, kv };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('envelope e armazenamento', () => {
  it('assina com checksum, relê e detecta adulteração e versão incompatível', () => {
    const { text } = signEnvelope(env());
    expect(readEnvelope(text, expected).ok).toBe(true);
    expect(readEnvelope(text.replace('"floor":1', '"floor":2'), expected)).toMatchObject({ ok: false, reason: 'checksum' });
    expect(readEnvelope('{oops', expected)).toMatchObject({ ok: false, reason: 'parse' });
    expect(readEnvelope(JSON.stringify({ ...JSON.parse(text), extra: 1 }), expected)).toMatchObject({ ok: false, reason: 'shape' });
    const other = signEnvelope({ ...env(), contentVersion: 'etapa9-v1' }).text;
    expect(readEnvelope(other, expected)).toMatchObject({ ok: false, reason: 'incompatible' });
  });

  it('commit: staging some, active vira backup só quando válido, e o menu lê live', () => {
    const kv = new MemoryKV();
    const store = new RunStore(kv, storeOpts);
    expect(store.read(okValidate).kind).toBe('none');
    expect(store.commit(env('run-a', 0)).ok).toBe(true);
    expect(kv.getItem(DEFAULT_KEYS.staging)).toBeNull();
    expect(kv.getItem(DEFAULT_KEYS.backup)).toBeNull();
    expect(store.commit(env('run-a', 1)).ok).toBe(true);
    expect(readEnvelope(kv.getItem(DEFAULT_KEYS.backup), expected)).toMatchObject({ ok: true, envelope: { revision: 0 } });
    const read = store.read(okValidate);
    expect(read.kind).toBe('live');
    expect(read.envelope?.revision).toBe(1);
  });

  it('active corrompido cai no backup; sem backup válido, aviso de dados danificados', () => {
    const kv = new MemoryKV();
    const store = new RunStore(kv, storeOpts);
    store.commit(env('run-a', 0));
    store.commit(env('run-a', 1));
    kv.setItem(DEFAULT_KEYS.run, kv.getItem(DEFAULT_KEYS.run)!.slice(0, 20));
    const read = store.read(okValidate);
    expect(read.kind).toBe('live-from-backup');
    expect(read.envelope?.revision).toBe(0);
    kv.setItem(DEFAULT_KEYS.backup, 'lixo');
    expect(store.read(okValidate).kind).toBe('corrupt');
    // O jogo recusar o payload (validação profunda) também conta como dado danificado.
    const kv2 = new MemoryKV();
    const s2 = new RunStore(kv2, storeOpts);
    s2.commit(env('run-b', 0));
    expect(s2.read(() => ({ ok: false, errors: ['mapa'] })).kind).toBe('corrupt');
  });

  it('falha de quota, permissão ou verificação não toca no active anterior', () => {
    const kv = new FaultyKV(new MemoryKV());
    const store = new RunStore(kv, storeOpts);
    store.commit(env('run-a', 0));
    const before = kv.getItem(DEFAULT_KEYS.run);
    kv.failNextWrites('quota');
    expect(store.commit(env('run-a', 1))).toMatchObject({ ok: false, code: 'quota' });
    kv.failNextWrites('denied', 1, [DEFAULT_KEYS.run]);
    expect(store.commit(env('run-a', 1))).toMatchObject({ ok: false, code: 'denied' });
    kv.failNextWrites('corrupt-write', 1, [DEFAULT_KEYS.staging]);
    expect(store.commit(env('run-a', 1))).toMatchObject({ ok: false, code: 'verify' });
    expect(kv.getItem(DEFAULT_KEYS.run)).toBe(before);
    expect(kv.getItem(DEFAULT_KEYS.staging)).toBeNull();
    expect(store.read(okValidate).envelope?.revision).toBe(0);
  });

  it('recusa acima de 2 MiB preservando o anterior', () => {
    const kv = new MemoryKV();
    const store = new RunStore(kv, storeOpts);
    store.commit(env('run-a', 0));
    const big = env('run-a', 1, 'active', { blob: 'x'.repeat(P.runMaxBytes) });
    expect(store.commit(big)).toMatchObject({ ok: false, code: 'size' });
    expect(store.read(okValidate).envelope?.revision).toBe(0);
  });

  it('terminal: marcador primeiro; backup vivo da mesma tentativa nunca volta', () => {
    const kv = new MemoryKV();
    const store = new RunStore(kv, storeOpts);
    store.commit(env('run-a', 0));
    store.commit(env('run-a', 1));
    expect(store.commitTerminal(env('run-a', 2, 'dead'), summary('run-a', 250)).ok).toBe(true);
    let read = store.read(okValidate);
    expect(read.kind).toBe('terminal');
    expect(read.summary?.score).toBe(250);
    expect(read.best?.bestScore).toBe(250);
    // Active corrompido depois da morte: o backup (terminal) e o marcador impedem continuar.
    kv.setItem(DEFAULT_KEYS.run, 'xx');
    read = store.read(okValidate);
    expect(read.kind).not.toBe('live');
    expect(read.kind).not.toBe('live-from-backup');
    // Mesmo com um backup vivo antigo da mesma tentativa, o marcador bloqueia.
    kv.setItem(DEFAULT_KEYS.backup, signEnvelope(env('run-a', 1)).text);
    expect(['corrupt', 'terminal']).toContain(store.read(okValidate).kind);
  });

  it('armazenamento negado e leitura bloqueada viram storage-unavailable sem lançar', () => {
    expect(new RunStore(null, storeOpts).read(okValidate).kind).toBe('storage-unavailable');
    const kv = new FaultyKV(new MemoryKV());
    kv.readFails = true;
    expect(new RunStore(kv, storeOpts).read(okValidate).kind).toBe('storage-unavailable');
    expect(probeWritable(null)).toBe(false);
    expect(classifyStorageError({ name: 'QuotaExceededError' })).toBe('quota');
    expect(classifyStorageError({ name: 'SecurityError' })).toBe('denied');
  });

  it('versão incompatível: aviso, sem continuar, e a cópia fica guardada na quarentena ao começar outra', () => {
    const kv = new MemoryKV();
    const store = new RunStore(kv, storeOpts);
    const old = signEnvelope({ ...env('run-old'), contentVersion: 'etapa2-v0' }).text;
    kv.setItem(DEFAULT_KEYS.run, old);
    expect(store.read(okValidate).kind).toBe('incompatible');
    store.commit(env('run-new', 0));
    expect(kv.getItem(DEFAULT_KEYS.quarantine)).toBe(old);
  });
});

describe('perfil', () => {
  it('últimos 20 resumos, sem duplicar pelo runId, recorde por modo/versão e abandono fora do recorde', () => {
    let p = emptyProfile();
    for (let i = 0; i < 25; i++) p = addSummary(p, summary(`run-${i}`, i * 10));
    p = addSummary(p, summary('run-20', 9999));
    p = addSummary(p, summary('run-x', 99999, 'abandoned'));
    expect(p.recentRuns).toHaveLength(20);
    expect(p.recentRuns.filter((s) => s.runId === 'run-20')).toHaveLength(1);
    expect(Object.values(p.recordsByModeAndVersion)[0]?.bestScore).toBe(240);
    expect(p.aggregateStats).toMatchObject({ deaths: 25, abandoned: 1 });
  });

  it('perfil corrompido vira padrão com aviso; dentro de 200 KiB descarta os mais antigos', () => {
    expect(parseProfile('{"a":1}')).toMatchObject({ damaged: true });
    expect(parseProfile(null)).toMatchObject({ damaged: false });
    let p = emptyProfile();
    p = addSummary(p, summary('run-1'));
    const text = serializeProfile(p, 204800)!;
    expect(parseProfile(text).profile.recentRuns[0]?.runId).toBe('run-1');
    expect(parseProfile(text.replace('run-1', 'run-2')).damaged).toBe(true);
    const tiny = serializeProfile(p, text.length - 10);
    expect(tiny && parseProfile(tiny).profile.recentRuns).toHaveLength(0);
  });
});

describe('sessão com o jogo real', () => {
  function buyFirstAffordable(game: GameHandle, id: string): TransactionRequest {
    const hud = game.getHudSnapshot();
    const cab = hud.run!.cabin!;
    return { id, kind: 'buy-flask', expectedRevision: cab.revision, visitId: cab.visitId };
  }

  it('nova tentativa grava o primeiro commit; recarregar restaura a mesma cabine', () => {
    const a = setup();
    expect(a.session.startNewRun(9001, false)).toBe(true);
    const read = a.store.read((e) => a.game.validateRun(e));
    expect(read.kind).toBe('live');
    const b = setup(1, a.kv);
    const res = b.session.restore(b.store.read((e) => b.game.validateRun(e)).envelope!);
    expect(res.ok).toBe(true);
    expect(b.game.getSnapshot().run!.visit!.visitId).toBe(a.game.getSnapshot().run!.visit!.visitId);
    expect(b.game.isPaused()).toBe(true);
  });

  it('compra confirmada só depois do commit; recarregar não duplica nem desfaz', () => {
    const a = setup();
    a.session.startNewRun(9002, false);
    const cab = a.game.getHudSnapshot().run!.cabin!;
    a.game.markHintShown(cab.visitId, cab.hint.hintId);
    const req = buyFirstAffordable(a.game, 'tx-1');
    const out = a.session.transact(req);
    expect(out.phase).toBe('committed');
    const coinsAfter = a.game.getSnapshot().run!.coins;
    const flasksAfter = a.game.getSnapshot().player.flasks;
    // "Recarregar a página": outra simulação lê o mesmo armazenamento.
    const b = setup(1, a.kv);
    b.session.restore(b.store.read((e) => b.game.validateRun(e)).envelope!);
    expect(b.game.getSnapshot().run!.coins).toBe(coinsAfter);
    expect(b.game.getSnapshot().player.flasks).toBe(flasksAfter);
    // Reenviar o mesmo pedido após o reload não cobra de novo.
    const again = b.session.transact({ ...req });
    expect(again.phase).toBe('committed');
    expect(b.game.getSnapshot().run!.coins).toBe(coinsAfter);
  });

  it('falha ao gravar a compra: nada muda, aviso bloqueante, e tentar de novo usa o mesmo id uma vez', () => {
    const a = setup();
    a.session.startNewRun(9003, false);
    const cab = a.game.getHudSnapshot().run!.cabin!;
    // A pista marcada ainda não foi gravada: a reversão da falha não pode perdê-la (senão o retry seria recusado).
    a.game.markHintShown(cab.visitId, cab.hint.hintId);
    const coins0 = a.game.getSnapshot().run!.coins;
    const kv = a.kv as FaultyKV;
    let blocked = 0;
    a.session.onBlockingFailure = () => blocked++;
    kv.failNextWrites('quota', 1);
    const req = buyFirstAffordable(a.game, 'tx-f');
    expect(a.session.transact(req).phase).toBe('save-failed');
    expect(blocked).toBe(1);
    expect(a.session.state.failure).toMatchObject({ code: 'quota', context: 'transaction', txKind: 'buy-flask', attempts: 1 });
    expect(a.game.getSnapshot().run!.coins).toBe(coins0);
    expect(a.store.read((e) => a.game.validateRun(e)).envelope!.payload).toMatchObject({ coins: coins0 });
    expect(a.session.retry()).toBe(true);
    expect(a.session.state.failure).toBeNull();
    const after = a.game.getSnapshot().run!;
    expect(after.coins).toBeLessThan(coins0);
    expect(after.revision).toBe(1);
  });

  it('transação com gravação atrasada fica pendente e bloqueia outra', async () => {
    const a = setup();
    a.session.startNewRun(9004, false);
    const cab = a.game.getHudSnapshot().run!.cabin!;
    a.game.markHintShown(cab.visitId, cab.hint.hintId);
    a.session.writeDelayMs = 5;
    expect(a.session.transact(buyFirstAffordable(a.game, 'tx-d')).phase).toBe('pending');
    expect(a.session.state.pendingTx?.txId).toBe('tx-d');
    expect(a.session.transact(buyFirstAffordable(a.game, 'tx-e')).phase).toBe('busy');
    await new Promise((r) => setTimeout(r, 20));
    expect(a.session.state.pendingTx).toBeNull();
    expect(a.store.read((e) => a.game.validateRun(e)).envelope!.revision).toBe(1);
  });

  it('morte grava marcador terminal e o menu nunca oferece continuar', async () => {
    const a = setup();
    a.session.startNewRun(9005, false);
    const qa = a.ctrl.createQaHook();
    qa.commands.goToState('EXPLORACAO');
    await flush();
    qa.commands.setPlayerHealth(0);
    qa.commands.step(2, true);
    await flush();
    expect(a.game.getSnapshot().run!.flowState).toBe('MORTE');
    expect(a.session.state.terminal).toBe('saved');
    const read = a.store.read((e) => a.game.validateRun(e));
    expect(read.kind).toBe('terminal');
    expect(read.summary?.status).toBe('dead');
    expect(read.profile.recentRuns).toHaveLength(1);
  });

  it('nova tentativa com outra viva grava a anterior como abandonada', () => {
    const a = setup();
    a.session.startNewRun(9006, false);
    const first = a.session.state.runId!;
    a.session.startNewRun(9007, false);
    const markers = a.store.readMarkers();
    expect(markers.map((m) => m.runId)).toContain(first);
    expect(markers[0]?.status).toBe('abandoned');
    expect(a.store.read((e) => a.game.validateRun(e)).kind).toBe('live');
    expect(summaryFromEnvelope(env('r', 0, 'abandoned', { floor: 1, activeCombatTime: 120 }), expected, 'normal').activeSeconds).toBe(2);
  });

  it('depois de sair para o menu (sessão desligada), a viva lida do armazenamento vira abandonada', () => {
    const a = setup();
    a.session.startNewRun(9010, false);
    const first = a.session.state.runId!;
    a.session.disarm();
    const stored = a.store.read((e) => a.game.validateRun(e)).envelope!;
    expect(stored.runId).toBe(first);
    a.session.startNewRun(9011, false, stored);
    expect(a.store.readMarkers()[0]).toMatchObject({ runId: first, status: 'abandoned' });
    expect(a.store.read((e) => a.game.validateRun(e)).envelope!.runId).not.toBe(first);
  });

  it('sessão sem salvar não grava nada e não alega gravação na morte', async () => {
    const kv = new MemoryKV();
    const a = setup(1, kv);
    expect(a.session.startNewRun(9008, true)).toBe(true);
    expect(kv.data.size).toBe(0);
    const qa = a.ctrl.createQaHook();
    qa.commands.goToState('EXPLORACAO');
    qa.commands.setPlayerHealth(0);
    qa.commands.step(2, true);
    await flush();
    expect(a.session.state.terminal).toBe('unsaved');
    expect(kv.data.size).toBe(0);
  });

  for (const state of ['EXPLORACAO', 'BOSS', 'SAQUE'] as const) {
    it(`recarregar em ${state} retoma o mesmo estado sem recriar recompensa, encontro ou vida cheia`, async () => {
      const a = setup(31337);
      a.session.startNewRun(9100, false);
      const qa = a.ctrl.createQaHook();
      qa.commands.goToState(state);
      qa.commands.setPlayerHealth(37);
      qa.commands.step(30);
      await flush();
      expect(a.session.save('immediate')).toBe(true);
      const before = a.game.getSnapshot();
      const b = setup(1, a.kv);
      const read = b.store.read((e) => b.game.validateRun(e));
      expect(read.kind).toBe('live');
      expect(b.session.restore(read.envelope!).ok).toBe(true);
      const after = b.game.getSnapshot();
      expect(after.run!.flowState).toBe(state);
      expect(after.player.health).toBe(before.player.health);
      expect(after.run!.rewardIds).toEqual(before.run!.rewardIds);
      expect(after.run!.coinPickups.map((c) => c.key)).toEqual(before.run!.coinPickups.map((c) => c.key));
      expect(after.run!.boss?.health ?? null).toBe(before.run!.boss?.health ?? null);
      expect(after.enemies.map((e) => e.id)).toEqual(before.enemies.map((e) => e.id));
    });
  }

  it('periódico de 5 s em combate e sujo agrupado em 1 s', async () => {
    const a = setup();
    a.session.startNewRun(9009, false);
    const qa = a.ctrl.createQaHook();
    qa.commands.goToState('EXPLORACAO');
    qa.commands.setWavesEnabled(false);
    qa.commands.clearEnemies();
    await flush();
    const commits0 = a.session.state.commits;
    qa.commands.step(299);
    a.session.frame(a.game.getHudSnapshot());
    expect(a.session.state.commits).toBe(commits0);
    qa.commands.step(1);
    a.session.frame(a.game.getHudSnapshot());
    expect(a.session.state.commits).toBe(commits0 + 1);
    a.session.handleEvent({ type: 'shotFired', tick: 0 } as never);
    qa.commands.step(59);
    a.session.frame(a.game.getHudSnapshot());
    expect(a.session.state.commits).toBe(commits0 + 1);
    qa.commands.step(1);
    a.session.frame(a.game.getHudSnapshot());
    expect(a.session.state.commits).toBe(commits0 + 2);
  });
});
