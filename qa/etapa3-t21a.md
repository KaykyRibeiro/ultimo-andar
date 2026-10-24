# Etapa 3 — T21a: comércio e persistência

Data: 2026-10-24. Responsável: QA_TESTER / Codex. Tarefa `task_a212f956f0a9`, dispatch `ctx_4d598ea9c111`.

## Entregue

Dois specs com 27 casos (13 de comércio/menu e 14 de persistência), executados no Chromium contra o build de preview existente em `http://localhost:4173`. Os casos combinam comandos de fixture via `window.__ULTIMO_ANDAR__`, injeção documentada de falhas via `__ULTIMO_ANDAR_PERSIST__` e cliques/teclado reais na UI. O helper compartilhado foi apenas importado.

**Parecer parcial: APROVADO no recorte T21a**, com 27/27 nas duas execuções consecutivas finais, zero falhas, zero skips e zero retries. Não foi encontrada falha nova de produto neste recorte. O parecer global da Etapa 3 e as três baterias da suíte completa pertencem à T21 do QA Claude.

Fontes: `AGENTS.md`, ficha QA_TESTER, `src/game/README.md`, `src/persist/README.md`, seções de cabine/persistência de `design/etapa3/spec-ciclo.md`, UI do ciclo e decisões D-021/D-022. Os recortes aprovados (loja comum, sem aprimoramento e cabine 2 como prévia) foram mantidos.

## Verificado — comandos e evidência

Comando das baterias, alterando apenas o nome do JSON entre rodadas:

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_NAME='qa/etapa3-t21a-rodada4.json'
npm.cmd run test:e2e -- tests/e2e/cycle-commerce-t21.spec.ts tests/e2e/cycle-persistence-t21.spec.ts --reporter=json --output=qa/test-results-t21a
```

Configuração padrão: quatro workers, zero retries. A saída separada foi solicitada pelo gerente para evitar colisões com os artefatos do QA Claude. `npm.cmd` chama o mesmo script `npm run test:e2e` e evita o bloqueio de `npm.ps1` no PowerShell.

| Rodada | Passaram / total | Duração | Interpretação |
|---|---:|---:|---|
| 1 | 27/27 | 38,107 s | Casos novos e correções anteriores do QA Claude preservados. |
| 2 | 26/27 | 93,067 s | Harness: consulta à trava de venda ocorreu após os 600 ms de relógio real. Os demais casos passaram. |
| 3 | 26/27 | 35,448 s | Primeiro ajuste: relógio controlado; avanço exato de 600 ms não dispara a atualização visual agendada para 605 ms. |
| 4 | 27/27 | 41,285 s | Segundo e último ajuste: observar liberação após 650 ms e porta após 450 ms. |
| 5 | 27/27 | 67,974 s | Mesmos specs da rodada 4; segunda execução consecutiva final aprovada. |

Os JSONs `etapa3-t21a-rodada1.json` a `etapa3-t21a-rodada5.json` guardam títulos, resultados, tempos, erros e anexos de estado. `etapa3-t21a-execucoes.json` registra hashes e resumo das execuções. Os erros de harness permaneceram no histórico; não são falhas de produto. Nenhuma expectativa de produto foi removida: foco inicial em Cancelar, bloqueio inicial da venda, cancelamento por Enter e liberação posterior continuam verificados.

Hashes SHA-256 finais: comércio `2389072895ca3b8ea61205d32fdbee5a1040490218695262a55944aa90b7971c`; persistência `06b5de51fdc6f526dfbe6b48d71e53804d4e82df4585bd2dcc00ad2540b2b5d6`. O bundle `dist/assets/index-5ncCByPO.js` manteve `640bf0fe02931d06cfd07b3c0cbcc9771f3dca3f4c5e716bae203efed57930a9`; o helper compartilhado também manteve o hash registrado. Nenhum spec foi alterado entre as rodadas 4 e 5.

Também executado `npm.cmd run typecheck` antes e após as baterias: exit 1 nas duas verificações, com os mesmos nove diagnósticos apenas em `tests/e2e/etapa3-t21b.spec.ts`, em edição pelo outro QA (nullability de `att`/`b.attack`, narrowing de `amount`, `stay`/`dodge` possivelmente ausentes). Informado ao gerente; nenhum arquivo alheio foi alterado. Playwright reutilizou o servidor já ativo, portanto este trabalho não equivale a um novo build do working tree.

### Executado — passos, esperado e observado

Nas linhas aprovadas, gravidade “—” significa ausência de falha observada no cenário descrito.

| Caso / passos reproduzíveis | Esperado | Observado executado | Gravidade |
|---|---|---|---|
| Menu sem save → Enter em Nova tentativa → reload → Continuar. | Foco seguro; mesma tentativa restaurada pausada. | Menu vazio com três opções; CABINE; mesmo runId; foco em Continuar restaurado. | — |
| Reiniciar fixtures nas seeds 1, 42, 501, 707001; marcar pista, comprar W001/W002 disponíveis; consultar revenda e zerar munição. | Compra `ceil(base × 26/25)`; revenda comprada `floor(pago × 0,30)`; munição não aumenta preço. | W001 47/14, W002 68/20; origem/pago preservados; revenda igual após esvaziar. Serviços 19/26/21/21. As duas famílias foram encontradas no lote. | — |
| Comprar W001 pela UI e vender pela UI; salvar/recarregar. | Cobrar 47, devolver 14 uma vez; não renovar oferta. | Saldo 1000→953→967; revisões 1→2; mesma visita, pista, ofertas e item comprado após reload. | — |
| Aplicar buy-ammo sem pista; exibir abas Preparar/Comprar/Vender; clicar oferta sem saldo. | Gate de pista; sem débito; informações presentes. | `hint-not-shown`; moedas e três espaços visíveis; oferta 47 com falta de 7; sem confirmação nem débito. | — |
| Reserva 103/120 e carregador 3 → pacote; depois reserva 102/120 → pacote. | Requer os 18 espaços completos; não usar carregador como espaço. | 17 espaços: `reserve-space`, saldo/revisão intactos. 18 espaços: reserva 120, carregador 3, saldo 21, um uso restante. | — |
| Repetir mesmo txId/corpo; variar corpo; usar revisão antiga; reload e repetir txId original. | Idempotência inclusive durável; conflitos recusados. | Um débito 19 e +18 reserva; repetição retorna `repeated:true`, revisão 1; `id-conflict` e `stale-revision`; mesmo resultado após reload. | — |
| Completar três armas; abrir quarta compra, cancelar, reabrir, escolher espaço 0 e confirmar. | Sem débito até confirmar; troca única; conservar arma substituída. | Sem escolha/Cancelar: saldo/revisão iguais. Confirmar: um débito, nova instância no espaço 0; antiga no chão 12/48, listada na cabine. | — |
| Abrir venda → Enter imediato; reabrir → esperar relógio controlado → vender última arma → abrir porta. | Cancelar como foco padrão; trava inicial; vender última permitido com aviso dispensável. | Enter cancela; botão inicialmente bloqueado; venda libera após janela, saldo 54 e inventário vazio; aviso “Sem arma”; saída para EXPLORACAO permitida. | — |
| Reserva sem espaço; comprar dois pacotes; atualizar estoque; tentar repetir; reload. | Serviços finitos; refresh só uma vez e sem renovar pacotes. | Pacote bloqueado sem espaço; usos chegam a zero; ofertas mudam uma vez, saldo 941; refresh bloqueado; mesma visita completa/revisão/saldo depois do reload. | — |
| Atrasar ACK de compra em 3 s. | UI publica conclusão só após gravação. | Saldo visível e gravado ficam 40 durante pendência; sem ✓; após ACK saldo 21 e ✓. | — |
| Injetar quota na compra de pacote → Tentar de novo. | Reverter sem ACK; repetir mesmo txId, uma única cobrança. | Falha quota exibida, RAM volta a saldo 40/revisão 0; retry conclui saldo 21/revisão 1 com um único ID de transação. | — |
| Atrasar compra em 60 s → reload ou fechar aba e abrir outra no mesmo contexto. | Restaurar revisão confirmada anterior. | Ambos: revisão 0, saldo 40, reserva 48, dois usos; sem débito ou pacote extra. | — |
| Em EXPLORACAO, antecipação A, antecipação B, transição de fase e SAQUE: vida 42, arma 3/7, cápsula; salvar e recarregar. | Restaurar a mesma arena e timers, sem cura/reabastecimento/recompensa extra. | Cinco casos: runId/estado/sala/posição iguais; vida 42, armas, inimigos, boss, projéteis, cápsulas e rewardIds iguais; restaurados pausados, hold/comparação limpos. Em SAQUE, retomar 120 passos e repetir killBoss não muda rewardIds, saldo ou score. | — |
| Salvar viva no BOSS → matar → reload; adulterar active e reinserir backup vivo anterior. | Morte terminal sem Continuação/ressurreição. | Morte salva com resumo completo/local; menu terminal. Com active inválido e backup bloqueado, leitura não-live e sem Continuar (observação O-03 abaixo). | Baixa, O-03 de UX |
| Injetar vinte falhas quota antes de morrer. | RAM morta; não alegar gravação. | MORTE, P07 não viva, `data-save=failed`, sem ✓; Nova tentativa disponível após trava. | — |
| Active inválido com backup válido; depois invalidar ambos; inserir versão incompatível assinada; tentar staging adulterado. | Recuperação controlada ou aviso; sem promover staging. | `live-from-backup` com ⚠; ambos inválidos: `corrupt`, sem Continuar; versão: `incompatible`; staging não altera saldo 40/revisão 0. | — |
| Negar localStorage antes de iniciar → sessão sem salvar → morrer → reload. | Identificação clara; nenhum registro durável nem sucesso de save. | Badge e `unsaved=true`; morte `data-save=unsaved`, sem ✓; `context.storageState()` sem chaves `ultimoAndar.*`; reload sem Continuar. | — |
| Criar score positivo em tentativa viva, saldo 123/arma 3/4; menu → Nova tentativa → confirmar; salvar/recarregar. | D-022: abandonar uma vez, excluir recorde, iniciar recursos novos. | Histórico contém exatamente um `abandoned` do runId antigo/score correspondente; não é bestRunId; novo runId com vida 100, saldo 40, arma 12/48, mantido no reload. | — |
| Avançar SAQUE→CABINE 2; abrir prévia; tentar compra/venda/pacote/refresh; salvar/recarregar. | Prévia sem economia, mesma visita/estoque. | UI PRÉVIA; todas as quatro transações recusadas com `preview-readonly`; saldo 1000, armas/revisão intactos; preços de prévia W001=49/W002=71/W003=76; venda inativa; mesma visita/ofertas após reload. | — |
| Disparar visibilitychange hidden/visible com relógio controlado; ocultar de novo; Enter/Escape. | Pausar antes de salvar; contagem 3→2→1 reinicia; sem ticks durante pausa. | Snapshot com paused=true, ticks iguais, contagem correta; nova ocultação reinicia em 3; Enter retoma e Escape abre pausa. | — |
| Restaurar snapshot com campo desconhecido; validar payload acima de 2 MiB. | Recusar sem modificar tentativa viva. | Ambos recusados; estado completo igual ao anterior. | — |

### Observações e limites da evidência

O-03 (já identificada pelo QA Claude): com active ilegível e backup vivo impedido pelo marcador de morte, a leitura cai em `corrupt` e não em `terminal`. Passos: guardar active vivo → morrer e salvar → menu → active=`{quebrado`, backup=active vivo → reload. A propriedade crítica foi atendida: não há Continuar nem leitura live. A mensagem de corrupção pode ocultar a causa terminal; gravidade baixa de UX, sem bloqueio de aprovação deste recorte. Não alterei o produto nem apaguei o registro do outro QA.

A visibilidade foi simulada pelo evento/document.visibilityState e o relógio pelo Playwright; não foi executada minimização real do navegador. Fechamento de aba foi executado durante compra pendente; os demais estados foram verificados por reload. Nenhum caso desta tarefa representa queda abrupta do processo/energia ou acesso por outra instância simultânea do navegador.

## Arquivos alterados

- `tests/e2e/cycle-commerce-t21.spec.ts`.
- `tests/e2e/cycle-persistence-t21.spec.ts`.
- `qa/etapa3-t21a.md`.
- `qa/etapa3-t21a-execucoes.json` e `qa/etapa3-t21a-rodada1.json` a `qa/etapa3-t21a-rodada5.json`.
- Artefatos gerados/ignorados em `qa/test-results-t21a`, saída extra autorizada pelo gerente.

Nenhuma edição em `src/`, CONC, configs, helper compartilhado ou relatório consolidado.

## Pendências / bloqueios — apenas sugerido ou delegado

- QA Claude/T21: ciclo completo, sementes, boss, U43–U72 restantes, regressão das Etapas 1–2, três execuções finais da suíte inteira e parecer consolidado. Não executados por T21a.
- Revisar typecheck global após o colega terminar `etapa3-t21b.spec.ts`.
- Apenas sugerido: fechamento abrupto do navegador/processo em cada subestado, duas abas concorrentes, navegadores além de Chromium e inspeção visual manual em dispositivos reais. Não usados como evidência de aprovação.
- Duas tentativas de ajuste do harness consumidas nesta tarefa; nenhuma correção de produto realizada.

## Consumo medido

Tempos das baterias acima, medidos pelo Playwright: **275,880 s** somados nas cinco execuções (inclui diagnóstico/ajustes); **109,258 s** nas duas execuções finais. Tokens, cota e custo monetário: indisponível. Sem contratação, publicação ou chamada paga de API.
