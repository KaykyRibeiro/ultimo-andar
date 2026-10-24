# T13 — Verificação da Etapa 2 — QA_TESTER

Data: 2026-10-24. Executor: Codex, QA principal. Task `task_8703b3deb661`, Dispatch `ctx_2c40862be19b`.

**Parecer atual — T13b: APROVADO nos critérios automatizados da Etapa 2.** Após T11b, três baterias consecutivas passaram **82/82**, sem retries, ignorados ou falhas intermitentes reportadas; **F-01/U39 encerrada por reverificação executada**. Detalhes na seção T13b ao final; o histórico abaixo corresponde à T13 anterior à correção e permanece preservado.

## Entregue

34 testes novos: 19 de sobrevivência, 12 de HUD e 3 da origem do tiro D-019. As 46 verificações herdadas da Etapa 1 continuam na suíte. O helper agora reinicia explicitamente na Etapa 1 por padrão; os testes novos pedem `stage: 2`, início normal ou laboratório conforme o cenário. Isso preserva as referências distintas da mira (pés na Etapa 1, ombro na Etapa 2).

**Parecer final da T13 (histórico): REPROVADO COM FALHA F-01, de baixa gravidade.** As três execuções completas tiveram o mesmo resultado: 79/80 testes aprovados e falha em U39. Os resultados são reproduzíveis, mas o requisito de três execuções inteiramente verdes não foi atendido. Nenhum arquivo do produto foi corrigido pelo QA.

Fontes lidas: AGENTS.md, ficha QA_TESTER, tarefa da Etapa 2, matriz CONC/producao/02_criterios_qa.md, CONC/sistemas/04_inventario_municao_e_loot.md, spec-sobrevivencia.md, etapa2-inventario.md, relatório da Etapa 1, README e contrato público do jogo e decisão D-019. Os valores de laboratório continuam propostas adotadas para a etapa, sem aprovação de balanceamento pelo QA.

## Verificado — ambiente e comandos

Página real compilada por Vite, `http://localhost:4173/?autopause=0`; Chromium Desktop Playwright, 1280 × 720, Windows, Node v24.18.0, Chromium 156.0.8078.4. Testes determinísticos usam `window.__ULTIMO_ANDAR__`, seed 707001 e passos manuais de 60 Hz; os testes de teclado, clique, menus e persistência usam também entradas reais. Autopause desativado evita que foco entre workers altere a fixture. Quatro workers Playwright são processos de teste, sem criação de agentes.

| Comando | Resultado executado |
|---|---|
| `npm.cmd run typecheck` | Saída 0, incluindo as specs E2E |
| `npm.cmd test`, isolado | 12 arquivos, 160 testes passaram, 1,95 s |
| `npm.cmd run build` | Saída 0, Vite: 1,68 s; bundle principal `index-D2iaB6af.js` |
| `npx.cmd playwright test --workers=4 --reporter=list,html,json --output=qa/test-results-t13-final1` | 79 passaram, 1 falhou, 0 ignorados e 0 flaky; 85,22 s |
| Mesmo comando, `--output=qa/test-results-t13-final2` | 79 passaram, 1 falhou, 0 ignorados e 0 flaky; 82,77 s |
| Mesmo comando, `--output=qa/test-results-t13-final3` | 79 passaram, 1 falhou, 0 ignorados e 0 flaky; 95,72 s |

Logs/JSON de execução: `qa/etapa2-final1.*`, `qa/etapa2-final2.*`, `qa/etapa2-final3.*`; metadados e hashes SHA-256 em `qa/etapa2-execucoes.json`. Os hashes de todos os arquivos de `src/**` antes e depois das três baterias são idênticos. HTML da última bateria em `qa/playwright-report/index.html`, traces e capturas em `qa/test-results-t13-final*/`. O comando Playwright foi invocado pelo entrypoint Node instalado, com os mesmos argumentos acima, para guardar a saída e o código de retorno sem a interferência do redirecionamento de stderr do PowerShell.

Uma execução de unidade concorrente ao Chromium teve 158/160, com dois timeouts de 5 s nas varreduras extensas de UI; sem mudar código ou timeout, a execução isolada passou 160/160. Não foi considerada defeito funcional nem omitida. O primeiro uso de `npm` foi recusado pela ExecutionPolicy do PowerShell; `npm.cmd` funcionou sem alterar a política do sistema.

## Verificado — critérios funcionais executados

Em todos os casos desta tabela, o resultado observado correspondeu ao esperado nas execuções concluídas.

| Critério / teste | Passos e esperado | Evidência observada |
|---|---|---|
| Início normal / arma parcial | Reiniciar Etapa 2; selecionar espaços vazios; E nas W002/W003 | Só `start-w001` 12/48, dois vazios; chão 2/5 e 1/4; três caixas. Seleção de vazio não concede arma/carga; E ocupa o menor vazio, equipa e preserva ID/munição |
| Quarta arma, confirmar troca | Laboratório, W001 3/7; criar W003 1/2 com afixo opaco; segurar E | Nenhuma transferência antes de 0,5 s; uma em exatamente 0,5 s. W003 entra 1/2 com ID/afixo; W001 fica 3/7 no ponto do pickup (420,176) |
| Repegar arma largada | Manter E mais 120 passos; soltar e confirmar duas novas trocas | A pressão inicial só troca uma vez. ID, afixo e munição continuam iguais ao repegar; nenhuma duplicação de IDs entre chão e espaços |
| Hold interrompido | Soltar aos 18 passos (0,3 s) e voltar a segurar | Progresso 0,6 → 0, painel mantido; nova pressão conta 0,5 s completos |
| Comparação sem pausa / registro vivo | Abrir painel; mover, atirar; IA ativa; coletar cápsula antes de confirmar | Tick, movimento, aproximação de E001 e idade da cápsula continuam. Um tiro e uma coleta alteram a arma; a W001 largada guarda o estado atual 11/49 |
| E durante dash | Dash e E no mesmo passo; manter E depois do dash; soltar/pressionar | `interactionRejected: dash`, nenhuma ação enfileirada; nova pressão válida recolhe |
| E durante Q | Ferir, iniciar Q e pressionar E | `interactionRejected: heal`; cura não interrompida, vida 50→85 e frascos 2→1; E segurado não recolhe após a cura |
| E durante recarga | Comparar durante R; confirmar antes da conclusão | Painel sozinho preserva `reloading`; commit cancela por `weapon-transfer`, sem `reloadCompleted`; arma largada 3/7 |
| Caixa e pickup durante R | Abrir caixa durante R; depois recolher com espaço livre | Caixa não cancela R; equipar a arma recolhida cancela sem transferência parcial |
| Cápsula com reserva cheia | W001 0/120, cápsula ao alcance, depois selecionar W002 | Permanece mesmo com carregador vazio. Troca coleta uma vez só na reserva de W002 18→19; W001 continua 0/120 |
| Expiração exata | Criar pickup longe; avançar 1799/1199 passos; entrar no alcance no passo final | Cápsula expira em 30 s, coração em 20 s; expiração vence coleta, sem munição ou cura |
| Pausa | Avançar 10 s; pausar; pedir 40 s; retomar | Tick e idades congelados na pausa. Coração expira depois de mais 10 s ativos e cápsula depois de mais 20 |
| LOOT | Eliminar as 12 criaturas das ondas por comandos QA; criar pickups; avançar 40 s | Estado LOOT alcançado, idades/IDs conservados, movimento/interação continuam e E recolhe W002 |
| Caixa finita | Uma pressão na caixa; verificar commit e próximo passo; repetir | Exatamente seis cápsulas físicas com chaves supply-01:0…5 a raio 24, reserva intacta no commit; coleta só a partir do próximo passo; caixa aberta não volta a ser alvo nem gera outro lote |
| Coração cheio/ferido | Coração ao alcance com vida 100; depois vida 50 e 95 | Cheio permanece; cura 10 e depois 5, sem sobrecura ou frascos extras. Coração durante Q que completa a vida cancela o frasco sem consumir |
| Chance/deduplicação de coração | Forçar rolagens 0,0399 / 0,04 / 0,5; repetir kill da mesma instância | Um coração no caso <4%; três cápsulas garantidas. Callback repetido não rerrola nem duplica recompensa. Não é medição estatística da frequência |
| 100 mortes elegíveis — O-01 | Spawn/kill de 100 E001 por comandos QA em menos de 30 s, longe de P07, sem coleta | 100 cápsulas, 100 IDs/chaves/origens únicas, capacidade 128, zero expirações por capacidade; JSON anexado e captura inspecionada. A imagem demonstra renderização além do antigo teto 32; não houve contagem automatizada independente de 100 sprites |
| Morte simultânea com coleta | Vida 14, mordida real de E001; inserir coração/cápsula e pedir E no passo que completa o telegráfico | Dano 14 e morte; nenhuma coleta, cura ou arma adquirida; cápsula e coração permanecem, reserva 48. Nenhuma fixture de vida zero substituiu a mordida |
| Conservação | Oito ciclos de E/recarga; um tiro; abrir e repetir E nas três caixas | Trocas/recarga conservam a soma nas instâncias + cápsulas; tiro −1; caixas +18 físicas no total, sem renovação |

As mortes de 100 inimigos e o encerramento das ondas usam comandos QA que exercitam o caminho de morte do jogo. A regressão herdada inclui também 12 mortes efetivas a tiro e mortes por mordida. Não se confunde fixture de contagem com playtest de uma horda de 100 inimigos simultâneos.

## Verificado — HUD, D-019 e regressão

| Grupo | Executado e observado |
|---|---|
| U21/U22/U23/U26 | Cartões vazios com borda tracejada, recusa com texto, seleção preservada, ciclo só entre ocupados, elemento ■ e raridade em texto; coleta mostra NOVA/munição parcial. Captura em escala de cinza inspecionável |
| U24/U25 | Limites 31/32/33 e alvo único com desempate por distância/tipo/ID. Sondagem adicional com arma existente em (170,90): P07 em (150,106) tem segmento barrado pela quina da mesa e não tem alvo; em (150,86), o mesmo ID vira alvo. Evidência em `qa/etapa2-sondagem-cobertura.json`; a tentativa de fixture dentro da mesa da spec não é usada como prova de visão |
| U27/U28/U29/U30 | Comparação viva; todos os 17 campos do contrato, agrupados em 13 linhas, nenhum/nenhum e nenhum DPS; marcadores de dano/intervalo/custo/alcance/capacidade corretos; munição DOM 11/12 e 49/120 após tiro/coleta; linha qualitativa de troca ocupa as duas colunas |
| U31/U32 | Anel f09 aos 0,3 s, zero ao soltar, f15 só após 0,5 s, Solte E após commit; manter pressionado não repete |
| U33/U35/U41 | Cancelamento por seleção, dash, Q, alcance e pausa; painel sem controles focáveis e com pointer-events:none; clique real dispara. Sequência somente por teclado recolhe, confirma quarta arma, muda espaço e cancela por Esc |
| U34 | Grade de 702 pontos a cada 16 unidades, aguardando renderização DOM; zero interseções dos elementos visíveis testados com o quadrado de segurança da mira. Painel visitou posições altas/baixas; JSON anexado |
| U36/U37/U38 | Prompt de caixa e +6 físicas, aviso de reserva cheia com/sem alternativas [2][3], coração cheio permanece; coração coletado produz barra com listras, +10 e vida atualizada |
| U39 | Falha F-01 no limiar exato da cápsula. Asserções posteriores de congelamento DOM e 5→4 pontos desta spec ficam não executadas nessa bateria; pausa/LOOT da idade dos pickups foram verificadas independentemente nos testes funcionais |
| U40 | Estilos DOM (opacidade/filtro/visibilidade/display) amostrados por 1 s com reduzir flashes: sem mais de três alternâncias por elemento testado. Isso não mede todo o canvas nem uma sessão de acessibilidade |
| Configurações | Reduzir flashes persiste após reload; JSON inválido e localStorage bloqueado retornam padrões; escrita bloqueada não impede mudar a preferência na sessão |
| D-019: 48 emissões | 3 armas × 16 setores: muzzle do evento = pés + anchor de disparo/f00 lido do arquivo de arte, ombro (x,y−25), custo unitário e ângulo contínuo até cursor. JSON com todas as origens anexado |
| D-019: cursor e cobertura | Cursor no ombro/5/8/9 unidades preserva frente; histerese 13,25/13,3/9,25/9,2. 3 armas × 16 setores × 3 faces = 144 casos sem nascimento dentro ou travessia de parede; emissão ou bloqueio e débito compatíveis |
| Etapa 1 inteira | Os 46 testes herdados passaram em cada uma das três execuções finais (138/138), incluindo 8×16, paredes, dash, munição/recarga, cápsulas, morte e regressão T05b. O fallback de 16 unidades é usado apenas na fixture explícita da Etapa 1 |

## Falhas — passos, esperado, observado e gravidade

### F-01 — U39: marcador de expiração omitido no instante exato de cinco segundos restantes

**Gravidade: baixa. Estado: aberto, encaminhado ao AGENT_MANAGER, sem correção de produto pelo QA.**

Reprodução executada no build real:

1. Reiniciar com `restart(707001,{stage:2,loadout:'lab'})`, passo manual e ondas desligadas; fixar mira em (300,280).
2. W001 12/120; criar cápsula nos pés e avançar um passo; mover P07 a (400,176).
3. Criar outra cápsula em (500,100); avançar 10 s; criar coração em (500,130); avançar 15 s.
4. Aguardar dois requestAnimationFrame sem avançar a simulação e consultar o marcador pelo data-item retornado no spawn.

Esperado: a cápsula de 25 s de idade aparece com ampulheta e cinco pontos, assim como o coração de 15 s. A comparação deve tratar a precisão numérica do relógio de 60 Hz de forma consistente com os tempos especificados.

Observado: `remainingSeconds = 5.0000000000001386` na cápsula e ausência do marcador dela; coração com `4.999999999999675` tem cinco pontos. Um passo depois a cápsula fica em `4.983333333333473` e seu marcador aparece. O atraso observado equivale a um passo (≈16,67 ms de simulação); munição e expiração final não se perderam. Em passo manual, esperar mais tempo de parede não resolve.

Limite de interpretação: a UI especifica atualização em até um quadro de 60 Hz. O atraso observado é de um passo, sem evidência de atraso maior em jogo contínuo. A falha estrita de fronteira da suíte e a precisão numérica ficam registradas; não se afirma que haja risco de perder pickups ou um defeito perceptível de temporização. Cabe ao gerente decidir eventual aceite desta diferença, sem ocultar que a suíte atual permanece vermelha.

Provável causa, por inspeção de código: `src/ui/inventory.ts:438` usa `remainingSeconds <= EXPIRY_WARNING_SECONDS` sem tolerância, embora o cálculo de pontos na mesma unidade já use epsilon. É diagnóstico por leitura, não alteração nem decisão de implementação.

Evidências: `qa/etapa2-sondagem-u39.json`, teste `survival-ui-t13` U37/U39 e `qa/test-results-t13-final1/**/trace.zip` (também final2/final3). O teste falhou depois de selecionar corretamente o ID, nas três baterias; não se reclassificou a falha como aprovação pela sua baixa gravidade. O gerente pode avaliar o aceite, mantendo a divergência explícita.

## Ajustes do harness e autorização

Foram feitas duas rodadas iniciais de ajustes, sem alterar requisitos ou produto: (1) alinhar pickups ao 33º passo do telegráfico real, evitando que a cura ocorresse antes da mordida; (2) respeitar glyph de munição baixa, linha qualitativa que ocupa duas colunas, histórico de eventos preservado entre reinícios, fallback de rótulo quando não cabe e prioridade do aviso de carregador vazio. Essas falhas iniciais eram expectativas/fixtures de teste.

A bateria exploratória completa teve 79/80: o seletor genérico de cápsulas encontrou dois marcadores corretos. Após atingir as duas rodadas previstas em AGENTS.md, o QA perguntou via Orca; o gerente autorizou expressamente a terceira rodada: “Autorizar ajuste de harness. É defeito do teste, não do jogo: selecione pelo data-item real e rode as três execuções finais. Registre no relatório as três rodadas de ajuste de harness como exceção autorizada pelo gerente. Se depois disso surgir falha de produto, não corrija: reporte com passos e gravidade.” Foi ajustado apenas o seletor pelo ID; isso revelou F-01. Não houve quarta rodada nem correção de `src/**` pelo QA.

## Apenas sugerido / não executado

- U42: sessão moderada com três pessoas sem conhecimento do jogo. Nenhuma pessoa foi recrutada nem resultado de usabilidade inventado.
- D-019: inspeção visual quadro a quadro de todas as 48 combinações idle→disparo→recuo, com medição independente de pixels do cano. As 48 origens lógicas foram comparadas aos dados de arte; isso não equivale a aprovar toda a animação visual.
- Contagem automatizada de 100 sprites renderizados distintos; a contagem autoritativa e a expansão visual além de 32 têm evidência, com captura inspecionada.
- Testar todos os cancelamentos menos comuns (alvo removido/visão perdida durante hold), commit no mesmo passo da conclusão de recarga, troca no último passo de dano não letal e morte simultânea de P07 e do último inimigo.
- Repetir todo U34 com cada elemento em todas as âncoras, configurações de escala e tamanhos de janela; a grade executada usa uma disposição inicial da arena e movimentação automática do painel.
- Verificar marcadores DOM em LOOT, além do congelamento da idade já executado. As asserções de pausa DOM/5→4 da spec U39 precisam passar após F-01.
- Firefox/WebKit, celular/toque, FPS obrigatório, memória em sessão prolongada e fotosensibilidade de toda a renderização. Não se declarou aprovação de desempenho; falta dispositivo-alvo.
- Compra, ímã/portas, baú, persistência de partida/reentrada, boss, geração, economia e afixos com efeito: fora da Etapa 2. Afixos opacos foram usados só para preservação de dados.

## Arquivos alterados

- `tests/e2e/helpers.ts`: seleção explícita de etapa/loadout no setup.
- `tests/e2e/survival-t13.spec.ts`: 19 testes novos.
- `tests/e2e/survival-ui-t13.spec.ts`: 12 testes novos.
- `tests/e2e/shot-origin-t13.spec.ts`: 3 testes novos.
- `qa/etapa2-relatorio.md`: relatório.
- `qa/etapa2-*.json`, `qa/etapa2-*.log`, `qa/playwright-report/**`, `qa/test-results*/**`: saídas de execução, capturas, anexos e traces.

`qa/etapa1-relatorio.md`, arquivos de concepção, configurações e fontes do jogo/UI não foram editados pelo QA.

## Pendências / bloqueios

- F-01 aberta: encaminhar ao responsável WEB/gerente. Não foi autorizada nem feita correção de produto pelo QA.
- Três repetições concluídas com a mesma falha; obter três execuções verdes após encaminhamento de F-01 ou decisão explícita do gerente sobre a tolerância de fronteira.
- Fazer U42 e as verificações sugeridas quando autorizadas; elas não foram usadas para aprovar requisitos sem evidência.

## Consumo medido

Unidade isolada final: 160 testes em 1,95 s. Build Vite: 1,68 s. Baterias finais: 85,22 / 82,77 / 95,72 s (263,71 s somados pelos reporters). Foram 240 execuções de teste E2E nessas baterias: 237 aprovadas e três falhas do mesmo cenário, sem retries, skips ou flaky reportado. Tokens, custo e duração total do agente: indisponível. Nenhuma API paga de trabalho foi chamada; apenas ferramentas locais e assinatura da sessão.

---

## Reverificação T13b — após T11b — 2026-10-24

Task `task_7c3169eaf57b`, Dispatch `ctx_761145150b10`. Esta seção atualiza o parecer da Etapa 2; o diagnóstico, os traces e os resultados anteriores de F-01 permanecem acima e nos arquivos originais.

### Entregue

Duas verificações de fronteira em `tests/e2e/reverification-t13b.spec.ts`, elevando a suíte completa a 82 testes: 46 herdados da Etapa 1 e 36 da Etapa 2/reverificação. O teste U31/U32 herdado passou a controlar o tempo de parede do navegador somente durante a observação do feedback transitório. Nenhum arquivo de `src/**` foi alterado pelo QA.

**Parecer final T13b: APROVADO. F-01/U39 encerrada.** A execução dirigida passou 4/4 e a mesma versão da suíte passou 82/82 em três baterias completas consecutivas, sem retries, skips ou flaky reportado. A aprovação se refere aos critérios automatizados desta etapa, mantendo explícitas as verificações apenas sugeridas.

### Verificado — T13b

Página compilada real, `/?autopause=0`, Chromium 156.0.8078.4, viewport 1280 × 720, seed 707001, passo de simulação 60 Hz. `npm.cmd run build` passou (inclui typecheck; Vite 540 ms), com bundle `index-BQAG7PQ0.js`. `npm.cmd run typecheck` passou novamente após os ajustes de teste. A informação de 164/164 testes unitários foi fornecida pelo gerente; não foi reexecutada pelo QA nesta T13b.

| Verificação executada | Esperado | Observado |
|---|---|---|
| U39 herdada, sem alterar suas expectativas | Marcador com 5 pontos, pausa conserva os valores, retomada mostra 4 pontos | Passou na execução dirigida e nas três baterias anteriores ao ajuste final do harness |
| Sondagem aos 1499 passos de idade da cápsula / 899 do coração | Restam 301/60 s; marcador ainda ausente | Exatamente 301/60 nos dois pickups; marcador ausente |
| Sondagem aos 1500 passos de idade da cápsula / 900 do coração | Idades 25/15 s; remainingSeconds=5 exato; ambos com 5 pontos | Todos os valores coincidiram exatamente, sem tolerância adicionada à asserção |
| Pausa e retomada na fronteira | 40 s solicitados em pausa não avançam tick/idade/pontos; mais 60 passos ativos resultam em 4 s e 4 pontos | Dados conservados na pausa; remainingSeconds=4 exato e quatro pontos ao retomar. A camada visual é ocultada pelo menu, sem perda do dado |
| Anel, todos os k de 0 a 30 | Progresso k/30 antes do commit; quadro f[floor(k/2)]; zero trocas até k=29; uma em k=30 | 31 amostras corretas; f00,f00,f01,f01,…,f14,f14,f15; nenhuma troca adicional mantendo E por mais 90 passos |
| Feedback transitório de confirmação | f15 dentro da janela de 300 ms; volta a f00 depois | Passou com relógio controlado, conservando a duração de produto e sem modificar o código da UI |

Sondagem e dados dos 31 limiares extraídos dos anexos reais do Playwright: `qa/etapa2-t13b-sondagem-u39.json` e `qa/etapa2-t13b-limiares-e.json`. O tick absoluto inclui o passo anterior à criação do pickup; 1500/900 são as idades em passos desde a criação, não o número absoluto da tentativa.

### Execuções e ajustes do harness — T13b

O limite de duas rodadas de ajuste de harness foi respeitado:

1. O teste novo comparava a visibilidade do marcador durante a pausa à visibilidade em combate. A UI esconde a camada de sobrevivência no menu; foi corrigida a captura para comparar os valores conservados no DOM, como já fazia a U39 herdada. A condição numérica de 5 s exatos permaneceu estrita. A dirigida inicial teve 3/4; após o ajuste, 4/4 em 3,80 s.
2. A primeira sequência completa teve **82/82 em 90,36 s**, **82/82 em 83,54 s** e **81/82 em 94,78 s**. A única falha foi U31/U32 herdada, que observou f00 após o feedback f15 de 300 ms terminar durante chamadas remotas/asserções sob carga. A nova verificação dos 31 limiares, capturada dentro da página, passou nas três, assim como U39. Foi instalado o relógio Playwright antes de uma nova navegação desse teste, com avanços explícitos de renderização e checagem de que f15 termina após a janela; não se aumentou duração, timeout nem retries do produto. A dirigida após esse ajuste passou 4/4 em 3,97 s.

Evidência da sequência anterior: `qa/etapa2-t13b-final1.json` a `final3.json`, respectivos logs, `qa/etapa2-t13b-execucoes.json` e trace em `qa/test-results-t13b-final3/**/trace.zip`. Os artefatos foram mantidos. A sequência final usa arquivos novos `qa/etapa2-t13b-estavel1.*` a `estavel3.*`, sem sobrescrever as falhas anteriores.

Sequência final, executada pelo entrypoint Node do Playwright com argumentos `test --workers=4 --reporter=list,html,json --output=qa/test-results-t13b-estavelN`:

| Bateria | Início UTC | Resultado | Duração medida |
|---|---|---|---|
| estável 1 | 2026-10-24 05:46:02 | 82/82; saída 0; zero retries/skips/flaky | 80,55 s |
| estável 2 | 2026-10-24 05:47:23 | 82/82; saída 0; zero retries/skips/flaky | 81,48 s |
| estável 3 | 2026-10-24 05:48:45 | 82/82; saída 0; zero retries/skips/flaky | 81,96 s |

Os 46 testes da Etapa 1 passaram em cada bateria (138/138 execuções), assim como os 36 da Etapa 2/reverificação (108/108). Os hashes SHA-256 confirmam `src/**` idêntico do início ao fim da T13b e `tests/e2e/**` idêntico nas três baterias finais; flags de verificação e resultados estão em `qa/etapa2-t13b-estabilidade.json`. Não foi necessária terceira rodada de ajuste de harness nem correção de produto pelo QA.

Evidências finais: logs e JSON em `qa/etapa2-t13b-estavel1.*`, `estavel2.*`, `estavel3.*`; capturas/anexos em `qa/test-results-t13b-estavel1/` a `estavel3/`; HTML da última bateria em `qa/playwright-report-t13b/index.html`. O HTML e os traces da T13 anterior continuam em seus caminhos originais.

### Arquivos alterados — T13b

- `tests/e2e/reverification-t13b.spec.ts`: dois testes de fronteira pelo contrato público.
- `tests/e2e/survival-ui-t13.spec.ts`: relógio controlado no U31/U32 e observação de f15→f00 após a janela.
- `qa/etapa2-relatorio.md`: esta seção e indicação do histórico.
- `qa/etapa2-t13b-*.json`, `qa/etapa2-t13b-*.log`, `qa/test-results-t13b-*/**` e `qa/playwright-report-t13b/**`: saídas, metadados, anexos e traces.

### Pendências / bloqueios — T13b

Sem bloqueio técnico nos critérios executados. F-01 está encerrada e o requisito das três baterias completas verdes foi atendido. As asserções DOM de pausa/5→4 da U39, antes interrompidas pela falha, agora foram executadas e passaram.

U42, marcadores DOM em LOOT (a idade segue coberta), medição visual independente de todos os anchors, desempenho/dispositivos e as demais verificações apenas sugeridas da T13 continuam não executadas; não são promovidas a evidência pela correção de F-01.

### Consumo medido — T13b

Dirigidas finais de cada rodada: 3,80 s e 3,97 s. Sequência completa anterior: 90,36 / 83,54 / 94,78 s. Sequência final estável: 80,55 / 81,48 / 81,96 s, total de 243,98 s e 246 execuções aprovadas. Tokens, custo e duração total do agente: indisponível. Nenhuma API paga de trabalho, agente adicional ou publicação.
