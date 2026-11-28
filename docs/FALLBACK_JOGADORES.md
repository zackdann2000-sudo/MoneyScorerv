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
npm run data:import-boleiros           # import em DRY-RUN (padrão, não grava)
npm run data:import-boleiros -- --aplicar

npm run fallback:list-unmapped                     # cobertura por país
npm run fallback:list-unmapped -- --pais pt        # elencos dos times sem mapa
npm run fallback:link-team -- --list               # quem já tem external_team_id
npm run fallback:link-team -- --league por.1 --pais pt --dry-run
npm run fallback:link-team -- --team-key pt_0 --external-id 1929 --aplicar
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

Se o id aponta para um clube e o nome para outro, o **ID vence**.
O modo automático de `fallback:link-team` grava **só casamento exato**; nomes
parecidos viram sugestão para conferência manual.

## Tabelas

- `fallback_team_map` — `team_key` do arquivo (`br_0`) → nome do clube real.
  Fonte única: `data/fallback-team-map.json`, aplicada por `data:seed-teammap`.
  O JSON do Boleiros não traz nomes, então este mapa é preenchido **à mão, um a
  um**, conferindo os elencos. Hoje: **Série A completa** (`br_0`..`br_19`) +
  **Portugal top-5** (`pt_0`..`pt_4`) = 25 times, 22 com `external_team_id`.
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
- `br_16` Fortaleza, `br_17` Juventude e `br_18` Sport Recife estão no arquivo
  mas **não** na `bra.1` de 2026 da ESPN (caem na Série B): ficam sem
  `external_team_id` até alguém rodar o vínculo pela `bra.2`.
- 952 homônimos entre times diferentes (Fofana ×9, Müller ×8). Nunca deduplicar
  por nome global: a chave sempre inclui o time.
- 3 sobrenomes repetidos dentro do mesmo time (`sa_7`, `sa_13`) — por isso a
  posição faz parte da chave natural.
