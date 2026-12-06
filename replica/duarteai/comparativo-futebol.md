# Comparativo — aba FUTEBOL do concorrente × nosso projeto

Data: 27/11/2026 · Alvo: `propsbr.app` (= `app.duarteai.com`) + `duarteai.com`
Natureza: **investigação read-only**. Nada no nosso código foi aberto para escrita, alterado, migrado ou commitado.
Este arquivo é o único artefato criado (fica em `replica/duarteai/`, a pasta de recon, fora de `src/`).

---

## 1. Escopo e método (e o que NÃO consegui ver)

Fontes lidas: HTML público das duas superfícies, `/planos` dos dois produtos, `/manifest.json`, `/sw.js`, `/landing`, o screenshot oficial do app (`raw/landing_landing_img_hero-main.png`), `robots.txt`/`sitemap.xml` (404), cabeçalhos e Web-Check.

**Não li bundle JS nem chamei API privada.** Consequência direta: **a lista de pilares do futebol não é pública** — os 21 pilares que eles anunciam na landing são de NBA (usage, pace, altitude/Denver, Q1). Para futebol, o que é público é: a anatomia do card, os filtros, as abas do painel, o score e as notas. Os mercados de futebol (`futTeamMarkets` / `futPlayerMarkets`) são preenchidos por JS → **não vi a lista completa**.

**Não tenho acesso ao seu celular.** A versão mobile foi investigada pelo que é público (manifest, service worker, splash, CSS/DOM mobile-first, comentários de build). Para fechar o buraco preciso de 6–8 prints seus (ver §8).

---

## 2. Como a aba FUTEBOL do concorrente funciona

**Futebol é a primeira aba e a mais usada.** Eles medem isso em produção: *"usuários que fixaram props, 7 dias: Futebol 129 · NBA 70 · NFL 15 · Tênis 14 · Euroliga 13 · MLB 13 · NHL 9 · WNBA 3"* (comentário no HTML, 30/10/2026). A ordem das abas é decidida por esse número, e o HTML sai com `data-league="futebol"` já `active`.

**Estrutura da tela (de cima para baixo):**
1. Abas de liga: `futebol · nba · nfl · mlb · nhl · tennis · wnba · euroliga · ncaab · esports (LoL/CS2/Dota)`.
2. Duas fileiras de mercado separadas por contexto: **`TIME`** e **`JOGADOR`** (`#futMarketRows` → `#futTeamMarkets` / `#futPlayerMarkets`, escondidas em NBA). Ou seja: mercado de jogador e mercado de time são modos distintos, não um dropdown.
3. Pills de filtro + **coleções curadas**: `LIVE`, `TODOS`, `Sequência`, `⭐ MELHOR DO DIA`, `🔗 MÚLTIPLAS`, `🔥 10 MELHORES`, `🎯 TOP CONFIANÇA`, `💰 TOP VANTAGEM`, `📊 TOP SCORE`, `⚡ OPORTUNIDADES`.
4. Filtros secundários: faixa de odd (`~2x · ~5x · ~10x · 10x+`), `CASA/FORA`, e a **"Filtro de qualidade (matchup grade + confiança)"** — `#qualityFilterRow`, populado por `syncQualityFilterUI()`.
5. Lista de props: **card no mobile, tabela no desktop**.
6. Sub-views `Tabela · Times · Jogadores` (free tier) com modal de detalhe do time/jogador.
7. Busca fixa no rodapé ("Buscar Jogadores ou Times").
8. Modais: `matchupModal`, `futebolModal` (prop de futebol), `Selecionar Odds` (bottom sheet), `Linhas Alternativas`, `Gráficos`, `Taxas de Acerto`, `Tabela`.

**Anatomia do card (lida do print oficial, aba EPL):**

| elemento | exemplo | o que é |
| --- | --- | --- |
| badge ordinal | `11TH` | colocação daquela prop no ranking do dia |
| badge de score | `ELITE #65` | nota calibrada (0–200) + faixa |
| mercado + linha | `33.5 PRA` · `2.5 REB` · `4.5 PTS+Q` | mercado e linha da casa |
| odd | `1.80` em verde | odd da casa escolhida |
| projeção | `WANT 36.8` | projeção do modelo vs linha (o "quanto passa") |
| confiança | `CONF 63%` | % de confiança da prop |
| sparkline | 7–10 barras verde/vermelho | L10: acertou/errou a linha em cada jogo |
| rodapé | `H2H · DvP · L5 · L10` + stepper `– 0 +` | troca a base do gráfico; stepper ajusta a linha |

**Painel do jogador / análise profunda:** hit rates **L5, L10, L20 e temporada**, gráfico jogo a jogo de meses, média/mínimo, **DvP** (defesa do adversário contra a posição), H2H, filtros de **Minutos / FGA / Pot. AST**, e **análise escrita por IA** que vira imagem com marca d'água para compartilhar no WhatsApp/Telegram.

---

## 3. A metodologia deles (o que é declarado)

Da landing page (público, texto deles):

- **21 pilares** por prop, cada um com peso calibrado e **barra de progresso visual**.
- Pilares nomeados: hit rate L3/L5/L10, minutos projetados vs média, usage rate, pace, **DvP/matchup**, projeção vs linha, game script (spread e cenário), injury boost, **expected value** com odds, streak, casa/fora, altitude (efeito Denver).
- **Score de confiança 0–200** com faixas: `ELITE 80+`, `FORTE 70–79`, `BOM 60–69`, `MÉDIO 50–59`.
- **2.000+ props analisadas por dia**, atualização **a cada 5 minutos**, 10+ mercados.
- "Props fixadas com tracking de win rate" (o usuário fixa props e o app acompanha o acerto).

Leitura crítica: o método é **honesto em forma e opaco em números** — eles publicam o esqueleto (quais fatores) e a régua (0–200), mas **não publicam os pesos nem a fórmula**. Para o nosso caso isso é uma vantagem deles de *percepção de rigor*, não necessariamente de resultado: a landing não mostra track record auditável (nem CLV, nem backtest público). A página de planos deles diz, literalmente, "Informational content only… we do not accept, place or process bets".

---

## 4. Versão mobile / PWA — o que é específico e não aparece no desktop

Tudo isso está no `manifest.json` e no `sw.js` públicos + DOM mobile:

| recurso | detalhe técnico |
| --- | --- |
| App instalável (PWA) | `display: standalone`, `orientation: portrait-primary`, `theme_color #060608`, ícones `192/512` + `512 maskable`, `screenshots` para o prompt de instalação |
| Splash por resolução (iOS) | 12 startups por resolução. Comentário deles explica o bug: sem splash do tamanho exato, o iOS abre o web app em 440×852 em vez de 440×956 e sobra faixa preta de 10,9% |
| Safe area / 100lvh | `html{height:100%;overflow:hidden}` + `100lvh` só quando `navigator.standalone` — corrige barra cortada no iOS 26 |
| Service worker com auto-update | fetch de `sw.js` com `cache:no-store`, compara `CACHE_VERSION` com o localStorage, `unregister` + reload limpo, guarda anti-loop por sessão |
| Web push (4 tipos) | `prop GREEN`, `pick do dia`, `renovação`, novidade — pelo SW deles |
| Busca que sobe com o teclado | barra sticky no fim do `<main>`, `enterkeyhint="search"`, `autocorrect=off`, `autocapitalize=none`; "flutua acima do teclado iOS naturalmente" |
| Conteúdo por viewport | card no mobile / tabela no desktop; carrossel com `carousel-indicators`; corte em 1280px |
| Cache de bundle por sessão | visitante deslogado **não** baixa o bundle de 1,3 MB nem o CSS ("Lighthouse economiza ~2MB") — só depois do clique em Começar/Entrar/Apple |
| Anti-cache agressivo | "NUKE v5" limpa caches, SW e localStorage antigos 1× por usuário após deploy |

---

## 5. O nosso projeto hoje (inventário real, lido do código)

**50 páginas · 87 rotas de API · 91 componentes · 94 libs · 88 arquivos de teste · 70 tabelas.**

Análise de futebol que já existe: `poisson` (56 arquivos), `xG` (60), `escanteios` (66), `chutes` (75), `live` (79), `H2H` (62), `confiança` (56), `alerta` (54), `i18n` (0 real). Motor próprio: `model.ts` (λ = leagueHalf × ataque × defesa × mando), `vereditoEngine`, `opportunitiesEngine`, `pilares.ts` (7 pilares com peso e nota), `playerPropsEngine` (Poisson por jogador), `backtest`, `clv`, `trackRecord`, `credibility`, `quota`, `trialPolicy`, `stripePolicy`.

Telas de análise por jogo (`/jogos/[id]`): Oportunidades, Mercados, Combo, Props, H2H, Tendências, Momentum, Stats do jogo, Stats de time, Pilares, Veredito, Odds multi-casa, Ladder de gols, WinProb, Insights, IA.

---

## 6. Comparativo — o que é igual, o que é diferente, o que falta

### 6.1 Já temos (equivalente ou melhor)

| funcionalidade deles | nosso equivalente | veredito |
| --- | --- | --- |
| Projeção vs linha (`WANT`) | `playerPropsEngine` (Poisson por jogador) + `PilaresAnalise` | igual, e o nosso mostra a conta |
| Confiança % por prop (`CONF`) | `confianca` no `opportunitiesEngine` + `credibility.ts` | igual |
| Score com faixa (ELITE …) | `oportunidadeFiltros.ts` → `ELITE_SCORE_MIN = 70`, score = prob 50% + EV 30% + TRUST | igual em conceito, **nossa régua é auditável** |
| Pilares por prop | `src/lib/pilares.ts` — 7 pilares (médias, hit rate, jogador, matchup, contexto, value, lesão) com nota, peso e motivo | igual em ideia; **temos menos pilares (7 vs 21)**, mas cada um expõe o multiplicador real |
| Sparkline verde/vermelho L10 | `Last10.tsx`, `TeamHistoryChart.tsx`, `WinProbChart.tsx`, `Last10` no card | igual |
| Coleções curadas (melhor do dia, top confiança, top score) | `/ev`, `/edge`, `/detector`, `/rankings`, `/oportunidades`, `/screener` | **temos mais**, e com filtro `elite` |
| H2H | `H2HTab.tsx`, `h2hEngine`, `h2hPalpite`, `h2hPropsSummary` | igual |
| Props fixadas | `gameread_pinned_props`, `usePins.ts`, `PropsTab.tsx` com limite `MAX_PINS` | igual |
| Múltiplas / combos | `comboBuilder`, `comboDoDia`, `/api/combos/build`, `ComboTab` | igual |
| Cupom do dia / certeira | `/palpites-ia` (cupom do dia) + `comboDoDia` | igual |
| Odds de várias casas | `OddsMultiCasa.tsx`, `hub_bookmaker_odd`, `oddsPinnacle` | **melhor**: eles têm 1 casa por prop |
| Sequência green/red | `trackRecord` (`sequenciaAtual`, `maiorSequenciaGreens`) | igual |
| Alerta / push | `/api/push/*` (4 rotas), `fcm.ts`, `liveAlerts`, `valueAlertPush` | **melhor**: push nativo FCM, não só web push |
| Trial | `trialPolicy`, `trialCountdown`, `trial_ips`, `TrialBanner`, `TrialExpiradoModal` | igual |
| Gating de plano | `PaywallCard`, `TipsGate`, `LimiteAnaliseGuard`, `QuotaConsumo`, `quotaServer` | **melhor**: quota por recurso, não só por contagem de tips |
| Plano/assinatura | `/api/stripe/checkout`, `portal`, `webhooks/stripe`, `stripePolicy` | igual |
| Multi-esporte | nós somos futebol-only | **diferente por escolha** (ver 6.3) |
| Busca | `BuscaGlobal.tsx`, `searchIndex`, `/api/search` | igual |
| Onboarding | `Onboarding.tsx`, `InstallApp.tsx` | igual |

### 6.2 Eles têm e nós NÃO temos (lacunas reais)

| # | lacuna | evidência | impacto |
| --- | --- | --- | --- |
| L1 | **Compartilhar análise como imagem** (card/imagem com marca, para WhatsApp/Telegram) | 0 ocorrências de `html2canvas`, `toDataURL`, `navigator.share` em `src/` | Alto: é o **motor de aquisição orgânica** deles. Custo baixo. |
| L2 | **DvP por posição** (defesa do adversário contra a posição do jogador) | 0 arquivos com `dvp`; temos `matchup` genérico no pilar | Alto no futebol: "quantos chutes/finalizações o adversário cede a atacantes" é o que decide prop de jogador |
| L3 | **Hit rate em 4 janelas (L5 / L10 / L20 / temporada)** com stepper na tela | temos `L10`/`Last10` (15 arquivos), sem L20 nem temporada na mesma régua | Médio-alto |
| L4 | **Régua de score 0–200 com 4 faixas nomeadas** (ELITE/FORTE/BOM/MÉDIO) | temos score 0–100 com 1 corte (`ELITE_SCORE_MIN = 70`) | Médio: é **embalagem**, não matemática — e vende |
| L5 | **Barra de progresso por pilar** na UI | `PilaresAnalise.tsx` mostra nota/peso, mas não a barra 0–100 padronizada por pilar | Médio: aumenta a percepção de rigor |
| L6 | **i18n PT/EN/ES** + seletor de formato de odd (decimal/americano) + fuso | 0 i18n real (só locale de data); sem toggle de odd | Médio: limita expansão LATAM/Ásia. É a única forma de vender fora do BR |
| L7 | **Trial por link (`?trial=72`)** com intent no `localStorage` antes do OAuth | temos trial por política de conta, não por link de campanha | Alto: sem isso, **o lead de anúncio que loga com Google/Apple volta sem atribuição** e cai no paywall |
| L8 | **Cupom de desconto por link** (`?trial=PROMO15` → preço riscado) | 1 ocorrência de "cupom", é o cupom do dia, não desconto | Médio |
| L9 | **Programa de indicação com atribuição** (`?ref=`, primeiro toque 90d, `referred_by`) | 3 arquivos citam `referral/afiliad` | Médio |
| L10 | **Ciclo trimestral/anual com preço ancorado** (mensal/trimestral/anual) | não verifiquei planos no nosso `/planos` — **precisa confirmação sua** | Alto: é receita |
| L11 | **"Filtro de qualidade" (matchup grade + confiança)** como controle de 1 toque na lista | temos filtros separados (`FiltrosOportunidades`, `FiltrosLinks`) | Baixo-médio |
| L12 | **Abas `Times` / `Jogadores` como sub-view** dentro da lista de props | temos `/times`, `/jogadores` como páginas separadas | Baixo: já cobrimos por página |

### 6.3 Nós temos e eles NÃO (nossa vantagem — não perder)

- **Track record auditável** (`/desempenho`, 739 linhas), **backtest** (`/api/backtest`), **CLV** (`clv.ts`), **intervalo de Wilson** e **yield/ROI** por período. A landing deles **não** mostra acerto verificado.
- **Valor esperado explícito** (`/ev`, `ValorEsperado.tsx`) contra "vantagem" sem fórmula.
- **Veredito por mercado** (Over 1.5/2.5, Under 3.5, BTTS, clean sheet) com **pilares decompostos e pesos logarítmicos** — mais transparente que 21 pilares opacos.
- **Odds de várias casas** por mercado + Pinnacle (CLV possível).
- **Momento ao vivo, momentum minuto a minuto, tendências, frequência de placares, ladder de gols, árbitros, escalações** (`/arbitros`, `hub_lineup`, `LadderGols`, `MomentumChart`, `TendenciasTab`).
- **Política "sem dado inventado"** publicada em `/metodologia` — ativo de confiança que o concorrente não tem.
- **Quota por recurso + admin de chaves + 88 testes** — maturidade de engenharia.

### 6.4 Melhorável no que já temos

1. **`pilares.ts` com 7 pilares**: dá para ir a 10–12 sem inventar dado (adicionar DvP por posição, minutagem/participação, casa/fora, descanso entre jogos, arbitragem). Não copiar "21" por marketing — cada pilar precisa de fonte real, senão fere nossa própria `/metodologia`.
2. **Score 0–100 com 1 corte**: expor 4 faixas nomeadas é mudança de rótulo + 4 constantes.
3. **`Last10` isolado**: unificar em componente único `L5/L10/L20/temporada` com stepper (uma régua, quatro janelas).
4. **`gameread_pinned_props` sem win-rate**: fixar prop hoje não fecha o loop. Gravar o resultado e mostrar acerto das fixadas = a funcionalidade que eles chamam de "props fixadas com tracking de win rate".
5. **PWA sem push de prop GREEN**: temos FCM, mas o gatilho "sua prop virou green" é o que traz o usuário de volta (eles têm 4 tipos: green, pick do dia, renovação, novidade).
6. **Aquisição**: nada em `src/` gera imagem compartilhável. É a única lacuna que cresce sozinha (viral loop).

---

## 7. Prioridade sugerida (para você decidir, nada implementado)

| ordem | item | esforço | por quê |
| --- | --- | --- | --- |
| 1 | Compartilhar análise como imagem (L1) | S–M | loop de aquisição, custo baixo, zero risco no motor |
| 2 | DvP por posição no futebol (L2) | M | muda a qualidade da prop de jogador, alimenta pilar existente |
| 3 | Trial por link + cupom (L7, L8) | M | dinheiro: fecha o furo de atribuição do OAuth |
| 4 | 4 janelas de hit rate + stepper (L3) | S | componente único, muita percepção de profundidade |
| 5 | Faixas de score + barras por pilar (L4, L5) | S | embalagem do que já calculamos |
| 6 | Win rate nas props fixadas (6.4.4) | M | retenção |
| 7 | i18n PT/EN/ES (L6) | L | só se houver plano de expansão |
| 8 | Indicação + plano anual (L9, L10) | M | depende de preço definido |

---

## 8. O que preciso de você para fechar a análise do futebol

Sem acesso ao bundle (regra) e sem o seu aparelho, ficaram 3 buracos. Eles fecham com **prints**:

1. Aba **Futebol** aberta, topo da lista (quero ver as pills de mercado de **TIME** e de **JOGADOR**).
2. Um **card de prop de futebol** (ex.: chutes/gols de um jogador) — para ler os campos exatos.
3. Tocar no card → painel com `H2H / DvP / L5 / L10` e o gráfico.
4. O modal `Selecionar Odds` / `Linhas Alternativas`.
5. A tela `Tabela / Times / Jogadores`.
6. A análise escrita por IA (a que vira imagem).
7. Tela de paywall/trial, se você tiver como chegar nela sem pagar.
8. A tela de **Fixadas** com tracking de win rate.

Salve em `replica/duarteai/screens/` (a pasta já existe e está vazia) e me avise — eu leio com `look_at_image` e completo as seções 2, 3 e 6.2 com evidência visual, sem tocar em nada do projeto.

## 9. Próximo passo

Nada foi alterado: sem edição em `src/`, sem migration, sem commit, sem deploy. Este relatório é leitura + proposta.
Sua decisão: (a) me manda os prints e eu fecho a análise do futebol; (b) escolhe os itens da §7 e eu escrevo o plano de implementação (ainda sem código); ou (c) autoriza um item específico e eu implemento só ele, com teste.
