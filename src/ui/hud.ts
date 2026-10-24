// HUD de combate em DOM (design/ui/etapa1-hud.md §4 e etapa2-inventario.md §4). Lê o retrato a cada quadro e usa
// eventos só para feedback curto. Posições em unidades lógicas via --u; cada elemento expõe data-hud e data-* para o QA.
import type { GameEvent, HudSnapshot, Rect } from '../shared/contract';
import { el, setAttr, setStyle, setText, toggleClass, u } from './dom';
import { elementView, rarityLabel, reserveFullText, slotWeapon } from './inventory';
import { SurvivalView, type SurvivalOptions } from './survival';
import {
  alertText,
  AMMO_ALERT_TEXT,
  ammoAlert,
  choosePillAnchor,
  crosshairView,
  dashChargeStates,
  displayHealth,
  isHealthCritical,
  PANEL_RECTS,
  panelObstructed,
  PILL_HEIGHT,
  reloadGlyph,
  waveText,
  weaponCardStates,
  type AmmoAlert,
  type PanelName,
  type PillAnchor,
} from './model';

/** Durações de feedback (proposta-etapa1, §4 e §8). */
const MS = {
  rejectText: 1000,
  reloadCancelled: 300,
  emptyName: 1000,
  capsulePlus: 600,
  pill: 1500,
  pillReshowMin: 500,
  reserveFullRepeat: 2000,
  vignette: 200,
  vignetteReduced: 300,
  dashSpent: 150,
  dashRejected: 300,
  flaskRejected: 200,
  healInterrupted: 300,
  reloadFlash: 80,
  panelHold: 300,
  // Etapa 2 (etapa2-inventario.md §4)
  emptySlotBorder: 300,
  emptySlotText: 800,
  newTag: 1500,
  dropText: 1500,
  heartStripes: 600,
  heartPlus: 800,
};

interface WeaponCard {
  root: HTMLElement;
  key: HTMLElement;
  icon: HTMLElement;
  name: HTMLElement;
  rarity: HTMLElement;
  magazine: HTMLElement;
  reserve: HTMLElement;
  glyph: HTMLElement;
  bar: HTMLElement;
  plus: HTMLElement;
  emptyUntil: number;
  cancelledUntil: number;
  plusUntil: number;
  flashUntil: number;
  lastMagazine: number;
  newUntil: number;
  emptyRejectUntil: number;
  emptyTextUntil: number;
}

export interface HudOptions extends SurvivalOptions {
  /** Vida recuperada por frasco, para a faixa de prévia da cura (src/data/etapa1.json). */
  healthPerFlask: number;
}

export class HudView {
  readonly root: HTMLElement;
  private readonly panels: Record<PanelName, HTMLElement>;
  private readonly panelClearAt: Record<PanelName, number> = { status: 0, wave: 0, weapons: 0 };
  private readonly healthTrack: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly healthTrail: HTMLElement;
  private readonly healthPreview: HTMLElement;
  private readonly healthHeal: HTMLElement;
  private readonly healthText: HTMLElement;
  private readonly healthPlus: HTMLElement;
  private readonly survival: SurvivalView;
  private readonly flaskBox: HTMLElement;
  private readonly flaskIconsHost: HTMLElement;
  private readonly flaskIcons: HTMLElement[] = [];
  private readonly flaskText: HTMLElement;
  private readonly dashBox: HTMLElement;
  private readonly dashIconsHost: HTMLElement;
  private readonly dashIcons: HTMLElement[] = [];
  private readonly dashKey: HTMLElement;
  private readonly rejectText: HTMLElement;
  private readonly waveLabel: HTMLElement;
  private readonly escHint: HTMLElement;
  private readonly cards: WeaponCard[] = [];
  private readonly crosshair: HTMLElement;
  private readonly crosshairRing: SVGCircleElement;
  private readonly deadZoneArrow: HTMLElement;
  private readonly pill: HTMLElement;
  private readonly pillIcon: HTMLElement;
  private readonly pillText: HTMLElement;
  private readonly vignette: HTMLElement;

  private rejectUntil = 0;
  private dashSpentUntil = 0;
  private dashRejectedUntil = 0;
  private flaskRejectedUntil = 0;
  private healInterruptedUntil = 0;
  private vignetteUntil = 0;
  private alertKind: AmmoAlert | null = null;
  private alertUntil = 0;
  private alertReshownAt = -Infinity;
  private pillAnchor: PillAnchor | null = null;
  private reserveFullUntil = 0;
  private reserveFullShownAt = -Infinity;
  private escHintHidden = false;
  private heartHealUntil = 0;
  private heartPlusUntil = 0;
  private heartHealFrom = 0;
  private heartHealTo = 0;
  private last: HudSnapshot | null = null;

  constructor(private readonly opts: HudOptions) {
    this.root = el('div', { class: 'hud', 'data-hud': 'root', 'aria-hidden': 'true' });

    // --- painel superior esquerdo (§4.1)
    this.healthTrail = el('div', { class: 'bar-trail' });
    this.healthFill = el('div', { class: 'bar-fill' });
    this.healthPreview = el('div', { class: 'bar-preview' });
    this.healthHeal = el('div', { class: 'bar-heal', 'data-hud': 'heart-heal' });
    this.healthTrack = el('div', { class: 'health-track', 'data-hud': 'health-bar' }, [
      this.healthTrail,
      this.healthFill,
      this.healthHeal,
      this.healthPreview,
    ]);
    this.healthText = el('div', { class: 'health-text num', 'data-hud': 'health' });
    this.healthPlus = el('div', { class: 'health-plus num', 'data-hud': 'heart-plus' });
    const flaskIcons = el('div', { class: 'flask-icons' });
    this.flaskText = el('span', { class: 'num' });
    this.flaskBox = el('div', { class: 'flasks', 'data-hud': 'flasks' }, [flaskIcons, this.flaskText]);
    const dashIcons = el('div', { class: 'dash-icons' });
    this.dashKey = el('span', { class: 'key' });
    this.dashBox = el('div', { class: 'dash', 'data-hud': 'dash' }, [dashIcons, this.dashKey]);
    this.rejectText = el('div', { class: 'reject-text', 'data-hud': 'reject-text' });
    this.panels = {
      status: el('div', { class: 'panel panel-status', 'data-hud': 'panel-status' }, [
        this.healthTrack,
        this.healthText,
        this.healthPlus,
        this.flaskBox,
        this.dashBox,
        this.rejectText,
      ]),
      wave: el('div', { class: 'panel-wave', 'data-hud': 'panel-wave' }),
      weapons: el('div', { class: 'panel-weapons', 'data-hud': 'panel-weapons' }),
    };
    this.flaskIconsHost = flaskIcons;
    this.dashIconsHost = dashIcons;

    // --- centro superior (§4.2) e dica de Esc (§4.6)
    this.waveLabel = el('span', { class: 'wave-text', 'data-hud': 'wave' });
    this.panels.wave.append(this.waveLabel);
    this.escHint = el('div', { class: 'esc-hint', 'data-hud': 'esc-hint' });

    // --- cartões de arma (§4.3; Etapa 2 §4.1: espaço vazio, raridade, elemento)
    for (let slot = 0; slot < 3; slot++) {
      const key = el('span', { class: 'key' });
      const icon = el('span', { class: 'emblem' }, ['■']);
      const name = el('span', { class: 'card-name' });
      const rarity = el('span', { class: 'card-rarity' });
      const magazine = el('span', { class: 'card-mag num' });
      const reserve = el('span', { class: 'card-res num' });
      const glyph = el('span', { class: 'card-glyph' });
      const plus = el('span', { class: 'card-plus' }, ['+1']);
      const bar = el('div', { class: 'card-bar' });
      const root = el('div', { class: 'card', 'data-hud': `weapon-${slot + 1}` }, [
        el('i', { class: 'card-lock' }, ['▼']),
        el('div', { class: 'card-line1' }, [key, icon, name]),
        el('div', { class: 'card-line2' }, [magazine, el('span', { class: 'sep' }, [' / ']), reserve, glyph, rarity, plus]),
        el('div', { class: 'card-track' }, [bar]),
      ]);
      setStyle(root, 'left', u(slot * 120));
      this.panels.weapons.append(root);
      this.cards.push({
        root,
        key,
        icon,
        name,
        rarity,
        magazine,
        reserve,
        glyph,
        bar,
        plus,
        emptyUntil: 0,
        cancelledUntil: 0,
        plusUntil: 0,
        flashUntil: 0,
        lastMagazine: -1,
        newUntil: 0,
        emptyRejectUntil: 0,
        emptyTextUntil: 0,
      });
    }

    // --- mira (§4.4)
    const svgNs = 'http://www.w3.org/2000/svg';
    const ring = document.createElementNS(svgNs, 'svg');
    ring.setAttribute('class', 'xh-ring');
    ring.setAttribute('viewBox', '0 0 20 20');
    this.crosshairRing = document.createElementNS(svgNs, 'circle');
    this.crosshairRing.setAttribute('cx', '10');
    this.crosshairRing.setAttribute('cy', '10');
    this.crosshairRing.setAttribute('r', '9');
    this.crosshairRing.setAttribute('pathLength', '100');
    ring.append(this.crosshairRing);
    this.crosshair = el('div', { class: 'crosshair', 'data-hud': 'crosshair' }, [
      el('i', { class: 'xh-arm xh-n' }),
      el('i', { class: 'xh-arm xh-s' }),
      el('i', { class: 'xh-arm xh-e' }),
      el('i', { class: 'xh-arm xh-w' }),
      el('i', { class: 'xh-dot' }),
      el('i', { class: 'xh-diamond' }),
      el('i', { class: 'xh-bracket xh-bl' }),
      el('i', { class: 'xh-bracket xh-br' }),
      el('i', { class: 'xh-x' }, ['×']),
      ring,
    ]);
    this.deadZoneArrow = el('div', { class: 'deadzone-arrow', 'data-hud': 'deadzone-arrow' });

    // --- aviso de munição (§4.5) e vinheta de dano (§8)
    this.pillIcon = el('span', { class: 'pill-icon' });
    this.pillText = el('span', { class: 'pill-text' });
    this.pill = el('div', { class: 'ammo-pill', 'data-hud': 'ammo-alert' }, [this.pillIcon, this.pillText]);
    this.vignette = el('div', { class: 'vignette', 'data-hud': 'damage-vignette' });
    this.survival = new SurvivalView({ capsulesPerCrate: opts.capsulesPerCrate, holdSeconds: opts.holdSeconds });

    this.root.append(
      this.vignette,
      this.survival.root,
      this.panels.status,
      this.panels.wave,
      this.escHint,
      this.panels.weapons,
      this.pill,
      this.deadZoneArrow,
      this.crosshair,
    );
  }

  hideEscHint(): void {
    this.escHintHidden = true;
  }

  /** Reconstrói a partir do próximo retrato, sem guardar nada da tentativa anterior (§7). */
  reset(): void {
    this.rejectUntil = this.dashSpentUntil = this.dashRejectedUntil = this.flaskRejectedUntil = 0;
    this.healInterruptedUntil = this.vignetteUntil = this.alertUntil = this.reserveFullUntil = 0;
    this.alertKind = null;
    this.alertReshownAt = this.reserveFullShownAt = -Infinity;
    this.pillAnchor = null;
    this.heartHealUntil = this.heartPlusUntil = 0;
    for (const c of this.cards) {
      c.emptyUntil = c.cancelledUntil = c.plusUntil = c.flashUntil = 0;
      c.newUntil = c.emptyRejectUntil = c.emptyTextUntil = 0;
      c.lastMagazine = -1;
    }
    this.survival.reset();
    this.healthTrail.classList.add('no-anim');
    this.last = null;
  }

  handleEvent(e: GameEvent, now: number): void {
    const reduceFlashes = this.last?.settings.reduceFlashes ?? false;
    this.survival.handleEvent(e, now, this.last);
    switch (e.type) {
      case 'damageTaken':
        this.vignetteUntil = now + (reduceFlashes ? MS.vignetteReduced : MS.vignette);
        break;
      case 'dashStarted':
        this.dashSpentUntil = now + MS.dashSpent;
        break;
      case 'dashRejected':
        this.dashRejectedUntil = now + MS.dashRejected;
        this.showReject('Sem dash', now);
        break;
      case 'healRejected':
        if (e.reason === 'fullHealth' || e.reason === 'noFlask') {
          this.flaskRejectedUntil = now + MS.flaskRejected;
          this.showReject(e.reason === 'fullHealth' ? 'Vida cheia' : 'Sem frascos', now);
        }
        break;
      case 'healInterrupted':
        if (e.reason !== 'death') {
          this.healInterruptedUntil = now + MS.healInterrupted;
          // O coração completou a vida durante Q: o frasco não foi gasto (§4.2).
          this.showReject(e.reason === 'fullHealth' ? 'Vida cheia — frasco não usado' : 'Cura interrompida', now);
        }
        break;
      case 'emptySlotSelected': {
        const card = this.cards[e.slot];
        if (card) {
          card.emptyRejectUntil = now + MS.emptySlotBorder;
          card.emptyTextUntil = now + MS.emptySlotText;
        }
        break;
      }
      case 'weaponPickedUp': {
        const card = this.cards[e.slot];
        if (card) card.newUntil = now + MS.newTag;
        break;
      }
      case 'weaponReplaced': {
        const card = this.cards[e.slot];
        if (card) card.newUntil = now + MS.newTag;
        const dropped = this.last ? slotWeapon(this.last, e.slot) : null;
        const name = dropped && dropped.instanceId === e.droppedInstanceId ? dropped.shortName : 'Arma';
        this.showReject(`${name} largada no chão`, now, MS.dropText);
        break;
      }
      case 'heartCollected': {
        const max = this.last?.player.maxHealth ?? 100;
        if (max > 0 && e.healed > 0) {
          this.heartHealFrom = Math.max(0, (e.health - e.healed) / max);
          this.heartHealTo = Math.min(1, e.health / max);
          this.heartHealUntil = now + MS.heartStripes;
          this.heartPlusUntil = now + MS.heartPlus;
          setText(this.healthPlus, `+${Math.round(e.healed)}`);
          setAttr(this.healthPlus, 'data-value', String(e.healed));
        }
        break;
      }
      case 'reloadCancelled': {
        const card = this.cards[e.slot];
        if (card && e.reason !== 'death') card.cancelledUntil = now + MS.reloadCancelled;
        break;
      }
      case 'reloadCompleted': {
        const card = this.cards[e.slot];
        if (card && !reduceFlashes) card.flashUntil = now + MS.reloadFlash;
        break;
      }
      case 'capsuleCollected': {
        const card = this.cards[e.slot];
        if (card) card.plusUntil = now + MS.capsulePlus;
        break;
      }
      case 'capsuleRejectedReserveFull':
        if (now - this.reserveFullShownAt >= MS.reserveFullRepeat) {
          this.reserveFullShownAt = now;
          this.reserveFullUntil = now + MS.pill;
          this.reshowAlert(now, true);
        }
        break;
      case 'shotRejected':
        if (e.reason === 'empty') this.reshowAlert(now);
        break;
      case 'reloadRejected':
        if (e.reason === 'noReserve') this.reshowAlert(now);
        break;
      default:
        break;
    }
  }

  private showReject(text: string, now: number, ms: number = MS.rejectText): void {
    setText(this.rejectText, text);
    setAttr(this.rejectText, 'data-value', text);
    this.rejectUntil = now + ms;
  }

  /** Reexibe o aviso após tentativa recusada, no máximo uma vez a cada 0,5 s (§4.5). */
  private reshowAlert(now: number, force = false): void {
    if (!force && now - this.alertReshownAt < MS.pillReshowMin) return;
    this.alertReshownAt = now;
    this.alertUntil = now + MS.pill;
  }

  update(snap: HudSnapshot, now: number): void {
    const prev = this.last;
    this.last = snap;
    const settings = snap.settings;
    toggleClass(this.root, 'reduce-flashes', settings.reduceFlashes);
    toggleClass(this.root, 'reduce-shake', settings.reduceShake);
    setAttr(this.root, 'data-mode', snap.mode);
    const combat = snap.mode === 'COMBAT';

    this.updateStatus(snap, prev, now);
    setText(this.waveLabel, waveText(snap.arena));
    setAttr(this.waveLabel, 'data-value', snap.arena.phase);
    setAttr(this.waveLabel, 'data-wave', String(snap.arena.waveIndex));
    setAttr(this.waveLabel, 'data-remaining', String(snap.arena.remaining));
    setText(this.escHint, `${snap.bindings.pause} pausa`);
    toggleClass(this.escHint, 'hidden', this.escHintHidden);
    this.updateCards(snap, now);
    this.updateCrosshair(snap, combat);
    // Painel e rótulo primeiro; a pílula de munição e os avisos desviam deles (§5.3).
    const occupied = this.survival.update(snap, now, combat);
    const pillRect = this.updatePill(snap, now, combat, occupied);
    this.survival.updateNotice(snap, now, combat, pillRect ? [...occupied, pillRect] : occupied);
    this.updatePanels(snap, now);
    toggleClass(this.vignette, 'on', now < this.vignetteUntil);
    if (prev === null) requestAnimationFrame(() => this.healthTrail.classList.remove('no-anim'));
  }

  private updateStatus(snap: HudSnapshot, prev: HudSnapshot | null, now: number): void {
    const p = snap.player;
    const frac = p.maxHealth > 0 ? Math.max(0, Math.min(1, p.health / p.maxHealth)) : 0;
    const critical = isHealthCritical(p.health, p.maxHealth);
    setStyle(this.healthFill, 'width', `${frac * 100}%`);
    // Trecho perdido: o rastro encolhe por transição CSS; ao curar acompanha na hora.
    toggleClass(this.healthTrail, 'healing-up', prev !== null && p.health > prev.player.health);
    setStyle(this.healthTrail, 'width', `${frac * 100}%`);
    if (snap.heal.active && p.maxHealth > 0) {
      const gain = Math.min(this.opts.healthPerFlask, p.maxHealth - p.health);
      setStyle(this.healthPreview, 'left', `${frac * 100}%`);
      setStyle(this.healthPreview, 'width', `${(Math.max(0, gain) / p.maxHealth) * 100}%`);
    }
    toggleClass(this.healthPreview, 'on', snap.heal.active);
    // Cura de coração: trecho listrado por 0,6 s e "+n" por 0,8 s (forma + texto, não só cor).
    const heartOn = now < this.heartHealUntil;
    toggleClass(this.healthHeal, 'on', heartOn);
    if (heartOn) {
      setStyle(this.healthHeal, 'left', `${this.heartHealFrom * 100}%`);
      setStyle(this.healthHeal, 'width', `${Math.max(0, this.heartHealTo - this.heartHealFrom) * 100}%`);
    }
    toggleClass(this.healthPlus, 'on', now < this.heartPlusUntil);
    const shown = displayHealth(p.health);
    setText(this.healthText, `${critical ? '! ' : ''}${shown}/${p.maxHealth}`);
    setAttr(this.healthText, 'data-value', String(shown));
    setAttr(this.healthText, 'data-raw', String(p.health));
    setAttr(this.healthText, 'data-max', String(p.maxHealth));
    setAttr(this.healthText, 'data-state', p.health <= 0 ? 'dead' : critical ? 'critical' : 'normal');
    toggleClass(this.panels.status, 'critical', critical);

    // Frascos
    while (this.flaskIcons.length < p.maxFlasks) {
      const icon = el('i', { class: 'flask' }, [el('b', { class: 'flask-fill' })]);
      this.flaskIcons.push(icon);
      this.flaskIconsHost.append(icon);
    }
    this.flaskIcons.forEach((icon, i) => {
      const using = snap.heal.active && i === p.flasks - 1;
      toggleClass(icon, 'full', i < p.flasks && !using);
      toggleClass(icon, 'using', using);
      toggleClass(icon, 'hidden', i >= p.maxFlasks);
      const fill = icon.firstElementChild as HTMLElement | null;
      if (fill) setStyle(fill, 'height', using ? `${snap.heal.progress * 100}%` : i < p.flasks ? '100%' : '0%');
    });
    setText(this.flaskText, `${p.flasks}/${p.maxFlasks} [${snap.bindings.heal}]`);
    setAttr(this.flaskBox, 'data-value', String(p.flasks));
    setAttr(this.flaskBox, 'data-max', String(p.maxFlasks));
    const flaskStates = [snap.heal.active ? 'healing' : 'idle'];
    if (now < this.healInterruptedUntil) flaskStates.push('interrupted');
    if (now < this.flaskRejectedUntil) flaskStates.push('rejected');
    setAttr(this.flaskBox, 'data-state', flaskStates.join(' '));
    setAttr(this.flaskBox, 'data-progress', snap.heal.active ? snap.heal.progress.toFixed(3) : '0');
    toggleClass(this.flaskBox, 'rejected', now < this.flaskRejectedUntil);
    toggleClass(this.flaskBox, 'interrupted', now < this.healInterruptedUntil);

    // Dash
    const states = dashChargeStates(snap.dash);
    while (this.dashIcons.length < states.length) {
      const icon = el('i', { class: 'diamond' }, [el('b', { class: 'diamond-fill' })]);
      this.dashIcons.push(icon);
      this.dashIconsHost.append(icon);
    }
    this.dashIcons.forEach((icon, i) => {
      const st = states[i] ?? 'empty';
      toggleClass(icon, 'ready', st === 'ready');
      toggleClass(icon, 'recharging', st === 'recharging');
      toggleClass(icon, 'hidden', i >= states.length);
      toggleClass(icon, 'spent', st !== 'ready' && i === snap.dash.charges && now < this.dashSpentUntil);
      const fill = icon.firstElementChild as HTMLElement | null;
      const level = st === 'ready' ? 1 : st === 'recharging' ? (snap.dash.rechargeProgress ?? 0) : 0;
      if (fill) setStyle(fill, 'clip-path', `inset(${(1 - level) * 100}% 0 0 0)`);
    });
    setText(this.dashKey, `[${snap.bindings.dash}]`);
    setAttr(this.dashBox, 'data-value', String(snap.dash.charges));
    setAttr(this.dashBox, 'data-max', String(snap.dash.maxCharges));
    const dashState = [snap.dash.active ? 'active' : snap.dash.charges > 0 ? 'ready' : 'empty'];
    if (snap.dash.rechargeProgress !== null) dashState.push('recharging');
    if (now < this.dashRejectedUntil) dashState.push('rejected');
    setAttr(this.dashBox, 'data-state', dashState.join(' '));
    setAttr(this.dashBox, 'data-progress', snap.dash.rechargeProgress === null ? '1' : snap.dash.rechargeProgress.toFixed(3));
    toggleClass(this.dashBox, 'rejected', now < this.dashRejectedUntil);

    toggleClass(this.rejectText, 'on', now < this.rejectUntil);
  }

  private updateCards(snap: HudSnapshot, now: number): void {
    const keys = [snap.bindings.weapon1, snap.bindings.weapon2, snap.bindings.weapon3];
    const lockedSlot = snap.interaction?.comparison?.slot ?? null;
    this.cards.forEach((card, slot) => {
      const w = slotWeapon(snap, slot);
      const keyText = `[${keys[slot] ?? slot + 1}]`;
      setText(card.key, keyText);
      toggleClass(card.root, 'hidden', w === null && !Array.isArray(snap.slots));
      if (!w) {
        // Espaço vazio (§4.1): tracejado, nunca ativo; seleção recusada mostra "nada para equipar".
        const rejected = now < card.emptyRejectUntil;
        const text = now < card.emptyTextUntil;
        for (const cls of ['active', 'low', 'empty', 'no-ammo', 'reserve-full', 'reloading', 'waiting-cadence', 'reload-cancelled', 'flash', 'locked', 'new']) {
          toggleClass(card.root, cls, false);
        }
        toggleClass(card.root, 'empty-slot', true);
        toggleClass(card.root, 'slot-rejected', rejected);
        setText(card.icon, '');
        setText(card.name, 'VAZIO');
        setText(card.magazine, text ? 'nada para equipar' : '—');
        setText(card.reserve, '');
        setText(card.glyph, '');
        setText(card.rarity, '');
        toggleClass(card.plus, 'on', false);
        setStyle(card.bar, 'width', '0%');
        setAttr(card.root, 'title', null);
        setAttr(card.root, 'data-empty', 'true');
        setAttr(card.root, 'data-state', ['empty-slot', ...(rejected || text ? ['rejected'] : [])].join(' '));
        for (const a of ['data-weapon', 'data-magazine', 'data-reserve', 'data-instance', 'data-rarity', 'data-element']) setAttr(card.root, a, null);
        setAttr(card.root, 'data-reload-progress', '0.000');
        card.lastMagazine = -1;
        return;
      }
      toggleClass(card.root, 'empty-slot', false);
      toggleClass(card.root, 'slot-rejected', false);
      if (card.lastMagazine > 0 && w.magazine === 0) card.emptyUntil = now + MS.emptyName;
      if (w.magazine > 0) card.emptyUntil = 0;
      card.lastMagazine = w.magazine;

      const states = weaponCardStates(snap, slot);
      if (now < card.cancelledUntil) states.push('reload-cancelled');
      if (now < card.emptyUntil) states.push('empty-flash');
      if (lockedSlot === slot) states.push('locked');
      const isNew = now < card.newUntil;
      if (isNew) states.push('new');
      const has = (s: string): boolean => states.includes(s);
      for (const cls of ['active', 'low', 'empty', 'no-ammo', 'reserve-full', 'reloading', 'waiting-cadence', 'reload-cancelled', 'locked', 'new']) {
        toggleClass(card.root, cls, has(cls));
      }
      toggleClass(card.root, 'flash', now < card.flashUntil);

      const element = elementView(w.element);
      setText(card.icon, element.icon);
      const upgrade = w.upgradeLevel > 0 ? ` +${w.upgradeLevel}` : '';
      setText(card.name, has('no-ammo') ? 'SEM MUNIÇÃO' : has('empty-flash') ? 'VAZIO' : w.shortName + upgrade);
      setAttr(card.root, 'title', w.name);
      setText(card.magazine, `${has('low') ? '▲' : ''}${w.magazine}`);
      setText(card.reserve, `${w.reserve}${has('reserve-full') ? ' MÁX' : ''}`);
      const reloading = has('reloading');
      const progress = reloading ? snap.reload.progress : 0;
      setStyle(card.bar, 'width', `${progress * 100}%`);
      const showGlyph = reloading || has('waiting-cadence') || has('reload-cancelled');
      setText(card.glyph, showGlyph ? (has('reload-cancelled') ? '×' : reloadGlyph(progress)) : '');
      // Raridade sempre em texto (forma da moldura no CSS); NOVA ocupa o lugar por 1,5 s; ◇n = afixos.
      const affixes = w.affixes.length > 0 ? `◇${w.affixes.length} ` : '';
      setText(card.rarity, isNew ? 'NOVA' : affixes + rarityLabel(w.rarity));
      toggleClass(card.plus, 'on', now < card.plusUntil);

      setAttr(card.root, 'data-state', states.join(' '));
      setAttr(card.root, 'data-empty', 'false');
      setAttr(card.root, 'data-weapon', w.id);
      setAttr(card.root, 'data-instance', w.instanceId);
      setAttr(card.root, 'data-rarity', w.rarity);
      setAttr(card.root, 'data-element', w.element);
      setAttr(card.root, 'data-magazine', String(w.magazine));
      setAttr(card.root, 'data-reserve', String(w.reserve));
      setAttr(card.root, 'data-reload-progress', progress.toFixed(3));
    });
  }

  private updateCrosshair(snap: HudSnapshot, combat: boolean): void {
    const view = crosshairView(snap);
    const xh = this.crosshair;
    toggleClass(xh, 'hidden', !combat);
    setStyle(xh, 'transform', `translate(${u(snap.aim.screen.x)}, ${u(snap.aim.screen.y)})`);
    setStyle(xh, '--spread', String(view.spread));
    for (const cls of ['blocked', 'empty', 'dead-zone', 'reloading', 'cooldown']) toggleClass(xh, cls, view.states.includes(cls));
    setAttr(xh, 'data-weapon', view.weaponId);
    setAttr(xh, 'data-state', view.states.join(' '));
    setAttr(xh, 'data-x', snap.aim.screen.x.toFixed(2));
    setAttr(xh, 'data-y', snap.aim.screen.y.toFixed(2));
    this.crosshairRing.setAttribute('stroke-dasharray', `${(view.reloadProgress ?? 0) * 100} 100`);

    // Raio morto: seta a 12u dos pés na direção da última mira válida.
    const showArrow = combat && snap.aim.inDeadZone;
    toggleClass(this.deadZoneArrow, 'hidden', !showArrow);
    if (showArrow) {
      const rad = (snap.aim.angleDegrees * Math.PI) / 180;
      const x = snap.player.screenFeet.x + Math.cos(rad) * 12;
      const y = snap.player.screenFeet.y + Math.sin(rad) * 12;
      setStyle(this.deadZoneArrow, 'transform', `translate(${u(x)}, ${u(y)}) rotate(${snap.aim.angleDegrees}deg)`);
    }
  }

  private updatePill(snap: HudSnapshot, now: number, combat: boolean, avoid: readonly Rect[]): Rect | null {
    const kind = combat ? ammoAlert(snap, now < this.reserveFullUntil) : null;
    if (kind !== this.alertKind) {
      // Entrou num estado novo: aparece por 1,5 s. Saiu do estado: some na hora.
      this.alertKind = kind;
      this.alertUntil = kind ? now + MS.pill : 0;
    }
    let placed: Rect | null = null;
    if (kind && now < this.alertUntil) {
      const text = kind === 'reserveFull' ? reserveFullText(snap) : alertText(kind, snap.bindings);
      const icon = AMMO_ALERT_TEXT[kind].icon;
      // Largura estimada pela fonte monoespaçada (5u por caractere) e fixada no elemento, para o retângulo ser exato.
      const width = (icon.length + 1 + text.length) * 5 + 6;
      const choice = choosePillAnchor(snap.player.screenFeet, width, snap.aim.screen, this.pillAnchor, avoid);
      if (choice) {
        placed = choice.rect;
        this.pillAnchor = choice.anchor;
        setText(this.pillIcon, icon);
        setText(this.pillText, text);
        setStyle(this.pill, 'width', u(width));
        setStyle(this.pill, 'transform', `translate(${u(choice.rect.x)}, ${u(choice.rect.y)})`);
        setAttr(this.pill, 'data-anchor', choice.anchor);
        setAttr(
          this.pill,
          'data-rect',
          `${choice.rect.x.toFixed(1)},${choice.rect.y.toFixed(1)},${choice.rect.w},${PILL_HEIGHT}`,
        );
      } else {
        this.pillAnchor = null;
      }
    }
    toggleClass(this.pill, 'hidden', !placed);
    setAttr(this.pill, 'data-state', placed && kind ? kind : 'hidden');
    setAttr(this.pill, 'data-text', placed ? this.pillText.textContent : null);
    return placed;
  }

  private updatePanels(snap: HudSnapshot, now: number): void {
    for (const name of Object.keys(PANEL_RECTS) as PanelName[]) {
      if (panelObstructed(PANEL_RECTS[name], snap)) this.panelClearAt[name] = now + MS.panelHold;
      toggleClass(this.panels[name], 'obstructed', now < this.panelClearAt[name]);
    }
  }
}
