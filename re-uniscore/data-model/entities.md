# Modelo de dados inferido (UniScore)

Fonte principal: payload público da página de partida `[net EV-003]` (`__NEXT_DATA__` →
`dehydratedState.queries[1].state.data.matchData`) + páginas de time/liga/ranking `[obs]` +
dicionário de UI `[doc EV-002]`. **Nada aqui foi inventado**: campo com nome igual ao do JSON é
observado; campo marcado `[inf]` é inferência sobre o que a UI precisa.

## Convenções deles (importantes para não errar)

- **IDs são opacos de 15 caracteres** (ex.: `ykcv4ill4x64w5u`, `h5bhxp8o914r35v`, `mfiws1aoh0uztg4`),
  não numéricos. Times, competições, temporadas, estágios, partidas e árbitros usam o mesmo formato.
- **URL é slug + id**: `/football/match/{home}-{away}/{id}`, `/football/competitor/{slug}/{id}`,
  `/football/competition/{slug}/{id}`.
- **Placar é um objeto por lado**, com 11 contadores separados (não é `home_score int`).
- **Status e tempo são objetos**, não strings.
- **Flags de disponibilidade por partida** (`has_*`) decidem quais abas existem. Isso é o "contrato"
  que o front respeita antes de chamar a API.

## E-001 Match

| Campo | Tipo | Evidência | Nota |
|---|---|---|---|
| id | string(15) | EV-003 | opaco |
| slug | string | EV-003 | `real-sociedad-real-madrid` |
| startTimestamp | int (unix) | EV-003 | `1796234400` |
| startDt | string | EV-003 | formato próprio `700121-18` (dígito de dia/rodada + hora) — **decodificar Q-003** |
| stage_id / season_id | string(15) | EV-003 | |
| winnerCode | int | EV-003 | `2` = visitante |
| status | `{code:int, description:str, type:str, varStatus:int}` | EV-003 | `type ∈ scheduled/live/finished` |
| time | `{announcedInjuryTime:int, currentPeriodStartTimestamp:int, status:Status}` | EV-003 | |
| homeTeam / awayTeam | `{id,name,shortName,slug,fullName?,abbrCode?}` | EV-003 | `abbrCode` (RSO/RMA) só no jogo |
| homeScore / awayScore | Score | EV-003 | ver abaixo |
| homeShotOnTarget / awayShotOnTarget | int | EV-003 | atalho fora do Score |
| quick_stats | `{shotOnTarget:[int,int]}` | EV-003 | duplicação intencional p/ card |
| referee | `{id,name,country,stats:{total_match,total_yellow_card,total_red_card}}` | EV-003 | |
| venue | `{id,city,country,stadium:{name,capacity,detail:{address,constructionDate,size}}}` | EV-003 | |
| agg_score | `{home_score,away_score,related_id}` | EV-003 | agregado de mata-mata; `-1` = sem |
| incidentPen | `array[2]` | EV-003 | pênaltis por lado (ids de incidente) |
| roundInfo | `{round:int}` | EV-003 | |
| stageInfo | `{id,mode,name,nameKey}` | EV-003 | `mode:1` = liga; `nameKey:"round_23"` |
| environment | `{temperature,humidity,pressure,wind,weather:int}` | EV-003 | vazio quando não coletado |
| lineup | 0/1 | EV-003 | 1 = escalação disponível |
| has_advanced_stats, has_bracket, has_commentary, has_highlight, has_news, has_player_stats, has_prediction, has_odds, has_standing, has_standing_prediction, has_H2H, has_stats, has_chat, is_fireworks | bool | EV-003 | |
| chat_hidden_at | int | EV-003 | esconde chat perto do início |
| scores_detail | `{home:[Incident], away:[Incident], homeIncidentPen:[], awayIncidentPen:[]}` | EV-003 | |
| tournament | Tournament | EV-003 | |
| season | `{id}` | EV-003 | |

### Score (E-002) — um por lado

`current, display, period1, period2, corner, yellow_card, red_card, overTime_score,
overTime_score_only, penalty_score, ft_score_only`
`[obs EV-003]`. Ou seja: **escanteios e cartões moram dentro do placar**, não em tabela à parte.
`-1` funciona como nulo em `overTime_score_only`.

### Tournament (E-003)

`{id, name, slug, priority:int, primary_color, secondary_color, type:int, group_num:int,
season_id, hasBracket:bool, category:{id,name,slug,flag,logo}, country:{id,name,slug}}`
`[obs EV-003]`. `category` = país/região (ex.: "Espanha"); `priority` ordena a grade;
`primary_color/secondary_color` explicam o tema dinâmico por liga.

### Incident (E-004) — do `scores_detail`

`{id, name, min}` observado; o dicionário de UI revela o resto `[doc EV-002]`:
`type` (gol, pênalti, cartão, VAR), `assist`, `var_check` com 12 veredictos
(`checking_goal_awarded`, `possible_penalty`, `checking_red_card_confirmed`, `checking_corner`, …),
`substitute`, `start`, `end` `[inf]`.

## E-005 Team / E-006 Player / E-007 Coach / E-008 Referee

Time `[obs SRC-005]`: `id, slug, name, fullName, shortName, abbrCode, nation/country,
foundationDate, stadium{name,capacity,city}, coach, squad[]`, agregados de elenco:
`playersCount, avgAge, foreignPlayers, nationalTeamPlayers`, `tournaments[]`, `trophies[]`,
`transfers[]`, `relatedClubs[]`, `formLast5[]`.

Jogador `[doc EV-002]`: `id, name, position` (goleiro/defesa/meio/ataque),
`average_rating, monthly_average_rating, market_value, highestTransferFee, appearances,
minutes_played`, stats por 90 e por jogo, `h2h_record_against` (histórico do jogador contra um time),
`trophies`.

Técnico: `name, average_points, total_average, career[]`, `coach_head_to_head{history}`.
Árbitro: `name, country, stats{total_match,total_yellow_card,total_red_card},
yellow_cards_per_game, penalties, latest_matches[]`.

## E-009 Odds / E-010 Prediction / E-011 Standing / E-012 Ranking

Odds `[doc EV-002]`: `bookmaker, market` (`handicap` asiático/europeu, `over_under`, `odd_even`,
`correct_score`, `btts`, `goals`, `corners*`, `cards*`, `half_time_full_time`, `point_spread`),
`opening_odds`, `pre_match_odds`, `in_play_odds`, e 5 formatos de apresentação.

Prediction `[doc EV-002]` — os 8 mercados: `1X2`, `1X2 1º tempo`, `HT/FT`, `BTTS`,
`escanteios over/under 9.5`, `placar exato de escanteios`, `média de escanteios`, `artilheiro`.
Mais os indicadores derivados: `MFP`, `momentum`, `team_balance` (6 eixos), `key_player`.

Standing: `position, team, pts, played, won, drawn, lost, goals_for, goals_against, goals_diff,
form[]` + `standing_prediction` (posição final projetada) `[obs SRC-003 flag]`.

Ranking: `FIFA | UEFA`, `men | women`, `AFC|CAF|Concacaf|CONMEBOL|OFC|UEFA`, `rank, team, points,
previous, delta` `[obs SRC-006]`.

## O que NÃO sabemos do modelo (e o probe)

| Lacuna | Probe |
|---|---|
| Forma exata do objeto de prediction (probabilidades, confiança, faixa) | Q-001 (aba Previsão IA com browser) |
| Se `has_prediction` = jogo futuro ou qualquer jogo | Q-002 (comparar jogo encerrado × agendado) |
| Chave da API e parâmetros de paginação | Q-005 (só com autorização explícita) |
| Como calculam escanteios e artilheiro | Q-004 |
