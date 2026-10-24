# Limites de execução e orçamento

| Limite | Valor | Imposto tecnicamente? |
|--------|-------|-----------------------|
| Orçamento total de IA | **PENDENTE (proprietário)** | — |
| Orçamento por tarefa | **PENDENTE** | Claude: `--max-budget-usd` no lançador. Codex: sem limite em US$ na CLI — apenas regra do processo |
| Agentes executando simultaneamente | 3 | Não — regra do gerente; INFRA_COST_ENGINEER deve implementar controle no executor |
| Tentativas automáticas de correção por tarefa | 2 | Não — regra do processo |
| Criação de agentes por especialistas | Proibida | Sim para agentes Claude (sem ferramenta `Agent`); não para Codex |

Enquanto o orçamento estiver pendente, nenhuma chamada paga de trabalho deve ser iniciada.

## Observações do ambiente (Orca ADE)

- Os agentes Codex foram abertos em modo **YOLO** (sem pedir permissão) e os Claude em modo **auto**: hoje nada impede tecnicamente um especialista de alterar arquivos fora do escopo da tarefa. Revisar com INFRA_COST_ENGINEER antes da primeira tarefa.
- O Orca não impõe limite em US$ por agente. Os Claude rodam no plano Pro (assinatura), o Codex no login padrão da CLI.
