# GreenScorer Analyse — Fatia 3: Engenharia Reversa do Bundle (Hermes)

Objetivo: achar `getToken`, `createFetchClient` e os nomes de rota + parâmetros esperados.
Artefato: `replica/greenscorer_audit2/rn/assets/index.android.bundle` (5,97 MB, Hermes Bytecode **v96**).

## 0. Resumo honesto

A Fatia 3 **atingiu parcialmente** o objetivo. O que eu prometi na Fatia 2 (ver *como* o Bearer é montado
e *quais parâmetros* cada rota espera) **não é extraível por grep**. Motivo técnico na seção 2.
O que foi extraído com valor real está nas seções 3 a 5.

| Objetivo | Resultado |
|---|---|
| `getToken` do Clerk | ❌ as 4 ocorrências são **OneSignal** (`getTokenAsync` = push token), não Clerk |
| `createFetchClient` | ❌ **não existe** no app (era hipótese do briefing, de outro projeto) |
| Camada HTTP | ✅ **SWR** (`useSWR` ×3, `SWRConfig` ×2, `fetcher` ×1) + `axios` ×2 |
| Rotas | ✅ **41** strings únicas `/api/spv2/*` |
| Parâmetros por rota | ❌ **não atribuível** por grep (ver seção 2) |
| Vocabulário de dados | ✅ **41 chaves Sportmonks** — o achado mais útil da fatia |

## 1. Ferramenta de disasm: bloqueada

`hbctool` está instalado, mas aborta:

```
AssertionError: The HBC version (96) is not supported.
```

HBC 96 = Hermes do **React Native 0.73** (a string `=0.73` aparece no bundle). O `hbctool` do Termux
só fala versões antigas. Não instalei nada novo (regra do ambiente). O `hbc/strings_clean.txt` de 19K
linhas que já existia no repo é de outro build e não cobre estas rotas.

## 2. Por que grep não resolve parâmetro (limitação da técnica)

A tabela de strings do Hermes é **deduplicada e empacotada em ordem de primeiro encontro no grafo de
módulos** — não por função, e **sem separador** entre strings. Consequências medidas:

- `teamId` aparecia como `avajowhiteamIdsUnavailable` → a string real é `teamId` + `sUnavailable`
  (prop de UI), não necessariamente query param.
- `leagueId` aparecia como `Select leagueId` → prop de seletor de liga na tela.
- `matchId` aparecia como `Invalid highWaterMarkFormatchId` → a string é `Form` + `atchId`? ou
  `matchId` colado em `highWaterMarkForm`. **Ambíguo.**

Ou seja: `grep -C 5` no bundle não devolve "as 5 linhas antes e depois" — devolve ~200 bytes de
strings vizinhas **sem relação semântica**. Qualquer afirmação de "esta rota recebe `matchId`" em
cima disso seria **invenção**. Preferi não inventar.

Busca por literal de querystring (`matchId=`, etc.) → **zero ocorrências**: os params são montados
por template (`${...}`), que o Hermes transforma em slot — não há texto a ser lido.

## 3. Camada de dados (o que dá para afirmar)

- Cliente: **SWR** sobre `fetch`, com `SWRConfig` global (provedor único de cache) e um `fetcher` próprio.
- `axios` também está no bundle (provavelmente para upload/websocket ou lib de terceiro).
- **Nenhum header customizado `x-*`** (`x-api-key`, `x-client`, `x-platform` etc.): zero hits.
  Portanto a única credencial em jogo é `Authorization: Bearer <jwt do Clerk>`, coerente com a
  Fatia 2 (401 `"Token não fornecido"`).
- `socket.io` presente (1 hit) → há canal realtime além do REST.

## 4. Vocabulário de dados — chaves Sportmonks (achado principal)

O app consome exatamente o formato `stats.football.player.match_stats.*` do **Sportmonks**, o mesmo
provedor que nós usamos. 41 chaves distintas capturadas em `probe/stat_keys.txt`:

```
accurate_cross, accurate_long_balls_per_game, accurate_passes_own_half, aerial_duels, assists,
blocked_shots, challenge_lost, clean_sheet, clearance, diving_save, duels_won, fouls.drawn,
goals_conceded_inside_box_saves, ground_duels, high_claim, hit_woodwork, interceptions,
key_passes, last_man_tackle, outfielder_block, pen_committed, pen_missed, pen_saved, pen_scored,
pen_won, possession_lost, punches, red_card, runs_out, saves_inside_box, saves_outside_box,
shots_off_target, shots_on_target_per_game, successful_dribbles_per_game, tackles_succeeded,
throw_ins, total_clearance, touches, was_fouled, yellow_cards
```

(≈15 chaves têm cauda poluída pelo empacotamento — ex. `pen_scoredhat_worklet_...` — já normalizadas
acima; os nomes curtos `x get`/`xget` foram descartados por serem ambiguidade de concatenação.)

**Valor prático:** isto é o contrato de dados que as telas `match-stats`, `player-performance-stats`
e `match-performance` renderizam. Como é vocabulário Sportmonks, **o nosso modelo já pode servir o
mesmo shape sem tradução** — valida a Fatia 1 e a escolha de fonte.

## 5. Rotas

41 rotas únicas `/api/spv2/*` confirmadas no bundle (mapa completo na `FATIA1_EXTRACAO.md`).
Blocos de tela com chaves de dados associadas em texto plano:

- `match-stats` → `stats.football.player.match_stats.*` (seção 4)
- `world-cup/{squad,teams,team-performance,match-performance,simulator-results}`
- `bruxotips/{candidates,result,report,select,player-candidates,hot-games-referees,unlock-early}`
- `bruxobingo/{analyze-image,jpeg,markets,result,save,unlock-early}`
- `bet-slip/analyze`, `daily-player-props`, `daily-team-props`, `player-props`, `team-props`

## 6. Conclusão e recomendação

O que resta saber (params exatos, TTL do token, claims) **não vem de análise estática barata**.
Vem de uma de duas fontes:

1. **Um JWT de sessão Clerk válido** → aí o `OPTIONS`/`GET` autenticado revela o contrato real
   (com teto de 2000 req/60s, medido na Fatia 2). É o caminho mais barato e definitivo.
2. **Disasm HBC 96** (precisa de `hermes-dec`/engine própria) — caro em Termux e proibido pelo
   ambiente. Só se a via 1 falhar.

Nada mais a extrair por grep sem virar especulação. Encerro a RE estática aqui.
