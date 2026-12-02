# Fontes (SRC)

Todas verificadas em 2026-12-02. `HTTP` = status na coleta.

| ID | Fonte | URL | O que dá | HTTP |
|---|---|---|---|---|
| SRC-001 | Home pt-BR (SSR) | `https://uniscore.com/pt-BR` | Título/SEO, jogos do dia, 7 ligas e 60 times linkados, texto de posicionamento | 200 |
| SRC-002 | Home AMP (SSR) | `https://uniscore.com/amp/pt-BR` | Mesma home em versão Lite (redirect padrão de `/pt-BR` e `/` → `/amp/...`) | 200 |
| SRC-003 | Match page (SSR) | `https://uniscore.com/pt-BR/football/match/real-sociedad-real-madrid/ykcv4ill4x64w5u` | Payload completo de uma partida + lista de abas | 200 |
| SRC-004 | Competition page | `.../football/competition/premier-league/mfiws1aoh0uztg4` | Estrutura de liga: partidas, times, classificação | 200 |
| SRC-005 | Team page | `.../football/competitor/arsenal/c467w80old4rt8p` | Perfil do time: elenco, idade média, estrangeiros, estádio, torneios | 200 |
| SRC-006 | Ranking page | `.../pt-BR/football/ranking` | Rankings FIFA/UEFA, masculino/feminino, 6 confederações (dados client-side) | 200 |
| SRC-007 | Transferências | `.../pt-BR/football/player-transfers` | Mercado de transferências | 200 |
| SRC-008 | Fixtures / Results | `.../pt-BR/football/fixtures` · `/results` | Agenda e resultados por data | 200 |
| SRC-009 | i18n pt-BR (dicionário de UI) | `https://uniscore.com/amp/cdn/i18n/pt-BR.js` | **54 grupos, vocabulário completo do produto** (abas, mercados, estatísticas, odds, erros) | 200 |
| SRC-010 | CMS REST (público) | `https://cms.uniscore.com/wp-json/` | Namespaces, rotas; `wp/v2/pages` (1.434 páginas), `wp/v2/posts`, `wp/v2/categories` | 200 |
| SRC-011 | Sobre nós | `https://cms.uniscore.com/wp-json/wp/v2/pages?slug=sobre-nos-2` | Posicionamento: "placar ao vivo líder", cobertura, features | 200 |
| SRC-012 | FAQ | `.../?slug=faq-5` | Modelo de negócio ("organização sem fins lucrativos", receita = banners de casas de apostas, 18+) | 200 |
| SRC-013 | Probabilidades | `.../?slug=probabilidades` | Tipos de odds publicados (handicap, 1X2, O/U, asiática, europeia, HK, malaia) | 200 |
| SRC-014 | Política de privacidade | `https://uniscore.com/pt-BR/privacy-policy/344` | Login social (Google/Apple/Facebook), IAP via App Store/Google Play, ad networks, GA + Firebase, push | 200 |
| SRC-015 | robots.txt | `https://uniscore.com/robots.txt` | Regras de crawl (Googlebot livre; bloqueio de bots de IA) | 200 |
| SRC-016 | ads.txt / app-ads.txt | `https://uniscore.com/ads.txt` · `/app-ads.txt` | Google AdSense, Rubicon, OpenX, InMobi; app-ads com 447 linhas de ad networks | 200 |
| SRC-017 | manifest / webmanifest | `/manifest.json` · `/amp/favicon/site.webmanifest` | PWA "Uniscore - Sports Scores & Live Updates", portrait, preto | 200 |
| SRC-018 | Páginas de SEO por esporte | `/pt-BR/football-rankings`, `/badminton`, `/volleyball`, `/cricket`, `/baseball`, `/hockey`, `/table-tennis`, `/am-football` | Hub por esporte + rankings + calendário + resultados | 200 |

## Cobertura de esportes (nav de SRC-001/SRC-009)

Futebol · Basquetebol · Ténis · Voleibol · Ténis de mesa · Críquete · Beisebol · Badmínton · Futebol
americano · Snooker · Hóquei — **11 esportes** (+ bilhar com páginas próprias de ranking/calendário no CMS).

## Idiomas (SRC-001 `locales`)

`vi, en, en-GB, de, pt-BR, pt, it, es, fr, id, hi, tr, ms, bn, hr, nl, pl, el, ar-XA, ko, th, zh-CN, ja, ru, uk, km` — **26 locales**.

## O que NÃO foi coletado (de propósito)

- Bundle/chunks JS da aplicação, source maps, endpoints internos da API (`api-n1.uniscore.com`, `api2.uniscore.cc` — só aparecem como `dns-prefetch` no HTML).
- Qualquer requisição autenticada, app nativo, ou rota bloqueada por robots.
