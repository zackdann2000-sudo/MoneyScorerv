-- 0030_ai_report.sql
--
-- Auditoria da aba "IA Analista" — arquitetura quantitativa em duas camadas.
--
-- POR QUE EXISTE: a geração de texto passou a ter duas etapas (o QUANT devolve
-- um JSON de seis blocos; o EDITOR escreve a peça). Sem guardar o que cada
-- camada produziu, não há como provar depois de onde saiu um número nem revisar
-- prompt com evidência. Esta tabela guarda os TRÊS artefatos de cada geração:
--
--   input       o JSON enviado ao quant (motor + hub_bookmaker_odd + árbitro)
--   quant       o JSON normalizado (o que a tela mostra no bloco retrátil)
--   quant_raw   a resposta crua do modelo (o que ele respondeu de fato)
--   texto       a peça final do editor   | texto_bruto = idem, integral
--
-- `confianca` e `veredito` ficam em coluna própria porque é o que se consulta em
-- série ("quantas vezes o freio de mão rebaixou para sem_aposta?").
--
-- `fixture_id` é nullable de propósito: geração avulsa (teste de prompt, jogo
-- fora do Hub) não pode exigir fixture, e ON DELETE CASCADE apaga a trilha
-- junto com a fixture — é o mesmo comportamento das outras tabelas do Hub.
--
-- Idempotente: pode rodar duas vezes sem erro.

CREATE TABLE IF NOT EXISTS hub_ai_report (
  id            bigserial PRIMARY KEY,
  fixture_id    integer REFERENCES hub_fixture(id) ON DELETE CASCADE,
  status        text NOT NULL,
  modelo        text,
  input         jsonb,
  quant         jsonb,
  quant_raw     text,
  texto         text,
  texto_bruto   text,
  confianca     integer,
  veredito      text,
  latencia_ms   integer,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hub_ai_report_status_chk CHECK (status IN ('ok', 'erro'))
);

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS hub_ai_report_fixture_idx ON hub_ai_report (fixture_id, created_at);
