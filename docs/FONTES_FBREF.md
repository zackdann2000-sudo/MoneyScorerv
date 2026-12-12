# FBref — dados avançados (Opta) por jogador

Fonte usada pelo motor para **xG, xAG e passes progressivos** individuais. O site
do FBref não tem API e barra scraping (Cloudflare 403), então o projeto **não
raspa o site** — usa o dataset público já tabulado.

## Caminho do dado

| Arquivo | Papel |
| --- | --- |
| `data/fbref/PlayersFBREF.csv` | fonte bruta, baixada uma vez com `curl` |
| `scripts/fbref-dataset.mjs` | converte o CSV em tuplas compactas |
| `src/lib/fbref/jogadores.ts` | **gerado** — 2.234 jogadores, não editar à mão |
| `src/lib/fbref.ts` | lookup por nome, percentil por posição, selo do card |
| `src/lib/criacao.ts` | as fórmulas (xAG → assistências, progressivos → passes, criação → xG) |

Origem: Hugging Face `3zden/fbref_football_player_performance_2024-2025`
(2.273 jogadores do top-5 europeu, temporada 2024-25, métricas do FBref/Opta).

```
curl -sL -o data/fbref/PlayersFBREF.csv \
  https://huggingface.co/datasets/3zden/fbref_football_player_performance_2024-2025/resolve/main/PlayersFBREF.csv
node scripts/fbref-dataset.mjs      # regenera src/lib/fbref/jogadores.ts
```

Rodar de novo quando houver dataset de temporada nova.

## Por que não existe scraper (axios/cheerio)

O passo de fallback do plano era `scripts/fbref-probe.ts` com axios + cheerio.
Não foi escrito porque:

1. o dataset baixou de primeira (2.273 jogadores, 100% das métricas pedidas);
2. `axios` e `cheerio` **não estão** nas dependências — instalá-los seria peso
   novo no bundle por um caminho que i) é bloqueado pelo Cloudflare e ii) viola
   a regra do projeto de não burlar WAF (`docs/ENGENHARIA_REVERSA.md`).

`fetch` nativo + regex resolveria sem dependência, mas só serviria para o dia em
que o dataset parar de ser publicado. Aí a decisão volta a ser discutida.

## O que o motor faz com as métricas

- **xG/90** → calibra o λ de **gols** (mesma conta de `calibrarLambdaComXg`,
  peso 60% xG × 40% média observada, teto de 2,5× a média).
- **xAG/90** → calibra o λ de **assistências** (55% xAG × 45% média —
  `ajusteAssistenciasPorXag`).
- **Passes progressivos/90** → passagem fraca (±15%, expoente 0,2) no λ de
  **passes certos**. Não é a mesma métrica, e por isso é limitada.
- **Criação (os dois)** → fator de ±6% no **xG estimado do time**
  (`ajusteXgPorCriacao`, ligado em `runModel` via `complemento.criacao`).

## Pareamento de nome (o ponto frágil)

`buscarPerfil` aceita nome completo idêntico (sem acento/caixa) e, como segunda
tentativa, sobrenome **único** na faixa de posição compatível. Ambiguidade ou
divergência de posição devolvem `null` — nenhum número é transferido para o
jogador errado. Time não existe no dataset: o pareamento é por jogador.

## Limites conhecidos

- Cobre **top-5 europeu 2024-25**. Jogador do Brasileirão ou contratado em 2025
  não aparece → não recebe selo e não é calibrado (comportamento idêntico ao de
  antes desta integração).
- Nomes muito abreviados pela fonte (`J. Silva`) só casam se o sobrenome for
  único no dataset.
