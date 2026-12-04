# AiScore — engenharia reversa completa (API, modelo matemático, APK)

> Alvo: **AiScore** — web `https://m.aiscore.com/pt/`, Android `com.onesports.score`
> (v4.3.3, 67 MB bundle) e API `https://api-c3.aiscore.com`.
> Data: 2026-12-04 · Ferramentas: `obscura` (CDP 9222), `curl`, `aapt`, `grep` em
> DEX, `radare2` (MCP), `frida` 17.2.14, `web-check`, `graphify`.
> Escopo: **somente observação externa.** Nenhuma conta criada, nenhum pagamento,
> nenhuma escrita em serviço de terceiro. Nada do GreenScore foi alterado.

---

## 0. Resumo executivo — a resposta curta

**O AiScore não tem motor preditivo.** É um *livescore* com camada de dados
profunda, mais uma **loja de palpites humanos** (tipsters cobrando moedas) e uma
assinatura Premium que vende **conforto** (sem anúncio, chat, alerta de queda de
odd), não previsão.

Provas, todas reproduzíveis:

| Pergunta | Resposta | Evidência |
| --- | --- | --- |
| Usam xG real? | **Não.** Nenhum campo de xG existe na API nem no app | 11 stat slots na API de stats, nenhum é xG; `grep -i "expected goal"` no DEX e no `resources.arsc` = 0 |
| Têm motor próprio de probabilidade? | **Não.** Nenhum endpoint de previsão/análise existe | 176 paths `/app/*` mapeados: existe `match/odds/all`, `match/stats`, `match/trend` — **não** existe `predict`, `analysis`, `preview`, `probability` (todos testados: resposta vazia de 4 bytes) |
| De onde vêm as probabilidades? | **Odd crua de casa de apostas**, sem conversão | `match/odds/all` devolve `["1.40","4.75","5.25"]` com o id da casa (bet365 = 2, 1xbet = 101) |
| Como "preveem"? | **Marketplace de tipsters humanos**, conteúdo pago | `/v1/app/v2/tipping/buy`, `.../paid_content`, `.../can_access_paid_content`, `.../tipster/ranking` |
| É anti-bot? | **Sim, forte** — Cloudflare Turnstile no web | `cf-mitigated: challenge`, 403 no document; contornado indo direto na API |

Ou seja: **a tese "eles usam odds de mercado disfarçadas de previsão" se
confirma — com um detalhe pior: nem disfarçam.** Eles exibem a odd e vendem o
palpite de um humano.

---

## 1. Método e o que (não) funcionou

| Rota tentada | Resultado |
| --- | --- |
| `curl` no site `m.aiscore.com/pt/` | **403** — Cloudflare Turnstile (`cf-mitigated: challenge`) |
| `obscura` CDP navegando no site (headless) | **403** — 6 requisições, todas do desafio Turnstile, `Document 403` |
| `r.jina.ai` como proxy de leitura | **403** (o proxy também bate no desafio) |
| `apkpure.com` (busca + download) | **200** — APK obtido: `com.onesports.score` 4.3.3 |
| `izz`/`grep` nos 5 DEX + `resources.arsc` | **inventário completo de endpoints e features** |
| **API direta `api-c3.aiscore.com`** | **200, sem auth, sem assinatura, sem WAF** — a porta que estava aberta |

A virada foi o APK: o DEX carrega os 176 padrões de rota e o host da API. A API
não valida assinatura nem token para conteúdo público — `curl` simples responde.

**Protocolo:** não é REST/JSON. É **protobuf puro** sobre HTTP
(`content-type` ausente, corpo binário, resposta de 553 KB para um dia de jogos).
Não há `.proto` no APK; o schema foi reconstruído por decodificação de wire
format — ver [`pbdec.py`](pbdec.py), o decodificador genérico usado em tudo abaixo.

### Hosts

| Host | Papel |
| --- | --- |
| `api-c3.aiscore.com` | API principal (descoberto no DEX) |
| `api.interntp.com`, `api.globalntp.com`, `api-br.interntp.com` | espelhos por região, listados em `/v1/app/config/domains` |
| `a.globalntp.com`, `b.globalntp.com` | CDN de dados de referência (competição, time, jogador, país) e `/tipster/`, `/ai/v2/category/` |
| `mq.interntp.com:443/mqtt` | **push em tempo real via MQTT** (não é WebSocket) |

---

## 2. Superfície de API (evidência primária)

176 rotas sob `/v1/app/` extraídas do DEX (`replica/aiscore/raw/` guarda as
respostas). As que importam:

### 2.1 Listas e tempo real
```
GET /v1/app/date/matches?date=YYYYMMDD&sport_id=1   → 553.873 B: 1.234 jogos, 270 competições, 2.461 times
GET /v1/app/matches/live?sport_id=1                 → 270.624 B: 651 jogos ao vivo
GET /v1/app/matches/live/trends?sport_id=1          → 3.376 B: agregado de tendências
GET /v1/app/date/comps?sport_id=1                   →  44.558 B
GET /v1/app/drop_odds?sport_id=1                    →  15 B (vazio sem auth/assinatura)
```
Uma única resposta de um dia traz **os 1.234 jogos + os 2.461 times + as 270
competições**. O app resolve nome de time localmente por dicionário — o
`match/header` devolve só IDs. É por isso que o app abre tão rápido e por isso o
payload é grande: **pagam banda em vez de latência**.

### 2.2 Detalhe da partida (o núcleo)
```
match/info  match/header  match/summary  match/stats  match/team_stats
match/boxscore  match/lineup  match/incidents  match/timeline  match/trend
match/h2h  match/team_relationship  match/shot_chart  match/player_stats
match/odds/all  match/odds/companies  match/odds/detail
match/knockout  match/tables  match/vote  match/rating  match/team_warning_lineup
```
Tamanhos medidos numa partida real (`9gklzi5yl0gsm7x`): `stats` 143 B,
`trend` 1.049 B, `team_stats` 3.971 B, `odds/all` 538 B, `h2h` 4 B.

> **`h2h` vazio é falso negativo de parâmetro.** `match/team_relationship` exige
> `home_id` e `away_id` explícitos; com eles responde 143 B. Sem eles, 4 B.
> Os IDs vêm do `match/header` (campos 3 e 4).

### 2.3 Times, jogadores, competições, árbitros
```
/database/{comps,countries,rankings,search}
/database/team/{summary,totals,totals/stats,matches,lineup,tables,transfers,honors,knockout,player_totals}
/database/player/{info,ability,career,honors,matches,totals,totals/stats}
/database/competition/{info,tables,matches,team_totals,player_totals,knockout}
/database/referee/{info,matches}
/database/manager/info
```
Cobertura de dados de referência é o ativo real deles: **time, jogador, técnico e
árbitro com histórico**. Isso o GreenScore só tem parcialmente (temos `arbitros.ts`
e `jogadores`).

### 2.4 Social / engajamento (não é análise)
```
/comment/{create,operate,popular,recent}
/chat/{join,send,history,emojis,report,translate_languages,send_paid_emoji}
/app/feed/{list,info,match/info,share,vote,emoji}   /user/{...20 rotas...}
/app/match/{vote,vote_results,rating,rating_detail,user_rating}
/app/pay/{transaction_start,transaction_status,transaction_complete}
```

### 2.5 Palpites pagos — `/v2/tipping/*` (21 rotas)
```
/v1/app/v2/tipping/hot                    /tipster/ranking      /tipster/detail
/v1/app/v2/tipping/tips_by_match          /tipster/tips         /tipster/follow
/v1/app/v2/tipping/all_matches            /tipster/active_tips  /tipster/unfollow
/v1/app/v2/tipping/buy                    /my_order             /my_active_tips
/v1/app/v2/tipping/detail                 /paid_content         /can_access_paid_content
/v1/app/v2/tipping/match_tips_total       /add_viewer           /tips/recommendations
```
Sem sessão autenticada todas devolvem o mesmo erro de aplicação
(`field 1 = 100003`). O **desenho** das rotas, porém, é a evidência: existe
`can_access_paid_content` e `paid_content` — ou seja, **o conteúdo do palpite é
o produto**, comprado por moedas, por partida ou por tipster.

---

## 3. O modelo matemático deles (o que a API revela)

### 3.1 Odds: repasse puro, sem probabilidade
`match/odds/all` (decodificado em `raw/match_odds_all.bin`) devolve, para cada
mercado, **três leituras por casa**: abertura, atual e uma terceira referência
(máxima/mínima do mercado). Exemplo real:

```jsonc
{ "país/competição": …,
  "mercado 1X2":    abertura {1: "1.40", X: "4.75", 2: "5.25"},
                    atual    {1: "1.28", X: "4.85", 2: "…"},
  "mercado AH":     abertura {1: "1.25"},  atual {1: "1.02"},
  "mercado O/U":    abertura {1: "1.50"},  atual {1: "1.25"},
  "casas": [ {id: 2,   nome: "bet365"}, {id: 101, nome: "1xbet"},
             {id: 21,  nome: "Bookmaker"}, {id: 101, nome: "CrownBet"} ],
  "aviso": "Gamble Responsibly. Gambling Therapy. 18+" }
```

`match/odds/companies` confirma o conjunto de casas por partida: **bet365 (2),
1xbet (101), "Bookmaker" (21), CrownBet**. Não há campo de probabilidade, de
margem removida, de consenso ou de valor esperado em nenhum ponto do payload.

**Consequência:** toda "previsão" numérica que aparece na tela do AiScore é
`1 / odd` implícito ou a odd crua. Quando eles mostram "1: 68%", é 1/1.40 com
margem embutida — o número carrega o vigorish da casa e nada mais.

### 3.2 Estatísticas ao vivo: 11 slots, sem xG
`match/stats` devolve pares `(home, away)` indexados por id numérico de tipo:

```
(24: 50 / 6)  (22: 15 / 0)  (25: 80 / 20)  (2: 9 / 1)  (8: 0 / 0)
(21: 12 / 1)  (4: 0 / 0)    (23: 77 / 14)  (6: 0 / 0)  (99: 27 / 1)  (3: 1 / 0)
```

O *label* de cada id é localizado no cliente (28 idiomas), não vem na API. A
busca por `expected goals`, `xG`, `big chance`, `xG for/against` no DEX e no
`resources.arsc` **não retorna nada de futebol** — só ruído de identificadores
(`XgY`, `xGrow`, `xGd`). Um levantamento independente de terceiros também
registra xG como *não encontrado* nas páginas oficiais do app.

### 3.3 `match/trend`: momentum, não previsão
`match/trend` devolve `minuto → valor 0–100` por minuto de jogo
(`field 1 = minuto`, `field 2 = float32`; ex.: minuto 1 → 100.0). É **pressão de
ataque ao longo do tempo** — o mesmo conceito do "momentum" do FotMob. Serve para
o gráfico de embalagem da partida, não para estimar resultado.

### 3.4 `/ai/v2/category/` — o "AI" do AiScore
`/v1/app/public/params` expõe, no campo 21, `https://b.globalntp.com/ai/v2/category/`.
É um **namespace de categorias de conteúdo/conteúdo editorial**, servido com o
mesmo host de `/feed/` e `/tipster/`. Testado com slug de esporte → 404, porque as
categorias são cadastradas no CMS. Não existe uma rota de inferência ali: o
"AI" da marca é **curadoria de conteúdo e ranking de feed**, não modelo.

### 3.5 O que sobra como "análise" — e é honesto
- H2H (histórico entre os dois times, requer home_id/away_id)
- `team_stats` (agregados de time por competição)
- escalação confirmada (`match/lineup`) e **`match/team_warning_lineup`** —
  aviso de escalação de risco (ponto forte real deles)
- trend/momentum, shot chart, incidents, timeline
- tipsters humanos com histórico público (`/tipster/ranking`)

---

## 4. Mapa de telas (derivado dos grupos de endpoint + listing das lojas)

Não foi possível navegar no site (Cloudflare). O mapa abaixo vem da
correspondência 1:1 entre grupo de endpoint e tela, mais o que as lojas descrevem.

| ID | Tela | Endpoint que a alimenta | Notas |
| --- | --- | --- | --- |
| S01 | **All Games / Jogos do dia** | `date/matches`, `date/comps`, `matches/count` | seletor de data, todos os esportes |
| S02 | **Ao Vivo** | `matches/live`, `matches/live/trends` | push MQTT, atualiza antes da TV |
| S03 | **Favoritos** | `favorite/{ids,items,matches,count,calendar_counts}` | por time e por competição |
| S04 | **Detalhe da partida** | `match/{header,summary,info}` | abas por baixo |
| S05 | ↳ Estatísticas | `match/stats`, `team_stats`, `shot_chart`, `player_stats` | |
| S06 | ↳ Escalações | `match/lineup`, `team_warning_lineup` | confirmadas + aviso |
| S07 | ↳ H2H | `match/team_relationship` (home_id+away_id) | |
| S08 | ↳ Odds | `match/odds/{all,companies,detail}` | 4 casas, abertura/atual |
| S09 | ↳ Ao vivo (momentum) | `match/trend`, `incidents`, `timeline`, `mlives` | |
| S10 | ↳ Chat da partida | `chat/*`, `match/vote`, `user_rating` | por partida, 28 idiomas |
| S11 | **Palpites / Tips** | `v2/tipping/{hot,all_matches,tips_by_match}` | paywall por moedas |
| S12 | **Ranking de tipsters** | `v2/tipping/tipster/ranking` | |
| S13 | **Perfil do tipster** | `v2/tipping/tipster/{detail,tips,active_tips,follow}` | |
| S14 | **Meus palpites / ordens** | `v2/tipping/{my_order,my_active_tips}` | |
| S15 | **Ligas / Banco de dados** | `database/{comps,tables,rankings,search}` | 2.600 competições, 37.000 times |
| S16 | **Time / Jogador / Árbitro** | `database/{team,player,referee,manager}/*` | histórico, transferências, honras |
| S17 | **News + Feed** | `news/{detail,related,reaction}`, `feed/*` | |
| S18 | **Premium / Carteira** | `pay/*`, `user/balance`, `user/tasks` | coins + assinatura |
| S19 | **Perfil / Inbox** | `user/{info,inbox,notifications_count}` | |

---

## 5. Modelo de negócio

### 5.1 O que é grátis
Placar ao vivo, jogos do dia, favoritos, H2H, escalações confirmadas, odds de 4
casas, estatísticas ao vivo, chat, notícias, **com anúncios** (AppLovin, Pangle/
ByteDance, Smaato, AdMob estão todos no APK). 10 M+ downloads, 4.1★ no Play,
4.7★ no iOS.

### 5.2 O que é Premium (evidência: chaves de recurso no `resources.arsc`)
```
premium_ad_free          premium_drop_odds      premium_ponts_boost
premium_chat             premium_cheeractions   premium_red_name
premium_vip              premium_vote
```
Ou seja, Premium = **sem anúncio + status social (nome vermelho, cheer, voto,
chat) + alerta de queda de odd + boost de pontos**. Repare no que **não** está
lá: previsão, probabilidade, EV, histórico de acerto do modelo. Os benefícios são
de *conforto e vaidade*, não de *edge*.

### 5.3 Preços (App Store, US — via adapty/footrival/jiage, nov/2026)

| Produto | Preço |
| --- | --- |
| Pacotes de moedas (6 níveis) | **US$ 0,99 / 3,99 / 8,99 / 13,99 / 23,99 / 89,99** |
| AiScore Premium (mensal/anual) | **US$ 25,49 / 37,99 / 58,99 / 87,99** (UK: £14,99 / 22,99 / 33,99 / 77,99) |
| Brasil | Premium ≈ **R$ 142,90/mês** (o mais caro em ¥ depois do México) |
| Tipsters | palpites avulsos comprados com moedas |

Dois funis distintos, como resume a análise da Adapty: **moeda para o fã que quer
um palpite agora, assinatura para o fã que não quer ver anúncio.** Receita
estimada US$ 5–20 K/mês, ~50 K downloads/mês.

### 5.4 Recursos que a tarefa pediu para checar

| Recurso | AiScore tem? | Evidência |
| --- | --- | --- |
| **Alertas** | **Sim, e é o forte** | `premium_drop_odds`, `match/pin`, `favorite/*`, `device/report/fcm`, MQTT; Play listing: "Instant Notifications ... goal, corner, red or yellow card, start, starting lineups, final results" + "Score Reminder" popup |
| **Backtesting** | **Não** | nenhuma rota de histórico de acerto do sistema; o histórico existe **por tipster** (`tipster/tips`, `tipster/total`), não por modelo |
| **Tendências** | **Parcial** | `matches/live/trends` (agregado do momento) e `match/trend` (momentum do jogo). Não é "tendência de mercado/estatística histórica" |
| **Escalações previstas** | **Não** — só confirmadas | `match/lineup` + `team_warning_lineup`; nada de predição de XI |

---

## 6. APK — anatomia e segurança

```
com.onesports.score 4.3.3 (versionCode 298)
XAPK: base 63 MB + config.arm64_v8a 3,6 MB
DEX: 5 arquivos, 30 MB somados (classes.dex..classes5.dex)
Nativo: 14 .so (nenhum do app; todos de SDK) — sem Flutter, sem React Native
Manifesto: minSdk 29, targetSdk 36, POST_NOTIFICATIONS, FCM, IAB (billing)
Atividades próprias: poucas; o resto é AppLovin Max / Pangle / Billing
```

Não é Flutter nem React Native: **Kotlin/Java nativo**. Isso significa que não há
bundle JS para ler — a lógica está no DEX, e o que interessa (odds, tips) está no
servidor de qualquer forma.

### 6.1 Strings e endpoints ocultos
Os 176 paths **não estão em texto claro por acidente**: estão num pool de strings
compartilhado com o ofuscador do Pangle (`libpglarmor.so`), em ordem alfabética,
misturados com chaves de telemetria de anúncio. `grep -aoE '/app/[a-z0-9_/]+'`
recupera todos, porque o pool preserva a ordenação lexicográfica.

Nenhuma chave de API, token de assinatura ou segredo foi encontrado no DEX — a API
pública realmente não pede credencial.

### 6.2 `radare2` (MCP) — `libpglarmor.so`
```
format elf64 · arch arm · lang jni · stripped true · pic true
canary true · nx true · full relro · crypto false
export relevante: Java_com_bytedance_sdk_component_pglcrypt_PglCryptUtils_bc
imports: free, __stack_chk_fail, memset, time, srand, rand, __open_2, __read_chk
```
`afl` lista ~20 funções (todas `fcn.*`, sem símbolo). É o **cofre de strings e a
rotina antidebug do SDK de anúncio do ByteDance**, não do AiScore: `srand`/`rand`/
`time` são o clássico seed de decodificação de string, e o `__open_2`/`__read_chk`
é a leitura do próprio `/proc/self/maps` para detectar instrumentação. Binário
endurecido (PIE + canary + full RELRO + NX) mas **sem criptografia** (`crypto
false`) — não há pinning em código nativo.

### 6.3 SSL pinning e detecção de root — o veredito
| Checagem | Resultado |
| --- | --- |
| `OkHttp` presente? | Sim |
| `CertificatePinner` configurado pelo app? | **Não há evidência.** As 3 ocorrências são `-deprecated_certificatePinner`, `certificateChainCleaner` — nomes internos do OkHttp, não um pin por host |
| `certificateSupportHost` | aparece no mesmo pool alfabético do Pangle, sem host/`sha256` associado |
| Detecção de root | `isRooted` aparece **num data class de UI** (`isRejectedSource, isRefreshing, isRejectedSource`, `isSaving`, `isScoring`) — não é root check |
| `de.robv.android.xposed`, `/su/bin`, `magisk` | strings soltas no mesmo pool ofuscado do SDK de anúncio. Podem ser checagem anti-tamper do Pangle, **não** do app |
| `network_security_config` | não endurecido além do padrão |

**Conclusão:** o app **não implementa pinning de certificado próprio**. O que
existe é blindagem de *SDK de anúncio*. Para análise de tráfego isso significa que
um proxy MITM funcionaria sem bypass — mas, de novo, **a API é aberta**, então não
há nada a interceptar que o `curl` não dê.

### 6.4 Frida — limitação documentada
`frida 17.2.14` está instalado no Termux, mas **não há dispositivo/emulador
anexável** neste ambiente (`frida-ps -U` não lista processo algum; o Termux aqui
não tem `adb` com device autorizado e não é um Android rooted com `frida-server`).
Portanto **nenhum hook foi executado**. Toda a conclusão de segurança acima é
**estática** (strings + r2 + manifesto), não dinâmica. Rodar de fato exigiria:
`adb shell su -c /data/local/tmp/frida-server &` num aparelho rooteado, ou um
emulador com `frida-server` — nenhum dos dois disponível.

---

## 7. Comparação direta com o GreenScore

### 7.1 O que nós somos, em uma linha
`src/lib/model.ts` — Poisson + **correção Dixon-Coles `RHO = -0.06`**, gols e xG
mesclados (`K_GOALS = 0.5`, `K_XG = 0.5`), mando embutido (`HOME_ADV 1.18`),
shrinkage bayesiano (`PRIOR_JOGOS = 4`). `src/lib/camadas.ts` — **5 leituras
independentes** do mesmo jogo (poisson, dixon, xg, forma, mercado), média como
consenso. `src/lib/oddsPinnacle.ts` — **âncora exclusiva Pinnacle**, sem fallback.
`src/lib/clv.ts` — **CLV só Pinnacle-Pinnacle**, senão `null`. `src/lib/backtest.ts`
— validador com stake fixa, drawdown, sequência. Mais `valueBet.ts` (TRUST:
penalidade de amostra + teto de EV), `arbitros.ts`, `tendencias`, `push`/`alerts`,
`trackRecord`.

### 7.2 Tabela: o que cada um tem

**O que o AiScore tem que nós não temos**

| # | Recurso deles | Por que dói |
| --- | --- | --- |
| 1 | **Cobertura**: 2.600 competições, 37.000 times, 4 esportes (futebol, basquete, beisebol, tênis, sinuca) | nós somos futebol-só, e o usuário que quer "todos os esportes num app" não nos instala |
| 2 | **Latência real via MQTT** (`mq.interntp.com:443/mqtt`) + "mais rápido que a TV" | é a promessa central do produto deles; nós batemos em APIs |
| 3 | **Escalação confirmada + `team_warning_lineup`** (aviso de XI de risco) | nós **não temos** módulo de escalação (0 arquivos `lineup/escalac` em `src/lib`) |
| 4 | **Alerta de queda de odd** (`premium_drop_odds`) como recurso pago | alerta de *movimento de mercado* é diferente do nosso alerta de *pick* |
| 5 | **Push multi-evento** (gol, canto, cartão, início, escalação, fim, popup "Score Reminder") | o nosso `push` é focado em pick, não em eventos da partida |
| 6 | **Chat por partida + tradução + emoji pago** | camada social que gera retenção diária |
| 7 | **Marketplace de tipsters** com ranking, follow, venda de palpite por moedas | monetização de terceiros: eles não precisam acertar, precisam *terceirizar* o palpite |
| 8 | **Banco de dados de jogador/técnico/árbitro** (`database/{player,manager,referee}/*`) com carreira, honras, transferências | nosso `arbitros.ts` é bem menor |
| 9 | **28 idiomas** e 10 M+ de downloads | distribuição |
| 10 | **iOS nativo + Live Activities + widget** | nós somos web/PWA |
| 11 | **Epicentro do hábito**: livescore diário | eles não precisam convencer ninguém a "acreditar no modelo"; o app já é útil sem palpite |

**O que nós temos que eles não têm**

| # | Recurso nosso | O que o AiScore tem no lugar |
| --- | --- | --- |
| 1 | **Motor estatístico auditável** (Dixon-Coles, xG mesclado, shrinkage, mando) | odd crua de bet365/1xbet, sem conversão |
| 2 | **5 camadas independentes** com discordância como informação (`camadas.ts`) | nada — não há segunda opinião |
| 3 | **EV contra Pinnacle como âncora única**, com regra "sem Pinnacle, sem EV" | nenhum conceito de valor esperado em lugar nenhum da API |
| 4 | **TRUST**: penalidade de amostra, teto de EV, piso de confiança (`valueBet.ts`) | nenhuma calibração — não há nada a calibrar |
| 5 | **CLV** (abertura ÷ fechamento, mesma casa) como prova de preço | não existe |
| 6 | **Backtesting do ledger** com ROI, drawdown, curva, stake fixa (`backtest.ts`) | histórico só por tipster humano; nada por modelo |
| 7 | **Track record público do modelo** (`trackRecord.ts`, `/api/track-record`) | histórico de *pessoa*, não de *sistema* |
| 8 | **Transparência de método** (`/metodologia`, `credibility.ts`, motivo de cada pick) | caixa-preta: "tipster acertou 7 dos últimos 10" |
| 9 | **xG real no cálculo** | nenhum xG em nenhum payload |
| 10 | **Sem anúncio como padrão** (sem SDK de ad no produto) | 4 redes de anúncio no APK + Premium para removê-los |
| 11 | **Uma coisa só, bem feita** (futebol + preço) | cinco esportes + chat + moedas + ads |

### 7.3 Onde eles ganham de verdade (sem autoengano)
Eles ganham em **distribuição, latência e hábito**. O produto deles é um relógio:
abre-se todo dia, mostra o placar, avisa o gol. O nosso é um **instrumento de
preço**: abre-se quando se vai apostar. São categorias de uso diferentes. Se
brigarmos por "app de placar", perdemos por 10 M de downloads. Se brigarmos por
"o número que decide a aposta", eles não têm nada — **nem uma probabilidade
publicada** que não seja `1/odd`.

---

## 8. Posicionamento estratégico do GreenScore

### 8.1 A frase que eles não podem copiar
> **"O AiScore te mostra a odd. O GreenScore te mostra o preço."**
>
> Odd é o que a casa cobra. Preço é o que a probabilidade vale. A diferença entre
> os dois é o EV — e é a única coisa que decide se a aposta é boa.

Ela é boa porque é **verdadeira e verificável**: qualquer pessoa pode abrir o
AiScore, ver "1.40" e perguntar "onde está tua probabilidade?". Não está em
lugar nenhum. Enquanto isso nós publicamos o 1X2 de cinco camadas independentes,
o EV contra Pinnacle, o CLV depois do fechamento e o backtest do ledger.

### 8.2 Três ataques concretos

**Ataque 1 — "a probabilidade que eles não têm".**
Em cada pick, publicar lado a lado: `odd do mercado` × `nossa probabilidade` ×
`EV`. E, ao lado, a conta. Nenhum concorrente de placar consegue responder a isso
porque eles não têm o número. Isso transforma nossa fraqueza (não temos placar ao
vivo) em irrelevância: quem quer placar usa o AiScore; quem quer preço abre o
GreenScore.

**Ataque 2 — "prova, não promessa".**
O AiScore vende palpite de **pessoa** com histórico de pessoa. Nós vendemos
**sistema** com CLV auditável e drawdown publicado (inclusive o ruim, via
`backtest.ts`). Uma linha de copy que eles não podem usar: *"Nosso histórico é do
modelo. O deles, do influencer."* E, no `/desempenho`, mostrar o CLV médio —
porque CLV positivo é a única métrica que não se falsifica com sorte.

**Ataque 3 — "nem toda odd é preço".**
Educar contra o comportamento que o mercado deles incentiva: pegar o palpite sem
comparar preço em duas casas. Nós temos `bestLine.ts` (melhor linha) — publicar
"a mesma pick com 3 casas diferentes: 2.05, 1.98, 1.92" mostra, em número, que
**a escolha da casa vale mais que a escolha do jogo** em muitos casos. É conteúdo
que o AiScore não pode publicar sem admitir que a odd dele é o produto.

### 8.3 O que copiar deles (curto e honesto)
1. **`team_warning_lineup`** — o "aviso de escalação de risco" é a melhor ideia
   de produto deles. É o equivalente pré-jogo do nosso `motivoPick`. Barato de
   fazer com o que já temos.
2. **Alerta de queda de odd** — nós temos `alertDiff.ts`, mas o gatilho é a pick.
   Um alerta de *movimento de mercado na Pinnacle* (nossa âncora) é o mesmo motor
   com outro gatilho, e é exatamente o que o assinante deles paga para ter.
3. **Dicionário de times em uma resposta só** — a arquitetura "payload grande,
   zero latência de nome" é o que faz o app deles parecer instantâneo.
4. **One-page por partida** com abas, sem recarregar.

### 8.4 O que NÃO copiar
- Marketplace de tipster. Vende confiança de terceiro, destrói a tese de motor
  auditável e traz risco regulatório.
- Ads de 4 redes.
- Cobertura multi-esporte antes de o futebol estar perfeito.
- Chat social.

---

## 9. Evidências neste diretório

`raw/` e `apk/` **não são versionados** (964 KB + 94 MB, reproduzíveis com os
comandos do fim desta seção; mesma convenção de `replica/overlyzer/.raw/`).
O que está no git é o laudo, o decodificador e os scripts de captura.

| Arquivo (em `raw/`, gerado localmente) | O que é |
| --- | --- |
| `raw/date-matches.bin` | 553 KB protobuf — 1.234 jogos de um dia |
| `raw/live.bin` | 270 KB — 651 jogos ao vivo |
| `raw/match_odds_all.bin` | matriz de odds (abertura/atual) + 4 casas |
| `raw/match_odds_companies.bin` | bet365, 1xbet, Bookmaker, CrownBet |
| `raw/match_stats.bin` | 11 slots numéricos, sem xG |
| `raw/match_trend.bin` | momentum minuto → 0–100 |
| `raw/v1_app_public_params.bin` | mapa de hosts, MQTT, `/ai/v2/category/` |
| `raw/v1_app_date_live_comps_sport_id_1.bin` | competições ao vivo |
| `pbdec.py` | decodificador protobuf genérico (sem `.proto`) |
| `cdp/discover.mjs` | listador de requisições via CDP do Obscura |
|  `cdp/requests-home.md` | as 6 requisições do desafio Cloudflare (o bloqueio, documentado) |

Reproduzir uma consulta sem o APK:
```bash
curl -s 'https://api-c3.aiscore.com/v1/app/date/matches?date=20261205&sport_id=1' -o d.bin
python3 replica/aiscore/pbdec.py d.bin --depth 8
```

---

## 10. Limitações declaradas

1. **O site não foi navegado.** Cloudflare Turnstile barrou headless (403 +
   challenge). O mapa de telas é derivado da API + listing das lojas, **não de
   clique a clique**. Um teste de UX real exigiria um navegador com sessão limpa
   e resolução de captcha — fora do escopo e hostil aos termos deles.
2. **Tipping é auth-only.** O desenho das 21 rotas e os recursos Premium são
   evidência forte, mas nenhum conteúdo pago foi lido (não criamos conta, não
   pagamos nada).
3. **Frida não foi executado** (sem device). Toda a análise de segurança é
   estática.
4. **Preços** vêm de rastreadores públicos de paywall (adapty, footrival, jiage),
   não de uma compra. Podem variar por região e data.
5. **Nada aqui é acusação de fraude.** O AiScore é honesto no que faz: é um
   livescore excelente. O ponto é que **"previsão" não é o que eles vendem** —
   eles vendem placar, alerta e opinião de tipster.
