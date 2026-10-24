# src/game — combate da Etapa 1 (T05)

Responsável: GAMEPLAY_ENGINEER. Estado: **implementação de laboratório**. Os números vêm todos de `src/data/etapa1.json`, que ainda é proposta-etapa1 e não balanceamento validado.

## Como integrar (WEB, `src/main.ts`)

```ts
import { startGame } from './game';
const game = startGame('game', { fallbackOverlay: false, escapeTogglesPause: false });
game.onHudSnapshot((hud) => { /* desenhar HUD DOM */ });
game.onEvent((e) => { /* feedback transitório, tela de morte em e.type === 'playerDied' */ });
// Comandos do HUD (etapa1-hud.md §9.3): game.pause(), game.resume(), game.restart(), game.setSetting(k, v)
// Menu aberto: game.setInputEnabled(false), para o canvas não capturar Espaço/Enter/setas.
```

- `fallbackOverlay` (padrão true) desenha no canvas um texto mínimo de vida/munição/pausa/morte, com Enter para reiniciar. Desligue quando o HUD DOM existir.
- `escapeTogglesPause` (padrão true): Esc pausa dentro do jogo. Se o WEB tratar Esc pelo menu, passe false e chame `pause()`/`resume()`.
- Ao retomar a pausa ou reativar a entrada, botão esquerdo e WASD que já estavam pressionados são ignorados até serem soltos (etapa1-hud.md §6). Teclas de ação reagem só a um aperto novo, porque repetições automáticas do teclado são ignoradas.
- Rolagem troca no máximo uma arma a cada 100 ms.
- Cada `KeyboardEvent` gera no máximo uma ação (`keyEdges.ts`). O Phaser 3.90 reentrega o mesmo keydown quando outra tecla está na fila do quadro. Esse era o defeito da T05b: dash duplicado com direção segurada.

## Contrato (`src/shared/contract.ts`)

- `HudSnapshot`: nomes de `design/ui/etapa1-hud.md` §9.1, recebido a cada quadro.
- `GameEvent`: nomes de §9.2 (`shotFired`, `reloadCancelled`, `playerDied`, …) e mais alguns eventos de inimigo e cápsula.
- `GameSnapshot`: estado completo em coordenadas de mundo, para o QA.
- As diferenças em relação à proposta de T04 estão documentadas no comentário final do arquivo. Exemplos: `stopped` aparece como `WAVE`, e `shotRejected` só é emitido na borda do aperto.
- `playerDied` traz `cause` e `topDamageLast5s` (registro de dano dos últimos 5 s de tempo ativo), além de onda, abates, tempo ativo e seed.

## Gancho de QA: `window.__ULTIMO_ANDAR__`

- `getState()`, `getHudState()` e `getEvents(desdeIndice)`: registro circular com os últimos 1000 eventos.
- `commands`:
  - Simulação: `setManualStepping(true)` + `step(n)` para avançar passos fixos determinísticos, `restart(seed?)`, `pause`, `resume`.
  - Entrada: `setInput({move, aim, fire})` substitui teclado e mouse; `null` devolve o controle. `action('dash' | 'reload' | 'heal' | 'weapon-1' | …)`.
  - Fixtures: `setPlayerPosition`, `setPlayerHealth`, `setAim`, `setWeaponAmmo`, `setDashCharges`, `setFlasks`, `setCriticalEnabled`, `setPlayerInvulnerable`, `setWavesEnabled`, `spawnEnemy(x, y, {health, frozen})`, `killEnemy`, `clearEnemies`, `spawnCapsule`.
- Conversão de coordenadas: tela lógica = mundo + (0, 4). Com escala S, página = S × tela.

## Estrutura

| Arquivo | Papel |
|---|---|
| `config.ts` | normaliza `etapa1.json` em tipos; nenhuma constante de balanceamento no código |
| `core/aim.ts` | 16 setores, histerese de 2° inclusiva, raio morto de 8 inclusivo, pernas em 8 rumos |
| `core/geometry.ts`, `core/arena.ts` | colisão contínua (círculo varrido contra retângulo arredondado), arena, movimento com deslizamento, BFS por tiles |
| `core/dash.ts` | trajeto varrido; bloqueadores absolutos; phaseable e corpos atravessáveis só com destino livre |
| `core/weapons.ts` | carregador, reserva, cadência e recarga interrompível por instantes absolutos (sem arredondar durações) |
| `core/enemy.ts` | máquina de estados de E001 |
| `core/waves.ts` | ondas 2/4/6, reserva de ponto, repetição a cada 0,25 s, LOOT |
| `core/simulation.ts` | passo fixo de 60 Hz, projéteis e pools, dano/proteção, cura, cápsulas, eventos, retrato completo |
| `controller.ts` | laço de passo fixo, fontes de entrada (dispositivo/QA), handle e gancho de QA |
| `hud.ts` | projeção `GameSnapshot → HudSnapshot` |
| `phaser/ArenaScene.ts` | entrada e desenho; nenhuma regra de jogo |

Pools fixos: 96 projéteis, 32 cápsulas, `sameTypeCap` (20) inimigos. Os IDs de instância nunca se repetem na tentativa.

## Relatório de entrega — T05

**Entregue:** lógica pura separada da renderização, com mira, origem do disparo testada contra parede, dash varrido, munição e recarga interrompível, dano com proteção pós-dano e invulnerabilidade do dash, cura, cápsulas e IA de E001. Também a cena Phaser com arena fixa, P07 (pernas 8 + tronco 16), W001–W003 em 1/2/3 e rolagem, R, Espaço, Q, Esc, ondas finitas e morte. Fazem parte ainda o contrato tipado do HUD e do QA, o gancho `window.__ULTIMO_ANDAR__` e `startGame(parent, options)`.

**Verificado:**
- `npm run typecheck`: saída 0.
- `npm test`: 7 arquivos e 71 testes passaram. Cobrem: 16 setores e histerese (13,25°/9,25° e a volta 359°→0°); raio morto em 8 e acima de 8; tiro colado em parede em 16 rumos, de dois lados, sem atravessar e sem gastar carga quando bloqueado; dash na mesa (com e sem saída), na parede, no fosso, em corpo inimigo e em 8 direções; recarga 3/7 interrompida por troca, dash e cura, depois concluída em 10/0; uma cápsula por morte (pellets simultâneos e perfuração); W002 48/28,8; W003 54 com 1 carga; janelas de 0,12 s e 0,6 s; ondas 2/4/6 até LOOT; determinismo; retrato do HUD.
- `npm run build`: saída 0, mas o bundle atual não inclui o jogo, porque `src/main.ts` ainda é o stub de T01.
- Smoke manual no Chromium do Playwright, com o Vite em uma página temporária já apagada: sem erros de página. Entradas reais testadas: 1/2/3, rolagem, disparo segurado (3 tiros em 0,7 s), R, D + Espaço, Esc pausa/retoma com o tick congelado, morte e Enter. A captura de tela foi inspecionada.

**Arquivos alterados:** somente `src/game/**`, `src/shared/contract.ts` e `tests/unit/game/**`.

**Pendências e suposições (propostas, não decisões):**
1. **Origem lógica do tiro:** uso o fallback `pés + mira × 16` (`/combat/fallbackMuzzle`), e não `bocaArma` do atlas. O ponto do atlas inclui a altura visual da arma (cerca de −22 em y), o que deslocaria a linha do tiro em relação ao cursor medido a partir dos pés. O projétil é desenhado no ponto lógico, por isso nasce visualmente abaixo do cano desenhado. Precisa de decisão de design e arte.
2. `src/main.ts` ainda é o stub de T01. Cabe a T06 chamar `startGame`.
3. Algumas constantes estão no código, e não no JSON: `attackName = 'Mordida'` (proposta da tela de morte de T04) e a janela de 5 s de `topDamageLast5s` (CONC 09). O designer pode movê-las para o JSON.
4. Não implementado: pausa automática por blur/visibilidade (proposta de T04, cabe ao WEB). A projeção da cápsula para um ponto inválido usa o centro de tile livre mais próximo, sem checar a conectividade do chão; com E001 nunca ocorre, porque os pés dele são sempre válidos.
5. Visual provisório: o tronco usa a arma empunhada W001 para as três armas, e o armário usa o tile de caixa.

**Consumo medido:** `npm test` levou cerca de 0,8 s e o build cerca de 0,5 s. Tokens e custo: indisponível.
