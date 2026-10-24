// Gerador procedural do andar 1 (spec-ciclo.md, "Sementes, grafo e catálogo modular" e "Objetivos, recursos e hordas").
// Funções puras: mesma seed raiz e versão de conteúdo → mesmo mapa e mesma população. Até maxAttempts candidatos
// validados; depois o layout seguro AM01-safe-v1, validado pelo mesmo contrato; se até ele falhar, erro explícito.
import type { Vec2 } from '../../shared/contract';
import type { GameConfig, RunData, SolidTag } from '../config';
import { circleBlockedStatic, segmentBlocked, sweepCircleStatic, type Arena } from './arena';
import { circleOverlapsRect, type Rect } from './geometry';
import { scatterPoints } from './pickups';
import { Rng } from './rng';
import { buildRoomArena, oppositePort, roomGeometry, type Port, type RoomGeometry, type RoomRole, type RoomTransform } from './rooms';
import { deriveSeed } from './seeds';

export type MapVariant = 'optional-north' | 'optional-south';
export type EnemyKind = 'E001' | 'E002';

export interface Emission {
  /** ID estável da emissão: '<sala>:w<onda>:e<índice>'. Reagendar mantém o ID; nunca é renovável. */
  id: string;
  enemy: EnemyKind;
  /** Primeiro pocket a testar (índice do stream population); depois percorre circularmente. */
  pocketStart: number;
}

export interface WavePlan {
  index: number;
  emissions: Emission[];
}

export interface RoomPlan {
  roomId: string;
  role: RoomRole;
  templateId: string;
  transform: RoomTransform;
  grid: Vec2;
  ports: Port[];
  objective: string;
  budget: number;
  waves: WavePlan[];
}

export interface MapEdge {
  from: string;
  port: Port;
  to: string;
  toPort: Port;
}

export interface FloorMap {
  id: string;
  floor: number;
  environmentId: string;
  contentVersion: string;
  rootSeed: number;
  variant: MapVariant;
  /** Índice do candidato aceito (0…maxAttempts−1) ou −1 para o layout de reserva. */
  attempt: number;
  fallback: boolean;
  fallbackId: string | null;
  rooms: RoomPlan[];
  /** Arestas nos dois sentidos. */
  edges: MapEdge[];
}

export type ValidationCheck = RunData['generation']['validation'][number];

export interface ValidationReport {
  ok: boolean;
  checks: Record<string, boolean>;
  errors: string[];
}

export type GenerationResult =
  | { ok: true; map: FloorMap; attemptsTried: number; failures: Array<{ attempt: number; errors: string[] }> }
  | { ok: false; error: string; attemptsTried: number; failures: Array<{ attempt: number; errors: string[] }> };

export interface GenerateOptions {
  floor?: number;
  /** QA/teste: os N primeiros candidatos são tratados como inválidos (força o caminho de reserva). */
  rejectAttempts?: number;
  /** QA/teste: dados de reserva corrompidos (template inexistente) para provar a recusa com erro. */
  corruptFallback?: boolean;
}

function runOf(cfg: GameConfig): RunData {
  if (!cfg.run) throw new Error('mapa procedural exige stage 3 (etapa3.json)');
  return cfg.run;
}

const GRID_STEP: Record<Port, Vec2> = { W: { x: -1, y: 0 }, E: { x: 1, y: 0 }, N: { x: 0, y: -1 }, S: { x: 0, y: 1 } };

/** Candidato `attempt` (layout) ou de reserva; a população vem do stream population da mesma tentativa. */
function buildCandidate(cfg: GameConfig, rootSeed: number, floor: number, attempt: number, fallback: boolean, corrupt = false): FloorMap {
  const run = runOf(cfg);
  const g = run.generation;
  const contentVersion = run.persistence.contentVersion;
  const layout = new Rng(deriveSeed({ contentVersion, rootSeed, floor, stream: 'layout', layoutAttempt: attempt }));
  const population = new Rng(deriveSeed({ contentVersion, rootSeed, floor, stream: 'population', layoutAttempt: attempt }));
  const variants = g.graphVariants as MapVariant[];
  const variant: MapVariant = fallback ? 'optional-north' : (variants[layout.int(variants.length)] ?? 'optional-north');
  const transforms: RoomTransform[] = ['identity', 'mirror-y'];
  const fb = g.fallback.templateByNode as Record<string, string>;

  const rooms: RoomPlan[] = g.nodes.map((n) => {
    const grid = { x: n.grid.x, y: n.id === 'O1' && variant === 'optional-south' ? -n.grid.y : n.grid.y };
    let templateId = n.templates[0] ?? '';
    let transform: RoomTransform = 'identity';
    if (fallback) {
      templateId = corrupt ? `${fb[n.id] ?? ''}-corrompido` : (fb[n.id] ?? templateId);
    } else if (n.templates.length > 1) {
      // Só salas normais variam template e espelho; entrada, opcional e arena usam identidade.
      templateId = n.templates[layout.int(n.templates.length)] ?? templateId;
      transform = transforms[layout.int(transforms.length)] ?? 'identity';
    }
    return {
      roomId: n.id,
      role: n.role as RoomRole,
      templateId,
      transform,
      grid,
      ports: [],
      objective: n.objective,
      budget: n.budget,
      waves: [],
    };
  });
  const byId = new Map(rooms.map((r) => [r.roomId, r]));
  const edges: MapEdge[] = [];
  for (const e of g.edges) {
    let port = e.port as Port;
    if (e.to === 'O1' && variant === 'optional-south' && port === 'N') port = 'S';
    const toPort = oppositePort(port);
    edges.push({ from: e.from, port, to: e.to, toPort }, { from: e.to, port: toPort, to: e.from, toPort: port });
    byId.get(e.from)?.ports.push(port);
    byId.get(e.to)?.ports.push(toPort);
  }

  // População: ordem dos tipos embaralhada e pocket inicial por emissão, ambos do stream population.
  const encounters = run.population.encounters as Record<string, Array<Record<string, number>>>;
  const pocketCount = g.populationPockets.length;
  for (const room of rooms) {
    const waves = encounters[room.roomId] ?? [];
    room.waves = waves.map((counts, wi) => {
      const kinds: EnemyKind[] = [];
      for (const id of run.population.allowedEnemyIds as EnemyKind[]) for (let k = 0; k < (counts[id] ?? 0); k++) kinds.push(id);
      for (let i = kinds.length - 1; i > 0; i--) {
        const j = population.int(i + 1);
        [kinds[i], kinds[j]] = [kinds[j] as EnemyKind, kinds[i] as EnemyKind];
      }
      return { index: wi, emissions: kinds.map((enemy, ei) => ({ id: `${room.roomId}:w${wi}:e${ei}`, enemy, pocketStart: population.int(pocketCount) })) };
    });
  }
  return {
    id: `${run.stage.environmentId}-f${floor}-${fallback ? g.fallback.id : `a${attempt}`}`,
    floor,
    environmentId: run.stage.environmentId,
    contentVersion,
    rootSeed: rootSeed >>> 0,
    variant,
    attempt: fallback ? -1 : attempt,
    fallback,
    fallbackId: fallback ? g.fallback.id : null,
    rooms,
    edges,
  };
}

export function generateFloorMap(cfg: GameConfig, rootSeed: number, options: GenerateOptions = {}): GenerationResult {
  const run = runOf(cfg);
  const floor = options.floor ?? 1;
  const max = run.generation.maxAttempts;
  const failures: Array<{ attempt: number; errors: string[] }> = [];
  for (let attempt = 0; attempt < max; attempt++) {
    const map = buildCandidate(cfg, rootSeed, floor, attempt, false);
    const report = attempt < (options.rejectAttempts ?? 0) ? { ok: false, errors: ['rejeitado pelo QA (rejectAttempts)'] } : validateFloorMap(cfg, map);
    if (report.ok) return { ok: true, map, attemptsTried: attempt + 1, failures };
    failures.push({ attempt, errors: report.errors });
  }
  // Reserva pré-validada: mesmos critérios; a população usa o índice maxAttempts no stream population.
  let map: FloorMap;
  try {
    map = buildCandidate(cfg, rootSeed, floor, max, true, options.corruptFallback);
  } catch (err) {
    return { ok: false, error: `reserva inválida: ${(err as Error).message}`, attemptsTried: max + 1, failures };
  }
  let report: ValidationReport;
  try {
    report = validateFloorMap(cfg, map);
  } catch (err) {
    report = { ok: false, checks: {}, errors: [(err as Error).message] };
  }
  if (!report.ok) return { ok: false, error: `reserva ${run.generation.fallback.id} falhou: ${report.errors.join('; ')}`, attemptsTried: max + 1, failures };
  return { ok: true, map, attemptsTried: max + 1, failures };
}

// ------------------------------------------------------------------ validação

/** Recursos com posição por sala (tiles → mundo), usados pela validação e pela simulação. */
export interface RoomResources {
  crates: Array<{ id: string; position: Vec2; capsules: number; radii: number[]; angles: number[] }>;
  container: { id: string; position: Vec2 } | null;
  terminal: Vec2 | null;
  bossStart: Vec2 | null;
  playerEntry: Vec2 | null;
  reward: Vec2 | null;
}

export function roomResources(cfg: GameConfig, room: Pick<RoomPlan, 'roomId' | 'role'>): RoomResources {
  const run = runOf(cfg);
  const g = run.generation;
  const ts = g.tileSize;
  const w = (p: Vec2): Vec2 => ({ x: p.x * ts, y: p.y * ts });
  const sv = cfg.survival.supplies;
  const crates: RoomResources['crates'] = g.routeCrates
    .filter((c) => c.roomId === room.roomId)
    .map((c) => ({ id: c.id, position: w(c.position), capsules: g.routeCrateCapsules, radii: [sv.scatterRadius], angles: [...sv.scatterAnglesDegrees] }));
  const boss = room.role === 'boss';
  if (boss) {
    const sc = run.boss.supplyScatter;
    for (const s of run.boss.supplies) crates.push({ id: s.id, position: w(s.position), capsules: s.capsules, radii: [...sc.radii], angles: [...sc.anglesDegrees] });
  }
  const wc = g.weaponContainer;
  return {
    crates,
    container: wc.roomId === room.roomId ? { id: wc.id, position: w(wc.position) } : null,
    terminal: g.energyTerminal.roomId === room.roomId ? w(g.energyTerminal.position) : null,
    bossStart: boss ? w(run.boss.initialPosition) : null,
    playerEntry: boss ? w(run.boss.playerEntryPosition) : room.role === 'entry' ? w(g.ports.W.arrival) : null,
    reward: boss ? w(run.boss.reward.position) : null,
  };
}

export function geometryOf(cfg: GameConfig, room: Pick<RoomPlan, 'templateId' | 'transform' | 'ports' | 'role'>): RoomGeometry {
  return roomGeometry(runOf(cfg), { templateId: room.templateId, transform: room.transform, ports: room.ports, role: room.role });
}

const roomCache = new Map<string, string[]>();

/** Valida grafo, portas e orçamento do mapa inteiro; cada sala (template × espelho × portas × papel) uma vez por processo. */
export function validateFloorMap(cfg: GameConfig, map: FloorMap): ValidationReport {
  const run = runOf(cfg);
  const g = run.generation;
  const errors: string[] = [];
  const fail: Record<string, string[]> = {};
  const add = (check: ValidationCheck | string, msg: string): void => {
    (fail[check] ??= []).push(msg);
    errors.push(`${check}: ${msg}`);
  };
  const byId = new Map(map.rooms.map((r) => [r.roomId, r]));

  // Grafo conectado a partir de R0 e portas compatíveis (oposta, adjacência na grade, disponível no template).
  if (map.rooms.length !== g.totalRooms || map.rooms.length > g.roomCap) add('connected-graph', `salas ${map.rooms.length} ≠ ${g.totalRooms}`);
  const seen = new Set<string>();
  const queue = [map.rooms[0]?.roomId ?? ''];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    for (const e of map.edges) if (e.from === id) queue.push(e.to);
  }
  for (const r of map.rooms) if (!seen.has(r.roomId)) add('connected-graph', `${r.roomId} desconectada`);
  for (const e of map.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) {
      add('compatible-ports', `aresta pendurada ${e.from}→${e.to}`);
      continue;
    }
    const step = GRID_STEP[e.port];
    if (e.toPort !== oppositePort(e.port) || a.grid.x + step.x !== b.grid.x || a.grid.y + step.y !== b.grid.y) add('compatible-ports', `${e.from}.${e.port}→${e.to}.${e.toPort}`);
    const t = g.templates.find((k) => k.id === a.templateId);
    if (!t || !(t.availablePorts as string[]).includes(e.port)) add('compatible-ports', `${a.roomId} sem porta ${e.port}`);
  }
  const mandatory = map.rooms.filter((r) => r.role === 'entry' || r.role === 'mandatory').length;
  if (mandatory !== g.mandatoryRoomsBeforeArena) add('connected-graph', `rota antes da arena com ${mandatory} salas`);

  // Orçamento finito e IDs únicos.
  const ids = new Set<string>();
  let total = 0;
  const perType: Record<string, number> = {};
  for (const r of map.rooms) {
    let roomTotal = 0;
    for (const w of r.waves) {
      if (w.emissions.length > run.population.floor1SimultaneousCap) add('budget-and-finite-ids', `${r.roomId} onda ${w.index} excede o teto simultâneo`);
      for (const e of w.emissions) {
        if (ids.has(e.id)) add('budget-and-finite-ids', `ID repetido ${e.id}`);
        ids.add(e.id);
        roomTotal += run.population.weakCost;
        perType[e.enemy] = (perType[e.enemy] ?? 0) + 1;
        if (!(run.population.allowedEnemyIds as string[]).includes(e.enemy)) add('budget-and-finite-ids', `${e.enemy} não permitido`);
      }
    }
    if (roomTotal !== r.budget) add('budget-and-finite-ids', `${r.roomId} gasta ${roomTotal} ≠ ${r.budget}`);
    total += roomTotal;
  }
  const B = run.population.regularBudgetBase + run.population.regularBudgetPerFloor * map.floor;
  if (total !== B || total !== run.population.floor1Budget) add('budget-and-finite-ids', `orçamento ${total} ≠ B(${map.floor})=${B}`);
  for (const [k, n] of Object.entries(perType)) if (n > run.population.sameTypeCap) add('budget-and-finite-ids', `${k} ${n} > teto por tipo`);

  for (const r of map.rooms) {
    const key = `${r.roomId}|${r.role}|${r.templateId}|${r.transform}|${[...r.ports].sort().join('')}`;
    let roomErrors = roomCache.get(key);
    if (!roomErrors) {
      roomErrors = validateRoom(cfg, r);
      roomCache.set(key, roomErrors);
    }
    for (const e of roomErrors) {
      const [check, ...rest] = e.split(': ');
      add(check ?? 'room', `${r.roomId}: ${rest.join(': ')}`);
    }
  }
  const checks: Record<string, boolean> = {};
  for (const c of g.validation) checks[c] = !fail[c];
  return { ok: errors.length === 0, checks, errors };
}

/** Passo da grade de espaço de configuração do círculo de P07 (unidades de mundo). */
const CSPACE_STEP = 8;

function walkTags(cfg: GameConfig): ReadonlySet<SolidTag> {
  const out = new Set(cfg.combat.movementSolidTags);
  out.delete('enemy_body');
  out.delete('player_body');
  return out;
}

/** Células alcançáveis a pé (círculo r de P07 livre, passos ortogonais varridos) a partir de `start`. */
function reachableCells(arena: Arena, start: Vec2, r: number, tags: ReadonlySet<SolidTag>): Vec2[] {
  const cols = Math.floor(arena.width / CSPACE_STEP);
  const rows = Math.floor(arena.height / CSPACE_STEP);
  const center = (i: number, j: number): Vec2 => ({ x: (i + 0.5) * CSPACE_STEP, y: (j + 0.5) * CSPACE_STEP });
  const free = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) free[j * cols + i] = circleBlockedStatic(arena, center(i, j).x, center(i, j).y, r, tags) ? 0 : 1;
  // Célula inicial: a livre mais próxima do ponto de partida com segmento varrido livre.
  let best = -1;
  let bestD = Infinity;
  for (let k = 0; k < free.length; k++) {
    if (!free[k]) continue;
    const c = center(k % cols, Math.floor(k / cols));
    const d = (c.x - start.x) ** 2 + (c.y - start.y) ** 2;
    if (d < bestD && d <= (2 * CSPACE_STEP) ** 2 && !sweepCircleStatic(arena, start.x, start.y, c.x - start.x, c.y - start.y, r, tags)) {
      bestD = d;
      best = k;
    }
  }
  const out: Vec2[] = [];
  if (best < 0) return out;
  const seen = new Uint8Array(cols * rows);
  const q = [best];
  seen[best] = 1;
  for (let h = 0; h < q.length; h++) {
    const k = q[h] as number;
    const i = k % cols;
    const j = (k - i) / cols;
    const c = center(i, j);
    out.push(c);
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const n = nj * cols + ni;
      if (seen[n] || !free[n]) continue;
      const nc = center(ni, nj);
      if (sweepCircleStatic(arena, c.x, c.y, nc.x - c.x, nc.y - c.y, r, tags)) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  return out;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function inAnyRect(p: Vec2, rects: readonly Rect[], pad = 0): boolean {
  return rects.some((r) => circleOverlapsRect(p.x, p.y, pad, r) || (pad === 0 && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h));
}

/** Critérios por sala (geometria local, todas as portas do grafo destrancadas). */
function validateRoom(cfg: GameConfig, room: RoomPlan): string[] {
  const run = runOf(cfg);
  const g = run.generation;
  const errors: string[] = [];
  const add = (check: ValidationCheck, msg: string): void => {
    errors.push(`${check}: ${msg}`);
  };
  const geo = geometryOf(cfg, room);
  const arena = buildRoomArena(cfg, geo);
  const res = roomResources(cfg, room);
  const pr = cfg.player.radius;
  const walk = walkTags(cfg);
  const pick = cfg.combat.pickupBlockTags;
  const furniture = [...geo.columns, ...geo.phaseable];

  // Abertura física de cada porta: 48 de chão livre, P07 r9 passa; aproximação de 96 sem sólido nem fio.
  for (const d of geo.doors) {
    const span = d.port === 'W' || d.port === 'E' ? d.opening.h : d.opening.w;
    if (Math.abs(span - g.doorClearOpening) > 1e-9 || g.doorClearOpening > g.doorFrameSpan) add('safe-entry-and-door-opening', `porta ${d.port} abre ${span}`);
    if (arena.colliders.some((c) => walk.has(c.tag) && rectsOverlap(c.rect, d.opening))) add('safe-entry-and-door-opening', `porta ${d.port} obstruída`);
    if ([...furniture, ...geo.wires].some((r) => rectsOverlap(r, d.approach))) add('safe-entry-and-door-opening', `aproximação ${d.port} ocupada`);
    if (2 * pr >= g.doorClearOpening) add('safe-entry-and-door-opening', 'P07 não cabe na abertura');
    for (const p of [d.anchor, d.arrival]) {
      if (circleBlockedStatic(arena, p.x, p.y, pr, walk)) add('safe-entry-and-door-opening', `ponto da porta ${d.port} bloqueado`);
      if (inAnyRect(p, geo.wires, pr)) add('safe-entry-and-door-opening', `ponto da porta ${d.port} sobre fio`);
    }
  }
  if (res.playerEntry && (circleBlockedStatic(arena, res.playerEntry.x, res.playerEntry.y, pr, walk) || inAnyRect(res.playerEntry, geo.wires, pr))) {
    add('safe-entry-and-door-opening', 'entrada de P07 insegura');
  }
  if (res.reward && (inAnyRect(res.reward, geo.wires, 24) || inAnyRect(res.reward, geo.columns, 24))) add('safe-entry-and-door-opening', 'recompensa sobre fio/coluna');

  // Corredor seguro: cruz (salas normais) ou anel (arena) sem mobília, colunas, fios ou pockets; largura >= 48.
  for (const lane of geo.lanes) {
    if (Math.min(lane.w, lane.h) < g.minimumSafeWidth) add('48-unit-safe-corridor', `faixa ${lane.w}×${lane.h}`);
    if ([...furniture, ...geo.wires].some((r) => rectsOverlap(r, lane))) add('48-unit-safe-corridor', `faixa ocupada (${lane.x},${lane.y})`);
  }
  if (geo.innerBox) {
    const ring = Math.min(geo.innerBox.x - g.tileSize, geo.innerBox.y - g.tileSize, geo.widthTiles * g.tileSize - g.tileSize - (geo.innerBox.x + geo.innerBox.w), geo.heightTiles * g.tileSize - g.tileSize - (geo.innerBox.y + geo.innerBox.h));
    if (ring < g.minimumSafeWidth) add('48-unit-safe-corridor', `anel ${ring}`);
  }

  // Duas direções de escape em torno de cada fio: ao menos dois lados com faixa livre de 1 tile.
  const ts = g.tileSize;
  for (const w of geo.wires) {
    const sides: Rect[] = [
      { x: w.x - ts, y: w.y, w: ts, h: w.h },
      { x: w.x + w.w, y: w.y, w: ts, h: w.h },
      { x: w.x, y: w.y - ts, w: w.w, h: ts },
      { x: w.x, y: w.y + w.h, w: w.w, h: ts },
    ];
    const free = sides.filter((s) => !arena.colliders.some((c) => walk.has(c.tag) && rectsOverlap(c.rect, s)) && !geo.wires.some((o) => o !== w && rectsOverlap(o, s))).length;
    if (free < 2) add('two-escape-directions-around-hazards', `fio (${w.x},${w.y}) com ${free} saídas`);
  }

  // Percurso a pé até portas, recursos e objetivos; coleta sem atravessar parede.
  const start = res.playerEntry ?? geo.doors[0]?.arrival;
  if (!start) {
    add('walkable-player-radius', 'sala sem ponto de entrada');
    return errors;
  }
  const cells = reachableCells(arena, start, pr, walk);
  const reach = (target: Vec2, radius: number, tags: ReadonlySet<SolidTag>): boolean =>
    cells.some((c) => (c.x - target.x) ** 2 + (c.y - target.y) ** 2 <= radius * radius && !segmentBlocked(arena, c.x, c.y, target.x, target.y, tags));
  const ir = cfg.survival.interaction.radius;
  for (const d of geo.doors) {
    if (!reach(d.anchor, ir, pick)) add('walkable-player-radius', `porta ${d.port} inalcançável`);
    if (!reach(d.arrival, CSPACE_STEP * 1.5, walk)) add('walkable-player-radius', `chegada ${d.port} inalcançável`);
  }
  const eTargets: Array<[string, Vec2 | null]> = [
    ['recipiente', res.container?.position ?? null],
    ['terminal', res.terminal],
  ];
  for (const c of res.crates) eTargets.push([c.id, c.position]);
  for (const [name, p] of eTargets) {
    if (p && !reach(p, ir, pick)) add('reachable-resources-and-pickup-segments', `${name} inalcançável`);
  }
  const capR = cfg.survival.capsules.pickupRadius;
  for (const c of res.crates) {
    const pts = c.radii.flatMap((r) => scatterPoints(arena, c.position, r, c.angles, pick));
    if (pts.length !== c.capsules) add('reachable-resources-and-pickup-segments', `${c.id} espalha ${pts.length} ≠ ${c.capsules}`);
    if (pts.some((p) => !reach(p, capR, pick))) add('reachable-resources-and-pickup-segments', `cápsula de ${c.id} inalcançável`);
  }
  if (res.reward && !reach(res.reward, capR, pick)) add('reachable-resources-and-pickup-segments', 'recompensa inalcançável');
  if (res.bossStart && circleBlockedStatic(arena, res.bossStart.x, res.bossStart.y, run.boss.colliderRadius, walk)) add('walkable-player-radius', 'B001 sem espaço inicial');

  // Pockets fora da faixa reservada, livres de sólido/fio para o maior colisor fraco, e ao menos um a >= 96 de cada chegada.
  const er = Math.max(cfg.enemy.radius, run.enemyE002.colliderRadius);
  for (const [i, p] of geo.pockets.entries()) {
    if (inAnyRect(p, geo.lanes, er)) add('spawn-outside-reserved-corridor', `pocket ${i} na faixa segura`);
    if (circleBlockedStatic(arena, p.x, p.y, er, walk) || inAnyRect(p, geo.wires, er)) add('spawn-outside-reserved-corridor', `pocket ${i} bloqueado`);
    if (!reach(p, CSPACE_STEP * 2 + er, walk)) add('spawn-outside-reserved-corridor', `pocket ${i} isolado`);
  }
  if (room.waves.length > 0) {
    const minD = g.spawnMinimumPlayerDistance;
    for (const d of geo.doors) {
      const ok = geo.pockets.filter((p) => Math.hypot(p.x - d.arrival.x, p.y - d.arrival.y) >= minD).length;
      if (ok === 0) add('spawn-distance-96-at-materialization', `nenhum pocket a >= ${minD} da chegada ${d.port}`);
    }
  }
  return errors;
}

/** Listagem compacta para QA (listMap). */
export function describeMap(cfg: GameConfig, map: FloorMap): {
  id: string;
  variant: MapVariant;
  attempt: number;
  fallback: boolean;
  rooms: Array<{ roomId: string; templateId: string; transform: RoomTransform; ports: Port[]; objective: string; budget: number; waves: Array<{ E001: number; E002: number; emissionIds: string[] }> }>;
  edges: MapEdge[];
} {
  void cfg;
  return {
    id: map.id,
    variant: map.variant,
    attempt: map.attempt,
    fallback: map.fallback,
    rooms: map.rooms.map((r) => ({
      roomId: r.roomId,
      templateId: r.templateId,
      transform: r.transform,
      ports: [...r.ports],
      objective: r.objective,
      budget: r.budget,
      waves: r.waves.map((w) => ({
        E001: w.emissions.filter((e) => e.enemy === 'E001').length,
        E002: w.emissions.filter((e) => e.enemy === 'E002').length,
        emissionIds: w.emissions.map((e) => e.id),
      })),
    })),
    edges: map.edges.map((e) => ({ ...e })),
  };
}
