// Camada de sobrevivência do HUD (design/ui/etapa2-inventario.md §5–§10): etiquetas e rótulo de arma no chão,
// rótulo de caixa, painel de comparação, anel do E segurado, avisos curtos e marcadores de expiração.
// Nada aqui recebe clique (pointer-events: none) nem foco; tudo desvia da área de segurança da mira.
import type { GameEvent, HudSnapshot, HudWeapon, Rect, Vec2 } from '../shared/contract';
import { el, setAttr, setStyle, setText, toggleClass, u } from './dom';
import {
  CHAR_W,
  chooseComparePosition,
  chooseLabelPlacement,
  COMPARE_RECTS,
  comparisonRows,
  CRATE_LABEL_SIZE,
  deltaMark,
  discreteTags,
  expiryMarkers,
  holdBar,
  holdFrame,
  holdFrameName,
  labelCommand,
  labelRect,
  rectIsFree,
  weaponLabelLines,
  WEAPON_LABEL_SIZE,
  cancelReasonText,
  type ComparePosition,
  type CompareRow,
  type LabelAnchor,
  type LabelPlacement,
} from './inventory';
import { PILL_HEIGHT } from './model';

const MS = {
  holdReleased: 1000,
  confirmed: 300,
  cancelReason: 1000,
  crateNotice: 1000,
  heartFull: 1500,
  heartFullRepeat: 2000,
};

const ROW_COUNT = 13;

export interface SurvivalOptions {
  capsulesPerCrate: number;
  holdSeconds: number;
}

interface Notice {
  text: string;
  /** Ponto de tela em volta do qual a pílula procura lugar (âncoras de §5.3). */
  at: Vec2;
  until: number;
  kind: string;
}

interface PanelRow {
  root: HTMLElement;
  current: HTMLElement;
  incoming: HTMLElement;
}

function rectAttr(r: Rect): string {
  return `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.w},${r.h}`;
}

function place(node: HTMLElement, r: Rect): void {
  setStyle(node, 'transform', `translate(${u(r.x)}, ${u(r.y)})`);
  setStyle(node, 'width', u(r.w));
  setStyle(node, 'height', u(r.h));
}

/** Tecla E desenhada: contorno sólido (normal), preenchida (pressionada) ou tracejada (indisponível). */
function keyCap(): HTMLElement {
  return el('span', { class: 'key-cap' }, ['E']);
}

export class SurvivalView {
  readonly root: HTMLElement;
  private readonly tagHost: HTMLElement;
  private readonly tags = new Map<string, HTMLElement>();
  // Rótulo de arma (alvo)
  private readonly weaponLabel: HTMLElement;
  private readonly wlLines: HTMLElement[];
  private readonly wlKey: HTMLElement;
  private readonly wlCmd: HTMLElement;
  // Rótulo de caixa
  private readonly crateLabel: HTMLElement;
  private readonly clCount: HTMLElement;
  private readonly clKey: HTMLElement;
  private readonly clCmd: HTMLElement;
  // Só a tecla (sem lugar para o rótulo)
  private readonly keyOnly: HTMLElement;
  // Anel
  private readonly ring: HTMLElement;
  private readonly ringArc: SVGCircleElement;
  // Painel
  private readonly panel: HTMLElement;
  private readonly panelTitle: HTMLElement;
  private readonly panelHeadCurrent: HTMLElement;
  private readonly panelRows: PanelRow[] = [];
  private readonly panelBar: HTMLElement;
  private readonly panelFoot: HTMLElement;
  // Avisos
  private readonly notice: HTMLElement;
  private readonly markerHost: HTMLElement;
  private readonly markers: HTMLElement[] = [];

  private weaponAnchor: LabelAnchor | null = null;
  private crateAnchor: LabelAnchor | null = null;
  private noticeAnchor: LabelAnchor | null = null;
  private panelPos: ComparePosition | 'hidden' | null = null;
  private panelMovedAt = -Infinity;
  private releasedUntil = 0;
  private confirmedUntil = 0;
  /** Última comparação desenhada: o painel fica 0,3 s com ✓ depois que o jogo zera o campo. */
  private lastComparison: { current: HudWeapon; incoming: HudWeapon; slot: number; pickupId: string } | null = null;
  private notices: Notice[] = [];
  private heartFullShownAt = new Map<number, number>();
  /** Último ponto do alvo: o motivo de cancelamento aparece onde estava o rótulo. */
  private lastTargetPoint: Vec2 | null = null;

  constructor(private readonly opts: SurvivalOptions) {
    this.root = el('div', { class: 'survival' });
    this.tagHost = el('div', { class: 'tag-host' });
    this.markerHost = el('div', { class: 'marker-host' });

    this.wlLines = [el('div', { class: 'gl-line gl-name' }), el('div', { class: 'gl-line gl-sub' }), el('div', { class: 'gl-line gl-sub' })];
    this.wlKey = keyCap();
    this.wlCmd = el('span', { class: 'gl-cmd-text' });
    this.weaponLabel = el(
      'div',
      { class: 'world-label ground-label hidden', 'data-hud': 'ground-label', 'data-target': 'true' },
      [...this.wlLines, el('div', { class: 'gl-line gl-cmd' }, [this.wlKey, this.wlCmd])],
    );

    this.clCount = el('div', { class: 'gl-line gl-sub' });
    this.clKey = keyCap();
    this.clCmd = el('span', { class: 'gl-cmd-text' });
    this.crateLabel = el('div', { class: 'world-label crate-label hidden', 'data-hud': 'crate-label' }, [
      el('div', { class: 'gl-line gl-name' }, ['CAIXA DE SUPRIMENTO']),
      this.clCount,
      el('div', { class: 'gl-line gl-cmd' }, [this.clKey, this.clCmd]),
    ]);

    this.keyOnly = el('div', { class: 'key-only hidden', 'data-hud': 'interact-key' }, [keyCap()]);

    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', 'hold-svg');
    const track = document.createElementNS(svgNs, 'circle');
    this.ringArc = document.createElementNS(svgNs, 'circle');
    for (const c of [track, this.ringArc]) {
      c.setAttribute('cx', '10');
      c.setAttribute('cy', '10');
      c.setAttribute('r', '8.5');
      c.setAttribute('pathLength', '15');
    }
    track.setAttribute('class', 'hold-track');
    this.ringArc.setAttribute('class', 'hold-arc');
    svg.append(track, this.ringArc);
    this.ring = el('div', { class: 'hold-ring hidden', 'data-hud': 'hold-ring' }, [svg, el('span', { class: 'hold-check' }, ['✓'])]);

    this.panelTitle = el('span', { class: 'cp-title-text' });
    this.panelHeadCurrent = el('span', { class: 'cp-col cp-current' });
    const rows: HTMLElement[] = [];
    for (let i = 0; i < ROW_COUNT; i++) {
      const current = el('span', { class: 'cp-col cp-current' });
      const incoming = el('span', { class: 'cp-col cp-incoming' });
      const root = el('div', { class: 'cp-row' }, [el('span', { class: 'cp-label' }), current, incoming]);
      this.panelRows.push({ root, current, incoming });
      rows.push(root);
    }
    this.panelBar = el('span', { class: 'cp-bar', 'data-hud': 'compare-bar' });
    this.panelFoot = el('span', { class: 'cp-foot-text' });
    this.panel = el('div', { class: 'compare-panel hidden', 'data-hud': 'compare-panel', 'data-position': 'hidden' }, [
      el('div', { class: 'cp-title' }, [this.panelTitle, el('span', { class: 'cp-live' }, ['● ao vivo'])]),
      el('div', { class: 'cp-row cp-head' }, [el('span', { class: 'cp-label' }), this.panelHeadCurrent, el('span', { class: 'cp-col cp-incoming' }, ['NO CHÃO'])]),
      ...rows,
      el('div', { class: 'cp-foot' }, [this.panelBar, this.panelFoot]),
    ]);

    this.notice = el('div', { class: 'notice-pill hidden', 'data-hud': 'notice' });

    this.root.append(this.tagHost, this.markerHost, this.panel, this.crateLabel, this.weaponLabel, this.keyOnly, this.ring, this.notice);
  }

  reset(): void {
    for (const t of this.tags.values()) t.remove();
    this.tags.clear();
    this.weaponAnchor = this.crateAnchor = this.noticeAnchor = null;
    this.panelPos = null;
    this.panelMovedAt = -Infinity;
    this.releasedUntil = this.confirmedUntil = 0;
    this.lastComparison = null;
    this.notices = [];
    this.heartFullShownAt.clear();
    this.lastTargetPoint = null;
  }

  handleEvent(e: GameEvent, now: number, last: HudSnapshot | null): void {
    switch (e.type) {
      case 'interactionHoldReleased':
        this.releasedUntil = now + MS.holdReleased;
        break;
      case 'weaponReplaced':
        this.confirmedUntil = now + MS.confirmed;
        break;
      case 'comparisonCancelled': {
        this.releasedUntil = 0;
        const text = cancelReasonText(e.reason);
        if (text && this.lastTargetPoint) this.pushNotice({ kind: 'cancel', text, at: this.lastTargetPoint, until: now + MS.cancelReason });
        break;
      }
      case 'crateOpened': {
        const crate = last?.crates?.find((c) => c.id === e.crateId);
        const at = crate?.screen ?? { x: e.x, y: e.y + 4 };
        const n = e.capsuleIds.length || this.opts.capsulesPerCrate;
        this.pushNotice({ kind: 'crate', text: `+${n} cápsulas no chão`, at, until: now + MS.crateNotice });
        break;
      }
      case 'heartRejectedFullHealth': {
        const shown = this.heartFullShownAt.get(e.heartId) ?? -Infinity;
        if (now - shown < MS.heartFullRepeat) break;
        this.heartFullShownAt.set(e.heartId, now);
        const at = last?.player.screenFeet ?? { x: 320, y: 180 };
        this.pushNotice({ kind: 'heart-full', text: 'VIDA CHEIA — o coração fica no chão', at, until: now + MS.heartFull });
        break;
      }
      case 'heartCollected':
      case 'heartExpired':
        this.heartFullShownAt.delete(e.heartId);
        break;
      default:
        break;
    }
  }

  /** Um aviso por vez: o mais novo substitui o anterior (não empilha texto perto da mira). */
  private pushNotice(n: Notice): void {
    this.notices = [n];
    this.noticeAnchor = null;
  }

  /**
   * Desenha painel, rótulos, anel, etiquetas e marcadores. Devolve os retângulos ocupados (rótulo e painel),
   * que a pílula de munição e os avisos precisam evitar.
   */
  update(snap: HudSnapshot, now: number, combat: boolean): Rect[] {
    const it = snap.interaction;
    const occupied: Rect[] = [];
    if (!it || !combat) {
      this.hideAll();
      return occupied;
    }
    const target = it.target;
    if (target) this.lastTargetPoint = target.screen;
    const key = snap.bindings.interact ?? 'E';
    const p07 = snap.player.screenBounds;

    // 1) Painel de comparação: evita mira, P07 e o pickup alvo. Fica 0,3 s com ✓ após confirmar.
    const confirming = it.comparison === null && now < this.confirmedUntil && this.lastComparison !== null;
    if (it.comparison) this.lastComparison = it.comparison;
    const comparison = it.comparison ?? (confirming ? this.lastComparison : null);
    let panelRect: Rect | null = null;
    if (comparison) {
      const avoid: Rect[] = [p07];
      if (target) avoid.push(target.screenBounds);
      // O painel também desvia do rótulo (§6.1): tenta primeiro com o lugar que o rótulo teria sem painel;
      // se assim não couber em lugar nenhum, o painel fica e o rótulo procura outra âncora (ou vira só a tecla).
      const since = now - this.panelMovedAt;
      const choose = (extra: Rect[]): ComparePosition | 'hidden' =>
        chooseComparePosition(snap.player.screenFeet.x, snap.aim.screen, [...avoid, ...extra], this.panelPos, since);
      let next: ComparePosition | 'hidden' = 'hidden';
      if (target) {
        const isWeapon = target.kind === 'weapon';
        const free = chooseLabelPlacement(
          target.screen,
          isWeapon ? WEAPON_LABEL_SIZE : CRATE_LABEL_SIZE,
          snap.aim.screen,
          [p07],
          isWeapon ? this.weaponAnchor : this.crateAnchor,
        );
        if (free.anchor !== 'key-only' && free.anchor !== 'hidden') next = choose([free.rect]);
      }
      if (next === 'hidden') next = choose([]);
      if (next !== this.panelPos) {
        this.panelPos = next;
        this.panelMovedAt = now;
      }
      if (next !== 'hidden') {
        panelRect = COMPARE_RECTS[next];
        occupied.push(panelRect);
      }
      this.renderPanel(snap, comparison, it.hold.progress, it.hold.active, confirming, now);
    } else {
      this.panelPos = null;
      this.lastComparison = it.comparison;
    }
    toggleClass(this.panel, 'hidden', panelRect === null);
    setAttr(this.panel, 'data-position', comparison ? (this.panelPos ?? 'hidden') : 'hidden');
    if (panelRect) place(this.panel, panelRect);
    if (!comparison) {
      setAttr(this.panel, 'data-slot', null);
      setAttr(this.panel, 'data-pickup', null);
    }

    // 2) Rótulo do alvo: evita painel, P07, mira e painéis fixos.
    const labelAvoid: Rect[] = [p07];
    if (panelRect) labelAvoid.push(panelRect);
    let keyCenter: Vec2 | null = null;
    let placement: LabelPlacement = { anchor: 'hidden', rect: null };
    const cmd = labelCommand(it, key);
    if (target && cmd) {
      const isWeapon = target.kind === 'weapon';
      const size = isWeapon ? WEAPON_LABEL_SIZE : CRATE_LABEL_SIZE;
      const current = isWeapon ? this.weaponAnchor : this.crateAnchor;
      placement = chooseLabelPlacement(target.screen, size, snap.aim.screen, labelAvoid, current);
      const anchor = placement.anchor === 'key-only' || placement.anchor === 'hidden' ? null : placement.anchor;
      if (isWeapon) {
        this.weaponAnchor = anchor;
        this.crateAnchor = null;
      } else {
        this.crateAnchor = anchor;
        this.weaponAnchor = null;
      }
      if (placement.rect) occupied.push(placement.rect);
      const label = isWeapon ? this.weaponLabel : this.crateLabel;
      const full = placement.anchor !== 'key-only' && placement.anchor !== 'hidden';
      toggleClass(label, 'hidden', !full);
      toggleClass(isWeapon ? this.crateLabel : this.weaponLabel, 'hidden', true);
      const keyNode = isWeapon ? this.wlKey : this.clKey;
      const cmdNode = isWeapon ? this.wlCmd : this.clCmd;
      if (full && placement.rect) {
        place(label, placement.rect);
        setAttr(label, 'data-anchor', placement.anchor);
        setAttr(label, 'data-rect', rectAttr(placement.rect));
        setAttr(label, 'data-action', target.action);
        setAttr(label, 'data-command', cmd.kind);
        setAttr(label, 'aria-label', cmd.full);
        if (isWeapon) {
          const g = snap.groundWeapons?.find((x) => x.instanceId === target.id);
          setAttr(label, 'data-pickup', g?.pickupId ?? target.id);
          setAttr(label, 'data-instance', target.id);
          const w = target.weapon ?? g?.weapon ?? null;
          const lines = w ? weaponLabelLines(w) : [target.id, '', ''];
          lines.forEach((t, i) => setText(this.wlLines[i]!, t));
          setAttr(label, 'data-magazine', w ? String(w.magazine) : null);
          setAttr(label, 'data-reserve', w ? String(w.reserve) : null);
        } else {
          setAttr(label, 'data-crate', target.id);
          setText(this.clCount, `${this.opts.capsulesPerCrate} cápsulas`);
        }
        toggleClass(keyNode, 'hidden', !cmd.showKey);
        toggleClass(keyNode, 'pressed', it.hold.active);
        toggleClass(keyNode, 'blocked', cmd.kind === 'blocked');
        setText(cmdNode, cmd.text);
        toggleClass(label, 'muted', cmd.kind === 'blocked' || cmd.kind === 'release');
        // Centro da tecla: L4 à esquerda (3u de margem + metade da tecla de 10u), 8u acima da base.
        keyCenter = { x: placement.rect.x + 3 + 5, y: placement.rect.y + placement.rect.h - 7 };
      }
      if (!full) {
        setAttr(this.weaponLabel, 'data-anchor', placement.anchor);
        setAttr(this.crateLabel, 'data-anchor', placement.anchor);
      }
      toggleClass(this.keyOnly, 'hidden', placement.anchor !== 'key-only');
      if (placement.anchor === 'key-only' && placement.rect) {
        place(this.keyOnly, placement.rect);
        toggleClass(this.keyOnly, 'pressed', it.hold.active);
        keyCenter = { x: placement.rect.x + placement.rect.w / 2, y: placement.rect.y + placement.rect.h / 2 };
      }
    } else {
      this.weaponAnchor = this.crateAnchor = null;
      toggleClass(this.weaponLabel, 'hidden', true);
      toggleClass(this.crateLabel, 'hidden', true);
      toggleClass(this.keyOnly, 'hidden', true);
      setAttr(this.weaponLabel, 'data-anchor', 'hidden');
      setAttr(this.crateLabel, 'data-anchor', 'hidden');
    }

    // 3) Anel do E: só com a comparação aberta (espaço livre e caixa não têm hold).
    const showRing = (it.comparison !== null || confirming) && keyCenter !== null;
    toggleClass(this.ring, 'hidden', !showRing);
    const progress = confirming ? 1 : it.hold.progress;
    setAttr(this.ring, 'data-progress', progress.toFixed(3));
    setAttr(this.ring, 'data-frame', holdFrameName(progress));
    if (showRing && keyCenter) {
      setStyle(this.ring, 'transform', `translate(${u(keyCenter.x - 10)}, ${u(keyCenter.y - 10)})`);
      const frame = holdFrame(progress);
      this.ringArc.setAttribute('stroke-dasharray', `${frame} 15`);
      toggleClass(this.ring, 'done', frame >= 15);
    }

    // 4) Etiquetas discretas das outras armas próximas.
    this.updateTags(snap);
    // 5) Marcadores de expiração.
    this.updateMarkers(snap);
    return occupied;
  }

  /** Pílula de aviso curto (+6 cápsulas, vida cheia, motivo de cancelamento), depois da pílula de munição. */
  updateNotice(snap: HudSnapshot, now: number, combat: boolean, avoid: readonly Rect[]): void {
    this.notices = this.notices.filter((n) => now < n.until);
    const n = combat ? this.notices[0] : undefined;
    let shown = false;
    if (n) {
      const width = n.text.length * CHAR_W + 8;
      const size = { w: width, h: PILL_HEIGHT };
      const obstacles = [snap.player.screenBounds, ...avoid];
      let choice: { anchor: LabelAnchor; rect: Rect } | null = null;
      const order: LabelAnchor[] = this.noticeAnchor ? [this.noticeAnchor, 'A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D'];
      for (const a of order) {
        const rect = labelRect(a, n.at, size.w, size.h);
        if (rectIsFree(rect, snap.aim.screen, obstacles)) {
          choice = { anchor: a, rect };
          break;
        }
      }
      if (choice) {
        shown = true;
        this.noticeAnchor = choice.anchor;
        setText(this.notice, n.text);
        place(this.notice, choice.rect);
        setAttr(this.notice, 'data-kind', n.kind);
        setAttr(this.notice, 'data-anchor', choice.anchor);
        setAttr(this.notice, 'data-rect', rectAttr(choice.rect));
      }
    }
    toggleClass(this.notice, 'hidden', !shown);
    setAttr(this.notice, 'data-state', shown && n ? n.kind : 'hidden');
  }

  private hideAll(): void {
    for (const node of [this.panel, this.weaponLabel, this.crateLabel, this.keyOnly, this.ring, this.notice]) toggleClass(node, 'hidden', true);
    setAttr(this.panel, 'data-position', 'hidden');
    for (const t of this.tags.values()) toggleClass(t, 'hidden', true);
    for (const m of this.markers) toggleClass(m, 'hidden', true);
  }

  private renderPanel(
    snap: HudSnapshot,
    c: { current: HudWeapon; incoming: HudWeapon; slot: number; pickupId: string },
    progress: number,
    holding: boolean,
    confirming: boolean,
    now: number,
  ): void {
    const keys = [snap.bindings.weapon1, snap.bindings.weapon2, snap.bindings.weapon3];
    const slotKey = keys[c.slot] ?? String(c.slot + 1);
    const key = snap.bindings.interact ?? 'E';
    setText(this.panelTitle, `TROCAR ARMA · espaço [${slotKey}]`);
    setText(this.panelHeadCurrent, `NA MÃO [${slotKey}]`);
    setAttr(this.panel, 'data-slot', String(c.slot));
    setAttr(this.panel, 'data-pickup', c.pickupId);
    setAttr(this.panel, 'data-current', c.current.instanceId);
    setAttr(this.panel, 'data-incoming', c.incoming.instanceId);
    const rows = comparisonRows(c.current, c.incoming);
    const reloading = !confirming && snap.activeSlot === c.slot && snap.reload.state === 'reloading';
    rows.forEach((row: CompareRow, i) => {
      const r = this.panelRows[i];
      if (!r) return;
      const label = r.root.firstElementChild as HTMLElement;
      setText(label, row.label);
      const isMag = row.fields[0] === 'magazine';
      setText(r.current, isMag && reloading ? `◔ ${row.current}` : row.current);
      toggleClass(r.current, 'warn', isMag && reloading);
      setText(r.incoming, row.incoming + deltaMark(row.delta));
      const wide = row.fields[0] === 'synergyTradeoff';
      toggleClass(r.root, 'wide', wide);
      setAttr(r.root, 'data-row', row.fields[0]!);
      setAttr(r.root, 'data-fields', row.fields.join(' '));
      setAttr(r.root, 'data-current', row.current);
      setAttr(r.root, 'data-incoming', row.incoming);
      setAttr(r.root, 'data-delta', row.delta);
      setAttr(r.current, 'title', row.current);
      setAttr(r.incoming, 'title', row.incoming);
    });
    const p = confirming ? 1 : progress;
    setText(this.panelBar, holdBar(p) + (confirming ? ' ✓' : ''));
    setAttr(this.panelBar, 'data-progress', p.toFixed(3));
    const hold = `${this.opts.holdSeconds.toFixed(1).replace('.', ',')} s`;
    let foot: string;
    let state: string;
    if (confirming) {
      foot = 'trocada';
      state = 'confirmed';
    } else if (holding) {
      foot = 'trocando…';
      state = 'holding';
    } else if (now < this.releasedUntil) {
      foot = 'soltou — segure de novo';
      state = 'released';
    } else {
      foot = `segure [${key}] ${hold} · [${keys[0]}-${keys[2]}] outra (fecha)`;
      state = 'open';
    }
    if (reloading && !holding) foot = `◔ recarga será cancelada · ${foot}`;
    setText(this.panelFoot, foot);
    setAttr(this.panel, 'data-state', state);
    toggleClass(this.panel, 'reloading', reloading);
  }

  private updateTags(snap: HudSnapshot): void {
    const tags = discreteTags(snap);
    const seen = new Set<string>();
    for (const t of tags) {
      seen.add(t.pickupId);
      let node = this.tags.get(t.pickupId);
      if (!node) {
        node = el('div', { class: 'ground-tag', 'data-hud': 'ground-label', 'data-target': 'false', 'data-pickup': t.pickupId }, [
          el('i', { class: 'rarity-mark' }),
          el('span', { class: 'tag-text' }),
        ]);
        this.tags.set(t.pickupId, node);
        this.tagHost.append(node);
      }
      toggleClass(node, 'hidden', false);
      setText(node.lastElementChild as HTMLElement, t.text);
      setAttr(node, 'data-rarity', t.rarity);
      setAttr(node, 'data-anchor', 'tag');
      place(node, t.rect);
    }
    for (const [id, node] of this.tags) {
      if (seen.has(id)) continue;
      node.remove();
      this.tags.delete(id);
    }
  }

  private updateMarkers(snap: HudSnapshot): void {
    const list = expiryMarkers(snap);
    while (this.markers.length < list.length) {
      const dots = el('span', { class: 'exp-dots' });
      const m = el('div', { class: 'expiry-marker', 'data-hud': 'expiry-marker' }, [el('span', { class: 'exp-glass' }, ['⧗']), dots]);
      this.markers.push(m);
      this.markerHost.append(m);
    }
    this.markers.forEach((node, i) => {
      const m = list[i];
      toggleClass(node, 'hidden', !m);
      if (!m) {
        setAttr(node, 'data-item', null);
        return;
      }
      setAttr(node, 'data-item', String(m.id));
      setAttr(node, 'data-kind', m.kind);
      setAttr(node, 'data-dots', String(m.dots));
      setText(node.lastElementChild as HTMLElement, '•'.repeat(m.dots));
      setStyle(node, 'transform', `translate(${u(m.screen.x - 6)}, ${u(m.screen.y - 14 - 6.5)})`);
    });
  }
}
