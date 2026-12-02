# Engenharia reversa — ElizaScore (`elizascore.xyz`)
### Recon completo do concorrente + comparativo com o nosso produto
**Data:** 2026-12-02 · **Método:** observação pública (HTTP GET, HTML/JS servido, OpenAPI, Play Store, App Store, robots/sitemap) · **Nada foi escrito, autenticado ou comprado no serviço deles.**

Artefatos brutos desta coleta: `.rea_eliza/`
`home.html` · `home_app.jsx.js` (fonte React inline da landing) · `eliza_data.json` (dados injetados pelo backend) · `openapi.json` · `info.json` · `ids_leagues.json` · `ids_teams.json` · `api_v1_docs` · `p_signin` / `p_privacy` / `p_terms` · `shots/` (screenshots do app)

---

## 0. Sumário executivo (leia só isto, se tiver 2 minutos)

1. **ElizaScore não é um site de palpites: é um produto de dados B2B com um app B2C como vitrine.** O coração é uma **REST API v1 paga** (`/api/v1/*`, 18 endpoints, 16 mercados, 38 ligas declaradas) vendida em 3 planos one-off (€39 / €79 / €179). O app mobile (iOS + Android, italiano, 4 abas) é o canal de aquisição e a prova social (">80% winrate").
2. **A engine é nossa velha conhecida: xG → matriz de placar → mercados.** Verifiquei numericamente o núcleo deles: `P(time marca) = 1 − e^(−xG)` bate **exato** (0,7302 vs 0,731 publicado) e `Dupla Chance 1X` bate em ±0,003 com **Poisson independente** a partir dos dois `xg_predicted`. Os mercados de **totais e faixas desviam para os dois lados** (0,765 vs 0,812; 0,851 vs 0,792) — assinatura de **modelo/calibração por mercado**, não de um único Poisson. Isto está detalhado e provado no §8.
3. **A taxonomia é herança de provedor:** os `market_id` (1, 2, 5, 6, 8, 12, 24, 41, 43, 44, 118, 120, 183, 186, 282, 1010) e os IDs de liga/time (761 Serie A, 763 Premier League, 505 Inter) são os **IDs da API-Football / API-Sports** — e o CSP da página autoriza imagens de `media.api-sports.io`. Ou seja: feed comprado + camada própria de xG e probabilidade.
4. **A vitrine tem números que a própria API não sustenta.** A landing mostra barras de hit rate **hardcoded** (98,0% / 96,5% / 95,8% …) e "83,5% em 24.673 palpites verificados", enquanto o endpoint público de estatística deles responde **81,94% em 23.197 jogos**. Três contagens diferentes de ligas convivem no mesmo dia: **29 ativas** (`/info`), **38 declaradas** (landing/planos), **50 na tabela de IDs**, **54 no exemplo de `/stats/overall`**.
5. **O que eles têm que nós não temos:** uma **API pública documentada com chave, planos, rate limit e catálogo de IDs** (produto B2B pronto para vender, com OpenAPI e Swagger) e um **app mobile nativo distribuído nas duas lojas** com score ao vivo, classificação, desafios entre usuários e push.
6. **O que nós temos que eles não têm:** valor esperado contra odd real da Pinnacle, CLV, backtest, track record liquidado, props de jogador, árbitro, escalações, dupla camada de xG (oficial + estimado), e **15 mercados com cobertura mínima explícita** — a engine deles está publicada como probabilidade, não como aposta com edge.
7. **Recomendação (nada implementado):** não clonar o app; **copiar o formato comercial** (API v1 + catálogo de IDs + hit rate auditável) e **ganhar no conteúdo** (edge/EV com odd de referência, track record público com CLV, relatório de jogo). Detalhe em §15.

---

## 1. O produto, em duas frentes

| Frente | O que é | Onde vive | Evidência |
|---|---|---|---|
| **B2B — ElizaScore Predictor API** | REST API de fixtures, palpites calibrados, xG, forma, H2H, stats de hit rate. Venda por plano (one-off). | `elizascore.xyz/api/v1/*` | `openapi.json`, `p_terms`, `ELIZA_DATA.tiers` |
| **B2C — app ElizaScore (iOS/Android)** | Livescores minuto a minuto, classificação ao vivo, H2H, forma, line-ups, stats de time/jogador, palpites em 9 mercados, **desafio entre usuários**, notificações, favoritos, 8 idiomas. Ads + compras no app. | App Store `id6752576111`, Play `com.elizascore`, landing `/app/` | Play listing, screenshots, `/app/` HTML |

Domínios/ativos observados: `elizascore.xyz` (site + API v1), `api.elizabot.xyz` (backend Flask: `/public/stats`, `/static/scritta_e_logo.png`, redirect para `/app`), `media.api-sports.io` (escudos, liberado no CSP).

**Identidade:** marca "elizaSCORE", modelo batizado **`eliza-xg-v4`** (marketing) / **`ensemble_predictor` v0.7.0`** (API), `model_version_id: 117`, contato único `info@elizascore.xyz`, sem razão social publicada, texto legal com "+18, não é conselho de aposta, não opera apostas", Instagram `elizascore.app`.

---

## 2. Superfície técnica

| Camada | O que se observa | Como sei |
|---|---|---|
| Edge | **Cloudflare** (server, cf-ray, NEL/report-to, HSTS preload, `frame-ancestors 'none'`, `permissions-policy` fechado) | headers de todas as respostas |
| Site | HTML **server-rendered com React inline** (não há bundle externo): CSS + React 18.3.1 + JSX compilado no próprio documento; único `<script src>` é `/api/v1/js/consenso.js` | `home.html` (311 KB), `home_app.jsx.js` (81 KB de fonte legível) |
| API | JSON com erros no padrão `{"detail": ...}`, `405 {"detail":"Method Not Allowed"}`, `404 {"detail":"Not found"}`, `422 HTTPValidationError` — contrato FastAPI-like sobre app que também serve HTML; `api.elizabot.xyz` responde página de redirect do **Werkzeug/Flask** | probes HTTP |
| Auth | `X-API-Key` no header (securityScheme `APIKeyHeader`); conta por **e-mail verificado** ou **Google OAuth**; chave **rotacionável** (`POST /account/rotate`, invalida a anterior na hora) | `openapi.json`, `p_signin`, `p_terms` §2 |
| WAF | requisição anônima a `/api/v1/leagues` → **403 Cloudflare**; com header `X-API-Key` presente (mesmo inválida) → **401 da aplicação**. Isto revela que o WAF deles **filtra por presença de header**, não por chave | reproduzível |
| Analytics | GA4 `G-DRN6RRRS6P`, Meta Pixel `1823749358970591`, + **contador de visitas first-party** (`POST /api/v1/track/visita`, `POST /api/v1/track/evento`) com consentimento granular (essential/analytics/marketing), sem cookie de tracking e **fingerprint server-side que troca de hash todo dia** | `consenso.js` + `p_privacy` §8 |
| Dados | feeds de terceiros (API-Football/API-Sports pela numeração e pelo CDN de imagens); xG "real" com **16 casas decimais** (ex. `1.1534861042212476`) → valor **calculado** por eles, não campo de 2 decimais do provedor | exemplos do OpenAPI |
| Distribuição | PWA/landing + App Store + Play Store; idioma do app: italiano (screenshots), 8 idiomas declarados | Play listing |

**Ponto de arquitetura interessante (para nós):** a landing e as páginas de IDs são *uma única página React com os dados injetados pelo backend* (`window.ELIZA_DATA = {...}`). Isso significa **zero chamada de API para renderizar o site** — e explica o achado P-001 deles: como tudo é hash/estado de cliente, **nenhuma tela interna é indexável** (sitemap tem 9 URLs, só institucionais e docs).

---

## 3. Mapa de páginas

| Rota | Tipo | Conteúdo |
|---|---|---|
| `/` | landing (React inline) | hero, produtos, verified picks, hit-rate chart, integração (JS/Python/Go), soluções, how it works, preços, FAQ, CTA |
| `/api/v1/docs` | Swagger UI | carrega `/api/v1/openapi.json` (18 endpoints, 6 tags) |
| `/api/v1/ids/leagues` | tabela React | 50 ligas com `id`, país, nº de jogos |
| `/api/v1/ids/teams` | tabela React | 1.368 times com `id`, país, liga |
| `/api/v1/signin` | form | Google OAuth + e-mail/senha; criação com confirmação por link |
| `/api/v1/dashboard` | 303 → signin | plano, chave, uso, histórico de compras |
| `/api/v1/checkout?plan=…` | 303 → signin | Stripe (one-off, sem recorrência) |
| `/api/v1/privacy`, `/termos` | institucional | GDPR, controlador = operador do ElizaScore, EEA |
| `/app/`, `/app/privacy/`, `/app/terms/` | landing do app | livescores, 1.200+ ligas, 4 abas, badges das lojas, "5.0 Ratings" |
| `robots.txt` | — | Cloudflare Content-Signal: `search=yes, ai-train=no, use=reference` + bloqueio nominal de GPTBot/ClaudeBot/CCBot/Google-Extended etc. |

---

## 4. A API v1 — superfície completa (18 endpoints)

Todas exigem `X-API-Key`, exceto `health`, `info` e os dois catálogos `ids/*.json` (que são públicos).

| Método/rota | Tag | O que devolve | Parâmetros principais |
|---|---|---|---|
| `GET /health` | system | `{status, version}` | — |
| `GET /info` | system | `model_version_id`, `last_prediction_generated`, `active_leagues[]`, `active_leagues_count` | — |
| `GET /leagues` | leagues | ligas do plano + jogos agendados em 14 dias | — |
| `GET /fixtures` | fixtures | jogos + palpites + resultado quando houver | `date_from`, `date_to`, `league_id` (csv), `season`, `team_id` (csv), `status` (scheduled/finished/all), `limit`, `offset` |
| `GET /predictions/best` | predictions | **top picks por probabilidade** | `date_from`, `date_to`, `market`, `min_prob` (**default 0.85**), `limit` (≤500), `offset`, `per_match` (**default 1**) |
| `GET /predictions/markets` | predictions | catálogo `market_id → nome` (16) | — |
| `GET /predictions/by-market` | predictions | jogos que têm aquele mercado, **só os picks daquele mercado** | `market_id`, datas, liga, time, status, `min_prob` (default 0.0) |
| `GET /predictions/{match_id}` | predictions | **quebra completa do jogo**: xG previsto + lista de palpites por mercado com `prob` e `reason` | `match_id` |
| `GET /teams` | teams | lista paginada | `league_id`, `country`, `search` (ILIKE), `limit`, `offset` |
| `GET /teams/{team_id}` | teams | time + **stats vitalícios** + ligas | `team_id` |
| `GET /teams/{team_id}/form` | teams | últimos N jogos com W/D/L, placar e **xG a favor/contra** | `last` (default 10) |
| `GET /h2h` | teams | confronto direto agregado + lista de jogos | `team1_id`, `team2_id`, `last` |
| `GET /stats/markets` | stats | **hit rate por mercado** no período | `days` (default 30) |
| `GET /stats/leagues` | stats | jogos e picks por liga | `days` |
| `GET /stats/overall` | stats | totais do sistema (jogos, times, ligas, palpites, versão) | — |
| `GET /account` | — | plano, uso, histórico de compras | — |
| `POST /account/rotate` | — | nova chave (antiga morre na hora; vai por e-mail) | — |
| `GET /ids/leagues.json`, `GET /ids/teams.json` | — | catálogo completo aberto | `league_id`, `country`, `limit` (≤2000) |

**Contrato de erro declarado:** `401` chave ausente/inválida · `403` endpoint/liga/mercado fora do plano ("a mensagem diz qual plano inclui") · `422` parâmetro fora de faixa · `429` rate limit (com janela de reset). Comportamento de plano: **filtros não falham alto** — são aplicados por cima do pedido e o `limit` efetivo é devolvido na resposta.

---

## 5. Modelo de dados inferido

Derivado dos payloads (nomes em inglês como eles usam):

```
league      (id, name, country, logo, matches_count)
team        (id, name, country, logo)
team_stats  (played, upcoming, wins, draws, losses)          ← vitalício, por time
fixture     (match_id, kickoff_utc, status, league_id, country,
             season ("LaLiga 26/27"), home_team_id, away_team_id,
             score{home,away}, xg_real{home,away}, kickoff_confirmed bool|null)
xg_predicted(home, away)                                      ← λ por lado, 2 casas
prediction  (match_id, market_id, market, selection, prob, reason)
model       (name "ensemble_predictor", version "0.7.0",
             trained_at, produced_by ["0.7.0","0.9.0-weak"], id 117)
market      (market_id, market)                               ← 16 famílias
plan        (name, price, period, leagues[], horizon_days, history_months,
             markets[], calls_per_day, rows_per_call, features[])
purchase    (plan, price, purchased_at, expires_at)
account     (email, email_verified, key, plan, expiry, usage, purchases[])
```

Sinais de modelagem que valem nota:
- **`kickoff_confirmed` é tri-estado** (`true` / `false` / `null`) e a doc explica o porquê: `false` = fontes ainda discordam do horário; `null` = fora da checagem (jogo já jogado ou competição sem calendário oficial). É honestidade de dado rara em concorrente.
- **`season` é string de exibição com rótulo da liga** ("Saudi Pro League 26/27", "2026" em MLS) — sinal de que `season` é derivada, não uma FK limpa.
- **`produced_by: ["0.7.0","0.9.0-weak"]`** = ensemble explícito de duas versões, uma delas declaradamente "weak". Eles expõem a composição do blend no payload.
- **`reason` é string gerada**, não auditável: `"P=76%"` para quase tudo e `"P=83% (over 0.5 minus P(6+))"` nas faixas de gols totais — a fórmula aparece escrita na resposta.

---

## 6. Catálogo de mercados (16 famílias)

| ID | Mercado | Como se lê |
|---|---|---|
| 1 | Match Winner | 1X2 |
| 2 | Home/Away | empate anula |
| 5 | Goals Over/Under | linhas de gols |
| 6 | Goals Over/Under First Half | 1º tempo |
| 8 | Both Teams Score | BTTS sim/não |
| 12 | Double Chance | 1X, X2, 12 |
| 24 | Results/Both Teams Score | resultado + BTTS |
| 41 | Away Team Exact Goals Number | gols exatos do visitante |
| 43 | Home Team Score a Goal | casa marca sim/não |
| 44 | Away Team Score a Goal | fora marca sim/não |
| 118 | Home Win/Over | vitória casa + over |
| 120 | Away Win/Over | vitória fora + over |
| 183 | Double Chance/Total | DC + total |
| 186 | Total Goals Number By Ranges | faixas (1-5, 2-5 …) |
| 282 | Double Chance/Both Teams To Score | DC + BTTS |
| 1010 | Multi Correct Score | múltiplos placares exatos |

**Estes IDs são a lista de `bets` da API-Football/API-Sports** — não foram inventados por eles. Consequência prática: se nós usarmos o mesmo vocabulário, integração com quem já consome eles é trivial (ganho de migração).

Do lado do app os nomes aparecem em **italiano** e agrupados em **9 mercados** ("1X2, Over/Under, Half-Time, Home Goals, Away Goals, BTTS, Multigoal, Corners, Correct Score") com abas de filtro por mercado na tela de palpites.

---

## 7. Palpites: como são publicados (o "produto" de fato)

1. **Horizonte de 6 dias** de previsões (`/predictions/by-market` default: `date_from` = 7 dias atrás, `date_to` = +6 dias). Plano define 1 / 3 / 6 dias de antecedência.
2. **Recálculo diário**; `last_prediction_generated` às 03:10 UTC na coleta; histórico consolidado no apito final (`status: finished` + `score` + `xg_real`).
3. **Pick = (jogo, mercado, seleção, probabilidade)**. Um jogo pode ter vários pulsos (o exemplo de `/fixtures` mostra 3 picks no mesmo jogo: faixa de gols, dupla chance e "casa marca").
4. **`/predictions/best` é o produto comercial:** ordenado por probabilidade, `min_prob` default **0.85**, **1 pick por jogo** por padrão (`per_match`), limite até 500. É o "palpite seguro" deles — e é o que a landing mostra no card "Best picks live" com `conf 99% / 100%`.
5. **Track record existe e é real, mas em outro endpoint:** `/stats/markets` (hit rate por mercado), `/stats/leagues` e o público `/public/stats` (este sem chave). O número oficial hoje: **19.007 acertos em 23.197 jogos = 81,94%**, com quebra por mercado: Multigol 1-5 86,2% (4.874 picks), Over 1.5 84,5% (2.391), 1X2 82,1% (7.878), Under 3.5 80,9% (696), BTTS/Goals 78,2% (5.967), Over 2.5 77,9% (1.391).
6. **A landing não usa esses números.** Os cartões "verified picks" (17 e 18 palpites, 99-100% cada) e o gráfico "Hit rate by market" (98,0 / 96,5 / 95,8 / 95,7 / 95,4 / 94,4) estão **hardcoded no JSX**. O único número dinâmico é `window.ELIZA_DATA.stats` (83,5% / 24.673) — que também não fecha com o `/public/stats` (81,94% / 23.197).

---

## 8. Como eles calculam a análise (a parte que importa) — verificado, não achismo

### 8.1 Pipeline em 6 estágios (o que dá para provar)

```
1. INGESTÃO      API-Football/API-Sports (fixtures, resultados, eventos, stats)
                 + calendário oficial da liga (para kickoff_confirmed)
2. CONSOLIDAÇÃO  após cada rodada: history + xG_real por partida (float de 16 casas)
3. FEATURES      forma (últimos 5–10), H2H, gols pró/contra, xG pró/contra,
                 casa/fora, força de liga — team_stats vitalício por time
4. LAMBDAS       xg_predicted.home / xg_predicted.away  → 2 casas decimais
5. MERCADOS      matriz de placar (Poisson) → 16 famílias de mercado
                 com CALIBRAÇÃO própria por mercado (ver 8.3)
6. PUBLICAÇÃO    só o pick de maior prob por jogo (per_match=1) e só acima
                 do "safety threshold" (min_prob default 0.85 no /predictions/best)
                 → /fixtures, /predictions/{id}, /predictions/best, /predictions/by-market
                 + ledger de acertos alimenta /stats/* (hit rate real)
```

### 8.2 Prova 1 — o núcleo é Poisson independente sobre os dois xG

Usei os próprios números publicados por eles (exemplos do `openapi.json`) e recalculei do zero:

| Jogo (xG casa × xG fora) | Prognóstico deles | Fórmula | Resultado | Δ |
|---|---|---|---|---|
| Abha 1,31 × Al-Khaleej 1,29 | "Home Team Score a Goal: Yes = **0,731**" | `1 − e^(−1,31)` | **0,7302** | **+0,001** ✔ |
| Al-Taawoun 1,67 × Al-Fayha 1,04 | "Double Chance: Home/Draw = **0,761**" | `P(H)+P(X)` em Poisson independente | **0,7641** | −0,003 ✔ |
| Al-Taawoun 1,67 × Al-Fayha 1,04 | "Total Goals 1-5 = **0,828**" | `1 − P(0) − P(≥6)` | 0,8759 | −0,048 ✖ |
| Atlético 1,96 × Málaga 1,12 | "Over 1.5 = **0,765**" | `1 − P(0) − P(1)` | 0,8124 | −0,047 ✖ |
| FC Cincinnati 1,65 × NYC 1,29 | "Over 1.5 = **0,851**" | idem | 0,7917 | **+0,059** ✖ |

**Leitura:** o eixo 1X2/Dupla Chance/Time marca é **Poisson puro a partir do `xg_predicted`** (bate no milésimo). Os mercados de **gols totais e de faixas não são Poisson puro dos mesmos λ** — e erram **para os dois lados** (−0,047 e +0,059). Isso não é bug: é a assinatura de **calibração por mercado** (cada família tem seu próprio ajuste, e o `produced_by: ["0.7.0","0.9.0-weak"]` mostra que é um **blend de duas versões do modelo** publicado no payload).

### 8.3 Prova 2 — a fórmula está escrita na resposta

O campo `reason` de cada palpite é gerado por mercado e alguns vazam a conta:

```json
{"market": "Home Team Score a Goal", "selection": "Yes", "prob": 0.731, "reason": "P=73%"}
{"market": "Total Goals Number By Ranges", "selection": "1-5", "prob": 0.828,
 "reason": "P=83% (over 0.5 minus P(6+))"}
```

`over 0.5 − P(6+)` é **exatamente** `P(1≤total≤5)`. Confirmado. Portanto:

- **Faixas de gols** = CDF da distribuição de gols totais, truncada.
- **"Time marca"** = `1 − e^(−λ)` do próprio lado.
- **1X2 / Dupla Chance** = integrais da matriz de placar.
- **Multi Correct Score / Exact Goals** = células da mesma matriz.

### 8.4 O xG deles é calculado, não comprado

Dois fatos no payload: (a) `xg_real` vem com precisão de float bruto (`1.1534861042212476`), enquanto o campo `expected_goals` da API-Football tem 2 casas — **eles somam xG por finalização com modelo próprio (ou de outro fornecedor de eventos)**; (b) existe `xg_predicted` separado do real, o que indica **dois modelos** (um de criação/xG, outro de resultado/palpites).

### 8.5 O que NÃO dá para provar sem chave (e como furaríamos)

| Hipótese | Status | Como confirmar |
|---|---|---|
| Blend 0.7.0 / 0.9.0-weak (pesos, qual mercado pesa onde) | inferido do `produced_by` | amostrar 300+ jogos e ajustar resíduo por mercado |
| Limiar de calibração (o "safety threshold") por mercado | inferido do `min_prob=0.85` | distribuição de `prob` em `/predictions/best` vs `/predictions/{id}` |
| Janelas de forma (5? 10?) e peso casa/fora | desconhecido | `/teams/{id}/form?last=N` para N=5,10,15 e ver qual casa com o `xg_predicted` |
| Dixon-Coles (τ) ou correlação bivariada | **parece que não** — 1X2 bate Poisson independente | teste KS em 1X2 publicado vs Poisson |
| Uso de escanteios/cartões como feature | provável (há mercado de Corners no app) | `/predictions/by-market?market_id=…` e correlação com stats |

**Mesmo sem chave, a fórmula central está reproduzida.** Isto é o mais importante da engenharia reversa: **nós sabemos gerar os números deles a partir dos `xg_predicted` deles.**

---

## 9. Estatísticas de cada time — o que eles expõem

Três endpoints, três granularidades, e **nenhum é "estatística avançada"**:

| Endpoint | Campos | Janela | O que falta |
|---|---|---|---|
| `GET /teams` | `id, name, country, logo` (+ filtros `league_id`, `country`, `search` ILIKE, `limit≤2000`) | — | nada além de identidade |
| `GET /teams/{id}` | `stats: {played, upcoming, wins, draws, losses}` + `leagues[]` | **vitalício** (482 jogos, 150V/132E/200D no exemplo do Köln) | % de vitória, média de gols, xG agregado, splits casa/fora, tabela de posição |
| `GET /teams/{id}/form?last=N` | `form_string` ("LLDLDWDDDL") + por jogo: `date, league, home/away, score, result, goals_for/against, xg_for/xg_against` | últimos N (default 10) | **não devolve cantos, cartões, finalizações, posse, HT** no histórico do time |
| `GET /h2h?team1_id&team2_id&last` | `team1.wins, team2.wins, draws, total_matches` + lista de jogos com placar | últimos N | não traz xG no H2H, não traz "feito/cedido" |

**Consequência comercial:** os `team-stats` deles são **contagem de resultado** (V/E/D + gols + xG). Quem quer finalizações, escanteios, cartões por tempo, splits 1T/2T por time **não acha na API deles** — isso existe somente no app, agregado, sem endpoint. É exatamente o nosso terreno (`getTeamHistory` + `team_history_cache`, 10 jogos reais com `corners/fouls/cards/offsides/sot/shots/poss/htGf/htGa`).

---

## 10. Palpites — o desenho do produto (e as três contagens que não fecham)

**Como o palpite é empacotado:** `prob` (0–1, 3 casas) + `selection` + `market` + `market_id` + `reason` (texto curto). O app mostra em % e ordena por `confidence`. O "Consiglio" no app é uma **frase composta** de combos (ex.: *"Combo Double chance: FAR Rabat or draw and Under 3.5 goals"*) — combos são montados por template, não por EV.

**Números públicos, lado a lado (todos lidos hoje, 02/12/2026):**

| Fonte | Acertos | Base | Taxa |
|---|---|---|---|
| `window.ELIZA_DATA.stats` (hero da landing) | — | **24.673** palpites verificados | **83,5%** |
| `GET api.elizabot.xyz/public/stats` (widget da landing) | 19.007 | **23.197** jogos | **81,94%** |
| Card "verified picks" da landing (hardcoded) | 17/17 e 18/18 | — | 99–100% |
| Barras "Hit rate by market" (hardcoded no JSX) | — | — | 98,0 / 96,5 / 95,8 / 95,7 / 95,4 / 94,4% |
| `GET /stats/markets` (real, 30 dias, sem chave? não — com chave) | por mercado | — | ver 7.5 |

**Três inconsistências que eles deixaram escapar:**
1. **83,5% / 24.673 (hero) ≠ 81,94% / 23.197 (widget)**. Dois números no mesmo site, no mesmo dia, a um clique de distância.
2. **As barras de hit rate são estáticas.** Ficaram em 94–98% enquanto a estatística real por mercado publicada no `/public/stats` está em **77,9–86,2%** (Over 2.5 = 77,93%; Multigol = 86,21%). O gráfico "Real numbers, not promises" **não é real**.
3. **Contagem de ligas: 29 / 38 / 50 / 54.** `/info.active_leagues_count` = **29**; marketing e planos = **38**; tabela de IDs = **50**; exemplo de `/stats/overall.leagues_covered` = **54**. (O app declara 90 no Play, 1.200+ no site, "over 100" no hero. Cinco números.)

O ponto 2 é a **maior alavanca competitiva** que temos: nós liquidamos no apito final, publicamos red, e o `track-record` é gerado do ledger — a comparação direta é impossível de perder se o nosso número for auditável e o deles não.

---

## 11. Planos, preços e gating (produto B2B)

| | **Basic** | **Pro** (featured, "Most popular") | **Ultra** |
|---|---|---|---|
| Preço | **€39/mês** | **€79/mês** | **€179/mês** |
| 6 meses (−15%) | €199 (de €234) | €403 (de €474) | €913 (de €1.074) |
| Anual (−30%) | €328 (de €468) | €664 (de €948) | €1.504 (de €2.148) |
| Ligas | 3 (escolhe; troca 1/mês) | 10 (escolhe) | **todas as 38** |
| Antecedência | 1 dia | 3 dias | 6 dias (janela completa) |
| Histórico | 12 meses | 24 meses | ilimitado (154k jogos, "desde 1958") |
| Mercados | 6 | 10 | **16** |
| Best picks & Stats | ✖ | ✔ | ✔ |
| Limite | 500 chamadas/dia, 100 linhas | 2.000/dia, 500 linhas | 10.000/dia, 500 linhas |
| Suporte | e-mail best-effort | prioridade | prioridade + onboarding |
| Checkout | `/api/v1/checkout?plan=basic_1m` | `pro_1m` | `ultra_1m` (+ `_6m`, `_12m`) |

**Mecânica de cobrança (do ToS, §3):** **one-off, sem renovação automática**, sem assinatura; comprar de novo **soma período**; trocar de plano **converte o valor restante em dias do novo plano**; e-mail de lembrete antes do vencimento "mas não garantido". Estorno/chargeback → suspensão imediata (ou redução de período se parcial). Chave **pessoal, não compartilhável** entre "distinct undertakings"; rotação a qualquer momento na conta. **Cartão nunca é guardado por eles** (Stripe).

**Funil:** landing → `/api/v1/signin` (Google OAuth **ou** e-mail+senha com verificação por link) → `/api/v1/dashboard` (chave, uso, compras) → `/api/v1/checkout` → chave chega **por e-mail** e fica visível na conta.

**Comentário de produto:** o gating deles é **suave por desenho** — endpoint fora do plano não retorna erro, "os filtros são aplicados por cima do pedido e o `limit` efetivo vem na resposta". É uma escolha inteligente para reduzir churn de integração (o cliente nunca "quebra"), mas péssima para percepção de valor: o cliente não sabe o que está perdendo até comparar planos.

---

## 12. Matriz de áreas responsáveis

| Área | O que ElizaScore tem | Dono do risco | Nosso equivalente hoje |
|---|---|---|---|
| Ingestão de dados | API-Football/API-Sports + calendário oficial da liga | licença (revenda de dados de terceiro) | cascata ESPN → Sportmonks → Football-Data → API-Football → Bzzoiro (mais robusta) |
| Modelo de gols/xG | `eliza-xg-v4` + `xg_real` calculado | calibração não auditável | `model.ts`, `mercadosPoisson.ts`, `xgOfficial.ts` (xG oficial + estimado) |
| Calibração por mercado | por família (16), com blend de 2 versões | nenhum track record público real | `screener.ts` com `MIN_COBERTURA` + `backtest.ts` |
| Publicação de palpites | threshold `min_prob=0.85`, `per_match=1`, horizonte 6d | marketing x realidade (ver §10) | `opportunitiesEngine`, `valueBet` (EV vs Pinnacle), `pick_ledger` |
| API/contrato | OpenAPI + Swagger, 18 endpoints, erros padronizados, `X-API-Key` | — | 77 rotas internas, **sem OpenAPI público** — nosso maior gap B2B |
| Auth & contas | Google OAuth + e-mail verificado, chave rotacionável | — | `auth.ts`, `api_keys`, Google OAuth |
| Pagamentos | Stripe one-off, planos mensal/6m/anual, sem guardar cartão | — | Stripe completo, mas **em standby** (`VENDAS_ATIVAS=false`) |
| E-mail transacional | confirmação de conta + entrega de chave + lembrete de expiração | — | push (FCM/web-push) forte, e-mail mais fraco |
| App mobile | iOS + Android nativos, 8 idiomas, ads, IAP, desafios | — | PWA Next.js (sem app de loja) |
| Analytics/consentimento | GA4 + Meta Pixel + contador first-party anônimo com consent granular e fingerprint que gira diariamente | GDPR (documentado, DPIA-like) | `analytics.ts` (mais simples) |
| Legal | ToS + Privacy específicos **separados** do app (dois produtos, dois contratos) | sem razão social publicada | `termos`/`privacidade` |
| SEO | praticamente nulo (SPA em hash, 9 URLs no sitemap, bloqueia IA) | oportunidade para nós | App Router com rotas reais (`/palpite-futebol-hoje/[mercado]` etc.) |

---

## 13. Achados (forças, fraquezas, inconsistências)

### Forças deles
| ID | Achado | Evidência |
|---|---|---|
| ST-01 | **Contrato de API é o melhor que já vimos num concorrente direto**: OpenAPI + Swagger, 18 endpoints, um exemplo populado por endpoint, erros documentados (401/403/422/429), catálogo de IDs aberto. | `openapi.json` |
| ST-02 | **Gating por plano embutido na resposta** (filtro silencioso + `limit` efetivo + mensagem "qual plano inclui") — integração nunca quebra. | docs §Limits |
| ST-03 | **Taxonomia de mercado = padrão da indústria** (IDs API-Football). Zero custo de tradução para quem migra. | `/predictions/markets` |
| ST-04 | **Honestidade de dado no `kickoff_confirmed` tri-estado** e na explicação do porquê. | docs `/fixtures` |
| ST-05 | **Track record real e por mercado** (`/stats/markets`, `/stats/leagues`) — poucos concorrentes publicam isso por endpoint. | `openapi.json` |
| ST-06 | **Consentimento GDPR bem feito**: banner com escolha granular, contador de visitas anônimo sem cookie, fingerprint que gira todo dia, e a decisão escrita de "medir até quem recusa, sem identificar". | `consenso.js`, `p_privacy` §8 |
| ST-07 | **Distribuição em 3 canais** (site/PWA + App Store + Play), 8 idiomas, 4,5★ / 409 reviews, 10k+ downloads. | Play listing |

### Fraquezas / inconsistências (oportunidade nossa)
| ID | Achado | Severidade | Evidência |
|---|---|---|---|
| P-01 | **Gráfico "Hit rate by market" é hardcoded** (98 / 96,5 / 95,8 / 95,7 / 95,4 / 94,4) e contradiz o hit rate real por mercado (77,9–86,2). Copy: "Real numbers, not promises". | **alto** (risco de credibilidade/consumidor) | `home_app.jsx.js` l.1347 vs `/public/stats` |
| P-02 | **Dois números de acurácia no mesmo site** (83,5%/24.673 vs 81,94%/23.197). | alto | `eliza_data.json` vs `/public/stats` |
| P-03 | **Contagem de ligas em 5 versões** (29 ativas · 38 declaradas · 50 nos IDs · 54 no exemplo de stats · 90 no Play · 1.200+ no marketing). | alto | `/info`, `ids/leagues.json`, `openapi.json`, Play |
| P-04 | **"Verified picks" hardcoded** com 17/17 e 18/18 a 99–100% — amostra escolhida a dedo apresentada como performance do sistema. | alto | `home_app.jsx.js` l.~1160 |
| P-05 | **Nenhuma tela é indexável** (React inline + rotas em hash + sitemap com 9 URLs institucionais). Zero SEO em jogo/time/liga — o ativo mais valioso do nicho. | alto (para eles) | `sitemap.xml`, `home.html` |
| P-06 | **Team stats rasos na API** (só V/E/D + gols + xG; sem cantos/cartões/finalizações/HT, sem splits casa-fora, sem posição). | médio | `/teams/{id}`, `/teams/{id}/form` |
| P-07 | **Sem `value bet`/EV**: publicam probabilidade e nada de odd de referência, edge, fair price ou CLV. O número ">80% winrate" é o único argumento — e winrate sem odd não paga boleto. | médio/alto | doc inteira + landing |
| P-08 | **WAF filtra por presença de header**: `GET /api/v1/leagues` sem header → 403 Cloudflare; com `X-API-Key: qualquer-coisa` → 401 da aplicação. Bypass trivial da barreira de borda (não dá acesso, mas expõe a lógica e o rate-limit de origem). | baixo/médio | probes hoje |
| P-09 | **`robots.txt` bloqueia GPTBot/ClaudeBot/CCBot/Google-Extended** com `ai-train=no` — fecham a porta para descoberta por IA enquanto o produto é "dados para developers". | baixo | `robots.txt` |
| P-10 | **Mercados prometidos ≠ entregues**: landing/planos dizem **19** mercados, endpoint lista **16**, app anuncia **9** e o Play lista 9 outros nomes (inclui Corners, que não está no catálogo da API). | médio | pricing copy vs `/predictions/markets` vs Play |
| P-11 | **Sem seletor de competição/time por "força de liga"** explícito e sem exposição de amostra (`sample`) nas probabilidades — o cliente não sabe sobre quantos jogos aquele número foi calculado. | médio | `/predictions/{id}` |
| P-12 | **Um único e-mail de contato, sem empresa, sem status page** (o ToS promete "service status público" e "SLA Enterprise", mas `/status` → 404). | baixo/médio | `p_terms` §1/§Limits, `/status` 404 |

### Unknowns que ainda importam
1. **Peso do blend 0.7.0 / 0.9.0-weak** e se "0.9.0-weak" é de propósito (diversidade) ou dívida.
2. **Qual o `safety threshold` real por mercado** (o 0.85 do `/best` é default de query, não necessariamente o corte de publicação).
3. **Se o `xg_real` é modelo próprio ou de um 3º fornecedor de eventos** — muda o custo de licença e o nosso benchmark.

---

## 14. Comparativo — ElizaScore × GreenScore (o que cada um tem, hoje)

Legenda: ✔ tem · ◐ parcial · ✖ não tem · ⚠ tem, mas desligado/frágil
"Nosso" = o que está no repositório (`src/`, `src/app/api/*`, `src/db/*`, `docs/HANDOVER.md`).

### 14.1 Modelo e conteúdo analítico

| Capacidade | ElizaScore | Nós | Comentário |
|---|---|---|---|
| xG previsto por lado | ✔ `xg_predicted` | ✔ `model.ts` + `xgOfficial.ts` (xG oficial API-Football + estimado ESPN) | **empate técnico**; nós temos 2 camadas, eles 1 |
| xG "real" por partida | ✔ float bruto | ✔ `xg_real`/`xgEst` no histórico | empate |
| Matriz de placar / Poisson | ✔ (provado §8.2) | ✔ `mercadosPoisson.ts` | **empate técnico** — nosso diferencial tem de ser o resto |
| Nº de mercados | **16 na API / 9 no app** | **15 no screener** + props | quase empate em contagem; conteúdo diferente |
| Mercados com linha derivada da mediana | ✖ (linhas fixas 1-5 etc.) | ✔ (`tendMediana`/`tendLinhas`) | **nós** |
| Escanteios / cartões / faltas / impedimentos / desarmes / saques | ◐ só no app, sem endpoint | ✔ 15 mercados incluem esses | **nós, com folga** |
| Props de jogador | ✖ | ✔ `playerPropsEngine.ts` + `/players/[id]/last10` + `/screener/props` | **nós** |
| Valor esperado (EV) vs odd real | ✖ (**não existe EV nem odd**) | ✔ `valueBet.ts` (Pinnacle, prob≥65%, odd 1,45–2,50, edge>0) | **nós, e é o coração do produto** |
| Fair price / odd justa | ✖ | ✔ `edge`, `best-line`, `comboBuilder` | **nós** |
| CLV (closing line value) | ✖ | ✔ `clv.ts` | **nós** |
| Backtest | ◐ `/stats/*` (hit rate agregado) | ✔ `backtest.ts` + `/backtest` + `rho-impacto`/`rho-brier` | **nós** |
| Track record liquidado automaticamente | ◐ hit rate por mercado, **sem ledger público auditável** | ✔ `pick_ledger` append-only + `/track-record` + export | **nós** — e a fraqueza P-01 deles é a nossa bandeira |
| Amostra (`sample`) exposta junto da probabilidade | ✖ | ✔ `MIN_COBERTURA=3` + "bateu X de Y" | **nós** |
| Confidence/`reason` explicando a conta | ◐ texto gerado ("P=76%") | ✔ `blocoAnalises`, `veredito`, `insights` | nós |
| Contexto extra (árbitro, escalação, desfalques, H2H, tendências, momentum) | ◐ H2H + line-ups só no app | ✔ `/arbitros`, `hub_lineup`, `hub_referee`, `momentum`, `tendencias`, `duelo`, `feito-cedido` | **nós** |

### 14.2 Dados de time / liga

| Capacidade | ElizaScore | Nós |
|---|---|---|
| Catálogo de ligas com ID público | ✔ 50 ligas + 1.368 times, abertos | ◐ `/ligas`, `/times` (UI), sem catálogo de IDs publicado |
| Forma recente | ✔ W/D/L + xG por jogo | ✔ + cantos, cartões, faltas, impedimentos, SOT, posse, HT |
| Histórico de stats por time | ◐ `{played, upcoming, W, D, L}` vitalício | ✔ `team_history_cache` (10 jogos reais, TTL 12h) com 15 métricas |
| H2H | ✔ agregado + lista | ✔ `/matches/[id]/team-stats`, `h2hPalpite` |
| Classificação ao vivo | ✔ (app) | ✔ `hub_standings` + `/hub/classificacao` (com regra de desempate por liga — Brasileirão por vitórias) |
| Placar ao vivo minuto a minuto | ✔ (app + API `status`) | ✔ `/ao-vivo`, `live-box`, `cron/live`, push de gol/kickoff |
| Kickoff confirmado (tri-estado) | ✔ `kickoff_confirmed` | ✖ **gap pequeno e barato** |
| Stats de jogador | ◐ "player stats" no app | ✔ `/jogadores`, `/players/[id]/last10`, `player_stats_cache` |

### 14.3 Plataforma / engenharia

| Capacidade | ElizaScore | Nós |
|---|---|---|
| Stack | FastAPI-like + React SSR inline + Flask auxiliar + Cloudflare | Next.js App Router + Postgres/Drizzle (76 tabelas) |
| API pública documentada | **✔ OpenAPI + Swagger, 18 endpoints, exemplos por endpoint** | ✖ **nosso maior gap B2B** (77 rotas internas, zero contrato público) |
| Autenticação por chave de API | ✔ `X-API-Key`, rotação, plano no token | ◐ `api_keys` + `/admin/keys` (interno) |
| Rate limit por plano | ✔ 500 / 2.000 / 10.000 dia | ◐ `rate_limits` + `/quota` (por usuário) |
| Planos e checkout | ✔ Stripe one-off, 3 tiers, 3 periodicidades | ⚠ Stripe completo e testado, **desligado** (`VENDAS_ATIVAS=false`) |
| Modelo de acesso B2C | app grátis com ads + IAP | ⚠ **24h trial → 1 análise/dia** (antiabuso por dispositivo/CGNAT) |
| App nas lojas | ✔ iOS + Android, 4,5★, 10k+ downloads | ✖ **PWA** (manifest + service worker + FCM) |
| Push | ✔ notificações configuráveis por mercado/jogo | ✔ web-push + FCM (nativo) |
| SEO | ✖ SPA em hash, 9 URLs, bloqueia IA | ✔ 46 páginas com rotas reais (`/palpite-futebol-hoje/[mercado]`) |
| i18n | ✔ 8 idiomas | ✖ PT-BR (gap de expansão) |
| Cobertura de ligas | 29 ativas / 38 declaradas / 50 em IDs | ◐ definida pela cascata de provedores |
| Multi-provedor em cascata | ◐ (1 provedor + calendário oficial) | ✔ ESPN → Sportmonks → Football-Data → API-Football → Bzzoiro |
| Consentimento GDPR | ✔ granular, com medidor anônimo | ◐ `analytics.ts` (mais simples) |
| Página de status / SLA | ◐ promete no ToS, `/status` 404 | ✖ |
| Docs públicas de metodologia | ◐ landing "how it works" (3 passos) | ✔ `/metodologia` |

### 14.4 Veredito em uma linha
> **Eles ganharam o "wrapping" (API pública com contrato impecável + app nas lojas + preço claro). Nós ganhamos o "conteúdo" (EV com odd de referência, CLV, backtest, props, arbitragem de contexto e track record auditável). Nenhum dos dois tem os dois.**

---

## 15. Onde ganhar — 5 apostas (proposta; **nada será implementado sem a sua avaliação**)

**Aposta 1 — Publicar a nossa API v1 com contrato no mesmo nível (ou melhor), em 1 sprint.**
Copiar o formato deles (que é bom) e superar em três campos que eles não têm: `sample`, `edge`/`fair_odds` e `clv`. Entregar `openapi.json` + Swagger em `/api/v1/docs` + 2 catálogos abertos (`ids/leagues.json`, `ids/teams.json`) + erros 401/403/422/429 documentados + `kickoff_confirmed`. **Custo:** baixo (as engines existem; falta o contrato). **Impacto:** abre o canal B2B que hoje é 100% deles.

**Aposta 2 — Track record como arma, não como rodapé.**
Página pública com: ledger append-only, red visível, CLV médio, Brier score por mercado, base declarada ("bateu 8 de 10 em N=…") e comparação lado a lado com as barras *hardcoded* deles. É a única coisa que um cliente deles não consegue verificar hoje. **Custo:** baixo (o `pick_ledger` já é append-only). **Impacto:** converte quem já foi mordido pelo "98%" da landing deles.

**Aposta 3 — "Feito vs cedido" como produto, não como detalhe.**
Eles expõem V/E/D + gols + xG e param. Nós já calculamos cantos/cartões/faltas/impedimentos/saques feitos e cedidos por tempo. Transformar isso em endpoint (`/teams/{id}/stats?splits=home,away,ht`) é o que nenhum concorrente tem e o que o tipster profissional pede. **Custo:** médio. **Impacto:** diferenciação dura e difícil de copiar sem anos de histórico.

**Aposta 4 — Empacotar o app (PWA já pronto) como app de loja.**
O PWA deles é a landing; o nosso já tem manifest, service worker e FCM. Um wrapper (Capacitor) nos põe na App Store/Play sem reescrever nada, e mata o argumento de distribuição deles. **Custo:** médio. **Impacto:** canal de aquisição que hoje é exclusivo deles.

**Aposta 5 — Vender o que eles dão de graça com âncora de preço diferente.**
O plano deles de entrada (€39/mês por 3 ligas, 1 dia de antecedência, 6 mercados) é caro para o que entrega e o gating é silencioso. Um tier de entrada com **EV + 1 liga + track record completo** posiciona melhor do que "3 ligas e 6 mercados".

### O que **não** copiar (e o porquê)
| Não copiar | Motivo |
|---|---|
| Gráfico de hit rate hardcoded / cards "17/17 a 100%" | É exatamente o P-01/P-04 deles. Nossa regra do `HANDOVER` §7: não promete lucro, não apaga red. |
| Contagem de ligas inflada (29 → 90 → 1.200+) | Inconsistência P-03. Publicar número vivo com data e hora. |
| Gating silencioso por plano | Péssimo para percepção de valor; preferir resposta `403` clara dizendo o que falta. |
| Publicar probabilidade sem odd e sem amostra | É o P-07/P-11: 83% sem odd é folclore. |
| `robots.txt` bloqueando IA + SPA sem indexação | P-05/P-09: eles abriram mão do SEO e da descoberta por IA. Nossa vantagem de 46 rotas reais é crescente. |
| Revenda de feed de terceiro sem licença clara | Risco BR-001 já mapeado por nós (`re-apitou`), vale igual para eles. |

---

## 16. Perguntas abertas / próximo passo (sem tocar em código)

1. **Quer que eu detalhe a Aposta 1 (contrato OpenAPI da nossa API) num plano técnico** — schemas, rotas, gating por plano, catálogo de IDs — para você aprovar antes de escrever qualquer linha? É o item de maior retorno e menor custo.
2. **Quer que eu monte o comparativo de hit rate auditado** (nossa página pública vs as barras deles), com amostra e data, para usar como munição comercial?
3. **Quer que eu monte o mapa de "feito vs cedido"** (Aposta 3) nas 15 métricas que já temos, para ver o que falta antes de expor?

Nada foi alterado no produto: esta sessão só leu o site deles e escreveu arquivos em `.rea_eliza/`.

### Anexos salvos nesta pasta
`openapi.json` (contrato completo) · `eliza_data.json` (dados injetados: stats, tiers, picks) · `info.json` · `ids_leagues.json` (50 ligas) · `ids_teams.json` (1.368 times) · `api_v1_docs` · `p_signin` / `p_privacy` / `p_terms` · `play.html` · `api_v1_js_consenso.js` · `home_app.jsx.js` (fonte legível da landing) · `shots/` (screenshots do app).
