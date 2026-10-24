# Último Andar — guia visual v0 / T03

Status: **recursos provisórios da Etapa 1**, para validar composição e integração. Não representam aprovação de arte final. Fonte de requisitos: concepção v0.1, `direcao/01_arte_e_animacao.md`, identidade de P07, aparência de E001 e fichas W001–W003; escopo atribuído em `equipe/tarefas/etapa1.md`.

Complemento da Etapa 2: [guia de sobrevivência](guia-etapa2.md), com W002/W003 empunhadas, recolhíveis, suprimento, cura e interação; [medidas para D-014](medidas-d014.md). Os assets e o contrato da Etapa 1 descritos abaixo permanecem preservados.

## Direção e leitura

Pixel art industrial fantástica, chão visto de cima, fachadas e corpos em perspectiva superior inclinada. Trabalhar em pixels lógicos, sem suavização, usando escala inteira e `pixelArt: true`. Referência de tela: 640×360. Cada tile ocupa 32×32 unidades; não deduzir colisão pelo retângulo do desenho.

P07 usa jaqueta amarelo envelhecido, roupa escura, botas de borracha, cabelo preso, faixa luminosa ciano no peito e mochila curta com **três suportes**. Frente mostra o rosto e a faixa; costas mostram a mochila e cabelo; perfis têm nariz, braço e cano deslocados. As poses são desenhadas individualmente por geometria local, sem espelhar a mão da arma ou o coque. Pernas são uma camada independente, permitindo recuar ou andar lateralmente mantendo a mira.

E001 é um rato cinza com orelhas rosadas e cauda de fios. Preparação retrai o focinho e ergue o corpo, com duas faíscas dentadas laranja; ataque avança; recuperação abaixa o corpo e retrai a mandíbula; morte colapsa a silhueta e marca olhos em X. O telegráfico combina forma e cor. Os efeitos não representam a área de dano nem determinam sua duração lógica.

Armas mantêm cano e pega reconhecíveis: W001 tem ferrolho curto e pega reta; W002 tem tambor redondo e cano longo; W003 tem dois trilhos de cano, coronha e telha de madeira. Todas têm emblema físico em forma de rebite quadrado. O projétil aliado tem núcleo branco/ciano; munição é uma cápsula vertical com faixa central, distinta das armas.

## Paleta

Os códigos exatos também constam em `assets/etapa1/manifesto.json` e na constante `PALETA` do gerador. Cores quentes do cenário ficam dessaturadas; laranja saturado e contorno escuro ficam reservados a ameaças.

| Uso | Cores |
|---|---|
| Contorno e sombra | `#141c2b`, `#0b101b` |
| Núcleo aliado e brilho | `#f5fbef` |
| Jaqueta: base / luz / sombra | `#ead07a`, `#fff0ad`, `#aa803e` |
| Identificação ciano / sombra | `#69e1e8`, `#337e99` |
| Pele / sombra | `#dba879`, `#95694e` |
| Cabelo / luz | `#493b3d`, `#77605a` |
| Roupa / luz / borracha | `#354557`, `#617184`, `#202b3b` |
| Metal / luz | `#83939e`, `#bdcad0` |
| Rato / sombra / orelha | `#919aa6`, `#596775`, `#be9290` |
| Perigo / luz | `#f59b52`, `#ffd28a` |
| Chão / luz / junta | `#303e4c`, `#3c4c5b`, `#222d3c` |
| Parede / luz | `#536573`, `#758692` |
| Madeira / luz | `#78634e`, `#ac9165` |
| Interior do fosso | `#101723` |

Mesa tem tampo, pés finos e espaço vazado; caixa tem ripas cruzadas; parede tem fachada contínua e montantes; fosso tem interior escuro e borda serrilhada. `phaseable` é uma etiqueta lógica: a aparência não autoriza atravessar parede ou fosso.

## Exportação e inventário

PNG RGBA, fundo transparente nos personagens e objetos. Tiles são opacos. Atlas **JSON Hash do Phaser 3**, sem trim, rotação de empacotamento ou redimensionamento. Imagens e JSON ficam lado a lado, com nomes estáveis. O gerador verifica que nenhum traço de personagem ou objeto foi cortado pelos limites do quadro.

| Chave do atlas | PNG / JSON | Quadro | Folha | Quadros |
|---|---|---:|---:|---:|
| `p07-tronco` | `p07-tronco.png` / `.json` | 48×64 | 768×640 | 160 |
| `p07-pernas` | `p07-pernas.png` / `.json` | 48×64 | 384×576 | 72 |
| `e001` | `e001.png` / `.json` | 32×32 | 256×1024 | 256 |
| `objetos` | `objetos.png` / `.json` | 32×32 | 160×32 | 5 |
| `tiles` | `tiles.png` / `.json` | 32×32 | 160×32 | 5 |

Total: **498 quadros**, **104 animações registráveis**. `manifesto.json` reúne inventário, convenções, paleta, animações, pontos da mão e boca da arma. `contato.png` apresenta as direções e estados ampliados 2× por nearest; não deve ser carregado no jogo. `phaser-verificacao.png` e `verificacao.json` são evidências geradas pelo verificador, também fora da carga de produção.

## Ângulos, nomes e animações

Ângulo zero é **leste / direita**; ângulo positivo segue o sentido horário, pois Y cresce para baixo. Nunca rotacionar um tronco pronto para o ângulo do cursor: ele já contém a pose orientada. A perspectiva é compensada no desenho da arma para que a linha mão–cano acompanhe o ângulo de tela; o projétil continua seguindo o vetor contínuo calculado pelo jogo.

| Tronco | Ângulo | Rumo | Tronco | Ângulo | Rumo |
|---|---:|---|---|---:|---|
| `d00` | 0° | E | `d08` | 180° | W |
| `d01` | 22,5° | ESE | `d09` | 202,5° | WNW |
| `d02` | 45° | SE | `d10` | 225° | NW |
| `d03` | 67,5° | SSE | `d11` | 247,5° | NNW |
| `d04` | 90° | S | `d12` | 270° | N |
| `d05` | 112,5° | SSW | `d13` | 292,5° | NNE |
| `d06` | 135° | SW | `d14` | 315° | NE |
| `d07` | 157,5° | WSW | `d15` | 337,5° | ENE |

Pernas e E001 usam `d00`–`d07`: E, SE, S, SW, W, NW, N, NE, a cada 45°. A seleção das pernas vem do deslocamento, independentemente do setor do tronco. A demonstração estática apenas usa o rumo de pernas mais próximo da mira.

Nome de quadro animado: **`<atlas>/<estado>/dNN/fNN`**, índices de quadro e direção começando em zero. Chave de animação: **`<atlas>/<estado>/dNN`**. Exemplos: `p07-tronco/idle/d12/f00`, `p07-pernas/locomocao/d02/f07`, `e001/preparacao/d03/f02`. Nomes usam ASCII, sem extensão.

| Atlas | Estado | Quadros por rumo | FPS visual sugerido | Repetir |
|---|---|---:|---:|---|
| `p07-tronco` | `idle` | 6 | 8 | sim |
| `p07-tronco` | `disparo` | 4 | 24 | não |
| `p07-pernas` | `parado` | 1 | 1 | sim |
| `p07-pernas` | `locomocao` | 8 | 12 | sim |
| `e001` | `idle` | 4 | 6 | sim |
| `e001` | `move` | 8 | 12 | sim |
| `e001` | `preparacao` | 4 | 4 / 0,55 ≈ 7,27 | não |
| `e001` | `ataque` | 4 | 20 | não |
| `e001` | `recuperacao` | 4 | 8 | não |
| `e001` | `impacto` | 2 | 12 | não |
| `e001` | `morte` | 6 | 10 | não |

Recuperação e impacto complementam os cinco estados pedidos, sem alterar a IA. Na v0, algumas amostras são poses sustentadas/repetidas. Os FPS são **propostas visuais**; a lógica controla disparos, dano, preparação, recuperação e morte, sem depender do término de animação. Os 0,55 s de preparação vêm da ficha de E001. Flash de disparo é pequeno e restrito ao primeiro quadro; a opção de reduzir flash pode omitir esse quadro visual sem suprimir o evento de tiro.

Quadros estáticos:

| Atlas | Nomes |
|---|---|
| `objetos` | `objetos/projetil-aliado`, `objetos/capsula-municao`, `objetos/w001`, `objetos/w002`, `objetos/w003` |
| `tiles` | `tiles/chao`, `tiles/parede-estrutural`, `tiles/mesa-phaseable`, `tiles/caixa-phaseable`, `tiles/fosso` |

O projétil está desenhado para a direita; esse sprite pode receber rotação contínua. Os ícones das armas são 32×32, compatíveis com a faixa de 24–40 px prevista para itens. O tronco tem uma representação provisória de **W001**; ícones W002/W003 não substituem automaticamente a arma empunhada. As três variantes empunhadas ficam para uma tarefa posterior, se solicitadas pelo gerente.

## Pivôs, pontos e composição

| Camada | Pivô em pixels do quadro | `pivot` normalizado |
|---|---|---|
| P07, ambas as camadas | **(24, 58)**, referência comum no chão entre os pés | (0,5; 0,90625) |
| E001 | **(16, 23)**, referência no chão sob o corpo | (0,5; 0,71875) |
| Objetos | (16, 16), centro | (0,5; 0,5) |
| Tiles | (0, 0), canto superior esquerdo | (0; 0) |

O pivô de pés é uma referência fixa no plano do chão, não o último pixel do pé. Folgas, sombras e passadas podem aparecer abaixo dele. Tronco e pernas compartilham exatamente a mesma posição mundial; desenhar pernas antes do tronco. Sombra de P07 está apenas nas pernas. Ordenar personagens pelo Y dos pés; usar subcamadas locais ou contêiner por entidade para não separar seus membros na ordenação de profundidade.

Cada quadro de tronco contém, no JSON Hash, `frames[nome].customData.anchors.maoDianteira` e `.bocaArma`, em pixels **locais do quadro inteiro**. A mão mantém o lado anatômico; `bocaArma` registra a extremidade do cano, antes do flash. Respiração e recuo já estão incluídos nas coordenadas de cada quadro. O manifesto repete os pontos em `poseAnchors[nome]`.

Para converter em deslocamento relativo aos pés, subtrair **(24,58)**. Não girar esse deslocamento novamente. Com escala 1: `mundo = posiçãoDosPés + pontoDoQuadro - pivô`. Com escala diferente, multiplicar o deslocamento pela escala correspondente. Parede e origem válida do tiro continuam sendo responsabilidade do GAMEPLAY; o atlas não contém colisores.

No Phaser 3.90, o parser copia o registro inteiro do JSON para `Frame.customData`. Por isso, os pontos adicionais deste atlas ficam em **`sprite.frame.customData.customData.anchors`** em tempo de execução. Esse caminho e o `pivot` aplicado automaticamente ao sprite foram confirmados no teste real.

## Integração no Phaser / Vite

Importar PNGs pelo Vite para que os arquivos também entrem no build de produção. Exemplo dentro de `src/game/`:

```ts
import troncoPng from '../../assets/etapa1/p07-tronco.png?url';
import troncoJson from '../../assets/etapa1/p07-tronco.json';
import pernasPng from '../../assets/etapa1/p07-pernas.png?url';
import pernasJson from '../../assets/etapa1/p07-pernas.json';
import manifesto from '../../assets/etapa1/manifesto.json';

// preload(): repetir o mesmo padrão para e001, objetos e tiles.
this.load.atlas('p07-tronco', troncoPng, troncoJson);
this.load.atlas('p07-pernas', pernasPng, pernasJson);

// create(), depois de todos os atlas do manifesto estarem carregados:
for (const anim of manifesto.animations) {
  this.anims.create({
    key: anim.key,
    frames: anim.frames.map(frame => ({ key: anim.atlas, frame })),
    frameRate: anim.frameRate,
    repeat: anim.repeat,
  });
}
const pernas = this.add.sprite(x, y, 'p07-pernas', 'p07-pernas/parado/d00/f00');
const tronco = this.add.sprite(x, y, 'p07-tronco', 'p07-tronco/idle/d00/f00');
// O JSON já define o origin nos pés para ambas as camadas.
// Ao mudar de setor, selecionar a chave de animação correspondente.
```

Usar todos os cinco pares listados no manifesto. Não carregar folhas como spritesheets de índices numéricos; os nomes do JSON são o contrato. Não depender de `/assets/etapa1/...` como caminho de produção: o Vite precisa enxergar as importações dos arquivos.

## Reprodução e verificação

Dependências fornecidas por T01: `pngjs`; para verificar no navegador, `@playwright/test`, Phaser e Chromium do Playwright. Nenhuma dependência foi acrescentada por T03.

```sh
node tools/art/gerar-etapa1.mjs
node tools/art/verificar-etapa1.mjs
```

O gerador resolve a raiz pelo próprio arquivo, cria as pastas necessárias e sobrescreve os cinco pares PNG/JSON, manifesto e contato. Não usa relógio, aleatoriedade, rede, imagens nem fontes externas. O verificador regenera os recursos, compara SHA-256 byte a byte, valida todos os quadros/pontos e inicia um servidor HTTP local em porta efêmera; fecha navegador e servidor ao terminar.

Validação executada em Chromium headless com **Phaser 3.90.0 / renderer CANVAS**: 5 atlas, 498 quadros não vazios, sem células sobrepostas ou desenhos cortados, pivôs e pontos válidos, 16 imagens distintas em cada estado de tronco, canos alinhados ao ângulo de tela com tolerância de 1 px lateral, 104 animações criadas/iniciadas, nenhum erro ou aviso de navegador. A regeneração foi idêntica. Evidências: `assets/etapa1/verificacao.json`, `assets/etapa1/phaser-verificacao.png` e `assets/etapa1/contato.png`; as duas imagens foram inspecionadas visualmente.

Esse teste prova o contrato do atlas e uma composição estática no Phaser. As combinações em combate de 8 movimentos × 16 miras, cobertura, trocas de arma, carga de horda, simulação de daltonismo e leitura durante ação pertencem à integração/QA da etapa e não foram declaradas executadas aqui.

## Origem e propostas

Todo pixel foi produzido por primitivas autorais no código versionado do gerador. Não foram usados assets, fontes, imagens, modelos generativos ou serviços pagos externos. Nenhuma licença de terceiros foi incorporada aos PNGs; termos de distribuição geral do projeto continuam a cargo do proprietário.

**Propostas específicas da v0:** posições exatas de pivô, geometria dos sprites, tonalidades hexadecimais, FPS sugeridos, amostras adicionais de recuperação/impacto e nomenclatura dos quadros. As dimensões, quantidade de rumos, cores de identificação e itens de escopo derivam da concepção/tarefa. Nenhuma regra de combate, arquivo da concepção ou decisão de aprovação foi alterada.

## Relatório de entrega T03

Entregue: guia v0, gerador Node determinístico, cinco atlas PNG/JSON Hash, manifesto com 160 registros de pontos da mão/cano e 104 animações, folha de contato e verificador de integração real.

Verificado (o que foi executado e resultados): `node --check tools/art/gerar-etapa1.mjs` passou; `node tools/art/gerar-etapa1.mjs` gerou 498 quadros; `node tools/art/verificar-etapa1.mjs` passou em todos os checks acima; contato e captura Phaser inspecionados. O check de recorte identificou faíscas saindo do quadro em uma pose de ataque de E001; a extensão visual foi reduzida, e o check final passou. Foram feitos dois ciclos de ajuste, dentro do limite de execução.

Arquivos alterados: somente `design/arte/guia-v0.md`, `tools/art/gerar-etapa1.mjs`, `tools/art/verificar-etapa1.mjs` e os 14 arquivos em `assets/etapa1/` (dez de atlas, manifesto, contato, captura Phaser e JSON de verificação).

Pendências / bloqueios: sem bloqueio para integrar os recursos provisórios; arte final, variantes empunhadas de W002/W003 e QA em combate permanecem fora da entrega T03.

Consumo medido: **498 quadros, 5 atlas, 104 animações**; tamanho e SHA-256 por recurso registrados em `verificacao.json`; tokens, duração total e custo monetário indisponíveis.
