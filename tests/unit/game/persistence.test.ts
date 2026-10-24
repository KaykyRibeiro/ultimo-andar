import { describe, expect, it } from 'vitest';
import { canonicalJson, envelopeBytes, envelopeChecksum } from '../../../src/game/core/persistence';
import { RunSimulation } from '../../../src/game/core/run';
import type { BossStateName, GameSnapshot, RunEnvelope } from '../../../src/shared/contract';
import { botStep, departCabin, runCfg, runSim, steps } from './helpers';

const run = runCfg.run!;

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** Retrato sem os campos que a restauração muda de propósito (pausa e marca de gravação). */
function comparable(s: GameSnapshot): GameSnapshot {
  const c = clone(s);
  if (c.run) c.run.save = { immediateReason: null, dirtySinceTick: null, lastSavedTick: null };
  return c;
}

function payloadOf(sim: RunSimulation): Record<string, unknown> {
  return { ...(sim.serializeRun()!.payload as Record<string, unknown>), paused: false };
}

/**
 * Serializar → (JSON, como no localStorage) → restaurar numa simulação nova: o payload volta idêntico e as duas
 * simulações seguem idênticas pelos passos seguintes com o mesmo controle.
 */
function roundtrip(a: RunSimulation, continueSteps = 600): RunSimulation {
  a.markSaved();
  const env = clone(a.serializeRun()!);
  expect(envelopeBytes(env as unknown as Record<string, unknown>)).toBeLessThan(run.persistence.runMaxBytes);
  const b = new RunSimulation(runCfg, 1);
  const res = b.restoreRun(env);
  expect(res.errors).toEqual([]);
  expect(res.ok).toBe(true);
  expect(b.paused).toBe(true);
  expect(payloadOf(b)).toEqual(payloadOf(a));
  b.setPaused(false);
  a.setPaused(false);
  b.criticalEnabled = a.criticalEnabled;
  b.playerInvulnerable = a.playerInvulnerable;
  b.markSaved();
  a.markSaved();
  // A entrada física não sobrevive à restauração (exige nova entrada): o original recebe a mesma entrada limpa.
  a.input = { ...b.input };
  expect(comparable(b.snapshot())).toEqual(comparable(a.snapshot()));
  for (let i = 0; i < continueSteps; i++) {
    botStep(a);
    botStep(b);
  }
  expect(comparable(b.snapshot())).toEqual(comparable(a.snapshot()));
  expect(payloadOf(b)).toEqual(payloadOf(a));
  return b;
}

function bossUntil(sim: RunSimulation, states: BossStateName[], max = 60 * 30): void {
  for (let i = 0; i < max && !states.includes(sim.boss?.state ?? 'DEAD'); i++) botStep(sim);
  expect(states).toContain(sim.boss?.state);
}

describe('serializar → restaurar em cada estado continua idêntico', () => {
  it('CABINE com compra, descarte e pista exibida', () => {
    const a = runSim(601);
    const v = a.snapshot().run!.visit!;
    a.markHintShown(v.visitId, v.hintId);
    a.qaSetCoins(300);
    for (const o of v.offers.slice(1, 4)) a.applyTransaction({ id: `c-${o.offerId}`, kind: 'buy-weapon', expectedRevision: a.snapshot().run!.revision, visitId: v.visitId, offerId: o.offerId, replaceSlot: 0 });
    expect(a.snapshot().run!.visit!.discardedWeaponIds.length).toBeGreaterThan(0);
    const b = roundtrip(a, 120);
    expect(b.snapshot().run!.visit!.hintShown).toBe(true);
  });

  it('EXPLORACAO no meio de onda (avisos, vivos, projéteis em voo e moedas no chão)', () => {
    const a = runSim(602);
    a.playerInvulnerable = true;
    departCabin(a);
    const d = a.snapshot().run!.doors.find((k) => k.to === 'R1')!;
    a.setPlayerPosition(d.anchor.x - 12, d.anchor.y);
    a.queueAction('interact');
    a.step();
    for (let i = 0; i < 60 * 4; i++) botStep(a);
    const s = a.snapshot();
    expect(s.run!.rooms.find((r) => r.roomId === 'R1')?.encounter.phase).toMatch(/active|between-waves/);
    expect(s.enemies.length + s.projectiles.length).toBeGreaterThan(0);
    roundtrip(a);
  });

  it('BOSS em A (preparação/varredura com resíduo)', () => {
    const a = runSim(603);
    a.playerInvulnerable = true;
    a.qaGoToState('BOSS');
    bossUntil(a, ['SWING_A', 'ARM_PINNED', 'FOLLOW_THROUGH']);
    roundtrip(a);
  });

  it('BOSS em B (chave em voo e portas falsas ativas)', () => {
    const a = runSim(604);
    a.playerInvulnerable = true;
    a.qaGoToState('BOSS');
    bossUntil(a, ['THROW_B']);
    a.step();
    const b = a.snapshot().run!.boss!;
    expect(b.falseDoors.length).toBeGreaterThan(0);
    roundtrip(a);
  });

  it('BOSS em transição de fase com reforços na fila', () => {
    const a = runSim(605);
    a.playerInvulnerable = true;
    a.qaGoToState('BOSS');
    bossUntil(a, ['WAIT', 'APPROACH']);
    a.qaSetBossHealth(240);
    a.step();
    expect(a.boss?.state).toBe('PHASE_TRANSITION');
    expect(a.snapshot().run!.boss!.reinforcements.queued + a.snapshot().run!.boss!.reinforcements.alive).toBeGreaterThan(0);
    roundtrip(a);
  });

  it('SAQUE no bloqueio de 1 s: recarregar não duplica a recompensa', () => {
    const a = runSim(606);
    a.qaGoToState('BOSS');
    a.setNextBossRewardRolls([0.1]);
    a.qaKillBoss();
    steps(a, 10);
    const b = roundtrip(a, 90);
    const r = b.snapshot().run!;
    expect(r.rewardIds).toHaveLength(1);
    expect(b.grantBossReward()).toBe(false);
    expect(b.snapshot().capsules.filter((c) => c.source === 'boss').length).toBeLessThanOrEqual(1);
    expect(b.snapshot().groundWeapons.filter((g) => g.instanceId.includes('-reward-')).length).toBeLessThanOrEqual(1);
  });

  it('MORTE: continua morta, com o mesmo resumo', () => {
    const a = runSim(607);
    a.qaGoToState('EXPLORACAO');
    a.setPlayerHealth(0);
    const env = a.serializeRun()!;
    expect(env.status).toBe('dead');
    const b = roundtrip(a, 60);
    expect(b.snapshot().run!.flowState).toBe('MORTE');
    expect(b.snapshot().run!.death).toEqual(a.snapshot().run!.death);
    expect(b.requestTransition('CABINE', 'floor-settlement-and-next-visit-committed')).toBe(false);
  });

  it('transição pendente (ACK manual) é retomada com o mesmo ID, sem gerar outra', () => {
    const a = runSim(608);
    a.autoAckTransitions = false;
    a.requestDeparture();
    a.confirm();
    const pending = a.snapshot().run!.pendingTransition!;
    const b = new RunSimulation(runCfg, 1);
    b.autoAckTransitions = false;
    expect(b.restoreRun(clone(a.serializeRun()!)).ok).toBe(true);
    expect(b.snapshot().run!.pendingTransition).toEqual(pending);
    expect(b.ackTransition(pending.id)).toBe(true);
    expect(b.snapshot().run!.flowState).toBe('ENTRADA');
  });

  it('restauração começa pausada, sem confirmação, hold ou entrada física; recarregar a visita não renova estoque nem compras', () => {
    const a = runSim(609);
    const v = a.snapshot().run!.visit!;
    a.markHintShown(v.visitId, v.hintId);
    a.applyTransaction({ id: 'p1', kind: 'buy-flask', expectedRevision: 0, visitId: v.visitId });
    a.requestDeparture();
    a.input.fire = true;
    const b = new RunSimulation(runCfg, 1);
    expect(b.restoreRun(clone(a.serializeRun()!)).ok).toBe(true);
    const s = b.snapshot();
    expect(s.phase).toBe('paused');
    expect(s.run!.confirmation).toBeNull();
    expect(b.input.fire).toBe(false);
    expect(s.run!.visit!.offers).toEqual(a.snapshot().run!.visit!.offers);
    expect(s.run!.visit!.services.flask.remaining).toBe(1);
    expect(s.run!.coins).toBe(a.snapshot().run!.coins);
    // A mesma transação reenviada depois do reload devolve o resultado original.
    const again = b.applyTransaction({ id: 'p1', kind: 'buy-flask', expectedRevision: 0, visitId: v.visitId });
    expect(again).toMatchObject({ status: 'committed', repeated: true });
    expect(b.snapshot().player.flasks).toBe(a.snapshot().player.flasks);
  });
});

describe('snapshot inválido ou fora dos limites é recusado sem mudar nada', () => {
  function base(): { sim: RunSimulation; env: RunEnvelope } {
    const sim = runSim(610);
    sim.playerInvulnerable = true;
    departCabin(sim);
    return { sim, env: clone(sim.serializeRun()!) };
  }
  const P = (env: RunEnvelope) => env.payload as Record<string, any>;
  const cases: Array<[string, (env: RunEnvelope) => void, RegExp]> = [
    ['campo desconhecido no envelope', (e) => ((e as unknown as Record<string, unknown>).extra = 1), /não permitido/],
    ['versão de conteúdo incompatível', (e) => (e.contentVersion = 'etapa9'), /contentVersion/],
    ['checksum que não confere', (e) => (e.checksum = '00000000'), /checksum/],
    ['campo desconhecido no jogador', (e) => (P(e).player.godMode = true), /não permitido/],
    ['número não finito', (e) => (P(e).player.health = Infinity), /finito/],
    ['vida acima do máximo', (e) => (P(e).player.health = 500), /health/],
    ['munição acima da capacidade', (e) => (P(e).weaponInstances[0].magazine = 999), /capacidade/],
    ['ID de arma repetido', (e) => P(e).weaponInstances.push(clone(P(e).weaponInstances[0])), /repetida/],
    ['espaços fora do prefixo', (e) => (P(e).slots = [null, P(e).slots[0], null]), /prefixo|espaço/],
    ['mapa adulterado', (e) => (P(e).map.plan.rooms[1].templateId = 'boss-arena'), /mapa/],
    ['inimigos acima do limite', (e) => (P(e).enemies = Array.from({ length: 65 }, () => ({}))), /limite/],
    ['ledger acima do limite', (e) => (P(e).transactions = Array.from({ length: 2049 }, () => ({}))), /limite/],
    ['andar 2 em exploração', (e) => (P(e).floor = 2), /andar 2/],
    ['acima de 2 MiB', (e) => (P(e).mode = 'x'.repeat(2_200_000)), /bytes/],
    ['campo de topo fora da lista', (e) => (P(e).cheats = []), /não permitido/],
  ];
  for (const [name, mutate, msg] of cases) {
    it(name, () => {
      const { sim, env } = base();
      const bad = clone(env);
      mutate(bad);
      const before = canonicalJson(sim.serializeRun());
      const res = sim.restoreRun(bad);
      expect(res.ok).toBe(false);
      expect(res.errors.join('\n')).toMatch(msg);
      expect(canonicalJson(sim.serializeRun())).toBe(before);
    });
  }

  it('checksum correto é aceito; envelope intacto restaura', () => {
    const { env } = base();
    const signed = { ...env, checksum: envelopeChecksum(env as unknown as Record<string, unknown>) };
    const b = new RunSimulation(runCfg, 1);
    expect(b.validateRun(signed)).toEqual({ ok: true, errors: [] });
    expect(b.restoreRun(signed).ok).toBe(true);
    expect(b.qaValidateMap()?.ok).toBe(true);
  });
});
