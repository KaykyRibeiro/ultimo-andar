# Etapa 2 — contradições, propostas e recortes

T08 / GAME_DESIGNER. Nenhum arquivo de CONC foi alterado. Valores sem origem direta são **proposta-etapa2** em [etapa2.json](../../src/data/etapa2.json), com proveniência no [spec](spec-sobrevivencia.md). D-009/D-010/D-012 da Etapa 1 permanecem como propostas do gerente; não reabrimos o balanceamento.

## Conflitos e encaminhamentos

| ID | Fontes / situação | Proposta-etapa2 | Encaminhamento |
|---|---|---|---|
| C-01 — munição parcial | As fichas [W002](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w002.md) e [W003](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/armas/w003.md), Aquisição, descrevem drop novo com carregador cheio e 25% de reserva. [T08/T11](../../equipe/tarefas/etapa2.md) exigem armas no chão com munição parcial e preservação ao repegar. | Duas instâncias preexistentes de fixture: W002=2/5 e W003=1/4 (carregador/reserva). Não são criação por aquisição aleatória e não recebem drop padrão. Recolher só muda localização. | Informado ao gerente em msg_0deccf444f4b; recorte da fixture, sem mudar a regra de aquisição geral. |
| C-02 — raridade fixa | O [catálogo](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/14_catalogo_de_armas_e_afixos.md), Raridade por progressão, prevê comum/incomum/rara em 70%/25%/5% antes do andar 10; T08 pede um modelo viável e valores para as três armas, sem catálogo concreto de afixos nesta fatia. | Todas as instâncias geradas nesta fixture são comuns, aprimoramento 0, afixos vazios; a regra “comum tem zero afixos” é herdada. Sem rolagem de raridade nem novo efeito de afixo na Etapa 2. Preservar dados opacos de afixo em fixtures QA não aplica efeitos. | Informado ao gerente em msg_0deccf444f4b; a raridade fixa e aprimoramento inicial são escolhas de fixture, não probabilidades da campanha. |
| C-03 — largar / E | [Inventário](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md), Três armas e troca, descreve largar a selecionada no local da arma nova, mas não define descarte autônomo nem tecla. T08 pede regras de largar. | Largar é a metade transacional da substituição. Não adicionar tecla nova. A mesma instância, com munição/afixos/cadência, fica na posição do pickup substituído; uma pressão de E não pode trocá-la de volta automaticamente. | Informado em msg_f31ee434bf9e. Continua proposta de recorte da etapa; eventual descarte avulso exige tarefa/controle próprio. |
| C-04 — comparação e pausa | [Inventário](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) admite opção especial de pausa de acessibilidade; o [contexto e T10/T12](../../equipe/tarefas/etapa2.md) exigem comparação que não pausa. | Comparação permanece viva; accessibilityAutoPause=false nesta fatia. Esc pausa tudo e cancela hold/painel. Não implementar agora o modo especial que precisaria identificação em estatísticas. | Regra da tarefa para a experiência padrão; opção especial fica para escopo posterior, sem apagar requisito da concepção. |
| C-05 — D-014 / O-02 | [D-014](../../equipe/decisoes.md), [O-02](../../qa/etapa1-relatorio.md) e o [spec base](../etapa1/spec-combate.md) deixam cano real versus pés+mira×16 em aberto. [T09](../arte/medidas-d014.md) mede pivô (24,58), ombro pés+(0,−25), perspectiva, recuo e até 6 unidades de lateralidade. Um comprimento fixo a partir do ombro também não coincide com todos os canos. | Mira/setor/raio morto a partir do ombro; M=pés+bocaArma(disparo/f00)−pivô, por arma e rumo; varrer pés→M antes do débito; origem lógica e visual idênticas. Direção M→cursor quando frontal na faixa da pose; senão usar mira contínua do ombro para não atirar para trás. Fórmula e limites completos no spec. | **Adotada pelo gerente como proposta-etapa2 para T11**, msg_a682110cbefc, resposta à msg_ebdc3636a712. Gerente informou que registrará D-019 ao receber worker_done. Não significa arte final aprovada pelo proprietário. |
| C-06 — O-01 / garantia de cápsula | [O-01 do QA](../../qa/etapa1-relatorio.md) observou pool de 32 expulsando cápsulas mais antigas antes de 30 s; [Inventário](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/04_inventario_municao_e_loot.md) garante cápsula por morte elegível e expiração por tempo ativo; [T08/T11](../../equipe/tarefas/etapa2.md) exigem 100 sem perda. | Registros autoritativos e renderização crescem; capacidade inicial 32, fator 2, sem teto de evicção. Nenhum capsuleExpired por falta de espaço e nenhum crédito automático compensatório. Cem mortes antes da expiração produzem cem cápsulas reais. | A correção da garantia é exigência da tarefa; números da expansão são proposta. Informado em msg_f31ee434bf9e. |

## Diferenças de escopo que não são exceções silenciosas

- SAQUE da [concepção de estados](../../Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/sistemas/01_fluxo_e_estados.md) corresponde a LOOT da implementação base. O atraso de 1 s após boss não se aplica às ondas do laboratório sem boss; propõe-se conservar interação imediata da Etapa 1.
- A Etapa 2 inicia só com W001, conforme P07, e ainda permite labLoadout explícito de QA. Armas W002/W003 no chão são fixture, não mudança de introdução por andar da campanha.
- Expiração em DEAD não avança porque a tentativa parou. Na pausa congela toda a simulação; em LOOT só expiração e pressão de combate cessam, e o jogador ainda move/recolhe/compara.
- Coração não enche frasco. Se coração deixar vida cheia durante Q, a conclusão de Q cancela sem consumo, conservando a proposta da Etapa 1.
- Moedas/ímã/armas aleatórias do catálogo, persistência de sessão e UI de tutorial não entram nesta tarefa. Não substituir a cápsula garantida por outro loot.
- O comportamento de E durante dash, cura e recarga não é fechado pela concepção. Propõe-se rejeitar sem fila nos dois primeiros e só cancelar recarga quando uma transação trocar a ativa; abrir caixa/olhar comparação não cancela.

## Lacunas numéricas e convenções propostas

| Grupo | Preenchimentos |
|---|---|
| Instâncias | IDs por tentativa e não reutilizados; estado autoritativo por instância; slots 0…2; aprimoramento inicial 0; armas do chão sem expiração; primeiro espaço livre, auto-equipar; cooldown absoluto preservado. |
| Interação | Raio 32 inclusivo e segmento livre; distância/tipo/ID como desempate; alvo/espaço travados; uma transação por pressão; release zera hold, mantém painel válido; hold em tempo de simulação; dano não letal não cancela comparação. |
| Arena | Reuso da arena/ondas; posições das duas armas e três caixas; munição 2/5 e 1/4; caixas não sólidas. |
| Espalhamento | Raio 24, seis ângulos igualmente espaçados; colocação instantânea; primeira coleta só no passo seguinte; projeção ao chão acessível sem descartar por falta de área. |
| Pools | Inicial 32, expansão ×2 e renderização expansível; corações também sem evicção antecipada. |
| Relógios | Empate expiração antes da coleta; aviso nos últimos 5 s ativos; ordem estável por ID; coração antes de cápsula e E; commit de troca antes da conclusão da recarga; dano letal antes de qualquer benefício. |
| Coração | Coleta geral de 20 de P07; stream separada de loot e deduplicação por morte; sem sobrecura; sem exigir quantidade determinística de quedas a partir de uma chance. |
| D-014 | Escolher disparo/f00 como pose de emissão; limite frontal derivado de meio setor+histerese; fallback de direção no cursor curto; falha explícita se faltar anchor, sem retornar ao emissor antigo. |

Não há bloqueio para entregar T08: especificação e propostas foram solicitadas explicitamente. Valores sem origem permanecem marcados no JSON/spec para revisão e playtest. O especialista não modifica decisões, arte, código de jogo ou testes.

