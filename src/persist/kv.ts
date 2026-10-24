// Adaptador de armazenamento chave → texto. A página usa localStorage; os testes usam memória com falhas injetadas.
// Toda chamada pode lançar (quota, modo privado, permissão): quem usa trata com try/catch.

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Código de falha de gravação mostrado na UI (design/ui/etapa3-ciclo.md §12.1). */
export type PersistFailureCode = 'quota' | 'denied' | 'verify' | 'size' | 'unknown';

/** localStorage, ou null se o navegador negar o acesso (modo privado, cookies bloqueados, sandbox). */
export function browserKV(): KV | null {
  try {
    const s = window.localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** Escreve e apaga uma chave de teste: distingue "leitura permitida" de "escrita permitida". */
export function probeWritable(kv: KV | null, key = 'ultimoAndar.probe'): boolean {
  if (!kv) return false;
  try {
    kv.setItem(key, '1');
    kv.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Traduz a exceção do navegador para o código da UI. */
export function classifyStorageError(err: unknown): PersistFailureCode {
  const e = err as { name?: string; code?: number } | null;
  if (!e) return 'unknown';
  if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014) return 'quota';
  if (e.name === 'SecurityError' || e.name === 'InvalidAccessError' || e.code === 18) return 'denied';
  return 'unknown';
}

/** Armazenamento em memória (testes e "sessão sem salvar"). */
export class MemoryKV implements KV {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

export type FaultMode = 'quota' | 'denied' | 'corrupt-write';

/**
 * Envolve outro KV e injeta falhas nas próximas gravações (QA e testes). 'corrupt-write' grava um texto truncado
 * sem lançar, para provar a verificação de leitura do staging. keys limita a falha a algumas chaves.
 */
export class FaultyKV implements KV {
  private fault: { mode: FaultMode; remaining: number; keys: string[] | null } | null = null;
  readFails = false;

  constructor(readonly inner: KV) {}

  failNextWrites(mode: FaultMode, count = 1, keys: string[] | null = null): void {
    this.fault = count > 0 ? { mode, remaining: count, keys } : null;
  }

  clearFaults(): void {
    this.fault = null;
    this.readFails = false;
  }

  get pendingFaults(): number {
    return this.fault?.remaining ?? 0;
  }

  getItem(key: string): string | null {
    if (this.readFails) throw domError('SecurityError');
    return this.inner.getItem(key);
  }

  setItem(key: string, value: string): void {
    const f = this.fault;
    if (f && f.remaining > 0 && (f.keys === null || f.keys.includes(key))) {
      f.remaining--;
      if (f.remaining === 0) this.fault = null;
      if (f.mode === 'corrupt-write') {
        this.inner.setItem(key, value.slice(0, Math.max(0, value.length - 7)));
        return;
      }
      throw domError(f.mode === 'quota' ? 'QuotaExceededError' : 'SecurityError');
    }
    this.inner.setItem(key, value);
  }

  removeItem(key: string): void {
    this.inner.removeItem(key);
  }
}

function domError(name: string): Error {
  const e = new Error(name);
  e.name = name;
  return e;
}
