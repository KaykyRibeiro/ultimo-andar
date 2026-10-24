// Configurações do jogador em localStorage (preferência local, não estado de partida; etapa2.md).
// Leitura tolerante: armazenamento bloqueado, JSON quebrado ou valor fora do tipo caem no padrão, campo a campo.
import type { HudSettings } from '../shared/contract';

export const SETTINGS_STORAGE_KEY = 'ultimo-andar.settings.v1';

export const DEFAULT_UI_SETTINGS: HudSettings = { volume: 100, reduceShake: false, reduceFlashes: false };

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

/** localStorage, ou null se o navegador negar o acesso (modo privado, cookies bloqueados, sandbox). */
export function browserStorage(): Storage | null {
  try {
    const s = window.localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** Valida cada campo; o que não servir fica com o padrão. Volume é inteiro em 0…100. */
export function parseSettings(raw: string | null, defaults: HudSettings = DEFAULT_UI_SETTINGS): HudSettings {
  const out: HudSettings = { ...defaults };
  if (raw === null) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  const d = data as Record<string, unknown>;
  if (typeof d.volume === 'number' && Number.isFinite(d.volume)) out.volume = Math.max(0, Math.min(100, Math.round(d.volume)));
  if (typeof d.reduceShake === 'boolean') out.reduceShake = d.reduceShake;
  if (typeof d.reduceFlashes === 'boolean') out.reduceFlashes = d.reduceFlashes;
  return out;
}

export function loadSettings(storage: ReadableStorage | null, defaults: HudSettings = DEFAULT_UI_SETTINGS): HudSettings {
  if (!storage) return { ...defaults };
  let raw: string | null = null;
  try {
    raw = storage.getItem(SETTINGS_STORAGE_KEY);
  } catch {
    return { ...defaults };
  }
  return parseSettings(raw, defaults);
}

/** Grava só os três campos conhecidos. Falha (cota, bloqueio) não interrompe o jogo: devolve false. */
export function saveSettings(storage: WritableStorage | null, settings: HudSettings): boolean {
  if (!storage) return false;
  const data: HudSettings = { volume: settings.volume, reduceShake: settings.reduceShake, reduceFlashes: settings.reduceFlashes };
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
