import { describe, expect, it } from 'vitest';
import { KEY_ACTIONS, KeyEdgeFilter, type KeyDownLike } from '../../../src/game/keyEdges';
import type { QaAction } from '../../../src/shared/contract';
import { labSim, ofType, recordEvents } from './helpers';

interface FakeKeyEvent extends KeyDownLike {
  type: 'keydown' | 'keyup';
  timeStamp: number;
}

/**
 * Reproduz o KeyboardPlugin.update do Phaser 3.90: a cada evento DOM, a fila inteira do quadro é
 * reprocessada (MANAGER_PROCESS) e só é limpa no POST_STEP; o filtro de duplicatas compara com o
 * último evento processado; teclas com objeto Key (WASD) não reemitem keydown enquanto isDown.
 */
class PhaserKeyboardQueue {
  private queue: FakeKeyEvent[] = [];
  private prev: { code: string; time: number; type: string } | null = null;
  private keyDown = new Map<string, boolean>();
  private clock = 0;

  constructor(
    private readonly registeredKeys: ReadonlySet<string>,
    private readonly onKeyDown: (ev: FakeKeyEvent) => void,
  ) {}

  dom(type: 'keydown' | 'keyup', code: string, repeat = false): void {
    this.queue.push({ type, code, repeat, timeStamp: ++this.clock });
    for (const ev of this.queue) {
      if (this.prev && ev.code === this.prev.code && ev.timeStamp === this.prev.time && ev.type === this.prev.type) continue;
      this.prev = { code: ev.code, time: ev.timeStamp, type: ev.type };
      const registered = this.registeredKeys.has(ev.code);
      if (ev.type === 'keydown') {
        const repeat = registered && this.keyDown.get(ev.code) === true;
        if (registered) this.keyDown.set(ev.code, true);
        if (!registered || !repeat) this.onKeyDown(ev);
      } else if (registered) {
        this.keyDown.set(ev.code, false);
      }
    }
  }

  postStep(): void {
    this.queue = [];
  }
}

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
const DIRECTIONS: Array<{ name: string; keys: string[]; move: [number, number] }> = [
  { name: 'sem direção', keys: [], move: [0, 0] },
  { name: 'L', keys: ['KeyD'], move: [1, 0] },
  { name: 'O', keys: ['KeyA'], move: [-1, 0] },
  { name: 'N', keys: ['KeyW'], move: [0, -1] },
  { name: 'S', keys: ['KeyS'], move: [0, 1] },
  { name: 'NE', keys: ['KeyW', 'KeyD'], move: [1, -1] },
  { name: 'NO', keys: ['KeyW', 'KeyA'], move: [-1, -1] },
  { name: 'SE', keys: ['KeyS', 'KeyD'], move: [1, 1] },
  { name: 'SO', keys: ['KeyS', 'KeyA'], move: [-1, 1] },
];

function pressSpaceWhileHolding(keys: string[], useFilter: boolean): QaAction[] {
  const filter = new KeyEdgeFilter();
  const actions: QaAction[] = [];
  const kb = new PhaserKeyboardQueue(MOVE_KEYS, (ev) => {
    if (useFilter ? !filter.accept(ev) : ev.repeat) return;
    const a = KEY_ACTIONS[ev.code];
    if (a) actions.push(a);
  });
  // Direção apertada no mesmo quadro do Espaço (pior caso: tudo na mesma fila).
  for (const k of keys) kb.dom('keydown', k);
  kb.dom('keydown', 'Space');
  kb.dom('keyup', 'Space');
  kb.postStep();
  return actions;
}

describe('regressão T05b: um aperto de Espaço = um dash', () => {
  it('a fila do Phaser reemite o keydown de Espaço com direção na fila (o defeito existe sem o filtro)', () => {
    expect(pressSpaceWhileHolding(['KeyD'], false).filter((a) => a === 'dash').length).toBeGreaterThan(1);
  });

  it('com o filtro, cada direção (e nenhuma) gera exatamente uma ação de dash', () => {
    for (const d of DIRECTIONS) {
      expect(pressSpaceWhileHolding(d.keys, true), d.name).toEqual(['dash']);
    }
  });

  it('na simulação: exatamente um dashStarted e zero dashRejected nas 8 direções e sem direção', () => {
    for (const d of DIRECTIONS) {
      const sim = labSim();
      const events = recordEvents(sim);
      sim.setPlayerPosition(300, 176);
      sim.input.moveX = d.move[0];
      sim.input.moveY = d.move[1];
      for (const a of pressSpaceWhileHolding(d.keys, true)) sim.queueAction(a);
      for (let i = 0; i < 30; i++) sim.step();
      expect(ofType(events, 'dashStarted'), d.name).toHaveLength(1);
      expect(ofType(events, 'dashRejected'), d.name).toHaveLength(0);
    }
  });

  it('repetição automática e reentrega do mesmo evento não contam; um novo aperto conta', () => {
    const filter = new KeyEdgeFilter();
    const first = { code: 'Space', repeat: false };
    expect(filter.accept(first)).toBe(true);
    expect(filter.accept(first)).toBe(false);
    expect(filter.accept({ code: 'Space', repeat: true })).toBe(false);
    expect(filter.accept({ code: 'Space', repeat: false })).toBe(true);
  });
});
