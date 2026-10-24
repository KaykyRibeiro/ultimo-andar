# Etapa 3 — contrato executável do ciclo

T15 / GAME_DESIGNER. Estado: **proposta-etapa3**. Fonte numérica: [etapa3.json](../../src/data/etapa3.json). Regras herdadas: [etapa1.json](../../src/data/etapa1.json), [etapa2.json](../../src/data/etapa2.json) e [spec de sobrevivência](../etapa2/spec-sobrevivencia.md). Estes arquivos anteriores não foram alterados.

Os recortes e ambiguidades constam em [contradicoes.md](contradicoes.md). O gerente aceitou os parâmetros de mapa/combate em msg_61595036b56c e o recorte de comércio/persistência em msg_45d42f71632b, com agrupamento de dano/tiro em 1 s. São propostas adotadas para implementar a fatia, sem afirmar balanceamento medido nem aprovação de arte final.

## Composição, unidades e fronteiras

Não fazer merge genérico: conservar combate/instâncias/D-019 e frascos das etapas anteriores; substituir o inicializador de arena fixa pelo fluxo da Etapa 3; inicializar P07 só com W001, 12/48 e 40 moedas; usar população, economia, pontuação e persistência deste contrato. Fixtures stage:1 e stage:2 continuam isoladas para regressão.

Só há andar 1 jogável, AM01, E001/E002 e B001. O andar 2 é preparação de encerramento, sem B002 ou mapa. Sem XP aplicado, habilidades, temperatura/escuro, equipamentos, relíquias, baú, aprimoramento, tutorial ou exportar/importar. Valor de XP nas fichas não vira progressão oculta.

Mundo em unidades lógicas, +X direita, +Y baixo; ângulos graus no sentido horário, zero leste. Tempos em segundos de simulação; passo herdado 60 Hz. Retângulos/coordenadas em generation e posições de boss/recursos estão em tiles de 32; áreas/alcances, raios, abertura da porta e pivôs de frame já estão em unidades/pixels, sem segunda multiplicação. Salas usam coordenadas locais e roomId. Colisores permanecem nos pés.

GAMEPLAY (T18/T19) fornece funções puras de transição, economia, serialização e restauração validadas, além do contrato tipado. WEB (T20) fornece localStorage, staging, checksum, backup, perfil e UI. Uma função pura pode produzir candidato e efeitos; só um ACK da persistência publica uma transação durável. ARTE não define área de dano por tamanho do desenho.

## Estados e transições

| Estado | Entrada / conteúdo | Permitido e bloqueado | Saída |
|---|---|---|---|
| MENU | Ler e validar último commit e marcadores terminais, sem iniciar mundo. | Nova tentativa; continuar só run ativa compatível. Sem dano, loot, relógio ou compras. | Nova cria seed/runId e CABINE; continuar restaura estado confirmado, inicialmente pausado. |
| CABINE | Preparação segura; criar ou retomar visitId estável, plano do próximo andar, enigma e estoque antes de liberar compras. | Mover, recolher descartes, recarregar com reserva, Q e serviços. Sem tiro, dash, dano, spawn ou expiração. | Resumo e confirmação da porta do andar 1 → ENTRADA; da cabine 2 → FIM_FATIA. |
| ENTRADA | Gerar/validar mapa ou reserva e persistir entrada segura. | Bloquear ações do mundo e nova confirmação enquanto a transição aguarda. Não cobrar taxa. | ACK do mapa/entrada → EXPLORACAO em R0. Falha de gravação mantém candidato pausado e último commit. |
| EXPLORACAO | Navegar salas, ondas e objetivos finitos. | Combate/loot/E normais; porta de sala em combate trancada; arena indisponível até obrigatórios concluídos. | Confirmar entrada de A1 → BOSS; vida zero → MORTE. |
| BOSS | Trancar retorno e iniciar B001/recursos com IDs da luta. | Combate e coleta; sem fuga para cabine ou rerrolagem da arena. | Resolver todo dano do passo; só boss morto + P07 viva gera recompensa única e SAQUE. |
| SAQUE | Limpar perigos/projéteis do boss, retirar lacaios sem recompensa e confirmar rewardId. | Primeiro segundo: movimento permitido, interação e coleta bloqueadas. Depois: mover, Q, recarregar, comparar/recolher e confirmar retorno; sem tiro/dano/spawn. Expiração congelada desde a entrada. | Confirmar retorno após atraso → RETORNO. |
| RETORNO | Uma transação de liquidação: bônus, descarte do chão e visita 2. | Sem ações concorrentes, compras ou relógio. | ACK de settlementId → CABINE preparando 2. Repetição retorna mesmo resultado. |
| MORTE | Saúde zero prevalece sobre qualquer transição. Cancelar ações; fixar resumo e marcador terminal. | Ver resumo/menu; nova tentativa só após persistir terminal ou exibir falha sem alegar salvamento. Nunca continuar esta run. | Nova runId; sem ressurreição. |
| FIM_FATIA | Confirmar saída da cabine 2 grava completed-slice e resumo único. | Ver resumo/menu/nova tentativa. Sem novo andar, cobrança, boss ou continuação de combate. | Nova tentativa independente. |
| PAUSA (overlay) | Guarda estado anterior; Esc/aba oculta/falha de gravação. | Congela toda a simulação e limpa hold/comparação. Menus não vazam cliques. | Ao voltar de aba oculta, 3 s dispensáveis; restaurar anterior somente se não terminal. |

Uma única transição pendente; morrer tem prioridade, depois confirmação de vitória, depois interações. RESTORED_STATE e ANY_LIVE no JSON são seletores, não estados adicionais: o primeiro resolve ao flowState salvo; o segundo abrange estados não terminais com P07 viva. Pausar nunca altera a revisão econômica por si só. Ao restaurar ENTRADA/RETORNO pendentes, retomar o mesmo transitionId/txId e plano já salvo; concluir ou reconhecer o resultado existente, sem gerar visita, seed ou liquidação outra vez.

Sala limpa não é SAQUE global: mantém EXPLORACAO e expiração ativa durante deslocamento. Entrar na arena exige confirmação, não clique que também dispare. Não renovar salas/ondas/estoque ao reentrar, pausar ou recarregar página.

## Sementes, grafo e catálogo modular

Seed raiz é uint32, escolhida uma vez por tentativa (seed informada em QA ou aleatória local na nova tentativa). Mesma seed e versão produzem mapa/população/loja equivalentes; runId identifica entidades, mas **não** participa da derivação aleatória. Desempenho, renderização e ordem de animações nunca gastam RNG de gameplay.

Derivar child seed por FNV-1a uint32 sobre campos UTF-8 unidos por separador |, em ordem random.derivationFields; campos inaplicáveis usam string vazia. Inteiros em decimal sem sinais extras. Iniciar h=2166136261; para cada byte, h=imul(h XOR byte,16777619)>>>0. Gerador existente: Mulberry32, com estado uint32 explícito e leitura/restauração sem consumir um valor.

Streams layout, population, loot, shop, cosmetics e combat são independentes; loot usa substreams heart/weapon/boss-reward. A tentativa de geração entra somente nos streams layout/population; falhar layout não muda enigma, loot ou loja. Persistir estados de cada fluxo, índice de tentativa aceito e IDs/contadores. Visita/refresh usam índices estáveis e não relógio de parede.

Grafo canônico: R0 --E--> R1 --E--> R2 --E--> A1, com R1 --N--> O1 e arestas reversas. Escolher uma variante: opcional norte ou sul; na sul, O1.grid.y muda de −1 para +1 e porta N de R1 vira S. Rota antes da arena tem três salas R0/R1/R2; total com opcional e arena é cinco. População regular ocupa R1/R2/O1, não entrada nem arena. Este recorte satisfaz início 3–5 salas e evita aplicar 30 a cada sala.

R1/R2 escolhem hall-a ou hall-b e transformação identidade ou espelho vertical; entrada/opcional/arena usam identidade. Espelho transforma y de ponto em altura−y, retângulo em altura−y−alturaRet, e troca N/S; não muda orçamentos. Existem 32 combinações espaciais dessa primeira fatia; não afirmar diversidade procedural ilimitada.

| Template | Dimensão | Conteúdo autoral além de bordas/portas |
|---|---|---|
| entry | 20×11 | Mesas phaseable (5,2,2,1) e (14,8,2,1); sem população ou fio. |
| hall-a | 20×11 | Phaseable (5,8,2,1); coluna (14,2,1,1); fio (2,8,2,1). |
| hall-b | 20×11 | Phaseable (16,8,1,1); coluna (3,2,1,1); fio (16,2,1,1). |
| optional | 20×11 | Phaseable (6,8,1,1); coluna (16,2,1,1); fio (2,2,2,1). |
| boss-arena | 20×11 | Quatro colunas em (6,4),(13,4),(6,6),(13,6); fio (8,5,1,1); anel externo contínuo. |

Bordas de uma unidade de tile são structural_wall. Coluna baixa é estrutural para corpo, dash, tiro e visão; phaseable herda a Etapa 1. Fio não é sólido. Não criar outras coberturas aleatórias fora das transformações validadas.

Portas usam anchors/arrivals em generation.ports; E numa porta destrancada troca roomId e coloca P07 no arrival da porta oposta. Abertura física é 48, dentro de frame 64: molduras de 8 em cada lado; só as portas presentes no grafo recortam a parede. Aproximações têm 96 de largura. “Corredor seguro de 48” mede chão físico livre, não um corredor de centros com 48 após subtrair o colisor. O círculo de P07 r9 cabe; boss não transita entre salas.

Salas normais reservam cruz horizontal (1,4,18,3) e vertical (9,1,3,9), sem perigos, mobília ou spawns. A arena reserva anel entre borda interna e caixa interna [128,512]×[128,224] em unidades de mundo; a faixa mais estreita tem 96. Rota segura não depende de dash disponível. Tiro não atravessa colunas/portas trancadas.

Validar cada candidato: grafo/portas conectados e compatíveis; percurso do círculo a pé até todos os anchors, recursos e objetivos; cruz/anel e abertura da porta; entrada e recompensa sem fio; coleta possível sem atravessar parede; pontos de surgimento fora da faixa segura e a >=96 de P07 quando materializam; duas direções de escape perante ataques; orçamento/IDs finitos. Até vinte candidatos; depois AM01-safe-v1 com templates definidos em fallback e identidade, validado pelo mesmo contrato. Se o próprio reserva falhar por dados corrompidos, recusar entrada com erro; não teleportar nem gerar mapa inválido.

## Objetivos, recursos e hordas

R0: alcançar saída segura, sem dano inicial. R1: duas ondas finitas; concluir ao zerar vivos, avisos e fila. R2: duas ondas, depois uma pressão de E no terminal de energia (10,5;5,5). Esse evento marca objetivo concluído e revela A1. O1: duas ondas opcionais; bônus de exploração uma vez. Não exigir elemento, dash ou compra. Escolta e selos ficam para etapa posterior.

Interações novas herdam raio 32, teste de segmento, regras de estado e trava de uma transação por pressão da Etapa 2. Ordenar por distância; no empate usar arma no chão, caixa, recipiente de arma, terminal de energia, porta e retorno, depois ID. Abrir recipiente cria a arma física, mas não a recolhe na mesma pressão; nova pressão usa espaço livre ou comparação/hold da base. Terminal só aceita E após ondas; porta normal destrancada troca de sala com uma pressão, enquanto arena/saída da cabine/retorno exigem confirmação explícita. Cápsula/moeda/coração continuam automáticos e obedecem ao bloqueio inicial de SAQUE.

B(f)=24+6f; f=1 → 30 pontos regulares. Custos fraco/médio/forte=1/3/7; só fracos E001/E002 nesta fatia. R1=12 (6+6), R2=12 (6+6), O1=6 (3+3). Cada onda de seis tem 3 de cada; opcionais têm 2/1 e 1/2. Total 15 E001 + 15 E002 se todo opcional for feito. Não redistribuir os seis opcionais para a rota se o jogador não entrar.

Teto global regular do andar 1: min(18+floor(0,7×1),70)=18; teto por tipo 20, atiradores 12, controles de área 4. Nenhuma onda excede seis. Reforços de B001 têm orçamento separado, não debitam os 30.

Ao entrar em sala não resolvida, trancar saídas e aguardar 1 s, depois avisos de 0,9 s antes de materializar. Entre ondas, 1 s, mais aviso. Uma emissão consome uma entrada finita, não é respawn renovável. Pockets do JSON, transformados com a sala; ordenar candidatos começando pelo próximo índice obtido do stream population, depois percorrer circularmente. Distância mínima 96 inclusive, corpo/parede/risco livres e fora da faixa segura; reservar ponto antes da próxima emissão.

Se nenhum ponto servir, manter a mesma emissão/ID pendente e reavaliar a cada 0,25 s. Revalidar ao fim do aviso. Nada pode surgir sobre o jogador nem fechar sua única saída; reserva inválida volta à fila sem devolver/aumentar orçamento. Instância do pool reutilizada recebe novo ID só para nova emissão, nunca nova recompensa para a mesma morte.

Três caixas normais, seis cápsulas cada: uma em R0 (3,5;5,5), R1 (16,5;5,5) e R2 (3,5;5,5). Abrir segue E e espalhamento da Etapa 2. Recipiente garantido único em R2 (16,5;5,5), liberado pelo objetivo; E cria uma arma encontrada permitida ao andar, cheia e reserva floor(25% da capacidade), comum/0/sem afixos. Sem segundo recipiente extra durante boss nesta fatia.

Só sala ativa simula atores/projéteis, e portas só liberam após resolver o encontro. Ao sair, remover tiros aliados restantes sem reembolso; entidades e recursos resolvidos conservam IDs. Pickup de sala inativa usa o relógio ativo global do andar, não ganha vida extra por trocar sala.

### Fios AM01

Cada fio avisa por 1 s, fica ativo 0,5 s e repousa 2 s, repetindo sem deslocar geometria. Primeiro estado ao entrar é aviso; é visível antes de dano. Aplica 8 uma vez por ativação ao círculo que tocar o retângulo, respeitando dash/proteção pós-dano. Cor, forma e contorno identificam aviso e área real. Sem dano por quadro ou contato fora do retângulo; não ocupa cruz/anel, abertura de porta ou recompensa.

Temperatura e escuro descritos em AM01 não entram nesta fatia. O risco verdadeiro da dica é fio/geometria, evitável sem equipamento; consumíveis de cura são resposta de loja disponível, sem proteção obrigatória.

## E002 — Morcego de Duto

Parâmetros: vida 18, dano 12, velocidade de aproximação 125, percepção 260 com visão, armadura 0; colisor r8 nos pés. ARTE/gerente: frame 48×48, pivô (24,38). Altura do desenho não altera colisão ou permite atravessar estrutura.

| Estado | Regra | Saída |
|---|---|---|
| SPAWN_WARNING | Aviso 0,9 s com revalidação; sem corpo/ataque/loot antes de materializar. | IDLE se seguro; senão mesma emissão pendente. |
| IDLE | Parado; detectar P07 a <=260 com linha de visão. | Guardar última posição → APPROACH. |
| APPROACH | Navegar a 125, usando geometria/caminho livre; memória 2 s sem visão. | Visão e distância <=128: parar/fixar origem, alvo e direção → TELEGRAPH. Memória vence ou chega sem alvo → IDLE. |
| TELEGRAPH | Sombra oval da trajetória cresce por 0,65 s; direção não corrige após compromisso. | DIVE. |
| DIVE | Segmento reto até 120 em 0,35 s (velocidade nominal 120/0,35); círculo varrido, sem atravessar os tags bloqueadores do JSON. | Um impacto máximo de 12; parar antes de sólido/corpo final inválido; depois LANDED. |
| LANDED | Parado e atingível por 1 s, sem contato ofensivo. Isso satisfaz mínimo genérico 0,5, não soma outra espera invisível. | REPOSITION. |
| REPOSITION | 0,45 s adicional, lateral ao rumo comprometido, limitado a 125 e sólidos. | APPROACH se memória válida; senão IDLE. |
| DEAD | Cancela ataque, remove corpo e premia uma vez. | Remover visual, sem retorno à IA. |

Durante mergulho, testar passagem pelo círculo de P07 para dano, mesmo sem parar em cima dela; último ponto de aterrissagem deve ser livre. Corpos inimigos podem ser ultrapassados durante o mergulho, mas endpoint não sobrepõe outro corpo. Parede, coluna, mobília, fosso, porta trancada e limite param a trajetória. Não dar capacidade de voar sobre fosso só pelo nome do inimigo.

Toda a trajetória é anunciada, sem homing, teleporte ou crítico inimigo. Se impacto encontrar proteção de P07, consumir o único teste do attackId e não reaplicar quando a proteção acabar. Uma cápsula + uma moeda por morte elegível e chance de coração da base; XP/ímã não aplicados. A afinidade física usa fator 1, como D-012.

## B001 — encontro completo

Vida 400, referência de dano 10, aproximação 82, r24 nos pés; frame 128×128, pivô (64,106). Arena 20×11, quatro colunas, fio no miolo e anel neutro. B001 inicia (10,5;5,5), P07 (2,5;5,5). Nenhum dano de contato corporal gratuito.

Armadura 10 fora de janelas; zero em ARM_PINNED, FOLLOW_THROUGH e RECOVERY. Multiplicador de vulnerabilidade é 1: janela melhora pela armadura, não por amplificação escondida. Defesa segue 100/(100+armadura). Corpo nunca fica universalmente invulnerável; INTRO e transição continuam atingíveis com armadura 10. Controle, se alguma fixture o aplicar, dura 25% e dá imunidade posterior de 3 s; nenhum elemento novo é introduzido.

### Máquina geral e fases

INTRO usa aviso de surgimento 0,9 s, sem ataque. APPROACH navega para preparar ataque; A inicia a <=112 de P07, B a <=480. Fixar direção para posição observada no início do telegráfico, não ler input futuro. APPPROACH não pula parede/coluna; interromper/recalcular rota em congestionamento.

Fase 1: HP em (240,400], padrão A,A,B repetido. Fase 2: HP em (0,240], alternar A/B; primeiro ataque deve ser oposto ao último comprometido para não repetir na fronteira. Cruzar 240 marca pendingPhase; se há execução/arm preso/recuperação comprometida, terminá-la antes da transição. Em APPROACH/WAIT, transição pode começar imediatamente.

PHASE_TRANSITION avisa 1,2 s, limpa falsas portas/resíduo/projéteis incompatíveis, sem golpe de contato. Não cura boss. RECOVERY dura pelo menos 1,2 s. Depois WAIT de 2,0 s na fase 1 ou 1,8 s na fase 2 (−10% só da espera). Não reduzir aviso, execução ou recuperação pelo aumento de fase.

| Sequência | Estados / tempos | Área, dano e resposta |
|---|---|---|
| A | PREPARE_A 0,9 s → SWING_A 0,25 s → ARM_PINNED ou FOLLOW_THROUGH 1 s → RECOVERY 1,2 s → WAIT | Cone frontal 120°, raio 96 da origem comprometida, 10 uma vez por impacto. Sair lateralmente ou provocar junto a coluna e atacar na janela. |
| B | PREPARE_B 1 s → THROW_B 0,1 s → RECOVERY 1,2 s → WAIT | Duas portas falsas de cobertura e uma chave real em linha, dano 10×1,25=12,5 uma vez. Sair da linha anunciada. |

Morte prevalece sobre todos os estados; limpar ataque sem gerar efeito novo. Todo dano já comprometido do mesmo passo é resolvido antes de validar sobrevivência/SAQUE, para a morte simultânea não virar vitória por ordem de callbacks.

### A — arco e braço preso

Durante preparação, exibir cone real e direção fixa. Varredura do cone usa círculo do jogador e cobertura, sem atingir através de coluna/parede. Até um impacto por attackId. Ao executar, a geometria do braço toca a primeira estrutura dentro do cone: se houver, mostrar ARM_PINNED no ponto; se não houver, FOLLOW_THROUGH com a mesma janela de 1 s. Não teleportar o boss para inventar parede. Essa extensão de assinatura foi encaminhada ao gerente.

A zona varrida deixa resíduo anunciado por 1 s, sem alargar área: um pulso no fim desse segundo, 2,5 (10×0,25/s por 1 s), se P07 ainda estiver na área e sem cobertura/proteção. Aplicar pulso final antes de remover o resíduo, sem empilhar por quadro. Sua origem de dano é distinta, mas obedece à proteção global de P07. O resíduo acaba antes da próxima preparação.

Os 1 s do braço não substituem a recuperação mínima 1,2: são estados consecutivos, ambos com armadura zero. A janela clara total é 2,2 s. Animar braço preso separado de recuperação, como T16. Nenhum golpe novo durante essas janelas.

### B — portas falsas e chave

Coberturas falsas ocupam tiles (9,4,1,1) e (10,6,1,1) por 1,5 s a partir da execução. Não fecham saída real, não bloqueiam caminhada/dash/coleta e não causam dano; bloqueiam tiro aliado e visão, explicitamente. A chave verdadeira atravessa as falsas, mas para em coluna/parede/limite. Isso é autoria desta proposta, sem gerar portas reais trancadas.

A chave nasce na face do colisor do boss voltada para a direção comprometida, a distância rBoss+rProjétil do centro, se segmento estiver livre; se estiver barrada, execução falha sem deslocar tiro atrás de estrutura. Velocidade 220, raio 6, alcance 480; direção fixa e um impacto máximo 12,5. Destruir ao acertar, inclusive se proteção rejeitar dano, ou no primeiro bloqueador/alcance. Não atravessar cobertura estrutural para acertar cursor.

Portas e linha são mostradas no telegráfico de 1 s. As coberturas não ocupam o anel seguro nem ponto de recompensa; não criar combinações aleatórias com mais risco. Remover antes da mudança de fase e ao morrer; sem loot para chave/portas/ferramenta.

### Reforços e caixas

Batches propostos: ao cruzar 85% (340 HP), 2 E001+2 E002; ao cruzar 50% (200 HP), o mesmo. Máximo quatro vivos/reservados simultâneos e oito IDs elegíveis emitidos na vida da luta. Trigger atingido fica registrado, sem rerrolar; se não houver vaga, fila espera. Só materializar em APPROACH, RECOVERY ou WAIT, com aviso 0,9 e critérios de segurança; nunca diretamente sobre P07 ou na única rota de fuga.

Pockets centrais: (4,5;5,5), (7,5;5,5), (12,5;5,5), (15,5;5,5); não são no anel seguro. Se ocupados por boss/jogador/corpo, aguardar e revalidar; o aviso inválido reaproveita o mesmo ID. Oito é orçamento separado dos trinta regulares, não oito por fase. Após gastar, continuar A/B sem convocação nova.

Duas caixas, doze cápsulas cada: boss-supply-0 em (3,5;8,5) acessível desde entrada; boss-supply-1 em (16,5;8,5) libera quando vida <=140 (35%). A regra geral min(2+floor(f/20),6) dá duas no andar 1; sendo só uma restante, seu limiar final é 35%, não 60%. Destravar é evento único e persiste. Abrir espalha doze registros em dois anéis de raios 24 e 40, seis ângulos de 60° cada, com IDs 0…11 e coleta só a partir do próximo passo; reusar a projeção segura da Etapa 2, sem truncar para os seis pontos da caixa normal.

Ao validar derrota, retirar vivos e pendentes sem moeda, cápsula ou pontos; não reexecutar suas mortes. Recompensas de reforços realmente mortos antes disso permanecem. Caixa já aberta nunca repõe munição.

## Loot, SAQUE, retorno e morte

Fraco elegível: uma cápsula, uma moeda física de valor 1 e chance de coração da Etapa 2. Moeda usa alcance 20, expira em 30 s ativos e avisa nos últimos 5, com mesmos segmentos/barreiras da cápsula. Congelar em cabine/pausa/SAQUE/retorno/terminais; EXPLORACAO limpa e intervalo entre ondas ainda contam como ativos. Saturar saldo inteiro seguro, sem overflow.

B001 só concede recompensa se P07 sobreviver ao mesmo passo: uma cápsula, um pickup de moeda com valor 35, dois corações físicos de 10 e rolagem de 35% de uma arma comum permitida pelo andar. Área segura central inferior (10,5;8,5); raio 24 com slots angulares 0°/60°/120°/180°/240° para cápsula/moeda/coração/coração/arma, respectivamente; slot da arma fica vazio se rolagem falhar. Projetar qualquer ponto inválido ao chão livre acessível, sem fio/coluna. Clone/ferramenta não cria loot adicional. Sem XP aplicado ou relíquia nesta etapa.

RewardId é runId/floor/boss/survived; salvar resultado da rolagem e IDs criados, não rerrolar ao carregar. Limpar perigos do boss, projéteis hostis dele e lacaios; congelar relógios; iniciar atraso de 1 s. Coleta/interação só depois, sem tiro. Boss e jogador mortos no mesmo passo: registrar boss derrotado para estatística, sem recompensa de sobrevivência, sem SAQUE ou liquidação.

Retorno pede confirmação, incluindo aviso de itens no chão; nesta fatia não existe exclusiva, mas ainda não levar itens automaticamente. Liquidar uma vez com settlementId runId/floor/settlement, adicionar bônus de andar, marcar concluído, descartar chão, criar visitId da cabine 2 e salvar atomicamente antes de publicar a nova cabine.

Morte: cancelar ações, comparação, fila, cooldowns de interface e transição de vitória; preservar estatísticas já confirmadas. Resumo inclui andar, B001 se estava presente, causa direta, maior contribuinte nos últimos 5 s, rootSeed, tempo ativo, score local, inventário/build e moedas/munição coletadas/perdidas. Sem ressurreição ou nova run herdando inventário.

## Cabine e comércio

O Ascensorista, abas preparar/comprar/vender, moedas e três espaços sempre visíveis. Ao criar visita, determinar preparingFloor/seed/AM01, selecionar um dos três enigmas da ficha e congelar hintId; mostrar risco verdadeiro antes de permitir compra. Não revelar B001 nem arma exata. No primeiro encontro, símbolo adicional do fio; depois registrar no diário a pista observada. Dica/estoque/ambiente conservam IDs após reload e compra.

Sem equipamentos de proteção obrigatórios: AM01 tem trajeto seguro, curativo/frascos respondem a contato. Peças corporais/utilitários/relíquias e baú da concepção estão recortados; não fingir que foram vendidos. Não há desconto, upgrade ou afinidade sorteada nova nesta fatia.

Visita: quatro ofertas de arma no máximo, aqui quatro; ao menos uma física garantida (slot de oferta 0=W001). Outros três sorteiam uniformemente entre definições cuja introdução <=preparingFloor. Duplicatas de definição são permitidas com offerIds e instanceIds distintos. Todas comuns, aprimoramento 0, afixos []; compra fornece carregador cheio/reserva zero. W003 só introduzida em 2, não oferecer na primeira visita. hintId é AM01/índice-0-a-2, preservado junto ao texto escolhido, sem novo sorteio ao reabrir a tela.

Armas achadas mantêm acquisitionOrigin=found; compradas registram purchased, priceActuallyPaid e paidUpgradeCost=0. Repegar no chão conserva isso e o ID. Não aumentar revenda pela munição ou pelos ciclos de recarga/drop.

### Preços e serviços

f = andar que a visita prepara. Compras usam ceil; venda floor. Raridade comum fator 1; custo de aprimoramentos pagos é zero na fatia, porém campo é preservado para a fórmula.

- Preço arma = ceil(preçoBase × (1+f/25) × fatorRaridade + 0,25 × aprimoramentosPagos).
- Venda comprada = floor(0,30 × preçoEfetivamentePago + 0,10 × aprimoramentosPagos).
- Venda encontrada = floor(0,30 × preçoBase × (1+f/25) × fatorRaridade + 0,10 × aprimoramentosPagos). Sem inflação por munição ou preço pago de outra instância.
- Pacote: 18 cápsulas, dois por visita, ceil(18×(1+f/20)); entrega atomicamente 18 à reserva da ativa, só se houver espaço para todas. Se não, rejeitar sem cobrar e orientar trocar arma. Não creditar carregador nem repartir entre armas.
- Frasco: um por compra, dois por visita, ceil(25×(1+f/25)); só com espaço até capacidade 3.
- Curativo: até 35 de HP, uma vez por visita, ceil(20×(1+f/25)); vida cheia rejeita sem cobrar/consumir uso. Não exceder máxima.
- Atualização: uma por visita, ceil(20×(1+f/20)); rerrola só ofertas de armas com novos IDs via refreshIndex=1. Consumíveis já comprados/usos não voltam.

| Preparando | W001 | W002 | W003 | Pacote | Frasco | Curativo | Atualização |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 47 | 68 | indisponível | 19 | 26 | 21 | 21 |
| 2, somente prévia | 49 | 71 | 76 | 20 | 27 | 22 | 22 |

Preço de arma encontrada não depende de desconto de compra. A munição só pode ser conservada em inventário ou comprada/recolhida por fonte finita, nunca fabricada por venda/recompra. Cabine não repõe vida, cargas ou frascos automaticamente; dash recarrega pelo relógio normal se houver movimento de preparação, sem simular combate.

### Transações

Toda ação econômica recebe txId único e expectedRevision; validar visita, oferta disponível, saldo, limites, estado e destino. Mesma txId+mesmo digest retorna resultado original, sem novo débito/stock/RNG; mesmo ID com outro corpo é erro. Revisão desatualizada é rejeitada. Validar candidato inteiro antes de armazenar.

Com espaço: compra entra no menor vazio e equipa. Com três armas: abrir comparação, escolher espaço e confirmar que antiga irá ao chão da cabine; só então debitar, remover oferta e transferir a nova. Cancelar não debita e não precisa “reembolso”; refundOnCancel=false significa não há valor previamente retido. Venda é ação separada, com confirmação e remoção definitiva da instância; não vender a antiga automaticamente.

Descartes podem ser recolhidos gratuitamente até a saída, preservando o registro. Venda de arma equipada escolhe o menor espaço ocupado restante; permitir vender a última com aviso de ficar sem arma, e exigir resumo antes da saída, sem travar tentativa de risco. Todos os efeitos (saldo, oferta, instâncias, estoque, origem/preço pago, revisão e resultado) pertencem ao mesmo candidato/commit. Não publicar tela “comprado” antes do ACK.

## Pontuação e fim da fatia

Versão etapa3-score-v1, rótulo “neste dispositivo”. Fraco/médio/forte=10/30/80 antes de combo. Após cada abate regular elegível, aumentar streak primeiro; multiplicador 1+0,1×min(10,streak). Primeiro fraco vale 11, segundo 12, décimo e seguintes 20; intervalo >=4 s sem abate zera streak. Boss não usa combo nem compra/espera/objetos.

Boss base=200×f×classe; intermediário1, difícil1,5, soberano2 (só intermediário aqui). Confirmar 200 na vitória válida. Opcional concluído=50×f, uma vez. Retorno liquidado=100×f; sem dano no andar adiciona 20% só de boss-base+liquidação, portanto +60 em f1, não +20% dos inimigos/opcional. Perder vida por fio ou inimigo desqualifica; golpe bloqueado não. Se morrer depois de abates, conservar pontos confirmados; liquidação/nodamage só depois de retorno.

Usar aritmética inteira racional para combo/percentual, saturando 9007199254740991 com indicador. Precisão conta ativações que acertam ao menos um alvo, não cada pellet ou passagem. Registro por modo/versão; perfil guarda histórico sem dizer ranking global.

Ao chegar à cabine preparando 2: exibir “fim da fatia” antes de qualquer compra; estoque/preços só em prévia, compras desabilitadas. Confirmar porta grava completed-slice e resumo único, entra FIM_FATIA. Não gerar AM02, mapa 2 ou B002, nem marcar maior andar tentado como 2; maior concluído/tentado continua 1. A dica do andar 2 é substituída por aviso de encerramento, sem prometer risco implementado. Nova tentativa tem IDs/seed novos ou seed de QA explicitamente escolhida.

## Persistência e recuperação

### Formato e limites

Envelope canônico: somente allowedEnvelopeFields do JSON; checksum calculado sobre envelope sem o próprio checksum. JSON com chaves de objetos ordenadas lexicograficamente, arrays na ordem declarada, sem espaços; UTF-8; checksum FNV-1a32 com constantes random.hash*, oito hexadecimais minúsculos. Não é antitrapaça nem promessa de segurança.

runMaxBytes=2.097.152 (2 MiB) por envelope completo, incluindo checksum. Perfil até 204.800 (200 KiB), últimos 20 resumos e recordes por modo/versão. Esses tamanhos são orçamentos de aplicação, não garantia de quota do navegador: active, backup e staging podem coexistir, e qualquer setItem deve tratar falha sem destruir o commit anterior. Medição posterior T22.

Whitelist: allowedPayloadFields e profileAllowedFields são campos aceitos; allowedPlayerFields/allowedWeaponFields/recordFields definem os registros principais. Não copiar JSON para objetos do motor. Reconstruir somente objetos puros aceitos e depois adaptadores renderizam. Rejeitar campos desconhecidos em registros autoritativos, tipos errados, NaN/Infinity, IDs duplicados/desconhecidos, referências penduradas e contadores fora de limite. floor=1 é o único piso com mapa/combate; floor=2 só é válido em CABINE de prévia ou FIM_FATIA, com preparingFloor=2 e sem mapa/B002. cycle=0 nesta fatia; a prévia não aumenta highestAttemptedFloor.

IDs <=128 caracteres; textos de resumo <=512; limites de coleção no JSON. Posição deve caber na geometria do roomId; HP/armadura/dano/velocidade correspondem à definição autorizada e HP não excede máxima; munição inteira nas capacidades; fase/state/attackId compatíveis; timers finitos e não negativos quando representarem duração. Tempos absolutos podem estar no passado, indicando evento concluído. Arrays de dano só cobrem os últimos 5 s e no máximo 256 entradas.

Campos aninhados de vetores aceitam só x/y; slots só IDs/null; estados RNG só rótulos conhecidos e uint32; mapas só nós/arestas/templates/transforms previstos. Afixos comuns são [] nesta fatia. Ledger econômico aceita só tipos buy-weapon, sell-weapon, buy-ammo, buy-flask, bandage, refresh, return-settlement, reward e finish-slice, com efeitos tipados de saldo/IDs/quantidades, nunca script. Limitar ledger a 2.048; atingir limite pausa e pede salvar/erro, não esquece transação que pode repetir.

Não serializar objetos Phaser/DOM, textura, áudio, funções, campos de configuração arbitrária, sistemas fora de escopo ou recursos externos. Em vez disso: IDs e estado lógico necessário para reproduzir a continuação.

### O que precisa sobreviver

Persistir runId/rootSeed/versões/revisão/status, streams, andar/ciclo, flowState/previousState, pausa e tick; P07 (HP/posição/escudo/mira/dash/recharge/proteção/Q/frascos), instâncias/slots/ativa, mapa e toda sala visitada/objetivo/ondas/fila/portas/fios, inimigos com FSM e compromissos, boss com fase/pending/ataque/recovery/intervalos/limiares/reforços, projéteis com percurso/hitIds, pickups com IDs/origem/idade em ticks/lifetime, caixas/container, plano próximo andar, visita/estoque/usos/preços, saldo, ledger/IDs de recompensa, score/streak/nodamage, estatísticas/histórico e contadores de IDs.

Reconstrução tem que conservar posição de projétil, alvo fixado de A/B/mergulho, proteções e deadlines; não executar novamente entrada de estado que já gerou loot/spawn. Salvar estado do relógio e timers, não Date.now para recalcular combate. Ao restaurar, cancelar teclas físicas/hold/comparação e exigir nova entrada; não cancelar cura já comprometida nem zerar recarga/dash. Restauração começa pausada. Estados de sala inativa ficam resolvidos/congelados para atores, mas pickups usam o activeCombatTime global.

### Frequência e janela aceita

Snapshot completo periódico a cada 5 s ativos em EXPLORACAO/BOSS. Munição gasta/dano marcam sujo; agrupar em snapshot completo com intervalo mínimo de 1 s desde o último commit. Não empurrar o prazo a cada novo tiro: havendo sujo, flush até 1 s de simulação ativa depois do último commit. Movimento e timers sem dano/tiro seguem periódico de 5 s.

Eventos imediatos: economia, transição de estado, morte, fase do boss, caixa aberta, coleta, objetivo de sala, morte elegível e suspensão/aba oculta. Agrupar efeitos do mesmo passo em um candidato completo; bypassar o intervalo mínimo para evento imediato. Ao ocultar aba, pausar antes de serializar, não depender de unload.

Janela aceita, definida com o gerente: até 1 s de dano/munição não confirmados; até 5 s de movimento/timers passivos. Continuar restaura **última revisão confirmada**, não o quadro exato em que o processo morreu. Se reload ocorrer antes do primeiro flush de dano, HP pode voltar ao valor do checkpoint, mas encontro/população/IDs não são recriados. “Não reiniciar arena cheia” é conservar o snapshot existente; não prometer perda zero entre checkpoints. Uma falha de escrita pausa o mundo, sem aumentar essa janela ativa.

### Commit, backup e marcador terminal

Chaves de fonte: ultimoAndar.profile.v1, ultimoAndar.run.v1 e ultimoAndar.backup.v1. Acrescentar propostas ultimoAndar.staging.v1 e ultimoAndar.terminal.v1, sem serviço externo.

Procedimento normal:
1. GAMEPLAY cria candidato puro com txId/expectedRevision, sem publicar efeitos.
2. WEB valida whitelist/limites; canonicaliza, calcula checksum e confere tamanho.
3. Escrever staging e validar leitura; staging é preparado, não commit.
4. Copiar active válido para backup; se não houver, não inventar backup.
5. Escrever candidato completo na chave active. Esse setItem bem-sucedido é o commit.
6. Publicar/ACK em memória e remover staging. Perfil pode ser reconciliado por IDs sem reaplicar economia.

Crash antes de active: usar revisão anterior e descartar staging; depois de active: usar nova, mesmo que staging/backup antigos restem. Nunca promover staging sozinho. Não copiar backup por cima de active válido só por ter outro estado. Reexecução de txId não toca RNG/estoque/saldo outra vez.

MORTE/completed-slice: escrever primeiro marcador terminal com runId/revisão/status/resumo e checksum; depois active terminal, backup terminal e resumo de perfil. Marcador por ID impede voltar a um backup vivo daquela run, mesmo se active corromper. Manter até 20 marcadores, sem remover um ainda referenciado por active/backup/staging. Reconciliar resumo pelo ID, sem duplicar histórico; só oferecer nova tentativa depois da confirmação terminal.

Leitura: validar active, marcador e versão. Se active válido terminal ou seu ID constar do marcador, mostrar resumo e nunca continuar. Se active inválido, só usar backup íntegro/compatível não bloqueado por marcador; caso contrário mostrar aviso/menu de nova tentativa, conservando dados para diagnóstico. Perfil corrompido não quebra página; reconstruir defaults seguros e resumir terminal a partir dos dados íntegros.

Falha de quota/armazenamento/checksum: preservar active anterior, não ACK econômico e pausar candidato; retry usa os mesmos IDs. Em morte, RAM continua morta, não reverter a P07 viva para “compensar” falha. Se o navegador negar toda escrita, não afirmar persistência da morte ou oferecer continuar como se salvo; exibir falha e manter terminal da sessão. Nenhum protocolo local garante dados duráveis quando a origem recusa armazenamento. T20 deve tratar essa limitação explicitamente.

Incompatibilidade de contentVersion/schema/scoreVersion não é migração automática: preservar backup, recusar continuar e oferecer nova tentativa com aviso. Exportação/importação e migração complexa ficam fora desta fatia.

## Aceite para os consumidores

Estes critérios são esperados de T18–T22; T15 não executou o jogo.

- T18: mil seeds, determinismo de streams, grafo e caminhos/aberturas/r48, reserva após vinte falhas, budget30, spawn>=96/aviso0,9, E002, fases A/B, limites4/8, caixas400/140, vitória simultânea e rewardId único.
- T19: preservar instâncias/preço pago, serviços finitos, idempotência por txId/revisão, compra cheia só confirma no destino, estoque/hintId invariantes ao reload, serialize→restore equivalente em cada FSM.
- T20: staging/backup/terminal/corrupção/limites com falhas injetadas, countdown3, indicador “neste dispositivo”, aviso de salvamento sem clique atravessando UI.
- T21: ciclo completo, boss e perigo com resposta a pé/sem dash, recarregar em compra/combate/ataque/SAQUE/MORTE sem duplicação, window de checkpoint explicitada, regressão stages1/2.
- T22: medir bytes reais e tempo de quadro/escrita/checksum dos intervalos1/5, sem metas de FPS inventadas para dispositivo não definido.

## Proveniência por valor

O JSON é a fonte numérica. O anexo enumera cada folha, inclusive []/null, com maior prefixo de provenance.assignments. Campos sem origem explícita, escolhas derivadas e metadados herdam proposta-etapa3 e este spec. Fontes da concepção não são balanceamento validado; bases mantêm suas propostas; arte provisória fornece quadro/pivô, não colisor.

| ID | Arquivo de origem | Seção | Estado |
|---|---|---|---|
| T15 | [equipe/tarefas/etapa3.md](../../equipe/tarefas/etapa3.md) | T15; T18; T19; T20; contexto comum | tarefa-do-gerente |
| FLOW | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) | Estados; Saque e retorno; Morte; Pausa | concepcao-v0.1 |
| SHOP | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) | Serviços por visita; Informação antecipada; Antiexploração | concepcao-v0.1 |
| PROC | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) | Determinismo; mapa; orçamento; perigos; reforços | concepcao-v0.1 |
| DIFF | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/08_dificuldade_e_balanceamento.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/08_dificuldade_e_balanceamento.md) | Classes; curvas candidatas; limites de qualidade | concepcao-v0.1 |
| SAVE | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) | Escopo; Perfil; Tentativa suspensa; Consistência | concepcao-v0.1 |
| SCORE | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) | Regra candidata; Anti-fazenda; Perfil | concepcao-v0.1 |
| HINT | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/13_enigmas_e_comerciante.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/13_enigmas_e_comerciante.md) | Roteiro; Regras | concepcao-v0.1 |
| LOOT | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) | Munição; Caixas; Elegibilidade; Loot adicional | concepcao-v0.1 |
| AM01 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) | Perigo; Procedural; Preparação; Três enigmas | concepcao-v0.1 |
| B001 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) | Arena; ataques; fases; parâmetros; reforços; suprimento; recompensas | concepcao-v0.1 |
| E002 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) | Parâmetros; máquina; antecipação; recompensa | concepcao-v0.1 |
| ENEMIES | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/catalogos/02_inimigos.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/catalogos/02_inimigos.md) | E001; E002; introduções | concepcao-v0.1 |
| W001 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) | Preço-base; Aquisição | concepcao-v0.1 |
| W002 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) | Preço-base; Aquisição | concepcao-v0.1 |
| W003 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) | Preço-base; Aquisição | concepcao-v0.1 |
| P07 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) | Atributos iniciais | concepcao-v0.1 |
| BASE1 | [src/data/etapa1.json](../../src/data/etapa1.json) | player; weapons; aim; combat | base-etapa1 |
| BASE2 | [src/data/etapa2.json](../../src/data/etapa2.json) | instâncias; interação; loot; D-019 | base-etapa2 |
| BASESPEC | [design/etapa2/spec-sobrevivencia.md](../../design/etapa2/spec-sobrevivencia.md) | regras herdadas | base-etapa2 |
| ART | [design/arte/guia-etapa3.md](../../design/arte/guia-etapa3.md) | Contrato inicial comunicado ao gerente | proposta-arte-t16 |
| RNG | [src/game/core/rng.ts](../../src/game/core/rng.ts) | Mulberry32 existente | base-implementada |
| DECISIONS | [equipe/decisoes.md](../../equipe/decisoes.md) | D-019 e D-020 | decisao-do-gerente |

### Valores exatos do JSON

| JSON Pointer | Valor | Estado | Arquivo de origem |
|---|---|---|---|
| `/stage/id` | `3` | tarefa-do-gerente | [T15](../../equipe/tarefas/etapa3.md) |
| `/stage/status` | `"proposta-etapa3"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/baseConfigs/0` | `"src/data/etapa1.json"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/baseConfigs/1` | `"src/data/etapa2.json"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/baseSpec` | `"design/etapa2/spec-sobrevivencia.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/spec` | `"design/etapa3/spec-ciclo.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/conflicts` | `"design/etapa3/contradicoes.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/stage/playableFloors/0` | `1` | tarefa-do-gerente | [T15](../../equipe/tarefas/etapa3.md) |
| `/stage/environmentId` | `"AM01"` | tarefa-do-gerente | [T15](../../equipe/tarefas/etapa3.md) |
| `/flow/states/0` | `"MENU"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/1` | `"CABINE"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/2` | `"ENTRADA"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/3` | `"EXPLORACAO"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/4` | `"BOSS"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/5` | `"SAQUE"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/6` | `"RETORNO"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/7` | `"MORTE"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/states/8` | `"FIM_FATIA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/oneTransitionAtATime` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/deathPriority` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/pauseIsOverlay` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/resumeCountdownSeconds` | `3` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/lootDelaySeconds` | `1` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/flow/controls/MENU/0` | `"new-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/MENU/1` | `"continue"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/0` | `"move"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/1` | `"reload"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/2` | `"heal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/3` | `"shop"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/4` | `"pickup"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/CABINE/5` | `"confirm-departure"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/ENTRADA` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/0` | `"move"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/1` | `"fire"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/2` | `"reload"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/3` | `"dash"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/4` | `"heal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/5` | `"interact"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/EXPLORACAO/6` | `"pause"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/0` | `"move"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/1` | `"fire"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/2` | `"reload"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/3` | `"dash"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/4` | `"heal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/5` | `"interact"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/BOSS/6` | `"pause"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/0` | `"move"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/1` | `"reload"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/2` | `"heal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/3` | `"interact"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/4` | `"confirm-return"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/SAQUE/5` | `"pause"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/RETORNO` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/MORTE/0` | `"view-summary"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/MORTE/1` | `"new-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/MORTE/2` | `"menu"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/FIM_FATIA/0` | `"view-summary"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/FIM_FATIA/1` | `"new-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/controls/FIM_FATIA/2` | `"menu"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/0/from` | `"MENU"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/0/to` | `"CABINE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/0/event` | `"new-run-committed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/1/from` | `"MENU"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/1/to` | `"RESTORED_STATE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/1/event` | `"continue-valid-committed-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/2/from` | `"CABINE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/2/to` | `"ENTRADA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/2/event` | `"confirm-departure-floor-1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/3/from` | `"ENTRADA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/3/to` | `"EXPLORACAO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/3/event` | `"validated-map-and-entry-checkpoint-committed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/4/from` | `"EXPLORACAO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/4/to` | `"BOSS"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/4/event` | `"mandatory-objectives-complete-and-arena-entry-confirmed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/5/from` | `"BOSS"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/5/to` | `"SAQUE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/5/event` | `"boss-dead-and-player-alive-same-step-reward-committed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/6/from` | `"SAQUE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/6/to` | `"RETORNO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/6/event` | `"after-loot-delay-confirm-return"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/7/from` | `"RETORNO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/7/to` | `"CABINE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/7/event` | `"floor-settlement-and-next-visit-committed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/8/from` | `"ANY_LIVE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/8/to` | `"MORTE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/8/event` | `"player-health-zero"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/9/from` | `"CABINE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/9/to` | `"FIM_FATIA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/flow/transitions/9/event` | `"confirm-departure-floor-2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/rootSeedType` | `"uint32"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/algorithm` | `"mulberry32"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivation` | `"fnv1a32-utf8"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/hashOffset` | `2166136261` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/hashPrime` | `16777619` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/0` | `"contentVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/1` | `"rootSeed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/2` | `"floor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/3` | `"stream"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/4` | `"layoutAttempt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/5` | `"visitIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/derivationFields/6` | `"refreshIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/streams/0` | `"layout"` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/streams/1` | `"population"` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/streams/2` | `"loot"` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/streams/3` | `"shop"` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/streams/4` | `"cosmetics"` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/streams/5` | `"combat"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/lootSubstreams/0` | `"heart"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/lootSubstreams/1` | `"weapon"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/lootSubstreams/2` | `"boss-reward"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/persistAllStates` | `true` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/random/failedLayoutChangesOnly/0` | `"layout"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/random/failedLayoutChangesOnly/1` | `"population"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/tileSize` | `32` | base-etapa1 | [BASE1](../../src/data/etapa1.json) |
| `/generation/totalRooms` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/mandatoryRoomsBeforeArena` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/maxAttempts` | `20` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/minimumSafeWidth` | `48` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/approachLaneWidth` | `96` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/roomCap` | `10` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/doorClearOpening` | `48` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/generation/doorFrameSpan` | `64` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/generation/roomSize/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/roomSize/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/0/x` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/0/y` | `4` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/0/width` | `18` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/0/height` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/1/x` | `9` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/1/y` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/1/width` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/normalSafeLanes/1/height` | `9` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/W/anchor/x` | `1.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/W/anchor/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/W/arrival/x` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/W/arrival/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/W/opposite` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/E/anchor/x` | `18.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/E/anchor/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/E/arrival/x` | `17.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/E/arrival/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/E/opposite` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/N/anchor/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/N/anchor/y` | `1.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/N/arrival/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/N/arrival/y` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/N/opposite` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/S/anchor/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/S/anchor/y` | `9.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/S/arrival/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/S/arrival/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/ports/S/opposite` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/id` | `"R0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/role` | `"entry"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/grid/x` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/grid/y` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/templates/0` | `"entry"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/objective` | `"reach-exit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/0/budget` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/id` | `"R1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/role` | `"mandatory"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/grid/x` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/grid/y` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/templates/0` | `"hall-a"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/templates/1` | `"hall-b"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/objective` | `"finite-waves"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/1/budget` | `12` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/id` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/role` | `"mandatory"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/grid/x` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/grid/y` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/templates/0` | `"hall-a"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/templates/1` | `"hall-b"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/objective` | `"restore-energy-after-waves"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/2/budget` | `12` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/id` | `"O1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/role` | `"optional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/grid/x` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/grid/y` | `-1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/templates/0` | `"optional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/objective` | `"finite-waves"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/3/budget` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/id` | `"A1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/role` | `"boss"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/grid/x` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/grid/y` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/templates/0` | `"boss-arena"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/objective` | `"defeat-B001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/nodes/4/budget` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/0/from` | `"R0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/0/port` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/0/to` | `"R1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/1/from` | `"R1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/1/port` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/1/to` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/2/from` | `"R1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/2/port` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/2/to` | `"O1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/3/from` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/3/port` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/edges/3/to` | `"A1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/id` | `"entry"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/role` | `"entry"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/availablePorts/0` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/availablePorts/1` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/availablePorts/2` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/availablePorts/3` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/0/x` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/0/width` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/1/x` | `14` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/1/y` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/1/width` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/phaseable/1/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/columns` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/0/wires` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/id` | `"hall-a"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/role` | `"normal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/availablePorts/0` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/availablePorts/1` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/availablePorts/2` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/availablePorts/3` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/phaseable/0/x` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/phaseable/0/y` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/phaseable/0/width` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/phaseable/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/columns/0/x` | `14` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/columns/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/columns/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/columns/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/wires/0/x` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/wires/0/y` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/wires/0/width` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/1/wires/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/id` | `"hall-b"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/role` | `"normal"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/availablePorts/0` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/availablePorts/1` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/availablePorts/2` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/availablePorts/3` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/phaseable/0/x` | `16` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/phaseable/0/y` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/phaseable/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/phaseable/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/columns/0/x` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/columns/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/columns/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/columns/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/wires/0/x` | `16` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/wires/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/wires/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/2/wires/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/id` | `"optional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/role` | `"optional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/availablePorts/0` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/availablePorts/1` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/availablePorts/2` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/availablePorts/3` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/phaseable/0/x` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/phaseable/0/y` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/phaseable/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/phaseable/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/columns/0/x` | `16` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/columns/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/columns/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/columns/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/wires/0/x` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/wires/0/y` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/wires/0/width` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/3/wires/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/id` | `"boss-arena"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/role` | `"boss"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/widthTiles` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/heightTiles` | `11` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/availablePorts/0` | `"W"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/availablePorts/1` | `"E"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/availablePorts/2` | `"N"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/availablePorts/3` | `"S"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/phaseable` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/0/x` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/0/y` | `4` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/1/x` | `13` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/1/y` | `4` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/1/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/1/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/2/x` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/2/y` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/2/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/2/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/3/x` | `13` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/3/y` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/3/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/columns/3/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/wires/0/x` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/wires/0/y` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/wires/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/templates/4/wires/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/permittedTransforms/0` | `"identity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/permittedTransforms/1` | `"mirror-y-normal-only"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/0/x` | `4.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/0/y` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/1/x` | `15.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/1/y` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/2/x` | `4.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/2/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/3/x` | `15.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/3/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/4/x` | `7.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/4/y` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/5/x` | `12.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/populationPockets/5/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/0/id` | `"route-supply-0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/0/roomId` | `"R0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/0/position/x` | `3.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/0/position/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/1/id` | `"route-supply-1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/1/roomId` | `"R1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/1/position/x` | `16.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/1/position/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/2/id` | `"route-supply-2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/2/roomId` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/2/position/x` | `3.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrates/2/position/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/routeCrateCapsules` | `6` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/generation/weaponContainer/id` | `"floor-weapon"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/weaponContainer/roomId` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/weaponContainer/position/x` | `16.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/weaponContainer/position/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/weaponContainer/unlock` | `"room-objective-complete"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/weaponContainer/weaponCount` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/generation/energyTerminal/roomId` | `"R2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/energyTerminal/position/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/energyTerminal/position/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/energyTerminal/pressesRequired` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/id` | `"AM01-safe-v1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/templateByNode/R0` | `"entry"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/templateByNode/R1` | `"hall-a"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/templateByNode/R2` | `"hall-b"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/templateByNode/O1` | `"optional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/templateByNode/A1` | `"boss-arena"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/transform` | `"identity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/fallback/useAfterFailedAttempts` | `20` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/validation/0` | `"connected-graph"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/1` | `"compatible-ports"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/2` | `"walkable-player-radius"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/3` | `"48-unit-safe-corridor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/4` | `"two-escape-directions-around-hazards"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/5` | `"safe-entry-and-door-opening"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/6` | `"reachable-resources-and-pickup-segments"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/7` | `"spawn-outside-reserved-corridor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/8` | `"spawn-distance-96-at-materialization"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/validation/9` | `"budget-and-finite-ids"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/roomEntryDelaySeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/spawnWarningSeconds` | `0.9` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/spawnMinimumPlayerDistance` | `96` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/generation/blockedSpawnRetrySeconds` | `0.25` | base-etapa1 | [BASE1](../../src/data/etapa1.json) |
| `/generation/doorsSealDuringWaves` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/roomReentryDoesNotRespawn` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/graphVariants/0` | `"optional-north"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/generation/graphVariants/1` | `"optional-south"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/regularBudgetBase` | `24` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/regularBudgetPerFloor` | `6` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/weakCost` | `1` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/mediumCost` | `3` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/strongCost` | `7` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/floor1Budget` | `30` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/floor1SimultaneousCap` | `18` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/rangedCap` | `12` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/areaControlCap` | `4` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/population/sameTypeCap` | `20` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/population/allowedEnemyIds/0` | `"E001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/allowedEnemyIds/1` | `"E002"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/waveDelaySeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R1/0/E001` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R1/0/E002` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R1/1/E001` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R1/1/E002` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R2/0/E001` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R2/0/E002` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R2/1/E001` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/R2/1/E002` | `3` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/O1/0/E001` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/O1/0/E002` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/O1/1/E001` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/population/encounters/O1/1/E002` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/id` | `"AM01"` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/name` | `"Saguão Esquecido"` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/affinity` | `"fisico"` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/wires/warningSeconds` | `1` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/wires/activeSeconds` | `0.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/wires/restSeconds` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/wires/damage` | `8` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/wires/maximumHitsPerActivation` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/wires/blocksMovement` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/temperatureEnabled` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/darknessEnabled` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/environment/maxMainHazardsPerNormalRoom` | `2` | concepcao-v0.1 | [PROC](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md) |
| `/environment/hints/0` | `"Os relógios pararam, mas o chão ainda tem pressa."` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/hints/1` | `"Onde todos chegavam, ninguém mais sai pela porta da frente."` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/environment/hints/2` | `"Traga atenção para o que ficou debaixo do tapete."` | concepcao-v0.1 | [AM01](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md) |
| `/enemyE002/id` | `"E002"` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/name` | `"Morcego de Duto"` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/affinity` | `"fisico"` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/health` | `18` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/damage` | `12` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/moveSpeed` | `125` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/armor` | `0` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/colliderRadius` | `8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/frame/width` | `48` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/enemyE002/frame/height` | `48` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/enemyE002/frame/pivot/x` | `24` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/enemyE002/frame/pivot/y` | `38` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/enemyE002/perception` | `260` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/lastSeenMemorySeconds` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/spawnWarningSeconds` | `0.9` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/attackTriggerDistance` | `128` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/telegraphSeconds` | `0.65` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/diveDistance` | `120` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/diveSeconds` | `0.35` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/landingRecoverySeconds` | `1` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/minimumGenericRecoverySeconds` | `0.5` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/additionalIntervalSeconds` | `0.45` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/homingAfterCommit` | `false` | concepcao-v0.1 | [E002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md) |
| `/enemyE002/contactDamage` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/maxHitsPerDive` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/0` | `"structural_wall"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/1` | `"locked_door"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/2` | `"column"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/3` | `"void"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/4` | `"arena_boundary"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/diveBlockedBy/5` | `"phaseable"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/0` | `"SPAWN_WARNING"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/1` | `"IDLE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/2` | `"APPROACH"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/3` | `"TELEGRAPH"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/4` | `"DIVE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/5` | `"LANDED"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/6` | `"REPOSITION"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/enemyE002/states/7` | `"DEAD"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/id` | `"B001"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/name` | `"Zelador das Chaves"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/floor` | `1` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/class` | `"intermediario"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/affinity` | `"fisico"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/health` | `400` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/referenceDamage` | `10` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/moveSpeed` | `82` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/colliderRadius` | `24` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/frame/width` | `128` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/boss/frame/height` | `128` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/boss/frame/pivot/x` | `64` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/boss/frame/pivot/y` | `106` | proposta-arte-t16 | [ART](../../design/arte/guia-etapa3.md) |
| `/boss/initialPosition/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/initialPosition/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/playerEntryPosition/x` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/playerEntryPosition/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/contactDamage` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/armorOutsideRecovery` | `10` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/armorDuringRecovery` | `0` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/vulnerabilityMultiplier` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/controlDurationFactor` | `0.25` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/controlImmunitySeconds` | `3` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phaseThresholdFraction` | `0.6` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phaseWarningSeconds` | `1.2` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase1Pattern/0` | `"A"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase1Pattern/1` | `"A"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase1Pattern/2` | `"B"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase2Pattern/0` | `"A"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase2Pattern/1` | `"B"` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/sequenceIntervalSeconds` | `2` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/phase2SequenceIntervalSeconds` | `1.8` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/recoverySeconds` | `1.2` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/pendingPhaseWaitsForRecovery` | `true` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/A/telegraphSeconds` | `0.9` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/A/executeSeconds` | `0.25` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/coneDegrees` | `120` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/range` | `96` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/damageMultiplier` | `1` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/A/maximumImpactHits` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/residualDurationSeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/residualPulseSeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/residualDamagePerPulse` | `2.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/armPinnedSeconds` | `1` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/A/noStructureHitPolicy` | `"same-duration-follow-through"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/A/approachTriggerDistance` | `112` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/telegraphSeconds` | `1` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/B/executeSeconds` | `0.1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoorCount` | `2` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/B/falseDoors/0/x` | `9` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/0/y` | `4` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/0/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/0/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/1/x` | `10` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/1/y` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/1/width` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoors/1/height` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoorLifetimeSeconds` | `1.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoorBlocksWalk` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoorBlocksAlliedShots` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/falseDoorBlocksTrueKey` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/projectileSpeed` | `220` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/projectileRadius` | `6` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/projectileRange` | `480` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/B/damageMultiplier` | `1.25` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/B/maximumHits` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/simultaneousCap` | `4` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reinforcement/lifetimeEligibleCap` | `8` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reinforcement/batches/0/thresholdFraction` | `0.85` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/batches/0/E001` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/batches/0/E002` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/batches/1/thresholdFraction` | `0.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/batches/1/E001` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/batches/1/E002` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/0/x` | `4.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/0/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/1/x` | `7.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/1/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/2/x` | `12.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/2/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/3/x` | `15.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/pockets/3/y` | `5.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/materializeDuring/0` | `"APPROACH"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/materializeDuring/1` | `"RECOVERY"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/materializeDuring/2` | `"WAIT"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/afterBudget` | `"no-more-summons"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reinforcement/retreatOnBossDefeat` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/0/id` | `"boss-supply-0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/0/position/x` | `3.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/0/position/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/0/unlockHealthFraction` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/0/capsules` | `12` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/supplies/1/id` | `"boss-supply-1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/1/position/x` | `16.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/1/position/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/1/unlockHealthFraction` | `0.35` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplies/1/capsules` | `12` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/capsules` | `1` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/coins` | `35` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/hearts` | `2` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/heartHealth` | `10` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/weaponChance` | `0.35` | concepcao-v0.1 | [B001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md) |
| `/boss/reward/relicEnabled` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/xpApplied` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/position/x` | `10.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/position/y` | `8.5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/0` | `"INTRO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/1` | `"APPROACH"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/2` | `"PREPARE_A"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/3` | `"SWING_A"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/4` | `"ARM_PINNED"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/5` | `"FOLLOW_THROUGH"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/6` | `"PREPARE_B"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/7` | `"THROW_B"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/8` | `"RECOVERY"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/9` | `"WAIT"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/10` | `"PHASE_TRANSITION"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/states/11` | `"DEAD"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/weakCoinValue` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/loot/coinPickupRadius` | `20` | base-etapa1 | [BASE1](../../src/data/etapa1.json) |
| `/loot/coinLifetimeActiveSeconds` | `30` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/loot/coinWarningSeconds` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/bossCoinAsSinglePickup` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/0` | `"CABINE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/1` | `"PAUSA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/2` | `"SAQUE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/3` | `"RETORNO"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/4` | `"MORTE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/freezeIn/5` | `"FIM_FATIA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/capsulePoolPolicy` | `"inherit-stage2-grow-no-eviction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/moneyMaximum` | `9007199254740991` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/acquisition/rarity` | `"comum"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/acquisition/upgradeLevel` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/acquisition/affixes` | `[]` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/acquisition/foundReserveFraction` | `0.25` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/loot/acquisition/purchasedReserve` | `0` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/loot/bossRewardId` | `"runId-floor-boss-survived"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/floorSettlementId` | `"runId-floor-settlement"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/loot/survivorRewardRequiresAliveSameStep` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/loot/cleanupBossOwnedProjectiles` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/loot/retiredAddsGiveLoot` | `false` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/cabin/merchant` | `"O Ascensorista"` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/tabs/0` | `"preparar"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/tabs/1` | `"comprar"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/tabs/2` | `"vender"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/initialCoins` | `40` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/cabin/visitId` | `"runId-preparingFloor-visitIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/stockWeaponOffers` | `4` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/guaranteedPhysicalOffers` | `1` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/rarityFactorCommon` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/weaponBasePrices/W001` | `45` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/cabin/weaponBasePrices/W002` | `65` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/cabin/weaponBasePrices/W003` | `70` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/cabin/weaponIntroductions/W001` | `1` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/cabin/weaponIntroductions/W002` | `1` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/cabin/weaponIntroductions/W003` | `2` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/cabin/priceFloorDivisor` | `25` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/weaponPaidUpgradeSurcharge` | `0.25` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/buyRounding` | `"ceil"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/sellRounding` | `"floor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/salePaidFraction` | `0.3` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/saleFoundFraction` | `0.3` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/salePaidUpgradeFraction` | `0.1` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/ammoPackages/quantityPerVisit` | `2` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/ammoPackages/charges` | `18` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/ammoPackages/basePrice` | `18` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/ammoPackages/floorDivisor` | `20` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/ammoPackages/requireFullReserveSpace` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/ammoPackages/delivery` | `"active-reserve-atomic"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/flasks/quantityPerVisit` | `2` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/flasks/basePrice` | `25` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/flasks/floorDivisor` | `25` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/flasks/flasksPerPurchase` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/bandage/usesPerVisit` | `1` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/bandage/health` | `35` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/bandage/basePrice` | `20` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/bandage/floorDivisor` | `25` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/refresh/usesPerVisit` | `1` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/refresh/basePrice` | `20` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/refresh/floorDivisor` | `20` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/refresh/refreshesConsumables` | `false` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/replacementDestination` | `"cabin-floor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/chargeOnlyOnConfirmedReplacement` | `true` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/boughtWeaponMagazine` | `"full"` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/cabin/weaponOffersMayRepeatDefinition` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/weaponRefreshGeneratesNewOfferIds` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/refundOnCancel` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/hintBeforePurchase` | `true` | concepcao-v0.1 | [HINT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/13_enigmas_e_comerciante.md) |
| `/cabin/hintChangesAfterPurchase` | `false` | concepcao-v0.1 | [HINT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/13_enigmas_e_comerciante.md) |
| `/cabin/riskResponse` | `"healing-and-safe-route-no-required-gear"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/cabin/discardedItemsRemainUntilDeparture` | `true` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/departureSummaryRequired` | `true` | tarefa-do-gerente | [T15](../../equipe/tarefas/etapa3.md) |
| `/cabin/reloadUsesOwnedReserve` | `true` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/cabin/damageEnabled` | `false` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/cabin/spawnEnabled` | `false` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/cabin/freeAmmoRestore` | `false` | concepcao-v0.1 | [SHOP](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md) |
| `/score/version` | `"etapa3-score-v1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/score/label` | `"neste dispositivo"` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/weak` | `10` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/medium` | `30` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/strong` | `80` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/bossBasePerFloor` | `200` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/bossClassFactors/intermediario` | `1` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/bossClassFactors/dificil` | `1.5` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/bossClassFactors/soberano` | `2` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/floorBasePerFloor` | `100` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/noDamageBonusFraction` | `0.2` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/optionalPerFloor` | `50` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/comboIncrement` | `0.1` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/comboCap` | `10` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/comboTimeoutSeconds` | `4` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/firstKillStack` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/score/bossScoreCommit` | `"validated-boss-death"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/score/floorBonusCommit` | `"return-settlement"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/score/noDamageBonusScope/0` | `"boss-base"` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/noDamageBonusScope/1` | `"floor-settlement"` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/maximum` | `9007199254740991` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/accuracyUnit` | `"activations-with-at-least-one-hit"` | concepcao-v0.1 | [SCORE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md) |
| `/score/deathDamageHistorySeconds` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/schemaVersion` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/contentVersion` | `"etapa3-v1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/storage` | `"localStorage"` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/keys/profile` | `"ultimoAndar.profile.v1"` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/keys/run` | `"ultimoAndar.run.v1"` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/keys/backup` | `"ultimoAndar.backup.v1"` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/keys/staging` | `"ultimoAndar.staging.v1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/keys/terminal` | `"ultimoAndar.terminal.v1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/runMaxBytes` | `2097152` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/profileMaxBytes` | `204800` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/byteMeasure` | `"utf8-envelope-including-checksum"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/checksum` | `"fnv1a32-canonical-json"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/checksumIsAntiCheat` | `false` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/periodicCombatSeconds` | `5` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/dirtyMinimumFlushSeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/maximumDirtyCombatRollbackSeconds` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/dirtyEvents/0` | `"weapon-activation"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/dirtyEvents/1` | `"damage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/0` | `"economic-commit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/1` | `"state-transition"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/2` | `"player-death"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/3` | `"boss-phase-change"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/4` | `"crate-open"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/5` | `"pickup"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/6` | `"room-objective-complete"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/7` | `"eligible-death"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/8` | `"suspend"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/immediateEvents/9` | `"tab-hidden"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/grouping` | `"one-full-candidate-per-step"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/commitAuthority` | `"active-run-key"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/stagingRecovery` | `"never-promote-uncommitted"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/backupPolicy` | `"previous-valid-committed-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/revisionStart` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/revisionIncrement` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/transactionIdScope` | `"attempt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/repeatTransactionPolicy` | `"same-id-same-body-return-original-result"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/staleRevisionPolicy` | `"reject-and-reload-committed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/terminalWriteOrder/0` | `"terminal-marker"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/terminalWriteOrder/1` | `"active-terminal-run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/terminalWriteOrder/2` | `"terminal-backup"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/terminalWriteOrder/3` | `"profile-summary"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/writeFailurePolicy` | `"pause-preserve-active-no-success-ack"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/onCorruption` | `"valid-backup-unless-terminal-else-menu-warning"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileHistoryLimit` | `20` | concepcao-v0.1 | [SAVE](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md) |
| `/persistence/terminalHistoryLimit` | `20` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/rooms` | `10` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/enemies` | `64` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/projectiles` | `256` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/capsules` | `512` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/coins` | `512` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/hearts` | `512` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/weapons` | `64` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/transactions` | `2048` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/damageHistory` | `256` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/identifierLength` | `128` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/limits/summaryTextLength` | `512` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/0` | `"schemaVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/1` | `"contentVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/2` | `"scoreVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/3` | `"runId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/4` | `"revision"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/5` | `"status"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/6` | `"payload"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedEnvelopeFields/7` | `"checksum"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/0` | `"mode"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/1` | `"rootSeed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/2` | `"rngStates"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/3` | `"floor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/4` | `"cycle"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/5` | `"flowState"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/6` | `"previousState"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/7` | `"paused"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/8` | `"tick"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/9` | `"simulationTime"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/10` | `"activeCombatTime"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/11` | `"player"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/12` | `"weaponInstances"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/13` | `"slots"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/14` | `"activeSlot"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/15` | `"map"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/16` | `"activeRoomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/17` | `"roomStates"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/18` | `"encounters"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/19` | `"enemies"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/20` | `"boss"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/21` | `"projectiles"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/22` | `"hazards"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/23` | `"pickups"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/24` | `"crates"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/25` | `"weaponContainer"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/26` | `"cabinVisit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/27` | `"nextFloorPlan"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/28` | `"coins"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/29` | `"transactions"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/30` | `"rewardLedger"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/31` | `"score"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/32` | `"stats"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/33` | `"damageHistory"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/34` | `"idCounters"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/35` | `"pendingTransition"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPayloadFields/36` | `"lootUnlockAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/0` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/1` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/2` | `"health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/3` | `"shield"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/4` | `"aim"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/5` | `"move"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/6` | `"dashCharges"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/7` | `"dashRechargeAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/8` | `"dash"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/9` | `"protectionUntil"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/10` | `"healing"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/11` | `"flasks"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedPlayerFields/12` | `"alive"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/1` | `"definitionId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/2` | `"family"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/3` | `"element"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/4` | `"rarity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/5` | `"upgradeLevel"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/6` | `"affixes"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/7` | `"magazine"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/8` | `"reserve"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/9` | `"nextActivationAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/10` | `"location"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/11` | `"acquisitionOrigin"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/12` | `"priceActuallyPaid"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/allowedWeaponFields/13` | `"paidUpgradeCost"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/0` | `"DOM"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/1` | `"PhaserObjects"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/2` | `"textures"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/3` | `"audio"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/4` | `"functions"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/5` | `"arbitraryConfigOverrides"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/6` | `"skills"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/7` | `"xpProgression"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/8` | `"equipment"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/9` | `"relics"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/10` | `"stash"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/excludedPayloadFields/11` | `"exportImport"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/inactiveRooms` | `"persistent-cleared-state-and-pickup-clocks"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/runtimeOverflowPolicy` | `"reject-save-not-delete-eligible-loot"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/incompatibleContentPolicy` | `"refuse-continue-preserve-backup-offer-new"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/maximumPassiveRollbackSeconds` | `5` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/restoreInputPolicy` | `"clear-held-input-comparison-and-heal-request-buffer"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/0` | `"schemaVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/1` | `"settings"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/2` | `"knownCatalogIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/3` | `"recordsByModeAndVersion"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/4` | `"recentRuns"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/5` | `"aggregateStats"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/6` | `"seenHints"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/profileAllowedFields/7` | `"unlockedCosmetics"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/1` | `"definitionId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/2` | `"roomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/3` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/4` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/5` | `"health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/6` | `"state"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/7` | `"stateEnteredAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/8` | `"stateUntil"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/9` | `"lastSeenPosition"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/10` | `"lastSeenAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/11` | `"committedOrigin"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/12` | `"committedTarget"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/13` | `"committedDirection"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/14` | `"attackId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/15` | `"attackHitPlayer"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/16` | `"alive"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/17` | `"eligible"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/enemy/18` | `"rewarded"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/1` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/2` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/3` | `"health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/4` | `"state"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/5` | `"stateEnteredAt"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/6` | `"stateUntil"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/7` | `"phase"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/8` | `"pendingPhase"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/9` | `"lastAttack"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/10` | `"patternIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/11` | `"committedOrigin"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/12` | `"committedTarget"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/13` | `"committedDirection"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/14` | `"attackId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/15` | `"hitIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/16` | `"reinforcementsIssued"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/17` | `"reinforcementsPending"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/18` | `"reinforcementsAlive"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/19` | `"rewardCommitted"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/20` | `"defeatedForStats"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/21` | `"falseDoorIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/boss/22` | `"residualIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/1` | `"roomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/2` | `"ownerId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/3` | `"ownerTeam"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/4` | `"activationId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/5` | `"weaponId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/6` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/7` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/8` | `"previousX"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/9` | `"previousY"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/10` | `"angleDegrees"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/11` | `"speed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/12` | `"radius"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/13` | `"damage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/14` | `"critical"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/15` | `"travelled"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/16` | `"range"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/17` | `"hitTargetIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/18` | `"remainingDistinctTargets"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/projectile/19` | `"alive"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/1` | `"roomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/2` | `"kind"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/3` | `"sourceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/4` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/5` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/6` | `"value"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/7` | `"createdAtActiveTime"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/8` | `"ageTicks"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/9` | `"lifetimeTicks"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/10` | `"collected"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/11` | `"expired"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/pickup/12` | `"eligibleFromTick"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/0` | `"instanceId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/1` | `"roomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/2` | `"x"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/3` | `"y"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/4` | `"capsules"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/5` | `"unlocked"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/6` | `"opened"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/7` | `"unlockHealthFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/crate/8` | `"spawnedCapsuleIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/0` | `"roomId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/1` | `"templateId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/2` | `"transform"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/3` | `"visited"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/4` | `"objective"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/5` | `"objectiveComplete"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/6` | `"waveIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/7` | `"waveStatus"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/8` | `"emissions"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/9` | `"remainingBudget"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/10` | `"doorsLocked"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/11` | `"clearCommitted"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/12` | `"wireStates"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/13` | `"pickupIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/14` | `"crateIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/room/15` | `"weaponContainerOpened"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/0` | `"visitId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/1` | `"preparingFloor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/2` | `"visitIndex"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/3` | `"environmentId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/4` | `"hintId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/5` | `"hintShown"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/6` | `"stock"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/7` | `"purchasedOfferIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/8` | `"consumablesRemaining"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/9` | `"refreshUsed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/10` | `"discardedWeaponIds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/11` | `"readOnly"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/visit/12` | `"nextFloorPlanId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/0` | `"id"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/1` | `"kind"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/2` | `"expectedRevision"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/3` | `"appliedRevision"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/4` | `"requestDigest"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/5` | `"effects"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/persistence/recordFields/transaction/6` | `"result"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/preparingFloor` | `2` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/exitState` | `"FIM_FATIA"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/generateFloor2` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/generateB002` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/purchasesEnabledInCabin2` | `false` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/markStatus` | `"completed-slice"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/highestAttemptedFloor` | `1` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/message` | `"Fim da fatia jogável: andar 1 concluído."` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/sliceEnd/summaryCommittedOnce` | `true` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/policy` | `"longest-json-pointer-prefix"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/defaultStatus` | `"proposta-etapa3"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/defaultSource` | `"design/etapa3/spec-ciclo.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/T15/file` | `"equipe/tarefas/etapa3.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/T15/section` | `"T15; T18; T19; T20; contexto comum"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/T15/status` | `"tarefa-do-gerente"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/FLOW/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/FLOW/section` | `"Estados; Saque e retorno; Morte; Pausa"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/FLOW/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SHOP/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/06_elevador_loja_e_bau.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SHOP/section` | `"Serviços por visita; Informação antecipada; Antiexploração"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SHOP/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/PROC/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/07_procedural_ambientes_e_hordas.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/PROC/section` | `"Determinismo; mapa; orçamento; perigos; reforços"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/PROC/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DIFF/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/08_dificuldade_e_balanceamento.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DIFF/section` | `"Classes; curvas candidatas; limites de qualidade"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DIFF/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SAVE/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/10_persistencia_local.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SAVE/section` | `"Escopo; Perfil; Tentativa suspensa; Consistência"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SAVE/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SCORE/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/11_pontuacao_e_estatisticas.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SCORE/section` | `"Regra candidata; Anti-fazenda; Perfil"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/SCORE/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/HINT/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/13_enigmas_e_comerciante.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/HINT/section` | `"Roteiro; Regras"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/HINT/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/LOOT/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/LOOT/section` | `"Munição; Caixas; Elegibilidade; Loot adicional"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/LOOT/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/AM01/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/ambientes/am01.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/AM01/section` | `"Perigo; Procedural; Preparação; Três enigmas"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/AM01/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/B001/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/bosses/b001.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/B001/section` | `"Arena; ataques; fases; parâmetros; reforços; suprimento; recompensas"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/B001/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/E002/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/inimigos/fraco/e002.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/E002/section` | `"Parâmetros; máquina; antecipação; recompensa"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/E002/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ENEMIES/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/catalogos/02_inimigos.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ENEMIES/section` | `"E001; E002; introduções"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ENEMIES/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W001/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W001/section` | `"Preço-base; Aquisição"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W001/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W002/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W002/section` | `"Preço-base; Aquisição"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W002/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W003/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W003/section` | `"Preço-base; Aquisição"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/W003/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/P07/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/P07/section` | `"Atributos iniciais"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/P07/status` | `"concepcao-v0.1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE1/file` | `"src/data/etapa1.json"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE1/section` | `"player; weapons; aim; combat"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE1/status` | `"base-etapa1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE2/file` | `"src/data/etapa2.json"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE2/section` | `"instâncias; interação; loot; D-019"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASE2/status` | `"base-etapa2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASESPEC/file` | `"design/etapa2/spec-sobrevivencia.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASESPEC/section` | `"regras herdadas"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/BASESPEC/status` | `"base-etapa2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ART/file` | `"design/arte/guia-etapa3.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ART/section` | `"Contrato inicial comunicado ao gerente"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/ART/status` | `"proposta-arte-t16"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/RNG/file` | `"src/game/core/rng.ts"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/RNG/section` | `"Mulberry32 existente"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/RNG/status` | `"base-implementada"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DECISIONS/file` | `"equipe/decisoes.md"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DECISIONS/section` | `"D-019 e D-020"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/sources/DECISIONS/status` | `"decisao-do-gerente"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/0/source` | `"T15"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/0/paths/0` | `"/stage/id"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/0/paths/1` | `"/stage/playableFloors"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/0/paths/2` | `"/stage/environmentId"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/source` | `"FLOW"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/0` | `"/flow/states/0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/1` | `"/flow/states/1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/2` | `"/flow/states/2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/3` | `"/flow/states/3"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/4` | `"/flow/states/4"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/5` | `"/flow/states/5"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/6` | `"/flow/states/6"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/7` | `"/flow/states/7"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/8` | `"/flow/oneTransitionAtATime"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/9` | `"/flow/deathPriority"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/10` | `"/flow/resumeCountdownSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/11` | `"/flow/lootDelaySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/12` | `"/loot/survivorRewardRequiresAliveSameStep"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/13` | `"/loot/cleanupBossOwnedProjectiles"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/14` | `"/loot/retiredAddsGiveLoot"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/source` | `"PROC"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/0` | `"/random/streams/0"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/1` | `"/random/streams/1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/2` | `"/random/streams/2"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/3` | `"/random/streams/3"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/4` | `"/random/streams/4"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/5` | `"/random/persistAllStates"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/6` | `"/generation/maxAttempts"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/7` | `"/generation/minimumSafeWidth"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/8` | `"/generation/roomCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/9` | `"/generation/fallback/useAfterFailedAttempts"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/10` | `"/generation/spawnWarningSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/11` | `"/generation/spawnMinimumPlayerDistance"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/12` | `"/population/regularBudgetBase"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/13` | `"/population/regularBudgetPerFloor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/14` | `"/population/weakCost"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/15` | `"/population/mediumCost"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/3/source` | `"BASE1"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/3/paths/0` | `"/generation/tileSize"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/3/paths/1` | `"/generation/blockedSpawnRetrySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/3/paths/2` | `"/loot/coinPickupRadius"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/4/source` | `"LOOT"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/4/paths/0` | `"/generation/routeCrateCapsules"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/4/paths/1` | `"/generation/weaponContainer/weaponCount"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/4/paths/2` | `"/loot/weakCoinValue"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/4/paths/3` | `"/loot/coinLifetimeActiveSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/source` | `"AM01"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/0` | `"/environment/id"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/1` | `"/environment/name"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/2` | `"/environment/affinity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/3` | `"/environment/wires/warningSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/4` | `"/environment/wires/damage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/5/paths/5` | `"/environment/hints"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/source` | `"E002"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/0` | `"/enemyE002/id"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/1` | `"/enemyE002/name"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/2` | `"/enemyE002/affinity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/3` | `"/enemyE002/health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/4` | `"/enemyE002/damage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/5` | `"/enemyE002/moveSpeed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/6` | `"/enemyE002/armor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/7` | `"/enemyE002/perception"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/8` | `"/enemyE002/spawnWarningSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/9` | `"/enemyE002/telegraphSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/10` | `"/enemyE002/diveDistance"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/11` | `"/enemyE002/landingRecoverySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/12` | `"/enemyE002/minimumGenericRecoverySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/13` | `"/enemyE002/additionalIntervalSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/14` | `"/enemyE002/homingAfterCommit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/6/paths/15` | `"/population/sameTypeCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/7/source` | `"ART"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/7/paths/0` | `"/enemyE002/frame"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/7/paths/1` | `"/boss/frame"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/7/paths/2` | `"/generation/doorClearOpening"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/7/paths/3` | `"/generation/doorFrameSpan"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/source` | `"B001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/0` | `"/boss/id"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/1` | `"/boss/name"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/2` | `"/boss/floor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/3` | `"/boss/class"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/4` | `"/boss/affinity"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/5` | `"/boss/health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/6` | `"/boss/referenceDamage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/7` | `"/boss/moveSpeed"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/8` | `"/boss/armorOutsideRecovery"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/9` | `"/boss/armorDuringRecovery"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/10` | `"/boss/controlDurationFactor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/11` | `"/boss/controlImmunitySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/12` | `"/boss/phaseThresholdFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/13` | `"/boss/phaseWarningSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/14` | `"/boss/phase1Pattern"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/15` | `"/boss/phase2Pattern"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/16` | `"/boss/sequenceIntervalSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/17` | `"/boss/recoverySeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/18` | `"/boss/pendingPhaseWaitsForRecovery"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/19` | `"/boss/A/telegraphSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/20` | `"/boss/A/damageMultiplier"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/21` | `"/boss/A/armPinnedSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/22` | `"/boss/B/telegraphSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/23` | `"/boss/B/falseDoorCount"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/24` | `"/boss/B/damageMultiplier"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/25` | `"/boss/reinforcement/simultaneousCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/26` | `"/boss/reinforcement/lifetimeEligibleCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/27` | `"/boss/supplies/0/capsules"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/28` | `"/boss/supplies/1/capsules"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/29` | `"/boss/reward/capsules"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/30` | `"/boss/reward/coins"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/31` | `"/boss/reward/hearts"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/32` | `"/boss/reward/heartHealth"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/8/paths/33` | `"/boss/reward/weaponChance"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/source` | `"SHOP"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/0` | `"/cabin/merchant"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/1` | `"/cabin/stockWeaponOffers"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/2` | `"/cabin/guaranteedPhysicalOffers"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/3` | `"/cabin/priceFloorDivisor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/4` | `"/cabin/weaponPaidUpgradeSurcharge"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/5` | `"/cabin/salePaidFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/6` | `"/cabin/saleFoundFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/7` | `"/cabin/salePaidUpgradeFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/8` | `"/cabin/ammoPackages/quantityPerVisit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/9` | `"/cabin/ammoPackages/charges"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/10` | `"/cabin/ammoPackages/basePrice"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/11` | `"/cabin/ammoPackages/floorDivisor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/12` | `"/cabin/flasks/quantityPerVisit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/13` | `"/cabin/flasks/basePrice"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/14` | `"/cabin/flasks/floorDivisor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/15` | `"/cabin/bandage/usesPerVisit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/16` | `"/cabin/bandage/health"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/17` | `"/cabin/bandage/basePrice"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/18` | `"/cabin/bandage/floorDivisor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/19` | `"/cabin/refresh/usesPerVisit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/20` | `"/cabin/refresh/basePrice"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/21` | `"/cabin/refresh/floorDivisor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/22` | `"/cabin/refresh/refreshesConsumables"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/23` | `"/cabin/chargeOnlyOnConfirmedReplacement"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/24` | `"/cabin/discardedItemsRemainUntilDeparture"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/25` | `"/cabin/reloadUsesOwnedReserve"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/9/paths/26` | `"/cabin/freeAmmoRestore"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/10/source` | `"HINT"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/10/paths/0` | `"/cabin/hintBeforePurchase"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/10/paths/1` | `"/cabin/hintChangesAfterPurchase"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/11/source` | `"P07"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/11/paths/0` | `"/cabin/initialCoins"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/source` | `"W001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/paths/0` | `"/cabin/weaponBasePrices/W001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/paths/1` | `"/cabin/weaponIntroductions/W001"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/paths/2` | `"/loot/acquisition/purchasedReserve"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/paths/3` | `"/cabin/boughtWeaponMagazine"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/13/source` | `"W002"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/13/paths/0` | `"/cabin/weaponBasePrices/W002"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/13/paths/1` | `"/cabin/weaponIntroductions/W002"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/14/source` | `"W003"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/14/paths/0` | `"/cabin/weaponBasePrices/W003"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/14/paths/1` | `"/cabin/weaponIntroductions/W003"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/source` | `"SCORE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/0` | `"/score/label"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/1` | `"/score/weak"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/2` | `"/score/medium"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/3` | `"/score/strong"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/4` | `"/score/bossBasePerFloor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/5` | `"/score/bossClassFactors"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/6` | `"/score/floorBasePerFloor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/7` | `"/score/noDamageBonusFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/8` | `"/score/optionalPerFloor"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/9` | `"/score/comboIncrement"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/10` | `"/score/comboCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/11` | `"/score/comboTimeoutSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/12` | `"/score/noDamageBonusScope"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/13` | `"/score/maximum"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/15/paths/14` | `"/score/accuracyUnit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/source` | `"SAVE"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/0` | `"/persistence/storage"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/1` | `"/persistence/keys/profile"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/2` | `"/persistence/keys/run"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/3` | `"/persistence/keys/backup"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/4` | `"/persistence/runMaxBytes"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/5` | `"/persistence/profileMaxBytes"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/6` | `"/persistence/periodicCombatSeconds"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/7` | `"/persistence/checksumIsAntiCheat"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/16/paths/8` | `"/persistence/profileHistoryLimit"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/0/paths/3` | `"/cabin/departureSummaryRequired"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/15` | `"/cabin/damageEnabled"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/1/paths/16` | `"/cabin/spawnEnabled"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/16` | `"/population/strongCost"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/17` | `"/population/rangedCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/18` | `"/population/areaControlCap"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/2/paths/19` | `"/environment/maxMainHazardsPerNormalRoom"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/provenance/assignments/12/paths/4` | `"/loot/acquisition/foundReserveFraction"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/radii/0` | `24` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/radii/1` | `40` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/0` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/1` | `60` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/2` | `120` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/3` | `180` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/4` | `240` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/anglesDegrees/5` | `300` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/supplyScatter/collectionEligible` | `"next-simulation-step"` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterRadius` | `24` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterAnglesDegrees/0` | `0` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterAnglesDegrees/1` | `60` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterAnglesDegrees/2` | `120` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterAnglesDegrees/3` | `180` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |
| `/boss/reward/scatterAnglesDegrees/4` | `240` | proposta-etapa3 | [design/etapa3/spec-ciclo.md](#composição-unidades-e-fronteiras) |

## Relatório de entrega — T15

Entregue:

- Máquina do ciclo e bloqueios por estado, pausa/sobrevivência/SAQUE/retorno/morte/fim da fatia.
- Fluxos de seed, grafo e catálogo modular AM01, portas, corredores, reserva, objetivos e orçamento regular 30 em 12/12/6.
- E002 e B001 completos: FSM, áreas, tempos, danos, fases, quatro colunas, reforços4/8, caixas100%/35%, loot e validação da vitória.
- Moedas, cabine/estoque/enigma, fórmulas e transações econômicas; score local.
- Contrato de persistência com whitelists, revisões, staging/backup/terminal, orçamento2 MiB e200 KiB, checkpoints1/5 s e janela de perda aceita.
- Doze conflitos/recortes com propostas; encerramento na saída da cabine2 sem mapa/B002.

Verificado (o que foi executado e resultados):

- Leitura de AGENTS.md, ficha GAME_DESIGNER, tarefa/decisões e todas as fontes citadas, dados e spec das etapas anteriores; guia de arte T16 conferido com a orientação do gerente.
- node --version: v24.18.0.
- Validador em memória via PowerShell: variável etapa3Validation enviada por stdin para node --input-type=module; JSON.parse, node:assert/strict, leituras das entregas e das bases. Sem instalar dependências ou escrever testes fora do escopo.
- Resultado final: JSON válido, 1.226 folhas com valor/estado/origem correspondentes no spec, 185 atribuídas às fontes e1.041 proposta-etapa3 (incluindo metadados); prefixos, fontes e links válidos.
- Geometria estática: dois lados do grafo, sete variantes template/transformação compondo32 layouts autorais; piso conectado, anchors de porta acessíveis, corredores reservados, candidatos de spawn e referências da reserva coerentes.
- População:30 pontos =15 E001+15 E002, ondas até6 e teto18; fases do boss em240 HP, caixa tardia em140 HP, reforços4/8 e fórmulas de dano/espera consistentes.
- Recursos:54 verificações de espalhamento da rota nas variantes,24 pontos de caixas do boss e5 slots seguros de recompensa; pockets de reforço fora do anel reservado.
- Preços de compra/venda e serviços conferem com a tabela; ciclo comprar/vender perde valor; bônus sem dano em f1=60; limites2 MiB/200 KiB, clocks1/5 e whitelists sem duplicatas.
- git diff --name-only -- src/data/etapa1.json src/data/etapa2.json design/etapa2/spec-sobrevivencia.md: sem alterações.
- Mensagens Orca de aceitação recebidas/incorporadas e checkpoints lidos após validação. A conferência é de dados/contrato: não foi executado o gerador de T18 em mil seeds, o combate real, restauração do jogo, localStorage com falhas, build, testes unitários do jogo ou Playwright.

Arquivos alterados:

- design/etapa3/spec-ciclo.md.
- design/etapa3/contradicoes.md.
- src/data/etapa3.json.

Pendências / bloqueios:

- Sem bloqueio para entregar T15.
- T18/T19 implementam gerador, combate, economia e round-trip de snapshot; T20 integra UI/armazenamento; T21 executa aceites/regressões; T22 mede desempenho e tamanho real.
- Valores sem origem, desenho das áreas e composição dos ataques são propostas para playtest, sem promessa de equilíbrio ou taxa de vitória.
- A janela de checkpoint aceita pelo gerente é explícita: até1 s de tiro/dano e até5 s passivos; restaurar revisão confirmada, sem alegar preservação de quadro nunca salvo.
- Registro formal das novas decisões pertence ao gerente; o especialista não alterou equipe/decisoes.md.

Consumo medido: indisponível para tokens, custo e duração total; nenhuma estimativa monetária foi apresentada como medição.

