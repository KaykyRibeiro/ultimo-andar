// Página do jogo: palco em escala inteira, jogo Phaser (src/game) e HUD/menus DOM (src/ui).
import './ui/style.css';
import { startGame } from './game';
import { loadConfig } from './game/config';
import { mountUi } from './ui/app';
import { createStage } from './ui/layout';

const host = document.getElementById('app');
if (!host) throw new Error('Elemento #app ausente em index.html');

// O palco vem antes do jogo: o zoom inicial do Phaser sai do tamanho do pai.
const stage = createStage(host);
const game = startGame(stage.gameParent, { fallbackOverlay: false, escapeTogglesPause: false });

// ?autopause=0 desliga a pausa por perda de foco (útil em depuração e testes com janela sem foco).
const params = new URLSearchParams(window.location.search);
mountUi(game, stage, {
  healthPerFlask: loadConfig().player.healing.healthPerFlask,
  autoPauseOnBlur: params.get('autopause') !== '0',
});
