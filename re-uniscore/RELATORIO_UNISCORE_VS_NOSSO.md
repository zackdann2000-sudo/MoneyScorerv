# UniScore × GreenScore — engenharia reversa comparada

2026-12-02 · **somente leitura** · nenhum arquivo do nosso produto foi alterado. Base: `re-uniscore/`
(evidências em `evidence/`, método em `rules/ai-prediction.md`).

---

## 1. Veredito em 5 linhas

1. **Não somos concorrentes diretos hoje.** O UniScore é um **portal de placar ao vivo + estatística +
   previsão de vitrine**, gratuito, monetizado por anúncio de casa de apostas. O GreenScore é um
   **motor probabilístico com track record público** vendido por assinatura.
2. **Eles ganham em superfície:** 11 esportes, 26 idiomas, 1.434 páginas de SEO, app nativo, push,
   centro de partida com 9 abas, 224 rótulos de estatística, odds em 5 formatos.
3. **Nós ganhamos em profundidade:** probabilidade explicada, EV/value bet, CLV, backtest, Brier score
   e histórico de acertos auditável — **coisa que eles não publicam em lugar nenhum** (`Q-010`).
4. **A ameaça real é de SEO e de hábito**, não de modelagem: eles capturam o usuário antes da aposta,
   no placar ao vivo, e o entregam para a casa de apostas. Nós capturamos depois da pergunta "qual é a
   minha vantagem?".
5. **Recomendação:** não clonar o portal. Copiar **5 padrões cirúrgicos** (§6) e reforçar o que só nós
   temos. Decisão pendente do dono.

---

## 2. O que eles têm, em números `[obs SRC-001..018]`

| Dimensão | UniScore |
|---|---|
| Esportes | **11** (futebol, basquete, tênis, vôlei, tênis de mesa, críquete, beisebol, badminton, futebol americano, snooker, hóquei) + bilhar no CMS |
| Idiomas | **26 locales** (`vi, en, en-GB, de, pt-BR, pt, it, es, fr, id, hi, tr, ms, bn, hr, nl, pl, el, ar-XA, ko, th, zh-CN, ja, ru, uk, km`) |
| Páginas de SEO no CMS | **1.434** (rankings, calendários, resultados por esporte × idioma) |
| Conteúdo editorial | **946** posts em News + **174** em Tips |
| Abas na partida | 9 (Detalhes, Escalações, **Previsão IA**, Estatísticas, Classificações, CD/H2H, Dados, Comentário, Odds) |
| Rótulos de estatística | **224** (`footy_stats`) + 441 em `statsLabel` |
| Mercados previstos | **8** (1X2, 1X2 1ºT, HT/FT, BTTS, escanteios ±9.5, placar exato de escanteios, média de escanteios, artilheiro) |
| Formatos de odd | **5** (decimal, HK, malaia, indonésia, americana) + asiática/europeia, handicap de cantos e de cartões |
| Modelo de receita | Anúncio (AdSense, Rubicon, OpenX, InMobi; app-ads com 447 linhas). **Sem paywall** |
| Distribuição | PWA + app nativo (App Store/Google Play, IAP declarado na política) |
| Entidade legal | Unity Future Bright Sport Limited (Gibraltar), operação vietnamita |

---

## 3. Como eles calculam (o achado central)

Eles **não publicam a fórmula**, mas publicam **a descrição de cada indicador dentro da tela** — e isso
define o desenho do modelo. Transcrito em `rules/ai-prediction.md`; o essencial:

### 3.1 MFP — AI Match Form Point (o indicador mais interessante)
> "O MFP é calculado com base nas últimas **5 partidas** de cada time, levando em conta os **resultados
> (V/E/D)**, o **saldo de gols** e a **força dos adversários anteriores**. O MFP varia de acordo com o
> **adversário em cada confronto** e **não é uma avaliação fixa** da forma de um time."

**Por que isso importa:** eles modelam força **relativa ao adversário** (uma matriz time×time), não um
ranking unidimensional. É uma escolha que quase nenhum concorrente faz — inclusive nós: nossa
`formaRecente` pondera por recência (janela de 10 jogos, pesos 1.5/1.0/0.5) e o `vereditoEngine` entra
com H2H como fator limitado (70% forma / 30% H2H), mas **nenhum dos dois ajusta a forma pela força do
adversário de cada jogo anterior**. Essa é a diferença conceitual. `[inf]`

### 3.2 Momentum ao vivo
> "ritmo do jogo, calculado a partir de: **gols, chutes, posse de bola e grandes chances**."

**xG não entra no momentum** (apesar de xG existir na base). Nosso `winProb` usa **xG derivado do tipo
de finalização + momentum dos últimos 15 min + Poisson** — numericamente mais defensável, e é onde
temos vantagem real.

### 3.3 Equilíbrio do time (radar de 6 eixos) e melhor jogador (5 eixos)
Radar: **geral, defesa, ataque, elenco, meio-campo, goleiro**. Jogador: **ataque, criatividade, defesa,
técnica, tático**. São **scores de vitrine**, comparativos entre times/jogadores — não geram
probabilidade.

### 3.4 Odds — e o único lugar onde confrontam modelo × realidade
Eles mostram a frase:
> "Quando as odds são {odd}, a **chance esperada de vitória é {expected}%**, mas {time} **realmente vence
> {actual}%** das vezes com essas odds." — *"Odds com Estatísticas"*

Esse é o **value bet deles, em linguagem de conteúdo** (esperado vs realizado), sem EV, sem CLV, sem
stake. **Nós paramos onde eles param de verdade:** convertemos isso em edge, EV e stake.

### 3.5 O que ficou em aberto (e por quê)
1X2 deles é **modelo próprio ou odd sem margem?** (`Q-005`) — não deu para ver: **a aba Previsão IA só
existe depois da hidratação** e este ambiente não tem browser. Isso está isolado em `questions.md`.

---

## 4. Comparação área por área

Legenda: **N** = nós (GreenScore) · **U** = UniScore. 🟢 vantagem clara · 🟡 empate · 🔴 desvantagem.

| Área | N | U | Leitura |
|---|---|---|---|
| Placar ao vivo | 🟡 grade simples | 🟢 11 esportes, auto-refresh, filtros, som de gol | 🟢 **U** em cobertura/velocidade percebida |
| Centro da partida | 🟡 detalhes + stats | 🟢 9 abas + comentário + VAR + highlights | 🟢 **U** em amplitude de tela |
| Probabilidade explicada | 🟢 Poisson + momentum + xG, com texto de porquê | 🟡 mostra %, não mostra o porquê | 🟢 **N** |
| Transparência/acurácia | 🟢 Track Record público, Brier, baseline, greens e reds | 🔴 nenhuma página de acertos encontrada (`Q-010`) | 🟢 **N** — nosso maior ativo |
| Value bet / EV | 🟢 `valueBet` (prob ≥65%, odd 1.45–2.50, edge>0), Oportunidades, Edge | 🟡 "odds com estatística" narrativa | 🟢 **N** |
| CLV | 🟢 `clv.ts` + histórico | 🔴 ausente | 🟢 **N** |
| Backtest | 🟢 `backtest.ts`, validador de banca | 🔴 ausente | 🟢 **N** |
| Stats de time | 🟡 foco em gols/escanteios/cartões/h2h/chutes | 🟢 224 rótulos: xG, xGOT, passes, duelos, aéreo, arremessos, tiros de meta, gols por faixa de minuto | 🟢 **U** em amplitude |
| Props de jogador | 🟢 gols, assistências, chutes, defesas, cartões (+minutos via API-Football) | 🟡 perfil + "melhor jogador", sem card de prop por linha | 🟢 **N** |
| Odds | 🟡 1X2, O/U, cantos, cartões, BTTS | 🟢 5 formatos, handicap asiático/europeu, cantos, cartões, HT/FT, artilheiro | 🟢 **U** em formatos |
| Conteúdo/SEO | 🟡 páginas por liga/mercado | 🟢 1.434 pSEO + 1.120 posts + 26 idiomas | 🟢 **U** (e é o motor de tráfego deles) |
| Distribuição | 🟡 web | 🟢 PWA + app nativo + push por evento | 🟢 **U** |
| Monetização | 🟢 assinatura (receita recorrente) | 🟡 anúncio (receita por clique) | 🟢 **N** (mas 🟡 em alcance) |
| Fontes agregadas | 🟢 Forebet, Apitou, KingStats, NerdyTips, Desapitos, Sports Alert, FD.org | 🔴 fonte única de dados | 🟢 **N** |

### Placar do comparativo
- **Eles lideram em:** amplitude (esportes, idiomas, stats, odds), distribuição (app+push), SEO.
- **Nós lideramos em:** rigor (probabilidade, EV, CLV, Brier), prova (track record), props, agregação.
- **Empate:** centro da partida (nós mais fundo, eles mais largo) e notícias (eles por volume).

---

## 5. Onde o UniScore é fraco (nossa brecha)

1. **Não prova nada.** Nenhuma página pública de acertos/ROI/Brier. Eles vendem "% de chance" sem
   histórico auditável — é exatamente o espaço que o nosso **Track Record** ocupa.
2. **Previsão sem "porquê".** A aba entrega número; não há explicação fatorial (xG, desfalques, árbitro,
   descanso). Nosso `motivoPick`/`vereditoEngine` já fazem isso.
3. **Zero gestão de risco.** Nada de stake, banca, EV, CLV. O usuário deles aposta no escuro e o
   incentivo econômico deles é o clique, não o acerto.
4. **Dependência de anúncio de aposta.** Conflito de interesse estrutural (e risco regulatório no BR).
5. **Profundidade de modelo desconhecida** — pode ser odd sem margem (`Q-005`). Se for, o "IA" é vitrine.

---

## 6. O que eu copiaria (5 padrões, sem copiar código nem marca)

| # | Padrão | Por que | Esforço |
|---|---|---|---|
| **P0-1** | **MFP por confronto** (força dos últimos 5 ajustada pela força do adversário) exposto como número na tela do jogo | É a ideia mais forte deles e **nós não temos**: hoje nossa forma é absoluta, não relativa ao adversário. Encaixa em `formaRecente`/`vereditoEngine` sem quebrar nada | M |
| **P0-2** | **Card "Mercados previstos"** no jogo com os 8 mercados deles (1X2, 1X2 1ºT, HT/FT, BTTS, escanteios ±9.5, placar exato de escanteios, média de escanteios, artilheiro) | Já temos quase todos os números; falta **empacotar** como card de vitrine, com o aviso de tempo regulamentar | S |
| **P1-3** | **"Odds com estatística"** — frase esperado × realizado na faixa de odd | **ABORTADO (2026-12-02):** exige histórico de odds por faixa; sem feed pago o número seria inventado. Só volta se comprarmos **API de odds históricas**. Registrado em `docs/HANDOVER.md` §4.1 item 8 | S |
| **P1-4** | **Radar de equilíbrio (6 eixos)** e **melhor jogador (5 eixos)** como comparativo | Alto valor percebido, barato: derivável do que já cacheamos (`teamStatCats`, `playerProps`) | M |
| **P2-5** | **Gols por faixa de minuto** e **odds em 5 formatos** | PSEO + conforto de usuário de casa de aposta | S–M |

**Não copiar:** modelo de anúncio de aposta, volume de 1.434 páginas pSEO em 26 idiomas (canibaliza
nosso posicionamento de rigor), comentário ao vivo lance a lance (custo operacional alto, ganho baixo
para nosso público), login social como porta de entrada.

---

## 7. Decisões que dependem de você (nada será feito antes)

1. **P0-1 MFP** — implementar como indicador **novo e aditivo** na tela do jogo (não substitui
   probabilidade nem pick). Custo: nova lib pura + cache + teste. **Aprovar?**
2. **P0-2 Card de mercados** — expor os 8 mercados com o rodapé "tempo regulamentar, sem prorrogação",
   copiando o **esclarecimento** (não o texto). **Aprovar?**
3. **P1-3 Odds com estatística** — precisa de histórico de odds por faixa; hoje temos cache parcial.
   **Aprovar investigação de dados?**
4. **P1-4 Radar + melhor jogador** — só vale se você quiser brigar por "vitrine". **Aprovar?**
5. **P2-5** — backlog, sem custo de decisão agora.
6. **Q-001 (browser assistido)** — sem isso, o `Q-005` (modelo vs odd sem margem) fica aberto e o
   P0-1/P0-2 são desenhados no escuro. **Quer liberar uma sessão?**

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Copiar rótulo/texto deles | Escrever copy própria; o estudo usa só vocabulário para referência |
| "IA" sem prova virar promessa vazia como a deles | Todo número novo entra no **Track Record** e no **Validador** desde o dia 1 |
| PSEO em 26 idiomas | Ficar em pt-BR/pt/en; idioma sem conteúdo real derruba qualidade |
| Conflito de interesse (anúncio de aposta) | Manter assinatura; nunca aceitar CPA de casa de aposta |

---

## 9. Evidência e rastreabilidade

- `sources.md` — 18 fontes com URL e status.
- `inventory/screens.md` — 17 telas/rotas.
- `inventory/features.md` + `features.csv` — 27 features, com prioridade e evidência.
- `data-model/entities.md` + `erd.mmd` — 12 entidades inferidas do payload real.
- `rules/ai-prediction.md` — 10 regras (R-001..R-010) com citação literal e marcação `[inf]`.
- `api/endpoints.md` — hosts, padrões de imagem e CMS público; e a fronteira que **não** cruzei.
- `questions.md` — 12 perguntas abertas com probe e impacto.
- Bruto: `evidence/` (JSON de i18n, payload de partida, categorias, manifest) + `.rea_uniscore/evidence/`
  (HTML/JSON completos da coleta).

**Conferido por mim:** todas as páginas citadas responderam 200 e os textos entre aspas existem no
payload/HTML salvo. **Não conferi:** números da aba Previsão IA, odds reais e acurácia — não há browser
neste ambiente (`Q-001`, `Q-005`, `Q-010`).
