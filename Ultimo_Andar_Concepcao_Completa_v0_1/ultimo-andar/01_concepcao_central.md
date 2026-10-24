# Último Andar — concepção central
Versão 0.1 • 23/10/2026 • Documento de design, não implementação.
Responsáveis: GAME_DESIGNER e AGENT_MANAGER.

## Fantasia e promessa
Um prédio devorou a cidade. Você é a Passageira 07, técnica de manutenção que desperta na cabine de um elevador operado por um comerciante de intenções ambíguas. Para descobrir quem a chamou, precisa subir. O painel mostra o próximo número; o prédio decide o que existe atrás da porta.

A experiência mistura exploração, combate de hordas, sobrevivência com recursos escassos e escolhas de equipamento. O elevador é a única área de respiro. Atmosfera de mistério industrial com fantasia elemental, humor seco e tensão crescente; violência estilizada sem necessidade de gore.

## Decisões do proprietário
- Web, individual, 2D, perspectiva superior inclinada.
- Mira no mouse; a frente e a saída do disparo acompanham a mira.
- Três armas carregadas, cura consumível, dash que atravessa objetos permitidos.
- Munição finita, recolhida fisicamente; cada morte elegível gera uma cápsula.
- Inimigos, loot e ambientes procedurais; bosses com autoria.
- Comerciante permite comprar e vender, oferece enigmas do ambiente seguinte.
- Baú liberado ao concluir o andar 45; utilizável a partir da preparação do 46.
- Um boss por andar: intermediário, difícil a cada 5, soberano a cada 10.
- Catálogo com 100 bosses; ponto de ruptura no 51.
- Pontuação e progresso locais; banco de dados fica para outra etapa.

## Propostas de enriquecimento
Pixel art autoral; armas físicas e mágicas; oito tipos de dano; doze ambientes; 36 inimigos regulares; 60 armas, das quais dez exclusivas dos soberanos. Os valores numéricos são hipóteses iniciais e exigem protótipo e playtest.

## Ciclo completo
1. Cabine segura: comprar, vender, curar, organizar três armas, ler o enigma.
2. Portas abertas: confirmar embarque e entrar no andar. A configuração do próximo ambiente já foi sorteada; a dica deriva dela.
3. Exploração: atravessar salas conectadas, recolher recursos e enfrentar ondas finitas.
4. Arena: combater o boss daquele número de andar. Bosses podem convocar reforços com limites.
5. Saque: recolher recompensa, trocar arma se desejar e liberar retorno.
6. Elevador: liquidar o andar, escolher uma melhoria e preparar a subida.
7. Morte: encerrar a tentativa, registrar resumo e oferecer nova partida.

Não há retorno a andares anteriores nem fazenda infinita de recursos. Inimigos remanescentes de salas opcionais não bloqueiam a arena quando a rota obrigatória foi resolvida.

## Progressão e horizonte
Andar é profundidade da tentativa. Nível do personagem é experiência e habilidades. Ciclo é o bloco de 100 andares. Esses números não são intercambiáveis.
Até 100 há encontros autorais individuais. No 101 começa outro ciclo com os mesmos arquétipos combinados a modificadores compatíveis e maior pressão. Não surge tela de vitória definitiva no 100.
A meta de direção é tornar o 50 um feito excepcional e o 51 quase intransponível. Não há garantia de que jogadores nunca os vencerão. A dificuldade é produzida por padrões, recursos e decisões, não por um bloqueio invisível.

## Pilares
- Ler o perigo antes de reagir.
- Escolher três armas com funções complementares.
- Buscar munição em posições perigosas.
- Preparar o corpo para o ambiente seguinte.
- Perder sabendo qual decisão tentar diferente.
- Preservar legibilidade mesmo com muitas criaturas.

## Navegação
Regras detalhadas em [sistemas](sistemas/01_fluxo_e_estados.md), identidade em [arte](direcao/01_arte_e_animacao.md), heroína em [personagem](personagem/01_passageira_07.md). Catálogos e mapa completo no [índice](00_LEIA_PRIMEIRO.md).
