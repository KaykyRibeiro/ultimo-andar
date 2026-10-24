// Página do jogo: palco em escala inteira, jogo Phaser (src/game), HUD/menus DOM (src/ui) e gravação local (src/persist).
import './ui/style.css';
import { startGame } from './game';
import { loadConfig } from './game/config';
import type { StageId } from './shared/contract';
import { browserKV, FaultyKV, type FaultMode } from './persist/kv';
import { RunStore } from './persist/runStore';
import { RunSession } from './persist/session';
import { mountUi } from './ui/app';
import { createStage } from './ui/layout';

const host = document.getElementById('app');
if (!host) throw new Error('Elemento #app ausente em index.html');

// Parâmetros de página (QA e depuração):
// ?autopause=0      desliga a pausa por perda de foco/aba oculta;
// ?stage=1|2|3      1 = fixture da Etapa 1, 2 = sobrevivência da Etapa 2, 3 = ciclo (padrão);
// ?loadout=lab      três armas (fixture de laboratório da Etapa 2; implica stage 2 se ?stage não vier).
// Sem parâmetro, uma fixture 1/2 escolhida pelo gancho de QA (restart(seed, { stage })) vale também ao recarregar a
// mesma aba (sessionStorage), para os testes das Etapas 1–2 que recarregam a página. ?stage=3 sempre volta ao ciclo.
const FIXTURE_KEY = 'ultimoAndar.qaFixture';
const params = new URLSearchParams(window.location.search);
const fixture = readFixture();
const loadout = params.get('loadout') === 'lab' ? 'lab' : params.has('loadout') || params.has('stage') ? 'normal' : (fixture?.loadout ?? 'normal');
const stageParam = Number(params.get('stage'));
const stageId: StageId =
  stageParam === 1 || stageParam === 2 || stageParam === 3 ? stageParam : params.get('loadout') === 'lab' ? 2 : (fixture?.stage ?? 3);

function readFixture(): { stage: 1 | 2; loadout: 'normal' | 'lab' } | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(FIXTURE_KEY) ?? 'null') as { stage?: unknown; loadout?: unknown } | null;
    if (v && (v.stage === 1 || v.stage === 2)) return { stage: v.stage, loadout: v.loadout === 'lab' ? 'lab' : 'normal' };
  } catch {
    /* sessionStorage indisponível: sem fixture */
  }
  return null;
}

// O palco vem antes do jogo: o zoom inicial do Phaser sai do tamanho do pai.
const stage = createStage(host);
const game = startGame(stage.gameParent, { fallbackOverlay: false, escapeTogglesPause: false, stage: stageId, loadout });

game.onEvent((e) => {
  if (e.type !== 'restarted') return;
  try {
    const snap = game.getSnapshot();
    if (snap.stage === 3) window.sessionStorage.removeItem(FIXTURE_KEY);
    else window.sessionStorage.setItem(FIXTURE_KEY, JSON.stringify({ stage: snap.stage, loadout: snap.loadout }));
  } catch {
    /* sem sessionStorage: a recarga volta ao ciclo */
  }
});

const cfg2 = loadConfig({ stage: 2 });
const cfg3 = loadConfig({ stage: 3 });
const run = cfg3.run!;
const P = run.persistence;

// Armazenamento: localStorage atrás de um adaptador que aceita falhas injetadas pelo QA (sem efeito se ninguém pedir).
const rawKV = browserKV();
const kv = rawKV ? new FaultyKV(rawKV) : null;
const store = new RunStore(kv, {
  expected: { schemaVersion: P.schemaVersion, contentVersion: P.contentVersion, scoreVersion: run.score.version },
  runMaxBytes: P.runMaxBytes,
  profileMaxBytes: P.profileMaxBytes,
  historyLimit: P.profileHistoryLimit,
  terminalLimit: P.terminalHistoryLimit,
  keys: { profile: P.keys.profile, run: P.keys.run, backup: P.keys.backup, staging: P.keys.staging, terminal: P.keys.terminal, quarantine: 'ultimoAndar.quarantine.v1' },
});
const session = new RunSession(game, store, { stepHz: cfg3.stepHz, periodicSeconds: P.periodicCombatSeconds, dirtyFlushSeconds: P.dirtyMinimumFlushSeconds });

mountUi(game, stage, {
  healthPerFlask: cfg2.player.healing.healthPerFlask,
  capsulesPerCrate: cfg2.survival.supplies.capsulesPerCrate,
  holdSeconds: cfg2.survival.interaction.confirmHoldSeconds,
  autoPauseOnBlur: params.get('autopause') !== '0',
  cycle: {
    store,
    session,
    // Ações do balcão (R/Q/1/2/3) pela fila pública do GameHandle (T20b).
    action: (name) => game.action(name),
  },
});

// Gancho de QA da persistência (T21): falhas injetadas, atraso de gravação e leitura do estado salvo.
declare global {
  interface Window {
    __ULTIMO_ANDAR_PERSIST__?: {
      keys: typeof store.keys;
      status(): ReturnType<() => typeof session.state>;
      read(): ReturnType<typeof store.read>;
      sizes(): ReturnType<typeof store.sizes>;
      failNextWrites(mode: FaultMode, count?: number, keys?: string[] | null): void;
      failReads(on: boolean): void;
      clearFaults(): void;
      setWriteDelay(ms: number): void;
      saveNow(): boolean;
    };
  }
}
window.__ULTIMO_ANDAR_PERSIST__ = {
  keys: store.keys,
  status: () => session.state,
  read: () => store.read((env) => game.validateRun(env)),
  sizes: () => store.sizes(),
  failNextWrites: (mode, count = 1, keys = null) => kv?.failNextWrites(mode, count, keys),
  failReads: (on) => {
    if (kv) kv.readFails = on;
  },
  clearFaults: () => kv?.clearFaults(),
  setWriteDelay: (ms) => {
    session.writeDelayMs = Math.max(0, ms);
  },
  saveNow: () => session.save('immediate'),
};
