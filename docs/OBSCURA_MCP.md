# Obscura (navegador headless Rust) — instalação e limites

Análise **dinâmica** de sites concorrentes: captura de endpoints de API e DOM renderizado
que a análise estática não revela.

## Instalação (concluída em 2026-12-04)

| Item | Estado |
|---|---|
| `proot-distro` 5.11.0 (Termux) | instalado |
| rootfs `ubuntu` (glibc 2.43) | instalado, ~800 MB |
| `obscura` 0.2.8 (aarch64-linux) | `/usr/local/bin/obscura` dentro do proot |
| `obscura-worker` | `/usr/local/bin/obscura-worker` (vem no mesmo tar) |
| MCP `obscura` em `~/.free-pi/agent/mcp.json` | `exposure: deferred`, 39 ferramentas `browser_*` |

Reproduzir:

```bash
pkg install proot-distro -y
proot-distro install ubuntu
proot-distro login ubuntu -- bash -c '
  apt update && apt install curl tar ca-certificates -y
  curl -fsSL -o /tmp/o.tgz https://github.com/h4ckf0r0day/obscura/releases/latest/download/obscura-aarch64-linux.tar.gz
  tar xzf /tmp/o.tgz -C /tmp && mv /tmp/obscura /tmp/obscura-worker /usr/local/bin/
  chmod +x /usr/local/bin/obscura /usr/local/bin/obscura-worker
  obscura --version'
```

Config MCP (bloco já aplicado):

```json
"obscura": {
  "command": "/data/data/com.termux/files/usr/bin/proot-distro",
  "args": ["login", "ubuntu", "--", "/usr/local/bin/obscura", "mcp"],
  "timeout": 180,
  "exposure": "deferred",
  "description": "Navegador headless Obscura para análise dinâmica de sites e captura de tráfego."
}
```

## Receita de uso

1. `browser_navigate` → `{"url": "...", "waitUntil": "domcontentloaded"}`
2. `browser_network_requests` → lista `[status] MÉTODO url (bytes)`; é aqui que aparecem os endpoints
3. `browser_snapshot` / `browser_markdown` / `browser_extract` → DOM renderizado
4. `browser_screenshot` / `browser_pdf` quando a prova visual importa

## Limites medidos (teste de fumaça em fotmob.com)

- **`browser_navigate` volta erro em SPA pesada**: `navigation exceeded 30000ms deadline`.
  **A página carregou mesmo assim** — o DOM responde normalmente depois (`document.title`
  ok, 8 headings, `bodyLen` 2685). Ignorar o erro e seguir.
- **`browser_evaluate` tem teto de 5000 ms** e é síncrono: `fetch` assíncrono morre com
  `JavaScript evaluation exceeded 5000ms`; XHR síncrono ao `/api/` do FotMob retorna
  `status=0` (sem o header anti-bot que o JS da própria página injeta).
- **`browser_network_requests` dá URL + status + tamanho, não os corpos** das respostas.
- **`curl`/`obscura fetch` direto no `/api/data/*` do FotMob dá 401** (corpo 0 bytes).
  O acesso só existe no contexto da página. Para corpos de resposta, o caminho é
  `obscura serve` (CDP na 9222) + domínio `Network`.

## Endpoints do FotMob revelados (106 requisições, capturadas via Obscura)

```
GET /api/data/matches?date=YYYYMMDD&timezone=Europe/Berlin&ccode3=BRA   (~101 KB)
GET /api/data/allLeagues?locale=en&country=BRA                          (~86 KB)
GET /api/data/table?url=http://data.fotmob.com/tables.ext.<id>.fot.gz&parentLeagueId=<id>&isCurrentSeason=true&includeForm=true
GET /api/data/leagueOfTheWeek?id=<id>
GET /api/data/liveTvChannels?countryCode=BR&ids=
GET /api/data/audio-matches
GET /api/data/inactiveLeagues
GET /api/trendingnews?lang=en&ccode3=BRA
GET /api/promo?country=BRA
GET  m7vdrvrgmg.eu-west-1.awsapprunner.com/api/frontend  (telemetria/experimentos)
```

`tables.ext.<id>.fot.gz` é o arquivo de tabela de classificação por liga — formato
compactado próprio, candidato a parser no GreenScore.

## Fase 2 — corpos das respostas via CDP (concluída em 2026-12-04)

O MCP nativo **funciona** nesta configuração (`browser_extract` devolveu título, headings e
250+ links do FotMob), mas ele não entrega corpos de resposta. Para isso, `obscura serve`.

### Modo sessão é obrigatório (pegadinha do protocolo)

Conectar no websocket da página (`page-1`) dá `No page for session` em todo comando.
É preciso o endpoint do browser + sessão achatada:

```js
// ws://127.0.0.1:9222/devtools/browser
const { targetId }  = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
// daqui em diante: { id, method, params, sessionId }
```

Depois: `Network.enable` com buffers grandes (`maxTotalBufferSize: 300e6`,
`maxResourceBufferSize: 150e6` — sem isso o corpo não fica retido), `Page.enable`,
`Page.navigate` (o erro de deadline é esperado, ignorar), e em `Network.loadingFinished`
chamar `Network.getResponseBody` para o `requestId` de `Network.responseReceived`.

Resultado: `/api/data/matches` **200 com 252 KB de JSON**, contra 401 no `curl` e 0 bytes
no XHR síncrono. O header anti-bot só existe em requisição nascida do JS da página —
por isso é preciso *deixar a página chamar* e interceptar.

### Scripts

```bash
cd ~/sports_platform
./.tmp/cdp-up.sh    # obscura serve -p 9222 --workers 1, espera "READY after Ns"
node replica/fotmob/cdp/cdp-capture.mjs "<pageUrl>" "<urlSubstring>" "<outDir>" 90000
./.tmp/cdp-down.sh  # obrigatório ao fim: libera ~620 MB
```

`replica/fotmob/cdp/cdp-capture.mjs` — coletor genérico (grava corpos + `_manifest.json`).
`replica/fotmob/cdp/cdp-probe.mjs` — diagnóstico do protocolo.

### Resultados do FotMob

Análise completa em **[`replica/fotmob/cdp/API_CAPTURE.md`](../replica/fotmob/cdp/API_CAPTURE.md)**:
endpoints com corpo, estrutura do JSON, de onde vêm as "probabilidades" e comparação com o
GreenScore. Resumo: o FotMob **não expõe modelo probabilístico** para jogo não iniciado —
`/api/data/vote` é voto de torcida (1x2 com 128 mil votos, os outros mercados com dezenas),
`matchOdds` volta 204 no Brasil, e o valor real está em `matchInsights` (frases factuais
editoriais), que é o formato que falta no GreenScore.

## Custo em disco/RAM

rootfs ubuntu + binários ≈ 900 MB; `/data` com 65 G livres. RAM livre durante os testes
caiu para ~1,1 GB — rodar **uma** sessão Obscura por vez no aparelho.
