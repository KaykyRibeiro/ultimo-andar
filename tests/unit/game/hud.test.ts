import { describe, expect, it } from 'vitest';
import { GameController } from '../../../src/game/controller';
import { cfg, ofType, recordEvents } from './helpers';

const device = { moveX: 0, moveY: 0, aimWorld: { x: 300, y: 176 }, pointerScreen: { x: 300, y: 180 }, fire: false, actions: [] };

describe('retrato do HUD', () => {
  it('estado inicial do contrato (etapa1-hud.md U13)', () => {
    const ctrl = new GameController(cfg);
    const hud = ctrl.hudSnapshot();
    expect(hud.mode).toBe('COMBAT');
    expect([hud.player.health, hud.player.maxHealth]).toEqual([100, 100]);
    expect([hud.player.flasks, hud.player.maxFlasks]).toEqual([2, 3]);
    expect([hud.dash.charges, hud.dash.maxCharges, hud.dash.rechargeProgress]).toEqual([2, 2, null]);
    expect(hud.weapons.map((w) => `${w.shortName} ${w.magazine}/${w.reserve}`)).toEqual(['PISTOLA 12/48', 'REVÓLVER 6/18', 'ESCOPETA 6/13']);
    expect(hud.activeSlot).toBe(0);
    expect(hud.arena).toEqual({ phase: 'PRE_WAVE', waveIndex: 1, waveCount: 3, remaining: 0 });
    expect(hud.fire).toEqual({ canFire: true, blockedReason: null, cooldownProgress: 1 });
    expect(hud.reload).toEqual({ state: 'idle', progress: 0 });
  });

  it('converte mundo → tela com a margem de 4 e caixa 48 × 64 pelo pivô dos pés', () => {
    const ctrl = new GameController(cfg);
    const p = ctrl.sim.arena.playerSpawn;
    const hud = ctrl.hudSnapshot();
    expect(hud.player.screenFeet).toEqual({ x: p.x, y: p.y + 4 });
    expect(hud.player.screenBounds).toEqual({ x: p.x - 24, y: p.y + 4 - 58, w: 48, h: 64 });
  });

  it('reflete pausa, recarga, raio morto e motivo de bloqueio do disparo', () => {
    const ctrl = new GameController(cfg);
    ctrl.sim.setWeaponAmmo(0, 3, 7);
    ctrl.frame(1000 / 60, { ...device, actions: ['reload'] });
    let hud = ctrl.hudSnapshot();
    expect(hud.reload.state).toBe('reloading');
    expect(hud.fire.blockedReason).toBe('reload');
    ctrl.sim.setPaused(true);
    hud = ctrl.hudSnapshot();
    expect(hud.mode).toBe('PAUSED');
    const p = ctrl.sim.player;
    ctrl.sim.setPaused(false);
    ctrl.frame(1000 / 60, { ...device, aimWorld: { x: p.x + 4, y: p.y } });
    expect(ctrl.hudSnapshot().aim.inDeadZone).toBe(true);
  });

  it('pausa congela os relógios; o laço não avança com a simulação pausada', () => {
    const ctrl = new GameController(cfg);
    ctrl.sim.setWeaponAmmo(0, 3, 7);
    ctrl.frame(1000 / 60, { ...device, actions: ['reload'] });
    ctrl.frame(200, device);
    const before = ctrl.hudSnapshot().reload.progress;
    ctrl.sim.setPaused(true);
    for (let i = 0; i < 120; i++) ctrl.frame(1000 / 60, device);
    expect(ctrl.hudSnapshot().reload.progress).toBe(before);
  });

  it('gancho de QA: entrada substituída e passos manuais', () => {
    const ctrl = new GameController(cfg);
    const hook = ctrl.createQaHook();
    const events = recordEvents(ctrl.sim);
    hook.commands.setWavesEnabled(false);
    hook.commands.setManualStepping(true);
    hook.commands.setInput({ aim: { x: 400, y: 176 }, fire: true });
    ctrl.frame(1000, device); // laço real parado: não avança
    expect(hook.getState().tick).toBe(0);
    hook.commands.step(1);
    expect(ofType(events, 'shotFired')).toHaveLength(1);
    expect(hook.getEvents(0).events.some((e) => e.type === 'shotFired')).toBe(true);
    expect(hook.getHudState().weapons[0]?.magazine).toBe(11);
    hook.commands.setInput(null);
  });
});
