# Permissões por agente — PROPOSTA

Status: **proposta** do INFRA_COST_ENGINEER (T01). Nada aqui está aplicado; depende de aprovação do gerente/proprietário.

## Situação atual (medida em 2026-10-24)

- Agentes Codex (GAME_DESIGNER, GAME_ARTIST, QA_TESTER) abertos em **YOLO** (`--dangerously-bypass-approvals-and-sandbox`): sem sandbox e sem pedido de aprovação — podem escrever em qualquer lugar do disco e acessar a rede.
- Agentes Claude (AGENT_MANAGER, UI_UX_DESIGNER, GAMEPLAY_ENGINEER, WEB_BACKEND_DEVELOPER, INFRA_COST_ENGINEER) em modo **auto**: editam e executam sem confirmação, com classificador de segurança, mas sem restrição por pasta.
- `.claude/` do projeto não tem `settings.json`; não há regras `allow`/`deny` por projeto.
- Consequência: a divisão de arquivos de `equipe/tarefas/etapa1.md` hoje é **só regra de processo**.

## Proposta de restrição

### Codex (sair do YOLO)

Lançar com `--sandbox workspace-write --ask-for-approval never` (ou perfil equivalente em `~/.codex/config.toml`):
- escrita limitada à raiz do projeto; sem acesso de rede por padrão no sandbox;
- QA_TESTER precisa de rede local (servidor `vite preview` em `localhost:4173`) — liberar com `-c sandbox_workspace_write.network_access=true` apenas para ele;
- nenhum Codex precisa de `npm install` (dependências são só do INFRA).

### Claude (manter auto, adicionar regras)

`--permission-mode auto` + `--disallowedTools` por papel, ou `.claude/settings.json` com `permissions.deny`:

| Agente | Pode escrever | Negar |
|---|---|---|
| UI_UX_DESIGNER | `design/ui/**` | `Edit/Write` fora disso; `Bash(npm install*)`; `Agent` |
| GAMEPLAY_ENGINEER | `src/game/**`, `src/shared/**`, `tests/unit/game/**` | `Bash(npm install*)`, `Bash(git push*)`; `Agent` |
| WEB_BACKEND_DEVELOPER | `index.html`, `src/main.ts`, `src/ui/**`, `tests/unit/ui/**` | idem |
| INFRA_COST_ENGINEER | arquivos INFRA da tabela, `equipe/consumo.md`, `equipe/permissoes.md` | `Bash(git push*)`; `Agent` |
| Todos | — | leitura de `.env*`; `Bash(git push*)`; `Bash(npm publish*)`; `Agent` (já proibido) |

Limitação: `permissions.deny` em `.claude/settings.json` vale para **todos** os Claude da pasta; restrição por papel exige flags distintas no lançamento de cada agente (`--disallowedTools`, `--settings <arquivo-por-papel>`). Os 5 Claude compartilham a mesma árvore, então a regra por pasta não separa papéis sem worktrees.

### Alternativa mais forte: worktrees

`orca orchestration worker-start --worktree new-child` dá a cada agente uma cópia isolada; a integração vira merge revisado pelo gerente. Conflito de arquivos deixa de ser possível em tempo de execução. Custo: merge manual e `npm install` por worktree.

## O que o Orca consegue ou não impor

| Limite | Imposto pelo Orca? | Como / por quê |
|---|---|---|
| Quem recebe tarefa | Sim | Só `dispatch`/`worker-start` do gerente cria Dispatch |
| Agentes simultâneos (máx. 3) | **Não** | Não há opção de concorrência; `worker-list` mostra os ativos, mas o limite é disciplina do gerente |
| Tentativas por tarefa (máx. 2) | Parcial | Orca registra `retry_of_dispatch_id` e `failure_count`, mas não bloqueia a 3ª tentativa |
| Tempo por tarefa | Parcial | `--timeout-ms` existe para espera de comandos; não há prazo que mate o worker. `worker-stop` interrompe manualmente |
| Orçamento em US$ | **Não** | Orca não mede gasto. Claude tem `--max-budget-usd` (só para uso por API, não para assinatura); Codex não tem equivalente |
| Tokens por tarefa | **Não** | Orca não coleta tokens |
| Criação de agentes por especialistas | Parcial | Claude: negar ferramenta `Agent`. Codex em YOLO pode rodar `orca`/`codex` no shell; só o sandbox reduz isso |
| Escopo de arquivos | **Não** (Orca) | Só via sandbox Codex, regras Claude ou worktrees |
| Interrupção | Sim | `worker-stop` (encerra) e `worker-abandon` |
| Liveness | Sim | heartbeats e `last_heartbeat_at` no Dispatch |

## Pedido de decisão

1. Tirar os Codex do YOLO (`workspace-write`)? Recomendação: sim.
2. Regras por papel nos Claude via flags de lançamento? Recomendação: sim, a partir da Onda 2.
3. Worktrees por agente? Recomendação: não na Etapa 1 (divisão de arquivos já evita sobreposição); reavaliar se houver conflito.
