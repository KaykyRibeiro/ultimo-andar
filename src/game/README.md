# src/game — combate (Etapa 1, T05) e sobrevivência (Etapa 2, T11)

Responsável: GAMEPLAY_ENGINEER. Estado: **implementação de laboratório**. Os números vêm de `src/data/etapa1.json` (base) e `src/data/etapa2.json` (sobrevivência), ambos **proposta**, sem balanceamento validado. A origem do tiro segue D-019 (proposta-etapa2 adotada pelo gerente) com as medidas provisórias de `assets/etapa2/medidas-canos.json`.

## Como integrar (WEB, `src/main.ts`)

```ts
import { startGame } from './game';
const game = startGame('game', { fallbackOverlay: false, escapeTogglesPause: false });
// v2: { stage: 1 } = fixture de regressão da Etapa 1; { loadout: 'lab' } = três armas (QA). Padrão: Etapa 2 normal.
game.onHudSnapshot((hud) => { /* desenhar HUD DOM */ });
game.onEvent((e) => { /* feedback transitório, tela de morte em e.type === 'playerDied' */ });
// Comandos do HUD (etapa1-hud.md §9.3): game.pause(), game.resume(), game.restart(seed?, { stage?, loadout? }), game.setSetting(k, v)
// Menu aberto: game.setInputEnabled(false), para o canvas não capturar Espaço/Enter/setas/E.
```

- `fallbackOverlay` (padrão true) desenha no canvas um texto mínimo de vida/munição/pausa/morte e, na Etapa 2, a tecla E e o anel de progresso sobre o alvo. Desligue quando o HUD DOM existir. O contorno do alvo de E é desenhado sempre (é do mundo).
- `escapeTogglesPause` (padrão true): Esc pausa dentro do jogo e cancela a comparação com motivo `escape`. Se o WEB tratar Esc pelo menu, passe false e chame `pause()`; a comparação é cancelada com motivo `pause`.
- Ao retomar a pausa ou reativar a entrada, botão esquerdo, WASD e **E** que já estavam pressionados são ignorados até serem soltos (etapa1-hud.md §6). Um E segurado através da pausa não retoma hold.
- Rolagem troca no máximo uma arma a cada 100 ms e só percorre espaços ocupados.
- Cada `KeyboardEvent` gera no máximo uma ação (`keyEdges.ts`). O Phaser 3.90 reentrega o mesmo keydown quando outra tecla está na fila do quadro. Esse era o defeito da T05b.

### O que o WEB precisa adaptar (T12)

Nada que o WEB já consome mudou de nome ou significado; tudo da v2 é campo, evento ou comando novo.
- `loadConfig()` sem argumento continua devolvendo a **fixture da Etapa 1** (três armas), por compatibilidade com `tests/unit/ui`. O jogo usa `loadConfig({ stage: 2 })`. Para valores de jogo da Etapa 2, use `loadConfig({ stage: 2 })` ou o retrato.
- Na Etapa 2 normal, `weapons[]` tem 1 a 3 itens. Os ocupados são sempre o prefixo 0…n−1, então `weapons[slot]` segue válido. `slots[]` tem sempre 3 itens, com `null` para vazio, para os cartões vazios de etapa2-inventario.md §4.1.
- Painel, rótulos, anel, caixa e coração: `hud.interaction`, `hud.groundWeapons`, `hud.crates`, `hud.hearts`, `hud.capsules[].remainingSeconds` e os eventos de §11.2 da T10. As diferenças de nome estão no comentário final de `src/shared/contract.ts`.

## Contrato (`src/shared/contract.ts`, versão 2)

- `HudSnapshot`: nomes de `design/ui/etapa1-hud.md` §9.1 e, a partir da v2, de `design/ui/etapa2-inventario.md` §11.1.
- `GameEvent`: §9.2 da Etapa 1 e §11.2 da Etapa 2, mais eventos de inimigo, cápsula, pool e recurso.
- `GameSnapshot`: estado completo em coordenadas de mundo, para o QA. Na v2 inclui `stage`, `loadout`, `slots`, `groundWeapons`, `crates`, `hearts`, `interaction`, `capsulePool`, `heartPool`, `player.aimReference` (ombro) e `player.muzzle` (origem do próximo tiro).
- As diferenças em relação às propostas de T04 e T10 estão nos comentários finais do arquivo. Principais: `weapons[]` sem null (há `slots[]`), e `capsuleId` numérico com `key` em texto (`supply-01:0`).

## Regras da Etapa 2 implementadas (`design/etapa2/spec-sobrevivencia.md`)

- **Instâncias de arma:** um registro autoritativo por `instanceId`, com definição, família, elemento, raridade, aprimoramento, afixos, carregador, reserva, `nextActivationAt` e localização (espaço ou chão). Mover a arma muda só a localização. IDs nunca se repetem na tentativa. Instância externa inválida (munição fora da capacidade ou não inteira, ID repetido) é rejeitada, sem normalizar para cheia.
- **Início:** normal = `start-w001` 12/48 no espaço 0; W002 2/5 e W003 1/4 no chão; três caixas fechadas (72 cargas nas instâncias). Laboratório = `lab-w001/2/3` 12/48, 6/18, 6/13 e as mesmas armas do chão. O loadout só muda no reinício completo.
- **Seleção:** 1/2/3 num espaço vazio emite `emptySlotSelected` e não muda nada. Arma 0/0 continua selecionável e não ganha carga.
- **E:** candidatos são armas no chão e caixas fechadas a ≤ 32 dos pés, com segmento livre de `pickupBlockTags`. Ordem: distância, arma antes de caixa no empate exato, ID. Com espaço livre, a pressão recolhe para o menor vazio e equipa. Com três armas, a pressão abre a comparação (alvo e espaço travados) e o hold de 0,5 s em tempo de simulação confirma uma única vez. Soltar zera o progresso e mantém o painel. Cancelam: alvo sumir, alcance, visão, troca de espaço, dash, Q, pausa/Esc e morte. Dano não letal não cancela. E durante dash ou Q é rejeitado sem fila, e Q não é interrompido. Recarga só é cancelada quando a transação muda a arma (`reloadCancelled` com motivo `weapon-transfer`).
- **Troca:** é atômica. A ativa vai ao ponto do pickup com ID, munição, afixos e cadência, e a recebida ocupa o mesmo espaço. Uma pressão = uma transação (`interaction.requiresRelease`). Repegar não restaura nada.
- **Caixas:** uma pressão abre e cria 6 cápsulas físicas num raio de 24, a 0°…300°, coletáveis a partir do passo seguinte. Ponto inválido vai ao ponto livre alcançável mais próximo da mesma componente de chão (desempate: menor y, depois x). Não há crédito direto nem segundo lote.
- **Coração:** rolagem independente de 4% por morte elegível de E001 (classe fraco), na stream `loot-heart` separada. Coleta automática a ≤ 20 só com vida faltando: soma min(10, máx − atual), sem sobrecura e sem encher frasco. Se completar a vida durante Q, o frasco cancela sem consumo.
- **Expiração:** cápsula 30 s e coração 20 s de combate ativo. A idade não avança em pausa, LOOT nem morte. No empate exato, a expiração vence a coleta.
- **Garantia de cápsula (O-01):** os registros vivos nunca são descartados por falta de espaço. A capacidade começa em 32 e dobra (`pickupPoolGrown`): 100 cápsulas → 128. Os sprites também crescem (`GrowingPool`). Vale também para a fixture da Etapa 1.
- **Ordem do passo:** ações prioritárias → tiro → movimento → impactos/mortes → [viva] expiração → corações → cápsulas → E → conclusões de recarga/cura/dash → ondas.
- **D-019 (origem do tiro):** mira, setor e raio morto medidos do ombro S = pés + (0, −25). O cano M = pés + (bocaArma de `disparo/f00` − pivô) vem de `medidas-canos.json` por arma e rumo, sem girar o deslocamento. A direção é M → cursor quando o cursor está fora do raio morto e a direção fica a ≤ 13,25° do centro da pose; senão, a mira contínua do ombro. A varredura pés → M com o raio do projétil acontece antes do débito, e o projétil nasce em M. Anchor ausente rejeita o tiro (`assetError`), sem voltar ao fallback. O tronco usa o atlas da arma ativa (`p07-tronco`, `p07-tronco-w002`, `p07-tronco-w003`) e a emissão coincide com `disparo/f00`.

## Gancho de QA: `window.__ULTIMO_ANDAR__`

- `getState()`, `getHudState()` e `getEvents(desdeIndice)`: registro circular com os últimos 1000 eventos.
- `commands`:
  - Simulação: `setManualStepping(true)` + `step(n)` para avançar passos fixos determinísticos; `advanceTime(segundos)` avança ceil(s × 60) passos; `restart(seed?, { stage?, loadout? })`, `pause`, `resume`.
  - Entrada: `setInput({move, aim, fire})` substitui teclado e mouse; `null` devolve o controle, inclusive o de E. `action('dash' | 'reload' | 'heal' | 'weapon-1' | … | 'interact')`.
  - E: `interact()` = toque (uma borda, sem segurar); `setInteractHeld(true|false)` = nível segurado, e a descida também gera a borda, como a tecla real.
  - Fixtures: `setPlayerPosition`, `setPlayerHealth`, `setAim`, `setWeaponAmmo`, `setDashCharges`, `setFlasks`, `setCriticalEnabled`, `setPlayerInvulnerable`, `setWavesEnabled`, `spawnEnemy(x, y, {health, frozen})`, `killEnemy`, `clearEnemies`, `spawnCapsule`. Na v2: `spawnWeapon(x, y, {definitionId, magazine?, reserve?, affixes?, instanceId?})`, `spawnCrate(x, y, {instanceId?})`, `spawnHeart(x, y)` e `setNextHeartRolls([valores])`, que força as próximas rolagens de coração.
- Conversão de coordenadas: tela lógica = mundo + (0, 4). Com escala S, página = S × tela.
- **Mira na Etapa 2:** `setAim(x, y)` recebe o cursor em mundo e a mira é medida do ombro (`player.aimReference`). Para injetar um ângulo θ, use cursor = S + (cos θ, sen θ) × d. Os testes da Etapa 1 que mediam a partir dos pés devem usar `restart(seed, { stage: 1 })`.

## Estrutura

| Arquivo | Papel |
|---|---|
| `config.ts` | normaliza `etapa1.json` + `etapa2.json` + anchors de cano; `loadConfig({ stage, labLoadout })` |
| `core/aim.ts` | 16 setores, histerese de 2° inclusiva, raio morto de 8 inclusivo, pernas em 8 rumos |
| `core/shotOrigin.ts` | emissor puro D-019 (ombro, cano medido, direção M → cursor) |
| `core/geometry.ts`, `core/arena.ts` | colisão contínua (círculo varrido contra retângulo arredondado), arena, movimento com deslizamento, BFS por tiles |
| `core/dash.ts` | trajeto varrido; bloqueadores absolutos; phaseable e corpos atravessáveis só com destino livre |
| `core/weapons.ts` | instância de arma (identidade + munição), cadência e recarga interrompível por instantes absolutos |
| `core/pickups.ts` | ordenação do alvo de E, espalhamento das caixas, componente de chão, crescimento dos pools |
| `core/enemy.ts` | máquina de estados de E001 |
| `core/waves.ts` | ondas 2/4/6, reserva de ponto, repetição a cada 0,25 s, LOOT |
| `core/simulation.ts` | passo fixo de 60 Hz, inventário, E, pickups, projéteis, dano/proteção, cura, eventos, retrato completo |
| `controller.ts` | laço de passo fixo, fontes de entrada (dispositivo/QA), handle e gancho de QA |
| `hud.ts` | projeção `GameSnapshot → HudSnapshot` (inclui stats de comparação) |
| `phaser/ArenaScene.ts` | entrada e desenho; nenhuma regra de jogo |

Pools: 96 projéteis (fixo) e `sameTypeCap` (20) inimigos. Cápsulas e corações usam registros sem teto, com capacidade inicial de 32 e fator 2. Os IDs de instância nunca se repetem na tentativa.

## Relatório de entrega — T11

**Entregue:**
- Etapa 2 jogável: instâncias de arma, armas no chão, recolher com espaço livre e comparar/trocar com E segurado por 0,5 s, largando a arma com munição, afixos e cadência preservados.
- Caixas de suprimento, coração, expiração congelada em pausa, LOOT e morte, e pool de cápsulas e corações sem perda.
- Início normal só com W001, laboratório como fixture explícita e fixture de regressão da Etapa 1.
- Origem do tiro D-019 com anchors por arma e rumo, e tronco por arma ativa.
- Contrato v2 aditivo (`HudSnapshot`, `GameEvent`, `GameSnapshot`, `GameHandle.restart(seed, options)`), comandos de QA novos e renderização Phaser de armas no chão, caixas, corações, alvo de E e anel.

**Verificado:**
- `npm run typecheck`: saída 0.
- `npm test`: 11 arquivos, 133 testes, todos passaram. Os 103 testes anteriores (jogo e UI) continuam passando: os de jogo rodam na fixture `stage: 1`, e `tests/unit/ui` não foi alterado. Novos: `survival.test.ts` (24) e `shotOrigin.test.ts` (6), que cobrem:
  - recolher com espaço livre;
  - quarta arma: nada antes de 0,5 s e uma troca em 0,5 s, preservando a munição das duas;
  - E ainda segurado não faz segunda troca;
  - repegar a arma largada não restaura munição e preserva a cadência;
  - soltar ou repetir a pressão; pausa, troca de espaço e alcance cancelam;
  - E durante dash e durante Q é rejeitado, e Q continua;
  - recarga com comparação aberta e no commit;
  - ordenação do alvo de E e instância externa inválida;
  - selecionar espaço vazio e arma 0/0 não dá carga;
  - cápsula com reserva cheia fica no chão e é coletada após a troca;
  - caixa abre uma vez com 6 IDs, coleta a partir do passo seguinte, e ponto em sólido é reposicionado;
  - coração só com vida faltando, rolagem < 0,04 e ≥ 0,04, e cancelamento do frasco;
  - expiração de 30 s e 20 s, com empate a favor da expiração; pausa, morte e LOOT congelam;
  - 100 mortes elegíveis = 100 cápsulas únicas, capacidade 128 e zero expirações;
  - nenhum ciclo cria carga (tiro −1, caixa +6 uma única vez);
  - D-019: exemplo do spec (128/130/131, 154); 3 armas × 16 rumos com origem = pés + anchor de `disparo/f00` lido do arquivo de arte; cursor zero, curto e atrás do cano; anchor ausente; cano dentro da parede sem débito; cobertura nos 16 rumos sem atingir E001 atrás do armário.
- `npm run build`: saída 0. O bundle do jogo/UI tem 273 kB (53,7 kB gzip) e inclui `medidas-canos.json`.
- Smoke no Chromium do Playwright com a página real do WEB (`?autopause=0`, Vite na porta 5197, já encerrado), sem erros de página nem de console. Teclado e mouse reais:
  - E toca e recolhe `arena-w002` 2/5 para o espaço 2;
  - com o laboratório, E segurado mostra progresso 0,5 aos 250 ms e troca uma única vez, largando `lab-w001` 12/48 em (144, 176);
  - E na caixa `supply-01` cria 6 cápsulas, e 2 são coletadas no passo seguinte;
  - o tiro de W002 sai em (98, 78) = pés (80, 100) + (18, −22).
  - As capturas de tela foram inspecionadas.

**Arquivos alterados:** `src/game/config.ts`, `src/game/controller.ts`, `src/game/index.ts`, `src/game/hud.ts`, `src/game/keyEdges.ts`, `src/game/core/weapons.ts`, `src/game/core/simulation.ts`, `src/game/core/pickups.ts` (novo), `src/game/core/shotOrigin.ts` (novo), `src/game/phaser/ArenaScene.ts`, `src/game/README.md`, `src/shared/contract.ts`, `tests/unit/game/helpers.ts`, `tests/unit/game/survival.test.ts` (novo) e `tests/unit/game/shotOrigin.test.ts` (novo).

**Pendências e suposições (propostas, não decisões):**
1. `tests/e2e/**` (QA) ainda supõe a Etapa 1: três armas e mira a partir dos pés. Com o novo padrão da página (Etapa 2 normal), esses testes precisam de `restart(seed, { stage: 1 })` ou de adaptação na T13. Não foram executados aqui.
2. WEB (T12): os cartões vazios devem usar `slots[]`, e o painel, os rótulos e o anel devem ler `interaction`. Divergências de nome em relação à T10 estão no comentário final do contrato.
3. O pool de corações usa a capacidade inicial e o fator do pool de cápsulas, porque `etapa2.json` só define `poolPolicy: grow-no-eviction` para corações.
4. O ID estável da cápsula de caixa usa `supply-01:0` (formato da T10). A ordenação "por ID estável" usa o `capsuleId` numérico crescente, que é a ordem de criação.
5. `medidas-canos.json` (343 kB) é importado inteiro no bundle para o emissor puro. Se o tamanho importar, o ARTIST pode gerar um arquivo só com os 48 anchors de `disparo/f00`.
6. A classe "fraco" de E001 vem da proveniência de `etapa1.json` (`inimigos/fraco/e001.md`) e está mapeada em `config.ts`. O designer pode pôr `class` no JSON.
7. Herdadas da T05 e ainda abertas: 'Mordida' e a janela de 5 s estão no código; não há pausa por blur no jogo (o WEB faz).

**Consumo medido:** `npm test` levou 1,3 s e o build 1,7 s. Tokens e custo: indisponível.

## Correção T11b — F-01/U39 (relógios em passos inteiros)

Idade de cápsulas e corações e o hold de E passaram a contar passos inteiros (`ageTicks`, `holdStart` em tick). Os segundos são derivados só na projeção: `CapsuleView/HeartView.remainingSeconds` = passos restantes ÷ 60, que o HUD repassa. Antes, a soma de 1500 × 1/60 dava 5,0000000000001386 s restantes, e o marcador de 5 s aparecia um passo depois. Agora 1500 passos = 5 exatos. A expiração cai exatamente nos passos 1800 (cápsula) e 1200 (coração). O progresso do hold vale k/30 exato, sem desvio no quadro do anel. Pausa, LOOT e morte continuam congelando, e a expiração continua vencendo a coleta no empate. Recarga e cura já confirmam por instante absoluto com tolerância e não tinham limiar divergente demonstrável, por isso ficaram como estavam.

## Relatório de entrega — T05 (histórico)

Entregou a lógica pura separada da renderização (mira, origem do disparo, dash, munição/recarga, dano/proteção, cura, cápsulas, IA de E001), a cena Phaser, o contrato v1 e o gancho de QA. Origem do tiro da Etapa 1: pés + mira × 16 (`/combat/fallbackMuzzle`), mantida só na fixture `stage: 1` e substituída por D-019 na Etapa 2. T05b: filtro de bordas de tecla (`keyEdges.ts`) contra o dash duplicado.
