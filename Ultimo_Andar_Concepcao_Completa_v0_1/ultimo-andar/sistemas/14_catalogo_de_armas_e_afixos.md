# Regras complementares do catálogo de armas
São 50 armas de catálogo e dez exclusivas. Catálogo de consulta em [armas](../catalogos/03_armas.md).

## Raridade por progressão
Antes do andar 10: comum 70%, incomum 25%, rara 5%.
10–24: comum 40%, incomum 35%, rara 20%, épica 5%.
25–44: comum 20%, incomum 30%, rara 35%, épica 15%.
45+: incomum 15%, rara 40%, épica 35%, lendária 10%.
Exclusivas sempre lendárias, assinatura fixa, sem acesso pela rolagem acima. Uma arma comum lendária continua sendo comum quanto à origem de catálogo.
Uma arma tem zero afixos se comum, um se incomum/rara, até dois se épica/lendária. Afixos de área só em área; de dispersão só em arma com dispersão; crítico só onde há impacto direto.

## Fontes e limites
Escolher entre armas com introdução ≤andar e origem permitida. Nenhuma rolagem exige ter encontrado anteriormente. Recipiente garantido por andar evita depender de compras, mas não garante elemento perfeito.
Reforços de boss não dropam armas aleatórias: só cápsula, moeda e coração conforme sua classe, dentro do orçamento. Armas durante a batalha podem nascer de um único recipiente selado da arena, aberto ao concluir a primeira fase; não inclui exclusivas e não se renova ao recarregar. Pickup em combate segue troca manual.
Boss difícil garante arma rara ou superior ao fim; intermediário tem 35%; soberano garante sua exclusiva. O recipiente durante luta é a oportunidade de troca arriscada solicitada pelo proprietário.

## Dano próprio e ambiente
Projétil/área criado diretamente por arma do jogador não fere seu dono. Combustão e eletrificação de objetos do cenário podem ferir ambos os lados depois de aviso. Separar ownership do efeito de environmental_owner; não usar cor para decidir dano.
Armas aliadas não bloqueiam coleta nem empurram personagem através de estrutura.

## Compatibilidade de expansão
Novo elemento exige linha/coluna na matriz e revisão dos oito existentes. Nova arma exige ficha, ID, aquisição, economia e teste de teto de impactos. Efeito novo não deve criar uma exceção silenciosa à regra de uma carga por ativação.
