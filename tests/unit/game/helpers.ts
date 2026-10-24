import { loadConfig } from '../../../src/game/config';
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
