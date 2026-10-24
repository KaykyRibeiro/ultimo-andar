# Etapa 1 — contrato de combate

Tarefa T02 / GAME_DESIGNER. Estado: **proposta-etapa1**, entregue ao AGENT_MANAGER para integração. A adoção da concepção em D-005 não transforma estatísticas candidatas em balanceamento validado. Não houve alteração da concepção nem registro de decisão pelo especialista.

A fonte numérica de implementação é [src/data/etapa1.json](../../src/data/etapa1.json). Este documento define a semântica dos campos; o anexo de rastreabilidade é uma fotografia dos valores desse JSON. Em futuras revisões, alterar o JSON e atualizar o anexo na mesma tarefa, sem manter constantes alternativas no código.

O gerente orientou C-01/C-02/C-03 em msg_5303a120b019 (2026-10-24 00:11:02 UTC) e confirmou C-05/C-06 em msg_252e377f3e9e (00:17:12 UTC), via Orca. O registro formal em [equipe/decisoes.md](../../equipe/decisoes.md) contém D-009/D-010/D-012 como propostas do gerente e D-011/D-013 como adotadas para a Etapa 1. O histórico das propostas está em [contradicoes.md](contradicoes.md); os demais preenchimentos de lacunas continuam proposta-etapa1 para playtest.

## Contrato da Etapa 1

Escopo de T02/T05: P07, movimento e mira, dash, três armas, frascos, cápsulas físicas, E001 e arena fixa. Sem progressão de andar, geração procedural, economia, afixos, estados elementais adicionais ou persistência de tentativa nesta fatia. O laboratório antecipa cura/cápsulas que o roteiro original colocava na Etapa 2; ver C-04. Moedas e XP da ficha E001 não integram a recompensa desta arena de combate.

Unidades padrão: distâncias em unidades lógicas de mundo; velocidades em unidades por segundo; tempos em segundos; ângulos em graus; probabilidades em [0,1]. Somente coordenadas e tamanhos de geometria, playerSpawn e enemySpawnPoints dentro de arena usam tiles. Multiplicar esses campos por tileSize uma única vez. Colisores, distâncias de spawn, alcance, coleta e dimensões de ataques já estão em unidades de mundo.

O mundo usa x para a direita e y para baixo. Posições dos atores são seus pés, origem do colisor circular. Retângulos usam o canto superior esquerdo e intervalos semiabertos. Sprite integral nunca é colisor. O desenho de P07 tem referência 48 × 64, pivô nos pés, conforme ARTE; a geometria de colisão é independente.

A simulação proposta avança a 60 passos por segundo e usa seed 707001. Entradas iguais, seed igual e sequência igual de passos devem reproduzir tiros, críticos, IA e ondas. Timers usam tempo de simulação, sem arredondar durações para reduzir 0,55 s ou 0,9 s. Pausa congela deslocamento, projéteis, IA, cura, recarga, cadência, cargas e expiração. Reinício explícito recria o estado inicial e a mesma seed.

Dentro de um passo, atualizar entrada/mira, validar inícios de ações, mover por colisão contínua, resolver impactos/mortes e só então confirmar transferências de munição, cura e coletas sobreviventes. Uma morte prevalece sobre disparo, cura, recarga ou coleta simultâneos ainda não confirmados; dano válido no instante da conclusão interrompe cura. Colisões são resolvidas por primeiro tempo de impacto; cobertura vence empate com alvo. Essas escolhas de desempate são proposta-etapa1.

### Movimento e mira

WASD produz vetor normalizado. Velocidade diagonal é igual à axial. Pode mover de costas e atirar para a mira; orientação das pernas usa oito rumos e a do tronco usa 16.

Mouse em coordenadas de mundo determina ângulo contínuo a partir dos pés. Ângulo zero aponta leste e cresce no sentido horário. Centro do setor k = k × 360/sectorCount; resultado pertence a 0…15. Sem histórico, usar o setor mais próximo, com empate para o sentido horário. Ângulo inicial proposto: leste.

Se distância do cursor aos pés for menor ou igual a deadZoneRadius, preservar tanto o último ângulo contínuo quanto o setor. Fora do raio, atualizar o ângulo contínuo imediatamente. Para a pose, permanecer no setor anterior enquanto o módulo da menor diferença angular para seu centro for menor ou igual a metade do setor mais histerese; ultrapassado esse limite, escolher diretamente o setor mais próximo. Tratar a passagem 359° → 0° com diferença angular circular.

Exemplo derivado: cada setor mede 22,5°; centro leste 0° permanece até 13,25°, inclusive, e muda para 22,5° acima disso. No retorno, permanece no setor 22,5° até 9,25°, inclusive; abaixo muda para leste. Projétil segue ângulo contínuo, inclusive enquanto a pose permanece por histerese. Tronco, mão e cano atualizam antes da emissão.

### Disparo, dano e recarga

Botão esquerdo mantido tenta ativações na cadência da arma; R pede recarga; 1/2/3 e rolagem selecionam os três espaços em ciclo, preservando carregador, reserva e cadência de cada instância. Não há recarga automática nesta proposta. Durante dash, cura, recarga (inclusive espera da cadência), pausa e morte, o disparo fica bloqueado. Entradas de disparo durante dash não ficam armazenadas para um tiro posterior.

Para emitir: determinar ângulo e mão dianteira da pose atual; validar estado/cadência/munição; varrer do centro nos pés até a mão/cano contra cobertura; somente então debitar ammoCost, criar activationId único e iniciar intervalo. Usar o ponto da mão do atlas quando disponível; fallback provisório: pés + vetor de mira × fallbackMuzzle.forwardOffset, com representação visual no mesmo ponto. Não deslocar o tiro para trás para escapar de parede. Um tiro bloqueado nesse segmento não cria projétil nem consome munição.

Projéteis usam círculo de projectileRadius com varredura contínua, viajam na velocidade configurada e expiram após percorrer range desde o cano. Distância não reinicia ao perfurar. Cobertura bloqueia antes de atingir algo atrás; fosso não bloqueia bala. phaseable permite dash, mas nesta proposta bloqueia caminhada, projéteis e visão. Projéteis aliados só atingem E001.

| Arma | Ativação e acertos | Semântica |
|---|---|---|
| W001 | Um projétil, um alvo | 20 de dano base, sem assinatura adicional. |
| W002 | Um projétil, até dois alvos distintos | Primeiro recebe 48; segundo 48 × 0,6 = 28,8; depois destruir. Parede sempre encerra. Sem retorno ao mesmo alvo. C-01. |
| W003 | Seis pellets, um alvo por pellet | 9 por pellet; offsets fixos −25°, −15°, −5°, +5°, +15°, +25° em torno da mira. Até seis podem acertar o mesmo alvo, total 54 antes de crítico. C-02. |

A assinatura W002 prevalece sobre a frase genérica de soma por ativação: dano agregado máximo em dois alvos neutros é 76,8, sem crítico. damagePerActivation de W002 significa dano primário; em W003 significa soma dos seis pellets. Nenhuma assinatura gera munição por impacto.

Dano aliado = dano do impacto × instancePower × físico-contra-físico × 100/(100 + armadura do alvo) × phaseVulnerability × multiplicador crítico quando ocorrer. E001 recebe físico ×1, não uma resistência física implícita; ver C-05. Armadura de E001 é 0; poder e vulnerabilidade neutros são 1. P07 não ganha defesa extra nesta arena. E001 não faz crítico nesta proposta.

Rolar crítico de P07 uma única vez por activationId, com chance 5% e multiplicador 1,5; compartilhar resultado entre pellets e perfuração. Arma sem munição ou tiro barrado antes da emissão não rola crítico. Preservar vida e dano fracionários na lógica, sem arredondamento por impacto; arredondamento visual não altera vida. Sem crítico, E001 morre com um tiro W001, um impacto W002 ou três pellets W003.

Recarga não descarta munição. R só é aceito com arma ativa não cheia, reserva positiva e estado que permita recarregar. Se ainda houver cadência do último tiro, aguardar seu fim e depois contar reloadSeconds; isso torna a recarga aditiva à cadência, como pedem as fichas. Trocar arma ou iniciar dash cancela espera/recarga, sem transferência parcial e sem progresso guardado. Morte também cancela. Movimento normal é permitido.

No único evento de conclusão, transferir min(capacidade − carregador, reserva); subtrair exatamente a mesma quantidade da reserva e somar ao carregador atomicamente. Nenhuma troca enche arma. Iniciar cura cancela recarga como proposta de arbitragem; recarga durante cura é rejeitada. Cadência da arma continua correndo quando ela está inativa ou durante dash, sem ser zerada por troca.

### Dash, dano e cura

Espaço inicia dash se houver carga e P07 estiver viva, fora de outro dash e fora de pausa. Direção: WASD normalizado; sem movimento, última mira contínua válida. No início confirmado consumir uma carga e cancelar novas ativações de disparo/recarga/cura; projéteis já emitidos continuam existindo. Pedido inválido não gasta carga. Falha geométrica após início confirmado gasta carga.

Varrer o círculo dos pés por todo o segmento de até 96 unidades: structural_wall, locked_door, arena_boundary e void são bloqueadores absolutos. Pode cruzar phaseable e corpos inimigos, mas não terminar em nenhum deles. Não aceitar colisão apenas no destino: objetos finos também contam.

Determinar o limite antes do primeiro bloqueador absoluto, considerando o raio do jogador e clearanceEpsilon. Buscar o ponto livre mais distante até o alcance e antes desse limite. Se a posição pretendida cair em phaseable/corpo inimigo e não houver saída livre dentro do alcance permitido, parar antes da entrada do objeto. Não saltar parede/fosso para encontrar aterrissagem. Encostar sem penetrar é permitido, com margem de epsilon.

Nesta proposta, dash encurtado mantém duração/actionLockSeconds de 0,18 s, interpolando até o destino legal; se ficar sem deslocamento, ainda mantém a janela comprometida. Invulnerabilidade inicial é [início, início + 0,12 s); no restante do dash pode tomar dano. Mira continua independente. Bloqueio total não renova nem soma a proteção pós-dano.

Recarga de cargas é sequencial: primeira carga gasta inicia relógio de 1,5 s; se outra for gasta durante esse relógio, não reiniciar o primeiro. Ao recuperar uma, iniciar o próximo relógio se ainda faltar carga; estando cheio, não acumular crédito. Exemplo: gastos em t=0 e t=0,18 recuperam em t=1,5 e t=3,0.

Um dano válido em P07 inicia postDamageProtectionSeconds a partir do impacto. Dash e pós-dano têm relógios independentes: união das janelas, sem somar durações e sem renovar ao bloquear impacto. Assim, proteção pós-dano que já corre continua vencendo durante dash. Mesmo attackId só aplica uma vez. Vida <= 0 entra em morte atomicamente, trava ações e cancela eventos pendentes. A Etapa 1 não promete persistência da morte após recarregar a página; C-06.

Q inicia cura se há frasco e vida faltando, sem dash; se houver recarga, primeiro cancelá-la. Durante 0,65 s, velocidade é 60% de 155 = 93 unidades/s e tiro fica bloqueado. Dano válido ou dash interrompe antes da conclusão sem gastar frasco. Uma vez concluída: consumir um frasco e restaurar até 35, limitado a 100, no mesmo evento. Se vida já estiver cheia no evento, cancelar sem consumo. Trocar arma durante cura é permitido e não reinicia o uso; pedir outra cura enquanto usa é rejeitado. Regras de arbitragem sem origem explícita são proposta-etapa1.

### Cápsulas e conservação

Cada E001 desta arena é uma criatura elegível e produz exatamente uma cápsula física ao morrer. Usar ID de instância para impedir premiação repetida por pellets, perfuração ou morte simultânea. Objetos e telegráficos não rendem cápsulas. Sem crédito automático ao matar.

Coleta ocorre se distância dos pés à cápsula for <= 20 e segmento estiver livre dos pickupBlockTags. Testar a cada passo, inclusive após mudar arma. Dentro de phaseable durante dash, não coletar através do próprio objeto. Corpo inimigo não bloqueia o segmento de coleta.

A cápsula acrescenta uma carga à reserva da arma ativa no instante da coleta. Reserva cheia mantém cápsula no chão, mesmo com carregador vazio. Nunca abastecer carregador por pickup e nunca escolher outra arma automaticamente. A cápsula nasce nos pés do morto; se ponto for inválido, projetar ao ponto livre alcançável mais próximo, sem atravessar componente desconectada de chão.

Expirar após 30 s de combate ativo desde a criação. Pausa e estado LOOT congelam o relógio; entre ondas ainda é combate ativo. Em empate exato, expiração vem antes de coleta. Cura, dinheiro e XP não substituem a cápsula garantida.

Invariantes para QA: em tiro emitido, total carregador + reserva diminui em uma carga; em recarga ou troca, conserva; em uma coleta, aumenta uma carga em exatamente uma reserva. Para W003, seis projéteis ainda custam uma única carga.

## E001 — máquina de estados

Números-base são de referência no andar 1: sem escalonamento de vida/dano nesta arena. Inimigo não causa dano de contato com o corpo: dano só nasce na execução anunciada, proposta para eliminar toque não telegrafado. Pés têm círculo proposto de raio 8. Movimento respeita os mesmos sólidos de caminhada; corpos inimigos não se sobrepõem e não atravessam fosso.

| Estado | Entrada / comportamento | Saída |
|---|---|---|
| SPAWN_WARNING | Reserva ponto livre; sinal de surgimento por 0,9 s. Sem movimento, colisão de corpo, ataque, dano recebido ou loot antes de materializar; conta no teto e nas pendências da onda. Revalidar ponto ao materializar. | Ponto continua livre e seguro: IDLE. Caso contrário, voltar à fila de spawn e buscar outro ponto seguro, sem novo inimigo/loot. |
| IDLE | Parado, percepção circular de 260 com linha de visão até os pés de P07. Sem dano de toque. | Viu P07: guardar posição/instante e CHASE. |
| CHASE | Velocidade total no máximo 105; seguir última posição vista, renovar só quando P07 estiver visível dentro de 260. Zigue-zague lateral, amplitude até 12, período 0,8 s, limitado por sólidos. | Com visão e distância <= 28: parar, fixar origem/posição-alvo/direção e TELEGRAPH. Sem visão por 2 s, ou chegou à última posição sem reencontrar: IDLE. |
| TELEGRAPH | Parado por 0,55 s; focinho/faíscas e área da mordida na direção comprometida. Não rastrear alvo após entrada. | Tempo completo: ATTACK. |
| ATTACK | Área circular fixa por 0,1 s, centro = origem comprometida + direção × 18; raio 12. Aplicar 14 no máximo uma vez ao jogador, se círculos intersectam, sem cobertura, e jogador não está protegido. | Após janela: RECOVERY, acertando ou errando. |
| RECOVERY | Parado por no mínimo 0,5 s; sem dano e sem nova preparação. | REPOSITION. |
| REPOSITION | Intervalo adicional de 0,45 s. Tentar deslocamento lateral à última direção comprometida, alternando lado pela ordem de spawn/ciclo; velocidade limitada a 105 e por sólidos. Sem ataque. | Memória ainda válida: CHASE; caso contrário IDLE. |
| DEAD | Prevalece sobre todo outro estado quando vida <= 0. Cancelar ataque, remover corpo e registrar cápsula única. Só animação de morte. | Remoção visual; nunca retorna à IA. |

Zigue-zague é desvio de navegação, não teleporte: normalizar velocidade final e varrer o colisor. Quando não houver caminho direto, navegar por células livres nos quatro vizinhos ortogonais, desempate norte/leste/sul/oeste, com checagem de passagem do círculo. Reduzir desvio lateral junto a obstáculos. Não gerar ou escalar dano inevitável por insistir contra parede.

Alvo observado ao começar TELEGRAPH não muda; mesmo perdendo visão, termina a área já anunciada. A aplicação ainda respeita cobertura existente. P07 pode esquivar lateralmente no intervalo de 0,55 s. Se um ataque encontrar proteção, consome seu único teste de impacto contra esse jogador e não reaplica ao fim da invulnerabilidade na mesma janela. E001 morto antes da execução não morde.

O intervalo mínimo entre começos de preparações é 0,55 + 0,1 + 0,5 + 0,45 = 1,6 s, mais qualquer tempo de aproximação. É vedado reduzir o telegráfico da arena ou confundir recuperação com o intervalo adicional. Valores de geometria, janela ativa, memória e zigue-zague são proposta-etapa1.

## Arena e ondas de laboratório

A arena proposta mede 640 × 352 unidades, 20 × 11 tiles de 32. Cabe na referência 640 × 360 com margem vertical de 4 em cima e embaixo, sem alterar coordenadas de mundo. Corrigir conversão do cursor pelo viewport; não adicionar a margem aos pés lógicos.

Mapa gerado dos retângulos do JSON; cada caractere é um tile. P é o tile que contém os pés iniciais; 0…5 contêm os centros dos pontos s0…s5. # parede estrutural; O phaseable; ~ fosso; . chão.

```text
   01234567890123456789
00 ####################
01 #..................#
02 #..5....2.#.....0..#
03 #....OO...#..~~....#
04 #............~~....#
05 #..P...............#
06 #....OO............#
07 #....OO...#...O....#
08 #..4....3.#.....1..#
09 #..................#
10 ####################
```

As quatro bordas são structural_wall, além do limite rígido do mundo. Há duas paredes internas, mesa 2 × 1, caixa 1 × 1, armário 2 × 2 e um fosso 2 × 2. Tudo é estático e indestrutível. Retângulos não se sobrepõem. Todos os spawns ficam em chão conectado. Os corredores mantêm passagem para o círculo dos pés e para E001.

Regras de bloqueio de phaseable, projétil sobre fosso e colisão entre corpos são propostas listadas em combat.collision. P07 usa player_body e E001 usa enemy_body; sempre excluir a própria instância do teste. O endpoint do dash também precisa respeitar outros corpos; caminhar não permite atravessá-los. A IA deve contornar geometria, sem desativar colisões para resolver congestionamento.

labLoadout=true equipa W001, W002 e W003 já carregadas, arma ativa W001. Reservas iniciais: W001=48; W002=floor(72 × 25%)=18; W003=floor(54 × 25%)=13. A regra de 25% existe nas fichas de aquisição; escolher aplicá-la ao laboratório é proposta-etapa1. normalInitialWeapons conserva somente W001 e não é sobrescrito pela arena; labLoadout=false usa essa lista normal. W003 disponível aqui não muda sua introdução normal no andar 2.

Ondas finitas: após 1 s, 2 E001 em s0/s1; após limpar e esperar 2 s, 4 em s2/s3/s4/s5; após limpar e esperar 2 s, 6 em s0…s5. Não há repetição automática nem suprimento infinito. Total vitalício da sequência: 12 inimigos e 12 cápsulas elegíveis. O teto de laboratório é 6, abaixo de sameTypeCap=20 da ficha.

Cada emissão da onda percorre spawnPointOrder. Se ponto estiver inválido ou distância para P07 for <96 ou para outro corpo/reserva de surgimento for <20, percorrer os demais s0…s5 ciclicamente a partir desse ponto; tomar primeiro válido. Reservar antes de processar a próxima emissão. Se nenhum servir, manter emissão pendente e repetir após 0,25 s. Não empurrar jogador, não materializar sobre colisor e não contar pendência como morte. Durante o aviso de 0,9 s, se jogador ocupar a reserva ou violar distância mínima, reprogramar esse mesmo inimigo, mantendo o orçamento da onda.

Uma onda terminou apenas quando não há inimigos vivos, avisos nem emissões pendentes. Recolher cápsulas não é requisito para próxima onda. Na última limpeza, entrar em LOOT: sem novas ameaças, cápsulas continuam coletáveis e param de expirar. Morte de P07 cancela fila/onda e exige reinício explícito. Não repetir ondas automaticamente ao coletar tudo.

### Cenários concretos de aceite

Estes são critérios e exemplos calculados, não resultados de execução do jogo; a implementação e seus testes pertencem a T05/T07.

| Caso | Arranjo / ação | Esperado |
|---|---|---|
| Mira | Partir de leste; mover cursor para 13,25°, depois ligeiramente acima, fora do raio morto | Retém setor 0 no limite e muda depois; vetor do tiro continua exato. Testar também volta 359° → 0°. |
| Raio morto | Cursor a exatamente 8 dos pés e, depois, além de 8 | Primeiro mantém ângulo/setor; segundo volta a atualizar. |
| Movimento | Oito rumos × 16 setores de mira | Mesmo módulo de velocidade; frente do tiro segue cursor, sem depender das pernas. |
| Parede / emissão | Encostar em parede e mirar em 16 rumos | Se segmento pés-cano ou projétil intercepta cobertura, não atinge o outro lado; bloqueio antes da emissão não gasta carga. |
| W002 | Dois E001 alinhados sem parede | Primeiro recebe 48; segundo 28,8, ambos antes de crítico; um gasto e no máximo uma cápsula por morto. |
| W003 | Fixture pelo gancho QA: E001 com vida suficiente para sobreviver aos seis pellets, sem crítico; alvo cobre os seis trajetos | Até 54, seis pellets, uma carga. O override de vida é só de teste; E001 normal continua com 20 e morre com três pellets. |
| Dash / mesa | Pés (144,112), direção leste | Cruza mesa x=160…224 e termina em (240,112), corpo livre. |
| Dash / mesa sem saída no alcance | Pés (128,112), leste | Destino nominal dentro da mesa; termina antes de x=151, com margem de epsilon, sem ficar no objeto. |
| Dash / parede | Pés (280,80), leste | Para antes de x=311, com margem; não cruza parede x=320…352. |
| Dash / fosso | Pés (392,112), leste | Para antes de x=407, com margem; não cruza fosso x=416…480. |
| Janela vulnerável | Receber mordida após t=inícioDash+0,12 e antes do fim, sem outra proteção | Dano aplicado; morte nessa janela cancela restante do dash. |
| Recarga interrompida | W001 carregador 3/reserva 7; R, interromper antes de concluir | Continua 3/7; repetir e concluir transfere para 10/0; trocar não restaura nada. |
| Cápsula / arma ativa | Reserva da ativa cheia; outra com espaço; aproximar cápsula e trocar | Fica no chão até selecionar a arma com espaço; soma uma à reserva dela. |
| Cura | Ferida, iniciar Q e levar dano válido antes de 0,65 s | Cura e consumo cancelados; conclusão sem interrupção consome uma e cura até 35. |
| IA / compromisso | Mover lateralmente depois de começar aviso | Área anunciada fica fixa, inimigo não corrige a mordida. |
| Ondas | Eliminar todos os inimigos, inclusive os recém-materializados | Sequência 2/4/6; sem pendência oculta; encerra em LOOT, sem quarta onda. |

## Fontes e estados de proveniência

Abreviação CONC = Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/. Fontes adicionais ELEMENTOS e o trecho Cura de LOOT foram lidos apenas para fechar o dano físico e Q já pedidos na tarefa. Não foram incorporados os demais sistemas dessas fichas.

| ID | Arquivo de origem | Seções usadas | Estado do conteúdo |
|---|---|---|---|
| T02 | [equipe/tarefas/etapa1.md](../../equipe/tarefas/etapa1.md) | T02 / T05 / contexto comum | tarefa-do-gerente |
| P07 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) | Atributos iniciais propostos; Dash; Dano e morte | concepcao-v0.1 |
| COMBATE | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) | Entrada; Resolução de tiro; Dash; Dano e controle | concepcao-v0.1 |
| ARTE | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) | Escala e composição; Mira em todas as direções | concepcao-v0.1 |
| W001 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) | Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição | concepcao-v0.1 |
| W002 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) | Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição | concepcao-v0.1 |
| W003 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) | Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição | concepcao-v0.1 |
| E001 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) | Parâmetros-base candidatos; Máquina de comportamento; Antecipação e contrajogada; Sinergia de horda; Recompensa | concepcao-v0.1 |
| LOOT | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) | Munição; Elegibilidade e exploração; Cura (somente para fechar Q solicitado em T02/T05) | concepcao-v0.1 |
| ELEMENTOS | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/03_elementos_e_estados.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/03_elementos_e_estados.md) | Multiplicador de dano recebido: físico × Físico | concepcao-v0.1 |

concepcao-v0.1 significa valor/regra encontrado na concepção; não significa balanceamento aprovado por playtest. tarefa-do-gerente significa escopo da tarefa recebida. proposta-etapa1 significa preenchimento, convenção, valor de laboratório ou interpretação explicitada pelo designer. C-01/C-02/C-03/C-05/C-06 têm encaminhamento formal em D-009 a D-013; demais propostas continuam para revisão e playtest.

## Rastreabilidade completa

Cada linha abaixo cita o valor exato de uma folha do JSON por JSON Pointer. A origem é selecionada pelo maior prefixo em provenance.assignments; todos os campos não atribuídos herdam defaultStatus=proposta-etapa1 e defaultSource=este spec. Metadados de provenance também são convenções propostas deste arquivo, não parâmetros de combate. Assim nenhum valor sem origem fica implicitamente aprovado.

Campos de assinatura com origem em W002/W003 devem ser lidos junto às propostas C-01/C-02: fonte numérica e interpretação não são a mesma aprovação. Valores derivados ou escolhas de teste, como reservas 18/13, permanecem proposta-etapa1 mesmo quando a fórmula usa uma ficha.

| JSON Pointer | Valor exato | Estado | Arquivo de origem |
|---|---|---|---|
| `/stage/id` | `1` | tarefa-do-gerente | [T02](../../equipe/tarefas/etapa1.md) |
| `/stage/status` | `"proposta-etapa1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/stage/specPath` | `"design/etapa1/spec-combate.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/stage/conflictsPath` | `"design/etapa1/contradicoes.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/simulation/seed` | `707001` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/simulation/stepHz` | `60` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/simulation/referenceFloor` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/simulation/pauseFreezesTimers` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/display/logicalWidth` | `640` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/display/logicalHeight` | `360` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/aim/sectorCount` | `16` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/aim/hysteresisDegrees` | `2` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/aim/deadZoneRadius` | `8` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/aim/initialAngleDegrees` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/aim/zeroAxis` | `"east"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/aim/positiveRotation` | `"clockwise"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/aim/deadZoneInclusive` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/aim/projectileAngleMode` | `"continuous"` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/aim/legsDirectionCount` | `8` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/player/id` | `"P07"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/maxHealth` | `100` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/initialHealth` | `100` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/initialShield` | `0` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/moveSpeed` | `155` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/collider/shape` | `"circle"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/collider/anchor` | `"feet"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/collider/radius` | `9` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/normalizeMovement` | `true` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/player/weaponSlots` | `3` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/initialWeapons/0` | `"W001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/initialWeapons/1` | `"W002"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/initialWeapons/2` | `"W003"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/initialActiveWeapon` | `"W001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/postDamageProtectionSeconds` | `0.6` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/maxCharges` | `2` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/initialCharges` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/dash/rechargeSeconds` | `1.5` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/rechargeMode` | `"sequential"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/distance` | `96` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/durationSeconds` | `0.18` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/invulnerabilitySeconds` | `0.12` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/directionPriority` | `"movement-then-aim"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/dash/consumesChargeOnBlockedStart` | `true` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/player/dash/requiresFreeEndpoint` | `true` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/player/dash/collisionMode` | `"swept-circle"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/dash/actionLockSeconds` | `0.18` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/pickup/radius` | `20` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/pickup/requiresUnblockedSegment` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/healing/initialFlasks` | `2` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/healing/maxFlasks` | `3` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/healing/healthPerFlask` | `35` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/player/healing/useSeconds` | `0.65` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/healing/movementMultiplier` | `0.6` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/healing/blocksFire` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/healing/blockedAtFullHealth` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/healing/interruptOnDamage` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/healing/interruptOnDash` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/healing/consumeAt` | `"completion"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/player/labLoadout` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/player/normalInitialWeapons/0` | `"W001"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/combat/playerCriticalChance` | `0.05` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/criticalMultiplier` | `1.5` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/criticalRollScope` | `"activation"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/enemyCriticalChance` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/instancePower` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/physicalVsPhysicalMultiplier` | `1` | concepcao-v0.1 | [ELEMENTOS](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/03_elementos_e_estados.md) |
| `/combat/phaseVulnerability` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/playerArmor` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/damageRounding` | `"none"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/fireMode` | `"hold"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/autoReload` | `false` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/reloadStartsAfterCadence` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/interruptReloadOn/0` | `"weapon-switch"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/interruptReloadOn/1` | `"dash"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/interruptReloadOn/2` | `"death"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/combat/interruptReloadOn/3` | `"heal-start"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/fallbackMuzzle/forwardOffset` | `16` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/0` | `"structural_wall"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/1` | `"locked_door"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/2` | `"arena_boundary"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/3` | `"void"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/4` | `"phaseable"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/5` | `"enemy_body"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/movementSolidTags/6` | `"player_body"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/dashHardBlockTags/0` | `"structural_wall"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/dashHardBlockTags/1` | `"locked_door"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/dashHardBlockTags/2` | `"arena_boundary"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/dashHardBlockTags/3` | `"void"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/dashPassThroughTags/0` | `"phaseable"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/dashPassThroughTags/1` | `"enemy_body"` | concepcao-v0.1 | [COMBATE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md) |
| `/combat/collision/projectileBlockTags/0` | `"structural_wall"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/projectileBlockTags/1` | `"locked_door"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/projectileBlockTags/2` | `"arena_boundary"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/projectileBlockTags/3` | `"phaseable"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/sightBlockTags/0` | `"structural_wall"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/sightBlockTags/1` | `"locked_door"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/sightBlockTags/2` | `"arena_boundary"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/sightBlockTags/3` | `"phaseable"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/pickupBlockTags/0` | `"structural_wall"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/pickupBlockTags/1` | `"locked_door"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/pickupBlockTags/2` | `"arena_boundary"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/pickupBlockTags/3` | `"phaseable"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/pickupBlockTags/4` | `"void"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/combat/collision/clearanceEpsilon` | `0.01` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W001/name` | `"Pistola de Serviço"` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/element` | `"fisico"` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/damagePerActivation` | `20` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/intervalSeconds` | `0.3` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/ammoCost` | `1` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/magazineCapacity` | `12` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/reserveCapacity` | `120` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/initialMagazine` | `12` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/initialReserve` | `48` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/reloadSeconds` | `1.1` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/range` | `420` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/projectileSpeed` | `720` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W001/projectileRadius` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W001/signature/kind` | `"single"` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/signature/projectileCount` | `1` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W001/signature/maxDistinctTargetsPerProjectile` | `1` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weapons/W002/name` | `"Revólver do Porteiro"` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/element` | `"fisico"` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/damagePerActivation` | `48` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/intervalSeconds` | `0.8` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/ammoCost` | `1` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/magazineCapacity` | `6` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/reserveCapacity` | `72` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/initialMagazine` | `6` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/initialReserve` | `18` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W002/reloadSeconds` | `1.5` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/range` | `450` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/projectileSpeed` | `840` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W002/projectileRadius` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W002/signature/kind` | `"pierce"` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/signature/projectileCount` | `1` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/signature/maxDistinctTargetsPerProjectile` | `2` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W002/signature/secondTargetDamageMultiplier` | `0.6` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weapons/W003/name` | `"Escopeta de Bancada"` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/element` | `"fisico"` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/damagePerActivation` | `54` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/intervalSeconds` | `0.95` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/ammoCost` | `1` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/magazineCapacity` | `6` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/reserveCapacity` | `54` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/initialMagazine` | `6` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/initialReserve` | `13` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/reloadSeconds` | `1.6` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/range` | `180` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/projectileSpeed` | `600` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/projectileRadius` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/kind` | `"fan"` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/signature/projectileCount` | `6` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/signature/damagePerProjectile` | `9` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/signature/totalSpreadDegrees` | `50` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/0` | `-25` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/1` | `-15` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/2` | `-5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/3` | `5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/4` | `15` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/projectileAngleOffsetsDegrees/5` | `25` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/maxDistinctTargetsPerProjectile` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/weapons/W003/signature/maxHitsPerTargetPerActivation` | `6` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/id` | `"E001"` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/name` | `"Rato de Cabo"` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/affinity` | `"fisico"` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/maxHealth` | `20` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/damage` | `14` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/moveSpeed` | `105` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/armor` | `0` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/collider/shape` | `"circle"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/collider/anchor` | `"feet"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/collider/radius` | `8` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/perceptionRadius` | `260` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/requiresLineOfSight` | `true` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/lastSeenMemorySeconds` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/zigzagAmplitude` | `12` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/zigzagPeriodSeconds` | `0.8` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/spawnWarningSeconds` | `0.9` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/attack/triggerDistance` | `28` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/telegraphSeconds` | `0.55` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/attack/activeSeconds` | `0.1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/shape` | `"circle"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/centerOffset` | `18` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/radius` | `12` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/tracksAfterTelegraphStart` | `false` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/attack/maxHitsPerAttack` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/attack/recoverySeconds` | `0.5` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/attack/additionalIntervalSeconds` | `0.45` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/attack/contactDamage` | `false` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/sameTypeCap` | `20` | concepcao-v0.1 | [E001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md) |
| `/enemy/states/0` | `"SPAWN_WARNING"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/1` | `"IDLE"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/2` | `"CHASE"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/3` | `"TELEGRAPH"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/4` | `"ATTACK"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/5` | `"RECOVERY"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/6` | `"REPOSITION"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/enemy/states/7` | `"DEAD"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/ammunition/capsulesPerEligibleDeath` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/ammunition/chargesPerCapsule` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/ammunition/lifetimeActiveCombatSeconds` | `30` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/ammunition/destination` | `"active-weapon-reserve"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/ammunition/leaveOnGroundWhenReserveFull` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/ammunition/deathRewardDeduplication` | `"enemy-instance-id"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/ammunition/expiryBeforePickupOnTie` | `true` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/ammunition/pickupOrigin` | `"enemy-feet-or-nearest-reachable-free-point"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/ammunition/pauseExpiryInLootState` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/arena/id` | `"etapa1-laboratorio"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/tileSize` | `32` | concepcao-v0.1 | [ARTE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md) |
| `/arena/widthTiles` | `20` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/heightTiles` | `11` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/coordinateOrigin` | `"top-left"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/geometryRectangles` | `"half-open"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/alignInViewport` | `"center"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/0/id` | `"wall-top"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/0/x` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/0/y` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/0/width` | `20` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/0/height` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/1/id` | `"wall-bottom"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/1/x` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/1/y` | `10` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/1/width` | `20` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/1/height` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/2/id` | `"wall-left"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/2/x` | `0` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/2/y` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/2/width` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/2/height` | `9` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/3/id` | `"wall-right"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/3/x` | `19` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/3/y` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/3/width` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/3/height` | `9` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/4/id` | `"wall-inner-north"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/4/x` | `10` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/4/y` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/4/width` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/4/height` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/5/id` | `"wall-inner-south"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/5/x` | `10` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/5/y` | `7` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/5/width` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/structuralWalls/5/height` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/0/id` | `"table"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/0/x` | `5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/0/y` | `3` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/0/width` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/0/height` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/1/id` | `"crate"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/1/x` | `14` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/1/y` | `7` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/1/width` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/1/height` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/2/id` | `"cabinet"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/2/x` | `5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/2/y` | `6` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/2/width` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/phaseableObjects/2/height` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/voids/0/id` | `"pit"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/voids/0/x` | `13` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/voids/0/y` | `3` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/voids/0/width` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/voids/0/height` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/playerSpawn/x` | `3.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/playerSpawn/y` | `5.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/0/id` | `"s0"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/0/x` | `16.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/0/y` | `2.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/1/id` | `"s1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/1/x` | `16.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/1/y` | `8.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/2/id` | `"s2"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/2/x` | `8.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/2/y` | `2.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/3/id` | `"s3"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/3/x` | `8.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/3/y` | `8.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/4/id` | `"s4"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/4/x` | `3.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/4/y` | `8.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/5/id` | `"s5"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/5/x` | `3.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/enemySpawnPoints/5/y` | `2.5` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/initialDelaySeconds` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/interWaveDelaySeconds` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/repeat` | `false` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/maxAlive` | `6` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/minimumPlayerSpawnDistance` | `96` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/minimumEnemySpawnDistance` | `20` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/blockedSpawnRetrySeconds` | `0.25` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/completionState` | `"LOOT"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/0/id` | `1` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/0/enemyId` | `"E001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/0/spawnPointOrder/0` | `"s0"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/0/spawnPointOrder/1` | `"s1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/id` | `2` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/enemyId` | `"E001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/spawnPointOrder/0` | `"s2"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/spawnPointOrder/1` | `"s3"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/spawnPointOrder/2` | `"s4"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/1/spawnPointOrder/3` | `"s5"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/id` | `3` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/enemyId` | `"E001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/0` | `"s0"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/1` | `"s1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/2` | `"s2"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/3` | `"s3"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/4` | `"s4"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/arena/waves/definitions/2/spawnPointOrder/5` | `"s5"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/policy` | `"longest-json-pointer-prefix"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/defaultStatus` | `"proposta-etapa1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/defaultSource` | `"design/etapa1/spec-combate.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/defaultSection` | `"Contrato da Etapa 1 e rastreabilidade completa"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/T02/file` | `"equipe/tarefas/etapa1.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/T02/section` | `"T02 / T05 / contexto comum"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/T02/status` | `"tarefa-do-gerente"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/P07/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/P07/section` | `"Atributos iniciais propostos; Dash; Dano e morte"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/P07/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/COMBATE/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/02_combate_mira_e_dash.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/COMBATE/section` | `"Entrada; Resolução de tiro; Dash; Dano e controle"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/COMBATE/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ARTE/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/direcao/01_arte_e_animacao.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ARTE/section` | `"Escala e composição; Mira em todas as direções"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ARTE/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W001/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W001/section` | `"Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W001/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W002/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W002/section` | `"Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W002/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W003/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W003/section` | `"Parâmetros-base; Assinatura de disparo; Aquisição; Inventário e munição"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/W003/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/E001/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e001.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/E001/section` | `"Parâmetros-base candidatos; Máquina de comportamento; Antecipação e contrajogada; Sinergia de horda; Recompensa"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/E001/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/LOOT/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/LOOT/section` | `"Munição; Elegibilidade e exploração; Cura (somente para fechar Q solicitado em T02/T05)"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/LOOT/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ELEMENTOS/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/03_elementos_e_estados.md"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ELEMENTOS/section` | `"Multiplicador de dano recebido: físico × Físico"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/sources/ELEMENTOS/status` | `"concepcao-v0.1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/0/source` | `"T02"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/0/paths/0` | `"/stage/id"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/source` | `"ARTE"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/0` | `"/display"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/1` | `"/aim/sectorCount"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/2` | `"/aim/hysteresisDegrees"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/3` | `"/aim/deadZoneRadius"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/4` | `"/aim/projectileAngleMode"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/5` | `"/aim/legsDirectionCount"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/1/paths/6` | `"/arena/tileSize"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/source` | `"P07"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/0` | `"/player/id"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/1` | `"/player/maxHealth"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/2` | `"/player/initialShield"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/3` | `"/player/moveSpeed"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/4` | `"/player/collider"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/5` | `"/player/weaponSlots"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/6` | `"/player/postDamageProtectionSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/7` | `"/player/dash/maxCharges"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/8` | `"/player/dash/rechargeSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/9` | `"/player/dash/rechargeMode"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/10` | `"/player/dash/distance"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/11` | `"/player/dash/durationSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/12` | `"/player/dash/invulnerabilitySeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/13` | `"/player/dash/directionPriority"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/14` | `"/player/pickup/radius"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/15` | `"/player/healing/initialFlasks"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/16` | `"/player/healing/maxFlasks"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/17` | `"/player/healing/healthPerFlask"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/2/paths/18` | `"/player/normalInitialWeapons"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/source` | `"COMBATE"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/0` | `"/player/normalizeMovement"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/1` | `"/player/dash/consumesChargeOnBlockedStart"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/2` | `"/player/dash/requiresFreeEndpoint"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/3` | `"/combat/playerCriticalChance"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/4` | `"/combat/criticalMultiplier"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/5` | `"/combat/collision/dashHardBlockTags"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/3/paths/6` | `"/combat/collision/dashPassThroughTags"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/source` | `"LOOT"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/0` | `"/player/healing/useSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/1` | `"/player/healing/movementMultiplier"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/2` | `"/player/healing/blocksFire"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/3` | `"/player/healing/blockedAtFullHealth"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/4` | `"/player/healing/interruptOnDamage"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/5` | `"/player/healing/consumeAt"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/6` | `"/ammunition/capsulesPerEligibleDeath"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/7` | `"/ammunition/chargesPerCapsule"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/8` | `"/ammunition/lifetimeActiveCombatSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/9` | `"/ammunition/destination"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/10` | `"/ammunition/leaveOnGroundWhenReserveFull"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/4/paths/11` | `"/ammunition/pauseExpiryInLootState"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/5/source` | `"ELEMENTOS"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/5/paths/0` | `"/combat/physicalVsPhysicalMultiplier"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/5/note` | `"C-05: seguir matriz; redação das fichas de armas é conflitante."` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/source` | `"W001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/0` | `"/weapons/W001/name"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/1` | `"/weapons/W001/element"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/2` | `"/weapons/W001/damagePerActivation"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/3` | `"/weapons/W001/intervalSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/4` | `"/weapons/W001/ammoCost"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/5` | `"/weapons/W001/magazineCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/6` | `"/weapons/W001/reserveCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/7` | `"/weapons/W001/initialMagazine"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/8` | `"/weapons/W001/reloadSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/6/paths/9` | `"/weapons/W001/range"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/source` | `"W002"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/0` | `"/weapons/W002/name"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/1` | `"/weapons/W002/element"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/2` | `"/weapons/W002/damagePerActivation"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/3` | `"/weapons/W002/intervalSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/4` | `"/weapons/W002/ammoCost"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/5` | `"/weapons/W002/magazineCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/6` | `"/weapons/W002/reserveCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/7` | `"/weapons/W002/initialMagazine"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/8` | `"/weapons/W002/reloadSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/7/paths/9` | `"/weapons/W002/range"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/source` | `"W003"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/0` | `"/weapons/W003/name"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/1` | `"/weapons/W003/element"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/2` | `"/weapons/W003/damagePerActivation"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/3` | `"/weapons/W003/intervalSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/4` | `"/weapons/W003/ammoCost"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/5` | `"/weapons/W003/magazineCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/6` | `"/weapons/W003/reserveCapacity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/7` | `"/weapons/W003/initialMagazine"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/8` | `"/weapons/W003/reloadSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/8/paths/9` | `"/weapons/W003/range"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/9/source` | `"W001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/9/paths/0` | `"/weapons/W001/initialReserve"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/9/paths/1` | `"/weapons/W001/signature"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/10/source` | `"W002"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/10/paths/0` | `"/weapons/W002/signature"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/10/note` | `"C-01: 48 é dano no primeiro alvo; segundo recebe 60%, não limita soma da cadeia."` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/11/source` | `"W003"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/11/paths/0` | `"/weapons/W003/signature/kind"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/11/paths/1` | `"/weapons/W003/signature/projectileCount"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/11/paths/2` | `"/weapons/W003/signature/damagePerProjectile"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/11/paths/3` | `"/weapons/W003/signature/totalSpreadDegrees"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/source` | `"E001"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/0` | `"/enemy/id"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/1` | `"/enemy/name"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/2` | `"/enemy/affinity"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/3` | `"/enemy/maxHealth"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/4` | `"/enemy/damage"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/5` | `"/enemy/moveSpeed"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/6` | `"/enemy/armor"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/7` | `"/enemy/perceptionRadius"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/8` | `"/enemy/requiresLineOfSight"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/9` | `"/enemy/spawnWarningSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/10` | `"/enemy/attack/telegraphSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/11` | `"/enemy/attack/tracksAfterTelegraphStart"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/12` | `"/enemy/attack/recoverySeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/13` | `"/enemy/attack/additionalIntervalSeconds"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/12/paths/14` | `"/enemy/sameTypeCap"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/13/source` | `"COMBATE"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/13/paths/0` | `"/combat/interruptReloadOn/0"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/13/paths/1` | `"/combat/interruptReloadOn/1"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/14/source` | `"P07"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |
| `/provenance/assignments/14/paths/0` | `"/combat/interruptReloadOn/2"` | proposta-etapa1 | [design/etapa1/spec-combate.md](#contrato-da-etapa-1) |

## Relatório de entrega — T02

Entregue:
- Contrato de P07, mira, dash, dano, cura, recarga e cápsulas; W001–W003; máquina de estados E001; arena fixa e ondas finitas de laboratório.
- JSON com parâmetros e proveniência por prefixo, incluindo labLoadout explícito e início normal separado.
- Seis conflitos registrados, com encaminhamento do gerente em D-009 a D-013 quando aplicável; lacunas identificadas como proposta-etapa1.

Verificado (o que foi executado e resultados):
- Leitura de AGENTS.md, ficha GAME_DESIGNER, tarefa da etapa, decisões/limites e fontes citadas.
- node --version: v24.18.0.
- Validação em memória, sem instalar dependências ou criar arquivo de teste: PowerShell, variável etapa1Validation enviada por stdin para node --input-type=module, com JSON.parse, node:assert/strict e leituras das três entregas.
- Resultado final: JSON válido; 463 folhas com valor e origem correspondentes no spec, sendo 114 atribuídas às fontes e 349 proposta-etapa1 (incluindo metadados); nenhum prefixo pendente, fonte ausente ou link local quebrado.
- Assinaturas e limites numéricos coerentes; W002 = 48 + 60%, W003 = 6 × 9 em 50°; carregadores/reservas dentro das capacidades.
- Retângulos sem sobreposição e dentro da arena; 147 tiles de chão conectados para raios 9 e 8; seis spawns livres, alcançáveis e a distância inicial segura.
- Quatro trajetos de dash calculados contra a geometria: mesa (240,112), mesa sem saída (150,99;112), parede (310,99;80), fosso (406,99;112).
- Ondas 2/4/6, teto 6, orçamento vitalício de 12 E001, sem repetição automática.
- Consultas Orca nos checkpoints e após validação; orientações recebidas incorporadas e reconhecidas.
- Critérios de jogo apresentados neste spec são esperados para T05/T07; nenhum playtest, teste unitário do jogo ou teste e2e foi executado nesta tarefa de design.

Arquivos alterados:
- design/etapa1/spec-combate.md.
- design/etapa1/contradicoes.md.
- src/data/etapa1.json.

Pendências / bloqueios:
- Sem bloqueio para entrega de T02.
- Parâmetros sem fonte e convenções de laboratório continuam propostas para revisão e playtest; integração do combate e validação da build pertencem a T05/T07.
- A persistência da morte foi adiada para salvamento local pelo gerente em D-013; não é pendência desta tarefa.

Consumo medido: indisponível para tokens, custo e duração total; nenhuma estimativa foi tratada como medição.

