#!/usr/bin/env node
/**
 * Liga (ou lista) o `external_team_id` de `fallback_team_map` — o vínculo que
 * faz a busca do fallback casar por ID em vez de por nome.
 *
 * Por que existe: o nome que a API devolve muda ("Sporting" × "Sporting CP" ×
 * "Sp. CP"), o ID não. Com o ID preenchido, `resolverTimeNoMapa` acerta o clube
 * mesmo se a fonte renomear.
 *
 * TRÊS MODOS (nenhum deles inventa clube):
 *
 *   1) lista o estado atual
 *      npm run fallback:link-team -- --list
 *
 *   2) vincula um time à mão (o id vem da fonte, não daqui)
 *      npm run fallback:link-team -- --team-key pt_0 --external-id 1929
 *      npm run fallback:link-team -- --team-key pt_0 --external-id 1929 --dry-run
 *
 *   3) casa automaticamente com a lista de times de uma liga da ESPN
 *      npm run fallback:link-team -- --league por.1 --pais pt --dry-run
 *      npm run fallback:link-team -- --league por.1 --pais pt --aplicar
 *
 * O modo 3 só grava casamento EXATO de nome normalizado. Nomes parecidos
 * ("FC Porto" × "Porto") aparecem como sugestão e NÃO são gravados — ligar o
 * clube errado é pior do que não ter vínculo.
 */
import "dotenv/config";
import pg from "pg";
import { normName } from "../src/lib/playerKey.ts";

const args = process.argv.slice(2);
const flag = (nome) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true) : undefined;
};
const LIST = !!flag("list");
const TEAM_KEY = flag("team-key") && flag("team-key") !== true ? String(flag("team-key")) : null;
const EXTERNAL_ID = flag("external-id") && flag("external-id") !== true ? String(flag("external-id")).trim() : null;
const LEAGUE = flag("league") && flag("league") !== true ? String(flag("league")) : null;
const PAIS = flag("pais") && flag("pais") !== true ? String(flag("pais")).toLowerCase() : null;
const DIVISAO = flag("divisao") && flag("divisao") !== true ? Number(flag("divisao")) : null;
const DRY = !!flag("dry-run") || !args.includes("--aplicar");

/* Tokens que não distinguem clube: "FC Porto" e "Porto" são o mesmo time. */
const RUIDO = new Set(["fc", "sc", "cf", "cd", "ac", "sl", "cs", "ca", "club", "clube", "de", "do", "da", "e", "futebol", "sad"]);

/** Assinatura tolerante — só para SUGERIR, nunca para gravar. */
function assinatura(nome) {
  return normName(nome)
    .split(" ")
    .filter((t) => t && !RUIDO.has(t))
    .sort()
    .join(" ");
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

  /* ---------------- 1) listar ---------------- */
  if (LIST || (!TEAM_KEY && !LEAGUE)) {
    const r = await client.query(
      `select team_key, team_name, country_code, division, external_team_id, source
         from fallback_team_map order by country_code, cast(split_part(team_key,'_',2) as int)`,
    );
    const comId = r.rows.filter((x) => x.external_team_id).length;
    console.log(`\n=== fallback_team_map: ${r.rowCount} time(s) · ${comId} com external_team_id ===\n`);
    for (const t of r.rows) {
      console.log(`${t.team_key.padEnd(7)} ${t.team_name.padEnd(24)} ${t.external_team_id ? "id " + t.external_team_id : "— sem id"}`);
    }
    console.log(`\nVincular:  --team-key <chave> --external-id <id>`);
    console.log(`Automático: --league por.1 --pais pt --aplicar`);
    await client.end();
    process.exit(0);
  }

  /* ---------------- 2) manual ---------------- */
  if (TEAM_KEY) {
    if (!EXTERNAL_ID) {
      console.error("❌ informe --external-id (o id do clube na fonte oficial)");
      process.exit(2);
    }
    const alvo = await client.query(`select team_key, team_name from fallback_team_map where team_key = $1`, [TEAM_KEY]);
    if (!alvo.rowCount) {
      console.error(`❌ ${TEAM_KEY} não está no mapa. Acrescente primeiro em data/fallback-team-map.json`);
      process.exit(1);
    }
    // Um id não pode apontar para dois times do arquivo.
    const conflito = await client.query(
      `select team_key, team_name from fallback_team_map where external_team_id = $1 and team_key <> $2`,
      [EXTERNAL_ID, TEAM_KEY],
    );
    if (conflito.rowCount) {
      const c = conflito.rows[0];
      console.error(`❌ id ${EXTERNAL_ID} já pertence a ${c.team_key} (${c.team_name})`);
      process.exit(1);
    }
    if (DRY) {
      console.log(`DRY-RUN: ${TEAM_KEY} (${alvo.rows[0].team_name}) → external_team_id ${EXTERNAL_ID}`);
      await client.end();
      process.exit(0);
    }
    await client.query(
      `update fallback_team_map set external_team_id = $1, updated_at = now() where team_key = $2`,
      [EXTERNAL_ID, TEAM_KEY],
    );
    console.log(`✅ ${TEAM_KEY} (${alvo.rows[0].team_name}) → external_team_id ${EXTERNAL_ID}`);
    await client.end();
    process.exit(0);
  }

  /* ---------------- 3) automático pela liga ---------------- */
  const base = PAIS ? "https://site.api.espn.com/apis/site/v2/sports/soccer/" : null;
  if (!base) {
    console.error("❌ modo automático exige --pais (para limitar a quais times do mapa comparar)");
    process.exit(2);
  }
  const resp = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${LEAGUE}/teams`);
  if (!resp.ok) throw new Error(`ESPN ${LEAGUE}/teams respondeu ${resp.status}`);
  const dados = await resp.json();
  const timesApi = (dados?.sports?.[0]?.leagues?.[0]?.teams || []).map((x) => x.team || x).filter((t) => t?.id);

  /* `--divisao` limita a comparação à faixa que acreditamos pertencer àquela
     liga. Sem isso, br_16 e br_22 (os dois "Fortaleza") disputariam o mesmo id
     da bra.2 e um deles ficaria com o vínculo errado. */
  const nosso = await client.query(
    `select team_key, team_name, external_team_id, division from fallback_team_map
      where country_code = $1 and ($2::int is null or division = $2)
      order by cast(split_part(team_key,'_',2) as int)`,
    [PAIS, DIVISAO],
  );

  /* IDs já vinculados a OUTROS times: um id não pode apontar para dois slots
     (ex.: br_16 e br_22 ambos reivindicando Fortaleza). Sem isso, o modo
     automático criaria um id duplicado e a busca por id ficaria ambígua. */
  const donoDoId = new Map();
  const todos = await client.query(`select team_key, external_team_id from fallback_team_map where external_team_id is not null`);
  for (const t of todos.rows) donoDoId.set(String(t.external_team_id), t.team_key);

  const exatos = [];
  const sugestoes = [];
  const conflitos = [];
  const usados = new Set();

  for (const t of nosso.rows) {
    const alvo = normName(t.team_name);
    const achado = timesApi.find((a) => normName(a.displayName || a.name || "") === alvo) ||
      timesApi.find((a) => normName(a.shortDisplayName || "") === alvo);
    if (achado) {
      const id = String(achado.id);
      const dono = donoDoId.get(id) || (usados.has(id) ? `(já usado nesta rodada)` : undefined);
      if (dono) {
        conflitos.push({ ...t, id, api: achado.displayName, dono });
        continue;
      }
      exatos.push({ ...t, id, api: achado.displayName });
      usados.add(id);
      continue;
    }
    const assin = assinatura(t.team_name);
    const parecido = timesApi.find((a) => !usados.has(String(a.id)) && assinatura(a.displayName || "") === assin);
    if (parecido) sugestoes.push({ ...t, id: String(parecido.id), api: parecido.displayName });
  }

  console.log(`\n=== ${LEAGUE} (${PAIS}${DIVISAO ? ` · divisão ${DIVISAO}` : ""}) · ${timesApi.length} times na fonte · ${nosso.rowCount} no mapa ===`);
  console.log(`\ncasamento exato (${exatos.length}):`);
  for (const e of exatos) console.log(`  ${e.team_key.padEnd(7)} ${e.team_name.padEnd(24)} = ${e.api}  (id ${e.id})`);
  if (sugestoes.length) {
    console.log(`\nsugestões NÃO gravadas (${sugestoes.length}) — confirme à mão:`);
    for (const s of sugestoes) console.log(`  ${s.team_key.padEnd(7)} ${s.team_name.padEnd(24)} ~ ${s.api}  (id ${s.id})`);
  }
  if (conflitos.length) {
    console.log(`\nconflitos NÃO gravados (${conflitos.length}) — o id já pertence a outro slot:`);
    for (const c of conflitos) console.log(`  ${c.team_key.padEnd(7)} ${c.team_name.padEnd(24)} ~ ${c.api} (id ${c.id}) já é de ${c.dono}`);
  }
  const semNada = nosso.rows.filter(
    (t) =>
      !exatos.some((e) => e.team_key === t.team_key) &&
      !sugestoes.some((s) => s.team_key === t.team_key) &&
      !conflitos.some((c) => c.team_key === t.team_key)
  );
  if (semNada.length) console.log(`\nsem correspondência na liga (${semNada.length}): ${semNada.map((t) => t.team_key).join(", ")}`);

  if (DRY) {
    console.log(`\nDRY-RUN: nada gravado (use --aplicar).`);
    await client.end();
    process.exit(0);
  }

  let gravados = 0;
  await client.query("begin");
  for (const e of exatos) {
    if (e.external_team_id === e.id) continue;
    await client.query(`update fallback_team_map set external_team_id = $1, updated_at = now() where team_key = $2`, [
      e.id,
      e.team_key,
    ]);
    gravados++;
  }
  await client.query("commit");
  console.log(`\n✅ ${gravados} vínculo(s) gravado(s) · ${exatos.length - gravados} já estava(m) igual(ais)`);
  await client.end();
} catch (e) {
  falhou = true;
  try {
    await client.query("rollback");
  } catch {
    /* sem transação aberta */
  }
  console.error(`❌ ${e.message}`);
  await client.end().catch(() => {});
}
if (falhou) process.exit(1);
