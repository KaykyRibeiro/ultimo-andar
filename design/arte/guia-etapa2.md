# Último Andar — guia visual da Etapa 2 / T09

Status: **provisório para integração**, com o mesmo estilo, escala e paleta-base do [guia v0](guia-v0.md). Escopo: sobrevivência, armas no chão, suprimentos, cura e interação. A T09 não altera a simulação, os arquivos de concepção ou decisões de aprovação.

## Recursos e contrato

PNG RGBA com transparência, pixels lógicos, nearest e escala inteira. Atlas JSON Hash do Phaser 3, sem trim nem rotação de empacotamento. Os quatro pares ficam em `assets/etapa2/`; `manifesto.json` lista os nomes, animações, pivôs, convenções e relação arma→atlas.

| Chave de textura | PNG / JSON | Quadro | Folha | Quadros | Pivô em pixels |
|---|---|---:|---:|---:|---|
| `p07-tronco-w002` | `p07-tronco-w002.png` / `.json` | 48×64 | 768×640 | 160 | (24,58) |
| `p07-tronco-w003` | `p07-tronco-w003.png` / `.json` | 48×64 | 768×640 | 160 | (24,58) |
| `loot` | `loot.png` / `.json` | 40×40 | 280×160 | 28 | (20,32) |
| `interacao` | `interacao.png` / `.json` | 32×32 | 256×96 | 19 | (16,16) |

Total novo: **367 quadros e 70 animações**. As 104 animações e os 498 quadros da Etapa 1 continuam disponíveis, com as mesmas chaves. Os PNGs de contato/verificação e os JSONs de medições/evidências não são recursos necessários na carga do jogo.

Os pivôs normalizados são (0,5; 0,90625) para troncos, (0,5; 0,8) para loot e (0,5; 0,5) para interação. O ponto de loot é sua referência no chão, compatível com a sombra desenhada; não é um colisor. Tecla, anel e moldura têm o mesmo centro para sobreposição direta. A moldura mantém seu interior transparente.

## Armas empunhadas e compatibilidade

W001 usa **`p07-tronco` da Etapa 1**, sem substituir seus arquivos. W002 usa `p07-tronco-w002`; W003 usa `p07-tronco-w003`. Cada novo atlas contém exatamente os mesmos **nomes de quadro** da Etapa 1:

```text
p07-tronco/idle/d00/f00       ... d15/f05
p07-tronco/disparo/d00/f00    ... d15/f03
```

As **chaves de animação** incluem a nova textura para coexistirem:

```text
p07-tronco-w002/idle/dNN
p07-tronco-w002/disparo/dNN
p07-tronco-w003/idle/dNN
p07-tronco-w003/disparo/dNN
```

Idle: seis amostras por rumo a 8 fps, repetição; disparo: quatro a 24 fps, execução única. Direções `d00`–`d15` mantêm 0° = E, sentido horário, passo de 22,5°. O ângulo contínuo do projétil continua sendo responsabilidade da lógica. O cano e a mão já estão orientados no desenho; não rotacionar o tronco nem girar novamente seus deslocamentos.

W002 tem cano mais longo e tambor redondo; W003 tem trilhos duplos, coronha e telha de madeira, além da mão de apoio adiantada. A cabeça e a mochila podem ocultar parte da arma em vistas de costas; os pontos geométricos permanecem registrados. A folha de contato mostra todas as 16 vistas de cada variante. Os nomes do JSON são o contrato: posições de empacotamento da nova folha não precisam coincidir com a antiga.

Tronco e pernas continuam na mesma posição de pés, com pernas antes de tronco. No Phaser, importar os novos PNGs por `?url` e o JSON correspondente pelo Vite, como no guia v0; carregar ambas as texturas novas junto com os cinco atlas antigos. Registrar `manifesto.animations` da Etapa 1 e da Etapa 2. Selecionar a chave pela **definição da arma**, não por seu ID único de instância:

```ts
// Exemplo após preload e registro das animações dos dois manifestos:
const weaponKey = weaponDefinitionId.toLowerCase() as keyof typeof manifestoEtapa2.weaponTorso;
const atlas = manifestoEtapa2.weaponTorso[weaponKey]; // w001, w002 ou w003
const anim = `${atlas}/${shooting ? 'disparo' : 'idle'}/d${String(sector).padStart(2, '0')}`;
tronco.play(anim, true); // Frames carregam a textura e conservam o pivô nos pés.
```

Os campos `frames[nome].customData.anchors` dos atlas novos contêm `maoDianteira`, `bocaArma` e `ombroLogico`. No Phaser 3.90 ficam em `sprite.frame.customData.customData.anchors`, devido à cópia do registro inteiro feita pelo parser. A ausência de `ombroLogico` nos arquivos W001 antigos é intencional: sua referência comum está no manifesto/arquivo de medições da Etapa 2.

## Itens do mundo

| Recurso | Quadros no atlas `loot` | Animação sugerida |
|---|---|---|
| W001 no chão | `loot/arma/w001/idle/f00`–`f03` | 6 fps, repetir |
| W002 no chão | `loot/arma/w002/idle/f00`–`f03` | 6 fps, repetir |
| W003 no chão | `loot/arma/w003/idle/f00`–`f03` | 6 fps, repetir |
| Caixa fechada | `loot/caixa/fechada/f00` | estática |
| Caixa abrindo | `loot/caixa/abrindo/f00`–`f05` | 12 fps, uma vez, 0,5 s visual |
| Caixa aberta/vazia | `loot/caixa/vazia/f00` | pose terminal estática |
| Coração | `loot/coracao/idle/f00`–`f03` | 4 fps, repetir |
| Coração expirando | `loot/coracao/expirando/f00`–`f03` | 4 fps, repetir |

Chave de animação = caminho acima sem `/fNN`, quando há mais de um quadro. O contorno ciano e o losango sob a arma identificam o recolhível; brilho e movimento são discretos. A munição da instância e seus afixos vêm da lógica, não da pose ou do ícone. O emblema físico original de HUD continua nos ícones da Etapa 1; os sprites de mundo não precisam exibir esse emblema flutuando.

A caixa usa lacre com desenho de cápsula. Ao abrir, revela seis alojamentos; na pose final, todos estão vazios e o lacre não retorna. O número e o espalhamento de cápsulas físicas são eventos lógicos: não criar loot a cada repetição/quadro de animação. O estado vazio deve permanecer após o término de `abrindo`.

Coração tem silhueta de coração e cruz branca. Foram adicionadas duas tonalidades **propostas de arte**: cura `#a8d7b5` e sombra `#578d78`, sem usar o laranja de perigo. Expiração acrescenta ampulheta persistente e alterna opacidade 100%/40%; a 4 fps são dois ciclos de brilho por segundo. A silhueta não desaparece totalmente.

A duração de 20 s do coração e a pausa dos temporizadores vêm da concepção; o atlas não define quando começa o aviso. A lógica/UI seleciona `expirando` conforme o estado do pickup. Com redução de flash, manter `loot/coracao/expirando/f00` estático preserva ampulheta e leitura sem piscar. Os sprites não concedem cura com vida cheia nem decidem coleta/expiração simultânea.

## Interação e raridade

| Recurso no atlas `interacao` | Nome |
|---|---|
| Tecla E solta | `interacao/tecla-e/normal` |
| Tecla E pressionada | `interacao/tecla-e/pressionada` |
| Progresso | `interacao/progresso/f00`–`f15` |
| Moldura comum | `interacao/moldura-comum` |

Sobrepor anel e tecla no mesmo centro. O anel vai do topo no sentido horário. `f00` é vazio; `f15` contém anel completo e marca de confirmação. O índice é controlado pelo tempo lógico de E segurado:

```ts
const fraction = Math.max(0, Math.min(1, elapsedHeldMs / 500));
const index = Math.floor(fraction * 15);
const frame = `interacao/progresso/f${String(index).padStart(2, '0')}`;
```

Assim, o quadro completo aparece apenas aos **500 ms**, sem antecipar a confirmação. O anel não é registrado como animação automática: pausa, cancelamento, troca de alvo, morte e decisão de confirmar pertencem ao jogo. Ao cancelar, o consumidor volta ao quadro inicial ou oculta o prompt.

A moldura comum tem contorno claro, cantos recortados e uma marca inferior única. Sobrepor aos ícones 32×32 W001–W003 da Etapa 1; preservar o nome textual de raridade no HUD/comparação. Não usar só cor para comunicar raridade. A moldura não informa uma raridade maior nem muda atributos.

## Medidas para D-014

Tabela gerada: [medidas-d014.md](medidas-d014.md). Dado completo: `assets/etapa2/medidas-canos.json`. São **16 rumos × 3 armas × (6 idle + 4 disparo) = 480 poses**, com boca, mão, deslocamento desde os pés, deslocamento desde o ombro, respiração e recuo.

O ombro lógico central proposto é **pés + (0,−25)**, ou (24,33) no quadro de 48×64. Essa altura corresponde ao plano visual da arma, não a um novo colisor. O ponto varia lateralmente em relação à mira por causa da mão direita e da perspectiva: trocar apenas o comprimento fixo de tiro por outro a partir do ombro não coincide com todos os canos. As tabelas separam idle f00, disparo f00/f01/f02/f03 e deltas de recuo, sem misturar o pixel de respiração com recuo.

Essas medidas são **dado/proposta de arte**, não aprovação de D-014. A política de origem lógica, teste de parede e trajetória até o cursor cabe ao GAME_DESIGNER/GAMEPLAY sob coordenação do gerente. Esta tarefa não modifica `src/` nem a regra provisória da Etapa 1.

## Reprodução e verificação

```sh
node tools/art/gerar-etapa2.mjs
node tools/art/verificar-etapa2.mjs
```

O gerador reutiliza primitivas puras exportadas pelo gerador da Etapa 1; importar esse módulo não gera nem grava recursos antigos. A variante padrão continua sendo W001. Gera quatro pares PNG/JSON, manifesto, JSON de medidas, contato e a tabela Markdown de D-014; nenhuma imagem, fonte, rede ou API externa é utilizada. As dependências são as já instaladas por T01.

O novo verificador regenera os arquivos da Etapa 2, compara SHA-256 byte a byte, valida recortes/pivôs/pontos/nomes, confere as 480 poses contra os atlas e testa o progresso monotônico, opacidade de expiração, estado vazio e transparência da moldura. Também compara pixels e pontos das 160 poses W001 produzidas pelo gerador parametrizado com o PNG/JSON original, sem gravar em `assets/etapa1`.

Teste executado em Chromium headless com **Phaser 3.90.0 / CANVAS**: os cinco atlas antigos e os quatro novos carregaram juntos; **865 quadros e 174 animações**, com origens corretas e sem chave de animação duplicada, erro ou aviso do navegador. Os **14 arquivos da Etapa 1 permaneceram idênticos por SHA-256** durante geração e verificação.

Evidências em `assets/etapa2/`: `verificacao.json` (resultados, tamanhos e hashes), `phaser-verificacao.png` (composição real no Phaser) e `contato.png` (todas as orientações e amostras de estados, 2× nearest). As imagens foram inspecionadas visualmente. Testes de inventário, confirmação, coleta, pool e combate são responsabilidade da integração/QA e não foram declarados executados pela T09.

## Relatório de entrega T09

Entregue: quatro atlas provisórios, gerador reprodutível, verificador de compatibilidade, folha de contato, variantes W002/W003 e medidas D-014 separando idle/disparo/recuo, comunicadas ao gerente antes da conclusão.

Verificado (o que foi executado e resultados): sintaxe dos geradores aprovada; `node tools/art/gerar-etapa2.mjs` gerou 367 quadros/70 animações; `node tools/art/verificar-etapa2.mjs` passou com os resultados acima e Etapa 1 intacta; contato e captura Phaser inspecionados.

Arquivos alterados: `tools/art/gerar-etapa1.mjs` (parâmetro opcional de arma e exportações puras), `tools/art/gerar-etapa2.mjs`, `tools/art/verificar-etapa2.mjs`, `design/arte/guia-v0.md` (referência ao complemento), este guia, `design/arte/medidas-d014.md` e os 13 arquivos em `assets/etapa2/`. Nenhum arquivo em `assets/etapa1/` foi alterado.

Pendências / bloqueios: sem bloqueio de arte para integrar os recursos; aprovação da solução D-014, aplicação dos assets no jogo e QA funcional ficam com as tarefas da equipe; arte final continua posterior.

Consumo medido: **367 quadros novos, quatro atlas, 70 animações novas e 480 poses medidas**; bytes e hashes por recurso registrados em `verificacao.json`; tokens, duração total e custo monetário indisponíveis.
