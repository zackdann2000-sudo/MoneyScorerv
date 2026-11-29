# RELATÓRIO — Engenharia reversa do GreenScorer (`greenscorer.com.br`) vs. nosso projeto

> Mapa de **UX e funcionalidades** do GreenScorer (foco futebol), para referência das
> próximas sprints. Baseado nos 88 chunks JS de `www.greenscorer.com.br/_next/static/chunks/`,
> nas páginas públicas `/funcionalidades` e `/bruxo`, e no `manifest` (ausente). Nada do
> site foi copiado — é um mapa de produto.

---

## 0. Premissas

1. **GreenScorer é "estatística-primeiro", não um motor de previsão.** O core é consulta de
   estatísticas (últimos 10 jogos por métrica, feito vs cedido, linha editável) + uma camada
   **Poisson** para over/under + um "palpite do dia" curado. **Não há** Dixon-Coles, ML,
   regressão ou rede neural no bundle.
2. **Mobile = app NATIVO** (Play `com.greenscorer.analise`, App Store `id6744332689`), **não PWA**
   (o site não tem `manifest.json` — 404). Não foi analisado (APK ausente). O app expõe o mesmo
   conjunto de telas + push/alerts ("mesma conta na web e no app").
3. Multiesporte: **futebol, basquete, tênis (NFL no menu)**. Aqui só futebol.

---

## 1. Stack e fontes de dados

| Item | Valor |
|---|---|
| Frontend | **Next.js (App Router)** na **Vercel**, SPA client-rendered em `/home`, i18n pt/es/en |
| Auth | `/api/auth/check-access`, `/api/user/role`, SSO (`/sso-callback`), Stripe (`/api/webhooks/stripe`) |
| Dados de futebol | **FotMob** + **Sportmonks** (imagens/IDs; conjunto de stats estilo FotMob/Opta) |
| Props de jogador | **Chute Fantasy** (linhas de jogador × histórico) |
| Odds de time | **por casa de apostas** (faltas, impedimento, desarmes, saques de linha) × últimos 10 |
| Endpoints (POST, auth) | `/api/v2/games`, `/api/v2/live-games`, `/api/v2/match-stats`, `/api/game-info`, `/api/sync-games` |
| Multiesporte | `/api/basket/*`, `/api/tennis/*` |

**Maturidade:** várias telas marcadas **"Em breve"** (Estatísticas do Time — tabela completa;
Análise de Árbitros dedicada; Avisos/notificações; Basquete ao Vivo). Nós já temos algumas delas prontas.

---

## 2. Funcionalidades do futebol

Fonte: página oficial `/funcionalidades`.

### 2.1 Modal de Estatística Única (primitivo central)
- **Últimos 10 jogos de QUALQUER métrica** de time ou jogador (escanteios, chutes no gol, cartões, desarmes, faltas, xG…).
- **Feito vs Cedido** lado a lado ("= feito maior / = cedido maior").
- **Filtro de mando** (em casa / fora).
- **Linha editável** → **"% acima da linha" / "% abaixo da linha"** + grade jogo a jogo.
- **Borda verde** quando a estatística **≥ média dos últimos 10**.

### 2.2 Análise de Jogo (abas)
Pré-jogo · **Ao vivo (minuto a minuto)** · **H2H** · **Escalação** (oficial ou **"Possível escalação GreenScorer"**) · **Classificações** · **Jogadores** ("Ranking ao vivo" + melhores por média nos últimos 10) · **Estatísticas** · **Escanteios** (inclui 1º escanteio) · **Árbitro**.

### 2.3 Análise de Jogador
- **Duas estatísticas lado a lado**; minutos, **substituições (entrou/saiu)**, **filtro de mando**, últimos 10 (clube + seleção).
- Ranking ao vivo; favoritar jogador para notificações.

### 2.4 Probabilidades Times
- **Probabilidade (Poisson)** de o total superar a linha a partir da **média combinada dos dois times**.

### 2.5 Palpite / BruxoTips
- **"Palpite do dia"** gerado no servidor ("montando o palpite de hoje…"); admin pode definir o destaque.
- **BruxoTips** (`/bruxo`): funil de afiliado ("A análise que o Bruxo usa"), cupom 10%, 3 dias grátis.

### 2.6 Odds de time por casa
- **Faltas, impedimento, desarmes, saques de linha** — linhas por casa × últimos 10. Cada casa só tem alguns mercados.

### 2.7 Chute Fantasy (props)
- Linhas de jogador da Chute Fantasy × histórico do jogador.

### 2.8 Extras
- **Previsões de Copa** (bracket: preencher grupos e melhores 3ºs).
- **Ranking ao vivo** de jogador na partida.
- **Escalação estimada** pelo GreenScorer quando a oficial não saiu.
- **Avisos/notificações** (sino; favoritos; push).

---

## 3. Metodologia

1. **Frequência histórica (núcleo):** últimos 10 jogos de cada métrica, **feito vs cedido**, linha editável, **% acima/abaixo**. Descritivo, não previsão.
2. **Camada probabilística:** **Poisson** sobre a **média combinada dos dois times** para over/under.
3. **Sem modelo preditivo pesado** (sem Dixon-Coles/ML).
4. **Escalação computada** quando a oficial falta.
5. **Palpite do dia** curado/gerado no servidor.
6. **Odds × histórico:** props de time/faltas/impedimentos por casa × últimos 10.

---

## 4. Catálogo de métricas (amplitude)

Categorias: **Gols · Posse · Escanteios · Cartões · Tempo · Outros**. Conjunto estilo FotMob/Opta (100+):
gols, assistências, chutes, chutes no gol/para fora, grandes chances, **xG**, cruzamentos certos, posse %,
passes certos, perdas de posse, dribles, duelos (e aéreos), desarmes, interceptações, bloqueios, cortes,
**defesas do goleiro (por tipo)**, saídas do gol, defesa de último homem, faltas, faltas sofridas, amarelos/vermelhos,
impedimentos, **saques de linha**, minutos, substituições.

---

## 5. Nossa base (verificada no código)

- **Frequência por mercado / "bateu X de Y":** `lib/screener.ts`, `StatsJogoTab`, `ScreenerPanel`, `PropsScreener`.
- **Feito vs Cedido (partida):** `TeamStatsTab` + `lib/teamStatCats.ts`.
- **Jogador últimos 10:** `Last10Matrix`, `playerPropsEngine`, `screenerProps`.
- **Poisson / over-under / EV:** `model.ts`, `winProb`, `valueBet`, `opportunitiesEngine`, `pilares`.
- **Tela de jogo (16 abas):** OPORTUNIDADES, MERCADOS, COMBO, PRÉ-LIVE, LIVE, H2H, H2H REAL, JOGADORES, PROPS, ESTATÍSTICAS, TENDÊNCIAS, CANTOS & CARTÕES, IA ANALISTA, FORMAÇÕES, CLASSIFICAÇÃO, MONEY.
- **Árbitros:** `lib/arbitros.ts` + `/arbitros` (**eles têm "em breve"**).
- **Destaques/Pick do dia:** `lib/destaques.ts`, `comboDoDia`, `PickDoDiaCountdown`.
- **Qualidade:** Wilson, CLV vs Pinnacle, backtest/unidades, multi-fonte.

---

## 6. Comparação

### 6.1 IGUAL
Frequência últimos 10 (`screener`/`StatsJogoTab`), feito vs cedido (`TeamStatsTab`), jogador últimos 10
(`Last10Matrix`), Poisson (`model`/`valueBet`), H2H/escalação/classificação/ao vivo/escanteios (abas), árbitro
(`/arbitros`), palpite do dia (`destaques`/`comboDoDia`), alerts/push.

### 6.2 DIFERENTE
| Tema | GreenScorer | Nós |
|---|---|---|
| Probabilidade | Poisson sobre média combinada | Poisson λ + EV + CLV + Wilson |
| Base | FotMob/Sportmonks (Opta-like) | ESPN (mais enxuto) + SportMonks em parte |
| Mobile | App nativo | PWA + push (FCM) |
| Palpite | Curado/servidor | Algorítmico (destaques/EV) |

### 6.3 FALTANDO
1. **Modal de métrica universal** (clique em qualquer métrica → últimos 10, linha editável, feito vs cedido, casa/fora, % acima/abaixo).
2. **Escalação computada** (XI estimado).
3. **Props de time por casa** (faltas, impedimento, desarmes, saques de linha) × últimos 10.
4. **Integração Chute Fantasy** (props de jogador de terceiros).
5. **Previsões de Copa** (bracket — engajamento).
6. **Ranking ao vivo de jogador** na partida.
7. **Amplitude Opta** (xG, grandes chances, duelos aéreos, defesas por tipo, perdas de posse, saques de linha).

### 6.4 A MELHORAR
Unificar "linha editável + % acima/abaixo + feito vs cedido" num **componente único** (item 6.3.1);
ampliar provider; ranking ao vivo na aba LIVE.

---

## 7. Roadmap priorizado

**Alto valor / baixo esforço**
1. **Componente "Métrica Universal"** (modal reutilizável: últimos 10 + linha editável + % acima/abaixo + feito vs cedido + casa/fora). ✅ *(em implementação)*
2. **Props de time por casa** sobre `odds-casas`.

**Médio**
3. **Escalação estimada** (XI provável) — evolução do `ElencoBase`.
4. **Ranking ao vivo de jogador** na aba LIVE.

**Estratégico**
5. Provider Opta-like para métricas finas.
6. Previsões de Copa (sazonal).

---

## 8. Mapa de equivalência com o nosso código

| GreenScorer | Nós |
|---|---|
| Modal de Estatística Única | **`components/match/MetricModal.tsx` (novo)** + `lib/screener` (`valores`/`valoresCedidos`) |
| Frequência últimos 10 | `lib/screener.ts`, `StatsJogoTab` |
| Feito vs cedido (partida) | `TeamStatsTab`, `lib/teamStatCats.ts` |
| Poisson over/under | `lib/model.ts`, `lib/valueBet.ts` |
| Árbitro | `lib/arbitros.ts` |

---

*Fim do relatório. Atualize a seção 7 conforme cada item for entregue.*
