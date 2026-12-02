# UniScore: reverse engineering knowledge base

Concorrente: **uniscore.com** (site pedido: `https://uniscore.com/amp/pt-BR`).
Estudo feito em 2026-12-02, modo **somente leitura** (nenhuma conta, nenhuma escrita no produto deles,
nenhuma alteração no nosso código). Comece por `STATUS.md`.

## Como ler

Toda afirmação carrega etiqueta:

- `[obs EV-###]` visto direto numa página pública (HTML/JSON servido ao navegador).
- `[net EV-###]` capturado do payload público da página (React Query `dehydratedState`).
- `[doc SRC-###]` conteúdo publicado por eles (páginas do CMS, textos de UI, políticas).
- `[inf]` inferência minha + `Q-###`, a pergunta/probe que confirma.

IDs: `F` feature · `S` tela · `E` entidade · `R` regra · `Q` pergunta · `SRC` fonte · `EV` evidência.

## Onde está o quê

| Preciso de | Arquivo |
|---|---|
| Situação do estudo, o que falta | `STATUS.md` |
| Escopo, limites e decisão jurídica | `00-charter.md` |
| Fontes públicas usadas | `sources.md` |
| Telas e rotas | `inventory/screens.md` |
| Matriz de features | `inventory/features.md` · `inventory/features.csv` |
| Cobertura e buracos | `inventory/coverage.md` |
| Modelo de dados inferido | `data-model/entities.md` · `erd.mmd` |
| **Como eles calculam as análises** | `rules/ai-prediction.md` |
| O que é público sobre a API | `api/endpoints.md` |
| **Comparação com a nossa plataforma** | `RELATORIO_UNISCORE_VS_NOSSO.md` |
| Perguntas abertas / probes | `questions.md` |
| Bruto coletado (HTML/JSON) | `evidence/` (+ cru em `../.rea_uniscore/evidence/`) |
