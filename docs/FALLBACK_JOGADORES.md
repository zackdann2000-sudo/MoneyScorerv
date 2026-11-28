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
npm run data:import-boleiros           # import em DRY-RUN (padrão, não grava)
npm run data:import-boleiros -- --aplicar
```

Os dois scripts são idempotentes: rodar duas vezes não duplica linha, não muda
`updated_at` e não reescreve nada que esteja igual.

## Tabelas

- `fallback_team_map` — `team_key` do arquivo (`br_0`) → nome do clube real.
  Só 9 times estão mapeados (Brasileirão `br_0`..`br_8`). O JSON não traz nomes,
  então este mapa é preenchido **à mão, um a um**, conferindo os jogadores.
- `fallback_players` — 15.200 jogadores. Chave natural
  `(team_key, position, name_norm)`. `ativo=false` quando o jogador sai do
  arquivo (nunca `DELETE`).

Time sem linha em `fallback_team_map` → o plantel existe no banco mas **não é
servido**: preferimos vazio a arriscar o plantel do time errado.

## Uso no código

```ts
import { plantelComFallback } from "@/lib/fallbackPlayersDb";

const { squad, fonte, fallbackAdicionado } = await plantelComFallback(apiXi, {
  teamName: "Flamengo",           // ou externalTeamId / teamKey
});
// squad = XI da API intacto + fallback só do que faltava
// fonte = "api" | "misto" | "fallback"
```

Para marcar na UI o jogador que não foi verificado:

```ts
import { ehFallback } from "@/lib/fallbackPlayers";
if (ehFallback(p) && p.naoVerificado) mostrarAsterisco(p.name);
```

## Pendências conhecidas

- 751 times sem mapa (`external_team_id` nulo) — precisam de `fallback_team_map`
  antes de servirem de escalação.
- 952 homônimos entre times diferentes (Fofana ×9, Müller ×8). Nunca deduplicar
  por nome global: a chave sempre inclui o time.
- 3 sobrenomes repetidos dentro do mesmo time (`sa_7`, `sa_13`) — por isso a
  posição faz parte da chave natural.
