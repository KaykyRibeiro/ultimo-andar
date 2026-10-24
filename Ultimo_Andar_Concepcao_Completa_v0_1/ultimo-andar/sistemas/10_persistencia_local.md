# Persistência sem servidor nem banco de dados
## Escopo inicial
Usar arquivos JSON serializados em localStorage do navegador; nenhum banco de dados, serviço de autenticação, ranking online ou provedor externo nesta fase. Chaves versionadas: ultimoAndar.profile.v1, ultimoAndar.run.v1 e ultimoAndar.backup.v1.
Dados pertencem ao navegador e à origem do site. Limpar dados, modo privado ou mudar de dispositivo pode apagar ou separar progresso.

## Perfil
Versão, configurações, cosméticos liberados, catálogo conhecido, recordes por modo/versão e últimos vinte resumos de tentativa. Guardar estatísticas agregadas e limitar histórico para evitar crescimento sem fim.
Pontuação local é modificável pelo usuário; checksum identifica corrupção acidental e não constitui antitrapaça.

## Tentativa suspensa
Seed, streams aleatórios, andar, ciclo, estado, vida, posição segura, moedas, XP, habilidades, equipamentos, relíquias, inventário, baú, estoque da visita e transações aplicadas.
Durante combate, snapshot completo inclui inimigos, fases, timers, projéteis, pickups e relógios de expiração. Salvar a cada 5 s e após evento econômico; ao suspender, pausar antes de serializar. Não depende de evento de fechar aba, que pode não ocorrer.
Persistir deltas de estado e limitar entidades conforme orçamento; recusar snapshot que ultrapasse orçamento proposto de 2 MiB, preservando o anterior e exibindo aviso. Perfil alvo até 200 KiB. Esses valores exigem medição posterior.

## Consistência
Serializar em staging, validar schema, versão e integridade, preservar backup e trocar chave ativa. Operações econômicas têm ID de transação e revisão crescente. Se qualquer etapa falhar, reabrir a última revisão válida, sem aplicar parcialmente compra ou venda.
Na morte, marcar run como morta antes de oferecer nova tentativa. O perfil mantém resumo, o snapshot não pode continuar. Contornar manualmente arquivos locais não está no escopo de segurança inicial.

## Migração e exportação
Oferecer exportar/importar JSON com validação de versão, tipos, tamanho, limites e IDs de catálogo. Migração preserva backup. Arquivo inválido nunca substitui o perfil atual.
Não copiar propriedade arbitrária de JSON para objetos do motor. Lista permitida de campos e limites evita configurações que travem o navegador.

## Evolução futura
Planejar adaptador de armazenamento que possa ser substituído por API quando contas forem aprovadas. WEB_BACKEND_DEVELOPER e INFRA_COST_ENGINEER já podem planejar essa etapa; um agente de banco dedicado não é pré-requisito para o protótipo.
