# Dificuldade, bosses e validação de balanceamento
Intenção: 1–4 apresentam mecânicas; 5 cobra domínio; 10 é o primeiro soberano. O padrão se repete, aumentando complexidade. 45 abre o baú; 50 exige uma composição excepcional; 51 inicia a ruptura. Nenhuma taxa de vitória foi medida.

## Classes de encontro
| Número do andar | Classe | Vida-base | Fator de dano | Fases | Postura de aprendizado |
|---|---|---:|---:|---|---|
| Não múltiplo de 5 | Intermediário | 400 | 1 | 100–60%; 60–0% | Uma regra central |
| Múltiplo de 5, não de 10 | Difícil | 650 | 1,15 | 100–70%; 70–35%; 35–0% | Combina duas exigências |
| Múltiplo de 10 | Soberano | 1000 | 1,35 | 100–70%; 70–35%; 35–0% | Exige preparo e domínio |

## Curvas candidatas
Fator de vida H(f)=1,035^(f-1).
Fator de dano D(f)=1+0,045(f-1).
Ruptura R(f)=1 se f≤50; caso contrário 3,2×(1+0,015(f-51)).
Vida do boss = vida-base da classe × H × R.
Dano de um impacto de referência = 10 × fator de dano da classe × D × sqrt(R), antes da defesa do jogador.
Demais ataques usam multiplicadores declarados nas fichas.
Avisos reduzem 0,003 s por andar, até o mínimo de 0,45 s. Ameaças globais/teleporte precisam de ao menos 0,9 s; não encurtam pelo andar.
Após 50, R passa a 3,2: a vida recebe +220% sobre a curva sem ruptura já no 51. Mesmo sendo intermediário, o 51 supera a vida do soberano 50 nesta proposta, além de aumentar pressão de horda e gerenciamento de recursos. Isso cria a ruptura desejada sem remover respostas viáveis.

## Limites de qualidade
Ataques podem ser letais para uma build frágil e mal preparada. Toda ameaça letal tem indicação e uma resposta viável. Nunca aumentar velocidade de projétil acima da capacidade humana de ler a curta distância sem ampliar antecipação.
Sobreposição deixa ao menos um trajeto executável sem depender de dash indisponível. Não há ataque certeiro por leitura de input, imunidade universal, cura infinita do boss ou morte programada no 51.
Equipamento de proteção reduz pressão de ambiente, não dano de todos os ataques elementais.

## Testes necessários antes de afirmar equilíbrio
Avaliar builds física/área, gelo/controle e fogo/arcano, incluindo casos com arma exclusiva e sem ela. Medir tempo para matar, munição gasta/recuperada, vida perdida e janelas de segurança nos andares 1,5,10,25,45,50,51,75,100.
Se uma arena exigir mais munição do que o máximo carregável mesmo com acerto ideal e suas fontes finitas, ajustar vida, eficiência ou recurso garantido. Não corrigir com munição invisível.
A meta é baixa conclusão a partir do 51, a ser definida por evidência de playtest; não há promessa de impedir todo jogador.

## Instrumentação de teste
Registrar semente, versão de conteúdo, trajetória, fontes de dano, cargas usadas, drops perdidos e estados de boss em logs locais opcionais. Simulação matemática de dano é uma aproximação; só playtest verifica diversão.
