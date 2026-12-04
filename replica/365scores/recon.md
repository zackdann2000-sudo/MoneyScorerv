# Recon — 365Scores (365scores.com/pt-br)

> **Tipo:** engenharia reversa externa (clean-room), somente leitura.
> **Data da coleta:** 2026-12-04. Site servia build `3.40.1` (web), app iOS `6.7.6`.
> **Regra seguida:** nada foi alterado no GreenScore. Nenhum `next build`/`next dev`,
> nenhuma chamada pesada ao nosso app. Todo o trabalho foi leitura + HTTP externo.
> **Arquivo irmão:** `replica/365scores/features.csv` (matriz de paridade).
>
> Obs.: o pedido citava `replica/https://www.365scores.com/pt-br`. Como isso criaria uma
> pasta literalmente chamada `https:` no meio do repo, segui a convenção que já existe em
> `replica/<alvo>/recon.md` (`replica/fotmob/`, `replica/forebet/`, etc.).

---

## 0. TL;DR (o que muda o nosso jogo)

1. **O 365Scores não é um concorrente de "modelo estatístico". É um agregador de placares
   ao vivo + casa de conteúdo de apostas (tips) monetizada por assinatura e afiliados.**
   As "previsões" deles são **tendências de frequência** ("Over 2.5 em 12 dos últimos 13"),
   calculadas como `acertos/N jogos` — não há Poisson, Dixon-Coles, EV ou backtest em
   lugar nenhum do frontend. Busca textual no código-fonte extraído: `poisson`=0,
   `dixon`=0, `backtest`=0, `value bet`=0, `probability`=0, `regression`=0, `kelly`=0.
2. **O ponto fraco deles é o mesmo do FotMob: a "inteligência" é o dado, não o modelo.**
   Estatísticas pré-jogo (escanteios médios 3.53, cartões 2.5, chutes, chutes no gol) são
   **médias simples sobre uma janela** ("Últimos 17 jogos"), com filtros
   todas/casa-fora/últimos-5. O front só desenha.
3. **Onde somos muito melhores:** EV contra odd real, TRUST, bankers, backtest do ledger
   (ROI/drawdown), CLV vs Pinnacle, props de jogador com P(over) Poisson, track record
   auditável. O "palpite" deles vem de um bookmaker **dummy** (`bookmakerId: 16`,
   `"name": "365Scores", "dummyBookmaker": true`) — ou seja, a odd exibida junto da
   "previsão" não é preço de mercado real.
4. **Onde eles são muito melhores:** escala e cobertura (10 esportes, 2.000+ competições,
   50M+ downloads Android, 2.22M avaliações), produto nativo (iOS/Android/Watch/push),
   infraestrutura de delta-polling em tempo real, monetização comprovada (VIP + Tips +
   afiliados + white-label Eurobet) e distribuição (canal Telegram com 19.3K inscritos).
5. **Achado técnico importante:** **o site publica os source maps de produção**. Todos os
   chunks têm `.js.map` público com `sourcesContent` — o código original (TypeScript com
   tipos, comentários e nomes reais) está baixável. Foi assim que o recon foi feito, sem
   navegador. Isso também é o limite ético: é código deles; serviu para entender
   arquitetura e endpoints, não para copiar.

---

## 1. Escopo e método

### 1.1 O que foi rodado (e o que não)

| Etapa | Ferramenta | Resultado |
|---|---|---|
| Headers/DNS/SSL/stack | MCP `web_check` (`webcheck_run` quick) | Kestrel + CloudFront, IP 13.226.238.x (CloudFront GRU1/IAD), TLS Amazon RSA 2048, SAN `*.365scores.com`, `*.scores-alt.com` |
| HTML da home | `curl` (mobile UA, pt-BR) | SPA React 18 + MobX, webpack `chunkcra`, 17 chunks iniciais, zero SSR de conteúdo |
| Mapa de chunks | `main.0d105009.js` + `main.0d105009.js.map` (público) | 350 chunks com hash, 276 com nome semântico (`predictions-widget`, `trends-widget`, `betting-opportunity-widget`…) |
| Código-fonte original | `*.chunk.js.map` → `sourcesContent` | 1.228 + 1.998 arquivos JS extraídos para `.tmp/re365/src/` (8.5 MB) — arquitetura DDD real (`domain/*/services`, `models/*request-params.js`) |
| API | `curl` direto em `webws.365scores.com` | 11 endpoints respostas 200 com JSON real (sem assinatura, sem Cloudflare) |
| Sitemap | `sitemap.xml` | 44.729 URLs |
| Negócio/monetização | `web_search` (preços App Store, Telegram) | Tabela de IAPs + canal `@Free365Tips` |
| APK | — | **Não baixado** (instrução do pedido; foco no site) |

O REA via MCP (`trace_web_module_imports`, `observe_javascript_runtime`,
`capture_browser_scenario`) exige captura local de navegador, que não existe neste
ambiente Termux; o caminho equivalente — e melhor, pois devolve o código-fonte original —
foi o par chunk + source map. O `inspect_api_contract` (OpenAPI/GraphQL local) não se
aplica: a API deles não publica contrato; os endpoints foram extraídos do código
(`*request-params.js`, que carrega a rota no `super('rota/')`) e validados com HTTP real.

### 1.2 Evidências salvas

Tudo em `~/sports_platform/.tmp/re365/`: `home.html`, `h_home.txt` (headers), `chunkmap.json`,
`src/` (fonte original extraída), `*.json` (respostas reais da API), `sitemap.xml`.

---

## 2. Stack e arquitetura observada

- **Servidor:** `Kestrel` (ASP.NET Core) atrás de CloudFront. `cache-control: no-cache` no HTML;
  cookies `LOCAL_DATA` (countryId/langId) e `ENVIRONMENT_DATA` (produção/white-label).
- **Front:** React 18 + **MobX** (2 vendor-mobx), webpack 5, code-splitting agressivo
  (350 chunks), CSS modules, `365_Sans` (fonte própria).
- **Observabilidade:** Coralogix (OTel, `application: website_prod`, sample 20%), GTM,
  Kinesis (identity pool Cognito), Firebase (push/remote config), Didomi (CMP/consentimento).
- **Padrão de dados:** **delta polling** — todo payload tem `lastUpdateId`,
  `requestedUpdateId`, `ttl`; o front repede com `&lastUpdateId=` e só recebe delta
  (`BaseApiRequestParams`/`BaseDomainDataSource` no código). É assim que sustentam placar
  ao vivo barato.
- **Widgets de terceiros no game center:** SportRadar **LMT** (live match tracker) e
  SportRadar **Momentum** (gráfico de pressão) via `lmtsrcf.365scores.com` /
  `momentumsrcf.365scores.com` com `partnerid=73070260`; badge **Opta** no widget de stats.
  Ou seja: **a "pressão ao vivo" deles é um iframe SportRadar licenciado, não cálculo próprio.**
- **White-label:** o mesmo bundle serve `Eurobet.live` (Itália) — o HTML troca logo/tema
  pela cookie `ENVIRONMENT_DATA` (`data-env="eurobet-live"`). B2B de widgets é parte do
  modelo (`publishers.365scores.com`, `sports-widgets.365scores.com`).

---

## 3. Superfície de rotas (sitemap real, 44.729 URLs)

Esquema: `/{lang}/{esporte}/{país}/{competição}/match/{mandante}-{visitante}/{ids}`

| Tipo | URLs no sitemap | Exemplo |
|---|---|---|
| `match` | 34.644 | `/pt-br/football/europe/uefa-champions-league/match/liverpool-real-madrid/108-131-572` |
| `team` | 5.234 | `/{lang}/football/england/premier-league/team/...` |
| `league` | 4.019 | `/{lang}/football/brazil/brasileirao-serie-a` |
| home por esporte/live | ~800 | `/pt-br/football/live` |

`robots.txt` bloqueia `dashboard/*`, datas (`date=*`) e numéricos soltos; libera
`team/[0-9]*` e anos 2024/2025. SEO é o canal de aquisição principal deles (44k páginas de
long tail de partida).

---

## 4. API: endpoints observados (extraídos do código, validados com HTTP real)

Host: `https://webws.365scores.com/web/` (sem autenticação, sem assinatura — diferente do
FotMob, aqui **não** há header `x-mas`; só CloudFront).

| Endpoint | Parâmetros principais | Retorna (verificado) |
|---|---|---|
| `games/allscores/` | `appTypeId, langId, timezoneName, userCountryId, sports, startDate` | 555 jogos num dia, 145 países; cada jogo com `hasStats, hasBets, hasPlayerBets, hasPreviousMeetings, hasLineups, h2hLayout` |
| `games/current/` | idem | placar ao vivo + `lastUpdateId` p/ delta |
| `game/` | `gameId` | jogo completo: `lineTypesIds` (15 mercados), `venue`, `widgets` (SportRadar), `promotedPredictions` (enquete de palpite com odd), `stages` |
| `competitions/` | `sports` | 203 competições × 97 países, flags `hasStandings/hasStats/hasBets/hasTransfers` |
| `sports/` | — | 10 esportes (futebol, basquete, tênis, futebol am., beisebol, críquete, handebol, hóquei, rúgbi, vôlei) |
| `trends/` | `games, competition, competitor, isTop, numOfGames, topBookmaker` | **tendências** (ver §5.1) |
| `todayPredictions/` | `sports, date, lineId, topBookmakerId, context` | feed diário de tendências com odd anexada |
| `bets/opportunities/{contextual}/` | `sports, competitions, competitors, showOdds, topBookmaker` | oportunidades de aposta (ver §5.2) |
| `stats/preGame` | `game, competition, dimension, onlyMajor` | 30 estatísticas pré-jogo (ver §5.3) |
| `games/h2h/` | `gameId, addMainOdds` | confrontos diretos (`h2hGames`) + últimos jogos de cada time |
| `bets/lines/` | `games, withLineTypes` | 17 linhas de odd do jogo, com `lineType` nomeado |
| `bets/lines/bestodds/` | `games` | melhores odds por mercado |
| `bets/oddsMovement/` | `lineId, optionRates` | **série temporal da odd** (`utcDateTime, rate`) — gráfico de movimento |
| `stats/` | `competitions, competitors, phaseNum, seasonNum` | stats de entidade (19 KB p/ 1 liga) |
| `squads/` | `competitors` | elenco |
| `footer/` | — | links institucionais |

Catálogo de mercados por jogo (`lineTypesIds` + nomes reais da resposta): 1 Resultado Final
(1X2), 3 Total de Gols, 5 Resultado 1º tempo, 7 Primeiro a marcar, 9 O/U 1º tempo,
11 Handicap asiático, 12 Ambos marcam, 14 Chance Dupla, 15 Empate não tem aposta (DNB),
137 **Total de escanteios**, 144/145 Time da casa/visitante sem sofrer gol.

---

## 5. Como eles calculam as análises (a parte que importa)

### 5.1 Tendências ("previsões") = frequência de acertos na janela

Payload real (`/web/trends/?games=4786465`):

```json
{
  "lineTypeId": 3,
  "text": "Menos de 2.5 gol(s) em casa - 3/4 Últimos jogos",
  "cause": "Menos de 2.5 gol(s) em casa",
  "betCTA": "Menos que",
  "percentage": 0.75,
  "competitorIds": [14451],
  "confidenceTrendIds": [12718923],
  "isGeneralGameBet": true
}
```

- `percentage` = acertos/N (0.75 = 3 de 4). Não há distribuição, não há projeção de
  probabilidade futura, não há linha de gols esperados.
- "Confiança" = `confidenceTrendIds`: tendências que se reforçam mutuamente (o mesmo
  padrão em 2+ janelas). É heurística editorial, não modelo.
- O texto é montado no servidor (`text`/`cause`/`betCTA` prontos em pt-BR) — o front não
  calcula nada.

### 5.2 "Oportunidades de aposta" = tendência + CTA de afiliado

`/web/bets/opportunities/contextual`:

```json
{ "text": "Liverpool venceu - 4/5 Últimos jogos", "textCTA": "Jogue Aqui",
  "isTrend": true, "odds": { "bookmaker": { "id": 16, "name": "365Scores",
  "dummyBookmaker": true }, "rate": {"decimal": 2.14}, "trend": 2 } }
```

- A odd vem do bookmaker 16, marcado `dummyBookmaker: true` — **odd de vitrine**, não de
  mercado. `originalRate`/`oldRate`/`trend` alimentam a seta de subida/queda.
- `textCTA: "Jogue Aqui"` → botão de afiliado. O produto "análise" deles termina num
  deep-link de casa de aposta.

### 5.3 Stats pré-jogo = médias e percentuais sobre janela

`/web/stats/preGame?game=...` (30 linhas, grupos 1=percentual, 2=média):

| id | Estatística | Exemplo real |
|---|---|---|
| 141 | Jogos ganhos | `6 (35%)` |
| 142 | Ambos marcam | `9 (53%)` |
| 143 | Mais de 2.5 gols | `7 (41%)` |
| 144/146 | Primeiro a marcar / 1ª a sofrer | `8 (47%)` |
| 149 | Vitória no 1º tempo | `4/16 (25%)` |
| 153/156 | Gols marcados/sofridos | `1.06` / `1.00` |
| 165/168 | Chutes / Chutes no gol | `6.2` / `3.07` |
| **171** | **Escanteios** | **`3.53`** |
| 174 | Cartões | `2.5` |
| 175 | Pênaltis convertidos/assinalados | `3/3` |

Filtros server-side (`statisticsFilters`): Todas as competições / liga específica ×
Todos / Últimos cinco / Todos casa-fora / Últimos cinco casa-fora. Janela exibida:
"Últimos 17 jogos". **É média aritmética e contagem — o mesmo dado que o nosso
`preGame` já produz.** Escanteios aparecem como média por time (3.53 × 3.92) e como
mercado de aposta (linha 137), mas **não existe** análise dedicada de escanteios
(modelo, probabilidade por linha, pressão por canto).

### 5.4 O que não existe no frontend deles

Busca em todo o código extraído (8.5 MB, 1.856 arquivos): **zero** ocorrências de
`poisson`, `dixon`, `backtest`, `value bet`, `probability`, `regression`, `kelly`,
`monte carlo`, `xg` como expected goals, `escanteio` como análise. O gráfico de momentum
é o widget SportRadar. As odds movement são séries históricas do feed, não sinal.

---

## 6. Funcionalidades (com evidência)

| # | Funcionalidade | Evidência |
|---|---|---|
| 1 | Placar ao vivo multi-esporte com delta polling | `/web/games/allscores/` 555 jogos; `lastUpdateId/ttl` no código (`BaseDomainDataSource`) |
| 2 | Game center por partida (aba: resumo, stats, odds, H2H, lineups, play-by-play, shot charts) | chunks `game-center-*`, `game-stats-widget`, `match-facts-widget`, `shot-charts.widget`, `play-by-play-widget` no mapa de chunks |
| 3 | Live Match Tracker + Momentum (pressão) | `widgets[]` do `/web/game/` com `SportRadarLMT_V3` e `SportRadarMomentum_V3` |
| 4 | Stats pré-jogo comparativas com filtros casa/fora/últimos-5 | `/web/stats/preGame` + `statisticsFilters` |
| 5 | H2H + últimos jogos | `/web/games/h2h/`, chunks `previous-meetings-widget`, `recent-form-widget` |
| 6 | Tendências/palpites por frequência | `/web/trends/`, `/web/todayPredictions/`, chunks `trends-widget`, `top-trends-widget`, `predictions-*` |
| 7 | Odds de 1X2/OU/BTTS/escanteios/HA etc. + melhores odds + comparação | `/web/bets/lines/`, `bestodds/`, chunks `odds-comparison-*`, `best-odds-*` |
| 8 | Gráfico de movimento de odds | `/web/bets/oddsMovement/` (série temporal), chunk `odds-movements-widget` |
| 9 | Player props (mercados de jogador) | chunks `proposition-bets-*`, `athlete-proposition-bet-module`, `hasPlayerBets` no jogo |
| 10 | Bet builder / acumulador / bet boost | chunks `accumulator-*`, `bet-boost-widget` ("See All Daily Boosts"), `calculator-container` (calculadora de aposta) |
| 11 | Zona de apostas editorial (posts/reviews de casas) | chunks `betting-index-page`, `betting-sites-page`, `betting-zone-posts-widget`, host `bettingzoneapi.wpenginepowered.com` |
| 12 | Elenco, transferências, troféus, time da semana | chunks `squad-widget`, `transfers-widget`, `trophies-widget`, rota `competitions/teamoftheweek/` |
| 13 | Notícias/vídeos | `www.365scores.com/news/`, player Voltax |
| 14 | Bolão (Brasil) | chunk `bolao-container` ("365Scores - World Cup #bolaoName") |
| 15 | Personalização de feed (wizard), favoritos, push/alertas | chunks `wizard-widget-*`, `following-*`, `notification-*`, Firebase |
| 16 | Enquete de palpite no jogo | `promotedPredictions.predictions` com `totalVotes` |

---

## 7. Modelo de negócio (o que é grátis × pago)

**Site: 100% grátis, monetizado por anúncio + afiliação.** Não há paywall, login obrigatório
nem plano no web. `allowPremiumData` existe no código como flag server-side que libera
ratings de jogador e stats avançados (widget de lineups/esquemas), usada no B2B/widget.

**App (a monetização real), IAPs verificados na App Store US (nov/2026):**

| Produto | Preço |
|---|---|
| VIP Subscription | US$ 2,99–4,99/mês; US$ 24,99–39,99/ano (trial 7/14 dias) |
| **Weekly Tips Subscription** | US$ 39,99/semana |
| **Monthly Tips Subscription** | US$ 119,99/mês (R$ 149,90 no Brasil) |
| **Single Tip** | US$ 9,99 (compra única) |
| Remove ads forever | US$ 9,99 |

**Telegram:** canal grátis `@Free365Tips` (19,3K inscritos, desde 2018) publica 4–7
tips/dia com template fixo ("time vem de X, over 2.5 em 12 dos últimos 13, nossa dica:
Over 2.5, odd 1.60"), links de afiliado (bet365 `affiliate=365_01119843`, Superbet/Entain)
e o VIP é entregue **dentro do app** ("Tuesday's 🔝 tip is ready at 365Scores app"),
encaminhado ao canal grátis com "TIP WON ✅ / Tip lost ❌". Ou seja: **tips humanas com
narrativa de frequência, track record exibido post a post, sem metodologia publicada.**

**Outras pernas:** white-label Eurobet.live; widgets B2B para publishers; anúncios
(Google/Entain) no free.

---

## 8. Comparação com o GreenScore

### 8.1 Eles têm e nós NÃO temos

1. **Escala de cobertura** — 10 esportes, 2.000+ competições, 145 países num dia; nós
   cobrimos futebol com profundidade.
2. **Tempo real barato** — delta polling com `lastUpdateId/ttl` em toda a API; nosso
   placar ao vivo é polling completo.
3. **Produto nativo maduro** — iOS/Android/Watch, push por evento, 50M+ downloads.
4. **Player props como mercado de casa** — eles exibem props com odds de vitrine; nós
   calculamos P(over) mas não temos catálogo de props com odds lado a lado.
5. **Monetização de tips** — Single Tip (US$ 9,99) e assinatura de tips com track record
   público no Telegram; nosso Supertips é interno.
6. **SEO programático** — 44k URLs de long tail de partida; nosso SEO é menor.
7. **Widgets B2B / white-label** — linha de receita que não temos.
8. **Bolão** — engajamento social que não temos.

### 8.2 Nós temos e eles NÃO têm

1. **Modelo preditivo de verdade** — Poisson bivariado com correção Dixon-Coles
   (`src/lib/model.ts`, `RHO = -0.06`); eles não têm nenhum modelo no frontend.
2. **EV contra odd real de mercado** — `valueBet.ts`/`oportunidadeFiltros.ts` com
   `PESO_SCORE_EV`; a odd deles é dummy.
3. **TRUST score** (`calcularTrustScore`, `TRUST_EV_TETO`, `TRUST_PESO_EV`) — não existe
   conceito equivalente lá.
4. **Backtest e ledger** — `backtest.ts`, `bankersLedger.ts`, `trackRecord.ts`,
   `acertosRecentes.ts` com ROI/drawdown auditável; o "track record" deles é post de
   Telegram.
5. **CLV vs Pinnacle** (`clv.ts`, `oddsPinnacle.ts`) — eles nem usam Pinnacle como
   referência (bookmaker 16 é dummy).
6. **Props com Poisson** (`playerPropsEngine.ts`, `poissonOver/Under`) — probabilidade
   real por linha de jogador.
7. **Veredito/duelos/força do adversário** (`vereditoEngine.ts`, `duelosEngine.ts`,
   `forcaAdversario.ts`) — análise estruturada, não bullet de frequência.
8. **Alertas de valor com push** (`valueAlertPush.ts`, `alertScan.ts`, `liveAlerts.ts`) —
   sinal baseado em EV, não em notícia de gol.

### 8.3 Onde cada um ganha (resumo honesto)

- **Eles ganham** em alcance, tempo real, produto nativo, distribuição e receita comprovada.
- **Nós ganham** em rigor metodológico: probabilidade calculada, EV medido, resultado
  auditado. Nenhuma das "análises" deles sobreviveria ao nosso `validador`.

### 8.4 Premissas do pedido que não se confirmaram

| Premissa do pedido | Realidade encontrada |
|---|---|
| "Foco em escanteios" | Escanteios existem como **média** (stat 171) e **mercado** (linha 137). Não há análise/modelo dedicado a escanteios. |
| "Pressão ao vivo" | É o **widget SportRadar Momentum** licenciado, embedado — não cálculo próprio. |
| "Previsões" | Tendências de frequência (`acertos/N`), sem modelo. |
| "Backtesting" | **Inexistente** no produto. Track record = posts "TIP WON/LOST". |
| "Alertas via Telegram" | Existem, mas são **tips manuais** com link de afiliado, não alertas de dado/sinal. |

---

## 9. Limites legais e de conduta

- Os endpoints de `webws.365scores.com` são abertos, mas **não** devemos construir scraper
  em cima deles: é infraestrutura privada deles, sem contrato público, e o nosso produto
  não precisa deles (temos fontes próprias licenciadas — API-Football/Sportmonks/ESPN).
- Os source maps públicos revelam o código deles; usamos só para **entender arquitetura**.
  Nada foi copiado para o GreenScore (clean-room mantido).
- A estratégia de afiliação deles (CTA "Jogue Aqui" + tips) é o que o nosso
  `/jogo-responsavel` e a política de jogo responsável evitam copiar.

---

## 10. Próximos passos propostos (nada feito; aguardando autorização)

1. **Delta polling no nosso feed ao vivo** (`lastUpdateId/ttl`) — a ideia deles é boa e
   agnóstica de fornecedor; barato de adotar no nosso `/ao-vivo`.
2. **Página de props/odds lado a lado** — eles mostram mercado de jogador com odd; nós já
   temos P(over) real; falta a vitrine comparativa.
3. **Track record público** — o Telegram deles prova que "histórico visível" vende
   assinatura; nosso `trackRecord.ts` já tem o dado, falta a página pública.
4. **SEO de long tail de partida** — 44k páginas deles; nosso `seoMercados.ts` já gera
   conteúdo, falta escalar para partida.
5. **Não** implementar: tips manuais, afiliação agressiva, bolão.

---

## Apêndice A — amostras de payload (coladas do real)

Ver seções §5.1–§5.3 (trends, opportunities, preGame) — todas coladas de respostas HTTP
200 reais de 2026-12-04, salvas em `.tmp/re365/*.json`.

## Apêndice B — reprodução do recon

```bash
# 1. HTML + headers
curl -sS --compressed -A "Mozilla/5.0 ... Mobile" https://www.365scores.com/pt-br -o home.html -D h.txt
# 2. Mapa de chunks (do runtime webpack)
python3 - <<'P'  # extrai pares id→nome→hash de main.*.js
P
# 3. Chunk + source map público (o código original vem em sourcesContent)
curl -sS --compressed https://res.365scores.com/static/js/predictions-widget.9d0aff07.chunk.js.map -o p.map
# 4. Endpoints (sem assinatura)
curl -sS "https://webws.365scores.com/web/trends/?appTypeId=5&langId=31&timezoneName=America%2FSao_Paulo&userCountryId=21&games=<GID>&isTop=true"
curl -sS "https://webws.365scores.com/web/stats/preGame?...&game=<GID>"
curl -sS "https://webws.365scores.com/web/bets/opportunities/contextual?...&sports=1&showOdds=true"
# 5. Sitemap
curl -sS https://www.365scores.com/sitemap.xml
```
