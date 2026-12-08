# SportAPI.ai — recon focado em futebol

Data do teste: 2026-12-08 (UTC) · Plano: Free · Chave usada: `sk_live_...9337` (mascarada, nunca versionada)

**Status: DESCARTADA.** Operação encerrada em 2026-12-08 — não integrar. Este documento fica como
registro da decisão.

## TL;DR

**Não é upgrade.** A SportAPI **não tem xG, nem xGoT, nem mapa de chutes** — os dois endpoints que
procurávamos não existem (nem no OpenAPI oficial, nem na sondagem). **Também não tem árbitro**, em
nenhum nível (lista de eventos, detalhe da partida, stats). O que ela entrega de fetch de partida é
**mais pobre que a ESPN**: stats por time sem posse de bola e sem escanteios.

O que ela tem de realmente diferente: **WebSocket de placar ao vivo**, **ETag/304** e limite free de
**1.000 req/dia / 7.000 req/mês**. Nada disso resolve gargalo do nosso motor hoje.

Recomendação: **não integrar** como fallback do motor. Chave fica guardada fora do código para uso
pontual de fixtures/elencos se a ESPN cair.

---

## 1. O host da doc estava errado

`https://api.sportapi.ai/...` → **404 do WordPress** (`X-Powered-By: PHP/8.3.37`, `wp-json`,
RankMath, 209 rotas de CMS). `api.sportapi.ai` é o site institucional, não a API.

A base real, tirada de `https://sportapi.ai/api/openapi.json`:

```
base  : https://sportapi.ai/api
auth  : header  X-Api-Key: sk_live_...
spec  : https://sportapi.ai/api/openapi.json   (OpenAPI 3.1.0, 1.1.0, 20 paths)
```

Consequência prática para qualquer integração futura: **não existe `/fixtures/date/...` em
`api.sportapi.ai`**.

## 2. Teste 1 — Fixtures por data

```
GET https://sportapi.ai/api/fixtures/date/2026-12-08  → 200, 72 jogos
GET https://sportapi.ai/api/fixtures/date/2026-12-07  → 200, 38 jogos (35 FT, 3 LIVE)
```

Envelope: `{ success, date, data[] }`. Chaves do item:

```
id, date, datetime (CET), kickoff_utc, updated_at, status, minute, stage,
home_id, home_team, home_short, home_logo, home_geo, home_score, penalty_home,
away_* (idem), league_id, league_name, league_geo, league_zone,
result, winner
```

Bom: `kickoff_utc` explícito (o `datetime` é CET — não é bug, está documentado), `penalty_home/away`,
`league_zone` (útil para agrupar competição continental), `updated_at` por jogo.

Ruim: `league_geo`/`home_geo` vazios em vários jogos; `stage` só em competição de copa/grupo.

## 3. Teste 2 — Detalhe da partida

Testado em `18612534` (AFC CL Elite, Al Hilal 1-0 Al Ain) e `18888930` (Serie A, Genoa 2-2 Torino).

`/fixtures/{id}` → `{ success, fixture: {...} }`. Chaves do `fixture`:

```
id, date, datetime, kickoff_utc, updated_at, status, minute, stage, league_*, result, winner,
home_id, home_team, home_short, home_logo, home_score, ht_home, home_coach,
home_stadium, home_city, home_founded, home_geo, penalty_home, away_* (idem),
events[]  (embutido — não precisa 2ª chamada)
```

Achado útil: o detalhe **já traz os eventos inline** e traz **técnico, estádio, cidade e ano de
fundação** do clube. Isso é metadado que a ESPN também dá e o nosso motor quase não usa.

`/fixtures/{id}/events` → `{ success, data[] }`, item:

```
id, minute, event_type, player_name, team_side, extra_info
```

`event_type` observado na Serie A: `goal` (4), `assist` (2), `substitution` (6), `yellow_card` (4).
Sem `red_card` na amostra. **Sem id de jogador no evento** (só `player_name`) e sem coordenadas de
chute — logo, sem chance de reconstruir xG por chute.

`/fixtures/{id}/lineups` → `{ success, data: { home: {starters[], subs[]}, away: {...} } }`,
item: `name, position, shirt, is_captain, mins_played`. **Sem nota/rating.**

## 4. Teste 3 — O diferencial (mapa de chutes / xG por chute): INDISPONÍVEL

Duas verificações independentes, ambas negativas:

1. **Spec oficial** (`openapi.json`, 104 KB): `xg` → 0 ocorrências, `xgot` → 0, `shotmap` → 0,
   `chartevents` → 0. Os 20 paths existentes são só fixtures/h2h/stats/events/lineups/leagues/
   standings/teams/players. Não há rota de chutes.
2. **Sondagem direta** em `18612534`:

| rota | HTTP | corpo |
|---|---|---|
| `/fixtures/18612534/shotmap` | 200 | `{"uri":...,"message":"Welcome to Sport API"}` |
| `/fixtures/18612534/chartevents` | 200 | `{"uri":...,"message":"Welcome to Sport API"}` |
| `/fixtures/18612534/shots` | 200 | idem |
| `/fixtures/18612534/xg` | 200 | idem |

**Cuidado ao integrar:** o rota 404 da SportAPI devolve **HTTP 200** com esse JSON de boas-vindas. Um
cliente que só olha status code vai tratar rota inexistente como sucesso e receber `undefined`.

### xG agregado do time

`/fixtures/{id}/stats` → `{ success, fixture_id, available, data: {home, away} | null }`

Serie A (Genoa 2-2 Torino), `data.home`:

```json
{"shots":12,"shots_on_target":3,"shots_off_target":9,"fouls":13,"total_passes":381,
 "pass_accuracy":79,"tackles":15,"tackle_success":53.3,"saves":2,"yellow_cards":1}
```

**Não há `xg` nem no agregado.** E falta o essencial do nosso λ:

- **posse de bola: Indisponível**
- **escanteios: Indisponível**
- **impedimentos, cartões vermelhos por time: Indisponível**
- **xg/xgot por time ou por jogador: Indisponível**

### Cobertura de stats é irregular

O mesmo `/stats` no jogo da AFC CL Elite (`18612534`) devolveu:

```json
{"success":true,"fixture_id":18612534,"available":false,"data":null}
```

Ou seja: **stats podem simplesmente não existir** em competição de cobertura menor, e o contrato avisa
por `available:false` (ponto positivo — não mente com zeros).

## 5. Teste 4 — Arbitragem: INDISPONÍVEL

`referee` → **0 ocorrências** no OpenAPI inteiro. Também **0 ocorrências** de `referee`/`arbitre`
em todos os JSONs baixados neste teste (grep em `raw/*.json`). O campo não existe no detalhe da
partida, nem em eventos, nem em stats. Média de cartões por árbitro, histórico do árbitro e
"árbitro da partida" simplesmente **não são fornecidos**.

## 6. Extras verificados (o que ela tem de bom)

| Endpoint | Traz |
|---|---|
| `/fixtures/h2h/{team1}/{team2}` | 3 confrontos com placar e liga |
| `/leagues/{id}/topcards` | `player_name, rank, red_cards, yellow_cards, total_cards, team_*` (temporada) |
| `/leagues/{id}/topscorers`, `/topassists` | ranking de temporada |
| `/standings/{league}` | `position, played, won, draw, lost, goals_for/against, goal_difference, points, form` |
| `/teams/{id}/squad`, `/trophies`, `/logo` | elenco, títulos, escudo |
| `/players/stats?name=...&team_id=...` | por partida: `goals, assists, mins_played, shots_total, total_passes, tackles, saves` |
| `wss://sportapi.ai/ws?key=...` | push de placar ao vivo (WebSocket) |
| `If-None-Match` + `ETag` | 304 quando nada mudou — economiza cota |

`/players/stats` **não traz cartões por jogador** e **não traz xG**. Para o nosso motor de props
(nós já ponderamos 60% xG / 40% média), esse endpoint é insuficiente.

Rate limit observado nos headers (`X-RateLimit-*`, Free): `limit 1000/dia`, `month_limit 7000`,
`remaining 999` após a 1ª chamada. ~22 requisições usadas neste teste.

## 7. Comparação com a nossa cascata (ESPN / Sportmonks)

| Dado | SportAPI (Free) | ESPN (nossa fonte base) | Sportmonks (paga) | Impacto no motor |
|---|---|---|---|---|
| Placar / status / minuto | ✅ | ✅ | ✅ | empate |
| Fixtures por data | ✅ 72 jogos/dia | ✅ | ✅ | empate |
| Stats por time | ✅ mas só 10 campos | ✅ (inclui posse) | ✅ | **SportAPI pior** |
| Posse de bola | ❌ Indisponível | ✅ | ✅ | **bloqueia** |
| Escanteios | ❌ Indisponível | ✅ | ✅ | **bloqueia** (`escanteios` está no escopo do λ) |
| xG agregado do time | ❌ Indisponível | ❌ | ✅ (plano) | — |
| **xG por chute / xGoT** | ❌ **Indisponível** | ❌ | ⚠️ via xG-fixture/shotmap em plano alto | **é o que queríamos** |
| Mapa de chutes (coords) | ❌ Indisponível | ❌ | ⚠️ parcial | — |
| **Árbitro (nome, média de cartões)** | ❌ **Indisponível** | ❌ | ⚠️ `fixtures/{id}?include=referee` | **é o que queríamos** |
| Cartões por jogador na partida | ❌ (só por time) | ⚠️ parcial | ✅ | perde props de cartão |
| Eventos com autor | ✅ (nome, sem id) | ✅ | ✅ | empate |
| Escalação + minutos | ✅ `mins_played` | ❌ (falta minutos) | ✅ | **único ganho real** |
| Técnico / estádio / fundação | ✅ no detalhe | ⚠️ parcial | ✅ | cosmético |
| Push ao vivo | ✅ WebSocket | ❌ (polling) | ⚠️ add-on | latência |
| Cache HTTP | ✅ ETag/304 | ⚠️ | ⚠️ | economia |
| Custo | Free 1k/dia · 7k/mês | grátis (pública) | paga | — |

## 8. xG por chute no plano Free?

**Indisponível.** Não é questão de plano: **não existe em nenhum path do OpenAPI** (nem free, nem
pago). O máximo que a API expõe sobre finalização é `shots / shots_on_target / shots_off_target`
agregados por time. Nosso motor continua com xG agregado do time (ou sem xG, dependendo da fonte).

## 9. Vale integrar como fallback?

**Não para xG nem para árbitro** — os dois dados não existem. **Não para o λ** — perder posse e
escanteios é regressão.

O único cenário defensável (e é opcional, não urgente): usar como **fallback de disponibilidade**
quando a ESPN falhar, apenas para `fixtures/date` + `fixtures/{id}` (placar, kickoff, eventos) e
para `lineups.mins_played`. Nesse caso, o cliente precisa de três cuidados:

1. tratar o **200 de rota inexistente** (`{"message":"Welcome to Sport API"}`) como erro;
2. respeitar `available:false` em stats (não zerar);
3. usar `If-None-Match` para não queimar as 1.000 req/dia.

Antes de qualquer integração, o buraco real que continua aberto é **xG por chute e árbitro** — vale
procurar em: API-Football (`fixtures/statistics` + `fixtures` referee), SofaScore (xG por chute no
endpoint `event/{id}/shotmap`) e FootyStats.

## 10. Reprodução

Saída bruta em `replica/sportapi_test/raw/` — **apagada no encerramento** (nunca foi versionada;
`raw/` e `*.json` seguem no `.gitignore` para o caso de um reteste).

```bash
K="sk_live_...9337"   # nunca commitar
curl -s -H "X-Api-Key: $K" https://sportapi.ai/api/fixtures/date/2026-12-08 | jq '.data|length'
curl -s -H "X-Api-Key: $K" https://sportapi.ai/api/fixtures/18888930/stats | jq '.data.home|keys'
curl -s https://sportapi.ai/api/openapi.json | jq -r '.paths|keys[]'   # spec, sem chave
```
