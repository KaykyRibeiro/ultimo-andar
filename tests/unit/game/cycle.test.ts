import { describe, expect, it } from 'vitest';
import { RunSimulation } from '../../../src/game/core/run';
import { Simulation } from '../../../src/game/core/simulation';
import type { GameEvent } from '../../../src/shared/contract';
import { botStep, cfg, departCabin, ofType, recordEvents, runCfg, runSim, steps, survivalCfg } from './helpers';

const run = runCfg.run!;

function room(sim: RunSimulation, id: string) {
  const r = sim.snapshot().run?.rooms.find((k) => k.roomId === id);
  if (!r) throw new Error(`sem sala ${id}`);
  return r;
}

function doorTo(sim: RunSimulation, to: string) {
  const d = sim.snapshot().run?.doors.find((k) => k.to === to);
  if (!d) throw new Error(`sem porta para ${to}`);
  return d;
}

/** Fica ao lado do anchor da porta e aperta E. */
function useDoor(sim: RunSimulation, to: string): void {
  const d = doorTo(sim, to);
  const off = d.port === 'E' ? { x: -12, y: 0 } : d.port === 'W' ? { x: 12, y: 0 } : d.port === 'N' ? { x: 0, y: 12 } : { x: 0, y: -12 };
  expect(sim.setPlayerPosition(d.anchor.x + off.x, d.anchor.y + off.y)).toBe(true);
  sim.queueAction('interact');
  sim.step();
}

/** Limpa a sala ativa com o bot (P07 invulnerável), até o encontro terminar. */
function clearActiveRoom(sim: RunSimulation, maxSteps = 60 * 90): void {
  sim.playerInvulnerable = true;
  const id = sim.snapshot().run?.activeRoomId ?? '';
  for (let i = 0; i < maxSteps && room(sim, id).encounter.phase !== 'cleared'; i++) botStep(sim);
  sim.input.fire = false;
  sim.playerInvulnerable = false;
  expect(room(sim, id).encounter.phase).toBe('cleared');
}

describe('máquina de estados da tentativa', () => {
  it('nova tentativa: CABINE com visita estável, W001 12/48 e 40 moedas', () => {
    const sim = runSim(55);
    const s = sim.snapshot();
    expect(s.stage).toBe(3);
    expect(s.run?.flowState).toBe('CABINE');
    expect(s.run?.previousState).toBe('MENU');
    expect(s.run?.coins).toBe(run.cabin.initialCoins);
    expect(s.slots.map((w) => w && `${w.id} ${w.magazine}/${w.reserve}`)).toEqual(['W001 12/48', null, null]);
    expect(s.run?.visit?.visitId).toBe(`${s.run?.runId}-1-0`);
    expect(run.environment.hints).toContain(s.run?.visit?.hintText);
    // Dica congelada: a mesma seed escolhe o mesmo enigma, sem depender do runId.
    expect(runSim(55).snapshot().run?.visit?.hintId).toBe(s.run?.visit?.hintId);
  });

  it('cabine só pelo balcão: sem movimento, tiro, dash, dano nem expiração; Q e R seguem permitidos', () => {
    const sim = runSim(3);
    const ev = recordEvents(sim);
    const p0 = { x: sim.player.x, y: sim.player.y };
    sim.setAim(600, 176);
    sim.input.fire = true;
    sim.input.moveX = 1;
    sim.queueAction('dash');
    steps(sim, 10);
    expect({ x: sim.player.x, y: sim.player.y }).toEqual(p0);
    expect(ofType(ev, 'shotFired')).toHaveLength(0);
    expect(ofType(ev, 'dashStarted')).toHaveLength(0);
    expect(ofType(ev, 'dashRejected')).toHaveLength(1);
    expect(sim.snapshot().run?.activeCombatSeconds).toBe(0);
    expect(sim.snapshot().interaction.target).toBeNull();
    sim.setPlayerHealth(50);
    sim.queueAction('heal');
    steps(sim, 120);
    expect(ofType(ev, 'healCompleted')).toHaveLength(1);
  });

  it('saída da cabine exige confirmação explícita; cancelar não transita; visitId errado é recusado', () => {
    const sim = runSim(8);
    expect(sim.requestDeparture()).toBe(true);
    expect(sim.snapshot().run?.confirmation?.kind).toBe('depart');
    sim.cancelPending();
    steps(sim, 2);
    expect(sim.snapshot().run?.confirmation).toBeNull();
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
    expect(sim.confirmDeparture('visita-errada')).toBe(false);
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
    expect(sim.confirmDeparture(sim.snapshot().run?.visit?.visitId)).toBe(true);
    steps(sim, 2);
    const s = sim.snapshot();
    expect(s.run?.flowState).toBe('EXPLORACAO');
    expect(s.run?.activeRoomId).toBe('R0');
    expect(s.run?.map?.attempt).toBeGreaterThanOrEqual(0);
  });

  it('uma transição ativa por vez: com ACK manual, o segundo pedido é recusado; a morte prevalece', () => {
    const sim = runSim(21);
    sim.autoAckTransitions = false;
    const ev = recordEvents(sim);
    sim.requestDeparture();
    sim.confirm();
    sim.step();
    const pending = sim.snapshot().run?.pendingTransition;
    expect(pending?.to).toBe('ENTRADA');
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
    // Segundo pedido enquanto o primeiro aguarda o ACK.
    expect(sim.requestTransition('FIM_FATIA', 'confirm-departure-floor-2')).toBe(false);
    expect(ofType(ev, 'flowTransitionRejected').at(-1)?.reason).toBe('pending');
    steps(sim, 30);
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
    expect(sim.ackTransition('id-errado')).toBe(false);
    expect(sim.ackTransition(pending?.id ?? '')).toBe(true);
    expect(sim.snapshot().run?.flowState).toBe('ENTRADA');
    // ENTRADA → EXPLORACAO também aguarda; só uma pendente.
    const next = sim.snapshot().run?.pendingTransition;
    expect(next?.to).toBe('EXPLORACAO');
    sim.ackTransition(next?.id ?? '');
    expect(sim.snapshot().run?.flowState).toBe('EXPLORACAO');
    // Pedido pendente + saúde zero: MORTE imediata, pendente descartada.
    sim.qaCompleteRoom('R0');
    sim.qaCompleteRoom('R1');
    sim.qaCompleteRoom('R2');
    expect(sim.requestTransition('BOSS', 'mandatory-objectives-complete-and-arena-entry-confirmed')).toBe(true);
    sim.setPlayerHealth(0);
    const s = sim.snapshot();
    expect(s.run?.flowState).toBe('MORTE');
    expect(s.run?.pendingTransition).toBeNull();
    expect(s.run?.death?.floor).toBe(1);
    expect(sim.requestTransition('CABINE', 'floor-settlement-and-next-visit-committed')).toBe(false);
    const changes = ofType(ev, 'flowStateChanged').map((e) => e.to);
    expect(changes).toEqual(['ENTRADA', 'EXPLORACAO', 'MORTE']);
  });

  it('nova tentativa com outra viva grava a anterior como abandoned (D-022); terminal não', () => {
    const sim = runSim(71);
    const ev = recordEvents(sim);
    const first = sim.snapshot().run!.runId;
    departCabin(sim);
    sim.newRun(72);
    expect(ofType(ev, 'runAbandoned')).toEqual([expect.objectContaining({ runId: first, flowState: 'EXPLORACAO' })]);
    const second = sim.snapshot().run!;
    expect(second.runId).not.toBe(first);
    expect(second.rootSeed).toBe(72);
    expect(second.flowState).toBe('CABINE');
    sim.setPlayerHealth(0);
    sim.newRun(73);
    expect(ofType(ev, 'runAbandoned')).toHaveLength(1);
  });

  it('confirmação aceita com o jogo pausado (diálogo da UI) e por pressão nova de E', () => {
    const sim = runSim(74);
    departCabin(sim);
    sim.qaCompleteRoom('R0');
    sim.qaCompleteRoom('R1');
    sim.qaGoToRoom('R2');
    sim.qaCompleteRoom('R2');
    useDoor(sim, 'A1');
    expect(sim.snapshot().run?.confirmation?.kind).toBe('enter-arena');
    sim.setPaused(true);
    expect(sim.confirmReturn()).toBe(false);
    expect(sim.confirmArenaEntry()).toBe(true);
    expect(sim.snapshot().run?.flowState).toBe('BOSS');
    sim.setPaused(false);
    // E novo na confirmação de retorno.
    sim.qaKillBoss();
    while (sim.tick < (sim.snapshot().run?.lootUnlockTick ?? 0)) sim.step();
    const door = sim.snapshot().run!.doors[0]!;
    sim.setPlayerPosition(door.anchor.x + 12, door.anchor.y);
    sim.queueAction('interact');
    sim.step();
    expect(sim.snapshot().run?.confirmation?.kind).toBe('return');
    sim.queueAction('interact');
    steps(sim, 3);
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
  });

  it('transição fora da tabela do fluxo é recusada', () => {
    const sim = runSim(4);
    expect(sim.requestTransition('SAQUE', 'boss-dead-and-player-alive-same-step-reward-committed')).toBe(false);
    expect(sim.requestTransition('BOSS', 'qualquer')).toBe(false);
    expect(sim.snapshot().run?.flowState).toBe('CABINE');
  });
});

describe('salas, portas e ondas finitas', () => {
  it('porta da sala em combate fica trancada; arena indisponível até os obrigatórios', () => {
    const sim = runSim(31);
    const ev = recordEvents(sim);
    departCabin(sim);
    useDoor(sim, 'R1');
    expect(room(sim, 'R0').objectiveComplete).toBe(true);
    expect(sim.snapshot().run?.activeRoomId).toBe('R1');
    expect(room(sim, 'R1').doorsLocked).toBe(true);
    useDoor(sim, 'R2');
    expect(ofType(ev, 'doorRejected').at(-1)?.reason).toBe('combat');
    expect(ofType(ev, 'interactionRejected').at(-1)?.reason).toBe('locked');
    expect(sim.snapshot().run?.activeRoomId).toBe('R1');
    // A porta trancada é sólida (locked_door).
    expect(sim.arena.colliders.some((c) => c.tag === 'locked_door')).toBe(true);
    clearActiveRoom(sim);
    expect(room(sim, 'R1').objectiveComplete).toBe(true);
    expect(sim.arena.colliders.some((c) => c.tag === 'locked_door')).toBe(false);
    useDoor(sim, 'R2');
    expect(sim.snapshot().run?.activeRoomId).toBe('R2');
    clearActiveRoom(sim);
    // R2 só conclui com o terminal; a arena continua indisponível.
    expect(room(sim, 'R2').objectiveComplete).toBe(false);
    useDoor(sim, 'A1');
    expect(ofType(ev, 'doorRejected').at(-1)?.reason).toBe('arena-unavailable');
    expect(ofType(ev, 'interactionRejected').at(-1)?.reason).toBe('objective-pending');
    const t = sim.snapshot().run?.terminal;
    expect(t?.active).toBe(true);
    sim.setPlayerPosition((t?.x ?? 0) - 16, t?.y ?? 0);
    sim.queueAction('interact');
    sim.step();
    expect(room(sim, 'R2').objectiveComplete).toBe(true);
    expect(ofType(ev, 'terminalActivated')).toHaveLength(1);
    // Arena: confirmação explícita.
    useDoor(sim, 'A1');
    expect(sim.snapshot().run?.confirmation?.kind).toBe('enter-arena');
    expect(sim.snapshot().run?.flowState).toBe('EXPLORACAO');
    sim.queueAction('confirm');
    steps(sim, 2);
    expect(sim.snapshot().run?.flowState).toBe('BOSS');
    expect(sim.snapshot().run?.activeRoomId).toBe('A1');
    expect(sim.snapshot().run?.boss?.state).toBe('INTRO');
  });

  it('terminal recusa E antes das ondas; recipiente cria arma achada cheia, reserva floor(25%), sem recolher na mesma pressão', () => {
    const sim = runSim(41);
    const ev = recordEvents(sim);
    departCabin(sim);
    sim.qaCompleteRoom('R0');
    sim.qaCompleteRoom('R1');
    sim.qaGoToRoom('R2');
    sim.setWavesEnabled(false);
    const t = sim.snapshot().run!.terminal!;
    sim.setPlayerPosition(t.x - 16, t.y);
    sim.queueAction('interact');
    sim.step();
    expect(ofType(ev, 'terminalRejected').at(-1)?.reason).toBe('waves-pending');
    sim.qaCompleteRoom('R2');
    const c = sim.snapshot().run!.container!;
    expect(c.unlocked).toBe(true);
    sim.setPlayerPosition(c.x - 20, c.y);
    sim.queueAction('interact');
    sim.step();
    const opened = ofType(ev, 'weaponContainerOpened');
    expect(opened).toHaveLength(1);
    const s = sim.snapshot();
    const g = s.groundWeapons.find((k) => k.instanceId === opened[0]?.instanceId);
    expect(g).toBeDefined();
    expect(['W001', 'W002']).toContain(g?.id);
    const def = runCfg.weapons[g!.id];
    expect(g?.magazine).toBe(def.magazineCapacity);
    expect(g?.reserve).toBe(Math.floor(def.reserveCapacity * run.loot.acquisition.foundReserveFraction));
    expect(g?.rarity).toBe('comum');
    expect(s.slots[1]).toBeNull();
    // Nova pressão recolhe para o espaço livre.
    sim.setPlayerPosition(g!.x - 16, g!.y);
    sim.queueAction('interact');
    sim.step();
    expect(sim.snapshot().slots[1]?.instanceId).toBe(g?.instanceId);
    sim.setPlayerPosition(c.x - 20, c.y);
    sim.queueAction('interact');
    sim.step();
    expect(ofType(ev, 'weaponContainerOpened')).toHaveLength(1);
  });

  it('spawn nunca a menos de 96 de P07 na materialização, só em pockets e fora do corredor; orçamento sem renovação', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sim = runSim(seed);
      const events: GameEvent[] = [];
      sim.onEvent((e) => events.push(e));
      let violations = 0;
      sim.onEvent((e) => {
        if (e.type !== 'enemyMaterialized') return;
        const p = sim.player;
        if (Math.hypot(e.x - p.x, e.y - p.y) < run.generation.spawnMinimumPlayerDistance) violations++;
      });
      departCabin(sim);
      useDoor(sim, 'R1');
      clearActiveRoom(sim);
      useDoor(sim, 'O1');
      clearActiveRoom(sim);
      useDoor(sim, 'R1');
      useDoor(sim, 'R2');
      clearActiveRoom(sim);
      // Reentrar numa sala resolvida não renova ondas.
      useDoor(sim, 'R1');
      steps(sim, 120);
      useDoor(sim, 'R2');
      steps(sim, 120);
      expect(violations, `seed ${seed}`).toBe(0);
      const mats = ofType(events, 'enemyMaterialized');
      expect(mats).toHaveLength(30);
      expect(new Set(mats.map((m) => m.enemyId)).size).toBe(30);
      const s = sim.snapshot();
      expect(s.run?.rooms.reduce((n, r) => n + r.encounter.materialized, 0)).toBe(30);
      expect(s.run?.rooms.reduce((n, r) => n + r.encounter.killed, 0)).toBe(30);
      // Pontos de surgimento são os pockets transformados da sala (nunca a cruz segura).
      for (const w of ofType(events, 'enemySpawnWarning')) expect(w.spawnPointId).toMatch(/^p[0-5]$/);
      // Opcional concluído: bônus único de 50 × andar.
      expect(s.run?.score.optionalPoints).toBe(run.score.optionalPerFloor);
    }
  });

  it('aviso de 0,9 s depois de 1 s de entrada; nada nasce sobre P07 parada junto a um pocket', () => {
    const sim = runSim(6);
    const ev = recordEvents(sim);
    departCabin(sim);
    useDoor(sim, 'R1');
    const entered = sim.tick;
    steps(sim, 60);
    const warn = ofType(ev, 'enemySpawnWarning');
    expect(warn.length).toBeGreaterThan(0);
    expect(warn[0]?.tick).toBe(entered + 60);
    const id = warn[0]?.enemyId ?? -1;
    steps(sim, 54);
    expect(ofType(ev, 'enemyMaterialized').find((m) => m.enemyId === id)?.tick).toBe(entered + 60 + 54);
    // P07 sobre um pocket durante o aviso: a emissão volta à fila com o mesmo ID e nasce longe depois.
    const sim2 = runSim(6);
    const ev2 = recordEvents(sim2);
    departCabin(sim2);
    useDoor(sim2, 'R1');
    steps(sim2, 60);
    const first = ofType(ev2, 'enemySpawnWarning')[0]!;
    sim2.playerInvulnerable = true;
    expect(sim2.setPlayerPosition(first.x, first.y + 12)).toBe(true);
    steps(sim2, 54);
    expect(ofType(ev2, 'enemySpawnRescheduled').some((r) => r.enemyId === first.enemyId)).toBe(true);
    steps(sim2, 120);
    for (const m of ofType(ev2, 'enemyMaterialized').filter((k) => k.enemyId === first.enemyId)) {
      expect(Math.hypot(m.x - sim2.player.x, m.y - sim2.player.y)).toBeGreaterThanOrEqual(96);
    }
  });

  it('fios de AM01: aviso primeiro, 8 de dano uma vez por ativação, sem dano no aviso', () => {
    const sim = runSim(13);
    const ev = recordEvents(sim);
    departCabin(sim);
    sim.qaCompleteRoom('R0');
    sim.qaCompleteRoom('R1');
    sim.setWavesEnabled(false);
    sim.qaGoToRoom('R1');
    const wire = sim.snapshot().run!.wires[0]!;
    expect(wire.phase).toBe('warning');
    const cx = wire.rect.x + wire.rect.w / 2;
    const cy = wire.rect.y + wire.rect.h / 2;
    expect(sim.setPlayerPosition(cx, cy)).toBe(true);
    const enter = sim.tick;
    const cyc = run.environment.wires;
    const warnT = Math.round(cyc.warningSeconds * 60);
    const cycle = Math.round((cyc.warningSeconds + cyc.activeSeconds + cyc.restSeconds) * 60);
    steps(sim, warnT - 1);
    expect(ofType(ev, 'damageTaken')).toHaveLength(0);
    sim.step();
    const hits = ofType(ev, 'damageTaken');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.amount).toBe(cyc.damage);
    expect(hits[0]?.attackName).toBe('Fio descoberto');
    expect(hits[0]?.tick).toBe(enter + warnT);
    steps(sim, cycle - 1);
    expect(ofType(ev, 'damageTaken')).toHaveLength(1);
    sim.step();
    expect(ofType(ev, 'damageTaken')).toHaveLength(2);
    expect(sim.snapshot().run?.score.damagedThisFloor).toBe(true);
  });

  it('moeda: 1 por fraco, coleta no alcance 20 e expira em 30 s de combate ativo', () => {
    const sim = runSim(17);
    const ev = recordEvents(sim);
    departCabin(sim);
    sim.setWavesEnabled(false);
    const id = sim.spawnTestEnemy(300, 120, { health: 1, frozen: true, kind: 'E002' });
    expect(id).not.toBeNull();
    sim.killTestEnemy(id ?? -1);
    const coin = ofType(ev, 'coinSpawned')[0];
    expect(coin?.value).toBe(run.loot.weakCoinValue);
    const before = sim.snapshot().run!.coins;
    sim.setPlayerPosition(300, 120 + run.loot.coinPickupRadius + 1);
    sim.step();
    expect(sim.snapshot().run?.coins).toBe(before);
    sim.setPlayerPosition(300, 120 + run.loot.coinPickupRadius);
    sim.step();
    expect(sim.snapshot().run?.coins).toBe(before + 1);
    // Expiração exata em passos inteiros (30 s × 60).
    const id2 = sim.spawnTestEnemy(500, 120, { health: 1, frozen: true });
    sim.killTestEnemy(id2 ?? -1);
    const c2 = ofType(ev, 'coinSpawned')[1]!;
    sim.setPlayerPosition(100, 250);
    steps(sim, run.loot.coinLifetimeActiveSeconds * 60 - 1);
    expect(sim.snapshot().run?.coinPickups.some((c) => c.id === c2.coinId)).toBe(true);
    sim.step();
    expect(ofType(ev, 'coinExpired').map((e) => e.coinId)).toContain(c2.coinId);
  });
});

describe('regressão: stage 1 e 2 no RunSimulation são idênticos à Simulation', () => {
  for (const [name, c] of [
    ['stage 1', cfg],
    ['stage 2', survivalCfg],
  ] as const) {
    it(name, () => {
      const a = new Simulation(c, 99);
      const b = new RunSimulation(c, 99);
      for (let i = 0; i < 900; i++) {
        for (const sim of [a, b]) {
          sim.input.moveX = Math.sign(Math.sin(i / 37));
          sim.input.moveY = Math.sign(Math.cos(i / 53));
          sim.input.aimX = 320 + 200 * Math.cos(i / 20);
          sim.input.aimY = 176 + 100 * Math.sin(i / 20);
          sim.input.fire = i % 7 < 3;
          if (i % 97 === 0) sim.queueAction('dash');
          if (i % 131 === 0) sim.queueAction('reload');
          sim.step();
        }
      }
      expect(b.snapshot()).toEqual(a.snapshot());
      expect(b.snapshot().run).toBeUndefined();
    });
  }
});
