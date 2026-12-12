# Ferramentas externas de dados — status real (10/dez/2026)

Registro do que tentamos ligar no agente, o que funciona e o que morreu, para
nenhuma sessão futura repetir o loop.

## 1. `sports-skills` (Python / `football-data`) — ENCERRADO

- **Status:** abandonado. **Não tentar de novo** neste ambiente.
- **Por quê:** o Termux não aguentou as dependências (build nativo / RAM). O agente
  travou. Ver `AGENTS.md` → "Limites do ambiente (Termux/Android)".
- **Regra:** não rodar `football-data`, não instalar `sports-skills`, não tentar
  `pip install` que compile C/Rust para esse fim. Se um comando começou com
  `football-data`, ele não deve existir em nenhum script do projeto.

## 2. `openfoot-mcp` (Node.js / OpenFootAPI) — INSTALADO, FUNCIONANDO, SEM KEY

- **Pacote:** `openfoot-mcp@0.1.2` (MIT, 2 dependências: `@modelcontextprotocol/sdk`, `zod`).
  Instalado global: `npm install -g openfoot-mcp`.
- **Verificação:** `npm list -g openfoot-mcp` → presente. Servidor sobe por stdio e
  expõe **12 tools** (checado com `node scripts/openfoot-probe.mjs`).
- **API upstream:** `https://openfootapi.com` → `GET /v1/health` responde
  `status: operational` (provider: fotmob+openligadb+openfootball+football-data+livesport+understat+espn).
- **Bloqueio:** tudo além de `openfoot_health` exige `OPENFOOT_API_KEY`.
  Sem a key, a tool devolve:
  `{"error":"missing_api_key", "message":"Create a free key (5,000 requests/month) at https://openfootapi.com/pricing ..."}`
  (free tier: 5.000 req/mês; quota consultável por `openfoot_quota`, que não gasta cota).

### Como ligar (2 minutos, quando houver a key)

```bash
# 1. pegar a key em https://openfootapi.com/pricing  (formato of_live_...)
export OPENFOOT_API_KEY='of_live_...'          # ou adicionar ao ~/.bashrc

# 2. testar sem cliente MCP
node scripts/openfoot-probe.mjs openfoot_health
node scripts/openfoot-probe.mjs openfoot_standings '{"league":"premier-league","season":"2025-26"}'

# 3. reiniciar o agente (npx free-pi-cli@latest) e rodar /mcp
```

### Registro no MCP do agente

Já registrado em `~/.free-pi/agent/mcp.json` (backup em `mcp.json.bak.*`):

```json
"openfoot": {
  "type": "stdio",
  "command": "/data/data/com.termux/files/usr/bin/node",
  "args": ["/data/data/com.termux/files/usr/lib/node_modules/openfoot-mcp/src/index.js"],
  "timeout": 180,
  "exposure": "deferred",
  "description": "OpenFoot API: fixtures, standings, lineups, events, xG por chute e odds. 12 tools. Precisa de OPENFOOT_API_KEY."
}
```

Notas de projeto:

- Usei `node + caminho absoluto` em vez de `npx -y openfoot-mcp` porque `npx` faz
  resolução de rede no boot do servidor (alguns segundos a cada sessão) e os outros
  servidores do arquivo também usam caminho absoluto.
- `env` **não** foi fixado no JSON de propósito: o servidor herda `OPENFOOT_API_KEY`
  do shell. Se estiver vazio no ambiente, ele mesmo reporta `missing_api_key`.
- As tools aparecem com prefixo `mcp__openfoot__*` depois de reiniciar o agente.

### Cobertura — leia antes de prometer dado

Catalogue = 75 competições, mas a profundidade é desigual (declarado no próprio README):

| Nível | Competições |
|---|---|
| Profundidade máxima | Bundesliga, 2. Bundesliga, DFB Pokal, Superliga României |
| Europa expandida | Eredivisie, Primeira Liga, Süper Lig, Pro League, Scottish Premiership |
| Só histórico/analytics (xG via Understat) | **Premier League**, La Liga, Serie A, Ligue 1 |

Ou seja: para Premier League o xG existe, mas é derivado do Understat — não é
shot-level do provedor principal. `openfoot_match_xg` (xG por chute com coordenadas)
é mais confiável nas ligas de profundidade máxima.

## 3. Alternativa que não precisa de key: MCP público do Statz

`https://statz.ai/mcp` e `https://statz.ai/mcp/fpl` — 21 tools read-only, **sem
autenticação**, declaradas na página `/ai` deles. Sem odds por política de gambling
(ver `replica/statz/recon.md` §3.4). É uma opção para dados de projeção enquanto a
key do OpenFoot não existe, com o óbvio custo de depender do concorrente.

## 4. `footballcharts` (Python + MCP) — INSTALADO, KEY FREE, xG/ODDS BLOQUEADOS

Biblioteca `footballcharts` 0.2.0 (PyPI, MIT de fato: wheel puro, sem compilação) e
MCP em `https://mcp.football-charts.com/mcp`. **98 ligas**, 44 países, tarja
histórica até 2015. `scripts/fc-probe.py` lê tabela, calendário, fixtures e projeção.

**O que a key free NÃO dá** (verificado, não deduzido):

| Recurso | Free | Pago (Personal/Commercial) |
|---|---|---|
| Tabela, calendário, fixtures com probabilidades | ✅ | ✅ |
| Projeção Monte Carlo (10.000 sims) | ✅ | ✅ |
| Track record do modelo | ✅ | ✅ |
| **`home_xg`/`away_xg`** (`read_schedule`) | ❌ volta `NaN` | ✅ |
| **Odds de fechamento** (`read_closing_odds`) | ❌ `PaidPlanRequired` | ✅ |
| Placar ao vivo | ❌ | ✅ |
| Temporadas anteriores | só atual ± 1 | 2015 → hoje |

Limite: 25 req/dia por IP sem key · **100/dia com a key free até confirmar o e-mail**
· 200/dia depois · 5.000/dia no Personal.

### Key

Registrada com `audit@greenscore.app`, gravada em **`.env.local`**
(`FOOTBALLCHARTS_API_KEY`, gitignored). Falta **abrir o link do e-mail** para sair de
100 para 200 req/dia. Confira com:

```bash
python -c "from footballcharts import Client; print(Client().key_status())"
```

### Código já pronto e DESLIGADO

Duas peças existem, testadas, e **não são chamadas por ninguém** — de propósito, até
haver plano pago:

- `src/lib/xgCascade.ts` → `validarXg` / `comValidacao` / `seloXg`: confere o xG da
  cascata contra o Football Charts e marca "baixa confiança" acima de 15%. Precisa de
  `home_xg`/`away_xg`, que é pago.
- `src/lib/clv.ts` → `clvDeFontes`: CLV quando a Pinnacle não cotou, usando a odd de
  fechamento **média do mercado**. Fica fora da média do relatório (`clvOutraFonte`).
  Precisa de `read_closing_odds`, que é pago.

`LegalFooter.tsx` tem `ATRIBUICAO_FOOTBALL_CHARTS = false` esperando o mesmo dia.

### Licença — leia antes de ligar

Key free é **uso pessoal**. App, site, bot ou canal com o dado exige o plano
**Commercial**. O crédito obrigatório é `Data by football-charts.com` com link.

### MCP

Declarado em `.pi/mcp.json` (sem key, `exposure: deferred`). Testado com
`initialize` + `tools/call`:

- `get_fixtures` ✅ · `get_season_projection` (n_sims 10000) ✅ · `get_track_record` ✅
- `get_league_table` exige `season` **string** (`"2025-2026"`, não `2025`) — com
  número o servidor devolve `-32602 Input validation error`.
- Com key: header `Authorization: Bearer fc_...` é aceito. Para usá-la no MCP, passe
  o header via `${FOOTBALLCHARTS_API_KEY}` no `.pi/mcp.json` **local**, nunca numa
  config versionada.
