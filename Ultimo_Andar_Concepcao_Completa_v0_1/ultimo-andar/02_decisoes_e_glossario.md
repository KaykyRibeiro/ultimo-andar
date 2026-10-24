# Decisões e vocabulário
Status: concepção v0.1. Requisitos expressos pelo proprietário têm precedência; propostas podem ser ajustadas com registro de motivo e efeito.

| Termo | Definição |
|---|---|
| Andar / level do prédio | Um mapa procedural e seu boss; numeração contínua |
| Nível do personagem | Experiência adquirida na tentativa, independente do andar |
| Intermediário | Boss de andar cujo resto por 5 é 1, 2, 3 ou 4 |
| Difícil | Boss de múltiplo de 5 que não é múltiplo de 10 |
| Soberano | Boss de múltiplo de 10, apelidado impossível |
| Cápsula | Pickup que adiciona uma unidade à reserva da arma ativa |
| Instância de arma | Arma concreta com ID, munição, raridade, nível e afixos próprios |
| Reserva | Munição da instância fora do carregador |
| Carga | Unidade de munição, inclusive de cajado ou magia |
| Baú | Armazenamento da tentativa, separado dos três espaços ativos |
| Semente | Identificador reprodutível da geração |
| Ciclo | Cada conjunto de 100 andares; a numeração visível não reinicia |
| Unidade | Pixel lógico de simulação, independente da escala de exibição |

## Deliberações da versão
1. Posição de câmera: ortográfica, chão plano, paredes visíveis, sem perspectiva isométrica real.
2. Morte encerra armas, dinheiro, habilidades e baú daquela tentativa.
3. Desbloqueios permanentes são cosméticos, registros e entradas de catálogo; não somam poder.
4. Comprar munição e comprar cura são opções finitas por visita; segurança não significa restauração gratuita.
5. Nenhum boss exige uma arma exclusiva anterior para ser ferido. Sempre há janela de dano físico neutro.
6. No inventário completo, arma nova requer troca; não há quarto espaço temporário.
7. Valores são candidatos a balanceamento, não resultados medidos.
8. Esta entrega contém documentação. Código, imagens, áudio e testes do jogo serão trabalhos posteriores.

## Ordem de autoridade
[Concepção](01_concepcao_central.md) registra escopo; documentos de sistemas definem regras; fichas individuais definem exceções explícitas. Catálogos resumem as fichas. Contradição deve ser registrada e resolvida antes de implementar; números locais não substituem silenciosamente fórmulas globais.
