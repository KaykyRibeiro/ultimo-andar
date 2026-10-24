// Perfil local (CONC sistemas/10, "Perfil"): recordes por modo/versão e os últimos 20 resumos de tentativa.
// Lista permitida = etapa3.json/persistence/profileAllowedFields. Leitura reconstrói só campos conhecidos, com
// tipo e limite; o que não servir vira padrão seguro. Perfil corrompido nunca quebra a página.
import { canonicalJson } from '../game/core/persistence';
import { fnv1a32 } from '../game/core/seeds';
import type { WeaponId } from '../shared/contract';

export const PROFILE_SCHEMA_VERSION = 1;
export const TEXT_MAX = 512;
export const ID_MAX = 128;

export type SummaryStatus = 'dead' | 'completed-slice' | 'abandoned';

/** Resumo de uma tentativa encerrada (perfil, marcador terminal e "Ver última tentativa"). */
export interface RunSummary {
  runId: string;
  status: SummaryStatus;
  mode: string;
  scoreVersion: string;
  contentVersion: string;
  floor: number;
  floorsCompleted: number;
  environmentName: string | null;
  bossName: string | null;
  bossDefeatedSameStep: boolean;
  noDamage: boolean;
  causeLabel: string | null;
  causeSource: string | null;
  causeAmount: number | null;
  topSource: string | null;
  topTotal: number | null;
  topHits: number | null;
  score: number;
  activeSeconds: number;
  rootSeed: number;
  build: Array<{ slot: number; definitionId: WeaponId; magazine: number; reserve: number } | null>;
  flasks: number | null;
  coins: number;
  coinsCollected: number;
  coinsLost: number;
  capsulesCollected: number;
  capsulesLost: number;
  kills: number;
  breakdown: Array<{ label: string; points: number }>;
  endedAt: number;
}

export interface ModeRecord {
  bestScore: number;
  bestRunId: string;
  highestFloorCompleted: number;
}

export interface Profile {
  schemaVersion: number;
  settings: Record<string, never>;
  knownCatalogIds: string[];
  recordsByModeAndVersion: Record<string, ModeRecord>;
  recentRuns: RunSummary[];
  aggregateStats: { deaths: number; slicesCompleted: number; abandoned: number; kills: number; activeSeconds: number };
  seenHints: string[];
  unlockedCosmetics: string[];
}

export function emptyProfile(): Profile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    settings: {},
    knownCatalogIds: [],
    recordsByModeAndVersion: {},
    recentRuns: [],
    aggregateStats: { deaths: 0, slicesCompleted: 0, abandoned: 0, kills: 0, activeSeconds: 0 },
    seenHints: [],
    unlockedCosmetics: [],
  };
}

export function recordKey(mode: string, scoreVersion: string, contentVersion: string): string {
  return `${mode}/${scoreVersion}/${contentVersion}`;
}

// ------------------------------------------------------------------ leitura tolerante

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const nat = (v: unknown, d = 0): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : d);
const finite = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const text = (v: unknown, max = TEXT_MAX): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const natOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const WEAPONS: readonly string[] = ['W001', 'W002', 'W003'];
const STATUSES: readonly string[] = ['dead', 'completed-slice', 'abandoned'];

/** Reconstrói um resumo campo a campo; null se o essencial (ID, status) não servir. */
export function sanitizeSummary(v: unknown): RunSummary | null {
  if (!isObj(v)) return null;
  const runId = text(v.runId, ID_MAX);
  if (!runId || !STATUSES.includes(v.status as string)) return null;
  const build = Array.isArray(v.build)
    ? v.build.slice(0, 3).map((b) =>
        isObj(b) && WEAPONS.includes(b.definitionId as string)
          ? { slot: nat(b.slot), definitionId: b.definitionId as WeaponId, magazine: nat(b.magazine), reserve: nat(b.reserve) }
          : null,
      )
    : [];
  const breakdown = Array.isArray(v.breakdown)
    ? v.breakdown
        .slice(0, 8)
        .filter(isObj)
        .map((b) => ({ label: text(b.label, 64) ?? '', points: nat(b.points) }))
        .filter((b) => b.label !== '')
    : [];
  return {
    runId,
    status: v.status as SummaryStatus,
    mode: text(v.mode, ID_MAX) ?? 'normal',
    scoreVersion: text(v.scoreVersion, ID_MAX) ?? '',
    contentVersion: text(v.contentVersion, ID_MAX) ?? '',
    floor: nat(v.floor, 1),
    floorsCompleted: nat(v.floorsCompleted),
    environmentName: text(v.environmentName),
    bossName: text(v.bossName),
    bossDefeatedSameStep: v.bossDefeatedSameStep === true,
    noDamage: v.noDamage === true,
    causeLabel: text(v.causeLabel),
    causeSource: text(v.causeSource),
    causeAmount: natOrNull(v.causeAmount),
    topSource: text(v.topSource),
    topTotal: natOrNull(v.topTotal),
    topHits: Number.isSafeInteger(v.topHits) ? (v.topHits as number) : null,
    score: nat(v.score),
    activeSeconds: finite(v.activeSeconds),
    rootSeed: nat(v.rootSeed),
    build,
    flasks: Number.isSafeInteger(v.flasks) ? (v.flasks as number) : null,
    coins: nat(v.coins),
    coinsCollected: nat(v.coinsCollected),
    coinsLost: nat(v.coinsLost),
    capsulesCollected: nat(v.capsulesCollected),
    capsulesLost: nat(v.capsulesLost),
    kills: nat(v.kills),
    breakdown,
    endedAt: finite(v.endedAt),
  };
}

export type ProfileRead = { profile: Profile; damaged: boolean };

/** Texto gravado → perfil. Ausente = vazio sem aviso; ilegível ou checksum errado = vazio com aviso. */
export function parseProfile(raw: string | null, historyLimit = 20): ProfileRead {
  if (raw === null) return { profile: emptyProfile(), damaged: false };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { profile: emptyProfile(), damaged: true };
  }
  if (!isObj(data) || typeof data.checksum !== 'string') return { profile: emptyProfile(), damaged: true };
  const { checksum, ...rest } = data;
  let sum = '';
  try {
    sum = profileChecksum(rest);
  } catch {
    return { profile: emptyProfile(), damaged: true };
  }
  if (sum !== checksum || rest.schemaVersion !== PROFILE_SCHEMA_VERSION) return { profile: emptyProfile(), damaged: true };
  const p = emptyProfile();
  const strList = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= ID_MAX).slice(0, max) : [];
  p.knownCatalogIds = strList(rest.knownCatalogIds, 256);
  p.seenHints = strList(rest.seenHints, 256);
  p.unlockedCosmetics = strList(rest.unlockedCosmetics, 256);
  if (isObj(rest.recordsByModeAndVersion)) {
    for (const [k, r] of Object.entries(rest.recordsByModeAndVersion).slice(0, 64)) {
      if (k.length > ID_MAX * 3 || !isObj(r)) continue;
      p.recordsByModeAndVersion[k] = { bestScore: nat(r.bestScore), bestRunId: text(r.bestRunId, ID_MAX) ?? '', highestFloorCompleted: nat(r.highestFloorCompleted) };
    }
  }
  if (Array.isArray(rest.recentRuns)) {
    const seen = new Set<string>();
    for (const s of rest.recentRuns) {
      const x = sanitizeSummary(s);
      if (x && !seen.has(x.runId)) {
        seen.add(x.runId);
        p.recentRuns.push(x);
      }
      if (p.recentRuns.length >= historyLimit) break;
    }
  }
  if (isObj(rest.aggregateStats)) {
    const a = rest.aggregateStats;
    p.aggregateStats = { deaths: nat(a.deaths), slicesCompleted: nat(a.slicesCompleted), abandoned: nat(a.abandoned), kills: nat(a.kills), activeSeconds: finite(a.activeSeconds) };
  }
  return { profile: p, damaged: false };
}

export function profileChecksum(profileWithoutChecksum: Record<string, unknown>): string {
  return fnv1a32(canonicalJson(profileWithoutChecksum)).toString(16).padStart(8, '0');
}

/**
 * Perfil → texto assinado, dentro do orçamento: se passar de maxBytes, descarta os resumos mais antigos.
 * Devolve null se nem o perfil sem histórico couber.
 */
export function serializeProfile(profile: Profile, maxBytes: number): string | null {
  const p: Profile = { ...profile, recentRuns: [...profile.recentRuns] };
  for (;;) {
    const body = p as unknown as Record<string, unknown>;
    const textOut = canonicalJson({ ...body, checksum: profileChecksum(body) });
    if (new TextEncoder().encode(textOut).length <= maxBytes) return textOut;
    if (p.recentRuns.length === 0) return null;
    p.recentRuns.pop();
  }
}

/**
 * Acrescenta um resumo (reconciliado pelo runId: o mesmo ID nunca duplica histórico nem estatística) e atualiza o
 * recorde do modo/versão. Tentativa abandonada entra no histórico, mas não em recorde (sem resultado de jogo).
 */
export function addSummary(profile: Profile, summary: RunSummary, historyLimit = 20): Profile {
  if (profile.recentRuns.some((s) => s.runId === summary.runId)) return profile;
  const next: Profile = {
    ...profile,
    recentRuns: [summary, ...profile.recentRuns].slice(0, historyLimit),
    recordsByModeAndVersion: { ...profile.recordsByModeAndVersion },
    aggregateStats: { ...profile.aggregateStats },
  };
  const a = next.aggregateStats;
  if (summary.status === 'dead') a.deaths++;
  else if (summary.status === 'completed-slice') a.slicesCompleted++;
  else a.abandoned++;
  a.kills += summary.kills;
  a.activeSeconds += summary.activeSeconds;
  if (summary.status !== 'abandoned') {
    const key = recordKey(summary.mode, summary.scoreVersion, summary.contentVersion);
    const old = next.recordsByModeAndVersion[key];
    const best = !old || summary.score > old.bestScore;
    next.recordsByModeAndVersion[key] = {
      bestScore: best ? summary.score : old.bestScore,
      bestRunId: best ? summary.runId : old.bestRunId,
      highestFloorCompleted: Math.max(old?.highestFloorCompleted ?? 0, summary.floorsCompleted),
    };
  }
  return next;
}
