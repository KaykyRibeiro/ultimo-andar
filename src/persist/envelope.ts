// Envelope da tentativa: assinatura (checksum FNV-1a 32 do JSON canônico, do GAMEPLAY) e validação estrutural.
// A validação profunda do payload (lista permitida, limites, mapa regenerado) é do jogo: GameHandle.validateRun.
import { canonicalJson, envelopeChecksum } from '../game/core/persistence';
import type { RunEnvelope, RunStatus } from '../shared/contract';

export const ENVELOPE_FIELDS = ['schemaVersion', 'contentVersion', 'scoreVersion', 'runId', 'revision', 'status', 'payload', 'checksum'] as const;
export const RUN_STATUSES: readonly RunStatus[] = ['active', 'dead', 'completed-slice', 'abandoned'];
export const TERMINAL_STATUSES: readonly RunStatus[] = ['dead', 'completed-slice', 'abandoned'];

/** Versões que esta página sabe continuar (etapa3.json/persistence e score). */
export interface ExpectedVersions {
  schemaVersion: number;
  contentVersion: string;
  scoreVersion: string;
}

export type EnvelopeCheck =
  | { ok: true; envelope: RunEnvelope }
  | { ok: false; reason: 'missing' | 'parse' | 'shape' | 'checksum' | 'incompatible'; envelope?: RunEnvelope };

const ID_MAX = 128;

export function isTerminalStatus(status: RunStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Envelope com checksum recalculado, em texto canônico pronto para gravar. */
export function signEnvelope(env: RunEnvelope): { envelope: RunEnvelope; text: string } {
  const { checksum: _old, ...rest } = env;
  const signed: RunEnvelope = { ...rest, checksum: envelopeChecksum(rest as Record<string, unknown>) };
  return { envelope: signed, text: canonicalJson(signed) };
}

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Campos e tipos do envelope; não olha dentro do payload. */
export function envelopeShapeOk(v: unknown): v is RunEnvelope {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!(ENVELOPE_FIELDS as readonly string[]).includes(k)) return false;
  return (
    Number.isSafeInteger(o.schemaVersion) &&
    typeof o.contentVersion === 'string' &&
    o.contentVersion.length <= ID_MAX &&
    typeof o.scoreVersion === 'string' &&
    o.scoreVersion.length <= ID_MAX &&
    typeof o.runId === 'string' &&
    o.runId.length > 0 &&
    o.runId.length <= ID_MAX &&
    Number.isSafeInteger(o.revision) &&
    (o.revision as number) >= 0 &&
    RUN_STATUSES.includes(o.status as RunStatus) &&
    o.payload !== null &&
    typeof o.payload === 'object' &&
    !Array.isArray(o.payload) &&
    typeof o.checksum === 'string' &&
    /^[0-9a-f]{8}$/.test(o.checksum)
  );
}

/** Lê o texto gravado: JSON → forma → checksum → versão. Nunca lança. */
export function readEnvelope(raw: string | null, expected: ExpectedVersions): EnvelopeCheck {
  if (raw === null) return { ok: false, reason: 'missing' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'parse' };
  }
  if (!envelopeShapeOk(data)) return { ok: false, reason: 'shape' };
  let sum: string;
  try {
    sum = envelopeChecksum(data as unknown as Record<string, unknown>);
  } catch {
    return { ok: false, reason: 'shape' };
  }
  if (sum !== data.checksum) return { ok: false, reason: 'checksum' };
  if (data.schemaVersion !== expected.schemaVersion || data.contentVersion !== expected.contentVersion || data.scoreVersion !== expected.scoreVersion) {
    return { ok: false, reason: 'incompatible', envelope: data };
  }
  return { ok: true, envelope: data };
}

/** Íntegro (forma e checksum), com ou sem versão compatível: serve de backup e de diagnóstico. */
export function isIntact(check: EnvelopeCheck): boolean {
  return check.ok || check.reason === 'incompatible';
}
