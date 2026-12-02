# Regras: como o UniScore calcula as análises

Este é o documento central do estudo. Separa **o que eles publicam** (rótulo + texto de explicação,
`[doc]`) do **que eu infiro** (`[inf]`) e do **que não foi observado** (`Q-###`).

> Resumo honesto: **eles não publicam a fórmula** como o Predigoal/KickoffScore publicam. O que existe
> é a **descrição de cada indicador dentro da própria tela** (texto de help do gráfico) — e é isso que
> está transcrito abaixo, palavra por palavra, com a chave de i18n correspondente. Os **números** da
> aba "Previsão IA" só aparecem após hidratação + chamada de API, que este ambiente não executa.

---

## R-001 — Previsão IA é um conjunto de 8 mercados, não um "palpite único"

`[doc SRC-009 ai_prediction.*]` O card tem, por partida:

| # | Mercado | Rótulo exato deles | Natureza |
|---|---|---|---|
| 1 | Resultado final 1X2 | "Previsão 1X2" — "{{team}} vence." / "As duas equipes empatam." | probabilidade 1X2 |
| 2 | 1º tempo 1X2 | "Previsão 1X2 1º Tempo" | probabilidade 1X2 (HT) |
| 3 | Intervalo/Tempo total | "Previsão 1º Tempo / Partida Completa" | matriz HT/FT |
| 4 | Ambas marcam | "Previsão Ambas Equipes Marcam" | binário sim/não |
| 5 | Escanteios over/under | "Abaixo de 9.5" / "Acima de 9.5" | binário em torno de 9,5 |
| 6 | Placar exato de escanteios | "Placar Exato de Escanteios" | distribuição (ex.: 5-4) |
| 7 | Média de escanteios | "Média de Escanteios" | valor esperado |
| 8 | Artilheiro | "Previsão do Artilheiro" | jogador mais provável |

Bônus de produto: **"Previsão Popular"** (`popularPrediction`) — previsão agregada do público, ao lado
da do modelo. `[doc]`

**Escopo declarado:** "Os resultados das previsões baseiam-se apenas no tempo regulamentar e não incluem
prolongamento ou disputa de pênaltis." (`referenceAIDataContent`) e "Os dados de IA são apenas para
referência." (`referenceAIData`). `[doc]`

`[inf]` A escolha de **9,5 escanteios** como linha fixa (e não múltiplas linhas) sugere um modelo de
**total esperado + dispersão** (Poisson/NB) usado só para 1 binário, com o "placar exato" saindo da
mesma distribuição conjunta. **Não confirmado** → `Q-004`.

---

## R-002 — MFP: a força do time é recalculada **por adversário**

`[doc SRC-009 info.t_explain_mfp]`, transcrição:

> "AI Match Form Point (MFP): O MFP é calculado com base nas últimas 5 partidas de cada time, levando em
> conta os resultados (vitórias/empates/derrotas), o saldo de gols e a força dos adversários anteriores.
> O MFP varia de acordo com o adversário em cada confronto."

Consequências de produto (isto é o mais importante do estudo):

1. **Janela de 5 jogos** (não 10, não temporada inteira).
2. **Três insumos**: resultado (W/D/L), saldo de gols, **força do adversário anterior**.
3. **O MFP não é um número do time: é um número do time × adversário.** Ou seja, existe uma matriz
   time×time, não um ranking unidimensional. Isso é uma decisão de modelagem que a maioria dos
   concorrentes não toma.
4. A tabela `MFP` aparece na tela junto de **PTS, DG, forma e posição** (`t_explain_sharp`, `t_explain_gd`,
   `t_explain_pts`) — MFP convive com o dado bruto, não substitui.

`[inf]` Implementação provável: força do adversário = função da posição/odds/PTS; MFP =
média ponderada de (pontos + saldo normalizado) × peso do adversário, normalizado para 0–100.
**Fórmula exata não publicada** → `Q-003`.

---

## R-003 — Momentum ao vivo: 4 insumos declarados

`[doc SRC-009 info.t_momentum_dsc]`:

> "Este gráfico mostra o ritmo do jogo, calculado a partir de: **gols, chutes, posse de bola e grandes
> chances**."
> "Linha mais alta: o time está atacando de forma agressiva e criando mais chances. Linha mais baixa: o
> time está defendendo." · "A linha azul mostra a pressão de ataque do time 1. A linha amarela mostra a
> pressão de ataque do time 2."

`[inf]` É um índice por janela de tempo (minuto), não uma probabilidade. Não vi normalização nem
decaimento temporal declarado → `Q-006`. **Não há menção a xG no momentum**, apesar de xG existir na
base (`footy_stats.xg`, `expectedGoals`) — então momentum ≠ xG.

---

## R-004 — Equilíbrio do time: radar de 6 eixos

`[doc SRC-009 info.t_tbl_dsc*]`:

> "Este gráfico compara os pontos fortes e fracos de dois times em áreas-chave. Quanto maior a pontuação
> de um time em uma categoria, mais forte ele é nessa área."

Eixos: **Avaliação geral** (`rating`), **Defensivo**, **Ataque**, **Elenco** (`squad` — "profundidade e
qualidade geral"), **Meio-campo**, **Goleiro**.

`[inf]` São 6 scores comparáveis entre times, provavelmente derivados das estatísticas de temporada
(`footy_stats`) e do valor/idade do elenco (`competitor.avgAge`, `market_value`). Escala e fórmula não
publicadas → `Q-007`. **Importante:** é um **radar de força**, não um gerador de probabilidade.

---

## R-005 — Melhor jogador da última partida: 5 eixos

`[doc SRC-009 info.t_tpm_*]`: compara dois destaques da última partida em **Ataque, Criatividade,
Defesa, Técnica e Tático** ("capacidade de desarme"). Texto: "oferecendo uma visão mais objetiva."
`[inf]` Derivado do rating por jogador (`player.average_rating`, `statsLabel.rating`) decomposto em
categorias. Não publicado → `Q-008`.

---

## R-006 — Odds: 5 formatos e mercados de nicho

`[doc SRC-009 odds.*; SRC-013]`

- Formatos: **decimal, Hong Kong, malaia, indonésia, americana** (`decimalOdds`, `hongkongOdds`,
  `malayOdds`, `indonesiaOdds`, `americanOdds`).
- Mercados: 1X2 europeu, **handicap asiático** (`asia_hdp`), **handicap europeu** (`euro_hdp`),
  mais/menos (`over_under`), **handicap de escanteios** (`corner_hdp`), **handicap asiático de cartões**
  (`card_hdp`), **escanteios 1x2**, **cartões 1x2**, **placar exato**, **gols par/ímpar**,
  **primeiro time a marcar**, **último time a marcar**, **gols do time**, **faixa de gols**,
  **HT/FT**, **artilheiro**.
- Ciclo de vida da linha: `opening_odds` → `pre_match_odds` → `in_play_odds` → `updated`.
- **"Queda das odds"** (`droppingOdds`) e **"Comparar odds"** (`compareOdds`) são features de tela.
- **"Odds com estatística"** (`odds_with_stats`): cruza a odd com o desempenho real naquela faixa —
  o texto é: *"Quando as odds são {fractional}, a chance esperada de vitória é {expected}, mas este time
  realmente ganha {actual}% das partidas com essas odds."* `[doc qv.oddsWin]`

Este último é o **único lugar em que eles confrontam modelo e realidade em linguagem explícita**, e é
o mais próximo de um "value bet" no produto. `[inf]` Não há cálculo de EV nem de CLV na UI.

---

## R-007 — Classificação: existe previsão de posição final

`[obs SRC-003 flag has_standing_prediction]` A partida carrega `has_standing_prediction: true`, e o
dicionário tem `t_ranking_chart_dsc` ("mudanças nas posições das equipes na classificação ao longo de
cada rodada") com eixos e séries por time. `[inf]` = projeção de posição por rodada (Monte Carlo ou
projeção de pontos). Fórmula não publicada → `Q-009`.

---

## R-008 — Mercados por esporte (o que muda fora do futebol)

`[doc SRC-009 bkb_*, odds.point_spread, qv.avg_position, football/tennis/…]`

- **Basquete**: pontos por quarto (`first_quarter_winner/loser`), média de pontos (últimos 10),
  handicap de pontos, total, todos os quartos, estatísticas avançadas (pace, net rating, TS%,
  rebotes, assist ratio, PIE, double/triple-doubles).
- **Tênis/Ping-pong/Badminton**: sets e games (rótulos `sets`, `games`).
- **Futebol americano**: pontos por quarto + spread.

---

## R-009 — Escopo de cobertura declarado

`[doc SRC-011/SRC-001]` "resultados ao vivo... de mais de **1000 ligas**", "**7 milhões** de resultados
ao vivo", "atualização em tempo real", "escalações previstas ficam disponíveis alguns dias antes;
oficiais cerca de 1 hora antes" (`about_match_predict`), "retrospecto do confronto: {{home}} {{homeWin}}
vitória(s), {{away}} {{awayWin}}, {{draw}} empate(s)" (`about_match_record`).

`[obs EV-001]` Na prática, o **SEO indexado é estreito**: 7 competições e ~60 times na home/matches
(La Liga, Premier League, Serie A, Coppa Italia, Copa del Rey, DFB Pokal, MLS) + tudo de BR/PT/ES que
cai no rodapé.

---

## R-010 — Modelo de negócio (afeta o desenho das análises)

`[doc SRC-012]`: "organização sem fins lucrativos... **única fonte de renda = banners de casas de
apostas**", "coopera apenas com casas respeitáveis", "Jogue com responsabilidade, 18+".
`[obs SRC-016]` AdSense + Rubicon + OpenX + InMobi; `app-ads.txt` com 447 linhas de redes de anúncio.

Consequência: **não há paywall**. Toda a análise é gratuita e a monetização é CPC/CPA de apostas. Isso
muda o incentivo: **eles não precisam de acurácia, precisam de tráfego e de clique**. `[inf]`

---

## O que este documento NÃO prova

| Afirmação | Status | Como fechar |
|---|---|---|
| Fórmula do 1X2 | **desconhecida** | Q-001/Q-005 (browser autorizado) |
| Se 1X2 vem de odds (probabilidade implícita) ou de modelo próprio | **desconhecida** | Q-001 |
| Acurácia histórica publicada (track record) | **não existe página pública de acertos** [inf] | Q-010 |
| Cálculo de escanteios/artilheiro | **desconhecido** | Q-004 |
| Uso de xG nas previsões | **desconhecido** (xG existe na base) | Q-004 |
| Normalização do momentum | **desconhecida** | Q-006 |
