# Relatório de desempenho — gerado por `npm run perf`

Data (UTC): 2026-10-24T16:16:10.206Z. Duração por cenário: 20 s (+2 s de aquecimento descartados). Seeds: 1, 42, 1337.

## Máquina

- CPU: AMD Ryzen 7 5700G with Radeon Graphics          (16 threads lógicas)
- Memória total: 13.9 GiB
- Sistema: Windows_NT 10.0.26300 (x64)
- Node: v24.18.0
- Navegador: Chromium 156.0.8078.4 headless (Playwright)
- Renderizador WebGL: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
- Viewport: 1280×720
- Contrato do jogo: 3

## Tempo de quadro (intervalo entre `requestAnimationFrame`, ms)

| Seed | Cenário | Sala | Quadros | Média | p50 | p95 | p99 | Máx | Quadros > 33,3 ms | Main thread por quadro (ms) | Script por quadro (ms) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | sala-ondas | R1 | 1200 | 16.67 | 16.70 | 16.80 | 16.80 | 16.80 | 0 | 6.34 | 0.75 |
| 1 | carga | R1 | 1200 | 16.67 | 16.70 | 16.80 | 16.80 | 16.80 | 0 | 6.77 | 0.81 |
| 1 | boss | A1 | 1200 | 16.67 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 6.68 | 0.81 |
| 42 | sala-ondas | R1 | 1199 | 16.67 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 6.55 | 0.78 |
| 42 | carga | R1 | 1200 | 16.67 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 6.88 | 0.85 |
| 42 | boss | A1 | 1200 | 16.67 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 6.36 | 0.74 |
| 1337 | sala-ondas | R1 | 1198 | 16.69 | 16.70 | 16.70 | 16.80 | 49.90 | 1 | 6.55 | 0.79 |
| 1337 | carga | R1 | 1199 | 16.67 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 7.07 | 0.94 |
| 1337 | boss | A1 | 1200 | 16.67 | 16.70 | 16.80 | 16.80 | 16.80 | 0 | 6.69 | 0.83 |

## Entidades e projéteis (amostras a 4 Hz)

| Seed | Cenário | Fluxo | Inimigos média / máx | Projéteis média / máx | Cápsulas máx | Moedas máx | Boss | getState() média / p95 (ms) |
|---|---|---|---|---|---|---|---|---|
| 1 | sala-ondas | EXPLORACAO | 2.7 / 6 | 0.4 / 2 | 3 | 3 | não | 0.08 / 0.20 |
| 1 | carga | EXPLORACAO | 11.2 / 20 | 0.4 / 2 | 13 | 13 | não | 0.07 / 0.10 |
| 1 | boss | BOSS | 1.5 / 4 | 0.4 / 2 | 3 | 3 | sim | 0.08 / 0.20 |
| 42 | sala-ondas | EXPLORACAO | 3.4 / 6 | 0.4 / 2 | 3 | 3 | não | 0.07 / 0.10 |
| 42 | carga | EXPLORACAO | 12.6 / 20 | 0.5 / 2 | 14 | 14 | não | 0.07 / 0.20 |
| 42 | boss | BOSS | 1.3 / 4 | 0.4 / 2 | 3 | 3 | sim | 0.06 / 0.10 |
| 1337 | sala-ondas | EXPLORACAO | 2.7 / 6 | 0.5 / 2 | 8 | 8 | não | 0.07 / 0.20 |
| 1337 | carga | EXPLORACAO | 12.8 / 19 | 0.4 / 2 | 14 | 14 | não | 0.09 / 0.20 |
| 1337 | boss | BOSS | 1.1 / 4 | 0.4 / 2 | 1 | 1 | sim | 0.06 / 0.20 |

## Tamanhos (UTF-8, bytes)

| Seed | Cenário | Snapshot persistido (T19) | Retrato de QA `getState()` | HUD `getHudState()` | localStorage `ultimoAndar.*` |
|---|---|---|---|---|---|
| 1 | sala-ondas | commands.serializeRun: 11425 | 8470 | 4868 | vazio |
| 1 | carga | commands.serializeRun: 20825 | 13363 | 6142 | vazio |
| 1 | boss | commands.serializeRun: 12194 | 8830 | 5154 | vazio |
| 42 | sala-ondas | commands.serializeRun: 11471 | 8547 | 4877 | vazio |
| 42 | carga | commands.serializeRun: 24091 | 14266 | 6498 | vazio |
| 42 | boss | commands.serializeRun: 12212 | 8877 | 5174 | vazio |
| 1337 | sala-ondas | commands.serializeRun: 13391 | 10403 | 5379 | vazio |
| 1337 | carga | commands.serializeRun: 23346 | 14519 | 6422 | vazio |
| 1337 | boss | commands.serializeRun: 12647 | 8466 | 5086 | vazio |

O retrato de QA é o estado completo de depuração, não o snapshot persistido; serve só como referência de ordem de grandeza. Orçamento proposto em `CONC/sistemas/10_persistencia_local.md`: snapshot 2 MiB, perfil 200 KiB.
