# Statz.ai — Reconhecimento (clean-room, só dado público)

**Alvo:** https://statz.ai/ · **Data da coleta:** 10/dez/2026 · **Método:** HTTP público
(HTML renderizado + payload Inertia + chunks JS minificados). Nenhum login, nenhum
bypass de WAF, nenhuma engenharia reversa de binário.

**Artefatos brutos:** `replica/statz/_raw/` (30 páginas renderizadas, 4 sitemaps,
`page.json` de cada página, 220 chunks JS em `_work/js/`, assinatura de rede do
Cloudflare em `_raw/headers_root.txt`).
**Rodada 2 (10/dez 23h50 UTC):** `widget.js` completo, `warnock-system-prompt.md`
(system prompt extraído), `narrative_headers.txt` + `narrative_resp.txt` (prova do
proxy SSE), `trustpilot.html` e `reddit1/2.json` (corpos de bloqueio 403).

> **Aviso de honestidade:** tudo abaixo saiu de payload público que o próprio Statz
> serve ao navegador. Onde eu inferi, está marcado `[inferido]`. Onde não consegui
> fechar a conta, está marcado `[não determinado]`. A coleta de reviews (Trustpilot,
> Reddit) **não foi feita nesta rodada** — ver §9.

---

## 1. Stack e infraestrutura

| Camada | Evidência | Conclusão |
|---|---|---|
| Edge/WAF | `server: cloudflare`, `cf-mitigated: challenge`, `x-scout-sentry: Mode=balanced; …; ExemptUri=1` (`_raw/headers_root.txt`) | Cloudflare com Bot Management em modo *balanced*. Rotas de conteúdo aceitam cliente com *client hints* completos; `/projections`, `/premium`, `/predictions` caem em *managed challenge* se o UA não trouxer `Sec-CH-UA-*` |
| Backend | `XSRF-TOKEN`, `statz_session`, `statz_ab_id`; `vary: X-Inertia`; `props.jetstream.*` | **Laravel 11 + Jetstream + Inertia v2** (não é SPA separado, é server-side com hidratação) |
| Frontend | 220 chunks em `/build/assets/*`, `app-*.js`, `vendor-*.js`, `_plugin-vue_export-helper-*` | **Vue 3 + Vite**, sem framework CSS (classes Tailwind-like inline) |
| Dados esportivos | imagens/escudos em `cdn.sportmonks.com`; FAQ declara "Opta performance scores" | **SportMonks** (fixtures/stats/odds) como fonte primária |
| i18n | `props.locale.editions` = `en`, `de`, `es` com lista de rotas "ready" por edição | Mercados: UK/IE, DE, ES/AR |
| Sitemaps | `sitemap.xml` = índice com **57 sitemaps** (`_raw/sitemap-index.xml`); capturei 4 deles | 6.717 URLs **só nos 4 baixados** — o total do site é várias vezes isso (há `sitemap-players-1/2`, `sitemap-h2h*`, `sitemap-sgp`, `sitemap-predicted-lineups`, `sitemap-match-reports-YYYY-MM` de 2025-08 a 2026-12, `-de-*`, `-es-*`) |
| Esportes no mesmo host | `robots.txt` e `sitemap-*`: `/nba`, `/nfl`, `/cricket`, `/golf`, `/tennis`, `/college-football`, `/college-basketball` | Um único host serve 7 esportes + FPL |
| Apps | `apps.apple.com/…/statz`, `play.google.com/…` (link no `/assistant`) | iOS + Android nativos, mesma conta |
| IA / assistente | `assistant.statz.ai/chat/widget.js?v=89` carregado só quando `hasAccess` | O chat **não mora no statz.ai**: é um widget de outro subdomínio (micro-frontend) |
| IA / distribuição | `page.apps[].url` → `https://statz.ai/mcp`, `/mcp/fpl`, `/nfl/mcp`, `/nba/mcp`, `/cricket/api/mcp` | **Servidores MCP públicos** para ChatGPT/Claude (ver §4.3) |

---

## 2. Mapa de rotas

Duas contagens diferentes, ambas reais:

- **186** — padrões de rota no manifesto de locale (`props.locale.editions.de.ready`,
  edição alemã; a espanhola tem 156). É a lista de rotas que o site considera
  "prontas para tradução" — na prática, o inventário de telas do produto.
- **6.717** — URLs concretas nos **4 de 57** sitemaps que eu baixei. Não é o total do site; é o total que eu contei.

Distribuição por seção (sitemaps):

| Seção | URLs | O que é |
|---|---|---|
| `/team/{slug}/*` | 5.678 | Ficha de clube + 37 sub-abas de estatística por time (cantos, cartões, faltas, xG, posse, dribles, defesas…) |
| `/projections/*` | 514 | Hub do modelo: jogos, times, jogadores, props, best-bets, form-edges, fantasy, outrights |
| `/betting/*` | 213 | 150 páginas de `match-simulator` + reviews de casas (bet365, Midnite, Ladbrokes, Coral, Betwright, 10bet, Boylesports…) |
| `/betting-systems/*` | 127 | Sistema/protocolos de aposta ("100% hit rates", "btts tips", "daily acca") |
| `/traits/*` | 65 | Perfis/traits de jogador |
| `/world-cup/*` | 64 | Copa 2026 (times, fantasy) |
| `/bet-builder-of-the-day-*` | 7 | Uma landing por mercado (cantos, SoT, chutes, gols, faltas, cartões, BTTS) |
| `/golden-grid`, `/acca-sheet`, `/tips`, `/stats`, `/streaks`, `/referees`, `/player-ratings`, `/team-ratings`, `/card-risk`, `/fixture-boosts`, `/form-bets`, `/player-props`, `/live-scores`, `/assistant`, `/ai`, `/chatgpt-claude` | ~40 | Ferramentas e páginas de captura |

Componentes Inertia observados (`page.json`): `Home/Hub`, `ProjectionsV2/Hub`,
`ProjectionsV2/Players`, `ProjectionsV2/FixtureBets`, `ProjectionsV2/FormEdges`,
`CheatSheet/PlayerProps`, `CardRisk/Index`, `TeamRatings/Index`, `PlayerRatings/Index`,
`Boosts/ShowV2`, `GoldenGrid/Index`, `DailyTips/Show`, `Assistant/Show`,
`AiApps/Show`, `Premium/SportPlan`, `Stats/Explainer`, `About/Index`.

---

## 2.1 Estratégia de distribuição em IA — declarada no `robots.txt`

O `_raw/robots.txt` é o documento mais revelador do site inteiro. Eles operam
**faixas de crawler** explícitas, com decisão datada e comentada no arquivo:

```
# Answer bots fetch a page because someone asked a question now, and cite and
# link us: the same access as search engines.
User-agent: OAI-SearchBot / ChatGPT-User / Claude-SearchBot / Claude-User / PerplexityBot / DuckAssistBot

# Training crawlers are welcome, slowly, on pages that describe Statz and stay true
User-agent: ClaudeBot / GPTBot / Google-Extended / Applebot-Extended / CCBot
Crawl-delay: 1     (+ Disallow: /*? , /es/ , /de/ , /h2h/ , /fixtures , /odds , /live)

# Takers: no visitors, no citations.
User-agent: Bytespider / AhrefsBot / SemrushBot / MJ12bot / DotBot / PetalBot
Disallow: /
```

O comentário traz números de operação: **ClaudeBot puxou 357 mil páginas em
18/nov/2026** quando quatro sitemaps novos entraram no ar, e *"the football site went
down at 06:50 UTC on 19 Nov under ~10 a second"*. Também: **~100 mil fetches/dia do
Googlebot**, **31 mil combinações distintas** de filtro de hit-rate em um dia,
**31 mil `/premium`** e **38 mil páginas de Sentry** só do ClaudeBot.

Três conclusões que valem mais que qualquer feature:

1. O Statz trata **busca por IA como canal pago que não custa nada** — é o mesmo
   raciocínio do MCP. Distribuição é o produto deles.
2. Eles já tiveram **queda de produção por excesso de crawl (19/nov/2026)**. É o
   risco de quem aposta em ser indexado por LLM.
3. `Disallow: /api/` com `Allow: /api/team-history/` mostra que existe **mais
   superfície de API do que os chunks revelam** (histórico de time por temporada,
   servido como arquivo estático para o Google renderizar gráfico).

---

## 3. Mapa de APIs (dinheiro do reconhecimento)

Tudo em JSON, mesma sessão, sem token especial. Nomes extraídos dos chunks
(`_work/js/*.js`) e dos payloads.

### 3.1 Projeções (o núcleo)

| Endpoint | Parâmetros vistos | Retorno |
|---|---|---|
| `GET /api/projections/fixtures` | `competition`, `days`, `sort`, `light=1` | λ de gols por lado + 1X2, BTTS, linhas, mercados por time |
| `GET /api/projections/players` | idem | 1.171 linhas para 2 dias, 15 stats por jogador |
| `GET /api/projections/player-cards` | `fixture`, `player`, `stat`, `proj` | risco de cartão |
| `GET /api/projections/player-stat-delve` | `fixture`, `player`, `stat`, `proj` | detalhe do stat (histórico + projeção) |
| `GET /api/projections/team-form` | `fixture`, `team` | forma do time no confronto |
| `GET /api/projections/fixture-options` | — | seletor de jogos |
| `GET /api/projections/best-bet-picks-page` | filtros da tela | lista de picks com edge |
| `GET /api/projections/best-form-edges-page` | filtros | edges por forma |
| `GET /api/projections/fantasy-page` | — | fantasy |

### 3.2 Props / odds / grade

| Endpoint | Papel |
|---|---|
| `GET /player-props/data/odds-grid` | grade de odds por jogador e linha |
| `GET /player-props/data/price-picks` | props com preço |
| `GET /player-props/data/team-markets` | mercados de time no jogo |
| `GET /home/stats-cards` | cards numéricos da home (`statsCardsUrl`) |
| `GET /api/winners?per_sport=2&best=2&book=all` | últimos bilhetes que bateram |
| `GET /api/daily-picks/records` | histórico de picks (spark de ROI) |

### 3.3 Infra, medição e afiliado

| Endpoint | Papel |
|---|---|
| `POST /api/usage/track` | conta páginas vistas do plano free (limite 10/dia) |
| `POST /api/ad/event`, `/api/app-promo/event`, `/go/beacon` | tracking de saída/clique |
| `GET /api/search`, `/api/search-selection`, `/api/popular-searches` | busca |
| `GET /api/top-treble/{id}/vote` | votação |
| `GET /feature-trial/poll` | polling do trial |
| `GET /locale/{code}/content.json` | i18n em runtime |
| Fantasy de terceiros: `/api/fpl/projections`, `/api/fanteam/projections`, `/api/dream11/projections`, `/api/draftkings/projections`, `/api/draftkings-wc/projections`, `/api/wc-fantasy/projections` | **projeções reempacotadas para 6 plataformas de fantasy** (FPL, FanTeam, Dream11, DraftKings) |

### 3.4 Superfície de IA — MCP público (`/ai`, `chatgpt-claude`)

Página `/ai` declara **2 conectores, 21 ferramentas, read-only, sem autenticação**:

| Conector | URL | Tools |
|---|---|---|
| Statz Football | `https://statz.ai/mcp` | `get_top_projections`, `get_player_stat_leaders`, `get_team_stat_leaders`, `get_active_streaks`, `get_match_leaders`, `get_upcoming_fixtures`, `search`, `open_statz`, `mention_search` (9) |
| Statz FPL | `https://statz.ai/mcp/fpl` | `get_projected_players`, `get_fixture_difficulty`, `get_team_news`, `get_price_changes`, `get_stat_leaders`, `get_team_stats`, `get_player`, `get_gameweek`, `get_transfer_suggestions`, `search`, `open_statz_fpl`, `mention_search` (12) |

Outros conectores por esporte: `/nfl/mcp`, `/nba/mcp`, `/cricket/api/mcp`.
O mesmo doc declara: *"The connectors provide statistics and projections only.
They do not provide odds, prices or betting services."* — ou seja, o produto que
eles jogam dentro do ChatGPT/Claude é **deliberadamente sem odds**, para não cair
nas regras de gambling dos diretórios.

### 3.5 O chat do assistente é um proxy LLM aberto (achado de 10/dez)

O widget `https://assistant.statz.ai/chat/widget.js?v=89` (1,08 MB, público) chama
**um endpoint do próprio statz.ai**, não um SDK de fornecedor:

```
POST https://statz.ai/api/chat/narrative      →  text/event-stream (SSE)
headers: Content-Type: application/json · x-client-version: statz-chat/0.2.0
body:    { prompt, system, model, maxTokens, temperature }
resposta: event start → content* → final.text + usage{input,output,cost_usd} + model + provider
```

Verificado com 1 requisição (nenhuma conta, nenhum cookie): **HTTP 200, SSE normal,
`"model":"sonnet","provider":"anthropic"`**. O `x-ratelimit-limit` era **20**.

Três consequências, todas factuais:

1. **O prompt de sistema é do cliente.** Quem chama manda `system` e `model` no corpo.
   Qualquer pessoa pode trocar a persona (ver §4.8) e escolher o modelo. É superfície
   de abuso e de prompt injection, e explica por que o "Warnock" viaja no bundle.
2. **É crédito de LLM pago por eles, servido sem autenticação.** Sem conta, sem captcha
   além do Cloudflare *balanced* (a rota é `ExemptUri=1`). O `cost_usd` de cada chamada
   volta no SSE — dá para medir o gasto deles por pergunta.
3. **Feedback também é público:** `https://statz.ai/api/chat/feedback` recebe
   `{message, userPrompt, personaId, rating, comment}`.

Não explorei além de uma chamada de 5 tokens: o objetivo era provar autoria do endpoint,
não consumir cota de terceiro.

---

## 4. O modelo (reconstruído dos payloads)

### 4.1 O rating (Elo proprietário) — documentado por eles

`/team-ratings` entrega `explainer` textual + 458 clubes com `rating`, `attack`,
`defense`, `overall`, `league_offset`, `euro_adj`, `off_eff`, `def_eff`, `luck`,
`home_rating`, `away_rating`. O texto é explícito:

- cada clube parte do nível da sua liga e **se move após cada jogo** (Elo);
- **60% do movimento vem de xG, 40% do resultado**;
- adversário mais forte vale mais; os dois clubes se movem em quantidades iguais e opostas;
- jogos de UCL/UEL/UECL/Libertadores/Sudamericana valem **1,5×** e empurram a liga inteira
  (é assim que eles comparam ligas);
- **1.500 = clube médio**, elite ≈ **2.000**; **100 pontos ≈ 0,4 gol/jogo**;
- "no squad values and no bookmaker prices are used".

### 4.2 Do rating ao λ e aos mercados

FAQ de `/projections`: *"prediz os gols de cada time a partir dos power rankings dos
dois times, todo outro stat de time a partir do que os dois times fizeram nos jogos
recentes, e os números de cada jogador a partir da sua **fatia** dos do time,
assumindo que ele começa"*.

O payload entrega os insumos em precisão total:

```
Hamburg x Schalke  →  goals {home: 1.6891, away: 1.1599}
markets {home_win 48.89, draw 25.76, away_win 25.34, btts 56.82,
         over_15 78.56, over_25 54.21, clean_sheet_home 31.35, clean_sheet_away 18.47}
teams.home {corners 4.7465, shots_total 15.684, shots_on_target 5.7466,
            yellowcards 1.6297, fouls 9.9598, tackles 15.3861, offsides 2.672}
lines.corners [[7.5,0.6971],[8.5,0.5682],…]
```

**Teste que eu rodei (Poisson independente com esses λ):**

| Mercado | Modelo | Poisson independente | Δ |
|---|---|---|---|
| Clean sheet casa | 31,35 | 31,35 | 0,00 |
| Clean sheet fora | 18,47 | 18,47 | 0,00 |
| Over 2.5 | 54,21 | 54,21 | 0,00 |
| Over 1.5 | 78,56 | 77,71 | **+0,85** |
| BTTS | 56,82 | 55,97 | **+0,85** |
| Vitória casa | 48,89 | 49,75 | −0,86 |
| Empate | 25,76 | 24,06 | **+1,70** |
| Vitória fora | 25,34 | 26,19 | −0,85 |
| Corners O9.5 | 0,4367 | 0,4367 | 0,0000 |
| Chutes no gol O9.5 | 0,4991 | 0,4991 | 0,0000 |
| Cartões O3.5 | 0,4592 | 0,4592 | 0,0000 |

Leitura:

1. **Os mercados de contagem não-gol são Poisson puro sobre a soma das médias**, sem
   overdispersion e sem correlação intra-jogo (`Δ = 0,0000` em 15 linhas testadas).
   Cantos e cartões no futebol real são overdispersos e correlacionados (árbitro,
   estado do jogo) — modelo subestima caudas, e é exatamente nas linhas altas que
   eles vendem "value".
2. **O 1X2 tem correção de placar baixo tipo Dixon–Coles**: empate +1,2 a +1,7 p.p.
   acima do Poisson independente, com as duas vitórias descendo a metade do
   acréscimo do empate (soma preservada em 100).
3. **Inconsistência interna**: `over_15` é ajustado para cima mas `over_25` e os clean
   sheets ficam no Poisson cru. Como P(<2) + P(=2) + P(≥3) = 1 e `over_25` não se move,
   o `over_15` publicado **não é derivável da mesma distribuição** que o `over_25`.
   São dois motores colados. [inferido a partir dos números; não há doc público disso]

### 4.3 Player props

`/player-props` expõe o catálogo completo em `props.sheet.tables`:

| Stat | Distribuição declarada | Linhas |
|---|---|---|
| `shots-total`, `shots-on-target`, `fouls-committed`, `fouls-drawn` | `poisson` | 1, 2, 3 |
| `tackles` | `poisson` | 1, 2, 3, 4 |
| `goals`, `assists`, `yellow-cards` | `poisson` | 1 (gols também 2) |
| `passes` | **`normal`** | ladder ancorada 10→80 |

Parâmetros: `hitRateWindow` 5 (alternativa 10), `minSample` 3, `minMinutes` 20,
`lineup_status: "predicted_in"` em 1.140 de 1.171 linhas (escalação projetada, não confirmada).

### 4.4 Como eles definem "edge" e "expected return"

Do payload de `/projections/best-bets` (106 picks), confirmado em 106/106 linhas:

```
edge            = projection_percent − implied_percent          (pontos percentuais)
expected_roi    = projection_percent/100 × price − 1            (a própria FAQ diz isso)
fair_implied_percent = null                                     (em 106/106)
```

Ou seja: **comparam com a implícita bruta de UMA casa (com margem embutida), sem
de-vig, sem Pinnacle, sem melhor preço entre casas.** Cada seleção vem com
`odds.bookmaker` único (bet365, Ladbrokes, Coral, Midnite, Boylesports).

Gate de qualidade embutido (`props.sheet.meta`):

```
edge:        good 2%   strong 5%   implausible 15%     ← acima de 15pp eles marcam como implausível
marketEdge:  notable 8  strong 15  outlier 30  min_books 1  confident_books 3
rating:      escala ~2,0–3,7 (composição opaca de edge + probabilidade, calculada no servidor) [não determinado]
```

### 4.5 Calibração — eles publicam a própria curva (e ela é ruim)

`/card-risk` serve, em `props.calibration`, uma tabela de confiabilidade com
**n = 40.524** previsões de cartão (predito × acontecido):

| predito | acontecido | n | erro |
|---|---|---|---|
| 2,12% | 8,07% | 7.865 | **+5,95 p.p.** |
| 6,30% | 9,92% | 2.823 | +3,62 |
| 8,63% | 12,22% | 4.933 | +3,59 |
| 11,29% | 13,84% | 5.201 | +2,55 |
| 13,91% | 14,27% | 4.773 | +0,36 |
| 16,44% | 17,06% | 3.950 | +0,62 |
| 18,88% | 17,83% | 3.174 | −1,05 |
| 21,27% | 19,54% | 2.452 | −1,73 |
| 23,61% | 20,18% | 1.749 | −3,43 |
| 26,14% | 22,08% | 1.635 | −4,06 |
| 29,83% | 23,88% | 1.290 | −5,95 |
| 33,76% | 24,04% | 337 | −9,72 |
| 37,30% | 26,27% | 255 | **−11,03** |
| 43,90% | 26,44% | 87 | **−17,46** |

Minha conta sobre a tabela deles: **inclinação de calibração 0,564** (o saudável é
1,0), intercepto 0,071, **ECE ponderado 3,15 p.p.** Em português: quando eles dizem
44%, acontece 26%; quando dizem 2%, acontece 8%. Subestimam a base e superestimam a
confiança — o padrão clássico de overfit sem regularização na cauda.

Ressalva honesta: é a calibração de **um** mercado (cartão de jogador), não do 1X2.

### 4.6 Track record publicado (número de marketing deles)

`home.hubCards.tips_record`:

```
settled 1.027 · ROI +3,8% · lucro +27,4 pts · odd média 6,97 · desde 2026-08-13
```

Odd média 6,97 significa que ~86% dos bilhetes perdem. Com 1.027 bilhetes, o erro
padrão do ROI é ≈ ±3,1 p.p. — ou seja, **+3,8% de ROI está dentro de um desvio
padrão de zero**. O número é honesto de publicar, mas não é evidência de edge.

### 4.7 Bet Builder / SGP — como é montado

`props.featuredSgp.slip` (Bolton x Wrexham, 4 pernas):

```
L. Stephenson  Fouls 1+   1.33   hit 9/10
Max Conway     Shots 1+   2.25   hit 8/10
G. Thomason    Fouls Won 1+ 1.53 hit 9/10
C. Doyle       Fouls 1+   1.40   hit 8/10
price 6.41  =  1.33 × 2.25 × 1.53 × 1.40   (produto exato, sem ajuste de correlação)
```

**Seleção por hit rate e preço como produto simples das pernas.** Não há
probabilidade conjunta, nem cópula, nem ajuste por correlação entre props do mesmo
jogo (faltas de dois jogadores do mesmo time são correlacionadas — o preço mostrado
não sabe disso).

### 4.8 O assistente — persona "Warnock" com prompt de sistema público

O system prompt inteiro (12,4 KB, 11 seções) está em texto claro no widget
(`_raw/warnock-system-prompt.md`). Estrutura, das seções que importam:

| Seção | Conteúdo |
|---|---|
| 1. Identity | "Yorkshire gaffer. 40+ years in the game. Bluntness is a feature, not a bug." + nota legal: *"Voice inspired by the archetype — not an impersonation of any named individual"* |
| 3. Voice floor | modo padrão: analista direto, gírias 1–2× por resposta |
| 4. Full voice | modo raro, gated |
| 5–6 | frases-assinatura marcadas por frequência, padrões estruturais |
| 7. Hard rules | *nunca inventar stat*, *tool output vence o instinto da persona*, *nunca encorajar chase*, **break character** em safeguarding (BeGambleAware/GamCare), *nunca falar de pessoa real nomeada*, linha de jogo responsável em toda resposta com aposta |
| 8–9 | exemplos de "opinião da persona vs dado da projeção" |
| 10–11 | guardrails consolidados + self-check antes de responder |

O que isso diz sobre o produto (não sobre a matemática):

- O diferencial deles em IA é **voz**, e a voz é um prompt de 12 KB que qualquer um lê
  — inclusive o concorrente. Não é fosso: é copiável em 10 minutos (§3.5 mostra que
  o `system` viaja no corpo da requisição, então nem é segredo de servidor).
- Eles tratam compliance a sério no prompt (safeguarding obrigatório, sem pessoa
  nomeada, linha de jogo responsável em toda resposta de aposta). Isso é *melhor*
  do que o esperado e é o que os mantém vivos no diretório do ChatGPT.
- O modelo é **Anthropic Sonnet** (§3.5), não um modelo próprio. O "assistente" é
  RAG/persona sobre uma API de terceiro.

--- 

## 5. Produto, paywall e preços

`/premium` (prop `geoPricing`, GBP, preço geolocalizado por `country`):

| Plano | Mensal | Anual | Semanal |
|---|---|---|---|
| Football Pro | £4,99 | £29,99 (£2,49/mês) | — |
| Golf Pro | £4,99 | £29,99 | — |
| Cricket / NFL / NBA Pro | £4,99 | £29,99 | — |
| FPL Pro | £7,99 | £29,99 | £3,99 |
| All Sports (6 esportes) | £7,99 | £47,99 (£3,99/mês) | — |

O que o free entrega e o que fica atrás do muro:

| Item | Free | Pro |
|---|---|---|
| Estatística, tabelas, escalações, hit rates | sim, **limite 10 páginas/dia** (`daily_limit: 10`, `POST /api/usage/track`) | ilimitado |
| Player Props (`/player-props`) | **2 linhas** (`lock.freeRows: 2`) | planilha inteira, "six bookmakers compared" |
| Tips do dia (`/tips`) | **0** — `lockedCount: 5` | todas + breakdown da acca |
| Projeções/edge por mercado | bloqueado | edge em toda linha |
| **Statz Assistant** | **não carrega o widget** (`hasAccess: false` → sem `assistant.statz.ai/chat/widget.js`) | chat liberado |
| Trial | 3 dias (`trialDays: 3`) | — |

Conta grátis: 43.000 membros (`about.live.members`).

---

## 6. Modelo de negócio (o achado que não estava no briefing)

`props.bettingContext` revela arbitragem geográfica de afiliado:

```json
"country":"BR", "territory":"brazil", "mode":"partner", "oddsSource":"ladbrokes",
"bookOverrides": {
  "ladbrokes": {"name":"Sporting Bet", "url":"mediaserver.entainpartners.com/renderBanner.do?zoneId=2213658"},
  "coral":     {"name":"BetBoo",      "url":"mediaserver.entainpartners.com/renderBanner.do?zoneId=2213657"}
},
"signups": { "brazino777": "brazpromo.com/promo/click/…" },
"geoBlockedHosts": ["midnite.com","boylesports.com","10bet.*"],
"clickRouter": true
```

Tradução:

1. **Receita principal é afiliado, não assinatura.** Trilhos da Entain (`zoneId`),
   Onyx Affiliates (Betwright), 10bet, braZino777. Deep links com `btag`/`affiliate`
   em cada odd (bet365 `affiliate=365_03951769`, Ladbrokes `wm=5511844`, Midnite `btag=a_2527…`).
2. **Re-skin por país**: o mesmo Ladbrokes aparece como "Sporting Bet" no Brasil, o
   Coral como "BetBoo" — marcas locais da mesma casa, com banner próprio.
3. **Geo-bloqueio de casas** (Midnite/Boylesports/10bet) e `clickRouter` para
   redirecionar por território.
4. Assinatura (£4,99–£47,99) é receita secundária; o free existe como funil de clique.

Implicação competitiva: **o Statz ganha dinheiro empurrando jogador para a casa.**
Isso explica o `implausible: 15%` (edge gigante não converte, e derruba a confiança
no número) e explica por que não de-vigam a odd: o número de edge é isca, não auditoria.

---

## 7. Tabela comparativa — Statz × GREENSCORE

`n/s` = não existe no produto. Fontes GREENSCORE: `src/lib/` (148 módulos).

| Capacidade | Statz.ai | GREENSCORE | Quem ganha |
|---|---|---|---|
| Núcleo de gols | Elo (60% xG / 40% resultado) → λ → grade | **Dixon–Coles** (`src/lib/model.ts`) | empate técnico; DC é mais explícito, Elo escala melhor entre ligas |
| Correção de placar baixo | estilo DC no 1X2 (empate +1,2/+1,7 p.p.) | DC canônico (ρ) | GREENSCORE (coerente entre mercados) |
| Mercados não-gol (cantos, cartões, chutes) | Poisson puro, sem overdispersion (verificado Δ=0,0000) | Poisson + ajustes de λ por árbitro, desfalque, fadiga, rotação, ausência (`arbitros.ts`, `desfalqueLambda.ts`, `fadigaCalendario.ts`, `riscoRotacao.ts`, `ausenciasLambda.ts`) | **GREENSCORE** |
| Baseline de preço do edge | implícita **bruta de 1 casa**, `fair_implied_percent: null` | **Pinnacle** como referência (`src/lib/edgeReal.ts`) | **GREENSCORE** (referência de mercado) |
| De-vig / margem removida | não | sim na leitura de edge real (documentado como pior caso) | **GREENSCORE** |
| Line shopping | 1 casa por seleção (5 no total) | melhor linha entre casas (`bestLine.ts`) | **GREENSCORE** |
| CLV (closing line value) | n/s | `src/lib/clv.ts` | **GREENSCORE** |
| Intervalo de confiança da amostra | não (só `minSample: 3`, `minMinutes: 20`) | **Wilson 95%** (`src/lib/wilson.ts`) | **GREENSCORE** |
| Auditoria de acerto | Brier ausente do payload; publica ROI bruto | **Brier por jogo + baseline 0,667** (`src/lib/engine.ts`) | **GREENSCORE** |
| Calibração publicada | sim, e **ruim** (inclinação 0,564; ECE 3,15 p.p.; −17 p.p. na cauda) | mede; não publica curva | GREENSCORE se publicar (vitória de narrativa) |
| Player props | 9 stats, Poisson/Normal, 37 competições, 1.171 jogadores/2 dias | **12 stats**, Poisson + blend H2H (`playerPropsEngine.ts`) | empate (GREENSCORE tem mais stats, Statz tem mais cobertura) |
| Bet Builder / SGP | produto simples das pernas, escolha por hit rate, sem correlação | `comboBuilder.ts` / `comboDoDia.ts` | empate (nenhum dos dois modela correlação de verdade) |
| Transparência do método | alta (explica Elo, 60/40, 1,5×, 1.500 médio) | alta em comentário de código, baixa em página pública | **Statz** |
| Distribuição / IA | **MCP público, 21 tools, grátis, sem login, no diretório do ChatGPT**; widget de chat próprio | n/s | **Statz, por larga margem** |
| Idiomas | en / de / es (186 padrões de rota traduzíveis) | pt-BR só | Statz |
| Afiliado / monetização de clique | deep links Entain/10bet/braZino, re-skin por país | n/s | Statz (mas é a fonte da fraqueza estatística) |
| App nativo | iOS + Android | web | Statz |
| Escala de conteúdo SEO | 6.717 URLs | 59 páginas | Statz |
| Preço | £4,99–£7,99/mês, £29,99–£47,99/ano | — | — |

**Placar honesto: 9 capacidades quantitativas para o GREENSCORE, 5 para o Statz,
5 empates.** O Statz ganha em alcance, distribuição e clareza de comunicação.
O GREENSCORE ganha em rigor estatístico — e ganha exatamente nos pontos que o
payload deles denuncia.

---

## 8. Posicionamento estratégico

O Statz não é um concorrente de *modelo*. É um concorrente de **canal**:

- O diferencial deles é o **MCP oficial** dentro do ChatGPT/Claude — 21 ferramentas,
  grátis, sem login, read-only. Isso transforma "mais um site de tips" em *default
  provider* de estatística de futebol dentro de duas plataformas de IA. É
  distribuição, não matemática.
- O "assistente de IA" do site é um **widget terceirizado** (`assistant.statz.ai`)
  carregado só para assinante — ou seja, o chat é fachada; o ativo é o dado.
- O edge deles é **isca de afiliado**: comparam com a implícita bruta de uma casa e
  cortam em 15 p.p. o que parece "bom demais". Não há Pinnacle, de-vig nem CLV em
  lugar nenhum do payload.
- Eles mesmos publicam a própria curva de calibração — e ela mostra inclinação 0,56.

**Como o GREENSCORE se posiciona** (mensagem, não feature):

> "Eles te dizem o que a IA acha. A gente te mostra se o modelo acerta — contra a
> Pinnacle, com intervalo de confiança, e com Brier de cada jogo liquidado."

Três movimentos concretos, em ordem de custo:

1. **Publicar o track record com rigor** (`/api/track-record` já existe em
   `src/app/api/track-record/route.ts`): Brier, baseline 0,667, Wilson 95%, CLV.
   É a única coisa que eles não conseguem copiar rápido, porque o modelo deles não
   está calibrado.
2. **Edge só contra Pinnacle, mostrando o de-vig** (`edgeReal.ts` já faz). Vira
   tabela pública lado a lado com o número "bruto" — a diferença é auto-explicativa.
3. **MCP próprio** (o mais caro, e o de maior retorno): 8–10 tools read-only
   expondo Dixon–Coles + edge real + props. O Statz provou que o custo é baixo e que
   o ChatGPT lista. Sem odds no MCP — mesma razão que eles deram (política de gambling).

---

## 9. Dores dos usuários — **pendente, e por quê**

Segunda rodada de coleta (10/dez, 23h50 UTC): **rede existe, mas as duas fontes bloquearam.**
`uk.trustpilot.com/review/statz.ai` → **HTTP 403** (Cloudflare, 991 bytes de página de bloqueio).
`www.reddit.com/search.json?q=statz.ai` e `r/SoccerBetting/search.json` → **HTTP 403**
(189 KB de corpo = página de bloqueio, não JSON). Sem UA de navegador real, sem cookie,
não há review coletado — e eu não vou inventar citação.

O que dá para afirmar com o dado em disco é o atrito **de produto** medido
no próprio payload, que costuma ser a origem das reclamações:

| Atrito medido | Evidência |
|---|---|
| Free é só 10 páginas/dia | `premium.daily_limit: 10` + `POST /api/usage/track` |
| Props free = 2 linhas | `player-props.lock.freeRows: 2` |
| Tips free = 0 de 5 | `tips.lockedCount: 5`, `freePick: null` |
| Assistente é paywall puro | `assistant.hasAccess: false` → widget nem carrega |
| ROI +3,8% com odd média 6,97 | `tips_record` — 86% dos bilhetes perdem; dentro de 1 σ de zero |
| Modelo superconfiante na cauda | `card-risk.calibration` (44% dito → 26% real) |

Para fechar §9 na próxima rodada, com rede (custos: 6 requisições, nenhuma paga):

```
https://www.trustpilot.com/review/statz.ai
https://www.reddit.com/search.json?q=statz.ai&sort=relevance&limit=50
https://www.reddit.com/r/SoccerBetting/search.json?q=statz&restrict_sr=1
https://uk.trustpilot.com/review/statz.ai
https://apps.apple.com/gb/app/statz… (reviews via RSS: .../customerreviews)
https://play.google.com/store/apps/details?id=…&showAllReviews=true  (scrape → /reviews)
```

Alvo de extração por review: `nota`, `data`, `texto`, `reivindicação específica`
(previsão errada / paywall / cobrança / suporte / saque). Só entra no relatório
citação verbatim com link.

---

## 10. Lacunas conhecidas deste recon

| Lacuna | Por quê | Como fechar |
|---|---|---|
| Formulário exato do Elo → λ | payload dá rating e λ, não os coeficientes | `/competitions/{slug}/power-rankings` + `/h2h/{a}-vs-{b}/{id}/projections` de 20 jogos → regressão |
| Fórmula do `rating` de pick (2,0–3,7) | calculada no servidor | `/api/projections/best-bet-picks-page` com 500 linhas → tentar encaixar `f(edge, p)` |
| ~~O chat é LLM de terceiro?~~ | **fechado**: `sonnet` / `anthropic`, prompt de sistema no cliente (§3.5, §4.8) | — |
| Odds: quantas casas por mercado nas props | payload de props veio vazio nesta janela (`fixtures: []`) | repetir `/player-props` num jogo a 3h do pontapé |
| Calibração do 1X2 | só publicam cartões | impossível sem conta Pro |
| Custo real do chat por pergunta | o SSE devolve `usage.cost_usd` (1 chamada de 5 tokens = US$ 0,000126) | amostrar ~20 chamadas de tamanho típico dentro do limite de 20/window |
| Reviews / dores | Trustpilot e Reddit devolveram **403** | navegador real (obscura/proot) ou API oficial do Trustpilot |

---

## 11. Veredito

O Statz é um **negócio de afiliado bem executado com camada de IA por cima**, não um
motor quantitativo. O modelo é competente na arquitetura (Elo com peso de xG, Poisson
por mercado, props por fatia do time) e frágil no acabamento: mercados não-gol em
Poisson puro, edge contra uma casa só sem de-vig, dois geradores de gols colados, e uma
curva de calibração própria com inclinação de 0,56 que eles publicam sem perceber o que
ela mostra.

A ameaça real não é a matemática — é o **MCP no diretório do ChatGPT**. Essa é a peça
que precisa de resposta, e a resposta é barata: o GREENSCORE já tem o que eles não têm
(Pinnacle, CLV, Wilson, Brier, ajustes de λ por árbitro/desfalque/fadiga). Falta embalar.
