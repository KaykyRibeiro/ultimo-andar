# T07 — Verificação da Etapa 1 (QA_TESTER)

Data: 2026-10-23/24. Executor: Claude Code (Opus 5.5), QA de último recurso. As tentativas anteriores (Codex, Antigravity) não entregaram relatório. As 9 specs que o Antigravity deixou em `tests/e2e/` foram revisadas uma a uma, rodadas e mantidas. A revisão achou um defeito de harness, já corrigido, e lacunas de cobertura, cobertas pela nova spec `tests/e2e/criterios-t07.spec.ts`.

Build testado: `npm run build && npm run preview` (webServer do `playwright.config.ts`), Chromium Desktop do Playwright, URL `/?autopause=0`. Quase tudo roda pelo gancho `window.__ULTIMO_ANDAR__` em passo manual de 60 Hz. As exceções são o HUD e a regressão T05b, que usam teclado real ou sintético no laço em tempo real. Nenhum arquivo de `src/` foi alterado.

## Parecer final

**APROVADO, com observações de baixa gravidade.** Todos os critérios de aceite de T07 foram verificados por testes executados e passaram:

- 8 movimentos × 16 rumos de mira;
- tiro colado em parede em 16 rumos;
- dash em mesa, parede e fosso;
- consumo e conservação de munição em troca e em recarga interrompida;
- uma cápsula por morte;
- morte durante o dash;
- regressão da T05b.

Nenhuma falha de jogo foi encontrada. As observações abaixo não bloqueiam a Etapa 1.

## Evidência executada

| Comando | Resultado |
|---|---|
| `npm run typecheck` | 0 erros, depois de corrigir os tipos DOM nas specs novas |
| `npm test` (vitest) | 9 arquivos, 103 testes passaram |
| `npx playwright test` (1ª) | 46 passaram, 0 falharam (2,0 min) |
| `npx playwright test` (2ª) | 46 passaram, 0 falharam (2,1 min) |
| `npx playwright test` (3ª, final, depois dos ajustes de tipos) | 46 passaram, 0 falharam (1,9 min) |
| Execução inicial, antes da correção do harness | 32 passaram, 2 falharam (`regression-t05b`, ver F-01) |

Relatório HTML: `qa/playwright-report/` (gerado pela última execução). Os traces de falha ficam em `qa/test-results/` quando há falha.

## Matriz de critérios → testes executados

| Critério (fonte) | Teste | Esperado | Observado |
|---|---|---|---|
| Mira: 8 movimentos × 16 rumos (CONC 02, spec §Movimento) | `criterios-t07` › 8×16 | Velocidade igual em diagonal e eixo (155/60 u por passo), direção do movimento normalizada, pernas = rumo do movimento, tronco = setor da mira, tiro e projétil no ângulo da mira, cano a 16 u dos pés, custo de 1 carga | 128 combinações sem divergência (tolerância de 1e-6) |
| Matriz 8×16 (versão herdada) | `movement-aim` › matriz completa | Pernas e setor | Passou |
| Raio morto ≤ 8 inclusivo | `movement-aim` › raio morto | Mantém 180° e setor 8 a 5 u; atualiza a 15 u | Passou |
| Histerese 13,25° / 9,25° | `movement-aim` › histerese | 13,25 → 0; 13,3 → 1; 9,25 → 1; 9,2 → 0 | Passou |
| Histerese na volta 359° → 0° e tiro contínuo | `criterios-t07` › 359→0 | −13,25° → setor 0; −13,3° → 15; −9,25° → 15; −9,2° → 0; mira em 12° no setor 0 dispara a 12° | Passou |
| Tiro colado em parede, 16 rumos (CONC 02 Disparo, W001–W003) | `criterios-t07` › parede | 5 faces (parede interna O/L/S, borda O e N) × 16 rumos × W001 e W003. Nenhum projétil dentro da parede ou cruzando-a, cano nunca atrás da parede, `fired + blocked = 1`, munição cai só quando há emissão | 160 casos sem erro, vários `shotBlockedByWall` |
| Idem (herdado) | `wall-shooting` × 3 | Bloqueio na borda; 16 rumos em 2 faces; inimigo atrás da parede intocado | Passou |
| Dash mesa com saída (144,112) | `dash` › mesa | Termina em (240,112), sem encurtar | Passou |
| Dash mesa sem saída (128,112) | `dash` › mesa sem saída | Para em 150 < x < 151, `shortened` | Passou |
| Dash parede (280,80) | `dash` › parede | 310 < x < 311 | Passou |
| Dash fosso (392,112) | `dash` › fosso | 406 < x < 407 | Passou |
| Dash: direção pela mira, carga gasta em dash nulo, corpo inimigo | `criterios-t07` › dash | Sem WASD, segue a mira. Contra a borda: deslocamento 0, carga gasta, janela mantida. Atravessa E001 e termina livre (folga ≥ 0) | Passou |
| Cargas sequenciais 1,5 s / rejeição sem carga | `dash` › recarga | `dashRejected` com 0 cargas; +1 em 90 passos; +1 em mais 90 | Passou |
| Janela 0,12 s | `dash` › invulnerabilidade | Invulnerável < 0,12 s, vulnerável a partir de 0,12 s | Passou |
| Consumo: 1 carga por ativação, W003 com 6 pellets | `ammo-weapons` › consumo; `criterios-t07` › disparo segurado | Segurar o disparo por 8 s esvazia o carregador: disparos = capacidade (12/6/6), total cai exatamente o número de tiros, reserva intacta, sem recarga automática, 6 pellets em W003 | Passou |
| Conservação na troca 1/2/3/ciclo | `ammo-weapons` › troca | Carregador e reserva de cada espaço preservados | Passou |
| Recarga interrompida (spec: 3/7 → 3/7 → 10/0) | `criterios-t07` › recarga | Troca: 3/7. Voltar e esperar 90 passos: 3/7 (não conclui nem restaura). Dash: 3/7. R e conclusão: 10/0, um `reloadCompleted` com `transferred`=7. W003 1/4: troca → 1/4, conclusão → 5/0 | Passou |
| Recarga: troca, dash, cura, cheia, sem reserva | `ammo-weapons` × 4 | Motivos `weapon-switch` / `dash` / `heal-start` / `full` / `noReserve` | Passou |
| W002 perfuração | `criterios-t07` › W002 | 48 no 1º alvo, 28,8 no 2º, 3º intacto, 1 carga. Um tiro mata dois E001 → duas mortes, uma cápsula por morto | Passou |
| W003 alvo resistente | `criterios-t07` › W003 | 6 acertos, 54 de dano, 1 carga | Passou |
| Cápsula por morte (CONC 02 Loot) | `criterios-t07` › 12 E001 | 12 mortos a tiro (o total vitalício das ondas): 12 `capsuleSpawned`, 12 IDs de inimigo distintos, 12 IDs de cápsula, 12 no chão | Passou |
| Cápsula: W003 sem duplicar; reserva cheia; coleta; expiração 30 s | `capsules-loot` × 5 | 1 cápsula por morte com pellets; reserva cheia deixa a cápsula no chão sem abastecer o carregador; +1 na reserva; expira entre 29 e 30,08 s | Passou |
| Munição: recolher com a ativa cheia, depois trocar (CONC 02 Munição) | `criterios-t07` › 12 E001 | Com W001 em 120/120: a cápsula fica no chão. Ao trocar para W002: coletada no espaço 1, reserva 10 → 11 | Passou |
| Morte durante o dash, por mordida real de E001 | `criterios-t07` › mordida real | E001 com IA real, P07 com 14 de vida. Dash iniciado ~9 passos antes do ATTACK. `damageTaken` 14 entre o 8º e o 10º passo após `dashStarted` (janela vulnerável), `playerDied` com causa, `phase=dead`, dash cancelado, tela de morte visível, nenhum `damageBlocked` | Passou |
| Mordida nos 0,12 s iniciais | `criterios-t07` › mordida bloqueada | 1 `damageBlocked`, 0 dano, vida 100, sem reaplicar na mesma janela | Passou |
| Morte (herdado: vida 0 via fixture, ações bloqueadas, Tentar novamente) | `player-death` × 3 | Sem dash/recarga/tiro/cura depois da morte; reinício com vida 100 | Passou |
| Regressão T05b (D + Espaço) | `regression-t05b` × 3 (teclado real Playwright); `criterios-t07` › sintético | 1 `dashStarted`, 0 `dashRejected`. Caso exato do defeito: keydown D + keydown/keyup de Espaço no mesmo quadro. Mais 3 keydown com `repeat=true` ignorados | Passou |
| HUD DOM (extra, herdado) | `hud-ui` × 5 | Vida, frascos, armas e munição refletidos em `data-hud` | Passou |

## Falhas e observações

### F-01 — Harness: teclas reais perdidas antes do boot da cena (corrigido em `tests/e2e/helpers.ts`)
- Gravidade: média para a suíte; **nenhuma para o jogo**.
- Passos: rodar a suíte completa em paralelo (8 workers).
- Esperado: `regression-t05b` passa.
- Observado: 2 testes falharam com 0 `dashStarted`. Isolados, passam (3/3).
- Causa: `setupGame` só esperava o gancho existir, e o gancho é instalado antes de a cena Phaser registrar os ouvintes de teclado. Sob carga, as teclas chegavam antes da cena.
- Correção: esperar `getState().tick > 2` e o canvas presente. Depois disso, 3 execuções completas sem falha.

### O-01 — Pool de cápsulas (32) expira a mais antiga antes de 30 s (sondagem, não incluída na suíte)
- Gravidade: baixa. Não alcançável na Etapa 1, onde há no máximo 12 E001 por tentativa.
- Passos: 40 `spawnEnemy` + `killEnemy` sem coletar.
- Esperado (spec §Cápsulas): toda cápsula vive 30 s de combate ativo.
- Observado: 40 `capsuleSpawned`, 32 no chão, e as excedentes forçaram `capsuleExpired` das mais antigas.
- Sugestão (GAMEPLAY/DESIGNER): definir a política de pool antes de ondas maiores (CONC 02, "Cem mortes elegíveis").

### O-02 — Origem lógica do tiro é o fallback `pés + mira × 16` (já registrada em T05)
- Gravidade: baixa / decisão de design.
- Observado: confirmado na matriz 8×16, com o cano a 16 u dos pés e o tiro no ângulo contínuo. O ponto `bocaArma` do atlas não é usado. Continua pendente de decisão de DESIGN/ARTE.

### O-03 — Specs herdadas usavam `clearanceEpsilon` 0,05; o JSON define 0,01
- Gravidade: nenhuma (só comentário de teste). As asserções usam faixas de 1 u e continuam válidas.

## Apenas sugerido (não executado)

- **Cem mortes elegíveis** (CONC 02): executei 12 mortes reais e uma sondagem com 40. Cem só faz sentido com a política de pool decidida (O-01).
- **Dash em porta** (CONC 02): não há `locked_door` na arena da Etapa 1.
- Afixos, alvo resistente/favorável por elemento e grupo grande (fichas W00x): afixos e elementos estão fora do escopo da Etapa 1. Os alvos "resistentes" foram simulados só por vida (W002/W003).
- Inventário com quarta arma, loja, baú, persistência, geração e boss: fora do escopo da Etapa 1.
- Acessibilidade (flash e tremor desligados), desempenho e tempo de quadro: não medidos. Falta definir o dispositivo-alvo (CONC 02).
- Firefox/WebKit e mouse real em escala diferente da padrão: só o Chromium Desktop foi executado.
- IA de E001 além da mordida (zigue-zague, perda de visão em 2 s, contorno pela grade) e ondas 2/4/6 até LOOT: cobertos só pelos testes unitários de T05 (`npm test`), sem e2e dedicado nesta tarefa.
- Cura interrompida por dano real: a interrupção da recarga pela cura foi executada; a cura interrompida por mordida só tem cobertura unitária.

## Arquivos alterados (somente área do QA)

- `tests/e2e/helpers.ts`: espera de prontidão da cena (F-01) e tipagem.
- `tests/e2e/criterios-t07.spec.ts`: novo, com 12 testes.
- `qa/etapa1-relatorio.md`: este relatório.
- `qa/playwright-report/`, `qa/test-results/`: saídas regeneradas pelas execuções.

As 8 specs herdadas restantes foram revisadas e mantidas sem alteração.
