#!/usr/bin/env node
/**
 * Brier Score / Log-Loss do ρ ATUAL vs ρ INVERTIDO, sobre o ledger já liquidado.
 *
 *   npx tsx scripts/rho-brier.ts                 # tudo o que estiver liquidado
 *   npx tsx scripts/rho-brier.ts --desde=2026-07-01
 *   npx tsx scripts/rho-brier.ts --limite=2000
 *
 * ⚠️  LÊ O BANCO (`value_bet_history`). Não roda no Termux por decisão de
 *     projeto — roda na Vercel ou numa máquina com DATABASE_URL.
 *
 * ## Por que este script decide, e o `rho-impacto` não
 *
 * O `rho:impacto` mostra o tamanho do efeito (Δ empate médio de −1,6 p.p. na
 * amostra de 5 jogos). Tamanho não é sinal de qualidade: um deslocamento pode
 * ser grande e piorar tudo. A pergunta que importa é **qual das duas grades
 * descreve melhor o que aconteceu de fato** — e para isso existe Brier.
 *
 * ## De onde vêm os números
 *
 * Nada é re-simulado a partir do histórico dos times (que já mudou). Cada pick
 * traz no `motivo` congelado o λ do jogo e as probabilidades do motor no
 * instante em que ele foi publicado (`motivoPick.ts`). Recalculamos a grade com
 * esse λ — o mesmo ponto de partida para os dois cenários — e comparamos com o
 * resultado real (green/red) que já está no ledger.
 *
 * Isso mede calibração CONDICIONAL: só as picks que passaram no filtro de valor
 * (EV > 0, prob ≥ 65%, odd na janela). Não é a calibração do motor em todos os
 * jogos — é a calibração exatamente onde o produto opina. Para decidir se vale
 * inverter o ρ, é este o recorte que interessa.
 *
 * ## Métricas
 *
 *  · **Brier** (menor = melhor): média de (p − y)² por pick binária.
 *  · **Log-loss** (menor = melhor): −[y·ln p + (1−y)·ln(1−p)], com p limitado a
 *    [1e−6, 1−1e−6]. Pune confiança errada com mais força que o Brier.
 *  · **Diferença pareada**: o MESMO pick nos dois cenários. O teste é sobre a
 *    diferença por pick, não sobre a média de dois grupos — os dois cenários
 *    veem os mesmos jogos.
 *
 * O script declara empate quando o intervalo de confiança de 95% da diferença
 * contém zero. Ganho de 0,0005 em Brier com 300 picks é ruído, não vitória.
 */
import "dotenv/config";
import { inArray } from "drizzle-orm";
import { db } from "../src/db";
import { valueBetHistory } from "../src/db/schema";
import { dcTau, GRADE_MAX, RHO } from "../src/lib/model";

const RHO_INVERTIDO = +0.06;

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function arg(nome: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${nome}=`));
  return hit ? hit.split("=").slice(1).join("=") : undefined;
}

/* ------------------------------------------------------------------ */
/* Grade completa (1X2 + gols + BTTS)                                  */
/* ------------------------------------------------------------------ */

type Grade = { home: number; draw: number; away: number; over25: number; under25: number; btts: number };

const fatorial = (n: number): number => (n <= 1 ? 1 : n * fatorial(n - 1));
const poisson = (k: number, l: number) => (Math.pow(l, k) * Math.exp(-l)) / fatorial(k);

/**
 * Mesma grade do motor (`dcTau` + `GRADE_MAX` importados), com o ρ do cenário.
 * O ρ entra em TODOS os mercados de grade — over/under e BTTS também saem das
 * células de placar, então a correção mexe neles de tabela.
 */
function grade(lhRaw: number, laRaw: number, rho: number): Grade {
  const lh = Math.min(Math.max(lhRaw, 0.01), 8);
  const la = Math.min(Math.max(laRaw, 0.01), 8);
  let home = 0, draw = 0, away = 0, btts = 0, over = 0, total = 0;
  for (let x = 0; x <= GRADE_MAX; x++) {
    for (let y = 0; y <= GRADE_MAX; y++) {
      let p = poisson(x, lh) * poisson(y, la);
      p *= dcTau(x, y, lh, la, rho);
      p = Math.max(0, p);
      total += p;
      if (x > y) home += p;
      else if (x === y) draw += p;
      else away += p;
      if (x > 0 && y > 0) btts += p;
      if (x + y > 2.5) over += p;
    }
  }
  if (!(total > 0)) {
    const t = 1 / 3;
    return { home: t, draw: t, away: t, over25: 0.5, under25: 0.5, btts: 0.5 };
  }
  const o25 = over / total;
  return { home: home / total, draw: draw / total, away: away / total, over25: o25, under25: 1 - o25, btts: btts / total };
}

/* ------------------------------------------------------------------ */
/* Leitura do motivo congelado                                         */
/* ------------------------------------------------------------------ */

type Congelado = {
  versao: number | null;
  lambdaCasa: number | null;
  lambdaFora: number | null;
  probs: { casa: number | null; empate: number | null; fora: number | null } | null;
};

function lerCongelado(motivo: unknown): Congelado {
  let m = motivo as any;
  if (typeof m === "string") {
    try { m = JSON.parse(m); } catch { m = null; }
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    versao: num(m?.v),
    lambdaCasa: num(m?.lambdaCasa),
    lambdaFora: num(m?.lambdaFora),
    probs: m?.probs ? { casa: num(m.probs.casa), empate: num(m.probs.empate), fora: num(m.probs.fora) } : null,
  };
}

/** Mercado do ledger → campo da grade. `null` = não é afetado pelo ρ. */
function chaveDaGrade(mercado: string): keyof Grade | null {
  const m = mercado.toLowerCase();
  if (m === "home" || m === "casa") return "home";
  if (m === "draw" || m === "empate") return "draw";
  if (m === "away" || m === "fora") return "away";
  if (m === "over25" || m.includes("over_2.5")) return "over25";
  if (m === "under25" || m.includes("under_2.5")) return "under25";
  if (m === "btts" || m.includes("ambas")) return "btts";
  return null;
}

/* ------------------------------------------------------------------ */
/* Estatística                                                         */
/* ------------------------------------------------------------------ */

const clamp01 = (p: number) => Math.min(Math.max(p, 1e-6), 1 - 1e-6);
const brier = (p: number, y: 0 | 1) => (p - y) ** 2;
const logLoss = (p: number, y: 0 | 1) => {
  const q = clamp01(p);
  return y === 1 ? -Math.log(q) : -Math.log(1 - q);
};

function media(xs: number[]): number {
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : NaN;
}

/** Média, erro-padrão e IC95 da diferença pareada. */
function pareado(diffs: number[]) {
  const n = diffs.length;
  const m = media(diffs);
  if (n < 2) return { n, media: m, se: NaN, lo: NaN, hi: NaN };
  const varr = diffs.reduce((s, d) => s + (d - m) ** 2, 0) / (n - 1);
  const se = Math.sqrt(varr / n);
  return { n, media: m, se, lo: m - 1.96 * se, hi: m + 1.96 * se };
}

const fmt = (v: number, casas = 4) => (Number.isFinite(v) ? v.toFixed(casas) : "—");
const sinal = (v: number, casas = 4) => (Number.isFinite(v) ? `${v > 0 ? "+" : ""}${v.toFixed(casas)}` : "—");

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

type Amostra = {
  mercado: string;
  y: 0 | 1;
  pAtual: number;
  pInv: number;
  divergencia: number | null;
};

async function main() {
  const desde = arg("desde");
  const limite = Number(arg("limite") ?? 20000) || 20000;

  console.log("");
  console.log("BRIER / LOG-LOSS · ρ atual vs ρ invertido · ledger liquidado");
  console.log(`  cenário A (atual) ...... ρ = ${RHO}`);
  console.log(`  cenário B (invertido) .. ρ = ${RHO_INVERTIDO}`);
  console.log(`  fonte .................. value_bet_history${desde ? ` · desde ${desde}` : ""} · limite ${limite}`);
  console.log("");

  const rows = await db
    .select({
      id: valueBetHistory.id,
      matchDate: valueBetHistory.matchDate,
      mercado: valueBetHistory.mercado,
      status: valueBetHistory.status,
      odd: valueBetHistory.odd,
      probModelo: valueBetHistory.probModelo,
      motivo: valueBetHistory.motivo,
    })
    .from(valueBetHistory)
    .where(inArray(valueBetHistory.status, ["green", "red"]))
    .limit(limite);

  if (!rows.length) {
    console.log("Nenhuma pick liquidada no ledger. Nada a medir.");
    return;
  }

  let semLambda = 0;
  let semMercado = 0;
  let desatualizadas = 0;
  let comV1 = 0;
  let comV2 = 0;
  const datasSemLambda: string[] = [];
  const amostra: Amostra[] = [];
  const divergencias: number[] = [];

  for (const r of rows) {
    if (desde && r.matchDate < desde) continue;
    const c = lerCongelado(r.motivo);
    if (c.versao === 2) comV2++;
    else if (c.versao === 1) comV1++;
    if (c.lambdaCasa == null || c.lambdaFora == null) {
      semLambda++;
      datasSemLambda.push(r.matchDate);
      continue;
    }
    const chave = chaveDaGrade(r.mercado);
    if (!chave) { semMercado++; continue; }

    const gA = grade(c.lambdaCasa, c.lambdaFora, RHO);
    const gB = grade(c.lambdaCasa, c.lambdaFora, RHO_INVERTIDO);

    /* Conferência: a grade com o ρ do motor tem que reproduzir o que foi
       publicado no motivo. Se não reproduz, a réplica se descolou de novo. */
    let divergencia: number | null = null;
    if (c.probs && c.probs.casa != null && c.probs.empate != null && c.probs.fora != null) {
      divergencia = Math.max(
        Math.abs(gA.home - c.probs.casa),
        Math.abs(gA.draw - c.probs.empate),
        Math.abs(gA.away - c.probs.fora),
      );
      divergencias.push(divergencia);
      /* Pick antiga (pré-`motivo` ou pré-grade atual) não serve para comparar. */
      if (divergencia > 0.005) { desatualizadas++; continue; }
    }

    amostra.push({ mercado: r.mercado, y: r.status === "green" ? 1 : 0, pAtual: gA[chave], pInv: gB[chave], divergencia });
  }

  if (!amostra.length) {
    console.log("Nenhuma pick pôde ser medida: nenhum pick liquidado tem λ congelado.");
    console.log("");
    console.log("DIAGNÓSTICO");
    console.log(`  picks liquidados lidos ... ${rows.length}`);
    console.log(`  motivo v1 (λ opcional) ... ${comV1}`);
    console.log(`  motivo v2 (λ garantido) .. ${comV2}`);
    console.log(`  sem λ ................... ${semLambda}`);
    if (datasSemLambda.length) {
      const ord = [...datasSemLambda].sort();
      console.log(`  jogos dessas picks ...... ${ord[0]} → ${ord[ord.length - 1]}`);
    }
    console.log("");
    console.log("O QUE FAZER");
    console.log("  Picks antigas não podem ser recuperadas: sem o λ congelado no nascimento, a grade");
    console.log("  de placares daquele pick não é reconstruível sem inventar dado.");
    console.log("  A partir do motivo v2 (`registrarOportunidadesDoDia` só registra pick com análise");
    console.log("  em mãos), todo pick novo nasce com `lambdaCasa`/`lambdaFora`.");
    console.log("  Reexecute este script quando houver picks v2 LIQUIDADAS (green/red). Até lá,");
    console.log("  qualquer conclusão sobre o ρ seria opinião, não medição.");
    console.log("");
    return;
  }

  /* ---------------- Números gerais ---------------- */
  const bAtual = amostra.map((a) => brier(a.pAtual, a.y));
  const bInv = amostra.map((a) => brier(a.pInv, a.y));
  const lAtual = amostra.map((a) => logLoss(a.pAtual, a.y));
  const lInv = amostra.map((a) => logLoss(a.pInv, a.y));

  const dBrier = bInv.map((v, i) => v - bAtual[i]);
  const dLog = lInv.map((v, i) => v - lAtual[i]);
  const pB = pareado(dBrier);
  const pL = pareado(dLog);

  console.log("RESULTADO GERAL");
  console.log("  cenário".padEnd(22), "picks".padStart(7), "Brier".padStart(10), "Log-Loss".padStart(11));
  console.log("  " + "A · ρ atual".padEnd(20), String(amostra.length).padStart(7), fmt(media(bAtual)).padStart(10), fmt(media(lAtual)).padStart(11));
  console.log("  " + "B · ρ invertido".padEnd(20), String(amostra.length).padStart(7), fmt(media(bInv)).padStart(10), fmt(media(lInv)).padStart(11));
  console.log("");
  console.log(`  Δ Brier  (B − A) = ${sinal(pB.media, 5)}  ·  IC95 [${fmt(pB.lo, 5)}, ${fmt(pB.hi, 5)}]  ·  SE ${fmt(pB.se, 5)}`);
  console.log(`  Δ LogLoss(B − A) = ${sinal(pL.media, 5)}  ·  IC95 [${fmt(pL.lo, 5)}, ${fmt(pL.hi, 5)}]`);
  console.log("");

  const ganhaB = pB.hi < 0;
  const perdeB = pB.lo > 0;
  if (ganhaB) {
    console.log(`  → o ρ INVERTIDO é melhor (Brier ${sinal(pB.media, 5)}, IC95 inteiro abaixo de zero).`);
  } else if (perdeB) {
    console.log(`  → o ρ ATUAL é melhor (inverter piora o Brier em ${sinal(pB.media, 5)}, IC95 inteiro acima de zero).`);
  } else {
    console.log("  → EMPATE ESTATÍSTICO: o IC95 da diferença contém zero. Sem evidência para mexer no motor.");
  }
  console.log("");

  /* ---------------- Recortes ---------------- */
  const recorte = (nome: string, filtro: (a: Amostra) => boolean) => {
    const sub = amostra.filter(filtro);
    if (!sub.length) return;
    const a = media(sub.map((x) => brier(x.pAtual, x.y)));
    const b = media(sub.map((x) => brier(x.pInv, x.y)));
    const d = sub.map((x) => brier(x.pInv, x.y) - brier(x.pAtual, x.y));
    const p = pareado(d);
    console.log(
      "  " + nome.padEnd(20),
      String(sub.length).padStart(7),
      fmt(a).padStart(10),
      fmt(b).padStart(10),
      sinal(p.media, 5).padStart(10),
      (p.lo < 0 && p.hi < 0 ? "  ← invertido melhor" : p.lo > 0 && p.hi > 0 ? "  ← atual melhor" : "  ← empate"),
    );
  };

  console.log("RECORTES".padEnd(22), "picks".padStart(7), "Brier A".padStart(10), "Brier B".padStart(10), "Δ".padStart(10));
  recorte("empate (1X2)", (a) => ["draw", "empate"].includes(a.mercado.toLowerCase()));
  recorte("casa/fora (1X2)", (a) => ["home", "away", "casa", "fora"].includes(a.mercado.toLowerCase()));
  recorte("over/under 2.5", (a) => a.mercado.toLowerCase().includes("25"));
  recorte("ambas marcam", (a) => a.mercado.toLowerCase() === "btts");
  console.log("");

  /* ---------------- Notas ---------------- */
  const piorDiv = divergencias.length ? Math.max(...divergencias) : 0;
  console.log("CONFERÊNCIA DA RÉPLICA");
  console.log("  Nota: o λ congelado no motivo tem 2 casas (`runModel` publica +lh.toFixed(2)),");
  console.log("  então 0,02–0,10 p.p. de desvio é esperado e NÃO invalida a comparação:");
  console.log("  os dois cenários partem do MESMO λ congelado, então o delta A×B é exato.");
  if (!divergencias.length) {
    console.log("  ℹ️  nenhuma pick com `probs` congeladas: a réplica não pôde ser conferida.");
  } else if (piorDiv <= 1e-3) {
    console.log(`  ✅ réplica fiel: ${(piorDiv * 100).toFixed(3)} p.p. de desvio (só arredondamento de λ/probs).`);
  } else {
    console.log(`  ❌ réplica DIVERGE em ${(piorDiv * 100).toFixed(2)} p.p. — NÃO decida com estes números.`);
  }
  console.log("");

  console.log("AMOSTRA");
  console.log(`  picks medidas ......... ${amostra.length}`);
  console.log(`  sem λ no motivo ....... ${semLambda} (motivo v1 ou contexto vazio)`);
  console.log(`  motivo v2 .............. ${comV2} de ${rows.length} lidos`);
  console.log(`  mercado não afetado ... ${semMercado} (cartões/escanteios não passam pela grade)`);
  console.log(`  descartadas p/ divergência ... ${desatualizadas}`);
  console.log("");
  console.log("COMO LER");
  console.log("  Brier e Log-Loss: MENOR é melhor. Δ negativo = o cenário B (invertido) erra menos.");
  console.log("  O teste é pareado: o mesmo pick nos dois cenários. Os dois veem os mesmos jogos.");
  console.log("  Calibração condicional ao filtro de valor (EV > 0) — não é o motor em todos os jogos.");
  console.log("  Se o IC95 contém zero, não há evidência: manter o ρ atual é a decisão correta por padrão.");
  console.log("");
}

main().catch((e) => {
  console.error("Falhou:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
