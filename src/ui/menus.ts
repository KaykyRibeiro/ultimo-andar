// Menus DOM: pausa (com Controles, Configurações e confirmação de reinício) e tela de morte (etapa1-hud.md §6–7).
// Foco sempre visível e preso ao painel; o véu captura todo evento de ponteiro para nada chegar ao jogo.
import type { HudSettings, HudSnapshot, HudWeapon } from '../shared/contract';
import { el, setText } from './dom';
import { elementView, familyLabel, slotCount, slotWeapon } from './inventory';
import { cycleIndex, deathSummary, stepVolume, type PlayerDiedEvent } from './model';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled])';
const POINTER_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchend'] as const;

/** Véu + painel com várias vistas; trata foco, teclado e bloqueio de ponteiro. */
export class MenuOverlay {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  private readonly views = new Map<string, HTMLElement>();
  private readonly actions = new WeakMap<HTMLElement, () => void>();
  private current: string | null = null;
  private pointerArmed = false;
  /** Enquanto true, botões não ativam (tela de morte nos primeiros 0,6 s). */
  locked = false;

  constructor(name: string, label: string) {
    this.panel = el('div', { class: 'menu-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
    this.root = el('div', { class: `overlay overlay-${name} hidden`, 'data-hud': name }, [this.panel]);
    for (const type of POINTER_EVENTS) this.root.addEventListener(type, (e) => this.onPointer(e), { passive: false });
    // Só movimento real do mouse move o foco: o menu abrindo sob um ponteiro parado não rouba o foco inicial.
    this.root.addEventListener('pointermove', (e) => {
      if (e.movementX === 0 && e.movementY === 0) return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(FOCUSABLE);
      if (target && this.panel.contains(target) && document.activeElement !== target) target.focus({ preventScroll: true });
    });
    this.root.addEventListener('keydown', (e) => this.onKeyDown(e));
  }

  get isOpen(): boolean {
    return this.current !== null;
  }

  get view(): string | null {
    return this.current;
  }

  addView(id: string, children: Array<Node | string>): HTMLElement {
    const view = el('div', { class: 'menu-view hidden', 'data-view': id }, children);
    this.views.set(id, view);
    this.panel.append(view);
    return view;
  }

  button(label: string, action: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
    const b = el('button', { type: 'button', class: 'menu-item', ...attrs }, [el('span', { class: 'menu-label' }, [label])]);
    this.actions.set(b, action);
    return b;
  }

  /** Mostra uma vista e põe o foco no primeiro item (ou no indicado). */
  show(id: string, focus?: HTMLElement): void {
    for (const [vid, view] of this.views) view.classList.toggle('hidden', vid !== id);
    this.current = id;
    this.root.classList.remove('hidden');
    setAttrOn(this.root, 'data-view', id);
    const target = focus ?? this.focusables()[0];
    target?.focus({ preventScroll: true });
  }

  hide(): void {
    this.current = null;
    this.root.classList.add('hidden');
    this.root.removeAttribute('data-view');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  focusables(): HTMLElement[] {
    const view = this.current ? this.views.get(this.current) : null;
    return view ? Array.from(view.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
  }

  /** Devolve o foco ao painel se ele escapou (clique no vazio, troca de janela). */
  ensureFocus(): void {
    if (!this.isOpen || this.panel.contains(document.activeElement)) return;
    this.focusables()[0]?.focus({ preventScroll: true });
  }

  private activate(target: HTMLElement): void {
    if (this.locked) return;
    this.actions.get(target)?.();
  }

  private onPointer(e: Event): void {
    // Nada atravessa o véu: nem para o canvas, nem para os ouvintes de janela do Phaser.
    e.stopPropagation();
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(FOCUSABLE) ?? null;
    switch (e.type) {
      case 'pointerdown':
      case 'mousedown':
        // Só um aperto novo, com o menu já destravado, conta como clique.
        if (e.type === 'pointerdown') this.pointerArmed = !this.locked && target !== null;
        if (!target) e.preventDefault(); // clique no vazio não tira o foco do item
        break;
      case 'click':
        if (target && this.pointerArmed && this.actions.has(target)) this.activate(target);
        this.pointerArmed = false;
        break;
      case 'contextmenu':
      case 'wheel':
        e.preventDefault();
        break;
      default:
        break;
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    e.stopPropagation();
    const items = this.focusables();
    const active = document.activeElement as HTMLElement | null;
    const index = active ? items.indexOf(active) : -1;
    const isRange = active instanceof HTMLInputElement && active.type === 'range';
    const move = (delta: number): void => {
      e.preventDefault();
      items[cycleIndex(index, delta, items.length)]?.focus({ preventScroll: true });
    };
    switch (e.key) {
      case 'Tab':
        move(e.shiftKey ? -1 : 1);
        break;
      case 'ArrowDown':
        move(1);
        break;
      case 'ArrowUp':
        move(-1);
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (isRange) {
          e.preventDefault();
          active.value = String(stepVolume(Number(active.value), e.key === 'ArrowLeft' ? -1 : 1));
          active.dispatchEvent(new Event('input', { bubbles: true }));
        }
        break;
      case 'Enter':
      case ' ':
        // Ativação própria (não a nativa do botão): ignora repetição de tecla segurada desde antes do menu.
        if (active && this.actions.has(active)) {
          e.preventDefault();
          if (!e.repeat) this.activate(active);
        }
        break;
      default:
        break;
    }
  }
}

function setAttrOn(node: HTMLElement, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

// =====================================================================================
// Pausa
// =====================================================================================

export interface PauseMenuCallbacks {
  resume(): void;
  restart(): void;
  setSetting<K extends keyof HudSettings>(key: K, value: HudSettings[K]): void;
  /** Ciclo (Etapa 3): "Sair para o menu" no lugar de "Reiniciar arena". */
  exitToMenu?(): void;
}

/** Nome completo, classe e elemento de cada espaço (etapa2-inventario.md §4.3); vazio = "—". */
function weaponLine(key: string, w: HudWeapon | null): string {
  if (!w) return `${key} —`;
  const el = elementView(w.element);
  return `${key} ${w.name} (${familyLabel(w.family)} · ${el.icon} ${el.label})`;
}

const CONTROL_ROWS: Array<[string, (b: HudSnapshot['bindings'], slots: Array<HudWeapon | null>) => string]> = [
  ['Mover', (b) => b.move],
  ['Mirar', (b) => b.aim],
  ['Disparar (manter)', (b) => b.fire],
  ['Recarregar', (b) => b.reload],
  ['Armas', (b, w) => [b.weapon1, b.weapon2, b.weapon3].map((k, i) => weaponLine(k, w[i] ?? null)).join(' · ')],
  ['Percorrer armas', (b) => `${b.cycleWeapon} (pula espaços vazios)`],
  ['Interagir', (b) => `${b.interact ?? 'E'} — recolher arma, abrir caixa, comparar; segure 0,5 s para trocar`],
  ['Dash', (b) => (b.dash === '␣' ? 'Espaço' : b.dash)],
  ['Cura', (b) => b.heal],
  ['Pausa / voltar', (b) => b.pause],
  ['Menus', () => 'Tab · ↑ ↓ · Enter · Espaço · Esc'],
];

/** Linhas extras do ciclo (etapa3-ciclo.md §14.4). */
const CYCLE_CONTROL_ROWS: Array<[string, (b: HudSnapshot['bindings']) => string]> = [
  ['Interagir (ciclo)', (b) => `${b.interact ?? 'E'} também: portas, terminal, recipiente, arena e elevador de retorno`],
  ['Balcão', (b) => `[ ] abas · ${b.reload} ${b.heal} ${b.weapon1} ${b.weapon2} ${b.weapon3} como no jogo`],
  ['Pausa e contagem', () => 'Enter retoma · Esc menu'],
];

export class PauseMenu {
  readonly overlay = new MenuOverlay('pause-menu', 'Pausa');
  private readonly seedText = el('p', { class: 'menu-foot', 'data-hud': 'pause-seed' });
  private readonly smallWarning = el('p', { class: 'menu-warning hidden', 'data-hud': 'small-window' }, [
    'Janela pequena: aumente a janela para ler o HUD',
  ]);
  private readonly controlsTable = el('dl', { class: 'controls-table', 'data-hud': 'controls-list' });
  private readonly volume: HTMLInputElement;
  private readonly volumeValue = el('span', { class: 'num setting-value' });
  private readonly toggles: Record<'reduceShake' | 'reduceFlashes', HTMLButtonElement>;
  private readonly openers: Record<'controls' | 'settings' | 'confirm' | 'exit', HTMLButtonElement>;
  private settings: HudSettings = { volume: 100, reduceShake: false, reduceFlashes: false };
  private cycle = false;
  /** Controles/Configurações abertos a partir do menu inicial: Voltar chama isto em vez da raiz da pausa. */
  private standaloneClose: (() => void) | null = null;

  constructor(private readonly cb: PauseMenuCallbacks) {
    const o = this.overlay;
    this.openers = {
      controls: o.button('Controles', () => this.open('controls'), { 'data-hud': 'pause-controls' }),
      settings: o.button('Configurações', () => this.open('settings'), { 'data-hud': 'pause-settings' }),
      confirm: o.button('Reiniciar arena', () => this.open('confirm'), { 'data-hud': 'pause-restart' }),
      exit: o.button('Sair para o menu', () => this.open('exit'), { 'data-hud': 'pause-exit' }),
    };
    this.openers.exit.classList.add('hidden');
    const resume = o.button('Continuar', () => cb.resume(), { 'data-hud': 'pause-resume' });
    resume.append(el('span', { class: 'menu-hint' }, ['[Esc]']));
    o.addView('root', [
      el('h2', { class: 'menu-title' }, ['PAUSA']),
      el('div', { class: 'menu-list' }, [resume, this.openers.controls, this.openers.settings, this.openers.confirm, this.openers.exit]),
      this.seedText,
      this.smallWarning,
    ]);

    o.addView('controls', [
      el('h2', { class: 'menu-title' }, ['CONTROLES']),
      this.controlsTable,
      el('div', { class: 'menu-list' }, [o.button('Voltar', () => this.back(), { 'data-hud': 'controls-back' })]),
    ]);

    this.volume = el('input', {
      type: 'range',
      min: '0',
      max: '100',
      step: '1',
      class: 'menu-item menu-range',
      'aria-label': 'Volume geral',
      'data-hud': 'setting-volume',
    });
    this.volume.addEventListener('input', () => {
      const v = Math.round(Number(this.volume.value));
      this.settings = { ...this.settings, volume: v };
      this.renderSettings();
      cb.setSetting('volume', v);
    });
    const toggle = (key: 'reduceShake' | 'reduceFlashes', label: string): HTMLButtonElement => {
      const b = o.button(label, () => {
        const next = !this.settings[key];
        this.settings = { ...this.settings, [key]: next };
        this.renderSettings();
        cb.setSetting(key, next);
      }, { 'data-hud': `setting-${key}`, role: 'switch' });
      b.append(el('span', { class: 'setting-value' }));
      return b;
    };
    this.toggles = { reduceShake: toggle('reduceShake', 'Reduzir tremor'), reduceFlashes: toggle('reduceFlashes', 'Reduzir flashes') };
    o.addView('settings', [
      el('h2', { class: 'menu-title' }, ['CONFIGURAÇÕES']),
      el('div', { class: 'menu-list' }, [
        el('label', { class: 'setting-row' }, [el('span', { class: 'menu-label' }, ['Volume geral']), this.volume, this.volumeValue]),
        this.toggles.reduceShake,
        this.toggles.reduceFlashes,
        o.button('Voltar', () => this.back(), { 'data-hud': 'settings-back' }),
      ]),
      el('p', { class: 'menu-foot' }, ['Volume é um marcador: ainda não há áudio. Aplicação imediata; fica salvo neste navegador.']),
    ]);

    o.addView('confirm', [
      el('h2', { class: 'menu-title' }, ['REINICIAR']),
      el('p', { class: 'menu-text' }, ['Reiniciar a arena? O progresso da tentativa será perdido.']),
      el('div', { class: 'menu-list menu-row' }, [
        o.button('Cancelar', () => this.back(), { 'data-hud': 'confirm-cancel' }),
        o.button('Reiniciar', () => cb.restart(), { 'data-hud': 'confirm-restart' }),
      ]),
    ]);

    o.addView('exit', [
      el('h2', { class: 'menu-title' }, ['SAIR PARA O MENU']),
      el('p', { class: 'menu-text' }, [
        'Sair para o menu? A tentativa continua salva e pode ser retomada. O que aconteceu depois da última gravação pode voltar alguns segundos.',
      ]),
      el('div', { class: 'menu-list menu-row' }, [
        o.button('Cancelar', () => this.back(), { 'data-hud': 'exit-cancel' }),
        o.button('Sair para o menu', () => cb.exitToMenu?.(), { 'data-hud': 'exit-confirm' }),
      ]),
    ]);
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  /** info: linha do ciclo ("Andar 1 · Exploração · seed … · salvo há 3 s"); sem ela, a pausa da arena (Etapas 1–2). */
  show(snap: HudSnapshot, seed: number, scale: number, lab = false, info: string | null = null): void {
    this.standaloneClose = null;
    this.prepare(snap, scale, info !== null);
    setText(this.seedText, info ?? `${lab ? 'Laboratório' : 'Arena'} · seed ${seed}`);
    this.overlay.show('root');
  }

  /** Atualiza a linha de informação com a pausa aberta (idade da última gravação). */
  setInfo(info: string): void {
    if (this.cycle) setText(this.seedText, info);
  }

  /** Controles ou Configurações direto do menu inicial. */
  openStandalone(view: 'controls' | 'settings', snap: HudSnapshot, scale: number, onClose: () => void): void {
    this.prepare(snap, scale, true);
    this.standaloneClose = onClose;
    this.overlay.show(view);
  }

  private prepare(snap: HudSnapshot, scale: number, cycle: boolean): void {
    this.cycle = cycle;
    this.openers.confirm.classList.toggle('hidden', cycle);
    this.openers.exit.classList.toggle('hidden', !cycle);
    this.settings = { ...snap.settings };
    this.renderSettings();
    const slots = Array.from({ length: slotCount(snap) }, (_, i) => slotWeapon(snap, i));
    this.smallWarning.classList.toggle('hidden', scale >= 2);
    const rows: Array<[string, string]> = CONTROL_ROWS.map(([action, value]) => [action, value(snap.bindings, slots)]);
    if (cycle) rows.push(...CYCLE_CONTROL_ROWS.map(([action, value]): [string, string] => [action, value(snap.bindings)]));
    this.controlsTable.replaceChildren(...rows.flatMap(([action, value]) => [el('dt', {}, [action]), el('dd', {}, [value])]));
  }

  hide(): void {
    this.overlay.hide();
  }

  /** Esc: volta um nível; na raiz, continua. */
  back(): void {
    const view = this.overlay.view;
    if (this.standaloneClose && (view === 'controls' || view === 'settings')) {
      const close = this.standaloneClose;
      this.standaloneClose = null;
      this.overlay.hide();
      close();
      return;
    }
    if (view === 'root' || view === null) {
      this.cb.resume();
      return;
    }
    const opener = view === 'controls' || view === 'settings' || view === 'confirm' || view === 'exit' ? this.openers[view] : undefined;
    this.overlay.show('root', opener);
  }

  private open(view: 'controls' | 'settings' | 'confirm' | 'exit'): void {
    this.overlay.show(view);
  }

  private renderSettings(): void {
    this.volume.value = String(this.settings.volume);
    setText(this.volumeValue, String(this.settings.volume));
    for (const key of ['reduceShake', 'reduceFlashes'] as const) {
      const on = this.settings[key];
      const b = this.toggles[key];
      b.setAttribute('aria-checked', String(on));
      b.dataset.value = String(on);
      const value = b.querySelector<HTMLElement>('.setting-value');
      if (value) setText(value, on ? '[■] LIGADO' : '[ ] DESLIGADO');
    }
  }
}

// =====================================================================================
// Tela de morte
// =====================================================================================

export class DeathScreen {
  readonly overlay = new MenuOverlay('death-screen', 'P07 caiu');
  private readonly fields: Record<keyof ReturnType<typeof deathSummary>, HTMLElement>;
  private readonly retry: HTMLButtonElement;

  constructor(onRetry: () => void) {
    const o = this.overlay;
    const field = (name: string): HTMLElement => el('span', { class: 'num', 'data-hud': `death-${name}` });
    this.fields = {
      cause: field('cause'),
      last5s: field('last5s'),
      wave: field('wave'),
      kills: field('kills'),
      time: field('time'),
      seed: field('seed'),
      weapons: field('weapons'),
    };
    const row = (label: string, value: HTMLElement): HTMLElement =>
      el('div', { class: 'death-row' }, [el('span', { class: 'death-label' }, [label]), value]);
    this.retry = o.button('Tentar novamente', onRetry, { 'data-hud': 'death-retry' });
    this.retry.append(el('span', { class: 'menu-hint' }, ['[Enter]']));
    o.addView('root', [
      el('h2', { class: 'menu-title' }, ['P07 CAIU']),
      row('Causa:', this.fields.cause),
      row('Últimos 5 s:', this.fields.last5s),
      el('div', { class: 'death-grid' }, [
        row('Onda alcançada', this.fields.wave),
        row('Abates', this.fields.kills),
        row('Tempo ativo', this.fields.time),
        row('Seed', this.fields.seed),
      ]),
      row('Armas', this.fields.weapons),
      el('div', { class: 'menu-list menu-center' }, [this.retry]),
      el('p', { class: 'menu-foot' }, ['Morte válida só nesta sessão.']),
    ]);
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  show(e: PlayerDiedEvent, snap: HudSnapshot): void {
    const slots = Array.from({ length: slotCount(snap) }, (_, i) => slotWeapon(snap, i));
    const summary = deathSummary(e, slots, snap.arena.waveCount);
    for (const key of Object.keys(this.fields) as Array<keyof typeof summary>) setText(this.fields[key], summary[key]);
    this.setLocked(true);
    this.overlay.show('root');
  }

  setLocked(locked: boolean): void {
    this.overlay.locked = locked;
    this.overlay.root.classList.toggle('locked', locked);
    this.overlay.root.dataset.state = locked ? 'locked' : 'ready';
    this.retry.setAttribute('aria-disabled', String(locked));
  }

  hide(): void {
    this.overlay.hide();
  }
}
