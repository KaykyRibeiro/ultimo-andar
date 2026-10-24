// Regras puras de apresentação do ciclo (design/ui/etapa3-ciclo.md): textos, estados de linha e avisos.
// Nada aqui decide preço, saldo ou transição: tudo vem do retrato do jogo (HudRun/HudCabin) ou da persistência.
import type { FlowState, HudCabin, HudRun, HudSnapshot, HudWeapon, RunEnvelope, ServiceKind, TransactionRejectReason } from '../shared/contract';
import type { PersistFailureCode } from '../persist/kv';
import type { MenuRead } from '../persist/runStore';
import type { RunSummary } from '../persist/profile';
import { formatClock, LOW_AMMO_RATIO } from './model';

export const COIN = '⬡';
export const MAX_SAFE = Number.MAX_SAFE_INTEGER;

/** Travas de tempo dos botões irreversíveis (§14.3, proposta). */
export const LOCK_MS = { sell: 600, terminal: 600, door: 400, arena: 300, swapChoice: 300 } as const;
export const COUNTDOWN_SECONDS = 3;
/** Estados com pressão: só neles a volta da aba passa pela contagem (D-022). */
export const PRESSURE_STATES: ReadonlySet<FlowState> = new Set(['EXPLORACAO', 'BOSS']);
/** Estados em que P07 anda no mundo e a entrada do jogo fica ligada. */
export const WORLD_STATES: ReadonlySet<FlowState> = new Set(['EXPLORACAO', 'BOSS', 'SAQUE']);

export const FLOW_LABEL: Record<FlowState, string> = {
  MENU: 'Menu',
  CABINE: 'Cabine',
  ENTRADA: 'Entrada',
  EXPLORACAO: 'Exploração',
  BOSS: 'Boss',
  SAQUE: 'Saque',
  RETORNO: 'Retorno',
  MORTE: 'Morte',
  FIM_FATIA: 'Fim da fatia',
};

const ARROWS: Record<'N' | 'S' | 'E' | 'W', string> = { N: '▲', S: '▼', E: '▶', W: '◀' };

export function sideArrow(side: 'N' | 'S' | 'E' | 'W' | null): string {
  return side ? ARROWS[side] : '▶';
}

/** Inteiro com espaço fino entre milhares (§9). */
export function formatPoints(n: number): string {
  const s = String(Math.max(0, Math.floor(n)));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function coinsText(balance: number): { text: string; saturated: boolean } {
  const saturated = balance >= MAX_SAFE;
  return { text: saturated ? `${COIN} ${balance} MÁX` : `${COIN} ${balance}`, saturated };
}

// ------------------------------------------------------------------ centro superior (§5.1)

export function floorLine(run: HudRun): string {
  return `ANDAR ${run.floor} · ${run.environmentName.toUpperCase()}`;
}

/** Linha 2 do centro superior pela tabela de §5.1. arena = bloco do encontro da sala ativa. */
export function objectiveText(run: HudRun, arena: HudSnapshot['arena'], completeAgeMs = Infinity): string {
  const optional = run.roomId.startsWith('O');
  const wave = (): string => `${optional ? 'OPCIONAL · ' : ''}ONDA ${Math.max(1, arena.waveIndex)}/${arena.waveCount} · ${arena.remaining} restantes`;
  switch (run.objectiveKind) {
    case 'reach-exit':
      return `Siga para a porta ${sideArrow(run.exitSide)}`;
    case 'finite-waves':
    case 'restore-energy-after-waves': {
      const ph = run.objectivePhase;
      if (ph === 'sealed') return 'Portas trancadas — prepare-se';
      if (ph === 'wave') return wave();
      if (ph === 'between-waves') return `Onda ${arena.waveIndex} concluída — próxima em breve`;
      if (ph === 'terminal') return 'Restaure a energia: terminal ◈ (E)';
      if (ph === 'complete') {
        if (run.objectiveKind === 'restore-energy-after-waves') return 'Energia restaurada — arena liberada ▶';
        if (optional) return 'Opcional concluído · +50 pts';
        return completeAgeMs < 3000 ? 'Sala limpa — portas abertas' : 'Próxima sala ▶';
      }
      return optional ? 'Sala opcional' : 'Sala da rota';
    }
    case 'defeat-B001':
      return 'Arena';
    default:
      return run.objective;
  }
}

// ------------------------------------------------------------------ rótulos de alvo novos (§5.4)

export interface RunTargetLabel {
  name: string;
  command: string;
  available: boolean;
}

export function runTargetLabel(
  kind: 'door' | 'arena-door' | 'terminal' | 'container' | 'return',
  available: boolean,
  key: string,
  opts: { side?: 'N' | 'S' | 'E' | 'W' | null; optional?: boolean; lootLocked?: boolean } = {},
): RunTargetLabel {
  switch (kind) {
    case 'door':
      return available
        ? { name: 'Porta', command: opts.optional ? `(${key}) Sala opcional ${sideArrow(opts.side ?? null)}` : `(${key}) Ir para a sala ${sideArrow(opts.side ?? null)}`, available }
        : { name: 'Porta', command: '⊘ TRANCADA — termine a onda', available };
    case 'arena-door':
      return available ? { name: 'Arena', command: `(${key}) Entrar na arena…`, available } : { name: 'Arena', command: '⊘ TRANCADA — restaure a energia', available };
    case 'terminal':
      return available
        ? { name: 'Terminal de energia ◈', command: `(${key}) Restaurar energia`, available }
        : { name: 'Terminal de energia ◈', command: '⊘ Sem energia — termine as ondas', available };
    case 'container':
      return available ? { name: 'Recipiente de arma', command: `(${key}) Abrir`, available } : { name: 'Recipiente de arma', command: '⊘ TRANCADO — restaure a energia', available };
    case 'return':
      return opts.lootLocked ? { name: 'Elevador', command: 'Aguarde… ◔', available: false } : { name: 'Elevador', command: `(${key}) Voltar à cabine…`, available: true };
  }
}

/** Recusa de E com motivo novo (pílula de 1 s). */
export function interactRejectText(reason: string): string | null {
  if (reason === 'locked') return '⊘ TRANCADA — termine a onda';
  if (reason === 'objective-pending') return '⊘ Termine o objetivo da sala';
  if (reason === 'loot-locked') return 'Aguarde… ◔';
  return null;
}

// ------------------------------------------------------------------ menu (§4)

export interface MenuCard {
  title: string;
  detail: string;
}

/** Cartão "Continuar" a partir do envelope salvo (campos lidos com defesa: o jogo valida o resto). */
export function menuCard(env: RunEnvelope): MenuCard {
  const p = env.payload as Record<string, unknown>;
  const floor = Number.isSafeInteger(p.floor) ? (p.floor as number) : 1;
  const flow = typeof p.flowState === 'string' && p.flowState in FLOW_LABEL ? (p.flowState as FlowState) : 'CABINE';
  const ticks = typeof p.activeCombatTime === 'number' && Number.isFinite(p.activeCombatTime) ? p.activeCombatTime : 0;
  const room = typeof p.activeRoomId === 'string' && /^R\d$/.test(p.activeRoomId) ? ` · sala ${Number(p.activeRoomId.slice(1)) + 1}` : '';
  return {
    title: `Andar ${floor} · ${FLOW_LABEL[flow]}${flow === 'EXPLORACAO' ? room : ''}`,
    detail: `Tempo ativo ${formatClock(ticks / 60)} · salvo neste dispositivo`,
  };
}

export const MENU_STATUS: Record<MenuRead['kind'], string> = {
  none: 'Nenhuma tentativa em andamento.',
  live: '',
  'live-from-backup': '⚠ Recuperada da cópia de segurança: o progresso pode ter voltado alguns segundos.',
  terminal: '',
  incompatible: '⚠ A tentativa salva é de outra versão do jogo e não pode ser continuada. Ela fica guardada; uma nova tentativa não a apaga.',
  corrupt: '⚠ Os dados da tentativa estão danificados e não há cópia válida. Comece uma nova tentativa.',
  'storage-unavailable': '⚠ Este navegador não está permitindo salvar (janela privada ou permissão). Nada pode ser salvo neste dispositivo.',
};

export function terminalLine(s: RunSummary | null): string {
  if (!s) return 'Última tentativa encerrada.';
  if (s.status === 'completed-slice') return `Andar ${s.floor} concluído (fim da fatia)`;
  if (s.status === 'abandoned') return `Última tentativa: encerrada no andar ${s.floor}`;
  return `Última tentativa: caiu no andar ${s.floor}`;
}

/** Linhas de estado do menu (uma por fato), na ordem de §4.2. */
export function menuStatusLines(read: MenuRead): string[] {
  const lines: string[] = [];
  const main = read.kind === 'terminal' ? terminalLine(read.summary) : MENU_STATUS[read.kind];
  if (main) lines.push(main);
  if (read.kind === 'storage-unavailable') lines.push('Nova tentativa roda como sessão sem salvar: nada fica neste dispositivo e ela não entra nos recordes.');
  if (read.profileDamaged) lines.push('O histórico local foi danificado e recomeçou do zero.');
  return lines;
}

export function recordLine(read: MenuRead): string | null {
  if (!read.best || read.best.bestScore <= 0) return null;
  return `Recorde neste dispositivo: ${formatPoints(read.best.bestScore)} pts · maior andar concluído: ${read.best.highestFloorCompleted}`;
}

// ------------------------------------------------------------------ cabine (§8)

export const SERVICE_ORDER: readonly ServiceKind[] = ['ammo', 'flask', 'bandage', 'refresh'];
export const SERVICE_TX: Record<ServiceKind, 'buy-ammo' | 'buy-flask' | 'bandage' | 'refresh'> = {
  ammo: 'buy-ammo',
  flask: 'buy-flask',
  bandage: 'bandage',
  refresh: 'refresh',
};

export type RowState = 'available' | 'swap' | 'coins' | 'sold-out' | 'used' | 'blocked' | 'hint' | 'pending' | 'wait' | 'preview';

export interface RowView {
  state: RowState;
  /** Coluna de estado (até ~12 caracteres). */
  status: string;
  /** Motivo completo no rodapé ao focar. */
  reason: string;
  enabled: boolean;
}

export function slotKey(slot: number): string {
  return `[${slot + 1}]`;
}

export function offerRow(o: HudCabin['offers'][number], cab: HudCabin, pending: boolean, busy: boolean): RowView {
  if (cab.preview) return { state: 'preview', status: 'PRÉVIA', reason: 'Prévia — compras desativadas nesta versão', enabled: false };
  if (pending) return { state: 'pending', status: '◔ Salvando…', reason: 'Salvando…', enabled: false };
  if (busy) return { state: 'wait', status: 'aguarde', reason: 'Aguarde a operação anterior', enabled: false };
  const r = o.blockedReason;
  if (!cab.hint.shown || r === 'hint-not-shown') return { state: 'hint', status: 'leia a previsão', reason: 'Leia a previsão antes de comprar', enabled: false };
  if (r === 'offer-unavailable') return { state: 'sold-out', status: 'ESGOTADO', reason: 'Esgotado nesta visita', enabled: false };
  if (r === 'insufficient-coins') {
    const missing = Math.max(0, o.price - cab.coins);
    return { state: 'coins', status: `faltam ${missing}`, reason: `Moedas insuficientes: faltam ${missing} ${COIN}`, enabled: false };
  }
  if (r === 'replace-slot-required' || (r === null && cab.freeSlot === null)) return { state: 'swap', status: 'trocar…', reason: 'Inventário cheio: escolha qual arma sai', enabled: true };
  if (r === null) return { state: 'available', status: `→ ${slotKey(cab.freeSlot ?? 0)}`, reason: `Vai para o espaço ${slotKey(cab.freeSlot ?? 0)}`, enabled: true };
  return { state: 'blocked', status: 'indisponível', reason: txRejectText(r), enabled: false };
}

export function serviceRow(kind: ServiceKind, cab: HudCabin, pending: boolean, busy: boolean): RowView {
  const s = cab.services[kind];
  if (cab.preview) return { state: 'preview', status: 'PRÉVIA', reason: 'Prévia — compras desativadas nesta versão', enabled: false };
  if (pending) return { state: 'pending', status: '◔ Salvando…', reason: 'Salvando…', enabled: false };
  if (busy) return { state: 'wait', status: 'aguarde', reason: 'Aguarde a operação anterior', enabled: false };
  if (!cab.hint.shown || s.blockedReason === 'hint-not-shown') return { state: 'hint', status: 'leia a previsão', reason: 'Leia a previsão antes de comprar', enabled: false };
  if (s.remaining <= 0 || s.blockedReason === 'no-uses-left') return { state: 'used', status: kind === 'flask' || kind === 'ammo' ? 'ESGOTADO' : 'USADO', reason: 'Já usado nesta visita', enabled: false };
  const r = s.blockedReason;
  if (r === 'insufficient-coins') {
    const missing = Math.max(0, s.price - cab.coins);
    return { state: 'coins', status: `faltam ${missing}`, reason: `Moedas insuficientes: faltam ${missing} ${COIN}`, enabled: false };
  }
  if (r === null) return { state: 'available', status: '', reason: serviceEffect(kind, cab, null), enabled: true };
  const short: Partial<Record<TransactionRejectReason, string>> = { 'reserve-space': 'sem espaço', 'flasks-full': 'cheios', 'full-health': 'vida cheia', 'no-weapon': 'sem arma' };
  return { state: 'blocked', status: short[r] ?? 'indisponível', reason: serviceBlockedText(kind, r, cab), enabled: false };
}

function serviceBlockedText(kind: ServiceKind, r: TransactionRejectReason, cab: HudCabin): string {
  if (kind === 'ammo' && r === 'reserve-space') {
    const t = cab.services.ammo.target;
    return t ? `sem espaço para 18 na reserva de ${slotKey(t.slot)} (${t.reserve}/${t.reserveCapacity}) — escolha outra arma ativa (1/2/3)` : 'sem espaço na reserva da arma ativa';
  }
  if (r === 'flasks-full') return 'frascos cheios';
  if (r === 'full-health') return 'vida cheia';
  if (r === 'no-weapon') return 'sem arma ativa para receber as cápsulas';
  return txRejectText(r);
}

const SERVICE_NAME: Record<ServiceKind, string> = {
  ammo: 'Pacote 18 cápsulas',
  flask: 'Frasco de cura',
  bandage: 'Curativo (+35 vida)',
  refresh: 'Atualizar armas',
};
const SERVICE_GLYPH: Record<ServiceKind, string> = { ammo: '▤', flask: '⬮', bandage: '✚', refresh: '⟳' };

export function serviceName(kind: ServiceKind, remaining: number): string {
  const uses = kind === 'bandage' || kind === 'refresh' ? `${remaining} uso${remaining === 1 ? '' : 's'}` : `${remaining} restante${remaining === 1 ? '' : 's'}`;
  return `${SERVICE_GLYPH[kind]} ${SERVICE_NAME[kind]} · ${uses}`;
}

/** Efeito em texto para o diálogo de serviço (§8.5). */
export function serviceEffect(kind: ServiceKind, cab: HudCabin, snap: Pick<HudSnapshot, 'player'> | null): string {
  if (kind === 'ammo') {
    const t = cab.services.ammo.target;
    return t ? `+18 cápsulas na reserva de ${slotKey(t.slot)} (${t.reserve} → ${t.reserve + 18})` : '+18 cápsulas na reserva da arma ativa';
  }
  if (kind === 'flask') return snap ? `Frascos ${snap.player.flasks} → ${snap.player.flasks + 1}` : '+1 frasco';
  if (kind === 'bandage') return snap ? `Vida ${Math.ceil(snap.player.health)} → ${Math.min(snap.player.maxHealth, Math.ceil(snap.player.health) + 35)}` : '+35 de vida';
  return 'Novas ofertas de armas; suprimentos não mudam';
}

/** Texto do motivo de recusa (§8.7). */
export function txRejectText(reason: TransactionRejectReason | 'busy' | null, missing?: number): string {
  switch (reason) {
    case 'insufficient-coins':
      return missing !== undefined ? `Moedas insuficientes: faltam ${missing} ${COIN}` : 'Moedas insuficientes';
    case 'offer-unavailable':
      return 'Esgotado nesta visita';
    case 'no-uses-left':
      return 'Já usado nesta visita';
    case 'reserve-space':
      return 'Reserva sem espaço para 18 — escolha outra arma ativa';
    case 'flasks-full':
      return 'Frascos cheios (3/3)';
    case 'full-health':
      return 'Vida cheia — o curativo não foi usado';
    case 'hint-not-shown':
      return 'Leia a previsão antes de comprar';
    case 'stale-revision':
      return 'A loja foi atualizada; confira de novo';
    case 'preview-readonly':
      return 'Prévia — compras desativadas nesta versão';
    case 'busy':
      return 'Aguarde a operação anterior';
    case 'not-found':
    case 'invalid-slot':
      return 'A arma mudou; confira de novo.';
    case 'replace-slot-required':
      return 'Escolha qual arma sai';
    default:
      return 'Não foi possível concluir. Nenhuma moeda foi gasta.';
  }
}

export function sellOriginText(q: HudCabin['sellQuotes'][number]): string {
  if (q.origin === 'purchased') return `comprada por ${q.pricePaid ?? 0}`;
  if (q.origin === 'initial') return 'inicial';
  return 'encontrada';
}

/** Avisos do resumo da porta (§8.9): os do jogo mais os de leitura direta do retrato. */
export function departureWarnings(snap: HudSnapshot, cab: HudCabin): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  const keyR = snap.bindings.reload;
  for (const w of cab.departureWarnings) {
    if (w.kind === 'no-weapon') out.push({ id: w.id, text: 'Sem arma: você vai subir desarmado.' });
    else if (w.kind === 'discarded-weapons') {
      const names = cab.floorWeapons.map((f) => f.weapon.name.toUpperCase()).join(', ');
      out.push({ id: w.id, text: `Fica para trás na cabine: ${names || 'armas descartadas'}.` });
    } else if (w.kind === 'hint-not-shown') out.push({ id: w.id, text: 'A previsão ainda não foi lida.' });
  }
  const active = snap.slots[snap.activeSlot] ?? null;
  if (active) {
    if (active.magazine === 0 && active.reserve === 0) out.push({ id: 'local-no-ammo', text: 'Arma ativa sem munição.' });
    else if (active.magazine < Math.ceil(active.magazineCapacity * LOW_AMMO_RATIO)) out.push({ id: 'local-low-mag', text: `Carregador da arma ativa quase vazio — ${keyR} recarrega.` });
  }
  if (snap.player.health < snap.player.maxHealth * 0.5) out.push({ id: 'local-low-health', text: 'Vida abaixo de 50%.' });
  if (snap.player.flasks === 0) out.push({ id: 'local-no-flasks', text: 'Sem frascos de cura.' });
  return out;
}

export function weaponShort(w: HudWeapon | null): string {
  if (!w) return 'VAZIO';
  return `${w.name.toUpperCase()} ${w.magazine}/${w.magazineCapacity} · ${w.reserve}`;
}

// ------------------------------------------------------------------ gravação (§12) e morte (§9)

export function failureReasonText(code: PersistFailureCode): string {
  switch (code) {
    case 'quota':
      return 'o armazenamento do navegador está cheio.';
    case 'denied':
      return 'o navegador bloqueou o armazenamento (janela privada ou permissão).';
    case 'verify':
      return 'a gravação não passou na verificação.';
    case 'size':
      return 'os dados ficaram grandes demais para salvar.';
    default:
      return 'erro desconhecido do navegador.';
  }
}

export function savedAgoText(age: number | null, failing: boolean): string {
  if (age === null) return failing ? '⚠ ainda não salvo' : 'ainda não salvo';
  const s = Math.floor(age);
  if (failing) return `⚠ última gravação há ${s} s`;
  return s < 1 ? 'salvo agora' : `salvo há ${s} s`;
}

export type TerminalLine = { text: string; ok: boolean; canRetry: boolean };

export function terminalSaveLine(state: 'idle' | 'saving' | 'saved' | 'failed' | 'unsaved', readOnly = false): TerminalLine {
  if (readOnly || state === 'saved') return { text: '✓ Resultado salvo neste dispositivo.', ok: true, canRetry: false };
  if (state === 'unsaved') return { text: 'Sessão sem salvar: o resultado vale só até fechar a página e não entra nos recordes.', ok: false, canRetry: false };
  if (state === 'failed') return { text: '⚠ Não foi possível salvar o resultado neste dispositivo. Ele vale só até fechar a página.', ok: false, canRetry: true };
  return { text: '◔ Salvando resultado…', ok: false, canRetry: false };
}

const WEAPON_NAMES: Record<string, string> = { W001: 'PISTOLA', W002: 'REVÓLVER', W003: 'ESCOPETA' };

export function buildLine(s: RunSummary): string {
  const slots = [0, 1, 2].map((i) => {
    const b = s.build[i] ?? null;
    return b ? `[${i + 1}] ${WEAPON_NAMES[b.definitionId] ?? b.definitionId} comum ${b.magazine} · ${b.reserve}` : `[${i + 1}] VAZIO`;
  });
  return slots.join('   ');
}

/** Campos do painel de morte/fim (§9, §10) a partir do resumo salvo ou recém-fixado. */
export function endScreenFields(s: RunSummary, best: number | null, scoreVersion: string): Record<string, string> {
  const where = [`Andar ${s.floor}`, s.environmentName, s.bossName ? `Boss: ${s.bossName}` : null].filter(Boolean).join(' · ');
  const cause = s.causeLabel ? `${s.causeLabel}${s.causeSource && s.causeSource !== s.causeLabel ? ` — ${s.causeSource}` : ''}${s.causeAmount !== null ? ` (${decimal(s.causeAmount)})` : ''}` : '—';
  const top = s.topSource ? `${s.topSource} — ${decimal(s.topTotal ?? 0)} (${s.topHits ?? 0} golpe${s.topHits === 1 ? '' : 's'})` : '—';
  return {
    where,
    cause,
    last5s: top,
    sameStep: s.bossDefeatedSameStep ? `${s.bossName ?? 'Boss'} derrotado no mesmo instante — sem recompensa` : '',
    score: `${formatPoints(s.score)} pts · neste dispositivo`,
    best: `${best !== null ? `melhor aqui: ${formatPoints(best)} · ` : ''}regra ${scoreVersion}`,
    time: formatClock(s.activeSeconds),
    seed: String(s.rootSeed),
    build: buildLine(s),
    extras: `Frascos ${s.flasks ?? '—'} · Moedas ${s.coins} ${COIN}`,
    collect: `cápsulas ${s.capsulesCollected} recolhidas · ${s.capsulesLost} perdidas — moedas ${s.coinsCollected} recolhidas · ${s.coinsLost} perdidas`,
    breakdown: s.breakdown.map((b) => `${b.label} ${b.label === 'Sem dano' || b.label === 'Opcional' ? '+' : ''}${formatPoints(b.points)}`).join(' · '),
    victory: `${s.bossName ?? 'Zelador das Chaves'} vencido${s.noDamage ? ' · sem dano no andar ✓' : ''}`,
  };
}

function decimal(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}
