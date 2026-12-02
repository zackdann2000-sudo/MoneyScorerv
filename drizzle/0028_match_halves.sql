-- 0028 — Estatísticas por TEMPO (1º/2º) de jogos encerrados, fonte Bzzoiro.
--
-- Resolve o buraco dos mercados de 1º tempo do Tips Radar (cartões, escanteios,
-- finalizações, chutes no gol, impedimentos) que hoje aparecem "Indisponível"
-- porque a ESPN não separa por período e a API-Football está suspensa.
--
-- O fornecedor `/events/{id}/stats/` devolve `stats.first_half.home/away` e
-- `stats.second_half.home/away` com as mesmas 41 métricas da partida inteira;
-- guardamos só um subconjunto curado por tempo (corners, cards, shots, sot,
-- offsides, fouls, saves) — linha pequena, formato estável.
--
-- Quem escreve: SÓ o cron (`?acao=halves` -> `sincronizarHalves`). Jogo
-- encerrado é imutável, então a linha nunca é atualizada por "mudou o jogo":
-- o upsert é idempotente por `id`.
-- Quem lê: `halvesPorEspnIds` (join por `espn_id` com o histórico do time).
-- Jogo sem linha aqui -> mercado de 1º tempo continua "Indisponível".
--
-- Arquivos relacionados:
--   src/db/schema.ts                               tabela matchHalvesCache
--   scripts/apply-match-halves-migration.mjs       aplica esta migration
--   src/lib/hub/bzzoiro-hub.ts                      bzHalfStatsForEvent
--   src/lib/hub/halvesSync.ts                       sincronizarHalves (cron)

CREATE TABLE IF NOT EXISTS "match_halves_cache" (
	"id" text PRIMARY KEY NOT NULL,
	"espn_id" text,
	"fixture_id" integer,
	"bzzoiro_event_id" text,
	"home_espn_id" text DEFAULT '' NOT NULL,
	"away_espn_id" text DEFAULT '' NOT NULL,
	"league" text DEFAULT '' NOT NULL,
	"match_date" timestamp with time zone,
	"first_half" jsonb,
	"second_half" jsonb,
	"source" text DEFAULT 'bzzoiro' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_halves_espn_idx" ON "match_halves_cache" ("espn_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_halves_bz_idx" ON "match_halves_cache" ("bzzoiro_event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_halves_league_date_idx" ON "match_halves_cache" ("league","match_date");
