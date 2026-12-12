-- =====================================================================
-- Ledger público — push, proveniência do resultado e odd justa
--
-- POR QUE ESTE ARQUIVO É ESCRITO À MÃO
--
-- `drizzle-kit generate` produziu uma migração que tentava recriar colunas
-- que JÁ existem em produção (odd_abertura, odd_fechamento, clv_pct,
-- fechamento_em, motivo) e tabelas de outros módulos. O snapshot do Drizzle
-- está atrasado em relação ao banco — drift histórico, anterior a esta tarefa.
-- Rodar aquela migração falharia com "column already exists" no meio do
-- caminho, deixando a transação pela metade.
--
-- Então este é o delta REAL, em SQL idempotente: pode rodar duas vezes sem
-- estragar. Não entra no _journal do Drizzle de propósito — misturar SQL
-- manual num journal desincronizado só cria mais drift.
--
-- Aplicar: psql "$DATABASE_URL" -f drizzle/sql/0022_ledger_push.sql
-- =====================================================================

BEGIN;

-- 1) Odd justa como COLUNA (não só dentro de motivo): o ledger ordena por ela.
ALTER TABLE value_bet_history ADD COLUMN IF NOT EXISTS odd_justa real;

-- 2) Proveniência do resultado: 'espn' | 'api-football' | 'both'.
ALTER TABLE value_bet_history ADD COLUMN IF NOT EXISTS settled_source text;

-- 3) Por que a linha não fechou pelo caminho normal:
--    'push-line' | 'abandoned' | 'no-result' | 'no-stats' | 'source-conflict'.
ALTER TABLE value_bet_history ADD COLUMN IF NOT EXISTS settlement_note text;

-- 4) Backfill da odd justa. É derivável com EXATIDÃO de prob_modelo
--    (odd justa = 1/prob), diferente de λ/xG que não foram congelados.
--    Só preenche o que está nulo: nunca sobrescreve valor já congelado.
UPDATE value_bet_history
   SET odd_justa = ROUND((1.0 / prob_modelo)::numeric, 3)
 WHERE odd_justa IS NULL
   AND prob_modelo > 0
   AND prob_modelo < 1;

-- 5) PUSH no status. Sem isto o Postgres rejeita a liquidação corrigida.
ALTER TABLE value_bet_history DROP CONSTRAINT IF EXISTS vbh_status_chk;
ALTER TABLE value_bet_history ADD CONSTRAINT vbh_status_chk
  CHECK (status IN ('pendente', 'green', 'red', 'push'));

-- 6) Índices do ledger público.
CREATE INDEX IF NOT EXISTS vbh_settled_at_idx ON value_bet_history (settled_at);
CREATE INDEX IF NOT EXISTS vbh_odd_justa_idx  ON value_bet_history (odd_justa);

COMMIT;

-- Conferência pós-migração (roda fora da transação, só leitura):
--   SELECT status, count(*) FROM value_bet_history GROUP BY status;
--   SELECT count(*) FILTER (WHERE odd_justa IS NOT NULL) AS com_odd_justa,
--          count(*) AS total FROM value_bet_history;
