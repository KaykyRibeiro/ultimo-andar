# Etapa 2 — Sobrevivência

Fonte: `CONC/producao/01_roteiro_e_entregas.md` (Etapa 2: cápsulas físicas, cura, inventário, troca e UI).
Abreviação: `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.
Base: Etapa 1 concluída (`equipe/tarefas/etapa1.md`, `qa/etapa1-relatorio.md`). Já existem: cápsula por morte, recarga, cura com Q e frascos, troca 1/2/3 e rolagem.

Escopo da Etapa 2 (o que falta, conforme `CONC/sistemas/04_inventario_municao_e_loot.md` e `09_ui_ux_e_acessibilidade.md`):
- **Instâncias de arma**: ID, família, elemento, raridade, aprimoramento, afixos (lista, pode ser vazia), carregador e reserva. Selecionar arma vazia não concede carga.
- **Arma no chão**: mostra nome, classe, elemento e comando. Com espaço livre, E recolhe. Com três armas, E abre a comparação e manter E por 0,5 s confirma; a arma nova ocupa o espaço da selecionada. A arma largada fica no mundo com munição e afixos preservados; pegá-la de novo não restaura nada. A comparação não pausa o jogo.
- **Início normal com só W001** (P07). As outras armas aparecem no chão da arena. O modo laboratório (`labLoadout`) continua disponível para testes.
- **Caixas de suprimento**: três caixas de seis cápsulas na arena, abertas manualmente com E, de uso único. Espalham cápsulas físicas, sem crédito automático.
- **Coração**: 10 de vida, chance de queda de 4% em inimigo fraco, coleta instantânea por proximidade só com vida faltando, expira em 20 s.
- **Expiração**: cápsula expira após 30 s de combate ativo, coração após 20 s. A contagem para na pausa e no estado LOOT.
- **Garantia de cápsula**: nenhuma cápsula elegível pode sumir por falta de espaço no pool (corrige a observação O-01 da Etapa 1). Nenhum caminho pode gerar carga ilimitada.
- **UI**: rótulo de arma no chão, painel de comparação (dano por ativação, intervalo, custo por carga, área, reserva, efeitos; sem um único número de DPS), progresso do E segurado, aviso de "reserva cheia, troque de arma", caixa, coração, frascos.

Fora de escopo (Etapa 3 em diante): moedas, ímã, loja, venda, baú, persistência de sessão entre recargas da página, boss, mapa procedural, tutorial. Configurações do jogador podem passar a persistir em `localStorage` (preferência local, não estado de partida).

**Status: CONCLUÍDA em 2026-10-24.** T08–T13 + T11b, T13b e T14 concluídas. QA Codex aprovou na T13b (`qa/etapa2-relatorio.md`): 82/82 e2e em 3 baterias, 164/164 unidade; conferido pelo gerente com `npm run test:e2e` (82/82, 4 workers).

## Divisão de arquivos (evita conflito)

| Dono | Arquivos |
|---|---|
| INFRA_COST_ENGINEER | `package.json`, lockfile, configs, `.gitignore`, `equipe/consumo.md`, `equipe/permissoes.md` |
| GAME_DESIGNER | `design/etapa2/**`, `src/data/etapa2.json` (e `src/data/etapa1.json` só se precisar corrigir; avisar) |
| GAME_ARTIST | `design/arte/**`, `assets/etapa2/**`, `tools/art/**` (sem quebrar `assets/etapa1/**`) |
| UI_UX_DESIGNER | `design/ui/**` |
| GAMEPLAY_ENGINEER | `src/game/**`, `src/shared/**`, `tests/unit/game/**` |
| WEB_BACKEND_DEVELOPER | `index.html`, `src/main.ts`, `src/ui/**`, `tests/unit/ui/**` |
| QA_TESTER | `tests/e2e/**`, `qa/**` |

Ninguém altera `CONC/`. Dependência npm nova = pedir ao gerente (INFRA instala). Contradições vão para `design/etapa2/contradicoes.md`.

## Ondas
- Onda 1 (paralela): T08 DESIGNER, T09 ARTIST
- Onda 2: T10 UI_UX (após T08), T11 GAMEPLAY (após T08; usa T09 se pronto)
- Onda 3: T12 WEB (após T10 + T11)
- Onda 4: T13 QA (após T11 + T12). QA principal: Codex; substituto: Claude Opus 5.5 (D-017)

## Limites comuns
Orçamento conforme D-008 (assinaturas, sem API paga). Máx. 2 tentativas automáticas de correção; persistindo, encerrar como `failed` descrevendo o bloqueio. Não criar agentes. Não publicar. Não implementar monetização. Relatório no formato de `AGENTS.md`.

---

### T08 — GAME_DESIGNER — Especificação executável da sobrevivência
- Objetivo: uma única fonte de números e regras da Etapa 2 para GAMEPLAY e UI.
- Dependências: nenhuma.
- Ler: `CONC/sistemas/04_inventario_municao_e_loot.md`, `CONC/sistemas/14_catalogo_de_armas_e_afixos.md` (só o modelo de instância, raridade e afixos), `CONC/sistemas/09_ui_ux_e_acessibilidade.md` (Interação e comparação), `CONC/sistemas/01_fluxo_e_estados.md` (estados LOOT/pausa), `CONC/personagem/01_passageira_07.md` (início, frascos, coleta), `CONC/armas/w001.md` a `w003.md`, `design/etapa1/spec-combate.md`, `src/data/etapa1.json`, `qa/etapa1-relatorio.md` (O-01, O-02).
- Arquivos: `design/etapa2/spec-sobrevivencia.md`, `design/etapa2/contradicoes.md`, `src/data/etapa2.json`.
- Fazer: modelo de instância de arma (campos, valores para W001–W003 nesta etapa, raridade "comum" e afixos vazios se a concepção não der outros); regras de recolher, comparar, confirmar com E segurado 0,5 s, largar e ocupação do espaço; campos da comparação; caixa de suprimento (quantidade, cápsulas, espalhamento, raio de interação, uso único); coração (vida, chance, raio, expiração); expiração de cápsula; política de pool sem perda de cápsula elegível; arena da Etapa 2 (pode reutilizar a da Etapa 1) com posições de 2 armas no chão (W002, W003 com munição parcial definida) e 3 caixas; raio e prioridade de interação quando há vários alvos perto; o que acontece com E durante dash, cura, recarga e morte. Proponha também a solução definitiva de D-014 (origem do tiro), combinando com o GAME_ARTIST pelo gerente se precisar de dado de arte.
- Critérios: todo valor do JSON cita o arquivo de origem no spec; JSON válido; valor sem origem marcado como "proposta-etapa2"; contradições registradas com proposta.

### T09 — GAME_ARTIST — Sprites da sobrevivência
- Objetivo: assets provisórios no formato final para a Etapa 2.
- Dependências: nenhuma.
- Ler: `design/arte/guia-v0.md`, `CONC/direcao/01_arte_e_animacao.md`, `CONC/armas/w001.md` a `w003.md` (aparência), `CONC/sistemas/04_inventario_municao_e_loot.md`.
- Arquivos: `design/arte/**`, `assets/etapa2/**`, `tools/art/**`.
- Fazer: estender o gerador (script novo `tools/art/gerar-etapa2.mjs` ou opção no atual, reprodutível) para: W001–W003 no chão (sprite de mundo legível, com brilho/contorno de "recolhível"), caixa de suprimento (fechada, abrindo, aberta/vazia), coração (com piscar de expiração), indicador de interação (tecla E) e anel de progresso de 0,5 s, moldura de raridade comum para ícones, e tronco de P07 empunhando W002 e W003 (hoje todas usam W001), mantendo pivôs e nomes do atlas da Etapa 1. Medir e documentar no guia, para cada orientação, onde fica o cano em relação aos pés e a um "ombro lógico", como dado para a decisão D-014.
- Critérios: `node` do gerador regenera tudo; verificador atualizado passa; `assets/etapa1/**` continua carregando igual; guia documenta nomes, tamanhos e pivôs novos; folha de contato da Etapa 2.

### T10 — UI_UX_DESIGNER — HUD e interação da sobrevivência
- Dependências: T08.
- Ler: `CONC/sistemas/09_ui_ux_e_acessibilidade.md`, `design/etapa2/spec-sobrevivencia.md`, `design/ui/etapa1-hud.md`.
- Arquivos: `design/ui/etapa2-inventario.md`.
- Fazer: wireframe e especificação do rótulo de arma no chão, painel de comparação (arma atual × arma do chão, campos do spec, sem número único de DPS), progresso do E segurado, prompts de caixa e de recolher, aviso de reserva cheia, indicação de coração e de expiração de pickups, mudanças no HUD (armas com raridade/elemento, espaço vazio). Lista de campos novos no `HudSnapshot` e eventos novos. Comparação não pausa; nada cobre a mira; navegação por teclado; critérios de usabilidade testáveis (U21+).
- Critérios: cada elemento tem posição, conteúdo, estados e fonte de dados; contraste e formas além de cor.

### T11 — GAMEPLAY_ENGINEER — Implementação da sobrevivência
- Dependências: T08 (usar assets de T09 se presentes; senão primitivas com mesmo tamanho/pivô).
- Ler: `design/etapa2/spec-sobrevivencia.md`, `src/data/etapa2.json`, `design/ui/etapa2-inventario.md` se existir, `src/game/README.md`.
- Arquivos: `src/game/**`, `src/shared/**`, `tests/unit/game/**`.
- Fazer: instâncias de arma, armas no chão, recolher/comparar/trocar com E (segurar 0,5 s), largar preservando munição; caixas; coração; expirações com pausa e LOOT; pool sem perda de cápsula elegível; início normal só com W001 e laboratório preservado; contrato (`HudSnapshot`, `GameEvent`, `GameSnapshot`) estendido sem quebrar nomes já consumidos pelo WEB; comandos de QA novos (`spawnWeapon`, `spawnCrate`, `spawnHeart`, `interact`, `setInteractHeld`, avançar tempo etc.). Atualizar `src/game/README.md`.
- Critérios: `npm run typecheck`, `npm test` e `npm run build` passam; testes de unidade cobrem: recolher com espaço livre, quarta arma confirma troca e preserva munição das duas, repegar arma largada não restaura munição, selecionar arma vazia não dá carga, cápsula com reserva cheia permanece, caixa abre uma vez e espalha 6 cápsulas, coração só com vida faltando, expirações param na pausa e no LOOT, 100 mortes elegíveis = 100 cápsulas sem perda, nenhum ciclo cria carga.

### T12 — WEB_BACKEND_DEVELOPER — HUD e painéis da sobrevivência
- Dependências: T10, T11.
- Ler: `design/ui/etapa2-inventario.md`, contrato em `src/shared/`, `src/game/README.md`.
- Arquivos: `index.html`, `src/main.ts`, `src/ui/**`, `tests/unit/ui/**`.
- Fazer: rótulo de arma no chão, painel de comparação, progresso do E, prompts, aviso de reserva cheia, HUD de armas com espaço vazio/raridade/elemento, indicação de pickups; configurações persistidas em `localStorage` com leitura tolerante a falha (`try/catch`, valores padrão). Sem clique atravessando painéis; foco visível.
- Critérios: typecheck/test/build passam; HUD reflete recolher, trocar, caixa, coração e expiração em tempo real.

### T13 — QA_TESTER — Verificação da Etapa 2
- Dependências: T11, T12.
- Ler: `CONC/producao/02_criterios_qa.md` (Inventário, Loot, Munição), aceite de `CONC/sistemas/04_inventario_municao_e_loot.md`, `design/etapa2/spec-sobrevivencia.md`, `design/ui/etapa2-inventario.md`, `qa/etapa1-relatorio.md`.
- Arquivos: `tests/e2e/**`, `qa/etapa2-relatorio.md`.
- Fazer: testes Playwright via `window.__ULTIMO_ANDAR__`: recolher quarta arma (troca confirmada, munição das duas preservada), arma no chão com reserva parcial, repegar arma largada, cápsula com arma cheia permanece, coleta no instante da expiração, expiração pausada, caixa usada uma vez, coração com vida cheia/faltando, 100 mortes elegíveis = 100 cápsulas, morte simultânea com coleta, E durante dash/cura/recarga, comparação sem pausar. Rodar a suíte da Etapa 1 inteira como regressão. Relatório separando executado × apenas sugerido, com passos, esperado, observado, gravidade.
- Critérios: parecer final (aprovado / reprovado com falhas) baseado em evidência executada; suíte inteira estável em 3 execuções.
