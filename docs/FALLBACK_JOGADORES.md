# Fallback de jogadores (Boleiros v6) — runbook

Base **auxiliar** de nomes de jogadores para o Screener e as Escalações. A API
continua sendo a fonte primária: o fallback só preenche o que ela não trouxe.

## Regras que o código garante

| Regra | Onde |
|---|---|
| 1. Nada é inventado | `scripts/import-boleiros.ts` aborta se as contagens do arquivo mudarem (15.200 jogadores / 1.069 `*` / 760 times / 20 por time) |
| 2. O `*` é preservado | coluna `name` guarda o texto do arquivo **com** asterisco; `verified=false` marca o caso; `cleanPlayerName()` tira o `*` só na exibição |
| 3. API não é sobrescrita | `mergeSquad()` descarta todo fallback cujo nome normalizado já exista na API; o `ON CONFLICT` do import só atualiza `source='boleiros_v6'` |

## Comandos

```bash
npm run data:audit-boleiros            # auditoria do JSON (só leitura)
npm run db:migrate-fallback            # aplica drizzle/0027_fallback_players.sql
npm run db:migrate-fallback -- --dry-run
npm run data:seed-teammap              # mapa slot -> clube (data/fallback-team-map.json)
npm run data:seed-teammap -- --dry-run
npm run data:seed-teammap -- --prune   # remove do banco slots que saíram do JSON
npm run data:import-boleiros           # import em DRY-RUN (padrão, não grava)
npm run data:import-boleiros -- --aplicar

npm run fallback:list-unmapped                     # cobertura por país
npm run fallback:list-unmapped -- --pais pt        # elencos dos times sem mapa
npm run fallback:link-team -- --list               # quem já tem external_team_id
npm run fallback:link-team -- --league por.1 --pais pt --dry-run
npm run fallback:link-team -- --league bra.2 --pais br --divisao 2 --aplicar
npm run fallback:link-team -- --team-key pt_0 --external-id 1929 --aplicar
npm run fallback:dryrun-jogo -- --league bra.2     # o que o fallback devolveria
```

Os três primeiros scripts são idempotentes: rodar duas vezes não duplica linha,
não muda `updated_at` e não reescreve nada que esteja igual. O seed do mapa
preserva `fallback_team_map.external_team_id` (vínculo com a API não é zerado
por reseed).

## Ordem de resolução do time (importante)

`resolverTimeNoMapa` decide em três passos, nesta ordem:

1. **`external_team_id`** — vínculo estável; imune a mudança de grafia.
2. **nome exato normalizado** — só quando o id não está mapeado.
3. **nada** — o fallback não serve plantel (melhor vazio que o time errado).

Se o id aponta para um clube e o nome para outro, o **ID vence**. E se **dois
slots do mapa reivindicam o mesmo clube** (é o caso de Fortaleza: `br_16` e
`br_22`), o nome **não resolve** — só o `external_team_id` desempata. Um id
também nunca é gravado em dois slots (`fallback:link-team` recusa).
O modo automático de `fallback:link-team` grava **só casamento exato**; nomes
parecidos viram sugestão para conferência manual.

## Tabelas

- `fallback_team_map` — `team_key` do arquivo (`br_0`) → nome do clube real.
  Fonte única: `data/fallback-team-map.json`, aplicada por `data:seed-teammap`.
  O JSON do Boleiros não traz nomes, então este mapa é preenchido **à mão, um a
  um**, conferindo os elencos. Hoje: **Série A** (`br_0`..`br_19`) + **14 da
  Série B** + **Portugal top-5** + **Serie A italiana** (`it_0`..`it_19`) = 58
  times, 52 com `external_team_id`.
- `fallback_players` — 15.200 jogadores. Chave natural
  `(team_key, position, name_norm)`. `ativo=false` quando o jogador sai do
  arquivo (nunca `DELETE`).

Time sem linha em `fallback_team_map` → o plantel existe no banco mas **não é
servido**: preferimos vazio a arriscar o plantel do time errado.

## Uso no código

**Escalação (rota `/api/matches/[id]`)** — quando a ESPN não publicou a
escalação dos dois times e o usuário é VIP, a resposta traz
`squadFallback: { home, away, source: "boleiros_v6" }` (ou `null`). Free nunca
recebe. Falha de banco vira `null`, não 502.

**Na UI** (`src/components/ElencoBase.tsx`) — o fallback nunca é desenhado no
campo tático: não tem formação nem ordem de posição. Vira uma lista por posição
com o selo **✱ Elenco base** e asterisco em quem a fonte não confirmou, mais o
rodapé "não é a escalação oficial". Onde aparece:

| Tela | Condição |
|---|---|
| `InfoTabs` → FORMAÇÕES | abaixo da escalação provável |
| `InfoTabs` → JOGADORES → CAMPO | quando não há XI da API |
| `/supertips/jogo/[id]` → Escalações | quando não há XI da API |

O selo e o asterisco só aparecem quando o payload é fallback **e** o usuário é
VIP: a rota calcula `squadFallback` dentro de `if (vip && !lineups.official)` e
as três telas renderizam o card dentro do ramo `vip`. Free recebe `null`
(verificado na rota real) e cai no `VipLock`.

`npm run test:elenco-base` renderiza o componente com `react-dom/server` e
confere o HTML: 1 selo "Elenco base", asterisco **apenas** nos não verificados,
rodapé "não é a escalação oficial".

**Plantel em código:**

```ts
import { plantelComFallback, elencoBaseDoTimeDaPartida } from "@/lib/fallbackPlayersDb";

const { squad, fonte, fallbackAdicionado } = await plantelComFallback(apiXi, { teamName: "Flamengo" });
const base = await elencoBaseDoTimeDaPartida({ teamName: "Flamengo" }); // null se não mapeado
// squad = XI da API intacto + fallback só do que faltava; fonte = "api" | "misto" | "fallback"
```

## Pendências conhecidas

- 735 times sem mapa (`external_team_id` nulo) — o mapa tem Série A (BR) e o
  top-5 de Portugal. Use `fallback:list-unmapped -- --pais <código>` para ver os
  elencos e identificar os clubes.
- **Fortaleza aparecia duas vezes no arquivo** (`br_16` na faixa da Série A e
  `br_22` na da Série B). Resolvido: `br_22` é o slot atual (`id 6272`) e `br_16`
  saiu do mapa (`--prune`). O plantel de `br_16` continua em `fallback_players`,
  apenas não é servido.
- `br_25` Paysandu, `br_32` Amazonas, `it_14` Verona e `it_17` Empoli não estão
  nas ligas da ESPN (`bra.1`/`bra.2`/`ita.1`): sem `external_team_id`, só casam
  por nome (e o nome deles é único no mapa).
- A Série B está com os elencos mais misturados do arquivo (jogadores de outras
  janelas de transferência). O mapa aponta o clube; o elenco pode estar
  desatualizado — por isso a UI marca "Elenco base" e não "escalação".
- 952 homônimos entre times diferentes (Fofana ×9, Müller ×8). Nunca deduplicar
  por nome global: a chave sempre inclui o time.
- 3 sobrenomes repetidos dentro do mesmo time (`sa_7`, `sa_13`) — por isso a
  posição faz parte da chave natural.
