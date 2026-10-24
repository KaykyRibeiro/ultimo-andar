// Liga o HUD e os menus ao GameHandle.
// - Etapas 1–2 (sem HudSnapshot.run): pausa, morte e HUD de combate como antes (comandos §9.3).
// - Etapa 3 (ciclo): menu inicial, balcão da cabine, HUD do andar/boss, SAQUE/RETORNO, morte completa, pausa por
//   aba com contagem e avisos de gravação (design/ui/etapa3-ciclo.md). A gravação é de src/persist (RunSession);
//   a UI só mostra o que o jogo e a persistência informam e envia comandos.
import type { RunStore, MenuRead } from '../persist/runStore';
import type { RunSession, PersistFailure } from '../persist/session';
import { summaryFromDeath, summaryFromSlice } from '../persist/session';
import type { RunSummary } from '../persist/profile';
import type { FlowState, GameEvent, GameHandle, HudSettings, HudSnapshot, ServiceKind, TransactionRequest } from '../shared/contract';
import { CabinView } from './cabin';
import { CycleHud } from './cycleHud';
import {
  COIN,
  FLOW_LABEL,
  LOCK_MS,
  PRESSURE_STATES,
  SERVICE_TX,
  WORLD_STATES,
  failureReasonText,
  savedAgoText,
  slotKey,
  terminalSaveLine,
  txRejectText,
  weaponShort,
} from './cycleModel';
import { Countdown, Dialog, Toast, Veil, type DialogSpec } from './dialogs';
import { el } from './dom';
import { HudView } from './hud';
import { slotWeapon } from './inventory';
import type { Stage } from './layout';
import { DeathScreen, PauseMenu } from './menus';
import { DEATH_INPUT_LOCK_MS, DEATH_PANEL_DELAY_MS, formatClock, type PlayerDiedEvent } from './model';
import { MainMenu, RunEndScreen } from './screens';
import { browserStorage, loadSettings, saveSettings } from './settings';

export interface CycleOptions {
  store: RunStore;
  session: RunSession;
  /** Comandos de ação do jogo (R/Q/1/2/3 no balcão). O GameHandle não tem action(); ver pendências da T20. */
  action(name: 'reload' | 'heal' | 'weapon-1' | 'weapon-2' | 'weapon-3'): void;
}

export interface UiOptions {
  healthPerFlask: number;
  /** Cápsulas por caixa (etapa2.json/supplies), para o rótulo da caixa. */
  capsulesPerCrate: number;
  /** Segundos de E segurado para confirmar a troca (etapa2.json/interaction). */
  holdSeconds: number;
  /** Onde guardar as configurações. Padrão: localStorage, se o navegador permitir; null = não persistir. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Pausa ao perder o foco da janela/aba (§6, proposta). Padrão: true. */
  autoPauseOnBlur?: boolean;
  /** Etapa 3: persistência e ações do ciclo. Sem isto, a página fica só no modo das Etapas 1–2. */
  cycle?: CycleOptions | null;
}

const MENU_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ']);
type Screen = 'legacy' | 'loading' | 'menu' | 'run' | 'end';
type PauseReason = null | 'menu' | 'confirm' | 'tab-hidden' | 'save-failure' | 'restore' | 'countdown';

export function mountUi(game: GameHandle, stage: Stage, opts: UiOptions): () => void {
  const hud = new HudView({ healthPerFlask: opts.healthPerFlask, capsulesPerCrate: opts.capsulesPerCrate, holdSeconds: opts.holdSeconds });

  // Configurações persistidas: lidas uma vez (com padrão em qualquer falha) e aplicadas antes do primeiro quadro.
  const storage = opts.storage === undefined ? browserStorage() : opts.storage;
  let settings: HudSettings = loadSettings(storage, game.getHudSnapshot().settings);
  for (const key of Object.keys(settings) as Array<keyof HudSettings>) game.setSetting(key, settings[key] as never);
  const setSetting = <K extends keyof HudSettings>(key: K, value: HudSettings[K]): void => {
    game.setSetting(key, value);
    settings = { ...settings, [key]: value };
    saveSettings(storage, settings);
  };

  const cyc = opts.cycle ?? null;
  const session = cyc?.session ?? null;
  const store = cyc?.store ?? null;

  const pause = new PauseMenu({
    resume: () => resumeFromPauseMenu(),
    restart: () => game.restart(),
    setSetting,
    exitToMenu: () => exitToMenu(),
  });
  const death = new DeathScreen(() => game.restart());
  // Anúncios da comparação para leitor de tela (§6.5); o resto do HUD é aria-hidden.
  const live = el('div', { class: 'sr-only', 'aria-live': 'polite', 'data-hud': 'live-region' });

  // --- ciclo
  const cycleHud = new CycleHud(() => game.getSnapshot());
  const dialog = new Dialog('confirm-dialog', 'confirm-dialog');
  const failDialog = new Dialog('save-failure', 'save-failure');
  const toast = new Toast();
  const veil = new Veil();
  const countdown = new Countdown(
    () => resumeGame(),
    () => openPause(),
  );
  const menu = new MainMenu({
    continueRun: () => continueRun(),
    viewLast: () => viewLast(),
    newRun: () => askNewRun(),
    controls: () => openStandalone('controls'),
    settings: () => openStandalone('settings'),
  });
  const runEnd = new RunEndScreen({
    newRun: () => startNewRun(),
    menu: () => goToMenu(),
    retrySave: () => session?.retry(),
  });
  const cabin = new CabinView(
    {
      markHintShown: (visitId, hintId) => game.markHintShown(visitId, hintId),
      buyOffer: (offerId, replaceSlot, name) => transact({ kind: 'buy-weapon', offerId, ...(replaceSlot !== null ? { replaceSlot } : {}) }, `✓ Comprado: ${name}`),
      buyService: (kind) => transact({ kind: SERVICE_TX[kind] }, serviceToast(kind)),
      sell: (slot, instanceId, name, value) => transact({ kind: 'sell-weapon', slot, instanceId }, `✓ Vendido: ${name} por ${value} ${COIN}`),
      pickupDiscard: (pickupId, replaceSlot, name) => transact({ kind: 'pickup-discard', pickupId, ...(replaceSlot !== null ? { replaceSlot } : {}) }, `✓ Recolhida: ${name}`),
      action: (name) => cyc?.action(name),
      depart: (visitId) => depart(visitId),
      pause: () => openPause(),
      covered: () => pause.isOpen || failDialog.isOpen || countdown.isOpen || veil.isOpen || menu.isOpen || runEnd.isOpen,
      markLeaving: (slot) => {
        for (let i = 0; i < 3; i++) hud.root.querySelector(`[data-hud="weapon-${i + 1}"]`)?.classList.toggle('leaving', i === slot);
      },
    },
    dialog,
  );

  stage.uiLayer.append(
    hud.root,
    cycleHud.root,
    cabin.overlay.root,
    pause.overlay.root,
    death.overlay.root,
    runEnd.overlay.root,
    menu.overlay.root,
    countdown.overlay.root,
    dialog.overlay.root,
    veil.overlay.root,
    failDialog.overlay.root,
    toast.root,
    live,
  );
  const announce = (text: string): void => {
    live.textContent = text;
  };

  let last: HudSnapshot = game.getHudSnapshot();
  let deathTimers: number[] = [];
  let screen: Screen = cyc && last.run ? 'loading' : 'legacy';
  let pauseReason: PauseReason = null;
  let menuRead: MenuRead | null = null;
  let frozen: HudSnapshot | null = null;
  let ownChange = false;
  let veilUntil = 0;
  let lastFlow: FlowState | null = null;
  let endSummary: { kind: 'death' | 'slice'; summary: RunSummary; readOnly: boolean } | null = null;
  let txSeq = 0;
  let pauseInfoTimer = 0;

  const clearDeathTimers = (): void => {
    for (const t of deathTimers) window.clearTimeout(t);
    deathTimers = [];
  };

  const cycleMode = (): boolean => screen !== 'legacy';
  const flow = (): FlowState | null => last.run?.flowState ?? null;
  const expected = store?.opts.expected;

  // ================================================================= pausa (ambos os modos)

  const pauseInfo = (): string => {
    const run = last.run;
    const snap = game.getSnapshot();
    const age = session?.lastCommitAge() ?? null;
    const saved = session?.state.unsaved ? 'sessão sem salvar' : savedAgoText(age, !!session?.state.failure);
    return run ? `Andar ${run.floor} · ${FLOW_LABEL[run.flowState]} · seed ${snap.run?.rootSeed ?? snap.seed} · ${saved}` : `seed ${snap.seed}`;
  };

  const openPauseMenu = (): void => {
    if (pause.isOpen || death.isOpen || last.mode === 'DEAD') return;
    game.setInputEnabled(false);
    const snap = game.getSnapshot();
    if (cycleMode()) {
      pause.show(game.getHudSnapshot(), snap.seed, stage.scale(), false, pauseInfo());
      window.clearInterval(pauseInfoTimer);
      pauseInfoTimer = window.setInterval(() => pause.setInfo(pauseInfo()), 1000);
    } else {
      pause.show(game.getHudSnapshot(), snap.seed, stage.scale(), snap.loadout === 'lab');
    }
  };

  const closePauseMenu = (): void => {
    window.clearInterval(pauseInfoTimer);
    if (!pause.isOpen) return;
    pause.hide();
    if (!cycleMode()) game.setInputEnabled(true);
  };

  /** Ciclo: pausa a simulação por um motivo da UI (§15.1 pausedReason). */
  const pauseFor = (reason: Exclude<PauseReason, null>): void => {
    pauseReason = reason;
    if (!game.isPaused()) game.pause();
  };

  const resumeGame = (): void => {
    pauseReason = null;
    closePauseMenu();
    if (game.isPaused()) game.resume();
  };

  const openPause = (): void => {
    pauseFor('menu');
    openPauseMenu();
  };

  const resumeFromPauseMenu = (): void => {
    if (!cycleMode()) {
      game.resume();
      return;
    }
    closePauseMenu();
    resumeGame();
  };

  // ================================================================= ciclo: menu e tentativa

  const readStore = (): MenuRead | null => (store ? store.read((env) => game.validateRun(env)) : null);

  const hideRunScreens = (): void => {
    cabin.close();
    dialog.close(false);
    countdown.stop();
    veil.hide();
    runEnd.hide();
    closePauseMenu();
    clearDeathTimers();
  };

  const showMenu = (focusAction?: string): void => {
    menuRead = readStore();
    if (!menuRead) return;
    screen = 'menu';
    menu.show(menuRead, focusAction);
  };

  const bootCycle = (): void => {
    veil.show('Lendo dados salvos…');
    window.setTimeout(() => {
      veil.hide();
      if (screen === 'loading') showMenu();
    }, 0);
  };

  const goToMenu = (): void => {
    pauseFor('menu');
    hideRunScreens();
    session?.disarm();
    endSummary = null;
    showMenu();
  };

  const exitToMenu = (): void => {
    if (!session) return;
    // "Sair para o menu" pede uma gravação imediata (suspend); falha mostra o aviso (§11.1).
    if (session.state.armed && !session.state.failure && session.state.terminal === 'idle' && !session.save('suspend') && session.state.failure) return;
    closePauseMenu();
    goToMenu();
  };

  const enterRun = (): void => {
    screen = 'run';
    menu.hide();
    runEnd.hide();
    endSummary = null;
    lastFlow = null;
    hud.reset();
    cycleHud.reset();
  };

  const askNewRun = (): void => {
    const r = menuRead;
    if (r && (r.kind === 'live' || r.kind === 'live-from-backup') && r.envelope) {
      const p = r.envelope.payload as Record<string, unknown>;
      const where = `andar ${typeof p.floor === 'number' ? p.floor : 1}, ${FLOW_LABEL[(p.flowState as FlowState) ?? 'CABINE']?.toLowerCase() ?? 'cabine'}`;
      dialog.open({
        kind: 'new-run',
        title: 'NOVA TENTATIVA',
        lines: [`Começar uma nova tentativa? A tentativa em andamento (${where}) será encerrada e não poderá ser continuada.`],
        buttons: [
          { label: 'Cancelar', action: () => dialog.close(), hud: 'new-run-cancel' },
          { label: 'Encerrar e começar', action: () => (dialog.close(false), startNewRun()), lockMs: LOCK_MS.door, hud: 'new-run-confirm' },
        ],
        focus: 0,
        width: 280,
      });
      return;
    }
    startNewRun();
  };

  const startNewRun = (): void => {
    if (!session) return;
    const unsaved = menuRead?.kind === 'storage-unavailable' || (screen === 'end' && session.state.unsaved);
    menu.setBusy('Começando…');
    hideRunScreens();
    ownChange = true;
    const live = screen === 'menu' && (menuRead?.kind === 'live' || menuRead?.kind === 'live-from-backup') ? menuRead.envelope : null;
    const ok = session.startNewRun(undefined, unsaved, live);
    ownChange = false;
    menu.setBusy(null);
    enterRun();
    if (!ok) return; // aviso de falha já aberto (onBlockingFailure), com Tentar de novo / Sair para o menu
    resumeGame();
  };

  const continueRun = (): void => {
    const r = menuRead;
    if (!session || !r?.envelope) return;
    ownChange = true;
    const res = session.restore(r.envelope);
    ownChange = false;
    if (!res.ok) {
      toast.show('Não foi possível restaurar a tentativa: os dados não passaram na verificação.', 3000, 'warn');
      return;
    }
    enterRun();
    openRestored(r.kind === 'live-from-backup');
  };

  /** Painel "Tentativa restaurada" (§11.3); a restauração começa pausada. */
  const openRestored = (fromBackup: boolean): void => {
    pauseFor('restore');
    const run = game.getHudSnapshot().run;
    const snap = game.getSnapshot();
    const lines: DialogSpec['lines'] = [
      `Andar ${run?.floor ?? 1} · ${FLOW_LABEL[run?.flowState ?? 'CABINE']} · tempo ativo ${formatClock(snap.run?.activeCombatSeconds ?? 0)}`,
      'Restaurada da última gravação neste dispositivo.',
    ];
    if (fromBackup) lines.push({ text: '⚠ Recuperada da cópia de segurança: o progresso pode ter voltado alguns segundos.', tone: 'warn' });
    dialog.open({
      kind: 'restored',
      title: 'TENTATIVA RESTAURADA',
      lines,
      buttons: [{ label: 'Continuar', action: () => (dialog.close(false), resumeAfterHold('Prepare-se.')), hud: 'restored-continue' }],
      onEscape: () => undefined,
      width: 280,
    });
  };

  /** Volta ao jogo: em EXPLORACAO/BOSS passa pela contagem de 3 s; nos outros estados, direto. */
  const resumeAfterHold = (reason: string): void => {
    const f = game.getHudSnapshot().run?.flowState ?? null;
    if (f && PRESSURE_STATES.has(f)) {
      pauseReason = 'countdown';
      countdown.start(reason);
    } else {
      resumeGame();
    }
  };

  const viewLast = (): void => {
    const s = menuRead?.summary;
    if (!s) return;
    screen = 'end';
    endSummary = { kind: s.status === 'completed-slice' ? 'slice' : 'death', summary: s, readOnly: true };
    menu.hide();
    runEnd.show(endSummary.kind, s, menuRead?.best?.bestScore ?? null, expected?.scoreVersion ?? '', terminalSaveLine('saved', true), true);
  };

  const openStandalone = (view: 'controls' | 'settings'): void => {
    menu.hide();
    pause.openStandalone(view, game.getHudSnapshot(), stage.scale(), () => {
      if (screen === 'menu') showMenu(view);
    });
  };

  // ================================================================= cabine: transações e saída

  const serviceToast = (kind: ServiceKind): string => {
    const t = last.run?.cabin?.services.ammo.target;
    if (kind === 'ammo') return `✓ +18 cápsulas em ${t ? slotKey(t.slot) : 'arma ativa'}`;
    if (kind === 'flask') return '✓ +1 frasco';
    if (kind === 'bandage') return '✓ Curativo aplicado';
    return '✓ Ofertas de armas atualizadas';
  };

  const pendingToasts = new Map<string, string>();

  const transact = (body: Omit<TransactionRequest, 'id' | 'expectedRevision' | 'visitId'>, okText: string): void => {
    if (!session) return;
    const cab = game.getHudSnapshot().run?.cabin;
    if (!cab) return;
    txSeq++;
    const id = `tx-${Date.now().toString(36)}-${txSeq}-${Math.floor(Math.random() * 0x100000).toString(36)}`;
    const req: TransactionRequest = { id, expectedRevision: cab.revision, visitId: cab.visitId, ...body } as TransactionRequest;
    frozen = last;
    pendingToasts.set(id, okText);
    const out = session.transact(req);
    if (out.phase === 'busy') toast.show(txRejectText('busy'), 3000, 'warn');
    else if (out.phase === 'rejected') {
      const r = out.result.reason;
      const offer = req.offerId ? cab.offers.find((o) => o.offerId === req.offerId) : null;
      toast.show(txRejectText(r, r === 'insufficient-coins' && offer ? offer.price - cab.coins : undefined), 3000, 'warn');
    }
    if (out.phase !== 'pending') {
      frozen = null;
      if (out.phase !== 'committed') pendingToasts.delete(id);
    }
  };

  session?.onTransaction(({ txId, ok }) => {
    const text = pendingToasts.get(txId);
    pendingToasts.delete(txId);
    frozen = null;
    if (ok && text) toast.show(text, 2000, 'ok');
  });

  const depart = (visitId: string): void => {
    if (!game.confirmDeparture(visitId)) toast.show('A porta não abriu agora. Tente de novo.', 3000, 'warn');
  };

  // ================================================================= confirmações do mundo (§5.5, §7.2)

  const openWorldConfirmation = (kind: 'enter-arena' | 'return'): void => {
    pauseFor('confirm');
    const snap = game.getHudSnapshot();
    const close = (): void => {
      dialog.close(false);
      resumeGame();
    };
    if (kind === 'enter-arena') {
      const p = snap.player;
      const active = snap.slots[snap.activeSlot] ?? null;
      dialog.open({
        kind: 'enter-arena',
        title: 'ENTRAR NA ARENA?',
        lines: [
          'A porta se fecha atrás de você. Não dá para voltar à cabine até vencer o boss.',
          { text: `Vida ${Math.ceil(p.health)}/${p.maxHealth} · Frascos ${p.flasks}/${p.maxFlasks} · Ativa ${active ? `${slotKey(snap.activeSlot)} ${weaponShort(active)}` : 'nenhuma'}`, tone: 'muted' },
        ],
        buttons: [
          { label: 'Ainda não  Esc', action: () => (game.cancelConfirmation(), close()), hud: 'arena-cancel' },
          { label: `Entrar  ${snap.bindings.interact ?? 'E'}`, action: () => (game.confirmArenaEntry(), close()), lockMs: LOCK_MS.arena, hotkeyE: true, hud: 'arena-confirm' },
        ],
        focus: 0,
        width: 280,
      });
    } else {
      const left = snap.run?.leftBehind;
      const items: string[] = [];
      if (left && left.capsules > 0) items.push(`${left.capsules} cápsula${left.capsules === 1 ? '' : 's'}`);
      if (left && left.coins > 0) items.push(`${left.coins} moeda${left.coins === 1 ? '' : 's'}`);
      for (const w of left?.weapons ?? []) items.push(`${w.name.toUpperCase()} (${w.rarity === 'common' ? 'comum' : w.rarity})`);
      dialog.open({
        kind: 'return',
        title: 'VOLTAR À CABINE?',
        lines: [
          `O andar ${snap.run?.floor ?? 1} será concluído.`,
          items.length ? { text: `⚠ Ficarão no chão e serão descartados: ${items.join(' · ')}`, tone: 'warn', field: 'left-behind' } : { text: 'Nada ficou no chão.', field: 'left-behind' },
          'Nada vai para a cabine sozinho.',
        ],
        buttons: [
          { label: 'Ficar  Esc', action: () => (game.cancelConfirmation(), close()), hud: 'return-cancel' },
          { label: `Voltar à cabine  ${snap.bindings.interact ?? 'E'}`, action: () => (game.confirmReturn(), close()), lockMs: LOCK_MS.door, hotkeyE: true, hud: 'return-confirm' },
        ],
        focus: 0,
        width: 300,
      });
    }
  };

  // ================================================================= falha de gravação (§12)

  const openFailure = (f: PersistFailure): void => {
    if (f.context === 'terminal') return;
    pauseFor('save-failure');
    const age = session?.lastCommitAge() ?? null;
    const lines: DialogSpec['lines'] = [
      'O jogo foi pausado para você não perder nada.',
      age === null ? 'Ainda não há salvamento válido desta tentativa.' : `O último salvamento válido continua guardado neste dispositivo (há ${Math.floor(age)} s).`,
      { text: `Motivo: ${failureReasonText(f.code)}`, field: 'reason' },
      { text: `Tentativas: ${f.attempts}`, tone: 'muted', field: 'attempts' },
    ];
    if (f.context === 'transaction') {
      lines.push({ text: f.txKind === 'sell-weapon' ? 'A venda não foi concluída. A arma continua com você.' : 'A compra não foi concluída. Nenhuma moeda foi gasta.', tone: 'warn' });
    }
    failDialog.open(
      {
        kind: f.context,
        title: '⚠ NÃO FOI POSSÍVEL SALVAR',
        role: 'alertdialog',
        lines,
        buttons: [
          { label: 'Tentar de novo  Enter', action: () => retrySave(), hud: 'save-retry' },
          { label: 'Sair para o menu', action: () => confirmLeaveAfterFailure(), hud: 'save-exit' },
        ],
        focus: 0,
        onEscape: () => undefined,
        attrs: { 'data-code': f.code, 'data-attempts': String(f.attempts), 'data-context': f.context },
        width: 320,
      },
      null,
    );
  };

  const retrySave = (): void => {
    if (!session) return;
    failDialog.setButtonLabel(0, '◔ Salvando…');
    const ctx = session.state.failure?.context;
    const ok = session.retry();
    if (!ok) return; // fail() reabre o aviso com a contagem de tentativas atualizada
    failDialog.close(false);
    toast.show('✓ Salvo', 2000, 'ok');
    if (ctx === 'suspend') {
      goToMenu();
      return;
    }
    resumeAfterHold('Prepare-se.');
  };

  const confirmLeaveAfterFailure = (): void => {
    const age = session?.lastCommitAge() ?? null;
    failDialog.open(
      {
        kind: 'leave',
        title: 'SAIR PARA O MENU?',
        lines: [age === null ? 'Esta tentativa ainda não foi salva e será perdida.' : `O que aconteceu desde o último salvamento (há ${Math.floor(age)} s) será perdido.`],
        buttons: [
          { label: 'Cancelar', action: () => session?.state.failure && openFailure(session.state.failure), hud: 'leave-cancel' },
          {
            label: 'Sair para o menu',
            action: () => {
              failDialog.close(false);
              session?.dismissFailure();
              goToMenu();
            },
            hud: 'leave-confirm',
          },
        ],
        focus: 0,
        onEscape: () => session?.state.failure && openFailure(session.state.failure),
      },
      null,
    );
  };

  if (session) session.onBlockingFailure = (f) => openFailure(f);

  // ================================================================= morte e fim da fatia (§9, §10)

  const terminalLine = () => terminalSaveLine(session?.state.terminal ?? 'saving');

  const showEnd = (kind: 'death' | 'slice', summary: RunSummary): void => {
    screen = 'end';
    endSummary = { kind, summary, readOnly: false };
    cabin.close();
    dialog.close(false);
    countdown.stop();
    veil.hide();
    closePauseMenu();
    const best = store?.loadProfile().profile;
    const key = expected ? `${summary.mode}/${expected.scoreVersion}/${expected.contentVersion}` : '';
    runEnd.show(kind, summary, best?.recordsByModeAndVersion[key]?.bestScore ?? null, expected?.scoreVersion ?? '', terminalLine());
  };

  session?.subscribe((s) => {
    if (screen === 'end' && endSummary && !endSummary.readOnly) runEnd.setSave(terminalSaveLine(s.terminal));
    if (cycleMode()) cycleHud.setBadge(s.unsaved ? 'sessão sem salvar' : s.terminal === 'failed' && !runEnd.isOpen ? '⚠ não salvo' : null);
  });

  const onRunDied = (e: Extract<GameEvent, { type: 'runDied' }>): void => {
    if (!expected) return;
    clearDeathTimers();
    cabin.close();
    dialog.close(false);
    countdown.stop();
    closePauseMenu();
    game.setInputEnabled(false);
    const summary = summaryFromDeath(e.summary, expected, 'normal', game.getSnapshot().player.flasks);
    // t = 0 trava; 0,8 s de animação; painel com botões travados por 0,6 s (§9).
    deathTimers.push(window.setTimeout(() => showEnd('death', summary), DEATH_PANEL_DELAY_MS));
    void DEATH_INPUT_LOCK_MS;
  };

  const onSliceCompleted = (): void => {
    const env = game.serializeRun();
    if (!env || !expected) return;
    const summary = summaryFromSlice(env, game.getSnapshot(), expected, 'normal');
    deathTimers.push(window.setTimeout(() => showEnd('slice', summary), 250));
  };

  /** Mudança de tentativa feita por fora da UI (gancho de QA newRun/restoreRun): a UI acompanha. */
  const externalRun = (restored: boolean): void => {
    if (!session) return;
    const env = game.serializeRun();
    if (!env) return;
    hideRunScreens();
    menu.hide();
    session.arm(env.runId, restored ? env : null, menuRead?.kind === 'storage-unavailable');
    enterRun();
    if (!restored) session.save('new-run');
  };

  // ================================================================= Etapas 1–2

  const onPlayerDied = (e: PlayerDiedEvent): void => {
    closePauseMenu();
    clearDeathTimers();
    game.setInputEnabled(false);
    // 0,8 s de animação sem sobreposição; depois painel travado por 0,6 s (§7).
    deathTimers.push(
      window.setTimeout(() => death.show(e, game.getHudSnapshot()), DEATH_PANEL_DELAY_MS),
      window.setTimeout(() => death.setLocked(false), DEATH_PANEL_DELAY_MS + DEATH_INPUT_LOCK_MS),
    );
  };

  const leaveCycle = (): void => {
    hideRunScreens();
    menu.hide();
    failDialog.close(false);
    session?.disarm();
    pauseReason = null;
    screen = 'legacy';
    game.setInputEnabled(true);
  };

  const announceEvent = (e: GameEvent): void => {
    const key = last.bindings.interact ?? 'E';
    if (e.type === 'comparisonOpened') {
      const current = slotWeapon(last, e.slot);
      const incoming = last.groundWeapons?.find((g) => g.pickupId === e.pickupId)?.weapon;
      if (current && incoming) {
        announce(`Comparar ${incoming.name} com ${current.name}, espaço ${e.slot + 1}. Segure ${key} meio segundo para trocar.`);
      }
    } else if (e.type === 'weaponReplaced') {
      const dropped = slotWeapon(last, e.slot);
      const picked = last.interaction?.comparison?.incoming ?? last.groundWeapons?.find((g) => g.instanceId === e.pickedInstanceId)?.weapon;
      if (dropped && picked) announce(`${picked.name} equipada; ${dropped.name} largada no chão`);
    } else if (e.type === 'weaponPickedUp') {
      const picked = last.groundWeapons?.find((g) => g.instanceId === e.instanceId)?.weapon;
      if (picked) announce(`${picked.name} recolhida no espaço ${e.slot + 1}`);
    }
  };

  const onEvent = (e: GameEvent): void => {
    const now = performance.now();
    hud.handleEvent(e, now);
    announceEvent(e);
    session?.handleEvent(e);
    if (cycleMode()) {
      cycleHud.handleEvent(e, now, settings.reduceFlashes);
      switch (e.type) {
        case 'restarted':
          clearDeathTimers();
          death.hide();
          hud.reset();
          // QA reiniciou numa fixture das Etapas 1–2: a página volta ao modo antigo já neste evento.
          if (!game.getHudSnapshot().run) {
            leaveCycle();
            break;
          }
          if (!ownChange && !session?.reverting && (screen === 'menu' || screen === 'end' || screen === 'run') && game.getHudSnapshot().run) externalRun(false);
          break;
        case 'runRestored':
          if (!ownChange && !session?.reverting) {
            externalRun(true);
            openRestored(false);
          }
          break;
        case 'confirmationOpened':
          if (screen === 'run' && (e.kind === 'enter-arena' || e.kind === 'return')) openWorldConfirmation(e.kind);
          break;
        case 'confirmationAccepted':
          // Aceita por fora do diálogo (E no jogo, gancho de QA): fecha e devolve o mundo.
          if (dialog.kind === e.kind) {
            dialog.close(false);
            if (pauseReason === 'confirm') resumeGame();
          }
          break;
        case 'confirmationCancelled':
          if ((dialog.kind === 'enter-arena' || dialog.kind === 'return') && e.reason !== 'cancel') {
            dialog.close(false);
            if (pauseReason === 'confirm') resumeGame();
          }
          break;
        case 'runDied':
          if (screen === 'run') onRunDied(e);
          break;
        case 'sliceCompleted':
          if (screen === 'run') onSliceCompleted();
          break;
        case 'mapGenerationFailed':
          dialog.open({
            kind: 'map-failed',
            title: 'NÃO FOI POSSÍVEL PREPARAR O ANDAR',
            lines: ['Os dados do jogo podem estar danificados.'],
            buttons: [{ label: 'Voltar à cabine', action: () => dialog.close() }],
          });
          break;
        case 'transactionRejected':
          break;
        default:
          break;
      }
      return;
    }
    switch (e.type) {
      case 'paused':
        openPauseMenu();
        break;
      case 'resumed':
        closePauseMenu();
        break;
      case 'playerDied':
        onPlayerDied(e);
        break;
      case 'restarted':
        clearDeathTimers();
        death.hide();
        pause.hide();
        game.setInputEnabled(true);
        hud.reset();
        break;
      default:
        break;
    }
  };

  // ================================================================= quadro

  const anyModal = (): boolean =>
    menu.isOpen || pause.isOpen || dialog.isOpen || failDialog.isOpen || countdown.isOpen || veil.isOpen || runEnd.isOpen || cabin.isOpen;

  const syncCycleFrame = (snap: HudSnapshot, now: number): void => {
    const f = snap.run?.flowState ?? null;
    if (screen === 'run' && f) {
      if (f !== lastFlow) {
        if (f === 'ENTRADA') {
          veil.show(`▲ ${snap.run?.floor ?? 1}`, 'Preparando o andar…', 'Isto pode levar alguns segundos.');
          veilUntil = now + 400;
        } else if (f === 'RETORNO') {
          veil.show('▲ Voltando à cabine…', '◔ Salvando');
          veilUntil = now + 400;
        }
        lastFlow = f;
      }
      if (veil.isOpen && f !== 'ENTRADA' && f !== 'RETORNO' && now >= veilUntil && !session?.state.pendingTx) veil.hide();
      const view = session?.state.pendingTx && frozen ? frozen : snap;
      if (f === 'CABINE' && snap.run?.cabin) {
        if (!cabin.isOpen && !veil.isOpen && pauseReason !== 'restore' && !countdown.isOpen) cabin.open(view);
        if (cabin.isOpen) cabin.update(view, !!session?.state.pendingTx, !!session?.state.failure);
      } else if (cabin.isOpen) {
        cabin.close();
      }
    }
    const inWorld = screen === 'run' && f !== null && WORLD_STATES.has(f);
    const input = inWorld && !anyModal() && !game.isPaused();
    game.setInputEnabled(input);
    hud.root.classList.toggle('cycle', true);
    hud.root.classList.toggle('no-aim', !(f === 'EXPLORACAO' || f === 'BOSS'));
    hud.root.classList.toggle('hidden', screen !== 'run' && screen !== 'end');
    stage.root.classList.toggle('in-combat', input && (f === 'EXPLORACAO' || f === 'BOSS' || f === 'SAQUE'));
  };

  const onHud = (snap: HudSnapshot): void => {
    last = snap;
    const now = performance.now();
    if (cyc && !snap.run && cycleMode()) leaveCycle();
    if (!cycleMode()) {
      hud.root.classList.remove('cycle', 'no-aim', 'hidden');
      cycleHud.update(snap, now, false);
      hud.update(snap, now);
      // Cursor do sistema só some sobre o jogo em combate (§4.4).
      stage.root.classList.toggle('in-combat', snap.mode === 'COMBAT' && !pause.isOpen && !death.isOpen);
      return;
    }
    const view = session?.state.pendingTx && frozen ? frozen : snap;
    hud.update(view, now);
    session?.frame(snap);
    cycleHud.update(view, now, screen === 'run');
    syncCycleFrame(snap, now);
  };

  // ================================================================= teclado e foco

  const onKeyDown = (e: KeyboardEvent): void => {
    if (cycleMode()) {
      onCycleKey(e);
      return;
    }
    const menuOverlay = death.isOpen ? death.overlay : pause.isOpen ? pause.overlay : null;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat || death.isOpen || last.mode === 'DEAD') return; // Esc na morte não faz nada
      hud.hideEscHint();
      if (pause.isOpen) pause.back();
      else game.pause();
      return;
    }
    // Foco escapou do painel (clique fora da janela, etc.): recupera antes de navegar.
    if (menuOverlay && MENU_KEYS.has(e.key) && !menuOverlay.root.contains(e.target as Node)) {
      e.preventDefault();
      menuOverlay.ensureFocus();
    }
  };

  const topOverlay = () =>
    failDialog.isOpen ? failDialog.overlay : veil.isOpen ? veil.overlay : dialog.isOpen ? dialog.overlay : countdown.isOpen ? countdown.overlay : menu.isOpen ? menu.overlay : runEnd.isOpen ? runEnd.overlay : pause.isOpen ? pause.overlay : cabin.isOpen ? cabin.overlay : null;

  const onCycleKey = (e: KeyboardEvent): void => {
    const top = topOverlay();
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      hud.hideEscHint();
      const f = flow();
      if (failDialog.isOpen) failDialog.escape();
      else if (veil.isOpen) return;
      else if (dialog.isOpen) dialog.escape();
      else if (countdown.isOpen) countdown.cancelToMenu();
      else if (pause.isOpen) pause.back();
      else if (menu.isOpen || runEnd.isOpen) return;
      else if (screen === 'run' && f && f !== 'ENTRADA' && f !== 'RETORNO' && f !== 'MORTE' && f !== 'FIM_FATIA') openPause();
      return;
    }
    if (veil.isOpen) {
      // Transição em curso: nada responde (§13).
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (top && MENU_KEYS.has(e.key) && !top.root.contains(e.target as Node)) {
      e.preventDefault();
      top.ensureFocus();
    }
  };

  const autoPause = opts.autoPauseOnBlur ?? true;
  let hiddenAt = false;

  const onHidden = (): void => {
    if (!cycleMode()) {
      if (last.mode === 'COMBAT' && !game.isPaused()) game.pause();
      return;
    }
    if (screen !== 'run' || hiddenAt) return;
    const f = flow();
    if (!f || f === 'MORTE' || f === 'FIM_FATIA') return;
    hiddenAt = true;
    if (countdown.isOpen) {
      countdown.stop();
      pauseReason = 'tab-hidden';
    }
    if (!game.isPaused()) pauseFor('tab-hidden');
    // Pausa antes de serializar (spec); não depende de unload.
    if (session?.state.armed && !session.state.failure && session.state.terminal === 'idle' && !session.state.pendingTx) session.save('suspend');
  };

  const onVisible = (): void => {
    if (!cycleMode() || !hiddenAt) return;
    hiddenAt = false;
    if (pauseReason !== 'tab-hidden') return;
    const f = flow();
    if (f && PRESSURE_STATES.has(f)) {
      pauseReason = 'countdown';
      countdown.start('A aba ficou oculta.');
    } else {
      resumeGame();
      toast.show('Pausado enquanto a aba estava oculta', 2000, 'ok');
    }
  };

  const onBlur = (): void => onHidden();
  const onFocus = (): void => {
    if (document.visibilityState !== 'hidden') onVisible();
  };
  const onVisibility = (): void => {
    if (!autoPause && !cycleMode()) return;
    if (document.visibilityState === 'hidden') onHidden();
    else onVisible();
  };

  const offEvent = game.onEvent(onEvent);
  const offHud = game.onHudSnapshot(onHud);
  window.addEventListener('keydown', onKeyDown, true);
  // ?autopause=0 desliga a pausa por foco (blur) e, nas Etapas 1–2, também a da aba. No ciclo, a aba oculta sempre
  // pausa e grava (spec: suspensão), porque é ela que protege a tentativa salva.
  if (autoPause) {
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
  }
  if (autoPause || cyc) document.addEventListener('visibilitychange', onVisibility);
  onHud(last);
  if (screen === 'loading') {
    game.setInputEnabled(false);
    bootCycle();
  } else if (game.isPaused()) openPauseMenu();

  return () => {
    clearDeathTimers();
    window.clearInterval(pauseInfoTimer);
    offEvent();
    offHud();
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
    for (const n of [hud.root, cycleHud.root, cabin.overlay.root, pause.overlay.root, death.overlay.root, runEnd.overlay.root, menu.overlay.root, countdown.overlay.root, dialog.overlay.root, veil.overlay.root, failDialog.overlay.root, toast.root, live]) n.remove();
  };
}
