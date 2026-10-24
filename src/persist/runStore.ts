// Armazenamento local da tentativa (spec-ciclo.md, "Commit, backup e marcador terminal"; CONC sistemas/10).
//
// Commit normal: assina → mede (≤ runMaxBytes) → staging → relê e confere → active válido vira backup → grava
// active (este setItem é o commit) → apaga staging. Uma falha em qualquer passo devolve o código e não toca no
// active anterior. Staging nunca é promovido sozinho.
// Fim (morte, fim da fatia, abandono): marcador terminal primeiro, depois active terminal, backup terminal e o
// resumo no perfil. O marcador impede voltar a um backup vivo daquela tentativa, mesmo com o active corrompido.
import type { RestoreResult, RunEnvelope } from '../shared/contract';
import { isIntact, isTerminalStatus, readEnvelope, signEnvelope, utf8Bytes, type EnvelopeCheck, type ExpectedVersions } from './envelope';
import { classifyStorageError, probeWritable, type KV, type PersistFailureCode } from './kv';
import { addSummary, parseProfile, recordKey, sanitizeSummary, serializeProfile, type ModeRecord, type Profile, type RunSummary } from './profile';
import { canonicalJson } from '../game/core/persistence';
import { fnv1a32 } from '../game/core/seeds';

export interface StoreKeys {
  profile: string;
  run: string;
  backup: string;
  staging: string;
  terminal: string;
  /** Proposta T20: cópia de diagnóstico do active incompatível/corrompido antes de ser sobrescrito. */
  quarantine: string;
}

export const DEFAULT_KEYS: StoreKeys = {
  profile: 'ultimoAndar.profile.v1',
  run: 'ultimoAndar.run.v1',
  backup: 'ultimoAndar.backup.v1',
  staging: 'ultimoAndar.staging.v1',
  terminal: 'ultimoAndar.terminal.v1',
  quarantine: 'ultimoAndar.quarantine.v1',
};

export interface StoreOptions {
  keys?: StoreKeys;
  expected: ExpectedVersions;
  runMaxBytes: number;
  profileMaxBytes: number;
  historyLimit: number;
  terminalLimit: number;
  mode?: string;
}

export type CommitResult = { ok: true; bytes: number; envelope: RunEnvelope } | { ok: false; code: PersistFailureCode; detail: string };

export interface TerminalMarker {
  runId: string;
  revision: number;
  status: RunSummary['status'];
  summary: RunSummary;
}

/** Estado da tentativa salva para o menu (design/ui/etapa3-ciclo.md §4.2). */
export type MenuRunKind = 'none' | 'live' | 'live-from-backup' | 'terminal' | 'incompatible' | 'corrupt' | 'storage-unavailable';

export interface MenuRead {
  kind: MenuRunKind;
  /** Envelope a restaurar (live / live-from-backup). */
  envelope: RunEnvelope | null;
  /** Resumo da última tentativa encerrada (terminal). */
  summary: RunSummary | null;
  profile: Profile;
  profileDamaged: boolean;
  best: ModeRecord | null;
  writable: boolean;
}

type Validate = (env: RunEnvelope) => RestoreResult;

export class RunStore {
  readonly keys: StoreKeys;
  private profileCache: Profile | null = null;

  constructor(
    readonly kv: KV | null,
    readonly opts: StoreOptions,
  ) {
    this.keys = opts.keys ?? DEFAULT_KEYS;
  }

  get mode(): string {
    return this.opts.mode ?? 'normal';
  }

  get writable(): boolean {
    return probeWritable(this.kv);
  }

  private raw(key: string): string | null {
    if (!this.kv) return null;
    try {
      return this.kv.getItem(key);
    } catch {
      return null;
    }
  }

  private check(key: string): EnvelopeCheck {
    return readEnvelope(this.raw(key), this.opts.expected);
  }

  // ---------------------------------------------------------------- leitura (menu)

  /** Nunca lança. validate = validação profunda do jogo (GameHandle.validateRun). */
  read(validate: Validate): MenuRead {
    const { profile, damaged } = this.loadProfile();
    const best = profile.recordsByModeAndVersion[recordKey(this.mode, this.opts.expected.scoreVersion, this.opts.expected.contentVersion)] ?? null;
    const base = { profile, profileDamaged: damaged, best };
    let readable = !!this.kv;
    if (this.kv) {
      try {
        this.kv.getItem(this.keys.run);
      } catch {
        readable = false;
      }
    }
    const writable = readable && probeWritable(this.kv);
    if (!writable) return { ...base, kind: 'storage-unavailable', envelope: null, summary: null, writable: false };

    const markers = this.readMarkers();
    const blocked = (id: string): boolean => markers.some((m) => m.runId === id);
    const summaryOf = (id: string | null): RunSummary | null =>
      markers.find((m) => m.runId === id)?.summary ?? markers[0]?.summary ?? profile.recentRuns[0] ?? null;
    const terminal = (id: string | null): MenuRead => ({ ...base, kind: 'terminal', envelope: null, summary: summaryOf(id), writable });
    const deepOk = (env: RunEnvelope): boolean => {
      try {
        return validate(env).ok;
      } catch {
        return false;
      }
    };

    const active = this.check(this.keys.run);
    if (active.ok) {
      const env = active.envelope;
      if (isTerminalStatus(env.status) || blocked(env.runId)) return terminal(env.runId);
      if (deepOk(env)) return { ...base, kind: 'live', envelope: env, summary: null, writable };
    } else if (active.reason === 'incompatible') {
      return { ...base, kind: 'incompatible', envelope: null, summary: null, writable };
    }

    // Active ausente, danificado ou recusado pelo jogo: só um backup íntegro, vivo e não bloqueado por marcador serve.
    const backup = this.check(this.keys.backup);
    const backupLive = backup.ok && !isTerminalStatus(backup.envelope.status) && !blocked(backup.envelope.runId);
    if (backupLive && deepOk(backup.envelope)) return { ...base, kind: 'live-from-backup', envelope: backup.envelope, summary: null, writable };
    const backupBad = backupLive || (!backup.ok && backup.reason !== 'missing');
    if (!active.ok && active.reason === 'missing' && !backupBad) {
      return markers.length > 0 ? terminal(null) : { ...base, kind: 'none', envelope: null, summary: null, writable };
    }
    return { ...base, kind: 'corrupt', envelope: null, summary: markers.length ? summaryOf(null) : null, writable };
  }

  // ---------------------------------------------------------------- commit

  commit(env: RunEnvelope): CommitResult {
    if (!this.kv) return { ok: false, code: 'denied', detail: 'sem armazenamento' };
    let signed: { envelope: RunEnvelope; text: string };
    try {
      signed = signEnvelope(env);
    } catch (err) {
      return { ok: false, code: 'verify', detail: `assinatura: ${String(err)}` };
    }
    const bytes = utf8Bytes(signed.text);
    if (bytes > this.opts.runMaxBytes) return { ok: false, code: 'size', detail: `${bytes} bytes > ${this.opts.runMaxBytes}` };
    const kv = this.kv;
    try {
      kv.setItem(this.keys.staging, signed.text);
    } catch (err) {
      return { ok: false, code: classifyStorageError(err), detail: 'staging' };
    }
    if (this.raw(this.keys.staging) !== signed.text) {
      this.dropStaging();
      return { ok: false, code: 'verify', detail: 'staging relido diferente' };
    }
    const activeRaw = this.raw(this.keys.run);
    const active = readEnvelope(activeRaw, this.opts.expected);
    try {
      if (activeRaw !== null && !active.ok) this.quarantine(activeRaw);
      // Só um active válido e compatível vira backup; sem ele, o backup atual fica como está.
      if (active.ok && activeRaw !== null) kv.setItem(this.keys.backup, activeRaw);
    } catch (err) {
      this.dropStaging();
      return { ok: false, code: classifyStorageError(err), detail: 'backup' };
    }
    try {
      kv.setItem(this.keys.run, signed.text);
    } catch (err) {
      this.dropStaging();
      return { ok: false, code: classifyStorageError(err), detail: 'active' };
    }
    if (this.raw(this.keys.run) !== signed.text) {
      // A gravação "passou", mas o texto relido não confere: o commit não vale; o backup ainda tem a revisão anterior.
      this.dropStaging();
      return { ok: false, code: 'verify', detail: 'active relido diferente' };
    }
    this.dropStaging();
    return { ok: true, bytes, envelope: signed.envelope };
  }

  /** Morte, fim da fatia ou abandono, na ordem de etapa3.json/persistence/terminalWriteOrder. */
  commitTerminal(env: RunEnvelope, summary: RunSummary): CommitResult & { profileSaved?: boolean } {
    if (!isTerminalStatus(env.status)) return { ok: false, code: 'verify', detail: 'status não terminal' };
    const marker: TerminalMarker = { runId: env.runId, revision: env.revision, status: summary.status, summary };
    const m = this.writeMarker(marker);
    if (!m.ok) return m;
    const c = this.commit(env);
    if (!c.ok) return c;
    try {
      this.kv?.setItem(this.keys.backup, canonicalJson(c.envelope));
    } catch (err) {
      return { ok: false, code: classifyStorageError(err), detail: 'backup terminal' };
    }
    const profileSaved = this.recordSummary(summary);
    return { ...c, profileSaved };
  }

  /** Resumo no perfil, reconciliado pelo runId (repetir não duplica). */
  recordSummary(summary: RunSummary): boolean {
    const { profile } = this.loadProfile();
    const next = addSummary(profile, summary, this.opts.historyLimit);
    if (next === profile) return true;
    return this.saveProfile(next);
  }

  loadProfile(): { profile: Profile; damaged: boolean } {
    const r = parseProfile(this.raw(this.keys.profile), this.opts.historyLimit);
    this.profileCache = r.profile;
    return r;
  }

  saveProfile(profile: Profile): boolean {
    const textOut = serializeProfile(profile, this.opts.profileMaxBytes);
    if (textOut === null || !this.kv) return false;
    try {
      this.kv.setItem(this.keys.profile, textOut);
      this.profileCache = profile;
      return true;
    } catch {
      return false;
    }
  }

  get profile(): Profile | null {
    return this.profileCache;
  }

  // ---------------------------------------------------------------- marcadores terminais

  readMarkers(): TerminalMarker[] {
    const raw = this.raw(this.keys.terminal);
    if (raw === null) return [];
    try {
      const data = JSON.parse(raw) as { version?: unknown; markers?: unknown; checksum?: unknown };
      if (data.version !== 1 || !Array.isArray(data.markers) || data.checksum !== markerChecksum(data.markers)) return [];
      const out: TerminalMarker[] = [];
      for (const m of data.markers.slice(0, this.opts.terminalLimit * 2)) {
        const summary = sanitizeSummary((m as { summary?: unknown })?.summary);
        const runId = (m as { runId?: unknown })?.runId;
        const revision = (m as { revision?: unknown })?.revision;
        if (!summary || typeof runId !== 'string' || runId !== summary.runId || !Number.isSafeInteger(revision)) continue;
        out.push({ runId, revision: revision as number, status: summary.status, summary });
      }
      return out;
    } catch {
      return [];
    }
  }

  private writeMarker(marker: TerminalMarker): CommitResult {
    if (!this.kv) return { ok: false, code: 'denied', detail: 'sem armazenamento' };
    const list = [marker, ...this.readMarkers().filter((m) => m.runId !== marker.runId)];
    // Até terminalLimit, sem descartar um marcador ainda referenciado por active, backup ou staging.
    const referenced = new Set(
      [this.keys.run, this.keys.backup, this.keys.staging].map((k) => {
        const c = this.check(k);
        return c.ok ? c.envelope.runId : (c.envelope?.runId ?? '');
      }),
    );
    const kept = list.filter((m, i) => i < this.opts.terminalLimit || referenced.has(m.runId));
    const body = { version: 1, markers: kept, checksum: markerChecksum(kept) };
    const textOut = canonicalJson(body);
    try {
      this.kv.setItem(this.keys.terminal, textOut);
    } catch (err) {
      return { ok: false, code: classifyStorageError(err), detail: 'marcador terminal' };
    }
    if (this.raw(this.keys.terminal) !== textOut) return { ok: false, code: 'verify', detail: 'marcador relido diferente' };
    return { ok: true, bytes: utf8Bytes(textOut), envelope: { schemaVersion: 0, contentVersion: '', scoreVersion: '', runId: marker.runId, revision: marker.revision, status: marker.status, payload: {} } };
  }

  // ---------------------------------------------------------------- utilidades

  private dropStaging(): void {
    try {
      this.kv?.removeItem(this.keys.staging);
    } catch {
      /* staging órfão é ignorado na leitura */
    }
  }

  private quarantine(raw: string): void {
    try {
      if (this.raw(this.keys.quarantine) !== raw) this.kv?.setItem(this.keys.quarantine, raw);
    } catch {
      /* diagnóstico é opcional */
    }
  }

  /** Para QA/diagnóstico: bytes atuais de cada chave. */
  sizes(): Record<keyof StoreKeys, number> {
    const out = {} as Record<keyof StoreKeys, number>;
    for (const k of Object.keys(this.keys) as Array<keyof StoreKeys>) out[k] = utf8Bytes(this.raw(this.keys[k]) ?? '');
    return out;
  }

  /** Texto do envelope ativo (íntegro ou não), para diagnóstico. */
  activeIntact(): boolean {
    return isIntact(this.check(this.keys.run));
  }
}

function markerChecksum(markers: unknown): string {
  return fnv1a32(canonicalJson(markers)).toString(16).padStart(8, '0');
}
