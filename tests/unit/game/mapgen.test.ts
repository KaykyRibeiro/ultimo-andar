import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/game/config';
import { generateFloorMap, geometryOf, validateFloorMap, type FloorMap } from '../../../src/game/core/mapgen';
import { deriveSeed, fnv1a32 } from '../../../src/game/core/seeds';

const cfg = loadConfig({ stage: 3 });
const run = cfg.run!;
const SEEDS = 1000;

function mustGenerate(seed: number, options = {}): { map: FloorMap; attemptsTried: number } {
  const r = generateFloorMap(cfg, seed, options);
  if (!r.ok) throw new Error(`seed ${seed}: ${r.error}`);
  return r;
}

describe('sementes da Etapa 3', () => {
  it('FNV-1a 32 em UTF-8 com os campos na ordem de derivationFields (runId não entra)', () => {
    // Vetores conhecidos do FNV-1a 32.
    expect(fnv1a32('')).toBe(2166136261);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
    const fields = { contentVersion: 'etapa3-v1', rootSeed: 7, floor: 1, stream: 'layout', layoutAttempt: 0 };
    expect(deriveSeed(fields)).toBe(fnv1a32('etapa3-v1|7|1|layout|0||'));
    expect(run.random.derivationFields).toEqual(['contentVersion', 'rootSeed', 'floor', 'stream', 'layoutAttempt', 'visitIndex', 'refreshIndex']);
    // Streams independentes: mudar a tentativa só muda layout/população.
    expect(deriveSeed({ ...fields, layoutAttempt: 1 })).not.toBe(deriveSeed(fields));
    expect(deriveSeed({ contentVersion: 'etapa3-v1', rootSeed: 7, floor: 1, stream: 'shop', visitIndex: 0, refreshIndex: 0 })).toBe(fnv1a32('etapa3-v1|7|1|shop||0|0'));
  });
});

describe('gerador procedural do andar 1', () => {
  it(`${SEEDS} sementes geram mapa conectado e válido (ou reserva), com corredor seguro e pockets a >= 96 das chegadas`, () => {
    const combos = new Set<string>();
    let fallbacks = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const { map } = mustGenerate(seed);
      const report = validateFloorMap(cfg, map);
      expect(report.ok, `seed ${seed}: ${report.errors.join('; ')}`).toBe(true);
      for (const check of run.generation.validation) expect(report.checks[check], `${seed} ${check}`).toBe(true);
      if (map.fallback) fallbacks++;
      // Grafo: R0 → R1 → R2 → A1 e R1 ↔ O1, arestas nos dois sentidos.
      expect(map.rooms.map((r) => r.roomId)).toEqual(['R0', 'R1', 'R2', 'O1', 'A1']);
      expect(map.edges).toHaveLength(8);
      const ids = map.rooms.map((r) => r.roomId);
      for (const e of map.edges) expect(ids).toContain(e.to);
      // Corredor seguro de 48 (cruz/anel livre) e spawns fora dele e a >= 96 de alguma chegada, por sala.
      for (const room of map.rooms) {
        const geo = geometryOf(cfg, room);
        for (const lane of geo.lanes) expect(Math.min(lane.w, lane.h)).toBeGreaterThanOrEqual(run.generation.minimumSafeWidth);
        for (const d of geo.doors) expect(d.port === 'W' || d.port === 'E' ? d.opening.h : d.opening.w).toBe(run.generation.doorClearOpening);
        if (room.waves.length > 0) {
          for (const d of geo.doors) {
            const far = geo.pockets.filter((p) => Math.hypot(p.x - d.arrival.x, p.y - d.arrival.y) >= run.generation.spawnMinimumPlayerDistance);
            expect(far.length, `${seed} ${room.roomId} ${d.port}`).toBeGreaterThan(0);
          }
          for (const p of geo.pockets) for (const lane of geo.lanes) expect(p.x >= lane.x && p.x <= lane.x + lane.w && p.y >= lane.y && p.y <= lane.y + lane.h).toBe(false);
        }
      }
      combos.add(map.rooms.map((r) => `${r.roomId}:${r.templateId}:${r.transform}:${r.ports.join('')}`).join('|') + map.variant);
    }
    // 2 variantes × (2 templates × 2 espelhos)² = 32 combinações espaciais; mil seeds cobrem todas.
    expect(combos.size).toBe(32);
    expect(fallbacks).toBe(0);
  });

  it('mesma seed gera o mesmo mapa e a mesma população; seeds diferentes variam', () => {
    for (const seed of [0, 1, 42, 12345, 0xffffffff]) {
      const a = mustGenerate(seed).map;
      const b = mustGenerate(seed).map;
      expect(b).toEqual(a);
    }
    const layouts = new Set<string>();
    const populations = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const m = mustGenerate(seed).map;
      layouts.add(JSON.stringify(m.rooms.map((r) => [r.templateId, r.transform, r.ports])));
      populations.add(JSON.stringify(m.rooms.map((r) => r.waves)));
    }
    expect(layouts.size).toBeGreaterThan(1);
    expect(populations.size).toBeGreaterThan(1);
  });

  it('orçamento de horda: B(1)=30 (R1 12, R2 12, O1 6), ondas de seis no máximo, 15 E001 + 15 E002, IDs únicos', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { map } = mustGenerate(seed);
      const by = Object.fromEntries(map.rooms.map((r) => [r.roomId, r]));
      const count = (id: string) => by[id]?.waves.reduce((n, w) => n + w.emissions.length, 0) ?? 0;
      expect([count('R0'), count('R1'), count('R2'), count('O1'), count('A1')]).toEqual([0, 12, 12, 6, 0]);
      const all = map.rooms.flatMap((r) => r.waves.flatMap((w) => w.emissions));
      expect(all).toHaveLength(run.population.regularBudgetBase + run.population.regularBudgetPerFloor * 1);
      expect(all.filter((e) => e.enemy === 'E001')).toHaveLength(15);
      expect(all.filter((e) => e.enemy === 'E002')).toHaveLength(15);
      expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
      for (const r of map.rooms) {
        const plan = (run.population.encounters as Record<string, Array<Record<string, number>>>)[r.roomId] ?? [];
        r.waves.forEach((w, i) => {
          expect(w.emissions.length).toBeLessThanOrEqual(6);
          expect(w.emissions.filter((e) => e.enemy === 'E001')).toHaveLength(plan[i]?.E001 ?? 0);
          expect(w.emissions.filter((e) => e.enemy === 'E002')).toHaveLength(plan[i]?.E002 ?? 0);
          for (const e of w.emissions) expect(e.pocketStart).toBeGreaterThanOrEqual(0);
        });
      }
    }
  });

  it('vinte candidatos recusados → reserva AM01-safe-v1 validada pelo mesmo contrato', () => {
    const r = mustGenerate(77, { rejectAttempts: run.generation.maxAttempts });
    expect(r.attemptsTried).toBe(run.generation.maxAttempts + 1);
    expect(r.map.fallback).toBe(true);
    expect(r.map.fallbackId).toBe('AM01-safe-v1');
    expect(r.map.attempt).toBe(-1);
    expect(Object.fromEntries(r.map.rooms.map((k) => [k.roomId, k.templateId]))).toEqual(run.generation.fallback.templateByNode);
    expect(r.map.rooms.every((k) => k.transform === 'identity')).toBe(true);
    expect(validateFloorMap(cfg, r.map).ok).toBe(true);
    // Recusar só algumas tentativas: aceita a seguinte; a população acompanha a tentativa aceita.
    const partial = mustGenerate(77, { rejectAttempts: 3 });
    expect(partial.map.attempt).toBe(3);
    expect(partial.map).toEqual(mustGenerate(77, { rejectAttempts: 3 }).map);
  });

  it('reserva corrompida é recusada com erro, sem mapa inválido', () => {
    const r = generateFloorMap(cfg, 5, { rejectAttempts: run.generation.maxAttempts, corruptFallback: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/reserva/);
  });

  it('validação recusa grafo desconectado, porta incompatível e orçamento alterado', () => {
    const { map } = mustGenerate(9);
    const broken: FloorMap = { ...map, edges: map.edges.filter((e) => e.to !== 'O1' && e.from !== 'O1') };
    const r1 = validateFloorMap(cfg, broken);
    expect(r1.ok).toBe(false);
    expect(r1.checks['connected-graph']).toBe(false);
    const ports: FloorMap = { ...map, edges: map.edges.map((e) => (e.from === 'R0' ? { ...e, toPort: 'N' as const } : e)) };
    expect(validateFloorMap(cfg, ports).checks['compatible-ports']).toBe(false);
    const budget: FloorMap = { ...map, rooms: map.rooms.map((r) => (r.roomId === 'R1' ? { ...r, waves: r.waves.slice(0, 1) } : r)) };
    expect(validateFloorMap(cfg, budget).checks['budget-and-finite-ids']).toBe(false);
  });
});
