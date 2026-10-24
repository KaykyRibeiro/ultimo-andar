# Registro de consumo — Último Andar

Mantido pelo INFRA_COST_ENGINEER. **Só valores medidos.** Quando não houver medição, escrever `indisponível` — nunca estimar.

## Fontes de medição

| Métrica | Fonte | Situação atual |
|---|---|---|
| Duração | Orca: `orca orchestration dispatch-show --task <id> --json` → `completed_at − dispatched_at` (UTC) | Disponível para toda tarefa despachada pelo Orca |
| Tentativas | Orca: número de Dispatches da tarefa (`retry_of_dispatch_id`, `failure_count`) | Disponível |
| Falhas | Orca: `failure_count`, `last_failure`, `--outcome failed` no `worker_done` | Disponível |
| Tokens (Claude) | Claude Code: `/cost` ou `/status` no terminal do agente; transcritos em `~/.claude/projects/` | Não exportado automaticamente pelo Orca → `indisponível` até haver coleta |
| Tokens (Codex) | Codex CLI: resumo de uso ao fim da sessão | Não exportado automaticamente pelo Orca → `indisponível` até haver coleta |
| Custo em US$ | Planos de assinatura (D-008), sem API paga | Não se aplica por chamada; uso conta contra a cota do plano |

Duração do Orca mede o tempo de parede do Dispatch (inclui espera por perguntas ao gerente), não tempo de processamento do modelo.

## Por tarefa

| Tarefa | Agente | Modelo | Dispatch | Início (UTC) | Fim (UTC) | Duração | Tentativas | Falhas | Tokens entrada | Tokens saída | Observações |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T01 | INFRA_COST_ENGINEER | claude-opus-5-5 | ctx_ba8890f438dd | 2026-10-24 00:08:11 | indisponível (preencher com `completed_at`) | ≥ 4 min (medido até 00:12:27, antes do `worker_done`) | 1 | 0 | indisponível | indisponível | 1 correção de configuração dentro da tentativa (opção `manualChunks` do Vite 8) |
| T02 | GAME_DESIGNER | gpt-6.1-sol (xhigh) | — | — | — | — | — | — | — | — | — |
| T03 | GAME_ARTIST | gpt-6.1-sol (xhigh) | — | — | — | — | — | — | — | — | — |
| T04 | UI_UX_DESIGNER | claude-opus-5-5 | — | — | — | — | — | — | — | — | — |
| T05 | GAMEPLAY_ENGINEER | claude-opus-5-5 | — | — | — | — | — | — | — | — | — |
| T06 | WEB_BACKEND_DEVELOPER | claude-opus-5-5 | — | — | — | — | — | — | — | — | — |
| T07 | QA_TESTER | gpt-6.1-sol (xhigh) | — | — | — | — | — | — | — | — | — |

## Custos separados

| Categoria | Itens | Valor medido |
|---|---|---|
| Desenvolvimento com IA | Assinaturas Claude Pro e Codex (D-008) | Sem cobrança por uso; consumo de cota indisponível |
| Hospedagem e operação do jogo | Nenhum serviço contratado | 0 (nada publicado) |
| Ferramentas locais | Node 24, npm, Playwright Chromium (download gratuito) | 0 |
