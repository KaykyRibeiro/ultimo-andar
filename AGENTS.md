# Último Andar — regras da equipe de agentes

Projeto: jogo 2D de elevador infinito para navegador (nome provisório "Último Andar").
Direção técnica proposta (ainda não aprovada): TypeScript + Phaser; React para interfaces externas quando necessário.

Estado atual: **equipe configurada, aguardando definições do proprietário.** Nenhuma tarefa de implementação foi distribuída.

## Hierarquia

- Proprietário: aprova conceito, orçamento, contratação de serviços e publicação.
- AGENT_MANAGER (Claude Code, Opus 5.5): única fonte de tarefas. Especialistas só trabalham em tarefas atribuídas por ele.
- Especialistas: GAME_DESIGNER, UI_UX_DESIGNER, GAME_ARTIST, GAMEPLAY_ENGINEER, WEB_BACKEND_DEVELOPER, QA_TESTER, INFRA_COST_ENGINEER.

Fichas completas em `equipe/fichas/`. Decisões aprovadas em `equipe/decisoes.md`.

## Orquestração

Os agentes rodam como terminais no **Orca ADE** (Maestri não é usado neste projeto).
Tarefas são criadas e despachadas pelo gerente com `orca orchestration` (task-create / dispatch).
Especialistas respondem pelo canal indicado no preâmbulo da tarefa e não criam workers Orca.

## Regras de coordenação (valem para todos)

- Não comece trabalho sem uma tarefa no formato abaixo, emitida pelo gerente.
- Não crie outros agentes nem subagentes sem autorização do gerente.
- No máximo 3 agentes executando tarefas ao mesmo tempo.
- No máximo 2 tentativas automáticas de correção por tarefa. Persistindo o bloqueio, pare e reporte ao gerente.
- Altere apenas os arquivos permitidos na tarefa. Arquivos compartilhados exigem coordenação prévia via gerente.
- Não inicie chamadas pagas de trabalho sem orçamento definido em `equipe/limites.md`.
- Não publique o jogo, contrate serviços, ative pagamentos ou anúncios.
- Registre suposições e diferencie **proposta** de **decisão aprovada**.
- Mudanças de regras, conceito ou escopo: proponha ao gerente; nunca implemente silenciosamente.
- Nunca coloque segredos ou credenciais no repositório nem no código enviado ao navegador.

## Formato das tarefas (emitidas pelo gerente)

```
ID / Responsável:
Objetivo e contexto:
Dependências:
Arquivos e ferramentas permitidos:
Critérios de conclusão:
Limites de execução e orçamento:
Entrega esperada:
```

## Formato do relatório de entrega (respondido pelo especialista)

```
Entregue:
Verificado (o que foi executado e resultados):
Arquivos alterados:
Pendências / bloqueios:
Consumo medido: (somente valores medidos; "indisponível" se não houver)
```
