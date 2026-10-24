// HUD do ciclo (design/ui/etapa3-ciclo.md §5–§7): andar/ambiente/objetivo, moedas, barra do boss, SAQUE,
// rótulos de porta/terminal/recipiente/retorno e pílulas curtas. Lê só HudSnapshot.run (e o retrato completo,
// no máximo 10×/s, para saber se o alvo de E está trancado). Tudo pointer-events: none.
import type { GameEvent, GameSnapshot, HudSnapshot } from '../shared/contract';
import { coinsText, floorLine, interactRejectText, objectiveText, runTargetLabel } from './cycleModel';
import { el, setAttr, setStyle, setText, toggleClass, u } from './dom';

const BAR_W = 260;
const WORLD_REFRESH_MS = 100;

export class CycleHud {
  readonly root = el('div', { class: 'cycle-hud hidden', 'data-hud': 'cycle-hud' });
  private readonly center = el('div', { class: 'cycle-center', 'data-hud': 'objective-block' });
  private readonly floor = el('div', { class: 'cycle-floor', 'data-hud': 'floor-line' });
  private readonly objective = el('div', { class: 'cycle-objective', 'data-hud': 'objective' });
  private readonly coins = el('div', { class: 'cycle-coins num', 'data-hud': 'coins' });
  private readonly coinsPlus = el('div', { class: 'cycle-coins-plus num', 'data-hud': 'coins-plus' });
  private readonly boss = el('div', { class: 'boss-bar hidden', 'data-hud': 'boss-bar', role: 'meter', 'aria-valuemin': '0' });
  private readonly bossName = el('span', { class: 'boss-name' });
  private readonly bossAffinity = el('span', { class: 'boss-affinity' });
  private readonly bossPhase = el('span', { class: 'boss-phase', 'data-hud': 'boss-phase' });
  private readonly bossFill = el('div', { class: 'boss-fill' });
  private readonly bossTrail = el('div', { class: 'boss-trail' });
  private readonly bossNotch = el('div', { class: 'boss-notch', 'data-hud': 'boss-phase-notch' });
  private readonly bossSupply = el('div', { class: 'boss-supply' });
  private readonly bossGuard = el('span', { class: 'boss-guard', 'data-hud': 'boss-guard' });
  private readonly band = el('div', { class: 'cycle-band hidden', 'data-hud': 'boss-intro' });
  private readonly pill = el('div', { class: 'cycle-pill hidden', 'data-hud': 'cycle-pill' });
  private readonly target = el('div', { class: 'run-target hidden', 'data-hud': 'run-target' });
  private readonly targetName = el('div', { class: 'run-target-name' });
  private readonly targetCmd = el('div', { class: 'run-target-cmd' });
  private readonly badge = el('div', { class: 'save-badge hidden', 'data-hud': 'save-badge' });
  private world: GameSnapshot | null = null;
  private worldAt = -Infinity;
  private coinsPlusValue = 0;
  private coinsPlusUntil = 0;
  private pillUntil = 0;
  private pillShownAt = -Infinity;
  private bandUntil = 0;
  private completeAt: { roomId: string; at: number } | null = null;
  private trailFrom = 1;
  private trailUntil = 0;
  private lastBossFrac = 1;
  private entryHighlightUntil = 0;
  private victoryUntil = 0;

  constructor(private readonly getWorld: () => GameSnapshot) {
    const barTrack = el('div', { class: 'boss-track' }, [this.bossTrail, this.bossFill, this.bossNotch, this.bossSupply]);
    this.boss.append(el('div', { class: 'boss-head' }, [this.bossName, this.bossAffinity, this.bossPhase]), el('div', { class: 'boss-row' }, [barTrack, this.bossGuard]));
    this.center.append(this.floor, this.objective);
    this.target.append(this.targetName, this.targetCmd);
    this.root.append(this.center, this.boss, this.band, this.coins, this.coinsPlus, this.pill, this.target, this.badge);
  }

  reset(): void {
    this.coinsPlusUntil = 0;
    this.pillUntil = 0;
    this.bandUntil = 0;
    this.completeAt = null;
    this.trailUntil = 0;
    this.lastBossFrac = 1;
    this.victoryUntil = 0;
    this.world = null;
    this.pill.classList.add('hidden');
  }

  /** Selo discreto de gravação (§12.3) ou de sessão sem salvar (D-022). */
  setBadge(text: string | null): void {
    toggleClass(this.badge, 'hidden', text === null);
    if (text) setText(this.badge, text);
  }

  handleEvent(e: GameEvent, now: number, reduceFlashes: boolean): void {
    switch (e.type) {
      case 'coinCollected':
        this.coinsPlusValue = now < this.coinsPlusUntil ? this.coinsPlusValue + e.value : e.value;
        this.coinsPlusUntil = now + 600;
        break;
      case 'bossSpawned':
        this.bandUntil = now + 2000;
        break;
      case 'bossReinforcementsQueued':
        this.showPill('REFORÇOS', now, 1500, true);
        break;
      case 'bossCrateUnlocked':
        this.showPill('Suprimento liberado ◫', now, 2000, true);
        break;
      case 'bossPhaseChanged':
        if (!reduceFlashes) this.boss.classList.add('pulse');
        window.setTimeout(() => this.boss.classList.remove('pulse'), 500);
        break;
      case 'bossDefeated':
        this.victoryUntil = now + 2000;
        break;
      case 'weaponContainerOpened':
        this.showPill('Arma no chão', now, 1500, true);
        break;
      case 'interactionRejected': {
        const t = interactRejectText(e.reason);
        if (t) this.showPill(t, now, 1000, false);
        break;
      }
      case 'roomObjectiveCompleted':
        this.completeAt = { roomId: e.roomId, at: now };
        break;
      case 'flowStateChanged':
        if (e.to === 'EXPLORACAO' && e.from === 'ENTRADA') this.entryHighlightUntil = now + 2000;
        break;
      default:
        break;
    }
  }

  private showPill(text: string, now: number, ms: number, force: boolean): void {
    // Recusa: no máximo 1× a cada 2 s (§5.4); avisos de jogo sempre.
    if (!force && now - this.pillShownAt < 2000) return;
    this.pillShownAt = now;
    setText(this.pill, text);
    this.pillUntil = now + ms;
  }

  update(snap: HudSnapshot, now: number, visible: boolean): void {
    const run = snap.run;
    toggleClass(this.root, 'hidden', !visible || !run);
    if (!run || !visible) return;
    const flow = run.flowState;
    const inWorld = flow === 'EXPLORACAO' || flow === 'BOSS' || flow === 'SAQUE';

    // Moedas (§5.2): o número só muda quando o retrato muda (na cabine, depois do ACK).
    const c = coinsText(run.coins);
    setText(this.coins, c.text);
    setAttr(this.coins, 'data-balance', String(run.coins));
    setAttr(this.coins, 'aria-label', `${run.coins} moedas`);
    toggleClass(this.coins, 'saturated', c.saturated);
    const plusOn = now < this.coinsPlusUntil;
    toggleClass(this.coinsPlus, 'on', plusOn);
    if (plusOn) setText(this.coinsPlus, `+${this.coinsPlusValue}`);

    // Centro: boss substitui o bloco de andar/objetivo (§6).
    const boss = run.boss;
    const showBoss = !!boss && flow === 'BOSS';
    toggleClass(this.boss, 'hidden', !showBoss && now >= this.victoryUntil);
    toggleClass(this.center, 'hidden', showBoss || flow === 'CABINE');
    if (boss && showBoss) {
      const frac = Math.max(0, Math.min(1, boss.health / boss.maxHealth));
      if (frac < this.lastBossFrac) {
        this.trailFrom = Math.max(this.trailFrom * (now < this.trailUntil ? 1 : 0), this.lastBossFrac);
        this.trailUntil = now + 400;
      }
      this.lastBossFrac = frac;
      const trail = now < this.trailUntil ? frac + (this.trailFrom - frac) * ((this.trailUntil - now) / 400) : frac;
      setText(this.bossName, boss.name.toUpperCase());
      setText(this.bossAffinity, `■ ${boss.affinity.toUpperCase()}`);
      const transition = boss.state === 'PHASE_TRANSITION';
      setText(this.bossPhase, transition ? '⟳ MUDANÇA DE FASE' : `FASE ${boss.phase}`);
      toggleClass(this.bossPhase, 'transition', transition);
      setStyle(this.bossFill, 'width', u(BAR_W * frac));
      setStyle(this.bossTrail, 'width', u(BAR_W * trail));
      setStyle(this.bossNotch, 'left', u(BAR_W * boss.phaseThresholdFraction));
      const crossed = frac <= boss.phaseThresholdFraction;
      setText(this.bossNotch, crossed ? '▽' : '▼');
      setAttr(this.bossNotch, 'data-crossed', String(crossed));
      const marks = boss.supplyThresholds
        .filter((t) => t.fraction < 1)
        .map((t) => `<span class="boss-mark${t.unlocked ? ' unlocked' : ''}" style="left:calc(var(--u) * ${BAR_W * t.fraction})">◫</span>`)
        .join('');
      if (this.bossSupply.innerHTML !== marks) this.bossSupply.innerHTML = marks;
      setText(this.bossGuard, boss.armorOpen ? '◇ ABERTA' : '⛨ GUARDA');
      toggleClass(this.bossGuard, 'open', boss.armorOpen);
      setAttr(this.boss, 'data-health', String(Math.ceil(boss.health)));
      setAttr(this.boss, 'data-phase', String(boss.phase));
      setAttr(this.boss, 'data-armor-open', String(boss.armorOpen));
      setAttr(this.boss, 'aria-valuemax', String(boss.maxHealth));
      setAttr(this.boss, 'aria-valuenow', String(Math.ceil(boss.health)));
      setAttr(this.boss, 'aria-label', `${boss.name}, ${Math.ceil(boss.health)} de ${boss.maxHealth}, fase ${boss.phase}`);
    } else if (now < this.victoryUntil) {
      setText(this.bossPhase, 'DERROTADO ✓');
      setStyle(this.bossFill, 'width', '0');
      setStyle(this.bossTrail, 'width', '0');
    }
    const bandOn = showBoss && now < this.bandUntil && !!boss;
    toggleClass(this.band, 'hidden', !bandOn);
    if (bandOn && boss) setText(this.band, `${boss.name.toUpperCase()} · afinidade ■ ${boss.affinity.toUpperCase()}`);

    if (!showBoss) {
      if (flow === 'SAQUE') {
        setText(this.floor, `ANDAR ${run.floor} · VITÓRIA`);
        setText(this.objective, run.lootLockedSeconds > 0 ? 'Aguarde… ◔' : 'Recolha o saque — (E) no elevador para voltar');
        setAttr(this.objective, 'data-kind', 'loot');
        setAttr(this.objective, 'data-phase', run.lootLockedSeconds > 0 ? 'locked' : 'open');
      } else {
        setText(this.floor, floorLine(run));
        const age = this.completeAt && this.completeAt.roomId === run.roomId ? now - this.completeAt.at : Infinity;
        const text = objectiveText(run, snap.arena, age);
        setText(this.objective, text);
        setAttr(this.objective, 'data-kind', run.objectiveKind ?? 'none');
        setAttr(this.objective, 'data-phase', run.objectivePhase ?? 'none');
        setAttr(this.center, 'aria-label', `${floorLine(run)} — ${text}`);
      }
      toggleClass(this.center, 'highlight', now < this.entryHighlightUntil);
    }

    toggleClass(this.pill, 'hidden', now >= this.pillUntil || !inWorld);
    this.updateTarget(snap, now, inWorld);
  }

  private updateTarget(snap: HudSnapshot, now: number, inWorld: boolean): void {
    const run = snap.run;
    const t = run?.interactionTarget ?? null;
    if (!run || !t || !inWorld || snap.mode !== 'COMBAT') {
      this.target.classList.add('hidden');
      return;
    }
    if (now - this.worldAt >= WORLD_REFRESH_MS || !this.world) {
      this.world = this.getWorld();
      this.worldAt = now;
    }
    const w = this.world.run;
    const key = snap.bindings.interact ?? 'E';
    let label;
    if (t.kind === 'door') {
      const door = w?.doors.find((d) => d.id === t.id);
      const kind = door?.kind === 'arena' ? 'arena-door' : door?.kind === 'exit' ? 'return' : 'door';
      label =
        kind === 'return'
          ? runTargetLabel('return', true, key, { lootLocked: run.lootLockedSeconds > 0 })
          : runTargetLabel(kind, !(door?.locked ?? false), key, { side: door?.port ?? null, optional: door?.to.startsWith('O') ?? false });
    } else if (t.kind === 'return') {
      label = runTargetLabel('return', true, key, { lootLocked: run.lootLockedSeconds > 0 });
    } else if (t.kind === 'terminal') {
      label = runTargetLabel('terminal', !!w?.terminal && w.terminal.active && !w.terminal.used, key);
    } else if (t.kind === 'container') {
      label = runTargetLabel('container', !!w?.container?.unlocked, key);
    } else {
      this.target.classList.add('hidden');
      return;
    }
    this.target.classList.remove('hidden');
    setText(this.targetName, label.name);
    setText(this.targetCmd, label.command);
    toggleClass(this.target, 'unavailable', !label.available);
    setAttr(this.target, 'data-kind', t.kind);
    setAttr(this.target, 'data-id', t.id);
    setAttr(this.target, 'data-available', String(label.available));
    setStyle(this.target, 'left', u(Math.max(4, Math.min(640 - 132, t.screen.x - 64))));
    setStyle(this.target, 'top', u(Math.max(40, Math.min(300, t.screen.y - 58))));
  }
}
