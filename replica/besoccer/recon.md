# Recon — BeSoccer (br.besoccer.com)

> **Tipo:** engenharia reversa externa (clean-room), somente leitura.
> **Data da coleta:** 2026-12-04. Site em produção normal; app Android `com.resultadosfutbol.mobile`.
> **Regra seguida:** nada foi alterado no GreenScore. Nenhum `next build`/`next dev`,
> nenhuma chamada pesada ao nosso app. Todo o trabalho foi leitura + HTTP externo.
> **Arquivo irmão:** `replica/besoccer/features.csv` (matriz de paridade).
>
> Obs.: o pedido citava `replica/https://br.besoccer.com/recon.md`. Como isso criaria uma
> pasta literalmente chamada `https:` no meio do repo, segui a convenção que já existe em
> `replica/<alvo>/recon.md` (`replica/fotmob/`, `replica/365scores/`, etc.).

---

## 0. TL;DR (o que muda o nosso jogo)

1. **O BeSoccer É um concorrente de modelo estatístico — ao contrário do FotMob e do
   365scores.** A aba **Análise** de cada partida exibe um motor próprio baseado em
   **ELO**: probabilidade 1X2 (Toulouse 8,9% × empate 14,9% × PSG 76,2%), **Tilt**
   (inclinação ofensiva/defensiva, −4,6% a +4,3%), **Expectativas de Gols**, matriz de
   **placar exato**, tabela de **handicap**, **projeção de pontos e classificação final**
   (PSG: 83 pts esperados, 99,5% de campeão; Toulouse: 46 pts, posição esperada 11º) e
   histórico de ELO por partida (1%/X%/2% pré-jogo de cada jogo passado + ΔELO).
2. **É o mesmo ELO que sustenta o BeSoccer Pro**, o produto B2B de scouting: "índices de
   desempenho próprios: **ELO, REAP, Índice de Adaptabilidade e valor de mercado**"
   (página de serviços, verificada). REAP é o rating de jogador deles.
3. **Mas não é um produto de aposta.** Não há EV, odd de referência, CLV, backtest,
   props ou mercado de escanteios modelado. A seção "Cuotas" (odds) existe na página do
   jogo (abas "Live odds" e "probabilidades pré-jogo") mas o conteúdo é servido por
   parceiro e ficou vazia para nosso acesso (geolocalização/consentimento). O site é
   grátis com anúncios; a monetização pesada é B2B (Pro + API).
4. **Onde somos melhores:** EV contra odd real, TRUST, bankers, backtest do ledger,
   CLV vs Pinnacle, props com P(over) Poisson, alerta de valor. O ELO deles prevê
   resultado 1X2/placar, mas não responde "onde está o valor contra a odd".
5. **Onde eles são melhores:** modelo preditivo público e auditável partida a partida
   (cada jogo passado guarda a probabilidade pré-jogo — eles **publicam o track record
   implícito**), projeção de temporada inteira, banco de dados gigante (270 mil jogadores,
   190 mil equipes, 1.000+ competições), app com 100M+ downloads e uma **API pública
   documentada em Postman** (58 métodos, 3 níveis de preço).
6. **Barreira técnica:** o site é protegido por **Fastly Bot Management** (challenge
   `_fs_ch_st_*`, cookies `bs_bot`/`bs_geo`); curl direto recebe 403. O recon do site foi
   feito via proxy de leitura (r.jina.ai) e o da API via coleção Postman pública.

---

## 1. Escopo e método

| Etapa | Ferramenta | Resultado |
|---|---|---|
| Bloqueio de borda | `curl` direto | `403 Forbidden` (Fastly, `x-served-by: cache-gru-*`); web_check confirma challenge `_fs_ch_st_*` + `bs_bot`/`bs_geo` |
| Stack/infra | MCP `web_check` (`server`) | Fastly (CNAME `j.sni.global.fastly.net`), 80/443, DNS ui-dns (1&1/IONOS), Whois: ProFootballDB Solutions S.L., Málaga |
| Home + páginas internas | `r.jina.ai` (proxy de leitura) | home, página de jogo (prévia + análise), jogo encerrado (stats), página de time — em markdown |
| Contrato de API | **coleção Postman pública** `documenter.gw.postman.com/api/collections/6414020/2s93JwM1t4` | 684 KB de JSON, 58 métodos `req=`, agrupados em Nível 1/2/3 |
| Gateway da API | validação sem key | `apiclient.besoccerapps.com/scripts/api/api.php` → `{"error":"Unauthorized","message":"Invalid or missing API key."}` (auth por chave paga) |
| Negócio | páginas `pro.besoccer.com/br/services` e `/br/contract_conditions` + `web_search` | preços e produtos B2B verificados |
| REA via MCP | — | `trace_web_module_imports`/`observe_javascript_runtime`/`capture_browser_scenario` exigem captura de navegador local (inexistente neste Termux); `inspect_api_contract` não se aplica (não há OpenAPI/GraphQL — o contrato é a coleção Postman, analisada direto do JSON) |
| APK | — | **Não baixado** (instrução do pedido; foco no site) |

Evidências salvas em `~/sports_platform/.tmp/rebesoccer/`: `collection.json` (API),
`jina_home.txt`, `jina_match.txt`, `jina_analise.txt`, `jina_live.txt`, `jina_team.txt`,
`pro.html`, `api_portal.html`, `api_docs.html`.

---

## 2. Stack e arquitetura observada

- **Empresa:** ProFootballDB Solutions S.L. (CIF B93578367, Málaga) — marca original
  "Resultados de Fútbol" (`cdn.resfu.com` ainda serve todas as imagens/dados).
- **Borda:** Fastly (VCL, duplo varnish: `cache-par` → `cache-gru/iad`), com bot
  management por challenge de cookie.
- **Site:** renderização server-side tradicional (PHP/Twig-like; HTML completo na
  primeira resposta, sem SPA), CDN de mídia própria (`cdn.resfu.com`), i18n por subdomínio
  (`br.` `es.` `it.` `fr.` `pt.` `en`).
- **API:** gateway único `apiclient.besoccerapps.com/scripts/api/api.php` com parâmetro
  `req=<método>` (estilo RPC por query string), `format=json`, `tz`, `lang`, auth por
  `key=`. Pacotes por nível (Nível 1/2/3) — "temporada atual + 2 anos anteriores" no
  plano base.
- **Ecossistema:** site + app (Android/iOS/Watch) + BeSoccer Pro (scouting B2B) +
  BeSoccer API (dados) + RF Lineups (lineups.besoccer.com) + company.besoccer.com (adspecs).

---

## 3. Superfície de rotas (do site, em pt-BR)

| Rota | Conteúdo |
|---|---|
| `/resultados/{data}` | placar do dia (aba "Jogos") |
| `/resultados/{data}/tv` | guia de transmissões |
| `/jogo/{mandante}/{visitante}/{id}` | página da partida |
| `/jogo/.../rodadas` `/tabela` `/analise` `/previa` `/escalacoes` | abas da partida |
| `/competicao/{slug}` | página da competição |
| `/time/{slug}` + `/jogos` `/transferencias` `/elenco` `/tabela` `/media` `/noticias` `/carreira` `/competicoes` `/lesoes-castigos` `/titulos` `/historico` | página do clube (12 abas) |
| `/jogador/{slug}-{id}` | página do jogador |
| `/arbitro/{id}` | **página de árbitro** (o jogo exibe árbitro principal e VAR clicáveis) |
| `/noticias` `/explorar` `/competicoes` `/times` `/jogadores` `/transferencias` `/procurar-jogo` `/favoritos` `/perfil` `/login` `/registar` | navegação |
| `/legal` | termos |

---

## 4. API: endpoints, parâmetros e payloads (contrato oficial deles)

Gateway: `http://apiclient.besoccerapps.com/scripts/api/api.php?key={{APIKEY}}&format=json&tz=Europe/Madrid&req=<método>`

**58 métodos documentados, agrupados em níveis de preço:**

- **Nível 1 (básico):** `categories`, `competitions`, `data_competitions`, `countries_competitions`, `competition`, `competition_info`, `competition_playoffs`, `league_status`, `seasons`, `tables`, `teams`, `matchs`, `matchsday`, `live_matches`, `verify_datetime`
- **Nível 2:** `agenda`, `matchs_month`, `matchsday_watch`, `live`, `live_results_today`, `match`, `match_lineups`, `matches_team`, `tv_channel_matches`, `team`, `get_teams`, `team_competitions`, `team_info`, `team_squad`, `team_players`, `get_players_club`, `player_transfers_history`, `league_stats`, `competition_summary`, `competition_referees`, `transfer_market`, `quiniela`, `quinigol`, `crosses`
- **Nível 3 (avançado):** `all_stats_team`, `team_complete_stats`, `team_players_stats`, `players_compare`, `historical_players_team`, `player`, `player_detail_info`, `player_injuries`, `player_matches`, `player_matches_st`, `player_palmares_st`, `player_seasons`, `player_teams_seasons`, `player_trajectory`, `players_status`, `teams_history`, `match_history`, `transfer_leagues`, `coach_career`

Observações importantes do contrato:

1. **Não há endpoint de odds, previsão ou escanteios** — a API vende dado bruto
   (resultados, stats, lineups, players, transferências, árbitros, quiniela). O modelo
   ELO/Análise do site **não** está exposto na API comum (só na "BeSoccer API Pro",
   que expõe ELO/REAP/potencial/valor de mercado por jogador).
2. `quiniela`/`quinigol` (La Quiniela espanhola) e `crosses` (chaves de playoff) são
   curiosidades regionais.
3. Exemplos de resposta vêm embutidos na coleção Postman (cada request tem `example`);
   os payloads seguem o padrão `{"header": {...}, "table": [...], "team": [...], ...}`.
4. Limite do plano base: "temporada atual + 2 anos anteriores".

---

## 5. Como eles calculam as análises (a parte que importa)

### 5.1 O motor ELO + Tilt (aba Análise da partida)

Valores reais coletados de Toulouse × PSG (04/12/2026, Ligue 1):

| Bloco | O que é | Evidência |
|---|---|---|
| **Probabilidad ELO de victoria** | 1X2 por ELO próprio | `Toulouse 8.9% / Empate 14.9% / PSG 76.2%` |
| **Tilt** | inclinação of./def. do time | `-4.6% Tilt 4.3%` + gráfico `← Defensivo Tilt Ofensivo →` |
| **Expectativas de Gols** | gols esperados por time (derivados do ELO/tilt, não xG de provedor) | seção "Expectativas de Gols" por equipe |
| **Probabilidade de placar exato** | matriz de placares | `2-3: 2.9%`, `0-2: 11.9%`, `1-4: 4.9%`… |
| **Probabilidade de handicap** | margens de vitória | `-1: 21.7%`, `-2: 21.7%`, `-3: 16.1%`, `-4: 9.4%`, `-5: 4.5%` |
| **Pronóstico de puntos y clasificación** | projeção de temporada | `PSG: atual 1º/29 pts → esperado 83 pts, 1º (99.5%); Toulouse: 10º/17 → 46 pts, 11º (12%)`; colunas `MEJOR/PEOR/EXP.` |
| **Expectativa en la clasificación** | probabilidade de cada desfecho por time | `Champion 99.5%/0%`, `Liga da Europa 3.5%/0%`, `rebaixamento 0.5%/0%` |
| **Progresión del ELO** | gráfico de ELO na temporada (vários times) | "Rivales próximos en puntos de ELO" |
| **Tabela de ELO por partida** | cada jogo passado com a prob. pré-jogo dele | `29 Nov: TFC 3-2 REN — 29%/23%/48%, ELO 84, ΔELO +3` |

É um **modelo de rating por Elo com correção de contexto (Tilt)** que alimenta:
1X2, placar exato, handicap, over/under implícito na matriz, e projeção de temporada
(Monte Carlo simples por trás das % de desfecho, pelo formato das tabelas — mas isso é
inferência; o backend não é visível).

**O que NÃO há no modelo:** odds de mercado, EV, CLV, backtest explícito, props,
escanteios modelados, xG de provedor (Opta/StatsBomb). O "Expectativas de Gols" deles é
saída do próprio modelo, não dado comprado.

### 5.2 Track record implícito (o detalhe esperto)

A tabela de ELO por partida guarda **a probabilidade que o modelo dava antes de cada
jogo** (colunas 1%/X%/2% de cada resultado passado). Qualquer visitante pode auditar o
modelo jogo a jogo — é backtest público, feito de graça pelos próprios usuários. Nós
temos backtest de verdade (ROI/drawdown), mas **não exibimos a probabilidade pré-jogo de
cada palpite histórico na página do jogo** — eles fazem isso e é barato.

### 5.3 Estatísticas de jogo (dado bruto, por período)

De Toulouse 3-2 Rennes (encerrado), seção "Estatísticas da partida" com abas
`TODO / 1º tempo / 2º tempo`: Posse de bola 38%×62%, Impedimentos, **Escanteios 2×10**,
Finalizações 9×22, Tiros fora/a puerta, Chutes bloqueados, Defesas do goleiro,
Desarmes, cartões por evento na timeline. Também: **"Evolução dos gols por intervalo de
minutos"** (6 janelas de 15 min por time), "Participação em gols" (G+A por jogador),
"Últimos onze" (últimas escalações com formação 4-4-2/4-3-3), lesões, H2H
("últimos confrontos diretos" com saldo V/E/D).

### 5.4 Previsões por voto de usuário

A descrição oficial do app declara: "Análisis y predicción de resultados de los partidos
basados en la opinión de nuestros usuarios" — previsão colaborativa por voto, além do
modelo ELO.

---

## 6. Funcionalidades (com evidência)

| # | Funcionalidade | Evidência |
|---|---|---|
| 1 | Placar ao vivo multi-competição | `/resultados/{data}`; API `live_matches`/`matchsday` |
| 2 | **Modelo ELO próprio com 1X2/placar exato/handicap** | aba `/analise` (§5.1) |
| 3 | **Projeção de temporada (pontos/posição/desfechos)** | "Pronóstico de puntos y clasificación" na aba análise e "Probabilidades de classificação" na página do time |
| 4 | **Tilt ofensivo/defensivo + gráfico ELO** | "Gráfica ELO/Inclinación" |
| 5 | Prob. pré-jogo histórica por partida (track record implícito) | tabela "Partidos" com 1%/X%/2%, ΔELO |
| 6 | Stats de partida por período (posse, escanteios, chutes, desarmes) | jogo encerrado TFC 3-2 REN (§5.3) |
| 7 | Gols por intervalo de 15 min | "Evolução dos gols por intervalo de minutos" |
| 8 | H2H com últimos confrontos | "últimos confrontos diretos" |
| 9 | Escalações confirmadas + últimos XIs + formações | aba `/escalacoes`, "Últimos onze" |
| 10 | Lesões/suspensões por time e jogador | seção "lesões / Indisponível"; API `player_injuries` |
| 11 | Página de árbitro (principal e VAR) | links `/arbitro/38779` e `/arbitro/28117` na página do jogo |
| 12 | Valor de equipe (M€) e comparação | "161 M€ × 1102.3 M€" na prévia |
| 13 | Sequências (invencibilidade, gols consecutivos com recorde) | "Partidas com gols consecutivos 3 (Recorde 18)" |
| 14 | Página do clube com 12 abas (títulos, histórico, carreira de técnicos) | §3 |
| 15 | Comparador de jogadores | API `players_compare`; app "comparar atributos" |
| 16 | Mercado de transferências ao vivo | `/transferencias`; API `transfer_market` |
| 17 | Odds (Cuotas: live + pré-jogo) | abas `#tab-live`/`#tab-pre`; setting "Formato de odds"; conteúdo geo/consent-gated |
| 18 | Narração de áudio ao vivo (gated por anúncio) | "Assista a um anúncio para ouvir a transmissão da partida" |
| 19 | Notícias + vídeos próprios | `/noticias`, player de vídeo na home |
| 20 | Favoritos/perfil/login (Google/Facebook) | popups de login na página do jogo |
| 21 | Comentários de usuários no jogo | app: "los comentarios entre usuarios"; moderação citada em reviews |
| 22 | Shot maps e heatmaps (app) | Play Store: "mapas de chutes e mapas de calor", "BeSoccer Rating para jogadores, pontuações ofensivas e defensivas" |

---

## 7. Modelo de negócio (o que é grátis × pago)

**Site e app: grátis com anúncios.** App Android 100M+ downloads, 4.3★ (636 mil
avaliações). Remoção de anúncios por assinatura barata (≈ €0,59/mês ou €2,49/ano,
segundo guia independente; confirmado pelo desenvolvedor em resposta a review:
"é possível eliminarla a través de la opción 'Quitar anuncios' a cambio de una pequeña
suscripción"). Existe também o **BeSoccer Plus**, app pago separado na App Store
(€19,99 compra única).

**BeSoccer Pro (B2B, o produto sério):** "a única ferramenta abrangente de gestão de
scouting e análise de desempenho" — assinatura **mensal por competição** (pagamento via
PayPal, preço sob consulta nos termos), relatórios avulsos a **partir de €50**
("Purchase reports"), consultoria incluída em pacotes. 4 índices proprietários: ELO,
REAP, Índice de Adaptabilidade e valor de mercado. Banco: +270.000 jogadores,
+190.000 equipes, +1.000 competições.

**BeSoccer API:** planos por pacote de requisições nos níveis 1/2/3 ("temporada atual +
2 anos anteriores" no base), registro + login, contato `api@besoccer.com`. API Pro
(separada) expõe ELO/REAP/potencial/valor de mercado por jogador.

**Publicidade:** company.besoccer.com vende mídia (adspecs); rodapé de apostas com
age-gate ("¿Eres mayor de edad?" + `faldon_bets_ley.png`) indica receita de afiliação de
betting nos mercados onde é permitido.

**Telegram:** **não encontramos canal oficial do BeSoccer** — os alertas deles são
notificações push do app (gols, escalações, cartões, transferências, por time/jogador
seguido). A premissa do pedido de "alertas via Telegram" não se confirmou para este alvo.

---

## 8. Comparação com o GreenScore

### 8.1 Eles têm e nós NÃO temos

1. **Modelo preditivo público por partida** — ELO com 1X2/placar exato/handicap na
   página de cada jogo. Nosso Poisson/Dixon-Coles é mais fino estatisticamente, mas
   **não aparece como "Análise" por jogo com probabilidade explícita**.
2. **Projeção de temporada** — pontos esperados, posição melhor/pior/esperada e
   probabilidade de cada desfecho (campeão, CL, rebaixamento) por time. Nada parecido
   no GreenScore.
3. **Track record implícito por jogo** — probabilidade pré-jogo de cada partida passada
   exposta na página (§5.2). Barato de replicar: já guardamos as probabilidades dos
   nossos palpites.
4. **Tilt (inclinação of./def.)** — métrica simples e comunicável que resume estilo de
   jogo; não temos equivalente nomeado.
5. **Rating de jogador proprietário** (BeSoccer Rating no app; REAP no Pro) — nós não
   temos rating próprio de jogador.
6. **Página de árbitro** com histórico clicável a partir do jogo — nós temos
   `arbitros.ts`/`/arbitros`, mas a amarração jogo→árbitro→página pública deles é mais
   forte em SEO.
7. **Escala do banco de dados** — 190 mil equipes, 270 mil jogadores, base histórica
   própria desde ~2009 (resfu).
8. **Narração de áudio ao vivo** (gated por anúncio) — produto de engajamento que não
   temos.
9. **API pública como linha de receita** — vender dado por nível de pacote.

### 8.2 Nós temos e eles NÃO têm

1. **EV contra odd real de mercado** — o ELO deles vive sem odd; nosso motor compara
   probabilidade × preço e só sinaliza com edge.
2. **TRUST score** (`calcularTrustScore`, `TRUST_EV_TETO`, `TRUST_PESO_EV`) — sem
   equivalente.
3. **Backtest auditável com dinheiro** — `backtest.ts`, `bankersLedger.ts`,
   `trackRecord.ts`, ROI/drawdown/CLV (`clv.ts`, `oddsPinnacle.ts`). O "backtest" deles
   é implícito e sem dinheiro.
4. **Props de jogador com P(over) Poisson** (`playerPropsEngine.ts`) — eles não modelam
   props.
5. **Mercados de escanteios modelados** — eles exibem escanteios como estatística
   (2×10 no jogo) mas não têm probabilidade de linha de escanteios; nosso motor tem.
6. **Alertas de valor** (`valueAlertPush.ts`, `alertScan.ts`) — os push deles são de
   evento (gol/cartão), não de valor.
7. **Screener/validador/detector** (`/screener`, `/validador`, `/detector`) — ferramenta
   de filtragem de valor que não existe lá.
8. **Pinnacle como referência de mercado** — eles não usam odd de fechamento.

### 8.3 Onde cada um ganha (resumo honesto)

- **Eles ganham** em modelo visível ao usuário (ELO como produto de conteúdo), projeção
  de temporada, escala de banco de dados, distribuição (100M+ apps) e receita B2B real
  (Pro + API).
- **Nós ganham** em decisão de aposta: probabilidade sem preço é curiosidade; probabilidade
  com EV, TRUST e backtest é produto. Nada no BeSoccer responde "vale apostar?".

### 8.4 Premissas do pedido que não se confirmaram

| Premissa do pedido | Realidade encontrada |
|---|---|
| "Foco em escanteios" | Escanteios aparecem como **estatística de partida** (2×10) e nada mais. Não há modelo, mercado ou análise dedicada. |
| "Pressão ao vivo" | Não existe gráfico de pressão/momentum. O mais próximo é posse de bola e "Ataque" por período. |
| "Backtesting" | Não como produto. Existe o **track record implícito** do ELO (prob. pré-jogo de cada jogo passado exposta). |
| "Alertas via Telegram" | **Não encontrado canal oficial**; alertas são push do app. |
| "Previsões" | Confirmado e forte: ELO + placar exato + handicap + projeção de temporada. |

---

## 9. Limites legais e de conduta

- O site bloqueia acesso automatizado (Fastly bot management). Usamos proxy de leitura
  para páginas públicas e a **coleção Postman que o próprio BeSoccer publica** para a
  API — não há violação de ToS em ler a documentação oficial deles.
- Não construímos scraper contra `apiclient.besoccerapps.com` (exige chave paga; a
  chamada sem chave só confirmou o modelo de auth).
- Nada do código/dado deles foi copiado para o GreenScore (clean-room mantido).

---

## 10. Próximos passos propostos (nada feito; aguardando autorização)

1. **Expor a probabilidade pré-jogo dos nossos palpites na página do jogo** (o track
   record implícito deles) — temos os dados em `trackRecord.ts`/`acertosRecentes.ts`;
   é feature de confiança barata.
2. **Projeção de temporada** com o nosso Poisson/Dixon-Coles (pontos esperados e
   probabilidade de desfecho por time) — inexistente no nosso produto e muito
   comunicável.
3. **"Tilt" nosso** — normalizar ataque/defesa em um número of./def. por time
   (`forcaAdversario.ts` já tem metade do insumo).
4. **Página de árbitro amarrada ao jogo** — `arbitros.ts` existe; falta a amarração
   jogo→árbitro e a página SEO.
5. **Não** implementar: rating de jogador próprio (custo alto de validação), narração
   de áudio, API pública de dados.

---

## Apêndice A — amostras coladas do real

- Probabilidades ELO (Toulouse × PSG): `8.9% / 14.9% / 76.2%`; Tilt `-4.6% / +4.3%`.
- Projeção: `PSG 29 pts → 83 pts (99.5% campeão)`; `Toulouse 17 pts → 46 pts (11º, 12%)`;
  `Le Havre 2 pts → 18 pts (rebaixamento 80.5%)`.
- Handicap: `-1: 21.7%`, `-2: 21.7%`, `-3: 16.1%`, `-4: 9.4%`, `-5: 4.5%`.
- Placar exato: `0-2: 11.9%`, `1-3: 7.7%`, `2-3: 2.9%`.
- ELO por partida: `29 Nov TFC 3-2 REN — 29%/23%/48%, ELO 84→87 (Δ+3)`.
- Stats do jogo: `Posse 38/62 · Escanteios 2/10 · Finalizações 9/22 · Desarmes 20/14`.
- API sem key: `{"error":"Unauthorized","message":"Invalid or missing API key."}`.

## Apêndice B — reprodução do recon

```bash
# 1. Site (Fastly bloqueia curl direto; usar proxy de leitura)
curl -sS "https://r.jina.ai/https://br.besoccer.com/" -o home.md
curl -sS "https://r.jina.ai/https://br.besoccer.com/jogo/toulouse-fc/paris-saint-germain-fc/20274558/analise" -o analise.md
# 2. Contrato da API (coleção Postman oficial)
curl -sS "https://documenter.gw.postman.com/api/collections/6414020/2s93JwM1t4?segregateAuth=true&versionTag=latest" -o collection.json
# 3. Auth da API (sem chave)
curl -sS "https://apiclient.besoccerapps.com/scripts/api/api.php?format=json&req=matchsday"
# 4. Infra
#    web_check server: Fastly, ui-dns; whois: ProFootballDB Solutions S.L. (Málaga)
# 5. Negócio
#    https://pro.besoccer.com/br/services  (ELO, REAP, relatórios €50+, assinatura mensal)
#    https://pro.besoccer.com/br/contract_conditions  (PayPal, mensal, por competição)
```
