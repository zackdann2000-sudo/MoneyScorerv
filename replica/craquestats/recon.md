# Recon — CraqStats (craquestats.com.br)

Clean-room: só superfície pública — HTML entregue pelo servidor, bundle JS compilado, arquivos
públicos (`robots.txt`, `sitemap.xml`, `manifest.webmanifest`, `/locales/*.json`), GET sem
credencial na API e o que a empresa publica sobre si. **Nenhum** login, cadastro, checkout ou
escrita no alvo. Recon de 2026-12-10.

> Existe um recon anterior deste alvo em `replica/craque_stats/recon.md` (2026-11-24).
> Este documento é independente e atualiza três pontos que mudaram: o bundle
> (`index-DqOu9fbY.js` → **`index-DF5oVPEm.js`**), o catálogo de planos (hoje **só mensal** na
> API) e os gateways de pagamento (**Asaas + RBT Pay** entraram; Pagar.me e Vindi aparecem como
> `provider` no plano).

---

## 1. O que o produto é

**Terminal de estatística de futebol** — screener de frequência histórica + ficha de dados de
jogador/time/liga/árbitro. Não é casa de aposta, não é palpite, **não tem modelo preditivo**.

Nas palavras do site: "Set up your Telegram with our Bot and start receiving statistics and
updates automatically via Telegram"; "Subscribe to the premium plan and get access to all site
features". O nome do produto no i18n é sempre "Craque Stats" (`craque stats` na boca do afiliado).

Posicionamento real, deduzido do produto: **"o dado que a planilha não te dá"**. Vende
velocidade e cobertura, não probabilidade.

## 2. Stack, infra e transporte (evidência)

| Camada | Achado | Evidência |
|---|---|---|
| Frontend | **SPA React 18.3.1 + Vite**, Tailwind v4 + shadcn/Radix, i18next | `index-DF5oVPEm.js` **1,82 MB**, marker `"18.3.1"` + `__vite__mapDeps`; 18 chunks lazy (`plans`, `team`, `league`, `adminPage`…) |
| Renderização | **Zero SSR** — `<div id="root">` vazio no HTML | `curl /` = 907 B; **`/qualquer-coisa` devolve os mesmos 907 B** (catch-all do SPA) |
| API | **`api.craquestats.com.br`** — host separado, CORS `*` com credentials | `Hx = "https://api.craquestats.com.br"` no bundle |
| Backend | Respostas em envelope `{data, message, status_code}`; `/api/plansv2` sem cache (`cf-cache-status: BYPASS`) | headers + payloads |
| Borda | **Cloudflare** (A `172.67.191.182`, `104.21.51.239`; NS `eugene/sonia.ns.cloudflare.com`) | Web Check `/dns` |
| TLS | **Google Trust Services WE1**, ECDSA P-256, válido 03/11/2026 → 02/02/2027, SAN `craquestats.com.br` + `e.craquestats.com.br` | Web Check `/ssl` |
| E-mail | **Hostinger** (`mx1/mx2.hostinger.com`), SPF Hostinger, Brevo code, verificação Google Search Console | TXT/MX do DNS |
| Observabilidade | **PostHog** (chave pública `phc_faeGpqiDiuSNikdNekCBfEW5q7zRWhTaLeOj9Y6WiT2`) + **Sentry** (`o4508700977397760.ingest.us.sentry.io`) | bundle |
| PWA | `manifest.webmanifest` + `registerSW.js` (vite-plugin-pwa) | HTML |
| i18n | **3 idiomas**: `pt` (50 grupos, ~600 chaves), `en`, `es` — todos 200 | `/locales/{pt,en,es}.json` |
| Pagamento | `asaas_*`, `rbt_pay_*`, `verify_paypal`; `provider` no plano: `pagarme_v5`, `vindi`, `paypal` | bundle + `/api/plansv2` |
| Dados | **SportMonks** — imagens e IDs de fixture no mesmo formato do concorrente PackBall | `cdn.sportmonks.com/images/countries/png/short/*.png` |

## 3. O achado central: o free tier serve **dado sintético**

O bundle escolhe a fonte de dados por uma única expressão:

```js
xc(["/api/props_finder", "/not_premium_endpoints/finder_result.json"], params, cb)
// premium  → e[0]  (API real)
// free     → e[1]  (JSON estático servido do próprio domínio)
```

Isso aparece **11 vezes**, cobrindo as telas de screener, stats de jogador e stats de partida.
Consequência que ninguém no site diz em voz alta: **quem não paga não vê dado defasado nem dado
parcial — vê dado de amostra**, com nomes e números fixos (`Craig Gordon`, `Hearts`,
`hit_rate 0.3333` em 17 linhas). O arquivo é público e continua no ar hoje:

| arquivo | conteúdo |
|---|---|
| `/not_premium_endpoints/finder_result.json` | 17 linhas do screener (contrato da tabela) |
| `/not_premium_endpoints/player_info.json` | 10 fixtures + elenco |
| `/not_premium_endpoints/player_stats.json` | stats por fixture (`GOALS_CONCEDED`, `MINUTES_PLAYED`) |
| `/not_premium_endpoints/league_stats.json` | 2 fixtures, casa/fora, 6 métricas |
| `/not_premium_endpoints/season_by_team_id.json` | temporadas do time |

Vale como escolha de engenharia (demo navegável sem backend) e é vendável como "teste grátis
sem cartão" — mas é **copy silenciosa**: o front não rotula os números como exemplo.

## 4. Mapa de APIs — 41 endpoints

Todas em `https://api.craquestats.com.br`. Envelope de erro igual em toda a API.

| método | endpoint | função | auth |
|---|---|---|---|
| GET | **`/api/plansv2`** | catálogo de planos com preço, moeda, features, gateway | **público** ✅ |
| GET | **`/api/super_odds`** | 314 odds turbinadas (original vs boosted) | **público** ✅ |
| GET | `/api/fixture_info_by_date?start_ts&end_ts` | agenda do dia (49 fixtures, 281 KB) | **público** ✅ |
| GET | `/api/fixture_info_by_id?id=` | ficha da partida com escalação | **público** ✅ |
| GET | **`/api/bot_filters`** | **catálogo dos 13 filtros do bot** (`stat`, `at_least`, `in_last`, `hit_rate`) | **público** ✅ |
| GET | **`/api/bypass_teams`** | lista de times liberados ("times gratuitos do dia") | **público** ✅ |
| GET | `/api/country`, `/api/countries` | país do visitante + 250 países com bandeira | público |
| GET | **`/api/props_finder`** (POST real) | **o screener** — coração do produto | 401 |
| GET | `/api/fixture_statistics?fixture_ids&current_half` | stats por tempo (full/1st/2nd) | 401 |
| GET | `/api/player_stats_by_fixture_ids` | stats de jogador por jogo | 401 |
| GET | `/api/last_fixtures_head_to_head` | H2H | 401 |
| GET | `/api/player_by_id`, `season_by_player_id`, `fixture_info_by_player_id` | jogador | 401 |
| GET | `/api/team_by_id`, `next_games_by_team`, `fixture_info_by_team`, `season_by_team_id` | time | 401 |
| GET | `/api/referee_by_id`, `season_by_referee_id`, `fixture_info_by_referee` | **árbitro** | 401 |
| GET | `/api/league_by_seasons_ids`, `leagues_by_dates` | ligas/temporadas | 401 |
| GET/POST | `/api/telegram/connect` → `{token}`; `/api/telegram/user` | conexão do bot | 401 |
| GET | `/api/att_favorite_target`, `get_favorite_target` | favoritos | 401 |
| GET | `/api/affiliate_dashboard`, `rbt_pay_affiliate_info` | afiliado | 401 |
| POST | `/api/rbt_pay_create_order`, `rbt_pay_create_session`, `asaas_create_order`, `asaas_create_subscription`, `asaas_cancel_subscription`, `verify_paypal` | cobrança | 401 |
| POST | `/api/checkout` + `/api/cep` + cupom | checkout BR | login |
| — | `/api/consent`, `/api/product_tours`, `/api/surveys`, `/api/web_experiments`, `/api/early_access_features` | **PostHog** (consentimento, tours, survey, flags) | público |
| GET | `/api/logged_user` | sessão (`{"logged":false}` sem cookie) | público |
| POST | `/api/logout` | encerra sessão | login |

## 5. O "modelo" — e o que ele não é

Busca no bundle inteiro (1,82 MB, beautificado em 86.204 linhas):

| termo | ocorrências | leitura |
|---|---|---|
| `poisson` / `Poisson` | **0** | sem modelo de gols |
| `dixon` | **0** | sem ajuste de placar baixo |
| `elo` (força de time) | **0** | as 133 ocorrências são de minificados (`below`, `development`) |
| `expected_goals` / `xg` | **0 reais** | `xg` é só classe minificada de data/calendário |
| `predict` / `model` | **0** | produto não promete previsão |
| `api_key` / `secret` | **0** | nenhum segredo de provedor no front |

**O que existe no lugar é uma régua de frequência**, e ela está publicada de graça em
`/api/bot_filters`. São **13 filtros**, todos com a mesma forma:

| tipo | estatística | piso | janela | taxa |
|---|---|---|---|---|
| player | Shots | ≥2 | últimos 5 | 80% |
| player | Shots on target | ≥1 | últimos 5 | 80% |
| player | Goals | ≥1 | últimos 5 | 80% |
| player | Assists | ≥1 | últimos 5 | 80% |
| player | Tackles | ≥2 | últimos 5 | 80% |
| player | Fouls committed | ≥2 | últimos 5 | 80% |
| player | Fouls drawn | ≥2 | últimos 5 | 80% |
| team | Shots | ≥7 | últimos 5 | 80% |
| team | Shots on target | ≥3 | últimos 5 | 80% |
| team | Corners | ≥2 | últimos 5 | 80% |
| team | Goals | ≥1 | últimos 5 | 80% |
| team | Fouls | ≥2 | últimos 5 | 80% |
| team | Yellow cards | ≥1 | últimos 5 | 80% |

O screener (`props_finder`) devolve `average`, `average_p90`, `total`, `hit_rate` e `form[]`
por jogador. Ou seja: **a "estratégia" deles é `contagem / N`**, com uma janela e um piso
escolhidos pelo usuário. Não há probabilidade do evento, não há odd, não há EV, não há
intervalo de confiança. `hit_rate 0.8` num histórico de 5 jogos tem n=5 — ruído puro acima de
±20 pontos percentuais.

## 6. O bot do Telegram (a integração é a isca, não o produto)

Mecânica, do código:

1. `POST /api/telegram/connect` devolve `{token}`.
2. O front monta `https://t.me/<bot>?start=<token>` e abre.
3. O bot amarra o `chat_id` à conta; `GET /api/telegram/user` confirma
   (`telegram_configured`) e lista `user_filters`.
4. O usuário escolhe entre os 13 presets. **Free = 1 filtro; Premium = ilimitado**
   (`if (!premium && !filtro && selecionados.length >= 1) → paywall`).
5. A cada rodada o screener reavalia e entrega os nomes que continuam batendo.

Copy do paywall, literal: "Sua conta não é Premium. Usuários Premium podem selecionar mais de
1 filtro" e "Desbloqueie filtros ilimitados 👑".

## 7. Modelo de negócio

| Item | Achado |
|---|---|
| Modelo | **Freemium por assinatura mensal** + afiliados + cross-sell |
| Preço (API pública, `plansv2`) | **R$ 49,90/mês** (`pagarme_v5`, `vindi`) · **€ 7,99/mês** (`paypal`) |
| Ciclos ativos na API | **somente 30 dias** — o i18n ainda tem "Anual / Economize / Recomendado", mas a API não devolve plano anual |
| Features vendidas | `1month, PlayerStats, PlayerSearch, LeagueData, GameCalendar` → "Mais de 30 estatísticas individuais", "Busca personalizada", "+100 ligas", "Calendário diário" |
| Free tier | Times gratuitos do dia (`/api/bypass_teams`: Arsenal, Real Madrid) + **dados de amostra** no screener |
| Pagamento | Asaas, RBT Pay ("RobôTip Pay", gateway irmão), PayPal; **PIX com QR + cartão**; cupom |
| Afiliação | programa próprio com painel, comissão e saque |
| Cross-sell | banner **RobôTip** com cupom exclusivo (`robotip.com.br/?a=avbets`, `coupon=E0A33`) — mesma origem dos fundadores |
| Parceria de mídia | **Super Odds só do provedor F12** (314 itens, link de afiliado `wlf12bet.adsrv...`) — a "odd turbinada" é monetizada por CPA, não por assinatura |
| Escala publicada (LinkedIn do co-fundador) | **30.473 contas**, **4.732 pagantes**, 162.000+ jogadores, 323.000+ fixtures, 136 ligas |

**Custo de aquisição:** o sitemap mostra a estratégia. 1.464 URLs, `lastmod` diário:

| tipo de página | qtd | por quê |
|---|---|---|
| `/player/:id` | **1.031** | cauda longa de nome de jogador — o ativo de SEO |
| `/super-odds/*` | **234** (+2 do índice) | páginas de odd turbinada com CTA de afiliado |
| `/team/:id` | 98 | busca de time |
| `/game/:id` | 49 | jogo do dia (renova todo dia) |
| `/referee/:id` | 41 | nicho de cartões |
| `/league/:id` | 8 | temporada |
| `/schedule` | 1 | hub |

Ou seja: **1.031 páginas de jogador são o motor orgânico**, e as 236 de super odds são o
monetizador. O Telegram é a retenção — não o SEO.

## 8. Dores dos usuários (o que existe e o que não existe)

**Não encontrei reclamação pública contra a CraqStats.** Busquei Reclame Aqui (empresa não
cadastrada com esse nome), Trustpilot, Reddit e menções em português: o que aparece é
divulgação de afiliado (vídeo "MELHOR PLATAFORMA DE ANÁLISES… CRAQUE STATS", 2,9 mil views) e
o próprio site. Registro isso como **lacuna de evidência**, não como "não há insatisfação":
com 4.732 pagantes, o silêncio é mais provável que seja ausência de coleta do que ausência de
problema.

O que existe de verificável são **atritos estruturais do produto**, com a fonte ao lado:

| # | Atrito | Evidência |
|---|---|---|
| 1 | **Dado de amostra apresentado sem rótulo** — o free tier não avisa que o número é exemplo | 11 chamadas com fallback para `/not_premium_endpoints/*.json` |
| 2 | **Paywall dentro da automação** — "1 filtro" no bot é a menor cota do mercado de screener | `telegram_bot_10`: "Sua conta não é Premium…" |
| 3 | **Nenhuma probabilidade, só frequência** — `hit_rate` com janela de 3/5/10 jogos e sem IC; n=5 decide o que o usuário aposta | `/api/bot_filters` (todas as linhas `in_last: 5`) |
| 4 | **Só mensal** na API enquanto a UI promete "Anual / Economize" | `plansv2` devolve apenas `days: 30` |
| 5 | **Cancele-e-perca** — "A partir do cancelamento, você não terá mais acesso completo" | `cancel_subs_modal_2` |
| 6 | **Cross-sell com cupom de outro produto no meio da ferramenta** | banner RobôTip com `coupon=E0A33` |
| 7 | **Super Odds de um único provedor** (F12) — "comparação de odds" que é um link de afiliado | 314/314 itens `provider: "F12"` |

## 9. Tabela comparativa — CraqStats × GREENSCORE

| Dimensão | **CraqStats** | **GREENSCORE** | Vantagem |
|---|---|---|---|
| Natureza | terminal de dados (screener + fichas) | **motor preditivo** (Poisson + Dixon-Coles ρ = −0,06) | **Nós** |
| Saída por jogo | nenhuma probabilidade | probabilidade 1X2/OU/props com λ aberto | **Nós** |
| Como decide | `contagem ≥ piso` em N jogos → `hit_rate` | probabilidade calibrada + **EV vs Pinnacle** | **Nós** |
| Odds | **só um provedor** (F12), via link de afiliado | **Pinnacle como âncora única**, sem fallback | **Nós** |
| Intervalo de confiança | ausente (n=5 decide) | **Wilson** + aviso de amostra pequena + TRUST 0–10 | **Nós** |
| Prova de resultado | nenhuma (sem track record do screener) | **Track Record público** congelado antes do apito | **Nós** |
| "Confira a conta" | não existe | passo a passo refazível | **Nós** |
| Player props | **forte**: 30+ métricas por jogador, P90, split 1º/2º tempo | props com linha e EV | **Eles (amplitude) / nós (preço)** |
| Split 1º/2º tempo | em toda estatística (`current_half`) | parcial | **Eles** |
| Árbitros | módulo completo (média de cartões/faltas/pênaltis) | `/arbitros` | empate |
| Screener salvo + bot Telegram | **13 presets, entrega diária, 1 filtro grátis** | alertas push/PWA | **Eles (canal)** |
| Super Odds | 314 odds turbinadas de 1 casa | não temos | **Eles** |
| SEO | **1.464 URLs**, 1.031 de jogador | 59 páginas | **Eles** |
| Free tier honesto | **dado sintético sem rótulo** | 24 h completas + 1 análise/dia, sem cartão | **Nós** |
| Preço | R$ 49,90/mês | R$ 0 nesta fase (24 h + 1/dia) | **Nós** |
| Escala declarada | 30.473 contas / 4.732 pagantes | sem número público | **Eles** |

## 10. Diferencial estratégico

Eles são **a planilha mais rápida do mercado**. Nós somos **o preço**. E o mercado brasileiro
de "análise para aposta" passou os últimos dois anos comprando planilha achando que comprava
modelo — é exatamente esse mal-entendido que o nosso material ataca.

Três frases que a evidência sustenta:

1. **"`hit_rate` de 80% em 5 jogos é uma contagem, não uma probabilidade. Com n=5, o intervalo
   de confiança é enorme — e ninguém te mostra o intervalo."**
2. **"Comparar odds com uma casa só não é comparar odds. É abrir o link de afiliado dela."**
3. **"Modelo diz o preço justo. Planilha diz o que já aconteceu. Se o seu site não tem λ, ele
   não tem preço — tem histórico."**

Vetores concretos, por custo/impacto:

| Vetor | Por quê (evidência) | Como |
|---|---|---|
| **Free tier honesto** | eles servem JSON de amostra sem rótulo | nós já damos 24 h reais + 1 análise/dia; dizer isso em toda peça |
| **IC de Wilson no histórico** | todo `hit_rate` deles é n=3/5/10 | selo de amostra em **todo** número derivado |
| **Pinnacle vs F12** | 314/314 super odds são de uma casa só | comparativo "odd âncora vs link de afiliado" |
| **Props de jogador com EV** | eles têm amplitude de métrica, não preço | props com linha + EV + "Confira a conta" |
| **Página de jogador com probabilidade** | 1.031 páginas de jogador deles sem nenhum número preditivo | gerar páginas de jogador com prop e EV indexáveis |
| **Contra o "1 filtro grátis"** | cota mínima no bot deles | alertas sem limite de filtro |

Não vale copiar agora: módulo de árbitros (temos), Super Odds (exige feed de casa),
afiliados/gateways BR (infra própria), curso em vídeo.

## 11. Limites deste recon

- Nada autenticado: **não vi um único payload real** de `props_finder`, `fixture_statistics`
  ou `player_stats_by_fixture_ids` (todos 401). O contrato vem das amostras públicas, que são
  sintéticas.
- Preço anual: a UI promete, a API não entrega. Não sei se está pausado ou se depende de
  país/cupom.
- Não abri `adminPanel`/`affiliate-dashboard` (chunks públicos existem, rotas são privadas).
- Não há app nas lojas identificado; é PWA.
- Não coletei o histórico de conversas dos grupos de Telegram citados por afiliados.

## 12. Apêndice — fix iOS (`browserslist`) e o cache do PWA

> Aplicado no mesmo dia deste recon, em `package.json` (não é sobre o CraqStats).

**O que mudou** — `package.json` ganhou:

```json
"browserslist": ["defaults", "safari >= 15", "ios_saf >= 15"]
```

`ios_saf >= 15` foi incluído porque `safari >= 15` sozinho cobre só o Safari do macOS no
browserslist — sem ele, o iPhone continuaria fora do alvo. Resolução verificada:
**99 navegadores**, incluindo `ios_saf 15.0-15.1` e `safari 15`.

**Limite honesto da correção:** browserslist faz o SWC **transpilar sintaxe**; ele **não**
instala polyfill de API nativa. Rodei a varredura: `Array.prototype.toSorted`, `Object.groupBy`,
`Promise.withResolvers`, `structuredClone` → **0 ocorrências** em `src/`. Os dois pontos que
podiam doer já estão cobertos: `crypto.randomUUID` tem fallback em `src/lib/deviceId.ts`, e
`Promise.allSettled` existe desde iOS 12.

### Antes de testar no iPhone: limpar cache / reinstalar o PWA

O service worker (`public/sw.js`) guarda em cache **nome fixo** `gs-pwa-v3` e, no `activate`,
**só apaga caches com nome diferente** — ou seja, um bundle novo não invalida o cache antigo
por conta própria. Para testar o fix:

1. **iPhone → Ajustes → Safari → Avançado → Dados de sites → Remover todos os dados**
   (ou, mais cirúrgico: Ajustes → Safari → Avançado → Dados de sites → buscar `craque`/o domínio → deslizar para excluir).
2. Se o app estiver **instalado na tela de início**: apagar o ícone e reinstalar. O PWA tem
   cache próprio e não compartilha com a aba do Safari.
3. Reabrir em **aba anônima** primeiro: se funcionar lá e não na normal, é cache, não é código.
4. No desktop, para conferir o build: DevTools → Application → Service Workers →
   *Update on reload* + *Bypass for network* antes de recarregar.

Nota: o HTML é **network-first** no `sw.js` (comentário na linha 95), então a página nova chega;
o risco real são os assets com hash antigo em cache e o shell pré-cacheado (`GS_SHELL`).
Se quiser invalidação forçada em produção, suba `GS_CACHE` para `gs-pwa-v4` — o `activate` já
apaga as versões antigas.

## 13. Reprodutibilidade

```bash
curl -s https://craquestats.com.br/                       # casca SPA: 907 B, idêntica em toda rota
curl -s https://craquestats.com.br/assets/index-DF5oVPEm.js | js-beautify > index.pretty.js
curl -s https://craquestats.com.br/locales/pt.json         # 50 grupos de i18n
curl -s https://api.craquestats.com.br/api/plansv2         # preços (público)
curl -s https://api.craquestats.com.br/api/bot_filters     # os 13 filtros do bot (público)
curl -s https://api.craquestats.com.br/api/super_odds      # 314 odds, provedor F12
curl -s -o /dev/null -w '%{http_code}\n' \
  https://api.craquestats.com.br/api/props_finder          # 401 — o screener real
```
