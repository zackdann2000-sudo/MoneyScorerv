# Recon map: Tipstop (web + APK, https://tipstop.co/pt)

Operação de Engenharia Reversa e Inteligência Competitiva **clean-room**.
Alvo: Tipstop — plataforma de palpites esportivos, Tipstop SAS (França).
Data: 2026-12-06 · Analista: sessão free-pi no Termux.
Escopo: arquitetura, API pública observável, lógica do modelo, modelo de negócio e dores.

> **Método e ética.** Só superfície pública: HTML servido ao navegador, `robots.txt`,
> `sitemap`, `llms.txt`, headers HTTP, bundle JS público (`/_next/static/`) e um APK
> baixado de espelho público. **Nenhuma** conta criada, **nenhum** endpoint `/api/`
> chamado (o `robots.txt` os proíbe explicitamente), nenhuma ferramenta de ataque,
> nenhum bypass de Cloudflare, nenhum paywall furado. Tudo abaixo saiu de string
> estática ou de página que qualquer visitante anônimo vê. Onde não houve evidência,
> está escrito **Indisponível**.

---

## 1. Ficha técnica (fingerprint)

| item | valor | evidência |
| --- | --- | --- |
| Produto | Tipstop / "TipsTop" na Play Store | Play Store + `llms.txt` |
| Empresa | **Tipstop SAS** (França) | Play Store, App Store, `justuseapp` |
| Fundação | 2016 (site), app App Store desde set/2021 | página Método ("cofundou em 2016"), CBRSports |
| CEO / autor do método | **Ludovic Adel** | `/pt/metodo/palpites-tipstop` |
| Domínio registrado/próx. | Cloudflare DNS (`george`/`crystal.ns`) | web-check DNS |
| Hospedagem | Cloudflare (proxy + CDN), IP `104.26.10.108` | web-check `get-ip` |
| Certificado | Google Trust Services **WE1**, ECDSA P-256, válido até 04/03/2027 | web-check SSL |
| E-mail | Google Workspace + OVH + Mailjet; **DMARC p=none** | TXT records |
| Framework | **Next.js** App Router (SSR + RSC) | `x-powered-by: Next.js`, header `vary: rsc` |
| Estado | Redux Toolkit | bundle `1307-*.js` |
| i18n | i18next | dicionários embutidos no RSC payload |
| Estilo | Tailwind (CSS chunks `7d1e4ca9`, `8dd1df53`, `121bf409`) | `<link rel=preload as=style>` |
| IDs de locale | `/pt /en /fr /es /de /it` (header `x-tipstop-lang`) | rotas + sitemap |
| Segurança | HSTS preload 2 anos, CSP **report-only**, X-Frame-Options SAMEORIGIN, nosniff | headers diretos |
| Analytics | GA4 + GTM | CSP `connect-src` |
| **Provedor de dados/odds** | **Enetpulse** (widgets EnetScores) | CSP `connect-src` → `eapi.enetpulse.com`, `geapi.enetpulse.com`, `widget.enetscores.com` |
| App Android | `com.tipstop.co` v6.2.34 (versionCode 364), targetSdk 36 | `aapt dump badging` |
| App iOS | `id1482740612`, 4.8★ (252 avaliações), 133 MB | App Store |
| Download | 1M+ Android, 4.4★ com 10,9 mil avaliações | Play Store |
| Monetização | **Ads + assinatura PRO** (`com.android.vending.BILLING`, `AD_ID`) | Play Store + manifest |

### Stack mobile — o app é casca, a inteligência é server-side

O APK não carrega modelo nenhum. Achados no `AndroidManifest.xml` e nos `classes*.dex`:

- Jetpack **Compose** nativo + **WebView** híbrido para as telas PRO
  (`addJavascriptInterface`, `goProV2`, `showHowItWorksPopin`, ponte `window.Android.*`
  e `webkit.messageHandlers.callbackHandler`).
- **Purchasely** (3.774 ocorrências) para o paywall/assinatura; **Adjust** (387) para
  atribuição de instalação; Firebase Analytics (`app-measurement.com`); Facebook SDK.
- Permissões: `INTERNET`, `CAMERA`, `BILLING`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`,
  `AD_ID`, `ACCESS_ADSERVICES_*` (Topics/Attribution/Audience) → **publicidade confirmada**.
- O próprio FAQ admite: *"Qual a diferença entre o app e o site? Os palpites e o
  histórico são os mesmos. O app adiciona notificações."* → **o app é o site embrulhado**.
  É por isso que a análise web entregou mais que a análise do APK.

---

## 2. Mapa de rotas (web)

Padrão: `/{lang}/{...}` com `lang ∈ {pt,en,fr,es,de,it}`.

| grupo | rotas |
| --- | --- |
| Home | `/{lang}` |
| Palpites | `/{lang}/palpites/{hoje,amanha,fim-de-semana,historico}`, `/{lang}/palpites/{esporte}/hoje`, `/{lang}/palpites/futebol/{1x2,dupla-chance,ambas-marcam,mais-menos-gols,artilheiros,value-bets}` |
| Jogo | `/{lang}/match/{sport}/{id}/{home}-vs-{away}` |
| Competição | `/{lang}/sport/{sport}/{pais}-{id}/{slug}` (ex.: `/sport/football/italy-4/serie-a`) |
| Ferramentas PRO | `/{lang}/screener`, `/{lang}/tendencias`, `/{lang}/alerts`, `/{lang}/bankroll` |
| Comunidade | `/{lang}/ranking-tipsters`, `/{lang}/community`, `/{lang}/challenges` |
| Negócio | `/{lang}/pricing`, `/{lang}/bonus`, `/{lang}/aplicativo` |
| Conteúdo/SEO | `/{lang}/blog`, `/{lang}/guia/{value-betting,gestao-de-banca,calcular-probabilidade-odd}`, `/{lang}/metodo/palpites-tipstop`, `/{lang}/desempenho-palpites-futebol`, `/{lang}/mondial-2026` |
| Legal | `/{lang}/{about,faq,legal-notice,cgu,privacidade}` |

Esportes: `football, basket, tennis, rugby, rugbyleague, handball, hockey, volley,
americanfootball` (9). O `llms.txt` vende "30+ esportes e 5.000+ competições" — a
própria home em `/fr` diz "mais de 30 esportes", mas a navegação real lista 9.
**Divergência de marketing documentada** (ver §6).

`robots.txt` — o que ele conta sobre a arquitetura:

```
Disallow: /api/        # ← confirma API própria
Disallow: /*/api/      # ← API espelhada por locale (/{lang}/api/screener/pronos)
Disallow: /mobile/web/ # ← a ponte WebView do app
Disallow: /payment/
Disallow: /data/
Disallow: /account/
Disallow: /*?_rsc=     # ← esconde o payload RSC do App Router
```

Bloqueia IA de treino em `Bytespider/Amazonbot/meta-externalagent/SemrushBot/AhrefsBot...`,
mas **libera** GPTBot, ClaudeBot, PerplexityBot e companhia (`ai-train=yes`) — postura
deliberada de "quero ser citado por LLM".

---

## 3. Mapa de APIs

Nenhuma chamada foi feita (robots proíbe). O mapa vem de **string estática** no bundle
web e no dex do APK — 72 rotas distintas recuperadas.

### 3.1 Endpoints observados no bundle web

| rota | método | função | evidência |
| --- | --- | --- | --- |
| `/{lang}/api/screener/pronos?date=` | GET | alimenta o Screener | `fetch()` em `3868-*.js` |
| `/{lang}/api/nav/live` | GET | contador/estado do menu ao vivo | `fetch()` |
| `/api/account/stats/{userId}/{userId}` | GET | estatísticas da banca | `fetch()` |
| `/mobile/web/{rota}/bonus?userid={id}&Home_Bonus=1` | GET | tela de bônus dentro da WebView | template literal |
| `/savefilter?{query}` | GET | salva filtro do Screener | template literal |

### 3.2 Endpoints recuperados do dex (APK) — os reveladores

Agrupados por função. Estes nomes são a documentação mais honesta do produto que existe.

**Motor de palpites (a "IA")**
```
/api/ia                      ← provável: palpite do jogo / payload do modelo
/api/ia-day                  ← palpite do dia
/api/recommandation          ← recomendador
/api/foot/gettopbts2         ← top "ambas marcam"
/api/foot/gettopfavori2      ← top favorito
/api/foot/gettopoutsider2    ← top zebra
/api/foot/gettopover252      ← top over 2.5
/api/whatarevalue            ← explicação do conceito de value
/api/gameinstruction         ← "como funciona"
```

**Sinal de mercado (o motor PRO)**
```
/api/match/preview/mostdeltaoffer      ← "maior delta de odd" (variação de preço)
/api/match/preview/mostplayedoutcomes  ← "resultados mais jogados" (volume do mercado)
/api/match/insertip                    ← registra palpite na banca
/api/v2/match/headtohead               ← H2H
```

**Jogo / competição / dados**
```
/api/match          /api/matchsleague    /api/allmatchs     /api/allmatchs2
/api/league         /api/leagueinfo      /api/sport         /api/data/standings
/api/data/rankings  /api/data/search     /api/getmatchsearchbar
/api/getleaguesearchbar                  /api/successrate
```

**Conta / social / alertas**
```
/api/signin  /api/signup  /api/signin/GoogleSignInAccount  /api/account/facebook
/api/myprofil  /api/myprofil-v2  /api/mytipster-v2  /api/editusername
/api/reset-password  /api/deleteaccount  /api/connexionapp  /api/setlang
/api/data/account/parameters  /api/infouser  /api/data/followbtn
/api/data/unfollowbtn  /api/userfollowbk  /api/data/getabonnes  /api/myfriendspending
/api/userinteraction  /api/getcommunityinfoshome
/api/setnotification  /api/getnotificationevent  /api/deletenotificationevent
/api/getnotificationtournament  /api/deletenotificationtournament
/api/getalertssent  /api/geteventalertinfos  /api/getleaguealertinfos
/api/setbookmakers  /api/getuserbookmakers  /api/preferedleague/{add,remove}
/api/showinfostouser  /api/msgforview  /api/boutonprohome  /api/ctahome  /api/gettriggerpro
```

**Banca / histórico**
```
/api/account/history  /api/getbetsmonthshistorique  /api/isbankrollcreated
/api/getencoursautomatic  /api/deletetip  /api/geturlforwebviews
```

### 3.3 Modelo de dados (nomes de campo reais, extraídos dos DTOs)

```
oddsHome  oddsDraw  oddsAway        ← odd atual (mediana do mercado)
oddsHomeOld  oddsDrawOld  oddsAwayOld ← odd de ABERTURA  → o delta
oddvariation                        ← variação calculada
oddsmoy                             ← odd média/mediana entre casas
oddsOver  oddsUnder  oddsOverOld  oddsUnderOld
oddsYes   oddsNo     oddsYesOld   oddsNoOld        (BTTS sim/não)
oddsStatus                          ← "aberta" / "suspensa" / "encerrada"
successRate                         ← taxa de acerto exposta ao cliente
prono / pronostic / pronostics      ← o pick
```

**Leitura:** o esquema é *odds-cêntrico*. Para cada mercado eles guardam **dois
preços — abertura e atual — por casa**, e derivam `oddvariation`. Não existe
`expected_goals`, `model_version`, `lambda`, `xg` ou `confidence_score` numérico
no payload. A "confiança" é o rótulo `Índice Tipstop` (%), que na home aparece
quase sempre em 70–80%.

---

## 4. O modelo deles — o que é, com as palavras deles

A página `/pt/metodo/palpites-tipstop` (assinada pelo CEO, publicada 26/06/2026,
atualizada 08/07/2026) entrega a arquitetura. Citação direta:

> "**XG Boost** (gradient boosting) é um modelo de machine learning que combina
> **centenas de árvores de decisão**. Treinado em milhares de partidas, ele aprende
> os padrões que se repetem e estima a probabilidade de cada resultado (1X2,
> mais/menos gols, BTTS…)."

> "O modelo se apoia nos resultados históricos, na forma recente, nas estatísticas
> por mercado (gols, BTTS, cartões…), no contexto (casa/fora, o que está em jogo) e
> **nas odds como sinal complementar**."

> "Em vez de correr atrás de odds altas, o modelo é otimizado para **maximizar a
> taxa de acerto**: ele prioriza os resultados mais prováveis. Cada seleção recebe
> um **índice de confiança de 1 a 5**."

E a resposta deles à pergunta "como são escolhidos os palpites?" no FAQ da home:

> "O modelo Tipstop compara a forma das equipes, as estatísticas e **as odds de
> várias casas de apostas** e fica com as apostas em que a sua estimativa mais se
> afasta do mercado."

### Veredito técnico

**Não é Poisson, não é Elo, não é "probabilidade de mercado disfarçada". É
XGBoost supervisionado, treinado em resultado, com odd como feature.** As três
perguntas da operação, respondidas:

| pergunta | veredito |
| --- | --- |
| Usam Poisson / Elo / ML? | **ML (XGBoost, gradient boosting)** — declarado pelo CEO. Sem Poisson e sem Elo em nenhuma evidência (0 ocorrências de `poisson`, `dixon`, `elo` no bundle e no dex). |
| `model_version` / `confidence_score` / `expected_goals` existem? | **Não.** Zero ocorrências dos três. A confiança é índice **1–5** exibido como % e rótulo ("Alto", "Muito alto"). Nenhum versionamento público de modelo. |
| É probabilidade de mercado disfarçada? | **Parcialmente, e eles admitem.** A odd é *feature de entrada* ("sinal complementar") e o critério de seleção declarado é o **desvio entre estimativa própria e mercado**. Mas existe um segundo motor, 100 % de mercado, separado (abaixo). |

### Os dois motores — distinção que a maioria dos clones não percebe

O produto tem **duas coisas diferentes com nomes parecidos**:

**Motor A — "Palpites" (grátis, XGBoost, orientado a acerto).**
Saída: 1 pick principal por jogo, odd baixa (1.10–1.25), `Índice Tipstop` 70–90 %.
Na página do jogo vêm **três camadas**: "O mais seguro", "A maior odd", "Para combinar".
Exemplo real colhido (Lazio × Atalanta, 06/12/2026):
`Lazio: mais de 0,5 gols` odd mediana 1.10 · confiança **Muito alto**;
`Ambas as equipes marcam` 1.40 · **Alto**; `Mais de 2,5 gols` 1.40 · **Alto**.

**Motor B — "Previsões de Mercado" (PRO, zero modelo).**
Texto literal do produto:

> "**Escaneamos continuamente os movimentos das odds** nas principais casas de
> apostas do mundo e detectamos uma lista de apostas que **o mercado considera
> como value**."
> "Previsões baseadas na **análise dos movimentos das odds e volumes de apostas**."
> "Apostas de alta probabilidade **segundo o mercado**."
> "Até 20 minutos antes — previsões evolutivas até o início do jogo."

Isso é, sem rodeio, **detecção de steam/drift**: eles não preveem nada, eles
observam para onde o dinheiro está andando e publicam depois do mercado. Os
endpoints `/api/match/preview/mostdeltaoffer` (maior variação de odd) e
`/api/match/preview/mostplayedoutcomes` (resultado mais jogado) são exatamente
esse motor.

### Como eles escolhem o pick (reconstrução)

```
1. Enetpulse entrega fixtures + odds multi-casa (abertura e atual)
2. features = resultado histórico + forma recente + stats por mercado
              + contexto casa/fora + odd (sinal complementar)
3. XGBoost -> P(resultado) para cada mercado
4. seleção = maximize P(classe)  ← NÃO maximize P × odd
5. emite os 3 melhores por jogo (seguro / maior odd / combinar)
6. Motor B, em paralelo: rankeia por oddvariation e volume -> aba "Mercado" (PRO)
```

O passo 4 é a decisão de produto inteira e explica **tudo** do comportamento
observado: odds de 1.10, "menos de 3,5 gols" repetido à exaustão, e a frase
"não perseguimos odds altas".

### O furo matemático do produto (a alavanca estratégica)

Números publicados por eles mesmos em `/pt/desempenho-palpites-futebol`
(atualizado 06/12/2026, janela de 90 dias):

| métrica | valor |
| --- | --- |
| Taxa de acerto | **82,7 %** |
| Seleções | **1.548** (~17,2/dia) |
| Odd média | **1,19** |
| Índice de confiança médio | **79 %** |

Conta de padaria, com a odd média deles:

```
odd justa para 82,7 % de acerto = 1 / 0,827 = 1,209
odd que eles praticam           = 1,19
ROI teórico = 0,827 × 1,19 − 1  = −1,59 %
taxa de equilíbrio (breakeven)  = 1 / 1,19 = 84,03 %   ← eles acertam 82,7 %
```

**Conclusão: no agregado, o produto devolve −1,6 % por aposta.** Não é opinião —
sai dos três números que *eles* publicam. E o comportamento editorial confirma
que eles sabem: a página de desempenho tem uma pergunta plantada,
*"Por que vocês não falam de ROI?"*, respondida com "nossa promessa é taxa de
acerto, não retorno financeiro". **Eles publicam win rate porque ROI dá negativo.**

Snapshot anterior (29/08/2026): 82,6 % em 538 seleções, odd média 1,21 → ROI
−0,04 %, no fio da navalha. Confiança média caiu de 78 % para 79 % enquanto a
taxa real ficou parada em ~82,7 %: **o índice de confiança não está calibrado**
— se estivesse, a confiança média de 79 % deveria gerar acerto perto de 79 %, e
o acerto é 82,7 %. Ou seja, o índice deles subestima o próprio desempenho e não
é usado como probabilidade em nenhum cálculo financeiro.

---

## 5. Modelo de negócio (grátis vs. pago)

Pricing em `/pt/pricing`, em **euro**, sem preço no site em outra moeda:

| plano | preço | o que libera |
| --- | --- | --- |
| Grátis | 0 € | palpites do dia (subconjunto), histórico, "Taxa de sucesso", "Top Apostadores", **com anúncios** |
| PRO mensal | **14,90 €/mês** | Screener avançado, Previsões em todos os mercados, bankroll ilimitado + estatísticas avançadas, alertas de odds em tempo real, histórico completo, suporte prioritário |
| PRO anual | **59 €/ano** ("economize 67 %") | idem |

Renda secundária: **links de afiliado/bônus de casas de apostas** (`/pt/bonus`,
`/api/getuserbookmakers`, "OFERTA TOP", `app.adjust.com`) + **anúncios**
(AdSense/AdMob; "Sem anúncios" é *benefício do PRO*).

Economia unitária grosseira: ~17 palpites/dia grátis, conversão a 14,90 € ou
59 €/ano, com 1M+ downloads. O funil é: **palpite grátis de odd 1.10 → sensação
de acerto → paywall nas ferramentas**.

---

## 6. Inteligência de produto — funcionalidades e promessas

Funcionalidades reais (confirmadas em rota/página, não em marketing):

1. **Palpites do dia** por esporte, data e tipo de aposta (1X2, dupla chance, BTTS, over/under, artilheiros). Três camadas por jogo: seguro / maior odd / combinar.
2. **Odd mediana entre casas** — não é uma odd só, é a mediana do mercado (exibido como "Odd mediana"). Bom detalhe de honestidade.
3. **Screener** (PRO) — filtro de jogos por indicadores; conteúdo real invisível sem conta → **Indisponível** (o payload vem de `/{lang}/api/screener/pronos?date=`).
4. **Tendências** (PRO) — séries/sequências estatísticas.
5. **Previsões de Mercado / Sinais de mercado** (PRO) — detecção de movimento de odds e volume, "até 20 min antes".
6. **Alertas de odds** (PRO) — avisa quando a odd abre numa liga/jogo/casa. 14 casas no material antigo.
7. **Bankroll** — gestão multi-banca, histórico mês a mês, gráficos, `successRate` por tipster.
8. **Comunidade de tipsters + ranking** — `/ranking-tipsters`, seguir tipsters, `getabonnes`/`myfriendspending`.
9. **Desafios** (`/challenges`) e **Bônus** de casas.
10. **Estatísticas, H2H, escalações, classificação, odds por mercado** por jogo (via Enetpulse).
11. **App** — push de palpite/escalação/odd; Android + iOS.

Promessas vs. evidência (marketing x realidade):

| promessa | onde | evidência contrária |
| --- | --- | --- |
| "30+ esportes e 5.000+ competições" (`llms.txt`), "mais de 30 esportes" (`/fr`) | SEO | navegação real e páginas de esporte listam **9** esportes |
| "100.000 tipsters" | App Store (texto de 2021) | página de app atual fala em comunidade, sem número |
| "o mais bem-sucedido comparador de odds do mercado" | App Store | sem benchmark publicado |
| "transparência no centro da nossa abordagem" | Método | publica win rate, **não publica ROI nem CLV** |
| "Odds Evolution Graphics" | App Store | existe, e é o mesmo dado que o Motor B usa |

---

## 7. Dores reais dos usuários (vozes verificáveis)

Fontes: Google Play (10,9 mil avaliações, 4,4★) e App Store (4,8★, 252). O
agregador `justuseapp` classifica 34,4 % das 784 reviews analisadas como
**negativas** — a média alta esconde uma cauda relevante.

**Dor 1 — Lentidão e bugs de liquidação (a mais grave: erro de dinheiro).**
> "C'est souvent lent avec des bugs (**plusieurs paris gagnants validés comme
> perdants sur le profil public**, impossible de créer des paris dans la zone…)"
> — Jeanbory Thauma, Google Play, 12/09/2026

> "Le contenu a l'air intéressant encore faudrait-il y avoir accès.
> **Le chargement des pages est incroyablement lent.**" — Ipofr29770, review de serviço

**Dor 2 — Opacidade do PRO / palpite sem direção clara.**
> "could be better if you bring back **more precise predictions with clear, without
> prejudice, 'Win, Draw or Lose'**. Also, **explain further the advantages of
> getting 'Market Predictions'** to help inform our decision to 'Pro' subscription."
> — Gibson Onchwati, Google Play, 13/11/2026

O usuário está dizendo, em inglês claro: *não entendo o que estou comprando, e não
recebo um 1X2 direto.* É exatamente o que a arquitetura explica — o produto
empurra palpite de odd 1.10 em vez de probabilidade 1X2.

**Dor 3 — Palpites de odd baixíssima / ausência de ROI.**
A dor não é gritada numa review porque é estrutural: a odd média é 1,19, o que
significa que **qualquer sequência de 4‑5 acertos é destruída por 1 erro**. As
reviews comemoram "value bets" e "probabilidades impressionantes" sem perceber
que o ROI agregado é −1,6 %. A reclamação aparece de forma indireta na review
acima ("paris gagnants validés comme perdants") — quando o placar importa e o
registro falha, o usuário descobre na hora que odd baixa perdoa nada.

**Sinais de churn explícitos:** "Je m'étais inscrit il y a 1 an mais vu qu'il n'y
avait pas d'application j'ai arrêté directement." (usuário que abandonou e voltou).
E o pedido recorrente de **modo paisagem no iPad** aparece em pelo menos 2 reviews
— dor de plataforma, não de produto, mas mostra que a versão tablet é negligenciada.

---

## 8. Tabela comparativa — Tipstop × DANIEL TIPS

| dimensão | **Tipstop** | **DANIEL TIPS** |
| --- | --- | --- |
| Motor de previsão | XGBoost (gradient boosting), centenas de árvores | **Dixon-Coles** (Poisson bivariado) com **ρ = −0,06** calibrado por **Brier** |
| Validação do motor | não publicada | `rhoOtimo.ts`: varredura de ρ por Brier, troca só com **n ≥ 200** e **IC 95 % pareado** por jogo |
| Peso do histórico | "forma recente" (sem janela declarada) | **decaimento temporal com meia-vida de 60 dias** (`decay.ts`) |
| Preço/odd como feature | "sinal complementar" | **blend modelo × mercado** explícito (`blend.ts`) |
| Objetivo declarado | **maximizar taxa de acerto** | **maximizar EV / edge real** (`edgeReal.ts`, `evOf`) |
| Odd média praticada | **1,19** | irrelevante por desenho — o filtro é o edge, não a odd |
| Publica ROI? | **Não, de propósito** ("nossa promessa é taxa de acerto") | sim — EV e CLV são métricas de primeira classe |
| ROI implícito nos próprios números | **−1,59 %** (82,7 % × 1,19) | medido, não prometido |
| Intervalo de confiança no acerto | nenhum — usa "índice 1‑5" e "confiança 79 %" | **IC de Wilson 95 %** (`wilson.ts`) sobre a taxa de acerto |
| Prova de habilidade | nenhuma (mostra acerto, que é inflável por odd baixa) | **CLV contra Pinnacle** (`clv.ts`: abertura ÷ fechamento, mesma casa) |
| Filtro de rotação | **inexistente** | **`riscoRotacao.ts`** — risco de rotação/rodízio de elenco |
| Fontes de dados | **Enetpulse** (única) | **Raio‑X multi‑API** (várias fontes cruzadas) |
| Explicabilidade | opaca: "centenas de árvores", nenhum λ, nenhum xG exposto | **matemática aberta**: λ, ρ, ρ‑ótimo, Brier, EV, IC |
| Tela de jogo | 10 abas, mas dados via Enetpulse widget | Raio‑X + análise própria |
| Escala de idiomas | 6 idiomas (pt, en, fr, es, de, it) | pt-BR (foco) |
| Comunidade de tipsters | **sim, forte** (ranking, seguir, desafios) | não é o foco |
| Alertas de odd | sim (PRO) | sim (scan) |
| App nativo | sim (Compose + WebView, 1M+) | web (PWA) |
| Monetização | ads + PRO 14,90 €/mês ou 59 €/ano + afiliados | a definir |
| Base instalada | 1M+ Android, 10,9 mil avaliações, 4,4★ | — |

**Onde eles são genuinamente melhores que nós (honestidade):**
1. **Comunidade e retenção social** — ranking de tipsters, seguir pessoas, desafios. Isso prende o usuário; matemática não prende.
2. **Distribuição** — 1M+ downloads, dois apps na loja, 6 idiomas, SEO maduro.
3. **Odd mediana entre casas** exibida ao usuário — detalhe fino que passa confiança.
4. **Velocidade de publicação de conteúdo SEO** (guias, método, blog, Copa 2026) a ~1M de palavras de superfície.

**Onde nós somos estruturalmente melhores:**
1. **EV em vez de win rate.** O eixo deles é acerto; o nosso é lucro. A conta deles fecha em −1,6 %.
2. **CLV.** É a única prova de habilidade que não dá para falsificar com odd baixa. Eles têm "Odds Evolution" como *feature de leitura*; nós temos CLV como *métrica de auditoria* da nossa própria performance.
3. **Incerteza declarada.** IC de Wilson. Eles mostram "79 % de confiança" sem intervalo e sem calibração verificável — e, como mostrei, o número não bate com o acerto real.
4. **Calibração auditável.** ρ do Dixon-Coles escolhido por Brier com teste pareado e n mínimo. Do lado deles não existe nada público sobre validação.
5. **Multi‑API (Raio‑X)** contra fonte única (Enetpulse) — quando a Enetpulse atrasa, o Tipstop inteiro atrasa.
6. **Transparência da matemática.** Podemos mostrar λ, ρ, distribuição de placar, EV e o porquê do filtro. Eles mostram um selo.

---

## 9. Diferencial estratégico — como nos posicionar

**Posição: "o contrário do palpite de 1.10."**

O Tipstop vende *frequência de acerto* porque frequência de acerto é o que o
usuário sente. Um pick de 1.10 acerta 9 de 10 vezes e parece gênio — até a décima.
Nós vendemos *preço*, que é o que paga a conta.

Três ataques concretos, em ordem de força:

1. **A conta dos números deles.** Não precisa de nós dizendo "somos melhores":
   basta publicar `82,7 % × 1,19 − 1 = −1,59 %` citando a página de desempenho
   deles. É o argumento mais forte que existe porque é aritmética, não opinião.
   Formato: comparador lado a lado "win rate alto ≠ lucro".

2. **CLV como selo.** "Nós publicamos CLV contra a Pinnacle. Se o mercado não
   andar na nossa direção, você está vendo isso." Nenhum concorrente na lista
   analisada (Tipstop, e os já mapeados em `replica/`) faz isso na tela.

3. **Mostrar a matemática, não o algoritmo.** Eles dizem "centenas de árvores";
   nós dizemos "λ_casa = 1,8, λ_fora = 0,9, ρ = −0,06, matriz de placar aberta,
   EV = +4,2 % com IC de Wilson". Algoritmo é fé; distribuição é auditável.
   E o contraponto é direto: *"o algoritmo deles é uma caixa; a nossa conta está na tela."*

**Onde NÃO atacar** (seria perder tempo): comunidade de tipsters, volume de
idiomas, app nativo, quantidade de SEO. Eles têm 10 anos e 1M de downloads
nisso. Atacar onde a matemática deles é frágil — o vínculo entre acerto e lucro.

**Uma frase de posicionamento:**
> "Tipstop te dá 82,7 % de acerto a 1,19 — o que dá −1,6 % no fim. O DANIEL TIPS
> te dá a probabilidade, o preço justo e o intervalo de confiança. Escolha entre
> parecer certo e ser pago."

---

## 10. Limites desta operação (o que NÃO foi obtido)

| dado | status | motivo |
| --- | --- | --- |
| Payload real de `/api/ia` | **Indisponível** | `robots.txt` proíbe `/api/`; respeitado. Estrutura inferida por DTO do APK. |
| Filtros do Screener | **Indisponível** | renderizado no cliente e PRO-gated; anônimo vê página vazia |
| Coeficientes/pesos do XGBoost | **Indisponível** | server-side. Nenhum vestígio no cliente ou no APK |
| Hyperparâmetros, janela de treino, features exatas | **Indisponível** | declarado só "resultados históricos, forma, stats por mercado, contexto, odds" |
| Confirmação de `model_version` | **Negativo** (0 ocorrências) | busca em bundle + dex |
| ROI oficial deles | **Não publicado** por decisão declarada | página de desempenho |
| Split exato por mercado do desempenho | **Indisponível** | tabela é client-side, veio só o cabeçalho |
| 14 casas de apostas (lista) | **Parcial** | citado no material antigo; a lista nominal vem de `/api/getuserbookmakers` |
| Modo paisagem iPad | **Confirmado ausente** | 2 reviews independentes |
| APK: análise jadx profunda | **não executada** | app é Compose+WebView; os 72 endpoints saíram de `strings` nos dex, sem precisar de jadx — economizou RAM do aparelho |

**O que não foi feito de propósito:** nenhuma chamada a `/api/`, nenhuma conta
criada, nenhum furo de paywall, nenhum SQLMap/Nmap, nenhum scraper em massa.
Um único APK baixado de espelho público, lido só por `aapt` e `strings`.

---

## 11. Conclusão em três linhas

1. **Tecnicamente:** Next.js + Redux + Enetpulse, app Android Compose/WebView,
   dois motores — XGBoost orientado a acerto (grátis) e detecção de movimento de
   odds (PRO).
2. **Financeiramente:** 82,7 % de acerto a odd média 1,19 = **−1,59 % de ROI**,
   e eles escolheram não publicar ROI. O produto é honesto sobre o método e
   evasivo sobre o resultado.
3. **Estrategicamente:** não competir em acerto nem em comunidade. Competir em
   **EV auditável, CLV e incerteza declarada** — e usar os próprios números
   públicos deles como prova.
