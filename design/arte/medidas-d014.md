# Etapa 2 — medidas dos canos / dado para D-014

**Proposta de arte; D-014 não é aprovada por este documento.** Gerado por `node tools/art/gerar-etapa2.mjs` a partir dos mesmos pontos usados no desenho. Fonte completa: `assets/etapa2/medidas-canos.json`.

Referência: `idle/f00`, sem respiração nem recuo; pivô dos pés (24,58); ombro lógico fixo proposto (24,33), ou pés + (0,−25). Unidades: pixels lógicos; +X direita, +Y baixo. O ombro é a referência central da altura da arma, não uma articulação anatômica.

| Rumo | ° | W001 / pés | W001 / ombro | W002 / pés | W002 / ombro | W003 / pés | W003 / ombro |
|---|---:|---|---|---|---|---|---|
| d00 E | 0 | (18, -22) | (18, 3) | (20, -22) | (20, 3) | (21, -22) | (21, 3) |
| d01 ESE | 22.5 | (10, -17) | (10, 8) | (12, -16) | (12, 9) | (12, -16) | (12, 9) |
| d02 SE | 45 | (3, -16) | (3, 9) | (4, -15) | (4, 10) | (4, -14) | (4, 11) |
| d03 SSE | 67.5 | (-2, -16) | (-2, 9) | (-2, -15) | (-2, 10) | (-2, -14) | (-2, 11) |
| d04 S | 90 | (-6, -16) | (-6, 9) | (-6, -15) | (-6, 10) | (-6, -14) | (-6, 11) |
| d05 SSW | 112.5 | (-10, -17) | (-10, 8) | (-10, -16) | (-10, 9) | (-10, -15) | (-10, 10) |
| d06 SW | 135 | (-13, -18) | (-13, 7) | (-14, -17) | (-14, 8) | (-15, -17) | (-15, 8) |
| d07 WSW | 157.5 | (-18, -22) | (-18, 3) | (-19, -21) | (-19, 4) | (-20, -21) | (-20, 4) |
| d08 W | 180 | (-18, -28) | (-18, -3) | (-20, -28) | (-20, -3) | (-21, -28) | (-21, -3) |
| d09 WNW | 202.5 | (-10, -33) | (-10, -8) | (-12, -34) | (-12, -9) | (-12, -34) | (-12, -9) |
| d10 NW | 225 | (-3, -34) | (-3, -9) | (-4, -35) | (-4, -10) | (-4, -36) | (-4, -11) |
| d11 NNW | 247.5 | (2, -34) | (2, -9) | (2, -35) | (2, -10) | (2, -36) | (2, -11) |
| d12 N | 270 | (6, -34) | (6, -9) | (6, -35) | (6, -10) | (6, -35) | (6, -10) |
| d13 NNE | 292.5 | (10, -33) | (10, -8) | (10, -34) | (10, -9) | (10, -35) | (10, -10) |
| d14 NE | 315 | (13, -32) | (13, -7) | (14, -33) | (14, -8) | (15, -33) | (15, -8) |
| d15 ENE | 337.5 | (18, -28) | (18, -3) | (19, -29) | (19, -4) | (20, -29) | (20, -4) |

## W001 — disparo e recuo por orientação

Vetores ombro→cano de idle f00 e dos quatro quadros de disparo; os deltas de recuo são relativos ao cano de idle f00.

| Rumo | Idle f00 | Disparo f00 | Disparo f01 | Disparo f02/f03 | Recuo Δ f00 | Recuo Δ f01 |
|---|---|---|---|---|---|---|
| d00 E | (18, 3) | (16, 3) | (17, 3) | (18, 3) | (-2, 0) | (-1, 0) |
| d01 ESE | (10, 8) | (8, 7) | (9, 8) | (10, 8) | (-2, -1) | (-1, 0) |
| d02 SE | (3, 9) | (2, 8) | (2, 9) | (3, 9) | (-1, -1) | (-1, 0) |
| d03 SSE | (-2, 9) | (-3, 8) | (-2, 9) | (-2, 9) | (-1, -1) | (0, 0) |
| d04 S | (-6, 9) | (-6, 8) | (-6, 9) | (-6, 9) | (0, -1) | (0, 0) |
| d05 SSW | (-10, 8) | (-9, 7) | (-9, 8) | (-10, 8) | (1, -1) | (1, 0) |
| d06 SW | (-13, 7) | (-13, 6) | (-13, 6) | (-13, 7) | (0, -1) | (0, -1) |
| d07 WSW | (-18, 3) | (-16, 3) | (-17, 3) | (-18, 3) | (2, 0) | (1, 0) |
| d08 W | (-18, -3) | (-16, -3) | (-17, -3) | (-18, -3) | (2, 0) | (1, 0) |
| d09 WNW | (-10, -8) | (-8, -7) | (-9, -8) | (-10, -8) | (2, 1) | (1, 0) |
| d10 NW | (-3, -9) | (-2, -8) | (-2, -9) | (-3, -9) | (1, 1) | (1, 0) |
| d11 NNW | (2, -9) | (3, -8) | (2, -9) | (2, -9) | (1, 1) | (0, 0) |
| d12 N | (6, -9) | (6, -8) | (6, -8) | (6, -9) | (0, 1) | (0, 1) |
| d13 NNE | (10, -8) | (9, -7) | (9, -8) | (10, -8) | (-1, 1) | (-1, 0) |
| d14 NE | (13, -7) | (13, -6) | (13, -6) | (13, -7) | (0, 1) | (0, 1) |
| d15 ENE | (18, -3) | (16, -3) | (17, -3) | (18, -3) | (-2, 0) | (-1, 0) |

## W002 — disparo e recuo por orientação

Vetores ombro→cano de idle f00 e dos quatro quadros de disparo; os deltas de recuo são relativos ao cano de idle f00.

| Rumo | Idle f00 | Disparo f00 | Disparo f01 | Disparo f02/f03 | Recuo Δ f00 | Recuo Δ f01 |
|---|---|---|---|---|---|---|
| d00 E | (20, 3) | (18, 3) | (19, 3) | (20, 3) | (-2, 0) | (-1, 0) |
| d01 ESE | (12, 9) | (10, 8) | (11, 8) | (12, 9) | (-2, -1) | (-1, -1) |
| d02 SE | (4, 10) | (3, 9) | (3, 10) | (4, 10) | (-1, -1) | (-1, 0) |
| d03 SSE | (-2, 10) | (-2, 9) | (-2, 10) | (-2, 10) | (0, -1) | (0, 0) |
| d04 S | (-6, 10) | (-6, 9) | (-6, 10) | (-6, 10) | (0, -1) | (0, 0) |
| d05 SSW | (-10, 9) | (-10, 8) | (-10, 9) | (-10, 9) | (0, -1) | (0, 0) |
| d06 SW | (-14, 8) | (-13, 7) | (-14, 7) | (-14, 8) | (1, -1) | (0, -1) |
| d07 WSW | (-19, 4) | (-18, 3) | (-18, 4) | (-19, 4) | (1, -1) | (1, 0) |
| d08 W | (-20, -3) | (-18, -3) | (-19, -3) | (-20, -3) | (2, 0) | (1, 0) |
| d09 WNW | (-12, -9) | (-10, -8) | (-11, -8) | (-12, -9) | (2, 1) | (1, 1) |
| d10 NW | (-4, -10) | (-3, -9) | (-3, -10) | (-4, -10) | (1, 1) | (1, 0) |
| d11 NNW | (2, -10) | (2, -9) | (2, -10) | (2, -10) | (0, 1) | (0, 0) |
| d12 N | (6, -10) | (6, -9) | (6, -9) | (6, -10) | (0, 1) | (0, 1) |
| d13 NNE | (10, -9) | (10, -8) | (10, -9) | (10, -9) | (0, 1) | (0, 0) |
| d14 NE | (14, -8) | (13, -7) | (14, -7) | (14, -8) | (-1, 1) | (0, 1) |
| d15 ENE | (19, -4) | (18, -3) | (18, -4) | (19, -4) | (-1, 1) | (-1, 0) |

## W003 — disparo e recuo por orientação

Vetores ombro→cano de idle f00 e dos quatro quadros de disparo; os deltas de recuo são relativos ao cano de idle f00.

| Rumo | Idle f00 | Disparo f00 | Disparo f01 | Disparo f02/f03 | Recuo Δ f00 | Recuo Δ f01 |
|---|---|---|---|---|---|---|
| d00 E | (21, 3) | (19, 3) | (20, 3) | (21, 3) | (-2, 0) | (-1, 0) |
| d01 ESE | (12, 9) | (11, 8) | (12, 9) | (12, 9) | (-1, -1) | (0, 0) |
| d02 SE | (4, 11) | (3, 10) | (4, 10) | (4, 11) | (-1, -1) | (0, -1) |
| d03 SSE | (-2, 11) | (-2, 10) | (-2, 10) | (-2, 11) | (0, -1) | (0, -1) |
| d04 S | (-6, 11) | (-6, 10) | (-6, 10) | (-6, 11) | (0, -1) | (0, -1) |
| d05 SSW | (-10, 10) | (-10, 9) | (-10, 9) | (-10, 10) | (0, -1) | (0, -1) |
| d06 SW | (-15, 8) | (-14, 7) | (-14, 8) | (-15, 8) | (1, -1) | (1, 0) |
| d07 WSW | (-20, 4) | (-18, 4) | (-19, 4) | (-20, 4) | (2, 0) | (1, 0) |
| d08 W | (-21, -3) | (-19, -3) | (-20, -3) | (-21, -3) | (2, 0) | (1, 0) |
| d09 WNW | (-12, -9) | (-11, -8) | (-12, -9) | (-12, -9) | (1, 1) | (0, 0) |
| d10 NW | (-4, -11) | (-3, -10) | (-4, -10) | (-4, -11) | (1, 1) | (0, 1) |
| d11 NNW | (2, -11) | (2, -10) | (2, -10) | (2, -11) | (0, 1) | (0, 1) |
| d12 N | (6, -10) | (6, -9) | (6, -10) | (6, -10) | (0, 1) | (0, 0) |
| d13 NNE | (10, -10) | (10, -9) | (10, -9) | (10, -10) | (0, 1) | (0, 1) |
| d14 NE | (15, -8) | (14, -7) | (14, -8) | (15, -8) | (-1, 1) | (-1, 0) |
| d15 ENE | (20, -4) | (18, -4) | (19, -4) | (20, -4) | (-2, 0) | (-1, 0) |

## Leitura para a decisão

O cano não coincide com `pés + mira × 16`: a diferença inclui a elevação visual de 25 px, o encurtamento pela perspectiva e a lateralidade da mão direita. O JSON mede a distância até esse fallback e decompõe o deslocamento a partir do ombro em avanço e lateral. Usar apenas um comprimento fixo a partir do ombro não reproduz todos os canos.

A direção do cano entre mão e boca já acompanha cada setor de tela. Medir a mira a partir de um ombro alto evita parte do desvio vertical, mas resta a lateralidade: para mirar exatamente no cursor, a lógica precisaria escolher uma política explícita de origem e trajetória contínua. A arte fornece a boca por quadro; não decide o teste de parede, o alvo do cursor nem o colisor.

Respiração sobe mão/cano em 1 px nos quadros idle f02/f03; disparo recua 2 e 1 unidades locais nos quadros f00/f01, chegando à posição de repouso em f02/f03. Os atlas novos incluem os pontos de cada quadro. Os pontos W001 continuam no atlas original, sem alteração.

Não girar novamente um deslocamento já orientado. Para escala 1, `pontoMundo = pésMundo + pontoQuadro − (24,58)`. O projétil conserva ângulo contínuo; decisão final e implementação cabem ao GAME_DESIGNER/GAMEPLAY por coordenação do gerente.
