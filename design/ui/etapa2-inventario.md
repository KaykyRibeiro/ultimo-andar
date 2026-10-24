# Etapa 2 — inventário, interação e pickups (HUD)

Tarefa T10 / UI_UX_DESIGNER. Estado: **proposta-etapa2**, entregue ao AGENT_MANAGER. Consumidores: T12 (WEB, `src/ui/**`), T11 (GAMEPLAY, campos em `src/shared/contract.ts`), T13 (QA).

Fontes: `CONC/sistemas/09_ui_ux_e_acessibilidade.md` ("Interação e comparação", "Acessibilidade", "Aceite"), [spec-sobrevivencia.md](../etapa2/spec-sobrevivencia.md) e [etapa2.json](../../src/data/etapa2.json) para regras e números, [contradicoes.md](../etapa2/contradicoes.md) (C-03 largar só por substituição, C-04 comparação não pausa), [guia-etapa2.md](../arte/guia-etapa2.md) para sprites de interação/loot, e [etapa1-hud.md](etapa1-hud.md) como base. `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.

Tudo de [etapa1-hud.md](etapa1-hud.md) continua valendo, salvo o que este documento muda. Unidades, tokens de cor, área de segurança da mira (32 × 32u ao redor do ponteiro), regra de painéis translúcidos (§4.7) e ganchos `data-hud` são herdados. Regras de jogo vêm do spec; aqui só estão posição, conteúdo, estados e textos. Posições, textos, tempos de feedback e nomes de campos são **proposta-etapa2**.

---

## 1. Princípios novos

1. **A comparação é um painel ao vivo, não um menu.** Não pausa, não pega o foco do teclado e não recebe clique. Movimento, mira e tiro seguem funcionando (spec "Situação de P07", C-04).
2. **Nada cobre a mira.** Rótulos, painel, prompts e marcadores desviam da área de segurança da mira. Se não houver lugar livre, eles encolhem ou somem; não ficam por cima.
3. **Um único alvo de E por vez.** Só o alvo ativo mostra o comando completo. Outros objetos próximos mostram uma etiqueta discreta (spec: "Exibir um único alvo ativo").
4. **Valores vivos.** Munição exibida no rótulo e no painel é sempre a do registro atual (spec: "Mostrar valores vivos").
5. **Sem DPS.** Nenhum número único de dano por segundo, em lugar algum (CONC 09; `comparison.showSingleDps = false`).

## 2. Novas cores e contraste

Medido com a fórmula WCAG 2.x (mesma da Etapa 1).

| Token | Hex | Uso | Contraste |
|---|---|---|---|
| cura | `#a8d7b5` (proposta de arte T09) | trecho de cura de coração na barra, `+10` | 11,82:1 sobre `#0b101b`; 6,10:1 sobre trilho `#354557` |
| moldura-comum | `#bdcad0` | contorno de raridade comum | 11,34:1 sobre `#0b101b` |
| interagível | `#69e1e8` | contorno do alvo ativo, tecla `[E]` | 12,26:1 sobre `#0b101b`; 7,05:1 sobre chão `#303e4c` |
| texto sobre chão | `#f5fbef` | só dentro de pílula com fundo `painel` | 18,05:1 (fundo do rótulo) |

`cura` e `vida` (`#ff6b7d`) têm só 1,71:1 entre si. Por isso o trecho de cura de coração tem **listras diagonais** e o texto `+10`, e a distinção não fica só na cor. Todo texto sobre o mundo fica dentro de uma pílula com fundo `painel` a 85%; nunca direto sobre o chão.

## 3. Wireframe — interação com inventário cheio

```text
x→ 0         100       200       300       400       500       600   640
 4 ┌──────────────────────────────────────────────────────────────────────┐
   │ ▐████████████▒▒░░░▌ 72/100     ONDA 2/3 · 3 restantes                │
   │ ⬮⬮⬯ 2/3 [Q]   ◆◇ [␣]                                                  │
36 ├──────────────────────────────────────────────────────────────────────┤
   │                                  ┌─ TROCAR ARMA · espaço [1] ── ● ao vivo ┐
   │                                  │            NA MÃO [1]    NO CHÃO      │
   │                                  │ nome       PISTOLA DE…   REVÓLVER DO… │
   │   ┌────────────────────┐         │ classe     pistola       revólver     │
   │   │REVÓLVER DO PORTEIRO│         │ …          …             …            │
   │   │Revólver · ■ Físico │         │ dano/ativ. 20            48 ▲         │
   │   │Comum · munição 2/5 │         │ intervalo  0,30 s        0,80 s ▼     │
   │   │(◔E) Segure p/ trocar│        │ …                                     │
   │   └────────────────────┘         │ ▰▰▰▰▰▰▱▱▱▱ segure [E] 0,5 s           │
   │        ⟡ arma no chão            └───────────────────────────────────────┘
   │      P07                    ┼ mira
   │                                                                      │
322├────────────┬──────────────────┬──────────────────┬──────────────────┤
   │            │▔[1]■ PISTOLA▔▔▔▔▔│ [2]■ ESCOPETA    │ [3]■ REVÓLVER    │
   │            │  3 / 48    COMUM │  1 / 4     COMUM │  6 / 18    COMUM │
356└────────────┴──────────────────┴──────────────────┴──────────────────┘
```

Wireframe do início normal (só W001), cartões 2 e 3 vazios:

```text
322├────────────┬──────────────────┬╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┬╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┤
   │            │▔[1]■ PISTOLA▔▔▔▔▔╎ [2]  VAZIO       ╎ [3]  VAZIO       ╎
   │            │ 12 / 48    COMUM ╎        —         ╎        —         ╎
356└────────────┴──────────────────┴╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┴╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘
```

## 4. Mudanças no HUD fixo

### 4.1 Cartões de arma (substitui o conteúdo de etapa1-hud §4.3; posições iguais)

Cartão de 112 × 28u nos mesmos x 144/264/384 e y 326 (ativo 322).

| Linha | Conteúdo |
|---|---|
| 1 (y +3) | selo `[n]`, ícone de elemento, nome curto; `+n` após o nome se `upgradeLevel > 0` (não ocorre nesta etapa) |
| 2 (y +14) | à esquerda `carregador / reserva`; à direita a raridade em texto (`COMUM`) em `texto-2` |
| base | barra de recarga de 2u (herdada) |

- **Elemento**: ícone de forma própria por elemento, mais o texto do elemento no rótulo e no painel. Nesta etapa só existe físico: rebite quadrado `■` (guia v0). Elementos futuros recebem formas diferentes, não só cores.
- **Raridade**: forma da moldura + texto. Comum = moldura `moldura-comum` com cantos recortados e marca inferior única (atlas `interacao/moldura-comum`, guia T09). O texto `COMUM` aparece sempre. Raridades futuras terão molduras com formas diferentes.
- **Afixos**: o cartão não lista afixos. Se `affixes.length > 0`, mostra um losango `◇n` (n = quantidade) antes da raridade. Com lista vazia, nada.

Estados novos do cartão:

| Estado | Visual (forma + texto) | Fonte |
|---|---|---|
| **espaço vazio** | Borda tracejada 1u `borda-painel`, sem fundo cheio, opacidade 60%. Linha 1 `[n]  VAZIO`, linha 2 `—`. Nunca fica ativo. | `weapons[n] = null` |
| **seleção de vazio recusada** (1/2/3 num espaço vazio) | Borda do cartão vazio passa a 2u sólida por 0,3 s e a linha 2 mostra `nada para equipar` por 0,8 s. Ativa não muda. Sem tremor. | evento `emptySlotSelected` |
| **arma recém-recolhida** | Cartão ativo com etiqueta `NOVA` no lugar da raridade por 1,5 s. | evento `weaponPickedUp` |
| **arma trocada** | Etiqueta `NOVA` no cartão substituído por 1,5 s. Texto de rejeição do canto superior esquerdo (etapa1 §4.1): `PISTOLA largada no chão` por 1,5 s. | evento `weaponReplaced` |
| **espaço travado pela comparação** | Cartão do espaço que será substituído ganha seta `▼` de 8u sobre o selo e borda 2u `interagível`. Os outros cartões não mudam. | `interaction.comparison.slot` |
| **arma vazia (0/0)** | Herdado ("SEM MUNIÇÃO", hachura). Continua selecionável (spec). | — |

Rolagem pula espaços vazios (spec). Os cartões continuam fixos pelo espaço (`[1]` sempre à esquerda).

### 4.2 Barra de vida — coração

- Coleta de coração: trecho recuperado aparece com **listras diagonais `cura`** por 0,6 s antes de virar preenchimento normal, e `+10` (ou o valor curado, se menor) em `cura` ao lado do número de vida por 0,8 s.
- Frascos: sem mudança (o coração não enche frascos). Se uma cura de frasco for cancelada porque o coração encheu a vida, o texto de rejeição mostra `Vida cheia — frasco não usado`.
- Fonte: evento `heartCollected { healed, health }`; `player.health`.

### 4.3 Tela de morte e Controles

- Tela de morte (etapa1 §7): a linha "Armas" lista os três espaços; espaço vazio aparece como `[n] —`.
- Controles (pausa): `E — Interagir: recolher arma, abrir caixa, comparar; segure 0,5 s para trocar`. O nome completo de cada arma, sua classe e o elemento aparecem na tela de Controles. A tecla vem de `bindings.interact`.

## 5. Rótulo de arma no chão

CONC 09: "Arma no chão mostra nome, classe, elemento e comando."

### 5.1 Etiqueta discreta (não alvo)

Para toda arma no chão a até **96 unidades** dos pés de P07 que não seja o alvo ativo: pílula de uma linha, altura 12u, com o nome curto (`REVÓLVER`) e o mini-contorno de raridade, a 60% de opacidade, centrada em (pickup.x, pickup.y − 40) em tela. Some além de 96. Não mostra comando. Objetivo: o jogador sabe o que está no chão sem poluir a arena.

### 5.2 Rótulo completo (alvo ativo de E)

Quando a arma é `interaction.target`:

```text
┌────────────────────────┐  128 × 46u, fundo painel 85%, borda 1u interagível
│ REVÓLVER DO PORTEIRO   │  L1: nome completo, texto
│ Revólver · ■ Físico    │  L2: classe · ícone + elemento, texto-2
│ Comum · munição 2/5    │  L3: raridade (texto) · carregador/reserva vivos
│ (E) Recolher           │  L4: tecla E (sprite interacao/tecla-e) + comando
└────────────────────────┘
```

O sprite de mundo da arma alvo ganha o contorno `interagível` (o contorno ciano e o losango já fazem parte do sprite, guia T09; o jogo só seleciona).

Texto do comando (L4), conforme estado:

| Condição | L4 | Fonte |
|---|---|---|
| há espaço livre | `(E) Recolher → espaço [n]` (n = menor vazio) | `interaction.target.action = "pickup"`, `freeSlot` |
| três espaços ocupados | `(E) Comparar e trocar` | `action = "compare"` |
| painel aberto, E não segurado | `(E) Segure para trocar` | `comparison` ≠ null, `hold.active = false` |
| E segurado | anel de progresso em volta da tecla (§7) + `Trocando…` | `hold.progress` |
| bloqueado por dash/cura | `(E) indisponível — curando` / `— em dash`, em `texto-2`, tecla com contorno tracejado | `interaction.blockedReason` |
| precisa soltar E (após troca, cancelamento ou E segurado desde antes) | `Solte E` em `texto-2` | `interaction.requiresRelease = true` |

### 5.3 Posição do rótulo

Âncoras relativas ao ponto do pickup `(px, py)` em tela (sprite de loot 40 × 40, pivô (20,32)):

| Âncora | Centro do rótulo |
|---|---|
| A — acima | (px, py − 36 − 23) |
| B — abaixo | (px, py + 10 + 23) |
| C — direita | (px + 24 + 64, py − 16) |
| D — esquerda | (px − 24 − 64, py − 16) |

Escolher a primeira âncora cujo retângulo (+4u de margem) não intersecta a área de segurança da mira, os painéis fixos, o painel de comparação nem a caixa do sprite de P07, e fica inteiro na tela. Histerese: manter a âncora atual enquanto for válida. Se nenhuma servir, mostrar só a tecla `(E)` de 16u sobre o pickup, se ela também não tocar a mira; caso contrário, nada. O aviso de munição perto de P07 (etapa1 §4.5) passa a desviar também do rótulo (o rótulo é posicionado primeiro).

## 6. Painel de comparação

Abre quando o jogo publica `interaction.comparison` (primeira pressão válida de E com três espaços ocupados). Fecha quando o campo volta a `null` (troca confirmada ou qualquer cancelamento do spec).

### 6.1 Posição

Painel de **288 × 156u** (título 12 + cabeçalho 9 + 13 linhas × 9 + rodapé 16 + margens 2). Quatro posições candidatas:

| ID | Retângulo (x, y) |
|---|---|
| R-alto | 340…628, 40…196 |
| L-alto | 12…300, 40…196 |
| R-baixo | 340…628, 164…320 |
| L-baixo | 12…300, 164…320 |

Ordem de preferência: primeiro o lado horizontal **oposto** a P07 (P07 com x de tela < 320 → R antes de L), alto antes de baixo. Escolher a primeira que não intersecta (+4u) a área de segurança da mira, a caixa do sprite de P07, o pickup alvo nem o rótulo do alvo. Histerese: trocar de posição só quando a atual conflitar; o conflito com a mira troca no mesmo quadro, os outros no máximo a cada 0,3 s. Se nenhuma servir, o corpo do painel some e fica só o rótulo do alvo com o anel (§5.2/§7). O painel volta quando houver lugar.

O painel nunca recebe clique (`pointer-events: none`): o mouse continua mirando e atirando. Não fica translúcido sobre a mira. Ele desvia.

### 6.2 Conteúdo

```text
┌─ TROCAR ARMA · espaço [1] ─────────────── ● ao vivo ┐  título 12u
│              NA MÃO [1]            NO CHÃO           │  cabeçalho de colunas
│ nome         PISTOLA DE SERVIÇO    REVÓLVER DO PORT… │
│ classe       pistola · ■ físico    revólver · ■ físico│
│ raridade     comum +0              comum +0          │
│ afixos       nenhum                nenhum            │
│ dano/ativ.   20 (1 alvo)           48 ▲ (+28,8 no 2º)│
│ intervalo    0,30 s                0,80 s ▼          │
│ custo        1 carga/ativação      1 carga/ativação =│
│ carregador   3 / 12                2 / 6 ▼           │
│ reserva      48 / 120              5 / 72 ▼          │
│ alcance      420                   450 ▲             │
│ área         alvo único            até 2 alvos em linha│
│ efeitos      nenhum                nenhum            │
│ troca        perde: cadência alta · ganha: perfuração│
│ ▰▰▰▰▱▱▱▱▱▱▱▱  segure [E] 0,5 s · [1-3] outra (fecha) │  rodapé 16u
└──────────────────────────────────────────────────────┘
```

Colunas: rótulos 64u (`texto-2`), "NA MÃO" 104u, "NO CHÃO" 112u (`texto`). Linhas de 8u com espaçamento 1u. Nomes longos são cortados com `…` e aparecem inteiros no rótulo do chão.

Campos (lista obrigatória do spec, `comparison.fields`):

| Linha | Conteúdo / formato | Fonte |
|---|---|---|
| nome | nome completo | `name` |
| classe + elemento | `family` em minúscula · ícone + `element` | `family`, `element` |
| raridade + aprimoramento | `comum +0` | `rarity`, `upgradeLevel` |
| afixos | nomes separados por vírgula ou **`nenhum`** escrito | `affixes[]` |
| dano/ativ. | número + significado (tabela 6.3) | `damagePerActivation`, `damageMeaning` |
| intervalo | segundos com 2 casas, vírgula decimal | `intervalSeconds` |
| custo | `n carga/ativação` (W003: `1 carga = 6 pellets`) | `ammoCost` |
| carregador | `atual / capacidade`, **vivo** | `magazine`, `magazineCapacity` |
| reserva | `atual / capacidade`, **vivo** | `reserve`, `reserveCapacity` |
| alcance | unidades de mundo | `range` |
| área | texto da tabela 6.3 | `area` |
| efeitos | lista ou **`nenhum`** escrito (nesta etapa, `nenhum` nos dois lados); a linha nunca é escondida | `effects[]` |
| troca | `perde: … · ganha: …` com os papéis da tabela 6.3 | `role` das duas definições |

Marcadores de diferença, **só na coluna NO CHÃO** e só em atributos da definição: `▲` = melhor para a arma do chão, `▼` = pior, `=` = igual. Sentido de "melhor": dano maior, intervalo menor, custo menor, capacidade de carregador e de reserva maiores, alcance maior. Nas linhas de carregador e reserva o marcador compara a **capacidade**, não a munição atual. Área, efeitos e troca não levam marcador (são qualitativos). As formas ▲▼= carregam o sentido; a cor (▲ `aliado`, ▼ `alerta`) é só reforço.

Não existe linha de DPS nem soma de pontuação. A eficiência por carga fica visível pelas linhas "dano/ativ." e "custo" lado a lado (CONC 09).

### 6.3 Textos por definição (UI, proposta)

| Definição | Dano/ativ. exibido | Área | Papel (linha "troca") |
|---|---|---|---|
| W001 | `20 (1 alvo)` | `alvo único` | `cadência alta, alvo único` |
| W002 | `48 (+28,8 no 2º)` | `até 2 alvos em linha; 2º recebe 60%` | `perfuração, cadência baixa` |
| W003 | `54 (6 × 9)` | `6 pellets em leque de 50°` | `leque curto, alcance 180` |

Valores vêm do contrato (`etapa1.json` /weapons, significado em `etapa2.json` /comparison/damageMeaning e /areaSources). Se dois papéis forem iguais (mesma definição), a linha troca mostra `mesma arma — muda só a munição`.

### 6.4 Estados do painel

| Estado | Visual | Fonte |
|---|---|---|
| **aberto, sem hold** | rodapé com barra vazia e `segure [E] 0,5 s` | `comparison`, `hold.active = false` |
| **segurando** | barra enche de 0 a 1 com `hold.progress`, 12 segmentos `▰` discretos; texto `trocando…` | `hold.progress` |
| **soltou antes de 0,5 s** | barra volta a vazio no mesmo quadro; painel continua; texto `soltou — segure de novo` por 1 s | evento `interactionHoldReleased` |
| **confirmado** | barra cheia com `✓` por 0,3 s, depois o painel fecha. Cartão recebe `NOVA` | evento `weaponReplaced` |
| **cancelado** | painel fecha; o motivo aparece por 1 s no lugar do rótulo do alvo: `fora de alcance`, `sem visão`, `espaço mudou`, `dash`, `cura`, `alvo sumiu`. Pausa e morte fecham sem texto. | evento `comparisonCancelled { reason }` |
| **munição mudou com o painel aberto** | números atualizam no mesmo quadro (tiro, cápsula, recarga concluída). Sem animação. | retrato |
| **recarga em curso na arma da mão** | linha carregador da coluna NA MÃO com `◔` e o texto `recarga será cancelada` em `alerta` | `reload.state` |
| **dano não letal** | nada muda (o spec não cancela por dano) | — |

O indicador `● ao vivo` no título (círculo cheio + texto) lembra que o jogo não pausou. Não pisca.

### 6.5 Teclado

O painel não tem foco nem elementos focáveis; tudo é feito com as teclas de jogo:

| Tecla | Efeito na comparação |
|---|---|
| E (primeira pressão) | abre |
| E segurado | avança o progresso; em 0,5 s confirma uma vez |
| soltar E | zera o progresso, mantém o painel |
| 1 / 2 / 3 ou rolagem | troca a ativa e **fecha** o painel (spec). Para substituir outra arma: selecionar o espaço e apertar E de novo. O rodapé diz isso: `[1-3] outra (fecha)`. |
| Espaço / Q | dash / cura: fecham o painel (spec) |
| Esc | fecha e abre a pausa, sem trocar |
| WASD, mouse | continuam movendo, mirando e atirando |

Leitor de tela: uma região `aria-live="polite"` fora da tela anuncia ao abrir: "Comparar Revólver do Porteiro com Pistola de Serviço, espaço 1. Segure E meio segundo para trocar." e, ao confirmar, "Revólver equipado; Pistola largada no chão". Isso é proposta; o restante do HUD continua `aria-hidden`.

## 7. Progresso do E segurado

- Visual principal: anel do atlas `interacao/progresso/f00…f15` sobreposto à tecla `interacao/tecla-e/pressionada`, centrado na tecla do rótulo do alvo (L4 de §5.2) e, sem rótulo, sobre o pickup. Índice do quadro = `floor(clamp(progress, 0, 1) × 15)` (guia T09). O quadro `f15` com ✓ só aparece com progresso 1 (500 ms).
- Visual secundário: barra de 12 segmentos no rodapé do painel (§6.4).
- `progress` vem do jogo (`hold.progress`, tempo de simulação não pausado); a UI não conta tempo.
- Tecla solta: sprite `tecla-e/normal`. Pressionada: `tecla-e/pressionada` (forma diferente, não só cor).
- Pausa: o progresso vai a 0 (spec) e o anel volta a `f00`. Ao continuar, o rótulo mostra `Solte E` se a tecla ainda estiver pressionada.
- Com espaço livre e em caixas não há hold: o anel não aparece.

## 8. Caixa de suprimento

| Estado | Visual | Fonte |
|---|---|---|
| **fechada, fora do alcance** | só o sprite `loot/caixa/fechada` (sem etiqueta discreta; a caixa se reconhece pelo lacre) | `crates[].opened = false` |
| **fechada, alvo ativo** | rótulo 112 × 34u, mesmas âncoras de §5.3: `CAIXA DE SUPRIMENTO` / `6 cápsulas` / `(E) Abrir`. Contorno `interagível`. | `interaction.target.kind = "crate"` |
| **bloqueada** (dash/cura) | L3 `(E) indisponível — …` como §5.2 | `interaction.blockedReason` |
| **abrindo / aberta** | sem rótulo; sprite `abrindo` e depois `vazia` (jogo). Pílula `+6 cápsulas no chão` por 1 s acima da caixa, desviando da mira. | evento `crateOpened` |
| **aberta** | nunca mais é alvo; sem rótulo | `opened = true` |

E numa caixa não usa hold (spec). Uma pressão abre.

## 9. Reserva cheia

Substitui a pílula `RESERVA CHEIA` da etapa1 §4.5, mesmas regras de posição (perto de P07, desviando da mira e do rótulo do alvo).

| Situação | Texto | Ícone |
|---|---|---|
| reserva da ativa cheia e outra arma tem espaço na reserva | `RESERVA CHEIA — troque de arma [2]` (lista as teclas dos espaços com espaço, ex. `[2] [3]`) | `MÁX` |
| reserva da ativa cheia e nenhuma outra tem espaço (ou não existe outra) | `RESERVA CHEIA — cápsula fica no chão` | `MÁX` |

Gatilho: evento `capsuleRejectedReserveFull` (já existe, uma vez por cápsula ao entrar no alcance, de novo após trocar de arma ou sair e voltar). Duração 1,5 s; no máximo uma exibição a cada 2 s. O cartão ativo mantém o sufixo `MÁX` na reserva (herdado). Ao trocar para uma arma com espaço, a cápsula é coletada pelo jogo no passo seguinte e o cartão mostra o `+1` herdado.

## 10. Coração e expiração de pickups

### 10.1 Coração

- No chão: sprite `loot/coracao/idle` (jogo). Sem etiqueta: a coleta é automática.
- Vida cheia e P07 dentro do raio de coleta (20): pílula `VIDA CHEIA — o coração fica no chão` por 1,5 s, no máximo uma vez a cada 2 s por coração. Fonte: evento novo `heartRejectedFullHealth`.
- Coletado: §4.2.

### 10.2 Aviso de expiração (cápsula e coração)

Spec: nos últimos 5 s ativos a UI pode indicar a expiração sem flashes (`groundVisualWarningSeconds = 5`); pausa e LOOT congelam a contagem.

- Marcador DOM sobre cada cápsula/coração com `remainingSeconds ≤ 5`, centrado em (x, y − 14) de tela: ampulheta `⧗` de 7 × 9u em `alerta` com contorno escuro 1u, e embaixo **5 pontos** de 2u (1 ponto por segundo restante, `ceil(remainingSeconds)`). É um marcador de forma e quantidade, sem piscar.
- Coração também troca para o sprite `loot/coracao/expirando` (jogo). Com "reduzir flashes", o jogo usa o quadro estático `expirando/f00` (guia T09). O marcador DOM não muda.
- Cápsula: o atlas não tem quadro "expirando". O marcador DOM é a única indicação. Pedir quadro ao GAME_ARTIST é pendência.
- Em PAUSED/LOOT/DEAD os pontos ficam congelados (o retrato não muda o tempo restante).
- O marcador não recebe clique e some se intersectar a área de segurança da mira (não desvia, porque está preso ao item).
- Com mais de 24 marcadores visíveis, mostrar só os 24 itens mais perto de P07, para não poluir (a renderização dos itens em si não tem limite; spec O-01).

## 11. Contrato de dados

Incremento sobre `src/shared/contract.ts` (`CONTRACT_VERSION` 1 → 2). Os nomes são proposta; T11 pode ajustar, avisando T12 pelo gerente, como na Etapa 1.

### 11.1 `HudSnapshot` — campos novos ou alterados

| Campo | Tipo | Nota / origem |
|---|---|---|
| `weapons` | `Array<HudWeapon \| null>` com comprimento 3; índice = espaço | **alterado**: `null` = espaço vazio |
| `HudWeapon.instanceId` | string | spec "Instância de arma" |
| `HudWeapon.family` | `"pistola" \| "revolver" \| "escopeta"` | `weaponDefinitions` |
| `HudWeapon.rarity` | string (`"comum"`) | |
| `HudWeapon.upgradeLevel` | inteiro | |
| `HudWeapon.affixes` | `string[]` (nomes de exibição) | lista vazia nesta etapa |
| `HudWeapon.stats` | `{ damagePerActivation, damageMeaning, intervalSeconds, ammoCost, range, area, effects: string[] }` | só leitura; usado pelo painel. `damageMeaning`/`area` = chaves de `comparison.damageMeaning`/`areaSources` |
| `bindings.interact` | string (`"E"`) | novo `BindingAction` `"interact"` |
| `interaction.target` | `null \| { kind: "weapon" \| "crate", id, screen: Vec2, screenBounds: Rect, action: "pickup" \| "compare" \| "open", freeSlot: number \| null, weapon: HudWeapon \| null }` | alvo único ordenado pelo spec; `weapon` = instância do chão com munição viva |
| `interaction.blockedReason` | `null \| "dash" \| "heal" \| "dead" \| "paused"` | E recusado agora |
| `interaction.requiresRelease` | booleano | E ainda pressionado após uma transação, cancelamento ou bloqueio |
| `interaction.hold` | `{ active: boolean, progress: number }` | 0…1, tempo de simulação |
| `interaction.comparison` | `null \| { pickupId, slot, current: HudWeapon, incoming: HudWeapon }` | `slot` travado; valores vivos |
| `groundWeapons[]` | `{ pickupId, instanceId, definitionId, shortName, rarity, screen: Vec2, distance: number }` | para etiquetas discretas (§5.1); `distance` em unidades de mundo até os pés |
| `crates[]` | `{ id, screen: Vec2, opened: boolean }` | |
| `capsules[]` | **alterado**: `{ id, screen: Vec2, remainingSeconds: number }` | |
| `hearts[]` | `{ id, screen: Vec2, remainingSeconds: number }` | |
| `arena.phase` | sem mudança | LOOT já existente |

Para manter o retrato barato: `groundWeapons`, `crates`, `capsules` e `hearts` podem vir sem os itens fora da tela; não há itens fora da tela nesta arena.

### 11.2 Eventos novos

| Evento | Carga mínima | Uso |
|---|---|---|
| `emptySlotSelected` | `slot` | §4.1 |
| `weaponPickedUp` | `slot, instanceId, definitionId, pickupId` | cartão `NOVA` |
| `comparisonOpened` | `pickupId, slot` | painel, `aria-live` |
| `interactionHoldStarted` | `pickupId` | anel |
| `interactionHoldReleased` | `pickupId, progress` | §6.4 |
| `comparisonCancelled` | `reason: "out-of-range" \| "line-of-sight-lost" \| "active-slot-change" \| "dash-start" \| "heal-start" \| "target-invalid" \| "pause" \| "death" \| "escape"` | texto do motivo (nomes = `interaction.cancelComparisonOn`) |
| `weaponReplaced` | `slot, pickedInstanceId, droppedInstanceId, droppedPickupId, position` | cartão, texto `… largada no chão` |
| `interactionRejected` | `reason: "dash" \| "heal" \| "dead" \| "paused" \| "requiresRelease"` | rótulo |
| `crateOpened` | `crateId, capsuleIds: string[]` | pílula `+6` |
| `heartSpawned` | `heartId, enemyId, x, y` | QA / render |
| `heartCollected` | `heartId, healed, health` | §4.2 |
| `heartRejectedFullHealth` | `heartId` | §10.1 |
| `heartExpired` | `heartId` | QA |

`capsuleSpawned` passa a aceitar `crateId` além de `enemyId`, e `capsuleId` vira string para os IDs `supply-01:0…5` do spec.

### 11.3 Ganchos para QA (`data-hud`)

| `data-hud` | Atributos |
|---|---|
| `weapon-n` (existente) | + `data-empty`, `data-rarity`, `data-instance`, `data-element`, `data-state` inclui `empty`, `locked`, `new` |
| `ground-label` | `data-target` (`true`/`false`), `data-pickup`, `data-action`, `data-anchor` (`A…D`/`key-only`/`hidden`) |
| `crate-label` | `data-crate`, `data-anchor` |
| `compare-panel` | `data-slot`, `data-pickup`, `data-position` (`R-alto`…/`hidden`), linhas `data-row="<campo>"` com `data-current` / `data-incoming` / `data-delta` (`up`/`down`/`equal`/`none`) |
| `hold-ring` | `data-progress`, `data-frame` (`f00…f15`) |
| `expiry-marker` | `data-item`, `data-kind` (`capsule`/`heart`), `data-dots` |
| `ammo-alert` (existente) | textos novos de §9 |

## 12. Critérios de usabilidade testáveis (U21+)

"Mesmo quadro" = ≤ 1 quadro de 60 Hz após o retrato que mudou. Área de segurança da mira = 32 × 32u ao redor do ponteiro.

| # | Critério | Verificação |
|---|---|---|
| U21 | No início normal, os cartões 2 e 3 aparecem como `VAZIO` com borda tracejada; apertar 2 ou 3 não muda a ativa e mostra `nada para equipar`. | e2e: `data-empty`, `activeSlot` antes/depois |
| U22 | Rolagem com um só espaço ocupado não muda nada; com dois, só alterna entre os ocupados. | e2e |
| U23 | Cartões mostram raridade em texto (`COMUM`) e moldura de forma; o ícone de elemento está presente em todos os ocupados. | DOM + captura em escala de cinza |
| U24 | Com P07 a ≤ 32 de uma arma no chão com visão livre, o rótulo completo mostra nome, classe, elemento, raridade, munição viva e comando. Fora do alcance ou atrás de mesa/fosso, só a etiqueta discreta (≤ 96) ou nada. | e2e com `setPlayerPosition` em 31, 32, 33 e atrás da mesa |
| U25 | Só existe um rótulo com `data-target=true` por vez, e ele bate com a ordenação do spec (distância, arma antes de caixa no empate, ID). | e2e com arma e caixa equidistantes |
| U26 | Com espaço livre, uma pressão de E recolhe; o cartão do menor espaço vazio fica ativo com `NOVA` e a munição parcial (2/5) no mesmo quadro. | e2e |
| U27 | Com três armas, a primeira pressão abre o painel sem pausar: durante o painel, tick avança, P07 se move e o tiro sai. | e2e: `tick`, posição e `shotFired` com painel aberto |
| U28 | O painel mostra todas as linhas de `comparison.fields` nas duas colunas, inclusive `nenhum` em afixos; não há texto "DPS" nem número único de dano por segundo no DOM. | e2e: `data-row` para cada campo; busca por `/dps/i` |
| U29 | Marcadores ▲▼= seguem o sentido da tabela §6.2 (ex. pistola na mão × revólver no chão: dano ▲, intervalo ▼, alcance ▲, capacidade de reserva ▼). | e2e: `data-delta` |
| U30 | Com o painel aberto, um tiro ou uma cápsula coletada muda o número exibido no mesmo quadro (valores vivos). | e2e |
| U31 | Segurar E: anel e barra avançam com `hold.progress`; `f15`/✓ só aparece com progresso 1 (≥ 0,5 s de simulação); soltar em 0,3 s zera no mesmo quadro e o painel fica. | e2e em passo manual: 18 e 30 passos |
| U32 | Depois da troca, manter E pressionado não faz uma segunda troca e o rótulo da arma largada mostra `Solte E`. | e2e |
| U33 | 1/2/3, dash, Q, sair do alcance e Esc fecham o painel e mostram o motivo (exceto pausa/morte, que fecham sem texto). | e2e por motivo, `comparisonCancelled.reason` |
| U34 | Rótulo do alvo, painel, pílulas e marcadores de expiração nunca intersectam a área de segurança da mira. | e2e: ponteiro varrendo uma grade de 16u sobre o painel e o rótulo nas 4 posições; comparar retângulos |
| U35 | Nenhum clique sobre o painel de comparação ou sobre um rótulo é bloqueado: o clique dispara normalmente (`pointer-events: none`). | e2e: clique sobre o painel gera `shotFired` |
| U36 | Caixa: o rótulo mostra `(E) Abrir`; uma pressão abre sem hold e mostra `+6 cápsulas no chão`; a caixa aberta nunca mais é alvo. | e2e |
| U37 | Reserva cheia com outra arma com espaço: a pílula diz `RESERVA CHEIA — troque de arma` com as teclas certas; sem outra arma com espaço, diz `cápsula fica no chão`. | e2e com `setWeaponAmmo` |
| U38 | Coração: com vida cheia aparece `VIDA CHEIA — o coração fica no chão`; ferida, a barra mostra trecho listrado e `+10` (ou o valor curado se faltar menos). | e2e com coração forçado pelo QA |
| U39 | Cápsula e coração ganham o marcador de ampulheta com 5 pontos aos 5 s restantes, um ponto a menos por segundo; em pausa e LOOT os pontos não mudam. | e2e em passo manual |
| U40 | Com "reduzir flashes", nenhum elemento novo (anel, marcadores, `NOVA`, painel) alterna opacidade/brilho mais de 3× por segundo. | e2e: registrar estilos por 1 s |
| U41 | Toda a interação (recolher, comparar, confirmar, cancelar, escolher outro espaço) funciona só com teclado, sem mouse. | e2e por teclado |
| U42 | Sessão moderada (proposta de playtest, não automatizada): 3 pessoas que não conhecem o jogo trocam a pistola pelo revólver sem ajuda em ≤ 20 s e dizem, olhando o painel, qual arma acerta dois alvos. | registro em `qa/` pelo QA |

## 13. Pendências e suposições

- **Quadro de cápsula expirando** não existe no atlas; o marcador DOM cobre a necessidade. Pedido opcional ao GAME_ARTIST.
- **`weapons` com `null`** muda um tipo público; precisa de concordância de T11/T12 (versão 2 do contrato).
- **IDs de cápsula como string** (`supply-01:0`) contrariam o tipo `number` atual de `capsuleId`; T11 decide o formato, e a UI só precisa de unicidade.
- **Textos por definição** (§6.3) e a linha "troca" são texto de UI; não são regras novas nem bônus de build (spec: "não inventar bônus").
- **Raio de 96 das etiquetas discretas**, posições do painel, tempos de feedback e o limite de 24 marcadores são proposta-etapa2 para playtest.
- **Pausa de acessibilidade na comparação** (CONC 04) continua fora desta fatia (C-04). Sem ela, a única forma de ler o painel com calma é ir a um lugar seguro ou usar LOOT.
- Persistência de configurações em `localStorage` é escopo de T12; a UI não muda por isso. Chave sugerida: `ultimo-andar.settings.v1`.
- Fora desta etapa: descarte avulso de arma (C-03), moedas/ímã, loja, baú, raridades além de comum, afixos com efeito, toque e gamepad.
