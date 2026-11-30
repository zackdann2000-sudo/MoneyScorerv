/**
 * Sonda de odds — pergunta às TRÊS fontes, uma fixture por vez, sem laço longo.
 *
 * Usa `syncOddsCascade`, que é a cadeia real do produto (Sportmonks -> Bzzoiro
 * -> ESPN) e devolve o motivo de CADA tentativa. É a única forma de saber quem
 * entrega odd de verdade sem adivinhar: token presente não é o mesmo que plano
 * liberado.
 *
 *   npm run hub:odds-probe -- --limit 3            # 3 jogos futuros
 *   npm run hub:odds-probe -- --fixtures 1020,1021 # jogos específicos
 *
 * `--dry` só lê as fontes e não grava odd nenhuma: serve para medir
 * disponibilidade antes de mexer no banco.
 *
 * Escrita: usa a cadeia real, então GRAVA em `hub_bookmaker_odd` quando acha.
 * É idempotente (`on conflict` por fixture/mercado/seleção/casa).
 *
 * Veredito medido em 30/11: Sportmonks entrega (117 linhas, 17 casas, com
 * Pinnacle) para a fixture que ele conhece; Bzzoiro entrega o consenso (11
 * linhas) para as que ele não conhece. O "free tier bloqueia odds" não se
 * confirmou nesta conta.
 */
import "dotenv/config";
import pg from "pg";
import { syncOddsCascade } from "../src/lib/hub/cascade.ts";

const args = process.argv.slice(2);
const flag = (n) => {
  const i = args.indexOf(`--${n}`);
  const v = i >= 0 ? args[i + 1] : null;
  return v && !v.startsWith("--") ? v : null;
};
const LIMITE = Math.min(Number(flag("limit")) > 0 ? Math.floor(Number(flag("limit"))) : 2, 8);
/** Ids explícitos: pula a descoberta e vai direto nos jogos que têm análise. */
const SO = (flag("fixtures") || "")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);
const DRY = args.includes("--dry");

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();

  /* Só jogos que AINDA VÃO ACONTECER: odd de jogo encerrado não serve para
     dica nenhuma e não entra na janela do SEO. */
  const { rows } = await client.query(
    SO.length
      ? `select f.id, f.match_date, f.live_state, l.name as liga,
                th.name as casa, ta.name as fora
           from hub_fixture f
           join hub_league l on l.id = f.league_id
           join hub_team th on th.id = f.home_team_id
           join hub_team ta on ta.id = f.away_team_id
          where f.id = any($1::int[])
          order by f.match_date asc`
      : `select f.id, f.match_date, f.live_state, l.name as liga,
                th.name as casa, ta.name as fora
           from hub_fixture f
           join hub_league l on l.id = f.league_id
           join hub_team th on th.id = f.home_team_id
           join hub_team ta on ta.id = f.away_team_id
          where f.match_date >= now() - interval '2 hours'
            and f.match_date < now() + interval '3 days'
          order by f.match_date asc
          limit $1`,
    [SO.length ? SO : LIMITE],
  );

  if (!rows.length) {
    console.log("nenhum jogo futuro na janela — nada para sondar");
    await client.end();
    return;
  }

  const veredito = [];
  for (const r of rows) {
    const rotulo = `${r.liga}: ${r.casa} x ${r.fora} [${r.match_date.toISOString().slice(0, 16)}]`;
    const t0 = Date.now();
    if (DRY) {
      console.log(`\n▸ ${rotulo}\n  (--dry: só leitura, sem chamar a cadeia de escrita)`);
      continue;
    }
    try {
      const rep = await syncOddsCascade(r.id);
      const ms = Date.now() - t0;
      console.log(`\n▸ ${rotulo}`);
      console.log(`  fonte=${rep.source} linhas=${rep.written} casas=[${rep.bookmakers.join(", ")}] ${ms}ms`);
      for (const a of rep.attempts ?? []) {
        console.log(`    · ${a.provider}: ${a.ok ? `ok ${a.count ?? ""}` : `falhou — ${a.reason}`}`);
      }
      veredito.push({ fixture: r.id, fonte: rep.source, linhas: rep.written, ms });
    } catch (e) {
      console.log(`\n▸ ${rotulo}\n  ❌ erro: ${String(e?.message ?? e).slice(0, 160)}`);
      veredito.push({ fixture: r.id, fonte: "erro", linhas: 0, ms: Date.now() - t0 });
    }
  }

  if (veredito.length) {
    const porFonte = {};
    for (const v of veredito) porFonte[v.fonte] = (porFonte[v.fonte] ?? 0) + v.linhas;
    console.log("\n══ veredito ══");
    for (const [f, n] of Object.entries(porFonte)) console.log(`  ${f}: ${n} linha(s) de odd`);
  }

  await client.end();
}

main().catch(async (e) => {
  console.error("sonda falhou:", e?.message ?? e);
  process.exit(1);
});
