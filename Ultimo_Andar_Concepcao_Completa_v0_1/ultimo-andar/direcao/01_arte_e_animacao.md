# Direção visual e animação
Escolha: pixel art detalhada, industrial fantástica, com perspectiva superior inclinada. Arte 2D com profundidade por camadas, sombras e ordenação pelos pés; não requer modelagem 3D.

## Motivo da escolha
A unidade visual facilita o trabalho de vários agentes, permite cenários modulares e favorece leitura de hordas. Pixel art exige direção e animação cuidadosas; não é garantia de produção barata. Retratos podem ter maior detalhe que sprites de combate.

## Escala e composição
Referência lógica 640×360, tiles de 32×32, personagem em quadros de 48×64 com pivô nos pés, inimigos de 32 a 96 e bosses em 96 a 192 unidades. A arena usa câmera que oferece visão antecipada de perigos. Em telas com outra proporção, preservar área mínima de combate e evitar ampliar a visão competitiva sem registro de modo.
Escala inteira e filtro nearest sempre que houver espaço. Interface pode usar texto vetorial legível em camada separada. Nunca medir colisão pelo retângulo integral do sprite.
Chão visto de cima, fachadas vistas pela frente, cabeça e corpo visíveis. Paredes próximas tornam-se translúcidas quando ocultam jogador, pickup ou ameaça.

## Mira em todas as direções
Tronco/cabeça/arma: 16 orientações separadas por 22,5°. Histerese de 2° na fronteira para evitar tremor. Cursor dentro de raio de 8 unidades mantém última orientação válida.
Pernas: oito rumos de deslocamento. Animação relativa à mira decide andar para frente, para trás ou de lado. O conjunto visual pode ser composto por camadas, mas deve mostrar rosto, costas e lados adequados.
Ângulo do projétil é contínuo, não limitado às 16 poses. Pivô e mão dianteira precisam coincidir em todas elas. Espelhamento só é aceitável se preservar a mão da arma e detalhes assimétricos.

## Mapa de produção por estado
| Estado | Quadros de referência por orientação aplicável | Regra |
|---|---:|---|
| Idle | 6 | Respiração discreta, sem deslocar pivô |
| Locomoção frontal | 8 | Oito direções de pernas |
| Locomoção lateral/recuo | 8 | Combinar com as 16 poses de tronco |
| Disparo | 4 | Recuo da arma alinhado à mira |
| Recarga | 10 | Som e contador seguem evento lógico |
| Dash | 6 | Rastro na direção do deslocamento |
| Impacto | 3 | Não mascara aviso de ataque |
| Uso/interação | 8 | Interrompível conforme regra |
| Morte | 12 | Silhueta orientada, sem retorno à vida |
Tronco possui idle, disparo, recarga, uso e impacto nas 16 orientações. Dash e morte mantêm orientação inicial usando composição quando possível; nenhum rumo pode ficar sem representação. Número final de sprites depende da técnica, não pode ser cortado para quatro direções.

## Cores e sinais
Jogador: amarelo claro e ciano. Projéteis aliados: núcleo branco/ciano; perigos: laranja com borda escura; cura: cruz/coração; munição: cápsula com faixa; dinheiro: hexágono. Elementos usam também formas e ícones, nunca só cor.
Raridade comunica moldura e nome. Cenários quentes não usam só vermelho para perigo: piso perigoso pulsa e tem contorno. Controle de flashes, tremor e partículas oferece intensidade baixa ou desligada.

## Áudio e atmosfera
Passos distinguem superfícies. Elevador tem motor abafado e música rarefeita; a arena aumenta camadas rítmicas. Golpes críticos possuem som específico. Todo aviso sonoro essencial tem equivalente visual.
Cada boss tem silhueta, antecipação e assinatura próprias em sua ficha. Acessibilidade inclui controle de volume por canal e legendas.

## Aceite
Validar oito deslocamentos × 16 miras, arma na frente correta, cobertura de paredes, leitura em daltonismo simulado e cenário com teto de entidades. Imagens conceituais e sprites ainda precisam ser produzidos.
