# Etapa 2 — contrato de sobrevivência

T08 / GAME_DESIGNER. Estado geral: **proposta-etapa2**. As fontes de concepção definem os requisitos; valores de fixture, convenções e preenchimentos sem fonte continuam propostas para o gerente. Este documento não registra decisões em nome do proprietário.

[etapa2.json](../../src/data/etapa2.json) é a fonte dos parâmetros novos. [etapa1.json](../../src/data/etapa1.json) continua fornecendo combate, atributos, assinaturas, arena e ondas herdadas; não foi alterado nesta tarefa. O [spec de combate](../etapa1/spec-combate.md) vale onde este documento não declarar uma substituição. Conflitos e seus encaminhamentos estão em [contradicoes.md](contradicoes.md).

## Composição e escopo

Não aplicar um merge genérico dos dois JSONs. Carregar a configuração base e depois:
1. Conservar movimento, dash, dano, cura, capacidades/cadência das armas, IA, geometria e ondas da Etapa 1.
2. Inicializar inventário e armas no chão exclusivamente com inventory/arena da Etapa 2. O labLoadout da Etapa 1 não determina o início normal desta etapa.
3. Usar regras capsules/hearts/supplies/interaction/comparison/lifecycle da Etapa 2.
4. Aplicar a proposta D-014 de shotOrigin para mira e emissão nesta etapa; o fallback antigo de 16 não é uma alternativa silenciosa.
5. Manter o modo de regressão da Etapa 1 disponível como fixture explícita. Não mudar os nomes já públicos de estado, eventos ou gancho QA; o mapeamento tipado é entrega de T11.

A arena é uma fixture de sobrevivência, sem avanço de andar. Não há moedas, ímã, loot aleatório de arma, loja, baú, boss, mapa procedural, tutorial ou persistência de partida. O início normal usa só W001. O laboratório com três armas pode ser escolhido apenas antes de um reinício completo, nunca como toggle que concede armas durante a tentativa.

Unidades: distâncias em unidades lógicas, tempos em segundos de simulação, probabilidades em [0,1], ângulos em graus. Somente arena.groundWeapons[*].position e arena.supplyCrates[*].position usam tiles, como a geometria base; multiplicar por 32 uma vez. Raio manual 32, coleta 20, espalhamento 24 e offsets de cano já são unidades de mundo.

## Instância de arma

Existe um único registro autoritativo por instanceId, válido por toda a tentativa. Pool de renderização não é identidade. definitionId seleciona os números da ficha em etapa1.json; mover uma arma não materializa outra definição nem reaplica os valores de aquisição.

| Campo | Tipo / domínio | Regra |
|---|---|---|
| instanceId | string não vazia, única na tentativa | Imutável; não reutilizar ID de uma arma largada. |
| definitionId | W001, W002 ou W003 | Imutável; mais de uma instância da mesma definição é permitida. |
| family | pistola, revolver, escopeta | Metadado da definição. |
| element | fisico | Metadado da definição base nesta fatia. |
| rarity | comum | Fixture proposta, sem sorteio de raridade nesta etapa. |
| upgradeLevel | inteiro, fixture 0 | O catálogo admite 0–10; nenhum aprimoramento é aplicado nesta etapa. |
| affixes | lista, fixture vazia | Comum tem zero afixos; preservar o conteúdo do registro ao transferir. Não implementar efeitos novos de afixos. |
| magazine | inteiro de 0 à capacidade | É estado da instância, nunca obtido do sprite ou template ao recolher. |
| reserve | inteiro de 0 à capacidade | Mesmo princípio; cápsula só altera a reserva da ativa. |
| nextActivationAt | tempo absoluto de simulação | Nova instância usa defaultNextActivationAt=0 e já pode atirar; preservar valor atual ao trocar/largar. Espera da cadência continua no chão e em arma inativa. |
| location | {kind:slot, slotIndex} ou {kind:ground, position} | Uma única localização. slotIndex é 0, 1 ou 2; HUD exibe teclas 1, 2, 3. |

O inventário tem três referências para IDs ou null. Uma referência de chão identifica a mesma instância, sem cópia dos seus contadores. Não pode haver o mesmo ID no chão e em um espaço, nem em dois espaços. O registro só muda de local em uma transação. Itens de arma no chão não expiram nesta proposta.

Campos imutáveis podem ser normalizados a partir da definição uma única vez, na criação; validar consistência ao ler. Afixos de fixtures QA podem ser dados opacos para testar preservação, sem aplicar efeitos: não apagar nem rerrolar na transferência. Na tentativa normal, só se geram listas vazias. Instância externa inválida deve ser rejeitada, sem normalizar sua munição para cheia.

### Valores das três definições

Números herdados, sem afixos, aprimoramento ou multiplicador novo. O dano W002 é primário, com a segunda passagem descrita à parte. Nenhuma comparação deve condensar isso em um único DPS.

| Definição | Família | Raridade / aprimoramento / afixos | Dano | Intervalo | Custo | Carregador | Reserva máx. | Recarga | Alcance | Assinatura |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| W001 | pistola | comum / 0 / [] | 20 | 0,30 | 1 | 12 | 120 | 1,1 | 420 | 1 impacto |
| W002 | revolver | comum / 0 / [] | 48 primário | 0,80 | 1 | 6 | 72 | 1,5 | 450 | até 2 alvos distintos; segundo 60% = 28,8 |
| W003 | escopeta | comum / 0 / [] | 54 total | 0,95 | 1 | 6 | 54 | 1,6 | 180 | 6 × 9, leque 50° |

Fontes: [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md), [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md), [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md), [catálogo](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) e D-009/D-010 em [decisões](../../equipe/decisoes.md). Concepção fornece as raridades possíveis, não obriga raridade comum em toda aquisição; a fixture fixa é proposta C-02.

### Início e ocupação

labLoadout=false por padrão: start-w001 no espaço 0, carregador 12/reserva 48; espaços 1 e 2 vazios. Ativa é a do espaço 0. As armas W002 e W003 começam no chão com os valores parciais da arena. Valores iniciais de vida, dash e frascos vêm da base/P07.

labLoadout=true é fixture explícita de QA: três instâncias lab-w001/lab-w002/lab-w003, com 12/48, 6/18 e 6/13, respectivamente; conservar as duas armas do chão com IDs distintos. Isso permite testar quarta e quinta instâncias sem inventar outra definição. Não aplicar o flag a uma tentativa já iniciada.

Selecionar espaço vazio não muda ativa, não cria arma e não dá carga. Rolagem percorre apenas espaços ocupados e mantém seleção se só houver um. Toda arma usa seu próprio cooldown. Uma arma vazia continua selecionável se ocupar espaço.

## Interação manual e comparação

Cápsula e coração são automáticos; E só considera arma no chão e caixa fechada. Candidatos devem estar a distância <=32 dos pés e ter segmento de interação livre dos pickupBlockTags da base, inclusive phaseable e fosso. Caixa aberta não é candidata.

Ordenar por distância euclidiana crescente; se distância idêntica, arma antes de caixa; depois ID estável em ordem lexicográfica. Não dar preferência a uma arma distante sobre uma caixa mais próxima. Exibir um único alvo ativo. Ao abrir comparação, travar alvo e espaço selecionado.

### Transação com espaço livre

Na borda de pressão válida de E, recolher para o espaço vazio de menor índice e equipar a arma nova. A arma anterior permanece no seu espaço. Preservar ID, munição, afixos e cadência de ambas; cancelar recarga da antiga apenas porque houve troca de ativa. Remover o pickup e colocar a referência no espaço no mesmo commit. Não exigir manter E quando há espaço livre.

### Transação com os três espaços ocupados

Primeira pressão válida de E abre a comparação. Essa mesma pressão pode continuar segurada: contar desde a abertura por 0,5 s completos e confirmar uma única vez. Em exatamente 0,5 s, confirmar se todas as condições continuarem válidas. Avanço usa tempo de simulação não pausado, não relógio de parede.

Soltar antes disso zera progresso, mas mantém o painel e seu alvo válido. Outra pressão inicia contagem do zero. Um E com repeat=true não abre outro painel nem reinicia contagem. Progresso normalizado = clamp(tempo segurado / 0,5, 0, 1).

Ao confirmar: validar novamente vida, estado, alvo, distância, cobertura e espaço travado; cancelar recarga não concluída da antiga; mover a selecionada para a posição da arma recebida; mover a recebida para o mesmo espaço e torná-la ativa. O chão guarda exatamente o ID, munição e afixos da antiga. Efetuar tudo atomicamente; nenhum momento intermediário pode duplicar ID ou recriar arma. A posição usada é a do pickup, não os pés do jogador nem um ponto atrás da parede.

A transação não usa uma cópia velha da munição mostrada ao abrir: tiros, cápsulas e conclusão de recarga enquanto o painel estava aberto podem ter mudado o registro. Mostrar valores vivos e transferir o registro atual. Se commit e conclusão de recarga caírem no mesmo passo, a transferência manual cancela a recarga antes do evento de munição, sem concluir metade dela.

Cada pressão de E permite no máximo uma transação, mesmo que a arma largada apareça no mesmo ponto e esteja imediatamente ao alcance. Só uma nova soltura e pressão permite recolhê-la. Largar nesta etapa é a metade da substituição; não há tecla autônoma de descarte, proposta C-03. Recolher e voltar a trocar a mesma arma nunca reaplica drop padrão.

Mudar espaço ativo, sair de alcance, perder visão, remover alvo, iniciar dash/cura, entrar em pausa, morrer ou apertar Esc cancela comparação e progresso. A nova condição exige soltar E e pressionar novamente. Esc abre a pausa herdada e cancela a interação, sem confirmar troca. Não redirecionar E segurado para outro alvo próximo.

| Situação de P07 | E / painel / commit |
|---|---|
| Normal em combate | Permitido. Comparação não pausa movimento, mira, tiro, inimigos, cápsulas nem timers. Dano não letal, por si só, não zera a contagem. |
| Dash | Rejeitar sem fila; cancelar painel/progresso. E segurado durante dash não dispara ação ao terminar; exige nova pressão. |
| Cura Q | Rejeitar sem interromper a cura e sem fila. Iniciar Q cancela painel/progresso. |
| Recarga | Pode comparar ou abrir caixa sem interromper. Recolher com auto-equipar ou confirmar substituição cancela a recarga da antiga. Abrir painel sem commit não cancela. |
| Pausa | Nenhuma ação de mundo; zerar progresso e exigir soltura. Retornar não restaura hold parcial. |
| LOOT | Interação e comparação permitidas sem ameaças novas; timers de expiração parados. |
| Morte | Cancelar painel/progresso, rejeitar todo E e todo commit pendente. Nenhum item resgata morte já confirmada. |

Comparação não tem pausa automática de acessibilidade nesta fatia; Esc continua pausando toda a simulação. A opção especial da concepção permanece para outra tarefa, ver C-04. UI é especificada em T10; nesta entrega, os campos obrigatórios são nome, família/classe, elemento, raridade, aprimoramento, afixos, dano por ativação, intervalo, custo, carregador/capacidade, reserva/capacidade, alcance, área, efeitos e trocas de sinergia.

Área/efeito devem explicar “alvo único”, “até dois alvos alinhados com 60% no segundo” e “seis pellets em 50°”, com valores da definição. Sinergias nesta fatia são essas diferenças de assinatura e eficiência por carga; não inventar bônus de build. Mostrar claramente quando os campos extras são “nenhum”. O rótulo no chão inclui nome, classe, elemento e comando. Reserva cheia usa o aviso “reserva cheia, troque de arma”, sem ocultar a mira.

## Suprimentos, coração e expiração

### Caixas

Há exatamente três caixas de seis cápsulas, total finito 18, abertas por uma pressão válida de E; sem hold de 0,5 s, que é exclusivo da troca com inventário cheio. Caixas são interativas e não sólidas nesta fixture, não substituem mesas/caixas phaseable da geometria base e não bloqueiam projéteis ou coleta.

No commit único da caixa, reservar/criar os seis registros físicos e marcar aberta em uma única transação. IDs de cápsula derivam de instanceId da caixa + índice 0…5. Não creditar reserva diretamente. Falha técnica antes de reservar o lote mantém a caixa fechada e reporta erro; não publicar lote parcial. Repetir E, sair e voltar ou manter tecla não gera outro lote.

Espalhar instantaneamente em círculo de raio 24, nos ângulos 0°,60°,120°,180°,240°,300°. Não simular impulso que atire cápsula atrás de parede. Se algum ponto ficar em sólido/fosso ou separado por cobertura, escolher o ponto livre alcançável mais próximo do ponto desejado na mesma componente de chão da caixa, desempate por menor y e depois x. Vários pickups podem compartilhar um ponto seguro; falta de área não autoriza perda.

As cápsulas existem no mundo no commit e só podem ser coletadas a partir do próximo passo de simulação. Depois, seguem coleta automática normal: se jogador já estiver perto, podem entrar na reserva. O atraso de um passo não é crédito automático da caixa. A idade nasce na criação e corre pelo mesmo relógio das cápsulas de inimigo.

Caixa aberta permanece vazia durante a tentativa. Não renova ao concluir onda, entrar em LOOT ou trocar modo; somente reinício completo explícito cria outra tentativa. Partida entre reloads de página continua fora de escopo.

### Cápsulas e O-01

Uma morte elegível gera exatamente uma cápsula física de uma carga para a reserva da arma ativa no instante da coleta, limitada pela capacidade. Com reserva cheia, permanece até expirar; carregador vazio não autoriza coleta se reserva está cheia. Não redirecionar carga para outra arma.

Coletar a distância <=20 dos pés com segmento acessível, como na Etapa 1. Coleta não requer E e não interfere no alvo manual. IDs de morte são de instância de inimigo, nunca apenas o índice reutilizado do pool; deduplicar recompensa uma única vez. Heart não substitui cápsula.

O pool inicial proposto é 32, mas cresce por fator 2 antes da emissão que exceder capacidade, sem teto que descarte item. Exemplos: 33 registros exigem capacidade 64; 100 exigem 128. Capacidade não é limite de loot. É proibido retirar a cápsula mais antiga ou emitir capsuleExpired por falta de espaço. Pools visuais também crescem; nenhum registro elegível fica invisível por teto fixo de sprites.

O conjunto autoritativo conserva todos os IDs vivos independentemente dos slots físicos. Não somar charge ao jogador para compensar falta de sprite. Não reutilizar registro vivo para outra cápsula. Liberar somente por coleta confirmada, expiração legítima ou encerramento explícito da tentativa. Esse contrato corrige [O-01 do QA](../../qa/etapa1-relatorio.md), sem alterar o relatório original.

Aceite da implementação: criar 100 mortes elegíveis dentro de menos de 30 s ativos, sem coleta e sem encerrar tentativa, produz 100 cápsulas físicas/visíveis, cada uma com ID e origem únicos; zero expirações por capacidade. O teste deve controlar tempo e posição para não confundir expiração natural/coleta com perda de pool. A arena normal tem 12 inimigos, mas não é a justificativa para conservar um teto incorreto.

### Coração

Cada morte elegível de E001 fraco faz uma rolagem independente: coração de 10 de vida com probabilidade 0,04; não é “a cada 25 mortes”, não há compensação oculta, e 100 mortes não garantem quatro corações. Usar stream determinística loot-heart separada de críticos e da ordem de atualização visual; rolar uma única vez por morte. Duplicar callback da morte não rerrola.

Coração é físico, adicional à cápsula, coletado automaticamente a distância <=20 com acesso livre e vida faltando. Aplicar min(10, vida máxima − vida atual) e consumir o coração uma vez. Com vida cheia, fica no chão até expirar. Não dá escudo, não passa de 100, não recarrega frascos. Preservar pool de corações sem evicção antecipada.

Se coração completar a vida durante uso de frasco, o evento de conclusão do frasco detecta vida cheia e cancela sem consumo, como na proposta da Etapa 1. Movimento e frascos continuam com 2 iniciais, capacidade 3, cura 35 em 0,65 s e velocidade a 60%; dano válido interrompe Q, conforme base e LOOT.

### Relógios e simultaneidade

Cápsula expira em idade >=30 s ativos; coração em >=20 s ativos. Nos últimos 5 s ativos, UI pode indicar expiração sem flashes obrigatórios; pausa/LOOT congelam também o tempo restante desse aviso. Arma e caixa não expiram.

COMBATE ativo inclui intervalos entre ondas e painel de comparação aberto. Pausa congela simulação; LOOT congela somente a expiração dos pickups, conservando movimento/interação/cura; morte não avança pickups nem permite coleta. PAUSED no JSON representa a condição paused=true, sem exigir renomear a fase pública. LOOT é o nome da base para SAQUE da concepção. Não aplicar o atraso de 1 s de arena de boss a este laboratório sem boss; lootInteractionDelaySeconds=0 mantém a base.

No passo: validar ações prioritárias (pausa, dash, Q) e cancelar E quando necessário; resolver movimento/dano/morte; se P07 continuar viva, resolver expiração, corações, cápsulas e interação manual nessa ordem. Dentro do mesmo tipo de pickup, ordenar por ID estável. Manual de arma ocorre antes dos eventos de conclusão de recarga; coração ocorre antes do evento de cura de frasco.

Assim, cápsula e E no mesmo passo usam a arma ativa anterior ao commit manual; a comparação deve atualizar o registro. Expiração exata vence coleta. Dano letal vence coração/cápsula/troca/cura. Morte do último inimigo pode produzir sua cápsula elegível mesmo se P07 também morrer; P07 morta não coleta e não entra em LOOT nem ganha recompensa de sobrevivência.

Medir o incremento de idade pelo estado no início do passo: se começou em combate ativo, aplicar essa parcela e expirar antes da transição final para LOOT. Entrar em LOOT não desfaz expiração já devida naquele passo. A partir do próximo passo, o relógio fica congelado. Sem morte, só entrar em LOOT quando toda a fila/onda herdada tiver terminado.

## Arena da Etapa 2

Reutilizar integralmente a geometria 20 × 11 de tiles 32, spawn de P07 (3,5;5,5), pontos E001 e ondas 2/4/6 da Etapa 1. Tudo abaixo é fixture proposta. As duas armas e as caixas não são sólidos nem alteram navegação.

| Objeto / ID | Posição em tiles | Posição em mundo | Munição / conteúdo |
|---|---|---|---|
| ground-w002 / arena-w002 | (4,5;5,5) | (144;176) | W002 com carregador 2 / reserva 5 |
| ground-w003 / arena-w003 | (7,5;5,5) | (240;176) | W003 com carregador 1 / reserva 4 |
| supply-01 | (2,5;2,5) | (80;80) | 6 cápsulas, fechada |
| supply-02 | (17,5;5,5) | (560;176) | 6 cápsulas, fechada |
| supply-03 | (12,5;8,5) | (400;272) | 6 cápsulas, fechada |

W002 está no limite de interação a partir do início, sem recolha automática; W003 exige aproximação. Armas parciais não são drops aleatórios recém-gerados: são instâncias preexistentes de fixture, por isso não recebem o carregador cheio/25% do drop padrão. Ver C-01.

O total inicial normal de munição nas instâncias é 12+48+2+5+1+4=72 cargas, contando chão e espaços. Caixas adicionam até 18 cápsulas e os 12 E001 até 12: orçamento adicional finito de 30. Tiro consome uma carga por ativação; troca/recarga não alteram soma; cápsula move uma carga do chão para reserva. Expiração destrói aquela carga física. Nenhum ciclo de E gera uma nova origem de carga.

## D-014 — proposta definitiva de origem do tiro

Dados de arte recebidos por intermédio do gerente, msg_0b5e4b263f21: [medidas-d014.md](../arte/medidas-d014.md) e [medidas-canos.json](../../assets/etapa2/medidas-canos.json). Há três armas × 16 rumos × 10 poses idle/disparo = 480 registros. A fórmula abaixo foi adotada pelo gerente como proposta-etapa2 para T11 em msg_a682110cbefc; ele registrará D-019 ao receber a entrega. A medição é provisória e não significa arte final aprovada.

Definições, escala lógica 1:
- P: pés de P07 no mundo.
- F=(24,58): pivô nos pixels do quadro.
- S=P+(0,−25): ombro lógico fixo, referência da mira, não colisor.
- C: cursor convertido ao mesmo espaço de mundo, após viewport/escala.
- A: bocaArma do quadro disparo/f00 da arma ativa e do setor escolhido.
- M=P+(A−F): origem real e visual do projétil. Não girar novamente A−F.

Calcular a mira contínua U a partir de C−S; aplicar raio morto de 8 centrado em S, 16 setores e histerese de 2° herdados. Dentro do raio morto, manter última U/setor. Isso substitui a referência nos pés apenas para a mira; colisores, movimento, dash, coleta e interação continuam nos pés. Atualizar pose e arma antes de escolher A.

Não usar S + um comprimento fixo: os dados medem lateralidade de até 6 unidades e encurtamento diferente por perspectiva. Não usar o cano do idle para emitir no quadro que já mostra recuo. A emissão usa disparo/f00, e a renderização mostra esse quadro no mesmo evento; os quadros de recuo seguintes não arrastam o projétil já emitido.

Se C estiver fora do raio morto, D=normalize(C−M) for definido, apontar à frente da pose e sua diferença angular ao centro da pose for <= metade do setor + histerese (13,25° derivados), usar D para mirar exatamente no cursor. Caso contrário, usar U mantida/calculada a partir de S, para o cursor próximo/atrás do cano não produzir tiro para trás. O limiar apenas escolhe a correção de origem, não quantiza D ou U. Para W003, somar os offsets de pellets em torno da direção escolhida.

Antes de debitar munição, varrer o disco de raio projectileRadius da base no segmento P→M contra projectileBlockTags. Se bloquear ou o cano ficar dentro da cobertura, rejeitar a ativação sem consumir carga. Não puxar cano para o outro lado da parede nem compensar origem desenhando projétil em outro ponto. Depois, o projétil inicia em M e usa a mesma coordenada para renderização, varredura e alcance. O segmento P→M é apenas validação de cobertura, não causa dano a inimigos.

Pivô/anchors vêm dos dados T09 por arma e rumo; W001 usa atlas original, W002/W003 usam os novos. O emissor puro deve consumir dados pré-carregados, sem depender de parser Phaser em tempo de cálculo. Ausência de anchor válido é erro explícito de recurso e bloqueia tiro; não voltar silenciosamente ao fallback da Etapa 1. Primitivas de fallback devem mostrar a arma no mesmo A medido.

Exemplo medido, leste, P=(112,176): S=(112,151). W001 disparo/f00 tem A−F=(16,−22), logo M=(128,154); W002=(18,−22) → M=(130,154); W003=(19,−22) → M=(131,154). O antigo fallback começava em (128,176), abaixo do desenho. A nova origem coincide com a boca real.

Aceite de T11/T13: três armas × 16 rumos, idle→disparo e recuo; distância entre origem visual e anchor no evento de emissão dentro da precisão numérica; vetor contínuo, cursor curto e zero, mudança entre setores com histerese; tiros em cobertura nos 16 rumos sem perfurar parede. O teste de regressão deve informar explicitamente se usa a fixture de mira nos pés da Etapa 1 ou o novo ombro; não comparar ângulos de referências diferentes sem converter o cursor. No gancho que injeta um ângulo, construir C a partir de S para preservar a intenção do teste.

## Aceites propostos para implementação e QA

Estes são resultados esperados, não testes do jogo executados por T08.

| Caso | Resultado esperado |
|---|---|
| Espaço livre, E | Instância entra no menor espaço vazio; equipada; mesmo ID e munição parcial. |
| Quarta arma | Abre painel vivo; antes de 0,5 s não transfere; em 0,5 s troca uma vez e mantém velha no ponto do pickup. |
| E ainda segurado após troca | Nenhuma segunda troca; soltar e pressionar permite nova ação. |
| Trocar e repegar | IDs, afixos, 2/5 e demais munições persistem, sem reaplicar aquisição. |
| Selecionar vazia | Arma ocupando espaço com 0/0 continua vazia; espaço null não cria instância. |
| Dois alvos de E | Ordenação por distância, tipo no empate e ID; comparação não muda de alvo enquanto válida. |
| E durante dash/Q/morte | Rejeitado sem fila; não interrompe Q e não confirma ao terminar o estado. |
| E durante recarga | Comparar/caixa preserva recarga; commit que muda ativa cancela sem transferência parcial. |
| Caixa repetida | Um lote de seis IDs físicos; segunda ação não gera cápsulas nem carga. |
| Cápsula com reserva cheia | Fica no chão; ao trocar para arma com espaço, coleta para a reserva nova no próximo passo automático. |
| Coração com vida cheia | Permanece; ferida coleta uma vez e cura até 10 sem sobrecura. |
| Chance de coração | Rolagem <0,04 gera coração; >=0,04 não gera; capsule sempre ocorre, sem exigir quatro em 100. |
| Expiração | Cápsula 30 s/coração 20 s ativos; pausa e LOOT não consomem tempo; empate vence expiração. |
| Morte simultânea | Não há coleta, cura ou troca do jogador morto; sem LOOT de sobrevivência. |
| Pool de 100 | Cem mortes, cem cápsulas únicas sem coleta/expiração/encerramento; sprites acompanham; zero evicção. |
| Soma de cargas | Tiro −1; recarga/troca 0; caixa cria exatamente 6 físicas uma vez; cápsula só muda localização da carga. |
| D-014 | Origem lógica=visual=anchor de disparo/f00; cobertura validada; três armas/16 rumos e cursor curto. |

## Fontes e rastreabilidade

concepcao-v0.1 cita uma regra/valor do documento, sem afirmar balanceamento validado. base-etapa1 herda o contrato anterior, inclusive seus valores propostos. proposta-arte-t09 cita uma medição de recurso provisório. tarefa-do-gerente e decisao-do-gerente identificam seus respectivos documentos. Tudo sem atribuição explícita é **proposta-etapa2**, inclusive as convenções de metadados.

O default de provenance usa este arquivo; assignments usa maior prefixo de JSON Pointer. Folhas vazias [] e null também estão listadas. A fonte de uma medida de arte não torna a fórmula D-014 uma decisão aprovada.

| ID | Arquivo de origem | Seção | Estado |
|---|---|---|---|
| T08 | [equipe/tarefas/etapa2.md](../../equipe/tarefas/etapa2.md) | T08; T11; contexto comum | tarefa-do-gerente |
| LOOT | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) | Três armas e troca; Munição; Caixas de suprimento finitas; Elegibilidade e exploração; Loot adicional proposto; Cura | concepcao-v0.1 |
| CAT | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) | Raridade por progressão; zero afixos em comum | concepcao-v0.1 |
| UX | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) | Interação e comparação | concepcao-v0.1 |
| FLOW | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) | Saque e retorno; Morte; Pausa e suspensão | concepcao-v0.1 |
| P07 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) | Atributos iniciais propostos; Dano e morte | concepcao-v0.1 |
| W001 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) | Família; Parâmetros-base; Aquisição; Inventário e munição | concepcao-v0.1 |
| W002 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) | Família; Parâmetros-base; Aquisição; Inventário e munição | concepcao-v0.1 |
| W003 | [Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) | Família; Parâmetros-base; Aquisição; Inventário e munição | concepcao-v0.1 |
| BASE | [src/data/etapa1.json](../../src/data/etapa1.json) | player; aim; combat; weapons; arena | base-etapa1 |
| BASESPEC | [design/etapa1/spec-combate.md](../../design/etapa1/spec-combate.md) | Cápsulas; Arena e ondas; regras de cura | base-etapa1 |
| QA | [qa/etapa1-relatorio.md](../../qa/etapa1-relatorio.md) | O-01; O-02 | observacao-qa |
| DECISOES | [equipe/decisoes.md](../../equipe/decisoes.md) | D-009 a D-014 | decisao-do-gerente |
| ARTE_D014 | [design/arte/medidas-d014.md](../../design/arte/medidas-d014.md) | Referência; tabelas por arma/rumo; Leitura para a decisão | proposta-arte-t09 |
| ANCHORS | [assets/etapa2/medidas-canos.json](../../assets/etapa2/medidas-canos.json) | logicalShoulder; footPivot; byWeapon.*.poses.disparo[0] | proposta-arte-t09 |

### Valores exatos do JSON

| JSON Pointer | Valor | Estado | Arquivo de origem |
|---|---|---|---|
| `/stage/id` | `2` | tarefa-do-gerente | [T08](../../equipe/tarefas/etapa2.md) |
| `/stage/status` | `"proposta-etapa2"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/stage/baseConfigPath` | `"src/data/etapa1.json"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/stage/baseSpecPath` | `"design/etapa1/spec-combate.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/stage/specPath` | `"design/etapa2/spec-sobrevivencia.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/stage/conflictsPath` | `"design/etapa2/contradicoes.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/requiredFields/0` | `"instanceId"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/1` | `"definitionId"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/requiredFields/2` | `"family"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/3` | `"element"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/4` | `"rarity"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/5` | `"upgradeLevel"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/6` | `"affixes"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/7` | `"magazine"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/8` | `"reserve"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/weaponInstance/requiredFields/9` | `"nextActivationAt"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/requiredFields/10` | `"location"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/idScope` | `"attempt"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/idReuse` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/defaultRarity` | `"comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/defaultUpgradeLevel` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/defaultNextActivationAt` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/defaultAffixes` | `[]` | concepcao-v0.1 | [CAT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) |
| `/weaponInstance/allowedRarities/0` | `"comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/upgradeMinimum` | `0` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weaponInstance/upgradeMaximum` | `10` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weaponInstance/locationKinds/0` | `"slot"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/locationKinds/1` | `"ground"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/groundExpirySeconds` | `null` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/ammoStateAuthority` | `"instance"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/0` | `"instanceId"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/1` | `"definitionId"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/2` | `"family"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/3` | `"element"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/4` | `"rarity"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/5` | `"upgradeLevel"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/6` | `"affixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/7` | `"magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/8` | `"reserve"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponInstance/preserveOnTransfer/9` | `"nextActivationAt"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W001/basePointer` | `"/weapons/W001"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W001/family` | `"pistola"` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/weaponDefinitions/W001/rarity` | `"comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W001/upgradeLevel` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W001/affixes` | `[]` | concepcao-v0.1 | [CAT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) |
| `/weaponDefinitions/W002/basePointer` | `"/weapons/W002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W002/family` | `"revolver"` | concepcao-v0.1 | [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) |
| `/weaponDefinitions/W002/rarity` | `"comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W002/upgradeLevel` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W002/affixes` | `[]` | concepcao-v0.1 | [CAT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) |
| `/weaponDefinitions/W003/basePointer` | `"/weapons/W003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W003/family` | `"escopeta"` | concepcao-v0.1 | [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md) |
| `/weaponDefinitions/W003/rarity` | `"comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W003/upgradeLevel` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/weaponDefinitions/W003/affixes` | `[]` | concepcao-v0.1 | [CAT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md) |
| `/inventory/slotCount` | `3` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/inventory/labLoadout` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/initialActiveSlot` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/emptySlotChoice` | `"lowest-index"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/autoEquipOnPickup` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/normalLoadout/0/instanceId` | `"start-w001"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/normalLoadout/0/definitionId` | `"W001"` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/inventory/normalLoadout/0/slotIndex` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/normalLoadout/0/magazine` | `12` | concepcao-v0.1 | [W001](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md) |
| `/inventory/normalLoadout/0/reserve` | `48` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/inventory/laboratoryLoadout/0/instanceId` | `"lab-w001"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/0/definitionId` | `"W001"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/0/slotIndex` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/0/magazine` | `12` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/laboratoryLoadout/0/reserve` | `48` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/laboratoryLoadout/1/instanceId` | `"lab-w002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/1/definitionId` | `"W002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/1/slotIndex` | `1` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/1/magazine` | `6` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/laboratoryLoadout/1/reserve` | `18` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/laboratoryLoadout/2/instanceId` | `"lab-w003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/2/definitionId` | `"W003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/2/slotIndex` | `2` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/laboratoryLoadout/2/magazine` | `6` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/laboratoryLoadout/2/reserve` | `13` | base-etapa1 | [BASE](../../src/data/etapa1.json) |
| `/inventory/dropMode` | `"replacement-only"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/replacementSlot` | `"active-at-comparison-open"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/dropPosition` | `"incoming-weapon-position"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/inventory/replacementAtomic` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/inventory/reloadProgressOnTransfer` | `"cancel"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/selectEmptySlot` | `"no-op"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/inventory/sameDefinitionInstancesAllowed` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/key` | `"E"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/interaction/radius` | `32` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/radiusInclusive` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/requiresUnblockedSegment` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/candidates/0` | `"ground-weapon"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/candidates/1` | `"closed-supply-crate"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/ranking/0` | `"distance-ascending"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/ranking/1` | `"weapon-before-crate-on-distance-tie"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/ranking/2` | `"stable-id"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/freeSlotAction` | `"pickup-on-press"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/fullSlotsAction` | `"compare-and-hold"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/confirmHoldSeconds` | `0.5` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/interaction/holdClock` | `"unpaused-simulation"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/oneTransactionPerPress` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/keyRepeatIgnored` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/requireReleaseAfterBlockedPress` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/targetLock` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/slotLock` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/releaseResetsProgress` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/releaseKeepsComparison` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/0` | `"target-invalid"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/1` | `"out-of-range"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/2` | `"line-of-sight-lost"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/3` | `"active-slot-change"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/4` | `"dash-start"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/5` | `"heal-start"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/6` | `"pause"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/7` | `"death"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/cancelComparisonOn/8` | `"escape"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringDash` | `"reject-no-queue"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringHealing` | `"reject-no-queue"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringReload` | `"allow-cancel-only-on-weapon-commit"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringDeath` | `"reject"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringPause` | `"reject"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/duringLoot` | `"allow"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/firingDuringComparison` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/damageCancelsHold` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/crateOpen` | `"press-once"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/interaction/standaloneDropKey` | `null` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/pausesSimulation` | `false` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/comparison/accessibilityAutoPause` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/0` | `"name"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/1` | `"family"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/2` | `"element"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/3` | `"rarity"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/4` | `"upgradeLevel"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/5` | `"affixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/6` | `"damagePerActivation"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/7` | `"intervalSeconds"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/8` | `"ammoCost"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/9` | `"magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/10` | `"magazineCapacity"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/11` | `"reserve"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/12` | `"reserveCapacity"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/13` | `"range"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/fields/14` | `"area"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/15` | `"effects"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/fields/16` | `"synergyTradeoff"` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/showSingleDps` | `false` | concepcao-v0.1 | [UX](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md) |
| `/comparison/liveAmmoValues` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/holdProgressRange/0` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/holdProgressRange/1` | `1` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/areaSources/W001` | `"single-target"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/areaSources/W002` | `"pierce-two-distinct-targets"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/areaSources/W003` | `"six-pellets-fifty-degree-fan"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/damageMeaning/W001` | `"one-impact"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/damageMeaning/W002` | `"first-target-plus-sixty-percent-second"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/comparison/damageMeaning/W003` | `"sum-of-six-pellets"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/crateCount` | `3` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/supplies/capsulesPerCrate` | `6` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/supplies/useLimit` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/supplies/solid` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterRadius` | `24` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/0` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/1` | `60` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/2` | `120` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/3` | `180` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/4` | `240` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterAnglesDegrees/5` | `300` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/scatterMode` | `"instant-placement"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/collectionEligible` | `"next-simulation-step"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/invalidPositionPolicy` | `"nearest-reachable-floor-point"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/capsuleIds` | `"crate-instance-id-and-index"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/supplies/reopenPolicy` | `"no-op"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/perEligibleDeath` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/capsules/charges` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/capsules/pickupRadius` | `20` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/capsules/lifetimeActiveCombatSeconds` | `30` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/capsules/destination` | `"active-weapon-reserve"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/capsules/fullReservePolicy` | `"stay-on-ground"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/capsules/deadPlayerPickup` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/expiryBeforePickupOnTie` | `true` | base-etapa1 | [BASESPEC](../../design/etapa1/spec-combate.md) |
| `/capsules/pauseExpiryStates/0` | `"PAUSED"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pauseExpiryStates/1` | `"LOOT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pauseExpiryStates/2` | `"DEAD"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/eligibleAgeClock` | `"active-combat-only"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/eligibleDeathId` | `"enemy-instance-id"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pool/initialCapacity` | `32` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pool/growthFactor` | `2` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pool/hardLimit` | `null` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pool/fullPolicy` | `"grow"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/pool/evictOldest` | `false` | tarefa-do-gerente | [T08](../../equipe/tarefas/etapa2.md) |
| `/capsules/pool/renderPolicy` | `"grow-with-records"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/capsules/groundVisualWarningSeconds` | `5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/health` | `10` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/weakEnemyDropChance` | `0.04` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/pickupRadius` | `20` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/hearts/lifetimeActiveCombatSeconds` | `20` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/requiresMissingHealth` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/fullHealthPolicy` | `"stay-on-ground"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/overheal` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/consumeOnPickup` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/dropRollsPerEligibleDeath` | `1` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/rngStream` | `"loot-heart"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/independentOfCapsule` | `true` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/enemyClass` | `"fraco"` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/hearts/expiryBeforePickupOnTie` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/pauseExpiryStates/0` | `"PAUSED"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/pauseExpiryStates/1` | `"LOOT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/pauseExpiryStates/2` | `"DEAD"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/poolPolicy` | `"grow-no-eviction"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/hearts/groundVisualWarningSeconds` | `5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/healing/basePointer` | `"/player/healing"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/healing/initialFlasks` | `2` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/healing/maximumFlasks` | `3` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/healing/healthPerFlask` | `35` | concepcao-v0.1 | [P07](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md) |
| `/healing/useSeconds` | `0.65` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/healing/movementMultiplier` | `0.6` | concepcao-v0.1 | [LOOT](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) |
| `/healing/heartDoesNotRefillFlasks` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/healing/heartMayCancelFullHealthFlaskCompletion` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/lootState` | `"LOOT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/sourceStateName` | `"SAQUE"` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/lifecycle/lootEntryRequiresPlayerAlive` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/lifecycle/lootInteractionDelaySeconds` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/comparisonCountsAsPause` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/deathWinsOverUncommittedPickup` | `true` | concepcao-v0.1 | [FLOW](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) |
| `/lifecycle/pauseCancelsHeldInteraction` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/pickupOrder/0` | `"expire"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/pickupOrder/1` | `"heart"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/pickupOrder/2` | `"capsule"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/pickupOrder/3` | `"manual-interaction"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/sameKindPickupOrder` | `"stable-id"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/restartScope` | `"whole-attempt"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/resetCratesOnModeToggle` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/lifecycle/liveLoadoutToggle` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/baseGeometryPointer` | `"/arena"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/coordinates` | `"tiles"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/pickupId` | `"ground-w002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/instanceId` | `"arena-w002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/definitionId` | `"W002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/magazine` | `2` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/reserve` | `5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/position/x` | `4.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/0/position/y` | `5.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/pickupId` | `"ground-w003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/instanceId` | `"arena-w003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/definitionId` | `"W003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/magazine` | `1` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/reserve` | `4` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/position/x` | `7.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/groundWeapons/1/position/y` | `5.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/0/instanceId` | `"supply-01"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/0/position/x` | `2.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/0/position/y` | `2.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/0/opened` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/1/instanceId` | `"supply-02"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/1/position/x` | `17.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/1/position/y` | `5.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/1/opened` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/2/instanceId` | `"supply-03"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/2/position/x` | `12.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/2/position/y` | `8.5` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/supplyCrates/2/opened` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/arena/reuseBaseWaves` | `true` | base-etapa1 | [BASESPEC](../../design/etapa1/spec-combate.md) |
| `/arena/randomWeaponDrops` | `false` | tarefa-do-gerente | [T08](../../equipe/tarefas/etapa2.md) |
| `/shotOrigin/proposal` | `"D-014"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/artStatus` | `"medido-t09"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/measurementsPath` | `"design/arte/medidas-d014.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/coordinateSpace` | `"world-render-and-collision-identical"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/shoulderOffsetFromFeet/x` | `0` | proposta-arte-t09 | [ANCHORS](../../assets/etapa2/medidas-canos.json) |
| `/shotOrigin/shoulderOffsetFromFeet/y` | `-25` | proposta-arte-t09 | [ANCHORS](../../assets/etapa2/medidas-canos.json) |
| `/shotOrigin/muzzleSource` | `"atlas-current-weapon-disparo-f00-bocaArma"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/rotateAtlasOffset` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/aimReference` | `"logical-shoulder"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/deadZoneBasePointer` | `"/aim/deadZoneRadius"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/projectileDirection` | `"muzzle-to-cursor-when-forward-within-pose"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/closeCursorPolicy` | `"preserve-shoulder-aim"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/coverageSweep` | `"feet-to-muzzle-with-projectile-radius"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/separateVisualProjectileOffset` | `false` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/missingAnchorPolicy` | `"reject-shot-and-report-asset-error"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/debitAmmoAfterCoverageValidation` | `true` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/anchorsDataPath` | `"assets/etapa2/medidas-canos.json"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/shotOrigin/footPivot/x` | `24` | proposta-arte-t09 | [ANCHORS](../../assets/etapa2/medidas-canos.json) |
| `/shotOrigin/footPivot/y` | `58` | proposta-arte-t09 | [ANCHORS](../../assets/etapa2/medidas-canos.json) |
| `/shotOrigin/emissionPose/state` | `"disparo"` | proposta-arte-t09 | [ANCHORS](../../assets/etapa2/medidas-canos.json) |
| `/shotOrigin/emissionPose/frameIndex` | `0` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/policy` | `"longest-json-pointer-prefix"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/defaultStatus` | `"proposta-etapa2"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/defaultSource` | `"design/etapa2/spec-sobrevivencia.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/T08/file` | `"equipe/tarefas/etapa2.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/T08/section` | `"T08; T11; contexto comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/T08/status` | `"tarefa-do-gerente"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/LOOT/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/LOOT/section` | `"Três armas e troca; Munição; Caixas de suprimento finitas; Elegibilidade e exploração; Loot adicional proposto; Cura"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/LOOT/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/CAT/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/CAT/section` | `"Raridade por progressão; zero afixos em comum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/CAT/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/UX/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/09_ui_ux_e_acessibilidade.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/UX/section` | `"Interação e comparação"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/UX/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/FLOW/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/FLOW/section` | `"Saque e retorno; Morte; Pausa e suspensão"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/FLOW/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/P07/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/personagem/01_passageira_07.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/P07/section` | `"Atributos iniciais propostos; Dano e morte"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/P07/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W001/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w001.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W001/section` | `"Família; Parâmetros-base; Aquisição; Inventário e munição"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W001/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W002/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W002/section` | `"Família; Parâmetros-base; Aquisição; Inventário e munição"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W002/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W003/file` | `"Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W003/section` | `"Família; Parâmetros-base; Aquisição; Inventário e munição"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/W003/status` | `"concepcao-v0.1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASE/file` | `"src/data/etapa1.json"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASE/section` | `"player; aim; combat; weapons; arena"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASE/status` | `"base-etapa1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASESPEC/file` | `"design/etapa1/spec-combate.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASESPEC/section` | `"Cápsulas; Arena e ondas; regras de cura"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/BASESPEC/status` | `"base-etapa1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/QA/file` | `"qa/etapa1-relatorio.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/QA/section` | `"O-01; O-02"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/QA/status` | `"observacao-qa"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/DECISOES/file` | `"equipe/decisoes.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/DECISOES/section` | `"D-009 a D-014"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/DECISOES/status` | `"decisao-do-gerente"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ARTE_D014/file` | `"design/arte/medidas-d014.md"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ARTE_D014/section` | `"Referência; tabelas por arma/rumo; Leitura para a decisão"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ARTE_D014/status` | `"proposta-arte-t09"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ANCHORS/file` | `"assets/etapa2/medidas-canos.json"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ANCHORS/section` | `"logicalShoulder; footPivot; byWeapon.*.poses.disparo[0]"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/sources/ANCHORS/status` | `"proposta-arte-t09"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/0/source` | `"T08"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/0/paths/0` | `"/stage/id"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/0/paths/1` | `"/capsules/pool/evictOldest"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/0/paths/2` | `"/arena/randomWeaponDrops"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/source` | `"LOOT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/0` | `"/weaponInstance/requiredFields/0"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/1` | `"/weaponInstance/requiredFields/2"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/2` | `"/weaponInstance/requiredFields/3"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/3` | `"/weaponInstance/requiredFields/4"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/4` | `"/weaponInstance/requiredFields/5"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/5` | `"/weaponInstance/requiredFields/6"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/6` | `"/weaponInstance/requiredFields/7"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/7` | `"/weaponInstance/requiredFields/8"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/8` | `"/interaction/confirmHoldSeconds"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/9` | `"/comparison/pausesSimulation"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/10` | `"/supplies/crateCount"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/11` | `"/supplies/capsulesPerCrate"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/12` | `"/supplies/useLimit"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/13` | `"/capsules/perEligibleDeath"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/14` | `"/capsules/charges"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/15` | `"/capsules/lifetimeActiveCombatSeconds"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/16` | `"/capsules/destination"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/17` | `"/capsules/fullReservePolicy"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/18` | `"/hearts/health"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/19` | `"/hearts/weakEnemyDropChance"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/20` | `"/hearts/lifetimeActiveCombatSeconds"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/21` | `"/hearts/requiresMissingHealth"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/22` | `"/hearts/dropRollsPerEligibleDeath"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/23` | `"/hearts/independentOfCapsule"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/24` | `"/hearts/enemyClass"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/25` | `"/healing/useSeconds"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/1/paths/26` | `"/healing/movementMultiplier"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/2/source` | `"CAT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/2/paths/0` | `"/weaponInstance/defaultAffixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/2/paths/1` | `"/weaponDefinitions/W001/affixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/2/paths/2` | `"/weaponDefinitions/W002/affixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/2/paths/3` | `"/weaponDefinitions/W003/affixes"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/source` | `"P07"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/0` | `"/inventory/slotCount"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/1` | `"/inventory/normalLoadout/0/definitionId"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/2` | `"/inventory/normalLoadout/0/reserve"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/3` | `"/capsules/pickupRadius"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/4` | `"/hearts/pickupRadius"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/5` | `"/healing/initialFlasks"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/6` | `"/healing/maximumFlasks"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/3/paths/7` | `"/healing/healthPerFlask"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/4/source` | `"W001"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/4/paths/0` | `"/weaponDefinitions/W001/family"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/4/paths/1` | `"/weaponInstance/upgradeMinimum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/4/paths/2` | `"/weaponInstance/upgradeMaximum"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/4/paths/3` | `"/inventory/normalLoadout/0/magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/5/source` | `"W002"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/5/paths/0` | `"/weaponDefinitions/W002/family"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/6/source` | `"W003"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/6/paths/0` | `"/weaponDefinitions/W003/family"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/source` | `"BASE"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/0` | `"/inventory/laboratoryLoadout/0/magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/1` | `"/inventory/laboratoryLoadout/0/reserve"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/2` | `"/inventory/laboratoryLoadout/1/magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/3` | `"/inventory/laboratoryLoadout/1/reserve"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/4` | `"/inventory/laboratoryLoadout/2/magazine"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/7/paths/5` | `"/inventory/laboratoryLoadout/2/reserve"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/8/source` | `"BASESPEC"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/8/paths/0` | `"/capsules/expiryBeforePickupOnTie"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/8/paths/1` | `"/arena/reuseBaseWaves"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/9/source` | `"FLOW"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/9/paths/0` | `"/lifecycle/sourceStateName"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/9/paths/1` | `"/lifecycle/lootEntryRequiresPlayerAlive"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/9/paths/2` | `"/lifecycle/deathWinsOverUncommittedPickup"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/10/source` | `"ANCHORS"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/10/paths/0` | `"/shotOrigin/shoulderOffsetFromFeet"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/10/paths/1` | `"/shotOrigin/footPivot"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/10/paths/2` | `"/shotOrigin/emissionPose/state"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/9/paths/3` | `"/inventory/replacementAtomic"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/source` | `"UX"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/0` | `"/comparison/fields/0"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/1` | `"/comparison/fields/1"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/2` | `"/comparison/fields/2"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/3` | `"/comparison/fields/6"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/4` | `"/comparison/fields/7"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/5` | `"/comparison/fields/8"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/6` | `"/comparison/fields/11"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/7` | `"/comparison/fields/14"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/8` | `"/comparison/fields/15"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/9` | `"/comparison/fields/16"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/11/paths/10` | `"/comparison/showSingleDps"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/12/source` | `"LOOT"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/12/paths/0` | `"/interaction/key"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |
| `/provenance/assignments/12/paths/1` | `"/inventory/dropPosition"` | proposta-etapa2 | [design/etapa2/spec-sobrevivencia.md](#composição-e-escopo) |

## Relatório de entrega — T08

Entregue:

- Modelo de instância, início normal/laboratório, ocupação de espaços, recolha/comparação/substituição e preservação de identidade, munição, afixos e cadência.
- Regras de E durante dash, cura, recarga, pausa, LOOT e morte; prioridades e hold de 0,5 s.
- Caixas, corações, expiração, garantia de cápsula e pool expansível sem evicção antecipada.
- Arena herdada com duas armas parciais e três caixas; campos de comparação para UI.
- Proposta D-014 parametrizada e baseada nos dados T09, adotada pelo gerente para T11 em msg_a682110cbefc; registro formal D-019 a cargo dele.

Verificado (o que foi executado e resultados):

- Leituras de AGENTS.md, ficha, tarefa, concepção citada, base Etapa 1, O-01/O-02 do QA e dados de cano T09.
- node --version: v24.18.0.
- Validador em memória: PowerShell enviou a variável etapa2Validation por stdin para node --input-type=module, usando JSON.parse, node:assert/strict e leituras das entregas/fontes/atlas; sem novas dependências ou arquivo de teste.
- JSON válido; 420 folhas, incluindo listas vazias e null, com valor, estado e origem correspondentes no spec: 78 com fonte atribuída e 342 proposta-etapa2, incluindo metadados.
- Fontes e links locais existentes, sem prefixos de proveniência inválidos, ponteiros duplicados ou espaços finais.
- IDs distintos, munição dentro das capacidades, 72 cargas iniciais normais incluindo armas no chão; três caixas × seis cápsulas e 12 E001 herdados.
- Geometria: 147 tiles conectados, cinco objetos acessíveis e 18 posições de espalhamento livres.
- Arte/D-014: 480 registros de poses conferidos contra os anchors reais dos três atlas; 48 origens de disparo e raios frontais contínuos conferidos com a fórmula; ombro/pivô iguais aos dados T09.
- Capacidade de pool calculada para 100 registros: 128, sem teto/evicção no contrato. Não foi simulada a execução de 100 mortes no jogo.
- git diff --name-only -- src/data/etapa1.json design/etapa1/spec-combate.md: sem alterações; somente os três arquivos da T08 foram escritos por este agente.
- Checkpoints Orca processados; aceites acima são do contrato/dados. Nenhum playtest, build, teste unitário do jogo ou Playwright foi executado por T08.

Arquivos alterados:

- design/etapa2/spec-sobrevivencia.md.
- design/etapa2/contradicoes.md.
- src/data/etapa2.json.

Pendências / bloqueios:

- Sem bloqueio de entrega de T08 e sem medidas de arte pendentes.
- Raridade fixa, munições parciais, descarte por substituição e demais convenções sem origem seguem proposta-etapa2 para revisão/playtest; conflitos e mensagens ao gerente estão registrados.
- Implementação e demonstração dos aceites, incluindo cem mortes, E durante ações e D-014 em parede/cursor curto, pertencem a T11/T13; T10/T12 detalham/aplicam a UI.
- Registro D-019 será feito pelo gerente, conforme orientação recebida; o designer não altera equipe/decisoes.md.

Consumo medido: indisponível para tokens, custo e duração total; não houve estimativa monetária tratada como medição.

