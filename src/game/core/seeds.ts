// Fluxos de semente da Etapa 3 (spec-ciclo.md, "Sementes, grafo e catálogo modular").
// Semente filha = FNV-1a 32 sobre os campos em UTF-8 unidos por '|', na ordem de random.derivationFields;
// campos inaplicáveis são string vazia. runId nunca participa da derivação.
import { Rng } from './rng';

const encoder = new TextEncoder();

export function fnv1a32(text: string, offset = 2166136261, prime = 16777619): number {
  let h = offset >>> 0;
  for (const byte of encoder.encode(text)) h = Math.imul(h ^ byte, prime) >>> 0;
  return h >>> 0;
}

export interface SeedFields {
  contentVersion: string;
  rootSeed: number;
  floor?: number;
  stream: string;
  layoutAttempt?: number;
  visitIndex?: number;
  refreshIndex?: number;
}

const int = (n: number | undefined): string => (n === undefined ? '' : String(Math.trunc(n)));

/** Campos na ordem fixa contentVersion|rootSeed|floor|stream|layoutAttempt|visitIndex|refreshIndex. */
export function deriveSeed(f: SeedFields): number {
  const parts = [f.contentVersion, int(f.rootSeed >>> 0), int(f.floor), f.stream, int(f.layoutAttempt), int(f.visitIndex), int(f.refreshIndex)];
  return fnv1a32(parts.join('|'));
}

export function streamRng(f: SeedFields): Rng {
  return new Rng(deriveSeed(f));
}
