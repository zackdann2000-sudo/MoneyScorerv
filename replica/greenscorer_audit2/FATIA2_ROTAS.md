# GreenScorer Analyse — Fatia 2: Sondagem de Rotas Públicas

Data: sondagem feita sem token, `curl` com `--max-time` curto. Nenhum loop pesado.

Host canônico (correção sobre o pedido): **`https://greenscorerappserver.fly.dev`** — o pedido dizia
`greenscorerappserve.fly.dev` (faltando o `r`), que não resolve. O host correto vem da Fatia 1.

## 1. Resultado das 5 rotas pedidas

| Rota | Status | Corpo |
|---|---|---|
| `GET /api/spv2/daily-player-props` | **401** | `{"message":"Token não fornecido"}` |
| `GET /api/spv2/daily-team-props` | **401** | idem |
| `GET /api/spv2/h2h` | **401** | idem |
| `GET /api/spv2/match-stats` | **401** | idem |
| `GET /api/spv2/bruxotips/candidates` | **401** | idem |

**Nenhuma rota pública. Todas as 5 são "protegidas" (exigem Bearer).** Nada de JSON capturado,
portanto sem estrutura de dados para mapear nesta fatia.

## 2. Teste de borda — a auth é global?

Sondagem extra (6 requisições) para saber se existe *qualquer* rota aberta:

| Rota | Status |
|---|---|
| `GET /api/spv2/rota-que-nao-existe-xyz` | **401** |
| `GET /api/spv2/news` | 401 |
| `GET /api/spv2/games` | 401 |
| `GET /api/spv2/competitions/popularTournaments` | 401 |
| `GET /api/spv2/category-flag` | 401 |
| `GET /api/health` | 401 |
| `GET /health` | 404 (`Cannot GET /health`, HTML padrão) |
| `GET /` | 200 |

**Conclusão:** o middleware de auth roda **antes do roteador** em todo o prefixo `/api`. Rota
inexistente também devolve 401 — ou seja, **não há superfície pública a enumerar** nesse host.
Não é possível descobrir quais rotas existem por 404, e não há sentido em continuar sondando
rotas anônimas.

## 3. Stack e higiene observadas nos headers

- Node/Express atrás do proxy do Fly.io (`HTTP/2`, `etag` W/"...", `vary: Origin`).
- CSP-ish headers presentes: `cross-origin-opener-policy: same-origin`,
  `strict-transport-security: max-age=31536000; includeSubDomains`, `x-content-type-options`,
  `x-frame-options: SAMEORIGIN`, `referrer-policy: no-referrer`.
- **Rate limit: `ratelimit-limit: 2000` por janela de 60s** (`ratelimit-policy: 2000;w=60`),
  com `ratelimit-remaining`/`ratelimit-reset` expostos. Relevante: qualquer sondagem com Bearer
  deve ficar bem abaixo disso, senão vira bloqueio.
- `vary: Origin` em todas as respostas → há CORS configurado com origem dinâmica.
- `OPTIONS` devolve **204** sem `access-control-allow-origin` na resposta a um preflight sem
  `Origin` — CORS só responde a origem reconhecida.
- Sem stack trace vazando: `/health` é 404 do Express em modo produção.
- Sem `x-powered-by` → `helmet` + `app.disable('x-powered-by')` (padrão de boilerplate Express sério).

## 4. Implicações para a próxima fatia

1. **Enumerar rotas sem token é beco sem saída.** A única forma de ver o shape dos dados é com um
   JWT de sessão Clerk válido — isto é, de uma conta real.
2. Portanto a Fatia 3 útil não é "bundle Hermes" (caro, e já tiramos as rotas dele), e sim:
   - mapear no bundle **como o app monta o Bearer** (Clerk `getToken()` → qual endpoint, TTL,
     custom claims) e **quais parâmetros** cada rota espera (`matchId`, `date`, `tournamentId`...);
   - decidir se o nosso backend replica o contrato `/api/spv2/*` (útil: nosso app poderia até
     consumir de lá, ou expor o mesmo shape para não reescrever telas).
3. Risco a considerar: o motor de predição está em **outro** host (`greenscoreranalisebackend.fly.dev`),
   que provavelmente tem auth própria — sondar ele é a única outra superfície que resta, e ainda
   assim deve responder 401 igual.

## 5. Arquivos de evidência

- `replica/greenscorer_audit2/probe/*.json` — corpos das respostas (34 bytes cada, só a mensagem de erro).
- `replica/greenscorer_audit2/probe/health.html` + `.h` — prova do 404 sem stack trace.
