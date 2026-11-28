#!/usr/bin/env tsx
/**
 * Importa `boleiros_nomes_reais_v6.json` para `fallback_players`.
 *
 * IDEMPOTENTE: a chave natural é (team_key, position, name_norm), então rodar
 * duas vezes atualiza as mesmas linhas em vez de duplicar. Jogador que sumiu do
 * arquivo vira `ativo=false` (nunca DELETE).
 *
 * REGRA DE OURO: linha cuja `source` não é `boleiros_v6` (ou seja, veio de API)
 * não é tocada — o `ON CONFLICT ... DO UPDATE` tem `WHERE source='boleiros_v6'`
 * e o script conta esses casos como "pulados", não como erro.
 *
 *   npx tsx scripts/import-boleiros.ts            # dry-run (padrão, não escreve)
 *   npx tsx scripts/import-boleiros.ts --aplicar  # grava em transação única
 *
 * Valida a integridade ANTES (15.200/1.069/760 e 20 por time) e DEPOIS (mesmas
 * contagens no banco); qualquer divergência aborta sem comitar.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import { isUnverified, normName } from "../src/lib/playerKey";

const ARQUIVO = resolve(process.cwd(), "boleiros_nomes_reais_v6.json");
const APLICAR = process.argv.includes("--aplicar");
const LOTE = 500;

/** Contagens que o arquivo tem hoje. Se mudarem, o import para e avisa. */
const ESPERADO = {
  times: 760,
  jogadores: 15200,
  naoVerificados: 1069,
  porPosicao: { GOL: 2280, ZAG: 4560, MEI: 4560, ATA: 3800 } as Record<string, number>,
};

const POSICOES = new Set(["GOL", "ZAG", "MEI", "ATA"]);

type Registro = {
  teamKey: string;
  countryCode: string;
  division: number;
  position: string;
  name: string;
  nameNorm: string;
  verified: boolean;
  sourceVersion: string;
};

/** 0-19 → D1, 20-39 → D2, 40-59 → D3 (inferência que bate com o campo `obs`). */
function divisaoDoIndice(i: number) {
  if (i < 20) return 1;
  if (i < 40) return 2;
  return 3;
}

const problemas: string[] = [];
const avisos: string[] = [];

function exigir(cond: boolean, msg: string) {
  if (!cond) problemas.push(msg);
}

/* ------------------------------------------------------------------ leitura */
const bruto = readFileSync(ARQUIVO, "utf8");
const doc = JSON.parse(bruto) as {
  versao?: string;
  data?: string;
  elencos?: Record<string, Record<string, unknown>>;
};
const elencos = doc.elencos ?? {};
const sourceVersion = String(doc.versao ?? "");

const registros: Registro[] = [];
const porPosicao: Record<string, number> = {};
const timesDesconhecidos: string[] = [];
const nomesVazios: string[] = [];

for (const [teamKey, elenco] of Object.entries(elencos)) {
  const m = /^([a-z]{2})_(\d+)$/.exec(teamKey);
  if (!m) {
    timesDesconhecidos.push(teamKey);
    continue;
  }
  const countryCode = m[1];
  const division = divisaoDoIndice(Number(m[2]));

  for (const [position, lista] of Object.entries(elenco)) {
    if (!POSICOES.has(position)) {
      problemas.push(`posição desconhecida "${position}" em ${teamKey}`);
      continue;
    }
    if (!Array.isArray(lista)) {
      problemas.push(`posição "${position}" de ${teamKey} não é lista`);
      continue;
    }
    for (const brutoNome of lista) {
      // `name` guarda o texto COMO ESTÁ no arquivo, inclusive o `*` de não
      // verificado (regra de ouro nº 2). Quem exibe chama cleanPlayerName().
      const name = String(brutoNome ?? "").replace(/\s+/g, " ").trim();
      const nameNorm = normName(name);
      porPosicao[position] = (porPosicao[position] || 0) + 1;
      if (!nameNorm) {
        nomesVazios.push(`${teamKey}/${position}`);
        continue;
      }
      registros.push({
        teamKey,
        countryCode,
        division,
        position,
        name,
        nameNorm,
        verified: !isUnverified(String(brutoNome ?? "")),
        sourceVersion,
      });
    }
  }
}

/* --------------------------------------------------- validação de integridade */
exigir(Object.keys(elencos).length === ESPERADO.times, `times: esperado ${ESPERADO.times}, achado ${Object.keys(elencos).length}`);
exigir(registros.length === ESPERADO.jogadores, `jogadores: esperado ${ESPERADO.jogadores}, achado ${registros.length}`);
const naoVerificados = registros.filter((r) => !r.verified).length;
exigir(
  naoVerificados === ESPERADO.naoVerificados,
  `não verificados (*): esperado ${ESPERADO.naoVerificados}, achado ${naoVerificados}`,
);
for (const [pos, qtd] of Object.entries(ESPERADO.porPosicao)) {
  exigir(porPosicao[pos] === qtd, `posição ${pos}: esperado ${qtd}, achado ${porPosicao[pos] ?? 0}`);
}
exigir(timesDesconhecidos.length === 0, `códigos fora do padrão cc_n: ${timesDesconhecidos.join(", ")}`);
exigir(nomesVazios.length === 0, `nomes vazios: ${nomesVazios.slice(0, 5).join(", ")}`);
exigir(registros.every((r) => r.name.length >= 2), "nome curto demais (<2 caracteres)");

// A unique é (team_key, position, name_norm): duplicata aqui quebraria o ON CONFLICT.
const chaves = new Set<string>();
let dupInterna = 0;
for (const r of registros) {
  const k = `${r.teamKey}|${r.position}|${r.nameNorm}`;
  if (chaves.has(k)) dupInterna++;
  chaves.add(k);
}
exigir(dupInterna === 0, `duplicata dentro da chave natural (team_key,position,name_norm): ${dupInterna}`);

const times = Object.keys(elencos).length;
const mapeados = new Set<string>();
const porTime = new Map<string, number>();
for (const r of registros) porTime.set(r.teamKey, (porTime.get(r.teamKey) || 0) + 1);
for (const [t, n] of porTime) if (n !== 20) problemas.push(`time ${t} com ${n} jogadores (esperado 20)`);

/* ------------------------------------------------------------------- relatório */
const pct = ((naoVerificados / registros.length) * 100).toFixed(2);
console.log(`\n=== IMPORT boleiros_v6 → fallback_players ===`);
console.log(`arquivo: ${ARQUIVO}`);
console.log(`bytes: ${Buffer.byteLength(bruto).toLocaleString("pt-BR")} · versão: ${sourceVersion} · data: ${doc.data ?? "?"}`);
console.log(`modo: ${APLICAR ? "APLICAR (grava)" : "DRY-RUN (não grava)"}\n`);
console.log(`times:              ${times}`);
console.log(`jogadores:          ${registros.length}`);
console.log(`  verificados:      ${registros.length - naoVerificados}`);
console.log(`  não verificados*: ${naoVerificados} (${pct}%)`);
console.log(`posições:           ${JSON.stringify(porPosicao)}`);
console.log(`nomes normalizados únicos: ${new Set(registros.map((r) => r.nameNorm)).size}`);

if (problemas.length) {
  console.error(`\n❌ ${problemas.length} problema(s) de integridade — nada foi gravado:`);
  for (const p of problemas.slice(0, 20)) console.error(`   • ${p}`);
  process.exit(1);
}
console.log(`\n✅ integridade do arquivo OK (esperado === achado)`);

/* ------------------------------------------------------------------- banco */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL não definida");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

/** Insere/atualiza um lote. Devolve {novos, atualizados, pulados}. */
async function gravarLote(lote: Registro[]) {
  const cols = 10;
  const valores: string[] = [];
  const params: (string | number | boolean)[] = [];
  lote.forEach((r, i) => {
    const b = i * cols;
    valores.push(
      // Cast explícito: os parâmetros chegam sem tipo e o VALUES os infere como
      // text, o que quebra a coluna smallint/boolean do Postgres.
      `($${b + 1},$${b + 2},$${b + 3}::smallint,$${b + 4},$${b + 5},$${b + 6},$${b + 7}::boolean,$${b + 8},$${b + 9},$${b + 10})`,
    );
    params.push(
      r.teamKey,
      r.countryCode,
      r.division,
      r.position,
      r.name,
      r.nameNorm,
      r.verified,
      r.sourceVersion,
      "boleiros_v6",
      "inferida_por_faixa",
    );
  });
  // `xmax = 0` distingue INSERT de UPDATE no mesmo RETURNING.
  const sql = `
    insert into fallback_players
      (team_key, country_code, division, position, name, name_norm, verified, source_version, source, division_source, ativo, updated_at)
    select v.team_key, v.country_code, v.division, v.position, v.name, v.name_norm, v.verified, v.source_version, v.source, v.division_source, true, now()
    from (values ${valores.join(",")}) as v(team_key, country_code, division, position, name, name_norm, verified, source_version, source, division_source)
    on conflict (team_key, position, name_norm) do update
      set name = excluded.name,
          verified = excluded.verified,
          country_code = excluded.country_code,
          division = excluded.division,
          division_source = excluded.division_source,
          source_version = excluded.source_version,
          ativo = true,
          updated_at = now()
      where fallback_players.source = 'boleiros_v6'
        -- Idempotência de verdade: linha já idêntica não é reescrita, então
        -- updated_at não muda e o segundo import reporta 0 atualizações.
        and (fallback_players.name, fallback_players.verified, fallback_players.ativo,
             fallback_players.country_code, fallback_players.division, fallback_players.source_version)
            is distinct from
            (excluded.name, excluded.verified, true,
             excluded.country_code, excluded.division, excluded.source_version)
    returning (xmax = 0) as inserido`;
  const r = await client.query(sql, params);
  const novos = r.rows.filter((x) => x.inserido).length;
  const afetadas = r.rowCount ?? 0;
  return { novos, atualizados: afetadas - novos, pulados: lote.length - afetadas };
}

async function main() {
  let falhou = false;
  try {
    await client.connect();

    // Estado atual (também serve para o dry-run dizer o que MUDARIA).
    const atuais = await client.query<{
      team_key: string;
      position: string;
      name_norm: string;
      name: string;
      verified: boolean;
      source: string;
      ativo: boolean;
    }>(`select team_key, position, name_norm, name, verified, source, ativo from fallback_players`);
    const mapaAtual = new Map(atuais.rows.map((r) => [`${r.team_key}|${r.position}|${r.name_norm}`, r]));

    let novos = 0;
    let iguais = 0;
    let diferentes = 0;
    let puladosFonte = 0;
    let reativados = 0;
    for (const r of registros) {
      const antigo = mapaAtual.get(`${r.teamKey}|${r.position}|${r.nameNorm}`);
      if (!antigo) {
        novos++;
        continue;
      }
      if (antigo.source !== "boleiros_v6") {
        puladosFonte++;
        continue;
      }
      if (antigo.name === r.name && antigo.verified === r.verified && antigo.ativo) iguais++;
      else {
        diferentes++;
        if (!antigo.ativo) reativados++;
      }
    }

    // Jogadores do arquivo anterior que sumiram → inativar (não DELETE).
    const chavesArquivo = new Set(registros.map((r) => `${r.teamKey}|${r.position}|${r.nameNorm}`));
    const aInativar = atuais.rows.filter(
      (a) => a.source === "boleiros_v6" && a.ativo && !chavesArquivo.has(`${a.team_key}|${a.position}|${a.name_norm}`),
    ).length;

    const mapa = await client.query<{ team_key: string; team_name: string }>(
      `select team_key, team_name from fallback_team_map`,
    );
    for (const m of mapa.rows) mapeados.add(m.team_key);

    console.log(`\n--- diff contra o banco (${atuais.rowCount} linhas hoje) ---`);
    console.log(`novos:             ${novos}`);
    console.log(`atualizados:       ${diferentes}${reativados ? ` (${reativados} reativados)` : ""}`);
    console.log(`inalterados:       ${iguais}`);
    console.log(`pulados (fonte≠boleiros): ${puladosFonte}`);
    console.log(`a inativar (sumiram do arquivo): ${aInativar}`);
    const cobertos = [...porTime.keys()].filter((t) => mapeados.has(t)).length;
    console.log(`\ntimes com mapa manual: ${mapeados.size} → cobrem ${cobertos} time(s) do arquivo`);
    console.log(`times sem mapa: ${times - cobertos} (plantel gravado, mas não servido como escalação)`);

    if (!APLICAR) {
      console.log(`\nDRY-RUN: nada foi gravado. Rode com --aplicar para efetivar.`);
      await client.end();
      process.exit(0);
    }

    await client.query("begin");
    let gravados = 0;
    let atualizadosReal = 0;
    let puladosReal = 0;
    for (let i = 0; i < registros.length; i += LOTE) {
      const lote = registros.slice(i, i + LOTE);
      const res = await gravarLote(lote);
      gravados += res.novos;
      atualizadosReal += res.atualizados;
      puladosReal += res.pulados;
    }

    const inativados = await client.query(
      `update fallback_players set ativo = false, updated_at = now()
        where source = 'boleiros_v6' and ativo = true
          and (team_key, position, name_norm) not in (
            select * from unnest($1::text[], $2::text[], $3::text[])
          )`,
      [
        registros.map((r) => r.teamKey),
        registros.map((r) => r.position),
        registros.map((r) => r.nameNorm),
      ],
    );

    // Pós-checagem dentro da transação: se divergir, rollback.
    const conf = await client.query<{ total: string; ativos: string; nao_verif: string }>(
      `select count(*)::text total,
              count(*) filter (where ativo)::text ativos,
              count(*) filter (where ativo and not verified)::text nao_verif
         from fallback_players where source = 'boleiros_v6'`,
    );
    const { total, ativos, nao_verif } = conf.rows[0];
    // A verdade é o conjunto ATIVO. Linhas inativas são histórico legítimo (nome
    // que mudou de chave, jogador que saiu do arquivo) e não invalidam o import.
    if (Number(ativos) !== ESPERADO.jogadores) throw new Error(`pós-checagem: ${ativos} ativos, esperado ${ESPERADO.jogadores}`);
    if (Number(nao_verif) !== ESPERADO.naoVerificados) {
      throw new Error(`pós-checagem: ${nao_verif} não verificados, esperado ${ESPERADO.naoVerificados}`);
    }

    await client.query("commit");
    console.log(`\n✅ aplicado: ${gravados} inseridos, ${atualizadosReal} atualizados, ${puladosReal} pulados`);
    console.log(`✅ inativados: ${inativados.rowCount}`);
    console.log(`✅ pós-checagem: ${ativos} ativos · ${nao_verif} com *`);
    if (Number(total) !== Number(ativos)) {
      console.log(`ℹ  ${Number(total) - Number(ativos)} linha(s) inativa(s) de importações anteriores (histórico, não aparece na tela)`);
    }
    await client.end();
  } catch (e) {
    falhou = true;
    try {
      await client.query("rollback");
    } catch {
      /* conexão já caiu */
    }
    console.error(`\n❌ ${(e as Error).message}`);
    await client.end().catch(() => {});
  }
  if (falhou) process.exit(1);
}

main().catch((e) => {
  console.error(`❌ ${e?.message ?? e}`);
  process.exit(1);
});
