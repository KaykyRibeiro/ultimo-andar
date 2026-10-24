import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/game/config';
import { GameController } from '../../../src/game/controller';
import type { HudSnapshot, Rect } from '../../../src/shared/contract';
import {
  chooseComparePosition,
  chooseLabelPlacement,
  COMPARE_RECTS,
  comparePreference,
  comparisonRows,
  CRATE_LABEL_SIZE,
  discreteTags,
  expiryDots,
  expiryMarkerRect,
  expiryMarkers,
  holdBar,
  holdFrame,
  holdFrameName,
  labelCommand,
  labelRect,
  LABEL_MARGIN,
  MAX_EXPIRY_MARKERS,
  reserveFullText,
  slotWeapon,
  WEAPON_LABEL_SIZE,
  weaponLabelLines,
  cancelReasonText,
} from '../../../src/ui/inventory';
import { aimSafeRect, deathSummary, inflate, PANEL_RECTS, rectsIntersect, weaponCardStates, type PlayerDiedEvent } from '../../../src/ui/model';
import { loadSettings, parseSettings, saveSettings, SETTINGS_STORAGE_KEY } from '../../../src/ui/settings';

const cfg2 = loadConfig({ stage: 2 });
const HOLD_STEPS = Math.ceil(cfg2.survival.interaction.confirmHoldSeconds * cfg2.stepHz - 1e-9);

function arena(): GameController {
  const ctrl = new GameController(cfg2);
  ctrl.sim.setWavesEnabled(false);
  return ctrl;
}

function hud(ctrl: GameController): HudSnapshot {
  return ctrl.hudSnapshot();
}

function pressE(ctrl: GameController): void {
  ctrl.sim.input.interact = true;
  ctrl.sim.queueAction('interact');
  ctrl.sim.step();
}

function releaseE(ctrl: GameController): void {
  ctrl.sim.input.interact = false;
  ctrl.sim.step();
}

/** Recolhe W002 e W003 do chão: inventário cheio, ativa = espaço 2 (W003). */
function fullInventory(): GameController {
  const ctrl = arena();
  ctrl.sim.setPlayerPosition(160, 176);
  pressE(ctrl);
  releaseE(ctrl);
  ctrl.sim.setPlayerPosition(256, 176);
  pressE(ctrl);
  releaseE(ctrl);
  return ctrl;
}

describe('cartões com espaços vazios (§4.1, U21)', () => {
  it('início normal: espaço 1 ocupado, 2 e 3 vazios; seleção de vazio não muda a ativa', () => {
    const ctrl = arena();
    const s = hud(ctrl);
    expect(slotWeapon(s, 0)?.id).toBe('W001');
    expect(slotWeapon(s, 1)).toBeNull();
    expect(weaponCardStates(s, 0)[0]).toBe('active');
    expect(weaponCardStates(s, 1)).toEqual(['empty-slot']);
    ctrl.sim.queueAction('weapon-2');
    ctrl.sim.step();
    expect(hud(ctrl).activeSlot).toBe(0);
  });

  it('recolher com espaço livre: menor vazio, munição parcial e alvo com comando de recolher (U26)', () => {
    const ctrl = arena();
    ctrl.sim.setPlayerPosition(160, 176);
    ctrl.sim.step();
    const before = hud(ctrl);
    expect(before.interaction.target?.kind).toBe('weapon');
    expect(labelCommand(before.interaction, 'E')?.full).toBe('(E) Recolher → espaço [2]');
    const g = before.groundWeapons.find((x) => x.instanceId === before.interaction.target?.id);
    expect(weaponLabelLines(g!.weapon)).toEqual(['REVÓLVER DO PORTEIRO', 'Revólver · ■ Físico', 'Comum · munição 2/5']);
    pressE(ctrl);
    const after = hud(ctrl);
    expect(after.activeSlot).toBe(1);
    expect([slotWeapon(after, 1)?.magazine, slotWeapon(after, 1)?.reserve]).toEqual([2, 5]);
  });

  it('morte lista os três espaços, vazio como [n] —', () => {
    const s = hud(arena());
    const e: PlayerDiedEvent = {
      type: 'playerDied',
      tick: 1,
      cause: null,
      topDamageLast5s: null,
      waveIndex: 1,
      kills: 0,
      totalEnemies: 12,
      activeSeconds: 10,
      seed: 1,
    };
    expect(deathSummary(e, s.slots, 3).weapons).toBe('PISTOLA 12/48 · [2] — · [3] —');
  });
});

describe('comando do rótulo (§5.2)', () => {
  it('inventário cheio: comparar, segure, trocando, solte E', () => {
    const ctrl = fullInventory();
    const p = ctrl.sim.snapshot().player;
    ctrl.sim.spawnTestWeapon(p.x + 16, p.y, { definitionId: 'W002', magazine: 2, reserve: 5, instanceId: 't-w002' });
    ctrl.sim.step();
    expect(labelCommand(hud(ctrl).interaction, 'E')?.kind).toBe('compare');
    pressE(ctrl);
    let s = hud(ctrl);
    expect(s.interaction.comparison).not.toBeNull();
    expect(labelCommand(s.interaction, 'E')?.kind).toBe('holding');
    releaseE(ctrl);
    s = hud(ctrl);
    expect(labelCommand(s.interaction, 'E')).toMatchObject({ kind: 'hold', full: '(E) Segure para trocar' });
    pressE(ctrl);
    for (let i = 0; i < HOLD_STEPS; i++) ctrl.sim.step();
    s = hud(ctrl);
    expect(s.interaction.comparison).toBeNull();
    expect(labelCommand(s.interaction, 'E')).toMatchObject({ kind: 'release', showKey: false, full: 'Solte E' });
  });

  it('caixa: abrir sem hold; bloqueio por dash mostra indisponível', () => {
    const ctrl = arena();
    ctrl.sim.setPlayerPosition(100, 80);
    ctrl.sim.step();
    const s = hud(ctrl);
    expect(s.interaction.target?.kind).toBe('crate');
    expect(labelCommand(s.interaction, 'E')?.full).toBe('(E) Abrir');
    const blocked = { ...s.interaction, blockedReason: 'dash' as const };
    expect(labelCommand(blocked, 'E')).toMatchObject({ kind: 'blocked', full: '(E) indisponível — em dash' });
    expect(labelCommand({ ...s.interaction, blockedReason: 'heal' }, 'E')?.text).toBe('indisponível — curando');
    expect(labelCommand({ ...s.interaction, target: null }, 'E')).toBeNull();
  });
});

describe('painel de comparação (§6.2, U28–U30)', () => {
  function openComparison(): { ctrl: GameController; s: HudSnapshot } {
    const ctrl = fullInventory();
    ctrl.sim.queueAction('weapon-1');
    ctrl.sim.step();
    const p = ctrl.sim.snapshot().player;
    ctrl.sim.spawnTestWeapon(p.x + 16, p.y, { definitionId: 'W002', magazine: 2, reserve: 5, instanceId: 't-w002' });
    ctrl.sim.step();
    pressE(ctrl);
    releaseE(ctrl);
    return { ctrl, s: hud(ctrl) };
  }

  it('todas as linhas de comparison.fields nas duas colunas, com "nenhum" e sem DPS', () => {
    const { s } = openComparison();
    const c = s.interaction.comparison!;
    const rows = comparisonRows(c.current, c.incoming);
    const covered = rows.flatMap((r) => r.fields);
    for (const f of ['name', 'family', 'element', 'rarity', 'upgradeLevel', 'affixes', 'damagePerActivation', 'intervalSeconds', 'ammoCost', 'magazine', 'magazineCapacity', 'reserve', 'reserveCapacity', 'range', 'area', 'effects', 'synergyTradeoff']) {
      expect(covered).toContain(f);
    }
    const byField = Object.fromEntries(rows.map((r) => [r.fields[0], r]));
    expect(byField.affixes).toMatchObject({ current: 'nenhum', incoming: 'nenhum' });
    expect(byField.effects).toMatchObject({ current: 'nenhum', incoming: 'nenhum' });
    expect(byField.damagePerActivation).toMatchObject({ current: '20 (1 alvo)', incoming: '48 (+28,8 no 2º)' });
    expect(byField.intervalSeconds).toMatchObject({ current: '0,30 s', incoming: '0,80 s' });
    expect(byField.area?.incoming).toBe('até 2 alvos em linha; 2º recebe 60%');
    expect(byField.synergyTradeoff?.current).toBe('perde: cadência alta · ganha: perfuração');
    expect(JSON.stringify(rows)).not.toMatch(/dps/i);
  });

  it('marcadores ▲▼= no sentido certo (U29: pistola na mão × revólver no chão)', () => {
    const { s } = openComparison();
    const c = s.interaction.comparison!;
    const d = Object.fromEntries(comparisonRows(c.current, c.incoming).map((r) => [r.fields[0], r.delta]));
    expect(d).toMatchObject({
      damagePerActivation: 'up',
      intervalSeconds: 'down',
      ammoCost: 'equal',
      magazine: 'down',
      reserve: 'down',
      range: 'up',
      name: 'none',
      area: 'none',
      effects: 'none',
    });
  });

  it('escopeta: dano 6 × 9 e leque de 50°', () => {
    const { s } = openComparison();
    const shotgun = slotWeapon(s, 2)!;
    const rows = Object.fromEntries(comparisonRows(s.interaction.comparison!.current, shotgun).map((r) => [r.fields[0], r]));
    expect(rows.damagePerActivation?.incoming).toBe('54 (6 × 9)');
    expect(rows.area?.incoming).toBe('6 pellets em leque de 50°');
    expect(rows.synergyTradeoff?.current).toBe('perde: cadência alta · ganha: leque curto');
  });

  it('valores vivos: um tiro muda o carregador do painel no passo seguinte (U30)', () => {
    const { ctrl, s } = openComparison();
    const mag = s.interaction.comparison!.current.magazine;
    const p = ctrl.sim.snapshot().player;
    ctrl.sim.setAim(p.x + 100, p.y - 25);
    ctrl.sim.input.fire = true;
    ctrl.sim.step();
    ctrl.sim.input.fire = false;
    const after = hud(ctrl).interaction.comparison;
    expect(after).not.toBeNull();
    expect(after!.current.magazine).toBe(mag - 1);
  });

  it('mesma definição: troca diz que muda só a munição', () => {
    const { s } = openComparison();
    const w = s.interaction.comparison!.incoming;
    expect(comparisonRows(w, w).at(-1)?.current).toBe('mesma arma — muda só a munição');
  });
});

describe('posição do painel (§6.1, U34)', () => {
  it('lado oposto a P07 primeiro, alto antes de baixo', () => {
    expect(comparePreference(100)).toEqual(['R-alto', 'L-alto', 'R-baixo', 'L-baixo']);
    expect(comparePreference(500)).toEqual(['L-alto', 'R-alto', 'L-baixo', 'R-baixo']);
  });

  it('conflito com a mira troca no mesmo quadro; outros esperam 0,3 s', () => {
    const far = { x: 320, y: 340 };
    expect(chooseComparePosition(100, far, [], null, 0)).toBe('R-alto');
    expect(chooseComparePosition(100, { x: 480, y: 100 }, [], 'R-alto', 0)).toBe('L-alto');
    const block: Rect = { x: 400, y: 100, w: 20, h: 20 };
    expect(chooseComparePosition(100, far, [block], 'R-alto', 100)).toBe('R-alto');
    expect(chooseComparePosition(100, far, [block], 'R-alto', 300)).toBe('L-alto');
  });

  it('nunca toca a área da mira: varredura em grade de 16u', () => {
    for (let x = 0; x <= 640; x += 16) {
      for (let y = 0; y <= 360; y += 16) {
        const aim = { x, y };
        const pos = chooseComparePosition(320, aim, [], null, 0);
        if (pos !== 'hidden') expect(rectsIntersect(inflate(COMPARE_RECTS[pos], LABEL_MARGIN), aimSafeRect(aim))).toBe(false);
      }
    }
  });
});

describe('rótulo do alvo (§5.3, U34)', () => {
  it('âncoras A–D relativas ao pickup', () => {
    const p = { x: 300, y: 200 };
    expect(labelRect('A', p, 128, 46)).toEqual({ x: 236, y: 118, w: 128, h: 46 });
    expect(labelRect('B', p, 128, 46)).toEqual({ x: 236, y: 210, w: 128, h: 46 });
    expect(labelRect('C', p, 128, 46)).toEqual({ x: 324, y: 161, w: 128, h: 46 });
    expect(labelRect('D', p, 128, 46)).toEqual({ x: 148, y: 161, w: 128, h: 46 });
  });

  it('desvia da mira, dos painéis fixos e dos obstáculos; mantém a âncora enquanto válida', () => {
    const p = { x: 300, y: 200 };
    const far = { x: 600, y: 340 };
    expect(chooseLabelPlacement(p, WEAPON_LABEL_SIZE, far, [], null).anchor).toBe('A');
    expect(chooseLabelPlacement(p, WEAPON_LABEL_SIZE, { x: 300, y: 140 }, [], null).anchor).toBe('B');
    expect(chooseLabelPlacement(p, WEAPON_LABEL_SIZE, far, [], 'C').anchor).toBe('C');
    const everywhere: Rect = { x: 0, y: 40, w: 640, h: 280 };
    const fallback = chooseLabelPlacement(p, CRATE_LABEL_SIZE, far, [everywhere], null);
    expect(fallback.anchor).toBe('key-only');
    expect(chooseLabelPlacement(p, CRATE_LABEL_SIZE, { x: 300, y: 188 }, [everywhere], null).anchor).toBe('hidden');
  });

  it('varredura: o rótulo escolhido nunca toca a mira nem os painéis fixos', () => {
    for (let px = 40; px <= 600; px += 40) {
      for (let py = 60; py <= 300; py += 40) {
        for (let x = 0; x <= 640; x += 16) {
          for (let y = 0; y <= 360; y += 16) {
            const aim = { x, y };
            const pl = chooseLabelPlacement({ x: px, y: py }, WEAPON_LABEL_SIZE, aim, [], null);
            if (pl.rect === null) continue;
            expect(rectsIntersect(pl.rect, aimSafeRect(aim))).toBe(false);
            if (pl.anchor !== 'key-only') for (const r of Object.values(PANEL_RECTS)) expect(rectsIntersect(pl.rect, r)).toBe(false);
          }
        }
      }
    }
  });
});

describe('progresso do E (§7, U31)', () => {
  it('quadros f00…f15; f15 só com progresso 1', () => {
    expect(holdFrame(0)).toBe(0);
    expect(holdFrameName(0.5)).toBe('f07');
    expect(holdFrame(0.999)).toBe(14);
    expect(holdFrameName(1)).toBe('f15');
    expect(holdFrame(2)).toBe(15);
    expect(holdFrame(-1)).toBe(0);
  });

  it('barra de 12 segmentos', () => {
    expect(holdBar(0)).toBe('▱'.repeat(12));
    expect(holdBar(0.5)).toBe('▰'.repeat(6) + '▱'.repeat(6));
    expect(holdBar(1)).toBe('▰'.repeat(12));
  });

  it('motivos de cancelamento; pausa, morte e Esc sem texto', () => {
    expect(cancelReasonText('out-of-range')).toBe('fora de alcance');
    expect(cancelReasonText('line-of-sight-lost')).toBe('sem visão');
    expect(cancelReasonText('active-slot-change')).toBe('espaço mudou');
    expect(cancelReasonText('dash-start')).toBe('dash');
    expect(cancelReasonText('heal-start')).toBe('cura');
    expect(cancelReasonText('target-invalid')).toBe('alvo sumiu');
    expect(cancelReasonText('pause')).toBeNull();
    expect(cancelReasonText('death')).toBeNull();
    expect(cancelReasonText('escape')).toBeNull();
  });
});

describe('reserva cheia (§9, U37)', () => {
  it('lista as teclas das outras armas com espaço; sem nenhuma, cápsula fica no chão', () => {
    const solo = arena();
    solo.sim.setWeaponAmmo(0, 12, 120);
    expect(reserveFullText(hud(solo))).toBe('RESERVA CHEIA — cápsula fica no chão');
    const ctrl = fullInventory();
    expect(reserveFullText(hud(ctrl))).toBe('RESERVA CHEIA — troque de arma [1] [2]');
    ctrl.sim.setWeaponAmmo(0, 12, 120);
    expect(reserveFullText(hud(ctrl))).toBe('RESERVA CHEIA — troque de arma [2]');
  });
});

describe('etiquetas discretas (§5.1)', () => {
  it('até 96 do pé, exceto o alvo ativo', () => {
    const ctrl = arena();
    ctrl.sim.setPlayerPosition(160, 176);
    ctrl.sim.step();
    const s = hud(ctrl);
    const tags = discreteTags(s);
    expect(tags.map((t) => t.text)).toEqual(['ESCOPETA']);
    ctrl.sim.setPlayerPosition(400, 100);
    ctrl.sim.step();
    expect(discreteTags(hud(ctrl))).toEqual([]);
  });
});

describe('expiração (§10.2, U39)', () => {
  it('um ponto por segundo restante, de 5 a 1', () => {
    expect(expiryDots(5)).toBe(5);
    expect(expiryDots(4.01)).toBe(5);
    expect(expiryDots(4)).toBe(4);
    expect(expiryDots(0.2)).toBe(1);
  });

  it('marcador só nos últimos 5 s, congelado na pausa', () => {
    const ctrl = arena();
    const id = ctrl.sim.spawnTestCapsule(400, 100)!;
    const steps = (s: number): void => {
      for (let i = 0; i < Math.round(s * cfg2.stepHz); i++) ctrl.sim.step();
    };
    steps(24);
    expect(expiryMarkers(hud(ctrl))).toEqual([]);
    steps(1.5);
    let m = expiryMarkers(hud(ctrl));
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ kind: 'capsule', id, dots: 5 });
    steps(2);
    expect(expiryMarkers(hud(ctrl))[0]?.dots).toBe(3);
    ctrl.sim.paused = true;
    m = expiryMarkers(hud(ctrl));
    expect(m[0]?.dots).toBe(3);
  });

  it('no máximo 24 marcadores, os mais perto de P07; nenhum sobre a mira', () => {
    const s = hud(arena());
    const feet = s.player.screenFeet;
    const capsules = Array.from({ length: 30 }, (_, i) => ({ id: i, screen: { x: feet.x + 20 + i * 10, y: feet.y }, remainingSeconds: 3 }));
    const snap = { ...s, capsules, hearts: [], aim: { ...s.aim, screen: { x: feet.x + 20, y: feet.y - 14 } } };
    const list = expiryMarkers(snap);
    expect(list.length).toBeLessThanOrEqual(MAX_EXPIRY_MARKERS);
    expect(list.some((m) => m.id === 0)).toBe(false);
    expect(list.some((m) => m.id >= 24)).toBe(false);
    for (const m of list) expect(rectsIntersect(expiryMarkerRect(m.screen), aimSafeRect(snap.aim.screen))).toBe(false);
  });
});

describe('configurações em localStorage', () => {
  class MemoryStorage {
    data = new Map<string, string>();
    getItem(k: string): string | null {
      return this.data.get(k) ?? null;
    }
    setItem(k: string, v: string): void {
      this.data.set(k, v);
    }
  }
  const defaults = { volume: 100, reduceShake: false, reduceFlashes: false };

  it('grava e lê de volta', () => {
    const st = new MemoryStorage();
    expect(saveSettings(st, { volume: 40, reduceShake: true, reduceFlashes: true })).toBe(true);
    expect(JSON.parse(st.getItem(SETTINGS_STORAGE_KEY)!)).toEqual({ volume: 40, reduceShake: true, reduceFlashes: true });
    expect(loadSettings(st, defaults)).toEqual({ volume: 40, reduceShake: true, reduceFlashes: true });
  });

  it('leitura tolerante: ausente, JSON quebrado, tipos errados, fora da faixa', () => {
    expect(parseSettings(null, defaults)).toEqual(defaults);
    expect(parseSettings('{quebrado', defaults)).toEqual(defaults);
    expect(parseSettings('[1,2]', defaults)).toEqual(defaults);
    expect(parseSettings('"texto"', defaults)).toEqual(defaults);
    expect(parseSettings(JSON.stringify({ volume: 'x', reduceShake: true, reduceFlashes: 1 }), defaults)).toEqual({ ...defaults, reduceShake: true });
    expect(parseSettings(JSON.stringify({ volume: 250 }), defaults).volume).toBe(100);
    expect(parseSettings(JSON.stringify({ volume: -3.6 }), defaults).volume).toBe(0);
    expect(parseSettings(JSON.stringify({ volume: 42.4 }), defaults).volume).toBe(42);
  });

  it('armazenamento que lança erro ou ausente cai no padrão sem quebrar', () => {
    const throwing = {
      getItem(): string | null {
        throw new Error('SecurityError');
      },
      setItem(): void {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadSettings(throwing, defaults)).toEqual(defaults);
    expect(saveSettings(throwing, defaults)).toBe(false);
    expect(loadSettings(null, defaults)).toEqual(defaults);
    expect(saveSettings(null, defaults)).toBe(false);
  });
});
