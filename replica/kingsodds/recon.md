# KingsOdds — engenharia reversa completa

**Alvo:** https://www.kingsodds.com/
**Data da captura:** 04–05 dez 2026 (dados do próprio site, fuso WAT/GMT+1)
**Método:** HTTP direto + Web-Check + Obscura headless via CDP (`:9222`) + Radare2/Frida (smoke test)
**Regra respeitada:** nenhuma alteração no código do GreenScore, nenhum `next build`/`next dev`, nenhuma chamada pesada ao nosso app. CDP derrubado logo após a captura.

---

## 1. Sumário executivo

O KingsOdds **não é uma SPA e não tem API pública**. É um site **server-rendered em PHP 8.3 sobre Hostinger/LiteSpeed**, sem Cloudflare e sem anti-bot. A análise inteira roda em PHP no servidor; o navegador só recebe HTML pronto e faz **uma** chamada de dados (`GET /live`, JSON de placares).

O produto é honesto no discurso e frágil no número:

| Métrica deles (publicada em `/track-record`) | 30 dias | 90 dias |
| --- | --- | --- |
| Picks graduadas | 8.421 | 25.578 |
| Acertos | 5.691 (67,58%) | 16.418 (64,19%) |
| Odd média | 1,42 | 1,51 |
| **ROI flat implícito** (acerto × odd − 1) | **−4,03%** | **−3,08%** |
| Value bets com acerto declarado | 42% de 3.661 | 43% de 12.363 |

Ou seja: **eles publicam taxa de acerto, nunca ROI — e a própria taxa de acerto, multiplicada pela própria odd média, dá prejuízo.** Não há uma única menção a ROI, unidades, CLV, closing line, bankroll ou Kelly em nenhuma das 20 páginas capturadas (grep = 0 em todas).

A tese que sustenta a marca é "transparência de acerto". A parte que falta é exatamente a que decide dinheiro: **preço vs probabilidade realizada (CLV/EV)**. É aí que o GreenScore entra.

> Correção de premissa: **não existe claim de 78%** no site atual. A home diz `68% won · 30 days`. O número 78% aparece só como acerto de duas ligas na tabela de track record (Ligue 1 e Bundesliga, 21/27). O claim real é 68%.

---

## 2. Stack e infraestrutura (com evidência)

| Achado | Evidência |
| --- | --- |
| PHP 8.3.37 server-rendered | `x-powered-by: PHP/8.3.37`; HTML de 124.681 B já vem completo |
| Hospedagem Hostinger (VPS/Cloud), LiteSpeed + CDN hstgr | `platform: hostinger`, `panel: hpanel`, `server: hcdn`, `x-litespeed-cache: miss`, `www.kingsodds.com.cdn.hstgr.net` |
| Sem WAF/anti-bot | `robots.txt` libera `Allow: /`; nenhum challenge na captura CDP; `curl` puro devolve 200 |
| TLS Let's Encrypt (YE1), P-256, válido | check `ssl` do Web-Check |
| IPs | `147.79.72.199`, `147.79.79.138`, `88.223.87.86` (+IPv6 `2a02:4780:…`) |
| Analytics | GA4 `G-6303F0LNRT` |
| Cache | `public, max-age=60` + `x-litespeed-cache-control: max-age=120` |
| Nenhum framework JS | DOM probe CDP: `hasReact:false, hasNextData:false, scripts:[inline×6, gtag, /assets/site.js?v=13]`, 3.039 nós |
| JS próprio minúsculo | `assets/site.js` = 33.304 B (só interação: busca, favoritos, push, poll de placar) |
| **`/health` aberto** | devolve `KINGS ODDS-OK / feed 276ms · cron 3 min ago · alerts 1 min ago · disk 2977.9 GB free` |
| `/admin/` exposto | formulário "Log in – Kings Odds admin" (PHP), 200 |
| Deploy deixado no código | `sw.js`: `/* … Upload to: public_html/sw.js */` |
| Superfície SEO | `sitemap.xml` com 2.520 URLs: 1.606 `match`, 367 `league`, 252 `team`, 184 `h2h`, 36 `tips`, 20 `stats`, 20 `slips` |

### Fonte de dados de terceiros

`media.api-sports.io` aparece **153 vezes** na home (escudos e bandeiras), e os IDs de partida (`1557497`, `1550224`) são **fixture IDs do API-Football (api-sports.io)**. As odds 1/X/2 exibidas não têm atribuição de casa de aposta em nenhuma página — não é possível saber o feed (provável odds do próprio API-Football ou scraping). **Não usam Pinnacle como referência sharp, não citam closing line em nenhum lugar.**

---

## 3. Superfície de endpoints (o "mapa de API")

Não há `/api/`. O que existe é rota PHP que devolve JSON ou fragmento de HTML — e é tudo o que um cliente precisaria:

| Rota | Tipo | Payload / schema observado |
| --- | --- | --- |
| `GET /` | HTML | lista completa do dia (124 KB já renderizados) |
| `GET /?part=next` | **fragmento HTML** | próximo bloco de ligas/jogos (219.889 B) — paginação infinita por HTML |
| `GET /live` | **JSON** | `{"<fixtureId>":["FT",90,3,3,3,1,""], …}` → `[status, minuto, golsCasa, golsFora, h1?, h2?, nota]`; status ∈ `NS,1H,HT,2H,LIVE,ET,BT,P,FT,AET,PEN,PST,INT` |
| `GET /search?json=1&q=<termo>` | **JSON** | `{"t":[["Arsenal","/team/arsenal-42","https://media.api-sports.io/football/teams/42.png","England · Premier League"], …]}` |
| `GET /my?part=1&m=<ids>&t=<ids>&l=<ids>` | **fragmento HTML** | "My matches" montado no servidor a partir dos favoritos do `localStorage` (`gn-fav`) |
| `GET /push-sub?key=1` | JSON | chave pública VAPID |
| `POST /push-sub` | JSON | `{sub:{…}, m:[ids], t:[ids], d:0\|1}` — registra web-push por jogo + "tips diários 11:00" |
| `GET /predictions/<YYYY-MM-DD>` | HTML | arquivo do dia com `✓`/`✗` por pick (ex.: 03/12: "103 won · 27 lost" de 130 jogos) |
| `GET /predictions/today?all=1` | HTML | todas as ligas, sem corte |
| `GET /track-record?d=30\|90` | HTML | o painel de auditoria deles |
| `GET /stats/<liga>` · `/league/<slug>` · `/team/<slug-id>` · `/h2h/<a-vs-b-ids>` | HTML | stats, tabela, splits, H2H |
| `GET /tips/<mercado>` · `/slips/<tipo>` | HTML | páginas por mercado e bilhetes prontos |
| `GET /sw.js`, `/site.webmanifest` | PWA | `gn-v8` cache, instalável, `start_url=/?source=app` |
| `GET /admin/`, `/health`, `/sitemap.xml`, `/blog/feed` | — | admin, health, sitemap, RSS |

**Cadência de atualização declarada no próprio site:**

- feed de resultados: cron a cada **3 min** (`/health`)
- alertas: a cada **1 min**
- placar ao vivo: poll `/live` a cada **30 s** (com jogo ao vivo) ou **90 s**
- página de live scores: `location.reload()` a cada **180 s**
- jackpots: checagem a cada **30 min**
- hub de stats: "updated every 6 hours"
- ratings do modelo: reconstruídos **toda noite**

---

## 4. Captura CDP (o que o Obscura provou)

Obscura 0.2.8 headless, CDP `:9222`, 1 worker, 30 s de espera. Resultado em `replica/kingsodds/cdp/requests-home.md`:

- **150 requisições**, das quais **134 são assets do `media.api-sports.io`** (16 bandeiras de liga + 118 escudos de time) — ou seja, ~89% do tráfego do site é imagem de terceiro.
- Requisições não-imagem: `/` (Document, 124.681 B), `ko.css`, `site.css`, `site.js`, **`/live` (Fetch, 1.667 B)**, `gtag/js` (GA4).
- **Nenhum XHR de listagem, nenhum GraphQL, nenhum token, nenhum header de auth.**
- Sonda de DOM: `hasReact:false`, `hasNextData:false`, `lsKeys:[]` → nada hidrata; o HTML entregue é o produto final.

Conclusão: **não existe "API web" a ser raspada além de `/live`, `/search?json=1` e os fragmentos `?part=`.** Quem quiser os dados deles raspa HTML (e o HTML é estável e sem ofuscação).

Incidentalmente a captura mostrou **7 fontes 404** (`inter-latin-*`, `plus-jakarta-sans-*`) — trocaram a tipografia para Outfit e deixaram os `@font-face` órfãos.

---

## 5. O modelo preditivo deles (declarado × verificável)

Tudo abaixo está escrito por eles em `/how-it-works` e `/about` — é a página mais transparente do site:

1. **Rating de força por clube**, sobre ~1 ano de jogos: quão livremente marca e quão facilmente cede, *relativo à média da liga*. Jogos recentes pesam mais; times com poucos jogos ficam *shrinkados* para a norma da liga. Copas/continentais ligam as ligas entre si (para confronto entre divisões/países).
2. Desses ratings sai **λ (gols esperados) de cada lado** → **grade completa de placares** (0–0 até goleadas).
3. **"Low-scoring draws happen a little more often in real football than pure maths suggests, so we allow for that"** → é exatamente a **correção de Dixon-Coles** para placares baixos, descrita em palavras. Eles têm o mesmo núcleo que nós.
4. **Blend com o mercado**: "we check that figure against a stats feed and against the goal lines bookmakers are offering… the ratings carry the most weight; the market fills in what a model cannot know."
5. **Previsão** = resultado mais provável da grade; **placar previsto** = placar mais provável *dentro* desse resultado.
6. **Todos os mercados saem da mesma grade** (resultado, dupla chance, O/U, BTTS, correct score, HT e HT/FT) — logo não se contradizem. Bom design, igual ao nosso `scoreMatrix`.
7. **Stake por probabilidade**: `Large ≥ ~62%`, `Medium 48–61%`, `Small < 48%`. Eles próprios dizem "even a Large stake loses roughly one time in three".
8. **Tip = probabilidade × preço**, com bônus para preço acima da odd justa (`odd justa = 100 / %`); odds muito curtas ficam fora.
9. **Liquidação em 90 min + acréscimos**; prorrogação/pênaltis não contam; adiado = void.

### O que NÃO existe no modelo deles

| Ausência | Como verifiquei |
| --- | --- |
| feed real de **xG** (xG/xGA por chute) | `xG` só aparece em post de blog e na descrição de **sites parceiros**; o "expected goals" deles é o λ do próprio modelo |
| **odds sharp / Pinnacle / closing line** | 0 ocorrências de "pinnacle", "closing", "CLV", "line movement" em 20 páginas |
| **árbitro** | 0 ocorrências de "referee" |
| **escalações / desfalques / suspensões** | 0 de "lineup", "suspension", 1 de "injury" (texto genérico) |
| **clima, escanteios, cartões como modelo** | 1 menção a "corner", 2 a "cards" — texto de mercado, não feature |
| **ROI / unidades / Kelly / bankroll** | 0 ocorrências (bankroll só no aviso de jogo responsável) |
| **backtest por faixa de odd / Brier / competência liga×mercado** | não publicado; o track record deles é acerto bruto |

---

## 6. Auditoria do track record deles (a conta que eles não fazem)

Fonte: `/track-record` (`?d=30` e `?d=90`), atualizado 05/12/2026 00:07 WAT.

### 6.1 ROI flat implícito

```
30d:  5.691 / 8.421 = 0,6758  acerto   × 1,42 odd média = 0,9596  →  −4,03% ROI
90d: 16.418 / 25.578 = 0,6419 acerto   × 1,51 odd média = 0,9692  →  −3,08% ROI
```

A margem típica de casa de aposta é 4–6%. **O resultado é indistinguível de "apostar em tudo sem critério".** E, como eles não publicam odd média por pick nem unidades, esse número só pode ser derivado — foi o que fiz aqui.

### 6.2 Calibração: eles são sistematicamente otimistas nas faixas altas

A própria tabela de calibração deles (chance dita vs acerto real):

| Banda | 30d dito → real | 90d dito → real |
| --- | --- | --- |
| 50–59% | 57% → **50%** (−7) | 56% → **52%** (−4) |
| 60–69% | 65% → **62%** (−3) | 65% → **61%** (−4) |
| 70–79% | 75% → 75% (0) | 75% → 75% (0) |
| 80%+ | 83% → **77%** (−6) | 84% → **77%** (−7) |

Erro de calibração de −6 a −7 pontos na banda onde eles colocam o selo **Large**. É exatamente o tipo de desvio que o nosso `/api/track-record` mede por faixa de TRUST e por Brier — eles medem, publicam, e não corrigem o stake.

### 6.3 Por mercado (30d) — o negócio é vender Under 3.5

| Mercado | Picks | Acerto |
| --- | --- | --- |
| Under 3.5 | 1.927 | 71% |
| Over 1.5 | 1.896 | 74% |
| BTTS sim | 1.504 | 56% |
| Resultado 1X2 | 1.255 | 62% |
| Over 2.5 | 824 | 72% |
| Dupla chance | 509 | 74% |
| Under 2.5 | 475 | 64% |
| Over 3.5 | 24 | 46% |

46% do volume é Under 3.5 + Over 1.5 — mercados de odd ~1,2–1,45. **O acerto alto deles é consequência do preço curto, não de edge.** É uma "máquina de 70%" que perde 4% ao ano.

### 6.4 Value bets: o único número que poderia salvar — e eles não publicam

`42% won (3661)` em 30d. Sem a **odd média dos value bets**, a EV é incomputável (42% a 1,80 é ruína; 42% a 3,00 é +26%). **O único segmento com tese de longo prazo é justamente o que não tem denominador publicado.** Isso é a maior vulnerabilidade editorial deles, e o nosso melhor argumento.

### 6.5 Histórico: raso e raso de propósito

- `/predictions/<data>` só existe para poucos dias: `2026-12-03` → 200; `2026-06-01` → **404**.
- H2H de Tottenham × Arsenal tem **1 confronto** no banco (22/02/2026). Base de dados começa na temporada 2025/26.
- "We never edit or delete results" é verdade — mas o arquivo público não permite recomputar nada além dos agregados que eles mesmos escolhem mostrar.

---

## 7. Funcionalidades mapeadas (matriz com evidência)

| # | Funcionalidade | Existe | Evidência |
| --- | --- | --- | --- |
| 1 | Lista de previsões do dia, todas as ligas | ✅ | `/predictions/today`, `?all=1`; 685 jogos / 208 ligas no dia capturado; 628–639 ligas no total |
| 2 | Arquivo por data (ontem/amanhã/dia específico) | ✅ (curto) | `/predictions/2026-12-03` ok; 3 meses atrás = 404 |
| 3 | Mercados: 1X2, dupla chance, DNB, home/away/draw, O/U 1.5-2.5-3.5, U2.5/U3.5, BTTS, gols do 1º tempo, correct score, HT, HT/FT | ✅ | 36 páginas `/tips/*` no sitemap |
| 4 | Placar exato previsto + odd | ✅ | "Away 1–2 · Small · GG@1.44" |
| 5 | Selo de stake Small/Medium/Large por probabilidade | ✅ | regra explícita em `/how-it-works` |
| 6 | **Value bets** (edge % vs preço) | ✅ | `/value-bets`: "Alverca U19 to win @4.20 **+61%**" |
| 7 | Slips prontos: banker, 2/3/5 odds, acca do dia, trebles (O1.5, O2.5, GG, home, DC) | ✅ | `/slips/*` (20 no sitemap) |
| 8 | **Jackpots SportPesa** (Mega 17 jogos, Midweek 13) com sugestão de duplas | ✅ | `/jackpots`: acompanha "3 of 12 correct so far" |
| 9 | Placares ao vivo | ✅ | `/live-scores` + JSON `/live` |
| 10 | **Track record público** (por mercado, por liga, por banda de confiança, 30/90d) | ✅ | `/track-record` |
| 11 | Hub de stats por liga (gols/jogo, O2.5, BTTS, O1.5, H/D/A) | ✅ | `/stats` → 20 ligas |
| 12 | Página de time (splits casa/fora, %O/U, BTTS, clean sheets, FTS, ranking intra-liga, últimos 12) | ✅ | `/team/arsenal-42` |
| 13 | Página H2H com FAQ + texto gerado | ✅ | `/h2h/arsenal-vs-tottenham-42-47` |
| 14 | Favoritos / "My matches" (localStorage + fragmento server-side) | ✅ | `gn-fav`, `/my?part=1&m=…` |
| 15 | **Push web** (kick-off, gols, FT + tips diários às 11:00) | ✅ | `/push-sub`, `gn-daily`, VAPID |
| 16 | PWA instalável (SW, manifest, offline.html) | ✅ | `site.webmanifest`, `sw.js` v8 |
| 17 | Canal Telegram | ✅ | "Free tips on Telegram" |
| 18 | Blog + RSS | ✅ (fino) | 6 posts no sitemap, `/blog/feed` |
| 19 | Página de rede/partners | ✅ | `/partners` — 15 sites "network" + 6 "partners" |
| 20 | App nativo (Play/App Store) | ❌ | botão "Install the app" = prompt PWA; o "King of Odds" da Play Store (`com.goal.goalyticsfootballtips`) é de outro dono (WinwiseprooLtda, 3,8 mil installs) |
| 21 | Alertas de **escalação** | ❌ | 0 menções a lineup |
| 22 | Análise de **árbitro** | ❌ | 0 menções a referee |
| 23 | **Asian handicap** | ❌ | 2 menções, ambas em contexto genérico, nenhuma página de mercado |
| 24 | xG real (por chute) | ❌ | só λ do modelo |
| 25 | CLV / closings / ROI / unidades | ❌ | 0 em 20 páginas |
| 26 | Comparador de odds entre casas | ❌ | odds 1/X/2 de um único feed, sem casa identificada |
| 27 | API pública paga | ❌ | não existe |

---

## 8. Monetização e rede

**Não há VIP, não há tips pagas.** A frase em `/about` é literal: *"Everything is free – no VIP groups, no paid tips, no 'fixed matches'."*

Receita observada:

1. **Afiliado de casa de aposta** — banner 728×180 fixo: `https://8xbet.ng/p/2R16` (₦188 free bet), `rel="sponsored noopener nofollow"`, rótulo "Ad · 18+". 62 ocorrências no site.
2. **Jackpots SportPesa** (Kenya) — 20 menções, com acompanhamento de acerto do bilhete. Tráfego de altíssimo CPC.
3. **Rede de links (PBN)** em `/partners`: 15 sites "Network" + 6 "Partners", todos com o mesmo gênero de copy — `supapicks.com`, `supatips.com`, `scorevoro.com`, `tiporacle.com`, `oddvora.com`, `betarazi.com`, `xgaura.com`, `9jatips.com`, `zoratips.com`, `punterscore.com`, `winningarena.com`, `goalvertex.com`, `90predict.com`, `rmxtra.com`, `aspredictions.com` + `accuratetip.com`, `freewinningtips.com`, `surepredictz.com`, `fbpredict.com`, `passionpredict.com`, `100predict.com`. Há um "Become a partner" → **venda de links/guest posts**.
4. **Telegram** como canal de retenção.
5. Embaixador editorial: "Analysis by **Ade Ola**", publicação **Beta Web Analysis Limited** (Ilorin, Kwara, Nigéria).

Leitura estratégica: **o ativo deles é SEO + rede de links + afiliado**, não o modelo. O modelo é o *conteúdo* que gera as 2.520 páginas indexáveis.

---

## 9. App: não existe APK — é PWA. E o que o Arsenal encontrou no APK de teste

### 9.1 KingsOdds

Não há APK do KingsOdds em lugar nenhum: o "Install the app" da sidebar é o prompt de instalação de PWA (`<button class="kl-install pwa-install" hidden>` + `site.webmanifest` + `sw.js`). Consequência direta para a análise: **não há superfície de app para desmontar, nem SSL pinning, nem root detection** — a superfície inteira é o PHP do servidor, e ela está aberta (robots liberado, `/health` e `/admin/` respondendo).

O que o service worker deles faz (e revela): páginas *network-first* com cópia offline, CSS/JS *cache-first* com refresh em background, push para kick-off/gols/FT por jogo favoritado, e "tips diários às 11:00". Deixaram no topo do arquivo: `/* Upload to: public_html/sw.js */`.

### 9.2 Smoke test do arsenal (Radare2 + Frida) no APK de referência

Como não existe APK do alvo, o pipeline foi validado no APK que já tínhamos (`replica/sports_alert/extracted/`, 1.3.7, React Native/Hermes, splits por ABI). Objetivo: provar que a cadeia `open_file → izz → afl` e a checagem de pinning/root funcionam neste ambiente.

| Passo | Comando / ferramenta | Resultado |
| --- | --- | --- |
| Abrir binário | `mcp__radare2__open_file` em `replica/kingsodds/apk-smoketest/libappmodules.so` (ELF aarch64, 1.712.224 B) | "File opened successfully" |
| Strings | `r2 -q -c 'izz'` | **7.469 strings**; nenhum endpoint/segredo no `.so` (esperado: RN guarda URL no bundle JS) |
| Funções | `mcp__radare2__list_functions` (`count`) | **timeout de 60 s** — `aaa` em 1,7 MB não fecha no orçamento do MCP. Limitação registrada; o caminho correto aqui é `apktool`/`jadx` no DEX ou `rabbin2 -zz` no bundle, não análise nativa completa |
| Pinning | `strings` nos 5 maiores DEX | `okhttp3/CertificatePinner$Builder`, `certificatePinner` presentes → API de pinning **disponível** na lib, mas **sem pin configurado visível** (nenhum hash `sha256/` hardcoded) |
| Root detection | `strings` nos DEX | lista de caminhos `/system/bin/su`, `/data/local/bin/su`, `/data/local/xbin/su`, `/sbin/su`, `/su/bin/su`, `/system/bin/failsafe/su` → lib de root-check presente |
| Integridade | `strings` nos DEX | `PlayIntegrityApiData(...)` → usa Play Integrity |
| Superfície | `aapt2 dump xmltree AndroidManifest.xml` | `INTERNET`, `POST_NOTIFICATIONS`, `SYSTEM_ALERT_WINDOW`, `AD_ID`, `WAKE_LOCK`, `USE_BIOMETRIC`, receivers da Samsung/Huawei… |
| Endpoints no bundle JS | `strings assets/index.android.bundle` (4,99 MB) | só URLs de lib (`reactnavigation.org`, `sentry.io`, `spotlightjs.com`) + domínio próprio `sportsalert.ai` — a base da API é montada em runtime |

### 9.3 Limitações honestas (Frida)

- `frida`, `frida-ps`, `frida-inject`, `frida-server` **estão instalados** no Termux.
- Mesmo assim, **não foi possível testar pinning/root em runtime**: o ambiente é Android sem root (nenhum `su` disponível para o Termux) e não há acesso a `adb`/device loopback para injetar contra um processo alvo. `frida-ps -U` não encontra dispositivo.
- Consequência metodológica: sobre o KingsOdds a pergunta **não se aplica** (não há app). Sobre o APK de referência, a conclusão é **estática** (pinning disponível na lib, sem pin hardcoded; root-check e Play Integrity presentes) e **não** validada em execução.
- Se algum dia houver APK do alvo, o caminho é: `frida-server` com root + `objection -g <pkg> android sslpinning disable` e um script de hook em `CertificatePinner.check`.

---

## 10. Fragilidades técnicas observadas (todas verificáveis agora)

1. **100% das páginas de partida dão HTTP 500.** Amostrei 12 URLs `match/*` aleatórias do próprio sitemap (1.606 existem) — **12/12 → 500**, corpo vazio. O link "/match/…" é o CTA principal de cada linha de previsão ("Tap any match for the full analysis"), e ele está morto. Googlar "kingsodds <time> vs <time>" cai num 500.
2. **Promessa quebrada na página de análise.** `/predictions/today` promete "form, head-to-head, **expected goals** and value". A página `/h2h/…` (que funciona) mostra apenas contagem de gols, %, forma e um texto gerado — **nenhum número de xG**, nenhum valor/EV.
3. **Base histórica rasa.** 1 confronto no H2H; arquivo por data só dos últimos dias.
4. **7 fontes web 404** na home (Inter, Plus Jakarta) — troca de tipografia inacabada.
5. **`/health` e `/admin/` públicos** — vazamento de operação (cron, disco, latência do feed).
6. **`sw.js` com instrução de deploy** comentada no arquivo servido ao público.
7. **Track record com 2 denominadores diferentes na mesma tela** (agregado geral e "value bets won") sem odd média por segmento → não auditável.
8. **Sem CLV**: como não guardam a odd de fechamento, nenhuma pick deles pode ser avaliada por linha de fechamento — nem por eles, nem por terceiros.

---

## 11. GreenScore × KingsOdds

### 11.1 O que o KingsOdds tem e nós não temos (ou temos menos)

| # | Eles | Nós | Comentário |
| --- | --- | --- | --- |
| 1 | **628–639 ligas** com previsão automática | cobertura menor (TBD por liga) | eles cobrem ligas exóticas (Derde Divisie, FAW Championship) para volume de SEO |
| 2 | **Slips prontos** (banker, 2/3/5 odds, acca, 5 trebles) | `bankers.ts`, `comboBuilder.ts`, `comboDoDia.ts`, `/bankers` | temos o motor; **falta empacotar como bilhete de 1 clique** |
| 3 | **Value bets page** com edge % por pick | `/ev`, `/oportunidades`, `/screener` | temos mais poder; falta a página-isca simples "value de hoje" |
| 4 | **Jackpots SportPesa** com picks e acompanhamento | não temos | produto de tráfego altíssimo no eixo Nigéria/Kenya |
| 5 | **Track record por liga e por mercado em tabela aberta** | `/desempenho` + `/api/track-record` (melhor: CLV, Brier, competência, faixas de TRUST) | tecnicamente somos superiores, mas a **apresentação** deles é mais digerível |
| 6 | **Hub de stats de liga** com base rates (gols/jogo, O2.5, BTTS, H/D/A) | `/api/standings`, `/ligas`, `/rankings` | falta a tabela "liga por liga lado a lado" |
| 7 | **Página de time** com splits casa/fora e rankings intra-liga | `/times`, `/jogadores` | |
| 8 | **PWA + push** (kick-off, gols, FT, tips diários) | push existe (`/api/push/value-alerts`, `valueAlertPush.ts`) | empacotar como PWA instalável é barato e aumenta retenção |
| 9 | **Canal Telegram** | não temos | canal de distribuição, não tecnologia |
| 10 | **2.520 URLs indexáveis** (match/league/team/h2h/tips/slips) | SEO é mais fino | match pages deles estão 500 → **janela aberta agora** |
| 11 | **Rede de 21 sites** trocando links | não temos | PBN é tática de tráfego; não copiar cegamente |
| 12 | **Afiliado de casa de aposta** (8xbet, ref próprio) | `/planos` está desativado (venda suspensa) | monetização explícita |

### 11.2 O que nós temos e eles não têm

| # | GreenScore | KingsOdds | Evidência nossa |
| --- | --- | --- | --- |
| 1 | **Dixon-Coles + grade de placares em código auditável** (`dixonColes`, `poisson`, `scoreMatrix`) | equivalente descrito em prosa, código fechado | `src/lib/hub/model.ts:L155-176` |
| 2 | **EV contra referência sharp (Pinnacle)** (`evPct`, `TRUST_EV_TETO`, `bestLine.ts`) | sem casa de referência, sem closing | `src/lib/mercadosPoisson.ts:L375`, `src/lib/valueBet.ts:L107` |
| 3 | **CLV — closing line value** | **zero** | `src/lib/clv.ts`, bloco `clv` em `/api/track-record` |
| 4 | **TRUST em 4 faixas + calibração por faixa** | faixas Small/Medium/Large e a tabela mostra que elas **mentem** na banda alta | `src/lib/credibility.ts`, `faixasDeConfianca` |
| 5 | **Backtesting auditável** (`/api/backtest`, `backtest.ts`, motivo congelado por pick) | acerto agregado, sem odd média por segmento, sem linha de fechamento | `src/lib/backtest.ts`, `motivoPick.ts` |
| 6 | **Brier score e ROI por liga × mercado** (`competencia.ts`) | não existe | `src/lib/competencia.ts` |
| 7 | **Alertas de escalação** (`alertaEscalacao.ts`, `/api/testar-alerta`) | não existe (0 menções a lineup) | `src/lib/alertaEscalacao.ts` |
| 8 | **Análise de árbitro** (`arbitros.ts`, `arbitrosFonte.ts`, `/arbitros`) | não existe (0 menções a referee) | `src/lib/arbitros.ts` |
| 9 | **Detector / edge / screener / camadas / validador** | só listas estáticas | `src/app/detector`, `edge`, `screener`, `validador`, `src/lib/camadas.ts` |
| 10 | **Best line / line shopping entre casas** | uma odd única, casa não identificada | `src/lib/bestLine.ts` |
| 11 | **Página inteira funcionando** | `/match/*` 500 em 100% da amostra | §10.1 |
| 12 | **Metodologia legível + limitações explícitas** | boa, mas com promessa de xG que a página não entrega | `/metodologia` |

### 11.3 O número que resume a comparação

| | KingsOdds (publicado por eles) | GreenScore (o que medimos) |
| --- | --- | --- |
| Acerto | 67,6% (30d) | não é a métrica que perseguimos |
| Odd média | 1,42 | — |
| **ROI flat** | **−4,03%** | medido em `/desempenho` por liga × mercado |
| **CLV** | **não medido, não medível** (não guardam closing) | medido pick a pick |
| **Calibração nas faixas altas** | −6 a −7 pontos | por faixa de TRUST |
| **Auditabilidade por terceiro** | agregados escolhidos por eles | backtest recomputável + motivo congelado |

---

## 12. Posicionamento estratégico do GreenScore

### 12.1 A frase que ganha a discussão

> **"Acerto não é lucro. O KingsOdds acerta 68% — e, com a odd média que eles mesmos publicam, isso dá −4% de ROI. O GreenScore mede a única coisa que decide dinheiro: a linha de fechamento."**

É factual, verificável, e usa **os números deles**. Não é ataque; é matemática. E é exatamente o que o visitante de site de tips não percebe sozinho.

### 12.2 Três argumentos, em ordem de força

1. **CLV / closing line (o argumento nuclear).** "Se a nossa pick bateu a linha de fechamento da Pinnacle, o preço que você pegou era maior do que o mercado passou a achar justo." Nenhum concorrente da categoria publica isso. O KingsOdds **estruturalmente** não pode: não guarda closing.
2. **Calibração honesta vs selo de confiança.** Eles dão o selo "Large" para ≥62% e a própria tabela mostra 80%+ realizando 77%. Nós publicamos a faixa de TRUST e o erro de cada faixa. "Confiança que se mede, não que se declara."
3. **Motor aberto vs caixa-preta.** Publicamos Dixon-Coles + grade de placares + EV + Brier. Eles descrevem em prosa e não mostram um único número de xG na página que promete xG.

### 12.3 O que copiar deles (e é barato)

- **Slips de 1 clique** (banker, 2/3/5 odds, acca, trebles) — nosso `comboBuilder` já existe; falta a embalagem.
- **Página "Value bets de hoje"** — uma tela, uma tabela, sem jargão: jogo, mercado, odd, nosso %, edge %.
- **Hub "ligas lado a lado"** (gols/jogo, O2.5, BTTS, H/D/A) — dado que já temos, apresentação que não temos.
- **PWA instalável + push de kick-off/gol/FT** — nosso `valueAlertPush` é mais sofisticado; falta o ícone na tela inicial.
- **Track record em tabela digerível** com as 4 colunas deles (mercado, picks, acerto) **mais** as nossas (odd média, ROI, CLV) — a comparação fica autoexplicativa.
- **Jackpot slips** (se houver demanda local): copia o formato, não o parceiro.

### 12.4 O que NÃO copiar

- **Volume por volume**: 628 ligas existem para gerar 2.520 páginas, não para gerar edge. Cobrir liga exótica dilui calibração — e a tabela deles por liga mostra isso (Liga Profesional Argentina 52%, FKF Kenya 58%).
- **Hit rate como manchete**: é a métrica que esconde ROI negativo.
- **PBN de 21 sites**: funciona até o Google olhar; é risco de domínio, não vantagem.
- **`/health` e `/admin/` abertos**: nós não expomos operação.

### 12.5 A janela de agora

As **1.606 páginas `/match/*` deles estão em HTTP 500** (12/12 na amostra), e são justamente as que recebem busca por "time A vs time B". É tráfego de cauda longa que está caindo no chão neste momento. Se o GreenScore tiver página de jogo indexável por confronto, essa é a lacuna mais barata do mercado hoje.

---

## 13. Reprodução

```bash
cd /data/data/com.termux/files/home/sports_platform

# 1. recon HTTP puro (sem browser, sem RAM)
curl -sS -A "Mozilla/5.0" -D replica/kingsodds/raw/home.headers.txt \
     -o replica/kingsodds/raw/home.html https://www.kingsodds.com/
curl -sS -A "Mozilla/5.0" -o replica/kingsodds/raw/live.json https://www.kingsodds.com/live
curl -sS -A "Mozilla/5.0" https://www.kingsodds.com/health
curl -sS -A "Mozilla/5.0" "https://www.kingsodds.com/search?json=1&q=arsenal"
curl -sS -A "Mozilla/5.0" "https://www.kingsodds.com/track-record?d=90"

# 2. captura CDP (Obscura headless) — depois derrubar para liberar ~620 MB
bash .tmp/cdp-up.sh
node replica/kingsodds/cdp/capture.mjs "https://www.kingsodds.com/" 30000
bash .tmp/cdp-down.sh

# 3. matemática do track record
python3 -c "
for lbl,w,g,o in [('30d',5691,8421,1.42),('90d',16418,25578,1.51)]:
    print(lbl, f'{w/g*100:.2f}% hit', f'ROI {(w/g*o-1)*100:+.2f}%')"

# 4. smoke test radare2 no APK de referência
unzip -o -q replica/sports_alert/extracted/config.arm64_v8a.apk lib/arm64-v8a/libappmodules.so -d replica/kingsodds/apk-smoketest
r2 -q -c 'izz' replica/kingsodds/apk-smoketest/libappmodules.so | grep -iE 'https?://|apikey|secret'
aapt2 dump xmltree --file AndroidManifest.xml replica/sports_alert/extracted/com.sportsalert.app.apk | head -40
```

### Anexos

| Arquivo | Conteúdo |
| --- | --- |
| `raw/home.html` | home completa (124.681 B) |
| `raw/live.json` | payload `/live` (1.667 B) |
| `raw/site.js` | JS próprio (33.304 B) — poll, push, favoritos, busca |
| `raw/how-it-works.html`, `about.html` | metodologia declarada |
| `raw/track-record.html`, `track-record-90.html` | o painel de auditoria deles, 30d e 90d |
| `raw/pg-*.html` | league, team, h2h, stats, value-bets, large-stake, slips, partners, jackpots, predictions |
| `raw/sitemap.xml` | 2.520 URLs |
| `raw/robots.txt`, `raw/home.headers.txt` | infraestrutura |
| `cdp/capture.mjs`, `cdp/requests-home.md` | script e resultado da captura CDP |
| `apk-smoketest/libappmodules.so` | binário usado no smoke test do Radare2 |

> `raw/` e `apk-smoketest/` ficam fora do git (ver `.gitignore`): são artefatos grandes e reproduzíveis.

---

*Relatório de análise externa. Nenhum arquivo do GreenScore foi modificado; nenhum build foi executado. O servidor CDP do Obscura foi encerrado ao fim da captura e a memória devolvida ao sistema.*
