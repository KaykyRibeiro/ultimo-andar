// Liga o HUD e os menus ao GameHandle (comandos §9.3: pause, resume, restart, setSetting).
// O estado de pausa e morte vem sempre dos eventos do jogo; a UI só reage e envia comandos.
import type { GameEvent, GameHandle, HudSettings, HudSnapshot } from '../shared/contract';
import { el } from './dom';
import { HudView } from './hud';
import { slotWeapon } from './inventory';
import type { Stage } from './layout';
import { DeathScreen, PauseMenu } from './menus';
import { DEATH_INPUT_LOCK_MS, DEATH_PANEL_DELAY_MS, type PlayerDiedEvent } from './model';
import { browserStorage, loadSettings, saveSettings } from './settings';

export interface UiOptions {
  healthPerFlask: number;
  /** Cápsulas por caixa (etapa2.json/supplies), para o rótulo da caixa. */
  capsulesPerCrate: number;
  /** Segundos de E segurado para confirmar a troca (etapa2.json/interaction). */
  holdSeconds: number;
  /** Onde guardar as configurações. Padrão: localStorage, se o navegador permitir; null = não persistir. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Pausa ao perder o foco da janela/aba (§6, proposta). Padrão: true. */
  autoPauseOnBlur?: boolean;
}

const MENU_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ']);

export function mountUi(game: GameHandle, stage: Stage, opts: UiOptions): () => void {
  const hud = new HudView({ healthPerFlask: opts.healthPerFlask, capsulesPerCrate: opts.capsulesPerCrate, holdSeconds: opts.holdSeconds });

  // Configurações persistidas: lidas uma vez (com padrão em qualquer falha) e aplicadas antes do primeiro quadro.
  const storage = opts.storage === undefined ? browserStorage() : opts.storage;
  let settings: HudSettings = loadSettings(storage, game.getHudSnapshot().settings);
  for (const key of Object.keys(settings) as Array<keyof HudSettings>) game.setSetting(key, settings[key] as never);
  const setSetting = <K extends keyof HudSettings>(key: K, value: HudSettings[K]): void => {
    game.setSetting(key, value);
    settings = { ...settings, [key]: value };
    saveSettings(storage, settings);
  };

  const pause = new PauseMenu({
    resume: () => game.resume(),
    restart: () => game.restart(),
    setSetting,
  });
  const death = new DeathScreen(() => game.restart());
  // Anúncios da comparação para leitor de tela (§6.5); o resto do HUD é aria-hidden.
  const live = el('div', { class: 'sr-only', 'aria-live': 'polite', 'data-hud': 'live-region' });
  stage.uiLayer.append(hud.root, pause.overlay.root, death.overlay.root, live);
  const announce = (text: string): void => {
    live.textContent = text;
  };

  let last: HudSnapshot = game.getHudSnapshot();
  let deathTimers: number[] = [];

  const clearDeathTimers = (): void => {
    for (const t of deathTimers) window.clearTimeout(t);
    deathTimers = [];
  };

  const openPauseMenu = (): void => {
    if (pause.isOpen || death.isOpen || last.mode === 'DEAD') return;
    game.setInputEnabled(false);
    const snap = game.getSnapshot();
    pause.show(game.getHudSnapshot(), snap.seed, stage.scale(), snap.loadout === 'lab');
  };

  const closePauseMenu = (): void => {
    if (!pause.isOpen) return;
    pause.hide();
    game.setInputEnabled(true);
  };

  const onPlayerDied = (e: PlayerDiedEvent): void => {
    closePauseMenu();
    clearDeathTimers();
    game.setInputEnabled(false);
    // 0,8 s de animação sem sobreposição; depois painel travado por 0,6 s (§7).
    deathTimers.push(
      window.setTimeout(() => death.show(e, game.getHudSnapshot()), DEATH_PANEL_DELAY_MS),
      window.setTimeout(() => death.setLocked(false), DEATH_PANEL_DELAY_MS + DEATH_INPUT_LOCK_MS),
    );
  };

  const announceEvent = (e: GameEvent): void => {
    const key = last.bindings.interact ?? 'E';
    if (e.type === 'comparisonOpened') {
      const current = slotWeapon(last, e.slot);
      const incoming = last.groundWeapons?.find((g) => g.pickupId === e.pickupId)?.weapon;
      if (current && incoming) {
        announce(`Comparar ${incoming.name} com ${current.name}, espaço ${e.slot + 1}. Segure ${key} meio segundo para trocar.`);
      }
    } else if (e.type === 'weaponReplaced') {
      const dropped = slotWeapon(last, e.slot);
      const picked = last.interaction?.comparison?.incoming ?? last.groundWeapons?.find((g) => g.instanceId === e.pickedInstanceId)?.weapon;
      if (dropped && picked) announce(`${picked.name} equipada; ${dropped.name} largada no chão`);
    } else if (e.type === 'weaponPickedUp') {
      const picked = last.groundWeapons?.find((g) => g.instanceId === e.instanceId)?.weapon;
      if (picked) announce(`${picked.name} recolhida no espaço ${e.slot + 1}`);
    }
  };

  const onEvent = (e: GameEvent): void => {
    hud.handleEvent(e, performance.now());
    announceEvent(e);
    switch (e.type) {
      case 'paused':
        openPauseMenu();
        break;
      case 'resumed':
        closePauseMenu();
        break;
      case 'playerDied':
        onPlayerDied(e);
        break;
      case 'restarted':
        clearDeathTimers();
        death.hide();
        pause.hide();
        game.setInputEnabled(true);
        hud.reset();
        break;
      default:
        break;
    }
  };

  const onHud = (snap: HudSnapshot): void => {
    last = snap;
    hud.update(snap, performance.now());
    // Cursor do sistema só some sobre o jogo em combate (§4.4).
    stage.root.classList.toggle('in-combat', snap.mode === 'COMBAT' && !pause.isOpen && !death.isOpen);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const menu = death.isOpen ? death.overlay : pause.isOpen ? pause.overlay : null;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat || death.isOpen || last.mode === 'DEAD') return; // Esc na morte não faz nada
      hud.hideEscHint();
      if (pause.isOpen) pause.back();
      else game.pause();
      return;
    }
    // Foco escapou do painel (clique fora da janela, etc.): recupera antes de navegar.
    if (menu && MENU_KEYS.has(e.key) && !menu.root.contains(e.target as Node)) {
      e.preventDefault();
      menu.ensureFocus();
    }
  };

  const onBlur = (): void => {
    if (last.mode === 'COMBAT' && !game.isPaused()) game.pause();
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') onBlur();
  };

  const offEvent = game.onEvent(onEvent);
  const offHud = game.onHudSnapshot(onHud);
  window.addEventListener('keydown', onKeyDown, true);
  const autoPause = opts.autoPauseOnBlur ?? true;
  if (autoPause) {
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
  }
  onHud(last);
  if (game.isPaused()) openPauseMenu();

  return () => {
    clearDeathTimers();
    offEvent();
    offHud();
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    hud.root.remove();
    pause.overlay.root.remove();
    death.overlay.root.remove();
    live.remove();
  };
}
