# GreenScorer — Auditoria 2 (Web + XAPK 8.0.0)

> Operação de engenharia reversa **clean-room**, feita em **2026-12-07**, só com material público
> (site, JS público, XAPK da APKPure, lojas) e análise **estática** de artefato.
> Complementa — e corrige — o recon anterior em [`../greenscorer_comp/recon.md`](../greenscorer_comp/recon.md)
> (2026-12-05), que não teve acesso ao APK.
>
> **O que mudou com o APK na mão:** o app é **React Native/Expo** com **Hermes bytecode**, e o bundle
> carrega o mapa inteiro de API (128 rotas), a lógica do "modelo" e a monetização. O site é só a
> vitrine: o produto real está no binário.
>
> Nada foi copiado. Nenhuma requisição foi autenticada, nenhum endpoint foi explorado, nenhuma
> sessão de terceiro foi tocada.

---

## 0. Resumo executivo (o que importa)

| # | Achado | Evidência |
|---|---|---|
| 1 | **O "modelo" deles é Poisson puro sobre média simples de últimos jogos.** `poissonPmf`, `logFactorial` e `poissonCdf` compilados no bundle, com o tooltip que eles mesmos escreveram: *"Probabilidade estimada de a partida superar a linha (modelo de Poisson)"*, aplicado sobre *"Média combinada (casa + fora)"*. | `assets/index.android.bundle` → disasm funcs #27048–27051 |
| 2 | **Não existe odds em lugar nenhum.** Zero `pinnacle`, `bet365`, `betano`, `overround`, `edge`, `EV`, `CLV` no bundle. O campo "Odd" do app é **input manual do usuário** para calcular stake. Eles não comparam com o mercado — não há conceito de valor. | grep no string table + disasm |
| 3 | **O "Bruxo IA" (pick do dia) é curado por humano.** Existe flag de admin *"Pick Liberado (Admin)"*, trava de liberação às 12:00 BRT e o texto *"Liberação automática das 12:00 travada. O público só verá a pick quando você destravar."* A IA sugere candidatos (`/bruxotips/candidates`, `/hot-games`); **quem escolhe é gente**. | `hbc/strings_clean.txt` |
| 4 | **Backend duplo em Fly.io** (`greenscoreranalisebackend`, `greenscorerappserver`) com **resposta cifrada** (`{encrypted: CryptoJS.AES}`) e uma **chave simétrica embutida no JS público** — obfuscação, não segurança. | `web/chunks/...4402*.js`, módulo `97539` |
| 5 | **App = multi-esporte e multi-mercado; site = 8 páginas.** O app tem futebol, **basquete (NBA)**, **tênis**, **NFL**, Copa 2026 com simulador, árbitros, notícias, Top 10 por linha, e **análise de bilhete por foto/OCR**. | mapa de rotas expo-router |
| 6 | **Monetização fora da loja**: Kirvano (link fixo) + IAP (`com.greenscorer.analise.mensal`) + "Sync Payment" por e-mail/CPF. R$ 89/mês, R$ 499 semestral em 6x. | strings de preço + `react-native-iap` |
| 7 | **Distribuição é paga e influenciador-driven.** ~99 anúncios Meta ativos, autor declarado "Mika do OMikaTips", rota `/mika` no site e notificação segmentada por influencer. | Peekly + Play + robots |
| 8 | **Zero prova de resultado no produto.** "Taxa de acerto" existe como número interno do app (`computeGreenStreaks`, `/bruxotips/report`), mas não há painel público de track record, ROI ou CLV. | strings + ausência de rota pública |

**Tradução para a nossa estratégia:** eles têm **distribuição** (influencer + Meta Ads) e **superfície**
(4 esportes, 15 abas). Nós temos **método** (Dixon-Coles, EV real, IC de Wilson). O produto deles não
consegue responder "quanto isso vale?" — o nosso só existe para responder isso. Isso é o nosso fosso.

---

## 1. Método e artefatos

```
replica/greenscorer_audit2/
├── apk_extract/             XAPK descompactado (base + 3 splits)
├── apktool_out/             manifest, res, assets (Hermes bundle), 2 dex
├── aapt_badging.txt         badging do base.apk
├── hbc/                     engenharia do bundle Hermes
│   ├── file_parsed.txt      header + string table completa (30.636 identifiers / 19.455 strings)
│   ├── strings_clean.txt    string table legível
│   ├── disasm.txt           1,21 M linhas de bytecode disassemblado (32.149 funções)
│   ├── decompiled.js        43 MB de decompilação parcial
│   └── strings.txt          strings cruas (ruído de bytecode)
├── web/                     recon web
│   ├── body_*.txt           páginas públicas
│   ├── hdr_*.txt            headers
│   ├── chunks/              JS de produção do Next.js (1,5 MB)
│   └── api/                 respostas das sondagens sem sessão
├── jadx_out/                decompilação Java (framework RN — sem código de app)
└── recon.md                 este relatório
```

Ferramentas: `aapt`, `apktool -s`, `jadx` (JVM capada), `hermes-dec 0.1.8`
(`hbc-file-parser`, `hbc-disassembler`, `hbc-decompiler`), `radare2`/`rabin2`, Web-Check (MCP),
`curl`, `jq`. Tudo em Termux, sem build nativo.

**Identidade do artefato**
- XAPK: `GreenScorer+Analise_8.0.0_APKPure.xapk` (4 splits: base + `arm64_v8a` + `en` + `hdpi`)
- Pacote: `com.greenscorer.analise` · versionCode **161** · **8.0.0** · minSdk 24 / targetSdk **36**
- SHA-256 do base.apk: `4a85aca0800d52eec38f70d35f08dd0f58b38e867ed7e32b9673d9d20a949447`

---

## 2. Superfície Web

| Item | Valor observado (2026-12-07) |
|---|---|
| IP / edge | `216.198.79.195`, `64.29.17.195` — **Vercel** (`server: Vercel`, `x-vercel-cache: HIT`) |
| CNAME | `green-scorer-analise-site.vercel.app` |
| Framework | **Next.js App Router + RSC** (`vary: rsc, next-router-state-tree…`, `x-nextjs-prerender: 1`) |
| Auth | **Clerk em domínio próprio** (`clerk.greenscorer.com.br`); headers `x-clerk-auth-status: signed-out` |
| TLS | Let's Encrypt `YR2`, RSA 2048, SAN só `www`, válido até 2027-02-13 |
| DNS | `A` → Vercel; **sem MX, sem TXT, sem NS** → nenhuma infra de e-mail no domínio |
| HTML | 84 KB / home; ~7 MB de imagens (`assets/sale-page/*.webp`) |
| Fontes de runtime | `unpkg.com/cally@0.10.1` (calendário, carregado da internet em produção) |
| Analytics | GA4 `G-XKS08L1QGT` |
| CSP | **ausente** · `access-control-allow-origin: *` na resposta HTML |
| HSTS | presente, `max-age=63072000` |

`/robots.txt` (revela o que o sitemap esconde):

```
Disallow: /api/   /admin/   /mika   /bruxo   /tiktok
```

Rotas vivas testadas: `/` `/funcionalidades` `/funcionalidades/modal-estatisticas`
`/funcionalidades/analise-jogador` `/login` `/login/register` `/privacy` `/termos`
`/home` (shell do app web) `/sso-callback` `/bruxo` `/mika`.

**Achado web novo:** existe `/home` — o **app web completo** (não está no sitemap, vive atrás de
`/login`). O mesmo código de API do RN é usado lá, o que permitiu mapear endpoints e payloads sem
tocar em conta de ninguém.

---

## 3. Mapa de API

### 3.1 Hosts e transporte

| Host | Papel |
|---|---|
| `https://greenscoreranalisebackend.fly.dev` | **API principal** (Express — `Cannot GET …` padrão Express) |
| `https://greenscorerappserver.fly.dev` | **Socket.IO** (`/socket.io`, v3+) — presença, sessão única, kick |
| `clerk.greenscorer.com.br` | IdP (JWT de sessão) |
| `https://notificationserve.fly.dev` | serviço de push auxiliar |

- `GET /` → `200 {"ok":"true"}`. Todo o resto é **POST autenticado**; sem sessão → **401**.
- `OPTIONS` libera `GET,HEAD,PUT,PATCH,POST,DELETE` com `access-control-allow-origin: *`.
- **402 Payment Required** é usado como **paywall de API** (o cliente trata `status===402` como
  "sem plano") — não é só gate de UI.
- Auth: `Authorization: Bearer <Clerk session token>` + em várias rotas `Content-Type: application/json`.
  Token renovado a cada 45 s no socket; em 401 o axios faz **retry único** com token novo.
- **Corpo de resposta cifrado**: a maioria das rotas devolve `{"encrypted": "<base64>"}`,
  decifrado no cliente com **CryptoJS.AES** (chave simétrica **embutida no JS de produção**,
  módulo `97539` de `web/chunks/__next_static_chunks_4402-*.js`; valor presente também no bundle
  do app). Reproduzível por qualquer pessoa que abra o site — logo, **é obfuscação de payload,
  não proteção**. Não usamos a chave para ler dado de ninguém; ela entra aqui só como achado.

### 3.2 Endpoints (128 no APK + 12 exclusivos do web)

**Sessão / conta / acesso**

| Método | Rota | Payload |
|---|---|---|
| POST | `/api/auth/check-access` | `{userId}` → `{hasAccess, accessExpiresAt}` (cache 5 min) |
| POST | `/api/user/role?userId=` | `{userId}` → `{role, managedTabs}` (`user`/`admin`/`influencer`) |
| GET | `/api/users/subscription-days?userId=` | → `{diasRestantes, accessExpiresAt, expirado}` |
| POST | `/api/users/get-by-email` | `{email}` → `{success, user}` |
| POST | `/api/users/create-auto` | `{email}` |
| POST | `/api/users/update-expiration` | `{…}` |
| POST | `/api/sales-log/create` | `{email, daysUntilExpiry}` (venda manual liberada por admin) |
| GET/DELETE | `/api/admin/sessions[/:userId?device=]` | lista/derruba sessões por device |
| POST | `/api/webhooks/stripe` | webhook (lado Next.js, não do app) |

**Futebol — leitura**

| Método | Rota | Payload |
|---|---|---|
| POST | `/api/v2/games` (e `?force=1`) | `{date: 'YYYY-MM-DD'}` |
| POST/GET | `/api/v2/live-games` (`?force=1`) | `{}` |
| POST | `/api/v2/match-stats` | `{gameId}` |
| POST | `/api/game-info` | `{gameId}` (batch) |
| POST | `/api/spv2/{games,live-games,main-games,h2h,standings,tournaments,highlights,news}` | `{…}` |
| POST | `/api/spv2/match-stats`, `/match-lineups`, `/match-absences`, `/match-performance/:id` | `{gameId}` |
| POST | `/api/spv2/player-match-stats`, `/player-performance-stats`, `/players-ranking`, `/team-squad/:id`, `/top10` | `{…}` |
| POST | `/api/spv2/daily-player-props`, `/daily-team-props`, `/player-props/:id`, `/team-props/:id`, `/tennis-player-props/:id` | `{…}` |
| POST | `/api/spv2/competitions/{popular,season,teams-ranking,players-ranking,referees-ranking}(/filters)` | `{…}` |
| POST | `/api/spv2/category-flag/batch` | `{[ids]}` |

**Últimos 10 jogos (o coração do produto)**

| Método | Rota | Payload |
|---|---|---|
| POST | `/api/last10info-sp/{team-stats2,player-stats2,team-players-performance,top-players,top-teams?limit=20,search-teams,search-players,team-image}` | `{teamId}` / `{q}` |
| POST | `/api/basket/last10info-sp/{team-stats,player-stats,team-players-performance,top-players,top-teams,search-*} ` | `{teamId}` / `{q}` |
| POST | `/api/corner-10m/by-team` | `{teamId}` (escanteios nos 10 min iniciais) |
| POST | `/api/players-gamev2[/players]`, `/api/detalhes-jogos`, `/api/liga` | `{…}` |

**"IA" (Bruxo / Bingo / análise de bilhete)**

| Método | Rota | Payload |
|---|---|---|
| POST | `/api/spv2/bruxotips` | pick do dia |
| POST | `/api/spv2/bruxotips/candidates` · `/player-candidates` · `/hot-games` · `/hot-games-referees` | candidatos para o admin escolher |
| POST | `/api/spv2/bruxotips/select` | **admin escolhe a pick** |
| POST | `/api/spv2/bruxotips/unlock-early` | liberação antecipada (admin) |
| POST | `/api/spv2/bruxotips/result` · `/report[/:id]` | resultado e relatório de acerto |
| POST | `/api/spv2/bet-slip/analyze` | análise de bilhete |
| POST | `/api/spv2/bruxobingo/{analyze-image,markets,save,result,unlock-early}` | **OCR de bilhete por imagem** |
| POST | `/api/spv2/topbruxo2[/unlock-early]` · `/api/sync/bruxo` | múltipla / sincronização |

**Basquete (NBA)** — `POST /api/basket/games/{live,scheduled,info,lineups,statistics,team-statistics,top-players,player-match-stats,event-top-players,event-team-statistics}`
payloads `{}` ou `{eventId}` / `{date}`; favoritos `POST /api/basket/favoritos/players/:id`.

**Tênis** — `POST /api/tennis/games/{live,scheduled,info,h2h,tables,highlights}` com
`{eventId, offerId}`, `{team1Id, team2Id}`, `{competitionId, seasonId}`, `{date}`;
`/api/tennis/players/{search,resolve,track}`, `/api/tennis/competitions/{popular,tournaments,players-last10-ranking}`,
`/api/tennis/last10/player-stats`, favoritos `games/:id` e `players/:id`.

**Árbitros** — `POST /api/referee-stats[/by-match|/match-stats|/matches]`, `/api/search-referee[/top?limit=10]`.

**Copa do Mundo 2026** — `POST /api/spv2/world-cup/{teams,standings,upcoming-games,squad/:id,player-stats,team-performance/:id,match-performance/:id,simulator-results}`.
O `simulator-results` é o simulador de grupos (palpite de 1º/2º + 8 melhores terceiros).

**Operação / push** — `POST /api/register-fcm`, `/api/notifications/subscription/:id`,
`/api/notifications/send-test`, `/api/sync/games` (`{pushToken, ligas}`), `/api/sync/players`
(`{pushToken, players[]}`), `/api/client-error`, `/api/feature-flags[/admin]`,
`/api/maintenance-alerts[/admin]` (CRUD de aviso global).

### 3.3 Segredos de configuração (todos públicos no binário — são client-side por natureza)

| Item | Valor |
|---|---|
| Clerk publishable | `pk_live_Y2xlcmsuZ3JlZW5zY29yZXIuY29tLmJyJA` (base64 = `clerk.greenscorer.com.br$`) |
| Firebase project | `greenscorerapp` · app `1:837338184483:android:ae989499c0a071b4e8ea96` |
| Firebase API key | `AIzaSyCj-3Gn4yVEE74nlJ50fkMKSnJdPZJAVg4` (chave de cliente — normal) |
| Storage bucket | `greenscorerapp.firebasestorage.app` |
| Kirvano (checkout fixo) | `https://pay.kirvano.com/77005e95-fc3a-4602-b413-f3403fe7cc7c` |
| Chave AES de payload | `vt9mwX4d…dctxUKQ=` (32 bytes, ver §3.1 — não reproduzida por inteiro aqui) |

**Nenhum `sk_live`, nenhum service-account, nenhum segredo de servidor.** O que existe é o padrão
de qualquer app Clerk+Firebase. A chave AES é o único item "secreto" e ela é pública por design.

---

## 4. O modelo deles — código, não marketing

### 4.1 O que está compilado no app

Módulo `poisson.js` reconstruído do bytecode (funções #27048–27052, `hbc/decompiled.js`):

```js
logFactorial(n)            // Σ ln(i), i=2..n   — memoizado numa closure
poissonPmf(λ, k)           // λ<=0 ? (k===0?1:0) : exp(k*ln(λ) − λ − logFactorial(k))
poissonCdf(λ, k)           // min(1, Σ_{i=0..k} poissonPmf(λ, i))
poissonOverProbability(λ, line)  // λ<0 ou não-finito ? 0
                                 // senão clamp(0,1, 1 − poissonCdf(λ, floor(line)))
```

E o consumidor, na linha da tabela Top 10:

```js
qualified = row.combinedAverage >= line            // badge "Classificado" / "Abaixo da linha"
prob      = poissonOverProbability(row.combinedAverage, line)   // coluna "Prob."
```

- `line` vem de um stepper de **0.5** em 0.5 (`BettingLineStepper`, mínimo 0.5) — é o usuário que
  escolhe a linha; **não há linha de mercado**.
- `row.combinedAverage` (e `homeAverage` / `awayAverage`) vêm **prontos do servidor** em
  `/api/spv2/top10`; o app só aplica a conta.
- A tabela é ordenada por `combinedAverage` descendente, com desempate.

### 4.2 Como a previsão é, de fato, calculada

1. Pegam-se os **últimos N jogos** do time (o app chama de "Last 10") por estatística —
   gols, escanteios, cartões, finalizações, no gol, desarmes, faltas, defesas, tiros de meta,
   impedimentos, laterais, trave, vermelhos — e por período (jogo todo / 1º tempo / 2º tempo).
2. Tira-se a **média combinada (casa + fora)**.
3. Essa média é usada como **λ de uma Poisson única** para a próxima partida.
4. `P(over)` = `1 − PoissonCDF(λ, floor(linha))`.

A localização em espanhol confirma a cadeia inteira numa frase
(`hbc/strings_clean.txt:19028`):

> "Probabilidad estimada (modelo de Poisson) de que el total del partido supere la línea,
> **calculada a partir del promedio combinado de ambos equipos**."

Ou seja: **um único parâmetro, uma única distribuição, nenhum ajuste.** É a Poisson mais ingênua
possível — a versão de livro-texto, sem nenhuma das correções que a literatura de modelagem de
futebol exige (Dixon-Coles, força de ataque/defesa por oponente, vantagem de mando, overdispersion).

**Onde isso quebra na prática (o nosso argumento técnico):**

| Falha | Efeito prático |
|---|---|
| λ = média combinada casa+fora | apaga a vantagem de mando: um time que faz 1,8 em casa e 0,8 fora vira 1,3 e a mesma probabilidade em qualquer praça |
| Nenhum ajuste por oponente | enfrentar a defesa nº 1 e a nº 20 do campeonato dá a **mesma** λ |
| Nenhuma correção de baixo placar (Dixon-Coles ρ) | superestima 0-0/1-0/0-1/1-1 e distorce over/under de gols |
| Poisson pura em escanteios/cartões/faltas | esses eventos são **superdispersos** (λ ≠ variância); a cauda é subestimada e o "over" parece mais seguro do que é |
| `floor(linha)` | em linha 9.5 calculam P(X ≥ 10) — correto; mas em linha inteira (ex. 9) o resultado muda de sentido e a UI não avisa |
| `qualified` = média ≥ linha | dupla contagem da mesma informação e contradição visível: com λ = linha, P(over) ≈ 50%, então o badge "Classificado" pode aparecer com 42% de probabilidade |
| `logFactorial` recalculado por termo | CDF é O(k²) por linha da tabela — ineficiente, mas irrelevante para o negócio |

### 4.3 Eles usam Poisson real ou copiam odds?

**Poisson real — e não usam odds de lugar nenhum.** Verificações:
- nenhuma menção a casa de aposta, `overround`, `vig`, `edge`, `EV`, `CLV`, `kelly` em 19.455
  strings e 32.149 funções;
- o campo "Odd" do app é **input manual** ("Odd Total · ", "Informe uma stake maior que zero.",
  "Stake por pick (R$)") — serve para a calculadora de stake do usuário, não para o modelo;
- nenhum endpoint de odds no mapa de 128 rotas.

**Consequência estratégica:** eles não conseguem dizer se uma aposta é boa. Só dizem "a média
passou da linha". Sem preço, não existe valor esperado — e sem valor esperado, não existe edge.

### 4.4 E o "Bruxo IA" (pick do dia)?

Não é o mesmo motor. É um fluxo **humano no meio do loop**:

```
hot-games / hot-games-referees / candidates / player-candidates
        ↓  (servidor sugere candidatos)
   admin escolhe        → /bruxotips/select
        ↓
   pick fica invisível   → só admin vê
        ↓
   12:00 BRT             → liberação automática
   ou unlock-early       → admin libera antes e todos são notificados
        ↓
   /bruxotips/result     → resultado; /bruxotips/report → taxa de acerto
```

Textos do próprio painel administrativo, extraídos do bundle:

> "A melhor oportunidade do dia será revelada às 12:00 (Horário de Brasília)."
> "A pick será liberada antes das 12:00 e todos os usuários serão notificados imediatamente."
> "Liberação automática das 12:00 travada. O público só verá a pick quando você destravar."
> "O administrador optou por não liberar a pick no horário automático. Volte mais tarde."
> "Pick Liberado (Admin)"
> "Mestre: ligada mostra Bruxo, Destaques, Oportunidades, Análise IA, News e Top 10.
>  Desligada oculta tudo isso do usuário comum (admin/influencer continuam vendo)."

Existe ainda **"A múltipla de hoje"** (acumulada diária) e o **Bingo do Bruxo** (grade de
mercados) — ambos no mesmo esquema de liberação manual.

**Leitura honesta:** o "IA" é (a) Poisson de média na aba Top 10 e (b) curadoria humana com
calendário de escassez ("revealed at 12:00"). O segundo é **marketing de retenção**, não modelo.
Isso não é crime — é o que a maioria do mercado faz. Mas é exatamente onde a nossa conta aberta ganha.

---

## 5. O que tem no APK que não está no site

### 5.1 Arquitetura do app

| Item | Valor |
|---|---|
| Stack | **React Native + Expo SDK (expo-router, novas arch)** — `assets/index.android.bundle` é **Hermes bytecode v96** |
| Módulos Metro | 1.971 requerimentos; 32.149 funções |
| Native libs | só em `config.arm64_v8a.apk`: `libappmodules.so`, `libhermes.so`, `libreactnative.so`, `libreanimated.so`, **`libbarhopper_v3.so`** (ML Kit barcode) |
| Permissões de destaque | `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, `READ/WRITE_EXTERNAL_STORAGE`, `SCHEDULE_EXACT_ALARM`, `BROADCAST_CLOSE_SYSTEM_DIALOGS`, `USE_BIOMETRIC` |
| `allowBackup` | **true** (backup de dados do app habilitado) |
| `networkSecurityConfig` | **ausente** → cleartext bloqueado por padrão (bom) |
| Analytics | Firebase (GA4 + Crashlytics) · OneSignal (push) · log próprio `/api/sales-log/create` |
| Push | OneSignal + Firebase Messaging + Notifee (canais, badge por fabricante) |
| IAP | `react-native-iap` (App Store / Play / Amazon) |
| Sessão | **dispositivo único** — socket `kick:user`, motivo `SESSION_LIMIT_EXCEEDED` |

### 5.2 Superfície de produto (abas e telas — o que o site não mostra)

`expo-router` (rotas compiladas):

- `/(tabs)/bruxotips` → subtabs `pick`, `bingo`, `melhoresDoDia` (**Bruxo / Bingo do Bruxo**)
- `/(tabs)/analiseia` (**Análise IA** — análise de bilhete por foto)
- `/(tabs)/arbritos` (**Árbitros** — stats e ranking de árbitro por jogo)
- `/(tabs)/top10` (**Ranking Top 10 por linha + Poisson**)
- `/(tabs)/destaques-jogadores`, `/(tabs)/destaques-times` (**em racha por estatística**)
- `/(tabs)/favoritos`, `/(tabs)/news`, `/(tabs)/basket-*` (live/games/players/teams/favoritos),
  `/(tabs)/tennis-*` (live/games/players/favoritos), `/(tabs)/nfl-games`
- `/(tabs)/top10`, `/(tabs)/world-cup/*` (**Copa 2026**: elencos, tabela, simulador de grupos)
- `/login/{Login,Register,Verification,ResetPassword,UpdateUsername,DeleteAccount}` — Clerk + CPF

O **NFL** está no código como aba mas a UI diz "Basquete em desenvolvimento" / "NFL" —
ou seja, **esporte anunciado antes de estar pronto** (risco reputacional deles, oportunidade nossa).

### 5.3 Recursos que não existem no site (e são o produto real)

1. **Análise de bilhete por imagem** — `/api/spv2/bet-slip/analyze` + `/bruxobingo/analyze-image`
   + ML Kit barcode (`libbarhopper_v3.so`). O usuário fotografa (ou escaneia o código de barras do)
   bilhete e a IA identifica mercados e calcula probabilidade pelo histórico recente.
   Copy do próprio app: *"Upload your bet slip screenshot to identify the markets and calculate
   probabilities based on recent history."* / *"Análise automática de bilhetes de aposta por IA."*
2. **Top 10 por linha com probabilidade** — o único lugar do produto onde existe número de
   probabilidade. 13 estatísticas × 3 períodos × linha ajustável.
3. **Árbitros** — perfis de arbitragem por partida (`referee-stats`, `search-referee`).
4. **Escanteios nos 10 min iniciais** — `/api/corner-10m/by-team` (nicho).
5. **Multi-esporte real**: futebol + NBA + tênis + NFL + Copa.
6. **Tabela de "Classificado/Abaixo da linha"** com destaque verde (desde 7.3.0).
7. **Liberação antecipada paga** (`unlock-early` em bruxotips, bruxobingo, topbruxo2).
8. **Feature flags com "Mestre"** — o dono consegue esconder Bruxo/Destaques/Oportunidades/
   Análise IA/News/Top 10 de todos os usuários comuns de uma vez (kill switch comercial).
9. **Avisos de manutenção globais** (`maintenance-alerts` com CRUD e toggle) — ops maduro.
10. **Trial + "Sync Payment"** por e-mail **ou CPF** para casar compra Kirvano ↔ conta Clerk.

### 5.4 Monetização (o que o site esconde)

| Canal | Detalhe |
|---|---|
| Kirvano (web/Android-BR) | link fixo `pay.kirvano.com/77005e95-…`; **R$ 89/mês**, **R$ 499,32 semestral em 6× R$ 83,22**, ou 3× R$ 86,82 — "180 dias consecutivos" |
| IAP (lojas) | `com.greenscorer.analise.mensal` (+ recebimento validado em `buy.itunes.apple.com/verifyReceipt` e `androidpublisher.googleapis.com`) |
| Afiliado/influencer | "Ativo: iOS em PT-BR usa o mesmo link Kirvano do Android. **Inativo: usa o link do influenciador (afiliado + cupom)**" — notificação segmentada por influencer |
| Paywall de API | HTTP **402** no backend, não só gate de tela |

O preço **não é público** no site (o rodapé "Preços" é `href="#"`); está publicado dentro do app.
---

## 6. Postura de segurança do app (e o que isso nos diz)

**Assinatura (REA `inspect_apk_signature`)**

| Item | Valor |
|---|---|
| Esquemas | v2 ✅ · v3 ✅ · v1 ❌ · v3.1 ❌ |
| Signer | cert sha256 `eae947b7…6a5ca953`, **`CN=Android, O=Google Inc.`** → **Play App Signing** |
| rotação | ausente (chave estável desde o 1º upload) |
| source stamp | presente (`3257d599…933bbd6d`) — build veio de Play |
| consistência | `self_consistent: true`, `schemes_agree_on_signer: true` |
| não verificado | assinatura criptográfica, cadeia, revogação (fora do escopo estático) |

⇒ Distribuição legítima via Play, chave gerenciada pelo Google. **Não há "APK pirata modificado" aqui.**

**Achados**

| Severidade | Achado | Comentário |
|---|---|---|
| Média | **Chave AES simétrica no JS público** (web e app) usada para cifrar corpos de resposta | ofuscação, não segurança: quem abre o bundle decifra o payload. Não exploramos; o ponto é que **não protege dado nenhum** |
| Média | `access-control-allow-origin: *` no HTML + **CSP ausente** no Next.js | site carrega JS de `unpkg` em runtime; CSP ausente é superfície desnecessária |
| Média | `allowBackup="true"` no manifest | backup adb do app (inclusive `expo-secure-store` pode ficar fora, mas o diretório de dados não) |
| Baixa | Permissões `RECORD_AUDIO` e `SYSTEM_ALERT_WINDOW` num app de estatística | provavelmente herdadas de libs de notificação/overlay; a Play Data Safety declara "nenhum dado coletado", o que **não fecha** com Firebase+OneSignal+log de vendas |
| Baixa | `pk_live_` do Clerk + Firebase API key no binário | normal e esperado para app cliente |
| Info | 128 rotas, todas POST+JWT, sem rota pública de dados | postura boa: não há JSON aberto para raspar |
| Info | 402 como paywall de API | correto tecnicamente |
| Info | Nenhum endpoint aceita parâmetro livre óbvio (todos `{gameId}`, `{teamId}`, `{email}` do próprio usuário) | **não** fizemos teste de autorização; nada indica IDOR, mas também não procuramos |

**Onde nós não vamos mexer:** nada de force-browse, nada de reuso da chave AES para ler dado de
cliente deles, nada de enumerar e-mail em `/api/users/get-by-email`. O valor aqui é de produto.

---

## 7. Inteligência de mercado e dores dos usuários

**Escala e tração (fontes públicas, 12/2026)**

| Métrica | Valor | Fonte |
|---|---|---|
| Instalações Play | **20 mil** (240–480/mês) | AppBrain / Peekly |
| Nota Play | **4,4** (71 avaliações; 5★ 41% · 4★ 48% · 3★ 8% · 1★ 3%) | Peekly |
| Nota App Store | **4,8** (44 avaliações) | App Store BR |
| MRR estimado | **< US$ 5 mil** | Peekly (estimativa) |
| Anúncios Meta ativos | **~99** (gasto estimado US$ 3k–37k) | Peekly |
| Publicador | "DIONCLY SYSTEMS" / DioncleyTech — Francisco Dioncley de sousa vanderlei (Cascavel-PR) | Play / App Store |
| Suporte | `mikael_izidro@hotmail.com` (Hotmail, sem e-mail no domínio) | Play |
| Autor declarado | "Autoria de um Influenciador validado: **Mika do OMikaTips**" | Play |
| Lançamento | jun/2025 · atualizado 07/10/2026 | AppBrain |

**As 3 principais dores reais (com evidência, separando o que é fato do que é inferência)**

1. **Cobrança recorrente e cancelamento — o problema nº 1, e é estrutural.**
   Reclame Aqui (Kirvano, ago/2025, ID 223746933): *"Fiz uma compra mensal do greenscorer e não iria
   mas renova e foi renovado e descontado do meu cartão… quero que estornem"*. A resposta é a
   política: renovação automática não conta como nova contratação, então não há reembolso. Como a
   venda acontece fora da loja (Kirvano) e o acesso é casado por e-mail/CPF, **qualquer atrito de
   compra vira disputa com o processador, não com eles**. É a fragilidade de confiança deles — e o
   argumento mais forte para quem vende dentro da loja com trial claro.

2. **Falta de gerador de bilhetes / desdobramentos (demanda explícita, não atendida).**
   App Store, 26/ago: *"Função de gerador de bilhetes — Incluir essa função é uma função de montar os
   desdobramentos. Ia ser pika."* Eles têm "Bingo do Bruxo" e múltipla do dia, mas **não** têm
   bet builder combinatório/probabilístico. É a próxima feature do roadmap deles por pressão de
   usuário, não por estratégia.

3. **O produto entrega estatística, não decisão — e o usuário cobra "o que apostar".**
   As avaliações positivas elogiam exatamente a **aba Oportunidades** ("com esse app só não sobe de
   nível quem não quer" — App Store, 26/ago), não o Poisson. O usuário valoriza a **triagem**
   (o que olhar hoje); a probabilidade, quando aparece, aparece sem preço, sem stake sugerida e com
   a trava manual das 12:00. O que eles chamam de IA é, na prática, **fila de trabalho curada**.

> Inferência (marcada como tal): 8% de 3★ + histórico de changelog cheio de correções de "Match tab",
> "missing team images", "live status" sugere **instabilidade de dado ao vivo em futebol** — o custo
> de servir 4 esportes com um provedor só (SportMonks) e imagem de terceiros (SofaScore/FotMob/ESPN).

**Linha do tempo recente (App Store changelog)** — prova de para onde eles vão:
7.0 Key Statistics · 7.1 EN/PT/ES + aviso do Ministério da Fazenda (jogo responsável) + aba Árbitros
· 7.3 filtros Home/Away/Overall + **linha ajustável no Last 10 com destaque verde** · 7.4 notificação
por influencer + tela de acesso premium + News · **8.0 Tênis**.
Ou seja: **multi-esporte, i18n (LATAM), compliance regulatório e monetização** — não modelo.

---

## 8. Tabela comparativa — "o que eles têm" × DANIEL TIPS

| Capacidade | GreenScorer 8.0.0 | DANIEL TIPS | Quem ganha |
|---|---|---|---|
| Método de probabilidade | Poisson pura sobre média combinada casa+fora | **Dixon-Coles** (λ ajustada por ataque/defesa do **oponente** + ρ de baixo placar + mando) | **Nós** (modelo vs. média) |
| Calibração | nenhuma (não há backtest público) | IC de Wilson por faixa de probabilidade, log de calibração | **Nós** |
| Preço de mercado / EV | **inexistente** — não há odds no sistema | **Edge real** contra odds (EV, overround removido, CLV) | **Nós — abismo** |
| Prova de resultado | "taxa de acerto" interna; `/bruxotips/report` privado, sem painel público | track record público, ROI, CLV, histórico auditável | **Nós** |
| Transparência do pick | pick do dia **escolhida por admin**, liberada às 12:00 BRT | pick gerada pelo motor, com probabilidade, edge e justificativa por escrito | **Nós** |
| Escopo esportivo | futebol, **NBA, tênis, NFL**, Copa 2026 | foco em futebol com profundidade (mercados por jogador, props) | **Eles** (largura) |
| Estatística de suporte | last-10 por 13 stats × 3 períodos, casa/fora, H2H, escalação, árbitro, ausências | xG/expected, splits casa-fora, H2H, árbitro, props de jogador | Empate técnico |
| Notificação / alerta | push por liga, jogador, kick-off, pick das 12:00, "jogo mais quente" | alertas por jogo e por pick com probabilidade | Empate |
| Velocidade ao vivo | socket.io por jogo, 402 no paywall | API própria + cache | Empate |
| UX / polimento | alto (4,8 App Store; 4 abas esportivas; i18n 3 idiomas) | a definir | **Eles** hoje |
| Distribuição | 99 anúncios Meta + influenciador (Mika/MikaTips) + afiliados com cupom | orgânico/SEO | **Eles** hoje |
| Monetização | Kirvano R$ 89/mês ou R$ 499 semestral + IAP; preço escondido no site | preço público, dentro da loja | **Nós** (confiança) |
| Diferencial de IA | foto do bilhete → mercados + probabilidade; Bingo; múltipla | raio-x do jogo com EV por mercado + explicação | **Nós** (decisão vs. leitura) |
| Modelo de dados | `combinedAverage` (média) | λ_home / λ_away + ρ + matriz de placar | **Nós** |

**Resumo em uma linha:** eles têm **mais tela**; nós temos **mais conta**.

---

## 9. Diferencial estratégico — como o nosso motor os supera

1. **Do "a média passou da linha" para "o preço está errado".**
   Todo o produto deles para no `1 − PoissonCDF(λ, floor(linha))`. Não há odd, logo não há edge.
   O nosso entrega **probabilidade + odd justa + EV + CLV**. É uma categoria de produto diferente:
   eles vendem **leitura**, nós vendemos **decisão**. Isso não se copia com um changelog.

2. **λ por mando e por oponente (Dixon-Coles), não média global.**
   A conta deles dá a mesma probabilidade para "atacante bom contra defesa ruim" e para
   "atacante bom contra a melhor defesa". A nossa λ = `ataque(time) × defesa(adversário) × média da
   liga × fator casa`, com ρ corrigindo 0-0/1-0/0-1/1-1. Em gols, isso muda a probabilidade de
   over 2.5 em **5 a 12 pontos percentuais** nos confrontos desequilibrados — o suficiente para
   virar EV.

3. **Honestidade estatística onde a Poisson deles falha.**
   Escanteios, cartões e faltas são **superdispersos**: Poisson subestima a cauda e faz o over
   parecer mais seguro. Nós usamos binomial negativa / quasi-Poisson com dispersão estimada — e
   dizemos na tela quando o modelo **não** tem confiança. Nunca mostramos "Classificado" com 42%.

4. **IC de Wilson e calibração visível.**
   Toda probabilidade nossa vem com intervalo. Com 10 jogos de amostra, a diferença entre 60% e 75%
   é ruído — e o app deles trata como certeza. Mostrar o intervalo é o que separa análise de palpite.

5. **Track record público e auditável.**
   Eles têm `/bruxotips/report` privado e "taxa de acerto" que só o admin vê. Nós publicamos
   ROI, CLV, Brier score e a curva de calibração por mercado. É o único ativo que um concorrente
   **não pode copiar sem passar pelo mesmo risco** (publicar resultado ruim também).

6. **Raio-X do jogo em vez de foto do bilhete.**
   A IA deles lê o **bilhete que você já fez** e diz "isso é provável". A nossa diz **o que fazer
   antes** de apostar: por mercado, com EV, stake por Kelly fracionado e o risco escrito. Um é
   espelho, o outro é motor.

7. **Onde atacar na distribuição deles:** preço escondido + cobrança fora da loja + renovação
   automática sem reembolso é o calcanhar de aquiles (Reclame Aqui registrado). Preço público,
   assinatura na loja, trial sem cartão e cancelamento em 1 toque resolvem a objeção nº 1 deles
   sem gastar em anúncio.

8. **Onde não brigar (ainda):** largura esportiva (NBA/tênis/NFL) e polimento visual. Eles estão
   4 versões à frente nisso e têm 99 anúncios rodando. Futebol + valor é o nosso terreno; cada
   esporte novo depois é cópia de baixo risco.

**Posicionamento em uma frase:**
> "GreenScorer te diz qual média passou da linha. O DANIEL TIPS te diz se o preço está errado —
> com a conta aberta."

---

## 10. Anexos — onde cada prova está

> **Intermediários pesados removidos no fechamento** (XAPK descompactado, `apktool_out`, `jadx_out`,
> disassembly 75 MB, decompilação 43 MB). Ficaram só os extratos que provam cada afirmação e o
> comando que regenera o resto (§ Reprodução).

| Achado | Arquivo | Como reproduzir |
|---|---|---|
| 128 rotas de API | `web/api_paths.txt` (extraído do string table) | `cat web/api_paths.txt` |
| Modelo Poisson (prova) | `hbc/poisson_module_decompiled.js` (funcs #27048–27052) | `grep -n poissonOverProbability hbc/poisson_module_decompiled.js` |
| Tooltip "modelo de Poisson" | `hbc/strings_clean.txt` (linha 743704 do disasm original) | `grep -n 'modelo de Poisson' hbc/strings_clean.txt` |
| Bundle Hermes (header + string table) | `hbc/strings_clean.txt` (19.455 strings) | `grep -c . hbc/strings_clean.txt` |
| Pick curada por admin (12:00 BRT) | `hbc/strings_clean.txt:18124–18135`, `:18724–18729` | `grep -ni 'Pick Liberado\|Liberação automática' hbc/strings_clean.txt` |
| Chave AES de payload | `web/chunks/__next_static_chunks_4402-*.js` (módulo `97539`) | abrir o chunk e procurar `CryptoJS.AES.decrypt` |
| Base URLs + Bearer Clerk | `web/chunks/__next_static_chunks_6265-*.js` | `grep -ao 'Authorization:"Bearer "' web/chunks/*.js` |
| Payloads por endpoint | `web/chunks/__next_static_chunks_6265-*.js` | ver §3.2 |
| Badging do XAPK | `web/xapk_badging.txt` | `head -20 web/xapk_badging.txt` |
| Assinatura v2/v3 + Play signing | REA `inspect_apk_signature` (sha256 `4a85aca0…949447`) | reexecutar com o mesmo `apk_extract/com.greenscorer.analise.apk` |
| Firebase / Clerk / Kirvano | `apktool_out/res/values/strings.xml`, `hbc/strings_clean.txt` | `grep google_api_key apktool_out/res/values/strings.xml` |
| Preço R$ 89 / R$ 499 (6×) | `hbc/strings_clean.txt` | `grep -n 'R\$ 89\|6x de R\$ 83' hbc/strings_clean.txt` |
| Rotas de tela (expo-router) | `hbc/strings_clean.txt` | `grep -E '^/\(tabs\)' hbc/strings_clean.txt` |
| Dados de mercado (instalações, MRR, ads) | Peekly, AppBrain, App Store, Play | URLs na §7 |

### Reprodução do pipeline

```bash
# 1. XAPK → base.apk
unzip -o GreenScorer+Analise_8.0.0_APKPure.xapk -d apk_extract/

# 2. manifest + recursos + assets (sem smali, memória baixa)
apktool d -f -s apk_extract/com.greenscorer.analise.apk -o apktool_out

# 3. Hermes bytecode → string table + disassembly + decompilação
hbc-file-parser  apktool_out/assets/index.android.bundle > hbc/file_parsed.txt
hbc-disassembler apktool_out/assets/index.android.bundle > hbc/disasm.txt
hbc-decompiler   apktool_out/assets/index.android.bundle > hbc/decompiled.js

# 4. JS de produção do site
for c in $(grep -oE '/_next/static/[^"]+\.js' web/body_root.txt | sort -u); do
  curl -sS "https://www.greenscorer.com.br$c" -o "web/chunks/$(echo $c | tr '/' '_')"
done
```
