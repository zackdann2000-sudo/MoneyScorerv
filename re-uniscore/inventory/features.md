# Matriz de features (o que o UniScore entrega)

Evidência de cada linha em `features.csv` (coluna `evidence`). `original` = tem no UniScore.
`clone` fica `no` até a gente decidir (nada foi construído).

| ID | Feature | Área | Evidência | Prioridade p/ nós |
|---|---|---|---|---|
| F-001 | Placar ao vivo de 11 esportes numa só grade | Discovery | SRC-001, SRC-009 `header.*` | must |
| F-002 | Filtros da grade: Todos / Ao vivo / Próximo / Terminado + principais ligas × todas | Discovery | SRC-001 | should |
| F-003 | Centro da partida com 9 abas (Detalhes, Escalações, Previsão IA, Estatísticas, Classificações, CD, Dados, Comentário) | Match | SRC-003, SRC-009 `tab*` | should |
| F-004 | **Previsão IA por mercado**: 1X2, 1X2 1ºT, HT/FT, BTTS, escanteios ±9.5, placar exato de escanteios, média de escanteios, artilheiro | Prediction | SRC-009 `ai_prediction.*` | must |
| F-005 | **MFP — AI Match Form Point**: força das últimas 5, ajustada por resultado, saldo e força do adversário | Prediction | SRC-009 `info.t_explain_mfp` | should |
| F-006 | **Momentum ao vivo** (gols, chutes, posse, grandes chances) em gráfico | Stats | SRC-009 `info.t_momentum_dsc` | could |
| F-007 | **Equilíbrio do time** (radar: geral, defesa, ataque, elenco, meio-campo, goleiro) | Stats | SRC-009 `info.t_tbl_dsc*` | could |
| F-008 | Melhor jogador da última partida + comparação (ataque, criatividade, defesa, técnica, tático) | Stats | SRC-009 `info.t_tpm_*` | could |
| F-009 | Taxonomia de estatística por time/jogador (224 rótulos): xG, xGOT, chutes, escanteios, cartões 1T/2T, arremessos, tiros de meta, faltas, duelos, passes, defesas | Stats | SRC-009 `footy_stats.*`, `statsLabel.*` | should |
| F-010 | Gols por faixa de minuto (0-10 até 81-90 e faixas de 15) | Stats | SRC-009 `footy_stats.goal_by_minutes*` | should |
| F-011 | Odds em 5 formatos (decimal, HK, malaia, indonésia, americana) + asiática/europeia, handicap de cantos e cartões, placar exato, artilheiro, HT/FT | Pricing | SRC-009 `odds.*`, SRC-013 | should |
| F-012 | “Odds com estatística” — confronta odd com desempenho histórico naquela faixa | Pricing | SRC-009 `footy_stats.odds_with_stats` | could |
| F-013 | Classificação da liga + previsão de classificação (`has_standing_prediction`) | Standings | SRC-003 flags, SRC-004 | should |
| F-014 | H2H + sequências do time e do confronto | H2H | SRC-009 `match.*`, SRC-003 flag | must |
| F-015 | Rankings FIFA/UEFA por confederação, masculino/feminino | Rankings | SRC-006 | could |
| F-016 | Perfil de time (elenco, idade média, estrangeiros, estádio, capacidade, troféus, transferências) | Profiles | SRC-005 | should |
| F-017 | Perfil de jogador (posição, avaliação média/mensal, valor de mercado, H2H contra time) | Profiles | SRC-009 `player.*` | should |
| F-018 | Perfil de técnico com H2H entre técnicos | Profiles | SRC-009 `coach.*` | could |
| F-019 | Perfil de árbitro (cartões/jogo, pênaltis, últimos jogos) | Profiles | SRC-009 `referee.*` | should |
| F-020 | Comentário ao vivo lance a lance + checks de VAR + highlights | Live | SRC-003 flags, SRC-009 `incident.*` | could |
| F-021 | Favoritos (time/liga/jogador/jogo) com push por evento e limite por plano | Account | SRC-009 `favorite.*`, `user.*` | should |
| F-022 | Login social (Google/Apple/Facebook) + conta por e-mail/OTP | Account | SRC-014, SRC-009 `sign.*` | should |
| F-023 | Notícias (946 posts) + Dicas (174 posts) publicadas via CMS | Content | SRC-010, `EV-006` | could |
| F-024 | 26 idiomas com prefixo de path e hreflang completo | Growth | SRC-001 | could |
| F-025 | PWA + app nativo (App Store/Google Play) com IAP | Distribution | SRC-017, SRC-014 | should |
| F-026 | Monetização 100% anúncio (AdSense/Rubicon/OpenX/InMobi) sem paywall aparente | Monetization | SRC-016, SRC-012 | — (modelo oposto ao nosso) |
| F-027 | Mercados por esporte (sets no tênis, quartos/linhas na NBA, etc.) | Sports | SRC-009 `bkb_*`, `odds.point_spread` | could |
