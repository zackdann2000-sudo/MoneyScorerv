# HANDOFF — Radar de Mercados

Data: sessão pós-`26ab2db`. Autor: sessão pi (implementação aprovada pelo dev).

## O que existe agora

- **`src/lib/radarMercados.ts`** — módulo PURO (sem rede/banco/Next). `ranquearRadar(confrontos, mercado, linha, {piso, minAmostra, maxItens})` → `{selecionados, semBase}`. λ cruzado (produzido × cedido, fórmula de `totalGols` do `blocoAnalises`), P(Over) via `poissonAcima`. Integridade: `null` nunca é 0; amostra mínima 8/time; linha só meia-linha (`validarLinha`).
- **`src/app/api/radar-mercados/route.ts`** — GET `?mercado=escanteios|cartoes|faltas&linha=&piso=&date=&maxJogos=&liga=`. Molde = `/api/tips-radar`: `getAllMatches` (ESPN) + `filtroLigasPrincipais` + `getTeamHistory(10)`. Cap 15 jogos, lote de 3 em paralelo (Termux).
- **`src/app/radar-mercados/page.tsx`** — tela client: chips de mercado, stepper de linha (±1, faixas em `FAIXA_LINHA`), cards com `AnelPorcentagem`/`BolinhasSerie` reutilizados, bloco recolhido "sem base" com motivo do time fraco.
- **`src/lib/radarMercados.test.cjs`** + entrada `radarMercados` em `scripts/unit-tests.sh`.
- Nav: grupo "Análises e picks", entre Tips Radar e Screener.

## CORREÇÃO IMPORTANTE sobre o "bug do λ"

O diagnóstico anterior ("extrasDosTimes divide λ por 2") estava **ERRADO** — não houve mudança em `model.ts`. `teamRates` calcula `cornersAvg` como **total do jogo** (`corners + oppCorners` por jogo, `model.ts:~135`), então `extrasDosTimes` faz a MÉDIA de duas estimativas do total — correto. Somar ali **dobraria** o λ. O Radar usa o estimador cruzado (superior), não uma "correção" do extras.

## Estado da validação

- `npm run test:unit` → 112 suítes verdes (inclui radarMercados).
- `npx tsc --noEmit` → EXIT=0.
- `graphify check` → sem rules file (nada a violar); grafo atualizado.

## Próximos passos sugeridos

1. Cron/`warm` do `team_history_cache` antes da varredura (só 14/176 times frescos <12h) — ou o Radar no primeiro acesso do dia será lento.
2. Tag de árbitro nos cartões (`lib/arbitros.ts` já tem a média de amarelos/jogo).
3. Debounce/cache da resposta (o feed usa Map em memória por `date|filtro`).
