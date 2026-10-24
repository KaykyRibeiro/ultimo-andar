import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/game/config';
import { GameController } from '../../../src/game/controller';
import type { MenuRead } from '../../../src/persist/runStore';
import { emptyProfile, type RunSummary } from '../../../src/persist/profile';
import type { HudCabin, HudRun, HudSnapshot } from '../../../src/shared/contract';
import {
  coinsText,
  departureWarnings,
  endScreenFields,
  failureReasonText,
  formatPoints,
  menuCard,
  menuStatusLines,
  objectiveText,
  offerRow,
  recordLine,
  runTargetLabel,
  savedAgoText,
  serviceRow,
  terminalSaveLine,
  txRejectText,
} from '../../../src/ui/cycleModel';

const cfg = loadConfig({ stage: 3 });

function cabinHud(seed = 77, hintShown = false): { hud: HudSnapshot; cab: HudCabin } {
  const ctrl = new GameController(cfg, seed);
  if (hintShown) {
    const v = ctrl.hudSnapshot().run!.cabin!;
    ctrl.sim.markHintShown(v.visitId, v.hint.hintId);
  }
  const hud = ctrl.hudSnapshot();
  return { hud, cab: hud.run!.cabin! };
}

function run(patch: Partial<HudRun>): HudRun {
  return { ...cabinHud().hud.run!, ...patch };
}

const arena = (waveIndex: number, waveCount: number, remaining: number): HudSnapshot['arena'] => ({ phase: 'WAVE', waveIndex, waveCount, remaining });

function read(patch: Partial<MenuRead>): MenuRead {
  return { kind: 'none', envelope: null, summary: null, profile: emptyProfile(), profileDamaged: false, best: null, writable: true, ...patch };
}

describe('centro superior e rótulos (§5)', () => {
  it('objetivo por sala e fase', () => {
    expect(objectiveText(run({ roomId: 'R0', objectiveKind: 'reach-exit', objectivePhase: null, exitSide: 'E' }), arena(0, 0, 0))).toBe('Siga para a porta ▶');
    expect(objectiveText(run({ roomId: 'R1', objectiveKind: 'finite-waves', objectivePhase: 'sealed' }), arena(0, 2, 0))).toBe('Portas trancadas — prepare-se');
    expect(objectiveText(run({ roomId: 'R1', objectiveKind: 'finite-waves', objectivePhase: 'wave' }), arena(1, 2, 5))).toBe('ONDA 1/2 · 5 restantes');
    expect(objectiveText(run({ roomId: 'O1', objectiveKind: 'finite-waves', objectivePhase: 'wave' }), arena(2, 2, 3))).toBe('OPCIONAL · ONDA 2/2 · 3 restantes');
    expect(objectiveText(run({ roomId: 'R1', objectiveKind: 'finite-waves', objectivePhase: 'complete' }), arena(2, 2, 0), 1000)).toBe('Sala limpa — portas abertas');
    expect(objectiveText(run({ roomId: 'R1', objectiveKind: 'finite-waves', objectivePhase: 'complete' }), arena(2, 2, 0), 4000)).toBe('Próxima sala ▶');
    expect(objectiveText(run({ roomId: 'R2', objectiveKind: 'restore-energy-after-waves', objectivePhase: 'terminal' }), arena(2, 2, 0))).toBe('Restaure a energia: terminal ◈ (E)');
    expect(objectiveText(run({ roomId: 'O1', objectiveKind: 'finite-waves', objectivePhase: 'complete' }), arena(2, 2, 0))).toBe('Opcional concluído · +50 pts');
  });

  it('alvos novos: disponível com (E), indisponível com ⊘ e motivo, retorno espera o bloqueio', () => {
    expect(runTargetLabel('door', true, 'E', { side: 'N', optional: true }).command).toBe('(E) Sala opcional ▲');
    expect(runTargetLabel('door', false, 'E')).toMatchObject({ command: '⊘ TRANCADA — termine a onda', available: false });
    expect(runTargetLabel('arena-door', true, 'E').command).toBe('(E) Entrar na arena…');
    expect(runTargetLabel('terminal', false, 'E').command).toContain('⊘');
    expect(runTargetLabel('container', false, 'E').command).toBe('⊘ TRANCADO — restaure a energia');
    expect(runTargetLabel('return', true, 'E', { lootLocked: true })).toMatchObject({ command: 'Aguarde… ◔', available: false });
    expect(runTargetLabel('return', true, 'E').command).toBe('(E) Voltar à cabine…');
  });

  it('moedas com saturação e pontuação com espaço fino', () => {
    expect(coinsText(12)).toEqual({ text: '⬡ 12', saturated: false });
    expect(coinsText(Number.MAX_SAFE_INTEGER).text).toContain('MÁX');
    expect(formatPoints(1234567)).toBe('1 234 567');
  });
});

describe('menu (§4)', () => {
  it('linhas de estado por tipo de leitura, sem "ranking"', () => {
    expect(menuStatusLines(read({ kind: 'none' }))).toEqual(['Nenhuma tentativa em andamento.']);
    expect(menuStatusLines(read({ kind: 'corrupt' }))[0]).toMatch(/^⚠ Os dados da tentativa estão danificados/);
    expect(menuStatusLines(read({ kind: 'incompatible' }))[0]).toMatch(/outra versão/);
    const denied = menuStatusLines(read({ kind: 'storage-unavailable', writable: false }));
    expect(denied[0]).toMatch(/não está permitindo salvar/);
    expect(denied[1]).toMatch(/sessão sem salvar/);
    expect(menuStatusLines(read({ kind: 'live', profileDamaged: true }))).toEqual(['O histórico local foi danificado e recomeçou do zero.']);
    expect(recordLine(read({ best: { bestScore: 1980, bestRunId: 'r', highestFloorCompleted: 1 } }))).toBe('Recorde neste dispositivo: 1 980 pts · maior andar concluído: 1');
    expect(recordLine(read({}))).toBeNull();
    for (const k of ['none', 'live-from-backup', 'incompatible', 'corrupt', 'storage-unavailable'] as const) {
      expect(menuStatusLines(read({ kind: k })).join(' ')).not.toMatch(/ranking|mundial|global/i);
    }
  });

  it('cartão Continuar lê andar, estado e tempo do envelope com defesa', () => {
    const env = { schemaVersion: 1, contentVersion: 'x', scoreVersion: 'y', runId: 'r', revision: 3, status: 'active' as const, payload: { floor: 1, flowState: 'EXPLORACAO', activeCombatTime: 252 * 60, activeRoomId: 'R1' } };
    expect(menuCard(env)).toEqual({ title: 'Andar 1 · Exploração · sala 2', detail: 'Tempo ativo 04:12 · salvo neste dispositivo' });
    expect(menuCard({ ...env, payload: { flowState: 42 } }).title).toBe('Andar 1 · Cabine');
  });
});

describe('balcão (§8)', () => {
  it('saldo 40: W001 47 e W002 68 mostram faltam 7/28; pacote disponível; antes da pista tudo pede a previsão', () => {
    const { cab } = cabinHud();
    expect(cab.coins).toBe(40);
    for (const o of cab.offers) {
      const v = offerRow(o, cab, false, false);
      expect(v.enabled).toBe(false);
      expect(v.status).toBe(cab.hint.shown ? `faltam ${o.price - 40}` : 'leia a previsão');
    }
    const shown = cabinHud(77, true).cab;
    expect(offerRow(shown.offers[0]!, shown, false, false).status).toMatch(/^faltam (7|28)$/);
    expect(serviceRow('ammo', shown, false, false)).toMatchObject({ state: 'available', enabled: true });
    expect(serviceRow('bandage', shown, false, false)).toMatchObject({ state: 'blocked', status: 'vida cheia' });
    expect(serviceRow('flask', shown, true, false)).toMatchObject({ state: 'pending', status: '◔ Salvando…', enabled: false });
    expect(serviceRow('flask', shown, false, true)).toMatchObject({ state: 'wait', status: 'aguarde' });
    const preview = { ...shown, preview: true };
    expect(offerRow(preview.offers[0]!, preview, false, false)).toMatchObject({ status: 'PRÉVIA', enabled: false });
  });

  it('inventário cheio pede troca; textos de recusa e de falha de gravação', () => {
    const { cab } = cabinHud();
    const full = { ...cab, coins: 999, freeSlot: null, hint: { ...cab.hint, shown: true }, offers: cab.offers.map((o) => ({ ...o, blockedReason: 'replace-slot-required' as const, available: false })) };
    expect(offerRow(full.offers[0]!, full, false, false)).toMatchObject({ state: 'swap', status: 'trocar…', enabled: true });
    expect(txRejectText('insufficient-coins', 7)).toBe('Moedas insuficientes: faltam 7 ⬡');
    expect(txRejectText('stale-revision')).toBe('A loja foi atualizada; confira de novo');
    expect(txRejectText('ledger-full')).toBe('Não foi possível concluir. Nenhuma moeda foi gasta.');
    expect(failureReasonText('quota')).toBe('o armazenamento do navegador está cheio.');
    expect(failureReasonText('size')).toBe('os dados ficaram grandes demais para salvar.');
  });

  it('avisos da porta: do jogo e locais (carregador baixo, vida < 50%, sem frascos), nenhum bloqueia', () => {
    const { hud, cab } = cabinHud();
    const w = hud.slots[0]!;
    const low: HudSnapshot = { ...hud, player: { ...hud.player, health: 40, flasks: 0 }, slots: [{ ...w, magazine: 2 }, null, null] };
    const ids = departureWarnings(low, { ...cab, departureWarnings: [{ id: 'w1', kind: 'no-weapon' }] }).map((x) => x.id);
    expect(ids).toEqual(['w1', 'local-low-mag', 'local-low-health', 'local-no-flasks']);
  });
});

describe('gravação e fim (§9, §12)', () => {
  it('linha de gravação: salvando trava, falha nunca diz salvo, sessão sem salvar é identificada', () => {
    expect(terminalSaveLine('saving').text).toMatch(/^◔/);
    expect(terminalSaveLine('saved')).toMatchObject({ ok: true });
    const f = terminalSaveLine('failed');
    expect(f.canRetry).toBe(true);
    expect(f.text).not.toMatch(/Resultado salvo/);
    expect(terminalSaveLine('unsaved').text).toMatch(/Sessão sem salvar/);
    expect(savedAgoText(0.4, false)).toBe('salvo agora');
    expect(savedAgoText(3.2, false)).toBe('salvo há 3 s');
    expect(savedAgoText(41, true)).toBe('⚠ última gravação há 41 s');
  });

  it('campos da morte: causa, últimos 5 s, pontuação "neste dispositivo", seed e build', () => {
    const s: RunSummary = {
      runId: 'r', status: 'dead', mode: 'normal', scoreVersion: 'etapa3-score-v1', contentVersion: 'etapa3-v1', floor: 1, floorsCompleted: 0,
      environmentName: 'Saguão Esquecido', bossName: 'Zelador das Chaves', bossDefeatedSameStep: true, noDamage: false, causeLabel: 'Chave arremessada',
      causeSource: 'Zelador das Chaves', causeAmount: 12.5, topSource: 'Zelador das Chaves', topTotal: 32.5, topHits: 3, score: 1234, activeSeconds: 401,
      rootSeed: 3141592653, build: [{ slot: 0, definitionId: 'W001', magazine: 0, reserve: 0 }, null, null], flasks: 0, coins: 23, coinsCollected: 26,
      coinsLost: 3, capsulesCollected: 41, capsulesLost: 7, kills: 30, breakdown: [], endedAt: 0,
    };
    const f = endScreenFields(s, 1980, 'etapa3-score-v1');
    expect(f.where).toBe('Andar 1 · Saguão Esquecido · Boss: Zelador das Chaves');
    expect(f.cause).toBe('Chave arremessada — Zelador das Chaves (12,5)');
    expect(f.last5s).toBe('Zelador das Chaves — 32,5 (3 golpes)');
    expect(f.sameStep).toMatch(/derrotado no mesmo instante — sem recompensa/);
    expect(f.score).toBe('1 234 pts · neste dispositivo');
    expect(f.best).toBe('melhor aqui: 1 980 · regra etapa3-score-v1');
    expect(f.time).toBe('06:41');
    expect(f.seed).toBe('3141592653');
    expect(f.build).toContain('[1] PISTOLA comum 0 · 0');
    expect(Object.values(f).join(' ')).not.toMatch(/ranking|mundial|global/i);
  });
});
