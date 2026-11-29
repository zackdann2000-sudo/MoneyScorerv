#!/usr/bin/env node
/**
 * Sugere o clube de cada slot do arquivo Boleiros por SOBREPOSIÇÃO DE ELENCO.
 *
 * O arquivo não traz nome de time, então a identificação era humana (alguém
 * olhava os nomes). Este script automatiza a parte chata sem inventar nada: ele
 * baixa o elenco real de cada clube da liga na ESPN e conta quantos nomes do
 * slot aparecem naquele elenco. Quem tem mais coincidência é o candidato.
 *
 * Regras de segurança (as mesmas do resto da feature):
 *   • grava só quando o melhor candidato tem `--min` coincidências E abre
 *     `--margem` de vantagem sobre o segundo;
 *   • empate ou pontuação baixa vira SUGESTÃO, não vínculo;
 *   • nunca sobrescreve um time que já está no mapa.
 *
 *   npm run fallback:sugerir-elenco -- --league arg.1 --pais ar --dry-run
 *   npm run fallback:sugerir-elenco -- --league arg.1 --pais ar --aplicar
 *
 * Saída do `--aplicar`: atualiza data/fallback-team-map.json (fonte do mapa).
 * O seed e o link continuam sendo passos separados e idempotentes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { normName } from "../src/lib/playerKey.ts";

const args = process.argv.slice(2);
const flag = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true) : undefined;
};
const LEAGUE = flag("league") && flag("league") !== true ? String(flag("league")) : null;
const PAIS = flag("pais") && flag("pais") !== true ? String(flag("pais")).toLowerCase() : null;
const DIVISAO = flag("divisao") && flag("divisao") !== true ? Number(flag("divisao")) : 1;
const MIN = flag("min") && flag("min") !== true ? Number(flag("min")) : 5;
const MARGEM = flag("margem") && flag("margem") !== true ? Number(flag("margem")) : 3;
const APLICAR = args.includes("--aplicar");

if (!LEAGUE || !PAIS) {
  console.error("uso: --league arg.1 --pais ar [--divisao 1] [--min 5] [--margem 3] [--aplicar]");
  process.exit(2);
}

const ARQUIVO = resolve(process.cwd(), "boleiros_nomes_reais_v6.json");
const MAPA = resolve(process.cwd(), "data/fallback-team-map.json");
const doc = JSON.parse(readFileSync(ARQUIVO, "utf8"));
const mapa = JSON.parse(readFileSync(MAPA, "utf8"));

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const divisaoDoIndice = (i) => (i < 20 ? 1 : i < 40 ? 2 : 3);

/** Último token do nome: "Lautaro Martínez" → "martinez". */
function sobrenome(nome) {
  const partes = normName(nome).split(" ").filter(Boolean);
  return partes.length ? partes[partes.length - 1] : "";
}

async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

async function main() {
  const jaNoMapa = new Set(mapa.map((t) => t.team_key));

  const slots = Object.entries(doc.elencos)
    .filter(([k]) => {
      const [pais, idx] = k.split("_");
      return pais === PAIS && divisaoDoIndice(Number(idx)) === DIVISAO && !jaNoMapa.has(k);
    })
    .map(([k, elenco]) => {
      const nomes = Object.values(elenco).flat();
      return {
        teamKey: k,
        nomas: nomes,
        sobrenomes: new Set(nomes.map(sobrenome).filter(Boolean)),
        normas: new Set(nomes.map((n) => normName(n))),
      };
    });

  if (!slots.length) {
    console.log(`${PAIS} d${DIVISAO}: nenhum slot sem mapa. Nada a fazer.`);
    return;
  }

  const lista = await json(`${BASE}/${LEAGUE}/teams`);
  const times = (lista.sports?.[0]?.leagues?.[0]?.teams || []).map((x) => x.team || x).filter((t) => t?.id);
  console.log(`${LEAGUE}: ${times.length} times na fonte · ${slots.length} slot(s) sem mapa de ${PAIS} d${DIVISAO}`);
  console.log("baixando elencos…");

  const elencos = [];
  for (const t of times) {
    try {
      const d = await json(`${BASE}/${LEAGUE}/teams/${t.id}/roster`);
      const atletas = d.athletes || [];
      const nomes = atletas.map((a) => a.displayName || a.fullName || "").filter(Boolean);
      elencos.push({
        id: String(t.id),
        nome: t.displayName,
        normas: new Set(nomes.map((n) => normName(n))),
        sobrenomes: new Set(nomes.map(sobrenome).filter(Boolean)),
      });
    } catch {
      /* clube sem roster público: fica fora da comparação */
    }
    await pausa(120);
  }
  console.log(`${elencos.length} elenco(s) baixado(s)\n`);

  const aplicados = [];
  const fracos = [];
  const limpo = [];
  /* Um clube não pode ser o vínculo de dois slots: quando dois elencos do
     arquivo apontam para o mesmo time da fonte, um dos dois está errado (é o
     que aconteceu com Fortaleza). O primeiro fica, os demais viram sugestão. */
  const jaUsados = new Map();

  for (const slot of slots) {
    const notas = elencos
      .map((e) => {
        let cheios = 0;
        let sobre = 0;
        for (const n of slot.nomas) if (e.normas.has(normName(n))) cheios++;
        for (const s of slot.sobrenomes) if (e.sobrenomes.has(s)) sobre++;
        return { id: e.id, nome: e.nome, score: cheios * 2 + sobre, cheios, sobre };
      })
      .sort((a, b) => b.score - a.score);

    const [primeiro, segundo] = notas;
    if (!primeiro || primeiro.score < MIN) {
      limpo.push(slot.teamKey);
      continue;
    }
    const vantagem = primeiro.score - (segundo?.score ?? 0);
    if (vantagem < MARGEM) {
      fracos.push({ slot: slot.teamKey, primeiro, segundo, vantagem });
      continue;
    }
    if (jaUsados.has(primeiro.id)) {
      fracos.push({ slot: slot.teamKey, primeiro, segundo, vantagem, conflito: jaUsados.get(primeiro.id) });
      continue;
    }
    jaUsados.set(primeiro.id, slot.teamKey);
    aplicados.push({ slot: slot.teamKey, ...primeiro, vantagem });
    console.log(`${slot.teamKey.padEnd(7)} → ${primeiro.nome.padEnd(28)} score ${primeiro.score} (${primeiro.cheios} nomes cheios, ${primeiro.sobre} sobrenomes) margem ${vantagem}`);
  }

  if (fracos.length) {
    console.log(`\nSEM confiança suficiente (${fracos.length}) — confira à mão:`);
    for (const f of fracos) {
      const motivo = f.conflito
        ? `já atribuído a ${f.conflito}`
        : `margem ${f.vantagem} < ${MARGEM}`;
      console.log(
        `  ${f.slot}: ${f.primeiro.nome} (${f.primeiro.score}) vs ${f.segundo?.nome ?? "?"} (${f.segundo?.score ?? 0}) — ${motivo}`
      );
    }
  }
  if (limpo.length) console.log(`\nsem candidato acima de ${MIN}: ${limpo.join(", ")}`);

  if (!APLICAR) {
    console.log(`\nDRY-RUN: ${aplicados.length} vínculo(s) seriam gravados. Use --aplicar.`);
    return;
  }

  for (const a of aplicados) {
    mapa.push({
      team_key: a.slot,
      team_name: a.nome,
      country_code: PAIS,
      division: DIVISAO,
      _fonte: "elenco-esportivo",
    });
  }
  // `_fonte` é ignorada pelo seed; fica no arquivo só como rastro de procedência.
  mapa.sort((a, b) => a.country_code.localeCompare(b.country_code) || Number(a.team_key.split("_")[1]) - Number(b.team_key.split("_")[1]));
  writeFileSync(MAPA, JSON.stringify(mapa, null, 2) + "\n");
  console.log(`\n✅ ${aplicados.length} vínculo(s) gravado(s) em data/fallback-team-map.json`);
  console.log(`   próximo passo: npm run data:seed-teammap && npm run fallback:link-team -- --league ${LEAGUE} --pais ${PAIS} --divisao ${DIVISAO}`);
}

main().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
