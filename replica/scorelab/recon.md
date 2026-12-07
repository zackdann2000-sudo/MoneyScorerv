# ScoreLab (scorelab.live) — Recon Clean-Room

**Alvo:** https://www.scorelab.live/en · APK `com.smartbet.ai` v3.0.1 (code 139)
**Data:** 2026-12-07 · **Método:** análise pública + estática (sem ataque, sem SQLMap, sem login em conta alheia)
**Artefatos:** ver §9 — todos em `replica/scorelab/`

---

## 0. Sumário executivo — a resposta à pergunta central

> **"O modelo deles é preditivo (Poisson, Elo, ML) ou são odds de mercado disfarçadas?"**

**São odds de mercado disfarçadas de "AI".** A evidência é medida, não inferida:

| Teste | Resultado |
|---|---|
| O palpite "ScoreLab AI" coincide com o favorito do mercado | **19/19 = 100%** (2 dias, 19 partidas) |
| Acerto de resultado (1X2) da "AI" | **7/16 = 43,8%** |
| Acerto de placar exato da "AI" | **2/16 = 12,5%** |
| Placar que a "AI" consegue emitir | **apenas 4** — `1-0`, `2-1`, `1-2`, `0-1` (19 de 19 palpites) |
| Probabilidade publicada junto do palpite | **nenhuma** (`ai:{home,away}` — só o placar) |
| ROI do produto Premium pago, a odds deles mesmos | **−10,70%** em 862 palpites com odds / 1.448 liquidados |
| Taxa de acerto do produto Premium | 70,3% real vs 72,2% que eles anunciam (honesto, mas irrelevante a odds 1,36) |

A "AI" é o **favorito da casa de apostas reescrito como placar**: o sinal (quem ganha) vem do mercado; a magnitude vem de um vocabulário fixo de 4 placares. Não existe um modelo estatístico no cliente — e a lógica no servidor não sobrevive aos testes acima.

**Três consequências comerciais diretas:**

1. A "AI" **nunca empata**. Empates são ~26% do futebol. O teto de acerto de placar exato é estruturalmente próximo de zero.
2. **A taxa de 72% que eles vendem é matematicamente verdadeira e comercialmente vazia**: a odds média de 1,36 o ponto de equilíbrio é 73,4%. Eles entregam 70,3%. O produto perde dinheiro por construção.
3. O "ScoreLab" **não é uma empresa de tecnologia de futebol**. É um app de imobiliária turca (`emlakzone.com`) reetiquetado — ver §2.2. O backend de produção deles literalmente responde em `api.emlakzone.com`.

---

## 1. Identidade, stack e superfície

### 1.1 Ficha do artefato

| Campo | Valor |
|---|---|
| Package | `com.smartbet.ai` (namespace de código: `com.scorelab.android` / `com.scorelab.shared`) |
| Versão | 3.0.1 (versionCode 139) |
| minSdk / targetSdk | 26 / 36 |
| APK base | 56.293.619 bytes · SHA-256 `d18116d1ec8367551ed555a3ceee9a1d6a3180a3ce95a23d96b756ab7f544f32` |
| XAPK | 57.011.900 bytes, splits: `config.arm64_v8a`, `config.xxhdpi` |
| Assinatura | v2 + v3, mesmo cert, **sem v1, sem lineage de rotação**, source stamp do Google presente |
| Cert SHA-256 | `7e11db6313b6e016e7abb5a7c88a389063f73763e8a4bdc80dac67d18048026c` (DN **vazio** → re-assinado pelo APKPure/Play, não é a chave original do dev) |
| Domínio | `scorelab.live` registrado **2025-12-10** (≈1 ano), NS Cloudflare, expira 2027-12-10 |
| Infra | Cloudflare (A: 104.21.71.81 / 172.67.143.248), TLS Google Trust Services WE1, HSTS + includeSubDomains |
| Front web | **Next.js** (`x-powered-by: Next.js`, RSC), prerender estático, cache `s-maxage=31536000` |
| Loja | Play `com.smartbet.ai` · App Store `id6756504425` · **4,7★ / 435 avaliações** · IAP **US$ 1,49 – 46,99** |

### 1.2 Arquitetura — o ponto que muda tudo

O APK **não tem o produto dentro**. Ele é um shell nativo (Jetpack Compose + Glance widgets) que abre uma **WebView servida de `appassets.androidplatform.net`** com um bundle HTML/JS **não minificado**:

```
assets/Games.bundle/
  index.html, score.html, who.html, leaderboard.html, grid.html, hl.html
  js/ api.js bridge.js score.js who.js grid.js hl.js hub.js lb.js ui.js
      i18n.js icons.js share-image.js countries.js local-dev.js
  i18n/ 13 idiomas (de, en, es, fr, id, it, ja, ko, nl, pl, pt, pt-BR, tr)
```

Isso entregou o front-end inteiro em código-fonte legível (7.454 linhas) sem precisar de jadx para ele. O `js/bridge.js` mostra o desenho: JS → `window.slbridge.postMessage(envelope)` → nativo faz o HTTP → devolve JSON. O bundle **nunca** conhece a URL base.

**No dex não existe nenhuma classe de modelo.** Procurei `Predictor`, `Analyzer`, `Calculator`, `algo`, `model` em 6 `classes.dex` (1.562 classes `com.scorelab.*`): só existem DTOs —
`com.scorelab.shared.model.Predictions`, `PredictionMeta`, `PredictionEvidence`,
`com.scorelab.shared.repository.PredictionRepository`, `...viewmodel.PredictionsViewModel`.
**Toda a "inteligência" é server-side e o app apenas renderiza `{"home":2,"away":1}`.**

Confirmado por jadx (`JAVA_OPTS=-Xmx900m jadx -d tmp/jadx_out --single-class com.scorelab.shared.repository.PredictionRepository`): a classe é ofuscada por R8 (métodos `a`/`b`), tem 302 linhas e a única coisa que faz é montar a requisição para `/api/predict` — nenhum cálculo de probabilidade, nenhuma fórmula, nenhum coeficiente no cliente.

### 1.3 Permissões e componentes (o que importa)

Permissões: `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `WAKE_LOCK`, `BILLING`, `AD_ID`, `ACCESS_ADSERVICES_*`, `DETECT_SCREEN_CAPTURE`, FCM. Nada de localização/contatos/câmera — perfil de permissões limpo.

- `android:allowBackup="true"` — **único achado de hardening** (deveria ser `false` em app com sessão).
- Sem `usesCleartextTraffic`, sem `networkSecurityConfig` → tráfego em claro bloqueado por padrão. Correto.
- `MainActivity`, `AccountLinkActivity`, `WidgetConfigActivity` exportadas + 6 `receiver` de widget exportados (superfície normal de widget).
- `com.pairip.licensecheck` → wrapper de Play Integrity (anti-tamper).

**Monetização embutida:** AdMob + IronSource/LevelPlay + Unity Ads + InMobi; RevenueCat + Play Billing para assinatura. O bundle JS tem um sistema de **créditos com recompensa por vídeo** (`/api/credits/ad-reward/status/`, `/api/credits/use`).

---

## 2. Mapa de APIs

Base real: **`https://www.scorelab.live/api/…`** (o JS chama `/config`, `/score/day`, `/score/predict`, `/who/*`, `/hl/*`, `/leaderboard`; o nativo prefixa `/api/v4/...`).
**145 rotas `/api/` distintas** extraídas do dex (`replica/scorelab/web/api_paths.txt`). Não há chave de API no cliente: a autenticação é por `X-Device-ID` (UUID) e integridade por Play Integrity.

### 2.1 Endpoints relevantes (todos verificados com GET ao vivo)

| Rota | Método | Payload / resposta (observado) |
|---|---|---|
| `/api/app/config` | GET | `{api_base_url, store_links, country_ttl_hours, api_hosts{…}}` — público, sem auth |
| `/api/v4/api-routes` | GET | **descoberta de host**, versionada e assinada (`sig` ECDSA + `signed` base64) |
| `/api/v3/daily-matches?date_type=today` | GET | 57 partidas, com `homePpg`, `homeXg`, `odds{home,draw,away,bttsYes,overUnder,doubleChance,corners,halfTimeOverUnder}`, `potentials{…19 campos…}`, `venue`, `referee`, `tvStations` |
| `/api/v4/games/score/day?date=` | GET | jogos do dia + `ai:{home,away,locked,points,hold}` + `community{dist,top,exact_pct}` |
| `/api/v4/games/score/match/{id}` | GET | `match` + `ai` + `community` |
| `/api/v4/games/score/predict` | POST | `{match_id, home, away, date}` — **é o palpite do USUÁRIO** (405 em GET) |
| `/api/v4/signals` | GET | motor "Radar" in-play: `signal_type, intensity(1-3), target_kind, window_s, rule_version, evidence, triggers, measures, xg, possession, detail_locked` |
| `/api/v4/radar/rules`, `/api/v4/radar/match/{id}`, `/api/v4/radar/prefs` | GET/POST | regras do radar por partida |
| `/api/stats/{1x2,xg,over25,btts,corners,cards,common-scores,home-advantage,clean-sheets,draws,…}` (≈24) | GET | tabelas com `tabs` e, no 1X2, `wdl_home/wdl_draw/wdl_away` (percentuais) + `wdl_low_sample` + odds |
| `/api/premium-predictions/{season-summary,available-weeks,detail}` | GET | **placar auditável**: `total/won/lost/success_rate`, e por palpite `odds`, `detail:"Olasılık: %69.2"`, `status`, `algo_version` |
| `/api/odds-memory/{access,gift,unlock}` | POST | gate de paywall sobre "memória de odds" |
| `/api/paywall/{ab-config,exposure,live-stats,recent-joiners}` | GET/POST | **A/B de paywall** — vazou `experiment_id:"1 Eylul 2026 - v1 only"`, `updated_by:"admin"` |
| `/api/credits/{status,use,ad-reward/status}`, `/api/premium/{status,sync}` | GET/POST | moeda interna + assinatura |
| `/api/account/*`, `/api/follows*`, `/api/v2|v3|v4/*` (≈100) | — | conta, follows (time/liga/jogador), basketball, transfers, TV guide, widgets, live-scores WS |

### 2.2 O achado de infraestrutura: o backend é de uma imobiliária

`/api/v4/api-routes` devolve, assinado, o mapa de hosts de produção:

```json
"host_map": {
  "https://www.scorelab.live":  "https://api.emlakzone.com",
  "https://image.scorelab.live":"https://image.emlakzone.com",
  "https://img1.scorelab.live": "https://img1.emlakzone.com",
  "https://img2.scorelab.live": "https://img2.emlakzone.com",
  "https://img3.scorelab.live": "https://img3.emlakzone.com",
  "https://dev.scorelab.live":  "https://api-dev.emlakzone.com"
}
```

`emlakzone.com` = portal imobiliário turco. Strings residuais no dex confirmam o fork por substituição:
`api.emlakzone.com/api/v1/avatar/`, `/api/notification-image/`, `/api/v1/logo/` → viraram `www.scorelab.live/api/v1/...`, mas `api.emlakzone.com` ficou. Comentários no código JS são todos em **turco** ("Önizleme yanıtı", "Ligim", "Kim Bu"), o painel admin é turco (`"1 Eylul 2026"`), e o APK foi re-assinado com cert de DN vazio (build de loja/pirataria de terceiro).

**Leitura:** ScoreLab é uma **casca de produto sobre um backend genérico de app de conteúdo** (conta, follow, push, avatar, assinatura, paywall A/B), com dados de futebol comprados e colados por cima. Não há indício de infraestrutura própria de modelagem.

### 2.3 Fonte dos dados de futebol

O payload de `/api/v4/signals` entrega `home_team_fotmob_id: 10251`, `away_team_fotmob_id: 8548`; o `/api/v3/daily-matches` entrega `venue.providerId` (ex.: `822ywuaongnngin2avvwi03jx`, formato UUID de provider de estádio). Combinado com `/image_resources/logo/teamlogo/{id}.png` e placares ao vivo minuto-a-minuto, a origem é **FotMob** (direta ou via agregador que revende FotMob). Ou seja: **eles não têm pipeline próprio de dados** — compram o mesmo dado que qualquer concorrente.

---

## 3. O modelo deles — engenharia reversa da lógica

### 3.1 O que a "ScoreLab AI" emite

`GET /api/v4/games/score/match/{id}` (id 8765741, Once Caldas × Santa Fe, encerrado 0-1):

```json
"ai": { "home": 2, "away": 1, "locked": true, "points": 0, "hold": null },
"community": { "n": 6, "dist": {"home":50,"draw":50,"away":0},
               "top": [{"home":0,"away":0,"pct":50},{"home":2,"away":1,"pct":33},{"home":2,"away":0,"pct":17}],
               "exact_pct": 0 }
```

Duas coisas: (a) o "AI" é **um placar seco, sem probabilidade, sem intervalo de confiança, sem odd justa**; (b) existe votação da comunidade ao lado — o produto é um **jogo de palpites gamificado**, não um serviço de tips.

### 3.2 Prova 1 — o vocabulário de placares é fechado em 4 valores

Todos os palpites de AI coletados em 2 dias (19 partidas, todas já encerradas):

| Placar previsto | Ocorrências |
|---|---|
| `1-0` | 8 |
| `2-1` | 6 |
| `1-2` | 3 |
| `0-1` | 2 |
| qualquer empate (`0-0`, `1-1`, `2-2`) | **0** |
| qualquer placar ≥ 3 gols de um lado (`3-0`, `4-1`, `5-2`) | **0** |

Empates são ~26% das partidas de futebol. Um preditor que **não consegue emitir empate** tem teto de acerto de placar exato estruturalmente próximo de 0 — e não é um modelo de distribuição, é uma **tabela de 4 entradas**.

### 3.3 Prova 2 — o sinal vem do mercado, não do modelo

Cruzando cada palpite de AI com as odds 1X2 do mesmo endpoint:

**ScoreLab AI concorda com o favorito do mercado em 19 de 19 partidas (100%).**

Os dois casos que fecham o argumento:

| Partida | xG casa/fora | Odds 1/X/2 | Favorito | Palpite AI |
|---|---|---|---|---|
| Venezia × Sassuolo | **1,52 / 1,52** (empate técnico) | 2,25 / 3,20 / 3,15 | casa | `2-1` (casa) |
| Tottenham × ... | 2,06 / 1,30 (casa **superior** em xG) | casa não favorita | fora | `1-2` (fora) |

Quando o xG diz uma coisa e a odd diz outra, a AI segue a **odd**. Um modelo de Poisson/Dixon-Coles com xG 1,52–1,52 devolveria 1-1 como placar modal; a AI devolveu 2-1 porque a casa era favorita no mercado.

### 3.4 Prova 3 — desempenho medido, não declarado

Dia completo de 2026-12-06, 16 partidas liquidadas:

| Métrica | ScoreLab AI | Referência |
|---|---|---|
| Placar exato | **2/16 = 12,5%** | ~10-11% é o acaso puro |
| Resultado 1X2 | **7/16 = 43,8%** | favorito do mercado: **7/16 = 43,8%** (idêntico) |
| Concordância com favorito | 16/16 | — |

Ou seja: **o desempenho é exatamente o do favorito do mercado**, porque é o favorito do mercado. Não há alfa, nem para cima, nem para baixo.

### 3.5 Prova 4 — as "probabilidades" do app são frequências empíricas cruas

`/api/v3/daily-matches` entrega um bloco `potentials` (a "prospecção" que o app mostra):

```json
"potentials": {"over05":96.0,"over15":67.0,"over25":38.0,"under15":33.0,"under25":63.0,
  "under35":82.0,"over35":18.0,"over45":11.0,"avgGoals":2.36,"btts":60.0,"corners":10.75,
  "cards":5.07,"o05HT":51.0,"o15HT":29.0,"o05_2H":82.0,"o15_2H":43.0,
  "cornersO85":61.0,"cornersO95":47.0,"cornersO105":36.0}
```

Três assinaturas reveladoras:

1. **Todos os números são inteiros terminados em `.0`** (96,0 / 38,0 / 63,0 / 18,0 / 11,0). Saída de Poisson é contínua (42,1% / 57,9% / 21,6%). Múltiplos de 1-2% = **contagem de casos dividida por amostra pequena**.
2. Os pares são complementares exatos (`over15+under15=100`, `over25+under25=101`, `over35+under35=100`) → é `#(jogos com X)/N`, não uma distribuição calculada.
3. Teste de Poisson com o próprio `avgGoals = 2,36` deles: `P(over 0.5) = 90,6%` (eles dizem **96,0**), `P(over 2.5) = 42,1%` (eles dizem **38,0**), `P(over 3.5) = 21,6%` (eles dizem **18,0**). Não fecha. E o `avgGoals` (2,36) nem sequer é igual à soma dos xG do mesmo jogo (2,00 + 1,26 = 3,26): são **duas médias independentes de janelas diferentes**, sem ajuste de adversário.

O mesmo padrão em `/api/stats/1x2`: `wdl_home/wdl_draw/wdl_away` são percentuais inteiros (38/31/31) com um flag `wdl_low_sample: true` aparecendo em casos como **50/0/50** — que é literalmente "2 jogos, 1 vitória e 1 derrota, nenhum empate". O único controle estatístico deles é esse booleano.

### 3.6 Prova 5 — o produto pago perde dinheiro a odds deles mesmos

`/api/premium-predictions/*` é o produto vendido ("Premium Predictions"). Baixei **19 semanas × 12 ligas = 228 arquivos** e dedupliquei por `(match_id, market_key)`:

| Métrica | Valor |
|---|---|
| Palpites totais | **2.005** |
| Liquidados (`won`/`lost`) | **1.448** |
| Acertos | **1.018** → **70,3%** |
| Palpites com odds publicadas | 862 de 1.448 (**59%** — os outros 41% não são auditáveis) |
| Stake / retorno a odds deles | 862 u / 769,7 u |
| **ROI** | **−10,70%** |
| Odds média | 1,362 → ponto de equilíbrio **73,4%** |
| `algo_version` declarada | `2.6.0` (1.934 registros) |

Calibração das probabilidades que eles publicam (`detail: "Olasılık: %69.2"`): a média declarada foi 72,8% e a real 76,9% (+4,1 pp) — **eles não mentem sobre a probabilidade**. O problema é outro: **70% de acerto a odds 1,36 é prejuízo**. O `season-summary` público anuncia `72,2%` em 15.372 palpites com 4.275 derrotas — número verdadeiro e comercialmente inútil.

Por mercado, o padrão fica óbvio — são todos "mercados seguros" de altíssima probabilidade:

| Mercado | n | Acerto | Odd média | ROI |
|---|---|---|---|---|
| `ht_var` (mercado de intervalo) | 250 | 74,4% | 1,28 | −3,95% |
| `ms_1x` (dupla chance 1X) | 112 | 75,9% | 1,22 | −1,33% |
| `corners_75_over` (mais de 7,5 cantos) | 82 | 76,8% | 1,25 | −5,01% |
| `cards_45_under`, `cards_65_under`, `xg_45_alt` | — | 71-86% | — | negativos |

`xg_45_alt` (86,3%), `cards_65_under` (83,4%), `ms_1x` (80,8%) — a tabela do `season-summary` é uma escada de mercados cuja probabilidade *baseline* já é 80-90%. **"72% de acerto" numa escada dessas está no nível de um baseline, não de um edge.**

### 3.7 Prova 6 — o Radar (sinal ao vivo) também é regra, não modelo

`/api/v4/signals` traz `signal_type`, `intensity`, `rule_version`, `target_kind:"team_goal"`, `window_s:1500`, `triggers`, `measures`, `evidence`, `observation_status`, `outcome_basis` e `coverage:{observed_matches,scannable_matches,active_signals}`. É um **motor de regras sobre eventos ao vivo** — "time X teve N finalizações em M minutos → dispara sinal, janela de 25 min para sair gol" — com modo de auditoria honesto (`window_status`, `observation_status`, `missed_hit`, `miss_reason`) e o detalhe trancado atrás de paywall (`detail_locked:true`).

Aqui há trabalho real de engenharia (histórico de acerto por regra, versionamento). É a **melhor parte do produto deles** e ainda assim é *evento → probabilidade condicional*, não modelagem de resultado.

### 3.8 Veredito técnico

```
ScoreLab AI  =  sign(market_favourite)  +  scoreline ∈ {1-0, 2-1, 1-2, 0-1}
                └── sem probabilidade, sem IC, sem empate, sem calibração

ScoreLab Potentials  =  frequência empírica de janelas curtas, sem ajuste de adversário
ScoreLab Radar       =  motor de regras sobre eventos ao vivo (a parte boa)
ScoreLab Premium     =  escada de mercados de alta probabilidade → ROI −10,7%
```

Não há Poisson, não há Elo, não há ML. Há **odds de casa de apostas reetiquetadas como AI** e um jogo de palpites por cima.

---

## 4. Produto, preço e monetização

**Posicionamento declarado no site:** "LIVE SCORES · STATS · AI — *See the goal before it hits the scoreboard*". Números da home: 150+ ligas, 8.100+ devices, 57.000+ team follows, 13 idiomas, 4,5★/299 ratings.

**Produto real (o que existe no app):**

| Módulo | O que é | Estado |
|---|---|---|
| **Score** | jogo diário de palpites (você × "AI" × comunidade), ranking semanal/all-time, LP, 3 pts placar exato / 1 pt resultado | completo, gamificado, com acessibilidade de leitor de tela muito cuidada |
| **Kim Bu / Who** | adivinhe o jogador (grade de dicas, palpites, dicas por anúncio ou Premium) | completo |
| **Grid** | 3×3 de nomes raros de futebol | completo |
| **HL (Higher/Lower)** | maior/menor entre dois jogadores | completo |
| **Radar** | sinais ao vivo com janela e auditoria | completo, paywalled |
| **Premium Predictions** | tabela semanal de picks por liga, com `algo_version` e odds | completo |
| **Stats / Team / League / Player pages** | estatísticas, xG, cantos, cartões, transferências, TV guide, widgets de tela inicial | completo |
| **Odds Memory** | "memória" de movimento de odds | paywalled |

**Preços:** assinatura via RevenueCat + Play Billing, faixa de IAP **US$ 1,49 – 46,99**; moeda interna de **créditos** (7 grátis/semana, reset automático) e desbloqueio por **anúncio recompensado**. Paywall com **teste A/B ativo** (`/api/paywall/ab-config`: `experiment_id:"1 Eylul 2026 - v1 only"`, variantes v1/v0, peso 100/0).

**Leitura de negócio:** o dinheiro vem de (a) assinatura, (b) rewarded ads em cada palpite, (c) ads de mediação (IronSource/AdMob/Unity/InMobi). É um **app de engajamento diário com retenção de jogo** — o futebol é o tema, não a entrega analítica. Isso explica tudo: um jogo precisa de um adversário crível ("AI") e de placares simples, não de probabilidade calibrada.

---

## 5. Dores dos usuários (reviews reais, Google Play)

Fonte: página pública da loja (`web/play.html`), 4,7★ / 435 avaliações. As 3 reclamações recorrentes:

### 5.1 Anúncios para desbloquear cada palpite — a dor nº 1
> "The app is nice but the **adds placement made it too rigid. We have to watch adds to unlock every prediction.** It's frustrating because **it exhausts our data** even before seeing the predictions."

> "why not but ads instead of money was observing before you monetize it"

Resposta do dev (confirmando o modelo): *"You already get **7 free credits weekly** (auto-reset), and we're adding an ad-supported option soon. **Quality AI predictions take real effort**…"*

### 5.2 Não dá para olhar o passado (só ontem/hoje/amanhã)
> "Very good app for data, but would be great if you could **go back for a number of weeks for previous results or even search by team** for results or fixtures, as we **only get the option of yesterday, today and tomorrow**."

A resposta do dev diz que resolveram ("New team, league and player detail pages let you browse past weeks"). **A API deles desmente parcialmente**: `GET /api/v4/games/score/day?date=2026-11-24` devolve `400 {"error":"bad_date","message":"date must be within one day of UTC today"}`. O limite de 1 dia continua no código do jogo.

### 5.3 Paywall/valor percebido — "pago e não vejo o que prometem"
> "Hi! We see you find our predictions valuable and want free access — we appreciate that! …" (resposta do dev a uma review de 1-2★ sobre monetização)

> "app is super, but we need **filter by %**, by type of games"

O usuário **pede filtro por probabilidade** — exatamente a informação que o produto não entrega nos palpites de AI (`ai{home,away}`, sem %).

**O que isso nos dá de graça:** o público deles quer (a) menos fricção de anúncio, (b) histórico consultável, (c) **probabilidade explícita e filtrável**. Nós temos as três coisas e não vendemos anúncio por palpite.

---

## 6. Tabela comparativa — ScoreLab vs DANIEL TIPS

| Capacidade | ScoreLab | DANIEL TIPS | Quem ganha |
|---|---|---|---|
| **Modelo de gols** | frequência empírica (`potentials`, inteiros, sem ajuste de adversário) | **Dixon-Coles** com ρ = −0,06 declarado em código e coberto por teste | Daniel Tips |
| **Ajuste de dependência em placares baixos** | nenhum (não consegue prever empate) | ρ corrige as 4 células baixas (0-0,1-0,0-1,1-1) | Daniel Tips |
| **Peso do histórico** | janelas curtas implícitas, sem decaimento declarado | **decaimento temporal, meia-vida 60 dias** (`peso = 0,5^(dias/60)`) | Daniel Tips |
| **Probabilidade publicada por palpite** | **nenhuma** na AI (só `1-0`); % só no Premium como string | probabilidade por mercado + odd justa | Daniel Tips |
| **Incerteza / IC** | só `wdl_low_sample` (booleano) | **IC de Wilson** / IC 95% pareado nos testes de modelo | Daniel Tips |
| **Edge vs mercado** | não existe — a AI **é** o favorito do mercado (19/19) | **Edge real vs Pinnacle** (referência de sharp, não odd de varejo) | Daniel Tips |
| **Blend modelo × mercado** | não (substitui o modelo pelo mercado) | blend explícito (`rhoOtimo`/`blend` + Brier) | Daniel Tips |
| **Métrica de avaliação** | `success_rate` sem odds (enganosa por construção) | **Brier score** + IC pareado por jogo | Daniel Tips |
| **Fontes de dados** | 1 fornecedor (FotMob / agregador) | **Raio-X multi-API** (cruzamento de várias fontes) | Daniel Tips |
| **Trap games / jogos armadilha** | não tem | **Trap Games** implementado | Daniel Tips |
| **Placar exato** | 12,5% (2/16), vocabulário de 4 placares | distribuição completa, inclui empates e goleadas | Daniel Tips |
| **Acerto 1X2** | 43,8% (7/16) = favorito do mercado | superior ao favorito por construção do edge | Daniel Tips |
| **ROI auditável** | **−10,70%** (862 palpites, odds deles) | edge medido vs Pinnacle, ROI como métrica primária | Daniel Tips |
| **Transparência do histórico** | 41% dos picks liquidados **sem odds** | ledger/auditoria por pick | Daniel Tips |
| **App nativo / UX** | Compose + WebView para os jogos; acessibilidade exemplar; 13 idiomas; widgets | (produto web) | **ScoreLab** |
| **Gamificação e retenção diária** | Score / Who / Grid / HL / ranking / LP / streak | — | **ScoreLab** |
| **Radar de sinal ao vivo** | motor de regras com janela, auditoria e versionamento — **a melhor peça deles** | alertas de gol/kickoff por push | **ScoreLab** |
| **Cobertura de ligas** | 150+ | conforme APIs | empate |
| **Backend próprio** | não — `api.emlakzone.com` (imobiliária turca reetiquetada) | próprio | Daniel Tips |
| **Independência de fornecedor de dados** | 1 (FotMob) | múltiplas APIs | Daniel Tips |

**Resumo:** eles ganham em **produto/UX/retenção**. Nós ganhamos em **tudo que é o motor** — e é exatamente aí que o marketing deles promete ("AI predictions") sem entregar.

---

## 7. Diferencial estratégico — onde atacar

### 7.1 A mensagem que eles não podem responder

> **"A 'AI' deles aponta o favorito do mercado. A nossa discorda do mercado — e é por isso que ela serve para alguma coisa."**

É a única frase do mercado que não pode ser copiada por um app cujo palpite coincide 100% com a odd. E é **verificável pelo usuário**: ele compara o palpite do ScoreLab com a odd da casa e vê a coincidência sempre.

**Ataques, em ordem de força:**

1. **"Acerto não é lucro."** 70,3% de acerto a odds 1,36 = **−10,7%**. A calculadora é trivial e o número real é deles (endpoint público). Conteúdo: *"Por que 72% de acerto pode te fazer perder dinheiro"* — odds média 1,36 → equilíbrio em 73,4%. É o argumento que nenhum app de tips de varejo consegue desmontar.
2. **"A AI deles nunca empata."** Empate é ~26% do futebol. Um preditor que não emite empate está incompleto por construção. Demonstrável em 3 prints.
3. **"Onde está a probabilidade?"** Eles dão `1-0`, não `34% 1-0 / 27% 1-1 / ...`. Sem probabilidade não há valor esperado, não há gestão de banca, não há edge. (E o próprio usuário deles pede "filter by %" nas reviews.)
4. **"10 anos de dados históricos não existem lá."** `date must be within one day of UTC today` — a API do jogo bloqueia data fora de ±1 dia. Backtest é impossível no produto deles; no nosso é a base de tudo.
5. **"Odds de varejo ou Pinnacle?"** O favorito do mercado de varejo embute a margem da casa. Comparar o modelo contra a odd de varejo é comparar contra um alvo já viciado; contra a Pinnacle, o edge é real ou não existe.
6. **"Quem é o dono do backend?"** Achado factual e verificável (`api.emlakzone.com`, imobiliária turca) — usar com **cautela e sem hostilidade**, apenas como prova de que "app bonito ≠ motor próprio". Não é argumento para anúncio pago; é munição para comparação técnica/B2B.

### 7.2 O que copiar deles (e é bom)

- **Radar in-play com auditoria pública** (`observation_status`, `missed_hit`, `miss_reason`, versão de regra). Isso gera confiança melhor que qualquer "acerto de 90%".
- **Gamificação diária** (Score/Who/Grid/HL + ranking semanal) como máquina de retenção — nosso motor pode virar jogo sem perder rigor.
- **Acessibilidade**: o `score.js` deles tem narração de leitor de tela por linha de partida (`a11y.score.*`, `sk.hold.short.*`). Nível de detalhe que a maioria não tem.
- **`wdl_low_sample`**: admitir "amostra pequena" na UI. Honestidade barata e rara.

### 7.3 Onde não atacar

- Não atacar preço (US$ 1,49-46,99 com ads é barato; nosso argumento é valor, não preço).
- Não atacar a nota da loja (4,7★/435 é real).
- Não atacar a estética do app (é bom).
- **Não** afirmar "eles são fraudulentos": eles publicam as derrotas (4.275 no `season-summary`) e as probabilidades são calibradas (+4,1 pp). O problema é **método**, não má-fé. Dizer o contrário nos expõe.

---

## 8. Metodologia, ética e limites

**Feito:** download do XAPK (público) → extração → `apktool d -s` (manifest/recursos) → `strings`+`radare2 izz` nos 6 dex → leitura do bundle JS servido pelo próprio APK → `apksigner` + REA (`inspect_apk_signature`) para a assinatura → `curl`/`httpie`/`jq` em ~30 endpoints **públicos de leitura** com `X-Device-ID` aleatório → Web-Check (DNS/TLS/headers/redirects) → RDAP para o domínio → 228 chamadas ao endpoint público de picks que **a própria página web deles chama** → pandas/estatística em Python para ROI e calibração.

**Não feito (por regra e por ética):** nenhum SQLMap/fuzzing/brute-force; nenhuma tentativa de contornar autenticação, paywall ou Play Integrity; nenhum acesso a conta de terceiro; nenhum scraping de dado privado; nenhuma modificação do APK original; nenhuma chamada de escrita em endpoint que altere estado (`/score/predict`, `/credits/use`, `/leaderboard/join` **não** foram chamados).

**Limites dos achados:**
- A amostra de desempenho da AI é de **2 dias / 19 partidas** (a API só expõe ±1 dia). A conclusão "concorda com o mercado em 100%" é robusta (19/19 e o mecanismo está exposto); os números 43,8% / 12,5% são **de um dia** e servem como ilustração, não como estimativa anual.
- O ROI de −10,70% deriva de 862 palpites com odds publicadas (59% dos liquidados). Os 41% sem odds **não** foram extrapolados — o número é conservador no sentido de que é o subconjunto auditável.
- Nada aqui prova como o servidor calcula; prova o que ele **emite**. As afirmações sobre o mecanismo (favorito + vocabulário de 4 placares) são inferências com 19/19 de suporte, não leitura de código-fonte do servidor.
- O roster de módulos internos foi lido do bundle e do dex; nomes de rota sem parâmetro testado estão marcados como não verificados no `web/api_paths.txt`.

---

## 9. Artefatos

```
replica/scorelab/
  recon.md                      ← este relatório
  web/
    api_paths.txt               145 rotas /api/ extraídas do dex
    api_routes.json             host_map assinado (prova: api.emlakzone.com)
    urls_dex.txt                URLs/hosts de toda a string table
    headers_root.txt            headers de produção
    rdap_scorelab.json          registro do domínio
    play.html                   página da loja (reviews)
    ep_*.json                   payloads reais por endpoint
    pp/                         228 arquivos premium-predictions (19 sem × 12 ligas)
    days/, xg_map.json          amostras de score/day e xG
    beautified_main.js          bundle web formatado
  tmp/
    analyze_pp.py               análise de ROI/calibração
    classes_r2.txt              1.562 classes com.scorelab.*
  apk_extract/                  com.smartbet.ai.apk + splits + manifest.json
```

**Reproduzir a análise de ROI:**
```
cd replica/scorelab && python3 tmp/analyze_pp.py
```

---

## 10. Conclusão em uma linha

**ScoreLab é um excelente app de jogo diário de futebol com backend de imobiliária reetiquetado, cuja "AI" republica o favorito do mercado em um de quatro placares e cujo produto pago rende −10,7% — o mercado de tips sérios continua aberto, e o argumento de venda é "probabilidade e odds justas", não "acerto".**
