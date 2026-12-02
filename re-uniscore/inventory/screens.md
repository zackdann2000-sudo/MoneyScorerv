# Inventário de telas e rotas

Rotas observadas em 2026-12-02. `SSR` = o HTML público já traz conteúdo; `SPA` = só existe depois do
browser hidratar e chamar a API (não observável neste ambiente).

| ID | Tela | Rota | Render | O que tem |
|---|---|---|---|---|
| S01 | Home / Placar ao vivo do dia | `/` → `/amp/pt-BR` (mobile) ou `/pt-BR` (desktop) | SSR (casca + lista de jogos) + SPA | Jogos agrupados por liga, placa ao vivo, filtros Todos/Ao vivo/Próximo/Terminado, ligas populares, times, texto SEO longo |
| S02 | Futebol (hub) | `/pt-BR/football` | SSR casca | Mesma grade com filtro por “principais ligas / todas as ligas” |
| S03 | Partida (centro do jogo) | `/pt-BR/football/match/{slug}/{id}` | SSR do cabeçalho + SPA das abas | Placar por período, timeline, abas (ver S03a–S03h) |
| S03a | Detalhes | aba | SPA | Estatísticas do jogo (posse, chutes, escanteios, cartões), escalações |
| S03b | Escalações | aba | SPA | Escalação confirmada e provável, banco, ausências |
| S03c | **Previsão IA** | aba | SPA | Mercados previstos com % (ver `rules/ai-prediction.md`) |
| S03d | Estatísticas | aba | SPA | Stats ao vivo + por tempo, gráficos (momentum, equilíbrio do time) |
| S03e | Classificações | aba | SPA | Tabela da competição, incluindo “previsão de classificação” (`has_standing_prediction`) |
| S03f | CD (confronto direto) | aba | SPA | H2H, sequências, retrospecto |
| S03g | Dados (datalytics) | aba | SPA | Gráficos analíticos, odds com estatística |
| S03h | Comentário / Linha do tempo | aba | SPA | Narração lance a lance, VAR checks, highlights |
| S04 | Competição/liga | `/pt-BR/football/competition/{liga}/{id}` | SSR casca + SPA | Partidas, times, classificação, chave (quando copa) |
| S05 | Time | `/pt-BR/football/competitor/{time}/{id}` | SSR casca + SPA | Elenco (23 jogadores), idade média, estrangeiros, estádio/capacidade, torneios, troféus, transferências, forma |
| S06 | Jogador | (rota interna, aparece só em player pages) | SPA | Perfil, estatísticas por posição, avaliação média, valor de mercado, transferências |
| S07 | Rankings | `/pt-BR/football/ranking` | SPA | FIFA/UEFA, masculino/feminino, AFC/CAF/Concacaf/CONMEBOL/OFC/UEFA |
| S08 | Agenda | `/pt-BR/football/fixtures` | SSR casca + SPA | Jogos por data (calendário) |
| S09 | Resultados | `/pt-BR/football/results` | SSR casca + SPA | Resultados por data |
| S10 | Classificação (rankings por liga) | `/pt-BR/standings` (sem barra) | SPA | Tabelas por competição |
| S11 | Transferências | `/pt-BR/football/player-transfers` | SSR casca + SPA | Mercado, por liga e janela (3/6/9/12 meses) |
| S12 | Favoritos | `/pt-BR/favorite` | SPA | Times/ligas/jogadores/jogos seguidos, limite por plano |
| S13 | Notícias | `/pt-BR/news` | SSR (WordPress via CMS) | 946 posts na categoria News |
| S14 | Dicas/Tips | categoria `tips` do CMS | SSR | 174 posts |
| S15 | Sobre / FAQ / Contato / Políticas | `/pt-BR/about-us/358`, `/contact/352`, `/privacy-policy/344`, `/terms-of-service/261`, `/cookie-policy/2301`, `/recruitment/354` | SSR | Institucional, LGPD/GDPR |
| S16 | Download do app | `/pt-BR/download-app-pt` | SSR | Empurra app nativo para não-baixadores do Play |
| S17 | Outros esportes | `/pt-BR/{basketball,tennis,volleyball,table-tennis,cricket,baseball,badminton,am-football,hockey}` | SSR casca + SPA | Mesmo esqueleto, mercados específicos (sets, quartos, pontos) |

## Padrões de navegação (o que se repete)

- **Barra de esportes** fixa no topo (11 esportes + seletor “mostrar vários esportes”, máx. 5).
- **Tema dia/noite**, versão mobile/desktop, instalação de PWA e banner “baixe o app”.
- **Favoritar** qualquer entidade (time, liga, jogador, jogo) com push notification por evento.
- **Multi-idioma** trocando o prefixo do path (26 locales), sem subdomínio.
- **Login** por e-mail/usuário ou social; conta serve para favoritos/alertas — o conteúdo é livre.
