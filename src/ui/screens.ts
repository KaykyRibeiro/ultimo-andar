// Menu inicial (§4) e painéis de fim (morte §9, fim da fatia §10) do ciclo.
import type { MenuRead } from '../persist/runStore';
import type { RunSummary } from '../persist/profile';
import { endScreenFields, menuCard, menuStatusLines, recordLine, terminalSaveLine, type TerminalLine } from './cycleModel';
import { el, setAttr, setText } from './dom';
import { MenuOverlay } from './menus';
import { DEATH_INPUT_LOCK_MS } from './model';

export interface MainMenuCallbacks {
  continueRun(): void;
  viewLast(): void;
  newRun(): void;
  controls(): void;
  settings(): void;
}

export class MainMenu {
  readonly overlay = new MenuOverlay('menu', 'Menu inicial');
  private readonly list = el('div', { class: 'menu-list' });
  private readonly record = el('p', { class: 'menu-foot', 'data-hud': 'menu-record' });
  private readonly status = el('div', { class: 'menu-status', 'data-hud': 'menu-status' });
  private readonly busyLine = el('p', { class: 'menu-foot hidden', 'data-hud': 'menu-busy' });
  private read: MenuRead | null = null;

  constructor(private readonly cb: MainMenuCallbacks) {
    const o = this.overlay;
    o.root.classList.add('overlay-main-menu');
    o.root.setAttribute('data-hud', 'menu');
    o.addView('root', [
      el('h1', { class: 'menu-logo' }, ['ÚLTIMO ANDAR', el('span', { class: 'menu-foot' }, [' (nome provisório)'])]),
      this.list,
      this.busyLine,
      this.record,
      this.status,
    ]);
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  get kind(): MenuRead['kind'] | null {
    return this.read?.kind ?? null;
  }

  show(read: MenuRead, focusAction?: string): void {
    this.read = read;
    this.setBusy(null);
    const o = this.overlay;
    const items: HTMLElement[] = [];
    const item = (action: string, label: string, fn: () => void, extra: Array<Node | string> = []): HTMLButtonElement => {
      const b = o.button(label, fn, { 'data-hud': 'menu-item', 'data-action': action });
      b.append(...extra);
      items.push(b);
      return b;
    };
    if ((read.kind === 'live' || read.kind === 'live-from-backup') && read.envelope) {
      const card = menuCard(read.envelope);
      const b = item('continue', 'Continuar', () => this.cb.continueRun(), [el('span', { class: 'menu-hint' }, ['[Enter]'])]);
      b.classList.add('menu-card');
      b.append(el('span', { class: 'menu-card-detail', 'data-hud': 'menu-card' }, [card.title, el('br'), card.detail]));
    }
    if (read.kind === 'terminal' && read.summary) item('view-last', 'Ver última tentativa', () => this.cb.viewLast());
    const unsaved = read.kind === 'storage-unavailable';
    item('new-run', unsaved ? 'Nova tentativa (sessão sem salvar)' : 'Nova tentativa', () => this.cb.newRun());
    item('controls', 'Controles', () => this.cb.controls());
    item('settings', 'Configurações', () => this.cb.settings());
    this.list.replaceChildren(...items);
    const rec = recordLine(read);
    setText(this.record, rec ?? '');
    this.record.classList.toggle('hidden', rec === null);
    this.status.replaceChildren(...menuStatusLines(read).map((l) => el('p', { class: l.startsWith('⚠') ? 'menu-warning' : 'menu-foot' }, [l])));
    o.root.dataset.runKind = read.kind;
    const focus = (focusAction && items.find((b) => b.dataset.action === focusAction)) || items[0];
    o.show('root', focus);
  }

  /** "Começando…" / "Lendo dados salvos…": itens inativos até o ACK. */
  setBusy(text: string | null): void {
    setText(this.busyLine, text ?? '');
    this.busyLine.classList.toggle('hidden', text === null);
    this.overlay.locked = text !== null;
    this.overlay.root.classList.toggle('locked', text !== null);
  }

  hide(): void {
    this.overlay.hide();
  }
}

const FIELDS = ['where', 'cause', 'last5s', 'sameStep', 'score', 'best', 'time', 'seed', 'build', 'extras', 'collect', 'breakdown', 'victory'] as const;
type Field = (typeof FIELDS)[number];

export class RunEndScreen {
  readonly overlay = new MenuOverlay('run-end', 'Fim da tentativa');
  private readonly title = el('h2', { class: 'menu-title' });
  private readonly fields = {} as Record<Field, HTMLElement>;
  private readonly rows = {} as Record<Field, HTMLElement>;
  private readonly saveLine = el('p', { class: 'menu-text', 'data-hud': 'run-end-save' });
  private readonly retryNew: HTMLButtonElement;
  private readonly toMenu: HTMLButtonElement;
  private readonly retrySave: HTMLButtonElement;
  private lockTimer = 0;
  private locked = false;
  private save: TerminalLine = terminalSaveLine('saving');

  constructor(cb: { newRun(): void; menu(): void; retrySave(): void }) {
    const o = this.overlay;
    o.root.classList.add('overlay-run-end');
    const row = (f: Field, label: string): HTMLElement => {
      const v = el('span', { class: 'num', 'data-field': f });
      this.fields[f] = v;
      const r = el('div', { class: 'death-row' }, label ? [el('span', { class: 'death-label' }, [label]), v] : [v]);
      this.rows[f] = r;
      return r;
    };
    this.retryNew = o.button('Nova tentativa', () => !this.blocked() && cb.newRun(), { 'data-hud': 'run-end-new' });
    this.retryNew.append(el('span', { class: 'menu-hint' }, ['Enter']));
    this.toMenu = o.button('Menu', () => !this.locked && cb.menu(), { 'data-hud': 'run-end-menu' });
    this.retrySave = o.button('Tentar de novo', () => !this.locked && cb.retrySave(), { 'data-hud': 'run-end-retry' });
    o.addView('root', [
      this.title,
      row('victory', ''),
      row('where', ''),
      row('cause', 'Causa:'),
      row('last5s', 'Últimos 5 s:'),
      row('sameStep', ''),
      row('score', 'Pontuação'),
      row('best', ''),
      row('breakdown', 'Composição'),
      el('div', { class: 'death-grid' }, [row('time', 'Tempo ativo'), row('seed', 'Seed')]),
      row('build', 'Build'),
      row('extras', ''),
      row('collect', 'Coleta'),
      this.saveLine,
      el('div', { class: 'menu-list menu-row' }, [this.retryNew, this.toMenu, this.retrySave]),
    ]);
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  private blocked(): boolean {
    // Nova tentativa só depois do resultado salvo ou da falha visível (§9).
    return this.locked || this.save.text.startsWith('◔');
  }

  show(kind: 'death' | 'slice', s: RunSummary, best: number | null, scoreVersion: string, save: TerminalLine, readOnly = false): void {
    const f = endScreenFields(s, best, scoreVersion);
    const isAbandon = s.status === 'abandoned';
    setText(this.title, kind === 'slice' ? 'ANDAR 1 CONCLUÍDO — FIM DA FATIA JOGÁVEL' : isAbandon ? 'TENTATIVA ENCERRADA' : 'P07 CAIU');
    for (const k of FIELDS) setText(this.fields[k], f[k] ?? '');
    const hide = (k: Field, h: boolean): void => {
      this.rows[k].classList.toggle('hidden', h);
    };
    hide('victory', kind !== 'slice');
    hide('cause', kind === 'slice' || isAbandon);
    hide('last5s', kind === 'slice' || isAbandon);
    hide('sameStep', !s.bossDefeatedSameStep);
    hide('breakdown', kind !== 'slice' || s.breakdown.length === 0);
    hide('where', kind === 'slice');
    hide('build', s.build.length === 0);
    hide('collect', kind === 'slice' || isAbandon);
    this.overlay.root.setAttribute('data-hud', kind === 'slice' ? 'slice-end' : 'death');
    this.overlay.root.dataset.readOnly = String(readOnly);
    this.setSave(save);
    this.locked = !readOnly;
    window.clearTimeout(this.lockTimer);
    this.overlay.root.classList.toggle('locked', this.locked);
    if (this.locked) {
      this.lockTimer = window.setTimeout(() => {
        this.locked = false;
        this.overlay.root.classList.remove('locked');
        this.refreshButtons();
      }, DEATH_INPUT_LOCK_MS);
    }
    this.refreshButtons();
    this.overlay.show('root', this.retryNew);
  }

  setSave(save: TerminalLine): void {
    this.save = save;
    setText(this.saveLine, save.text);
    this.saveLine.classList.toggle('menu-warning', !save.ok);
    const state = save.text.startsWith('◔') ? 'saving' : save.ok ? 'saved' : save.canRetry ? 'failed' : 'unsaved';
    setAttr(this.overlay.root, 'data-save', state);
    this.refreshButtons();
  }

  private refreshButtons(): void {
    const wait = this.blocked();
    setAttr(this.retryNew, 'aria-disabled', wait ? 'true' : null);
    const hint = this.retryNew.querySelector<HTMLElement>('.menu-hint');
    if (hint) setText(hint, this.save.text.startsWith('◔') ? 'aguarde a gravação' : 'Enter');
    setAttr(this.toMenu, 'aria-disabled', this.locked ? 'true' : null);
    this.retrySave.classList.toggle('hidden', !this.save.canRetry);
  }

  hide(): void {
    window.clearTimeout(this.lockTimer);
    this.overlay.hide();
  }
}
