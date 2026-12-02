# Charter: UniScore (uniscore.com)

| Item | Valor |
|---|---|
| Objetivo | Entender o produto UniScore o suficiente para (a) saber se ele ameaça o GreenScore, (b) copiar o que funciona no nosso stack e (c) não repetir o que ele deixa na mesa. |
| Solicitado por | Dono do GreenScore (MoneyScorer). |
| Escopo | Web app público em `https://uniscore.com` (pt-BR + estrutura multi-idioma), o conteúdo público do CMS (`cms.uniscore.com`) e os metadados públicos (manifest, ads.txt, robots). |
| Fora de escopo | Área logada, app nativo, API não documentada, qualquer bypass de login/paywall. |
| Modo | **L4 — observar apenas.** Nenhuma conta fornecida, nenhuma escrita no produto deles. |
| Alterações no nosso código | **Nenhuma** nesta rodada. O usuário avalia o relatório antes. |

## Termos de uso / robots

- `https://uniscore.com/robots.txt` (EV): `User-agent: *` com `Disallow: /match/`, `/tips`, `/news`, `/standings/`, `/draw/`, `/newsfeed/`, `/redirect/`; **`User-agent: Googlebot → Allow: /`**. Bloqueia explicitamente CCBot, Omgili, Diffbot, Meta-ExternalAgent, FacebookBot etc.
- Não há `/sitemap.xml` (404) — a indexação é feito por páginas de SEO no CMS.
- O rodapé declara: **"Responsabilidade pelo conteúdo: Unity Future Bright Sport Limited"**, endereço em Gibraltar (Suite 2, 260 Main Street, GX11 1AA) e e-mail `info@uniscore.com`. A operação real (e o texto de UI) é **vietnamita**.
- Consequência para nós: este estudo fica em **referência** (comportamento, telas, vocabulário). Não copiar código, marca, ícones, textos longos, nem reutilizar o i18n deles como copy.

## O que foi possível e o que não

- **Possível:** todas as páginas públicas SSR, o JSON de hidratação do React (`__NEXT_DATA__`), a lista de rotas, o dicionário de strings de UI (que revela o dicionário de produto inteiro), o CMS WordPress via REST público, metadados de monetização.
- **Não possível neste ambiente:** *nenhum navegador* (sem Chromium/Playwright disponível). O produto é uma SPA: **as abas do jogo (Previsão IA, estatísticas, H2H, odds, escalações) só existem depois da hidratação + chamada de API**. Portanto os **números** das previsões e as **fórmulas** não foram observados — só os campos, rótulos e o que eles próprios descrevem na tela.
- Isso está isolado em `questions.md` com os probes exatos que fecham cada lacuna.
