# Recon v2 — Duarte AI / PropsBR (`app.duarteai.com/props`)

> **Operação:** engenharia reversa + inteligência competitiva **clean-room** do app de
> estatística esportiva **PropsBR / Duarte AI**, feita em 2026-12-05/06.
> **Método:** só superfície pública — HTML servido, *assets* JS públicos, endpoints
> abertos do próprio app (GET, sem login), MCP Web-Check, MCP Obscura (navegador
> headless, network log), APK público da Play Store (capabilities apenas).
> **Nada de ataque, nada de login de terceiros, nada de bypass de paywall.**
> Onde o dado não existe, está escrito **Indisponível**.
>
> **Nota sobre versões:** este arquivo substitui o recon v1 (2026-11-27, foco em funil
> de monetização e inventário de telas). O inventário de telas/componentes e a feature
> matrix do v1 continuam válidos e vivem em `comparativo-futebol.md` e `features.csv`
> nesta mesma pasta. Este v2 é o recon **técnico**: API, modelo do score e APK.

---

## 0. Sumário de 10 linhas (o que muda a nossa estratégia)

1. O "Score de 0 a 99" **não é probabilidade**. É `min(99, round(confiança) + 15)` —
   **+18** para futebol e MLB. Ou seja: eles **inflam a confiança em 15 a 18 pontos**
   antes de mostrar. Provado no bundle público (fonte no §4).
2. A `confiança` real vem de um **somatório de pilares ponderados** (checklist), não de
   um motor probabilístico: `confiança = round(pontos / máximo × 100)`, com 17 pilares
   somando 170 pontos (NBA/MLB/NHL) e 6 pilares somando ~100 (futebol).
3. O pilar de maior peso é **"Real Edge" (20 pts)** — EV contra a odd. Histórico
   recente (HR L3/L5/L10) vale só **20 pontos dos 170 (~12%)**.
4. Eles **penalizam** o score exibido quando o histórico recente é ruim (teto de 45 ou 60),
   mas essa penalidade só existe no cliente — o servidor manda confiança cheia.
5. "Score Total" na análise = `0.6 × confiança + 0.4 × matchup_rating`.
6. O único lugar com matemática honesta e aberta é o **live de futebol**:
   projeção por ritmo + blend por fase + *de-vig* das odds. Está tudo client-side.
7. **Mapa de API completo:** 236 rotas sob `api.duarteai.com`; ~10 abertas sem login,
   o resto exige Bearer (401 `RELOGIN_REQUIRED`). Lista no §3.
8. O app Android é **Capacitor (WebView de `propsbr.app`)**, sem lógica de modelo no
   APK — e o `capacitor.config.json` **vaza um host interno** (`props-edit.vercel.app`).
9. **Nenhum segredo** no bundle (sem `api_key`, `sk_live`, `AIza`, JWT embutido).
   Só o `client_id` público do PayPal (público por design).
10. Posicionamento: eles vendem **"um número que você bate o olho"** e se protegem com
    disclaimer ("não é garantia"). Nós podemos vender **a conta aberta** — e atacar
    exatamente a dor que já aparece nas reviews (pagar antes de ver, informação superficial).

---

## 1. Superfície e infraestrutura

| item | valor | fonte |
| --- | --- | --- |
| Domínio de marketing/app | `app.duarteai.com` (espelho de `propsbr.app` — mesmos 92 040 B, byte a byte) | curl |
| Domínio do produto "mãe" | `duarteai.com` (tips NBA + gestão de banca) | recon v1 |
| API | `api.duarteai.com` (nginx na frente de app Node/Express) | headers |
| Hospedagem do front | **Vercel** (`server: Vercel`, `x-vercel-cache: HIT`, região `gru1`/`iad1`) | headers |
| DNS | `ns1..4.vercel-dns-3.com`, `cname.vercel-dns.com`, A `66.33.60.194` / `76.76.21.93` | web-check dns |
| TLS | Let's Encrypt `YR1`, CN `app.duarteai.com`, válido 18/10/2026 → 16/01/2027, RSA 2048 | web-check ssl |
| HSTS | `max-age=31536000; includeSubDomains; preload` | headers |
| Headers de segurança | `x-frame-options: DENY`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(), microphone=(), geolocation=()` | headers |
| **Sem** CSP | não há `content-security-policy` nem `x-xss-protection` | headers |
| CORS da API | `access-control-allow-origin` reflete origem; `allow-methods: GET,POST,PUT,PATCH,DELETE` | headers API |
| Redirect | `/props` → 308 → `/props/` (trailing slash; `content-disposition: inline; filename="props"`) | web-check redirects |
| Cookies | `_fbp` (Meta), `Domain=duarteai.com`, `SameSite=Lax` | headers |
| PWA | `manifest.json` + `sw.js` (service worker), splash iOS por resolução | assets |
| Analytics/Ads | Meta Pixel (`fbevents.js`, 2 pixels: `1867929620719980`, `921818947475718`), Google Ads `AW-17992971916`, Meta **CAPI** server-side | Obscura network + bundle |
| Stack do front | **HTML único + JS vanilla** (sem React/Next). `js/props-app-2025.min.js` = 3,51 MB, `js/i18n.js` = 1,06 MB, + 8 módulos (`auth-client`, `trial-paywall`, `checkout-profile`, `chat-widget`, `value-journey`, `attribution`, `pixel`, `splash`) | assets |
| Stack do back | Node/Express (formato de erro `{success,error,code}`), nginx na borda, Firebase (FCM + Analytics), Stripe + Mercado Pago + PayPal + **EBANX** (PIX), Referral, Ranking | bundle + reviews |
| Fontes de dados esportivos | **Sportmonks** (cdn.sportmonks.com), **ESPN** (site.api.espn.com), **FotMob** (images.fotmob.com), **API-Football** (media.api-sports.io), NBA/MLB stats, **Opta** (`fixture_id: opta_01KZ...`) | bundle + payload real |
| Staging exposto | `https://props-edit.vercel.app/` responde 200 com **o mesmo app** (está no `allowNavigation` do APK) | curl |

**Leitura:** a superfície é Vercel + API própria; não há WAF, não há CSP. O risco deles
não é o nosso alvo — mas o fato de o **debug remoto do WebView estar ligado**
(`webContentsDebuggingEnabled: true`) mostra cultura de "ship rápido" que também
aparece na pressa do score inflado.

---

## 2. Telas e fluxo (superfície pública)

`/props/` é a **landing de venda** (não é o app). Estrutura de âncoras:

```
S01 /props/            hero + "14 mil análises/dia" + 6 esportes + prova social
    #valor             "O que você vê": 4 leituras (histórico, adversário, contexto, score)
    #tour              prints reais do app (7 webp: Futebol, Desfalques, NFL, NBA, MLB…)
    #planos            plano único "PropsBR Pro" (preço só dentro do app)
    #faq               7 perguntas (inclui "O que é o score?")
S02 app.duarteai.com/?lang=pt   APP REAL — login-gated (SPA, 92 KB de DOM + 3,5 MB JS)
S03 /termos.html  /privacy.html  legal
S04 play.google.com/...?id=app.propsbr.twa   app Android (Capacitor)
S05 t.me/propsbrapp   suporte/comunidade (PT e ES)
```

O **app real** (`/`) traz no HTML inicial **117 `id`s** de telas/modais — inventário em
`comparativo-futebol.md` e no recon v1 (S01–S19). Abas por esporte:
`futebol`, `props-finder-{nba,mlb,nfl,wnba,nhl,ncaab,tennis,euroliga,epl}`, `esports`.
Componentes que interessam ao nosso produto: `top-score` (quick filter), `bestOfDayAnalysis`
("Score da Análise"), `desktop3ColLayout` (`d3cTopBody`, `d3cOverperfBody`,
`d3cTargetDefBody`), `matchupModal`, `gameSelectorModal`, `altLinesControl`.

**Gating observado (público):** a landing esconde o preço ("preço completo na hora de
assinar, dentro do app"); o app exige login; a Play Store diz "7 dias grátis".
É exatamente a reclamação nº 1 das reviews (§8).

---

## 3. Mapa de APIs (`api.duarteai.com`)

236 rotas únicas extraídas do bundle (lista crua em `raw2/api-endpoints.txt`).
Base: `https://api.duarteai.com`, prefixo `/api/...`.

### 3.1 Abertas sem login (verificadas com GET em 2026-12-06)

| endpoint | status | o que devolve | valor pra nós |
| --- | --- | --- | --- |
| `GET /api/stripe/precos-br` | 200 | `{tabela:"nova",monthly:69.9,quarterly:169.9,annual:549}` | **preço real BR** |
| `GET /api/stripe/intl-prices` | 200 | `{currency:"usd",monthly:14.9,quarterly:34.9,yearly:119}` | preço internacional |
| `GET /api/injuries` | 200 | 126 lesões NBA, `source:"ESPN"`, `{player_name,team_abbreviation,injury_status,injury_type,return_date}` | feed de desfalques (eles revendem ESPN) |
| `GET /api/players/dvp` | 200 | 170 KB: `hitRates/rankings/statLines/leagueAvg/gamesAnalyzed` por time×posição×stat | **DvP pronto** (Defense vs Position) |
| `GET /api/bdl/games` `/api/bdl/players` | 200 | balldontlie (NBA): jogos e 35 KB de jogadores | catálogo |
| `GET /api/football-live/games-today` | 200 **com UA de browser** | 636 KB: `{live[],upcoming[],finished[]}` com `fixture_id:"opta_..."`, liga, logos, kickoff | inventário de jogos |
| `GET /api/geo/country` | 200 | `{country:"BR"}` | geo/rota de preço |
| `GET /api/paypal/config` | 200 | `clientId` **live** (público por design), `plans` | gateway |
| `GET /api/push/vapid-public-key` | 200 | chave VAPID pública | push |

> 403 do nginx em `curl` sem UA de browser; com UA de Chrome/Android o mesmo GET passa.
> **Não é falha de auth — é filtro de user-agent.** Documentado porque muda o custo de
> replicar os mesmos feeds.

### 3.2 Fechadas (401 `{success:false,error:"Autenticação necessária",code:"RELOGIN_REQUIRED",auth_required:true}`)

Tudo que é **produto** está atrás de Bearer: `props-finder*` (todos os esportes),
`props-finder/pinned*`, `safe-parlays`, `multiplas-props`, `top-picks-nba`,
`market-leaderboard`, `football-props/*`, `storystats/*`, `ranking/*`, `mdd/*`.

### 3.3 Auth própria (não é Auth0)

`/api/propsbr-auth/{login,register,verify,refresh,logout,apple,google,forgot-password,reset-password,delete-account,tz}`
— JWT próprio (`access_token` + `refresh_token` + `device_id` em `localStorage`),
Google/Apple nativo, `access_token` também aceito via `?auth_token=` (bridge do app).

### 3.4 Monetização / gateways (rotas)

```
stripe/  create-checkout-session · create-br-checkout-session · create-intl-checkout-session
         create-portal-session · create-upgrade-checkout · calculate-upgrade · check-subscription
         downgrade-to-monthly · trocar-plano · minha-assinatura · purchase-info · report-paywall
mercadopago-propsbr/ create-pix · create-pix-trial-7d · create-card-payment · check-payment · installments
mdd/     create-pix · create-stripe-checkout · check-payment · track-record · exclude/{futebol,nba,euroliga}
paypal/  create-subscription · sync · config
trial-codes/ activate · cupom
referrals/ attach · me        community/ status · deeplink · trial-deeplink · email-invite
affiliates/ pixel · pixel-rota · capi-pageview · price · track · meta-eid     ← atribuição (Meta CAPI)
```

### 3.5 Payload de prop (inferido do código + nomes de campo do cliente)

O cliente espera (e o servidor manda) este contrato por prop — é o que precisamos
espelhar se quisermos paridade visual:

```jsonc
{
  "key": "...", "player": "...", "team": "HOU", "opponent": "LAL",
  "sport": "nba", "prop_type": "points", "line": 24.5,
  "over_odds": 1.91, "under_odds": 1.91,
  "projection": 27.3, "ewma": 26.8, "season_avg": 25.1,
  "last_values": [31, 22, 28, ...], "last_dates": [...], "last_opponents": [...],
  "hit_rate_l3": 0.66, "hit_rate_l5": 0.8, "hit_rate_l10": 0.7, "hit_rate_l20": 0.65,
  "hit_rate_season": 0.68, "hit_rate_l10": 0.7,
  "edge": 2.8, "edge_percentage": 11.2,
  "score": 132, "max_score": 170, "rating": "FORTE",
  "confidence": 62, "confidence_over": 62, "confidence_under": 38,
  "confidence_percentage": 62, "confidence_calibrated": null,
  "conf_v7": true,
  "pillars": { "hr_l3": 5, "hr_l5": 5, "hr_l10": 4, "margin_of_beat": 3, "minutes": 11,
               "usage": 8, "ts_pct": 7, "volume": 8, "consistency": 5, "opp_pace": 8,
               "opp_quality": 7, "games_reliability": 6, "edge": 16, "floor": 6,
               "trend": 7, "ceiling": 6, "ranking": 7 },
  "v6": { "pillars_over": { "confidence": 62, "total": 132, "maxScore": 170, "rating": "FORTE" } },
  "matchup_rating": 71, "matchup_rating_v3": 68, "matchup_grade": "B+",
  "matchup_opta": { "rank": 12, "n": 30 }, "dvp_rank": 12,
  "availableLines": [...], "selectedLineIndex": 0,
  "booking_code_over": "...", "betano_booking_code_over": "..."
}
```

Prova de que esses nomes existem: `_confResolve`, `_mddPassesCore`, `getBackendHitRate`,
`applyScoreDisplay` (§4) e os campos `opp_pts_allowed/opp_reb_allowed/matchup_opta/
pilares_opta/tracking_v2` copiados no normalizador de props.

---

## 4. O MODELO — como o "Score de 0 a 99" é calculado

> Fonte primária: `https://app.duarteai.com/js/props-app-2025.min.js?v=20261205-tnlive`
> (asset público do próprio site, 3 509 929 B). Trechos literais preservados em
> `raw2/score-source.js`. Nada aqui é suposição: é o código que roda no navegador do
> assinante deles.

### 4.1 A descoberta central: o score é confiança + offset

```js
const SCORE_OFFSET_PADRAO = 15,
      SCORE_OFFSET_POR_ESPORTE = { futebol: 18, mlb: 18 },
      scoreOffsetDe = e => e && null != SCORE_OFFSET_POR_ESPORTE[e.sport]
                         ? SCORE_OFFSET_POR_ESPORTE[e.sport] : SCORE_OFFSET_PADRAO;

function scoreOf(e, t) {
  const a = Number(e);
  return !isFinite(a) || a <= 0 ? e : Math.min(99, Math.round(a) + (null != t ? t : SCORE_OFFSET_PADRAO));
}
```

**Em português:** `score_exibido = min(99, round(confiança) + 15)` — e `+18` em futebol
e MLB. Uma prop com confiança real de **62%** aparece como **77**. Uma de 84% aparece
como **99** (teto). O "0 a 99" é matematicamente um **percentual deslocado para cima**,
com saturação em 99 para esconder que passou de 100.

Consequências verificáveis:
- nunca existe score abaixo de 16 (se a confiança for 1);
- o topo satura: confiança ≥ 81 (NBA) ou ≥ 81 (futebol, 99−18) vira **exatamente 99**;
- a "nota mágica" tem **granularidade de 1 ponto percentual** — não é uma escala nova.

### 4.2 O único freio: teto por hit rate ruim (`_hitRateCapOf`)

```js
function _hitRateCapOf(e) {
  if (!e || e.isLive || e.line == null || !Array.isArray(e.last_values)) return null;
  if (/btts|match_winner|handicap|double_chance|draw_no_bet|1h_winner|scores_both_halves/.test(e.prop_type||"")) return null;
  const t = e.last_values.slice(0,10).map(Number).filter(isFinite);
  if (t.length < 5) return null;
  const n = e.recommended_direction === "under";
  const o = 100 * t.filter(v => n ? v < e.line : v > e.line).length / t.length;   // hit % L10 recalculado
  const s = e.hit_rate_l10 != null ? Number(e.hit_rate_l10) : null;
  return o <= 20 && (s == null || s <= 35) ? 45
       : o <= 35 && (s == null || s <= 45) ? 60
       : null;                                                                    // senão, sem teto
}
// applyScoreDisplay(): score final = min(cap, scoreOf(confiança))
```

Regra completa do que o cliente faz antes de pintar o número:

```
confiança_servidor  →  +15/+18  →  min(99, ·)  →  se hit real L10 ≤ 20% (e l10 ≤ 35%)  →  teto 45
                                              →  se hit real L10 ≤ 35% (e l10 ≤ 45%)  →  teto 60
                                              →  senão passa
idioma de futebol mostra a confiança crua (sem offset):
  scoreExibidoDe(): sport === "futebol" ? round(confiança) : scoreOf(confiança, offset)
```

Ou seja: **o número que o assinante vê é maior que a confiança do modelo em todos os
esportes, exceto futebol** — e o futebol é justamente o esporte que o marketing usa como
carro-chefe ("14 mil análises de futebol por dia").

### 4.3 De onde vem a "confiança": soma de pilares ponderados

```js
function _confResolve(e, t=null, a=null) {
  if (e.player_injured) return { value: 0, kind: "score" };
  /* direção: conf_v7 → confidence_over/under (probabilidade), senão v6, senão v5, senão confidence */
  if (e.conf_v7 && !e.isLive) { const v = dir ? e.confidence_over : e.confidence_under;
                                if (typeof v === "number" && v > 0) return { value: Math.round(v), kind: "prob" }; }
  if (e.v6 && !e.v6.error) { const p = dir ? e.v6.pillars_over : e.v6.pillars_under;
      if (p && typeof p.confidence === "number") return { value: Math.min(100, Math.round(p.confidence)), kind: "prob" };
      if (p && p.total > 0) return { value: Math.min(100, Math.round(p.total / (p.maxScore||208) * 100)), kind: "score" }; }
  const o = dir ? (e.v5_total_over || e.pillars_total_over) : (e.v5_total_under || e.pillars_total_under);
  if (o > 0) return { value: Math.min(100, Math.round(o / 200 * 100)), kind: "score" };
  if (e.pillars_total > 0) return { value: Math.min(100, Math.round(e.pillars_total / (e.pillars_max||200) * 100)), kind: "score" };
  return e.confidence > 0 ? { value: Math.min(100, Math.round(e.confidence)), kind: "score" } : { value: null, kind: null };
}
```

**Portanto:** `confiança% = round(pontos_de_pilar / pontos_máximos × 100)`. Não há
Poisson, Monte Carlo, xG model ou distribuição — **é um checklist com pesos**.

#### Tabela de pilares — NBA / MLB / NHL / WNBA (máx. 170, `max_score` até 178)

| # | pilar (campo do servidor) | peso | o que mede |
| --- | --- | --- | --- |
| 1 | `hr_l3` (HR L3) | 8 | acerto nos últimos 3 contra a linha |
| 2 | `hr_l5` (HR L5) | 6 | acerto nos últimos 5 |
| 3 | `hr_l10` (HR L10) | 6 | acerto nos últimos 10 |
| 4 | `margin_of_beat` (Margin) | 4 | margem de folga sobre a linha |
| 5 | `minutes` (Minutos / TOI) | **14** | minutos projetados |
| 6 | `usage` (Usage) | 10 | uso de posse |
| 7 | `ranking` (AP Ranking / Standings Seed) | 10 | ranking/seed |
| 8 | `ts_pct` (TS%) | 10 | eficiência de arremesso |
| 9 | `volume` (Volume) | 10 | volume de ações da stat |
| 10 | `consistency` (Consistência) | 8 | estabilidade (inverso da variância) |
| 11 | `opp_pace` (Pace) | 12 | ritmo do adversário |
| 12 | `opp_quality` (Matchup Def) | 10–16 | o que a defesa cede |
| 13 | `games_reliability` (Jogos) | 8 | amostra disponível |
| 14 | `edge` (**Real Edge**) | **20** | EV contra a odd / folga projeção-linha |
| 15 | `floor` (Floor) | 8 | piso histórico |
| 16 | `trend` (Tendência) | 10 | direção recente |
| 17 | `ceiling` (Ceiling) | 10 | teto histórico |
| — | `conference` (Conference) | 6 | só NBA |
| Σ | | **164–178** | |

Somados, os três pilares de **histórico recente (L3+L5+L10) valem 20 de ~170 = 11,8%**.
Metade do peso de um único pilar (`edge` = 20, `minutes` = 14).

#### Tabela de pilares — FUTEBOL (máx. ~100–106)

| # | pilar | peso | descrição (texto do próprio app) |
| --- | --- | --- | --- |
| P1 | `sample` (Amostra) | 20 | "Quantos jogos recentes entraram na conta. Mais jogos = confiança mais firme." |
| P2 | `empirical` (Histórico) | 22 | "Força com que o time bateu esse lado da linha nos últimos jogos." |
| P3 | `value` (Valor / EV) | **25** | "Valor esperado contra a odd da casa (sem a margem/vig)." |
| P4 | `consistency` (Consistência) | 15 | "Quão estável o time é nessa stat." |
| P5 | `matchup` (Matchup, adv. cede) | 12 ou 18 | defesa de hoje + amostra do adversário |
| P6 | `perfil` (Perfil de jogo) | 6 | alinhamento de estilo (garrafão/fora), quando existe |

### 4.4 Bandas de rating (corte absoluto, não normalizado)

```js
v = pillars_rating || (total >= 140 ? "ELITE" : total >= 120 ? "FORTE"
                    : total >= 100 ? "BOM"   : total >= 80  ? "SOLIDO" : "SKIP");
```

Os cortes são em **pontos absolutos** (140/120/100/80) sobre um máximo que varia de 100
(futebol) a 208 (tênis). Resultado: **o mesmo "FORTE" significa coisas diferentes em
esportes diferentes** — em futebol (máx. 100) é matematicamente impossível.

### 4.5 "Score Total" e o ranking do dia

```js
// painel "Score da Análise" (renderMlbBestOfDayAnalysis)
scoreTotal = 0.6 * confiança + 0.4 * matchupRating      // matchupRating = 0..100 via mlbMatchupRating
// fila do "Melhor do Dia"
_mddBlend(p) = 0.6 * _mddPillarsNorm(p) + 0.4 * (p.matchup_rating_v3 || 0)
// regras de entrada no "Melhor do Dia"
_mddPassesCore(p): hit_rate_l5 >= 80 && hit_rate_l10 >= 70 &&
                   min(last_values[0..9]) >= 0.95 * line &&
                   edge >= 10 && avg_minutes >= 26 &&
                   (confiança >= 70 || rating ∈ {ELITE, FORTE})
```

### 4.6 Matchup / adversário — a conta real (client-side)

```js
// rating de matchup a partir de rank de posição (DvP) ...
if (dvp_pos_rank != null && dvp_pos_count > 1) {
  const p = (dvp_pos_rank - 1) / (dvp_pos_count - 1);
  return Math.round(100 * (over ? p : 1 - p));                 // 0..100
}
// ... ou a partir do diff de defesa, com inclinação fixa de 3,3 pts por unidade
return clamp(0..100, Math.round(over ? 50 - 3.3 * opp_def_diff : 50 + 3.3 * opp_def_diff));

// MLB: matchup por ERA do arremessador adversário (e por OPS quando é prop de arremessador)
pitcher:  round((0.85 - opp_team_ops) / (0.85 - 0.62) * 100)
batter :  round((opp_pitcher_era - 2.5) / 3.5 * 100)

// nota → letra
94 A+ · 86 A · 80 A- · 74 B+ · 66 B · 60 B- · 54 C+ · 46 C · 40 C- · 34 D+ · 26 D · 20 D- · <20 F
```

### 4.7 O único motor de verdade: LIVE de futebol (100% no cliente)

Aqui eles fazem matemática honesta. Quatro sub-scores, pesos por fase, *de-vig* de odds:

```js
FUT_PHASE_WEIGHTS = {
  early:   { pace:.20, progress:.20, context:.30, modifier:.30 },
  mid:     { pace:.35, progress:.30, context:.20, modifier:.15 },
  late:    { pace:.45, progress:.35, context:.10, modifier:.10 },
  closing: { pace:.50, progress:.40, context:.05, modifier:.05 } };

FUT_THRESHOLDS = { early:{enter:72,wait:50}, mid:{enter:66,wait:44},
                   late:{enter:60,wait:38}, closing:{enter:55,wait:32} };

score = round(pace*w.pace + progress*w.progress + context*w.context + modifier*w.modifier);
// de-vig two-way (remove a margem da casa) — o único cálculo "de casa de apostas" do código
_devigTwoWay(over, under) = { pOver: (1/over)/((1/over)+(1/under))*100, pUnder: ... };
```

E a **projeção live** é extrapolação de ritmo com *shrink* para a baseline pré-jogo:

```js
pace          = valor_atual / minutos_jogados;
extrapolado   = valor_atual + pace * (duração_total − minutos_jogados);
fase_peso     = { early:.30, mid:.55, late:.80, closing:.95 }[fase]  (+0.10 se já passou 70% da baseline)
projeção      = extrapolado * fase_peso + baseline * (1 − fase_peso);
teto          = min(projeção, FUT_STAT_CAPS[stat], atual_ou_baseline × 1.6)
```

`_futPaceScore`: razão projeção/linha → 1.5+ = 95 pts, 1.3+ = 80, 1.15+ = 70, 1.0+ = 55,
0.85+ = 40, 0.7+ = 25, senão 10. `_futProgressScore`: razão valor/linha por fase
(ex.: early 0.5 = 80; mid 0.7 = 80; late 0.85 = 85; closing 0.95 = 90).

### 4.8 Como eles combinam últimos 5 / 10 / 20 jogos (resposta direta)

| onde | L5 | L10 | L20 | regra |
| --- | --- | --- | --- | --- |
| Pilares NBA/MLB (peso no score) | 6 pts | 6 pts | — | L20 **não pontua** |
| Pilares futebol (P2 Histórico, 22 pts) | via `empirical` | via `empirical` | — | servidor decide o mix |
| Teto de hit rate (§4.2) | — | recalculado de `last_values` | — | só penaliza, nunca pontua |
| Exibição no modal | % | % | % | puro `last_values` (frequência) |
| "Melhor do Dia" (gate) | ≥ 80% | ≥ 70% | — | **L5 e L10 são AND, sem peso** |
| "Score Total" do painel | — | 0.6·conf + 0.4·matchup | — | — |

**Veredito:** não existe ponderação 5/10/20. **L20 é cosmético** (só aparece na UI e em
contagem de sequência). A combinação real é um **gate booleano em L5 e L10** mais um
somatório de pilares. Não há frequência histórica ponderada, não há xG no score, não há
motor probabilístico — com a exceção do live de futebol (§4.7) e do `de-vig`.

### 4.9 O que o marketing promete vs o que o código faz

| promessa pública (FAQ da landing) | código |
| --- | --- |
| "nota de 0 a 99 que **junta** histórico recente, adversário e desfalques" | verdade: soma de pilares (histórico = 12%) |
| "serve para **ordenar** as análises do dia" | verdade: `_mddBlend` ordena |
| "é uma **estimativa** do modelo, não uma garantia" | verdade (e é o escudo legal deles) |
| "projeção **do modelo** pra próxima partida" | projeção = `projection`/`ewma` do servidor; no live, extrapolação de ritmo |
| (implícito) score = probabilidade | **falso**: é confiança + 15/+18, teto 99 |

---

## 5. Frontend: bundles, busca por segredos, atribuição

### 5.1 Inventário de JS (público)

| arquivo | tamanho | papel |
| --- | --- | --- |
| `js/props-app-2025.min.js?v=20261205-tnlive` | 3 509 929 B | **o app inteiro** (telas, filtros, pilares, modais, live) |
| `js/i18n.js?v=20261130-i18n` | 1 063 226 B | PT/EN/ES |
| `js/propsbr-trial-paywall.min.js` | 28 923 B | paywall/trial |
| `js/checkout-profile.js` | 27 299 B | checkout (PIX/cartão) |
| `js/value-journey.min.js` | 78 069 B | onboarding/ativação |
| `js/chat-widget.min.js` | 41 658 B | suporte |
| `js/propsbr-auth-client.min.js` | 10 758 B | login social + refresh de token |
| `js/attribution.min.js` | 4 372 B | UTM → `POST /api/attribution/touch` |
| `js/pbr-pixel.js` | 4 919 B | Meta Pixel + CAPI |
| `js/pbr-play.js` | 2 054 B | redirect Play Store |
| `js/pbr-app-sem-venda.js` | 32 233 B | **modo "sem venda"** para o app Android |
| *(inline no HTML)* | ~31 KB | captura de `ref/utm/fbclid`, trial via `?t=0/24/48/72`, nuke de cache |

Sem bundler, sem source map, sem nomes ofuscados (`props-app` só foi minificado, e com
`js-beautify` volta legível em 50 mil linhas). **Isso é uma escolha consciente**: o
`pbr-app-sem-venda.js` tem **comentário de 40 linhas explicando a remoção de venda por
causa de um e-mail do Google Play de 09/11/2026** — eles documentam o próprio
compliance no JS público.

### 5.2 Caça a segredos (resultado: limpo)

```
api_key / apikey / api-key ............ 0
secret / client_secret ................ 0
sk_live_ / pk_live_ ................... 0
AIza… (Google) ........................ 0
JWT embutido (eyJ…) ................... 0
Bearer <token> hardcoded .............. 0
access_token .......................... 11 ocorrências — todas leitura/gravação de
                                        localStorage (fluxo de auth normal)
PayPal client_id (live) ............... 1 — público por design (AUKnJ22Nv06…)
```

Nenhum token privado exposto. **Não há o que explorar — e isso também significa que não
há atalho: o modelo deles está no servidor.** O que está no cliente é a *exibição*.

### 5.3 Atribuição e ads (o motor de aquisição deles)

- `POST /api/propsbr-affiliates/pixel-rota`, `POST /api/propsbr-affiliates/capi-pageview`
  (Meta Conversions API server-side), `pixel/<ref>` para afiliado.
- `ref`, `lid`, `sl`, `t` (trial 0/24/48/72h), `utm_*`, `fbclid` gravados **antes** do
  OAuth → atribuição first-touch de 90 dias (consta no recon v1).
- Dois pixels Meta distintos + Google Ads `AW-17992971916`.
- `?pbr_sem_venda=1` liga o modo "app leitor" (sem compra) no navegador — útil para
  **ver o app sem venda**, e nós documentamos isso como comportamento público.

---

## 6. APK Android — análise (nível capabilities, sem jadx)

| item | valor |
| --- | --- |
| Pacote / versão | `app.propsbr.twa` v1.1.0 (versionCode 17), targetSdk 36, minSdk 24 |
| Tamanho | 14 341 900 B (APKPure, espelho do Play) · 15 849 downloads (`chrome-stats`, 2026-12-01) · 3,9★ / 376 ratings (`outearn`) |
| Natureza | **Capacitor** (`assets/capacitor.config.json`) → WebView de `https://propsbr.app` |
| `server.allowNavigation` | `*.vercel.app`, **`props-edit.vercel.app`**, `propsbr.app`, `*.propsbr.app` |
| Plugins | `in-app-review`, `firebase/analytics`, `firebase/messaging`, `app`, `browser` |
| Debug | **`webContentsDebuggingEnabled: true`** (debug remoto do WebView ligado em produção) |
| Permissões | INTERNET, POST_NOTIFICATIONS, AD_ID, ACCESS_ADSERVICES_{AD_ID,ATTRIBUTION}, WAKE_LOCK, BILLING, C2DM, INSTALL_REFERRER |
| Conteúdo web | só um stub "Carregando PropsBR..." (`assets/public/index.html`, 584 B) |
| Lógica de modelo no APK | **nenhuma** — `classes.dex` só tem libs AndroidX/Firebase/Capacitor (hosts: googleapis, firebase, googlesyndication) |

**Decisão de engenharia:** `jadx -Xmx900m` foi **dispensado**. O APK é uma casca de
WebView: não há código de negócio, não há chave, não há score. Rodar jadx em 14 MB
custaria RAM sem devolver 1 bit de inteligência nova. O que valia extrair já saiu
(`capacitor.config.json` via `unzip -p`, badging via `aapt`).

**Achado colateral de OSINT:** `props-edit.vercel.app` responde **200 com o mesmo app**
(92 038 B). É o deployment de staging/edição deles, público, sem `noindex` — o mesmo
código que o APK declara como navegável.

---

## 7. Produto, planos e modelo de negócio

| item | BR | Internacional |
| --- | --- | --- |
| Mensal | **R$ 69,90** | US$ 14,90 |
| Trimestral (20% off) | **R$ 169,90** (≈ R$ 56,63/mês) | US$ 34,90 |
| Anual (34% off) | **R$ 549** (≈ R$ 45,75/mês) | US$ 119 |
| Plano | único: **PropsBR Pro** (sem tier) | idem |
| Trial | **7 dias** (Play Store) · web: `?t=72/48/24/0` | idem |
| Pagamento | PIX (libera na hora), cartão (3x no trimestral), Google Play Billing no app | Stripe / PayPal |
| Gates | Stripe, Mercado Pago, **EBANX** (reclamações de PIX aparecem via EBANX) | Stripe/PayPal |
| Fidelidade | nenhuma; trimestral/anual = pagamento único | idem |
| Modalidades de venda | landing `/props` (orgânico+ads) + afiliados (pixel `ref`) + comunidade Telegram | — |
| Escala declarada | "50 mil cadastrados", "2.100+ assinantes ativos", "14 mil análises de futebol/dia", "1.598 na comunidade" | — |
| Estimativas 3os | receita ~US$ 8,4k/30d, MAU ~4,8k (`outearn`, modelo, baixa confiança) | — |
| Entidade/contato | e-mail pessoal do fundador na Play Store (`lucas_luan_duarte@hotmail.com`), telefone RS | — |
| Compliance | não é casa de apostas, **nenhum link de operador na versão BR**, "18+", disclaimer de projeção | app iOS com IAP |

**Leitura de negócio:** é um **produto de assinatura única, preço de streaming,
distribuído por anúncio pago com atribuição Meta CAPI**. A margem vem de dados
licenciados (ESPN/Sportmonks/FotMob/Opta) reorganizados — não de modelo proprietário.
O ativo real é a **base de assinantes + o track record** que eles exibem.

---

## 8. Inteligência de dores (reviews reais, públicas)

> Poucas reviews públicas (o app tem 376 ratings e ~0 reviews em agregadores;
> Reclame Aqui não tem página própria da empresa — a reclamação abaixo caiu na EBANX).
> Documentado como **amostra pequena**, não como consenso.

**Dor 1 — pagar antes de ver qualquer coisa.** *(verificada, 2 fontes)*
- Play Store/agregador, review ES 2026-07-22 (usuário `JH***`):
  > "Al menos debería dejar revisar la plataforma, de primera a cobrar"
  ([chrome-stats](https://chrome-stats.com/d/app.propsbr.twa))
- Landing deles: "Preço completo na hora de assinar, **dentro do app**" + login obrigatório.
  Não existe demo, print interativo ou sample grátis das análises do dia.

**Dor 2 — "promete mais do que entrega", informação superficial.** *(verificada, 1 fonte)*
- Reclame Aqui / EBANX, 28/11/2026, consumidor de Barra Mansa-RJ:
  > "divergência clara entre o que é anunciado e o que é efetivamente entregue…
  > as informações são superficiais, o sistema não entrega o prometido… desejo o valor estornado"
  ([reclameaqui.com.br](https://www.reclameaqui.com.br/ebanx/quero-estorno-do-valor-pago-por-produto-que-nao-entrega-o-prometido_LSQhltERJlLGoEvu/))
- Coerente com o código: o número vendido como "0 a 99" é confiança+15 e o histórico
  recente pesa 12% do score. **A dor é estrutural, não um bug.**

**Dor 3 — cobrança/estorno opaca (PIX via EBANX).** *(indício, não confirmado como
recorrência da marca)*
- Na mesma página, 4 reclamações vizinhas na EBANX (29/11/2026): "cobrado
  indevidamente R$ 159,00", "cobrado via Pix sem autorização", "débito automático que
  não reconheço". Não há prova de que sejam PropsBR; o padrão de **cobrança por PIX
  intermediada por terceiro** é o mesmo canal deles (`mercadopago-propsbr/create-pix`,
  `mdd/create-pix`, EBANX no extrato). Tratamos como **risco de percepção**, não como fato.

**O que NÃO apareceu** (e por isso não inventamos): "score errado" como reclamação
recorrente, "falta de esporte" (eles cobrem 6 + 80 ligas), "app lento", "dados
desatualizados". Amostra pequena demais para afirmar.

---

## 9. Tabela comparativa — Duarte AI / PropsBR vs DANIEL TIPS

| dimensão | **Duarte AI / PropsBR** | **DANIEL TIPS (nosso)** | quem ganha |
| --- | --- | --- | --- |
| Método do número principal | soma de 17 pilares ponderados → % → **+15/+18 exibido** | **Dixon-Coles** (gols+xG, recorte de lado, regressão à média, ajuste de placar `rho`) + Poisson por camada | **nós** (modelo explícito vs checklist) |
| Transparência do número | score é caixa-preta com offset escondido; metodologia só em FAQ genérico | cada camada declarada (`poisson`/`dixon`/`xg`/`forma`/`mercado`) em `camadas.ts` | **nós** |
| Probabilidade vs nota | "0 a 99" = confiança deslocada, satura em 99 | probabilidade → odd justa → **Edge real** (EV) | **nós** |
| Incerteza | não existe intervalo; amostra só como pilar de 8–20 pts | **IC de Wilson** (`wilson.ts`) com piso de amostra (mín. 5 jogos) | **nós** |
| Edge / valor esperado | `edge` é 1 pilar de 20 pts; EV some no meio do checklist | EV é o eixo do produto (`evPct`, `comboDoDia`, `bankers`) | **nós** |
| Fontes de dados | Sportmonks + ESPN + FotMob + API-Football + Opta (4-5) | ESPN (141 refs), Sportmonks (21), football-data, api-sports, thesportsdb → **Raio-X multi-API com reconciliação** | **nós** (por redundância) |
| Live | motor live de futebol com *de-vig* + extrapolação de ritmo (**bom**) | live por API + recalibração | **empate** |
| Amplitude de esportes | **6** (futebol, NBA, MLB, NFL, WNBA, tênis) + NHL/NCAAB/Euroliga/EPL | futebol (foco) + mercados correlatos | **eles** |
| Telas / UX | 117 componentes, 3 colunas desktop, mapas de arremesso/chute/rebatida, H2H, DvP, escalação, árbitro | mais enxuto | **eles** |
| Distribuição | landing + Meta Ads com CAPI + afiliados + Telegram PT/ES + app Play Store | orgânico/SEO | **eles** |
| Preço | R$ 69,90/mês · R$ 549/ano (sem tier, só cartão/PIX) | a definir | **nós** (flexibilidade) |
| Track record público | mostra acerto por análise "depois do jogo marca se acertou" | `backtest.ts` + acertos recentes | empate |
| Compliance BR | sem link de operador, "não é casa de apostas", 18+ | idem (necessário) | empate |

## 10. Diferencial estratégico (posicionamento)

**A frase que eles não podem usar: "aqui você vê a conta".**

1. **"Eles dão um número. Nós damos a conta."**
   O score deles é `confiança + 15`, e o histórico recente vale 12% do total. O nosso
   número é `P(modelo) ± IC` com a fórmula publicada. Landing pode mostrar literalmente
   a fórmula e um link "como calculamos" — o oposto do "estimativa do modelo".
2. **"Sem inflar o número."**
   Podemos dizer, sem citar marca: *"apps do mercado somam pontos fixos ao percentual
   antes de mostrar. Se o número tem teto em 99, ele não é probabilidade."* É um claim
   verificável e devastador para quem entende.
3. **"Você vê antes de pagar."**
   Ataca a dor nº1 (pagar antes de ver) e a nº2 (informação superficial): **3 análises
   completas do dia, abertas, com a matemática e o histórico**, sem cadastro. Paywall
   depois da prova, nunca antes.
4. **"Probabilidade, não nota."**
   Vender `Over 2.5 = 61,4% (IC 95%: 54–68) → odd justa 1,63 → odd de mercado 1,85 →
   edge +13,5%`. Isso é auditável e impossível de copiar com um checklist.
5. **"Amostra honesta."**
   O pilar "Jogos" deles vale 8 de 170. Nós recusamos o mercado se não houver 5 jogos
   (`MIN_JOGOS_MATCHUP`) e mostramos o IC encolhendo. Regra visível = confiança.
6. **"Você vê os erros."**
   Eles já fazem isso parcialmente ("marca se acertou") — precisamos ir além: **Brier
   score, calibração por faixa de probabilidade, log-loss**. Ninguém no mercado BR
   publica Brier. É barato de publicar e caro de falsificar.
7. **Onde NÃO brigar (por enquanto):** amplitude de esportes e mapas visuais (chute,
   arremesso, rebatida). Eles têm 6 esportes e assets gráficos; nós temos profundidade
   de futebol. Posicionar como **"futebol a fundo, com a conta aberta"** — não como
   "o app que tem tudo".

**Risco a vigiar:** eles podem copiar "mostrar a fórmula" em uma release. A defesa não é
esconder a fórmula — é o **histórico auditável** (Brier/calibração por faixa), que exige
tempo para construir e não se copia em um sprint.

---

## 11. Lacunas (Indisponível — não inventado)

| o que | por que não temos |
| --- | --- |
| Payload real de uma prop autenticada | exige conta de assinante; não criamos conta nem burlamos paywall |
| Fórmula exata dos pilares **no servidor** (quanto cada métrica rende dentro de cada pilar) | só os **pesos** dos pilares estão no cliente; a função de pontuação interna de cada pilar é server-side |
| Volume real de assinantes / churn / MRR | "2.100+" é claim de marketing; `outearn` é modelo (baixa confiança) |
| Rating real da Play Store hoje | fontes divergem (3,9/376 vs "sem ratings"); **Indisponível** com precisão |
| Reviews em massa (n>50) | não existem publicamente; amostra de 1–2 |
| Código do servidor / banco | fora de escopo (e fora da lei sem autorização) |
| Se o offset de +15 é decisão de produto ou "calibração" | o código não comenta; há `confidence_calibrated` para WNBA, sugerindo que já tentaram calibrar de verdade |
| Preço exato praticado em campanha/promo | só a tabela pública (`precos-br`) |

---

## 12. Anexos (`replica/duarteai/raw2/`)

| arquivo | conteúdo |
| --- | --- |
| `api-endpoints.txt` | 236 rotas `/api/...` extraídas do bundle |
| `headers-props.txt` | headers HTTP de `/props/` (Vercel, HSTS, sem CSP) |
| `precos-br.json` | preço BR ao vivo |
| `injuries-sample.json` | contrato do feed de desfalques (ESPN) |
| `score-source.js` | **trechos literais** do bundle: `scoreOf`, `scoreExibidoDe`, `_hitRateCapOf`, `_confResolve`, `_mddBlend`, `_mddPassesNorm`, `_mddPassesCore`, `_futCalcProjection`, `_devigTwoWay`, `FUT_PHASE_WEIGHTS`, `FUT_THRESHOLDS` |

**Reprodutibilidade:** os trechos vêm de
`https://app.duarteai.com/js/props-app-2025.min.js?v=20261205-tnlive` (asset público).
`curl -s <url> | js-beautify` reproduz. Nada de sessão autenticada, nada de proxy
interceptando TLS.
