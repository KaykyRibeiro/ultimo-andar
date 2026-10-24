# Registro de decisões

| # | Data | Decisão | Status | Aprovado por |
|---|------|---------|--------|--------------|
| D-001 | 2026-10-23 | Estrutura da equipe com 8 agentes e modelos definidos em `criacao-agentes.txt` | Aprovada | Proprietário |
| D-002 | 2026-10-23 | Stack TypeScript + Phaser (+ React para UI externa) | Proposta — revisável antes da implementação | — |
| D-003 | 2026-10-23 | Salvamento local na primeira versão | Proposta | — |
| D-004 | 2026-10-23 | Monetização (cosméticos/anúncios opcionais) | Adiada — não implementar | Proprietário |
| D-005 | 2026-10-23 | Concepção v0.1 (`Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`) é a fonte de requisitos; produção segue o roteiro em 6 etapas, começando pela Etapa 1 (combate básico) | Aprovada | Proprietário |
| D-006 | 2026-10-23 | Stack da Etapa 1: TypeScript + Phaser 3 + Vite; Vitest (unidade) e Playwright (e2e). React fora até haver UI externa que justifique | Adotada pelo gerente sob D-005; revisável pelo proprietário | Gerente |
| D-007 | 2026-10-23 | Código na raiz do repositório (`src/`, `assets/`, `tests/`); documentos de concepção intocados — contradições vão para `design/` e são resolvidas pelo gerente | Adotada | Gerente |
| D-008 | 2026-10-23 | Orçamento: sem valor em US$. Execução limitada aos planos de assinatura já logados (Claude Pro, Codex), sem API paga por uso; 3 agentes simultâneos; 2 tentativas por tarefa | Assumida pelo gerente — proprietário deve confirmar ou definir valor | — |
| D-009 | 2026-10-23 | W002: 48 de dano no 1º alvo + 60% (28,8) no 2º; a assinatura prevalece sobre o "total" genérico da ficha | Proposta-etapa1 (gerente) | Gerente |
| D-010 | 2026-10-23 | W003: os 6 pellets podem atingir o mesmo alvo (total 54) | Proposta-etapa1 (gerente) | Gerente |
| D-011 | 2026-10-23 | Etapa 1 roda em modo laboratório com W001–W003 equipadas (flag `labLoadout`); início normal segue P07 só com W001 | Adotada para a Etapa 1 | Gerente |
| D-012 | 2026-10-23 | Dano físico contra afinidade física = fator 1 (matriz elemental prevalece sobre o texto genérico das fichas de arma) | Proposta-etapa1 (gerente) | Gerente |
| D-014 | 2026-10-23 | Origem lógica do tiro: Etapa 1 usa pés + mira × 16 (não o ponto `bocaArma` do atlas, que inclui altura visual ≈ −22 y); o projétil nasce visualmente abaixo do cano. Solução definitiva (mira medida a partir de um ombro lógico ou ajuste de atlas) fica para GAME_DESIGNER + GAME_ARTIST | Pendente — provisório aceito para a Etapa 1 | Gerente |
| D-015 | 2026-10-24 | QA_TESTER substituído: Codex sem cota → Antigravity Gemini 3.8 Flash (High). Se o Antigravity falhar, último recurso: Claude Code Opus 5.5 | Aprovada | Proprietário |
| D-016 | 2026-10-24 | Antigravity também sem cota → QA_TESTER passa ao último recurso, Claude Code Opus 5.5, para finalizar a T07 | Aprovada | Proprietário |
| D-017 | 2026-10-24 | Etapa 2: Codex volta como QA principal; Claude Code Opus 5.5 permanece como QA substituto; Antigravity sai da equipe | Aprovada | Proprietário |
| D-018 | 2026-10-24 | Repositório privado github.com/KaykyRibeiro/ultimo-andar, branch `main` | Aprovada | Proprietário |
| D-013 | 2026-10-23 | Na Etapa 1 a morte vale só para a sessão de laboratório; a persistência da morte entra na etapa de salvamento local | Adotada para a Etapa 1 | Gerente |
| D-019 | 2026-10-24 | Origem do tiro (resolve D-014/O-02): mira, setor e raio morto medidos a partir do ombro (pés+(0,−25)); emissão no cano real M=pés+bocaArma(disparo f00)−pivô(24,58) por arma e rumo (`assets/etapa2/medidas-canos.json`); varredura pés→M antes de gastar carga; direção M→cursor na faixa frontal da pose, senão mira contínua do ombro. Detalhe em `design/etapa2/spec-sobrevivencia.md` | Proposta-etapa2 adotada pelo gerente para T11 | Gerente |
| D-020 | 2026-10-24 | Recortes da Etapa 2 (`design/etapa2/contradicoes.md` C-01–C-06): armas do chão W002=2/5 e W003=1/4; todas comuns, aprimoramento 0, sem afixos; largar só como parte da troca; comparação não pausa (pausa de acessibilidade adiada); pool de cápsulas/corações expansível sem descarte | Proposta-etapa2 adotada pelo gerente | Gerente |
