# API e superfícies técnicas (só o que é público)

## O que foi observado `[obs/net]`

| Host | Papel | Evidência | Observação |
|---|---|---|---|
| `uniscore.com` | app Next.js (Pages Router) | header `x-powered-by: Next.js`, `__NEXT_DATA__`, `buildId` | `cache-control: public, s-maxage=604800, max-age=3` |
| `cdn.uniscore.com` | assets do app (`/k8s/_next/static/...`) | `<link rel="stylesheet">`, `<script src>` | CDN separado do HTML |
| `img.uniscore.com` / `img.uniscore.cc` | imagens de time/jogador | `<link rel="preload">`, `dns-prefetch` | padrão observado: `/football/team/{team_id}/image/{small\|medium}/{dark\|light}` |
| `cms.uniscore.com` | WordPress headless + Yoast | `wp-json/`, `yoast_head_json` | REST público, sem auth |
| `api-n1.uniscore.com` | API do app | **só** `dns-prefetch` no `<head>` | **não acessada** |
| `api2.uniscore.cc` | API secundária | **só** `dns-prefetch` | **não acessada** |
| Cloudflare | borda | `cf-ray`, `cf-cache-status`, `x-geo-country-code: BR` | geo roteado (resposta em pt-BR por geo) |

## Padrões de imagem (públicos, reutilizáveis como referência de contrato)

```
https://img.uniscore.com/football/team/{team_id}/image/small/dark
https://img.uniscore.com/football/team/{team_id}/image/small/light
https://img.uniscore.com/football/match/{match_id}/image
```
`sport ∈ {football, basketball, tennis, …}` · `size ∈ {small, medium, large?}` · `theme ∈ {dark, light}`.
`[obs]` O `light`/`dark` casa com o tema dia/noite do app.

## CMS público (WordPress REST) — o que dá para ler sem auth

| Rota | Total observado | Uso deles |
|---|---|---|
| `/wp-json/wp/v2/pages` | **1.434** páginas | pSEO: rankings e calendários de futebol/tênis/basquete/vôlei/badminton/beisebol/críquete/hóquei/**bilhar**/**tênis de mesa** em 26 idiomas |
| `/wp-json/wp/v2/posts` | categoria News **946**, Tips **174** | notícias + "dicas" (o blog de palpites) |
| `/wp-json/wp/v2/categories` | 30 | 24 idiomas + `news`, `tips`, `terms-of-service` |
| `/wp-json/wp/v2/search?search=` | — | busca interna do site |
| `/wp-json/custom/v1/parent-categories` | — | navegação por país/região |

Campos úteis: `yoast_head_json` (title/description/og completos), `_links`, `menu_order`, `lang`.

## Como o app carrega dados (o que o SSR entrega e o que fica no cliente)

- **SSR entrega:** cabeçalho da partida (`matchData` completo), listas de jogos do dia, ligas e times em
  `seoLinks` (30 partidas, 60 times, 7 ligas na home), metadados SEO/JSON-LD (`Organization`, `WebSite`,
  `WebPage`).
- **Client-side (SPA):** todo o conteúdo das abas (Previsão IA, Estatísticas, H2H, Odds, Escalações,
  Classificação, Comentário), rankings FIFA/UEFA, busca, favoritos, conta/push.
- **Armazenamento:** React Query (`dehydratedState` com `queryKey` por recurso). Chaves observadas:
  `["match-detail-id"]` e `["/football/event/{match_id}"]` — **formato de chave deles**, não a rota HTTP.

## Regras de acesso declaradas (`robots.txt`)

```
User-agent: *
Disallow: /standings/ /draw/ /redirect/ /newsfeed/ /match/ /news /tips
          /ad-test.html /ad-test-v2.html /ads.html /test-0909 /demos/ /dev/

User-agent: Googlebot     Allow: /
Bloqueados: SmartViper, CCBot, Omgilibot, FacebookBot, Meta-ExternalAgent,
            Diffbot, DuckAssistBot, Bytespider, Amazonbot, Applebot-Extended, GPTBot, ClaudeBot
```

## Fronteira que eu não cruzei (e por quê)

1. **API interna** (`api-n1.uniscore.com`): não chamada. Não é documentada e o `robots` reserva direitos.
2. **Bundles JS/mapa de chunks**: não baixados nem desmontados. O dicionário de i18n (`/amp/cdn/i18n/pt-BR.js`)
   foi lido porque é **string pública servida como asset de página** — e é o que revela o vocabulário do
   produto (mesma informação que qualquer usuário lê na tela).
3. **Rota `/match/` e `/tips`** (bloqueadas para nós pelo robots): não raspadas.

→ Para fechar os números de previsão, o caminho é **sessão de browser assistida** (Q-001), não scraping.
