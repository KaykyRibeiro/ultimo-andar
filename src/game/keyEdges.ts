// Bordas de tecla (um aperto = uma ação), sem Phaser.
//
// O KeyboardPlugin do Phaser 3.90 reprocessa a fila inteira de eventos do quadro a cada novo evento DOM
// (MANAGER_PROCESS) e só a limpa no POST_STEP. Seu filtro de duplicatas compara apenas com o último evento
// processado, então, com outra tecla na fila (ex.: D segurado), o mesmo keydown de Espaço é reemitido
// quando chega o keyup. Aqui cada KeyboardEvent conta uma única vez, pela identidade do objeto.
import type { QaAction } from '../shared/contract';

/** Ações de borda por KeyboardEvent.code (posição física, independente do layout). */
export const KEY_ACTIONS: Readonly<Record<string, QaAction>> = {
  KeyR: 'reload',
  Space: 'dash',
  KeyQ: 'heal',
  Digit1: 'weapon-1',
  Digit2: 'weapon-2',
  Digit3: 'weapon-3',
  Numpad1: 'weapon-1',
  Numpad2: 'weapon-2',
  Numpad3: 'weapon-3',
  KeyE: 'interact',
};

export interface KeyDownLike {
  code: string;
  repeat: boolean;
}

export class KeyEdgeFilter {
  private seen = new WeakSet<KeyDownLike>();

  /** true somente na primeira entrega de um keydown que não é repetição automática. */
  accept(ev: KeyDownLike): boolean {
    if (this.seen.has(ev)) return false;
    this.seen.add(ev);
    return !ev.repeat;
  }
}
