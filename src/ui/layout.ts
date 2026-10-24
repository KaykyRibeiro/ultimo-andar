// Palco da página: canvas e HUD empilhados num retângulo de 640S × 360S, com S inteiro (pixel art sem borrão).
import { el } from './dom';
import { computeScale, LOGICAL_HEIGHT, LOGICAL_WIDTH } from './model';

export interface Stage {
  root: HTMLElement;
  /** Pai do canvas do Phaser. */
  gameParent: HTMLElement;
  /** Camada DOM do HUD e dos menus, acima do canvas. */
  uiLayer: HTMLElement;
  scale(): number;
  onScaleChange(listener: (scale: number) => void): () => void;
  destroy(): void;
}

/**
 * Cria o palco e já mantém --u (= S px) atualizado no redimensionamento.
 * Deve ser chamado antes de startGame: o Phaser calcula o zoom inicial pelo tamanho do pai, e o ouvinte de
 * resize daqui precisa rodar antes do dele para que ele leia o retângulo novo do canvas.
 */
export function createStage(host: HTMLElement): Stage {
  const gameParent = el('div', { id: 'game', class: 'stage-game' });
  const uiLayer = el('div', { class: 'stage-ui' });
  const root = el('div', { class: 'stage', 'data-hud': 'stage' }, [gameParent, uiLayer]);
  host.append(root);

  let scale = 0;
  const listeners = new Set<(s: number) => void>();
  const apply = (): void => {
    const next = computeScale(window.innerWidth, window.innerHeight);
    if (next === scale) return;
    scale = next;
    root.style.setProperty('--u', `${scale}px`);
    root.style.width = `${LOGICAL_WIDTH * scale}px`;
    root.style.height = `${LOGICAL_HEIGHT * scale}px`;
    root.dataset.scale = String(scale);
    for (const l of listeners) l(scale);
  };
  apply();
  window.addEventListener('resize', apply);

  return {
    root,
    gameParent,
    uiLayer,
    scale: () => scale,
    onScaleChange: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    destroy: () => {
      window.removeEventListener('resize', apply);
      root.remove();
    },
  };
}
