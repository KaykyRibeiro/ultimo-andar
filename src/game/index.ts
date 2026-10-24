// Ponto de entrada do jogo para o WEB (src/main.ts): startGame(parent) monta o canvas e devolve o GameHandle.
import Phaser from 'phaser';
import type { GameHandle, StartGameOptions } from '../shared/contract';
import { loadConfig } from './config';
import { GameController } from './controller';
import { ArenaScene } from './phaser/ArenaScene';

export type { GameHandle, StartGameOptions } from '../shared/contract';

export function startGame(parent: string | HTMLElement, options: StartGameOptions = {}): GameHandle {
  // Jogo: Etapa 2 (sobrevivência) por padrão; stage 1 / loadout 'lab' são fixtures explícitas.
  const cfg = loadConfig({ stage: options.stage ?? 2, labLoadout: options.loadout === 'lab' });
  const ctrl = new GameController(cfg, options.seed ?? cfg.seed);
  const scene = new ArenaScene(ctrl, {
    fallbackOverlay: options.fallbackOverlay ?? true,
    escapeTogglesPause: options.escapeTogglesPause ?? true,
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: cfg.display.logicalWidth,
    height: cfg.display.logicalHeight,
    backgroundColor: '#0b101b',
    pixelArt: true,
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      zoom: Phaser.Scale.MAX_ZOOM,
    },
    scene: [scene],
  });

  const hook = options.exposeQaHook === false ? null : ctrl.createQaHook();
  if (hook && typeof window !== 'undefined') window.__ULTIMO_ANDAR__ = hook;

  return ctrl.createHandle(() => {
    if (hook && typeof window !== 'undefined' && window.__ULTIMO_ANDAR__ === hook) delete window.__ULTIMO_ANDAR__;
    game.destroy(true);
  });
}
