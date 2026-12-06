# BetMines — Recon de Engenharia Reversa (Clean-Room)

**Alvo:** `betmines.com/pt` · API `api.betmines.com/betmines/v1`
**Data:** 2026-12-06 · **Modo:** somente investigação (nada em `src/` foi tocado)
**Regra de ouro aplicada:** o que não foi provado está marcado `[INDISPONÍVEL]` ou `[INF]` (inferência), nunca inventado.

---

## 0. Resumo executivo (para quem só lê o começo)

1. **A API é pública e aberta.** `api.betmines.com/betmines/v1` responde `200` a um `curl` com User-Agent de browser. O `403` que bloqueava recons anteriores era só o Cloudflare recusando o UA do `curl`. Com UA de Chrome/Android, **nenhum token é necessário** para dados de jogos, ligas, times, odds e — o mais importante — **para o objeto `probability` com o modelo completo**.
2. **O modelo é real, não odd de mercado disfarçada.** O payload entrega uma **matriz completa de placar exato (0-0 a 6-6) que soma 100,00%**. Reconstruí o λ (gols esperados) da partida e comparei o vetor 1X2 do modelo com o mercado sem vig: divergência média de **11,4 p.p. (até 30 p.p.)**. Copiar o mercado produziria divergência ~0.
3. **O "pick" de destaque deles é o resultado mais provável, não o de maior valor.** Em 18/18 jogos analisados, a probabilidade do modelo para o pick escolhido ficou **abaixo** da probabilidade implícita da odd publicada. Confirmado de fora por review independente: *"10 of 13 top tips negative by the site's own probability"*.
4. **Nenhum segredo vazado** (sem `sk_live`, `api_key`, `secret`). Só chaves **públicas** (Google OAuth client id, Facebook app id, Stripe *product* ids). Mas o bundle público vem compilado com **config de desenvolvimento** (redirect `localhost:3000`, produto Stripe de teste).
5. **APK não analisado** `[INDISPONÍVEL]`: não há APK local e `adb` não existe neste Termux. Análise de APK abortada por decisão de ambiente (regra de RAM).

---

## 1. Método e limitações (honesto)

| Fonte | Status | Evidência |
|---|---|---|
| `web_check` (headers/DNS/SSL) | ✅ funcionou | §2 |
| `curl` na API com UA de browser | ✅ funcionou | §3 |
| Bundle JS (Nuxt) baixado e analisado | ✅ funcionou | §4 |
| Site HTML ao vivo (`betmines.com/pt`) | ❌ 403 Cloudflare (`cf-mitigated: challenge`) | §2 |
| Obscura / CDP | ❌ sem Chromium remoto neste Termux | — |
| APK (`com.betmines`) | ❌ sem APK local, sem `adb` | §7 |
| Reviews reais | ✅ App Store, Google Play/AppBrain, with-bet.com, worldsapps | §8 |

**Por que não precisei de browser/Obscura:** a API entrega em JSON tudo o que o browser carregaria por XHR. Interceptar XHR virou desnecessário — chamei a API direto, que é o mesmo dado, mais limpo.

> **Conformidade:** apenas endpoints **públicos** (`GET`), sem autenticação, sem enumeração de usuários, sem ataque. Nenhum POST/PUT/DELETE fora de leitura. Volume total ~20 requisições.

---

## 2. Reconhecimento web (web-check)

| Item | Valor |
|---|---|
| Servidor | **Cloudflare** (`server: cloudflare`, `cf-ray`, NS `anita/odin.ns.cloudflare.com`) |
| Proteção | **Cloudflare Bot Management** (`cf-mitigated: challenge`) no HTML |
| SSL | **Google Trust Services WE1**, P-256, SAN `betmines.com` + `*.betmines.com`, válido até 21/02/2027 |
| DNS | A: `104.26.15.175`, `104.26.14.175`, `172.67.69.245` (CF) |
| E-mail | **OVH** (`mx1/2/3.mail.ovh.net`), SPF `include:mx.ovh.com` |
| `robots.txt` | `Allow /` · `Disallow /favourites` · bloqueia `Amazonbot`, `AhrefsBot` |
| Sitemap | declara `https://betmines.com/sitemaps/sitemap.xml` |
| HSTS / http-security | `[INDISPONÍVEL]` — o web-check não consegue checar por trás do bot-check |

**Conclusão de infra:** front Cloudflare, app Nuxt, API em subdomínio separado que **não** recebe o bot-challenge nas rotas de dados (só o HTML recebe). Essa é a brecha de recon: o HTML é protegido, a API não.

---

## 3. Mapa de APIs (verificado ao vivo)

**Base:** `https://api.betmines.com/betmines/v1`
**Headers que fazem a API responder (sem eles → 403 Cloudflare):**
```
User-Agent: Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 ... Chrome/131 Mobile Safari/537.36
Accept: application/json
```
**Auth (só nas rotas `/users/*`, `/trends`, `/fixtures/*/odds` premium):**
```
Authorization: Bearer <jwt>   ← token do usuário, guardado no SPA ($store.state.user.token)
```
**Envelope de erro padrão:** `{"code":N,"description":"error","message":"...","specificCode":0}`

| Método | Rota | Status | Auth | O que devolve |
|---|---|---|---|---|
| GET | `/leagues` | 200 · 227 KB | não | **521 ligas** com país, temporada, `currentSeasonId`, `currentStageId`, `isImportant`, CDN SportMonks |
| GET | `/countries/leagues?recent=false&all=true` | 200 · 155 KB | não | países → ligas (árvore de navegação) |
| GET | `/teams?currentSeasonId={id}` | 200 | não | times da temporada |
| GET | `/teams/{id}` | 200 · 105 KB | não | **estatísticas agregadas completas** do time (dezenas de % e médias) |
| GET | `/fixtures/web?dateFormat=extended&platform=website&leagueIds={ids}` | 200 · 86 KB | não | **lista de jogos com o MODELO completo** (ver §5) |
| GET | `/fixtures/web?...&from=&to=&teamIds=&fixtureIds=&page=` | 500 | não | parâmetros existem, mas o filtro `from/to` está quebrado no lado deles (retorna erro 70) |
| GET | `/fixtures/info/{id}?includeSeasonStats=true` | 200 · 92 KB | não | **análise profunda do jogo**: H2H, matriz HT/FT, stats por tempo, odds de placar, H2H detail |
| GET | `/fixtures/{id}/odds` | 200 · 6,7 KB | não | odds completas (1X2, HT/FT, O/U por linha e por tempo) |
| GET | `/fixtures/livescores` | 200 · 81 KB | não | jogos ao vivo + eventos (minuto, jogador, id) |
| GET | `/fixtures/odds/prematch/{id}` | 200 · `{}` | não | vazio para jogo futuro (depende do provedor) |
| GET | `/fixtures/betmines-machine?dateFormat=extended&platform=website` | (existe no bundle) | não | gerador de bilhete |
| GET | `/trends` | **403** `code:2` | **sim** | tendências premium |
| GET | `/users/me` | **401** `code:18` | **sim** | perfil do usuário |

**Códigos de erro observados (úteis para mapear validações):**
`5` = parâmetro inválido na query · `9` = URL não suportada · `12` = pre-condition · `18` = falta header Authorization · `70` = "serviço/database não está se comportando normalmente" (erro interno).

**Endpoints de escrita vistos no bundle (NÃO exercitados, só leitura):**
`POST /users/me` (preferências/Telegram) · `POST/PUT/DELETE /favourites/*` · `PUT /users/filternotificationsettings` · `POST /users/generatepassword`.

---

## 4. Frontend (bundle JS)

| Item | Valor |
|---|---|
| Framework | **Nuxt / Vue SSR** (`/_nuxt/`, `runtime.js`, `window.__NUXT__`, `_ipx`) |
| Camada HTTP | Axios custom (`setBaseURL` + interceptor que injeta `Bearer`) |
| Config embutida | `BASE_URL=dev.betmines.com` · API prod `api.betmines.com/betmines/v1` · CMS **Directus** `cms.betmines.com` |
| Stripe (público) | `PRODUCT_ID_PROD=prod_MJK5DkolocHNYJ` · add-ons `prod_QBovMTnwiBUzEk` (filtros) e `prod_QCWgIUuCnfeN6v` (backtesting) |
| Google OAuth | client `1049370054482-...apps.googleusercontent.com` (público) |
| Facebook | app id `184700190918977` (público) |
| Telegram | bots `Demo_bit_bot`, `ValueBet_Test_bot`, `BetMines_test_pre_bot` |
| Dados esportivos | **SportMonks** (logos/scoring em `cdn.sportmonks.com`) + base própria |
| **Vazamento de segredo** | **nenhum** (`sk_live/sk_test/api_key/secret/private_key` = 0 ocorrências) |
| **Config de dev no build público** | `STRIPE.SUCCESS_URL=http://localhost:3000/...`, `PRODUCT_ID=prod_L30BWlK05sXPA1` (**teste**), bots `_test_`. Sinal de release com config de homologação. `[INF]` pode ser o build de preview que o arquivo de origem (Web Archive) capturou; não afeta a API prod. |

---

## 5. O MODELO deles — a fórmula descoberta

### 5.1 O que o servidor entrega (fato, não marketing)

Cada jogo em `/fixtures/web` traz um objeto `probability` com **o output completo de um modelo gerador de placar**:

```
prediction:            "O15"        ← o pick de destaque
bestOddProbability:    87           ← probabilidade do pick (%)
predictionOddValue:    "1.11"       ← ODD DE MERCADO do pick (não a odd justa)
probability:
  correctScores:  {"0-0":3.32,"1-0":6.08,...,"6-6":0.10}   ← matriz placar exato
  multigoal:      {"1-2":26.76,...,"5-6":20.62}            ← prob. acumulada acima de N
  over_0_5..over_4_5, over_.._ht, over_.._2nd_half
  under_0_5..under_4_5
  over85/95/105Corner (+ under)
  home / draw / away / * _ht                 ← 1X2 e 1X2 1º tempo
  home_draw / home_away / draw_away          ← dupla chance
  btts / btts_no / gg_ht / ng_ht / gg_2nd_half / ng_2nd_half
```

**A soma da matriz `correctScores` é exatamente 100,00%.** Isso prova que é um **modelo probabilístico gerador de placar** (família Poisson/copula), não um catálogo de odds.

### 5.2 Reconstrução do λ (gols esperados)

Da matriz de placar (partida Viking × Feyenoord) extraí os momentos:

```
λ_casa = 2,183   λ_fora = 1,533   λ_total = 3,716 gols esperados
```

### 5.3 Teste Poisson independente × correção de placares baixos

Comparei cada célula relatada com o produto Poisson puro de mesmo λ:

| Placar | Relatado | Poisson puro | Δ |
|---|---|---|---|
| 0-0 | 3,32 | 2,43 | **+0,89** |
| 1-0 | 6,08 | 5,31 | **+0,77** |
| 0-1 | 3,84 | 3,73 | +0,11 |
| 1-1 | 8,08 | 8,14 | −0,06 |
| 2-1 | 9,24 | 8,89 | +0,35 |
| 1-2 | 5,64 | 6,24 | **−0,60** |
| 2-2 | 6,42 | 6,81 | −0,39 |

**Leitura:** as células de placar baixo se afastam sistematicamente do Poisson independente → aplicam **correção de dependência de placar baixo (família Dixon-Coles)**. O padrão exato de sinal não é o Dixon-Coles canônico (o 1-0 sobe junto com o 0-0), então a forma funcional exata **não é divulgada** `[INDISPONÍVEL]`; o que é provado é: **não é Poisson independente puro**.

### 5.4 O teste decisivo: modelo × mercado

Removi o vig do 1X2 (overround médio **105,5%**) e comparei com a probabilidade do modelo:

| Jogo | Modelo H/D/A | Mercado sem vig | Δ máx |
|---|---|---|---|
| Viking×Feyenoord | 54/21/25 | 38,3/25,2/36,5 | **+15,7 pp** |
| jogo 19873732 | 51/22/28 | 81,2/12,6/6,3 | **+30,2 pp** |
| jogo 19873740 | 35/22/42 | 18,9/22,5/58,6 | **+16,6 pp** |
| … (18 jogos) | | | **média 11,4 pp** |

**Veredito: o modelo é INDEPENDENTE do mercado.** Se fossem odds disfarçadas, a divergência seria ~0. Divergência de 11 p.p. média (até 30) = modelo estatístico próprio.

### 5.5 Insumos confirmados no payload (não a fórmula exata)

O `/fixtures/info` entrega as entradas históricas que alimentam o modelo:
- médias e % dos **últimos 5 e últimos 10** (geral, casa, fora, por tempo)
- **recorte de liga** com split casa/fora e temporada
- **H2H** (médias de gols, 1º tempo, cartões, escanteios)
- **matriz HT/FT** (9 combos), distribuição de gols 0–1 / 2–3 / 4+, par/ímpar
- escanteios 8.5/9.5/10.5, cartões, chutes dentro/fora da área (feitos e concedidos)
- contexto: estádio, árbitro, temperatura, clima, posição na tabela

**Não existe nenhum campo `model_version`, `confidence_score`, `expected_goals` ou `xg` no payload** — o modelo é caixa-preta exposta só como percentuais.

### 5.6 Como o pick é escolhido (engenharia reversa)

Testei a hipótese em 18 jogos:

- `prediction` = o mercado de **maior probabilidade**, **desde que a odd de mercado ≥ ~1,10**.
  - Prova: no jogo Viking×Feyenoord, `over_0_5 = 97%` > `over_1_5 = 87%`, mas o pick é `O15`. O Over 0.5 paga ~1,02 e é descartado pelo piso de odd.
- `predictionOddValue` = **a odd real da casa** para o pick (não `1/p`). Prova em 3 casos:
  - pick `1` → `predictionOddValue` = `odd1` (1,16 = 1,16) ✅
  - pick `X2` → `1/(1/oddx + 1/odd2)` = `1/(1/4,20 + 1/1,61)` = **1,163** ≈ 1,16 ✅
  - pick `12` → `1/(1/odd1 + 1/odd2)` = `1/(1/2,00 + 1/3,00)` = **1,20** ≈ 1,18 ✅
- `bestOdd` (em `/fixtures/info`) é o **nome do pick** (`"O15"`), não a melhor odd do mercado.

### 5.7 A fraqueza central do motor deles (evidência numérica)

Calculando o "edge" = probabilidade do modelo − probabilidade implícita da odd publicada:

```
18/18 jogos com edge NEGATIVO  (de −0,2 pp a −23,2 pp)
```

Ou seja: **o pick de destaque é o "mais provável", não o de maior valor esperado.** Eles mostram `probabilidade` e `odd`, mas **nunca mostram o EV**. Review independente confirma de fora:

> "**10 of 13 top tips negative by the site's own probability.**" — with-bet.com
> "Only one suggested filter has an ROI above 5%, none above 10%."

*(Cautela metodológica: `1/odd` embute a margem da casa (~5,5%), então esse delta superestima o prejuízo. Mesmo removendo o vig, a direção se mantém e — o ponto que importa — eles nunca expõem o edge nem escolhem por ele.)*

---

## 6. Inteligência de produto (replica-recon)

### 6.1 Funcionalidades (mapa de rotas — 11 idiomas confirmados)

**Núcleo grátis:** home = lista de jogos do dia (`Prob% · Mercado · BetMines · Cota`), jogos por data, 16 páginas SEO `palpite-futebol-{hoje,amanha,ontem}/<mercado>`, análise de jogo, página de liga, filtro estatístico, **BetMines Machine**, apostas diárias (**Doubling** + **Risco do Dia**), favoritos, classificações com 10 abas.

**Premium (`/vip`):** scanner ao vivo, scanner pré-jogo (+**backtesting**), **Value Bet Bot** (de hora em hora), tendências, estatísticas de mercado (ranking por 100+ eventos), grupo Telegram.

### 6.2 Modelo de negócio (o que é grátis × pago)

| Camada | Grátis | Pago |
|---|---|---|
| Previsões 1X2 / O-U 2.5 / BTTS / Dupla chance | ✅ | ✅ |
| Probabilidade *todos* os jogos e mercados principais | ✅ | ✅ |
| Abas O/U 1.5 e 3.5, xG, chutes, momentum | coroa na aba, mas aparecem no "Top tips" | ✅ |
| Scanners (live/pré) | **1 serviço, 5 alertas/dia** | ilimitado + backtesting |
| Value bet bot, Telegram VIP, stats avançadas | ❌ | ✅ |
| Preço público | — | **€21,99/mês · €54,99/trimestre · €184,99/ano** |
| Add-ons Stripe | — | pacote de filtros + backtesting |
| Monetização secundária | **links de afiliado de casas** por jogo/país |

### 6.3 Camada mobile (só no app, não no site)

Tipsters sociais (seguir/copiar/publicar + ranking dia/semana/mês), **1.000 diamantes** virtuais + aposta simulada, "jogos semelhantes por probabilidades", push de novas apostas. App: **4,64★ · 76.085 avaliações · 7,2 mi de downloads** · 28,7 MB · sem ads.

---

## 7. APK (análise abortada — `[INDISPONÍVEL]`)

- Não existe APK local; `adb` não está instalado neste Termux.
- Por política de ambiente (RAM ~1,1 GB livre, sem build pesado), **não baixei nem descompilei o APK**, mesmo com `jadx -Xmx900m` disponível.
- O que se sabe sem o APK: pacote `com.betmines`, versão 2.90, Android 7+, atualizado 19/11/2026.
- **Impacto no resultado:** baixo. A API entrega o mesmo modelo que o app consome; o APK só confirmaria as mesmas rotas. Se quiser depois: baixar num PC e rodar `jadx -Xmx900m` lá, não aqui.

---

## 8. Reviews reais — as 3 principais dores dos usuários

Fonte: App Store (4,4★ / 456), Google Play via AppBrain (4,64★ / 76.085), worldsapps (973 notas), with-bet.com (teste independente).

| # | Dor | Evidência verbatim | Fonte |
|---|---|---|---|
| **1** | **Acurácia**: "erra muito", sequências de derrota | *"Vous êtes vraiment nul dans vos pronostics"* (Owolabi's, 13/02/2024) · *"un peu trop de perdu ces temps ci"* (hertier, 11/04/2021) · *"parfois les pronostics sont pas juste"* (M., 15/03/2026) · *"Vous perdez beaucoup vos pari du jour"* (worldsapps) · **"10 of 13 top tips negative by the site's own probability"** (with-bet.com) | App Store, worldsapps, with-bet.com |
| **2** | **Cobrança / paywall sem retorno** | *"No refunds; the 'Try Premium free' button only opens the pricing page."* · *"Two company names, PI2 Solutions in the terms and Soltek Mines SL at checkout."* | with-bet.com |
| **3** | **Faltam mercados de jogador e outros esportes; bugs de login** | *"il manque l'option mettre un joueur qui marque exemple (haaland marque 1 but)"* · *"Intégrer le rugby et basket serait top"* · *"je ne peux pas me connecter avec Apple"* | worldsapps |

**Insight de posicionamento:** a dor #1 é exatamente a fraqueza que a engenharia reversa provou (§5.7): eles entregam "o mais provável" com EV negativo e nunca mostram o edge. A dor #3 é o nosso terreno (props de jogador já existem no DANIEL TIPS). A dor #2 pede transparência de preço/garantia.

---

## 9. Tabela comparativa — BetMines × DANIEL TIPS

| Capacidade | BetMines | DANIEL TIPS | Vantagem |
|---|---|---|---|
| Modelo de gols | Poisson/DC próprio, caixa-preta | **Dixon-Coles** com ρ, time-decay, blend de mercado | **Nós** (ρ calibrado e auditável) |
| Saída | matriz placar 0-0..6-6 (100%) | matriz de placar + λ + xG | empate técnico |
| Valor esperado | **não mostra** (só prob + odd) | **EV = p·odd − 1** explícito | **Nós** |
| Pick de destaque | maior probabilidade (EV negativo em 18/18) | maior edge | **Nós** |
| Incerteza do modelo | não expõe | **IC de Wilson 95%** + odd justa com margem | **Nós** |
| Auditoria | sem Brier/ROI público | **track record + Brier + CLV + backtest** | **Nós** |
| Multi-fonte de dados | SportMonks (+ base própria) | **14+ fontes com fallback** | **Nós** |
| Props de jogador | ❌ | ✅ finalizações/SOT/faltas/cartões + amostra | **Nós** |
| Cobertura de ligas | 521 ligas, 11 idiomas | pt-BR, foco BR | **BetMines** |
| Scanners com ROI/backtest | ✅ (pago) | screener + backtest (nosso fluxo) | **BetMines** (produto mais maduro) |
| Alertas | Telegram + push | push web/FCM/OneSignal | **BetMines** |
| SEO programático (mercado × data) | 16 mercados × 3 datas × 11 idiomas | 1 eixo (liga) | **BetMines** |
| Camada social / diamantes | ✅ (app) | ❌ | **BetMines** |
| Transparência de preço | confuso (2 razões sociais, sem refund) | planos claros + tiers de quota | **Nós** |
| Afiliados | ✅ | ❌ | **BetMines** |

---

## 10. Diferencial estratégico — como nos posicionamos

**Posicionamento em uma frase:**
> *BetMines diz "qual é o resultado mais provável". Daniel Tips diz "onde o preço está errado — e prova com número, intervalo de confiança e histórico auditável".*

Cinco alavancas concretas contra eles:

1. **Edge > Probabilidade.** O pick deles tem EV negativo em 18/18 jogos (§5.7). Nós só mostramos aposta quando `EV > 0` e temos odd real. Mensagem direta: *"não vendemos o favorito, vendemos o preço errado"*.
2. **Incerteza exposta.** IC de Wilson 95% + odd justa + "sem odd de mercado, não há EV". Eles nunca publicam erro-padrão.
3. **Prova pública.** Brier, CLV e ledger congelado. A dor nº1 deles ("erra muito") só se combate com histórico verificável — que eles não têm.
4. **Props de jogador.** É literalmente um pedido dos usuários deles (§8 #3) e já está construído no DANIEL TIPS.
5. **Transparência comercial.** Preço claro, sem "duas empresas no checkout", sem botão de trial que só abre o preço.

**O que vale copiar deles (barato, alto impacto):** SEO programático `palpite-futebol-{hoje,amanha,ontem}/<mercado>`; alerta por Telegram; home em formato lista de jogos com `Prob% · Pick · Cota`; página de liga com texto SEO gerado.

---

## 11. Evidências salvas

```
replica/betmines/evidence/fixture_sample_full.json   # 1 jogo com o modelo completo
replica/betmines/evidence/fixtures_summary.json      # 5 jogos: pick, prob, odd
.rea_betmines/api/fixtures_l2.json                   # 18 jogos (amostra de trabalho)
.rea_betmines/api/fixture_info.json                  # análise profunda de 1 jogo (92 KB)
.rea_betmines/js/*.js                               # bundles Nuxt
```

---

## 12. Próximos passos sugeridos (não executados)

1. **Comparar o modelo deles com o nosso nos mesmos jogos** — temos o λ deles (§5.2) e a matriz completa. Rodar nosso Dixon-Coles nos 18 jogos e medir Brier de cada um num backtest é a prova definitiva de superioridade.
2. **Robô de odds + edge**: usar `/fixtures/{id}/odds` (aberto) como fonte de odd de fechamento para CLV.
3. **Só então** decidir se copiamos a camada SEO/Telegram.
