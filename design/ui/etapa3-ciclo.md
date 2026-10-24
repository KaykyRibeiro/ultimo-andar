# Etapa 3 — telas do ciclo (menu, cabine, andar, boss, saque, morte, pausa, gravação)

Tarefa T17 / UI_UX_DESIGNER. Estado: **proposta-etapa3**, entregue ao AGENT_MANAGER. Consumidores: T20 (WEB, implementa em `src/ui/**` e lê a gravação de `src/persist/**`), T18/T19 (GAMEPLAY, publica os campos e eventos em `src/shared/**`), T21 (QA).

Fontes: `CONC/sistemas/09_ui_ux_e_acessibilidade.md` (Cabine, Morte e estatísticas, Acessibilidade, Aceite), `01_fluxo_e_estados.md`, `06_elevador_loja_e_bau.md`, `13_enigmas_e_comerciante.md`, `11_pontuacao_e_estatisticas.md`; [spec-ciclo.md](../etapa3/spec-ciclo.md), [contradicoes.md](../etapa3/contradicoes.md) e [etapa3.json](../../src/data/etapa3.json) para todo número de jogo; [guia de arte da Etapa 3](../arte/guia-etapa3.md); bases [etapa1-hud.md](etapa1-hud.md) e [etapa2-inventario.md](etapa2-inventario.md); contrato atual [contract.ts](../../src/shared/contract.ts) (versão 2). `CONC/` = `Ultimo_Andar_Concepcao_Completa_v0_1/ultimo-andar/`.

Regra de leitura: o que vem da concepção, do spec T15 ou do JSON é citado como tal. Posições, textos, tempos de feedback, cores novas, nomes de campos e eventos são **proposta-etapa3** e podem mudar em playtest sem alterar regra. A UI não decide preço, saldo, estoque, transição ou gravação: só mostra o que o jogo e a camada de persistência informam e envia comandos.

Tudo das etapas anteriores continua valendo (tela lógica 640 × 360, 1u = S px CSS, painéis sobre as faixas de parede, mira, cartões de arma, rótulos de interação, comparação, marcadores de expiração), salvo onde esta especificação diz "substitui".

---

## 1. Princípios novos

1. **Sucesso só depois da gravação.** Compra, venda, serviço, retorno, entrada no andar e morte mostram "Salvando…" até o ACK da persistência (spec "Transações": "Não publicar tela 'comprado' antes do ACK"). Falha nunca aparece como sucesso.
2. **Uma operação por vez.** Com uma transição ou transação pendente, todos os botões que iniciam outra ficam inativos e dizem por quê (spec: "uma transição ativa por vez").
3. **Menu aberto = jogo surdo.** Todo menu, diálogo ou balcão captura teclado e ponteiro (véu com `pointer-events: auto`, `setInputEnabled(false)`). Nenhum clique chega ao canvas. Os rótulos e o painel de comparação *em combate* continuam `pointer-events: none` (Etapa 2).
4. **Ação irreversível pede pressão nova.** Venda, porta da cabine, entrada na arena, retorno, nova tentativa e sair para o menu têm confirmação com foco inicial na opção segura e botão de confirmação travado por um curto intervalo; tecla segurada de antes não conta.
5. **Pista antes da compra.** A previsão do Ascensorista aparece antes de qualquer botão de compra ficar ativo e continua visível em Preparar e Comprar (CONC 06 "Informação antecipada"; spec "Cabine e comércio").
6. **Nunca prometer o que não existe.** Pontuação diz "neste dispositivo"; sem ranking; sem baú, bancada, habilidades ou diário nesta fatia; a cabine do andar 2 é prévia e diz isso antes de qualquer compra.

## 2. Cores novas e contraste

Mesma fórmula WCAG 2.x das etapas anteriores (calculada com node). Tokens antigos inalterados.

| Token | Hex | Uso | Contra painel `#0b101b` | Contra trilho `#354557` |
|---|---|---|---|---|
| moeda | `#e8c66a` (**proposta**, derivado do latão `#c6ab72` da arte) | número e ícone ⬡ de moedas, preço | 11,52:1 | 5,94:1 |
| boss | `#f59b52` (= perigo) | preenchimento da barra do boss | 8,78:1 | 4,53:1 |
| transição | `#cd7943` (arte, "transição de fase") | selo `MUDANÇA DE FASE` | 5,81:1 | 3,00:1 |
| inativo | `#8796a1` (**proposta**) | texto de botão/linha indisponível (sempre acompanhado do motivo em texto) | 6,26:1 | 3,23:1 |
| foco | `#f5fbef` (= texto) | contorno 2u de foco + marcador `▶` | 18,05:1 | 9,31:1 |

O fundo de linha focada é `#1d2a3a` (texto sobre ele 13,80:1). O fundo sozinho não identifica o foco (1,31:1 contra o painel); o foco é sempre contorno 2u + `▶`, nunca só cor de fundo.

Formas além de cor usadas nesta etapa: moeda = hexágono `⬡` (igual à arte, "forma hexagonal dourada"); boss com armadura = escudo `⛨`, guarda aberta = losango vazado `◇` + texto; divisão de fase = entalhe vertical + `▼`; trancado = `⊘`; indisponível = texto riscado ou hachura + motivo; aviso = `⚠`; sucesso = `✓`; pendente = `◔` girando em 4 quadrantes discretos.

## 3. Mapa de telas e transições

```text
                 ┌──────────┐ Nova tentativa (ACK)   ┌───────────────┐ Abrir a porta (andar 1)
  carregar ──▶   │   MENU   │ ─────────────────────▶ │    CABINE     │ ──────────────┐
  página         │ §4       │ ◀── Menu ───┐          │ §8 balcão     │               ▼
                 └──────────┘ Continuar ──┼──▶ (estado salvo, §11.3 "restaurada")   ENTRADA §13
                       ▲                  │          └───────────────┘            "Preparando o andar…"
                       │                  │             ▲  Abrir a porta (andar 2)    │ ACK
                       │                  │             │  └──▶ FIM_FATIA §10         ▼
                  ┌────┴─────┐            │       RETORNO §7.3 ◀── confirmar ──  EXPLORACAO §5
                  │  MORTE   │ ◀── vida 0 (qualquer estado vivo) ───────────────  │ arena confirmada §5.5
                  │  §9      │                    ▲                               ▼
                  └──────────┘                    └──── SAQUE §7 ◀── boss morto ── BOSS §6
  PAUSA §11 (sobreposição): Esc, aba oculta, diálogo de confirmação, falha de gravação §12, restauração.
```

Cada transição tem um único dono visual (§13). Enquanto `flow.transition` não for `null`, nenhum comando de fluxo ou de economia é enviado (botões inativos com `Aguarde…`).

---

## 4. Menu inicial

Tela cheia, sem HUD de combate, fundo `#0b101b` com a cabine (`cabine/interior/f00`) a 30% à direita como decoração. Cursor do sistema visível.

```text
x→ 0                    200                   400                   640
 40   ÚLTIMO ANDAR                                (nome provisório)
 80   ┌──────────────────────────────────────┐
      │ ▶ Continuar                    [Enter]│ ← foco inicial quando existe
      │   Andar 1 · Exploração · sala 2 de 4  │   (cartão da tentativa)
      │   Tempo ativo 04:12 · salvo neste     │
      │   dispositivo                         │
      ├──────────────────────────────────────┤
      │   Nova tentativa                      │
      │   Controles                           │
      │   Configurações                       │
      └──────────────────────────────────────┘
          painel 240u, x 40…280, y 80…
300   Recorde neste dispositivo: 1 980 pts · maior andar concluído: 1
330   ⚠ (linha de estado da gravação, §4.2)
```

### 4.1 Itens

| Item | Quando aparece | Ação |
|---|---|---|
| Continuar | Só com tentativa viva, válida e compatível (`persist.menu.run.kind = 'live'`). | Restaura o estado confirmado, pausado (spec MENU). Abre "Tentativa restaurada" (§11.3). |
| Ver última tentativa | Com tentativa terminal (morte ou fim da fatia) e nenhuma viva. | Abre o resumo salvo (§9 ou §10) em modo leitura, com `Menu` e `Nova tentativa`. Nunca continua (spec "Leitura"). |
| Nova tentativa | Sempre que a gravação está disponível. | Sem tentativa viva: comando `newRun()`; mostra `Começando…` até o ACK e entra na CABINE. Com tentativa viva: confirmação §4.3 antes. |
| Controles / Configurações | Sempre. | Os mesmos de etapa1-hud §6, mais as linhas de ações novas (§14.4). |

O item inexistente não aparece desativado: some, e a linha de estado explica (ex.: "Nenhuma tentativa em andamento"). Ordem fixa: Continuar, Ver última tentativa, Nova tentativa, Controles, Configurações. Foco inicial: primeiro item presente.

### 4.2 Estados do menu (fonte: leitura da persistência, T20)

| `persist.menu.run.kind` | Cartão / linha de estado |
|---|---|
| `none` | "Nenhuma tentativa em andamento." |
| `live` | Cartão Continuar: andar, estado (`Cabine`, `Exploração · sala n de 4`, `Boss`, `Saque`), tempo ativo mm:ss. |
| `live-from-backup` | Cartão Continuar + `⚠ Recuperada da cópia de segurança: o progresso pode ter voltado alguns segundos.` |
| `terminal` | Item "Ver última tentativa" + "Última tentativa: caiu no andar 1" ou "Andar 1 concluído (fim da fatia)". |
| `incompatible` | `⚠ A tentativa salva é de outra versão do jogo e não pode ser continuada. Ela fica guardada; uma nova tentativa não a apaga.` (spec "Incompatibilidade… preservar backup"). |
| `corrupt` | `⚠ Os dados da tentativa estão danificados e não há cópia válida. Comece uma nova tentativa.` |
| `storage-unavailable` | `⚠ Este navegador não está permitindo salvar (janela privada ou permissão). Nada pode ser salvo neste dispositivo.` Nova tentativa fica inativa com esse motivo (ver pendência P-03). |
| perfil danificado | Linha extra: `O histórico local foi danificado e recomeçou do zero.` (spec: "Perfil corrompido não quebra página"). |

Recorde: `Recorde neste dispositivo: <score> pts` da tabela do modo/versão atual (`etapa3-score-v1`); sem recorde, a linha some. Nunca "ranking", "mundial" ou "global".

### 4.3 Nova tentativa com tentativa viva

Diálogo 280 × 120u: "Começar uma nova tentativa? A tentativa em andamento (andar 1, cabine) será encerrada e não poderá ser continuada." Botões `Cancelar` (foco inicial) e `Encerrar e começar`. O botão de confirmação fica inativo por 0,4 s. **Depende de regra:** o spec não define abandono (ver P-02).

---

## 5. HUD do andar (EXPLORACAO)

Wireframe com os elementos novos (o resto é etapa1-hud §3 e etapa2-inventario §3):

```text
x→ 0         100       200       300       400       500       600   640
 4 ┌──────────────────────────────────────────────────────────────────────┐
   │ ▐████████░░▌ 72/100       ANDAR 1 · SAGUÃO ESQUECIDO        ⬡ 12     │
   │ ⬮⬮⬯ 2/3 [Q] ◆◇ [␣]        ONDA 1/2 · 5 restantes            Esc pausa│
36 ├──────────────────────────────────────────────────────────────────────┤
   │                          ┌──────────────────────┐                    │
   │                          │ (E) Ir para a sala ▶ │  rótulo de porta   │
   │      P07                 └──────────────────────┘          ║ porta   │
   │                                                                      │
322├──────────── cartões de arma (Etapa 2) ─────────────────────────────────┤
```

### 5.1 Centro superior — andar, ambiente e objetivo (substitui etapa1-hud §4.2)

Bloco centralizado em x 320 (ou alinhado para caber), largura máxima 328u (x 224…552, entre o painel esquerdo, que termina em 216, e o de moedas, que começa em 560; texto maior é cortado com `…` e completo no `aria-label`), fundo `painel` 85% justo ao texto, padding 3u.

- Linha 1 (y 8): `ANDAR <floor> · <NOME DO AMBIENTE>` em `texto-2`. Fonte: `run.floor`, `run.environmentName` (`environment.name` = "Saguão Esquecido"). O nome só aparece depois da ENTRADA; na cabine, a previsão é o enigma (§8.4).
- Linha 2 (y 20): objetivo em `texto`, pela tabela abaixo. Fonte: `room.objective`.

| Sala / `room.objective.kind` | Fase (`objective.phase`) | Texto |
|---|---|---|
| R0 `reach-exit` | — | `Siga para a porta ▶` (seta = lado da porta de saída, `objective.exitSide`: ▶ ◀ ▲ ▼) |
| R1 `finite-waves` | `sealed` (portas trancadas, 1 s de espera) | `Portas trancadas — prepare-se` |
| | `wave` | `ONDA n/2 · k restantes` (k = vivos + avisos + fila, como na Etapa 1) |
| | `between-waves` | `Onda n concluída — próxima em breve` |
| | `complete` | `Sala limpa — portas abertas` (3 s), depois o próximo objetivo da rota (`objective.nextHint`, ex. `Próxima sala ▶`) |
| R2 `restore-energy-after-waves` | ondas | igual a R1 |
| | `terminal` | `Restaure a energia: terminal ◈ (E)` |
| | `complete` | `Energia restaurada — arena liberada ▶` |
| O1 `finite-waves` (opcional) | ondas | `OPCIONAL · ONDA n/2 · k restantes` |
| | `complete` | `Opcional concluído · +50 pts` (valor de `objective.bonusScore`) |
| Porta para O1 (vista de R1) | — | rótulo da porta diz `(E) Sala opcional ▲` (§5.4) |
| A1 | antes do boss | `Arena` (some quando a barra do boss aparece, §6) |

Sala já resolvida ao voltar: mostra `objective.nextHint` (ex. `Arena liberada ▶`). Não há minimapa nesta fatia (proposta futura).

### 5.2 Moedas (canto superior direito; substitui o texto `Esc pausa` de etapa1-hud §4.6, que desce para y 24)

Painel x 560…632, y 6…20: ícone `⬡` 8 × 8 em `moeda` + número alinhado à direita em `moeda`, algarismos de largura fixa.

| Estado | Visual | Fonte |
|---|---|---|
| normal | `⬡ 12` | `coins.balance` |
| moeda recolhida | `+1` (boss: `+35`) sobe 6u acima do número por 0,6 s; vários no mesmo segundo somam no mesmo `+n` | evento `coinCollected` (`value`) |
| saldo no limite | `⬡ 9007199254740991 MÁX` (texto reduzido para caber; o número inteiro fica no `aria-label`) | `coins.saturated` |
| na cabine | mesmo painel; o débito de uma compra só muda o número no ACK (§8.7) | idem |

O painel segue a regra de transparência de etapa1-hud §4.7. Moeda no chão: arte `ciclo-objetos/moeda/*`; aviso de expiração com o mesmo marcador de 5 pontos de etapa2-inventario §10.2 (fonte `coinPickups[].remainingSeconds`), compartilhando o limite de 24 marcadores (mais próximos de P07 primeiro).

### 5.3 Fios descobertos

A UI não desenha fio: a arte e o canvas mostram aviso (borda pontilhada, triângulo) e ativo (borda contínua, zigue-zague). A UI só registra o nome da causa na morte (`Fio descoberto (8)`) e a linha de dano.

### 5.4 Rótulos de interação novos (mesmo componente e âncoras de etapa2-inventario §5.2–5.3)

Ordem de alvo, raio 32 e teste de visão vêm do spec ("Interações novas herdam raio 32…"). A UI só mostra `interaction.target`. Linha 1 = nome do objeto, linha 2 = estado, linha 3 = comando.

| `target.kind` | Disponível | Indisponível (sem `(E)`, borda tracejada, `⊘`) |
|---|---|---|
| `door` | `Porta` / `(E) Ir para a sala ▶` (seta do lado) | `⊘ TRANCADA — termine a onda` |
| `door` (para O1) | `Porta` / `(E) Sala opcional ▲` | igual |
| `arena-door` | `Arena` / `(E) Entrar na arena…` (reticências = pede confirmação, §5.5) | `⊘ TRANCADA — restaure a energia` |
| `terminal` | `Terminal de energia ◈` / `(E) Restaurar energia` | `⊘ Sem energia — termine as ondas` |
| `container` | `Recipiente de arma` / `(E) Abrir` | `⊘ TRANCADO — restaure a energia`; aberto: nunca mais é alvo, pílula `Arma no chão` 1,5 s |
| `return` (SAQUE) | `Elevador` / `(E) Voltar à cabine…` | primeiro 1 s: `Aguarde…` com anel `◔` em `loot.interactionLockRemaining` |
| `weapon`, `crate` | Etapa 2 sem mudança | Etapa 2 |

Recusa (`interactionRejected` com motivo novo `locked`, `objective-pending`, `loot-locked`): pílula com o mesmo texto da linha indisponível por 1 s, no máximo 1× a cada 2 s.

### 5.5 Confirmação de entrada na arena

Ao apertar E no `arena-door`, o jogo pausa (`flow.pausedReason = 'confirm'`) e abre o diálogo (centro 320,180; 280 × 112u):

```text
┌──────────────── ENTRAR NA ARENA? ─────────────────┐
│ A porta se fecha atrás de você. Não dá para voltar │
│ à cabine até vencer o boss.                        │
│ Vida 72/100 · Frascos 2/3 · Ativa [1] PISTOLA 8/30 │
│                                                    │
│  [▶ Ainda não  Esc]        [ Entrar  E ]           │
└────────────────────────────────────────────────────┘
```

- Foco inicial `Ainda não`. Entrar: E (pressão nova), ou Enter/clique no botão `Entrar`. `Entrar` fica inativo 0,3 s após abrir.
- Clique nunca atravessa (véu). Ao fechar, o jogo exige soltar disparo/WASD/E (etapa1-hud §6).
- Confirmar envia `confirmArenaEntry()`; cancelar envia `cancelConfirmation()`. Fonte do texto: `player.*`, `slots`.

---

## 6. Barra do boss

Aparece quando `boss` deixa de ser `null` (entrada na arena); ocupa o centro superior no lugar do bloco §5.1.

```text
x→ 224                                                       552
 6 ┌──────────────────────────────────────────────────────────┐
   │ ZELADOR DAS CHAVES     ■ FÍSICO     FASE 1               │  y 8
   │ ████████████████████████▼░░░░░░░░░░░░░░░░░░   ⛨ GUARDA   │  y 20…28
   │                   ◫(35%)  │(60%)                         │
34 └──────────────────────────────────────────────────────────┘
```

Painel x 224…552, y 6…34, fundo `painel`, borda 1u.

| Elemento | Posição (u) | Conteúdo / estados | Fonte |
|---|---|---|---|
| Nome | x 228, y 8 | `ZELADOR DAS CHAVES` em `texto` | `boss.name` |
| Afinidade | após o nome, gap 16u | `■ FÍSICO` (emblema do elemento + texto; mesmo ícone dos cartões) | `boss.affinity` |
| Fase | após a afinidade | `FASE 1` / `FASE 2`; durante `PHASE_TRANSITION`: `⟳ MUDANÇA DE FASE` em `transição` com borda 1u | `boss.phase`, `boss.state` |
| Barra | x 228…488 (260 × 8), y 20 | Preenchimento `boss` = `health/maxHealth`, trilho atrás. Dano: trecho perdido branco que encolhe em 0,4 s (igual à vida). Sem número na tela (fica no `aria-label`: "Zelador das Chaves, 312 de 400"). | `boss.health`, `boss.maxHealth` |
| Divisão de fase | x 228 + 0,6 × 260 = 384 | Entalhe vertical 1u `texto` com vão de 1u na barra + `▼` 5u acima (y 15). Depois de cruzado, o entalhe vira `▽` vazado. | `boss.phaseThresholdFraction` (0,6) |
| Marca do suprimento | x 228 + 0,35 × 260 = 319, y 29…33 | Glifo `◫` 5u em `texto-2` abaixo da barra = caixa liberada a 35%. Ao liberar: vira `◫` em `alerta` + pílula `Suprimento liberado ◫` 2 s abaixo do painel. **Proposta:** pode ser removida se poluir em playtest. | `boss.supplyThresholds[]`, evento `bossSupplyUnlocked` |
| Vulnerabilidade | x 494…548, y 20 | Fora da janela: `⛨ GUARDA` em `texto-2`. Em `ARM_PINNED`/`FOLLOW_THROUGH`/`RECOVERY` (armadura 0): `◇ ABERTA` em `aliado`, borda 1u, e sublinhado que encolhe com `boss.armorWindow.remaining/total` (janela de 2,2 s quando o braço prende). | `boss.armorWindow` |
| Derrotado | barra inteira | Barra vazia, texto `DERROTADO ✓` no lugar da fase; painel some em 2 s. | evento `bossDefeated` |

- **Entrada (INTRO):** faixa sob o painel (y 40…60) `ZELADOR DAS CHAVES · afinidade ■ FÍSICO` por 2 s, sem cobrir a arena central nem a mira (CONC: "afinidade… exibida na entrada").
- **Reforços:** sem barras próprias (CONC 09). Ao começar um lote, pílula `REFORÇOS` 1,5 s abaixo do painel. Fonte: evento `bossReinforcementsQueued`.
- **Fase 2:** ao cruzar 60%, pulso único da borda do painel (desligado com "reduzir flashes": borda fixa 0,5 s) e selo `⟳ MUDANÇA DE FASE` enquanto `boss.state = PHASE_TRANSITION`.
- Transparência: o painel cai para 35% quando P07, a mira ou um telegráfico passa por baixo (etapa1-hud §4.7).
- Andar e ambiente ficam no `aria` e no menu de pausa durante o boss; a linha de objetivo não aparece.

---

## 7. SAQUE e retorno

### 7.1 Vitória

Evento `bossDefeated` com `survived: true` e estado `SAQUE`:
1. Barra: `DERROTADO ✓` (§6).
2. Centro superior (y 8/20): `ANDAR 1 · VITÓRIA` / `Aguarde… ◔` durante o primeiro 1 s (`loot.interactionLockRemaining` > 0; anel em quatro passos discretos), depois `Recolha o saque — (E) no elevador para voltar`.
3. Mira some: não há tiro em SAQUE (spec). Cursor do sistema escondido como em combate; o movimento continua.
4. Coleta automática só depois do bloqueio (jogo decide); a UI não mostra `+1` antes de `coinCollected`/`capsuleCollected`.

Se morte e boss acontecem no mesmo passo, vale MORTE (§9); a tela de morte mostra `Zelador das Chaves derrotado no mesmo instante — sem recompensa` (fonte `deathSummary.bossDefeatedSameStep`).

### 7.2 Confirmação de retorno

E em `return` (depois do bloqueio) pausa (`pausedReason = 'confirm'`) e abre o diálogo 300 × 136u:

```text
┌──────────────── VOLTAR À CABINE? ─────────────────┐
│ O andar 1 será concluído.                          │
│ ⚠ Ficarão no chão e serão descartados:            │
│    4 cápsulas · 1 moeda · REVÓLVER (comum)         │
│ Nada vai para a cabine sozinho.                    │
│                                                    │
│  [▶ Ficar  Esc]          [ Voltar à cabine  E ]    │
└────────────────────────────────────────────────────┘
```

- Lista vinda de `loot.leftBehind` (`capsules`, `coins` em valor, `weapons[]` com nome e raridade). Vazia: a linha `⚠` vira `Nada ficou no chão.`
- Foco inicial `Ficar`; confirmação inativa por 0,4 s; E (pressão nova) ou Enter no botão confirma → `confirmReturn()`.
- Arma exclusiva no chão (não existe nesta fatia): o mesmo diálogo nomeia a arma com `⚠` e o texto "Esta arma não volta à vitrine." (CONC 01). Previsto, sem caso de teste nesta etapa.

### 7.3 RETORNO

Véu `painel` 90% com `▲ Voltando à cabine…` e `◔ Salvando` até o ACK do `settlementId`. Sem botões nem entrada. ACK → CABINE preparando o andar 2 (§8.10). Falha → §12, mantendo o mesmo `settlementId` para tentar de novo (spec "Repetição retorna mesmo resultado").

---

## 8. Cabine e O Ascensorista

### 8.1 Layout

A cabine é um lugar seguro (sem dano, spawn ou relógio de pressão, spec CABINE). Todas as ações da cabine são alcançáveis pelo balcão, só com teclado, sem depender de andar até um ponto da sala (o spec não define geometria caminhável da cabine; ver P-05).

```text
x→ 0   16                         336 344                         632 640
 4 ┌──── painel vida/frascos/dash ────┐  CABINE · prepara o andar 1   ⬡ 40  ┐
36 ├──────────────────────────────────────────────────────────────────────┤
40 │                                  ┌[PREPARAR]─[COMPRAR]─[VENDER]──────┐│
60 │  ┌────────────────────────────┐  │                                   ││
   │  │  arte cabine/interior      │  │   conteúdo da aba (§8.3–8.6)      ││
   │  │  320 × 192  (16,60)        │  │   288 × 240u                      ││
   │  │  porta ◧        grade ▥ ☺  │  │                                   ││
   │  │                 Ascensorista│  │                                   ││
252│  └────────────────────────────┘  │                                   ││
256│  ┌ fala do Ascensorista ───────┐  │                                   ││
   │  │ "Os relógios pararam, mas o │  ├───────────────────────────────────┤│
   │  │  chão ainda tem pressa."  ⏎ │  │ ←/→ abas · ↑↓ itens · Enter · Esc ││
320│  └─────────────────────────────┘  └───────────────────────────────────┘│
322├──────────── cartões das três armas (sempre visíveis) ────────────────────┤
356└──────────────────────────────────────────────────────────────────────┘
```

- Arte: `cabine/interior/f00` (ou a animação a 2 fps; estática com "reduzir flashes") em x 16…336, y 60…252, sem escala. O guia de arte diz para não inferir áreas clicáveis dos pixels: a arte não tem cliques.
- Balcão: x 344…632, y 40…320. Abas y 40…56 (3 × 96u). Conteúdo y 60…300. Rodapé de teclas y 304…320.
- Painel de detalhes (sobre a arte, x 16…304, y 64…220): aparece só quando uma arma está em foco (oferta, venda ou substituição), com o conteúdo do painel de comparação de etapa2-inventario §6.2 (mesmas 13 linhas, sem DPS). Comparação: oferta × arma ativa; na substituição, oferta × espaço escolhido; na venda, só a arma vendida (coluna única).
- Fala: x 16…336, y 256…320. Fonte `cabin.dialogue`. Enter/clique pula a fala atual; nenhuma informação mecânica só existe na fala (CONC 13 Aceite): o enigma fica fixo na previsão (§8.4).
- Centro superior: `CABINE · prepara o andar <preparingFloor>`. Moedas no painel §5.2. Cartões de arma de etapa2-inventario §4.1 no lugar de sempre: **as três armas estão visíveis em todas as abas** (CONC 09).
- Mira oculta e cursor do sistema visível na cabine inteira. Não há tiro nem dash (spec).

### 8.2 Abrir, fechar e abas

- Ao entrar na cabine (início da tentativa ou depois do retorno), o balcão abre sozinho na aba **Preparar**, com a previsão no topo. A fala inicial é o enigma (§8.4).
- Abas em `role="tablist"`: ←/→ trocam de aba quando o foco está nas abas; `[` e `]` trocam de qualquer ponto do balcão; Home/End vão à primeira/última. Tab entra no conteúdo; Shift+Tab volta às abas.
- Esc dentro de um subpasso (substituição, diálogo) volta um nível; Esc na raiz do balcão abre a pausa (§11.1). Não há "fechar balcão" para andar, porque andar na cabine não é necessário nesta fatia (P-05).
- Teclas de jogo dentro do balcão (o jogo está com `setInputEnabled(false)`; a UI envia comandos): `R` = `Recarregar arma ativa`, `Q` = `Usar frasco`, `1`/`2`/`3` = escolher a arma ativa (comando `selectSlot`; no passo de substituição escolhem o espaço). As teclas vêm de `bindings`.

### 8.3 Aba Preparar

```text
┌ PREVISÃO ─────────────────────────────────────────┐ y 60…112
│ Próximo: andar 1 · ambiente não decifrado         │
│ "Os relógios pararam, mas o chão ainda tem        │
│  pressa."                      ⚡▲ novo risco      │
└───────────────────────────────────────────────────┘
  Vida      72/100                                    y 118
  Frascos   ⬮⬮⬯ 2/3        Dash ◆◆ 2/2              y 130
  Proteção  nenhuma                                   y 142
▶ Recarregar arma ativa [R]   [1] PISTOLA 4/12 · 30   y 156  (linha 18u)
  Usar frasco [Q]                                     y 174
  Chão da cabine: REVÓLVER 6/18 · Recolher [E]        y 192  (uma linha por arma descartada)
  ─────────────────────────────────────────────────
  Abrir a porta…                          [Enter]     y 280
```

| Linha | Estados | Fonte |
|---|---|---|
| Recarregar arma ativa | ativa; `inativa: carregador cheio`; `inativa: sem reserva`; `recarregando ◔` com barra (cartão da arma também mostra, Etapa 1) | `slots[activeSlot]`, `reload` |
| Usar frasco | ativa; `inativa: vida cheia`; `inativa: sem frascos`; `curando` com o frasco enchendo (Etapa 1) | `player.*`, `heal` |
| Chão da cabine | uma linha por arma descartada nesta visita: `NOME m/r · Recolher [E]`. Com espaço livre recolhe; com três armas, abre o passo de substituição de §8.5 sem preço (texto do botão `Trocar`, sem moedas). Some ao sair. Sem armas descartadas, a linha some. | `cabin.floorWeapons[]` |
| Abrir a porta… | sempre ativa, salvo transação pendente; abre o resumo §8.9 | — |

Proteção: o escudo é 0 nesta fatia; a linha diz `nenhuma` (o resumo da CONC 09 pede "proteção").

### 8.4 Previsão e enigma (comum a Preparar e Comprar)

- Caixa fixa no topo das abas Preparar e Comprar (y 60…112): `Próximo: andar <n> · ambiente não decifrado` + o texto do enigma entre aspas, em `texto`, até 3 linhas.
- **Primeiro encontro do risco:** chip `⚡▲ novo risco` à direita (triângulo e raio iguais ao aviso do fio na arte), só quando `cabin.hint.firstEncounterSymbol` vem preenchido (CONC 13: "pequeno símbolo extra para aprendizado").
- O enigma nunca revela boss nem a melhor arma; a UI não escreve nada além de `cabin.hint.text` (CONC 13 Regras).
- **Gate de compra:** o jogo só aceita compra depois de a pista ter sido mostrada. A UI envia `markHintShown(visitId, hintId)` no primeiro quadro em que a caixa de previsão está visível e sem nada por cima. Até o jogo responder `cabin.hint.shown = true`, cada linha de compra mostra `inativa: leia a previsão`. Na prática o balcão abre já com a previsão, então isso dura um quadro; o estado existe para o reload e para QA.
- Recarregar a página não troca o enigma (spec: hintId estável). O chip segue só o dado do jogo (`firstEncounterSymbol`); a UI não guarda estado próprio sobre ele.
- Cabine do andar 2: a caixa vira `ENCERRAMENTO` (§8.10).

### 8.5 Aba Comprar

```text
┌ PREVISÃO (§8.4) ──────────────────────────────────┐ y 60…112
  ARMAS                                              y 116
▶ ■ PISTOLA DE SERVIÇO  comum           47 ⬡  [1]→  y 128  (linhas 18u)
  ■ REVÓLVER DO PORTEIRO comum          68 ⬡  faltam 28
  ■ PISTOLA DE SERVIÇO  comum           47 ⬡  ESGOTADO
  ■ REVÓLVER DO PORTEIRO comum          68 ⬡
  SUPRIMENTOS                                        y 204
  ▤ Pacote 18 cápsulas · 2 restantes    19 ⬡  → [1] reserva 30/120
  ⬮ Frasco de cura · 2 restantes        26 ⬡
  ✚ Curativo (+35 vida) · 1 uso         21 ⬡
  ⟳ Atualizar armas · 1 uso             21 ⬡
  ─────────────────────────────────────────────────
  Saldo 40 ⬡ → 21 ⬡ após a compra em foco            y 288
```

Valores de exemplo do spec (preparando o andar 1, saldo inicial 40). Ícones de 32×32 do atlas `loja` aparecem no painel de detalhes (§8.1), não nas linhas; nas linhas vai um glifo de 8u.

Colunas da linha (288u, padding 6): glifo + nome (até 22 caracteres) · raridade em texto · preço `n ⬡` em `moeda` alinhado à direita · coluna de estado (até 12 caracteres).

| Estado da linha | Visual (texto além de cor) | Fonte |
|---|---|---|
| disponível, com espaço | estado `→ [n]` (espaço que vai receber: menor vazio) | `offer.available`, `cabin.freeSlot` |
| disponível, inventário cheio | estado `trocar…` | `freeSlot = null` |
| sem saldo | preço em `inativo`, estado `faltam n` | `offer.price`, `coins.balance` |
| esgotado / já usado | linha toda `inativo` riscada, estado `ESGOTADO` ou `USADO` | `offer.available = false`, `service.remaining = 0` |
| bloqueado por regra | estado curto + motivo no rodapé ao focar (ex.: pacote: `sem espaço para 18 na reserva de [1]`; frasco: `frascos cheios 3/3`; curativo: `vida cheia`) | `service.blockedReason` |
| antes da pista | estado `leia a previsão` | `cabin.hint.shown` |
| pendente | `◔ Salvando…` na linha; todas as outras linhas inativas com `aguarde` | `cabin.pendingTx` |
| prévia (andar 2) | estado `PRÉVIA`, preço visível, nenhuma ação | `cabin.preview` |

O pacote de cápsulas sempre informa o destino (`→ [n] reserva r/cap`), porque a entrega é atômica na reserva da arma ativa (spec "Pacote… só se houver espaço para todas"). Se não couber, o motivo diz qual tecla de arma trocar, como na Etapa 2.

**Compra com espaço livre** (Enter/clique numa linha disponível): diálogo curto 260 × 96u `Comprar REVÓLVER DO PORTEIRO por 68 ⬡? Vai para o espaço [2].` Botões `Cancelar` / `Comprar` (foco inicial `Comprar`: compra com espaço não é destrutiva e o saldo só sai no ACK). Serviços (pacote, frasco, curativo, atualização) usam o mesmo diálogo com o efeito em texto: `+18 cápsulas na reserva de [1] (30 → 48)`, `Frascos 2 → 3`, `Vida 72 → 100`, `Novas ofertas de armas; suprimentos não mudam`.

**Compra com três armas — substituição:**

```text
┌ COMPRAR REVÓLVER DO PORTEIRO · 68 ⬡ ───────────────┐
│ Qual arma sai?                                     │
│  ( ) [1] PISTOLA DE SERVIÇO  4/12 · 30             │
│  (•) [2] PISTOLA DE SERVIÇO 12/12 · 0      ← foco  │
│  ( ) [3] REVÓLVER DO PORTEIRO 2/6 · 0              │
│ A arma que sai fica no chão da cabine. Você pode   │
│ recolhê-la até sair. Vender é outra ação.          │
│ Saldo 80 ⬡ → 12 ⬡                                  │
│  [ Cancelar  Esc ]     [ Confirmar troca · 68 ⬡ ]  │
└────────────────────────────────────────────────────┘
```

- Grupo de rádio: ↑/↓ ou `1`/`2`/`3` escolhem; nenhum espaço vem marcado (o jogador escolhe). `Confirmar troca` fica inativo até haver escolha e por 0,3 s depois de cada mudança de escolha.
- O cartão do espaço escolhido, embaixo, mostra `SAI ▼` (mesmo marcador de etapa2-inventario §4.1). O painel de detalhes compara a oferta com o espaço escolhido.
- **Só debita na confirmação** (spec: "Moedas só são debitadas quando troca e destino… forem confirmados"). Cancelar não mostra "reembolso": nada foi cobrado.
- Confirmar envia `buyWeapon(offerId, replaceSlot)`. Depois do ACK, a arma antiga aparece em Preparar › Chão da cabine.

**Atualizar armas:** o diálogo avisa `As 4 ofertas de armas serão trocadas por novas. Isto só pode ser feito 1 vez nesta visita.` Foco inicial `Cancelar` (consome um uso único).

### 8.6 Aba Vender

```text
  SUAS ARMAS                                         y 60
▶ [1] PISTOLA DE SERVIÇO comum · 4/12 · 30
      encontrada · recebe 14 ⬡             Vender…   (linhas 28u, 2 linhas)
  [2] REVÓLVER DO PORTEIRO comum · 6/6 · 0
      comprada por 68 · recebe 20 ⬡        Vender…
  [3] VAZIO                                          (não focável)
  ─────────────────────────────────────────────────
  A munição não aumenta o valor de venda.           y 280
  Armas no chão da cabine: recolha para vender.
```

- Valor de venda vem do jogo (`cabin.sellQuotes[].value`); a UI não calcula. Exemplos do spec: W001 encontrada 14, W002 comprada por 68 → 20, W002 encontrada 20.
- A origem aparece em texto (`encontrada` / `comprada por n`) para explicar o valor (spec: "acquisitionOrigin").
- Só armas equipadas se vendem nesta fatia (spec: "Venda de arma equipada"); ver P-06.

**Confirmação de venda (prevenção de venda acidental):**

```text
┌──────────────── VENDER REVÓLVER DO PORTEIRO? ──────────────┐
│ Você recebe 20 ⬡ (saldo 12 → 32).                          │
│ A venda é definitiva: a arma some e não volta à vitrine.   │
│ ⚠ É a sua arma ativa. A ativa passa a ser [1] PISTOLA.     │
│ ⚠ Esta é sua única arma. Você ficará sem nenhuma.          │  (só quando for a última)
│                                                             │
│  [▶ Cancelar  Esc]            [ Vender por 20 ⬡  ◔ ]        │
└─────────────────────────────────────────────────────────────┘
```

1. Abrir: Enter/clique em `Vender…`. **Foco inicial `Cancelar`**; Enter logo em seguida cancela.
2. `Vender por n ⬡` fica **inativo por 0,6 s** (anel `◔` completando); só uma pressão *nova* depois disso conta (tecla ou botão já pressionado ao abrir é ignorado). Repetição automática de tecla nunca confirma.
3. O nome da arma está no título e no botão é o valor; não há "Sim/Não" genérico.
4. Arma exclusiva (fora desta fatia): acrescenta a fala do Ascensorista "Essa peça não volta para a vitrine. Tem certeza?" (CONC 13) e o nome em `alerta`. Previsto, sem caso de teste nesta etapa.
5. Confirmar envia `sellWeapon(slot, instanceId)` com o `instanceId` mostrado; se a arma do espaço mudou no meio, o jogo rejeita e a UI mostra `A arma mudou; confira de novo.`
6. Vender a última arma é permitido, com o aviso; o resumo da porta avisa de novo (§8.9) sem impedir.

### 8.7 Estados de transação (todas as ações econômicas)

| Fase | O que a UI mostra | Fonte |
|---|---|---|
| enviada | linha/diálogo em `◔ Salvando…`; demais ações econômicas inativas com `aguarde`; saldo e cartões **sem mudança** | `cabin.pendingTx = { txId, kind }` |
| confirmada (ACK) | saldo, cartões, estoque e chão mudam no mesmo quadro; toast `✓ Comprado: REVÓLVER DO PORTEIRO` / `✓ Vendido por 20 ⬡` / `✓ +18 cápsulas em [1]` por 2 s (`aria-live="polite"`) | evento `transactionCommitted` |
| rejeitada pelo jogo | nada muda; toast com o motivo (tabela abaixo) por 3 s | evento `transactionRejected` |
| falha de gravação | §12; ao fechar o aviso, nada mudou e a linha volta ao estado anterior; tentar de novo reenvia o mesmo `txId` | `persist.failure` |

| `reason` | Texto |
|---|---|
| `insufficient-coins` | `Moedas insuficientes: faltam n ⬡` |
| `sold-out` / `used` | `Esgotado nesta visita` / `Já usado nesta visita` |
| `reserve-space` | `Reserva de [n] sem espaço para 18 — escolha outra arma ativa` |
| `flasks-full` | `Frascos cheios (3/3)` |
| `full-health` | `Vida cheia — o curativo não foi usado` |
| `hint-not-shown` | `Leia a previsão antes de comprar` |
| `stale-revision` | `A loja foi atualizada; confira de novo` (a UI relê o retrato) |
| `preview` | `Prévia — compras desativadas nesta versão` |
| `busy` | `Aguarde a operação anterior` |
| outro | `Não foi possível concluir. Nenhuma moeda foi gasta.` |

### 8.8 Teclado no balcão (resumo)

| Tecla | Efeito |
|---|---|
| ←/→ (nas abas), `[` / `]` | troca de aba |
| ↑/↓, Tab/Shift+Tab | percorre linhas (linhas inativas recebem foco para ler o motivo, `aria-disabled`) |
| Enter / Espaço | ativa a linha ou o botão em foco |
| Esc | volta um nível; na raiz, pausa |
| R / Q / 1 / 2 / 3 | recarregar, frasco, arma ativa; no passo de substituição, `1/2/3` escolhem o espaço |
| E | em Preparar › Chão da cabine, recolher a linha em foco |

Mouse: passar por cima move o foco; clique ativa. Rolagem não troca arma no balcão.

### 8.9 Resumo antes de abrir a porta

`Abrir a porta…` abre (centro 320,180; 320 × 212u):

```text
┌──────────────── PRONTO PARA SUBIR? · ANDAR 1 ───────────────┐
│ Vida       72/100          Proteção   nenhuma               │
│ Frascos    ⬮⬮⬯ 2/3         Dash       ◆◆ 2/2                │
│ Ativa      [1] PISTOLA DE SERVIÇO 4/12 · reserva 30         │
│ Outras     [2] REVÓLVER 6/6 · 0     [3] VAZIO               │
│ Moedas     ⬡ 21                                             │
│ ⚠ Carregador da arma ativa quase vazio — R recarrega.  [×]  │
│ ⚠ Fica para trás na cabine: PISTOLA DE SERVIÇO.        [×]  │
│                                                             │
│  [▶ Voltar  Esc]                    [ Abrir a porta ▲ ]     │
└─────────────────────────────────────────────────────────────┘
```

- Conteúdo da CONC 09: proteção, cargas, frascos e arma ativa; mais as outras armas e as moedas.
- Avisos (`cabin.departureWarnings[]`, um por linha, com `⚠`): `sem arma`, `arma ativa sem munição`, `carregador baixo` (mesmo limiar de 30% da Etapa 1), `vida abaixo de 50%`, `sem frascos`, `arma no chão da cabine será perdida`. Cada um tem `[×]` para dispensar nesta visita. **Nenhum aviso impede abrir a porta** (CONC 09).
- Foco inicial `Voltar`. `Abrir a porta` fica inativo 0,4 s e exige pressão nova; envia `confirmDeparture(visitId)`.
- Depois: transição ENTRADA (§13).

### 8.10 Cabine do andar 2 (prévia) e fim da fatia

Ao chegar na cabine que prepara o andar 2, **antes de qualquer compra**, um diálogo abre por cima do balcão:

```text
┌──────────── FIM DA FATIA JOGÁVEL ────────────┐
│ Andar 1 concluído.                           │
│ Esta versão termina aqui: o andar 2 ainda    │
│ não existe. A loja é só uma prévia — nada    │
│ pode ser comprado ou vendido.                │
│                                              │
│ [▶ Ver a cabine]   [ Encerrar e ver resumo ] │
└──────────────────────────────────────────────┘
```

- Texto da primeira linha vem de `sliceEnd.message` ("Fim da fatia jogável: andar 1 concluído."). O resto é texto de UI.
- Na prévia: caixa de previsão vira `ENCERRAMENTO — o andar 2 ainda não existe nesta versão` (spec: "dica do andar 2 é substituída por aviso de encerramento"); ofertas e preços aparecem com `PRÉVIA`; Vender também fica inativo com `prévia` (P-07); Preparar mantém recarregar e frasco.
- `Abrir a porta…` mostra o resumo com título `ENCERRAR A FATIA?` e botão `Encerrar` → `confirmDeparture` → FIM_FATIA (§10).

---

## 9. Tela de morte (substitui etapa1-hud §7)

Sequência herdada: t = 0 trava ações e esconde mira; 0,8 s de animação; painel com botões inativos por 0,6 s. Novo: a linha de gravação. `Nova tentativa` só fica ativa depois que o resultado está salvo **ou** depois que a falha está visível (spec: "nova tentativa só após persistir terminal ou exibir falha sem alegar salvamento").

```text
            ┌──────────────────── P07 CAIU ────────────────────────┐ 360 × 252u
            │ Andar 1 · Saguão Esquecido · Boss: Zelador das Chaves│
            │ Causa: Chave arremessada — Zelador das Chaves (12,5) │
            │ Últimos 5 s: Zelador das Chaves — 32,5 (3 golpes)    │
            │                                                      │
            │ Pontuação  1 234 pts · neste dispositivo             │
            │            melhor aqui: 1 980 · regra etapa3-score-v1│
            │ Tempo ativo 06:41      Seed 3141592653               │
            │                                                      │
            │ Build  [1] PISTOLA comum 0/12 · 0                    │
            │        [2] REVÓLVER comum 2/6 · 11   [3] VAZIO       │
            │        Frascos 0/3 · Moedas 23 ⬡                     │
            │ Coleta cápsulas 41 recolhidas · 7 perdidas           │
            │        moedas 26 recolhidas · 3 perdidas             │
            │                                                      │
            │ ✓ Resultado salvo neste dispositivo.                 │
            │   [▶ Nova tentativa  Enter]      [ Menu ]            │
            └──────────────────────────────────────────────────────┘
```

| Campo | Conteúdo | Fonte (`deathSummary`, evento `playerDied` v3) |
|---|---|---|
| Andar / ambiente / boss | `Andar 1 · Saguão Esquecido`; `Boss: Zelador das Chaves` só se estava presente | `floor`, `environmentName`, `bossName` |
| Causa | nome do ataque + fonte + dano do golpe final. Nomes de ataque (texto de UI, proposta): A = `Varredura das chaves`, resíduo de A = `Resíduo da varredura`, B = `Chave arremessada`, E002 = `Mergulho — Morcego de Duto`, fio = `Fio descoberto` | `cause` |
| Últimos 5 s | maior contribuinte: fonte, soma e número de golpes | `topDamageLast5s` |
| Vitória no mesmo passo | linha extra `Zelador das Chaves derrotado no mesmo instante — sem recompensa` | `bossDefeatedSameStep` |
| Pontuação | inteiro com espaço fino entre milhares; rótulo fixo `neste dispositivo`; melhor do mesmo modo/versão; saturado: `9 007 199 254 740 991 (limite)` | `score.value`, `score.saturated`, `score.version`, `persist.profile.best` |
| Tempo ativo / seed | mm:ss sem pausa; `rootSeed` uint32 em decimal (para relatar bugs) | `activeSeconds`, `rootSeed` |
| Build | três espaços com nome curto, raridade, carregador · reserva; frascos; moedas | `build.slots`, `build.flasks`, `build.coins` |
| Coleta | cápsulas e moedas recolhidas/perdidas (expiradas ou deixadas) | `collected`, `lost` |
| Gravação | `◔ Salvando resultado…` → `✓ Resultado salvo neste dispositivo.` ou `⚠ Não foi possível salvar o resultado neste dispositivo. Ele vale só até fechar a página.` + botão `Tentar de novo` | `persist.terminal` |

Botões: `Nova tentativa` (foco inicial; inativo com `aguarde a gravação` enquanto salva) e `Menu`. "Ver diário" (CONC 09) não aparece: o diário não existe nesta fatia. Esc não faz nada (etapa1-hud §7). Não existe "continuar" nem ressurreição. Linhas que não cabem: a tela rola por teclado (↑/↓ com foco no corpo), nunca corta o rodapé de botões.

Nova tentativa a partir daqui não pede a confirmação de §4.3 (a tentativa já terminou).

---

## 10. Fim da fatia (FIM_FATIA)

Mesmo painel e regras da morte (360 × 252u), título `ANDAR 1 CONCLUÍDO — FIM DA FATIA JOGÁVEL`:

| Campo | Fonte (`sliceSummary`) |
|---|---|
| `Zelador das Chaves vencido · sem dano no andar ✓` (a segunda parte só se valer) | `bossesDefeated`, `noDamage` |
| Pontuação total + composição em linhas: `Abates n`, `Boss 200`, `Andar concluído 100`, `Sem dano +60`, `Opcional +50` (só as que valem) | `score.breakdown[]` (o jogo calcula; a UI só lista) |
| Tempo ativo, seed, build, coleta, gravação | como §9 |

Botões `Nova tentativa` e `Menu`. Nenhum texto promete o andar 2.

---

## 11. Pausa, aba oculta e restauração

### 11.1 Pausa por Esc (atualiza etapa1-hud §6)

Itens: `Continuar`, `Controles`, `Configurações`, `Sair para o menu`. (`Reiniciar arena` sai: não existe arena de laboratório no fluxo normal.) Linha de informação: `Andar 1 · Exploração · seed 3141592653 · salvo há 3 s` (fonte `persist.lastCommitAgeSeconds`; `salvo agora` abaixo de 1 s; com gravação falhando, `⚠ última gravação há 41 s`).

`Sair para o menu`: confirmação `Sair para o menu? A tentativa continua salva e pode ser retomada. O que aconteceu depois da última gravação pode voltar alguns segundos.` Foco inicial `Cancelar`. Confirmar pede uma gravação imediata (evento `suspend` do spec), mostra `◔ Salvando…` e vai ao menu; se falhar, §12.

Em MORTE e FIM_FATIA, Esc não abre pausa. Em ENTRADA e RETORNO, Esc não faz nada (transição em curso).

### 11.2 Aba oculta e contagem de 3 s

- `visibilitychange` para oculto: o jogo pausa antes de gravar (spec: "pausar antes de serializar") com `pausedReason = 'tab-hidden'`. A UI não depende de `unload`.
- Ao voltar, **só em EXPLORACAO e BOSS** (onde há pressão), aparece a contagem:

```text
          ┌──────────── PAUSADO ────────────┐
          │ A aba ficou oculta.             │
          │                                 │
          │              3                  │  numeral 32u, troca a cada 1 s
          │                                 │
          │ [▶ Retomar agora  Enter]        │
          │ [  Menu de pausa  Esc ]         │
          └─────────────────────────────────┘
```

  - A contagem 3 → 2 → 1 roda em tempo real da página; a simulação fica pausada até o fim. No zero, retoma.
  - **Dispensável:** `Retomar agora` (Enter/Espaço/clique, pressão nova) retoma na hora. Esc troca para o menu de pausa e cancela a contagem.
  - Se a aba ocultar de novo, a contagem para e recomeça do 3 na volta.
  - Ao retomar, o jogo exige soltar teclas/botões (etapa1-hud §6), para ninguém sair atirando.
  - "Reduzir flashes": numeral troca sem escala nem brilho. Leitores de tela: `aria-live="assertive"` só na abertura ("Pausado. Retomando em 3 segundos"), sem anunciar cada número.
- Em CABINE, SAQUE, MENU, MORTE e FIM_FATIA não há contagem: ao voltar, toast `Pausado enquanto a aba estava oculta` 2 s e a tela continua como estava (o mundo não tem pressão; proposta).
- Janela perde foco sem ocultar a aba (`blur`): mesma regra (proposta, mantém a Etapa 1, que já pausava no `blur`).

### 11.3 Tentativa restaurada (Continuar)

A restauração começa pausada (spec MENU). Painel 280 × 120u:

`TENTATIVA RESTAURADA` · `Andar 1 · Boss · tempo ativo 07:02` · `Restaurada da última gravação neste dispositivo.` (+ linha `⚠ cópia de segurança` do §4.2 quando for o caso) · botão `Continuar` (foco).

`Continuar` em EXPLORACAO/BOSS abre a contagem de 3 s de §11.2 (mesmo componente, texto `Prepare-se.`); nos outros estados retoma direto. Comparação e E segurado aparecem fechados (spec: "cancelar teclas físicas/hold/comparação").

---

## 12. Aviso de falha ao salvar

Fonte: camada de persistência (T20), não o retrato do jogo: `persist.failure = { code, attempts, context, lastCommitAgeSeconds }`.

### 12.1 Falha durante o jogo (bloqueante)

O mundo pausa (spec: "Uma falha de escrita pausa o mundo"), `pausedReason = 'save-failure'`. Diálogo 320 × 156u, `role="alertdialog"`, `aria-live="assertive"`:

```text
┌──────────── ⚠ NÃO FOI POSSÍVEL SALVAR ────────────┐
│ O jogo foi pausado para você não perder nada.     │
│ O último salvamento válido continua guardado      │
│ neste dispositivo (há 8 s).                       │
│ Motivo: o armazenamento do navegador está cheio.  │
│ Tentativas: 2                                     │
│                                                   │
│ [▶ Tentar de novo  Enter]   [ Sair para o menu ]  │
└───────────────────────────────────────────────────┘
```

| `code` | Linha "Motivo" |
|---|---|
| `quota` | `o armazenamento do navegador está cheio.` |
| `denied` | `o navegador bloqueou o armazenamento (janela privada ou permissão).` |
| `verify` (checksum/leitura de staging) | `a gravação não passou na verificação.` |
| `size` (envelope > limite) | `os dados ficaram grandes demais para salvar.` |
| outro | `erro desconhecido do navegador.` |

- `Tentar de novo` reenvia o **mesmo** candidato/`txId` (spec); mostra `◔ Salvando…`; sucesso fecha o aviso e mostra toast `✓ Salvo` 2 s; o mundo volta pela contagem de 3 s se estiver em EXPLORACAO/BOSS.
- `Sair para o menu`: confirmação `O que aconteceu desde o último salvamento (há 8 s) será perdido.` Foco em `Cancelar`.
- Contexto de compra/venda (`context = 'transaction'`): acrescenta `A compra não foi concluída. Nenhuma moeda foi gasta.` ou `A venda não foi concluída. A arma continua com você.`
- Não existe "continuar sem salvar" (P-03).

### 12.2 Falha em tela terminal

MORTE e FIM_FATIA não bloqueiam: a linha de gravação do painel (§9) mostra o aviso e `Tentar de novo`. O estado continua morto na memória (spec: "RAM continua morta").

### 12.3 Indicador discreto

Enquanto a última gravação tiver falhado e o aviso tiver sido fechado (só possível em tela terminal), um selo `⚠ não salvo` em `alerta` fica no canto inferior direito (x 560…632, y 340…352). Gravação normal não mostra nada (sem "salvando" piscando a cada 5 s).

---

## 13. Transições

Uma por vez. Durante a transição, a entrada do jogador é ignorada e nenhum botão de fluxo responde. "Reduzir flashes" troca todo esmaecimento por corte seco.

| De → para | Visual | Duração / fim | Entrada |
|---|---|---|---|
| carregamento → MENU | véu `painel` com `Lendo dados salvos…` | até a leitura terminar | nenhuma |
| MENU → CABINE | esmaece para `#0b101b` 250 ms, abre o balcão | ACK de `newRun` ou restauração | nenhuma |
| CABINE → ENTRADA | portas do elevador fecham (dois painéis laterais 200 ms); indicador `▲ 1` no centro e `Preparando o andar…`; depois de 2 s sem ACK, linha `Isto pode levar alguns segundos.` | ACK do mapa e checkpoint de entrada | nenhuma |
| ENTRADA falhou (dados do mapa corrompidos) | diálogo `Não foi possível preparar o andar. Os dados do jogo podem estar danificados.` + `Voltar à cabine` | — | botão |
| ENTRADA → EXPLORACAO | portas abrem 200 ms; centro superior mostra `ANDAR 1 · SAGUÃO ESQUECIDO` com destaque 2 s | — | liberada ao fim |
| sala → sala (porta) | esmaece para `painel` 150 ms e volta | troca de `roomId` | ignorada até o fim |
| EXPLORACAO → BOSS | depois da confirmação §5.5: troca de sala, porta fecha com `⊘`, faixa de INTRO §6 | INTRO do boss | normal depois da troca |
| BOSS → SAQUE | barra `DERROTADO ✓`; anel de 1 s §7.1 | 1 s de bloqueio | movimento livre; E/coleta bloqueados pelo jogo |
| SAQUE → RETORNO → CABINE | véu §7.3 até o ACK; depois esmaece para a cabine | ACK do `settlementId` | nenhuma |
| vivo → MORTE | etapa1-hud §7 + linha de gravação §9 | — | — |
| CABINE 2 → FIM_FATIA | esmaece 250 ms para o painel §10 | ACK do `completed-slice` | — |
| qualquer → PAUSA | véu 70% imediato | — | só o menu |

Fonte: `flow.state`, `flow.transition = { kind, startedTick } | null`, eventos `flowStateChanged`, `roomEntered`.

---

## 14. Teclado, foco e ponteiro em todos os menus

### 14.1 Regras gerais (valem para menu, balcão, diálogos, pausa, morte, fim)

1. **Foco visível sempre:** contorno 2u `foco` + `▶` à esquerda; nunca some; ao abrir uma tela, vai para o foco inicial definido em cada seção; ao fechar um diálogo, volta ao elemento que o abriu.
2. **Armadilha de foco** em diálogos (`role="dialog"` ou `alertdialog`, `aria-modal="true"`): Tab circula só dentro.
3. **Pressão nova:** uma ação só dispara com keydown que começou depois de o elemento ficar ativo. `event.repeat` é ignorado em toda confirmação e em toda ação econômica.
4. **Véu captura ponteiro:** qualquer tela desta especificação cobre o canvas com um véu que consome `pointerdown`/`click`/`wheel`/`contextmenu`. O jogo também recebe `setInputEnabled(false)`. Teste: clique sobre o balcão nunca gera `shotFired` nem movimento.
5. **Inativo é explicado:** linha inativa continua focável com `aria-disabled="true"` e o motivo em texto visível (não só cor).
6. **Esc volta um nível**; Enter/Espaço ativam; ↑/↓ e Tab percorrem; ←/→ trocam abas e ajustam controles deslizantes.
7. **Alvos de ponteiro:** linhas e botões com no mínimo 16u de altura (32 px CSS em S = 2).
8. **Anúncios:** toasts de transação `aria-live="polite"`; falha de gravação e contagem `assertive`; a barra do boss tem `role="meter"` com valor e fase.

### 14.2 Foco inicial por tela

| Tela | Foco inicial | Por quê |
|---|---|---|
| Menu | primeiro item presente (Continuar quando existe) | ação mais comum |
| Balcão | aba Preparar › primeira linha ativa | a pista fica acima |
| Compra com espaço / serviço | `Comprar` | não destrutivo; só debita no ACK |
| Substituição | grupo de rádio sem escolha | o jogador decide qual sai |
| Atualizar armas | `Cancelar` | uso único |
| Venda | `Cancelar` | irreversível |
| Resumo da porta | `Voltar` | sai do lugar seguro |
| Arena / retorno | `Ainda não` / `Ficar` | irreversível |
| Morte / fim | `Nova tentativa` (inativo enquanto salva) | — |
| Falha de gravação | `Tentar de novo` | não perde nada |
| Contagem | `Retomar agora` | dispensar |

### 14.3 Travas de tempo (proposta)

| Botão | Inativo após abrir |
|---|---|
| Vender | 0,6 s |
| Confirmar morte/fim (botões) | 0,6 s (Etapa 1) |
| Abrir a porta, Voltar à cabine, Encerrar e começar | 0,4 s |
| Entrar na arena, Confirmar troca (após cada escolha) | 0,3 s |

### 14.4 Ações novas na tela de Controles

`E` também: portas, terminal, recipiente, arena, elevador de retorno. Balcão: `[` `]` abas; `R` `Q` `1` `2` `3` como no jogo. Pausa e contagem: Enter retoma, Esc menu.

---

## 15. Contrato de dados (proposta de versão 3)

Os nomes abaixo são proposta; T18/T19 definem o tipo final em `src/shared/contract.ts` e T20 a parte de persistência. A UI precisa destes dados, com estes significados.

### 15.1 `HudSnapshot` — campos novos

```ts
flow: {
  state: 'MENU' | 'CABINE' | 'ENTRADA' | 'EXPLORACAO' | 'BOSS' | 'SAQUE' | 'RETORNO' | 'MORTE' | 'FIM_FATIA';
  paused: boolean;
  pausedReason: 'menu' | 'tab-hidden' | 'confirm' | 'save-failure' | 'restore' | null;
  transition: { kind: string; startedTick: number } | null;     // uma por vez
  pendingConfirmation: 'arena-entry' | 'return' | null;
};
run: { runId: string; rootSeed: number; floor: number; preparingFloor: number | null;
       environmentId: string | null; environmentName: string | null; activeSeconds: number };
room: {
  roomId: string; role: 'entry' | 'mandatory' | 'optional' | 'boss';
  objective: { kind: 'reach-exit' | 'finite-waves' | 'restore-energy-after-waves' | 'defeat-B001';
               phase: 'sealed' | 'wave' | 'between-waves' | 'terminal' | 'complete' | null;
               waveIndex: number; waveCount: number; remaining: number;
               exitSide: 'N' | 'S' | 'E' | 'W' | null; nextHint: string | null; bonusScore: number | null };
} | null;
coins: { balance: number; saturated: boolean };
coinPickups: Array<{ id: string; screen: Vec2; value: number; remainingSeconds: number }>;
boss: {
  id: 'B001'; name: string; affinity: string; health: number; maxHealth: number;
  phase: 1 | 2; state: string; phaseThresholdFraction: number;
  armorWindow: { open: boolean; remaining: number; total: number };
  supplyThresholds: Array<{ id: string; fraction: number; unlocked: boolean }>;
} | null;
loot: { interactionLockRemaining: number;          // SAQUE: 1 s → 0
        leftBehind: { capsules: number; coins: number; weapons: Array<{ name: string; rarity: string }> } } | null;
cabin: CabinView | null;                           // só em CABINE
```

`interaction.target.kind` ganha `'door' | 'arena-door' | 'terminal' | 'container' | 'return'`, com `available: boolean`, `blockedReason: 'locked' | 'objective-pending' | 'loot-locked' | null` e `sideArrow` para portas. `InteractionBlockedReason` não muda.

```ts
interface CabinView {
  visitId: string; preparingFloor: number; preview: boolean;      // preview = cabine do andar 2
  hint: { hintId: string; text: string; firstEncounterSymbol: 'wire' | null; shown: boolean } | null;
  closingNotice: string | null;                                    // texto do fim da fatia
  dialogue: Array<{ id: string; text: string }>;
  freeSlot: number | null;
  offers: Array<{ offerId: string; weapon: HudWeapon; price: number; available: boolean;
                  blockedReason: string | null }>;
  services: Record<'ammo' | 'flask' | 'bandage' | 'refresh',
                   { price: number; remaining: number; blockedReason: string | null;
                     target?: { slot: number; reserve: number; reserveCapacity: number } }>;
  sellQuotes: Array<{ slot: number; instanceId: string; value: number;
                      origin: 'found' | 'purchased'; pricePaid: number | null }>;
  floorWeapons: Array<{ pickupId: string; weapon: HudWeapon }>;
  departureWarnings: Array<{ id: string; kind: string }>;
  pendingTx: { txId: string; kind: string } | null;
}
```

### 15.2 Resumos (morte e fim)

`playerDied` (v3) e `sliceCompleted` levam o resumo fixado pelo jogo: `floor`, `environmentName`, `bossName | null`, `bossDefeatedSameStep`, `cause`, `topDamageLast5s`, `rootSeed`, `activeSeconds`, `score { value, saturated, version, label: 'neste dispositivo', breakdown[] }`, `build { slots, flasks, coins }`, `collected { capsules, coins }`, `lost { capsules, coins }`, `noDamage`.

### 15.3 Persistência (T20, fora do retrato do jogo)

`persist.menu.run.kind` (§4.2), `persist.profile.best`, `persist.lastCommitAgeSeconds`, `persist.terminal: 'saving' | 'saved' | 'failed'`, `persist.failure | null` (§12), mais eventos `saveCommitted`, `saveFailed`. A UI nunca lê `localStorage` direto.

### 15.4 Eventos novos

| Evento | Uso na UI |
|---|---|
| `flowStateChanged { from, to }` | troca de tela §13 |
| `roomEntered { roomId, role }` | esmaecimento de porta |
| `roomSealed`, `roomCleared { roomId }` | linha 2 do objetivo |
| `objectiveCompleted { roomId, kind, bonusScore? }` | `Sala limpa` / `Energia restaurada` / `+50 pts` |
| `arenaRevealed`, `arenaEntryRequested`, `arenaEntryConfirmed`, `confirmationCancelled { kind }` | §5.5 |
| `containerOpened { containerId, pickupId }`, `terminalActivated { roomId }` | pílulas §5.4 |
| `coinSpawned`, `coinCollected { id, value, balance }`, `coinExpired { id }` | §5.2 |
| `bossIntro`, `bossPhaseChanged { phase }`, `bossArmorWindow { open }`, `bossReinforcementsQueued { batch }`, `bossSupplyUnlocked { supplyId }`, `bossDefeated { survived }` | §6, §7 |
| `lootUnlocked` | fim do anel de 1 s |
| `returnConfirmed { settlementId }`, `settlementCommitted` | §7.3 |
| `cabinOpened { visitId, preview }`, `hintShown { hintId }` | §8 |
| `transactionCommitted { txId, kind, result }`, `transactionRejected { txId, kind, reason }` | §8.7 |
| `departureConfirmed { visitId }`, `sliceCompleted { summary }` | §8.9, §10 |
| `tabHiddenPaused`, `resumeCountdownStarted/Skipped/Finished` | §11.2 |
| `interactionRejected` com `reason` novo `locked` / `objective-pending` / `loot-locked` | §5.4 |

### 15.5 Comandos que a UI envia

`newRun(seed?)`, `continueRun()`, `markHintShown(visitId, hintId)`, `buyWeapon(offerId, replaceSlot?)`, `buyService('ammo' | 'flask' | 'bandage' | 'refresh')`, `sellWeapon(slot, instanceId)`, `pickupCabinWeapon(pickupId, replaceSlot?)`, `selectSlot(n)`, `reload()`, `heal()`, `confirmDeparture(visitId)`, `confirmArenaEntry()`, `confirmReturn()`, `cancelConfirmation()`, `retrySave()`, `exitToMenu()`, `resumeAfterCountdown()`. Cada comando econômico devolve o `txId` gerado pelo jogo; a UI não cria IDs.

### 15.6 Ganchos `data-hud` para QA

`data-hud="menu"` (`data-run-kind`), `"menu-item"` (`data-action`), `"objective"` (`data-kind`, `data-phase`), `"coins"` (`data-balance`), `"boss-bar"` (`data-health`, `data-phase`, `data-armor-open`), `"boss-phase-notch"`, `"cabin"` (`data-visit-id`, `data-preview`), `"cabin-tab"` (`data-tab`, `aria-selected`), `"hint"` (`data-hint-id`, `data-first-encounter`), `"offer"` (`data-offer-id`, `data-state`), `"service"` (`data-kind`, `data-state`), `"sell-row"` (`data-slot`, `data-value`), `"confirm-dialog"` (`data-kind`, `data-confirm-ready`), `"tx-status"` (`data-tx-id`, `data-phase`), `"departure-summary"`, `"death"`/`"slice-end"` (`data-save`), `"countdown"` (`data-value`), `"save-failure"` (`data-code`, `data-attempts`), `"veil"`.

---

## 16. Critérios de usabilidade testáveis (U43+)

"Mesmo quadro" = ≤ 1 quadro de 60 Hz após o retrato que mudou. Valores de exemplo do spec: saldo inicial 40; preparando o andar 1: W001 47, W002 68, pacote 19, frasco 26, curativo 21, atualização 21.

| # | Critério | Verificação |
|---|---|---|
| U43 | Sem gravação, o menu mostra só Nova tentativa, Controles e Configurações; com tentativa viva válida, Continuar aparece primeiro e com foco. Com tentativa terminal, aparece "Ver última tentativa" e nunca Continuar. | e2e com `localStorage` preparado em cada caso de §4.2 |
| U44 | Versão incompatível, dados corrompidos sem backup e armazenamento negado mostram a linha de §4.2 com `⚠`; nenhum deles oferece Continuar. | e2e com falha injetada (T20) |
| U45 | Ao entrar na cabine, o balcão abre em Preparar com a previsão visível antes de qualquer linha de compra ficar ativa; antes de `cabin.hint.shown`, toda compra mostra `leia a previsão`. | e2e: ordem de `hintShown` antes de qualquer `transactionCommitted` |
| U46 | Moedas e os três cartões de arma estão visíveis nas três abas e em todos os diálogos da cabine. | e2e: `data-hud=coins` e 3 cartões visíveis por aba |
| U47 | Recarregar a página na cabine mostra o mesmo `hintId`, as mesmas ofertas (`offerId`) e os mesmos usos restantes. | e2e reload |
| U48 | Saldo 40: linhas W001 (47) e W002 (68) mostram `faltam 7` / `faltam 28` e não abrem diálogo; pacote 19 abre. | e2e |
| U49 | Durante uma transação pendente, o saldo e os cartões não mudam e todas as outras ações econômicas estão inativas com `aguarde`; o toast `✓` só aparece depois de `transactionCommitted`. | e2e com persistência atrasada (T20) |
| U50 | Compra com três armas: nenhum espaço vem marcado; `Confirmar troca` fica inativo até escolher; cancelar não muda saldo nem gera evento de transação; confirmar debita uma vez e a antiga aparece em Chão da cabine. | e2e |
| U51 | Venda: o foco abre em `Cancelar`; Enter imediato cancela; `Vender` não responde por 0,6 s nem a tecla segurada desde a abertura nem a repetição automática; o título traz o nome da arma e o botão traz o valor. | e2e com keydown repetido e segurado |
| U52 | Vender a única arma mostra o aviso `Você ficará sem nenhuma` e é permitido; o resumo da porta avisa `sem arma` e a porta ainda abre. | e2e |
| U53 | Pacote com reserva da ativa sem espaço para 18: a linha mostra o motivo e qual arma usar; nada é cobrado. | e2e com `setWeaponAmmo` |
| U54 | Resumo da porta mostra vida, proteção, frascos, dash, arma ativa, outras armas e moedas; avisos têm `⚠`, podem ser dispensados e nenhum impede `Abrir a porta`. | e2e |
| U55 | Clique em qualquer ponto de menu, balcão, diálogo, pausa, contagem ou aviso de gravação nunca gera `shotFired`, `dashStarted` nem movimento. | e2e: cliques em grade de 16u sobre cada tela |
| U56 | Todas as telas desta especificação são percorridas e acionadas só com teclado; o foco tem sempre contorno 2u + `▶` e volta ao elemento de origem ao fechar um diálogo. | e2e por teclado; captura |
| U57 | Centro superior mostra `ANDAR 1 · SAGUÃO ESQUECIDO` e o objetivo de cada sala conforme §5.1 (R0, ondas, terminal, opcional, arena liberada). | e2e com seed fixa percorrendo a rota |
| U58 | Porta trancada, terminal antes das ondas e recipiente antes do objetivo mostram `⊘` e o motivo, sem `(E)`. | e2e |
| U59 | E na porta da arena pausa e abre o diálogo com foco em `Ainda não`; E ainda segurado não confirma; só E novo ou `Entrar` confirma. | e2e |
| U60 | Barra do boss: preenchimento = vida/400 no mesmo quadro; entalhe em 60% vira `▽` depois de cruzado; `FASE 2` aparece ao cruzar 240; `◇ ABERTA` aparece só com armadura 0 e some com ela. | e2e com dano forçado |
| U61 | Reforços não criam barras de vida; nunca existe mais de uma barra de boss. | e2e: contagem de `role=meter` |
| U62 | Em SAQUE, `(E) Voltar à cabine` só aparece depois de 1 s; antes, `Aguarde…`. O diálogo de retorno lista o que fica no chão e tem foco em `Ficar`. | e2e em passo manual |
| U63 | Morte: painel tem andar, boss (quando presente), causa, maior contribuinte dos últimos 5 s, seed, tempo ativo, pontuação com `neste dispositivo`, build e coleta. Nenhum texto contém "ranking", "mundial" ou "global". | e2e: campos `data-field`; busca de texto |
| U64 | `Nova tentativa` na morte fica inativa enquanto `persist.terminal = 'saving'` e ativa com `saved` ou `failed`; com `failed`, o texto não diz "salvo". | e2e com falha injetada |
| U65 | Esconder a aba em EXPLORACAO/BOSS pausa; ao voltar, contagem 3→2→1 com `tick` parado; `Retomar agora` retoma na hora; Esc abre a pausa; ocultar de novo zera a contagem. Na cabine e em SAQUE não há contagem. | e2e com `visibilitychange` simulado |
| U66 | Falha de gravação em combate pausa o mundo e mostra o aviso com motivo; `Tentar de novo` reenvia o mesmo `txId`; nenhuma compra aparece como concluída e o saldo não muda. | e2e com falha injetada (T20) |
| U67 | Continuar restaura pausado com o painel `Tentativa restaurada`; em EXPLORACAO/BOSS o retorno passa pela contagem; comparação e E segurado aparecem fechados. | e2e reload |
| U68 | Cabine do andar 2: o diálogo de fim da fatia aparece antes de qualquer linha de compra; ofertas mostram `PRÉVIA`; nenhuma ação econômica é aceita; `Encerrar` leva ao painel FIM_FATIA. | e2e do ciclo completo |
| U69 | Transições não aceitam comando: durante ENTRADA e RETORNO, Esc, E, clique e Enter não mudam nada; só uma transição por vez. | e2e |
| U70 | Contraste: todo texto novo ≥ 4,5:1 contra o seu fundo; inativo ≥ 4,5:1 contra o painel e sempre acompanhado de motivo; nenhuma informação só por cor (captura em escala de cinza da cabine, barra do boss e morte). | cálculo + captura |
| U71 | Com "reduzir flashes", contagem, transições, pulso de fase e moedas expirando não alternam opacidade/brilho mais de 3× por segundo; esmaecimentos viram cortes. | e2e: estilos por 1 s |
| U72 | Sessão moderada (playtest, não automatizada): 3 pessoas compram uma arma com inventário cheio escolhendo o espaço, vendem uma arma e dizem, antes de comprar, qual risco a previsão sugere; nenhuma vende por engano. | registro em `qa/` |

---

## 17. Pendências e suposições

- **P-01 Contrato v3.** Campos, eventos e comandos de §15 são proposta; T18/T19 definem os tipos e T20 a parte de persistência. A UI só depende dos significados.
- **P-02 Abandono de tentativa.** O spec não diz o que acontece com uma tentativa viva quando o jogador começa outra (§4.3). Proposta: gravar como terminal `abandoned` (sem resumo de morte). Decisão do GAME_DESIGNER/gerente.
- **P-03 Armazenamento negado.** Com escrita totalmente negada, nesta especificação não é possível começar uma tentativa (o spec exige ACK de `new-run-committed`). Alternativa a decidir: um modo "sessão sem salvar" identificado na tela e nos recordes. Também não há "continuar sem salvar" depois de uma falha (§12.1).
- **P-04 Gate da pista.** `markHintShown` e `cabin.hint.shown` são proposta para tornar verificável "enigma antes da compra" depois de recarregar; o GAMEPLAY pode preferir marcar a pista como mostrada ao criar a visita.
- **P-05 Cabine caminhável.** O spec lista "mover" e "recolher descartes" na cabine, mas não há geometria da cabine no JSON nem área caminhável na arte. Esta UI faz tudo pelo balcão. Se a cabine virar cena caminhável, o balcão continua igual e só ganha "fechar balcão".
- **P-06 Vender armas do chão da cabine.** Não permitido nesta proposta (o spec fala de arma equipada). Para vender a antiga depois de uma troca é preciso recolhê-la. Confirmar com o GAME_DESIGNER.
- **P-07 Venda na prévia do andar 2.** `purchasesEnabledInCabin2 = false` não fala de venda; a UI desativa tudo para não haver economia sem efeito. Confirmar.
- **P-08 Nomes de ataque** (`Varredura das chaves`, `Resíduo da varredura`, `Chave arremessada`) e todos os textos são de UI; o ideal é virem do dado (`cause.label`).
- **P-09 Marca de suprimento a 35%** na barra do boss pode ser removida se poluir no playtest.
- **P-10 Contagem só em EXPLORACAO/BOSS**, `blur` igual a aba oculta e as travas de tempo de §14.3 são proposta para playtest.
- **P-11 Cor `moeda` `#e8c66a`** e `inativo` `#8796a1` precisam de concordância do GAME_ARTIST.
- Fora desta fatia, com espaço previsto: diário e "ver diário" na morte, baú, bancada, habilidades, equipamentos e proteção, arma exclusiva (texto previsto em §7.2 e §8.6), minimapa, tutorial, toque e gamepad, exportar/importar.
