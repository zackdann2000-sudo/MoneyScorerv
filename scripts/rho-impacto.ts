#!/usr/bin/env node
/**
 * SIMULAÇÃO — impacto de inverter o sinal do RHO (Dixon-Coles) nas probabilidades 1X2.
 *
 * ⚠️  NÃO RODAR NO TERMUX. O modo `--live` faz chamadas de rede à ESPN e o
 *     script foi escrito para rodar no computador (ou num shell com rede à
 *     vontade). O modo offline não toca na rede, mas a execução continua fora
 *     do celular por decisão de projeto.
 *
 * ## O que ele mede
 *
 * O motor aplica `dcTau` (em `src/lib/model.ts`) com `RHO = -0,06`:
 *
 *     τ(0,0) = 1 − λh·λa·ρ      τ(0,1) = 1 + λh·ρ
 *     τ(1,1) = 1 − ρ            τ(1,0) = 1 + λa·ρ
 *
 * Com ρ NEGATIVO esse formato **aumenta** 0-0 e 1-1 e **reduz** 1-0/0-1 — ou
 * seja, empurra o empate para cima. Trocando o sinal (ρ = +0,06) o efeito se
 * inverte: os placares baixos de empate caem e os jogos decididos por 1 gol
 * sobem.
 *
 * Este script NÃO decide qual está certo. Ele publica os dois lados do número,
 * jogo a jogo, para a decisão ser tomada com o delta na mão: *
 *   · λ é o MESMO nos dois cenários — o ρ só repondera a grade de placares,
 *     não mexe no λ. Então a diferença medida é o efeito puro da correção;
 *   · a réplica da grade é conferida contra `runModel` (o que o site publica)
 *     antes de comparar: se a réplica divergir, o script avisa em vez de
 *     comparar coisa errada.
 *
 * ## Antes de inverter: a convenção de sinal importa
 *
 * O formato de `dcTau` acima — τ(0,0) = 1 − λμρ com ρ NEGATIVO — é o mesmo das
 * implementações de referência (Dixon-Coles 1997, `penaltyblog`, `regista`), e
 * nelas o ρ estimado costuma cair entre −0,03 e −0,13. O efeito conhecido
 * dessa correção é justamente **aumentar** os empates de placar baixo, porque
 * o Poisson independente os subestima — o futebol real empata em ~23-25% dos
 * jogos, e o Poisson puro tende a ficar abaixo disso.
 *
 * Ou seja: o comportamento atual do motor pode ser o CORRETO, e a leitura de
 * que "o sinal está trocado" pode vir de uma convenção de fórmula diferente
 * (com ρ < 0 reduzindo os empates). Por isso o script é neutro e imprime os
 * dois cenários: quem decide é o Brier/log-loss sobre as picks já liquidadas,
 * não a memória de qual sinal "é o clássico".
 *
 * ## Como rodar
 *
 *   npm run rho:impacto                     # 5 jogos embutidos, sem rede
 *   npm run rho:impacto -- --liga bra.1     # 5 jogos reais de hoje (ESPN)
 *   npm run rho:impacto -- --liga bra.1 --data 2026-11-29 --limite 8
 *
 * Saída: uma tabela por jogo com P(casa), P(empate), P(fora) nos dois cenários,
 * o delta em pontos percentuais, e um resumo do efeito agregado.
 */
import "dotenv/config";
import { runModel, dcTau, GRADE_MAX, RHO, type HistGame } from "../src/lib/model";
import { distribuicao1X2, type Distribuicao1X2 } from "../src/lib/camadas";

/**
 * Valor em uso hoje no motor — LIDO do motor, não redigitado.
 *
 * A primeira versão deste script fixava `-0,06` à mão e truncava a grade em 7
 * enquanto o motor truncava em 8. Em jogo de λ alto isso dava 0,82 p.p. de
 * divergência silenciosa. Agora `RHO`, `dcTau` e `GRADE_MAX` vêm do
 * `model.ts`: réplica de fórmula é dívida técnica, e ela venceu.
 */
const RHO_ATUAL = RHO;

/** O mesmo valor com o sinal trocado — o cenário "corrigido" a avaliar. */
const RHO_INVERTIDO = +0.06;

/**
 * Grade 1X2 usando as primitivas do motor (`dcTau` + `GRADE_MAX`).
 *
 * Sem reimplementação de τ, sem teto próprio: a única diferença possível em
 * relação ao `runModel` passa a ser a ordem das operações de ponto flutuante.
 */
export function grade1X2(lambdaHome: number, lambdaAway: number, rho: number | null): Distribuicao1X2 {
  if (rho == null) return distribuicao1X2(lambdaHome, lambdaAway, null);
  const lh = Math.min(Math.max(lambdaHome, 0.01), 8);
  const la = Math.min(Math.max(lambdaAway, 0.01), 8);
  const fatorial = (n: number): number => (n <= 1 ? 1 : n * fatorial(n - 1));
  const poisson = (k: number, l: number) => (Math.pow(l, k) * Math.exp(-l)) / fatorial(k);
  let home = 0;
  let draw = 0;
  let away = 0;
  let total = 0;
  for (let x = 0; x <= GRADE_MAX; x++) {
    for (let y = 0; y <= GRADE_MAX; y++) {
      let p = poisson(x, lh) * poisson(y, la);
      p *= dcTau(x, y, lh, la, rho);
      p = Math.max(0, p);
      total += p;
      if (x > y) home += p;
      else if (x === y) draw += p;
      else away += p;
    }
  }
  if (!(total > 0)) return { home: 1 / 3, draw: 1 / 3, away: 1 / 3 };
  return { home: home / total, draw: draw / total, away: away / total };
}

const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
const pp = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}`;
const pad = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s : " ".repeat(n - s.length) + s);

/* ------------------------------------------------------------------ */
/* Amostra offline (determinística)                                    */
/* ------------------------------------------------------------------ */

type JogoAmostra = { home: string; away: string; hg: HistGame[]; ag: HistGame[] };

/** Jogo sintético com o mesmo formato de `HistGame`. */
function jogo(
  id: string,
  opts: { home: boolean; gf: number; ga: number; xg?: number | null; oppXg?: number | null },
): HistGame {
  return {
    id,
    date: "2026-11-01",
    league: "bra.1",
    home: opts.home,
    gf: opts.gf,
    ga: opts.ga,
    res: opts.gf > opts.ga ? "V" : opts.gf === opts.ga ? "E" : "D",
    xgEst: opts.xg ?? null,
    oppXgEst: opts.oppXg ?? null,
    xgF: opts.xg ?? null,
    xgA: opts.oppXg ?? null,
    xgFonte: opts.xg != null ? "api-football" : null,
    corners: 5,
    oppCorners: 5,
    yellow: 2,
    red: 0,
    oppYellow: 2,
    oppRed: 0,
    fouls: 12,
    oppFouls: 12,
    sot: 4,
    oppSot: 4,
    shots: 10,
    poss: 50,
    htGf: 0,
    htGa: 0,
    offsides: 2,
  };
}

/** 10 jogos alternando mando, com gols e xG constantes (amostra estável). */
function serie(prefixo: string, gf: number, ga: number, xg?: number, oppXg?: number): HistGame[] {
  return Array.from({ length: 10 }, (_, i) =>
    jogo(`${prefixo}-${i}`, { home: i % 2 === 0, gf, ga, xg: xg ?? null, oppXg: oppXg ?? null }),
  );
}

/**
 * Cinco perfis que cobrem o espaço onde o ρ importa: do 0-0 provável ao jogo
 * de muitos gols. É de propósito que existam jogos com λ baixo — é neles que a
 * diferença de sinal aparece.
 */
const AMOSTRA: JogoAmostra[] = [
  { home: "Defensivo A", away: "Defensivo B", hg: serie("da", 1, 1, 1.0, 1.0), ag: serie("db", 1, 1, 0.9, 1.0) },
  { home: "Equilibrado A", away: "Equilibrado B", hg: serie("ea", 1, 1, 1.4, 1.3), ag: serie("eb", 1, 1, 1.3, 1.4) },
  { home: "Ofensivo A", away: "Ofensivo B", hg: serie("oa", 3, 2, 2.4, 1.8), ag: serie("ob", 2, 2, 2.0, 2.0) },
  { home: "Forte em casa", away: "Fraco fora", hg: serie("fa", 3, 1, 2.5, 1.1), ag: serie("fb", 1, 2, 1.0, 2.0) },
  { home: "Fraco em casa", away: "Forte fora", hg: serie("ga", 1, 2, 1.1, 1.9), ag: serie("gb", 3, 1, 2.3, 1.0) },
];

/* ------------------------------------------------------------------ */
/* Amostra ao vivo (ESPN)                                              */
/* ------------------------------------------------------------------ */

async function amostraAoVivo(liga: string, data: string | null, limite: number): Promise<JogoAmostra[]> {
  const { getAllMatches, getTeamHistory } = await import("../src/lib/espn");
  const dia = data ?? new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const matches = (await getAllMatches(dia, [liga])).slice(0, limite);
  if (!matches.length) {
    throw new Error(`A ESPN não devolveu jogos de ${liga} em ${dia}.`);
  }
  const saida: JogoAmostra[] = [];
  for (const m of matches) {
    const [hh, ah] = await Promise.all([
      getTeamHistory(m.league, m.home.id, 10).catch(() => null),
      getTeamHistory(m.league, m.away.id, 10).catch(() => null),
    ]);
    if (!hh || !ah || !hh.games.length || !ah.games.length) {
      console.log(`⚠️  ${m.home.name} × ${m.away.name}: sem histórico, fora da amostra.`);
      continue;
    }
    saida.push({ home: m.home.name, away: m.away.name, hg: hh.games, ag: ah.games });
  }
  return saida;
}

/* ------------------------------------------------------------------ */
/* Medição                                                             */
/* ------------------------------------------------------------------ */

type Linha = {
  jogo: string;
  lambda: { home: number; away: number };
  atual: Distribuicao1X2;
  invertido: Distribuicao1X2;
  /** Diferença entre a réplica da grade e o que o `runModel` publica. */
  replicaMax: number;
  /** Amostra mínima dos dois lados — abaixo de 5 o motor NÃO aplica DC. */
  amostraMin: number;
};

const pickDo = (p: Distribuicao1X2): "casa" | "empate" | "fora" =>
  p.home >= p.draw && p.home >= p.away ? "casa" : p.away >= p.draw ? "fora" : "empate";

function medir(j: JogoAmostra): Linha | null {
  const a = runModel(j.home, j.away, j.hg, j.ag, 2.65);
  if (a.status !== "ok" || !a.probs) return null;

  const lh = a.lambdaHome;
  const la = a.lambdaAway;
  const amostraMin = Math.min(j.hg.length, j.ag.length);

  /* Cenário ATUAL: grade replicada com o ρ do motor, só para conferência. */
  const replica = grade1X2(lh, la, RHO_ATUAL);
  const atual: Distribuicao1X2 = { home: a.probs.home, draw: a.probs.draw, away: a.probs.away };

  const replicaMax = Math.max(
    Math.abs(replica.home - atual.home),
    Math.abs(replica.draw - atual.draw),
    Math.abs(replica.away - atual.away),
  );

  return {
    jogo: `${j.home} × ${j.away}`,
    lambda: { home: lh, away: la },
    atual,
    invertido: grade1X2(lh, la, RHO_INVERTIDO),
    replicaMax,
    amostraMin,
  };
}

function imprimir(linhas: Linha[]) {
  const L = 34;
  console.log("");
  console.log("═".repeat(96));
  console.log(pad("jogo", L), padL("λ casa/fora", 12), padL("1X2 atual (casa·empate·fora)", 24), padL("1X2 ρ invertido", 22), padL("Δ empate", 10));
  console.log("─".repeat(96));

  for (const l of linhas) {
    const a = `${pct1(l.atual.home)} · ${pct1(l.atual.draw)} · ${pct1(l.atual.away)}`;
    const b = `${pct1(l.invertido.home)} · ${pct1(l.invertido.draw)} · ${pct1(l.invertido.away)}`;
    const d = (l.invertido.draw - l.atual.draw) * 100;
    console.log(
      pad(l.jogo.slice(0, L - 1), L),
      padL(`${l.lambda.home.toFixed(2)}/${l.lambda.away.toFixed(2)}`, 12),
      padL(a, 24),
      padL(b, 22),
      padL(`${pp(d / 100)} p.p.`, 10),
    );
  }
  console.log("─".repeat(96));

  /* Resumo */
  const mudam = linhas.filter((l) => pickDo(l.atual) !== pickDo(l.invertido));
  const deltas = linhas.map((l) => (l.invertido.draw - l.atual.draw) * 100);
  const deltaEmpate = deltas.reduce((s, v) => s + v, 0) / deltas.length;
  const deltaCasa = linhas.reduce((s, l) => s + (l.invertido.home - l.atual.home) * 100, 0) / linhas.length;
  const deltaFora = linhas.reduce((s, l) => s + (l.invertido.away - l.atual.away) * 100, 0) / linhas.length;
  const maior = Math.max(...deltas.map(Math.abs));

  console.log("");
  console.log("RESUMO");
  console.log(`  Δ médio no EMPATE ..... ${pp(deltaEmpate / 100)} p.p.  (sinal esperado: negativo = empate cai)`);
  console.log(`  Δ médio na CASA ....... ${pp(deltaCasa / 100)} p.p.`);
  console.log(`  Δ médio FORA .......... ${pp(deltaFora / 100)} p.p.`);
  console.log(`  Maior |Δ| em um jogo .. ${Math.abs(maior).toFixed(1)} p.p.`);
  console.log(`  Palpite que MUDA ...... ${mudam.length} de ${linhas.length}` + (mudam.length ? ` → ${mudam.map((m) => m.jogo).join(" | ")}` : ""));

  /* Conferência da réplica: sem isso a comparação não vale nada. */
  const piorReplica = Math.max(...linhas.map((l) => l.replicaMax));
  console.log("");
  /* O resíduo esperado NÃO é zero: `runModel` publica `lambdaHome` com 2 casas
     (`+lh.toFixed(2)`), então a réplica parte de um λ levemente diferente do
     que gerou as probs originais. Isso vale 0,02–0,10 p.p., não 0,8 p.p. — o
     bug de truncamento (grade 7 contra 8) falha este teste por 8×. */
  if (piorReplica <= 1e-3) {
    console.log(`  ✅ réplica fiel: ${(piorReplica * 100).toFixed(3)} p.p. de desvio (só o arredondamento do λ a 2 casas).`);
  } else if (piorReplica <= 4e-3) {
    console.log(`  ⚠️  réplica aproximada: ${(piorReplica * 100).toFixed(2)} p.p. — acima do arredondamento de λ; confira GRADE_MAX/dcTau.`);
  } else {
    console.log(`  ❌ réplica DIVERGE do runModel em ${(piorReplica * 100).toFixed(2)} p.p. — NÃO use estes números para decidir.`);
    const curtas = linhas.filter((l) => l.amostraMin < 5);
    if (curtas.length) {
      console.log(`     ${curtas.length} jogo(s) com amostra < 5: nesse caso o motor usa o fallback e NÃO aplica Dixon-Coles (${curtas.map((c) => c.jogo).join(" | ")}).`);
    }
    console.log("     Sem jogo de amostra curta acima, a divergência é de fórmula: alinhe a grade com o model.ts.");
  }

  if (Math.abs(deltaEmpate) < 0.2) {
    console.log("  ℹ️  efeito pequeno nesta amostra: a troca de sinal é cosmética para estes λ.");
  }
  console.log("");
  console.log("LEITURA");
  console.log("  ρ = −0,06 com a fórmula do motor (τ(0,0) = 1 − λh·λa·ρ) AUMENTA 0-0 e 1-1.");
  console.log("  ρ = +0,06 REDUZ 0-0 e 1-1 e aumenta 1-0/0-1 — é este o cenário 'invertido' medido acima.");
  console.log("  O λ não muda entre os cenários: a diferença é só a reponderação da grade.");
  console.log("  Qual dos dois acerta mais NÃO se decide aqui — se decide com Brier/log-loss");
  console.log("  sobre o histórico já liquidado (value_bet_history), na próxima etapa.");
  console.log("");
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function arg(nome: string): string | null {
  const i = process.argv.indexOf(`--${nome}`);
  if (i === -1) return null;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "";
}

async function main() {
  const liga = arg("liga");
  const data = arg("data");
  const limite = Number(arg("limite") ?? 5) || 5;

  console.log("");
  console.log("SIMULAÇÃO · sinal do RHO (Dixon-Coles) · impacto no 1X2");
  console.log(`  cenário A (atual) ...... ρ = ${RHO_ATUAL}`);
  console.log(`  cenário B (invertido) .. ρ = ${RHO_INVERTIDO}`);

  let amostra: JogoAmostra[];
  if (liga) {
    console.log(`  fonte .................. ESPN ao vivo · ${liga} · ${data ?? "hoje"} · até ${limite} jogos`);
    amostra = await amostraAoVivo(liga, data, limite);
  } else {
    console.log("  fonte .................. 5 jogos embutidos (sem rede). Para jogos reais: --liga bra.1");
    amostra = AMOSTRA;
  }

  const linhas = amostra.map(medir).filter((l): l is Linha => l != null);
  if (!linhas.length) {
    console.error("Nenhum jogo pôde ser medido (histórico insuficiente).");
    process.exit(1);
  }
  imprimir(linhas);
}

main().catch((e) => {
  console.error("Falhou:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
