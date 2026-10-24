import { describe, expect, it } from 'vitest';
import type { RunSimulation } from '../../../src/game/core/run';
import type { BossStateName, GameEvent } from '../../../src/shared/contract';
import { ofType, recordEvents, runCfg, runSim, steps } from './helpers';

const run = runCfg.run!;
const boss = run.boss;
const ticks = (s: number) => Math.round(s * 60);

/** Tentativa já na arena (BOSS), pelo caminho válido do fluxo. */
function bossSim(seed = 101): { sim: RunSimulation; ev: GameEvent[] } {
  const sim = runSim(seed);
  sim.qaGoToState('BOSS');
  const ev = recordEvents(sim);
  expect(sim.snapshot().run?.flowState).toBe('BOSS');
  return { sim, ev };
}

function bossState(sim: RunSimulation): BossStateName {
  return sim.snapshot().run?.boss?.state ?? 'DEAD';
}

/** Passos até o boss entrar no estado (ou estourar o limite). */
function until(sim: RunSimulation, state: BossStateName, max = 1200): number {
  let n = 0;
  while (bossState(sim) !== state && n < max) {
    sim.step();
    n++;
  }
  expect(bossState(sim)).toBe(state);
  return n;
}

/** P07 parada a 80 do boss (A dispara a <= 112), sem dano: proteção ligada. */
function standNearBoss(sim: RunSimulation): void {
  const b = sim.boss!;
  sim.playerInvulnerable = true;
  for (const dx of [-80, 80, -70, 70]) if (sim.setPlayerPosition(b.x + dx, b.y + 40)) return;
  throw new Error('sem ponto livre perto do boss');
}

function durations(ev: GameEvent[]): Array<{ state: BossStateName; ticks: number }> {
  const ch = ofType(ev, 'bossStateChanged').filter((e) => e.from !== e.to);
  const out: Array<{ state: BossStateName; ticks: number }> = [];
  for (let i = 0; i + 1 < ch.length; i++) out.push({ state: ch[i]!.to, ticks: ch[i + 1]!.tick - ch[i]!.tick });
  return out;
}

describe('B001 — tempos, padrão e armadura', () => {
  it('INTRO 0,9 s; padrão A,A,B; preparação mínima exata (A 0,9 s / B 1 s) e nenhum dano antes da execução', () => {
    const { sim, ev } = bossSim();
    standNearBoss(sim);
    steps(sim, 60 * 40);
    const d = durations(ev);
    const seq = ofType(ev, 'bossStateChanged').filter((e) => e.to === 'PREPARE_A' || e.to === 'PREPARE_B').map((e) => e.to);
    expect(seq.slice(0, 6)).toEqual(['PREPARE_A', 'PREPARE_A', 'PREPARE_B', 'PREPARE_A', 'PREPARE_A', 'PREPARE_B']);
    expect(ofType(ev, 'bossStateChanged')[0]).toMatchObject({ from: 'INTRO', to: 'APPROACH' });
    for (const k of d) {
      if (k.state === 'PREPARE_A') expect(k.ticks).toBe(ticks(boss.A.telegraphSeconds));
      if (k.state === 'SWING_A') expect(k.ticks).toBe(ticks(boss.A.executeSeconds));
      if (k.state === 'ARM_PINNED' || k.state === 'FOLLOW_THROUGH') expect(k.ticks).toBe(ticks(boss.A.armPinnedSeconds));
      if (k.state === 'PREPARE_B') expect(k.ticks).toBe(ticks(boss.B.telegraphSeconds));
      if (k.state === 'THROW_B') expect(k.ticks).toBe(ticks(boss.B.executeSeconds));
      if (k.state === 'RECOVERY') expect(k.ticks).toBeGreaterThanOrEqual(ticks(boss.recoverySeconds));
      if (k.state === 'WAIT') expect(k.ticks).toBe(ticks(boss.sequenceIntervalSeconds));
    }
    // Impactos de A só a partir do primeiro passo de SWING_A (proteção consome o teste: damageBlocked).
    const changes = ofType(ev, 'bossStateChanged');
    for (const hit of [...ofType(ev, 'damageBlocked'), ...ofType(ev, 'damageTaken')]) {
      const last = changes.filter((c) => c.tick <= hit.tick).at(-1);
      expect(['SWING_A', 'ARM_PINNED', 'FOLLOW_THROUGH', 'THROW_B', 'RECOVERY', 'WAIT', 'APPROACH']).toContain(last?.to);
      if (last?.to === 'SWING_A' || last?.to === 'ARM_PINNED' || last?.to === 'FOLLOW_THROUGH') {
        const prep = changes.filter((c) => c.to === 'PREPARE_A' && c.tick <= hit.tick).at(-1);
        expect(hit.tick - (prep?.tick ?? 0)).toBeGreaterThanOrEqual(ticks(boss.A.telegraphSeconds));
      }
    }
    expect(ofType(ev, 'damageBlocked').length).toBeGreaterThan(0);
  });

  it('navega em volta das colunas (vão de 32 não comporta r24) até P07 parada na entrada e prepara A', () => {
    const { sim, ev } = bossSim(111);
    sim.playerInvulnerable = true;
    // P07 fica no ponto de entrada (2,5; 5,5); o boss parte do centro (10,5; 5,5).
    steps(sim, 60 * 8);
    expect(ofType(ev, 'bossStateChanged').some((e) => e.to === 'PREPARE_A')).toBe(true);
    const b = sim.boss!;
    expect(Math.hypot(b.x - sim.player.x, b.y - sim.player.y)).toBeLessThanOrEqual(boss.A.approachTriggerDistance + boss.moveSpeed);
  });

  it('armadura 10 fora das janelas e 0 em ARM_PINNED/FOLLOW_THROUGH/RECOVERY; corpo nunca invulnerável', () => {
    const { sim } = bossSim();
    expect(sim.snapshot().run?.boss?.armor).toBe(boss.armorOutsideRecovery);
    standNearBoss(sim);
    until(sim, 'SWING_A');
    sim.step();
    while (bossState(sim) === 'SWING_A') sim.step();
    expect(['ARM_PINNED', 'FOLLOW_THROUGH']).toContain(bossState(sim));
    expect(sim.snapshot().run?.boss?.armor).toBe(boss.armorDuringRecovery);
    until(sim, 'RECOVERY');
    expect(sim.snapshot().run?.boss?.armor).toBe(0);
    until(sim, 'WAIT');
    expect(sim.snapshot().run?.boss?.armor).toBe(10);
  });

  it('dano aliado usa 100/(100+armadura): W001 20 → 18,18… fora da janela, 20 na recuperação', () => {
    const { sim, ev } = bossSim();
    standNearBoss(sim);
    const shoot = () => {
      const b = sim.boss!;
      sim.setAim(b.x, b.y - 12);
      sim.input.fire = true;
      sim.step();
      sim.input.fire = false;
      steps(sim, 20);
    };
    until(sim, 'WAIT');
    shoot();
    until(sim, 'RECOVERY');
    shoot();
    const hits = ofType(ev, 'bossDamaged');
    expect(hits.find((e) => e.armor === 10)?.amount).toBeCloseTo((20 * 100) / 110, 9);
    expect(hits.find((e) => e.armor === 0)?.amount).toBeCloseTo(20, 9);
  });

  it('fases: cruzar 240 marca pendingPhase; execução comprometida termina; transição 1,2 s; fase 2 alterna começando pelo oposto, espera 1,8 s', () => {
    const { sim, ev } = bossSim();
    standNearBoss(sim);
    until(sim, 'PREPARE_A');
    expect(sim.qaSetBossHealth(boss.health * boss.phaseThresholdFraction)).toBe(true);
    expect(sim.snapshot().run?.boss?.pendingPhase).toBe(true);
    expect(sim.snapshot().run?.boss?.phase).toBe(1);
    // A comprometida segue: SWING → janela → RECOVERY → PHASE_TRANSITION (sem WAIT entre elas).
    until(sim, 'PHASE_TRANSITION');
    const ch = ofType(ev, 'bossStateChanged').filter((e) => e.from !== e.to).map((e) => e.to);
    expect(ch.slice(ch.indexOf('SWING_A'))).toEqual(['SWING_A', expect.stringMatching(/ARM_PINNED|FOLLOW_THROUGH/), 'RECOVERY', 'PHASE_TRANSITION']);
    const start = sim.tick;
    until(sim, 'APPROACH');
    expect(sim.tick - start).toBe(ticks(boss.phaseWarningSeconds));
    expect(sim.snapshot().run?.boss?.phase).toBe(2);
    expect(ofType(ev, 'bossPhaseChanged').map((e) => e.phase)).toEqual([2]);
    // Fase 2: último comprometido foi A → começa por B e alterna.
    steps(sim, 60 * 14);
    const after = ofType(ev, 'bossStateChanged').filter((e) => e.tick > start && (e.to === 'PREPARE_A' || e.to === 'PREPARE_B')).map((e) => e.to);
    expect(after.slice(0, 4)).toEqual(['PREPARE_B', 'PREPARE_A', 'PREPARE_B', 'PREPARE_A']);
    const waits = durations(ev).filter((k) => k.state === 'WAIT');
    expect(waits.at(-1)?.ticks).toBe(ticks(boss.phase2SequenceIntervalSeconds));
    // A transição não cura.
    expect(sim.snapshot().run?.boss?.health).toBeLessThanOrEqual(boss.health * boss.phaseThresholdFraction);
  });

  it('cruzar o limiar em WAIT/APPROACH começa a transição no passo seguinte', () => {
    const { sim } = bossSim();
    standNearBoss(sim);
    until(sim, 'WAIT');
    sim.qaSetBossHealth(200);
    sim.step();
    expect(bossState(sim)).toBe('PHASE_TRANSITION');
  });
});

describe('B001 — reforços e caixas por limiar', () => {
  it('85% e 50%: 2 E001 + 2 E002 cada; até 4 vivos/reservados; 8 elegíveis na luta; só em APPROACH/RECOVERY/WAIT, a >= 96', () => {
    const { sim, ev } = bossSim(202);
    standNearBoss(sim);
    sim.qaSetBossHealth(boss.health * 0.85);
    expect(ofType(ev, 'bossReinforcementsQueued').at(-1)?.queued).toBe(4);
    sim.qaSetBossHealth(boss.health * 0.5);
    expect(ofType(ev, 'bossReinforcementsQueued').at(-1)?.queued).toBe(4);
    const changes = () => ofType(ev, 'bossStateChanged');
    let maxAlive = 0;
    const killed = new Set<number>();
    for (let i = 0; i < 60 * 40; i++) {
      sim.step();
      const adds = sim.enemies.filter((e) => e.active && e.origin === 'boss');
      maxAlive = Math.max(maxAlive, adds.length);
      // Mata os materializados devagar, para a fila liberar vagas.
      if (i % 90 === 0) {
        const e = adds.find((k) => k.state !== 'SPAWN_WARNING');
        if (e) {
          killed.add(e.id);
          sim.killTestEnemy(e.id);
        }
      }
    }
    expect(maxAlive).toBeLessThanOrEqual(boss.reinforcement.simultaneousCap);
    const warns = ofType(ev, 'enemySpawnWarning');
    const ids = new Set(warns.map((w) => w.enemyId));
    expect(ids.size).toBe(boss.reinforcement.lifetimeEligibleCap);
    expect(sim.snapshot().run?.boss?.reinforcements.issued).toBe(8);
    for (const w of warns) {
      const st = changes().filter((c) => c.tick <= w.tick).at(-1)?.to;
      expect(boss.reinforcement.materializeDuring).toContain(st);
      expect(w.spawnPointId).toMatch(/^bp[0-3]$/);
    }
    // Sem convocação nova depois do orçamento.
    sim.qaSetBossHealth(boss.health * 0.2);
    steps(sim, 600);
    expect(new Set(ofType(ev, 'enemySpawnWarning').map((w) => w.enemyId)).size).toBe(8);
  });

  it('aviso de reforço nunca materializa a menos de 96 de P07', () => {
    const { sim, ev } = bossSim(303);
    sim.playerInvulnerable = true;
    sim.qaSetBossHealth(boss.health * 0.85);
    const bad: number[] = [];
    sim.onEvent((e) => {
      if (e.type === 'enemyMaterialized' && Math.hypot(e.x - sim.player.x, e.y - sim.player.y) < 96) bad.push(e.enemyId);
    });
    // P07 passeia pelos pockets centrais.
    const pockets = boss.reinforcement.pockets.map((p) => ({ x: p.x * 32, y: p.y * 32 }));
    for (let i = 0; i < 60 * 20; i++) {
      const target = pockets[Math.floor(i / 120) % pockets.length]!;
      sim.input.moveX = Math.sign(Math.round(target.x - sim.player.x));
      sim.input.moveY = Math.sign(Math.round(target.y + 30 - sim.player.y));
      sim.step();
    }
    expect(bad).toEqual([]);
    expect(ofType(ev, 'enemySpawnWarning').length).toBeGreaterThan(0);
  });

  it('caixas: boss-supply-0 acessível desde a entrada; boss-supply-1 destrava em <= 140 (35%); 12 cápsulas em dois anéis, coleta no passo seguinte', () => {
    const { sim, ev } = bossSim(404);
    const crate = (id: string) => sim.snapshot().crates.find((c) => c.instanceId === id)!;
    expect(crate('boss-supply-0').unlocked).toBe(true);
    expect(crate('boss-supply-1').unlocked).toBe(false);
    sim.qaSetBossHealth(141);
    expect(crate('boss-supply-1').unlocked).toBe(false);
    sim.qaSetBossHealth(140);
    expect(crate('boss-supply-1').unlocked).toBe(true);
    expect(ofType(ev, 'bossCrateUnlocked')).toEqual([expect.objectContaining({ crateId: 'boss-supply-1' })]);
    sim.qaSetBossHealth(100);
    expect(ofType(ev, 'bossCrateUnlocked')).toHaveLength(1);
    sim.playerInvulnerable = true;
    const c = crate('boss-supply-1');
    expect(sim.setPlayerPosition(c.x - 20, c.y)).toBe(true);
    sim.queueAction('interact');
    sim.step();
    const opened = ofType(ev, 'crateOpened').find((e) => e.crateId === 'boss-supply-1');
    expect(opened?.capsuleKeys).toEqual(Array.from({ length: 12 }, (_, i) => `boss-supply-1:${i}`));
    const caps = sim.snapshot().capsules.filter((k) => k.crateId === 'boss-supply-1');
    expect(caps).toHaveLength(12);
    for (const k of caps) expect(k.collectableFromTick).toBe((opened?.tick ?? 0) + 1);
    // Caixa aberta não repõe munição.
    sim.queueAction('interact');
    sim.step();
    expect(ofType(ev, 'crateOpened').filter((e) => e.crateId === 'boss-supply-1')).toHaveLength(1);
  });
});

describe('B001 — vitória, SAQUE único, retorno e fim da fatia', () => {
  it('boss e P07 mortos no mesmo passo: derrota registrada, sem recompensa, sem SAQUE', () => {
    const { sim, ev } = bossSim(505);
    const b = sim.boss!;
    // Boss parado e quase morto; P07 com 8 de vida sobre o fio do miolo, que ativa neste passo.
    b.state = 'WAIT';
    b.stateTick = sim.tick + 100000;
    const wire = sim.snapshot().run!.wires[0]!;
    const room = sim.runState.rooms.get('A1')!;
    const warn = Math.round(run.environment.wires.warningSeconds * 60);
    const cycle = Math.round((run.environment.wires.warningSeconds + run.environment.wires.activeSeconds + run.environment.wires.restSeconds) * 60);
    // Avança até o passo anterior à próxima ativação do fio.
    while ((sim.tick + 1 - room.wireEnterTick) % cycle !== warn) sim.step();
    expect(sim.setPlayerPosition(wire.rect.x + wire.rect.w - 4, wire.rect.y + wire.rect.h / 2)).toBe(true);
    b.x = sim.player.x + 38;
    b.y = sim.player.y;
    b.health = 1;
    sim.setPlayerHealth(run.environment.wires.damage);
    sim.setAim(b.x + 40, b.y - 25);
    sim.input.fire = true;
    sim.step();
    expect(ofType(ev, 'bossDamaged')).toHaveLength(1);
    expect(sim.player.alive).toBe(false);
    const s = sim.snapshot();
    expect(s.run?.boss?.defeated).toBe(true);
    expect(s.run?.flowState).toBe('MORTE');
    expect(ofType(ev, 'bossDefeated')).toEqual([expect.objectContaining({ playerAlive: false, rewarded: false })]);
    expect(s.run?.rewardIds).toEqual([]);
    expect(ofType(ev, 'rewardGranted')).toHaveLength(0);
    expect(s.run?.score.bossPoints).toBe(0);
    expect(s.capsules.filter((c) => c.source === 'boss')).toHaveLength(0);
    expect(s.run?.death?.bossPresent).toBe(false);
    expect(s.run?.death?.bossDefeatedSameStep).toBe(true);
    steps(sim, 120);
    expect(sim.snapshot().run?.flowState).toBe('MORTE');
  });

  it('vitória com P07 viva: lacaios retirados sem loot, recompensa única (cápsula, 35 moedas, 2 corações, arma 35%)', () => {
    const { sim, ev } = bossSim(606);
    sim.playerInvulnerable = true;
    sim.qaSetBossHealth(boss.health * 0.85);
    while (!sim.enemies.some((e) => e.active && e.origin === 'boss' && e.state !== 'SPAWN_WARNING')) sim.step();
    const capsBefore = sim.snapshot().capsules.length;
    sim.setNextBossRewardRolls([0.1]);
    expect(sim.qaKillBoss()).toBe(true);
    const s = sim.snapshot();
    expect(s.run?.flowState).toBe('SAQUE');
    expect(sim.enemies.filter((e) => e.active && e.origin === 'boss')).toHaveLength(0);
    expect(ofType(ev, 'bossDefeated')[0]).toMatchObject({ playerAlive: true, rewarded: true });
    expect(ofType(ev, 'bossDefeated')[0]?.retiredEnemies).toBeGreaterThan(0);
    const rid = `${s.run?.runId}/1/B001/survived`;
    expect(s.run?.rewardIds).toEqual([rid]);
    const caps = s.capsules.filter((c) => c.source === 'boss');
    expect(caps).toHaveLength(boss.reward.capsules);
    expect(s.capsules.length - capsBefore).toBe(boss.reward.capsules);
    expect(s.run?.coinPickups.filter((c) => c.key.startsWith(rid)).map((c) => c.value)).toEqual([boss.reward.coins]);
    expect(s.hearts.filter((h) => h.key.startsWith(rid))).toHaveLength(boss.reward.hearts);
    const weapon = s.groundWeapons.find((g) => g.instanceId.endsWith('-reward-f1-B001'));
    expect(weapon).toBeDefined();
    expect(['W001', 'W002']).toContain(weapon?.id);
    expect(s.run?.score.bossPoints).toBe(run.score.bossBasePerFloor);
    // Repetir a concessão do mesmo rewardId não cria nada.
    expect(sim.grantBossReward()).toBe(false);
    expect(ofType(ev, 'rewardRepeatIgnored')).toHaveLength(1);
    expect(sim.qaKillBoss()).toBe(false);
    const s2 = sim.snapshot();
    expect(s2.capsules.filter((c) => c.source === 'boss')).toHaveLength(1);
    expect(s2.run?.coinPickups.filter((c) => c.value === boss.reward.coins)).toHaveLength(1);
    expect(ofType(ev, 'rewardGranted')).toHaveLength(1);
  });

  it('rolagem acima de 35%: slot da arma fica vazio', () => {
    const { sim } = bossSim(707);
    sim.setNextBossRewardRolls([0.9]);
    sim.qaKillBoss();
    expect(sim.snapshot().groundWeapons.filter((g) => g.instanceId.includes('-reward-'))).toHaveLength(0);
  });

  it('SAQUE: 1 s sem E/coleta/tiro e relógios congelados; depois coleta e confirma retorno → RETORNO → CABINE do andar 2', () => {
    const { sim, ev } = bossSim(808);
    sim.qaKillBoss();
    const s0 = sim.snapshot();
    const unlock = s0.run!.lootUnlockTick!;
    expect(unlock - sim.tick).toBe(ticks(run.flow.lootDelaySeconds));
    const coin = s0.run!.coinPickups.find((c) => c.value === boss.reward.coins)!;
    expect(sim.setPlayerPosition(coin.x, coin.y + 6)).toBe(true);
    sim.queueAction('interact');
    sim.setAim(600, 100);
    sim.input.fire = true;
    sim.step();
    sim.input.fire = false;
    expect(ofType(ev, 'interactionRejected').at(-1)?.reason).toBe('loot-locked');
    expect(ofType(ev, 'shotFired')).toHaveLength(0);
    const coinsBefore = sim.snapshot().run!.coins;
    while (sim.tick < unlock - 1) sim.step();
    expect(sim.snapshot().run?.coins).toBe(coinsBefore);
    const ages = sim.snapshot().capsules.map((c) => c.remainingSeconds);
    sim.step();
    expect(sim.snapshot().run?.coins).toBe(coinsBefore + boss.reward.coins);
    expect(sim.snapshot().capsules.filter((c) => c.source !== 'boss').map((c) => c.remainingSeconds)).toEqual(
      ages.slice(0, sim.snapshot().capsules.filter((c) => c.source !== 'boss').length),
    );
    // Retorno pelo ponto da porta da arena, com confirmação.
    const door = sim.snapshot().run!.doors[0]!;
    sim.setPlayerPosition(door.anchor.x + 12, door.anchor.y);
    sim.queueAction('interact');
    sim.step();
    expect(sim.snapshot().run?.confirmation?.kind).toBe('return');
    sim.queueAction('confirm');
    steps(sim, 3);
    const s = sim.snapshot();
    expect(s.run?.flowState).toBe('CABINE');
    expect(ofType(ev, 'flowStateChanged').map((e) => e.to).slice(-2)).toEqual(['RETORNO', 'CABINE']);
    expect(s.run?.visit).toMatchObject({ preparingFloor: 2, readOnly: true, visitIndex: 1, visitId: `${s.run?.runId}-2-1` });
    expect(s.run?.floor).toBe(2);
    expect(s.groundWeapons).toHaveLength(0);
    // Liquidação única: 100 × andar + 20% de (boss + liquidação) sem dano no andar.
    const settled = ofType(ev, 'floorSettled');
    expect(settled).toHaveLength(1);
    expect(settled[0]?.settlementId).toBe(`${s.run?.runId}/1/settlement`);
    expect(s.run?.score.settlementPoints).toBe(run.score.floorBasePerFloor);
    expect(s.run?.score.noDamageBonus).toBe(60);
    // Saída da cabine 2 (balcão) → FIM_FATIA, sem gerar andar 2 nem cobrar.
    const mapsBefore = ofType(ev, 'mapGenerated').length;
    expect(sim.requestDeparture()).toBe(true);
    expect(sim.snapshot().run?.confirmation?.warning).toBe(run.sliceEnd.message);
    sim.confirm();
    steps(sim, 3);
    const end = sim.snapshot();
    expect(end.run?.flowState).toBe('FIM_FATIA');
    expect(end.run?.sliceEnd?.message).toBe(run.sliceEnd.message);
    expect(ofType(ev, 'sliceCompleted')).toHaveLength(1);
    expect(ofType(ev, 'mapGenerated')).toHaveLength(mapsBefore);
    expect(end.run?.coins).toBe(s.run?.coins);
  });

  it('MORTE no boss: resumo com andar, B001 presente, causa, maior contribuinte, seed, tempo ativo e pontuação local', () => {
    const { sim } = bossSim(909);
    standNearBoss(sim);
    sim.playerInvulnerable = false;
    sim.setPlayerHealth(5);
    for (let i = 0; i < 60 * 30 && sim.player.alive; i++) sim.step();
    expect(sim.player.alive).toBe(false);
    const d = sim.snapshot().run!.death!;
    expect(d.floor).toBe(1);
    expect(d.bossPresent).toBe(true);
    expect(d.cause?.enemyName).toBe(boss.name);
    expect(d.cause?.label).toBe(d.cause?.attackName);
    expect(['Varredura das chaves', 'Resíduo da varredura', 'Chave arremessada']).toContain(d.cause?.label);
    expect(d.bossName).toBe(boss.name);
    expect(d.environmentName).toBe(run.environment.name);
    expect(d.topDamageLast5s?.enemyName).toBe(boss.name);
    expect(d.rootSeed).toBe(909);
    expect(d.activeSeconds).toBeGreaterThan(0);
    expect(d.scoreLabel).toBe(run.score.label);
    expect(d.build[0]?.definitionId).toBe('W001');
    expect(sim.snapshot().run?.flowState).toBe('MORTE');
  });
});
