# Produção e entrega incremental
Esta documentação contém o catálogo completo solicitado; implementação deve avançar por fatias jogáveis.

## Etapas
1. Combate básico: personagem, mira 360°, 16 poses, dash e três armas; arena fixa e um inimigo.
2. Sobrevivência: cápsulas físicas, cura, inventário, troca e UI.
3. Ciclo: um mapa procedural, boss 1, morte, retorno, compra e venda.
4. Validação: andares 1–10, três ambientes, inimigos básicos e primeira exclusiva.
5. Expansão: habilidades, temperatura, escuro, baú e andares 11–50.
6. Ruptura: 51–100 e remixes além do 100, após validar limites.
Cada etapa termina em build executável e critérios de aceite demonstrados. Catálogo existente não implica que todo conteúdo deve ser produzido antes do primeiro teste.

## Responsabilidade
AGENT_MANAGER lê índice e concepção; GAME_DESIGNER mantém sistemas e fichas; UI_UX_DESIGNER lê UI e personagem; GAME_ARTIST lê arte e ficha em produção; GAMEPLAY_ENGINEER lê combate/procedural e conteúdo ativo; WEB_BACKEND_DEVELOPER lê persistência/UI; QA_TESTER usa matriz de aceite; INFRA_COST_ENGINEER prepara execução e custos.
Apenas os arquivos do sistema alterado e seus links devem ir ao contexto de cada tarefa, evitando carregar 100 bosses em toda solicitação.

## Risco e prioridade
Maior risco: legibilidade de hordas com 16 direções; validar cedo. Segundo: munição escassa contra bosses com muita vida. Terceiro: recuperação de sessão sem duplicação.
Expansão do catálogo espera esses três riscos estarem avaliados, sem apagar a visão completa.
