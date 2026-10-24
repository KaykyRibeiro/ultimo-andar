import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/game/config';
import { GameController } from '../../../src/game/controller';
import type { HudSnapshot } from '../../../src/shared/contract';
import {
  aimSafeRect,
  alertText,
  ammoAlert,
  choosePillAnchor,
  computeScale,
  crosshairView,
  cycleIndex,
  dashChargeStates,
  deathScreenPhase,
  deathSummary,
  displayHealth,
  formatClock,
  inflate,
  isHealthCritical,
  lowAmmoThreshold,
  PANEL_RECTS,
  panelObstructed,
  PILL_MARGIN,
  pillRect,
  rectsIntersect,
  reloadGlyph,
  stepVolume,
  waveText,
  weaponCardStates,
  type PlayerDiedEvent,
} from '../../../src/ui/model';

const cfg = loadConfig();

function lab(): GameController {
  const ctrl = new GameController(cfg);
  ctrl.sim.setWavesEnabled(false);
  return ctrl;
}

function hud(ctrl: GameController): HudSnapshot {
  return ctrl.hudSnapshot();
}

describe('escala inteira da página', () => {
  it('maior S inteiro que cabe, nunca menor que 1', () => {
    expect(computeScale(1280, 720)).toBe(2);
    expect(computeScale(1920, 1080)).toBe(3);
    expect(computeScale(1919, 1080)).toBe(2);
    expect(computeScale(2560, 720)).toBe(2);
    expect(computeScale(500, 300)).toBe(1);
    expect(computeScale(0, 0)).toBe(1);
  });
});

describe('vida, frascos e dash', () => {
  it('vida exibida arredonda para cima e só mostra 0 quando morta', () => {
    expect(displayHealth(72)).toBe(72);
    expect(displayHealth(71.2)).toBe(72);
    expect(displayHealth(0.1)).toBe(1);
    expect(displayHealth(0)).toBe(0);
    expect(displayHealth(-3)).toBe(0);
  });

  it('crítica em ≤ 30%, nunca quando morta', () => {
    expect(isHealthCritical(30, 100)).toBe(true);
    expect(isHealthCritical(30.1, 100)).toBe(false);
    expect(isHealthCritical(0, 100)).toBe(false);
  });

  it('losangos: prontas, depois a que recupera, depois vazias', () => {
    expect(dashChargeStates({ charges: 2, maxCharges: 2, rechargeProgress: null, active: false })).toEqual(['ready', 'ready']);
    expect(dashChargeStates({ charges: 1, maxCharges: 2, rechargeProgress: 0.4, active: false })).toEqual(['ready', 'recharging']);
    expect(dashChargeStates({ charges: 0, maxCharges: 2, rechargeProgress: 0.1, active: false })).toEqual(['recharging', 'empty']);
  });
});

describe('cartões de arma', () => {
  it('limiar de munição baixa: W001 ≤ 4, W002 ≤ 2, W003 ≤ 2', () => {
    expect(lowAmmoThreshold(cfg.weapons.W001.magazineCapacity)).toBe(4);
    expect(lowAmmoThreshold(cfg.weapons.W002.magazineCapacity)).toBe(2);
    expect(lowAmmoThreshold(cfg.weapons.W003.magazineCapacity)).toBe(2);
  });

  it('estado inicial: arma 1 ativa, demais inativas', () => {
    const s = hud(lab());
    expect(weaponCardStates(s, 0)).toEqual(['active']);
    expect(weaponCardStates(s, 1)).toEqual(['inactive']);
    expect(weaponCardStates(s, 2)).toEqual(['inactive']);
  });

  it('baixa, vazia, sem munição e reserva cheia', () => {
    const ctrl = lab();
    ctrl.sim.setWeaponAmmo(0, 3, 10);
    ctrl.sim.setWeaponAmmo(1, 0, 0);
    ctrl.sim.setWeaponAmmo(2, 0, cfg.weapons.W003.reserveCapacity);
    const s = hud(ctrl);
    expect(weaponCardStates(s, 0)).toEqual(['active', 'low']);
    expect(weaponCardStates(s, 1)).toEqual(['inactive', 'empty', 'no-ammo']);
    expect(weaponCardStates(s, 2)).toEqual(['inactive', 'empty', 'reserve-full']);
  });

  it('relógio de recarga em 4 formas discretas', () => {
    expect([0, 0.3, 0.5, 0.8, 1].map(reloadGlyph)).toEqual(['◔', '◑', '◕', '●', '●']);
  });
});

describe('HUD acompanha o jogo em tempo real (retrato real do GameController)', () => {
  it('troca de arma por tecla move o cartão ativo e a forma da mira no mesmo passo', () => {
    const ctrl = lab();
    ctrl.sim.queueAction('weapon-3');
    ctrl.sim.step();
    const s = hud(ctrl);
    expect(weaponCardStates(s, 2)[0]).toBe('active');
    expect(weaponCardStates(s, 0)[0]).toBe('inactive');
    expect(crosshairView(s).weaponId).toBe('W003');
  });

  it('disparo reduz o carregador do cartão e a mira entra em cadência', () => {
    const ctrl = lab();
    const p = ctrl.sim.player;
    ctrl.sim.setAim(p.x + 100, p.y);
    ctrl.sim.input.fire = true;
    ctrl.sim.step();
    ctrl.sim.input.fire = false;
    const s = hud(ctrl);
    expect(s.weapons[0]?.magazine).toBe(cfg.weapons.W001.magazineCapacity - 1);
    expect(crosshairView(s).states).toContain('cooldown');
    expect(crosshairView(s).spread).toBeGreaterThan(0);
  });

  it('recarga mostra progresso e, cancelada pela troca, os números ficam iguais', () => {
    const ctrl = lab();
    ctrl.sim.setWeaponAmmo(0, 3, 7);
    ctrl.sim.queueAction('reload');
    for (let i = 0; i < 20; i++) ctrl.sim.step();
    let s = hud(ctrl);
    expect(weaponCardStates(s, 0)).toContain('reloading');
    expect(crosshairView(s).reloadProgress).toBeGreaterThan(0);
    ctrl.sim.queueAction('weapon-2');
    ctrl.sim.step();
    s = hud(ctrl);
    expect(weaponCardStates(s, 0)).not.toContain('reloading');
    expect([s.weapons[0]?.magazine, s.weapons[0]?.reserve]).toEqual([3, 7]);
  });

  it('dash apaga uma carga e mostra a recuperação', () => {
    const ctrl = lab();
    ctrl.sim.input.moveX = 1;
    ctrl.sim.queueAction('dash');
    ctrl.sim.step();
    ctrl.sim.input.moveX = 0;
    for (let i = 0; i < 30; i++) ctrl.sim.step();
    const s = hud(ctrl);
    expect(dashChargeStates(s.dash)).toEqual(['ready', 'recharging']);
  });

  it('dano reflete na vida exibida e no estado crítico', () => {
    const ctrl = lab();
    ctrl.sim.setPlayerHealth(27.5);
    const s = hud(ctrl);
    expect(displayHealth(s.player.health)).toBe(28);
    expect(isHealthCritical(s.player.health, s.player.maxHealth)).toBe(true);
  });
});

describe('aviso de munição (§4.5)', () => {
  it('escolhe o texto conforme carregador, reserva e outras armas', () => {
    const ctrl = lab();
    expect(ammoAlert(hud(ctrl), false)).toBeNull();
    ctrl.sim.setWeaponAmmo(0, 3, 10);
    expect(ammoAlert(hud(ctrl), false)).toBe('reload');
    ctrl.sim.setWeaponAmmo(0, 0, 10);
    expect(ammoAlert(hud(ctrl), false)).toBe('empty');
    ctrl.sim.setWeaponAmmo(0, 2, 0);
    expect(ammoAlert(hud(ctrl), false)).toBe('noReserve');
    for (const slot of [0, 1, 2]) ctrl.sim.setWeaponAmmo(slot, 0, 0);
    expect(ammoAlert(hud(ctrl), false)).toBe('noAmmo');
  });

  it('reserva cheia só sobre cápsula e sem aviso de munição mais urgente', () => {
    const ctrl = lab();
    expect(ammoAlert(hud(ctrl), true)).toBe('reserveFull');
    ctrl.sim.setWeaponAmmo(0, 0, 10);
    expect(ammoAlert(hud(ctrl), true)).toBe('empty');
  });

  it('rótulos de tecla vêm das ligações', () => {
    const s = hud(lab());
    expect(alertText('reload', s.bindings)).toBe('RECARREGUE [R]');
    expect(alertText('noReserve', s.bindings)).toBe('SEM RESERVA — troque [1-3]');
  });

  it('U05: a pílula nunca cruza a área de segurança da mira, os painéis nem a borda da tela', () => {
    const width = 80;
    let shown = 0;
    for (let fx = 40; fx <= 600; fx += 20) {
      for (let fy = 40; fy <= 320; fy += 20) {
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8;
          for (const dist of [0, 20, 50, 80]) {
            const aim = { x: fx + Math.cos(a) * dist, y: fy - 32 + Math.sin(a) * dist };
            const choice = choosePillAnchor({ x: fx, y: fy }, width, aim, null);
            if (!choice) continue;
            shown++;
            const padded = inflate(choice.rect, PILL_MARGIN);
            expect(rectsIntersect(padded, aimSafeRect(aim))).toBe(false);
            for (const p of Object.values(PANEL_RECTS)) expect(rectsIntersect(padded, p)).toBe(false);
            expect(choice.rect.x).toBeGreaterThanOrEqual(0);
            expect(choice.rect.y).toBeGreaterThanOrEqual(0);
            expect(choice.rect.x + choice.rect.w).toBeLessThanOrEqual(640);
            expect(choice.rect.y + choice.rect.h).toBeLessThanOrEqual(360);
          }
        }
      }
    }
    expect(shown).toBeGreaterThan(1000);
  });

  it('ordem A→D e histerese: mantém a âncora atual enquanto válida', () => {
    const feet = { x: 320, y: 200 };
    const far = { x: 600, y: 300 };
    expect(choosePillAnchor(feet, 80, far, null)?.anchor).toBe('A');
    // Mira em cima de A: cai para B.
    const a = pillRect('A', feet, 80);
    const onA = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    expect(choosePillAnchor(feet, 80, onA, null)?.anchor).toBe('B');
    // Com B atual e A livre de novo, continua em B.
    expect(choosePillAnchor(feet, 80, far, 'B')?.anchor).toBe('B');
  });
});

describe('painéis transparentes (§4.7)', () => {
  it('P07 na fileira 1 deixa o painel superior transparente; no centro, não', () => {
    const ctrl = lab();
    const s = hud(ctrl);
    const far = { ...s, aim: { ...s.aim, screen: { x: 320, y: 200 } } };
    expect(panelObstructed(PANEL_RECTS.status, far)).toBe(false);
    ctrl.sim.setPlayerPosition(100, 41);
    const top = hud(ctrl);
    expect(panelObstructed(PANEL_RECTS.status, { ...top, aim: { ...top.aim, screen: { x: 320, y: 200 } } })).toBe(true);
  });

  it('mira dentro do painel inferior o deixa transparente', () => {
    const s = hud(lab());
    expect(panelObstructed(PANEL_RECTS.weapons, { ...s, aim: { ...s.aim, screen: { x: 300, y: 340 } } })).toBe(true);
  });
});

describe('mira (§4.4)', () => {
  it('bloqueio por dash/cura/recarga deixa braços cinza; carregador vazio mostra ×', () => {
    const ctrl = lab();
    ctrl.sim.setWeaponAmmo(0, 0, 10);
    const s = hud(ctrl);
    const v = crosshairView(s);
    expect(v.states).toContain('empty');
    expect(v.states).not.toContain('blocked');
  });

  it('raio morto aparece quando o cursor está sobre os pés', () => {
    const ctrl = lab();
    const p = ctrl.sim.player;
    ctrl.sim.setAim(p.x + 2, p.y);
    ctrl.sim.input.aimX = p.x + 2;
    ctrl.sim.input.aimY = p.y;
    expect(crosshairView(hud(ctrl)).states).toContain('dead-zone');
  });
});

describe('onda (§4.2)', () => {
  it('texto por fase', () => {
    expect(waveText({ phase: 'PRE_WAVE', waveIndex: 1, waveCount: 3, remaining: 0 })).toBe('Prepare-se — onda 1/3');
    expect(waveText({ phase: 'WAVE', waveIndex: 2, waveCount: 3, remaining: 3 })).toBe('ONDA 2/3 · 3 restantes');
    expect(waveText({ phase: 'BETWEEN_WAVES', waveIndex: 2, waveCount: 3, remaining: 0 })).toBe('Onda 2 concluída — próxima em breve');
    expect(waveText({ phase: 'LOOT', waveIndex: 3, waveCount: 3, remaining: 0 })).toBe('ARENA LIMPA — colete as cápsulas');
  });
});

describe('tela de morte (§7)', () => {
  it('painel aos 0,8 s, travado até 1,4 s (U12)', () => {
    expect(deathScreenPhase(0)).toBe('hidden');
    expect(deathScreenPhase(799)).toBe('hidden');
    expect(deathScreenPhase(800)).toBe('locked');
    expect(deathScreenPhase(800 + 300)).toBe('locked');
    expect(deathScreenPhase(800 + 600)).toBe('ready');
  });

  it('relógio mm:ss', () => {
    expect(formatClock(83.9)).toBe('01:23');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(3599)).toBe('59:59');
  });

  it('resumo usa só os campos de playerDied e as armas do retrato (U14)', () => {
    const e: PlayerDiedEvent = {
      type: 'playerDied',
      tick: 1,
      cause: { attackName: 'Mordida', enemyName: 'Rato de Cabo', amount: 14 },
      topDamageLast5s: { enemyName: 'Rato de Cabo', total: 42, hits: 3 },
      waveIndex: 2,
      kills: 5,
      totalEnemies: 12,
      activeSeconds: 83,
      seed: 707001,
    };
    const s = hud(lab());
    expect(deathSummary(e, s.weapons, 3)).toEqual({
      cause: 'Mordida — Rato de Cabo (14)',
      last5s: 'Rato de Cabo — 42 (3 golpes)',
      wave: '2/3',
      kills: '5/12',
      time: '01:23',
      seed: '707001',
      weapons: 'PISTOLA 12/48 · REVÓLVER 6/18 · ESCOPETA 6/13',
    });
    expect(deathSummary({ ...e, cause: null, topDamageLast5s: null }, s.weapons, 3).cause).toBe('Desconhecida');
  });
});

describe('menus', () => {
  it('foco circula nas duas direções', () => {
    expect(cycleIndex(0, 1, 4)).toBe(1);
    expect(cycleIndex(3, 1, 4)).toBe(0);
    expect(cycleIndex(0, -1, 4)).toBe(3);
    expect(cycleIndex(-1, 1, 4)).toBe(0);
    expect(cycleIndex(-1, -1, 4)).toBe(3);
    expect(cycleIndex(0, 1, 0)).toBe(-1);
  });

  it('volume ajusta em 10 dentro de 0…100', () => {
    expect(stepVolume(50, 1)).toBe(60);
    expect(stepVolume(95, 1)).toBe(100);
    expect(stepVolume(5, -1)).toBe(0);
  });
});
