// Balcão da cabine e O Ascensorista (design/ui/etapa3-ciclo.md §8). Tudo pelo teclado, sem andar (D-022).
// A UI não calcula preço, venda nem bloqueio: lê HudCabin. Compras e vendas viram pedidos de transação; o saldo e
// os cartões só mudam no ACK da gravação (o app congela o retrato enquanto há transação pendente).
import type { HudCabin, HudSnapshot, HudWeapon, ServiceKind } from '../shared/contract';
import {
  COIN,
  LOCK_MS,
  SERVICE_ORDER,
  departureWarnings,
  offerRow,
  sellOriginText,
  serviceEffect,
  serviceName,
  serviceRow,
  slotKey,
  weaponShort,
  type RowView,
} from './cycleModel';
import type { Dialog, DialogSpec } from './dialogs';
import { el, setAttr, setText } from './dom';
import { comparisonRows, deltaMark, elementView, rarityLabel } from './inventory';
import { MenuOverlay } from './menus';

export type CabinTab = 'prepare' | 'buy' | 'sell';
const TABS: CabinTab[] = ['prepare', 'buy', 'sell'];
const TAB_LABEL: Record<CabinTab, string> = { prepare: 'PREPARAR', buy: 'COMPRAR', sell: 'VENDER' };

export interface CabinCallbacks {
  markHintShown(visitId: string, hintId: string): void;
  buyOffer(offerId: string, replaceSlot: number | null, name: string): void;
  buyService(kind: ServiceKind): void;
  sell(slot: number, instanceId: string, name: string, value: number): void;
  pickupDiscard(pickupId: string, replaceSlot: number | null, name: string): void;
  action(name: 'reload' | 'heal' | 'weapon-1' | 'weapon-2' | 'weapon-3'): void;
  depart(visitId: string, preview: boolean): void;
  pause(): void;
  /** Marca o cartão do espaço que sai na substituição (SAI ▼). */
  markLeaving(slot: number | null): void;
  /** true quando outra camada (pausa, aviso de gravação, contagem) está por cima: o balcão não pega o foco. */
  covered(): boolean;
}

export class CabinView {
  readonly overlay = new MenuOverlay('cabin', 'Balcão da cabine');
  private readonly views = {} as Record<CabinTab, HTMLElement>;
  private readonly bodies = {} as Record<CabinTab, HTMLElement>;
  private readonly speech = el('div', { class: 'cabin-speech', 'data-hud': 'cabin-speech' });
  private readonly details = el('div', { class: 'cabin-details hidden', 'data-hud': 'cabin-details' });
  private readonly footer = el('div', { class: 'cabin-footer' });
  private readonly reason = el('div', { class: 'cabin-reason', 'data-hud': 'cabin-reason' });
  private tab: CabinTab = 'prepare';
  private signature = '';
  private snap: HudSnapshot | null = null;
  private cab: HudCabin | null = null;
  private pending = false;
  private busy = false;
  private hintSent = new Set<string>();
  private dismissed = new Map<string, Set<string>>();
  private sliceNoticeShown = new Set<string>();
  private rowInfo = new WeakMap<HTMLElement, { reason: string; weapon?: HudWeapon | null; compareTo?: HudWeapon | null; price?: number }>();

  constructor(
    private readonly cb: CabinCallbacks,
    private readonly dialog: Dialog,
  ) {
    const o = this.overlay;
    o.root.classList.add('overlay-cabin');
    o.root.setAttribute('data-hud', 'cabin');
    o.panel.classList.add('cabin-panel');
    for (const t of TABS) {
      const tabs = el('div', { class: 'cabin-tabs', role: 'tablist' }, TABS.map((x) => this.tabButton(x, x === t)));
      this.bodies[t] = el('div', { class: 'cabin-body', role: 'tabpanel', 'data-tab': t });
      this.views[t] = o.addView(t, [tabs, this.bodies[t]]);
    }
    o.panel.append(this.reason, this.footer);
    setText(this.footer, '[ ] abas · ↑↓ itens · Enter · Esc');
    o.root.append(this.details, this.speech);
    o.root.addEventListener('keydown', (e) => this.onKey(e), true);
    o.root.addEventListener('focusin', (e) => this.onFocus(e.target as HTMLElement));
  }

  get isOpen(): boolean {
    return this.overlay.isOpen;
  }

  get currentTab(): CabinTab {
    return this.tab;
  }

  private tabButton(t: CabinTab, selected: boolean): HTMLButtonElement {
    const b = this.overlay.button(TAB_LABEL[t], () => this.setTab(t), {
      'data-hud': 'cabin-tab',
      'data-tab': t,
      role: 'tab',
      'aria-selected': String(selected),
      'data-key': `tab:${t}`,
    });
    b.classList.add('cabin-tab');
    return b;
  }

  open(snap: HudSnapshot): void {
    this.tab = 'prepare';
    this.signature = '';
    this.update(snap, false, false);
    this.overlay.show('prepare', this.firstRow());
  }

  close(): void {
    this.overlay.hide();
    this.details.classList.add('hidden');
    this.cb.markLeaving(null);
  }

  setTab(t: CabinTab, focusTab = false): void {
    this.tab = t;
    this.signature = '';
    if (this.snap) this.render();
    this.overlay.show(t, focusTab ? this.views[t].querySelector<HTMLElement>(`[data-key="tab:${t}"]`) ?? undefined : this.firstRow());
  }

  private firstRow(): HTMLElement | undefined {
    const rows = Array.from(this.bodies[this.tab].querySelectorAll<HTMLElement>('button.menu-item'));
    return rows.find((r) => r.getAttribute('aria-disabled') !== 'true') ?? rows[0];
  }

  /** A cada quadro com o retrato (congelado durante transação pendente). */
  update(snap: HudSnapshot, pending: boolean, busy: boolean): void {
    const cab = snap.run?.cabin ?? null;
    this.snap = snap;
    this.cab = cab;
    this.pending = pending;
    this.busy = busy;
    if (!cab) return;
    const root = this.overlay.root;
    setAttr(root, 'data-visit-id', cab.visitId);
    setAttr(root, 'data-preview', String(cab.preview));
    setAttr(root, 'data-tab', this.tab);
    // Gate da pista (§8.4): a previsão está visível em Preparar/Comprar e nada a cobre.
    if (this.isOpen && !cab.hint.shown && !cab.preview && this.tab !== 'sell' && !this.dialog.isOpen && !this.cb.covered() && !this.hintSent.has(cab.visitId)) {
      this.hintSent.add(cab.visitId);
      this.cb.markHintShown(cab.visitId, cab.hint.hintId);
    }
    if (this.isOpen && cab.preview && !this.sliceNoticeShown.has(cab.visitId) && !this.dialog.isOpen && !this.cb.covered()) {
      this.sliceNoticeShown.add(cab.visitId);
      this.openSliceNotice(cab);
    }
    const sig = JSON.stringify([this.tab, pending, busy, cab, snap.slots.map((w) => w && [w.instanceId, w.magazine, w.reserve]), snap.activeSlot, snap.player.health, snap.player.flasks, snap.dash.charges, snap.reload.state, snap.heal.active]);
    if (sig !== this.signature) {
      this.signature = sig;
      this.render();
    }
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    const snap = this.snap;
    const cab = this.cab;
    if (!snap || !cab) return;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key ?? null;
    const body = this.bodies[this.tab];
    const children: Array<Node> = [];
    if (this.tab !== 'sell') children.push(this.hintBox(cab));
    if (this.tab === 'prepare') children.push(...this.prepareRows(snap, cab));
    else if (this.tab === 'buy') children.push(...this.buyRows(snap, cab));
    else children.push(...this.sellRows(snap, cab));
    body.replaceChildren(...children);
    for (const t of TABS) {
      for (const b of this.views[t].querySelectorAll<HTMLElement>('[data-hud="cabin-tab"]')) b.setAttribute('aria-selected', String(b.dataset.tab === this.tab));
    }
    setText(this.speech, cab.preview ? `O Ascensorista: «${cab.closingNotice ?? 'Esta versão termina aqui.'}»` : `O Ascensorista: «${cab.hint.text}»`);
    const free = this.isOpen && !this.dialog.isOpen && !this.cb.covered();
    if (focusKey && free) {
      const again = this.overlay.panel.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`);
      if (again && document.activeElement !== again) again.focus({ preventScroll: true });
    }
    if (free && !this.overlay.panel.contains(document.activeElement)) this.firstRow()?.focus({ preventScroll: true });
  }

  private hintBox(cab: HudCabin): HTMLElement {
    if (cab.preview) {
      return el('div', { class: 'cabin-hint preview', 'data-hud': 'hint', 'data-hint-id': cab.hint.hintId, 'data-first-encounter': 'false' }, [
        el('div', { class: 'cabin-hint-title' }, ['ENCERRAMENTO — o andar 2 ainda não existe nesta versão']),
        el('div', { class: 'cabin-hint-text' }, [cab.closingNotice ?? '']),
      ]);
    }
    const chip = cab.hint.firstEncounterSymbol ? [el('span', { class: 'cabin-chip' }, ['⚡▲ novo risco'])] : [];
    return el(
      'div',
      { class: 'cabin-hint', 'data-hud': 'hint', 'data-hint-id': cab.hint.hintId, 'data-first-encounter': String(!!cab.hint.firstEncounterSymbol), 'data-shown': String(cab.hint.shown) },
      [
        el('div', { class: 'cabin-hint-title' }, [`PREVISÃO · Próximo: andar ${cab.preparingFloor} · ambiente não decifrado`, ...chip]),
        el('div', { class: 'cabin-hint-text' }, [`“${cab.hint.text}”`]),
      ],
    );
  }

  private row(key: string, parts: Array<string | HTMLElement>, view: RowView | { enabled: boolean; reason: string; state?: string }, action: () => void, attrs: Record<string, string> = {}, info: { weapon?: HudWeapon | null; compareTo?: HudWeapon | null; price?: number } = {}): HTMLButtonElement {
    const b = this.overlay.button('', () => (view.enabled ? action() : this.showReason(view.reason)), { 'data-key': key, ...attrs });
    b.classList.add('cabin-row');
    const label = b.querySelector('.menu-label');
    label?.replaceWith(...parts.map((p) => (typeof p === 'string' ? el('span', { class: 'menu-label' }, [p]) : p)));
    if (!view.enabled) b.setAttribute('aria-disabled', 'true');
    if ('state' in view && view.state) b.setAttribute('data-state', view.state);
    this.rowInfo.set(b, { reason: view.reason, ...info });
    return b;
  }

  private prepareRows(snap: HudSnapshot, cab: HudCabin): Node[] {
    const p = snap.player;
    const active = snap.slots[snap.activeSlot] ?? null;
    const flasks = `${'⬮'.repeat(p.flasks)}${'⬯'.repeat(Math.max(0, p.maxFlasks - p.flasks))} ${p.flasks}/${p.maxFlasks}`;
    const dash = `${'◆'.repeat(snap.dash.charges)}${'◇'.repeat(Math.max(0, snap.dash.maxCharges - snap.dash.charges))} ${snap.dash.charges}/${snap.dash.maxCharges}`;
    const out: Node[] = [
      el('div', { class: 'cabin-stats' }, [
        el('div', {}, [`Vida      ${Math.ceil(p.health)}/${p.maxHealth}`]),
        el('div', {}, [`Frascos   ${flasks}      Dash ${dash}`]),
        el('div', {}, ['Proteção  nenhuma']),
      ]),
    ];
    const reloadView = !active
      ? { enabled: false, reason: 'inativa: sem arma', state: 'blocked' }
      : snap.reload.state !== 'idle'
        ? { enabled: false, reason: 'recarregando ◔', state: 'busy' }
        : active.magazine >= active.magazineCapacity
          ? { enabled: false, reason: 'inativa: carregador cheio', state: 'blocked' }
          : active.reserve <= 0
            ? { enabled: false, reason: 'inativa: sem reserva', state: 'blocked' }
            : { enabled: true, reason: 'Recarregar a arma ativa', state: 'available' };
    out.push(
      this.row('prep:reload', [`Recarregar arma ativa [${snap.bindings.reload}]`, el('span', { class: 'cabin-status' }, [active ? `${slotKey(snap.activeSlot)} ${weaponShort(active)}` : '—'])], reloadView, () => this.cb.action('reload'), { 'data-hud': 'prep-reload' }),
    );
    const healView =
      p.health >= p.maxHealth
        ? { enabled: false, reason: 'inativa: vida cheia', state: 'blocked' }
        : p.flasks <= 0
          ? { enabled: false, reason: 'inativa: sem frascos', state: 'blocked' }
          : snap.heal.active
            ? { enabled: false, reason: 'curando', state: 'busy' }
            : { enabled: true, reason: 'Usar um frasco', state: 'available' };
    out.push(this.row('prep:heal', [`Usar frasco [${snap.bindings.heal}]`, el('span', { class: 'cabin-status' }, [healView.enabled ? '' : healView.reason.replace('inativa: ', '')])], healView, () => this.cb.action('heal'), { 'data-hud': 'prep-heal' }));
    for (const f of cab.floorWeapons) {
      const view = this.pending ? { enabled: false, reason: 'Salvando…', state: 'pending' } : this.busy ? { enabled: false, reason: 'Aguarde a operação anterior', state: 'wait' } : { enabled: true, reason: 'Recolher (grátis até sair da cabine)', state: 'available' };
      out.push(
        this.row(`floor:${f.pickupId}`, [`Chão da cabine: ${weaponShort(f.weapon)}`, el('span', { class: 'cabin-status' }, [cab.freeSlot === null ? `Trocar [${snap.bindings.interact}]` : `Recolher [${snap.bindings.interact}]`])], view, () => this.pickupFloor(f.pickupId, f.weapon), { 'data-hud': 'cabin-floor', 'data-pickup-id': f.pickupId }, { weapon: f.weapon, compareTo: active }),
      );
    }
    out.push(el('div', { class: 'cabin-sep' }));
    const doorView = this.pending || this.busy ? { enabled: false, reason: 'Aguarde a operação anterior', state: 'wait' } : { enabled: true, reason: cab.preview ? 'Encerrar a fatia' : 'Abrir a porta e subir', state: 'available' };
    out.push(this.row('prep:door', [cab.preview ? 'Encerrar a fatia…' : 'Abrir a porta…', el('span', { class: 'menu-hint' }, ['[Enter]'])], doorView, () => this.openDeparture(), { 'data-hud': 'cabin-door' }));
    return out;
  }

  private buyRows(snap: HudSnapshot, cab: HudCabin): Node[] {
    const active = snap.slots[snap.activeSlot] ?? null;
    const out: Node[] = [el('div', { class: 'cabin-head' }, ['ARMAS'])];
    for (const o of cab.offers) {
      const v = offerRow(o, cab, this.pending, this.busy);
      const el1 = elementView(o.weapon.element);
      out.push(
        this.row(
          `offer:${o.offerId}`,
          [`${el1.icon} ${o.weapon.name.toUpperCase()}`, el('span', { class: 'cabin-rarity' }, [rarityLabel(o.weapon.rarity).toLowerCase()]), el('span', { class: `cabin-price num${v.state === 'coins' ? ' short' : ''}` }, [`${o.price} ${COIN}`]), el('span', { class: 'cabin-status' }, [v.status])],
          v,
          () => this.buyOffer(o.offerId, o.weapon, o.price),
          { 'data-hud': 'offer', 'data-offer-id': o.offerId },
          { weapon: o.weapon, compareTo: active, price: o.price },
        ),
      );
    }
    out.push(el('div', { class: 'cabin-head' }, ['SUPRIMENTOS']));
    for (const k of SERVICE_ORDER) {
      const s = cab.services[k];
      const v = serviceRow(k, cab, this.pending, this.busy);
      const dest = k === 'ammo' && s.target ? ` → ${slotKey(s.target.slot)} ${s.target.reserve}/${s.target.reserveCapacity}` : '';
      out.push(
        this.row(
          `svc:${k}`,
          [serviceName(k, s.remaining) + dest, el('span', { class: `cabin-price num${v.state === 'coins' ? ' short' : ''}` }, [`${s.price} ${COIN}`]), el('span', { class: 'cabin-status' }, [v.status])],
          v,
          () => this.buyService(k, s.price),
          { 'data-hud': 'service', 'data-kind': k },
          { price: s.price },
        ),
      );
    }
    out.push(el('div', { class: 'cabin-sep' }), el('div', { class: 'cabin-balance num', 'data-hud': 'cabin-balance' }, [`Saldo ${cab.coins} ${COIN}`]));
    return out;
  }

  private sellRows(snap: HudSnapshot, cab: HudCabin): Node[] {
    const out: Node[] = [el('div', { class: 'cabin-head' }, ['SUAS ARMAS'])];
    for (let slot = 0; slot < 3; slot++) {
      const w = snap.slots[slot] ?? null;
      const q = cab.sellQuotes.find((x) => x.slot === slot);
      if (!w || !q) {
        out.push(el('div', { class: 'cabin-empty' }, [`${slotKey(slot)} VAZIO`]));
        continue;
      }
      const view: RowView = cab.preview
        ? { state: 'preview', status: 'prévia', reason: 'Prévia — vender também fica desativado', enabled: false }
        : this.pending
          ? { state: 'pending', status: '◔ Salvando…', reason: 'Salvando…', enabled: false }
          : this.busy
            ? { state: 'wait', status: 'aguarde', reason: 'Aguarde a operação anterior', enabled: false }
            : q.blockedReason
              ? { state: 'blocked', status: 'indisponível', reason: 'Não é possível vender agora', enabled: false }
              : { state: 'available', status: 'Vender…', reason: `${sellOriginText(q)} · recebe ${q.value} ${COIN}`, enabled: true };
      out.push(
        this.row(
          `sell:${slot}:${q.instanceId}`,
          [
            el('span', { class: 'menu-label cabin-two' }, [`${slotKey(slot)} ${w.name.toUpperCase()} ${rarityLabel(w.rarity).toLowerCase()} · ${w.magazine}/${w.magazineCapacity} · ${w.reserve}`, el('br'), `${sellOriginText(q)} · recebe ${q.value} ${COIN}`]),
            el('span', { class: 'cabin-status' }, [view.status]),
          ],
          view,
          () => this.openSell(slot, w, q.instanceId, q.value),
          { 'data-hud': 'sell-row', 'data-slot': String(slot), 'data-value': String(q.value), 'data-instance': q.instanceId },
          { weapon: w, compareTo: null },
        ),
      );
    }
    out.push(el('div', { class: 'cabin-sep' }), el('p', { class: 'menu-foot' }, ['A munição não aumenta o valor de venda.']), el('p', { class: 'menu-foot' }, ['Armas no chão da cabine: recolha para vender.']));
    return out;
  }

  // ---------------------------------------------------------------- foco e detalhes

  private onFocus(target: HTMLElement): void {
    const info = this.rowInfo.get(target);
    this.showReason(info?.reason ?? '');
    const w = info?.weapon ?? null;
    if (!w) {
      this.details.classList.add('hidden');
    } else {
      this.details.classList.remove('hidden');
      this.details.replaceChildren(...detailRows(w, info?.compareTo ?? null));
    }
    if (this.tab === 'buy' && this.cab) {
      const bal = this.overlay.panel.querySelector<HTMLElement>('[data-hud="cabin-balance"]');
      const price = info?.price;
      if (bal) setText(bal, price !== undefined && target.getAttribute('aria-disabled') !== 'true' ? `Saldo ${this.cab.coins} ${COIN} → ${this.cab.coins - price} ${COIN} após a compra em foco` : `Saldo ${this.cab.coins} ${COIN}`);
    }
  }

  private showReason(text: string): void {
    setText(this.reason, text);
  }

  // ---------------------------------------------------------------- teclado

  private onKey(e: KeyboardEvent): void {
    if (this.dialog.isOpen) return;
    const active = document.activeElement as HTMLElement | null;
    const onTab = active?.dataset.hud === 'cabin-tab';
    const idx = TABS.indexOf(this.tab);
    const go = (t: CabinTab | undefined): void => {
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      this.setTab(t, onTab);
    };
    if (e.key === '[') return go(TABS[(idx + 2) % 3]);
    if (e.key === ']') return go(TABS[(idx + 1) % 3]);
    if (onTab && e.key === 'ArrowLeft') return go(TABS[(idx + 2) % 3]);
    if (onTab && e.key === 'ArrowRight') return go(TABS[(idx + 1) % 3]);
    if (onTab && e.key === 'Home') return go('prepare');
    if (onTab && e.key === 'End') return go('sell');
    if (e.repeat) return;
    const map: Record<string, 'reload' | 'heal' | 'weapon-1' | 'weapon-2' | 'weapon-3'> = { KeyR: 'reload', KeyQ: 'heal', Digit1: 'weapon-1', Digit2: 'weapon-2', Digit3: 'weapon-3' };
    const act = map[e.code];
    if (act) {
      e.preventDefault();
      e.stopPropagation();
      this.cb.action(act);
      return;
    }
    if (e.code === 'KeyE' && active?.dataset.hud === 'cabin-floor') {
      e.preventDefault();
      e.stopPropagation();
      active.click();
    }
  }

  // ---------------------------------------------------------------- diálogos

  private buyOffer(offerId: string, weapon: HudWeapon, price: number): void {
    const cab = this.cab;
    if (!cab) return;
    const name = weapon.name.toUpperCase();
    if (cab.freeSlot !== null) {
      this.dialog.open({
        kind: 'buy',
        title: 'COMPRAR',
        lines: [`Comprar ${name} por ${price} ${COIN}? Vai para o espaço ${slotKey(cab.freeSlot)}.`, { text: `Saldo ${cab.coins} ${COIN} → ${cab.coins - price} ${COIN}`, tone: 'muted' }],
        buttons: [
          { label: 'Cancelar', action: () => this.dialog.close() },
          { label: `Comprar · ${price} ${COIN}`, action: () => (this.dialog.close(), this.cb.buyOffer(offerId, null, name)), hud: 'confirm-buy' },
        ],
        focus: 1,
      });
      return;
    }
    this.openReplace({ title: `COMPRAR ${name} · ${price} ${COIN}`, confirm: `Confirmar troca · ${price} ${COIN}`, price, weapon, onConfirm: (slot) => this.cb.buyOffer(offerId, slot, name) });
  }

  private pickupFloor(pickupId: string, weapon: HudWeapon): void {
    const cab = this.cab;
    if (!cab) return;
    const name = weapon.name.toUpperCase();
    if (cab.freeSlot !== null) {
      this.cb.pickupDiscard(pickupId, null, name);
      return;
    }
    this.openReplace({ title: `RECOLHER ${name}`, confirm: 'Trocar', price: null, weapon, onConfirm: (slot) => this.cb.pickupDiscard(pickupId, slot, name) });
  }

  /** Substituição com três armas (§8.5): nenhum espaço marcado; confirmar trava 0,3 s após cada escolha. */
  private openReplace(o: { title: string; confirm: string; price: number | null; weapon: HudWeapon; onConfirm: (slot: number) => void }, choice: number | null = null): void {
    const snap = this.snap;
    const cab = this.cab;
    if (!snap || !cab) return;
    this.cb.markLeaving(choice);
    const pick = (slot: number): void => this.openReplace(o, slot);
    const radios = [0, 1, 2].map((slot) => ({
      label: `${choice === slot ? '(•)' : '( )'} ${slotKey(slot)} ${weaponShort(snap.slots[slot] ?? null)}`,
      action: () => pick(slot),
      attrs: { role: 'radio', 'aria-checked': String(choice === slot), 'data-hud': 'replace-option', 'data-slot': String(slot) },
    }));
    const cancel = (): void => {
      this.cb.markLeaving(null);
      this.dialog.close();
    };
    const spec: DialogSpec = {
      kind: 'replace',
      title: o.title,
      lines: [
        'Qual arma sai?',
        { text: `A arma que sai fica no chão da cabine. Você pode recolhê-la até sair. Vender é outra ação.`, tone: 'muted' },
        ...(o.price !== null ? [{ text: `Saldo ${cab.coins} ${COIN} → ${cab.coins - o.price} ${COIN}`, tone: 'muted' as const }] : []),
      ],
      buttons: [
        { label: 'Cancelar', action: cancel, hud: 'replace-cancel' },
        ...radios,
        {
          label: o.confirm,
          action: () => {
            if (choice === null) return;
            this.cb.markLeaving(null);
            this.dialog.close();
            o.onConfirm(choice);
          },
          disabled: choice === null,
          lockMs: choice === null ? 0 : LOCK_MS.swapChoice,
          hud: 'replace-confirm',
        },
      ],
      focus: choice === null ? 1 : choice + 1,
      onEscape: cancel,
      onKey: (e) => {
        const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
        if (n < 0) return false;
        pick(n);
        return true;
      },
      width: 300,
      attrs: { 'data-choice': choice === null ? 'none' : String(choice) },
    };
    this.dialog.open(spec, this.dialog.isOpen ? null : (document.activeElement as HTMLElement));
  }

  private buyService(kind: ServiceKind, price: number): void {
    const cab = this.cab;
    const snap = this.snap;
    if (!cab || !snap) return;
    const refresh = kind === 'refresh';
    this.dialog.open({
      kind: 'service',
      title: refresh ? 'ATUALIZAR ARMAS' : 'COMPRAR',
      lines: [
        refresh ? 'As 4 ofertas de armas serão trocadas por novas. Isto só pode ser feito 1 vez nesta visita.' : `${serviceEffect(kind, cab, snap)}`,
        { text: `Custa ${price} ${COIN} · saldo ${cab.coins} ${COIN} → ${cab.coins - price} ${COIN}`, tone: 'muted' },
      ],
      buttons: [
        { label: 'Cancelar', action: () => this.dialog.close() },
        { label: refresh ? `Atualizar · ${price} ${COIN}` : `Comprar · ${price} ${COIN}`, action: () => (this.dialog.close(), this.cb.buyService(kind)), hud: 'confirm-service' },
      ],
      focus: refresh ? 0 : 1,
      attrs: { 'data-service': kind },
    });
  }

  /** Venda (§8.6): foco em Cancelar, Vender travado 0,6 s, só pressão nova conta. */
  private openSell(slot: number, w: HudWeapon, instanceId: string, value: number): void {
    const snap = this.snap;
    const cab = this.cab;
    if (!snap || !cab) return;
    const name = w.name.toUpperCase();
    const occupied = snap.slots.filter((x) => x !== null).length;
    const lines: DialogSpec['lines'] = [`Você recebe ${value} ${COIN} (saldo ${cab.coins} → ${cab.coins + value}).`, 'A venda é definitiva: a arma some e não volta à vitrine.'];
    if (slot === snap.activeSlot && occupied > 1) {
      const next = snap.slots.findIndex((x, i) => x !== null && i !== slot);
      lines.push({ text: `⚠ É a sua arma ativa. A ativa passa a ser ${slotKey(next < slot ? next : next - 1)} ${snap.slots[next]?.name.toUpperCase() ?? ''}.`, tone: 'warn' });
    }
    if (occupied === 1) lines.push({ text: '⚠ Esta é sua única arma. Você ficará sem nenhuma.', tone: 'warn', field: 'last-weapon' });
    this.dialog.open({
      kind: 'sell',
      title: `VENDER ${name}?`,
      lines,
      buttons: [
        { label: 'Cancelar', action: () => this.dialog.close(), hud: 'sell-cancel' },
        { label: `Vender por ${value} ${COIN}`, action: () => (this.dialog.close(), this.cb.sell(slot, instanceId, name, value)), lockMs: LOCK_MS.sell, hud: 'sell-confirm' },
      ],
      focus: 0,
      width: 300,
    });
  }

  /** Resumo antes de abrir a porta (§8.9). Avisos nunca impedem. */
  openDeparture(): void {
    const snap = this.snap;
    const cab = this.cab;
    if (!snap || !cab) return;
    const gone = this.dismissed.get(cab.visitId) ?? new Set<string>();
    this.dismissed.set(cab.visitId, gone);
    const p = snap.player;
    const active = snap.slots[snap.activeSlot] ?? null;
    const others = [0, 1, 2].filter((i) => i !== snap.activeSlot).map((i) => `${slotKey(i)} ${weaponShort(snap.slots[i] ?? null)}`).join('   ');
    const warnings = departureWarnings(snap, cab).filter((w) => !gone.has(w.id));
    const warnRows = warnings.map((w) => {
      const x = el('button', { type: 'button', class: 'menu-item dialog-dismiss', 'data-hud': 'departure-warning', 'data-warning': w.id, 'aria-label': `Dispensar aviso: ${w.text}` }, [el('span', { class: 'menu-label' }, [`⚠ ${w.text}`]), el('span', { class: 'menu-hint' }, ['[×]'])]);
      x.addEventListener('click', () => {
        gone.add(w.id);
        this.openDeparture();
      });
      x.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          gone.add(w.id);
          this.openDeparture();
        }
      });
      return x;
    });
    const summary = el('div', { class: 'departure-grid', 'data-hud': 'departure-summary' }, [
      el('div', {}, [`Vida       ${Math.ceil(p.health)}/${p.maxHealth}`]),
      el('div', {}, ['Proteção   nenhuma']),
      el('div', {}, [`Frascos    ${p.flasks}/${p.maxFlasks}`]),
      el('div', {}, [`Dash       ${snap.dash.charges}/${snap.dash.maxCharges}`]),
      el('div', { class: 'span2' }, [`Ativa      ${active ? `${slotKey(snap.activeSlot)} ${active.name.toUpperCase()} ${active.magazine}/${active.magazineCapacity} · reserva ${active.reserve}` : 'nenhuma'}`]),
      el('div', { class: 'span2' }, [`Outras     ${others}`]),
      el('div', { class: 'span2' }, [`Moedas     ${COIN} ${cab.coins}`]),
    ]);
    const wasOpen = this.dialog.isOpen;
    this.dialog.open(
      {
        kind: 'depart',
        title: cab.preview ? 'ENCERRAR A FATIA?' : `PRONTO PARA SUBIR? · ANDAR ${cab.preparingFloor}`,
        lines: [],
        extra: [summary, ...warnRows],
        buttons: [
          { label: 'Voltar', action: () => this.dialog.close(), hud: 'depart-back' },
          { label: cab.preview ? 'Encerrar' : 'Abrir a porta ▲', action: () => (this.dialog.close(false), this.cb.depart(cab.visitId, cab.preview)), lockMs: LOCK_MS.door, hud: 'depart-confirm' },
        ],
        focus: 0,
        width: 320,
      },
      wasOpen ? null : (document.activeElement as HTMLElement),
    );
  }

  private openSliceNotice(cab: HudCabin): void {
    this.dialog.open({
      kind: 'slice-notice',
      title: 'FIM DA FATIA JOGÁVEL',
      lines: [
        cab.closingNotice ?? 'Fim da fatia jogável: andar 1 concluído.',
        'Esta versão termina aqui: o andar 2 ainda não existe. A loja é só uma prévia — nada pode ser comprado ou vendido.',
      ],
      buttons: [
        { label: 'Ver a cabine', action: () => this.dialog.close(), hud: 'slice-view' },
        { label: 'Encerrar e ver resumo', action: () => (this.dialog.close(false), this.openDeparture()), hud: 'slice-end-now' },
      ],
      focus: 0,
      width: 280,
    });
  }

  back(): void {
    this.cb.pause();
  }
}

/** Linhas do painel de detalhes (mesmas 13 linhas da comparação, sem DPS; venda = coluna única). */
function detailRows(w: HudWeapon, current: HudWeapon | null): HTMLElement[] {
  const head = el('div', { class: 'cabin-detail-head' }, [`${elementView(w.element).icon} ${w.name.toUpperCase()} · ${rarityLabel(w.rarity).toLowerCase()}`]);
  if (!current || current.instanceId === w.instanceId) {
    const rows = comparisonRows(w, w).map((r) => el('div', { class: 'cabin-detail-row' }, [el('span', { class: 'k' }, [r.label]), el('span', { class: 'v' }, [r.incoming])]));
    return [head, ...rows];
  }
  const rows = comparisonRows(current, w).map((r) =>
    el('div', { class: 'cabin-detail-row', 'data-row': r.fields[0] ?? '' }, [el('span', { class: 'k' }, [r.label]), el('span', { class: 'v' }, [r.current]), el('span', { class: 'v' }, [`${r.incoming} ${deltaMark(r.delta)}`])]),
  );
  return [head, el('div', { class: 'cabin-detail-row cabin-detail-cols' }, [el('span', { class: 'k' }, ['']), el('span', { class: 'v' }, [`ativa ${slotKey(current.slot)}`]), el('span', { class: 'v' }, ['oferta'])]), ...rows];
}
