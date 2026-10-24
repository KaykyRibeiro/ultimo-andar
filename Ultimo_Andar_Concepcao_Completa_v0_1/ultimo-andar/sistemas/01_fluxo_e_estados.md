# Fluxo, estados e regras de transição
Estados: MENU → CABINE → ENTRADA → EXPLORACAO → BOSS → SAQUE → RETORNO → CABINE; MORTE e PAUSA são transições controladas.

## Cabine
Não há dano, spawn ou cronômetro de pressão. Ações de loja, baú, cura e habilidade são locais e transacionais. A porta só abre após o jogador confirmar que está pronto. A próxima semente e seu ambiente são determinados antes da dica do comerciante.

## Andar
Gerar mapa conectado com entrada segura, uma rota obrigatória, um desvio de risco opcional e arena. Início: 3–5 salas; depois 5–8; teto 10. Objetivos alternam restaurar energia, desativar selos, resistir a onda finita e escoltar bateria curta. Um objetivo nunca exige dano de elemento específico.
Sala obrigatória usa ondas finitas. Concluir a rota revela a arena; entrar confirma trava de retorno. Um boss por andar, sem boss aleatório adicional que substitua o cadastrado.

## Saque e retorno
A derrota é validada somente se o jogador sobreviver ao mesmo passo de simulação. Nesse momento, gerar recompensa uma vez com ID único; a liquidação do andar acontece depois, no retorno. Derrotar boss desativa projéteis hostis persistentes de sua autoria, converte lacaios restantes em retirada sem recompensa e limpa perigos de combate da área de recompensa. Esperar 1 s antes de liberar interação. O jogador pode recolher, comparar e trocar armas sem pressão.
Retornar descarta itens deixados no andar após confirmação se houver arma exclusiva no chão. Nada é enviado automaticamente ao baú. A liquidação registra piso concluído e grava snapshot.

## Morte
Resolver vida antes da transição de andar. Se boss e jogador morrem no mesmo passo, registrar morte e boss derrotado para estatística, mas não liquidar andar nem conceder loot de sobrevivência.
Sem ressurreição na versão inicial. Tela mostra andar, boss, causa, armas, habilidades, coleta perdida e decisões recentes.

## Pausa e suspensão
Menu pausa a simulação em modo individual. Aba oculta pausa; ao retornar, mostrar contagem de 3 s que pode ser dispensada. Persistência e mudanças de inventário usam um único ponto de confirmação. A partida suspensa pode continuar no mesmo dispositivo, conforme [persistência](10_persistencia_local.md).

## Aceite
Apenas uma transição ativa; morte, compra e troca processadas uma vez. Recarregar em cada estado não duplica recompensa ou reinicia uma arena com vida cheia.
