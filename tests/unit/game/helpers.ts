import { loadConfig } from '../../../src/game/config';
import { findTilePath, segmentBlocked, tileCenter } from '../../../src/game/core/arena';
import { RunSimulation } from '../../../src/game/core/run';
import { Simulation } from '../../../src/game/core/simulation';
import type { GameEvent, GameEventType } from '../../../src/shared/contract';

/** Fixture de regressão da Etapa 1 (três armas, mira nos pés, cano em pés + mira × 16). */
export const cfg = loadConfig({ stage: 1 });

/** Simulação de laboratório sem ondas e sem crítico, para cenários isolados. */
export function labSim(options: { waves?: boolean; critical?: boolean } = {}): Simulation {
  const sim = new Simulation(cfg);
  if (!options.waves) sim.setWavesEnabled(false);
  sim.criticalEnabled = options.critical ?? false;
  return sim;
}

export function recordEvents(sim: Simulation): GameEvent[] {
  const events: GameEvent[] = [];
  sim.onEvent((e) => events.push(e));
  return events;
}

export function ofType<T extends GameEventType>(events: GameEvent[], type: T): Array<Extract<GameEvent, { type: T }>> {
  return events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}

export function steps(sim: Simulation, n: number): void {
  for (let i = 0; i < n; i++) sim.step();
}

/** Passos equivalentes a uma duração (arredonda para cima). */
export function stepsFor(seconds: number): number {
  return Math.ceil(seconds * cfg.stepHz - 1e-9);
}

/** Aponta e mantém o disparo por um passo, depois solta. */
export function fireOnce(sim: Simulation, aimX: number, aimY: number): void {
  sim.setAim(aimX, aimY);
  sim.input.fire = true;
  sim.step();
  sim.input.fire = false;
}

export function totalAmmo(sim: Simulation, slot: number): number {
  const w = sim.weapons[slot];
  if (!w) throw new Error(`sem arma no espaço ${slot}`);
  return w.magazine + w.reserve;
}

/** Etapa 2 (sobrevivência): início normal só com W001; D-019 na mira e no cano. */
export const survivalCfg = loadConfig({ stage: 2 });
const survivalLabCfg = loadConfig({ stage: 2, labLoadout: true });

/** Simulação da Etapa 2, por padrão sem ondas e sem crítico. lab = fixture de três armas. */
export function survivalSim(options: { lab?: boolean; waves?: boolean; critical?: boolean } = {}): Simulation {
  const sim = new Simulation(options.lab ? survivalLabCfg : survivalCfg);
  if (!options.waves) sim.setWavesEnabled(false);
  sim.criticalEnabled = options.critical ?? false;
  return sim;
}

/** Etapa 3 (ciclo): tentativa nova em CABINE, sem crítico. */
export const runCfg = loadConfig({ stage: 3 });

export function runSim(seed = 1234, options: { critical?: boolean } = {}): RunSimulation {
  const sim = new RunSimulation(runCfg, seed);
  sim.criticalEnabled = options.critical ?? false;
  return sim;
}

/** Saída pelo balcão da cabine (D-022: sem porta caminhável) até a EXPLORACAO em R0. */
export function departCabin(sim: RunSimulation): void {
  if (!sim.requestDeparture()) throw new Error('saída da cabine recusada');
  sim.confirm();
  steps(sim, 3);
}

/** Bot de teste: mira no inimigo materializado mais próximo, alterna o gatilho e recarrega. */
export function botStep(sim: RunSimulation): void {
  const s = sim.snapshot();
  const p = s.player;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const e of s.enemies) {
    if (e.state === 'SPAWN_WARNING') continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  const b = s.run?.boss;
  if (!best && b && !b.defeated) best = b;
  if (best) {
    sim.setAim(best.x, best.y - 10);
    sim.input.fire = !sim.input.fire;
    // Sem visão (coluna/mobília) ou longe: segue o caminho em tiles até o alvo.
    const tags = sim.cfg.combat.projectileBlockTags;
    const m = sim.currentMuzzle() ?? p;
    const blocked = segmentBlocked(sim.arena, p.x, p.y, m.x, m.y, tags, 3) || segmentBlocked(sim.arena, m.x, m.y, best.x, best.y - 10, tags, 3);
    if (blocked && bestD < 48) {
      // Colado ao alvo com o cano dentro da cobertura: recua para o centro da sala.
      const c = { x: sim.arena.width / 2, y: sim.arena.height / 2 };
      const d = Math.hypot(c.x - p.x, c.y - p.y) || 1;
      sim.input.moveX = (c.x - p.x) / d;
      sim.input.moveY = (c.y - p.y) / d;
    } else if (blocked || bestD > 140) {
      const path = findTilePath(sim.arena, p, best);
      const next = path[0] ? tileCenter(sim.arena, path[0].tx, path[0].ty) : best;
      const d = Math.hypot(next.x - p.x, next.y - p.y) || 1;
      sim.input.moveX = (next.x - p.x) / d;
      sim.input.moveY = (next.y - p.y) / d;
    } else {
      sim.input.moveX = 0;
      sim.input.moveY = 0;
    }
  } else {
    sim.input.fire = false;
    sim.input.moveX = 0;
    sim.input.moveY = 0;
  }
  const w = s.weapons[p.activeWeaponSlot];
  if (w && w.magazine === 0 && w.reload === 'none') {
    if (w.reserve === 0) sim.setWeaponAmmo(p.activeWeaponSlot, w.magazineCapacity, w.reserveCapacity);
    else sim.queueAction('reload');
  }
  sim.step();
}
