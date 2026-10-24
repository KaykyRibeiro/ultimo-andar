# P07 — Passageira 07, a técnica do elevador
Categoria: personagem principal jogável. Nome civil fica aberto para a narrativa.
Responsáveis: GAME_DESIGNER, GAME_ARTIST, GAMEPLAY_ENGINEER.

## Identidade
Jaqueta de manutenção amarelo envelhecido, roupa escura, botas de borracha, cabelo preso e mochila curta com três suportes de armas. Uma faixa de luz no peito identifica direção e estado térmico. A silhueta deve continuar legível em cenários quentes e escuros. Seu objetivo inicial é reencontrar a origem de um chamado de socorro.

Ela tem personalidade prática: comenta falhas do prédio e responde ao comerciante sem conhecer suas intenções. Falas curtas, interrompíveis e legendadas.

## Atributos iniciais propostos
| Atributo | Valor |
|---|---:|
| Vida máxima | 100 |
| Escudo inicial | 0 |
| Velocidade | 155 unidades/s |
| Raio do colisor nos pés | 9 unidades |
| Armas | 3 espaços, começa apenas com W001 |
| Cura portátil | 2 frascos de 35 de vida; capacidade 3 |
| Dash | 2 cargas, 1,5 s para recuperar cada carga sequencial |
| Alcance de coleta | 20 unidades |
| Reserva inicial W001 | 48, além de carregador cheio |
| Dinheiro inicial | 40 moedas |
| Nível inicial | 1, sem pontos de habilidade |

## Controle e orientação
WASD move; mouse determina orientação do tronco, rosto e arma. Pernas animam avanço, recuo ou deslocamento lateral relativo ao tronco. Andar para cima mirando para baixo significa recuar, com rosto voltado para baixo. Atirar nessa situação continua sendo um disparo frontal em relação à mira.
Tronco em 16 direções, pernas em oito direções de deslocamento; a direção exata do projétil usa o vetor contínuo do cursor. Consulte a [direção de arte](../direcao/01_arte_e_animacao.md) e [combate](../sistemas/02_combate_mira_e_dash.md).
O ponto de saída da arma pertence à mão dianteira e respeita paredes. Não nasce um projétil atrás do personagem para corrigir colisão.

## Dash
Deslocamento de 96 unidades em 0,18 s; invulnerabilidade apenas nos primeiros 0,12 s. Atravessa objetos etiquetados como phaseable, como mesas e caixas pequenas, se houver aterrissagem válida. Parede estrutural, porta trancada, fosso e limite do mapa permanecem sólidos.
A direção segue WASD; sem direção, segue a mira. Dash cancela o disparo, interrompe recarga sem criar munição e mantém mira independente. Ficar dentro de um perigo ao terminar pode causar dano.

## Equipamentos e progressão
Um espaço corporal, um utilitário, um amuleto e três relíquias. Equipamentos não consomem espaços de arma. Lanterna e proteção térmica competem pelo espaço utilitário; peças corporais e relíquias permitem composições alternativas.
Habilidades são conquistadas durante a tentativa, conforme [progressão](../sistemas/05_habilidades_e_progresso.md). A heroína não possui ataque gratuito que elimine a escassez de munição; armas físicas de arremesso também gastam cargas.

## Dano e morte
Dano válido gera 0,6 s de proteção contra novos impactos, sem acumular invulnerabilidade com dash. Dano periódico respeita o mesmo registro de origem para evitar múltiplas aplicações no mesmo quadro.
Vida zero inicia estado de morte de forma atômica: trava ações, registra estatísticas, salva resumo e encerra tentativa. Recarregar a página não desfaz morte já confirmada.

## Produção e aceite
Produzir estados de espera, avanço, recuo, lateral, disparo, recarga, dash, impacto, uso e morte. Roupa e mochila não devem esconder telegráficos. Testar orientação nas 16 direções, diagonais, cursor sobre o personagem, tiros junto a paredes, troca durante recarga e morte durante dash.
