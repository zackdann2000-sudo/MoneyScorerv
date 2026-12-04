# Captura CDP — https://m.aiscore.com/pt/ (Obscura 0.2.8, CDP 9222)

Resultado: **bloqueado por Cloudflare Turnstile.** 6 requisições, nenhuma delas
conteúdo do site. As URLs de desafio são longas e efêmeras (token por sessão),
então aqui ficam truncadas — o que importa é o padrão.

| # | status | tipo | bytes | URL (truncada) |
| --- | --- | --- | --- | --- |
| 1 | 200 | Script | 86.968 | `https://challenges.cloudflare.com/turnstile/v0/g/…/api.js?render=explicit` |
| 2 | 200 | XHR | 2.132.656 | `https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/fo/…` |
| 3 | 200 | Document | 665.999 | `https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/f/av0/rch/…?lang=auto` |
| 4 | 200 | XHR | 234.952 | `https://m.aiscore.com/cdn-cgi/challenge-platform/h/g/fo/…` |
| 5 | 200 | Script | 624.699 | `https://m.aiscore.com/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1?ray=…` |
| 6 | **403** | Document | 5.819 | `https://m.aiscore.com/pt/` |

Confirmação pelos headers (`web-check /headers`):

```
server: cloudflare
cf-mitigated: challenge
cf-ray: a64e40f178197e42-IAD
content-security-policy: default-src 'none'; script-src 'nonce-…' 'unsafe-eval'
                         https://challenges.cloudflare.com; …
```

Ou seja: o documento (6) veio 403 com o corpo do desafio, e as chamadas 1–5 são o
runtime do Turnstile tentando resolver. Não há nenhuma chamada de API do AiScore
nessa sessão — o site nunca chegou a executar.

Por isso a análise foi feita **pela API direta** (`api-c3.aiscore.com`), que não
está atrás do desafio. Para reproduzir esta captura:

```bash
bash .tmp/cdp-up.sh
node replica/aiscore/cdp/discover.mjs "https://m.aiscore.com/pt/" 30000 /dev/null
bash .tmp/cdp-down.sh   # libera ~620 MB de RSS
```
