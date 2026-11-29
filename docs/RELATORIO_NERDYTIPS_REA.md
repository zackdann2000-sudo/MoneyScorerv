# Engenharia reversa do NerdyTips (futebol) + comparativo com o nosso projeto

**Data:** 29/11/2026 · **Autor:** agente (pi) · **Escopo:** somente futebol
**Alvo:** https://nerdytips.com/pt-br/palpites-de-futebol (+ web e app Android)
**Base de referência:** repositório `morluto/rea` (clonado em `.tmp/rea_probe`)
**Regra desta rodada:** NADA foi alterado no projeto. Só leitura, download de páginas para análise e este relatório.
Artefatos de coleta: `.rea_nerdytips/` (HTML, JS, APK, textos extraídos).

---

## 0. Resumo executivo (o que importa)

1. O NerdyTips é um produto **de um único modelo numérico** ("NT Apex") aplicado a **833 ligas / 143 países**, com **mercados de resultado e de estatística**, um **índice de confiança 0–10** e uma **camada de prova pública** (histórico diário de 5+ anos, 299.135 palpites, 66,7% geral, 73,9% nos "Bankers" ≥ 9/10, odd média 1,48).
2. A inteligência **não é LLM**: eles dizem explicitamente "ao contrário dos grandes modelos de linguagem, usamos algoritmos especializados em previsões numéricas". LLM é usado **só para escrever a prévia** (texto) — e isso nós já temos (`gerarRelatorio`).
3. O diferencial real deles não é o Poisson. É a **camada de produto em cima do modelo**: Bankers, Palpite do dia, Bilhete do dia, Bet Builder com odd-alvo, Hit&Win (gamificação), transparência baixável (CSV/XLSX), 30 idiomas com URLs localizadas, PWA + app WebView com push.
4. **O nosso projeto é mais profundo no modelo e na validação** (Dixon-Coles, de-vig por mercado, CLV de abertura/fechamento, intervalo de Wilson por liga×mercado, Kelly, odds ancoradas só na Pinnacle, ledger imutável com "motivo congelado").
5. **O nosso projeto é mais raso na camada de produto/confiança do usuário**: não temos Bankers como tier com histórico próprio, não temos histórico público baixável, não temos escalação com "chance de marcar" por jogador, não temos valor de mercado de elenco, não temos linha de estatística prevista (posse/finalizações/faltas/impedimentos), não temos Hit&Win, não temos i18n, não temos conversor de odds nem formato de odds no app.
6. Nosso **mirror do NerdyTips ainda funciona** (os seletores batem nas URLs `.com` antigas, que continuam no ar com 200), mas ele copia **só a superfície** (board, destaques, combinada, progresso, partida). Ficaram de fora as abas ricas da página de jogo, escalações, estatística prevista, páginas de time/liga e todos os endpoints JSON de live.

---

## 1. Como a investigação foi feita (e o que o REA entregou)

O `morluto/rea` é um MCP de engenharia reversa (binários nativos, .NET, Electron/JS, Android, web). Ferramentas relevantes usadas/avaliadas:

| Ferramenta REA | Uso nesta investigação | Resultado |
|---|---|---|
| `inspect_android_package` (JADX) | decompilar o APK do NerdyTips | ❌ **bloqueado no host**: `Android JADX subprocess ownership is unsupported on android/arm64`. Funciona só em Linux/macOS/Windows x64 |
| `analyze_web_bundle` / `inspect_web_page` / `capture_browser_scenario` | análise estática do bundle web | Não usados: dependem de endpoint CDP loopback (`127.0.0.1:PORT`) e o Termux aqui não tem Chrome com `--remote-debugging-port` nem `adb` instalado |
| `export_web_scripts`, `trace_javascript_semantics`, `analyze_javascript_application` | análise estática de JS | Disponíveis; substituídos por análise direta do bundle baixado (`/build/assets/app-*.js`) por ser mais rápido e barato |
| Mesmo caminho sem REA | parsing manual do dex (`classes.dex` + `AndroidManifest.xml`), curl das páginas, extração de texto e data-attributes | ✅ completo |

**Método efetivo (reproduzível):**
1. `curl` das páginas PT-BR relevantes (board, palpite do dia, progresso, bet builder, ligas, tutorial/”como funciona”, planos, glossário, jogo, time, liga, placar exato, +2.5 gols, recomendados).
2. Extração de **texto + data-attributes** (o site é SSR Laravel + Vite: tudo vem no HTML, não há API pública de palpites).
3. Descoberta dos **endpoints JSON internos** a partir do bundle (`/build/assets/app-*.js`).
4. APK do app Android (XAPK `find.yourbets.NerdyTips` v1.8.4, code 67) → `AndroidManifest.xml` + strings do `classes.dex`.
5. PWA: `/site.webmanifest`.

> Observação operacional: sem `adb` e sem root no device, não é possível puxar o APK instalado no seu celular. O caminho usado foi baixar a **mesma build** da loja (APKPure, v1.8.4) e comparar com a versão web — o que é suficiente porque o app é um WebView.

---

## 2. O produto NerdyTips em números (declarados por eles)

| Métrica | Valor | Onde |
|---|---|---|
| Modelo | **NT Apex** (o app ainda usa o rótulo "NT 4.0") | tutorial, `/subscribe` |
| Palpites resolvidos | **299.135** desde 19/05/2021 | `/progresso` |
| Acerto geral | **66,7%** (199.417/299.135) | `/progresso` |
| Bankers (confiança ≥ 9/10) | **73,9%** (1.494 de 2.022 em 2026) | `/progresso` |
| Odd média | **1,48** | `/tutorial` |
| Cobertura | **833 ligas · 143 países** (700+ no texto de vendas) | `/ligas` |
| Dias de histórico | 1.944 dias, atualização 1×/dia (D-1) | `/progresso` |
| Idiomas | **30 locales** com slug traduzido (ex.: `/fr/previsions-foot`, `/de/wett-tipps`) | rodapé |
| Antecedência da análise | **4 dias antes do apito** | `/tutorial` |
| Preço | Básico $8.99/mês · Padrão $19.99/3m · Premium $31.99/6m · Club vitalício $99.99 · garantia 3 dias · Stripe/PayPal/Google Pay · cupom | `/subscribe` |
| Grátis | 6 palpites/dia no topo do board + 1 bilhete Bet Builder/dia + 1 bilhete Hit&Win/dia | board, bet builder |

Tese de posicionamento deles, textual: *"A taxa geral é o número que eles escondem. Nós publicamos até as fases ruins."* — a transparência é o argumento de venda, não a accuracy.

---

## 3. Mapa completo das telas (futebol)

### 3.1 Navegação principal
`Palpite do dia` · `Todos os jogos` · `Bet Builder` · `Ligas` · `Desempenho` · `Hit&Win` · `Como funciona`
Header: busca global ("Buscar times, ligas, páginas…"), seletor de **idioma (30)**, seletor de **formato de odds (Decimal / American / Fractional)**, tema claro/escuro, "Instalar app", links de loja.

### 3.2 `/pt-br/palpites-de-futebol` — o board (coração do produto)
- **Date rail**: D-3 … D+3, com rótulos "Ontem / Hoje / Amanhã" e auto-centralização.
- **Barra de KPIs clicáveis** (viram filtro): `Palpites` (568), `Próximos` (28), `Live` (31), `Acertos` (347).
- **Segmented control mobile**: "Todos os jogos" / "Live (31)" + botão `i` (glossário de palpites em modal).
- **Grupo fixo no topo**: "Palpites grátis de hoje (6)" — o paywall é *soft*: os 6 melhores do dia ficam abertos.
- **Agrupamento por liga** (accordion com contador): cabeçalho "Palpites grátis de hoje", depois cada liga com país e nº de jogos.
- **Grade server-rendered** com colunas: `Horário | Jogo (2 linhas, escudos) | 1 | X | 2 | 1X2 | O/U | BTTS | Best Tip | Confiança`.
- **Por célula de palpite**: rótulo do pick (1, X2, U3.5, Sim/Não), odd, **barra de confiança** (`--pct`) e selo de resultado (won/lost).
- **Odds com movimento**: setas ▴/▾ por seleção e destaque `is-fav` (favorito) — sinal de linha que abriu/fechou.
- **Resultado**: placar final inline, `Final`/`HT`/minuto, e o pick marcado `✓`/`✗`.
- **Acessibilidade/SEO**: cada linha tem um `sr-only` completo ("Machida Zelvia vs Tokyo Verdy, J1 League, início às 04:00. Odds: … Best Tip: …, odd 1.22, confiança 8.0/10. Placar final 4–1, palpite errado.") — texto rastreável por buscador.
- **`data-q` por linha** (nome do time + normalizações + liga + país em PT e EN) → busca/filtro client-side sem rede.
- **Live**: a lista é atualizada por polling em `/all-matches/live?d=` e `/free-tips/live` (placar, minuto, estado, odd e resultado do pick).

### 3.3 `/pt-br/palpite-do-dia` — Bankers + Bilhete do dia
- KPIs: `Bankers` (16), `Próximos`, `Acertos %` (87%).
- Duas visões: **Bankers** (confiança ≥ 9) e **Bilhete do dia** (múltipla pronta, com odd total).
- **Bloqueado sem assinatura** ("Os Bankers e o Bilhete do dia ficam bloqueados sem assinatura") — este é o gancho de conversão.

### 3.4 `/pt-br/jogo/<slug>-<id>` — a página de partida (8+ abas)
Abas: **Palpites · Escalações · Prévia · Estatísticas · Forma · Confrontos · Jogos recentes · Classificação**.

1. **Palpites**: Best Tip, 1X2 (com confiança própria 8.0/10), Total de gols (Over 1.5, 3.0/10), Ambas marcam (2.8/10), **palpite de Bet Builder** ("1X & Menos de 5.5"), **Placar do intervalo** (1–0) e **Placar exato** (2–0); cada card traz odd + confiança + "desbloquear" quando premium.
2. **Momentos-chave**: timeline de gols com autor e **assistência**, por tempo.
3. **Escalações**: provável **vs** oficial, formação (4-2-3-1) e **validação** ("✓ Esquema acertado"), "**Titulares habituais: 9/11**" por time, **% de chance de marcar de cada jogador** com faixas de cor (30%+, 15–29%, 5–14%, <5%), marcação **P** de batedor de pênalti, marcação ✓ de "nós o indicamos como goleador", **valor de mercado (Transfermarkt)** por jogador, quem saiu → quem jogou no lugar, e **motivo do desfalque** (lesão no ombro/coxa, suspensão).
4. **Força do elenco**: valor de mercado por setor (ATT/MID/DEF/GK) + **disponibilidade** ("€1,17bi de €1,38bi · 85%"), com lista de desfalques classificados em `disponível / dúvida / desfalque`.
5. **Prévia**: **texto longo redigido por LLM** (contexto de tabela, sequências, desfalques, plano tático, e uma justificativa explícita para cada odd escolhida). É o único lugar onde há IA generativa.
6. **Estatísticas: previsto vs real (AI)** — o modelo deles **prevê a linha estatística da partida por time**: xG, posse, finalizações totais/no gol/para fora, escanteios, cartões amarelos, impedimentos, faltas. A tabela mostra previsto × real e a diferença.
7. **Estatísticas (média/jogo)**: as mesmas 12 métricas, incluindo **total de passes**.
8. **Forma (últimos 10)**: vitórias, Over 1.5/2.5/3.5, BTTS, **"Vitórias inesperadas" e "Derrotas inesperadas"** (detecção de zebra contra as odds).
9. **Confrontos**: totais (V/E/D), gols por jogo, % BTTS, % Over 2.5 e a lista dos últimos 9 confrontos com data e placar ("placares como foram jogados").
10. **Jogos recentes**: por time, com filtros `Total/Casa/Fora` × `Jogo todo/1º tempo`, sequência de W/D/L e **as odds 1 e 2 daquele jogo**; fallback honesto "Nenhum jogo para esta seleção".
11. **Classificação**: tabela completa com zonas coloridas (UCL/UEL/queda).
12. **"Você também pode gostar"**: recomendações de outros jogos com nota de confiança.

### 3.5 `/pt-br/palpites-de-futebol-para-<liga>` e `/pt-br/<liga>`
Página de liga com: nº de times, jogos previstos (1.472), **taxa de acerto da liga (68%)**, distribuição histórica do campeonato (**mandante 44% / empate 24% / visitante 32%**, Over 1.5 79%, Over 2.5 54%, Over 3.5 32%, BTTS 53%), **"Em alta / Em baixa / Regular"** (sequências de forma), palpite IA grátis do dia, tabela de jogos da rodada (bloqueada sem assinatura) e classificação.

### 3.6 `/pt-br/time/<slug>-<id>`
Perfil do time: valor de mercado do elenco (€1.15bn), idade média (Ø 24.0), **nº de jogos previstos do time (156) e a taxa de acerto do time (70,5%)**, forma recente (W/D/L), gols/jogo, abas `Palpites · Estatísticas · Jogadores · Classificação`, próximo jogo (com pick bloqueado), jogos recentes com odds.

### 3.7 `/pt-br/gerador-de-bilhetes-apostas` (Bet Builder)
Configurador: **odd alvo** (auto), **nº de jogos** (Auto/2-5/5-10/10-15/15-20 ou fixo), **mercados** (1X2, Over/Under 1.5/2.5/3.5, BTTS, Dupla chance, "outros mercados"), **odd mín. e máx. por seleção**, **janela** (hoje/hoje+amanhã/3 dias), **confiança mínima** (escala 60–100 = 6.0–10.0), filtros "apenas campeonatos importantes" e "**apenas odds em queda**".
Motor: seleção + **algoritmo de otimização** que atinge a odd-alvo maximizando a confiança média, com **regras anti-correlação** ("não mais que metade do bilhete do mesmo mercado ou campeonato").
Saída: odd total, confiança média, **probabilidade de acerto** do bilhete, significado de cada perna em linguagem natural, botão de copiar.
Grátis: **1 bilhete/dia** com odd-alvo 2.00 e confiança ≤ 6.5; premium libera odd-alvo até **150**.

### 3.8 `/pt-br/progresso` (Desempenho / track record público)
KPIs (Geral 66,7% · Bankers 73,9% · 299.135 jogos · 5+ anos · 1.944 dias), **gráfico mensal 12 meses (Bankers vs Geral)**, **forma recente 14 dias**, **tabela mês a mês com a amostra ao lado de cada taxa**, e **dois downloads sem cadastro**: CSV diário (5 colunas: data, bankers fechados, % bankers, palpites, % geral) e planilha jogo-a-jogo (competição, times, palpite publicado, resultado).
+ FAQ de 8 perguntas explicando resolução, ausências (adiado/cancelado sai da conta em vez de virar derrota), ponderação por jogo e por que não há filtro de liga/mês.

### 3.9 `/pt-br/hitandwin` (gamificação)
10 jogos por dia, o usuário crava 1/X/2 em todos; **10/10 = assinatura vitalícia**. Limite de bilhetes/dia por plano (**Free 1 · Básico 2 · Padrão 3 · Premium 4**), contador regressivo para o próximo bilhete, endpoint `POST /hitandwin/submit`, regras explícitas.

### 3.10 Páginas de cauda longa / ferramentas
`/palpites-placar-exato-hoje`, `/palpites-mais-de-2-5-gols-hoje` (boards filtrados por mercado, para SEO), `/ligas` (833 ligas por país, com contadores), `/conversor-de-odds` (Decimal/American/Fractional), `/glossario-de-apostas` (dicionário de mercados), `/tutorial` ("Como funciona" = a peça de metodologia), `/sobre-nos`, `/recomendado` (link building), `/subscribe`, `/contato`, legais.

### 3.11 Conta/idioma/estado local
Chaves de `localStorage` descobertas no boot: `nt_favorites`, `nt_fav_teams`, `nt_fav_lg`, `nt_fav_auto`, `nt_fav_no`, `nt_fav_lgr`, `nt_fav_rev`, `nt_fav_sync`, `nt_fav_ops` (favoritos de times/ligas com sync servidor), `nt.odds-format` (formato de odds), tema. Login por e-mail/senha com `POST /auth/token` e `POST /auth/availability`; reset de device `POST /auth/device-reset`.

---

## 4. Como eles analisam o jogo (metodologia declarada + inferida)

**Declarado (`/tutorial` e FAQ):**
1. **Algoritmos numéricos especializados**, não LLM: "cada variável recebe um peso calculado na análise final".
2. **Análise 4 dias antes do apito**: *momento dos times, confronto direto, gols esperados (xG), variação das odds*.
3. **Um único modelo serve vários mercados**: "vários mercados, uma única análise" — 1X2, Mais/Menos gols, BTTS, combinações de Bet Builder, **escanteios, cartões, posse de bola**.
4. **Confiança 0–10 por palpite**; **≥ 9 = Banker** e vai para o Palpite do dia.
5. **Refino contínuo** ("modelos refinados sem parar"), cobertura "se há dados, há palpite", saída **antes do kickoff** e imutável depois.
6. **Só um palpite principal por jogo entra no histórico** ("um jogo, um palpite principal, fechado pelo placar final"), com **adiado/interrompido excluído** e **sem meio acerto**.

**Inferido do produto (o que o modelo deles obrigatoriamente calcula):**
- λ de gols por time → distribuição de placar (usada para `Placar exato` e `Placar do intervalo`);
- probabilidades para 1X2 / dupla chance / Over-Under (linhas 1.5/2.5/3.5) / BTTS / BTTS-condicionais (bet builder "1X & Menos de 5.5");
- **linha estatística por equipe** (xG, posse, finalizações, no gol, para fora, escanteios, amarelos, impedimentos, faltas) — é a "Estatísticas: previsto vs real";
- **probabilidade de gol por jogador** ("a partir dos gols que o modelo espera do time dele, das finalizações e gols dele no último ano e dos minutos que ele deve jogar" — texto deles), com pênaltis atribuídos ao batedor;
- **ajuste por disponibilidade**: valor de mercado do elenco disponível (85% × 92% no exemplo) e "titulares habituais 9/11";
- **detecção de zebra** (vitórias/derrotas inesperadas) a partir de odds prévias;
- **movimento de odd** por seleção (setas) e **filtro "apenas odds em queda"** no Bet Builder — ou seja, eles tratam **line movement** como sinal.

O que eles **não** entregam como número: probabilidades explícitas por mercado (só pick + confiança), EV/valor esperado, odd justa/de-vig, odd de fechamento/CLV, stake/Kelly. **Nada disso aparece no produto público deles — é onde o nosso projeto é mais forte.**

---

## 5. Stack e endpoints internos descobertos (o "por dentro")

| Item | Achado |
|---|---|
| Stack web | **Laravel + Vite**, SSR puro (HTML completo, sem SPA), Tailwind com classes próprias (`nt-*`, `tb-*`, `am-*`, `md-*`, `pg-*`, `bb-*`) |
| CDN | `cdn.nerdytips.com` (escudos `logos/<id>.webp?width=48`, bandeiras, logo) |
| Bundle | `/build/assets/app-*.js` (~209 KB) + CSS por página (`page-allmatches-*.css`) |
| **Sem API pública de palpites** | os palpites vêm no HTML; só existe JSON para **estado/placar** |
| JSON 1 | `GET /free-tips/live` → `{ok, matches:{id:{status,elapsed,gh,ga,bv,rh,ra,v,uv,uo,bt,btv}}}` (board de 6 grátis: gols casa/fora, resultado do best tip `v`, do O/U `uv`+`uo`, BTTS `bt`/`btv`) |
| JSON 2 | `GET /all-matches/live?d=<0..3>` → mesmo shape para todas as partidas do dia (placar/minuto/estado) |
| JSON 3 | `GET /predictions/live?ids=1,2,3` (batch, até ~40 ids) e `GET /match-live/<id>` (individual) |
| JSON 4 | `GET /bet-of-the-day/live?ids=` (estado + resultado dos bankers) |
| JSON 5 | `GET /league-live?ids=` (estado das ligas) |
| JSON 6 | `POST /favorites/team-sync`, `POST /favorites/state` (favoritos server-side) |
| JSON 7 | `POST /auth/token`, `POST /auth/availability`, `POST /auth/device-reset`, `POST /account/*`, `POST /account/odds` |
| JSON 8 | `POST /hitandwin/submit` (bilhete de 10 jogos) |
| JSON 9 | `POST /bet-builder/generate` (**assinante apenas** — retorna `subscription_required` mesmo autenticado no plano free) |
| JSON 10 | `GET /geo/langs` (detecção de idioma por geo), `GET /odds-format` |
| Headers | exigem `X-Requested-With: XMLHttpRequest` (alguns aceitam `fetch`); UA mobile-Chrome é aceito; Cloudflare não bloqueou nenhuma página pública |
| PWA | `manifest` com `display: standalone`, `start_url: /`, `prefer_related_applications: true` apontando para Play/App Store |
| Tema/estado | `nt_fav_*` (favoritos), formato de odds, tema claro/escuro, `nt-ipad` (detecção iOS) |

**Se o objetivo fosse coletar dado deles em escala**, o caminho barato é o HTML do board + os 5 endpoints de live (que dão placar/minuto/estado sem custo de render).

---

## 6. Versão mobile (Android) — o que a engenharia reversa mostrou

APK: `find.yourbets.NerdyTips` **v1.8.4 (code 67)**, `minSdk 29`, `targetSdk 36`, XAPK com split `config.en` + `config.mdpi`, **um único `classes.dex` de 2 MB e nenhuma lib nativa**.

| Componente | Evidência | Conclusão |
|---|---|---|
| `MainActivity` (WebView) carrega `https://nerdytips.com/all-matches` e `https://nerdytips.com/` | strings do dex | **O app é um WebView wrapper** — o produto mobile é a mesma web app |
| `DetailsWebViewActivity` | dex | detalhe de jogo abre em outra WebView (link interno interceptado) |
| Deep links `https://nerdytips.com` e `https://www.nerdytips.com` com `autoVerify` | AndroidManifest | abrir link do time/jogo no app em vez do navegador |
| `FirebaseMessagingService` + `FirebaseMessageReceiver` + `POST_NOTIFICATIONS` | manifest/dex | **push FCM nativo** (o único ganho real sobre a web) |
| `com.google.android.play:review` + strings "Você recomendaria o NerdyTips?" em ~25 idiomas | dex | **In-App Review** pedindo nota na loja |
| Firebase Crashlytics / Sessions / datatransport | dex | observabilidade |
| `androidx.profileinstaller`, `baseline.prof` | manifest | otimização de startup |
| `addJavascriptInterface` presente | dex | há bridge JS↔nativo (não usada para features de aposta) |

**Funcionalidades exclusivas do app: praticamente nenhuma.** Não há offline, não há widget, não há biometria, não há push tópico por liga/time além do que o servidor já manda, não há tela nativa. O que existe a mais que a web: (a) push de notificação com ícone de app, (b) prompt de avaliação na loja, (c) deep links, (d) presença na Play Store como canal de aquisição.
O site reforça isso com `prefer_related_applications: true` e banner "Get it on Google Play".
→ **Para o nosso projeto, "app mobile" pode ser resolvido por PWA + FCM** (que já temos: `manifest.json`, `sw.js`, `firebase-messaging-sw.js`, três caminhos de push).

---

## 7. Monetização, funil e SEO (o que sustenta o produto)

- **Freemium com paywall soft**: 6 palpites grátis/dia no topo, resto visível com valores mascarados (`•••••`, "Desbloquear palpite"), Bankers/Bilhete do dia travados, "Liberar todos os palpites" em toda lista bloqueada.
- **3 planos + vitalício**, Stripe + PayPal + Google Pay, cupom, garantia de 3 dias — e uma tabela comparativa de recursos na página de preços.
- **Ganchos de retenção**: Palpite do dia, Bilhete do dia, **Hit&Win** (vício/engajamento diário com prêmio de assinatura vitalícia), e-mail/newsletter (`/subscribe`).
- **SEO em escala**: 30 locales × (board + 833 ligas + times + "placar exato" + "mais de 2.5" + glossário) — dezenas de milhares de URLs, cada linha do board com `sr-only` descritivo. Tudo SSR (nada de conteúdo só em JS).
- **Prova social e link building**: `/recomendado` (sites parceiros), `/sobre-nos`, `/contato`.

---

## 8. O que o nosso projeto JÁ tem (auditoria da nossa base)

Stack: Next.js 16 (App Router, server components) + Drizzle/Postgres + Tailwind 4 + Recharts, PT-BR, mobile-first com shell de 4 abas. **50 páginas, 88 rotas de API.**

### 8.1 Dados e motores
| Camada | O que temos |
|---|---|
| Fornecedores | **ESPN** (base, grátis), **Sportmonks** (xG real), **Football-Data.org**, **Bzzoiro**, **API-Football** (odds de fixture, xG oficial por time, props), TheSportsDB (fotos), 5Dollar/GOAL/Zafronix/Striker (isolados) — com **cascatas explícitas** e "nunca inventar dado" |
| Modelo principal (`lib/model.ts`, `opportunitiesEngine.ts`) | Poisson + **Dixon-Coles (ρ −0,06)**, blend gols↔xG 50/50, força relativa com **shrinkage à média da liga**, mando/fora (1,18/0,92), ajuste H2H limitado a [0,85–1,10], grade 0–8 de placar, mercados 1X2/OU 0.5–3.5/BTTS/CS/limpeza de baliza, **cartões e escanteios** por Poisson |
| Valor (`valueBet.ts`) | **de-vig proporcional por mercado**, odd justa, **EV%**, filtros `p≥0,65`, `1,45≤odd≤2,5`, **Kelly meio com teto 5%**, **TRUST 0–10** (45% prob / 35% EV / 20% amostra), faixa de risco (favorito/valor/bomba) |
| Odds | **âncora exclusiva Pinnacle** (`hub_bookmaker_odd`) — "se a Pinnacle não cotou, não há EV" |
| Track record | `value_bet_history` com **CLV abertura×fechamento**, `motivo` congelado, liquidação por placar, **Wilson CI por liga×mercado**, Brier de referência, ROI em unidades, faixas de odd |
| Segundo motor (Hub) | força com shrinkage k=6, DC ρ −0,11, **confiança 38–96**, `maxPlayableOdds`, hot pick ≥12%, fator de escalação por produção/90, avaliação xG (hit/near/miss), **arbitragem**, outliers de odd, watchlist |
| Live | `winProb` (λ restante + pressão), momentum APPM (FIRE/BALL), 11 tipos de alerta, watcher 1×/min |
| Props/duelos | motor de props por Poisson com janelas 3/5/10, H2H 30%, **duelos jogador-vs-jogador**, screener de props, radar |
| Freemium | trial 24h por device/IP, **cota diária de análises** (`analyses_opened`), `TipsGate`/`VipLock`/`PaywallCard`, Stripe (checkout/portal/webhook) **dormente** |

### 8.2 Telas (resumo)
Board `/jogos` + `/ao-vivo` + `/favoritos`; hub `/hub`, `/hub/[id]`, `/hub/liga/[id]`, `/hub/classificacao`; `/jogos/[id]` com **16 abas** (oportunidades, mercados, combo, pré-live, live, H2H, H2H real, jogadores, props, estatísticas, tendências, cantos & cartões, IA analista, formações, classificação, Money); `/palpites`+`/palpites/[liga]` (SEO, 12 ligas), `/palpites-ia`, `/money-tips`, `/ev`, `/edge`(+`/edge/duelos`), `/detector`, `/screener`, `/forebet`, `/validador` (backtest), `/desempenho` (track record), `/rankings`, `/arbitros`(+dossiê), `/times`(+perfil), `/jogadores` (comparador de 4), `/ligas`, `/noticias`, `/config` (11 alertas, 3 caminhos de push), `/admin`, `/planos`, legais, e os **5 mirrors** (`/apitou`, `/kingstats`, `/gameread`, `/nerdytips`, `/supertips`).

### 8.3 O nosso mirror do NerdyTips (estado atual)
- Arquivos: `src/lib/nerdytips/fonte.ts` (916 linhas), `store.ts` (cache 15 min + tabela `nerdytips_cache` + fallback `stale`), `components/nerdytips/*` (5 abas), `app/nerdytips/page.tsx`, 5 rotas `/api/nerdytips/*`.
- Páginas raspadas: `/`, `/all-matches`, `/correct-score-predictions-today`, `/bet-of-the-day`, `/bet-builder` (só o bilhete grátis), `/progress`, `/match-details/<id>`.
- **Verifiquei agora que os seletores continuam válidos** (`data-match`, `nt-nm-x`, `tb-mcell`, `tbm-besttip`, `Odd for Home Win`, `tb-trust`, `md-pcard`, `md-best__tip`, `md-conf__val`, `pg-kpi`, `pg-mt__v`, `data-botd-tab`, `data-bb-free-slip`) — as URLs `.com` em inglês seguem 200. Ou seja: **o mirror não está quebrado**, mas está **defasado em cobertura**.

---

## 9. Comparativo funcional — NerdyTips × nosso projeto

Legenda: ✅ igual/equivalente · 🟡 parcial (temos a peça, falta a experiência) · ❌ não temos · 🟢 **temos melhor**

### 9.1 Board e navegação
| Funcionalidade | NerdyTips | Nós | Status |
|---|---|---|---|
| Board do dia agrupado por liga | sim, accordion + contador | sim (`GamesBoard` por liga) | ✅ |
| Date rail D−3…D+3 | sim, com "Ontem/Hoje/Amanhã" | `DateStrip7` | ✅ |
| Filtros-KPI clicáveis (Palpites/Próximos/Live/Acertos) | sim (4 contadores) | filtros de status + contadores no `/ao-vivo` | 🟡 (falta "Acertos" do dia como filtro) |
| Busca global no header | sim + `data-q` por linha (filtro local instantâneo) | `BuscaGlobal` (Ctrl/⌘K) + `/api/search` | ✅ |
| Busca/filtro **client-side dentro do board** | sim (sem rede, com sinônimos PT/EN) | ❌ (filtra por liga/data na URL, não por texto no board) | ❌ |
| Odds 1X2 na linha + **movimento (semana)** | sim, setas ▴/▾ e destaque de favorito | temos abertura/fechamento no banco (CLV), mas **não exibimos seta por seleção** | 🟡 |
| Barra de confiança visual por pick | sim (`--pct`) | sim (`ConfBar`, TRUST) | ✅ |
| Selo de resultado por pick (won/lost/void) | sim, inline | sim, mas em telas de histórico (`/desempenho`, mirrors) | 🟡 (não no board do dia) |
| Atualização live do board (polling JSON) | sim (`/all-matches/live`) | sim (`/api/live-box`, cron 1×/min) | ✅ |
| Modo compacto mobile (colunas reduzidas) | sim (`am-*`) | layout responsivo próprio | ✅ |
| Glossário de palpites em modal | sim (botão `i`) | `/metodologia` (página separada) | 🟡 |
| **Formato de odds (Decimal/American/Fractional)** + conversor | sim, global + página própria | ❌ | ❌ |
| 6 palpites grátis/dia no topo (paywall soft) | sim | ❌ (temos cota/trial, mas nenhum board "grátis de hoje") | ❌ |
| "Você também pode gostar" no fim da página | sim | parcial (destaques do dia) | 🟡 |

### 9.2 Página de partida
| Funcionalidade | NerdyTips | Nós | Status |
|---|---|---|---|
| Palpite principal + confiança | sim | sim (`Oportunidades`, TRUST) | ✅ |
| Pick por mercado (1X2 / O-U / BTTS) com confiança própria | sim | sim (16 abas em `/jogos/[id]`, `/hub/[id]`) | ✅ |
| Placar exato previsto | sim | sim (top-6 Poisson, `forebet`) | ✅ |
| **Placar do intervalo** | sim | ❌ | ❌ |
| **Combo de Bet Builder do jogo** ("1X & Menos de 5.5") | sim | 🟡 temos `/api/combos/build` (3 combos), mas **não é 1 card do jogo** nem combo intra-jogo | 🟡 |
| **Estatística prevista por time** (xG, posse, finalizações, no gol, escanteios, cartões, impedimentos, faltas) + **previsto vs real** | sim, tabela completa | 🟡 prevemos λ/xG/cartões/escanteios como mercados; **não publicamos a linha estatística prevista por time** | 🟡 |
| Média estatística por jogo (12 métricas incl. passes) | sim | 🟡 boas médias de gols/cartões/escanteios; **sem passes** | 🟡 |
| Forma últimos 10 com Over 1.5/2.5/3.5/BTTS contados | sim | 🟡 `FormDots` + hit-rates do screener | 🟡 |
| **Vitórias/derrotas inesperadas (zebra)** | sim | ❌ | ❌ |
| H2H: totais + gols/jogo + %BTTS + %Over + lista | sim | sim (`H2HTab`, `h2hEngine`) | ✅ |
| Jogos recentes com filtros Casa/Fora × Tempo inteiro/1º tempo | sim | 🟡 sequências e histórico existem; **filtro de 1º tempo não** | 🟡 |
| Classificação com zonas | sim | sim (`TabelaClassificacao`, `LegendaZonas`) | ✅ |
| **Escalação provável vs oficial + acerto do esquema** | sim | 🟡 `hub_lineup` (provável/confirmada) atrás de `VipLock`, sem "esquema acertado" | 🟡 |
| **Chance de marcar por jogador (%) + faixas de cor + pênalti** | sim | ❌ (temos props de finalização/gol por histórico, não probabilidade no XI) | ❌ |
| **Valor de mercado por jogador (Transfermarkt)** | sim | ❌ | ❌ |
| **Valor de mercado do elenco + % disponível + classificação de desfalque** | sim | 🟡 `hub_lineup` tem `sidelined`; sem valores | ❌ |
| "Titulares habituais 9/11" | sim | ❌ | ❌ |
| Prévia em texto (LLM) | sim, longa | sim (`gerarRelatorio` em `/hub/[id]`) — **mais curta** | 🟡 |
| Timeline de gols com assistência | sim | sim (`Momentum`, `extrairLances`) | ✅ |
| **Árbitro na página do jogo** | ❌ (não tem) | ✅ **temos** (`/arbitros`, dossiê, médias) | 🟢 |
| **Odds de várias casas + melhor preço** | ❌ (só odd de referência) | ✅ `OddsMultiCasa`, `hub_bookmaker_odd` | 🟢 |
| **EV, odd justa, de-vig, stake, CLV** | ❌ | ✅ | 🟢 |

### 9.3 Prova, histórico e confiança
| Funcionalidade | NerdyTips | Nós | Status |
|---|---|---|---|
| Página pública de desempenho | sim (`/progresso`), **sem login** | sim (`/desempenho`), sem login | ✅ |
| Métricas: acerto geral, amostra, odd média | sim (299k/66,7%/1,48) | sim (`faixasDeOdd`, ROI em unidades, Brier) | ✅ |
| **Tier "Banker" (conf ≥9) com histórico próprio** | sim (73,9% de 2.022) | 🟡 temos `TRUST ≥8 = Excelente`, mas **não há página "Bankers" nem acerto segmentado por faixa de confiança** | 🟡 |
| Gráfico mensal 12 meses + forma recente 14 dias | sim | 🟡 temos período 7/30/90, sem gráfico de tendência mensal "tier vs geral" | 🟡 |
| Tabela mês a mês **com a amostra ao lado** | sim | 🟡 temos agregados por período/liga/mercado | 🟡 |
| **Download público CSV + XLSX (sem cadastro)** | sim (2 arquivos, 5 colunas/jogo-a-jogo) | ❌ (só export CSV na tela de oportunidades) | ❌ |
| **Acerto por faixa de confiança (calibração)** | parcial (Bankers vs Geral) | 🟡 temos Wilson CI por liga×mercado e Brier, **mas não calibração por bucket de probabilidade** | 🟡 |
| Marcação de pick imutável + "motivo congelado" | sim (texto na FAQ) | ✅ **`motivo` jsonb congelado, ledger imutável** | 🟢 |
| Explicação de adiado/cancelado | sim | sim (`anulada`, `lib/motivoPick`) | ✅ |
| CLV / closing line | ❌ | ✅ | 🟢 |
| Backtest com banca/ROI | ❌ | ✅ (`/validador`) | 🟢 |
| Acerto **por time** (156 jogos, 70,5%) | sim (`/time/...`) | ❌ (temos por liga×mercado) | ❌ |
| Acerto **por liga** + distribuição do campeonato | sim | 🟡 temos competência por liga (Wilson) mas não a página pública | 🟡 |

### 9.4 Retenção, gamificação e monetização
| Funcionalidade | NerdyTips | Nós | Status |
|---|---|---|---|
| Palpite do dia (bankers destacados) | sim | ✅ `/money-tips` (pick do dia, melhores do dia) | ✅ |
| **Bilhete do dia (múltipla pronta, 1/dia)** | sim | 🟡 `/supertips/palpites` + `combos/build`, sem "bilhete do dia" fixo | 🟡 |
| **Bet Builder com odd-alvo, mercados, odd mín/máx, confiança mín., janela e anti-correlação** | sim (odd-alvo até 150) | 🟡 `comboBuilder` monta 3 combos por **jogo**; não há gerador global multi-jogo configurável | 🟡 |
| **Hit&Win (10 jogos/dia, prêmio assinatura vitalícia)** | sim | ❌ | ❌ |
| **Limite de bilhetes/dia por plano** | sim (1/2/3/4) | ❌ (cota é de análises) | ❌ |
| Planos pagos com Stripe ativos | sim (4 tiers) | 🟡 todo o código existe, **`/planos` diz "sem assinatura por enquanto"** | 🟡 |
| Paywall "soft" (valores mascarados `•••••`) | sim | 🟡 `VipLock` (blur) + `PaywallCard`, sem máscara `•••••` | 🟡 |
| Trial com antiabuso por device/IP | ❌ (não há trial; grátis é permanente e limitado) | ✅ 24h por device+IP, `trial_ips` | 🟢 |
| Cota diária de análises | ❌ (o limite é "6 grátis/dia") | ✅ `analyses_opened` + `quota` | 🟢 |
| Favoritos de times/ligas | sim (local + sync servidor) | ✅ `gs_favs` + `/api/favorites` + `FavStar` | ✅ |
| Alertas de jogo (gols, cartões, cantos…) | ❌ (só push de pick/dia, não alerta por time) | ✅ 11 flags por usuário/time/jogo | 🟢 |
| Push app | sim (FCM nativo) | ✅ FCM HTTP v1 + OneSignal + Web-Push VAPID | ✅ |
| Avaliação in-app | sim | ❌ | ❌ |
| Comentários/votos/likes sociais | ❌ | ✅ `tip_votes`, `tip_comments`, `tip_likes`, ChatFab | 🟢 |
| Bilhete/betslip persistente | ❌ (não há bilhete de usuário) | ✅ `BetSlipContext` + `BetSlipDock` | 🟢 |

### 9.5 SEO, i18n e alcance
| Funcionalidade | NerdyTips | Nós | Status |
|---|---|---|---|
| Páginas SEO por liga | **833** | **12** (`SEO_LIGAS`) + `/hub/liga/[id]` | ❌ (breadth) |
| Páginas SEO por time | milhares | ❌ (só `/times/[id]` no app) | ❌ |
| Páginas por mercado ("placar exato hoje", "mais de 2.5 hoje") | sim (2+) | ❌ | ❌ |
| **i18n / URLs localizadas / hreflang** | **30 locales** | ❌ PT-BR apenas | ❌ |
| Glossário + conversor de odds + tutorial de metodologia | sim (3 páginas) | 🟡 `/metodologia` só | 🟡 |
| Texto descritivo rastreável em cada linha (a11y/SEO) | sim (`sr-only`) | 🟡 parcial | 🟡 |
| Agrupamento por país | sim (143 países) | 🟡 liga→país via `mainLeagues` | 🟡 |
| Cobertura de ligas | 833 | ~26 (ESPN) + cascata Hub | ❌ |
| PWA instalável | sim | ✅ | ✅ |
| Sitemap/robots/schema | sim (+30 locales) | ✅ `sitemap.ts`, `robots.ts`, `seo-check` | ✅ |

---

## 10. Lista de lacunas priorizada (para você decidir o que autorizar)

### P0 — maior impacto por esforço (a camada de confiança que o usuário "vê")
1. **Página pública `/bankers`** (confiança ≥ 9): lista do dia + histórico próprio + acerto por faixa de confiança (0–6 / 6–7 / 7–8 / 8–9 / ≥9). *Base já existe:* `value_bet_history` + `calcularTrustScore`. Falta a agregação por bucket e a tela.
2. **Download público do histórico** (CSV diário + CSV jogo-a-jogo, sem login) a partir de `value_bet_history`. *Base:* `lib/csv.ts` já existe.
3. **"Palpites grátis de hoje" no board** (top 6 destacados, resto com valores mascarados `•••••`) — transforma o board atual em funil de assinatura.
4. **Linha estatística prevista por time** (posse, finalizações, no gol, para fora, escanteios, cartões, impedimentos, faltas) + comparativo **previsto × real** na página do jogo. *Base:* o `runModel` já gera λ, cartões e escanteios; falta derivar/armazenar a linha e a UI.
5. **Chance de marcar por jogador na escalação** (%) com faixas de cor + batedor de pênalti + "titulares habituais X/11". *Base:* `hub_lineup_player`, `hub_player_stat`, `playerPropsEngine` (Poisson por jogador).

### P1 — produto/retenção
6. **Bet Builder multi-jogo com odd-alvo** (odd alvo, nº de jogos, mercados, odd mín/máx, confiança mínima, janela, "só odds em queda", anti-correlação). *Base:* `comboBuilder`, `oddsPinnacle`, `forward` — é reescrever a função para escopo global e um configurador de UI.
7. **Hit&Win** (10 jogos/dia, 1 bilhete/dia, prêmio) + limite de bilhetes por plano. *Base:* tabelas `tickets`, `users.plan`.
8. **Placar do intervalo previsto** e **combo intra-jogo** (ex.: "1X & Menos de 5.5") na página do jogo. *Base:* grade de placar já existe.
9. **Aba "Forma" com zebra**: vitórias/derrotas inesperadas (probabilidade implícita da odd × resultado) e contagem de Over/BTTS nos últimos 10.
10. **Acerto por time e por liga em páginas públicas** (nossa `competenciaPorLigaMercado` já calcula Wilson; falta a página).
11. **Formato de odds (EU/GB/US) global + `/conversor-de-odds`**.
12. **Ativar planos/Stripe** (`/planos` hoje diz "sem assinatura"), com paywall soft e garantia.

### P2 — alcance e polimento
13. **i18n** (começar por EN + ES com slugs localizados e hreflang).
14. **Páginas SEO por time** e por mercado ("placar exato hoje", "mais de 2.5 hoje"), reaproveitando `/palpites/[liga]`.
15. **Filtro de texto client-side no board** (com sinônimos PT/EN, sem rede).
16. **Setas de movimento de odd por seleção** no board (temos abertura/fechamento no banco para CLV).
17. **Glossário de mercados** em modal no board + `/glossario`.
18. **Avaliação in-app** (se publicarmos app) e deep links.
19. **Upgrade do mirror NerdyTips** para o que ficou de fora: abas de partida (escalações, estatística prevista, prévia), páginas de time/liga, `Placar do intervalo`, e os endpoints `/all-matches/live` + `/predictions/live` (hoje o mirror só lê o board e o detalhe) — se você quiser manter o mirror como fonte de referência.

---

## 11. Onde já somos melhores (não copiar, manter)

- **Valor esperado e preço justo**: de-vig por mercado, odd justa, EV%, `maxPlayableOdds`. Eles não expõem nem calculam para o usuário.
- **CLV de abertura × fechamento** e ledger imutável com motivo congelado — é o que separa "acerto" de "habilidade".
- **Odds ancoradas exclusivamente na Pinnacle** ("sem âncora, sem EV") — disciplina anti-alucinação.
- **Comparação de odds entre casas** (`hub_bookmaker_odd`, melhor preço, lucro potencial).
- **Árbitros** com dossiê estatístico (eles não mostram árbitro em nenhum lugar).
- **Alertas granulares** (11 tipos por time/jogo) — eles só têm push genérico.
- **Backtest com banca** (`/validador`), competência por liga×mercado com intervalo de confiança, Brier.
- **Trial antiabuso + cota de análises** — modelo de monetização mais saudável que "6 grátis/dia".
- **Screener/detector/duelos/props** e a camada social (votos/comentários/betslip).

---

## 12. Riscos e cuidados (antes de qualquer implementação)

1. **Direito autoral / ToS**: copiar textos (prévia, glossário, FAQ) ou o dataset deles é risco jurídico. O mirror atual (`/nerdytips`) já é zona cinzenta: scrape de HTML + republicação de números. Recomendo tratar NerdyTips como **referência de produto**, não como fonte de conteúdo nem de copy.
2. **Não copiar o modelo "Banker ≥ 9" sem calibrar**: se publicarmos um tier de confiança, ele precisa ter histórico próprio e imutável — senão repetimos o pecado que eles evitam (métrica que não fecha com a origem).
3. **Valor de mercado do elenco** depende de dados de Transfermarkt (sem API pública oficial) — alternativa: usar valor do provedor de dados ou omitir.
4. **Breadth de 833 ligas** é caro em fornecedor; nosso diferencial é profundidade, não amplitude. Escolher entre "mais ligas" e "mais prova".
5. **Os números deles são auto-reportados**: 66,7%/73,9% não são auditáveis por terceiros, só pelo CSV que eles mesmos publicam. Não usar como benchmark de accuracy do nosso modelo.

---

## 13. Recomendação de sequência (se você autorizar)

**Fase 1 (2–3 dias de trabalho, só produto sobre o que já existe):** itens P0 1, 2, 3 (Bankers + downloads + board freemium).
**Fase 2 (modelo → UI):** P0 4 e 5 (linha estatística prevista + chance de gol por jogador nas escalações).
**Fase 3 (retenção):** P1 6, 7, 9 (Bet Builder global, Hit&Win, aba Forma com zebra).
**Fase 4 (alcance):** P2 13/14 (i18n + páginas por time/mercado) só depois de decidir se vamos atrás de tráfego orgânico.

Nenhuma linha de código, schema ou configuração foi alterada nesta rodada. Os artefatos brutos de coleta (HTML, bundle JS, APK, textos extraídos) estão em `.rea_nerdytips/` caso você queira conferir qualquer afirmação deste relatório.
