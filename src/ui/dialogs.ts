// Diálogos e sobreposições do ciclo (design/ui/etapa3-ciclo.md §4.3, §5.5, §7.2, §8.5–8.9, §11–§13).
// Todos usam MenuOverlay: véu que consome ponteiro, foco preso, ativação só por pressão nova (sem repetição).
import { el, setAttr, setText } from './dom';
import { MenuOverlay } from './menus';

export interface DialogButton {
  label: string;
  action: () => void;
  /** Trava após abrir (ms): inativo com aria-disabled e anel ◔ até liberar. */
  lockMs?: number;
  /** E (pressão nova) também ativa este botão (arena, retorno). */
  hotkeyE?: boolean;
  /** Inativo até o diálogo ser reaberto (ex.: substituição sem escolha). */
  disabled?: boolean;
  hud?: string;
  attrs?: Record<string, string>;
}

export interface DialogSpec {
  kind: string;
  title: string;
  lines: Array<string | { text: string; tone?: 'warn' | 'muted' | 'ok'; field?: string }>;
  buttons: DialogButton[];
  /** Índice do botão com foco inicial (§14.2). */
  focus?: number;
  role?: 'dialog' | 'alertdialog';
  /** Esc: volta um nível (padrão: o primeiro botão, que é sempre a opção segura). */
  onEscape?: () => void;
  extra?: HTMLElement[];
  attrs?: Record<string, string>;
  width?: number;
  /** Teclas extras (1/2/3 na substituição); true = tratada. */
  onKey?: (e: KeyboardEvent) => boolean;
}

/** Diálogo modal reaproveitável; reconstrói o conteúdo a cada abertura e devolve o foco a quem abriu. */
export class Dialog {
  readonly overlay: MenuOverlay;
  private spec: DialogSpec | null = null;
  private opener: HTMLElement | null = null;
  private timers: number[] = [];
  private readonly view: HTMLElement;
  private buttons: Array<{ b: HTMLButtonElement; spec: DialogButton; readyAt: number }> = [];

  constructor(name: string, private readonly hudName: string) {
    this.overlay = new MenuOverlay(name, name);
    this.view = this.overlay.addView('root', []);
    this.overlay.root.setAttribute('data-hud', hudName);
    this.overlay.root.addEventListener('keydown', (e) => {
      if (this.spec?.onKey && !e.repeat && this.spec.onKey(e)) {
        e.preventDefault();
        return;
      }
      if (e.code !== 'KeyE' || e.repeat) return;
      const hot = this.buttons.find((x) => x.spec.hotkeyE);
      if (hot) {
        e.preventDefault();
        this.press(hot);
      }
    });
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  get kind(): string | null {
    return this.isOpen ? (this.spec?.kind ?? null) : null;
  }

  open(spec: DialogSpec, opener: HTMLElement | null = null): void {
    this.clearTimers();
    this.spec = spec;
    this.opener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const now = performance.now();
    this.buttons = spec.buttons.map((bs) => {
      const entry = { b: null as unknown as HTMLButtonElement, spec: bs, readyAt: now + (bs.lockMs ?? 0) };
      entry.b = this.overlay.button(bs.label, () => this.press(entry), { ...(bs.hud ? { 'data-hud': bs.hud } : {}), ...(bs.attrs ?? {}) });
      return entry;
    });
    const lines = spec.lines.map((l) => {
      const o = typeof l === 'string' ? { text: l } : l;
      const p = el('p', { class: `menu-text${o.tone ? ` tone-${o.tone}` : ''}` }, [o.text]);
      if ('field' in o && o.field) p.setAttribute('data-field', o.field);
      return p;
    });
    this.view.replaceChildren(
      el('h2', { class: 'menu-title' }, [spec.title]),
      ...lines,
      ...(spec.extra ?? []),
      el('div', { class: 'menu-list menu-row dialog-buttons' }, this.buttons.map((x) => x.b)),
    );
    const panel = this.overlay.panel;
    panel.setAttribute('role', spec.role ?? 'dialog');
    panel.setAttribute('aria-label', spec.title);
    panel.style.width = spec.width ? `calc(var(--u) * ${spec.width})` : '';
    if (spec.role === 'alertdialog') panel.setAttribute('aria-live', 'assertive');
    else panel.removeAttribute('aria-live');
    const root = this.overlay.root;
    root.dataset.kind = spec.kind;
    for (const [k, v] of Object.entries(spec.attrs ?? {})) root.setAttribute(k, v);
    this.refreshLocks();
    for (const x of this.buttons) {
      const wait = x.readyAt - now;
      if (wait > 0 && !x.spec.disabled) this.timers.push(window.setTimeout(() => this.refreshLocks(), wait + 5));
    }
    this.overlay.show('root', this.buttons[spec.focus ?? 0]?.b);
  }

  /** Atualiza atributos sem reconstruir (ex.: "Salvando…"). */
  setAttrs(attrs: Record<string, string | null>): void {
    for (const [k, v] of Object.entries(attrs)) setAttr(this.overlay.root, k, v);
  }

  setButtonLabel(index: number, label: string): void {
    const b = this.buttons[index]?.b;
    const span = b?.querySelector<HTMLElement>('.menu-label');
    if (span) setText(span, label);
  }

  close(restoreFocus = true): void {
    if (!this.isOpen) return;
    this.clearTimers();
    for (const k of Object.keys(this.spec?.attrs ?? {})) this.overlay.root.removeAttribute(k);
    this.overlay.hide();
    const back = this.opener;
    this.spec = null;
    this.opener = null;
    if (restoreFocus && back && back.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
  }

  /** Esc dentro do diálogo. */
  escape(): void {
    const s = this.spec;
    if (!s) return;
    if (s.onEscape) s.onEscape();
    else this.buttons[0]?.spec.action();
  }

  private press(x: { b: HTMLButtonElement; spec: DialogButton; readyAt: number }): void {
    if (performance.now() < x.readyAt || x.spec.disabled) return;
    x.spec.action();
  }

  private refreshLocks(): void {
    const now = performance.now();
    let ready = true;
    for (const x of this.buttons) {
      const locked = now < x.readyAt || x.spec.disabled === true;
      if (locked) ready = false;
      setAttr(x.b, 'aria-disabled', locked ? 'true' : null);
      x.b.classList.toggle('locking', locked);
    }
    setAttr(this.overlay.root, 'data-confirm-ready', String(ready));
  }

  private clearTimers(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
  }
}

/** Aviso curto (aria-live polite) para ✓ de transação, "Salvo", pausa por aba oculta. */
export class Toast {
  readonly root = el('div', { class: 'cycle-toast hidden', 'data-hud': 'toast', role: 'status', 'aria-live': 'polite' });
  private timer = 0;

  show(text: string, ms = 2000, tone: 'ok' | 'warn' = 'ok'): void {
    window.clearTimeout(this.timer);
    setText(this.root, text);
    this.root.dataset.tone = tone;
    this.root.classList.remove('hidden');
    this.timer = window.setTimeout(() => this.root.classList.add('hidden'), ms);
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.root.classList.add('hidden');
  }
}

/** Véu de transição (§13): cobre tudo, sem botões, sem entrada. */
export class Veil {
  readonly overlay = new MenuOverlay('veil', 'Transição');
  private readonly title = el('p', { class: 'veil-title', 'data-hud': 'veil-text' });
  private readonly sub = el('p', { class: 'menu-foot veil-sub' });
  private slowTimer = 0;

  constructor() {
    this.overlay.root.setAttribute('data-hud', 'veil');
    this.overlay.addView('root', [this.title, this.sub]);
    this.overlay.panel.classList.add('veil-panel');
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  get text(): string {
    return this.title.textContent ?? '';
  }

  show(text: string, sub = '', slowText = ''): void {
    window.clearTimeout(this.slowTimer);
    setText(this.title, text);
    setText(this.sub, sub);
    if (slowText) this.slowTimer = window.setTimeout(() => setText(this.sub, slowText), 2000);
    this.overlay.show('root');
    // Sem botões: o foco fica no painel para Esc/Enter não irem ao canvas.
    this.overlay.panel.tabIndex = -1;
    this.overlay.panel.focus({ preventScroll: true });
  }

  hide(): void {
    window.clearTimeout(this.slowTimer);
    this.overlay.hide();
  }
}

/** Contagem de 3 s ao voltar da aba oculta ou da restauração (§11.2–11.3). */
export class Countdown {
  readonly overlay = new MenuOverlay('countdown', 'Pausado');
  private readonly reason = el('p', { class: 'menu-text', 'data-hud': 'countdown-reason' });
  private readonly numeral = el('p', { class: 'countdown-num num', 'data-hud': 'countdown-value' });
  private readonly live = el('p', { class: 'sr-only', 'aria-live': 'assertive' });
  private readonly resumeNow: HTMLButtonElement;
  private readonly toMenu: HTMLButtonElement;
  private timer = 0;
  private value = 0;

  constructor(
    private readonly onFinish: (how: 'finished' | 'skipped') => void,
    private readonly onMenu: () => void,
  ) {
    const o = this.overlay;
    o.root.setAttribute('data-hud', 'countdown');
    this.resumeNow = o.button('Retomar agora', () => this.finish('skipped'), { 'data-hud': 'countdown-resume' });
    this.resumeNow.append(el('span', { class: 'menu-hint' }, ['Enter']));
    this.toMenu = o.button('Menu de pausa', () => this.cancelToMenu(), { 'data-hud': 'countdown-menu' });
    this.toMenu.append(el('span', { class: 'menu-hint' }, ['Esc']));
    o.addView('root', [el('h2', { class: 'menu-title' }, ['PAUSADO']), this.reason, this.numeral, this.live, el('div', { class: 'menu-list' }, [this.resumeNow, this.toMenu])]);
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  start(reasonText: string): void {
    window.clearInterval(this.timer);
    setText(this.reason, reasonText);
    this.value = 3;
    this.render();
    setText(this.live, 'Pausado. Retomando em 3 segundos');
    this.overlay.show('root', this.resumeNow);
    this.timer = window.setInterval(() => {
      this.value--;
      if (this.value <= 0) this.finish('finished');
      else this.render();
    }, 1000);
  }

  /** Aba oculta de novo: para e some; a volta recomeça do 3. */
  stop(): void {
    window.clearInterval(this.timer);
    this.overlay.hide();
  }

  cancelToMenu(): void {
    this.stop();
    this.onMenu();
  }

  private finish(how: 'finished' | 'skipped'): void {
    this.stop();
    this.onFinish(how);
  }

  private render(): void {
    setText(this.numeral, String(this.value));
    this.overlay.root.dataset.value = String(this.value);
  }
}
