# Etapa 1 — Combate básico

Fonte: `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/producao/01_roteiro_e_entregas.md`
Escopo: personagem P07, mira 360°, 16 poses de tronco, dash, três armas (W001, W002, W003), arena fixa e um inimigo (E001).
Fim da etapa: build executável + critérios de aceite demonstrados pelo QA.

**Status: CONCLUÍDA em 2026-10-24.** T01–T07 + T05b concluídas. QA aprovado (`qa/etapa1-relatorio.md`): 46/46 e2e, 103/103 unidade, conferido pelo gerente.
Abreviação: `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.

## Divisão de arquivos (evita conflito)

| Dono | Arquivos |
|---|---|
| INFRA_COST_ENGINEER | `package.json`, lockfile, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`, `equipe/consumo.md`, `equipe/permissoes.md` |
| GAME_DESIGNER | `design/etapa1/**`, `src/data/etapa1.json` |
| GAME_ARTIST | `design/arte/**`, `assets/etapa1/**`, `tools/art/**` |
| UI_UX_DESIGNER | `design/ui/**` |
| GAMEPLAY_ENGINEER | `src/game/**`, `src/shared/**`, `tests/unit/game/**` |
| WEB_BACKEND_DEVELOPER | `index.html`, `src/main.ts`, `src/ui/**`, `tests/unit/ui/**` |
| QA_TESTER | `tests/e2e/**`, `qa/**` |

Ninguém altera `CONC/`. Dependência npm nova = pedir ao gerente (INFRA instala).

## Ondas
- Onda 1 (paralela): T01 INFRA, T02 DESIGNER, T03 ARTIST
- Onda 2: T04 UI_UX (após T02), T05 GAMEPLAY (após T01 + T02)
- Onda 3: T06 WEB (após T04 + T05)
- Onda 4: T07 QA (após T05 + T06)

## Limites comuns
Orçamento conforme D-008 (assinaturas, sem API paga). Máx. 2 tentativas automáticas de correção; persistindo, encerrar como `failed` descrevendo o bloqueio. Não criar agentes. Não publicar. Relatório no formato de `AGENTS.md`.

---

### T01 — INFRA_COST_ENGINEER — Fundação do projeto e registro de consumo
- Objetivo: esqueleto executável para a equipe trabalhar sem conflito.
- Dependências: nenhuma.
- Arquivos: os da tabela (INFRA) + pastas com `.gitkeep`: `src/game`, `src/shared`, `src/ui`, `src/data`, `assets`, `tests/unit`, `tests/e2e`, `design`, `qa`, `tools`. Criar stubs mínimos `index.html` e `src/main.ts` (Phaser.Game vazio 640×360, pixelArt, escala inteira); depois disso passam ao WEB.
- Fazer: Vite + TypeScript estrito + Phaser 3 + Vitest + Playwright (chromium) + `pngjs` (devDependency, para o artista gerar PNG). Scripts: `dev`, `build`, `preview`, `test`, `test:e2e`, `typecheck`. `equipe/consumo.md`: tabela por tarefa/agente/modelo (tokens, duração, tentativas) — só valores medidos, "indisponível" quando não houver. `equipe/permissoes.md`: proposta de restrição de permissões por agente (Codex em YOLO, Claude em auto) e quais limites o Orca consegue ou não impor.
- Critérios: `npm install`, `npm run typecheck`, `npm run build` e `npm test` (com `--passWithNoTests`) sem erro; `npx playwright install chromium` concluído.
- Entrega: arquivos + saída resumida dos comandos.

### T02 — GAME_DESIGNER — Especificação executável da Etapa 1
- Objetivo: uma única fonte de números e regras para o GAMEPLAY implementar.
- Dependências: nenhuma.
- Ler: `CONC/personagem/01_passageira_07.md`, `CONC/sistemas/02_combate_mira_e_dash.md`, `CONC/direcao/01_arte_e_animacao.md` (seção Mira), `CONC/armas/w001.md` a `w003.md`, `CONC/inimigos/fraco/e001.md`, `CONC/sistemas/04_inventario_municao_e_loot.md` (só munição/cápsula).
- Arquivos: `design/etapa1/spec-combate.md`, `design/etapa1/contradicoes.md`, `src/data/etapa1.json`.
- Fazer: JSON com P07 (vida, velocidade, colisor, dash, invulnerabilidade, proteção pós-dano, coleta, frascos), W001–W003 (dano, intervalo, carregador, reserva, recarga, alcance, assinatura: perfuração 60% no W002, 6 pellets em 50° no W003), E001 (vida, dano, velocidade, percepção, telegráfico 0,55 s, recuperação, intervalo), mira (16 setores, histerese 2°, raio morto 8), arena fixa (dimensões em tiles de 32, paredes estruturais, 2+ objetos phaseable, 1 fosso, spawns de E001 e regra de ondas para teste). Comportamento de E001 como máquina de estados. Conflitos encontrados vão para `contradicoes.md` com proposta, sem resolver silenciosamente.
- Critérios: todo valor do JSON cita o arquivo de origem no spec; JSON válido; valor sem origem marcado como "proposta-etapa1".

### T03 — GAME_ARTIST — Guia visual v0 e sprites provisórios da Etapa 1
- Objetivo: assets legíveis no formato final (tamanho, pivô, atlas) para testar já com 16 orientações; arte final vem depois.
- Dependências: nenhuma (usa `pngjs` de T01; se ainda não instalado, escrever o script e gerar quando estiver).
- Ler: `CONC/direcao/01_arte_e_animacao.md`, `CONC/personagem/01_passageira_07.md` (Identidade), `CONC/inimigos/fraco/e001.md` (aparência), `CONC/armas/w001.md` a `w003.md` (aparência).
- Arquivos: `design/arte/guia-v0.md`, `assets/etapa1/**`, `tools/art/**`.
- Fazer: script Node reprodutível `tools/art/gerar-etapa1.mjs` que gera PNG + atlas JSON Hash (Phaser): P07 tronco 16 orientações × (idle, disparo) e pernas 8 rumos × (parado, locomoção 8 quadros), quadros 48×64, pivô nos pés e ponto da mão dianteira por orientação no JSON; E001 32×32, 8 rumos, idle/move/preparação/ataque/morte; projétil aliado; cápsula de munição; ícones W001–W003; tiles 32×32 (chão, parede estrutural, mesa phaseable, caixa phaseable, fosso). Paleta do guia (jogador amarelo/ciano, perigo laranja com borda escura). Tudo autoral gerado pelo script.
- Critérios: `node tools/art/gerar-etapa1.mjs` regenera tudo; orientações do tronco distinguíveis (rosto/costas/lados); atlas carrega no Phaser; guia documenta paleta, escala, pivôs e nomes dos quadros.

### T04 — UI_UX_DESIGNER — HUD e controles da Etapa 1
- Dependências: T02.
- Ler: `CONC/sistemas/09_ui_ux_e_acessibilidade.md`, `CONC/sistemas/02_combate_mira_e_dash.md` (Entrada), `design/etapa1/spec-combate.md`.
- Arquivos: `design/ui/etapa1-hud.md`.
- Fazer: wireframe ASCII e especificação do HUD (vida, frascos, 2 cargas de dash, 3 armas com tecla/carregador+reserva/recarga, aviso de munição baixa perto do personagem sem cobrir a mira), cursor de mira, pausa (Esc), tela de morte com "tentar novamente", mapa de controles, lista de campos/eventos que o HUD recebe do jogo, critérios de usabilidade testáveis.
- Critérios: cada elemento tem posição, conteúdo, estados e fonte de dados; contraste e formas além de cor especificados.

### T05 — GAMEPLAY_ENGINEER — Implementação do combate básico
- Dependências: T01, T02 (usar assets de T03 se presentes; senão primitivas com mesmo tamanho/pivô).
- Ler: `design/etapa1/spec-combate.md`, `src/data/etapa1.json`, `CONC/sistemas/02_combate_mira_e_dash.md`, `design/arte/guia-v0.md` e `design/ui/etapa1-hud.md` se existirem.
- Arquivos: `src/game/**`, `src/shared/**`, `tests/unit/game/**`.
- Fazer: lógica separada da renderização (módulos puros: setor de mira com histerese, origem do disparo com teste de parede, dash com varredura de trajeto e phaseable, munição/recarga interrompível, dano e proteção pós-dano, IA de E001). Cena Phaser com arena fixa, P07 (pernas 8 + tronco 16), W001–W003 com 1/2/3 e rolagem, R recarrega, Espaço dash, Q cura, cápsulas físicas por morte, ondas de E001, morte do jogador. Pools de projéteis/inimigos. Semente fixa para spawns. Exportar em `src/shared/` o contrato tipado de estado/eventos para o HUD e um gancho `window.__ULTIMO_ANDAR__` (estado legível, seed, comandos de teste) para o QA. Exportar função `startGame(parent)` que o WEB chama em `src/main.ts`.
- Critérios: `npm run typecheck`, `npm test` e `npm run build` passam; testes de unidade cobrem 16 setores + histerese, raio morto, tiro colado em parede não atravessa, dash não cruza parede/fosso e atravessa mesa só com destino livre, recarga interrompida não cria munição, 1 cápsula por morte.

### T06 — WEB_BACKEND_DEVELOPER — Página, HUD e menus
- Dependências: T04, T05.
- Ler: `design/ui/etapa1-hud.md`, contrato em `src/shared/`.
- Arquivos: `index.html`, `src/main.ts`, `src/ui/**`, `tests/unit/ui/**`.
- Fazer: página com canvas em escala inteira, HUD em camada separada (DOM) consumindo o contrato, pausa com Esc, tela de morte com reinício, configurações mínimas (volume placeholder, redução de tremor/flash como flags), foco visível e navegação por teclado nos menus, sem clique atravessando menus.
- Critérios: typecheck/test/build passam; HUD reflete troca de arma, munição, recarga, dash e vida em tempo real.

### T07 — QA_TESTER — Verificação da Etapa 1
- Dependências: T05, T06.
- Ler: `CONC/producao/02_criterios_qa.md` (Mira, Disparo, Dash, Munição, Loot), critérios das fichas W001–W003, E001, P07, `design/etapa1/spec-combate.md`.
- Arquivos: `tests/e2e/**`, `qa/etapa1-relatorio.md`.
- Fazer: testes Playwright via `window.__ULTIMO_ANDAR__`: 8 movimentos × 16 rumos de mira, tiro colado em parede em 16 rumos, dash em mesa/parede/fosso, consumo e conservação de munição em troca e recarga interrompida, cápsula por morte, morte durante dash. Relatório separando executado × apenas sugerido, com passos, esperado, observado, gravidade.
- Critérios: parecer final (aprovado / reprovado com falhas) baseado em evidência executada.
