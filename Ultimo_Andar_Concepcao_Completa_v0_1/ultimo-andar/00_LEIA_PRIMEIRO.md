# Último Andar — documentação de concepção v0.1
Data: 23/10/2026. Idioma: português brasileiro.
Este pacote contém documentos Markdown para planejar e distribuir o projeto entre agentes. Não contém o jogo executável nem arte já produzida.

## Comece aqui
1. [Concepção central](01_concepcao_central.md): fantasia, ciclo, escopo e direção.
2. [Decisões e vocabulário](02_decisoes_e_glossario.md): andar, nível, ciclo e autoridade das regras.
3. [Passageira 07](personagem/01_passageira_07.md): atributos, direção, dash e inventário.
4. [Arte e animação](direcao/01_arte_e_animacao.md): pixel art inclinada, 16 orientações e pernas independentes.
5. [Roteiro de produção](producao/01_roteiro_e_entregas.md): como transformar documentação em versões jogáveis.

## Conteúdo
- 100 bosses, um por andar: 80 intermediários, dez difíceis e dez soberanos.
- 36 inimigos regulares: doze fracos, doze médios e doze fortes.
- 60 armas com fichas individuais: 50 de catálogo e dez exclusivas de soberanos.
- Doze ambientes com identidade, perigo, contramedida e três enigmas cada.
- Sistemas de combate, munição, loot, habilidades, equipamento, comércio, baú e registros locais.
- Cada criatura e arma tem seu próprio arquivo; os catálogos são índices de consulta.

## Catálogos
- [Todos os bosses](catalogos/01_bosses.md)
- [Todos os inimigos regulares](catalogos/02_inimigos.md)
- [Todas as armas](catalogos/03_armas.md)
- [Todos os ambientes](catalogos/04_ambientes.md)
- [Marcos e recompensas](catalogos/05_marcos_e_recompensas.md)

## Regras dos sistemas
- [Fluxo e estados](sistemas/01_fluxo_e_estados.md)
- [Combate, mira e dash](sistemas/02_combate_mira_e_dash.md)
- [Elementos e estados](sistemas/03_elementos_e_estados.md)
- [Inventário, munição e loot](sistemas/04_inventario_municao_e_loot.md)
- [Habilidades e progresso](sistemas/05_habilidades_e_progresso.md)
- [Elevador, loja e baú](sistemas/06_elevador_loja_e_bau.md)
- [Procedural, ambientes e hordas](sistemas/07_procedural_ambientes_e_hordas.md)
- [Dificuldade e balanceamento](sistemas/08_dificuldade_e_balanceamento.md)
- [UI, UX e acessibilidade](sistemas/09_ui_ux_e_acessibilidade.md)
- [Persistência local sem banco](sistemas/10_persistencia_local.md)
- [Pontuação e estatísticas](sistemas/11_pontuacao_e_estatisticas.md)
- [Equipamentos, relíquias e composições](sistemas/12_equipamentos_reliquias_e_combinacoes.md)
- [Enigmas e comerciante](sistemas/13_enigmas_e_comerciante.md)
- [Aquisição de armas e afixos](sistemas/14_catalogo_de_armas_e_afixos.md)

## Produção e verificação
- [Critérios de QA](producao/02_criterios_qa.md)
- [Escopo e status](producao/03_escopo_e_status.md)
- [Equipe e leitura por função](producao/04_equipe_e_leitura.md)
- [Verificação documental deste pacote](producao/05_verificacao_documental.md)

## Interpretação de dificuldade
O 50 é uma conquista excepcional; o 51 inaugura a ruptura. Quase impossível é a meta criativa, não bloqueio programado nem garantia contra jogadores habilidosos. Há telegráficos e contrajogadas reais. Depois do 100, o jogo continua por ciclos com remixes compatíveis.
Parâmetros, preços e curvas são propostas coerentes para testar. Não há balanceamento empírico comprovado.

## Uso pelos agentes
Carregar primeiro este índice e somente os arquivos relacionados à tarefa. Preservar IDs B001–B100, E001–E036, W001–W060 e AM01–AM12. Fichas e links são relativos para funcionar depois de extrair o ZIP.
