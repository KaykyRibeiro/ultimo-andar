# tools/perf — medição de desempenho (T22)

Responsável: INFRA_COST_ENGINEER. Mede; não fixa FPS mínimo, porque o proprietário ainda não definiu o dispositivo-alvo (`CONC/producao/02_criterios_qa.md`, nota de desempenho).

## Como rodar

```sh
npm run perf                                        # build + 3 seeds × 3 cenários × 20 s (~3,5 min)
npm run perf -- --segundos 5 --seeds 7 --sem-build   # rodada curta reaproveitando dist/
```

Não rode junto com a suíte e2e: as duas disputam CPU e o resultado deixa de valer.

Saídas:
- `tools/perf/relatorio.md`: tabelas do último resultado, sobrescrito a cada execução;
- `tools/perf/resultados/<data>.json`: dados completos de cada execução, incluindo métricas do CDP e o heap JS.

## O que o script faz (`medir.mjs`)

1. `npm run build` (pulado com `--sem-build`) e `vite preview` na porta 4183.
2. Abre `/?autopause=0` no Chromium headless do Playwright (viewport 1280×720) e registra a máquina.
3. Para cada seed (padrão 1, 42 e 1337), pelo gancho `window.__ULTIMO_ANDAR__`:
   - `newRun(seed)` (stage 3, andar 1);
   - **sala-ondas**: `goToState('EXPLORACAO')` e `goToRoom` da primeira sala com ondas que não é opcional (R1 nas três seeds). As ondas são as do jogo;
   - **carga**: igual à sala-ondas, mais 40 pedidos de `spawnEnemy` E001/E002 em anel a 120 da jogadora, que o jogo limita (máximo medido: 20 vivos). É fixture de pior caso, não jogo normal;
   - **boss**: `goToState('BOSS')`, com B001 e reforços do jogo;
   - em todos: jogadora invulnerável, movimento em círculo, mira girando a 80 de distância, tiro contínuo com W001 e munição reposta a 4 Hz (`setWeaponAmmo`).
4. Descarta 2 s de aquecimento e mede por 20 s em tempo real (sem passo manual):
   - **tempo de quadro**: intervalo entre callbacks de `requestAnimationFrame` (média, p50, p95, p99, máximo e quadros acima de 33,3 ms);
   - **main thread e script por quadro**: `TaskDuration` e `ScriptDuration` do CDP (`Performance.getMetrics`) divididos pelo número de quadros. Mostra quanto do orçamento de 16,7 ms está ocupado, o que o intervalo de rAF esconde quando o quadro cabe no vsync;
   - **entidades** (amostras a 4 Hz via `getState()`): inimigos, projéteis, cápsulas, corações e moedas no chão, e boss. O custo do próprio `getState()` também é medido;
   - **tamanhos** em UTF-8:
     - snapshot persistido, chamando toda função do gancho com `serial` no nome (hoje `commands.serializeRun`, da T19) e medindo o JSON resultante;
     - o retrato de QA e o HUD, como referência;
     - as chaves `ultimoAndar.*` do localStorage.

## Limitações

- O Chromium headless renderiza WebGL por **SwiftShader** (CPU), não pela GPU da máquina. Em navegador com GPU, o custo de desenho deve ser outro; não foi medido aqui.
- O rAF fica preso ao vsync de 60 Hz, então o intervalo médio de 16,67 ms indica apenas que o quadro coube no vsync. Para comparar folga entre versões, use main thread/script por quadro.
- A carga de projéteis é a da W001, com intervalo de 0,3 s: no máximo 2 projéteis em voo. W003 (6 pellets) não foi medida, porque o loadout de laboratório não existe no stage 3.
- Não mede efeitos visuais separadamente: o contrato não expõe contagem de partículas ou efeitos.
- O localStorage aparece vazio porque a persistência do WEB (T20) ainda não existe. Quando existir, o mesmo script passa a medir as chaves `ultimoAndar.*`.

## Máquina usada

- CPU: AMD Ryzen 7 5700G with Radeon Graphics (16 threads lógicas)
- Memória: 13,9 GiB
- Sistema: Windows 11 Pro, Windows_NT 10.0.26300 (x64)
- Node v24.18.0; Chromium 156.0.8078.4 headless (Playwright 1.64.0)
- WebGL: ANGLE / SwiftShader (Vulkan 1.3.0, Subzero)

## Resultados medidos — 2026-10-24 16:16 UTC (`resultados/2026-10-24T16-16-10-206Z.json`)

Build com T18 + T19 em andamento (contrato com `serializeRun`), 20 s por cenário.

| Cenário | Tempo de quadro médio / p95 / p99 (ms), 3 seeds | Pior máx. (ms) | Main thread por quadro (ms) | Script por quadro (ms) | Inimigos máx. | Projéteis máx. |
|---|---|---|---|---|---|---|
| sala-ondas | 16,67–16,69 / 16,70–16,80 / 16,80 | 49,9 (1 quadro, seed 1337) | 6,34–6,55 | 0,75–0,79 | 6 | 2 |
| carga | 16,67 / 16,70–16,80 / 16,80 | 16,8 | 6,77–7,07 | 0,81–0,94 | 20 | 2 |
| boss | 16,67 / 16,70–16,80 / 16,80 | 16,8 | 6,36–6,69 | 0,74–0,83 | 4 (reforços) + B001 | 2 |

Tamanho do snapshot persistido (`serializeRun`, JSON UTF-8):

| Cenário | Seed 1 | Seed 42 | Seed 1337 |
|---|---|---|---|
| sala-ondas | 11.425 B | 11.471 B | 13.391 B |
| carga | 20.825 B | 24.091 B | 23.346 B |
| boss | 12.194 B | 12.212 B | 12.647 B |

O maior valor medido (24.091 B, cerca de 23,5 KiB) é cerca de 1,1% do orçamento proposto de 2 MiB. Perfil (200 KiB): não medido, pois não existe perfil persistido antes da T20.

### Outras execuções registradas

- `2026-10-24T12-46-03-470Z.json` (build T18): seed 1 / boss teve **16 quadros acima de 33,3 ms e um de 250 ms** (p99 33,4). Duas repetições da seed 1 (`12-48-26`) e as rodadas `12-52-07` e `16-16-10` não reproduziram o problema. A causa não foi investigada; é uma hipótese não verificada que venha do primeiro uso da textura do B001 (`b001.png`, 819 kB no build). Fica registrado como travada intermitente.
- `2026-10-24T12-52-07-007Z.json` (build T18, sem serialização): números de quadro equivalentes aos da tabela; o snapshot ficou indisponível.

### Tamanho do build (dist/, sem compressão)

| Build | Total | phaser | b001.png | index (jogo + UI) | b001.json |
|---|---|---|---|---|---|
| T18, 12:42 UTC | 4.481.723 B | 1.194.437 B | 819.370 B | 414.181 B | 390.890 B |
| T18 + T19 em andamento, 16:12 UTC | 4.529.865 B | 1.194.437 B | 819.370 B | 462.323 B | 390.890 B |
