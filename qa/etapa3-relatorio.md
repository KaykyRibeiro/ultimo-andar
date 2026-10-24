# T21 — Verificação da Etapa 3 (relatório consolidado)

Estado: **CONSOLIDADO** (T21a + T21b, 3 execuções finais da suíte inteira).

## Parecer final

**APROVADO, com observações de baixa gravidade (O-01 a O-04).**

- A suíte inteira de e2e (Etapas 1, 2 e 3, 131 testes) passou 131/131 em 3 execuções consecutivas com `npm run test:e2e`.
- typecheck: 0 erros. Unidade: 276/276.
- Nenhuma falha de produto bloqueante. Os critérios de maior risco têm evidência executada: ciclo completo, sementes, B001, morte simultânea, SAQUE único, compra/venda/recarga sem duplicar, recarga em combate/boss/morte, dado corrompido, aba oculta e regressão das Etapas 1–2.
- O-01 é uma decisão de design pendente, não um defeito confirmado.

Divisão desde a retomada:
- **T21b (Claude):** ciclo completo, geração/sementes, B001, morte, dash em porta, regressão das Etapas 1–2, U55–U62, U69–U72 e este relatório.
- **T21a (Codex):** comércio e persistência, U43–U54 e U63–U68, nos arquivos `cycle-commerce-t21.spec.ts` e `cycle-persistence-t21.spec.ts`.

Build testado: `npm run build && npm run preview` (webServer do Playwright), Chromium Desktop, `/?stage=3&autopause=0`. Nenhum arquivo de `src/` foi alterado.

## Evidência executada até agora (T21b)

| Comando | Resultado |
|---|---|
| `npm run typecheck` | 0 erros |
| `npm test` (vitest) | 21 arquivos, 276 testes passaram |
| `npx playwright test` (suíte inteira, linha de base antes de qualquer ajuste) | 102 passaram e 10 falharam. Destas, 5 eram artefato de execução (H-01) e 5 eram bugs de teste nas specs T21 herdadas, corrigidos (H-02) |
| `cycle-t21.spec.ts` + `etapa3-t21b.spec.ts`, 2 execuções | 22/22 e 22/22 |
| `npm run test:e2e` final 1 | 131 passaram, 0 falharam (2,4 min); `qa/etapa3-final1.log` |
| `npm run test:e2e` final 2 | 131 passaram, 0 falharam (2,5 min); `qa/etapa3-final2.log` |
| `npm run test:e2e` final 3 | 131 passaram, 0 falharam (2,5 min); `qa/etapa3-final3.log` |

## Matriz T21b → testes executados

| Critério | Teste | Esperado | Observado |
|---|---|---|---|
| Ciclo MENU→CABINE→ENTRADA→R1→R2→terminal→BOSS→SAQUE→RETORNO→cabine 2→FIM_FATIA, por UI e E reais | `cycle-t21` › ciclo | Uma `floorSettled`, uma `mapGenerated`, prévia somente leitura, `settlementPoints` 100, painel FIM DA FATIA | Passou |
| 1000 sementes (`generateMap`) | `cycle-t21` › 1000 sementes | Grafo conectado (5 salas, 8 arestas), orçamento 30, 30 IDs únicos, onda ≤ 6, 32 variantes, determinismo. Reserva depois de 20 rejeições; reserva corrompida recusa | Passou |
| Lote: 200 sementes geradas + 25 sementes jogadas (R1/R2/O1) | `etapa3-t21b` › lote | `validateMap` com todos os checks verdes. 750 materializações reais com P07 se movendo pela cruz: nenhuma a < 96, nenhuma na cruz segura (1,4,18,3)/(9,1,3,9), todos os encontros terminam | Passou (750/750; distância mínima registrada no anexo) |
| Spawns R1 com aviso de 0,9 s | `cycle-t21` › spawns | Aviso ≥ 54 passos, ≤ 6 simultâneos, 12 IDs, sala não renova ao reentrar | Passou |
| Dash em porta | `cycle-t21` › dash | Trancada barra o trajeto; aberta atravessa sem trocar de sala | Passou |
| B001: padrão de fases e tempos | `cycle-t21` › fases | A,A,B / alternância na fase 2; 54/60/60/≥72/72/120→108 passos; transição só depois do compromisso | Passou |
| B001 A: antecipação e janela de resposta | `etapa3-t21b` › A | Ficar no cone: 10 exatamente 54 passos (0,9 s) depois do início do aviso, mais o pulso de resíduo de 2,5. Sair lateralmente durante o aviso: 0 de dano. Armadura 10 no aviso (dano 18,18) e 0 no braço/recuperação (dano 20) | Passou |
| B001 B: antecipação e janela de resposta | `etapa3-t21b` › B | THROW 60 passos (1 s) depois do aviso; na linha, 12,5 uma vez; fora da linha, 0; 2 portas falsas; caminhada atravessa porta falsa | Passou |
| Reforços no limite / caixas por limiar | `cycle-t21` › reforços | ≤ 4 simultâneos, 8 vitalícios; caixa travada em 141 e destravada em 140 uma única vez; 12 cápsulas | Passou |
| Morte simultânea com o boss | `etapa3-t21b` › morte simultânea | Busca por restauração de snapshot até achar o disparo cuja morte do boss cai no mesmo passo da morte do P07 (fio do miolo). Resultado: `bossDefeated{playerAlive:false, rewarded:false}`, MORTE, `rewardIds` vazio, sem cápsula/moeda 35/pontos do boss, `bossDefeatedSameStep`. Recarregar → menu `terminal`, sem Continuar | Passou |
| SAQUE único / moedas / pontuação | `cycle-t21` › SAQUE | 1 `rewardId`, 200 pts; moeda 35 só depois de 1 s; reload conserva tudo | Passou |
| Fechar/recarregar em combate e no boss **sem saveNow** | `etapa3-t21b` › gravação periódica ×2 | Laço real: commit periódico com a vida 37 em ≤ 8 s. Fechar a aba e abrir outra: Continuar primeiro e com foco (U43); restaura pausado, vida 37, vida do boss igual | Passou (EXPLORACAO e BOSS) |
| U51 (trava 0,6 s) | `etapa3-t21b` › U51 | Vender acionado < 0,6 s depois de abrir: ignorado. Enter com repeat: ignorado. Enter novo: vende. Título com o nome, botão com 14 | Passou |
| U55 | `etapa3-t21b` › U55 | Botão do mouse em grade sobre pausa, contagem e diálogo da arena: sem tiro, dash, movimento ou munição gasta. Botão segurado ao retomar (Esc/Enter) é ignorado | Passou |
| U57 / U58 | `etapa3-t21b` › U57/U58 | `ANDAR 1 · SAGUÃO ESQUECIDO`; R0 `Siga para a porta ▶`; `Portas trancadas — prepare-se` → `ONDA 1/2 · k restantes` → `Sala limpa…`; terminal e `Energia restaurada…`. Porta trancada, terminal antes das ondas e recipiente: `⊘`, sem `(E)` | Passou |
| U59 | `etapa3-t21b` › U59 | Foco em `Ainda não`; E segurado + repeat por 1 s não confirma; E novo entra no BOSS | Passou |
| U60 / U61 | `etapa3-t21b` › U60/U61 | Preenchimento = vida/400 (300, 241, 200); ▼ → ▽ ao cruzar 240; FASE 2; `◇ ABERTA` exatamente quando a armadura é 0; sempre 1 `role=meter`, mesmo com reforços | Passou |
| U62 | `etapa3-t21b` › U62 | `Aguarde…` (objetivo e elevador) por 60 passos, depois `(E) Voltar à cabine`; diálogo com foco em `Ficar` e aviso do chão | Passou |
| U69 | `etapa3-t21b` › U69 | Durante o véu de ENTRADA e de RETORNO, Esc/E/Enter/clique não pausam nem transacionam; transições exatas `ENTRADA→EXPLORACAO` e `RETORNO→CABINE`; uma `floorSettled` | Passou |
| U70 | `etapa3-t21b` › U70 | Todo texto visível da cabine (3 abas), da barra do boss e da morte com contraste ≥ 4,5:1 contra o fundo efetivo (cálculo WCAG no DOM) | Passou (razões no anexo `u70-contraste.json`) |
| U71 | `etapa3-t21b` › U71 | Com `reduceFlashes`, barra do boss (com pulso de fase) e contagem com ≤ 3 alternâncias de opacidade em 1 s | Passou |
| Regressão das Etapas 1 e 2 | specs `ammo`…`wall-shooting`, `criterios-t07`, `survival*-t13`, `shot-origin-t13`, `reverification-t13b` | Inalteradas | Passaram na linha de base (as falhas `survival-t13` daquela execução eram H-01; passaram de novo isoladas). Confirmadas nas 3 execuções finais (131/131) |

## T21a (Codex) — comércio e persistência (resumo de `qa/etapa3-t21a.md`)

- 27 casos (13 de comércio/menu e 14 de persistência), com 27/27 nas duas execuções finais dele e nas 3 execuções finais da suíte inteira acima.
- Cobertura:
  - U43–U54 e U63–U68: menu, pista antes da compra, preços, abas, recarregar na cabine com a mesma revisão e sem renovação, ACK atrasado, compra com inventário cheio (débito só na confirmação), venda com trava, pacote que não cabe, refresh;
  - idempotência de txId e revisão;
  - recarregar/fechar durante a compra pendente;
  - recarregar em combate, A, B, transição e SAQUE;
  - active corrompido → backup; ambos corrompidos → sem Continuar;
  - versão incompatível; staging nunca promovido;
  - morte persistida com marcador terminal, falha de gravação na morte, Storage negado, aba oculta com contagem e snapshot fora da lista/tamanho.
- Parecer parcial dele: aprovado no recorte. Observação O-03 (abaixo) é compartilhada.
- Harness: uma execução intermediária dele falhou por relógio real na trava de venda e foi ajustada; esta T21b teve a mesma classe de problema em U51 (medição a partir da abertura do diálogo).

## Achados

### H-01 — Harness: execuções paralelas compartilhando `qa/test-results` (sem gravidade para o jogo)
- Passos: rodar uma segunda instância do Playwright enquanto a suíte roda.
- Observado: `ENOENT` em `.playwright-artifacts-*`, falhando 4 testes de `survival-t13` e 1 de `survival-ui-t13`.
- Resolução: rodar sondagens com `--output` separado. Isoladas, as 5 passam. **Recomendação ao gerente:** QA paralelo (T21a × T21b) nunca deve usar o mesmo `outputDir`.

### H-02 — 5 bugs nas specs T21 herdadas (corrigidos antes da divisão; hoje os arquivos são da T21a)
- Clique em linha `aria-disabled` esperava o timeout (U45/U48, U53).
- Caixa de texto: "sem arma" × "Sem arma".
- U47 lia `acquisitionOrigin`/`priceActuallyPaid` do `WeaponView`, que não tem esses campos; passou a ler `visit.sellQuotes`.
- U43/U63 exigia `terminal` onde o runStore documenta `corrupt` (ver O-03).
- Depois disso: 23/23 isoladas. Avisado ao gerente.

### O-01 — Tiro que mata B001 no passo em que o golpe A acerta vira vitória (sondagem executada; gravidade baixa, decisão de design)
- Passos:
  1. B001 com 1 de vida e P07 com 10, no cone.
  2. Disparo de W001 cronometrado (busca por restauração de snapshot) para atingir no mesmo passo de `SWING_A`.
- Observado: `updateProjectiles` roda antes de `updateBoss`. O boss morre, o golpe daquele passo não é aplicado, e o resultado é `bossDefeated{rewarded:true}` → SAQUE. Com o fio ou com a mordida de um reforço no mesmo passo, a morte é simultânea e não há recompensa (testado).
- Spec: "Morte prevalece… limpar ataque sem gerar efeito novo" × "Todo dano já comprometido do mesmo passo é resolvido antes de validar sobrevivência". Não está definido se o golpe que começa naquele passo conta como "comprometido". **Proposta ao GAME_DESIGNER:** decidir e registrar em `design/etapa3/contradicoes.md`.

### O-02 — `completeRoom('R2')` (gancho de QA) não libera a arena (gravidade baixa, só fixture)
- Observado: `objectiveComplete` e `terminal.used` ficam verdadeiros, mas a porta A1 continua recusando (`doorRejected: arena-unavailable` / `objective-pending`). Pela rota real (ondas + terminal com E), a arena libera; os testes usam a rota real.

### O-03 — Menu com active ilegível e backup vivo bloqueado por marcador mostra `corrupt` (gravidade baixa, UX; escopo T21a)
- Não há ressurreição: Continuar fica ausente. Mas a linha diz "não há cópia válida" e não oferece "Ver última tentativa", embora o marcador identifique a tentativa terminal.

### O-04 — Esc com transição pendente retida por `setAutoAckTransitions(false)` abre a pausa (gravidade baixa, só QA)
- No fluxo real, com o véu e o ACK automático, U69 passa: nada muda. Registrado porque a regra "uma transição por vez / sem comando" não cobre explicitamente uma pausa sobre uma transição pendente.

## Apenas sugerido (não executado)

- U72: sessão moderada com 3 pessoas (playtest manual).
- U56: navegação só por teclado em todas as telas, com captura do contorno de foco. Há cobertura parcial em U43/U51/U59/U62 (foco inicial). Falta percorrer cada tela.
- U70 em escala de cinza: só o cálculo de contraste foi executado; não houve captura.
- B001 no escalonamento de controle (25%/3 s): nenhuma fixture aplica controle nesta fatia.
- Firefox/WebKit e desempenho (T22 mede).

## Arquivos (T21b)

- `tests/e2e/etapa3-t21b.spec.ts`: novo, 15 testes.
- `tests/e2e/cycle-t21.spec.ts` e `tests/e2e/cycle-helpers.ts`: revisados, sem mudança de assinatura.
- `qa/etapa3-relatorio.md`: este relatório.
- `qa/etapa3-final1.log`, `qa/etapa3-final2.log`, `qa/etapa3-final3.log`: saídas das 3 execuções finais.

## Pendências

- O-01: decisão do GAME_DESIGNER sobre a ordem projétil × golpe no mesmo passo.
- O-02 e O-04: ajustes de fixture/QA (GAMEPLAY), opcionais.
- O-03: texto do menu (WEB), opcional.
- Itens de "Apenas sugerido".

## Consumo medido

- Suíte e2e: 145, 153 e 149 s de parede nas 3 execuções finais.
- `etapa3-t21b.spec.ts` isolada: ~48 s.
- Tokens e custo: indisponível.
