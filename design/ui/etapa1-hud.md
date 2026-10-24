# Etapa 1 — HUD, mira, pausa, morte e controles

Tarefa T04 / UI_UX_DESIGNER. Estado: **proposta-etapa1**, entregue ao AGENT_MANAGER. Consumidores: T06 (WEB, implementa em `src/ui/**`), T05 (GAMEPLAY, publica os campos em `src/shared/**`), T07 (QA).

Fontes: `CONC/sistemas/09_ui_ux_e_acessibilidade.md` (HUD de combate, Morte, Acessibilidade, Aceite), `CONC/sistemas/02_combate_mira_e_dash.md` (Entrada), [spec-combate.md](../etapa1/spec-combate.md) e [etapa1.json](../../src/data/etapa1.json) para todos os números de jogo, [guia de arte v0](../arte/guia-v0.md) para a paleta. `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.

Regra de leitura: o que vem da concepção ou do contrato de T02 é citado como tal; todo o resto (posições, limiares, cores novas, textos, tempos de feedback) é **proposta-etapa1** e pode mudar em playtest sem alterar o combate. Nenhum valor de jogo é definido aqui: o HUD só exibe o que o jogo informa.

---

## 1. Princípios

1. **O HUD nunca decide regra.** Ele lê um retrato do estado (seção 9) e reage a eventos. Se o retrato diz "recarregando 0,4/1,1 s", o HUD desenha isso; não conta tempo próprio.
2. **Nada cobre a mira.** A mira e uma área de segurança ao redor dela têm prioridade sobre qualquer texto flutuante.
3. **Nenhuma informação só por cor.** Todo estado tem também forma, texto, número ou preenchimento.
4. **Painéis fixos ficam sobre as faixas de parede.** A arena (640 × 352) quase preenche a tela lógica (640 × 360); os painéis ocupam a fileira superior e a inferior de parede estrutural, onde não há chão jogável.
5. **Feedback curto, estado persistente no lugar fixo.** Avisos flutuantes são breves; o estado continua visível nos cartões de arma e nos ícones do canto.

## 2. Espaço de tela

- Tela lógica 640 × 360 (`/display`). A página escala por inteiro `S` (T06). Neste documento, **1u = 1 pixel lógico = S pixels CSS**.
- Arena centralizada: mundo (0,0) → tela (0,4) (`/arena/alignInViewport` = center, margem de 4 em cima e embaixo).
- Fileira de parede superior: tela y 4…36. Inferior: tela y 324…356. Paredes laterais: x 0…32 e 608…640.
- HUD em camada DOM separada, acima do canvas, com as mesmas dimensões e escala (T06).
- Escala-alvo: **S ≥ 2** (janela ≥ 1280 × 720). Com S = 1 o HUD é renderizado igual, mas a pausa mostra o aviso "Janela pequena: aumente a janela para ler o HUD" (seção 6).
- Texto: fonte bitmap/monoespaçada de 8u de altura de caixa (16 px CSS em S = 2), sem suavização. Fonte externa só com licença aprovada; até lá, pilha de sistema monoespaçada (`ui-monospace, Consolas, monospace`). Números com algarismos de largura fixa para não "pular".

## 3. Wireframe (tela lógica 640 × 360)

```text
x→ 0         100       200       300       400       500       600   640
y
 4 ┌──────────────────────────────────────────────────────────────────────┐
   │ ▐██████████████░░░░▌ 72/100     ONDA 2/3 · 3 restantes     Esc pausa │ ← faixa de parede superior
   │ ⬮⬮⬯ 2/3 [Q]   ◆◇ [␣]                                                  │
36 ├──────────────────────────────────────────────────────────────────────┤
   │                                                                      │
   │        ┌──────────────┐                                              │
   │        │ RECARREGUE R │  ← aviso de munição (âncora A: acima)        │
   │        └──────────────┘                                              │
   │              P07                       ┼  ← mira (cursor)            │
   │              ▲ pés                                                   │
   │                         (arena jogável)                              │
   │                                                                      │
322├────────────┬──────────────────┬──────────────────┬──────────────────┤
   │            │▔[1]■ PISTOLA▔▔▔▔▔│ [2]■ REVÓLVER    │ [3]■ ESCOPETA    │ ← faixa de parede inferior
   │            │   3 / 48   ◔     │   6 / 18         │   6 / 13         │
   │            │▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁│                  │                  │
356└────────────┴──────────────────┴──────────────────┴──────────────────┘
               ↑ cartão ativo: borda dupla, elevado 4u, marcador ▔
```

Legenda: `█` vida, `░` vida perdida, `⬮/⬯` frasco cheio/vazio, `◆/◇` carga de dash pronta/recuperando, `■` emblema físico (rebite quadrado), `◔` relógio de recarga.

## 4. Elementos do HUD

Cores (contraste medido contra o painel `#0b101b`, fórmula WCAG 2.x; ver seção 10):

| Token | Hex | Uso | Contraste |
|---|---|---|---|
| painel | `#0b101b` a 85% | fundo dos painéis | — |
| borda-painel | `#536573` | contorno 1u do painel | 3,15:1 |
| texto | `#f5fbef` | texto principal, mira | 18,05:1 |
| texto-2 | `#bdcad0` | texto secundário, cartões inativos | 11,34:1 |
| trilho | `#354557` com borda `#83939e` | trilho de barras vazias | borda 6,01:1 |
| vida | `#ff6b7d` (**nova cor, proposta**) | preenchimento de vida | 6,93:1; 3,57:1 contra trilho |
| aliado | `#69e1e8` | dash pronto, frasco cheio, progresso | 12,26:1 |
| alerta | `#ffd28a` | avisos de munição, texto de alerta | 13,44:1 |
| perigo | `#f59b52` | vida crítica, sem munição | 8,78:1 |

`#ff6b7d` não existe na paleta v0 de GAME_ARTIST; precisa de concordância dele (o guia reserva laranja saturado a ameaças, por isso a vida não usa `#f59b52`).

### 4.1 Painel superior esquerdo — vida, frascos, dash

Painel: x 8…216, y 6…34 (208 × 28u), fundo `painel`, borda 1u.

| Elemento | Posição (u) | Conteúdo | Estados | Fonte de dados |
|---|---|---|---|---|
| Barra de vida | x 12, y 9, 100 × 8 | Preenchimento proporcional a `health/maxHealth`; trilho atrás. | **normal**; **dano**: trecho perdido fica branco (`texto`) e encolhe em 0,4 s; **cura em curso**: faixa listrada `aliado` mostrando `+min(35, falta)` à frente do preenchimento; **crítica** (vida ≤ 30%): borda 2u `perigo` + ícone `!` à esquerda da barra (forma, não só cor), pulso de 1 Hz desligado com "reduzir flashes"; **morta**: 0, barra vazia. | `player.health`, `player.maxHealth` (100, `/player/maxHealth`); `heal.*`; evento `damageTaken` |
| Número de vida | x 116, y 9 | `72/100`. Arredondar para cima para exibir (vida fracionária na lógica, spec "Disparo, dano e recarga"); exibir 0 apenas quando `health ≤ 0`. | igual à barra; cor `perigo` quando crítica | `player.health` |
| Frascos | x 12, y 21; 3 ícones 8 × 10, passo 10 | Um ícone por `maxFlasks` (3). Cheio = frasco preenchido `aliado`; vazio = só contorno `texto-2`. Seguido de `2/3` e da tecla `[Q]`. | **usando**: o frasco que será consumido enche de baixo para cima em `heal.progress` (0,65 s); **interrompido**: preenchimento volta, ícone contornado por 0,3 s e texto "Cura interrompida"; **rejeitado** (vida cheia / sem frasco): ícones tremem 2u por 0,2 s (sem tremor: borda pisca uma vez) e texto curto "Vida cheia" ou "Sem frascos" ao lado por 1 s. | `player.flasks`, `player.maxFlasks`, `heal.active`, `heal.progress`; eventos `heal*` |
| Cargas de dash | x 88, y 21; 2 losangos 10 × 10, passo 14 | Losango cheio `aliado` = pronta; losango contornado com preenchimento crescente de baixo para cima = recuperando (só a carga que está carregando avança; recuperação sequencial, 1,5 s). Seguido de `[␣]`. | **pronta / recuperando / vazia** (só contorno, sem preenchimento); **gasta**: a carga apaga com um contorno que se expande 0,15 s; **rejeitado** (sem carga): os dois contornos piscam `perigo` 2× em 0,3 s + forma `×` sobre o par. | `dash.charges`, `dash.maxCharges` (2), `dash.rechargeProgress` (0…1 da carga em recuperação); eventos `dashStarted`, `dashRejected`, `dashChargeRecovered` |
| Texto de rejeição | x 136, y 21 | Último texto curto ("Vida cheia", "Sem frascos", "Sem dash") por 1 s. | um de cada vez; o mais novo substitui | eventos de rejeição |

Escudo: `initialShield` = 0 na Etapa 1; não reservar espaço visível. Quando existir, entra à direita do número de vida (pendência fora da etapa).

### 4.2 Centro superior — onda e objetivo

Texto centralizado em x 320, y 9, largura máx. 200u, sem painel próprio (fundo `painel` 85% justo ao texto, padding 3u). Conteúdo derivado de `arena.phase`:

| `arena.phase` | Texto |
|---|---|
| `PRE_WAVE` | `Prepare-se — onda 1/3` |
| `WAVE` | `ONDA n/3 · k restantes` (k = vivos + avisos + pendentes da onda) |
| `BETWEEN_WAVES` | `Onda n concluída — próxima em breve` |
| `LOOT` | `ARENA LIMPA — colete as cápsulas` (sem contagem regressiva; cápsulas não expiram em LOOT) |

Fonte: `arena.phase`, `arena.waveIndex`, `arena.waveCount` (3), `arena.remaining`. CONC prevê aqui andar/ambiente/objetivo; nesta arena o objetivo é a onda. É proposta: o roteiro pede só os itens da seção 4.1/4.3, mas QA ganha uma leitura direta da sequência 2/4/6.

### 4.3 Painel inferior — três armas

Três cartões de 112 × 28u, espaçamento 8u, centralizados: x 144…256, 264…376, 384…496; y 326…354. Ordem e teclas fixas pelo espaço (`1`, `2`, `3`), não pela arma.

Conteúdo de cada cartão:
- Linha 1 (y +3): selo da tecla `[1]` (lido do mapa de teclas, não fixo no código), emblema físico `■`, nome curto: `PISTOLA` (W001), `REVÓLVER` (W002), `ESCOPETA` (W003). Nome completo aparece no tooltip e na tela de Controles.
- Linha 2 (y +14): `carregador / reserva`, ex. `3 / 48`. Carregador em `texto` 8u negrito; reserva em `texto-2`.
- Barra de 2u na base: progresso de recarga (0…1).

| Estado | Visual (forma + texto além de cor) | Fonte |
|---|---|---|
| **ativo** | Elevado 4u (y 322…350), borda dupla 2u `texto`, marcador `▔` de 24u sobre o selo. Opacidade 100%. | `activeSlot` |
| **inativo** | Borda 1u `borda-painel`, texto `texto-2`, opacidade 80%. | `activeSlot` |
| **munição baixa** (`magazine ≤ ceil(capacidade × 0,3)`, ou seja W001 ≤ 4, W002 ≤ 2, W003 ≤ 2, e `magazine > 0`) | Número do carregador em `alerta` + triângulo `▲` antes dele. | `weapons[i].magazine`, `magazineCapacity` |
| **carregador vazio** | `0` em `perigo` riscado por traço horizontal + texto `VAZIO` no lugar do nome por 1 s ao ocorrer. | idem |
| **sem munição** (carregador 0 e reserva 0) | Cartão inteiro com hachura diagonal 1u, texto `SEM MUNIÇÃO`. | `magazine`, `reserve` |
| **reserva cheia** | Reserva com sufixo `MÁX` (ex. `120 MÁX`). Explica por que a cápsula ficou no chão. | `reserve`, `reserveCapacity` |
| **aguardando cadência para recarregar** | Barra da base tracejada (sem avanço) + `◔` cinza. Spec: recarga começa após a cadência. | `reload.state = "waiting-cadence"` |
| **recarregando** | Barra da base enche em `reload.progress`; ícone `◔` gira por quadrantes (4 formas discretas, sem rotação suave se "reduzir tremor"). | `reload.state = "reloading"`, `reload.progress` |
| **recarga cancelada** | Barra esvazia de uma vez, `×` sobre o `◔` por 0,3 s. Números não mudam (spec: sem transferência parcial). | evento `reloadCancelled` |
| **recarga concluída** | Números atualizam no mesmo quadro do evento; brilho de 1 quadro no carregador (desligado com "reduzir flashes"). | evento `reloadCompleted` |
| **cápsula coletada** | `+1` acima da reserva do cartão ativo por 0,6 s. | evento `capsuleCollected` (com `slot`) |
| **cadência** (intervalo até o próximo tiro) | Sem indicador no cartão (W001 0,3 s é curto demais para ler). Exibido na mira (4.4). | — |

Somente o cartão ativo mostra recarga; trocar de arma cancela a recarga (spec), e o cartão anterior mostra o estado "cancelada".

### 4.4 Cursor de mira

Desenhado na camada HUD exatamente na posição do ponteiro, no mesmo quadro, sem suavização nem atraso. Cursor do sistema oculto sobre o canvas durante o combate (`cursor: none`) e visível em menus. A mira não é limitada pela arena: acompanha o ponteiro em toda a tela.

Forma base 15 × 15u: quatro braços de 5u × 1u em `texto` com contorno 1u `#0b101b` (legível sobre chão claro ou escuro), vão central de 3u, ponto central 1u. Variações por arma (forma, não cor):

| Arma | Forma |
|---|---|
| W001 | cruz simples |
| W002 | cruz + losango vazado 5u no centro (perfura) |
| W003 | cruz + dois colchetes laterais `( )` a 7u do centro (leque) |

| Estado | Visual | Fonte |
|---|---|---|
| **pronta** | forma base | `fire.canFire = true` |
| **cadência** | braços afastados 2u e voltam conforme `fire.cooldownProgress` | `fire.cooldownProgress` |
| **disparo bloqueado** (dash, cura, recarga, morte) | braços em `texto-2`, ponto central oculto | `fire.blockedReason` |
| **recarregando** | anel de 1u, raio 9u, enchendo no sentido horário com `reload.progress` (não cobre o centro) | `reload.progress` |
| **sem carga no carregador** | centro vira `×` 5u em `perigo` | `magazine = 0` da ativa |
| **raio morto** (cursor ≤ 8 unidades dos pés, `/aim/deadZoneRadius`) | braços tracejados + seta de 4u a 12u dos pés de P07 na direção da última mira válida, para mostrar para onde o tiro vai | `aim.inDeadZone`, `aim.angleDegrees` |

**Área de segurança da mira:** quadrado de 32 × 32u centrado no ponteiro. Nenhum aviso flutuante, rótulo ou texto transitório do HUD é desenhado dentro dela.

### 4.5 Aviso de munição perto do personagem

CONC: "Próximo ao personagem: aviso breve de munição baixa, sem cobrir a mira."

Pílula de texto `alerta` sobre `painel` 85%, altura 12u, largura conforme texto + 6u, com ícone de forma por tipo:

| Gatilho (arma ativa) | Texto | Ícone |
|---|---|---|
| entrou em munição baixa, reserva > 0 | `RECARREGUE [R]` | `▲` |
| carregador 0, reserva > 0 | `VAZIO — [R]` | `×` |
| munição baixa ou 0, reserva 0, outra arma com carga | `SEM RESERVA — troque [1-3]` | `⇄` |
| todas as armas com carregador e reserva 0 | `SEM MUNIÇÃO — pegue cápsulas` | `○` |
| sobre cápsula com reserva da ativa cheia | `RESERVA CHEIA` | `MÁX` |

Duração: aparece por **1,5 s** ao entrar no estado e de novo a cada tentativa de disparo ou recarga recusada (no máximo uma reexibição a cada 0,5 s). Some imediatamente quando o estado deixa de valer (recarga concluída, troca para arma com carga). O estado persistente fica no cartão de arma.

Posição: escolher, nesta ordem, a primeira âncora cujo retângulo (+4u de margem) **não** intersecta a área de segurança da mira, nem os painéis fixos, e fica inteiro dentro da tela. `(fx, fy)` = pés de P07 em coordenadas de tela:

| Âncora | Centro da pílula |
|---|---|
| A — acima da cabeça | (fx, fy − 70) |
| B — abaixo dos pés | (fx, fy + 16) |
| C — direita | (fx + 30 + largura/2, fy − 32) |
| D — esquerda | (fx − 30 − largura/2, fy − 32) |

Histerese: manter a âncora atual enquanto ela continuar válida; só reavaliar quando ela colidir. Se nenhuma servir, não mostrar a pílula (o cartão ainda mostra o estado). A pílula acompanha P07 a cada quadro e nunca recebe clique (`pointer-events: none`).

### 4.6 Canto superior direito

`Esc pausa`, x 632 alinhado à direita, y 9, `texto-2` a 60%. Some após o primeiro uso de Esc na sessão.

### 4.7 Painéis transparentes quando algo passa por baixo

O sprite de P07 tem 64u de altura acima dos pés; em y de mundo baixo (fileira 1) a cabeça entra na faixa superior. Telegráficos de E001 perto da parede inferior podem entrar na faixa inferior.

Regra: cada painel fixo (4.1, 4.2, 4.3) cai para **35% de opacidade** em 120 ms quando seu retângulo intersecta qualquer um destes: caixa do sprite de P07, área de segurança da mira, caixa do corpo ou da área anunciada de um E001 vivo, cápsula. Volta a 100% em 200 ms após 0,3 s sem interseção. Fonte: `player.screenBounds`, `aim.screen`, `threats[].screenBounds`, `capsules[].screen`.

## 5. Mapa de controles (Etapa 1)

Origem: CONC 02, "Entrada", e spec-combate. Todos os rótulos exibidos pelo HUD vêm de uma tabela de ligações (`bindings`), para o remapeamento futuro não exigir mudar o HUD.

| Ação | Padrão | Observações |
|---|---|---|
| Mover | W A S D | vetor normalizado; pode mover de costas à mira |
| Mirar | mouse | ponto do mundo sob o cursor |
| Disparar | botão esquerdo (manter) | `/combat/fireMode` = hold; bloqueado em dash/cura/recarga/pausa/morte |
| Recarregar | R | manual; sem recarga automática |
| Arma 1 / 2 / 3 | 1 / 2 / 3 | seleção direta do espaço |
| Percorrer armas | rolagem | rolar para baixo = próximo espaço (1→2→3→1); para cima = anterior. No máximo 1 troca a cada 100 ms para que um giro forte não salte duas |
| Dash | Espaço | direção = WASD; sem movimento, última mira válida |
| Cura | Q | 0,65 s; dash ou dano interrompe |
| Interagir | E | **sem uso na Etapa 1** (cápsulas são coletadas por proximidade); o HUD não mostra `[E]` |
| Pausa | Esc | abre/fecha; também volta um nível nos submenus |
| Menus | Tab / Shift+Tab, ↑ ↓, Enter, Espaço, Esc, mouse | foco visível; seção 6 |

Fora do escopo desta etapa, registrado como pendência: tela de remapeamento (exigida pela CONC), controle por toque (dois analógicos), controle de jogo (gamepad).

## 6. Pausa (Esc)

Gatilhos: Esc em combate; perda de foco da janela/aba (`blur`, `visibilitychange`) pausa automaticamente (proposta). Não pausa sobre a tela de morte.

Ao pausar: mundo congelado (o spec já congela todos os relógios), véu `#0b101b` a 70% sobre o jogo, cursor do sistema visível, mira oculta, painéis do HUD continuam visíveis atrás do véu.

```text
            ┌──────────────── PAUSA ────────────────┐
            │                                        │
            │   ▶ Continuar                 [Esc]    │  ← foco inicial
            │     Controles                          │
            │     Configurações                      │
            │     Reiniciar arena                    │
            │                                        │
            │   Laboratório · seed 707001            │
            └────────────────────────────────────────┘
               painel 240 × 168u, centro (320, 180)
```

| Item | Ação |
|---|---|
| Continuar | fecha a pausa. Esc faz o mesmo na raiz. |
| Controles | lista da seção 5, só leitura, com nomes completos das armas. Esc/Voltar retorna. |
| Configurações | Volume geral (controle deslizante 0–100, placeholder até existir áudio); `Reduzir tremor` (liga/desliga); `Reduzir flashes` (liga/desliga). Escopo de T06. Aplicação imediata, sem botão salvar. |
| Reiniciar arena | abre confirmação: "Reiniciar o laboratório? O progresso da tentativa será perdido." Botões `Cancelar` (foco inicial) e `Reiniciar`. Esc = Cancelar. |

Regras:
- Foco visível: contorno 2u `texto` + marcador `▶` à esquerda do item (forma além de cor). O foco nunca some; ao abrir, vai para o primeiro item.
- Teclado: ↑/↓ e Tab/Shift+Tab circulam; Enter/Espaço ativam; ←/→ ajustam o controle deslizante em 10.
- Mouse: passar por cima move o foco; clique ativa. Clique fora do painel não faz nada e **nunca** chega ao jogo (o véu captura todos os eventos de ponteiro).
- Ao continuar: o jogo ignora botões que já estavam pressionados. É preciso soltar e apertar o disparo de novo (e soltar WASD/Espaço) para agir. Evita tiro ou dash acidental na saída.
- S = 1: linha extra no painel, `Janela pequena: aumente a janela para ler o HUD`.

## 7. Tela de morte

Gatilho: evento `playerDied` (vida ≤ 0, confirmado atomicamente pelo jogo). Sequência:

1. t = 0: ações do jogador travadas pelo jogo; o HUD esconde a mira e os avisos flutuantes e mostra o cursor do sistema.
2. t = 0 … 0,8 s: animação de morte visível, sem sobreposição.
3. t = 0,8 s: véu 80% + painel. Os botões ficam **inativos por 0,6 s** (aparecem com 50% de opacidade) para que Espaço/Enter/clique ainda pressionados não reiniciem por acidente. Só um aperto novo, depois desse tempo, conta.

```text
          ┌──────────────── P07 CAIU ────────────────────┐
          │ Causa: Mordida — Rato de Cabo (14)           │
          │ Últimos 5 s: Rato de Cabo — 42 (3 mordidas)  │
          │                                              │
          │ Onda alcançada   2/3     Abates   5/12       │
          │ Tempo ativo      01:23   Seed     707001     │
          │ Armas  PISTOLA 0/12 · REVÓLVER 4/18 ·        │
          │        ESCOPETA 6/13                         │
          │                                              │
          │        ┌──────────────────────┐              │
          │        │ ▶ Tentar novamente   │  [Enter]     │ ← foco inicial
          │        └──────────────────────┘              │
          │ Morte válida só nesta sessão de laboratório. │
          └──────────────────────────────────────────────┘
              painel 300 × 200u, centro (320, 180)
```

| Campo | Conteúdo | Fonte |
|---|---|---|
| Causa | tipo de ataque + nome do inimigo + dano do golpe final | `playerDied.cause` |
| Últimos 5 s | maior fonte de dano na janela de 5 s antes da morte (CONC "Morte e estatísticas"): nome, soma, quantidade de golpes | `playerDied.topDamageLast5s` |
| Onda / abates | onda em que morreu de 3; inimigos mortos de 12 | `playerDied.waveIndex`, `kills`, `totalEnemies` |
| Tempo ativo | mm:ss, sem tempo pausado | `playerDied.activeSeconds` |
| Seed | 707001 | `playerDied.seed` |
| Armas | carregador/reserva das três na hora da morte | `weapons[]` |

Fora desta etapa: score (sem regra definida), resumo de build, "ver diário" e "menu" (não existem). A tela tem um único botão, sem botões desativados. Persistência: nenhuma (D-013); a linha final evita prometer o contrário.

"Tentar novamente" (Enter, Espaço ou clique) envia o comando `restart`. O jogo recria o estado inicial com a mesma seed. O HUD é reconstruído do primeiro retrato novo, sem guardar estado anterior (barras cheias, 2 frascos, 2 dash, cartões 12/48, 6/18, 6/13, onda "Prepare-se"). Esc nesta tela não faz nada.

## 8. Feedback de ações (resumo)

| Ação do jogador | Aceita | Recusada |
|---|---|---|
| Disparar | mira faz cadência; carregador −1 no cartão | sem carga: `×` na mira + pílula `VAZIO`; bloqueado: braços cinza |
| Recarregar R | anel na mira + barra no cartão | carregador cheio: nada (sem ruído visual); sem reserva: pílula `SEM RESERVA` |
| Trocar arma | cartão novo elevado no mesmo quadro; mira muda de forma | — (sempre aceita) |
| Dash | carga apaga | `Sem dash` + contornos piscando + `×` |
| Cura Q | frasco enchendo | `Vida cheia` / `Sem frascos` + tremor do ícone |
| Pegar cápsula | `+1` na reserva ativa | reserva cheia: pílula `RESERVA CHEIA` (no máximo 1× a cada 2 s por cápsula) |
| Levar dano | trecho branco na barra; vinheta vermelha de borda de 4u por 0,2 s (com "reduzir flashes": borda fixa sem pulsar, 0,3 s) | — |

"Reduzir tremor" desliga todo tremor de ícones e o tremor de câmera do jogo (flag para T05). "Reduzir flashes" troca piscadas e brilhos por mudanças estáticas de borda e limita qualquer alternância a ≤ 3 por segundo.

## 9. Contrato de dados que o HUD recebe

Proposta de nomes para T05/T06 alinharem em `src/shared/`. O HUD lê um **retrato** a cada quadro renderizado e recebe **eventos** para o feedback transitório. Retratos e eventos vêm só do jogo; o HUD só envia comandos (seção 9.3).

### 9.1 Retrato (`HudSnapshot`), lido por quadro

| Campo | Tipo | Origem / nota |
|---|---|---|
| `mode` | `"COMBAT" \| "PAUSED" \| "DEAD"` | estado global |
| `player.health` / `player.maxHealth` | número (fracionário) / 100 | `/player/maxHealth` |
| `player.shield` | número | 0 nesta etapa; reservado |
| `player.flasks` / `player.maxFlasks` | inteiro / 3 | `/player/healing` |
| `player.screenFeet` | `{x,y}` em u | pés convertidos para tela |
| `player.screenBounds` | retângulo em u | caixa do sprite 48 × 64 |
| `player.protected` | booleano | dash 0,12 s ou pós-dano 0,6 s (só leitura; uso opcional) |
| `heal.active` / `heal.progress` | booleano / 0…1 | 0,65 s |
| `dash.charges` / `dash.maxCharges` | inteiro / 2 | |
| `dash.rechargeProgress` | 0…1 ou `null` se cheio | carga que está recuperando |
| `dash.active` | booleano | |
| `activeSlot` | 0 \| 1 \| 2 | |
| `weapons[i]` | `{ id, shortName, name, element, magazine, magazineCapacity, reserve, reserveCapacity }` | `/weapons/*`; `shortName` é proposta desta UI |
| `reload.state` | `"idle" \| "waiting-cadence" \| "reloading"` | só da arma ativa |
| `reload.progress` | 0…1 | relativo a `reloadSeconds` |
| `fire.canFire` | booleano | |
| `fire.blockedReason` | `null \| "dash" \| "heal" \| "reload" \| "empty" \| "paused" \| "dead"` | |
| `fire.cooldownProgress` | 0…1 (1 = pronta) | `intervalSeconds` |
| `aim.screen` | `{x,y}` em u | posição do ponteiro já convertida |
| `aim.angleDegrees` | número | ângulo contínuo, leste = 0, horário |
| `aim.inDeadZone` | booleano | `/aim/deadZoneRadius` |
| `arena.phase` | `"PRE_WAVE" \| "WAVE" \| "BETWEEN_WAVES" \| "LOOT"` | |
| `arena.waveIndex` / `arena.waveCount` | 1…3 / 3 | |
| `arena.remaining` | inteiro | vivos + avisos + pendentes |
| `threats[]` | `{ screenBounds }` | corpos e áreas anunciadas de E001, só para 4.7 |
| `capsules[]` | `{ screen }` | só para 4.7 |
| `bindings` | mapa ação → rótulo de tecla | para selos `[1]`, `[R]`, `[Q]`, `[␣]` |
| `settings` | `{ volume, reduceShake, reduceFlashes }` | |

### 9.2 Eventos (fila por passo de simulação, entregues em ordem)

| Evento | Carga mínima | Uso no HUD |
|---|---|---|
| `shotFired` | `slot, activationId` | mira/cartão |
| `shotRejected` | `slot, reason: "empty" \| "blocked"` | `×`, pílula |
| `shotBlockedByWall` | `slot` | sem feedback de munição (não consome carga); opcional: faísca no cano (jogo) |
| `weaponSwitched` | `from, to` | cartões, forma da mira |
| `reloadStarted` / `reloadCancelled` / `reloadCompleted` | `slot`, `transferred` na conclusão | cartão, anel |
| `reloadRejected` | `slot, reason: "full" \| "noReserve" \| "state"` | pílula só para `noReserve` |
| `dashStarted` / `dashRejected` / `dashChargeRecovered` | `chargesLeft` | losangos |
| `healStarted` / `healInterrupted` / `healCompleted` / `healRejected` | `reason` (`"fullHealth" \| "noFlask" \| "dash"`), `healed` | frascos, barra |
| `damageTaken` | `amount, sourceName, attackId, healthAfter` | barra, vinheta |
| `capsuleCollected` | `slot` | `+1` |
| `capsuleRejectedReserveFull` | `capsuleId, slot` | pílula |
| `waveStarted` / `waveCleared` / `lootStarted` | `waveIndex` | centro superior |
| `playerDied` | `cause {attackName, enemyName, amount}`, `topDamageLast5s {enemyName, total, hits}`, `waveIndex, kills, totalEnemies, activeSeconds, seed` | tela de morte |
| `paused` / `resumed` / `restarted` | — | menus, reconstrução |

### 9.3 Comandos que o HUD envia ao jogo

`pause`, `resume`, `restart`, `setSetting(key, value)`. Nenhum outro: entrada de combate vai direto ao jogo, e o HUD não altera munição, vida nem timers.

### 9.4 Ganchos para QA

Cada elemento do HUD expõe `data-hud="<nome>"` e os valores mostrados em atributos (`data-value`, `data-state`), ex. `data-hud="weapon-1" data-state="active reloading" data-magazine="3" data-reserve="48"`. Assim T07 compara o DOM com `window.__ULTIMO_ANDAR__` sem ler pixels.

## 10. Critérios de usabilidade testáveis

Cada critério diz como verificar. "Mesmo quadro" = no máximo 1 quadro de 60 Hz (≤ 16,7 ms) depois do retrato que mudou.

| # | Critério | Verificação |
|---|---|---|
| U01 | Vida, frascos, dash, carregador/reserva e arma ativa no DOM batem com o retrato em todo quadro. | e2e: atributos `data-*` vs. `__ULTIMO_ANDAR__` após cada ação dos cenários do spec |
| U02 | Troca de arma por 1/2/3 e por rolagem atualiza cartão ativo e forma da mira no mesmo quadro. | e2e com 3 trocas por tecla e 3 por rolagem |
| U03 | Um giro de rolagem com vários entalhes em < 100 ms troca só um espaço. | e2e: despachar 3 eventos `wheel` em 50 ms |
| U04 | Recarga mostra progresso; interrompida por troca ou dash, os números ficam iguais (ex. 3/7 continua 3/7) e o cartão mostra "cancelada". | cenário "Recarga interrompida" do spec |
| U05 | A pílula de munição nunca intersecta o quadrado de 32 × 32u ao redor do ponteiro. | e2e: ponteiro nas 4 âncoras + 16 rumos com munição baixa; comparar retângulos |
| U06 | A pílula aparece ≤ 1 quadro após entrar em munição baixa e some em 1,5 s ± 1 quadro, ou ao sair do estado. | e2e com tempo de simulação |
| U07 | A mira é desenhada a ≤ 0,5u da posição do ponteiro, sem atraso. | e2e: mover ponteiro, ler `aim.screen` e o transform da mira |
| U08 | Esc pausa e retoma; todos os relógios do retrato ficam iguais durante a pausa (recarga, dash, cura). | e2e: pausar no meio da recarga por 2 s; progresso igual |
| U09 | Nenhum clique com o menu (pausa, confirmação ou morte) aberto gera tiro ou outro efeito no jogo. | e2e: clicar fora do painel; carregador e `activationId` inalterados |
| U10 | Após continuar, segurar o botão esquerdo pressionado desde a pausa não dispara; soltar e apertar dispara. | e2e |
| U11 | Todos os menus são operáveis só com teclado; o foco é sempre visível (contorno + `▶`); Tab circula sem sair do painel. | e2e por teclado + inspeção |
| U12 | Morte: o botão "Tentar novamente" ignora entrada nos primeiros 0,6 s após aparecer; depois, Enter reinicia. | e2e: Espaço segurado na morte e Enter em 0,3 s e 0,7 s |
| U13 | Depois de reiniciar, o HUD mostra o estado inicial do contrato (100/100, 2/3 frascos, 2 dash, 12/48 · 6/18 · 6/13, arma 1 ativa, "Prepare-se"). | e2e |
| U14 | A tela de morte mostra causa, maior fonte de dano dos últimos 5 s, onda, abates, tempo e seed vindos de `playerDied`. | e2e com morte forçada pelo gancho QA |
| U15 | Texto do HUD com contraste ≥ 4,5:1 sobre o painel; elementos gráficos de estado (barras, ícones, borda de foco) ≥ 3:1 contra o fundo adjacente. | cálculo WCAG dos tokens da seção 4 (valores já medidos) + inspeção de estilos computados |
| U16 | Teste em escala de cinza: cada estado da tabela 4.3 e da 4.4 continua distinguível por forma/texto. | captura com filtro `grayscale(1)` revisada pelo QA |
| U17 | Com P07 na fileira 1 ou a mira dentro de um painel, o painel cai para 35% em ≤ 120 ms. | e2e: posicionar P07 em (x, 41) de mundo |
| U18 | Em S = 2 (1280 × 720), a menor caixa de texto do HUD tem ≥ 16 px CSS de altura. | estilos computados |
| U19 | Com "reduzir flashes", nenhum elemento alterna brilho/opacidade mais de 3× por segundo; com "reduzir tremor", nenhum elemento do HUD se desloca por tremor. | e2e: registrar mudanças de estilo por 1 s em vida crítica e dash recusado |
| U20 | Teste de 5 minutos com 3 pessoas que não conhecem o jogo (proposta de playtest, não automatizado): em ≤ 10 s cada uma diz quantos frascos, cargas de dash e balas da arma ativa tem; 3/3 percebem a recarga necessária pelo aviso sem ajuda. | sessão moderada, registro em `qa/` pelo QA |

## 11. Pendências e suposições

- **Cor da vida `#ff6b7d`** fora da paleta v0: precisa de concordância de GAME_ARTIST/gerente.
- **Limiar de munição baixa (30%, arredondado para cima)** e todas as durações de feedback são proposta-etapa1 para playtest.
- **Nomes de campos/eventos** (seção 9) são proposta; T05 pode renomear, desde que o conteúdo seja o mesmo e T06 seja avisado pelo gerente.
- `playerDied.topDamageLast5s` e `cause.attackName` exigem que o jogo guarde um registro de dano dos últimos 5 s; isso não está no spec T02. Encaminhar ao gerente para T05.
- `arena.remaining` e `arena.phase = PRE_WAVE/BETWEEN_WAVES` derivam do spec (ondas e pendências), mas os nomes não existem lá.
- Fora desta etapa: remapeamento de teclas, toque, gamepad, texto ampliado, modo de alto contraste, legendas, volume por canal, score, diário, menu inicial, escudo, barra de boss, temperatura/bateria.
- A fonte bitmap definitiva fica para GAME_ARTIST; até lá, fonte de sistema monoespaçada.
