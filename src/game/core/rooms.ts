// Salas modulares de AM01 (spec-ciclo.md, "Sementes, grafo e catálogo modular"): templates em tiles de 32,
// transformação identidade ou espelho vertical, portas do grafo recortando a borda e colisores em mundo.
import type { Vec2 } from '../../shared/contract';
import type { GameConfig, RunData, SolidTag } from '../config';
import type { Arena, StaticCollider } from './arena';
import { circleOverlapsRect, type Rect } from './geometry';

export type Port = 'W' | 'E' | 'N' | 'S';
export type RoomTransform = 'identity' | 'mirror-y';
export type RoomRole = 'entry' | 'mandatory' | 'optional' | 'boss' | 'cabin';

export const PORTS: readonly Port[] = ['W', 'E', 'N', 'S'];

export interface DoorGeometry {
  port: Port;
  /** Abertura física (48) recortada na borda, em mundo local da sala. */
  opening: Rect;
  /** Ponto de interação (E) e ponto de chegada de quem entra por esta porta. */
  anchor: Vec2;
  arrival: Vec2;
  /** Faixa de aproximação (96 de largura) diante da porta. */
  approach: Rect;
}

export interface RoomGeometry {
  widthTiles: number;
  heightTiles: number;
  tileSize: number;
  walls: Rect[];
  columns: Rect[];
  phaseable: Rect[];
  wires: Rect[];
  doors: DoorGeometry[];
  /** Pontos de surgimento (pockets) já transformados. */
  pockets: Vec2[];
  /** Cruz (salas normais) ou anel (arena), sem perigos, mobília ou spawns. */
  lanes: Rect[];
  /** Arena: caixa interna cujo complemento é o anel seguro. */
  innerBox: Rect | null;
}

interface TileRectLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Template = RunData['generation']['templates'][number];

export function templateById(run: RunData, id: string): Template {
  const t = run.generation.templates.find((k) => k.id === id);
  if (!t) throw new Error(`etapa3.json: template desconhecido ${id}`);
  return t;
}

/** Espelho vertical: ponto y → H − y; retângulo y → H − y − h; N ↔ S. */
export function transformPoint(p: Vec2, t: RoomTransform, heightTiles: number): Vec2 {
  return t === 'mirror-y' ? { x: p.x, y: heightTiles - p.y } : { x: p.x, y: p.y };
}

export function transformRect(r: TileRectLike, t: RoomTransform, heightTiles: number): TileRectLike {
  return t === 'mirror-y' ? { x: r.x, y: heightTiles - r.y - r.height, width: r.width, height: r.height } : { ...r };
}

export function transformPort(p: Port, t: RoomTransform): Port {
  if (t !== 'mirror-y') return p;
  return p === 'N' ? 'S' : p === 'S' ? 'N' : p;
}

export function oppositePort(p: Port): Port {
  return p === 'W' ? 'E' : p === 'E' ? 'W' : p === 'N' ? 'S' : 'N';
}

const tileRect = (r: TileRectLike, ts: number): Rect => ({ x: r.x * ts, y: r.y * ts, w: r.width * ts, h: r.height * ts });
const tilePoint = (p: Vec2, ts: number): Vec2 => ({ x: p.x * ts, y: p.y * ts });

/** Abertura de 48 centrada no anchor da porta, atravessando a espessura da borda (1 tile). */
function doorGeometry(run: RunData, port: Port, widthTiles: number, heightTiles: number): DoorGeometry {
  const g = run.generation;
  const ts = g.tileSize;
  const def = g.ports[port];
  const anchor = tilePoint(def.anchor, ts);
  const arrival = tilePoint(def.arrival, ts);
  const half = g.doorClearOpening / 2;
  const lane = g.approachLaneWidth / 2;
  const W = widthTiles * ts;
  const H = heightTiles * ts;
  switch (port) {
    case 'W':
      return { port, anchor, arrival, opening: { x: 0, y: anchor.y - half, w: ts, h: 2 * half }, approach: { x: ts, y: anchor.y - lane, w: 2 * ts, h: 2 * lane } };
    case 'E':
      return { port, anchor, arrival, opening: { x: W - ts, y: anchor.y - half, w: ts, h: 2 * half }, approach: { x: W - 3 * ts, y: anchor.y - lane, w: 2 * ts, h: 2 * lane } };
    case 'N':
      return { port, anchor, arrival, opening: { x: anchor.x - half, y: 0, w: 2 * half, h: ts }, approach: { x: anchor.x - lane, y: ts, w: 2 * lane, h: 2 * ts } };
    case 'S':
      return { port, anchor, arrival, opening: { x: anchor.x - half, y: H - ts, w: 2 * half, h: ts }, approach: { x: anchor.x - lane, y: H - 3 * ts, w: 2 * lane, h: 2 * ts } };
  }
}

/** Borda de um tile com recortes só para as portas presentes no grafo. */
function borderWalls(widthTiles: number, heightTiles: number, ts: number, doors: DoorGeometry[]): Rect[] {
  const W = widthTiles * ts;
  const H = heightTiles * ts;
  const out: Rect[] = [];
  const horizontal = (y: number, cut: DoorGeometry | undefined): void => {
    if (!cut) {
      out.push({ x: 0, y, w: W, h: ts });
      return;
    }
    out.push({ x: 0, y, w: cut.opening.x, h: ts });
    const x1 = cut.opening.x + cut.opening.w;
    out.push({ x: x1, y, w: W - x1, h: ts });
  };
  const vertical = (x: number, cut: DoorGeometry | undefined): void => {
    if (!cut) {
      out.push({ x, y: ts, w: ts, h: H - 2 * ts });
      return;
    }
    out.push({ x, y: ts, w: ts, h: cut.opening.y - ts });
    const y1 = cut.opening.y + cut.opening.h;
    out.push({ x, y: y1, w: ts, h: H - ts - y1 });
  };
  const door = (p: Port) => doors.find((d) => d.port === p);
  horizontal(0, door('N'));
  horizontal(H - ts, door('S'));
  vertical(0, door('W'));
  vertical(W - ts, door('E'));
  return out.filter((r) => r.w > 0 && r.h > 0);
}

export interface RoomSpec {
  templateId: string;
  transform: RoomTransform;
  ports: readonly Port[];
  role: RoomRole;
}

/** Geometria local de uma sala (mundo, origem no canto superior esquerdo da sala). */
export function roomGeometry(run: RunData, spec: RoomSpec): RoomGeometry {
  const g = run.generation;
  const ts = g.tileSize;
  const t = templateById(run, spec.templateId);
  const H = t.heightTiles;
  const tr = (r: TileRectLike) => tileRect(transformRect(r, spec.transform, H), ts);
  const doors = spec.ports.map((p) => doorGeometry(run, p, t.widthTiles, H));
  const boss = spec.role === 'boss';
  const innerBox = boss ? innerBoxOf(run) : null;
  const W = t.widthTiles * ts;
  const Hw = H * ts;
  const lanes = boss
    ? [
        // Anel entre a borda interna e a caixa interna (spec: faixa mais estreita 96).
        { x: ts, y: ts, w: W - 2 * ts, h: (innerBox?.y ?? 0) - ts },
        { x: ts, y: (innerBox?.y ?? 0) + (innerBox?.h ?? 0), w: W - 2 * ts, h: Hw - ts - ((innerBox?.y ?? 0) + (innerBox?.h ?? 0)) },
        { x: ts, y: ts, w: (innerBox?.x ?? 0) - ts, h: Hw - 2 * ts },
        { x: (innerBox?.x ?? 0) + (innerBox?.w ?? 0), y: ts, w: W - ts - ((innerBox?.x ?? 0) + (innerBox?.w ?? 0)), h: Hw - 2 * ts },
      ]
    : spec.role === 'cabin'
      ? []
      : g.normalSafeLanes.map((r) => tileRect(r, ts));
  return {
    widthTiles: t.widthTiles,
    heightTiles: H,
    tileSize: ts,
    walls: borderWalls(t.widthTiles, H, ts, doors),
    columns: t.columns.map(tr),
    phaseable: t.phaseable.map(tr),
    wires: t.wires.map(tr),
    doors,
    pockets: spec.role === 'mandatory' || spec.role === 'optional' ? g.populationPockets.map((p) => tilePoint(transformPoint(p, spec.transform, H), ts)) : [],
    lanes,
    innerBox,
  };
}

/** Caixa interna da arena em mundo (spec-ciclo.md: anel entre a borda interna e [128,512]×[128,224]). */
const ARENA_INNER_BOX: Readonly<Rect> = { x: 128, y: 128, w: 384, h: 96 };

function innerBoxOf(_run: RunData): Rect {
  return { ...ARENA_INNER_BOX };
}

const BOUNDARY_THICKNESS = 1000;

export interface RoomArenaOptions {
  /** Portas trancadas (colisor locked_door na abertura). */
  lockedPorts?: readonly Port[];
  /** Coberturas temporárias (portas falsas de B). */
  extra?: ReadonlyArray<{ id: string; tag: SolidTag; rect: Rect }>;
}

/** Arena da simulação para a sala ativa (mesmo formato da arena fixa das Etapas 1–2). */
export function buildRoomArena(cfg: GameConfig, geo: RoomGeometry, options: RoomArenaOptions = {}): Arena {
  const ts = geo.tileSize;
  const width = geo.widthTiles * ts;
  const height = geo.heightTiles * ts;
  const colliders: StaticCollider[] = [];
  const visuals: Arena['visuals'] = [];
  geo.walls.forEach((rect, i) => {
    colliders.push({ id: `wall-${i}`, tag: 'structural_wall', rect });
    visuals.push({ id: `wall-${i}`, kind: 'wall', rect });
  });
  geo.columns.forEach((rect, i) => {
    colliders.push({ id: `column-${i}`, tag: 'column', rect });
    visuals.push({ id: `column-${i}`, kind: 'column', rect });
  });
  geo.phaseable.forEach((rect, i) => {
    colliders.push({ id: `phaseable-${i}`, tag: 'phaseable', rect });
    visuals.push({ id: `phaseable-${i}`, kind: 'phaseable', rect });
  });
  for (const port of options.lockedPorts ?? []) {
    const d = geo.doors.find((k) => k.port === port);
    if (d) colliders.push({ id: `door-${port}`, tag: 'locked_door', rect: d.opening });
  }
  for (const e of options.extra ?? []) colliders.push({ id: e.id, tag: e.tag, rect: e.rect });
  const t = BOUNDARY_THICKNESS;
  colliders.push(
    { id: 'boundary-top', tag: 'arena_boundary', rect: { x: -t, y: -t, w: width + 2 * t, h: t } },
    { id: 'boundary-bottom', tag: 'arena_boundary', rect: { x: -t, y: height, w: width + 2 * t, h: t } },
    { id: 'boundary-left', tag: 'arena_boundary', rect: { x: -t, y: 0, w: t, h: height } },
    { id: 'boundary-right', tag: 'arena_boundary', rect: { x: width, y: 0, w: t, h: height } },
  );
  const walkable: boolean[] = [];
  for (let ty = 0; ty < geo.heightTiles; ty++) {
    for (let tx = 0; tx < geo.widthTiles; tx++) {
      const cx = (tx + 0.5) * ts;
      const cy = (ty + 0.5) * ts;
      walkable.push(!colliders.some((c) => cfg.combat.movementSolidTags.has(c.tag) && circleOverlapsRect(cx, cy, 0, c.rect)));
    }
  }
  const spawn = geo.doors[0]?.arrival ?? { x: width / 2, y: height / 2 };
  return {
    tileSize: ts,
    widthTiles: geo.widthTiles,
    heightTiles: geo.heightTiles,
    width,
    height,
    colliders,
    walkable,
    playerSpawn: { ...spawn },
    spawnPoints: geo.pockets.map((p, i) => ({ id: `p${i}`, x: p.x, y: p.y })),
    visuals,
  };
}

/** Cabine mínima (T18): sala vazia do tamanho padrão com a porta de saída a leste; a loja vem na T19. */
export function cabinGeometry(run: RunData): RoomGeometry {
  const g = run.generation;
  const ts = g.tileSize;
  const W = g.roomSize.widthTiles;
  const H = g.roomSize.heightTiles;
  const doors = [doorGeometry(run, 'E', W, H)];
  return { widthTiles: W, heightTiles: H, tileSize: ts, walls: borderWalls(W, H, ts, doors), columns: [], phaseable: [], wires: [], doors, pockets: [], lanes: [], innerBox: null };
}
