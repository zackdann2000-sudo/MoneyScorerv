# GreenScorer Analyse — Fatia 4: JWT via Clerk (preparação)

## 1. Estado da página de login

- URL: `https://www.greenscorer.com.br/login` → **200**, carregada.
- Stack do site: **Next.js** (`_next/static/chunks/app/login/page-*.js`).
- Auth: **Clerk** carregado de `clerk.greenscorer.com.br`
  (`clerk.browser.js` 5.128.3, `v1/environment`, `v1/client` → 200).
- Confirma a Fatia 1: o tenant é `clerk.greenscorer.com.br`, o mesmo do APK.
- O formulário é montado por JS (Clerk), não aparece como `<a>`/`<form>` estático nos links
  da página — só os links legais (`/termos`, `/privacy`).

Portanto: **a tela está pronta**, mas o Obscura é headless — não existe janela onde o usuário
possa digitar. Ver seção 3.

## 2. Por que a captura automática do header é impossível com as ferramentas atuais

`browser_network_requests` devolve **apenas** `[status] método URL (size)`.
**Não devolve headers**, logo não há como ler `Authorization: Bearer ...` do tráfego.

Ferramentas disponíveis e o que cada uma permite:

| Ferramenta | Serve? |
|---|---|
| `browser_network_requests` | ❌ só método/URL/status/tamanho |
| `browser_fill` / `browser_fill_form` | ⚠️ escreve em campo, exige o **valor** (senha) |

Nenhuma ferramenta expõe `variables`, `evaluate`, nem dump de filetes de header.
Como não há `evaluate`, também não dá para ler `Clerk.session.getToken()` de dentro da página.

## 3. O bloqueio real: não há tela interativa

O Obscura aqui é um Chromium headless controlado por CDP. O que eu enxergo é pixel via
`screenshot`; o que o usuário enxerga é nada. Não existe, nas ferramentas carregadas, um
`click`/`type` livre nem uma janela visível para o usuário digitar.

**Consequência:** o passo "eu mesmo vou digitar meu e-mail e senha na tela do Obscura" não é
executável com o que temos. E eu não vou pedir a senha do usuário por chat em nenhuma hipótese.

## 4. Caminho que funciona (token vem do usuário, 1 passo)

Obter o JWT no browser do próprio usuário, onde já está logado:

```js
// DevTools → Console, em www.greenscorer.com.br
await Clerk.session.getToken()
```

ou, sem console: DevTools → Network → qualquer request para `greenscorerappserver.fly.dev`
→ aba Headers → copiar o valor de `Authorization` (`Bearer eyJ...`).

Guardar localmente, **nunca** no git (já cabeado em `.gitignore`):

```bash
cd replica/greenscorer_audit2
printf '%s' 'eyJ...' > .token      # ou: export GS_TOKEN='eyJ...'
./probe_auth.sh daily-player-props daily-team-props h2h match-stats bruxotips/candidates
```

O script `probe_auth.sh`:
- lê o token de `.token` ou `$GS_TOKEN`, **nunca Ecoa** o token (só `len` + 6 primeiros chars);
- aceita o header inteiro colado (remove o prefixo `Bearer `);
- imprime status + um resumo de estrutura via `jq` (chaves e tamanho, sem despejar o JSON);
- respeita o teto de **2000 req/60s** medido na Fatia 2 (5 requisições por execução).

## 5. Ética / escopo

Consulta **read-only** aos dados que a conta do usuário já paga. Não altera nada, não burla
paywall (`unlock-early` etc. **excluídos** do escopo por padrão), não contorna rate limit.
Ainda assim, automação de API privada pode contrariar os Termos de Uso deles — decisão do
usuário, registrada aqui.

## 6. Status

Bloqueado por dependência do usuário: **falta o JWT**. Tudo o mais está pronto e testado
(o guard do script recusa execução sem token, verificado).

---

# ENCERRAMENTO DA AUDITORIA — decisão estratégica (Fatia 5 / final)

**Status: AUDITORIA ENCERRADA POR DECISÃO DO USUÁRIO.** Nenhum JWT foi obtido, nenhuma
requisição autenticada foi feita, nenhum Termo de Uso foi contornado. O `.token` nunca existiu.

## Motivo da parada

A API está protegida por **Clerk em middleware global** (Fatia 2), e o único caminho restante
seria usar um JWT de sessão da conta do usuário — o que esbarraria nos Termos de Serviço deles.
Avaliação de custo-benefício: **negativa**. O que importava já foi extraído.

## O que a auditoria concluiu (o que levamos para o nosso produto)

1. **GreenScorer é frontend, não modelo.** As telas consomem o vocabulário cru do Sportmonks
   (`stats.football.player.match_stats.*`, 41 chaves). Não há sinal de transformação
   probabilística própria: o dado é exibido como vem do fornecedor.
2. **Onde está a nossa vantagem:** nós aplicamos Dixon-Coles sobre essas mesmas chaves.
   Eles entregam o dado; nós entregamos probabilidade calibrada. É diferencial de produto,
   não de fonte — a fonte é a mesma.
3. Stack: React Native/Expo no app, Next.js no web, Clerk para auth, SWR+fetch+socket.io
   para dados, Fly.io para infra, Kirvano para checkout.
4. Superfície: ~41 rotas `/api/spv2/*`, todas atrás de Bearer; rate limit 2000 req/60s.

## Inteligência de produto (mantém valor, não exige acesso)

- Paywall deles é por rota (`unlock-early`) em `bruxotips` e `bruxobingo` — conteúdo
  liberado por tempo/plano.
- Têm `world-cup/*` (squad, team-performance, simulator-results) — modelo de conteúdo
  por competição isolada.
- `daily-player-props` / `daily-team-props` são o carro-chefe diário: props de jogador/tempo
  por dia, formato que ainda não cobrimos no nosso.

## Artefatos preservados no repo

| Arquivo | Conteúdo |
|---|---|
| `FATIA1_EXTRACAO.md` | backends, chaves, 45 rotas, stack |
| `FATIA2_ROTAS.md` | sondagem: 401 global, rate limit, headers |
| `FATIA3_BUNDLE.md` | limites do Hermes + 41 chaves Sportmonks |
| `stat_keys_sportmonks.txt` | contrato de dados extraído |
| `probe/*.json` | evidência bruta das respostas 401 |

## Artefatos descartados (limpeza)

- `jadx_out/` (61 MB), `rn/` (bundle 5,8 MB), `jadx.log` — reconstruíveis a partir do APK
  em `apk_extract/`, que foi mantido.
- `.token` — nunca chegou a existir.
