# Auditoria — `boleiros_nomes_reais_v6.json` (Fase 1)

Fonte: `./boleiros_nomes_reais_v6.json` · 259.807 bytes · `versao: 6.0-reais-2div-completa` · `data: 2026-10-29`
Script reprodutível: `node scripts/audit-boleiros.mjs` (somente leitura).

## 1. Estrutura

```
{ nome, versao, autor, data, obs, elencos: { "br_0": { GOL: [...], ZAG: [...], MEI: [...], ATA: [...] }, ... } }
```

- `elencos` é um objeto com **760 chaves** de time, não um array.
- Toda chave segue `^[a-z]{2}_\d+$` (0 exceções).
- Cada time tem exatamente as 4 posições `GOL, ZAG, MEI, ATA` — nenhuma variante (`GK`, `DEF`, `LD`, `VOL`…).
- **Não existe campo com nome de time, país por extenso, liga, ID externo ou técnico.** O código é um índice de slot, não um identificador de clube.

## 2. Times por país / divisão

23 códigos de país. 23 divisões de elite + 14 segundas divisões + 3ª divisão apenas do BR = 38 divisões × 20 times = **760**.

| País | cód. | Times | Divisões |
|---|---|---|---|
| Brasil | `br` | 1200 jogadores / 60 times | `0-19` D1, `20-39` D2, `40-59` D3 |
| Portugal, Itália, Espanha, Inglaterra, França, Alemanha, Argentina, Chile, Holanda, Bélgica, Turquia, México, EUA | `pt it es en fr de ar cl nl be tr mx us` | 800 / 40 cada | `0-19` D1, `20-39` D2 |
| Uruguai, Colômbia, Paraguai, Equador, Bolívia, Peru, Venezuela, Escócia, Arábia Saudita | `uy co py ec bo pe ve sc sa` | 400 / 20 cada | `0-19` D1 |

A divisão **não está no arquivo**: é inferência pela faixa do índice (0–19, 20–39, 40–59). A inferência bate exatamente com o campo `obs` ("23 primeiras divisões; 2ª divisão de BR,PT,IT,ES,EN,FR,DE,NL,BE,TR,MX,US,AR,CL; 3ª do BR") e com a contagem 20 times/divisão. Continua sendo inferência — deve ser gravada como `division_source = 'inferida_por_faixa'`, nunca como dado da fonte.

A ordem dos slots dentro de uma divisão também é desconhecida: `br_0` **não** é necessariamente o 1º colocado nem um clube nomeável.

## 3. Jogadores

| Métrica | Valor |
|---|---|
| Total de jogadores | **15.200** |
| Sem `*` (verificados na fonte) | **14.131** (92,97%) |
| Com `*` (não verificados) | **1.069** (7,03%) |
| Média por time | 20,00 (todo time tem exatamente 20) |
| Vazios / nulos | 0 |
| Distribuição | `GOL` 2.280 (3/time) · `ZAG` 4.560 (6) · `MEI` 4.560 (6) · `ATA` 3.800 (5) |
| Nomes únicos (normalizados) | 14.064 |

O `*` vem sempre **no fim** do nome (`"Paredão*"`), nunca no meio, e é o marcador de "não confirmado por fonte". Precisa ser removido do campo de busca e preservado no nome de exibição.

## 4. Problemas de qualidade encontrados

1. **952 nomes repetidos entre times diferentes** (2.088 ocorrências) — sobrenomes comuns (`Fofana` ×9, `Müller` ×8, `Sylla` ×7, `Henderson` ×6, `João Pedro` ×5). São jogadores distintos; **proibido deduplicar globalmente por nome**.
2. **3 nomes repetidos dentro do mesmo time**, em posições diferentes — `sa_7` (ATA/MEI `Al-Ghamdi`), `sa_13` (ZAG/GOL `Al-Rashidi`, ATA/GOL `Al-Ghamdi`). Sobrenome árabe sem prenome: são pessoas diferentes. Consequência de projeto: a chave natural é `(team_key, position, name_norm)`, não `(team_key, name_norm)`.
3. `normName()` do app (`src/app/api/matches/[id]/stats/route.ts:72`) remove tudo que não é `a-z` e espaço: `Vinícius Júnior` → `vinicius junior`, `Al-Ghamdi` → `alghamdi`. Nenhuma colisão extra além das 3 acima, mas a normalização precisa ser **a mesma** nos dois lados do join.
4. Nomes só com sobrenome em boa parte dos casos (`Rossi`, `Pedro`, `Danilo`) — matching por nome contra a API vai gerar falso positivo. O fallback deve ser casado só quando houver **um único** candidato no plantel, e nunca sobrescrever o da API.

## 5. Situação do banco (Drizzle/Neon)

`schema.ts` tem 41 tabelas. As três que tocam jogadores **não servem** como destino:

| Tabela | Chave | Por que não serve |
|---|---|---|
| `player_stats_cache` | `match_id` | cache de payload por partida, não catálogo |
| `player_photos` | `player_key` (nome normalizado) | 1 linha por nome global — colidiria com os 952 homônimos e apagaria o vínculo time/posição |
| `team_badges` | `team_key` | escudo, não plantel |

**Não existe tabela de jogadores.** Criação de `fallback_players` é necessária.

Convenção de migração do repo: SQL em `drizzle/00NN_*.sql` + script `scripts/apply-*-migration.mjs` idempotente (não `drizzle-kit migrate`, porque o bookkeeping `__drizzle_migrations` está dessincronizado — ver comentário em `scripts/apply-referees-migration.mjs`).

---

## 6. Estado final da base (pós-implementação)

> Números conferidos direto no banco (`fallback_team_map` / `fallback_players`).
> Runbook operacional: `docs/FALLBACK_JOGADORES.md`.

### Jogadores

| Métrica | Valor |
|---|---|
| Jogadores importados | **15.200** (todos `ativo`) |
| Com `*` (não verificados na fonte) | **1.069** (7,03%) |
| Times do arquivo | **760** |

### Times mapeados por país

| País | Mapeados | Com `external_team_id` | Cobertura |
|---|---|---|---|
| Brasil (`br`) | 33 | 31 | Série A (19) + 14 da Série B |
| Alemanha (`de`) | 20 | 20 | Bundesliga + 2. Bundesliga |
| Inglaterra (`en`) | 20 | 20 | Premier League + Championship |
| Espanha (`es`) | 20 | 15 | La Liga |
| França (`fr`) | 20 | 20 | Ligue 1 + Ligue 2 |
| Itália (`it`) | 20 | 18 | Serie A |
| Portugal (`pt`) | 5 | 5 | top-5 da Primeira Liga |
| Argentina (`ar`) | 20 | 20 | Liga Profesional |
| EUA (`us`) | 20 | 20 | MLS |
| México (`mx`) | 17 | 17 | Liga MX |
| Holanda (`nl`) | 16 | 16 | Eredivisie |
| Bélgica (`be`) | 14 | 14 | Pro League |
| Turquia (`tr`) | 13 | 13 | Süper Lig |
| Arábia Saudita (`sa`) | 12 | 12 | Saudi Pro League |
| **Total** | **250** | **241 (96,4%)** | 14 ligas |

### Como os 100 clubes novos foram identificados

O arquivo não traz nome de time, então `scripts/sugerir-mapa-elenco.mjs`
(`npm run fallback:sugerir-elenco`) baixa o elenco de cada clube da liga em
`/teams/{id}/roster` e conta quantos nomes do slot aparecem naquele elenco
(nome completo = 2 pontos, sobrenome = 1). Só grava quando o vencedor tem
`--min` coincidências e `--margem` de vantagem sobre o segundo; empate, clube
já atribuído a outro slot ou pontuação baixa vira sugestão. Nada de nome de
clube "de cabeça".

### IDs faltantes (9) — clube sem presença nas ligas de 2026 da ESPN

`br_25` Paysandu · `br_32` Amazonas · `es_9` Girona · `es_13` Mallorca ·
`es_17` Granada · `es_18` Las Palmas · `es_19` Valladolid · `it_14` Verona ·
`it_17` Empoli

Esses nove continuam servindo plantel por **nome exato** (o nome é único no
mapa). Todos os outros resolvem **por ID**, que é o caminho seguro.

### Divisões corrigidas pela fonte (não pelo arquivo)

O recorte de índice do arquivo (`0-19` D1, `20-39` D2) nem sempre bate com a
temporada 2026. Onde a lista de times da ESPN contradisse o arquivo, vale a
fonte:

- Nantes, Montpellier, Reims, Saint-Étienne e Metz → **Ligue 2**.
- Leeds United e Sunderland → `eng.1`; West Ham e Wolverhampton → `eng.2`.
- FC Köln, Hamburger SV e Wolfsburg → conforme a ESPN (`ger.1`/`ger.2`).

O `external_team_id` não muda por isso — é o mesmo clube; só o rótulo de
divisão no mapa é informativo.

### Decisão de produto

O `ElencoBase` aparece para **elite e segunda divisão** (Championship e
2. Bundesliga incluídas), porque o mercado de apostas nelas é relevante. O selo
"Elenco base" e o `*` por jogador não verificado valem em qualquer uma.

