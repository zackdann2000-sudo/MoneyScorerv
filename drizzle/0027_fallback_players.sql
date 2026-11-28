-- 0027 — Base auxiliar de jogadores (fallback do Screener/Escalações).
--
-- Destino: `boleiros_nomes_reais_v6.json` (15.200 jogadores, 760 times de 23
-- países). Fonte PRIMÁRIA continua sendo a API; estas tabelas só preenchem o
-- vazio, nunca sobrescrevem dado de API.
--
-- Arquivos relacionados:
--   scripts/apply-fallback-players-migration.mjs   aplica esta migration
--   scripts/import-boleiros.ts                     importa o JSON
--   src/lib/fallbackPlayers.ts                     mergeSquad (API vence)
--   src/lib/fallbackPlayersDb.ts                   leitura

CREATE TABLE "fallback_team_map" (
	"id" serial PRIMARY KEY NOT NULL,
	-- Chave do arquivo ("br_0"). O JSON não traz nome de time, então o vínculo
	-- com o clube real só pode existir aqui, preenchido à mão.
	"team_key" text NOT NULL,
	"team_name" text NOT NULL,
	"country_code" text NOT NULL,
	"division" smallint NOT NULL,
	-- Preenchido quando o clube for ligado a um id de API (ESPN). Nulo = ainda
	-- não ligado; o fallback continua sem servir como escalação desse time.
	"external_team_id" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fallback_team_map_team_key_unique" UNIQUE("team_key"),
	CONSTRAINT "fallback_team_map_country_chk" CHECK (length("country_code") = 2),
	CONSTRAINT "fallback_team_map_division_chk" CHECK ("division" between 1 and 3)
);
--> statement-breakpoint

CREATE TABLE "fallback_players" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_key" text NOT NULL,
	"country_code" text NOT NULL,
	"division" smallint NOT NULL,
	-- A divisão não está no arquivo: vem da faixa do índice do slot
	-- (0-19 D1, 20-39 D2, 40-59 D3). Fica registrado de onde veio.
	"division_source" text DEFAULT 'inferida_por_faixa' NOT NULL,
	"position" text NOT NULL,
	-- Nome como está no arquivo, COM o asterisco quando não verificado.
	"name" text NOT NULL,
	-- Chave de casamento: sem acento, minúscula, só a-z e espaço.
	"name_norm" text NOT NULL,
	-- FALSE quando o nome terminava em `*` (não confirmado por fonte).
	"verified" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'boleiros_v6' NOT NULL,
	"source_version" text DEFAULT '' NOT NULL,
	-- Jogador que sumiu do arquivo vira ativo=false (nunca DELETE: histórico).
	"ativo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Chave natural. `position` faz parte dela porque o arquivo tem 3 casos de
	-- sobrenome repetido no MESMO time em posições diferentes (sa_7, sa_13:
	-- Al-Ghamdi, Al-Rashidi) — são pessoas distintas, não duplicata.
	CONSTRAINT "fallback_players_natural_unique" UNIQUE("team_key","position","name_norm"),
	CONSTRAINT "fallback_players_position_chk" CHECK ("position" in ('GOL','ZAG','MEI','ATA')),
	CONSTRAINT "fallback_players_country_chk" CHECK (length("country_code") = 2),
	CONSTRAINT "fallback_players_division_chk" CHECK ("division" between 1 and 3)
);
--> statement-breakpoint

CREATE INDEX "fallback_players_country_division_idx" ON "fallback_players" ("country_code","division");
--> statement-breakpoint
CREATE INDEX "fallback_players_name_norm_idx" ON "fallback_players" ("name_norm");
--> statement-breakpoint
CREATE INDEX "fallback_players_team_key_idx" ON "fallback_players" ("team_key");
--> statement-breakpoint

-- Seed inicial do mapa de times (Brasileirão Série A, br_0..br_8).
-- Deduzido pelo usuário a partir dos jogadores e conferido contra os elencos do
-- arquivo. `ON CONFLICT DO NOTHING` para rodar a migration duas vezes sem erro
-- e para nunca sobrescrever um mapa ajustado depois.
INSERT INTO "fallback_team_map" ("team_key","team_name","country_code","division","source") VALUES
	('br_0','Flamengo','br',1,'manual:usuario'),
	('br_1','Palmeiras','br',1,'manual:usuario'),
	('br_2','Atlético Mineiro','br',1,'manual:usuario'),
	('br_3','Cruzeiro','br',1,'manual:usuario'),
	('br_4','São Paulo','br',1,'manual:usuario'),
	('br_5','Botafogo','br',1,'manual:usuario'),
	('br_6','Fluminense','br',1,'manual:usuario'),
	('br_7','Internacional','br',1,'manual:usuario'),
	('br_8','Grêmio','br',1,'manual:usuario')
ON CONFLICT ("team_key") DO NOTHING;
