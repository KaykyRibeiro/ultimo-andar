# Geração procedural, ambientes e hordas
## Determinismo e autoria
Usar uma semente raiz por tentativa e fluxos separados para layout, população, loot, loja e cosméticos. Desempenho e ordem de renderização não consomem sorteio de gameplay. Salvar estado de cada fluxo.
Boss é definido pelo número do andar. A geração varia salas, acessos, cobertura e perigos permitidos pela ficha; não inventa ataques ou atributos por IA durante a partida.

## Geração do mapa
1. Sortear ambiente permitido pelo capítulo, com teto de repetição consecutiva de dois.
2. Criar grafo conectado com entrada, rota obrigatória, arena e desvio opcional.
3. Instanciar salas autorais modulares com conexões compatíveis.
4. Marcar estruturas, mobília atravessável por dash, perigos e solo seguro.
5. Posicionar encontros e recursos segundo orçamento.
6. Validar conectividade a pé, rotas de fuga e alcance de coleta.
7. Se falhar até vinte tentativas, usar layout seguro pré-validado do mesmo ambiente.
Ambiente pode ser conhecido por enigma antes de entrar. Uma sala nunca exige a sorte de uma arma específica.

## Orçamento de hordas
Para andar f: pontos totais de população regular B=24+6f; custo fraco 1, médio 3, forte 7. Esses pontos são distribuídos nas ondas finitas de 3–10 salas, sem atribuir todo B a cada sala.
Simultâneos iniciais: min(18+floor(0,7f),70). Teto de ameaças que atiram: 12; máximo de controles de área ativos: 4. O restante pressiona por posição e corpo a corpo.
Fila respawn não repõe inimigo morto: consome uma entrada do orçamento. Antecipação de surgimento de 0,9 s; nunca a menos de 96 unidades do jogador, nem dentro de seu único corredor seguro.
No modo de desempenho, manter as mesmas entidades lógicas e reduzir cosméticos; não reduzir dificuldade silenciosamente.

## Perigos e leitura
Combinar no máximo dois perigos principais por sala normal e três em sala de ruptura. Sempre reservar um corredor seguro com largura de 48 unidades.
Cobertura que bloqueia tiros não bloqueia indefinidamente caminhos essenciais. Objetos phaseable distinguem-se por pés vazados/borda pontilhada em modo de auxílio.
Vento, escuro e temperatura alteram decisões, não controles sem aviso.

## Reforços dos bosses
Intermediário: máximo 4 simultâneos e 8 elegíveis na luta; difícil: 6 e 12; soberano: 8 e 16. Reinforços adicionais meramente visuais não podem causar dano nem servir de coleta.
Depois do orçamento, boss alterna ataques sem convocar novas criaturas. Uma estratégia pode eliminar reforços para cápsulas, mas nunca sustenta uma fazenda infinita.

## Depois do 100
Arquétipo = 1+((f-1) mod 100); ciclo=floor((f-1)/100). Escolher um modificador por ciclo até três: cobertura móvel, perigo pulsante, troca anunciada de afinidade, reforço alternativo. Pares incompatíveis são excluídos. Nunca combinar piso sem saída com interdição de dash.
Utilizar crescimento logarítmico de cálculo e limites numéricos seguros para atributos. Caso o motor alcance o limite representável, manter atributos no teto e variar padrões; o jogo não quebra nem termina por overflow.
