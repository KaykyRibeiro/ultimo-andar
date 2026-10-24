# src/persist — gravação local da tentativa (Etapa 3, T20)

Responsável: WEB_BACKEND_DEVELOPER. Fontes: `CONC/sistemas/10_persistencia_local.md`, `design/etapa3/spec-ciclo.md` ("Persistência e recuperação"), `src/data/etapa3.json/persistence`, D-021, D-022 e `design/ui/etapa3-ciclo.md` (§4, §8.7, §9, §11, §12). O jogo (T19) fornece `serializeRun`/`validateRun`/`restoreRun`, transações idempotentes e o JSON canônico/checksum (`src/game/core/persistence.ts`); aqui fica só o armazenamento.

## Arquivos

| Arquivo | Papel |
|---|---|
| `kv.ts` | adaptador chave → texto (`localStorage`, memória), classificação de erro (`quota`/`denied`/…) e `FaultyKV` para falhas injetadas |
| `envelope.ts` | assinatura (checksum FNV-1a 32 do JSON canônico) e leitura estrutural do envelope: JSON → campos permitidos → checksum → versão |
| `runStore.ts` | commit com staging, backup e troca; fim com marcador terminal; leitura para o menu (`none`, `live`, `live-from-backup`, `terminal`, `incompatible`, `corrupt`, `storage-unavailable`) |
| `profile.ts` | perfil com os campos de `profileAllowedFields`: últimos 20 resumos (reconciliados por `runId`), recordes por modo/versão, estatísticas; ≤ 200 KiB |
| `session.ts` | `RunSession`: quando salvar, transação com ACK, reversão sem ACK, falhas, morte/fim/abandono e "sessão sem salvar" |

## Chaves

`ultimoAndar.run.v1` (active), `ultimoAndar.backup.v1`, `ultimoAndar.staging.v1`, `ultimoAndar.terminal.v1` (marcadores) e `ultimoAndar.profile.v1`, de `etapa3.json`. **Proposta T20:** `ultimoAndar.quarantine.v1` guarda uma cópia do active incompatível/corrompido antes de ser sobrescrito ("conservando dados para diagnóstico"). As configurações continuam em `ultimo-andar.settings.v1` (D-013). `ultimoAndar.qaFixture` (sessionStorage) só existe quando o gancho de QA reinicia numa fixture 1/2; ver `src/main.ts`.

## Regras implementadas

- **Commit:** assina → recusa acima de `runMaxBytes` (2 MiB, código `size`) → grava staging → relê e confere → copia o active **válido e compatível** para o backup → grava o active (o commit) → relê → apaga o staging. Qualquer falha devolve o código e deixa o active anterior intacto; staging nunca é promovido.
- **Leitura:** active terminal ou com ID num marcador = `terminal` (nunca continua). Active ilegível, adulterado ou recusado por `validateRun` → backup íntegro, vivo e não bloqueado por marcador (`live-from-backup`); senão `corrupt`. Versão diferente = `incompatible` (sem migração). Sem escrita = `storage-unavailable`. Nunca lança.
- **Fim:** `dead`/`completed-slice`/`abandoned` gravam marcador → active terminal → backup terminal → resumo no perfil. Até 20 marcadores, sem descartar um ainda referenciado.
- **Quando salvar:** `saveRequested` do jogo agrupado por passo (microtarefa); sujo (tiro/dano) com 1 s mínimo desde o último commit; periódico de 5 s de simulação em EXPLORACAO/BOSS; suspensão ao ocultar a aba (o jogo pausa antes) e ao sair para o menu. `markSaved()` depois de cada commit.
- **Transação:** a UI cria o `id` e manda `expectedRevision`; o jogo aplica em memória; o commit é o ACK. Sem ACK, a tentativa volta ao estado de antes da transação (`restoreRun`) e o aviso bloqueante oferece "Tentar de novo" com o **mesmo pedido**. Pedido repetido já gravado não cobra de novo.
- **Abandono (D-022):** nova tentativa com outra viva salva grava a anterior como `abandoned` (histórico, fora de recorde).
- **Sessão sem salvar (D-022):** com armazenamento negado, a tentativa roda sem gravar nada, identificada na tela e fora dos recordes; a morte nunca diz "salvo".

## Gancho de QA: `window.__ULTIMO_ANDAR_PERSIST__`

`keys`, `status()` (armed, unsaved, commits, lastCommitRevision, failure, terminal, pendingTx), `read()` (mesma leitura do menu), `sizes()` (bytes por chave), `failNextWrites(mode, count?, keys?)` com `mode` = `quota` | `denied` | `corrupt-write`, `failReads(on)`, `clearFaults()`, `setWriteDelay(ms)` (atrasa o commit de transação para ver "Salvando…" e o saldo congelado) e `saveNow()`.

Ganchos `data-hud` da UI: os de `design/ui/etapa3-ciclo.md` §15.6 (`menu`/`data-run-kind`, `menu-item`/`data-action`, `objective`, `coins`/`data-balance`, `boss-bar`, `boss-phase-notch`, `cabin`/`data-visit-id`/`data-preview`, `cabin-tab`, `hint`, `offer`, `service`, `sell-row`, `confirm-dialog`/`data-kind`/`data-confirm-ready`, `departure-summary`, `death`/`slice-end` com `data-save`, `countdown`/`data-value`, `save-failure`/`data-code`/`data-attempts`, `veil`), mais `run-target`, `toast`, `save-badge`, `replace-option`, `departure-warning` e os botões nomeados (`arena-confirm`, `return-confirm`, `sell-confirm`, `depart-confirm`, `save-retry`…). `tx-status` não existe como elemento próprio: o estado pendente fica em `data-state="pending"` na linha.

## Relatório de entrega — T20

**Entregue:** menu inicial (continuar / ver última / nova tentativa com confirmação / controles / configurações, recorde "neste dispositivo" e linhas de estado); balcão da cabine (Preparar, Comprar, Vender, previsão com gate `markHintShown`, substituição com três armas, venda com trava de 0,6 s, resumo da porta com avisos dispensáveis, prévia do andar 2 com aviso de fim da fatia); HUD do ciclo (andar/ambiente/objetivo, moedas, barra do boss com entalhe de fase, guarda e suprimento, rótulos de porta/terminal/recipiente/retorno); confirmações de arena e retorno; SAQUE e véus de ENTRADA/RETORNO; morte e fim da fatia completos; pausa do ciclo com "Sair para o menu"; aba oculta com contagem de 3 s só em EXPLORACAO/BOSS; aviso de falha de gravação; armazenamento desta pasta.

**Verificado:** `npm run typecheck` sem erros; `npm test` 20 arquivos / 272 testes (novos: `tests/unit/persist/persist.test.ts` 22, com o jogo real sem Phaser, e `tests/unit/ui/cycle.test.ts` 10); `npm run build`; `npm run test:e2e` 82/82. Smoke no Chromium sobre o build (porta 4321): compra com ACK, reload na cabine e na prévia sem duplicar, arena e retorno pelo E com trava, boss, SAQUE, fim da fatia, morte gravada, falha de quota com retry, active corrompido → backup, ambos corrompidos → aviso, armazenamento bloqueado → sessão sem salvar, retorno à fixture da Etapa 1; sem erro de página.

**Pendências / propostas (não são decisões):**
1. ~~`GameHandle` não tem `action()`~~ — resolvida em T20b: o balcão usa `game.action(name)` (`src/main.ts`), sem o gancho de QA.
2. O handle não expõe `setAutoAckTransitions`: as transições usam o ACK automático do jogo e a gravação imediata do `saveRequested` logo depois. Uma queda entre os dois volta à revisão anterior, que é coerente. O véu de ENTRADA/RETORNO fica no mínimo 0,4 s.
3. Chave nova `ultimoAndar.quarantine.v1`, para diagnóstico de dado incompatível ou corrompido.
4. A fixture 1/2 escolhida pelo gancho de QA continua valendo ao recarregar a mesma aba (`sessionStorage`). Sem isso, 1 dos 82 e2e antigos, que recarrega a página, cairia no menu do ciclo. `?stage=3` força o ciclo.
5. Com `?autopause=0` a pausa por `blur` fica desligada. No ciclo, a aba oculta continua pausando e gravando, porque é a suspensão do spec.
6. Avisos locais do resumo da porta (carregador < 30%, vida < 50%, sem frascos) vêm do retrato do HUD, além dos três tipos do jogo.
7. Sem jsdom: a parte visual foi conferida só por smoke e capturas. A T21 deve cobrir U43–U71 em e2e.
8. Painel de detalhes da cabine e cartão `SAI ▼` com texto e CSS, sem os ícones do atlas `loja`.
9. Recarregar com a página viva grava antes de sair (aba oculta). Para testar dado corrompido, o QA deve corromper com a sessão desligada, no menu ou em outro contexto.

**Consumo medido:** `npm test` 2,8 s; build 0,6–2,9 s; e2e 1,1 min. Tokens: indisponível.
