# Último Andar — guia visual da Etapa 3 / T16

Status: **proposta de arte provisória para integração**. Complementa os guias v0 e da Etapa 2; não altera os atlas anteriores nem aprova regras de combate. Fontes: AM01, B001, E002, direção visual e sistemas de elevador/comércio da concepção v0.1.

## Contrato inicial comunicado ao gerente

| Recurso | Quadro | Pivô lógico no chão | Referência de colisor, proposta para T15 |
|---|---|---|---|
| E002 — Morcego de Duto | 48×48 | (24,38) | círculo r8, definido pela T15 |
| B001 — Zelador das Chaves | 128×128 | (64,106) | círculo r24, definido pela T15 |
| Tiles AM01 | 32×32 | (0,0), canto do tile | geometria definida no mapa |
| Porta AM01 composta | 64×32, duas metades | origem dos tiles | abertura visual de 48 px |

Quadros, pivôs e abertura da porta seguem a decisão do gerente enviada à T16; colisores seguem a T15. Colisores não são áreas extraídas do desenho. Ataques A/B e voo usam oito rumos, 0° = E, sentido horário. Os sinais dentro do sprite mostram direção e estado; telegráficos da área real de dano devem vir da geometria autoritativa da simulação. Braço preso de A e recuperação vulnerável terão poses distintas para as janelas de 1 s e 1,2 s.

## Inventário e escala

Todos os recursos novos ficam em `assets/etapa3/`. PNG RGBA e atlas **JSON Hash para Phaser 3**, sem trim, espelhamento, rotação de empacotamento ou redimensionamento. Manter `pixelArt: true`, filtro nearest e escala inteira. A referência lógica do jogo continua 640×360; as galerias de verificação têm mais altura para apresentar o inventário.

| Chave de textura / par PNG+JSON | Quadro | Folha | Quadros | Pivô |
|---|---:|---:|---:|---|
| `am01` | 32×32 | 288×96 | 27 | (0,0) |
| `e002` | 48×48 | 384×1440 | 240 | (24,38) |
| `b001` | 128×128 | 2048×3584 | 448 | (64,106) |
| `b001-objetos` | 64×64 | 512×192 | 17 | (32,58) |
| `ciclo-objetos` | 48×48 | 384×96 | 16 | (24,40) |
| `loja` | 32×32 | 128×32 | 4 | (16,16) |
| `cabine` | 320×192 | 640×384 | 4 | (0,0) |

Total: **sete atlas, 756 quadros e 138 animações novas**. `manifesto.json` é o inventário de carga e animação. Nenhuma chave de textura ou animação existente foi reutilizada. Pivôs são exportados normalizados no JSON, e também como `customData.pivotPixels` em pixels.

E002, B001 e objetos do mundo são ordenados pelo Y do pivô no chão; sombra e asas não são colisores. Tiles e cabine têm origem no canto superior esquerdo. Ícones de loja têm origem central. A sombra de E002 representa a projeção no chão mesmo durante o voo; a posição aérea está no desenho.

Os pares novos somam **33.222.656 bytes em RGBA8 decodificado**, calculados pelas dimensões dos PNGs; B001 responde por 29.360.128 bytes. Esse número não é uma medição de VRAM. Todas as folhas têm lados ≤4096 px, com maior lado de 3584 px. Bytes dos arquivos compactados e SHA-256 estão em `verificacao.json`.

## AM01 — Saguão Esquecido

Carpete vinho dessaturado, rasgos expondo o chão, balcão abandonado, relógio parado, correspondência e colunas baixas distinguem o ambiente. A recepção é composta de três tiles na ordem esquerda, centro, direita, totalizando 96×32. Os tiles de parede mostram fachada frontal e topo.

| Recurso estático | Nomes de quadro no atlas `am01` |
|---|---|
| Chão | `am01/carpete`, `am01/carpete-rompido-a`, `am01/carpete-rompido-b` |
| Balcão | `am01/recepcao-esquerda`, `am01/recepcao-centro`, `am01/recepcao-direita` |
| Cobertura e estrutura | `am01/coluna-baixa`, `am01/parede` |
| Mobília atravessável por dash | `am01/mesa-phaseable`, `am01/armario-phaseable` |
| Ambientação | `am01/relogio-parado`, `am01/correspondencia` |

As duas peças phaseable têm borda **pontilhada clara**. Essa marca não aparece nas paredes nem nas colunas sólidas. A propriedade real de colisão vem do mapa; o sprite não concede a capacidade de atravessar um obstáculo.

Portas são pares horizontais de tiles de 32×32:

```text
am01/porta/aberta/esquerda       am01/porta/aberta/direita
am01/porta/fechada/esquerda      am01/porta/fechada/direita
am01/porta/trancada/esquerda     am01/porta/trancada/direita
```

Posicionar a metade direita em `x+32`. O par mede 64 px; na pose aberta as guarnições ocupam 8 px em cada lado e deixam **48 px de abertura visual**. Cadeado e travessa diagonal tornam o estado trancado distinto do fechado. `pairWidth` e `clearWidth` estão no JSON; GAMEPLAY ainda define a abertura e a passagem reais.

| Fios descobertos | Quadros | Animação |
|---|---|---|
| Inativos | `am01/fios/inativo/f00` | estática |
| Aviso | `am01/fios/aviso/f00`–`f03` | 4 fps, uma vez: **1 s** |
| Ativos | `am01/fios/ativo/f00`–`f03` | 8 fps, repetir |

Aviso combina borda laranja pontilhada, triângulo, cabos expostos e quatro segmentos luminosos. Ativo usa borda contínua e raio em zigue-zague. Há diferença de forma além da cor. A simulação determina quando há dano; repetir um quadro de aviso não autoriza encurtar o segundo de antecipação. O mapa deve conservar as rotas e zonas seguras do spec; a arte não coloca perigos automaticamente.

## E002 — Morcego de Duto

Asas de chapa segmentada, nervuras metálicas e olhos âmbar. Voo abre e dobra as asas; preparação encolhe a asa e aumenta a sombra oval no chão; ataque avança na direção comprometida; recuperação pousa com asa recolhida; morte cai e fecha a silhueta. Todas as seis famílias de estado têm os oito rumos, sem espelhamento de quadros.

Nome de quadro: **`e002/<estado>/dNN/fNN`**; chave de animação: mesmo caminho sem `/fNN`. `d00` E, `d01` SE, `d02` S, `d03` SW, `d04` W, `d05` NW, `d06` N, `d07` NE.

| Estado | Quadros por rumo | FPS visual | Repetir |
|---|---:|---:|---|
| `idle` | 4 | 6 | sim |
| `voo` | 8 | 12 | sim |
| `preparacao` | 4 | 4 / 0,65 | não |
| `ataque` | 4 | 16 | não |
| `recuperacao` | 4 | 4 | não |
| `morte` | 6 | 8 | não |

Os 0,65 s de preparação e o pouso de 1 s vêm da ficha de E002. Os demais FPS são proposta visual. `customData.anchors.chao` conserva (24,38); `frente` marca o eixo dianteiro da pose aérea. A seta pequena e a sombra dentro do sprite ajudam a ler direção, mas a linha de mergulho real e seu comprimento vêm do spec.

## B001 — Zelador das Chaves

Corpo largo com casaco de serviço, boné, botões de latão e braço assimétrico que carrega o molho de chaves. Frente, costas e perfis são desenhados em espaço local para conservar o lado da ferramenta. O fundo do casaco e as botas mantêm o pivô nos pés em todos os estados.

Nome de quadro: **`b001/<estado>/dNN/fNN`**; chave de animação: mesmo caminho sem `/fNN`. Os oito rumos seguem E002. Todos os estados abaixo possuem todas as orientações, inclusive transição e morte.

| Estado | Quadros por rumo | FPS visual | Repetir | Leitura |
|---|---:|---:|---|---|
| `idle` | 4 | 6 | sim | ferramenta em repouso |
| `locomocao` | 8 | 10 | sim | passadas com pivô estável |
| `antecipacao-a` | 6 | 6 / 0,9 | não | chaves erguidas, arco e seta no chão |
| `antecipacao-b` | 6 | 6 | não | chave longa erguida, linha e chevrons |
| `execucao-a` | 6 | 12 | não | braço/chaves varrem a frente |
| `execucao-b` | 4 | 12 | não | chave dirigida para emissão |
| `braco-preso` | 4 | 4 | sim, até a lógica mudar | braço estendido, ponto de engaste/fratura |
| `recuperacao` | 4 | 4 / 1,2 | não | corpo baixo, punho recolhido, elo rompido claro |
| `transicao` | 6 | 5 | não | linhas de energia e sinais laterais |
| `morte` | 8 | 10 | não | corpo e chaves colapsam no chão |

Preparação A = 0,9 s, B = 1 s, ciclo visual do braço preso = 1 s, recuperação = 1,2 s e transição = 1,2 s refletem as referências da ficha. A simulação comanda as transições. A pose de braço preso é **distinta** da recuperação vulnerável; não somar as janelas nem usar o loop para criar repetição de dano. Algumas amostras da v0 são poses sustentadas, adequadas ao protótipo, e não animação final.

Âncoras por quadro: `pes` = (64,106), `maoFerramenta` e `direcaoChao`. Para converter um ponto em mundo, subtrair o pivô e somar a posição dos pés, aplicando a escala. Os indicadores desenhados no chão são compactos; áreas de dano e telegráficos completos devem ser renderizados com a direção, área e duração reais do spec, sem medir o retângulo do sprite.

Manter o último quadro de morte até a entidade ser removida. Não retornar automaticamente para idle nem disparar recompensas por conclusão/repetição de animação.

## Chaves e portas falsas de B

| Recurso no atlas `b001-objetos` | Quadros | Animação |
|---|---|---|
| Chave verdadeira | `b001-objetos/chave-verdadeira/f00`–`f03` | 12 fps, repetir |
| Molho | `b001-objetos/molho-chaves/f00` | estática |
| Porta falsa surgindo | `b001-objetos/porta-falsa/aviso/f00`–`f03` | 4 fps, uma vez |
| Porta falsa trancada | `b001-objetos/porta-falsa/trancada/f00`–`f03` | 6 fps, repetir |
| Porta falsa sumindo | `b001-objetos/porta-falsa/sumindo/f00`–`f03` | 6 fps, uma vez |

Chaves usam laranja/latão com borda escura para se distinguirem dos projéteis aliados branco/ciano. A chave verdadeira é desenhada para E e pode girar continuamente. Para rotacioná-la como projétil, usar **origem central (0,5;0,5)**, substituindo o pivô de chão do atlas de props. Portas falsas usam o pivô (32,58), X diagonal, borda pontilhada laranja e cadeado.

Portas falsas restringem cobertura conforme o spec; sua imagem não concede dano por contato. Chaves, braços e portas são objetos do ataque, não inimigos independentes nem fontes de loot.

## Moeda, recipiente e loja

| Recurso no atlas `ciclo-objetos` | Quadros | Animação |
|---|---|---|
| Moeda | `ciclo-objetos/moeda/idle/f00`–`f03` | 6 fps, repetir |
| Moeda expirando | `ciclo-objetos/moeda/expirando/f00`–`f03` | 4 fps, repetir |
| Recipiente fechado | `ciclo-objetos/recipiente-arma/fechado/f00` | estática |
| Recipiente abrindo | `ciclo-objetos/recipiente-arma/abrindo/f00`–`f05` | 12 fps, uma vez |
| Recipiente vazio | `ciclo-objetos/recipiente-arma/vazio/f00` | estática terminal |

Moeda tem forma **hexagonal dourada**, diferente da cápsula de faixa e do coração. Expiração acrescenta ampulheta e alterna opacidade, mantendo a silhueta. O aviso e o desaparecimento seguem os temporizadores de combate ativo da lógica. Recipiente de arma tem tampa longa e emblema de cano, distinto da caixa de cápsulas com lacre vertical da Etapa 2; permanecer vazio após a abertura.

Ícones de 32×32 no atlas `loja`: **`loja/pacote-capsulas`**, **`loja/frasco`**, **`loja/curativo`**, **`loja/atualizar-estoque`**. O pacote tem três cápsulas e rótulo 18; frasco e curativo combinam cruz e verde de cura; atualização usa seta circular e caixa de estoque. Preços, disponibilidade e transações pertencem ao texto/interface e à simulação, sem números econômicos embutidos na arte.

## Cabine e O Ascensorista

`cabine/interior/f00`–`f03`, animação **`cabine/interior`** a 2 fps, repetição. São quatro quadros completos de 320×192, origem (0,0); usar `f00` estático se preferir. Por exemplo, centralizar a imagem em uma tela 640×360 coloca seu canto em (160,84), sem escalar além do espaço disponível para a UI.

A composição tem porta do elevador à esquerda, painel/luz ciano, relógio parado, correspondência e O Ascensorista de boné atrás da grade à direita. A bancada frontal sustenta as mãos e um frasco. A sombra do rosto, olhos discretos e barras em primeiro plano separam figura e grade. A animação é apenas piscar/luz discreta; não contém botões, preços ou texto de navegação.

Esse cenário representa preparação/comércio. Não implementa baú, aprimoramento ou equipamentos fora do recorte da etapa. Menus e abas pertencem à camada de UI e podem usar o desenho como fundo ou painel; não inferir áreas clicáveis a partir dos pixels.

## Paleta e sinais de perigo

Mantém a [paleta v0](guia-v0.md) e a [cura da Etapa 2](guia-etapa2.md). Propostas adicionais de arte constam em `manifesto.palette`:

| Uso | Cores |
|---|---|
| Carpete / luz / sombra | `#62515c`, `#7d6870`, `#463e4c` |
| Chapa / sombra | `#9ca7ae`, `#52616d` |
| Latão | `#c6ab72` |
| Transição de fase | `#cd7943` |
| Perigo principal / brilho | **`#f59b52`, `#ffd28a`** |
| Contorno escuro / sombra | **`#141c2b`, `#0b101b`** |
| Sombra de cura | `#578d78` |

Triângulo/raio nos fios, arco A, linha B, X/cadeado nas portas falsas e elos partidos em recuperação mantêm a leitura além da cor. O cenário quente é dessaturado, preservando o laranja de ameaça.

Com redução de flash, manter `am01/fios/aviso/f03`, `b001/transicao/dNN/f03` e `ciclo-objetos/moeda/expirando/f00` estáticos, conservando as marcas de estado. Nunca remover borda, direção ou aviso essencial junto com o efeito de brilho.

## Integração e reprodução

```sh
node tools/art/gerar-etapa3.mjs
node tools/art/verificar-etapa3.mjs
```

O gerador usa `desenhos-etapa3.mjs` e primitivas puras do gerador original, com `pngjs` já instalado. Não usa aleatoriedade, relógio, rede, fontes, imagens ou serviços externos. Gera os sete pares, manifesto e duas folhas de contato, sem escrever nas etapas antigas.

Carregar PNGs via importação Vite `?url`, JSON correspondente e as animações dos três manifestos, como nos guias anteriores. Não tratar as folhas como spritesheet de índices numéricos. Selecionar o nome completo do quadro/animação e posicionar pelos pivôs do JSON. No Phaser 3.90, os dados extras ficam em `sprite.frame.customData.customData`.

```ts
// Exemplo após carregar o par e registrar manifesto.animations:
const morcego = this.add.sprite(x, y, 'e002', 'e002/voo/d00/f00');
morcego.play('e002/voo/d00');
const boss = this.add.sprite(bx, by, 'b001', 'b001/idle/d02/f00');
boss.play('b001/antecipacao-a/d02'); // A lógica determina a duração/execução real.
```

## Verificação executada e evidências

`node --check` dos desenhos/gerador passou. Geração e verificação completas passaram após dois ciclos de ajuste: caudas das chaves foram reduzidas na pose colapsada de morte para caberem no quadro, e a leitura do rosto atrás da grade foi ajustada na inspeção visual.

O verificador regenera e compara SHA-256 dos 17 recursos gerados; valida 756 quadros não vazios, recortes, células sem sobreposição, pivôs, âncoras e folhas ≤4096. Confere oito rumos distintos em cada estado de E002/B001, A/B distintos, braço preso/recuperação distintos, duração visual de referência e 48 px de abertura da porta. Os **27 arquivos das Etapas 1 e 2 permaneceram idênticos por hash** durante geração e teste.

Em Chromium headless, **Phaser 3.90.0 com renderer CANVAS** carregou **16 atlas, 1.621 quadros e 312 animações** das três etapas juntas, aplicou os pivôs aos sprites e iniciou todas as animações, sem chaves duplicadas, avisos ou erros do navegador. Não é uma medição de desempenho ou validação de combate/WebGL.

Evidências em `assets/etapa3/`: **`contato.png`** (AM01, E002, props, loja e cabine), **`contato-b001.png`** (oito rumos e estados do boss), **`phaser-verificacao.png`** (composição real) e **`verificacao.json`** (checks, dimensões, bytes e hashes). As três imagens foram inspecionadas visualmente. O teste não publica conteúdo nem mantém servidor após encerrar.

Toda arte é autoral, gerada pelo código do projeto; nenhum recurso externo/licença de terceiro foi incorporado. A aprovação de arte final continua posterior. Layout procedural, telegráficos em área real, colisão, dano, estado de loja, persistência e testes funcionais pertencem às demais tarefas da etapa.

## Relatório de entrega T16

Entregue: sete atlas provisórios para AM01, E002, B001, chaves/portas falsas, moeda/recipiente, loja e cabine com O Ascensorista; gerador, verificador, duas folhas de contato e este guia.

Verificado (o que foi executado e resultados): `node tools/art/gerar-etapa3.mjs` gerou 756 quadros/138 animações; `node tools/art/verificar-etapa3.mjs` passou nos checks acima e no Phaser, preservando os 27 arquivos antigos; folhas e captura real inspecionadas.

Arquivos alterados: somente `tools/art/desenhos-etapa3.mjs`, `tools/art/gerar-etapa3.mjs`, `tools/art/verificar-etapa3.mjs`, `design/arte/guia-etapa3.md` e os 19 arquivos em `assets/etapa3/` (14 de atlas, manifesto, dois contatos, captura Phaser e JSON de verificação).

Pendências / bloqueios: sem bloqueio de arte para integração; adoção na cena e QA funcional são das tarefas da equipe; arte final não faz parte da T16.

Consumo medido: **756 quadros, sete atlas, 138 animações novas e 33.222.656 bytes RGBA8 por dimensões**; tamanhos compactados/hashes por arquivo em `verificacao.json`; tokens, duração total e custo monetário indisponíveis.
