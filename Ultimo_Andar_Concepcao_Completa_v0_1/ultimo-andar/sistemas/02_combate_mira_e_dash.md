# Combate, mira, movimento e dash
Fonte das regras compartilhadas por personagem, armas e inimigos.

## Entrada
WASD move com vetor normalizado para diagonal não ser mais rápida. Cursor em coordenadas do mundo determina frente. Botão esquerdo dispara a arma ativa; R recarrega; 1/2/3 escolhem arma; rolagem percorre; Espaço dá dash; Q usa cura; E interage. Teclas remapeáveis.
Mover de costas à mira é permitido e usa animação de recuo. Disparar pelas costas da orientação exibida é proibido: atualizar orientação e cano antes de emitir tiro. Em controle por toque, usar analógico de movimento e outro de mira; tocar o analógico de mira dispara.

## Resolução de tiro
1. Calcular direção válida e origem na mão dianteira.
2. Verificar estado, intervalo, munição e alinhamento visual.
3. Testar segmento do centro até o cano: parede intercepta antes de emitir.
4. Debitar uma carga, criar projétil/efeito com ID único e iniciar cadência.
5. Resolver impactos, resistências e duração dos estados.
Tiros não atravessam parede por origem mal posicionada. Se cursor coincide com personagem, usar a última mira válida. Armas em leque ainda partem para a frente, até 70° de abertura total.

## Dash
Duas cargas; recuperar uma a cada 1,5 s, sequencialmente. Alcance 96, duração 0,18 s e proteção inicial 0,12 s. Dash pode atravessar phaseable. Verificar o trajeto, não apenas o destino. Nunca atravessar structural_wall, locked_door, void ou arena_boundary.
Se o trajeto cruza mobília e não encontra aterrissagem livre antes da parede, terminar no último ponto válido anterior ao objeto. Falha de caminho consome a carga após confirmação do início; preview mostra direção.
Contato com corpos inimigos é atravessável durante dash, mas ponto final precisa ser livre. Perigos ambientais voltam a contar após a janela protegida. Dash não coleta objetos atrás de paredes.

## Dano e controle
Base: dano bruto × poder da instância × fator elemental × defesa × vulnerabilidade da fase. Defesa positiva reduz por 100/(100+armadura). Chance crítica inicial 5%, multiplicador 1,5. Resistência e armadura são coisas diferentes.
Uma só redução global de dano no jogador, limitada a 60%; modificadores entram de forma multiplicativa antes do teto. Controle em bosses sofre duração de 25% e imunidade temporária de 3 s após aplicação. Dano elemental continua durante imunidade a controle.
Projéteis hostis têm trajetória e telegráfico legíveis. Dano inevitável em condição inicial válida é falha de design.

## Aceite
Verificar colisão em alta velocidade, oito direções de dash, cruzamento de objetos finos e grossos, mira em 360°, interrupção de recarga e acumulação de invulnerabilidade.
