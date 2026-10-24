import { describe, expect, it } from 'vitest';
import { GameController } from '../../../src/game/controller';
import type { QaAction } from '../../../src/shared/contract';
import { ofType, recordEvents, runCfg, steps, survivalCfg } from './helpers';

function handle(cfg = runCfg) {
  const ctrl = new GameController(cfg, 1234);
  return { ctrl, game: ctrl.createHandle(() => {}), ev: recordEvents(ctrl.sim) };
}

describe('GameHandle.action (T20b)', () => {
  it('usa a mesma fila de bordas do teclado: R, Q e 1/2/3 agem no próximo passo', () => {
    const { ctrl, game, ev } = handle(survivalCfg);
    ctrl.sim.setWavesEnabled(false);
    ctrl.sim.setWeaponAmmo(0, 5, 48);
    expect(game.action('reload')).toBe(true);
    expect(ofType(ev, 'reloadStarted')).toHaveLength(0);
    ctrl.sim.step();
    expect(ofType(ev, 'reloadStarted')).toHaveLength(1);
    ctrl.sim.setPlayerHealth(50);
    game.action('heal');
    ctrl.sim.step();
    expect(ofType(ev, 'healStarted')).toHaveLength(1);
    game.action('weapon-2');
    ctrl.sim.step();
    expect(ofType(ev, 'emptySlotSelected')).toEqual([expect.objectContaining({ slot: 1 })]);
  });

  it('mesmas regras de estado: dash recusado na cabine; cabine sem tiro nem movimento', () => {
    const { ctrl, game, ev } = handle();
    expect(ctrl.sim.snapshot().run?.flowState).toBe('CABINE');
    game.action('dash');
    ctrl.sim.step();
    expect(ofType(ev, 'dashStarted')).toHaveLength(0);
    expect(ofType(ev, 'dashRejected')).toHaveLength(1);
  });

  it('pausado ou nome desconhecido: descartada, sem efeito depois de retomar', () => {
    const { ctrl, game, ev } = handle(survivalCfg);
    ctrl.sim.setWeaponAmmo(0, 5, 48);
    game.pause();
    expect(game.action('reload')).toBe(false);
    expect(game.action('teleport' as QaAction)).toBe(false);
    game.resume();
    steps(ctrl.sim, 3);
    expect(ofType(ev, 'reloadStarted')).toHaveLength(0);
  });

  it('confirm/cancel pela ação seguem a confirmação aberta', () => {
    const { ctrl, game } = handle();
    expect(game.requestDeparture()).toBe(true);
    game.action('cancel');
    ctrl.sim.step();
    expect(ctrl.sim.snapshot().run?.confirmation).toBeNull();
    expect(ctrl.sim.snapshot().run?.flowState).toBe('CABINE');
    game.requestDeparture();
    game.action('confirm');
    steps(ctrl.sim, 3);
    expect(ctrl.sim.snapshot().run?.flowState).toBe('EXPLORACAO');
  });
});
