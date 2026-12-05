# GreenScorer (`greenscorer.com.br`) — recon competitivo vs. nosso GreenScore

> Análise de inteligência competitiva feita em **2026-12-05**, só com fontes públicas.
> Método: Web-Check (stack/DNS/headers/TLS) + Obscura/CDP (navegação e captura de rede)
> + `curl` nas páginas públicas + revisão de lojas/Reclame Aqui.
> Complementa (não substitui) o recon de bundle em [`docs/RELATORIO_GREENSCORER.md`](../../docs/RELATORIO_GREENSCORER.md).
> **Nada aqui foi copiado** — é mapa de produto e de posicionamento.

---

## 0. Resumo executivo

1. **Eles são uma ferramenta de estatística, não um motor preditivo.** O núcleo é
   frequência dos últimos 10 jogos por métrica + uma camada Poisson simples para
   over/under. A "IA" que eles anunciam entrega **3 destaques por jogo** (seleção de
   leitura), não probabilidade calibrada.
2. **Zero prova de resultado.** Não existe track record, ROI, CLV ou taxa de acerto em
   lugar nenhum do site — verificado: nenhuma menção a "acerto", "assertividade" ou
   "ROI" nas páginas públicas. Eles também **não prometem** taxa de acerto; são
   cuidadosos no marketing (é isso que torna a comparação honesta).
3. **Produto fechado por login.** Todas as APIs são `POST` + sessão Clerk; sem sessão,
   `401`. Não há JSON público. O SEO deles é 8 URLs institucionais — o valor está
   dentro do app, invisível para o Google.
4. **Monetização opaca e fora da loja.** "3 dias grátis sem cartão", depois assinatura
   cujo **preço não é público** (o link "Preços" do rodapé é `href="#"`, `/precos` dá
   404); a cobrança corre em processador de infoproduto (Kirvano), o que é a origem da
   principal reclamação pública deles.
5. **Onde nós ganhamos é exatamente onde eles são frágeis:** a conta aberta (EV da
   Pinnacle, Dixon-Coles, CLV, track record público) contra uma caixa-preta que mostra
   frequência e chama de análise.

---

## 1. Reconhecimento técnico (Web-Check)

| Item | Valor observado |
|---|---|
| IP / host | `216.198.79.195`, atrás de **Vercel** (`x-vercel-cache: HIT`, `x-vercel-id: iad1::…`) |
| CNAME | `green-scorer-analise-site.vercel.app` (site nasceu no domínio `.vercel.app`) |
| Framework | **Next.js App Router + RSC** (`vary: rsc, next-router-state-tree…`, `x-nextjs-prerender: 1`, `x-nextjs-stale-time: 300`) |
| Auth | **Clerk** em domínio próprio — `clerk.greenscorer.com.br`, `clerk-js@5.128.3`, headers `x-clerk-auth-status: signed-out` / `x-clerk-auth-reason: session-token-and-uat-missing` |
| Analytics | **GA4** `G-XKS08L1QGT` (via `googletagmanager.com/gtag/js`) |
| Dep. de CDN em runtime | `unpkg.com/cally@0.10.1` (calendário) — carregado da internet em produção, não bundleado |
| TLS | Let's Encrypt (`YR2`), RSA 2048, válido até 2027-02-13, SAN só `www` |
| WAF/CDN extra | **nenhum** (sem Cloudflare) → não foi preciso burlar desafio; CDP foi usado só para medir rede |
| DNS | `A` → Vercel; **sem `MX`, sem `TXT`, sem `NS` visíveis** → nenhuma infra de e-mail no domínio (suporte sai por Hotmail/Gmail na loja) |
| assets | `_next/static/css` + `sale-page/*` com **~7 MB de imagens** na home (webp/png/svg) |

**Headers de segurança:** presentes — `strict-transport-security`, `x-frame-options:
SAMEORIGIN`, `x-content-type-options: nosniff`, `x-xss-protection`, `referrer-policy`.
**Ausentes / frouxos:** **não há `Content-Security-Policy`** e a resposta HTML vem com
`access-control-allow-origin: *`. Para um site que carrega JS de `unpkg` em runtime e
guarda sessão Clerk, CSP ausente é superfície desnecessária.

**`/robots.txt`** (revela rotas que o sitemap esconde):

```
Disallow: /api/   /admin/   /mika   /bruxo   /tiktok
```

Ou seja: além do produto, eles mantêm **landings de afiliado por criador** (`/mika`,
`/bruxo`, `/tiktok`). É o canal de aquisição real deles.

**`/sitemap.xml`** — 8 URLs, todas institucionais: home, `/funcionalidades` (+3
subpáginas), `/login`, `/login/register`, `/privacy`, `/termos`. **Nenhuma página de
jogo, liga, time ou análise é indexável.** Todo o conteúdo de valor está atrás do login.

---

## 2. APIs e dados (Obscura/CDP)

Rede observada na home (`networkidle0`): só CSS/JS/fontes + `clerk.browser.js` +
`/v1/environment` + `/v1/client` + GA4 `collect`. **Nenhum XHR de dados de jogo** — a
home é página de venda pré-renderizada; o dado só existe depois do login.

Sondagem direta dos endpoints conhecidos (recon de bundle anterior):

| Endpoint | `GET` | `POST {}` sem sessão |
|---|---|---|
| `/api/auth/check-access` | 405 | **401** |
| `/api/user/role` | 405 | **401** |
| `/api/v2/games` | 405 | **401** |

Conclusão: **caixa-preta por construção** — os JSONs (`games`, `live-games`,
`match-stats`, `game-info`, `basket/*`, `tennis/*`) exigem sessão Clerk válida.
Sem conta (que exige **CPF** no registro), não há como capturar payload real.

**De onde vêm os dados** (do recon de bundle já documentado): **FotMob** e **Sportmonks**
(métricas estilo Opta), props de terceiros da **Chute Fantasy**. xG aparece no catálogo
como **métrica consultável** ("últimos 10 de xG"), e não como insumo de modelo — não há
nada no bundle que misture xG a uma função de probabilidade.

---

## 3. Como o modelo deles funciona (o que é verificável)

1. **Frequência histórica** — últimos 10 jogos de qualquer métrica, feito vs cedido,
   filtro casa/fora, linha editável, "% acima/abaixo", borda verde quando ≥ média.
2. **Poisson simples** — "probabilidades" de over/under a partir da **média combinada
   dos dois times**. Sem ajuste de placar baixo, sem peso por recência, sem blend de xG.
3. **"IA" = curadoria** — "Nossa IA cruza o histórico recente… e seleciona três
   destaques por partida" (texto deles). Seleção de leitura, não probabilidade.
4. **Escalação provável** — projetada quando a oficial não saiu, com lesionados/pendurados.
5. **Sem EV** — mostram odds de **casas** em props de time (faltas, impedimentos,
   desarmes, saques de linha) contra o histórico; não há odd de referência única nem
   cálculo de valor esperado.
6. **Sem prova de resultado** — nenhum ledger público, nenhum CLV, nenhum ROI.

---

## 4. Produto e funcionalidades visíveis

**Site (público):** home de venda, `/funcionalidades` (+ `modal-estatisticas`,
`analise-jogador`), `/login`, `/login/register` (e-mail, **CPF**, senha), `/privacy`,
`/termos`, e as landings de afiliado `/bruxo` (BruxoTips), `/mika`, `/tiktok`.

**Dentro do app:** modal de estatística única (primitivo central), análise de jogo em
abas (pré-jogo, ao vivo minuto a minuto, H2H, escalação — oficial ou "possível
GreenScorer", classificações, jogadores/ranking ao vivo, estatísticas, escanteios,
árbitro), análise de jogador (duas stats lado a lado, minutos, substituições, mando),
probabilidades por Poisson, "palpite do dia" curado no servidor, Top 10 diário, previsões
de Copa (bracket), favoritos + notificações, futebol/basquete/tênis (tênis entrou na
v8.0.0, out/2026).

**Marcado "Em breve" na própria página de funcionalidades:** Estatísticas do Time
(tabela completa), **Análise de Árbitros**, Avisos/Notificações, análise de basquete,
basquete ao vivo. *(Nós já temos `/arbitros` pronto.)*

**Escala:** Play `com.greenscorer.analise` · DIONCLY SYSTEMS · lançado jun/2025 ·
v8.0.0 (out/2026) · 10k+ instalações (estimativas de terceiros ~20k) · nota Play 4,4
(70) · iOS 4,8 (44 avaliações, **93% de 5★**) · MRR estimado por terceiros **< US$ 5k**.
Home declara "**+35 mil usuários ativos**" e "DESDE 2023".

---

## 5. Modelo de negócio

| Item | GreenScorer |
|---|---|
| Isca | **3 dias grátis**, sem cartão, liberado no app após criar conta (e-mail + **CPF**) |
| Preço | **não é público**: rodapé "Preços" aponta para `#`; `/precos`, `/planos`, `/assinar` → **404**; sitemap não tem página de preço |
| Cobrança | processador de infoproduto (**Kirvano**), fora das lojas — Play declara "no in-app purchases"; iOS declara "compras dentro do app" |
| Canal | **influencer funnel**: `/bruxo` ("A análise que o Bruxo usa", cupom 10%), `/mika` (Mika / OMikaTips, citado como autor na loja), `/tiktok` |
| ASO | a descrição do app captura a busca do **nosso** nome: *"Se você buscava o Greenscore e chegou até aqui, encontrou o app certo: GreenScorer."* |
| Suporte | e-mail pessoal (Hotmail/Gmail) na ficha das lojas, sem `MX` no domínio próprio |

---

## 6. Dores dos usuários — as 3 principais

**1. Renovação automática / cobrança não reconhecida (a #1).**
> "Fiz uma compra mensal do greenscorer e não iria mas renova e foi renovado e descontado
> do meu cartão de crédito" — Reclame Aqui, protocolo 223746933 (04/08/2025).
> A resposta da Kirvano confirma o desenho: "assinatura recorrente Mensal… renovado
> automaticamente no cartão utilizado na compra".
> <https://www.reclameaqui.com.br/kirvano-pagamentos/cobranca-indevida-de-renovacao-nao-autorizada-do-greenscorer_WVIUFdWaOK0srucw/>

**2. Preço e cancelamento opacos.** Não há preço público em nenhuma página; cancelar
depende de "Gerenciar assinatura" no painel da Kirvano (e, no Pix automático, também no
app do banco). O usuário só descobre o valor e as regras **depois** de se cadastrar.

**3. Falta de gerador de bilhetes / desdobramento.** Pedido explícito de usuário na
App Store:
> "Incluir essa função é uma função de montar os desdobramentos. Ia ser pika."
> — review "Função de gerador de bilhetes", 26/08/2026,
> <https://apps.apple.com/br/app/greenscorer-analise/id6744332689>

**Bônus verificável:** a ficha do Play declara "**Nenhum dado foi coletado**" em
Segurança dos dados, enquanto o próprio site pede **CPF** no cadastro. É discrepância
declaratória, não crime — mas é munição retórica sobre "quem trata seu dado com
seriedade" (usar com cuidado e sempre citando a ficha).

---

## 7. O que nós temos (verificado no código, 2026-12-05)

| Capacidade | Onde vive |
|---|---|
| Poisson **com ajuste Dixon-Coles** (`RHO = -0.06`) e blend gols/xG no λ | `src/lib/model.ts` |
| **EV ancorado só na Pinnacle** (sem fallback para casa pequena) | `src/lib/oddsPinnacle.ts` |
| **CLV** vs Pinnacle (abertura ÷ fechamento) | `src/lib/clv.ts` |
| **TRUST 0–10** + corte de Banker (≥ 9,0) | `src/lib/bankers.ts` |
| **"Confira a conta"** — odd → implícito → modelo → EV, refazível no papel | `src/lib/contaDoPick.ts` + `components/ConfiraAConta.tsx` |
| **Raio-X tático** multi-API (últimos 10, Ataque/Defesa/Disciplina, "Indisponível" ≠ `0`) | `src/lib/perfilConfronto.ts` |
| **Screener avançado** (frequência observada, janela 3/5/10, taxa mínima) | `src/lib/screener.ts`, `screenerProps.ts` |
| **Validador** de backtest (ledger liquidado, banca 100, stake 1) | `/validador` |
| **Combo IA** com EV e supressão em correlação | `src/lib/comboBuilder.ts` |
| **Track Record público** + Wilson / amostra pequena | `credibility.ts`, `trackRecord.ts` |
| **Árbitros** | `src/lib/arbitros.ts` + `/arbitros` |
| Volume | **97 rotas de API · 59 páginas · 71 suítes puras** (`tsc --noEmit` como gate) |

---

## 8. Tabela comparativa

| Dimensão | GreenScorer (eles) | GreenScore (nós) | Vantagem |
|---|---|---|---|
| Motor | Poisson sobre **média combinada**, sem ajuste | **Poisson + Dixon-Coles** (ρ = −0,06) com blend gols/xG no λ | **Nós** |
| Previsão | frequência + curadoria ("3 destaques") | probabilidade calibrada + EV | **Nós** |
| Odd de referência | odds de várias **casas**, informativas | **Pinnacle como âncora única** do EV, sem fallback | **Nós** |
| Valor esperado | **não existe** | EV por seleção, oculto quando não há odd Pinnacle | **Nós** |
| Transparência do número | caixa-preta: "nossa IA seleciona" | **"Confira a conta"** passo a passo, refazível no papel | **Nós** |
| Prova de resultado | **nenhuma** (sem ROI, sem track record) | **Track Record público** gravado antes do jogo + liquidação automática | **Nós** |
| Prova de preço (mercado) | ausente | **CLV vs Pinnacle** (abertura ÷ fechamento) | **Nós** |
| Confiança amostral | sem intervalo | **Wilson + aviso de amostra pequena + TRUST 0–10** | **Nós** |
| xG | métrica **consultável** ("últimos 10 de xG") | xG **dentro do λ**, com `xgCoverage` explícita e fallback para gols puros | **Nós** |
| Combos | pedido por usuário, não entregue | **Combo IA** com EV e correlação | **Nós** |
| Árbitros | "**Em breve**" | `/arbitros` pronto | **Nós** |
| SEO / aquisição orgânica | 8 URLs institucionais; análise atrás do login | **59 páginas indexáveis** (jogo, liga, jogador, metodologia) | **Nós** |
| Acesso sem cadastro | nada (login + CPF para tudo) | home pública + análises públicas | **Nós** |
| Preço | **não público**, cobrança recorrente via Kirvano | 24h completas + 1 análise grátis/dia, **sem cobrança** nesta fase | **Nós** |
| App nativo / loja | **Android + iOS** nativos, presença de loja, push nativo | **PWA + web push** | **Eles** |
| Amplitude de métricas | **100+** (estilo Opta), 3 esportes | subconjunto focado em futebol | **Eles** |
| Frescor dos dados | FotMob/Sportmonks, ao vivo minuto a minuto | ESPN + Sportmonks em cascata (mais enxuto) | **Eles** |
| Base declarada | "+35 mil usuários ativos" | sem número público | **Eles** |

**Leitura honesta:** eles ganham em **distribuição** (app nas lojas, base, amplitude de
métricas e velocidade de dado). Nós ganhamos em **método e honestidade verificável**.
Quem compra análise não compra 100 métricas — compra saber **se o número se sustenta**.

---

## 9. Estratégia de marketing — como tirar cliente deles

**Posicionamento em uma linha:**
> "O GreenScorer te mostra o que aconteceu. O GreenScore te mostra a conta do que vai
> acontecer — e publica se acertou."

1. **Página de comparação pública** (`/comparativo/greenscorer`): tabela da §8, com data
   e fonte em cada linha. É a busca que o cliente deles faz no Google quando hesita.
2. **Track Record como arma principal.** Eles não têm ledger público. Publicar o nosso
   com CLV e unidades é a única prova que um tipster não consegue copiar sem passar a
   ser honesto. CTA: "peça o histórico, não o print".
3. **Atacar a dor #1 sem citar nome:** "**Sem renovação automática. Sem cartão para
   testar. Sem CPF para olhar.**" — três objeções reais deles, resolvidas na headline.
4. **Entregar o que o usuário deles pediu na loja:** combo/desdobramento. O **Combo IA**
   como isca gratuita ("monte sua múltipla com EV — de graça") captura exatamente quem
   pediu "gerador de bilhetes" na review.
5. **Guerra de SEO que eles não podem travar:** eles têm 8 páginas e um sitemap sem
   análise. Nós publicamos página por jogo/liga/jogador. Cada "estatísticas [time] x
   [time]", "palpite [liga]" é uma porta que eles não têm.
6. **Defender a marca.** A ficha do app deles captura a busca "Greenscore". Ações:
   registrar a marca no INPI (classes 9/41/42), garantir @greenscore nas redes, e
   manter uma página oficial que apareça antes nas buscas pelo nosso nome.
7. **Replicar o canal que funciona:** eles crescem por **influencer funnel** (`/bruxo`,
   `/mika`), não por anúncio. Um criador com cupom rastreável e landing própria repete
   o motor de aquisição deles — com a vantagem de podermos mostrar CLV no perfil.
8. **Tom e conformidade:** 18+, sem promessa de lucro, com o mesmo aviso do Ministério
   da Fazenda que eles usam. Comparação sempre **factual, datada e verificável** (CONAR:
   comparação não pode ser depreciativa nem sem base) — por isso a §8 cita arquivo/código
   e a §6 cita URL.

---

## 10. O que NÃO foi verificado (limites desta análise)

- **Interior do app e JSONs reais:** exigem conta Clerk + CPF. Os endpoints devolveram
  `401`; não houve cadastro, então não há payload capturado.
- **Preço real da assinatura:** não é público em nenhuma rota; não foi possível medir
  sem criar conta e chegar ao checkout da Kirvano.
- **APK:** não foi baixado nem analisado nesta rodada (o `.xapk` do repositório é de
  outro alvo, Sports+Alert).
- **Métricas de terceiros** (instalações, MRR): são estimativas de Peekly/AppBrain/
  PlayStore Radar, não números oficiais.
- **Reviews negativas em volume:** a base pública é pequena (70 no Play, 44 no iOS) e
  a busca retornou uma reclamação específica na Reclame Aqui; as 3 dores acima são as
  mais sustentadas por evidência, não um ranking estatístico.

---

*Fim do recon. Atualizar a §8 se qualquer um dos lados mudar de motor ou de preço.*
