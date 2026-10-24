# src/game — combate (Etapa 1, T05), sobrevivência (Etapa 2, T11) e ciclo (Etapa 3, T18/T19)

Responsável: GAMEPLAY_ENGINEER. Estado: **implementação de laboratório**. Os números vêm de `src/data/etapa1.json` (base), `src/data/etapa2.json` (sobrevivência) e `src/data/etapa3.json` (ciclo), todos **proposta**, sem balanceamento validado. A origem do tiro segue D-019 (proposta-etapa2 adotada pelo gerente) com as medidas provisórias de `assets/etapa2/medidas-canos.json`.

## Como integrar (WEB, `src/main.ts`)

```ts
import { startGame } from './game';
const game = startGame('game', { fallbackOverlay: false, escapeTogglesPause: false });
// v2: { stage: 1 } = fixture de regressão da Etapa 1; { loadout: 'lab' } = três armas (QA). Padrão: Etapa 2 normal.
game.onHudSnapshot((hud) => { /* desenhar HUD DOM */ });
game.onEvent((e) => { /* feedback transitório, tela de morte em e.type === 'playerDied' */ });
// Comandos do HUD (etapa1-hud.md §9.3): game.pause(), game.resume(), game.restart(seed?, { stage?, loadout? }), game.setSetting(k, v)
// Menu aberto: game.setInputEnabled(false), para o canvas não capturar Espaço/Enter/setas/E.
```

- `fallbackOverlay` (padrão true) desenha no canvas um texto mínimo de vida/munição/pausa/morte e, na Etapa 2, a tecla E e o anel de progresso sobre o alvo. Desligue quando o HUD DOM existir. O contorno do alvo de E é desenhado sempre (é do mundo).
- `escapeTogglesPause` (padrão true): Esc pausa dentro do jogo e cancela a comparação com motivo `escape`. Se o WEB tratar Esc pelo menu, passe false e chame `pause()`; a comparação é cancelada com motivo `pause`.
- Ao retomar a pausa ou reativar a entrada, botão esquerdo, WASD e **E** que já estavam pressionados são ignorados até serem soltos (etapa1-hud.md §6). Um E segurado através da pausa não retoma hold.
- Rolagem troca no máximo uma arma a cada 100 ms e só percorre espaços ocupados.
- Cada `KeyboardEvent` gera no máximo uma ação (`keyEdges.ts`). O Phaser 3.90 reentrega o mesmo keydown quando outra tecla está na fila do quadro. Esse era o defeito da T05b.

### O que o WEB precisa adaptar (T12)

Nada que o WEB já consome mudou de nome ou significado; tudo da v2 é campo, evento ou comando novo.
- `loadConfig()` sem argumento continua devolvendo a **fixture da Etapa 1** (três armas), por compatibilidade com `tests/unit/ui`. O jogo usa `loadConfig({ stage: 2 })`. Para valores de jogo da Etapa 2, use `loadConfig({ stage: 2 })` ou o retrato.
- Na Etapa 2 normal, `weapons[]` tem 1 a 3 itens. Os ocupados são sempre o prefixo 0…n−1, então `weapons[slot]` segue válido. `slots[]` tem sempre 3 itens, com `null` para vazio, para os cartões vazios de etapa2-inventario.md §4.1.
- Painel, rótulos, anel, caixa e coração: `hud.interaction`, `hud.groundWeapons`, `hud.crates`, `hud.hearts`, `hud.capsules[].remainingSeconds` e os eventos de §11.2 da T10. As diferenças de nome estão no comentário final de `src/shared/contract.ts`.

## Contrato (`src/shared/contract.ts`, versão 2)

- `HudSnapshot`: nomes de `design/ui/etapa1-hud.md` §9.1 e, a partir da v2, de `design/ui/etapa2-inventario.md` §11.1.
- `GameEvent`: §9.2 da Etapa 1 e §11.2 da Etapa 2, mais eventos de inimigo, cápsula, pool e recurso.
- `GameSnapshot`: estado completo em coordenadas de mundo, para o QA. Na v2 inclui `stage`, `loadout`, `slots`, `groundWeapons`, `crates`, `hearts`, `interaction`, `capsulePool`, `heartPool`, `player.aimReference` (ombro) e `player.muzzle` (origem do próximo tiro).
- As diferenças em relação às propostas de T04 e T10 estão nos comentários finais do arquivo. Principais: `weapons[]` sem null (há `slots[]`), e `capsuleId` numérico com `key` em texto (`supply-01:0`).

## Regras da Etapa 2 implementadas (`design/etapa2/spec-sobrevivencia.md`)

- **Instâncias de arma:** um registro autoritativo por `instanceId`, com definição, família, elemento, raridade, aprimoramento, afixos, carregador, reserva, `nextActivationAt` e localização (espaço ou chão). Mover a arma muda só a localização. IDs nunca se repetem na tentativa. Instância externa inválida (munição fora da capacidade ou não inteira, ID repetido) é rejeitada, sem normalizar para cheia.
- **Início:** normal = `start-w001` 12/48 no espaço 0; W002 2/5 e W003 1/4 no chão; três caixas fechadas (72 cargas nas instâncias). Laboratório = `lab-w001/2/3` 12/48, 6/18, 6/13 e as mesmas armas do chão. O loadout só muda no reinício completo.
- **Seleção:** 1/2/3 num espaço vazio emite `emptySlotSelected` e não muda nada. Arma 0/0 continua selecionável e não ganha carga.
- **E:** candidatos são armas no chão e caixas fechadas a ≤ 32 dos pés, com segmento livre de `pickupBlockTags`. Ordem: distância, arma antes de caixa no empate exato, ID. Com espaço livre, a pressão recolhe para o menor vazio e equipa. Com três armas, a pressão abre a comparação (alvo e espaço travados) e o hold de 0,5 s em tempo de simulação confirma uma única vez. Soltar zera o progresso e mantém o painel. Cancelam: alvo sumir, alcance, visão, troca de espaço, dash, Q, pausa/Esc e morte. Dano não letal não cancela. E durante dash ou Q é rejeitado sem fila, e Q não é interrompido. Recarga só é cancelada quando a transação muda a arma (`reloadCancelled` com motivo `weapon-transfer`).
- **Troca:** é atômica. A ativa vai ao ponto do pickup com ID, munição, afixos e cadência, e a recebida ocupa o mesmo espaço. Uma pressão = uma transação (`interaction.requiresRelease`). Repegar não restaura nada.
- **Caixas:** uma pressão abre e cria 6 cápsulas físicas num raio de 24, a 0°…300°, coletáveis a partir do passo seguinte. Ponto inválido vai ao ponto livre alcançável mais próximo da mesma componente de chão (desempate: menor y, depois x). Não há crédito direto nem segundo lote.
- **Coração:** rolagem independente de 4% por morte elegível de E001 (classe fraco), na stream `loot-heart` separada. Coleta automática a ≤ 20 só com vida faltando: soma min(10, máx − atual), sem sobrecura e sem encher frasco. Se completar a vida durante Q, o frasco cancela sem consumo.
- **Expiração:** cápsula 30 s e coração 20 s de combate ativo. A idade não avança em pausa, LOOT nem morte. No empate exato, a expiração vence a coleta.
- **Garantia de cápsula (O-01):** os registros vivos nunca são descartados por falta de espaço. A capacidade começa em 32 e dobra (`pickupPoolGrown`): 100 cápsulas → 128. Os sprites também crescem (`GrowingPool`). Vale também para a fixture da Etapa 1.
- **Ordem do passo:** ações prioritárias → tiro → movimento → impactos/mortes → [viva] expiração → corações → cápsulas → E → conclusões de recarga/cura/dash → ondas.
- **D-019 (origem do tiro):** mira, setor e raio morto medidos do ombro S = pés + (0, −25). O cano M = pés + (bocaArma de `disparo/f00` − pivô) vem de `medidas-canos.json` por arma e rumo, sem girar o deslocamento. A direção é M → cursor quando o cursor está fora do raio morto e a direção fica a ≤ 13,25° do centro da pose; senão, a mira contínua do ombro. A varredura pés → M com o raio do projétil acontece antes do débito, e o projétil nasce em M. Anchor ausente rejeita o tiro (`assetError`), sem voltar ao fallback. O tronco usa o atlas da arma ativa (`p07-tronco`, `p07-tronco-w002`, `p07-tronco-w003`) e a emissão coincide com `disparo/f00`.

## Gancho de QA: `window.__ULTIMO_ANDAR__`

- `getState()`, `getHudState()` e `getEvents(desdeIndice)`: registro circular com os últimos 1000 eventos.
- `commands`:
  - Simulação: `setManualStepping(true)` + `step(n)` para avançar passos fixos determinísticos; `advanceTime(segundos)` avança ceil(s × 60) passos; `restart(seed?, { stage?, loadout? })`, `pause`, `resume`.
  - Entrada: `setInput({move, aim, fire})` substitui teclado e mouse; `null` devolve o controle, inclusive o de E. `action('dash' | 'reload' | 'heal' | 'weapon-1' | … | 'interact')`.
  - E: `interact()` = toque (uma borda, sem segurar); `setInteractHeld(true|false)` = nível segurado, e a descida também gera a borda, como a tecla real.
  - Fixtures: `setPlayerPosition`, `setPlayerHealth`, `setAim`, `setWeaponAmmo`, `setDashCharges`, `setFlasks`, `setCriticalEnabled`, `setPlayerInvulnerable`, `setWavesEnabled`, `spawnEnemy(x, y, {health, frozen})`, `killEnemy`, `clearEnemies`, `spawnCapsule`. Na v2: `spawnWeapon(x, y, {definitionId, magazine?, reserve?, affixes?, instanceId?})`, `spawnCrate(x, y, {instanceId?})`, `spawnHeart(x, y)` e `setNextHeartRolls([valores])`, que força as próximas rolagens de coração.
- Conversão de coordenadas: tela lógica = mundo + (0, 4). Com escala S, página = S × tela.
- **Mira na Etapa 2:** `setAim(x, y)` recebe o cursor em mundo e a mira é medida do ombro (`player.aimReference`). Para injetar um ângulo θ, use cursor = S + (cos θ, sen θ) × d. Os testes da Etapa 1 que mediam a partir dos pés devem usar `restart(seed, { stage: 1 })`.

## Estrutura

| Arquivo | Papel |
|---|---|
| `config.ts` | normaliza `etapa1.json` + `etapa2.json` + anchors de cano; `loadConfig({ stage, labLoadout })` |
| `core/aim.ts` | 16 setores, histerese de 2° inclusiva, raio morto de 8 inclusivo, pernas em 8 rumos |
| `core/shotOrigin.ts` | emissor puro D-019 (ombro, cano medido, direção M → cursor) |
| `core/geometry.ts`, `core/arena.ts` | colisão contínua (círculo varrido contra retângulo arredondado), arena, movimento com deslizamento, BFS por tiles |
| `core/dash.ts` | trajeto varrido; bloqueadores absolutos; phaseable e corpos atravessáveis só com destino livre |
| `core/weapons.ts` | instância de arma (identidade + munição), cadência e recarga interrompível por instantes absolutos |
| `core/pickups.ts` | ordenação do alvo de E, espalhamento das caixas, componente de chão, crescimento dos pools |
| `core/enemy.ts` | máquina de estados de E001 |
| `core/waves.ts` | ondas 2/4/6, reserva de ponto, repetição a cada 0,25 s, LOOT |
| `core/simulation.ts` | passo fixo de 60 Hz, inventário, E, pickups, projéteis, dano/proteção, cura, eventos, retrato completo |
| `controller.ts` | laço de passo fixo, fontes de entrada (dispositivo/QA), handle e gancho de QA |
| `hud.ts` | projeção `GameSnapshot → HudSnapshot` (inclui stats de comparação) |
| `phaser/ArenaScene.ts` | entrada e desenho; nenhuma regra de jogo |
| `core/seeds.ts` | FNV-1a 32 em UTF-8 e sementes filhas por stream (Etapa 3) |
| `core/rooms.ts` | templates de AM01, espelho, portas, cruz/anel e arena da sala ativa |
| `core/mapgen.ts` | gerador do andar 1, população por emissão, validação dos dez critérios e reserva |
| `core/e002.ts` | máquina de estados de E002 (mergulho anunciado) |
| `core/boss.ts` | máquina de estados de B001 (A/B, fases, resíduo, chave, portas falsas) |
| `core/run.ts` | `RunSimulation`: fluxo, salas, encontros, fios, boss, reforços, caixas por limiar, moedas, SAQUE, RETORNO, MORTE e pontuação |
| `core/shop.ts` | preços, venda e vitrine por visita (puros) |
| `core/persistence.ts`, `core/runSchema.ts` | JSON canônico, checksum, lista permitida, limites e validação do snapshot |
| `phaser/RunRenderer.ts` | desenho do stage 3 (sala, portas, fios, boss, moedas, cabine) |

Pools: 96 projéteis (fixo) e `sameTypeCap` (20) inimigos. Cápsulas e corações usam registros sem teto, com capacidade inicial de 32 e fator 2. Os IDs de instância nunca se repetem na tentativa.

## Etapa 3 — ciclo (T18): fluxo, mapa procedural, E002, B001, moedas, SAQUE, RETORNO e MORTE

Fonte: `design/etapa3/spec-ciclo.md` e `src/data/etapa3.json` (**proposta-etapa3**, sem balanceamento medido), decisões D-020 e D-022, `design/ui/etapa3-ciclo.md` (T17) como referência de nomes. Loja, transações e serializar/restaurar ficam para a T19; armazenamento e telas, para a T20.

### Como ligar o stage 3

- `startGame(parent, { stage: 3 })` ou, numa página já aberta, `handle.newRun(seed?)` / QA `commands.newRun(seed?)`. **O padrão de `startGame` continua stage 2**, para não quebrar `src/main.ts` nem a regressão do QA. A T20 passa `stage: 3` quando o menu existir.
- `restart(seed)` dentro do stage 3 repete a mesma seed com runId novo. `newRun()` sem seed sorteia uma seed local uint32. A tentativa anterior ainda viva emite `runAbandoned` (D-022: o WEB grava o marcador terminal `abandoned`).
- O controlador usa sempre `RunSimulation` (`core/run.ts`). Com stage 1 ou 2, todas as sobrescritas delegam à `Simulation` base. O teste `cycle.test.ts › regressão` compara os dois retratos em 900 passos aleatórios.

### Fluxo (uma transição por vez)

- Estados: `MENU → CABINE → ENTRADA → EXPLORACAO → BOSS → SAQUE → RETORNO → CABINE (andar 2, prévia) → FIM_FATIA`; `MORTE` a partir de qualquer estado vivo. A tabela é a de `etapa3.json/flow/transitions`: pedido fora dela é recusado (`flowTransitionRejected` com motivo `state`).
- Um único `pendingTransition` (ID `runId:tN`). Um segundo pedido com outro pendente é recusado (motivo `pending`). Com `autoAckTransitions = true` (padrão), a transição se aplica no fim do passo do pedido. Com `false`, ela espera `ackTransition(id)`, ponto de encaixe do ACK de persistência da T20. ENTRADA e RETORNO duram pelo menos um passo, cada um com o seu pedido.
- Morte prevalece: zera a confirmação e o pedido pendente e entra em MORTE na hora. O resumo (`run.death`, evento `runDied`) é fixado no mesmo passo.
- Pausa continua sendo o `paused` da base (overlay), sem estado novo. Pausar não muda o fluxo.

### Cabine (mínima; a loja é da T19)

- D-022: **só pelo balcão.** Não há geometria caminhável: P07 não se move, não há porta no mundo e o alvo de E é sempre nulo. Q e R funcionam. Tiro, dash, dano, spawn e expiração ficam bloqueados.
- Visita com ID estável `runId-preparingFloor-visitIndex`. A dica sai do stream `shop` (visitIndex, refreshIndex 0) e fica congelada: a mesma seed dá o mesmo `hintId` (`AM01/0..2`), sem depender do runId. Na cabine do andar 2: `readOnly`, `hintId = 'fim-da-fatia'` e o aviso de encerramento no lugar da dica.
- Saída: `requestDeparture()` abre a confirmação `depart`, e `confirm()` (ou `confirmDeparture(visitId)`) aceita. No andar 1, o mapa é gerado e validado **antes** do pedido CABINE → ENTRADA. Se até a reserva falhar, a saída é recusada com `mapGenerationFailed`. No andar 2, o pedido é CABINE → FIM_FATIA.

### Sementes e mapa procedural (`core/seeds.ts`, `core/rooms.ts`, `core/mapgen.ts`)

- Semente filha = FNV-1a 32 em UTF-8 de `contentVersion|rootSeed|floor|stream|layoutAttempt|visitIndex|refreshIndex`, com campos vazios quando não se aplicam. O runId não entra. Os streams `layout` e `population` levam a tentativa; `loot/heart`, `loot/weapon`, `loot/boss-reward`, `shop` e `combat` não levam, então recusar um layout não muda loja, loot nem críticos. `Rng` ganhou `getState`/`setState` para a T19 persistir os estados.
- Candidato: variante do opcional (norte/sul), template e espelho de R1/R2. São 32 combinações, e mil seeds cobrem todas (teste). A população de cada sala (ordem E001/E002 embaralhada e pocket inicial por emissão) sai do stream `population` da tentativa aceita. A mesma seed gera mapa e população idênticos.
- `validateFloorMap` executa os dez critérios de `generation.validation`, nos nomes do JSON:
  - grafo conectado a partir de R0, com rota de 3 salas antes da arena e portas compatíveis (oposta, adjacência na grade, porta disponível no template);
  - percurso do círculo de P07 (r9) a pé, por espaço de configuração em grade de 8, até portas, chegadas, recursos e cápsulas espalhadas das caixas;
  - abertura de 48 e aproximação de 96 livres, cruz/anel sem mobília, fio ou pocket, com largura ≥ 48;
  - pelo menos duas saídas em volta de cada fio;
  - entrada e recompensa fora do fio;
  - pockets fora da faixa reservada e ao menos um a ≥ 96 de cada chegada;
  - orçamento B(1)=30 com IDs únicos.
- Até 20 candidatos; depois a reserva `AM01-safe-v1` (templates do JSON, identidade), validada pelo mesmo contrato. Se a reserva também falhar, retorna erro (`ok: false`) e nenhum mapa é aplicado. As opções de QA `rejectAttempts` e `corruptFallback` provam os dois caminhos.
- Geometria: borda de 1 tile recortada só nas portas do grafo (abertura de 48 centrada no anchor). Porta trancada é colisor `locked_door` na abertura. Coluna baixa tem a etiqueta nova `column`, que conta em toda lista que já contém `structural_wall`. Fio não é sólido. Espelho: ponto y → 11 − y, retângulo y → 11 − y − h.

### Salas, portas, objetivos e ondas finitas

- E numa porta destrancada troca de sala numa pressão e põe P07 na chegada da porta oposta. Tiros aliados restantes somem sem reembolso. Porta da arena e retorno pedem confirmação. Com a confirmação aberta, uma pressão nova de E confirma (a pressão que abriu já foi consumida), e Enter também; `confirm()` vale com o jogo pausado pelo diálogo da UI.
- Sala não resolvida: na primeira entrada as portas trancam, há 1 s de espera e depois avisos de 0,9 s; entre ondas, 1 s. A emissão começa no pocket do stream e percorre os pockets circularmente. O ponto é aceito com corpo, parede e fio livres, P07 a ≥ 96 (inclusivo) e distância mínima dos outros inimigos. Sem ponto válido, a mesma emissão tenta de novo a cada 0,25 s. **A revalidação acontece no fim do aviso:** um aviso inválido volta à fila com o mesmo ID de instância, sem devolver nem aumentar o orçamento. Tetos: 18 simultâneos e 20 por tipo; nenhuma onda passa de 6.
- Objetivos:
  - R0: alcançar a saída (conclui ao usar a porta).
  - R1 e O1: ondas finitas. O1 é opcional, com bônus único de 50 × andar.
  - R2: ondas e depois o terminal de energia (E só depois das ondas). O terminal revela a arena e destrava o recipiente.
  - Reentrar numa sala resolvida não renova nada.
- Recipiente garantido (R2): E cria uma arma achada **sem recolher na mesma pressão**. A arma (W001/W002, introdução ≤ andar, stream `loot/weapon`) vem com carregador cheio, reserva floor(25%), comum, nível 0 e sem afixos.
- Caixas de rota (R0/R1/R2) de 6 cápsulas, como na Etapa 2.
- Fios de AM01: o primeiro estado ao entrar é aviso (1 s), depois ativo (0,5 s) e repouso (2 s), em passos inteiros. Causam 8 de dano uma vez por ativação ao círculo que toca o retângulo, e proteção também consome o teste. Desligados na cabine e em SAQUE.

### E002 — Morcego de Duto (`core/e002.ts`)

- Ciclo: IDLE (≤ 260 com visão) → APPROACH (125; memória de 2 s) → TELEGRAPH (≤ 128 com visão; origem, alvo e direção fixos; 0,65 s) → DIVE (0,35 s) → LANDED (1 s, atingível, sem contato) → REPOSITION (0,45 s lateral) → APPROACH ou IDLE.
- **Alcance × pouso:** o alcance anunciado (`diveLine`) para só nos sólidos de `diveBlockedBy`. O dano testa a passagem varrida pelo alcance, então P07 no caminho é atingida sem o morcego parar em cima dela. Um impacto de 12 por attackId; proteção consome o teste. O corpo pousa no ponto livre mais distante da linha (nunca sobre corpo) e nunca dentro de sólido. Sem homing.
- Vida 18, r8, armadura 0. Morte elegível: uma cápsula, uma moeda e rolagem de coração, uma vez só.

### B001 — Zelador das Chaves (`core/boss.ts`)

- Estados com tempos em passos inteiros:
  - INTRO 0,9 s;
  - PREPARE_A 0,9 → SWING_A 0,25 → ARM_PINNED ou FOLLOW_THROUGH 1 → RECOVERY 1,2 → WAIT 2,0 (1,8 na fase 2);
  - PREPARE_B 1 → THROW_B 0,1 → RECOVERY.
- Padrão: fase 1 A,A,B; fase 2 alterna, começando pelo oposto do último ataque comprometido. A dispara a ≤ 112 de P07; B, a ≤ 480.
- Armadura 10, e 0 em ARM_PINNED/FOLLOW_THROUGH/RECOVERY; vulnerabilidade 1; nunca invulnerável. Dano aliado = impacto × 100/(100+armadura).
- A: cone de 120° e raio 96 a partir da origem comprometida; o círculo de P07 conta e cobertura bloqueia; 10 de dano uma vez. A primeira estrutura dentro do cone decide entre ARM_PINNED (ponto exibido) e FOLLOW_THROUGH, sem teleporte. Resíduo de 1 s com pulso final de 2,5.
- B: duas portas falsas (tiles do JSON) por 1,5 s, com etiqueta `false_door`, que bloqueia só tiro aliado e visão. A chave nasce a rBoss + 6 na direção comprometida, se o segmento estiver livre (senão `bossAttackFailed`). Velocidade 220, raio 6, alcance 480, 12,5 de dano uma vez. É destruída ao acertar, inclusive quando a proteção rejeita, ou no primeiro bloqueador estrutural.
- Fase: cruzar 240 marca `pendingPhase`. Execução comprometida (PREPARE…RECOVERY) termina antes. PHASE_TRANSITION dura 1,2 s, limpa portas, resíduo e chave e não cura.
- Navegação: caminho em tiles que respeita o raio r24 (`findClearancePath`), porque o vão de 32 entre as colunas não comporta o boss. Sem o caminho por raio, o boss encalhava; há teste de regressão.
- Reforços:
  - lotes ao cruzar 85% e 50% (2 E001 + 2 E002 cada), em orçamento separado dos 30;
  - até 4 vivos/reservados e 8 IDs elegíveis na luta, depois nenhuma convocação nova;
  - só materializam em APPROACH, RECOVERY ou WAIT, nos 4 pockets centrais, com ponto livre e P07 a ≥ 96;
  - um aviso inválido reaproveita o mesmo ID.
- Caixas: `boss-supply-0` acessível desde a entrada; `boss-supply-1` destrava em ≤ 140 (35%), num evento único. Cada uma tem 12 cápsulas em dois anéis (24/40 × 6 ângulos), IDs 0…11, coletáveis no passo seguinte.

### Vitória, SAQUE, RETORNO, fim da fatia e morte

- **Morte simultânea:** todo o dano do passo (tiros, inimigos, boss, fios) é resolvido antes de validar a vitória. Boss morto com P07 viva e o fluxo ainda em BOSS gera recompensa e pedido BOSS → SAQUE. Boss e P07 mortos no mesmo passo: `bossDefeated { playerAlive: false, rewarded: false }`, `death.bossDefeatedSameStep`, sem pontos, recompensa nem SAQUE.
- Na vitória, lacaios vivos e pendentes saem sem moeda, cápsula ou pontos (`retiredEnemies`). Recompensas de reforços já mortos permanecem.
- **Recompensa única** (`rewardId = runId/andar/B001/survived`): 1 cápsula, 1 moeda de 35, 2 corações de 10 e arma comum com 35% de chance (substream `loot/boss-reward`). Ficam no raio 24 em volta de (10,5; 8,5), nos ângulos 0/60/120/180/240. A rolagem é registrada uma vez; repetir o rewardId emite `rewardRepeatIgnored` e não cria nada.
- SAQUE: limpa projéteis e perigos e congela relógios. Durante 1 s, E e coleta ficam bloqueados (`interactionRejected` com motivo `loot-locked`), mas o movimento segue. Sem tiro nem dash. Depois disso, o ponto de retorno (porta da arena) abre a confirmação, que lista o que fica no chão (`hud.run.leftBehind`), ou chame `confirmReturn()`.
- RETORNO: liquidação única (`settlementId = runId/andar/settlement`) com 100 × andar e bônus sem dano de 20% de (boss + liquidação), ou seja, +60 no andar 1. Descarta o chão e cria a visita 2. FIM_FATIA grava `sliceEnd` e `sliceCompleted` uma vez, sem gerar andar 2 nem cobrar.
- MORTE (`run.death`): runId, andar, ambiente, boss presente e nome, causa direta com `cause.label` (D-022: rótulo vindo do jogo), maior contribuinte dos últimos 5 s, rootSeed, tempo ativo, pontuação "neste dispositivo", build, moedas e cápsulas coletadas e perdidas no chão, abates e `noDamage`.

### Moedas e pontuação

- Moeda: 1 por fraco (E001/E002), coleta automática a ≤ 20 com segmento livre. Expira em 30 s de combate ativo (passos inteiros), e no empate a expiração vence. Só a sala ativa coleta, mas todas envelhecem pelo relógio do andar. O saldo inicial é 40 e satura em 2^53 − 1.
- Relógio do andar: conta só em EXPLORACAO e BOSS. Congela na cabine, em pausa, SAQUE, RETORNO, MORTE e FIM_FATIA.
- Pontuação `etapa3-score-v1`, rotulada "neste dispositivo":
  - fraco 10 × (10 + min(10, streak)) / 10, com a streak subindo antes; intervalo ≥ 4 s sem abate zera a streak;
  - boss 200 × andar × classe, só na vitória válida;
  - opcional 50, uma vez; liquidação 100; sem dano +60.
  - A precisão conta ativações com pelo menos um acerto.

### Contrato v3 (`src/shared/contract.ts`, `CONTRACT_VERSION = 3`)

- Só aditivo: `StageId` inclui 3; `EnemyStateName` ganha APPROACH, DIVE e LANDED; `EnemyView` ganha `kind`, `roomId` e `diveLine`; cápsula, coração, arma no chão e caixa ganham `roomId`; caixa ganha `unlocked` e `capsules`; `CapsuleView.source` inclui `boss`.
- `InteractionView.target.kind` cobre container/terminal/door/return. `GameSnapshot.run?: RunView` e `HudSnapshot.run?: HudRun` existem só no stage 3.
- No stage 3, `HudSnapshot.interaction.target` continua só arma/caixa, para o código do WEB da Etapa 2 não interpretar alvos novos. O alvo novo fica em `hud.run.interactionTarget`. O bloco `hud.arena` passa a refletir o encontro da sala ativa.
- Eventos novos: fluxo, confirmação, mapa, sala/portas/ondas/objetivo, terminal, recipiente, moedas, boss, recompensa, liquidação, pontuação, `runDied`, `runAbandoned` e `sliceCompleted`. A lista está na união `GameEventBody`.
- Handle: `confirm`, `cancelConfirmation`, `newRun`, `requestDeparture`, `confirmDeparture(visitId?)`, `confirmArenaEntry` e `confirmReturn`.
- Divergências da proposta da T17 (§15), para a T20:
  - os campos de §15.1 estão em `hud.run`, com nomes próprios: `flowState` em vez de `flow.state`; `objective*` e `exitSide`; `boss.armorOpen` e `supplyThresholds`; `leftBehind`; `lootLockedSeconds` em vez de `loot.interactionLockRemaining`. `CabinView` é da T19;
  - `confirmation.kind` é `enter-arena` | `return` | `depart`;
  - `roomEntered`/`roomDoorsLocked`/`roomWaveCleared`/`roomObjectiveCompleted` correspondem a `roomEntered`/`roomSealed`/`roomCleared`/`objectiveCompleted`;
  - `bossCrateUnlocked` corresponde a `bossSupplyUnlocked`, e `bossDefeated.playerAlive` a `survived`;
  - `interactionRejected` ganhou `locked`/`objective-pending`/`loot-locked`; os detalhes ficam em `doorRejected`/`terminalRejected`/`weaponContainerRejected`;
  - `pausedReason` e a contagem de 3 s são do WEB.

### Gancho de QA (v3)

`newRun(seed?)`, `generateMap(seed, {rejectAttempts?, corruptFallback?})` (gera sem aplicar), `listMap()`, `validateMap()`, `goToState(estado)` (percorre o caminho válido: gera mapa, conclui salas, mata o boss, confirma retorno), `goToRoom(roomId)`, `completeRoom(roomId?)` (resolve a sala sem recompensa), `killBoss()`, `setBossHealth(hp)` (dispara limiares como dano), `confirm()`, `cancelConfirmation()`, `requestDeparture()`, `confirmDeparture(visitId?)`, `confirmArenaEntry()`, `confirmReturn()`, `setAutoAckTransitions(bool)`, `ackTransition(id)`, `setNextBossRewardRolls([u])` e `spawnEnemy(x, y, { kind: 'E002' })`. `setWavesEnabled(false)` também desliga os encontros das salas.

### Arte e desenho

`phaser/RunRenderer.ts` desenha:
- AM01 (carpete, parede, coluna baixa, mesa phaseable, portas aberta/trancada em pares de 64 com 48 de abertura, giradas nas laterais) e fios nos três estados;
- terminal (primitiva, porque não há arte), recipiente, moedas e B001 (estados → animações do guia T16);
- cone de A, resíduo, ponto do braço, linha de B, portas falsas e chave;
- a cabine (`cabine/interior`).

A linha do mergulho do E002 e a sombra no fim são desenhadas pela `ArenaScene`. As áreas de dano vêm sempre da geometria da simulação. O B001 (folha de 2048 × 3584) é carregado também no stage 2; a T22 mede o custo.

## Etapa 3 — economia da cabine e snapshot da tentativa (T19)

Fonte: `design/etapa3/spec-ciclo.md` ("Cabine e comércio", "Transações", "Persistência e recuperação"), `etapa3.json` (`cabin`, `persistence`), D-021 e D-022. O armazenamento (localStorage, staging, checksum, backup, marcador terminal e perfil) é do WEB (T20).

### Loja (`core/shop.ts`, funções puras)

- Preços em aritmética inteira (1 + f/D = (D + f)/D); compra arredonda para cima, venda para baixo.
  - Andar 1: W001 47, W002 68, pacote 19, frasco 26, curativo 21, atualização 21.
  - Prévia do andar 2: 49/71/76/20/27/22/22.
- Venda:
  - arma comprada: floor(30% do preço pago);
  - arma encontrada ou inicial: floor(30% × base × (1 + f/25)).
  - Aprimoramento pago entra com 10% (sempre 0 nesta fatia). Munição não altera o valor.
- Vitrine com quatro ofertas:
  - a oferta 0 é W001 (física garantida); as outras três são sorteadas entre as armas introduzidas até o andar (W003 só a partir do 2);
  - o sorteio usa o stream `shop` da visita e da atualização. O primeiro valor da atualização 0 escolhe a dica, como na T18;
  - IDs estáveis: `offerId = visitId:rN:oI` e `instanceId` reservado `visitId-rN-oI`.

### Transações (`RunSimulation.applyTransaction`)

- Pedido `{ id, kind, expectedRevision, visitId, offerId?, replaceSlot?, slot?, instanceId?, pickupId? }`.
- Tipos: `buy-weapon`, `sell-weapon`, `buy-ammo`, `buy-flask`, `bandage`, `refresh` e `pickup-discard`. O último recolhe grátis um descarte do chão da cabine; é um tipo novo, ver Propostas.
- Idempotência:
  - mesmo id e mesmo corpo (digest FNV do JSON canônico) devolvem o resultado original com `repeated: true`, sem novo débito, estoque ou RNG;
  - mesmo id com outro corpo é recusado (`id-conflict`); revisão antiga também (`stale-revision`).
- Só na CABINE, sem transição pendente e com a visita certa.
- Compras exigem `markHintShown` antes (D-022, U45). A prévia do andar 2 recusa compra e venda (`preview-readonly`).
- Recusa nunca debita.
- Compra com três armas:
  - sem `replaceSlot` é recusada (`replace-slot-required`) sem débito nem retenção;
  - com o espaço escolhido, a antiga vai ao chão da cabine e o débito ocorre nessa mesma confirmação.
  - Compra com espaço livre usa o menor vazio e equipa.
  - A arma comprada vem com carregador cheio, reserva 0, `acquisitionOrigin: 'purchased'` e `priceActuallyPaid`.
- Venda só de arma em espaço (D-022: não do chão). A instância sai de vez (o ID nunca volta), os espaços se compactam e a ativa vira o menor espaço ocupado. A última arma pode ser vendida; aparece o aviso `no-weapon` e a porta continua abrindo.
- Serviços:
  - pacote de 18 entra na reserva da ativa só se couber inteiro, duas vezes por visita;
  - frasco até 3, duas vezes por visita;
  - curativo de 35 sem passar do máximo, uma vez; vida cheia recusa sem gastar o uso;
  - uma atualização: só armas, com offerIds novos (r1); consumíveis não voltam.
- Saída da cabine: descartes não recolhidos são removidos.
- Revisão econômica `run.revision`: sobe 1 por transação aplicada.
- Ledger: até 2048 entradas. Inclui as entradas do sistema `reward`, `return-settlement` e `finish-slice`, uma por ID.
- `previewTransaction` faz a mesma avaliação sem efeito. É ela que preenche `blockedReason` em `run.visit.offers/services/sellQuotes` e em `hud.run.cabin` (§15.1 da UI).

### Snapshot (`serializeRun` / `validateRun` / `restoreRun`)

- `serializeRun()` devolve o envelope `{schemaVersion, contentVersion, scoreVersion, runId, revision, status, payload}` sem checksum.
  - O WEB canonicaliza e assina com `canonicalJson` e `envelopeChecksum` de `core/persistence.ts`; `envelopeBytes` mede o envelope.
  - `status` é `dead` em MORTE, `completed-slice` em FIM_FATIA e `active` nos demais. `abandoned` é gravado pelo WEB no evento `runAbandoned`.
- O payload usa só os campos de topo de `allowedPayloadFields`. Cobre:
  - streams de RNG, tick, relógio do andar e jogador (dash, proteção, cura em curso);
  - instâncias de arma (com recarga em curso), mapa e salas (onda, fila de emissões, fios, terminal, recipiente);
  - inimigos com FSM e compromissos, no mesmo índice do pool;
  - boss (fase, pendência, ataque, resíduo, portas falsas, chave, reforços na fila e emitidos, lotes);
  - projéteis com percurso e alvos atingidos, pickups com idade em passos, caixas;
  - visita, ledger, recompensas, pontuação, estatísticas, histórico de dano, contadores de ID e transição pendente.
- `validateRun` recusa com a lista de erros:
  - campo fora da lista e tipo errado, NaN/Infinity;
  - limites de etapa3.json e envelope acima de 2 MiB;
  - checksum presente e diferente;
  - IDs duplicados ou acima do contador, referências quebradas e espaços fora do prefixo;
  - munição acima da capacidade, vida acima do máximo, inimigo fora da sala ativa e posições fora da sala;
  - andar 2 fora da prévia ou do fim da fatia, e status incoerente com o fluxo;
  - **mapa diferente do regenerado pela seed**.
- `restoreRun` valida, aplica numa simulação descartável e só então na viva; uma recusa não muda nada.
  - A tentativa restaurada começa pausada.
  - Entrada física, hold, comparação, confirmação e fila de ações são limpos.
  - A transição pendente volta com o mesmo ID (ACK pela T20) e nada é gerado de novo (visita, mapa, recompensa).
  - Emite `runRestored`.
- Pedido de gravação (`run.save`, eventos `saveRequested`):
  - imediato em transação, transição, morte, fase do boss, caixa, coleta, objetivo, morte elegível e recompensa/liquidação;
  - `dirtySinceTick` marca tiro e dano, para o WEB agrupar com o intervalo mínimo de 1 s; o periódico de 5 s é do WEB;
  - `markSaved()` limpa o pedido depois do commit.
- **Campos extras** além de `recordFields`/`allowedPlayerFields`/`allowedWeaponFields` do JSON (lista em `EXTRA_FIELDS`, `core/persistence.ts`). São necessários para a continuação ser idêntica:
  - relógio exato do estado do inimigo (`stateElapsed`), índice de pool e campos de FSM de E002;
  - campos internos do boss (`stateTick`, residual, falseDoors, key, etc.);
  - recarga em curso da arma e anéis de espalhamento da caixa;
  - campos internos de sala e da visita.
  - Os campos de topo `encounters` e `hazards` vão vazios: o estado está em `roomStates`. Isto é **proposta**, a registrar pelo GAME_DESIGNER.

### Handle e QA (v3, T19)

- Handle: `applyTransaction`, `previewTransaction`, `markHintShown`, `serializeRun`, `validateRun`, `restoreRun` e `markSaved`.
- QA: `applyTransaction`, `markHintShown`, `serializeRun` (para a T22 medir o tamanho), `restoreRun`, `validateRun` e `setCoins`.
- Medido no smoke em Chromium: o envelope em BOSS (INTRO) tem 10.159 bytes de JSON.

## T20b — `GameHandle.action(name)`

- O WEB passa a acionar R/Q/1/2/3 (e as demais bordas) pelo handle, sem depender do gancho de QA.
- `game.action(name)` aceita os mesmos nomes de `QaAction`: `reload`, `dash`, `heal`, `weapon-1`…`weapon-3`, `weapon-next`, `weapon-prev`, `interact`, `confirm` e `cancel`.
- Entra na mesma fila de bordas que o teclado, então valem as mesmas regras de estado (ex.: dash recusado na cabine, recarga sem reserva recusada).
- Pausado, a ação é descartada (como o teclado) e retorna false. Nome desconhecido também retorna false.
- `src/main.ts` usa `game.action` no balcão. Teste: `tests/unit/game/handle.test.ts`.

## Relatório de entrega — T19

**Entregue:**
- Loja determinística por visita (ID estável), com preços, compra, venda, troca com três armas (débito só na confirmação com espaço escolhido), atualização, curativo, frascos e pacotes.
- Transações com ID, digest e revisão, num ledger idempotente; gate da pista (`markHintShown`); prévia do andar 2 só leitura.
- Serializar/validar/restaurar a tentativa inteira como funções puras e validadas, com lista permitida e limites.
- Pedidos de gravação, contrato v3 (handle e QA), visão do balcão em `hud.run.cabin` e este README.

**Verificado:**
- `npm run typecheck` e `npm run build` passaram; `npm test` passou 240/240.
  - `economy.test.ts` (10): tabela de preços, vitrine, idempotência, compra com três armas, venda, serviços e prévia.
  - `persistence.test.ts` (25): ida e volta em CABINE, EXPLORACAO no meio de onda, BOSS em A, B e transição, SAQUE e MORTE, com payload idêntico e 10 s de continuação idêntica; transição pendente; reload sem renovar estoque nem duplicar recompensa; 15 casos de snapshot inválido recusados sem mudar estado.
- Smoke em Chromium pelo gancho de QA (compra, BOSS, serializar 10.159 bytes, restaurar pausado), sem erro de página.

**Pendências:** armazenamento e telas do balcão (T20); medição de tamanho e tempo (T22).

**Propostas a validar:**
- campos extras do snapshot além das listas do JSON;
- tipo `pickup-discard` no ledger;
- `firstEncounterSymbol` só na primeira visita;
- descartes da cabine removidos ao sair.

## Relatório de entrega — T18

**Entregue:**
- Fluxo da tentativa com uma transição por vez e ACK opcional.
- Sementes por stream e gerador procedural com validação e reserva.
- Salas, portas, ondas finitas por orçamento, objetivos e fios de AM01.
- E002 e B001 com fases, reforços e caixas por limiar.
- Moedas, SAQUE com recompensa única e RETORNO até a cabine mínima (balcão; loja na T19).
- MORTE com resumo e pontuação local, e FIM_FATIA.
- Contrato v3, comandos de QA, desenho Phaser do stage 3 e este README.
- Stage 1 e stage 2 inalterados.

**Verificado:**
- `npm run typecheck`, `npm test` (205/205) e `npm run build` passaram. A suíte cobre:
  - `mapgen.test.ts`: mil seeds válidas, 32 combinações, determinismo, orçamento, reserva e reserva corrompida;
  - `cycle.test.ts`: fluxo, transição única, cabine, portas, terminal, recipiente, spawn ≥ 96 em tempo de execução, fios, moedas, D-022 e regressão stage 1/2;
  - `e002.test.ts`;
  - `boss.test.ts`: tempos exatos, padrão, armadura, fases, navegação, reforços 4/8, caixas 400/140, morte simultânea, recompensa única, SAQUE, RETORNO e FIM_FATIA, além de MORTE.
- Smoke no Chromium (porta 5198) com teclas reais (Enter para sair da cabine) e QA até FIM_FATIA, sem erro de página.

**Pendências:** loja, transações e serializar/restaurar (T19); menus, persistência, pausa por aba e contagem (T20); medição de quadro e tamanho (T22).

**Propostas a validar:**
- nomes de ataque da T17 adotados como rótulos do jogo;
- terminal sem arte (primitiva);
- revalidação do aviso no fim (não a cada passo);
- moeda para todo fraco elegível, inclusive os de QA;
- pontuação para abates de reforços.

## Relatório de entrega — T11

**Entregue:**
- Etapa 2 jogável: instâncias de arma, armas no chão, recolher com espaço livre e comparar/trocar com E segurado por 0,5 s, largando a arma com munição, afixos e cadência preservados.
- Caixas de suprimento, coração, expiração congelada em pausa, LOOT e morte, e pool de cápsulas e corações sem perda.
- Início normal só com W001, laboratório como fixture explícita e fixture de regressão da Etapa 1.
- Origem do tiro D-019 com anchors por arma e rumo, e tronco por arma ativa.
- Contrato v2 aditivo (`HudSnapshot`, `GameEvent`, `GameSnapshot`, `GameHandle.restart(seed, options)`), comandos de QA novos e renderização Phaser de armas no chão, caixas, corações, alvo de E e anel.

**Verificado:**
- `npm run typecheck`: saída 0.
- `npm test`: 11 arquivos, 133 testes, todos passaram. Os 103 testes anteriores (jogo e UI) continuam passando: os de jogo rodam na fixture `stage: 1`, e `tests/unit/ui` não foi alterado. Novos: `survival.test.ts` (24) e `shotOrigin.test.ts` (6), que cobrem:
  - recolher com espaço livre;
  - quarta arma: nada antes de 0,5 s e uma troca em 0,5 s, preservando a munição das duas;
  - E ainda segurado não faz segunda troca;
  - repegar a arma largada não restaura munição e preserva a cadência;
  - soltar ou repetir a pressão; pausa, troca de espaço e alcance cancelam;
  - E durante dash e durante Q é rejeitado, e Q continua;
  - recarga com comparação aberta e no commit;
  - ordenação do alvo de E e instância externa inválida;
  - selecionar espaço vazio e arma 0/0 não dá carga;
  - cápsula com reserva cheia fica no chão e é coletada após a troca;
  - caixa abre uma vez com 6 IDs, coleta a partir do passo seguinte, e ponto em sólido é reposicionado;
  - coração só com vida faltando, rolagem < 0,04 e ≥ 0,04, e cancelamento do frasco;
  - expiração de 30 s e 20 s, com empate a favor da expiração; pausa, morte e LOOT congelam;
  - 100 mortes elegíveis = 100 cápsulas únicas, capacidade 128 e zero expirações;
  - nenhum ciclo cria carga (tiro −1, caixa +6 uma única vez);
  - D-019: exemplo do spec (128/130/131, 154); 3 armas × 16 rumos com origem = pés + anchor de `disparo/f00` lido do arquivo de arte; cursor zero, curto e atrás do cano; anchor ausente; cano dentro da parede sem débito; cobertura nos 16 rumos sem atingir E001 atrás do armário.
- `npm run build`: saída 0. O bundle do jogo/UI tem 273 kB (53,7 kB gzip) e inclui `medidas-canos.json`.
- Smoke no Chromium do Playwright com a página real do WEB (`?autopause=0`, Vite na porta 5197, já encerrado), sem erros de página nem de console. Teclado e mouse reais:
  - E toca e recolhe `arena-w002` 2/5 para o espaço 2;
  - com o laboratório, E segurado mostra progresso 0,5 aos 250 ms e troca uma única vez, largando `lab-w001` 12/48 em (144, 176);
  - E na caixa `supply-01` cria 6 cápsulas, e 2 são coletadas no passo seguinte;
  - o tiro de W002 sai em (98, 78) = pés (80, 100) + (18, −22).
  - As capturas de tela foram inspecionadas.

**Arquivos alterados:** `src/game/config.ts`, `src/game/controller.ts`, `src/game/index.ts`, `src/game/hud.ts`, `src/game/keyEdges.ts`, `src/game/core/weapons.ts`, `src/game/core/simulation.ts`, `src/game/core/pickups.ts` (novo), `src/game/core/shotOrigin.ts` (novo), `src/game/phaser/ArenaScene.ts`, `src/game/README.md`, `src/shared/contract.ts`, `tests/unit/game/helpers.ts`, `tests/unit/game/survival.test.ts` (novo) e `tests/unit/game/shotOrigin.test.ts` (novo).

**Pendências e suposições (propostas, não decisões):**
1. `tests/e2e/**` (QA) ainda supõe a Etapa 1: três armas e mira a partir dos pés. Com o novo padrão da página (Etapa 2 normal), esses testes precisam de `restart(seed, { stage: 1 })` ou de adaptação na T13. Não foram executados aqui.
2. WEB (T12): os cartões vazios devem usar `slots[]`, e o painel, os rótulos e o anel devem ler `interaction`. Divergências de nome em relação à T10 estão no comentário final do contrato.
3. O pool de corações usa a capacidade inicial e o fator do pool de cápsulas, porque `etapa2.json` só define `poolPolicy: grow-no-eviction` para corações.
4. O ID estável da cápsula de caixa usa `supply-01:0` (formato da T10). A ordenação "por ID estável" usa o `capsuleId` numérico crescente, que é a ordem de criação.
5. `medidas-canos.json` (343 kB) é importado inteiro no bundle para o emissor puro. Se o tamanho importar, o ARTIST pode gerar um arquivo só com os 48 anchors de `disparo/f00`.
6. A classe "fraco" de E001 vem da proveniência de `etapa1.json` (`inimigos/fraco/e001.md`) e está mapeada em `config.ts`. O designer pode pôr `class` no JSON.
7. Herdadas da T05 e ainda abertas: 'Mordida' e a janela de 5 s estão no código; não há pausa por blur no jogo (o WEB faz).

**Consumo medido:** `npm test` levou 1,3 s e o build 1,7 s. Tokens e custo: indisponível.

## Correção T11b — F-01/U39 (relógios em passos inteiros)

Idade de cápsulas e corações e o hold de E passaram a contar passos inteiros (`ageTicks`, `holdStart` em tick). Os segundos são derivados só na projeção: `CapsuleView/HeartView.remainingSeconds` = passos restantes ÷ 60, que o HUD repassa. Antes, a soma de 1500 × 1/60 dava 5,0000000000001386 s restantes, e o marcador de 5 s aparecia um passo depois. Agora 1500 passos = 5 exatos. A expiração cai exatamente nos passos 1800 (cápsula) e 1200 (coração). O progresso do hold vale k/30 exato, sem desvio no quadro do anel. Pausa, LOOT e morte continuam congelando, e a expiração continua vencendo a coleta no empate. Recarga e cura já confirmam por instante absoluto com tolerância e não tinham limiar divergente demonstrável, por isso ficaram como estavam.

## Relatório de entrega — T05 (histórico)

Entregou a lógica pura separada da renderização (mira, origem do disparo, dash, munição/recarga, dano/proteção, cura, cápsulas, IA de E001), a cena Phaser, o contrato v1 e o gancho de QA. Origem do tiro da Etapa 1: pés + mira × 16 (`/combat/fallbackMuzzle`), mantida só na fixture `stage: 1` e substituída por D-019 na Etapa 2. T05b: filtro de bordas de tecla (`keyEdges.ts`) contra o dash duplicado.
