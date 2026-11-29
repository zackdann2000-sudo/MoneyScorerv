# RELATÓRIO — Engenharia reversa do King Stats (`kingstats.com.br`) vs. nosso projeto

> Documento de referência para as próximas sprints. Baseado na análise dos **216
> chunks JS** baixados de `kingstats.com.br/assets/`, do `manifest.webmanifest` e
> do CSS do site. Nada do site foi copiado — este é um mapa de **funcionalidades e
> metodologia** para decidirmos o que vale construir.

---

## 0. Premissas confirmadas

1. **`kingstats.com.br` ≠ nosso `/kingstats` atual.** Nosso módulo
   (`src/lib/kingstats.ts`) faz engenharia reversa do **`thekingstats.com`** (app
   **Next.js** antigo: `/api/dashboard-cache`, `/api/dashboard-goal-stats`,
   `/api/dashboard-resumo`). O `kingstats.com.br` é **outro produto**: **TanStack
   Start + Supabase + Lovable**, com server-functions e tabelas próprias. É uma
   versão mais recente e mais profunda do mesmo "brand".
2. **O site é 100% FUTEBOL.** Não há abas de basquete/vôlei/tênis; não existe
   `sport_id` nos dados. A "versão mobile" é o **próprio site como PWA**
   (`manifest.webmanifest`, `start_url: /inicio?source=pwa`, `display: standalone`,
   `orientation: portrait`). Não há funcionalidade exclusiva de app nativo.

---

## 1. Stack e arquitetura

| Camada | O que é |
|---|---|
| Frontend | **TanStack Start (TSR)**, React 19, roteamento client-side, chunks lazy por rota |
| Backend | **Supabase** (PostgREST + RLS + `serverFn`) + **Lovable cloud** |
| Auth | Supabase auth + *gates* de **Telegram** e **CPF** |
| Pagamentos | **Pix manual** (copia-e-cola + comprovante) e cartão |
| IA | Pipeline de **pré-cálculo** server-side + **“Cérebro MCP”/Conector do Claude** + **narração TTS** |
| Odds | Fonte **1win** (com tabela de reserva p/ mercados sem par) |
| Dados de futebol | Provider server-side tipo Opta/estatística avançada (não exposto no client) |

**Pré-cálculo (chave):** tudo é pré-computado; a tela só lê resultado pronto.
Recálculo quando os dados mudam ou a cada **30 min, um tipo por minuto**, com fila,
retries (máx. 3/h) e **versionamento** (`versao_modelo`, `gerado_em`, `janela_jogos`).
Painel admin `/pre-calculo` mostra status/duração/alerta-de-vazio.

---

## 2. Inventário de funcionalidades (futebol)

### 2.1 Rotas do usuário
`/inicio` · `/palpites-do-rei` · `/bilhetes-do-rei` · `/bilhetes` · `/montar-bilhete`
· `/raio-x` · `/times` (+`/times/$slug`) · `/resultados` · `/analise-vitoria`
· `/analise-gols` · `/analise-escanteios` · `/analise-cartoes` · `/analise-chutes`
· `/analise-jogadores` · `/jogo/$id` · `/planilha` · `/narracao` · `/tarefas`
· `/comece` · `/transicao` · planos/promo (`/planos` `/oferta` `/promocao`
`/vitalicio` `/black-friday` `/promo-king-anual` `/gratis`) · conta (`/perfil`
`/gerenciarplano` `/meios-pagamento` `/afiliados` `/instagram` `/telegram`
`/termos` `/privacidade`).

Admin: `/admin` `/usuarios` `/financeiro` `/metricas` `/pre-calculo`
`/conector-claude` `/narracao` `/pacotes-video` `/montar-bilhete`
`/admin/futebol/aba` `/admin/futebol/exportar` `/email` `/integracoes` `/meta`.

### 2.2 Home (`/inicio`)
- 2 banners: **Palpites do Rei** ("N jogos hoje" + estrelas) e **Bilhetes do Rei**
  (pago; "Disponível até HH:MM").
- Grade **ANÁLISES** com 6 abas (Vitória, Gols, Escanteios, Cartões e Árbitro,
  Jogadores, Chutes) — cada uma pode ter cadeado.
- Popups: "sem plano", "vem aí", gate Telegram, gate CPF, banner Pix pendente.

### 2.3 As 6 abas de análise (feed por jogo)
Cada jogo renderiza um card com abas internas:

| Aba | Sub-abas |
|---|---|
| **Gols** | Destaques · Mercados · Quando saem · Times · Jogadores · Placares |
| **Escanteios** | mesma estrutura (corners) |
| **Cartões** | idem + **árbitro** (`arbitro_jogos`, `arbitro_amarelos_pj`) |
| **Chutes** | finalizações, no gol, dentro da área, bloqueadas |
| **Vitória** | 1X2, prob casa/empate/fora, odd estimada |
| **Jogadores** | quem deve marcar, props |

Cada card mostra: **valor esperado**, **INDICAÇÃO + % de chance** com selo
(Excelente ≥85% / Grande ≥80% / Moderada), **principais mercados**, **Pontos
fortes**, **Atenção** (destaque em "NÃO"), **Confrontos diretos**, **Conclusão**,
rodapé *"Estimativa estatística. Não garante resultado."*

**Abas cross-jogo:** `Jogos` e **`Destaques`** — feed dos melhores mercados
(≥80%, verde ≥85%) das **próximas 48h onde os DOIS times sustentam a linha**.
Bloqueado para não-assinantes (🔒).

### 2.4 Palpites do Rei
Card **"TIRO CERTEIRO"** por jogo: palpite, **Confiança 1–5 estrelas**, pontos
fortes, atenção, H2H, conclusão. **Free: 1 jogo grátis/dia** (trava até amanhã);
gates de Telegram e CPF.

### 2.5 Bilhetes do Rei
**Bilhete de Ouro + Bingo** diários (Premium). "Disponível até HH:MM" / "Em
andamento". Construído por um **AGENTE externo** (env `BILHETE_AGENTE_FIRE_*`),
com **plano B determinístico** (degraus). **Calibragem**: "previsto X% · bateu Y%"
para `bingo7`/`bingo30`. Mercados com spec textual, **só linhas ,5**, minOdd 1.08
/ maxOdd 2.1, minStars 3.5, ≤2 mercados/jogo, ≥30 amostras, janela 60 dias.
Educação: *"Ponto de equilíbrio com odd 1,85 ≈ 54% de acerto"*.

### 2.6 Montar bilhete (custom)
Lista candidatos com odd/fonte, monta combinação, mostra **diagnóstico do agente**
e avisa mercados sem par na 1win.

### 2.7 Raio X da partida
Navegador premium: Próximas/Finalizadas, busca, filtro competição/data → "Abrir
análise". Free = 1 jogo/dia.

### 2.8 Ficha do time (`team-profile-view`, ~5.738 linhas)
Ataque/Defesa, **xG**, posse, passes, **ataques perigosos**, finalizações (dentro
da área, bloqueadas, no gol), escanteios (favor×contra, corrida, primeiro, minuto),
cartões/vermelhos (minuto, quem leva mais), faltas, impedimentos, **gols por faixa
de minuto**, **"momento em que mais marca/sofre/cobra/cede"**, **"quem abre o
placar"**, sequências atuais, campanha V-E-D, aproveitamento, saldo, **força na
liga**, **placar mais comum**, **Cenários**, **Radar do modelo de jogo**
(Propositivos/Intensos/Retrancados/De muito volume) e **Desempenho contra
estilos**. Filtros por mando (casa/fora/geral), período (todo/1T/2T), últimos N.

### 2.9 Resultados / Track record (`/resultados`)
"Resultado do mês" por pick: `type, image_url, odd, result_status (green/red),
units_result, units_won, source_data` → **"Unidades conquistadas ou perdidas"**.

### 2.10 Outras
- **Planilha** (`/planilha`): exporta **uma aba por vez** em planilha/Excel, paginado.
- **Narração** (`/narracao`): "Gerar narração" + **"Ouvir"** (TTS modelo/voz).
- **Conector do Claude / Cérebro MCP** (`/conector-claude`, `CEREBRO_MCP_TOKEN`).
- **Tarefas** (`/tarefas`): gestor de tarefas por CSV (operação de conteúdo).
- **Pacotes de vídeo** (`/pacotes-video`): ZIP vídeo+narração p/ Instagram.
- **Afiliados**, **Métricas** (funil de conversão/retenção/estrelas), **Transição**.

---

## 3. Modelo de dados do backend

| Tabela | Papel |
|---|---|
| `Jogos_Futuros` | jogos futuros c/ odds |
| `Historico`, `Historico_Stats` | resultados e estatísticas históricas |
| `Analise_Gols` / `Analise_Cartoes` / `Analise_Escanteios` / `Analise_Vitoria` | análises por mercado |
| `Mercados_Detalhe` | mercados detalhados |
| `Melhor_Oportunidade` / `Tiro_Certeiro` | destaque / pick do dia |
| `Resultados_Analise`, `Resultados_Jogos`, `Resumo_Resultados` | track record |
| `Jogadores_Geral`, `Jogadores_Competicao` | base de jogadores |

**Campos-chave por jogo:** `id_confronto, data_hora, competicao, rodada,
time_casa, time_visitante, estadio, arbitro(+_jogos,_amarelos_pj)`;
IA/texto: `indicacao, indicacao_nivel, indicacao_chance, conclusao, pontos_fortes[],
atencoes[], confrontos_diretos, calculo_esperados, janela_jogos, versao_modelo,
gerado_em, fatores_json, spec_json`; gols: `gols_esperados(_casa/_fora),
chance_mais_1_5/2_5/menos_3_5, chance_1t_mais_0_5, chance_casa/fora_mais_0_5,
chance_ambas_marcam, tempo_gols, times_tabela, placares, total_gols, destaques,
mercados`; palpite: `tipo_palpite, palpite, prob_casa/empate/fora, odd_casa/empate/
fora, odd_estimada_palpite, selecao_lado, placar_exato_palpite, estrelas, rating,
taxa_de_acerto, status`.

**Estatística "Opta" por tempo (`t2_*`, casa/fora):** `xg, shots, saves, tackles,
tackles_won, successful_interceptions, successful_passes(+%), successful_long_
passes(+%), successful_headers, successful_dribbles(+%), total_crosses, throw_in,
substitutions, yellowcards, yellowredcards` + `ft_xg_*`, `ft_passes_*` e um bloco de
`*_media`/`*_total` (amarelos, vermelhos, faltas, faltas_sofridas, pênaltis,
finalizações, fin_no_gol, passes, passes_decisivos, dribles_ok, tent_drible,
desarmes, interceptações, duelos, duelos_g, aéreos_g, bloqueios, cruzamentos,
impedimento, perdas_de_posse).

---

## 4. Como o King Stats "analisa" (metodologia)

1. **Gols esperados:** *"O que o time faz cruzado com o que o adversário sofre, nos
   últimos 10 jogos no mando, dividido por 2."* → média heurística ataque×defesa
   (últimos 10, por mando), **não** Poisson tipo Dixon-Coles. Do λ total derivam
   `mais_1.5/2.5/menos_3.5`, `1T +0.5`, casa/fora +0.5, ambas marcam e placares.
2. **Confiança:** estrelas 3(≥80%)/4(≥85%)/5(≥90%); `minHistoryGames: 8`,
   `fewGamesMaxStars: 4`, `minChance: 80`, `minSidePct: 70`, `total: 10, perGame: 2`,
   `windowHours: 48`, `lastGames: 10`.
3. **Destaques:** mercado com **chance ≥80%** nas **próximas 48h** onde **os dois
   lados sustentam a linha**; ≥85% fica verde.
4. **Texto "IA"** (conclusão/pontos fortes/atenções/indicação): pré-gerado e
   versionado; há **Conector do Claude (Cérebro MCP)**.
5. **Bilhetes por agente + calibragem:** agente externo escolhe candidatos; ledger
   mede **previsto × bateu** (7/30 bilhetes); plano B por degraus de risco.
6. **Transparência:** track record em **unidades**, greens/reds, disclaimer em toda
   tela (*"não garante resultado"*).

---

## 5. Comparação — igual / diferente / faltando / a melhorar

### 5.1 IGUAL (já temos equivalente)
Análise por mercado; xG/gols esperados; Destaques (conceito); pick do dia; track
record em unidades; PWA + push; disclaimer; multi-casa de odds (eles só usam 1win).

### 5.2 DIFERENTE (mesma ideia, abordagem distinta)
| Tema | King Stats | Nós |
|---|---|---|
| Modelo de gols | média ataque×defesa ÷2 | **Poisson multiplicativo** com pilares/mando |
| Confiança | **estrelas 3–5** por chance | Selo/risco + Wilson + **TRUST 0–10** |
| Arquitetura | **pré-cálculo versionado** por tipo | cache + cron sob demanda |
| Odds | 1win única | **multi-casa + Pinnacle (CLV)** |
| IA | Conector Claude + texto + **TTS** | `AiReport`/IA Analista (sem TTS) |
| Free | 1 jogo/dia + gates Telegram/CPF | trial/quota |

### 5.3 FALTANDO (que eles têm e nós não)
1. **Export planilha/Excel** (aba por vez).
2. **Narração TTS** + pacotes de vídeo.
3. **Radar "modelo de jogo"** (Propositivo/Intenso/Retrancado) + desempenho vs estilos.
4. **Ledger de calibração de bilhete** (previsto × bateu 7/30) com agente externo.
5. **Pré-cálculo versionado por tipo** (`versao_modelo`, fila admin, retries).
6. **Árbitro embutido na análise de cartões** (temos árbitros como módulo separado).
7. **Afiliados** + páginas de funil/onboarding/transição + **métricas de funil**.
8. **Profundidade "Opta por tempo"** (`t2_*`: passes %, tackles won, throw-ins, etc.).
9. **Timing por faixa de minuto** (gols/cartões/escanteios) na ficha do time.
10. **Gate CPF/Telegram** e o combo **"1 análise + 1 jogo grátis por dia"**.

### 5.4 A MELHORAR (temos, mas dá para evoluir)
Conceito "Destaques" (recorte ≥80%/48h/ambos sustentam); **estrelas 1–5 por
mercado** sobre a probabilidade; confiança/amostra explícita em todas as abas;
**exportação** de picks/tabelas; ficha do time com radar de estilo e timing por
minuto; métricas de funil.

---

## 6. Priorização (roadmap)

**Alto valor / baixo esforço**
1. **Estrelas 1–5** como camada visual sobre o TRUST (já temos os números). ✅ *(nesta sprint)*
2. **Destaques por modalidade** (feed ≥80%/48h) reaproveitando `oportunidadesEngine`. ⏳
3. **Export planilha/CSV** dos picks. ✅ *(nesta sprint)*

**Médio**
4. Radar de estilo de jogo + desempenho contra estilos.
5. Ledger de calibração do combo do dia (previsto × bateu 7/30).
6. Timing por faixa de minuto (gols/cartões/escanteios) na ficha do time.

**Estratégico**
7. Pré-cálculo versionado por tipo.
8. Provider estatístico com `t2_*` (passes/tackles/headers) p/ PROPS e Chutes.
9. Narração TTS (só se for diferencial de marketing).

---

## 7. Mapa de equivalência com o nosso código

| King Stats | Nosso equivalente |
|---|---|
| Análise gols/escanteios/cartões/chutes/jogadores/vitória | abas de `src/app/jogos/[id]` + `src/lib/opportunitiesEngine.ts` |
| xG / gols esperados | `src/lib/model.ts`, `winProb.ts`, `hub/fatoresXg.ts`, `xgOfficial.ts` |
| Destaques | `OportunidadesLista`, `FiltrosOportunidades` |
| Pick do dia | `comboDoDia.ts`, `PickDoDiaCountdown.tsx` |
| Track record em unidades | `src/app/desempenho/page.tsx`, `backtest.ts`, `clv.ts` |
| Estrelas de confiança | **`TrustEstrelas` (novo, em `components/FaixaRisco.tsx`)** |
| Export planilha | **`lib/csv.ts` + botão "Baixar planilha" (novo)** |
| PWA + push | `public/manifest.json`, `sw.js`, `firebase-messaging-sw.js` |

---

*Fim do relatório. Atualize esta seção 6 conforme cada item for implementado.*
