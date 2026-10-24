# Inventário, munição e loot
## Três armas e troca
Só existem três espaços carregados. Cada instância possui ID, família, elemento, raridade, aprimoramento, afixos, carregador e reserva. Selecionar arma vazia não concede carga.
Com espaço livre, E recolhe. Com três armas, E abre comparação e confirmar troca deixa a arma selecionada no mesmo local. O mundo preserva munição e afixos da arma abandonada. Pegá-la novamente não a restaura.
Durante combate, comparação não pausa automaticamente; manter E por 0,5 s confirma. A opção de pausa de acessibilidade suspende toda a simulação e identifica o modo nas estatísticas.

## Munição
Cada morte elegível produz exatamente uma cápsula no chão, valendo uma carga para a arma ativa no momento da coleta. Reserva limitada por arma. Com arma cheia, cápsula permanece; UI sugere trocar. Carregador só recebe reserva por recarga.
Armas de fogo, bestas, cajados e arremessáveis gastam uma carga por ativação. Pellets, rajadas ou tique de feixe pertencem à ativação e não gastam novamente. Cada ficha delimita sua duração.
Não há mana infinita, arma gratuita reserva ou restauração automática no elevador. Magias usam cargas condensadas.
Nem todo inimigo cai com um tiro. Um ataque de área pode eliminar vários alvos; errar, atingir resistência e perder cápsulas esgota a tentativa. Há caixas finitas no mapa e pacotes finitos vendidos na cabine. Começar uma arena com pouca munição é uma decisão de risco, sinalizada antes da entrada.

## Caixas de suprimento finitas
Rota obrigatória contém três caixas de seis cápsulas cada, abertas manualmente. São de uso único e não substituem a cápsula de cada morte.
Arena de boss contém min(2+floor(andar/20),6) caixas de doze cápsulas. Uma está acessível na entrada; as restantes destravam por frações igualmente espaçadas da vida do boss, até 35% de vida restante. Todas ficam em pontos seguros de geometria, mas precisam ser alcançadas sob pressão.
Abrir caixa espalha cápsulas físicas, sem crédito automático. Elas obedecem à arma ativa, limite de reserva e expiração; só abrir quando houver espaço e oportunidade é parte da decisão. Quantidade de caixas é determinística, salva e não se renova.
Esses suprimentos permitem dimensionar bosses longos sem exigir carregar mais de três armas. Cada ficha de boss herda esta regra além do seu orçamento de reforços.

## Elegibilidade e exploração
Criaturas naturais e reforços contabilizados no orçamento do encontro rendem cápsula. Invocações cosméticas, clones, segmentos de boss e objetos invocados não rendem loot ou XP. Reforços elegíveis de boss têm limite vitalício registrado, sem reposição infinita.
Cápsula e moeda expiram após 30 s de combate ativo; coração após 20 s; contagem para em pausa e cessa no estado SAQUE. Pisos destruídos deslocam pickup ao ponto acessível mais próximo, sem concedê-lo à distância.
Cápsulas naturais jamais são trocadas aleatoriamente por moedas: são garantidas.

## Loot adicional proposto
Inimigo fraco: 1 moeda garantida; médio: 3; forte: 7. Coração de 10 de vida: chances 4%, 6%, 10%. Ímã: 1%, 2%, 3%. Rolagens independentes e sem sorte oculta.
Ímã recolhido atrai cápsulas e moedas acessíveis num raio de 220 por 6 s. Não atravessa parede, não pega arma ou coração e não converte munição em dinheiro.
Arma comum: chance 1% em médio, 3% em forte, limitada a duas por sala. Um recipiente de arma garantido por andar usa o catálogo permitido. Boss tem recompensa própria e tabela de armas.
Armas exclusivas W051–W060 só nascem na primeira derrota validada com o jogador vivo do soberano correspondente por ciclo. Comerciante pode comprá-las, mas não oferece essas instâncias de volta.

## Cura
Q usa um frasco em 0,65 s, movimento a 60%, tiro bloqueado. Impacto interrompe antes do evento de conclusão; consumo e cura ocorrem juntos uma única vez. Vida cheia bloqueia uso.
Coração é coleta instantânea por proximidade; só entra se houver vida faltando. Frascos ficam em espaço próprio, capacidade 3, sem ocupar armas.

## Aceite
Testar arma no chão com reserva parcial, compra com inventário cheio, coleta na expiração, ímã com portas, morte simultânea e reentrada em sessão. Nenhum caminho pode gerar carga ilimitada.
