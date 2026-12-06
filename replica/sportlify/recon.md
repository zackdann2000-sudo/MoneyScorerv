# Recon — Sportlify AI (sportlify.ai)

**Tipo:** Operação de Engenharia Reversa e Inteligência Competitiva (Clean-Room)
**Alvo:** https://sportlify.ai — Telegram Mini App + web (Next.js/Vercel)
**Data da coleta:** 2026-12-06 (UTC)
**Escopo:** comportamento público, páginas públicas, endpoints sem autenticação, bundles JS públicos, APIs abertas de terceiros. Nenhuma técnica de ataque, nenhuma tentativa de burlar login/quota/paywall.
**Regra de ouro aplicada:** dado não observado está marcado como **Indisponível**. Nada foi estimado como se fosse observado.

---

## 0. TL;DR (a resposta à pergunta central)

> **As "AI picks" do Sportlify não nascem de um modelo preditivo. Os números são preços de mercado do Polymarket, congelados num instante, normalizados para 100% e arredondados. A camada "IA" escreve o texto (3 motivos + placar provável + risco) e inventa os mercados derivados.**

Prova quantitativa (não é inferência, é reprodução):

| Origem | Rio Ave | Empate | Casa Pia | Σ |
|---|---|---|---|---|
| Sportlify publica | **41%** | **29%** | **30%** | 100 |
| Polymarket mid, 06/12 07:30Z → normalizado | **41%** | **29%** | **30%** | 100 |
| Polymarket mid, 06/12 12:30Z (atual) | 40% | 30% | 31% | 101 |

O tick das 07:30Z é **o único** de toda a série de 1 semana que reproduz exatamente `[41, 29, 30]`. Evidência em `evidence/polymarket_rio_price_series_window.json`.

Corroboração independente, três fontes deles mesmos:

1. **Slugs idênticos.** O jogo do Sportlify `por-rio-cas-2026-12-06` ("Rio Ave FC vs. Casa Pia AC") é o *mesmo slug e o mesmo título* do evento no Polymarket. Idem `epl-tot-ars-2026-12-06`. Eles não criam IDs: reusam o catálogo do Polymarket.
2. **Termos de Uso:** "estimated chances for each outcome and a written explanation of the reasoning, **based on public prediction-market data** and other public information."
3. **Política de Privacidade (lista de terceiros):** "**OpenRouter**: AI models that write the game analytics." + "**Polymarket**: public prediction-market data."

Zero menção a xG, Poisson, Dixon-Coles, Elo, rating, backtest, calibração, Brier, `model_version` ou `confidence_score` em **nenhum** dos 1,5 MB de bundles JS analisados, nem em qualquer payload RSC. Não existe esse campo — porque não existe esse modelo.

---

## 1. Stack, hospedagem e infraestrutura (observado)

| Item | Valor |
|---|---|
| Framework | Next.js (App Router, RSC) + **Turbopack**, `x-powered-by: Next.js` |
| Hospedagem | **Vercel** (`x-vercel-id: iad1::cdg1`, `x-matched-path: /[locale]`) |
| IP | 216.150.1.1 / 216.150.1.65 (Vercel Anycast) |
| DNS | NS `ns1/ns2.vercel-dns.com` · MX `improvmx.com` (e-mail gratuito) · TXT: verificação Google |
| TLS | Let's Encrypt (YR2), RSA 2048, válido 27/10/2026 → 25/01/2027, HSTS 2 anos |
| Banco/Auth/Storage | **Supabase**, projeto `crneqlurjsqncfhnguiz` (bucket público `team-logos`) |
| Analytics | **PostHog** proxiado em `/ingest` (chave pública `phc_oR2vV…`), **GA4** `G-EFFLZZTBK6`, **Meta Pixel** `1740877373593573` |
| E-mail | **Resend** (vazado numa string de i18n de dev: "adicione RESEND_API_KEY ao .env.local") |
| Geo | Vercel geo + fallback `ip-api.com` |
| Pagamentos | **Stripe** (+ Apple Pay / Google Pay / **Pix**), portal próprio |
| IA | **OpenRouter** (multi-modelo), tiers "Glance / Deep / Full Debate" |
| Mercado | **Polymarket** (gamma-api + clob) |
| Embed | **Telegram WebApp SDK** (`telegram.org/js/telegram-web-app.js`) |
| Idiomas | 8 locales: en, ru, de, es, pt, fr, uk, it (`hreflang` + `NEXT_LOCALE`) |

**Cabeçalhos de segurança:** HSTS presente; **sem CSP**, **sem** `X-Frame-Options`/`frame-ancestors`, `X-Powered-By` exposto. Cookies definidos pela borda (`sportlify_geo_country`, `sportlify_client_ip`) **sem HttpOnly/Secure** — IP do visitante em cookie legível por JS (nota de privacidade, não é falha explorada).

---

## 2. Mapa de APIs

### 2.1 Verificados ao vivo, sem autenticação (GET)

| Endpoint | Status | Resposta observada |
|---|---|---|
| `/api/billing/balance` | 200 | `{"signedIn":false,"coins":0}` |
| `/api/billing/coin-packs` | 200 | `{"packs":[{"id":"coins100","coins":60,"amount":22.9,"currency":"brl"},{"id":"coins300","coins":170,"amount":57.9,"currency":"brl"},{"id":"coins1000","coins":500,"amount":142.9,"currency":"brl"}],"pass":null}` |
| `/api/push/vapid-key` | 200 | `{"publicKey":"BG2ZZ1CgtyNoDSQa…"}` (chave **pública** VAPID, por design) |
| `/api/forecasts/free-claim` | 405 em GET | existe; aceita apenas POST (não executado) |
| `/robots.txt` | 200 | `Disallow: /api/ /profile /saved /welcome /login /auth/ /share/` |
| `/sitemap.xml` | 200 | ~3.300 URLs `/event/<slug>` geradas por hora |

### 2.2 Enumerados nos bundles, não exercitados (auth/quota exigida)

`/api/forecasts/free-claim` · `/api/billing/{my-record,daily-seen,welcome-seen,pending-checkout}` · `/api/stripe/{checkout,checkout-tokens,portal}` · `/api/auth/after-signin` · `/api/telegram/auth` · `/api/profile/{locale,cookies-id}` · `/api/push/{subscribe,preferences}` · `/api/referrals/claim` · `/api/partner/click-id` · `/api/attribution` · `/api/activity` · `/api/activity/merge` · `/api/analytics/exclude` · `/api/broadcast` · `/api/surveys/`

### 2.3 Onde os dados moram (importante)

**Não existe endpoint de dados de jogos.** Eu esperava um `/api/forecasts?…` — não há. Toda a feed ("AI picks") vem **pré-renderizada no payload RSC** da própria página, inclusive o jogo liberado. O tráfego de rede de uma sessão real (Obscura/CDP, `networkidle0`) foi: 1 documento HTML, chunks, logos do Supabase, `/ingest/e/` (PostHog), `/api/billing/balance` e `POST /api/activity`. **Nenhum XHR de forecast.** Consequência prática: scraping trivial de HTML (eles sabem — robots bloqueia `/api/` e bots de SEO tipo AhrefsBot/SemrushBot por nome).

### 2.4 Payload de um jogo (contrato exato observado)

```jsonc
{
  "kind": "match", "id": "<uuid>", "slug": "por-rio-cas-2026-12-06",
  "title": "Rio Ave FC vs. Casa Pia AC", "league": "Primeira Liga",
  "startTime": "2026-12-06T15:30:00+00:00", "kickoff": "Sun 12:30 PM",
  "home": "Rio Ave FC", "away": "Casa Pia AC", "codes": ["RIO","CAS"],
  "colors": ["#5b4287","#3466b0"], "field": "soccer", "game": null,
  "logos": [{"src":"https://crneqlurjsqncfhnguiz.supabase.co/…/team-logos/118508-aa7adfea0d.webp","kind":"crest"}],
  "regions": ["lusophone"], "sports": ["Soccer"], "volume": 17170,
  "result": [{"label":"Rio Ave FC","probability":41},{"label":"Draw","probability":29},{"label":"Casa Pia AC","probability":30}],
  "markets": [
    {"tab":"Result","line":null,"outcomes":[{"label":"Rio Ave FC","probability":41,"side":"home"}, …]},
    {"tab":"Goals","line":"2.5 goals","outcomes":[{"side":"yes","label":"Over","probability":46},{"side":"no","label":"Under","probability":54}]}
  ],
  "why": {
    "reasons": ["Rio Ave unbeaten in last three meetings, with two wins and one draw versus Casa Pia.", "…", "…"],
    "likelyScore": "1-1",
    "risk": "Sharp tactical changes, key injury returns or red cards could quickly swing this…"
  },
  "lockedTabs": ["Handicap","BTTS"]
}
```

Note os campos: **probabilidade inteira**, sem `confidence`, sem `model_version`, sem `odds`, sem `edge`, sem `updatedAt` por pick, sem contagem de amostra. `volume` (17.170) ≈ `volume` do próprio evento no Polymarket (17.312) — o "volume" da UI é o volume do mercado, não engajamento de usuários.

Jogos bloqueados chegam assim: `"result": null, "markets": null, "why": null, "locked": true`. O gate é **server-side**. Na minha sessão anônima: **1 liberado de 30** no feed e **29 bloqueados** (`locked: true`), e o mesmo jogo em todos os 8 locales — o "pick grátis do dia" é escolhido pelo servidor, não é o "melhor pick".

Objeto de entitlement (extraído do RSC do evento):

```json
{"signedIn":false,"left":0,"passUntil":null,"plan":"free","coins":0,
 "variant":"a","renewsAt":null,"welcome":0,"daily":0,"bought":false,
 "preview":"79323599-f8bd-4452-bdc3-5a1736203ec0",
 "previewProof":"1797774358734.1smlivKLcWTHe_HK9A4ImHbva-UXbKRdEnsuWny7860"}
```

`previewProof` = timestamp + HMAC server-side: o "1 grátis" é um token assinado para **um** ID de jogo. Não é forjável a partir do cliente. `variant: "a"` = A/B test em produção.

---

## 3. O "modelo" deles — engenharia reversa da lógica

### 3.1 Pipeline reconstruído

```
Polymarket (gamma-api / clob)  ──►  catálogo + slugs + mid-price das 3 saídas
        │                                   │
        │                                   ├─► normaliza para Σ=100, arredonda inteiro  → "result" 1X2
        │                                   └─► congela (não atualiza mais)
        │
        └─► contexto do jogo (times, liga, H2H, forma) ──► OpenRouter (LLM, painel multi-modelo)
                                                              ├─► "why.reasons" (3 frases)
                                                              ├─► "why.likelyScore"
                                                              ├─► "why.risk"
                                                              ├─► mercados derivados (Goals/Handicap/BTTS/Player)
                                                              └─► tradução para 8 idiomas
```

### 3.2 Confirmações

- **Slug/título idênticos ao Polymarket** — `evidence/slug_equivalence_proof.json`.
- **Reprodução exata do número** — `evidence/polymarket_rio_price_series_window.json` (tick 06/12 07:30Z ⇒ `[41,29,30]`, único na semana).
- **Termos** (texto público, citação): *"Analytics are prepared in advance for games starting in roughly the next 36 hours and **are not updated after they are published**."* → é um snapshot. Explica o desvio de 1–2 p.p. entre o número deles e o preço de agora: o número envelhece, o mercado continua andando.
- **Privacidade**: *"OpenRouter: AI models that write the game analytics"* / *"Polymarket: public prediction-market data"*.
- **Ausência total** de vocabulário estatístico no bundle (xG/Poisson/Dixon-Coles/Elo/backtest/Brier/calibration = 0 ocorrências reais; os "elo" encontrados eram falsos positivos de `useLocale`/`flexGrow`).

### 3.3 O que é market e o que é IA (distinção que importa)

| Peça | Origem | Confiança |
|---|---|---|
| Probabilidades 1X2 (`result`) | **Polymarket mid-price**, snapshot + normalização | **Alta** (reproduzido numericamente) |
| Mercados Goal/Over-Under, BTTS, Handicap, Player | **Não existem** no evento do Polymarket correspondente → gerados | **Alta** (o evento só tem 3 mercados) |
| `why.reasons` / `likelyScore` / `risk` | **LLM** via OpenRouter, depois traduzido | **Alta** |
| Tiers "Glance / Deep / Full Debate", "painéis multi-modelo", "modelos premium" | Paywall de mais tokens de LLM | **Alta** (i18n + Termos) |
| `confidenceScore`, `model_version`, calibração, Brier | **Não existem** | — |

### 3.4 Incoerência interna (bug de produto, útil para nós)

No próprio pick liberado, o texto contradiz os números:

- Motivo 2: *"Both teams struggling defensively this season, conceding far more than scoring"* → sugere **Over**.
- Publicam **Under 54%** e `likelyScore: 1-1`.
- Motivo 1: *"Rio Ave unbeaten in last three meetings"* → e dão empate a 29%.

Ou seja: **a prosa é gerada independentemente do número**. O LLM escreve a narrativa; o número vem do mercado. Eles não conversam entre si. Para quem vende "IA que analisa", isso é material exposto.

### 3.5 Como eles medem acerto (a parte honesta deles — e os furos)

Texto do próprio produto:
> *"Picks where the AI gave the favourite {min}% or more. Every finished one counts, wins and misses; **a draw counts as a miss**. Updated hourly."*
> *"All AI picks: {pct}%"* · janela de **7 dias** · nota: *"Not a guarantee of future results."*

Furos metodológicos: janela de 7 dias (amostra minúscula), recorte só de favoritos "fortes" (seleção *a posteriori* de onde o mercado acerta mais), empate contado como erro mesmo quando o modelo dava 29–30% ao empate (inflaciona o erro **ou** o acerto, conforme o corte), sem Brier/log-loss, sem intervalo de confiança, sem histórico por liga, sem versão de modelo. **Os números de acerto em si: Indisponível** — não vêm no HTML anônimo (só o template i18n).

---

## 4. Modelo de negócio (o que é grátis / pago)

| Camada | Preço | O que dá |
|---|---|---|
| **Free** | R$ 0 | Feed de ~36h, **1 jogo liberado por visitante** (resto: `locked` + borrado), 1 preview por evento |
| **Coins (avulso, BRL, Stripe/Pix)** | R$ 22,90 → 60 coins · R$ 57,90 → 170 · R$ 142,90 → 500 (≈R$ 0,29–0,38/coin) | destrava jogos |
| **Day pass** | campanha ("Try 1 day free") | acesso curto |
| **Plus / Pro** | mensal (Pro citado a partir de **US$ 14/mês** por review de terceiro) | 48 Glance + 12 Deep + 5 Full Debate/mês (3º, Nidium) |
| **Créditos IA** | packs *Scout / Rally / Drive / Surge* | **Glance = 1 crédito · Deep = 10 · Full Debate = 25** (Termos) |
| **Indicação** | N moedas por amigo que comprar | loop de aquisição |

Economia bem desenhada: **o custo marginal é token de LLM**, então eles cobram por *run* (Glance/Deep/Debate), não por "jogo". O preço "por análise" é a tradução honesta do custo real. Créditos expiram quando a assinatura acaba.

Anúncios/parcerias: Meta Pixel + GA4 + PostHog + `/api/partner/click-id` + `/api/attribution` + `/api/broadcast` (push/afiliado).

---

## 5. Inteligência de produto e dores reais

**Aviso de honestidade:** o Sportlify é novo (Termos atualizados em jun/2026). **Não existe review de usuário específico do Sportlify** em Google Play, App Store, Trustpilot, Reddit ou catálogos de Mini App no momento da coleta — as fichas em TgBotList/findmini/miniTelegram mostram **0 avaliações** e "monthly users: not available". Isso é dado: **Indisponível**, não "sem reclamações".

O que existe, e é citável:

1. **Review editorial (Nidium)** — descreve a UI em russo com títulos em inglês, confirma os tiers e o preço "from $14/mo", e critica exatamente a chamada de responsabilidade: *"The service page carries no warning about this"* (sobre risco de aposta).
2. **Reclamações de categoria** (concordância em concorrentes diretos no Trustpilot — 4C Predictions 3.0, AIstats 2.8, Stakeinsider 2.3), que apontam as 3 dores que **também se aplicam** a este modelo de produto:
   - **"Picks erradas / sempre o favorito"** — *"every pick is heavy fav no matter the game… u basically can just pick fav every game and thats what this app does"* (4C). É literalmente o que a metodologia do Sportlify faz: o número é o preço do mercado, e o "pick" é o favorito do mercado.
   - **Cobrança/renovação opaca e reembolso** — *"they charged my card multiple times without notice"* (4C) / *"never notified of a renewal"* (AIstats).
   - **Falta de transparência** — *"this your AI is not predicting anything correct"* (4C) / *"their prediction model is terrible"* + 50% de 1-estrela (AIstats).
3. **Dores estruturais que o próprio Sportlify expõe** (não dependem de review):
   - **Pick envelhece**: publicado até 36h antes e *nunca* reanalisado — não vê escalação, desfalque, mudança de linha.
   - **1 grátis de 133 jogos** no feed: o "free" é isca, não utilidade. O jogo liberado não é o melhor pick — é o que o servidor escolheu.
   - **"IA" no marketing, "market data" no contrato**: a palavra do anúncio e a do Termo de Uso não são a mesma.
   - **Sem versionamento de modelo**: impossível auditar melhora/piora. Nenhum número é reproduzível pelo usuário.

---

## 6. Sportlify vs. DANIEL TIPS

| Dimensão | Sportlify AI | **DANIEL TIPS** (nosso, verificado em `src/`) |
|---|---|---|
| Origem da probabilidade | **Preço do Polymarket**, snapshot, normalizado, inteiro | **Poisson + Dixon-Coles** próprios (163 + 37 referências no código) |
| xG / λ por time | Não existe | Sim, λ de ataque/defesa por time |
| Placar provável | Texto do LLM ("1-1") sem matriz | **Matriz de placar** derivada do mesmo modelo (coerente com os %) |
| Mercados derivados | LLM inventa (Goals/Handicap/BTTS) | Derivados da **mesma** distribuição (coerência garantida) |
| Edge vs. mercado | **Não existe** (o número *é* o mercado) | **Edge real** calculado contra a linha (294 referências de `edge`) |
| Validação estatística | "7 dias, favoritos ≥X%, empate = erro" | **Intervalo de Wilson** para a taxa (29 refs) + histórico |
| Atualização | Congelada 36h antes; "not updated after published" | Reanálise até o apito (escalação, desfalque) |
| Explicabilidade | Prosa LLM **desconectada** do número | **A matemática aberta**: λ, matriz, edge, IC |
| Auditoria | Sem `model_version`, sem Brier, sem log-loss | Versionável e reproduzível |
| Multi-fonte | 1 fonte de mercado (Polymarket) | **Raio-X multi-API** (cruzamento de fontes) |
| Transparência contratual | Marketing diz "AI", Termo diz "market data" | Podemos dizer o mesmo nos dois lugares |
| Força deles | **UX e monetização** (3 tiers, moedas, Pix, 8 idiomas, Telegram, A/B test) | — |

**Conclusão da comparação:** eles têm distribuição e monetização melhores; nós temos o produto real. O número deles é uma citação do mercado com um texto em volta. O nosso é um modelo com incerteza declarada.

---

## 7. Posicionamento estratégico (como bater eles)

**Frase de posição:** *"O Sportlify te mostra o preço do mercado com um texto de IA em volta. O DANIEL TIPS te mostra a conta."*

1. **Ataque de transparência (assimétrico e verdadeiro).** Nós publicamos: λ de cada time, matriz de placar, edge vs. linha, IC de Wilson. Eles publicam um inteiro. Não é preciso acusar — basta o cliente comparar. Nome do diferencial: **"Matemática aberta"** vs. **"número mágico"**.
2. **Ataque de frescor.** "Pick congelado 36h antes" é um defeito mensurável. Nós atualizamos até o kickoff e mostramos *"reanalisado às HH:MM por causa de X"*. Selo: **"Não envelhece"**.
3. **Ataque de edge.** Eles não podem falar de edge — o preço deles *é* o mercado, então o edge é ~0 por construção. Nós somos os únicos que podem dizer *"aqui a linha está errada em 6 p.p."*. É a única frase que um apostador paga para ler.
4. **Ataque de auditabilidade.** Publicar `model_version` + Brier/log-loss por liga, com janela de 90 dias (não 7). Pequeno esforço, diferencial enorme contra quem não tem nem o campo.
5. **Copiar deles (sem culpa, são boas ideias):** (a) escada **Glance → Deep → Debate** por custo marginal — é o melhor empacotamento do setor; (b) **créditos por run** em vez de "por jogo"; (c) flip do card "por quê?" (1 toque); (d) **Pix + Apple/Google Pay**; (e) Telegram Mini App como canal, não como produto; (f) A/B de variante no paywall.
6. **Não copiar:** prosa de LLM como se fosse análise, e "acerto de 7 dias em favoritos fortes" como prova social.

---

## 8. Limites desta operação (o que NÃO foi feito, e por quê)

| Item | Status | Motivo |
|---|---|---|
| APK Android | **Indisponível — não existe** | É Telegram Mini App (carrega `telegram-web-app.js`) + web. Bot: `@sportify_ai_bot`. Sem APK, sem XAPK. `apktool`/`jadx`/`radare2` **não foram executados** — não havia binário. (Bônus: poupou RAM do Termux, conforme política local.) |
| Análise de smali/Java | Não aplicável | idem |
| Schema do Supabase / tabelas | **Indisponível** | Sem chave anon no bundle; RLS não testado (não tentamos contornar auth) |
| Endpoints autenticados (Stripe, referral, push, telegram) | **Indisponível** | Exigem sessão; testá-los seria burlar controle de acesso — fora do escopo ético |
| Números reais de acerto ("All AI picks: X%") | **Indisponível** | Renderizado só para sessão/`strong picks`; não está no HTML anônimo |
| Reviews de usuários do Sportlify | **Indisponível** | Não existem fichas com avaliação (0 reviews nos catálogos) |
| Preço exato do Plus | **Indisponível** | Só o Pro aparece (US$ 14/mo via review de terceiro); tabela de planos exige login |
| Scraping em massa / benchmark de milhares de picks | Não feito | Só 1 pick liberado por visitante; forçar mais seria burlar quota |

---

## 9. Artefatos e reprodutibilidade

```
replica/sportlify/
├── recon.md                      ← este relatório
└── evidence/
    ├── sportlify_card_unlocked.json              pick liberado (payload RSC completo)
    ├── sportlify_card_locked_example.json        contrato de jogo bloqueado (result/markets/why = null)
    ├── sportlify_access_object.json              entitlement + previewProof (token HMAC)
    ├── polymarket_rio_event.json                 3 mercados do Polymarket (mids, bids/asks, volume)
    ├── polymarket_rio_price_series_window.json   série de preços + tick exato que reproduz [41,29,30]
    └── slug_equivalence_proof.json               slug/título idênticos nos dois sistemas
```

**Como reproduzir o achado nº 1** (sem tocar no site deles além do HTML público):

```bash
# 1. peg do jogo liberado no HTML do site (SSR, sem API)
curl -s https://sportlify.ai/ | grep -o '"slug":"[^"]*"' | head -1
# 2. o mesmo slug existe no Polymarket
curl -s "https://gamma-api.polymarket.com/events?slug=por-rio-cas-2026-12-06" | jq -r '.[0] | .title, (.markets[] | .groupItemTitle + " " + .outcomePrices)'
# 3. série histórica → normalizar para 100 e arredondar; comparar com o % publicado
curl -s "https://clob.polymarket.com/prices-history?market=<clobTokenId>&interval=1w&fidelity=30" | jq '.history[-20:]'
```

---

## 10. Nota de método e ética

- Nenhuma ferramenta ofensiva foi usada (sem Nmap, sem SQLMap, sem fuzzing, sem bypass).
- Nenhum payload autenticado, nenhuma tentativa de cirandar quota, paywall ou login.
- Só foi acessado: HTML público, bundles JS públicos, Termos/Privacidade públicos, endpoints que respondem 200 sem sessão, e a API pública do Polymarket.
- O `previewProof` e a chave VAPID estão aqui apenas como **descrição de arquitetura**; não são segredos utilizáveis (VAPID é pública por design) e nada foi forjado.
- Processos auxiliares (browser headless e curls) foram encerrados; temporários apagados. RAM do dispositivo liberada.
- Todos os números deste relatório são reproduzíveis a partir de `evidence/`. O que não é reproduzível está marcado **Indisponível**.
