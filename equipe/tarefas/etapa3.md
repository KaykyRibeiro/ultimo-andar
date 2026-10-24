# Etapa 3 — Ciclo

Fonte: `CONC/producao/01_roteiro_e_entregas.md` (Etapa 3: um mapa procedural, boss 1, morte, retorno, compra e venda).
Abreviação: `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.
Base: Etapas 1 e 2 concluídas (`equipe/tarefas/etapa1.md`, `etapa2.md`, relatórios em `qa/`). Já existem: combate, W001–W003 como instâncias, E001, troca com E, caixas, coração, expiração em passos inteiros.

Escopo da Etapa 3 (andar 1, ambiente AM01, boss B001):
- **Fluxo de estados** (`CONC/sistemas/01_fluxo_e_estados.md`): MENU → CABINE → ENTRADA → EXPLORACAO → BOSS → SAQUE → RETORNO → CABINE; MORTE e PAUSA como transições controladas; uma transição ativa por vez.
- **Mapa procedural** (`CONC/sistemas/07_procedural_ambientes_e_hordas.md`, `CONC/ambientes/am01.md`): semente raiz por tentativa e fluxos separados (layout, população, loot, loja); grafo conectado com entrada segura, rota obrigatória (3–5 salas no início) com ondas finitas, desvio de risco opcional e arena; salas autorais modulares; validação de conectividade, corredor seguro de 48 e alcance de coleta; até 20 tentativas e depois layout seguro pré-validado. Orçamento de horda do andar 1 (B=24+6f, simultâneos, antecipação de 0,9 s, nunca a menos de 96 do jogador). Perigo de AM01 (fios descobertos). Três caixas de 6 cápsulas na rota e recipiente de arma garantido do andar. Objetivo de sala.
- **Inimigos**: E001 e E002 (Morcego de Duto, `CONC/inimigos/fraco/e002.md`).
- **Boss B001 — Zelador das Chaves** (`CONC/bosses/b001.md`): arena, ataques A e B, fases 100–60% e 60–0%, reforços E001/E002 com limites, 2 caixas de 12 cápsulas liberadas por limiar de vida, recompensas. Barra de boss.
- **SAQUE e RETORNO**: derrota validada com o jogador vivo no mesmo passo; recompensa com ID único uma vez; 1 s antes de liberar interação; retornar confirma e liquida o andar.
- **Moedas** (`CONC/sistemas/04_inventario_municao_e_loot.md`, Loot adicional): 1 por inimigo fraco, 35 do boss; coleta física e expiração como a cápsula.
- **Cabine e comércio** (`CONC/sistemas/06_elevador_loja_e_bau.md`, `13_enigmas_e_comerciante.md`): O Ascensorista; abas preparar, comprar, vender; oferta de armas (só W001–W003 nesta etapa), pacotes de 18 cápsulas, frascos, curativo de bancada, uma atualização de estoque; venda; compra com três armas exige escolher substituição e só debita na confirmação; enigma do próximo ambiente antes de comprar; resumo antes de abrir a porta. Visita com ID estável. Sem baú, sem bancada de aprimoramento, sem peças corporais/utilitários/relíquias nesta etapa (registrar como recorte).
- **Morte**: tela com andar, boss, causa, maior contribuinte de dano nos últimos 5 s, seed, duração ativa, pontuação local e resumo da build; tentativa marcada como morta antes de oferecer nova; sem ressurreição.
- **Pontuação local** (`CONC/sistemas/11_pontuacao_e_estatisticas.md`): regra candidata, exibida como "neste dispositivo".
- **Persistência local** (`CONC/sistemas/10_persistencia_local.md`): `localStorage` com chaves versionadas `ultimoAndar.profile.v1`, `ultimoAndar.run.v1`, `ultimoAndar.backup.v1`; staging, validação de schema/versão/checksum, backup e troca; snapshot a cada 5 s em combate e após evento econômico; transações com ID e revisão; recarregar a página em qualquer estado não duplica recompensa, compra ou venda e não reinicia arena com vida cheia. Lista permitida de campos. Aba oculta pausa; contagem de 3 s ao voltar.
- **Depois do andar 1**: só existe B001 nesta etapa. O GAME_DESIGNER propõe o que acontece ao sair da cabine do andar 2 (por exemplo, tela "fim da fatia jogável" com resumo), sem inventar o B002.

Fora de escopo: andares 2–10 completos, outros ambientes e bosses, habilidades, XP aplicado, temperatura, escuro, baú, aprimoramento, equipamentos e relíquias, exportar/importar JSON (pode ser proposto para a Etapa 4), tutorial completo, monetização.

**Status: CONCLUÍDA em 2026-10-24.** T15–T22 + T20b concluídas; T21 dividida entre QA Codex (T21a, comércio e persistência, 27/27) e QA Claude (ciclo, boss, geração, UI e consolidação). Parecer APROVADO (`qa/etapa3-relatorio.md`): 131/131 e2e em 3 execuções, 276/276 unidade; conferido pelo gerente. Observações baixas O-01–O-04 em aberto.

## Divisão de arquivos (evita conflito)

| Dono | Arquivos |
|---|---|
| INFRA_COST_ENGINEER | `package.json`, lockfile, configs, `.gitignore`, `equipe/consumo.md`, `equipe/permissoes.md`, `tools/perf/**` |
| GAME_DESIGNER | `design/etapa3/**`, `src/data/etapa3.json` (outros `src/data/*.json` só se precisar corrigir; avisar) |
| GAME_ARTIST | `design/arte/**`, `assets/etapa3/**`, `tools/art/**` (sem quebrar `assets/etapa1/**` e `assets/etapa2/**`) |
| UI_UX_DESIGNER | `design/ui/**` |
| GAMEPLAY_ENGINEER | `src/game/**`, `src/shared/**`, `tests/unit/game/**` |
| WEB_BACKEND_DEVELOPER | `index.html`, `src/main.ts`, `src/ui/**`, `src/persist/**`, `tests/unit/ui/**`, `tests/unit/persist/**` |
| QA_TESTER | `tests/e2e/**`, `qa/**` |

Ninguém altera `CONC/`. Dependência npm nova = pedir ao gerente (INFRA instala). Contradições vão para `design/etapa3/contradicoes.md`.
Fronteira GAMEPLAY × WEB na persistência: GAMEPLAY expõe serializar/restaurar o estado da tentativa e as transações econômicas como funções puras e validadas (`src/game/**`, contrato em `src/shared/`); WEB implementa o armazenamento (`src/persist/**`: localStorage, staging, checksum, backup, versão, perfil) e a UI.

## Ondas
- Onda 1 (paralela): T15 DESIGNER, T16 ARTIST
- Onda 2: T17 UI_UX (após T15), T18 GAMEPLAY (após T15; usa T16 se pronto)
- Onda 3: T19 GAMEPLAY (após T18), T22 INFRA (após T18)
- Onda 4: T20 WEB (após T17 + T19)
- Onda 5: T21 QA (após T19 + T20). QA principal: Codex; substituto: Claude Opus 5.5 (D-017)

## Limites comuns
Orçamento conforme D-008 (assinaturas, sem API paga). Máx. 2 tentativas automáticas de correção; persistindo, encerrar como `failed` descrevendo o bloqueio. Não criar agentes. Não publicar. Não implementar monetização. Sem servidor, banco ou serviço externo. Relatório no formato de `AGENTS.md`.

---

### T15 — GAME_DESIGNER — Especificação executável do ciclo
- Objetivo: uma única fonte de números e regras da Etapa 3 para GAMEPLAY, UI, WEB e ARTE.
- Dependências: nenhuma.
- Ler: `CONC/sistemas/01_fluxo_e_estados.md`, `06_elevador_loja_e_bau.md`, `07_procedural_ambientes_e_hordas.md`, `08_dificuldade_e_balanceamento.md`, `10_persistencia_local.md`, `11_pontuacao_e_estatisticas.md`, `13_enigmas_e_comerciante.md`, `04_inventario_municao_e_loot.md` (moedas, caixas de boss), `CONC/ambientes/am01.md`, `CONC/bosses/b001.md`, `CONC/inimigos/fraco/e002.md`, `CONC/catalogos/02_inimigos.md`, `CONC/armas/w001.md` a `w003.md` (preço-base), `design/etapa2/spec-sobrevivencia.md`, `src/data/etapa1.json`, `src/data/etapa2.json`.
- Arquivos: `design/etapa3/spec-ciclo.md`, `design/etapa3/contradicoes.md`, `src/data/etapa3.json`.
- Fazer: máquina de estados com transições, gatilhos e o que é bloqueado em cada estado; gerador procedural (fluxos de semente, grafo, catálogo de salas modulares de AM01 com dimensões em tiles de 32, portas, mobília phaseable, colunas, fios, regras de validação, layout seguro de reserva); objetivos de sala permitidos no andar 1; orçamento de horda e distribuição em ondas; E002 completo (máquina de estados como E001); B001 completo (máquina de estados de A e B com tempos, áreas e danos, fases, reforços, caixas por limiar, vulnerabilidade, armadura, colisor e tamanho); moedas; recompensas e SAQUE; cabine (estoque determinístico por visita, preços do andar, compra, venda, troca com três armas, atualização, enigma); pontuação; conteúdo e limites da persistência (o que entra no snapshot, frequência, orçamento de 2 MiB, revisão e transações); proposta para o andar 2 sem B002.
- Critérios: todo valor do JSON cita a origem no spec; JSON válido; valor sem origem marcado "proposta-etapa3"; contradições e recortes registrados com proposta.

### T16 — GAME_ARTIST — Sprites do ciclo
- Objetivo: assets provisórios no formato final para andar 1, boss 1 e cabine.
- Dependências: nenhuma (se precisar de tamanho/colisor de B001 ou E002 antes da T15, proponha pelo guia e avise o gerente).
- Ler: `design/arte/guia-v0.md`, `design/arte/guia-etapa2.md`, `CONC/direcao/01_arte_e_animacao.md`, `CONC/ambientes/am01.md`, `CONC/bosses/b001.md`, `CONC/inimigos/fraco/e002.md`, `CONC/sistemas/06_elevador_loja_e_bau.md`.
- Arquivos: `design/arte/**`, `assets/etapa3/**`, `tools/art/**`.
- Fazer: gerador reprodutível (`tools/art/gerar-etapa3.mjs` + verificador) para: tiles de AM01 (carpete rompido, recepção, coluna baixa, parede, portas aberta/fechada/trancada, mobília phaseable com borda pontilhada, fios descobertos com aviso de 1 s e ativos), E002 (8 rumos, idle/voo/preparação/ataque/recuperação/morte), B001 (idle, locomoção 8 rumos, antecipação A e B com direção legível, execução, braço preso, recuperação, transição de fase, morte; chaves e portas falsas de B), moeda, recipiente de arma, interior da cabine/elevador com O Ascensorista atrás da grade e bancada, ícones de loja (pacote de cápsulas, frasco, curativo, atualização de estoque). Folha de contato.
- Critérios: gerador regenera tudo; verificador passa; atlas das Etapas 1 e 2 intactos; guia documenta nomes, tamanhos, pivôs e paleta de perigo.

### T17 — UI_UX_DESIGNER — Telas do ciclo
- Dependências: T15.
- Ler: `CONC/sistemas/09_ui_ux_e_acessibilidade.md`, `01_fluxo_e_estados.md`, `06_elevador_loja_e_bau.md`, `13_enigmas_e_comerciante.md`, `11_pontuacao_e_estatisticas.md`, `design/etapa3/spec-ciclo.md`, `design/ui/etapa1-hud.md`, `design/ui/etapa2-inventario.md`.
- Arquivos: `design/ui/etapa3-ciclo.md`.
- Fazer: wireframes e especificação de menu inicial (nova tentativa / continuar), cabine com abas preparar/comprar/vender, moedas e três armas em todas as abas, enigma antes da compra, compra com substituição, venda com confirmação, resumo antes de abrir a porta, centro superior com andar/ambiente/objetivo, barra de boss com divisões de fase e afinidade, prompts de SAQUE e confirmação de retorno, tela de morte completa, pausa por aba oculta com contagem de 3 s dispensável, aviso de falha ao salvar, transições. Campos e eventos novos do contrato. Navegação por teclado, foco visível, sem clique atravessando menus, prevenção de venda acidental. Critérios U43+.
- Critérios: cada elemento tem posição, conteúdo, estados e fonte de dados; contraste e formas além de cor.

### T18 — GAMEPLAY_ENGINEER — Fluxo, mapa procedural, E002 e boss B001
- Dependências: T15 (usar assets de T16 se presentes; senão primitivas com mesmo tamanho/pivô).
- Ler: `design/etapa3/spec-ciclo.md`, `src/data/etapa3.json`, `src/game/README.md`, `design/ui/etapa3-ciclo.md` se existir.
- Arquivos: `src/game/**`, `src/shared/**`, `tests/unit/game/**`.
- Fazer: máquina de estados de partida; fluxos de semente separados; gerador procedural com validação e layout de reserva; salas, portas, ondas finitas por orçamento, objetivo, fios de AM01; E002; B001 com fases, reforços e caixas por limiar; moedas; SAQUE com recompensa única; RETORNO até a CABINE (cena mínima da cabine; a loja vem na T19); MORTE com resumo e pontuação. Manter laboratório (`stage: 1`) e fixture da Etapa 2 (`stage: 2`) funcionando para os testes antigos. Comandos de QA novos (gerar com seed, ir para estado/sala, matar boss, setar vida do boss, listar mapa, validar mapa). Atualizar `src/game/README.md`.
- Critérios: typecheck, test e build passam; testes de unidade cobrem: mil sementes geram mapa conectado e válido (ou reserva) sem spawn a menos de 96 e com corredor seguro; mesma seed gera o mesmo mapa e população; orçamento de horda respeitado; B001 respeita preparação mínima, fases e limites de reforço (8 elegíveis); caixas destravam nos limiares; derrota do boss com jogador morto no mesmo passo não concede loot; recompensa de SAQUE é única; uma transição ativa por vez.

### T19 — GAMEPLAY_ENGINEER — Economia da cabine e snapshot da tentativa
- Dependências: T18.
- Ler: `design/etapa3/spec-ciclo.md` (cabine, persistência), `CONC/sistemas/06_elevador_loja_e_bau.md`, `CONC/sistemas/10_persistencia_local.md`.
- Arquivos: `src/game/**`, `src/shared/**`, `tests/unit/game/**`.
- Fazer: estoque determinístico por visita (ID estável), preços, compra, venda, troca com três armas com débito só na confirmação, atualização de estoque, curativo, frascos, pacotes de cápsulas; transações com ID e revisão crescente; enigma do próximo ambiente; serializar/restaurar a tentativa inteira (inclusive combate: inimigos, boss, fases, timers, projéteis, pickups, relógios de expiração e fluxos de semente) como funções puras com validação por lista permitida de campos e limites; contrato para o WEB.
- Critérios: typecheck, test e build passam; testes de unidade: recarregar a visita não renova estoque nem compras; transação repetida com o mesmo ID não aplica duas vezes; compra com inventário cheio só debita na confirmação; venda segue a fórmula; serializar → restaurar em cada estado (CABINE, EXPLORACAO no meio de onda, BOSS em A, B e transição, SAQUE, MORTE) produz estado equivalente e a simulação continua idêntica; snapshot inválido ou fora dos limites é recusado.

### T20 — WEB_BACKEND_DEVELOPER — Menus, cabine e persistência local
- Dependências: T17, T19.
- Ler: `design/ui/etapa3-ciclo.md`, contrato em `src/shared/`, `src/game/README.md`, `CONC/sistemas/10_persistencia_local.md`.
- Arquivos: `index.html`, `src/main.ts`, `src/ui/**`, `src/persist/**`, `tests/unit/ui/**`, `tests/unit/persist/**`.
- Fazer: menu inicial (nova tentativa / continuar), telas da cabine (preparar, comprar, vender), HUD do ciclo (andar/ambiente/objetivo, moedas, barra de boss), SAQUE/RETORNO, morte completa; armazenamento em `src/persist/` com chaves versionadas, staging, validação, checksum, backup e troca, recusa acima de 2 MiB com aviso, perfil com últimos 20 resumos e recordes por modo/versão; salvar a cada 5 s em combate e após evento econômico; pausa ao ocultar a aba com contagem de 3 s ao voltar. Leitura tolerante a falha (`try/catch`).
- Critérios: typecheck/test/build passam; recarregar a página em cada estado retoma sem duplicar compra, venda ou recompensa; dado corrompido cai no backup ou em nova tentativa com aviso, nunca quebra a página.

### T22 — INFRA_COST_ENGINEER — Medição de desempenho e tamanho de snapshot
- Dependências: T18.
- Ler: `CONC/producao/02_criterios_qa.md` (nota de desempenho), `CONC/sistemas/10_persistencia_local.md` (orçamentos), `src/game/README.md`.
- Arquivos: `tools/perf/**`, `equipe/consumo.md`, `package.json` (só para adicionar script `perf`).
- Fazer: script reprodutível (Playwright/Chromium headless) que roda seeds fixas no andar 1 e mede tempo de quadro (média, p95, p99), entidades, projéteis e, quando a T19 existir, tamanho do snapshot serializado; relatório em `tools/perf/README.md` com a máquina usada. Sem fixar FPS obrigatório (dispositivo-alvo ainda não definido pelo proprietário).
- Critérios: `npm run perf` roda e gera relatório; valores medidos registrados, sem estimativas apresentadas como medição.

### T21 — QA_TESTER — Verificação da Etapa 3
- Dependências: T19, T20.
- Ler: `CONC/producao/02_criterios_qa.md` (Geração, Loja, Persistência, Boss, Pontuação, Dash/porta), aceite de `CONC/sistemas/01`, `06`, `07`, `10`, `13`, `CONC/bosses/b001.md` (Produção e aceite), `design/etapa3/spec-ciclo.md`, `design/ui/etapa3-ciclo.md`, relatórios anteriores em `qa/`.
- Arquivos: `tests/e2e/**`, `qa/etapa3-relatorio.md`.
- Fazer: testes Playwright via `window.__ULTIMO_ANDAR__` e entradas reais: ciclo completo MENU→…→CABINE; lote de sementes sem mapa desconectado nem spawn no corredor único; dash em porta; B001 em todas as fases com antecipação e janela de resposta; reforços no limite; caixas por limiar; morte simultânea com boss; SAQUE único; comprar, vender e recarregar a página (mesma revisão, sem renovação); compra com inventário cheio; fechar/recarregar durante compra, combate, boss e morte (sem duplicação nem ressurreição); dado corrompido; aba oculta; critérios U43+. Regressão integral das Etapas 1 e 2. Relatório separando executado × apenas sugerido.
- Critérios: parecer final com evidência executada; suíte inteira estável em 3 execuções com `npm run test:e2e`.
