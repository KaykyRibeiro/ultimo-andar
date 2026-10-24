# Último Andar

Jogo 2D de elevador infinito para navegador (nome provisório), produzido por uma equipe de agentes de IA coordenada pelo Orca ADE.

Estado: **Etapa 3 — ciclo concluída**. Menu → cabine (loja do Ascensorista: comprar, vender, frascos, cápsulas) → andar 1 procedural no Saguão Esquecido (E001, E002, fios) → boss B001 Zelador das Chaves → saque → retorno → cabine; morte com resumo e pontuação local; partida salva no navegador (localStorage, com backup). Ao sair para o andar 2 a fatia jogável termina. `?loadout=lab` abre o laboratório de combate da Etapa 1.

## Rodar

```bash
npm install
npm run dev        # jogo em modo desenvolvimento
npm test           # testes de unidade (Vitest)
npm run test:e2e   # testes no navegador (Playwright)
npm run build      # build de produção
npm run perf       # medição de desempenho (tools/perf)
```

Controles: WASD move, mouse mira, botão esquerdo atira, R recarrega, 1/2/3 ou rolagem trocam de arma, Espaço dash, Q cura, E recolhe/abre/troca, Esc pausa.

## Organização

- `Ultimo_Andar_Concepcao_Completa_v0_1/` — concepção do jogo (fonte dos requisitos)
- `src/` — código (`game/` lógica e cena, `ui/` página e HUD, `shared/` contrato, `data/` parâmetros)
- `assets/`, `tools/art/` — sprites provisórios e o gerador
- `design/` — especificações da equipe
- `tests/`, `qa/` — testes e relatórios de QA
- `equipe/` — fichas dos agentes, decisões, tarefas e limites
- `AGENTS.md` — regras de coordenação da equipe
