-- 0029_understat_cache.sql
--
-- Cache do xG do Understat (top-6 europeu), primeira fonte da cascata de xG.
--
-- POR QUE EXISTE: o Understat não tem API. A temporada inteira vem embutida em
-- UM payload dentro do HTML da página da liga (`var teamsData = JSON.parse`).
-- Baixar essa página a cada análise seria caro, e o site já ficou fora do ar
-- por dias ("We will come back soon") — sem cache, a fonte 1 da cascata
-- simplesmente desaparece nesses períodos.
--
-- DUAS LINHAS POR LIGA+TEMPORADA, de propósito:
--   '<LIGA>:<ANO>'          -> times   (data = UnderstatTeam[])
--   '<LIGA>:<ANO>:players'  -> jogadores (data = UnderstatPlayer[])
-- A tabela de jogadores tem ~500 entradas; guardá-la na mesma linha da tabela
-- de times faria toda leitura de TIME trafegar meio megabyte à toa.
--
-- TTL é de LEITURA (12h, aplicado em `understatStore.ts`): a linha vencida
-- continua no banco e serve de fallback quando o refetch falha.
--
-- Idempotente: pode rodar duas vezes sem erro.

CREATE TABLE IF NOT EXISTS understat_cache (
  id          text PRIMARY KEY,
  league      text NOT NULL,
  season      integer NOT NULL,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

--> statement-breakpoint

-- Varredura de linhas vencidas / relatório de frescor.
CREATE INDEX IF NOT EXISTS understat_cache_updated_idx ON understat_cache (updated_at);
