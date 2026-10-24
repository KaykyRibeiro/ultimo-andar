// Página do jogo: palco em escala inteira, jogo Phaser (src/game) e HUD/menus DOM (src/ui).
import './ui/style.css';
import { startGame } from './game';
import { loadConfig } from './game/config';
import { mountUi } from './ui/app';
import { createStage } from './ui/layout';

const host = document.getElementById('app');
if (!host) throw new Error('Elemento #app ausente em index.html');

// ?autopause=0 desliga a pausa por perda de foco (útil em depuração e testes com janela sem foco).
// ?loadout=lab começa com as três armas (fixture de laboratório da Etapa 2, para QA).
const params = new URLSearchParams(window.location.search);
const loadout = params.get('loadout') === 'lab' ? 'lab' : 'normal';

// O palco vem antes do jogo: o zoom inicial do Phaser sai do tamanho do pai.
const stage = createStage(host);
const game = startGame(stage.gameParent, { fallbackOverlay: false, escapeTogglesPause: false, loadout });

const cfg = loadConfig({ stage: 2 });
mountUi(game, stage, {
  healthPerFlask: cfg.player.healing.healthPerFlask,
  capsulesPerCrate: cfg.survival.supplies.capsulesPerCrate,
  holdSeconds: cfg.survival.interaction.confirmHoldSeconds,
  autoPauseOnBlur: params.get('autopause') !== '0',
});
