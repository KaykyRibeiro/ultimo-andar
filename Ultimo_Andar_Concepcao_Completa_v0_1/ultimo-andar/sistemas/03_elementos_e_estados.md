# Elementos, resistências e combinações
Oito tipos: fisico, fogo, gelo, eletrico, toxina, arcano, luz, sombra.
A afinidade de uma criatura fornece sua linha padrão abaixo; fichas podem descrever uma fase diferente, anunciada visualmente.

## Multiplicador de dano recebido
Colunas são o elemento da arma; linhas são a afinidade do alvo.

| Alvo | Físico | Fogo | Gelo | Elétrico | Toxina | Arcano | Luz | Sombra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| físico | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| fogo | 1 | 0,4 | 1,6 | 1 | 0,7 | 1 | 1 | 1 |
| gelo | 1 | 1,6 | 0,4 | 1,2 | 0,7 | 1 | 1 | 1 |
| elétrico | 1 | 1 | 1,2 | 0,4 | 1 | 1,4 | 1 | 1 |
| toxina | 1 | 1,5 | 1 | 0,8 | 0,4 | 1 | 1,2 | 1 |
| arcano | 1 | 1 | 1 | 1 | 1 | 0,4 | 1,4 | 1,2 |
| luz | 1 | 1 | 1 | 1 | 1 | 1 | 0,4 | 1,6 |
| sombra | 1 | 1 | 1 | 1 | 1 | 1 | 1,6 | 0,4 |

Armadura não muda esta matriz. Físico é alternativa neutra permanente; inimigo resistente ainda recebe dano. Boss não ganha imunidade total a todos os elementos, nem converte resistência em cura.

## Estados iniciais
- Queimadura: 3 pulsos de 10% do dano de aplicação, um por segundo; atualizar duração, não empilhar infinitamente.
- Frio: movimento -15% por 2 s; máximo três pilhas. Boss recebe só duração reduzida e nunca congela indefinidamente.
- Choque: marca 2 s; próximo impacto elétrico pode saltar a um alvo a até 64 unidades, 35% do dano, uma vez.
- Toxina: 4 pulsos de 8%, um por segundo; máximo três aplicações por alvo.
- Ruptura arcana: reduz armadura em 10 por 3 s, sem torná-la negativa.
- Exposição luminosa: revela invisibilidade por 3 s.
- Sombra: reduz alcance de percepção de inimigos comuns por 2 s, sem desativar boss.

Probabilidade pertence à arma. Status cujo percentual usa dano considera o dano direto efetivamente aplicado; não gera novo status a partir de outro status.

## Reações
Fogo sobre três pilhas de frio: choque térmico de 25% do dano do disparo, removendo frio, intervalo 2 s/alvo.
Elétrico em poça de água: conduz entre até quatro inimigos, cada salto ×0,65; não conduz através de paredes.
Fogo em poça tóxica: combustão anunciada por 0,8 s; afeta jogador e inimigos, sem explosões recursivas.
Luz revela unidades de sombra; não remove todo o perigo de um ambiente escuro.
Reações não criam cápsulas extras: recompensa pertence à morte, não ao número de efeitos.

## Aceite
Testar todas as 64 combinações de afinidade e dano, arredondamento, reações simultâneas e ausência de laços de efeitos.
