#!/usr/bin/env node
/**
 * DRY-RUN de um jogo: mostra o que o fallback devolveria para as duas equipes,
 * sem gravar nada e sem tocar na resposta pública.
 *
 * Serve para conferir o vínculo `external_team_id` num jogo de verdade: a
 * resolução aparece com a origem ("por id" ou "por nome"), que é justamente o
 * que pode dar errado.
 *
 *   npm run fallback:dryrun-jogo -- --match 401841336 --league bra.1
 *   npm run fallback:dryrun-jogo -- --league bra.2          # pega o próximo jogo
 *
 * Somente leitura: não escreve no banco.
 */
import "dotenv/config";
import pg from "pg";
import { normName } from "../src/lib/playerKey.ts";

const args = process.argv.slice(2);
const flag = (nome) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true) : undefined;
};
const LEAGUE = (flag("league") && flag("league") !== true ? String(flag("league")) : "bra.1");
const MATCH = flag("match") && flag("match") !== true ? String(flag("match")) : null;

const URL_SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer";

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

/** Escolhe o próximo jogo da liga quando --match não foi passado. */
async function acharJogo() {
  const sb = await json(`${URL_SITE}/${LEAGUE}/scoreboard`);
  const ev = (sb.events || [])[0];
  if (!ev) throw new Error(`sem eventos em ${LEAGUE}`);
  return String(ev.id);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

let falhou = false;
try {
  await client.connect();
  const mapa = (
    await client.query(`select team_key, team_name, external_team_id, country_code, division from fallback_team_map`)
  ).rows;

  const matchId = MATCH || (await acharJogo());
  const sm = await json(`${URL_SITE}/${LEAGUE}/summary?event=${matchId}`);
  const comp = sm?.header?.competitions?.[0];
  const cs = comp?.competitors || [];
  if (!cs.length) throw new Error("jogo sem competidores no summary");

  const rosters = sm?.rosters || [];
  console.log(`\n=== ${LEAGUE} · jogo ${matchId} ===`);
  console.log(`${comp?.date?.slice(0, 10) || "?"} · status ${comp?.status?.type?.description || "?"}`);
  /* Mesma regra de `normLineups` no app: titular E com lugar no campo. A ESPN
     manda um roster "provável" sem `formationPlace` — isso não é escalação. */
  const oficial = rosters.filter((r) =>
    (r?.roster || []).some((p) => p?.starter && Number(p?.formationPlace || 0) > 0)
  );
  console.log(`escalação oficial na API: ${oficial.length ? "SIM (" + oficial.map((r) => r.team?.displayName).join(", ") + ")" : "NÃO → é aqui que o fallback entra"}`);

  for (const c of cs) {
    const t = c.team || {};
    const nome = t.displayName || "";
    const id = String(t.id || "");
    console.log(`\n— ${c.homeAway === "home" ? "mandante" : "visitante"}: ${nome} (id ${id})`);

    /* Mesma ordem do resolverTimeNoMapa: id primeiro, nome depois. */
    let porId = mapa.find((m) => String(m.external_team_id || "") === id);
    let origem = "id";
    if (!porId) {
      const candidatos = mapa.filter((m) => normName(m.team_name) === normName(nome));
      if (candidatos.length === 1) {
        porId = candidatos[0];
        origem = "nome";
      } else if (candidatos.length > 1) {
        console.log(`   ⚠ nome ambíguo no mapa: ${candidatos.map((x) => x.team_key).join(", ")} → fallback NÃO serve (precisa de external_team_id)`);
      }
    }

    if (!porId) {
      console.log("   fallback: sem vínculo no mapa → nenhum elenco");
      continue;
    }

    const plantel = await client.query(
      `select position, name, verified from fallback_players where team_key = $1 and ativo`,
      [porId.team_key],
    );
    const grupos = {};
    for (const p of plantel.rows) (grupos[p.position] = grupos[p.position] || []).push(p.name);
    const naoVerif = plantel.rows.filter((p) => !p.verified).length;
    console.log(`   fallback: ${porId.team_key} · ${porId.team_name} (resolvido por ${origem})`);
    console.log(`   ${plantel.rowCount} jogadores · ${naoVerif} não verificados`);
    for (const pos of ["GOL", "ZAG", "MEI", "ATA"]) {
      if (grupos[pos]) console.log(`     ${pos}: ${grupos[pos].slice(0, 6).join(", ")}${grupos[pos].length > 6 ? " …" : ""}`);
    }
  }
  await client.end();
} catch (e) {
  falhou = true;
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
}
if (falhou) process.exit(1);
