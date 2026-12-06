#!/usr/bin/env node
/**
 * ρ ÓTIMO DO DIXON-COLES — estimado do ledger real (`hub_fixture` + `hub_analysis`).
 *
 *   npx tsx scripts/rho-otimo.ts                  # até 5000 análises liquidadas
 *   npx tsx scripts/rho-otimo.ts --limite=20000
 *   npx tsx scripts/rho-otimo.ts --desde=2026-07-01
 *   npx tsx scripts/rho-otimo.ts --json           # saída para máquina
 *
 * ## O que ele faz
 *
 * Para cada jogo já encerrado que tem uma análise **Preview** com λ projetado,
 * recalcula a grade 1X2 com cada ρ da varredura (−0,20 a +0,20, passo 0,01) e
 * mede o Brier contra o resultado real. O ρ que minimiza o Brier na amostra é o
 * candidato; o `rhoOtimo` só o devolve como **aplicável** quando:
 *
 *   1. a amostra tem pelo menos `MIN_OBS_CONFIAVEL` (200) jogos; e
 *   2. o ganho sobre o ρ da literatura passa no IC 95% **pareado** (mesmos
 *      jogos nos dois cenários, diferença por jogo, não média de dois grupos).
 *
 * Sem as duas condições ele devolve **-0,06** (literatura) e explica. É de
 * propósito: trocar o ρ do motor por ruído de 40 jogos é pior do que não mexer.
 *
 * ## Por que o λ vem da análise e não do histórico atual
 *
 * O histórico dos times já mudou desde o pick. O λ congelado no momento em que
 * a análise nasceu é o único ponto de partida honesto — é o mesmo critério do
 * `scripts/rho-brier.ts`.
 *
 * ## Como aplicar o resultado
 *
 * O script NÃO edita o código. Ele imprime a linha exata a trocar em
 * `src/lib/model.ts` (`export const RHO = ...`) quando o resultado é confiável.
 * Mudar o ρ do produto é decisão de release, com o número na mão — não efeito
 * colateral de um script.
 *
 * ⚠️  LÊ O BANCO. Só SELECT, com teto de linhas. Roda onde houver DATABASE_URL.
 */
import "dotenv/config";
import { and, eq, inArray, isNotNull, gte } from "drizzle-orm";
import { db } from "../src/db";
import { hubAnalysis, hubFixture } from "../src/db/hub-schema";
import {
  MIN_OBS_CONFIAVEL,
  RHO_LITERATURA,
  rhoOtimo,
  type ObservacaoRho,
  type Resultado1x2,
} from "../src/lib/rhoOtimo";

function arg(nome: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${nome}=`));
  return hit ? hit.split("=").slice(1).join("=") : undefined;
}
const flag = (nome: string) => process.argv.includes(`--${nome}`);
const num = (v: string | undefined, padrao: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
};

const LIMITE = Math.max(1, Math.min(50_000, num(arg("limite"), 5000)));
const PASSO_SAIDA = 0.01;
const DESDE = arg("desde");

/** Estados de jogo encerrado na `hub_fixture`. */
const ENCERRADOS = ["FT", "AET", "PEN"] as const;

function resultadoDe(home: number, away: number): Resultado1x2 {
  return home > away ? "home" : home === away ? "draw" : "away";
}

async function main() {
  console.log(`\nρ ótimo — Dixon-Coles (Brier pareado, IC 95%)`);
  console.log(`literatura: ${RHO_LITERATURA.toFixed(2)} · amostra mínima: ${MIN_OBS_CONFIAVEL} · teto de linhas: ${LIMITE}\n`);

  let linhas: {
    fixtureId: number;
    matchDate: Date;
    homeScore: number;
    awayScore: number;
    lh: number | null;
    la: number | null;
  }[] = [];

  try {
    const filtros = [
      inArray(hubFixture.liveState, [...ENCERRADOS]),
      eq(hubAnalysis.analysisType, "Preview"),
      isNotNull(hubAnalysis.predictedHomeGoals),
      isNotNull(hubAnalysis.predictedAwayGoals),
    ];
    if (DESDE) {
      const desde = new Date(DESDE);
      if (Number.isFinite(desde.getTime())) filtros.push(gte(hubFixture.matchDate, desde));
    }

    linhas = await db
      .select({
        fixtureId: hubFixture.id,
        matchDate: hubFixture.matchDate,
        homeScore: hubFixture.homeScore,
        awayScore: hubFixture.awayScore,
        lh: hubAnalysis.predictedHomeGoals,
        la: hubAnalysis.predictedAwayGoals,
      })
      .from(hubAnalysis)
      .innerJoin(hubFixture, eq(hubAnalysis.fixtureId, hubFixture.id))
      .where(and(...filtros))
      .limit(LIMITE);
  } catch (e) {
    console.error(`❌ banco indisponível: ${(e as Error).message.split("\n")[0]}`);
    console.error(`   Mantido RHO = ${RHO_LITERATURA} (literatura). Nada foi estimado.`);
    process.exit(1);
  }

  // Um jogo por fixture (a Preview mais recente vence) — evita peso duplo.
  const porJogo = new Map<number, (typeof linhas)[number]>();
  for (const r of linhas) {
    if (r.lh == null || r.la == null) continue;
    if (!(r.lh > 0) || !(r.la > 0)) continue;
    if (!Number.isFinite(r.homeScore) || !Number.isFinite(r.awayScore)) continue;
    const atual = porJogo.get(r.fixtureId);
    if (!atual || r.matchDate > atual.matchDate) porJogo.set(r.fixtureId, r);
  }

  const observacoes: ObservacaoRho[] = [...porJogo.values()].map((r) => ({
    lambdaHome: Number(r.lh),
    lambdaAway: Number(r.la),
    resultado: resultadoDe(r.homeScore, r.awayScore),
  }));

  console.log(`Jogos encerrados com λ projetado: ${observacoes.length}` +
    (observacoes.length ? ` (último: ${porJogo.values().next().value?.matchDate?.toISOString?.().slice(0, 10) ?? "—"})` : ""));
  if (!observacoes.length) {
    console.log(`\n⚠️  Sem observação utilizável. Mantido RHO = ${RHO_LITERATURA} (literatura).`);
    console.log(`   Critério: hub_fixture.liveState em ${ENCERRADOS.join("/")} + hub_analysis Preview com predicted_home_goals/predicted_away_goals.`);
    return;
  }

  const res = rhoOtimo(observacoes);

  if (flag("json")) {
    console.log(JSON.stringify({ ...res, curva: res.curva.filter((p) => Math.abs((p.rho * 100) % (PASSO_SAIDA * 100)) < 1e-9) }, null, 2));
    return;
  }

  console.log(`\nBrier por ρ (menor = melhor):`);
  const ordenada = [...res.curva].sort((a, b) => a.brier - b.brier).slice(0, 5);
  for (const p of ordenada) {
    const marca = Math.abs(p.rho - res.rho) < 1e-9 ? " ← escolhido" : "";
    console.log(`  ρ ${p.rho.toFixed(2)}  Brier ${p.brier.toFixed(5)}${marca}`);
  }
  console.log(`\n  Poisson puro (ρ = 0): ${res.brierZero.toFixed(5)}`);
  console.log(`  Literatura (ρ = ${RHO_LITERATURA.toFixed(2)}): ${res.brierLiteratura.toFixed(5)}`);
  console.log(`  Log-loss no ρ escolhido: ${res.logLoss.toFixed(5)}`);

  console.log(`\n${res.confiavel ? "✅" : "ℹ️ "} ${res.motivo}`);

  if (res.confiavel && Math.abs(res.rho - RHO_LITERATURA) > 1e-9) {
    console.log(`\nPara aplicar, troque em src/lib/model.ts:`);
    console.log(`  export const RHO = ${RHO_LITERATURA};   →   export const RHO = ${res.rho.toFixed(2)};`);
    console.log(`Depois rode: npx tsx scripts/rho-brier.ts  (confirmação pareada no ledger de picks)`);
  } else {
    console.log(`\nNenhuma mudança recomendada. RHO segue ${RHO_LITERATURA}.`);
  }
}

main().catch((e) => {
  console.error(`❌ ${(e as Error).message}`);
  process.exit(1);
});
