# Recon — Sports Alert (`sportsalert.ai/app`)

> Engenharia reversa feita em **2026-12-05** no Termux. Fontes: Web-Check (infra),
> Obscura/CDP (rede do web app), `curl` (API pública), APK `1.3.7` já baixado
> (`.rea_sports/com.sportsalert.app.apk`), apktool + radare2. **Nenhum arquivo de
> `src/` do nosso projeto foi tocado.**
>
> Complementa [`replica/sports_alert/recon.md`](../sports_alert/recon.md) (recon
> estático anterior do APK). Aqui o foco é o **web app**, a **API pública** e o
> **modelo**, que antes estavam fora de alcance.

---

## 0. Resumo executivo

1. **Não é landing page.** `/app` é um **web app real** (SPA Vite + React, code-split,
   Socket.IO, Firebase web push, Sentry). Só a tela de login é acessível sem conta.
2. **Eles publicam a API de previsão sem autenticação.** `GET /api/v3/predictions/today`
   e `/api/v3/predictions/track-record` respondem `200` com dados reais — foi daqui
   que saiu o número mais importante deste relatório.
3. **O número deles não sustenta o marketing.** A home promete **81% de acerto**
   (Goal Alert v3) e a App Store mostra texto citando **93%/94%**; o track record
   **deles** diz **52,1% (resultado)**, **58,7% (over 2,5)** e **54,7% (BTTS)**. A
   diferença não é mentira: é **métrica diferente** — 81% é "houve gol depois do
   alerta" (base rate altíssima), não "o palpite bateu".
4. **O modelo pré-jogo deles EXIGE odd de fechamento.** Está escrito no próprio app
   (*"the model requires closing odds that are not available for every league"*). Ou
   seja: probabilidade derivada de **mercado**, não de xG. O xG entra no **ao vivo**.
5. **Cobrança por crédito** (1 crédito = 1 partida acompanhada), preço **público**,
   Stripe na web + IAP nas lojas. Base minúscula: ~5,6 mil instalações, 53 reviews.

---

## 1. Infra e stack (Web-Check)

| Item | Valor observado |
|---|---|
| CDN/WAF | **Cloudflare** (`cf-ray`, `server: cloudflare`, NS `skip/pearl.ns.cloudflare.com`) — h3/QUIC ativo |
| Origem | **Render** (`x-render-origin-server: Render`, `rndr-id`) |
| TLS | Google Trust Services `WE1`, P-256, válido até 2027-01-11 |
| E-mail | `MX → smtp.google.com`; SPF `amazonses.com` + `_spf.google.com` (Google Workspace + SES) |
| TXT | 2× `google-site-verification` e **`tiktok-developers-site-verification`** → TikTok é canal de aquisição |
| Headers de segurança | **HSTS** (`max-age=15552000`) e `x-content-type-options: nosniff`. **Ausentes: CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy** |

O web app em si **não tem desafio de Cloudflare** para usuário comum (`200` direto no
CDP), então o CDP funcionou sem truque.

---

## 2. O web app (`/app`) — é funcional

Rede capturada no carregamento (Obscura, `networkidle0`), resumida:

- **Vite SPA** com hash de build `assetfix2` e dezenas de chunks por rota:
  `DashboardPage`, `LoginPage`, `FollowButton`, `LeagueChips`, `MatchDayBannerCarousel`,
  `ReferralModal`, `LiveFollowConfirmSheet`, `paywallPlacement`, `hitCards`,
  `alertUtils`, `goalAlertGroupsStore`, `usePushNotifications`, `useAlertSound`.
- **`socket-io` + `WebSocketProvider`** → tempo real por socket, não polling.
- **`firebase`** → FCM web (push no navegador).
- **Sentry** no cliente, DSN público: `o4510323490160640.ingest.us.sentry.io`
  (key `da8acae1689a310fbe040ae0600579f0`).
- `cookie-consent.js` externo (`/js/cookie-consent.js?v=…`) + banner próprio.
- **`sounds/cash-register.mp3`** carregado no app → som de "caixa registradora" quando
  um alerta dá hit. É literalmente o som do produto.
- Rotas vistas: `/app`, `/app/register?redirect=/`, `/app/forgot-password`. Sem
  sessão, o app carrega `LoginPage` e **nenhum XHR de dado** sai.

**Veredito:** web app completo (não é isca de download), mas **100% atrás de login** e
sem SSR/SEO — o site institucional (`.html` estáticos) é o que indexa.

---

## 3. API — endpoints e evidências

### 3.1 Públicos (sem token, `200` medido agora)

| Endpoint | Retorno |
|---|---|
| `GET https://api.sportsalert.ai/api/v3/predictions/today` | `{ok, fixtures[], count, modelledCount, timezone, windowStart, windowEnd}` |
| `GET https://api.sportsalert.ai/api/v3/predictions/track-record` | `{ok, window_days:30, total_predictions:1142, …}` |
| `GET /api/pricing?platform=web` | **401** (protegido) |
| `GET /api/public/paywall` | **404** (rota antiga, citada no recon anterior) |

Payload real de uma previsão (`probe_api_v3_predictions_today.json`):

```json
{"fixture_id":"19713857","home_team":"Rudeš","away_team":"Istra 1961",
 "win_home_prob":"0.3210","draw_prob":"0.2474","win_away_prob":"0.4316",
 "over_2_5_prob":"0.5460","btts_prob":"0.5761",
 "home_cs_prob":"0.2109","away_cs_prob":"0.2700",
 "home_o05_prob":"0.7300","away_o05_prob":"0.7891",
 "model_version":"v3.0","predicted_at":"2026-12-05T09:20:00.492Z"}
```

Detalhe operacional: naquele dia havia **3 fixtures** no dia e **2 modeladas**
(`count: 3`, `modelledCount: 2`). O parâmetro `?window=7` é **ignorado** — o
track-record é sempre 30 dias.

### 3.2 Autenticados (mapa extraído do bundle)

| Área | Endpoints |
|---|---|
| Auth | `/api/auth/login`, `/register?ref=`, `/google/callback`, `/apple`, `/verify-code`, `/forgot-password`, `/marketing-consent`, `/attribution` |
| Previsão | `/api/v3/predictions/today`, `/api/v3/predictions/track-record` |
| Alertas | `/api/user/triggers`, `/api/user/alert-odds?triggerIds=…`, `/api/user/goal-alert-groups`, `/api/user/follows` (+`bulk`, `bulk-stop`, `refund-preview`), `/api/user/follows/{id}` |
| Push | `/api/notifications/register-token`, `/api/v2/push/updateDeviceToken`, `/api/user/test-push`, `/api/user/test-email-notification`, `/api/user/telegram/link-token` |
| Notificações | `/api/user/notifications` (+`/count`, `/seen`, `/{id}/read`, `/read-all`) |
| Conta | `/api/user/account`, `/profile`, `/change-password`, `/payment-history`, `/notification-preferences` |
| Créditos | `/api/user/tokens/balance`, `/api/user/tokens/transactions` |
| Pagamento | `/api/stripe/create-subscription-checkout`, `/create-checkout-session`, `/create-portal-session`, `/checkout-result`, `/plan-change/preview`, `/plan-change/confirm`, `/packages`, `/tokens`, `/subscriptions`, `/welcome-bonus` |
| Growth | `/api/referrals/{code}`, `/referrals/{code}/history`, `/api/rewards/social-follow`, `/api/rewards/video`, `/api/rewards/status/{id}` |
| Admin | `/api/admin/**` (bloqueado no `robots`/auth) |

Auth = **`Authorization: Bearer <token>` + `X-App-Version`**, Clerk **não**; a
proteção de cadastro usa **Cloudflare Turnstile**
(`challenges.cloudflare.com/turnstile/v0/api.js`).

---

## 4. Como eles calculam as probabilidades

Duas camadas bem separadas, e a diferença importa:

**Pré-jogo (Predictions, `model_version v3.0`)** — texto literal do próprio app:

> *"Fixtures outside coverage are omitted — **the model requires closing odds** that
> are not available for every league."*
> *"Prediction pending — model warming up."*
> *"Predictions publish about a day before kick-off."*

→ É um modelo **ancorado em odd de fechamento** (mercado), com probabilidades
publicadas para 1X2, Over 2.5, BTTS, clean sheet e "time marca 0.5+". Não há sinal de
xG na probabilidade pré-jogo: o xG aparece como **feature de plano** (`xgHeatMaps`) e
como insumo do **ao vivo**.

**Ao vivo (Alertas/Radar)** — marketing + FAQ: ciclo de **10 s**, entradas
"shots on target, xG, attacking pressure index, defensive line positioning, momentum
shifts, corner patterns, historical data"; alertas de **gol, escanteio, cartão,
pressão/radar**, versionados (`Model {version}`, `alertTagV3: "V3"`) e com narrativa
de calibração (*"Based on calibrated history for comparable alerts"*).

**Como eles medem acerto:** cada alerta nasce `PENDING` e é resolvido para
`SUCCESSFUL`/`MISSED` depois; a UI mostra "odds recorded **{secs} s after the alert**"
e separa "accuracy by alert type", "System Average", "Compare Models", "All Time
(Pro+)". Ou seja: **track record real e versionado** — é o ponto em que eles são
melhores que 90% dos tipsters brasileiros.

---

## 5. O track record deles (número deles, não meu)

`GET /api/v3/predictions/track-record` — janela de 30 dias, `total_predictions: 1142`,
`unique_fixtures: 581`:

| Mercado | Acertos | Precisão |
|---|---|---|
| Over 2.5 gols | 670/1142 | **58,7%** |
| BTTS (ambas marcam) | 625/1142 | **54,7%** |
| Resultado (1X2) | 595/1142 | **52,1%** |
| Clean sheet casa | 811/1142 | 71,0% |
| Clean sheet fora | 891/1142 | 78,0% |
| *in-play* Over 2.5 (indecididos) | 3365/4695 | 71,7% (base rate 45,6%) |

**A leitura honesta:** 52% no 1X2 é **pior que a margem** de qualquer casa; 71–78% em
clean sheet é fácil (mercado de base alta). O **81%** da home é "Goal Alert": *"share of
Goal Alert (v3) **first-fire alerts followed by a goal**"* — se um alerta dispara aos
30 min e sai um gol aos 85, conta como acerto. Não é o mesmo número, e é justamente
onde o cliente se sente enganado (§7).

---

## 6. APK (1.3.7) — o que o apktool/r2 entregaram

| Item | Achado |
|---|---|
| Package / versão | `com.sportsalert.app` · 1.3.7 (code 104) · minSdk 24 · targetSdk 36 |
| Stack | **React Native + Expo** (prebuild), bytecode **Hermes**, **`com.pairip.application.Application`** → **PairIP** (proteção do Play) em volta do app real |
| Permissões | INTERNET, POST_NOTIFICATIONS, ACCESS_WIFI_STATE, ACCESS_NETWORK_STATE, **SYSTEM_ALERT_WINDOW**, RECEIVE_BOOT_COMPLETED, VIBRATE, WAKE_LOCK, USE_BIOMETRIC/FINGERPRINT, READ_APP_BADGE, **ACCESS_ADSERVICES_AD_ID/ATTRIBUTION** (AdServices) |
| Deep links | `sportsalert://`, `exp+sports-alert://`, `https` (app link) |
| Firebase | projeto **`sports-alert`**, sender `116588524940`, `google_api_key` `AIzaSyBVuyku…` (chave de cliente, normal) |
| Secrets | **nenhum** `sk_live_`, `pk_`, JWT ou `x-api-key` em claro nos **38.750** strings do bundle Hermes (`r2 izz`) nem nos 7 dex |
| Domínios no bundle | `api.sportsalert.ai`, `staging.sportsalert.ai`, `sportmonks.com` (CDN/dados), `sporalarm.com` (legado), **`alertadeportiva.com`** (marca/funil em espanhol) |
| `allowBackup` | `true` (com regras de backup do SecureStore) |

**jadx: abortado.** Rodei `JAVA_OPTS="-Xmx900m" jadx -j 1 -r -d jadx_out …` e ele ficou
**11 minutos em "loading…"** sem produzir um único `.java` (7 dex + PairIP, 3,8 GB de
RAM). Matei o processo conforme a regra do Termux. **Não houve decompilação Java** —
o que existe aqui de APK vem de manifest apktool, strings do Hermes (r2) e strings dos
dex. Declaro isso explicitamente em vez de fingir cobertura.

---

## 7. Preço e modelo de negócio (público no `.html`)

| Plano | Preço | Créditos | Inclui |
|---|---|---|---|
| Starter | **US$ 4,99/mês** ou 49,90/ano | 15/mês | alertas push, stats, sem anúncio |
| Pro | **US$ 19,99/mês** ou 199,90/ano | 100/mês | idem + email, mais partidas |
| Max | **US$ 99/mês** ou 499/ano | ilimitado | SMS + Telegram, "advanced analytics, xG & predictive modeling", regras customizadas feitas pela equipe |

Top-ups: **5 por US$ 2,99 · 15 por US$ 6,99 · 50 por US$ 14,99**.
**1 crédito = 1 partida acompanhada** (consumido no apito final, não reembolsável).
Web via **Stripe**; lojas via IAP/RevenueCat (`sportsalert.{starter,pro,max}.*`).

Escala: **~5,6 mil instalações** Android (430/mês), **53 reviews 5,00★** no Play e **17
avaliações 4,5★** no iOS. Home declara "8.906 partidas analisadas, 70.479 alertas,
40+ ligas"; a página de previsões diz **50 ligas**; o FAQ diz **30+ ligas** — três
números diferentes no mesmo site.

---

## 8. Dores dos usuários (3 principais)

**1. Alerta atrasado / "hit" retroativo** — a reclamação mais destrutiva e é pública:
> "This app claims 94% winrate, but its just a livescore app with delayed alerts so it
> looks like you can bet on them. When it says goal alert. Always 1 min later it says
> hit and you are already to late😂"
> — App Store NL, 1,0★, 08/04/2026
> <https://apps.apple.com/nl/app/sports-alert/id6759976389>

**2. O crédito cobra por partida acompanhada, não por resultado.** Quem segue 5 jogos
no sábado queima 5 créditos mesmo sem alerta útil; e **crédito consumido não volta**.
Para o usuário de volume, o custo escala com o hábito, não com o valor entregue.

**3. Promessa de acerto que não fecha com o número publicado.** Marketing com 81% /
texto de loja citando 93–94% × API oficial entregando 52–59% nos mercados de resultado
e gols. Não é fraude — é **ambiguidade de métrica**, e o usuário sente como engano
(exatamente a reclamação nº 1).

Bônus: base de reviews minúscula e semicolada (Play 5,00 com 53 avaliações; iOS 4,5 com
17) → **prova social frágil**, fácil de superar com track record auditável.

---

## 9. Comparativo

### 9.1 O que eles têm que nós não temos

| Item | Detalhe |
|---|---|
| **Alertas ao vivo por push/socket** | ciclo de 10 s, tipos gol/escanteio/cartão/pressão, Socket.IO + FCM, som de caixa registradora |
| **Models versionados com A/B** | `v3.0`, "Compare Models", "System Average", "Model updates" |
| **Créditos como unidade de cobrança** | 1 crédito = 1 partida; top-ups |
| **Canais de entrega múltiplos** | SMS + Telegram + e-mail + push (Max) |
| **i18n e multiesporte** | pt/en/es; basquete/NFL/tênis anunciados |
| **Growth embutido** | referrals, rewards por seguir rede social/assistir vídeo, Telegram link token |
| **App nativo com PairIP** | presença nas duas lojas |

### 9.2 O que nós temos que eles não têm

| Nosso | Contra o deles |
|---|---|
| **Dixon-Coles (ρ = −0,06)** com blend xG no λ | eles derivam probabilidade de **odd de fechamento**; sem odd, a liga inteira sai do produto |
| **EV ancorado só na Pinnacle** | eles não calculam EV — publicam probabilidade e vendem alerta |
| **TRUST 0–10 + Bankers** | não existe nota de confiança por pick |
| **CLV vs Pinnacle** | eles medem acerto binário, nunca se o **preço** era bom |
| **Track record público + Wilson (IC 95%)** | eles mostram acerto **sem** intervalo — 58,7% em 1.142 é ok, mas o app vende 81% de outra métrica |
| **"Confira a conta"** passo a passo | nada equivalente: o número deles é caixa-preta |
| **Daniel Tips Score / Raio-X / Screener / Validador** | eles não têm leitura de frequência por time/jogador |
| **Páginas públicas indexáveis (59)** | app deles é login-only; SEO só nas `.html` institucionais |
| **Acesso sem cartão e sem crédito por partida** | modelo de crédito é a dor nº 2 |

---

## 10. Estratégia de marketing / diferencial

1. **Posicionamento em uma linha:** *"O Sports Alert te avisa que o gol está vindo.
   O GreenScore te mostra a conta do que vai acontecer — e o CLV de quando acertamos."*
2. **Atacar a métrica, nunca a empresa:** comparar o nosso Track Record com o
   **endpoint público deles** (`/api/v3/predictions/track-record`): 52,1% no 1X2 e
   58,7% no Over 2.5 × o que nós publicamos, com IC. Fato, datado, verificável.
3. **Dor nº 1 vira headline:** *"Alerta não é palpite — e a gente publica antes do
   jogo, não depois do gol."* (pick gravado antes, liquidado automaticamente é
   exatamente o nosso Track Record).
4. **Dor nº 2 vira pricing:** *"Sem crédito por partida. Sem cobrança por jogo que você
   só queria assistir."*
5. **Dor nº 3 vira prova:** mostrar **IC 95%** ao lado de todo percentual — o inverso
   do "81%" sem denominador.
6. **Ganhar o SEO que eles não têm:** 30–50 páginas por liga/jogo contra 8 `.html`
   estáticos deles. Eles dependem de TikTok e indicação; nós podemos ser a resposta
   quando o usuário pesquisa "previsão [time] x [time]".
7. **Não copiar o que não escala:** push de 10 s exige infra de socket + motor ao vivo
   que não temos; nosso diferencial é **qualidade de preço pré-jogo**, não latência.
   Se um dia formos para o ao vivo, o caminho é **CLV + EV ao vivo**, não "radar".

---

## 11. Não verificado (limites reais desta análise)

- **Decompilação Java (jadx):** abortada por RAM/tempo (ver §6). Não houve leitura de
  código Java, só strings e manifest.
- **Endpoints autenticados:** todos devolvem `401`; nenhum payload de alerta ao vivo,
  `alert-odds` ou créditos foi capturado (sem conta criada).
- **WebSocket:** vi o chunk `WebSocketProvider` e a dependência `socket-io`, mas **não**
  capturei frames (exigiria sessão autenticada).
- **Modelo deles por dentro:** a conclusão "usa odd de fechamento" vem de texto do
  próprio app, não de código. Pode haver blend de xG que não aparece na UI.
- **Reviews em volume:** base pública pequena (53 Play + 17 iOS). As 3 dores acima são
  as mais sustentadas por evidência, não um ranking estatístico.

---

*Evidências brutas em [`raw/`](raw/): payloads das duas rotas públicas da API.*
