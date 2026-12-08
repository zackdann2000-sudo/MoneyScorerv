#!/usr/bin/env node
/**
 * A/B DO FATOR FADIGA — o mesmo jogo, medido com e sem o ajuste de descanso.
 *
 *   npx tsx scripts/fadiga-brier.ts                      # ~3.000 jogos finalizados
 *   npx tsx scripts/fadiga-brier.ts --limite=8000
 *   npx tsx scripts/fadiga-brier.ts --desde=2026-01-01 --historico=10
 *
 * ⚠️  LÊ O BANCO (`hub_fixture`). Nada de fornecedor, nada de rede além do Neon.
 *
 * ## Por que este script existe
 *
 * O `rho:brier` compara dois ρ sobre picks já liquidadas. Ele NÃO consegue medir
 * o Fator Fadiga, e não é culpa dele: todo pick do ledger nasceu do modelo
 * antigo, e o `motivo` congelado não guarda dias de descanso. Comparar "modelo
 * antigo × novo" por ali é impossível — o grupo "novo" está vazio.
 *
 * A saída é o A/B retroativo, que este script faz: para cada jogo finalizado do
 * `hub_fixture`, reconstrói o histórico dos dois times ATÉ AQUELE JOGO (nunca
 * depois — nada de vazamento de futuro), roda o motor duas vezes e compara as
 * duas grades com o resultado real.
 *
 * ## Os dois cenários
 *
 *   A · SEM fadiga — o motor recebe como referência uma data 400 dias à frente
 *       do jogo. O descanso calculado fica enorme, o fator vira 1,00 e NADA
 *       mais muda: `contemporâneo` só afeta o Fator Fadiga, o decaimento
 *       temporal continua usando o mesmo relógio nos dois cenários.
 *   B · COM fadiga — a referência é a data real do jogo. Lado com menos de
 *       `DIAS_DESCANSO_MINIMO` (4) dias de descanso entra na regra.
 *
 * Os dois cenários veem o MESMO histórico, o MESMO λ base e o MESMO resultado
 * real. A única diferença entre eles é o fator em estudo.
 *
 * ## Métrica
 *
 * Brier multiclasse no 1X2 — soma dos três erros quadráticos:
 *
 *     Brier = (p_casa − y_casa)² + (p_empate − y_empate)² + (p_fora − y_fora)²
 *
 * Menor é melhor; 0,667 é o chute cego em três resultados. Over 2.5 e BTTS
 * entram como Brier binário, de brinde.
 *
 * O teste é PAREADO (a diferença por jogo, não a média de dois grupos) e a
 * conclusão usa o IC95 da diferença: se ele contém zero, é empate estatístico e
 * o corte de 4 dias não se justifica sozinho.
 *
 * ## Controle de sanidade embutido
 *
 * No subconjunto "nenhum lado cansado" o fator é 1,00 nos dois cenários, então
 * Δ Brier TEM que ser exatamente 0. Se não for, a réplica se descolou do motor
 * e o número do recorte principal não vale.
 *
 * ## Varrer outros cortes (`--corte=N`)
 *
 * O corte mora em `DIAS_DESCANSO_MINIMO` (4). Para testar 3 ou 5 sem editar o
 * módulo, o script desloca as datas do HISTÓRICO em `4 − N` dias: o descanso
 * calculado vira `d + (4 − N)`, e a regra "< 4 dias" passa a valer para `d < N`.
 * Os dois cenários usam o MESMO histórico deslocado, então o Δ pareado continua
 * exato; o que muda é só a borda da regra. Dois avisos honestos:
 *   · com `N = 5` um jogo no mesmo dia (d = 0) vira data futura e o motor o trata
 *     como "sem data" — são poucos casos no banco;
 *   · o deslocamento mexe ~1 dia na idade dos jogos do decaimento (efeito
 *     desprezível), mas é idêntico nos dois cenários.
 * O corte de 4 dias não desloca nada.
 */
import "dotenv/config";
import { and, asc, inArray } from "drizzle-orm";
import { db } from "../src/db";
import { hubFixture } from "../src/db/hub-schema";
import { ESTADOS_FINALIZADOS } from "../src/lib/hub/amostra";
import { runModel, type HistGame } from "../src/lib/model";
import { DIAS_DESCANSO_MINIMO, diasDeDescanso } from "../src/lib/fadigaCalendario";

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function arg(nome: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${nome}=`));
  return hit ? hit.split("=").slice(1).join("=") : undefined;
}

const LIMITE = Number(arg("limite") ?? 3000) || 3000;
/** Jogos de histórico usados por lado (mesma janela do motor em produção). */
const HISTORICO = Math.max(5, Number(arg("historico") ?? 10) || 10);
const DESDE = arg("desde") ?? null;
/** Média de gols da liga usada pelo motor em produção (`engine.ts`). */
const MEDIA_LIGA = 2.65;
/** Deslocamento do cenário A: descanso deixa de ser curto. */
const DIAS_NEUTRALIZA = 400;
/** Corte de descanso em teste (4 = o valor publicado no módulo, sem deslocamento). */
const CORTE = Number(arg("corte") ?? DIAS_DESCANSO_MINIMO) || DIAS_DESCANSO_MINIMO;
/** Deslocamento das datas do histórico para emular outro corte. */
const DESLOC_DIAS = DIAS_DESCANSO_MINIMO - CORTE;

/* ------------------------------------------------------------------ */
/* Histórico por time (sem vazamento de futuro)                        */
/* ------------------------------------------------------------------ */

type Resultado = { casa: number; fora: number; data: Date; liga: string; id: number };

function jogoDoTime(id: number, r: Resultado): HistGame {
  const ehCasa = true;
  return {
    id: `f${r.id}h-${id}`,
    date: r.data.toISOString(),
    league: r.liga,
    home: ehCasa,
    gf: r.casa,
    ga: r.fora,
    res: r.casa > r.fora ? "V" : r.casa === r.fora ? "E" : "D",
    xgEst: null,
    oppXgEst: null,
    corners: null,
    oppCorners: null,
    yellow: null,
    red: null,
    oppYellow: null,
    fouls: null,
    oppFouls: null,
    sot: null,
    oppSot: null,
    shots: null,
    poss: null,
    htGf: null,
    htGa: null,
  };
}

function jogoDoTimeFora(id: number, r: Resultado): HistGame {
  const base = jogoDoTime(id, r);
  return {
    ...base,
    id: `f${r.id}a-${id}`,
    home: false,
    gf: r.fora,
    ga: r.casa,
    res: r.fora > r.casa ? "V" : r.fora === r.casa ? "E" : "D",
  };
}

/**
 * Histórico com as datas deslocadas em `DESLOC_DIAS` — é assim que o script
 * emula outro corte de descanso sem tocar no módulo. Com o corte publicado
 * (4 dias) o deslocamento é 0 e nada muda.
 */
function deslocar(gs: HistGame[]): HistGame[] {
  if (!DESLOC_DIAS) return gs;
  return gs.map((g) => ({
    ...g,
    date: new Date(Date.parse(g.date) - DESLOC_DIAS * 86_400_000).toISOString(),
  }));
}

/* ------------------------------------------------------------------ */
/* Estatística                                                         */
/* ------------------------------------------------------------------ */

const media = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : NaN);

/** Média, erro-padrão e IC95 da diferença pareada. */
function pareado(diffs: number[]) {
  const n = diffs.length;
  const m = media(diffs);
  if (n < 2) return { n, media: m, se: NaN, lo: NaN, hi: NaN };
  const varr = diffs.reduce((s, d) => s + (d - m) ** 2, 0) / (n - 1);
  const se = Math.sqrt(varr / n);
  return { n, media: m, se, lo: m - 1.96 * se, hi: m + 1.96 * se };
}

const fmt = (v: number, casas = 5) => (Number.isFinite(v) ? v.toFixed(casas) : "—");
const sinal = (v: number, casas = 5) => (Number.isFinite(v) ? `${v > 0 ? "+" : ""}${v.toFixed(casas)}` : "—");

const brier1x2 = (p: { home: number; draw: number; away: number }, y: 0 | 1 | 2): number =>
  (p.home - (y === 0 ? 1 : 0)) ** 2 + (p.draw - (y === 1 ? 1 : 0)) ** 2 + (p.away - (y === 2 ? 1 : 0)) ** 2;
const brierBin = (p: number, y: 0 | 1): number => (p - y) ** 2;

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

type Medida = {
  id: number;
  data: string;
  /** Dias de descanso de cada lado (o que a regra viu). */
  diasCasa: number | null;
  diasFora: number | null;
  aplicado: boolean;
  cansadoCasa: boolean;
  cansadoFora: boolean;
  dBrier: number;
  dBrierOver: number;
  dBrierBtts: number;
  bA: number;
  bB: number;
  bOA: number;
  bOB: number;
  bTA: number;
  bTB: number;
};

async function main() {
  console.log("");
  console.log("A/B · FATOR FADIGA · o mesmo jogo com e sem o ajuste de descanso");
  console.log(`  corte ...... descanso < ${CORTE} dias${DESLOC_DIAS ? ` (emulado: histórico deslocado ${DESLOC_DIAS}d)` : " (valor publicado)"}`);
  console.log(`  cenário A .. sem fadiga (referência ${DIAS_NEUTRALIZA}d à frente do jogo)`);
  console.log(`  cenário B .. com fadiga (referência = data do jogo)`);
  console.log(`  fonte ...... hub_fixture (${[...ESTADOS_FINALIZADOS].join("/")})${DESDE ? ` · desde ${DESDE}` : ""} · limite ${LIMITE}`);
  console.log(`  histórico .. até ${HISTORICO} jogos por lado`);
  console.log("");

  const rows = await db
    .select({
      id: hubFixture.id,
      data: hubFixture.matchDate,
      liga: hubFixture.leagueId,
      casa: hubFixture.homeTeamId,
      fora: hubFixture.awayTeamId,
      hg: hubFixture.homeScoreFt,
      ag: hubFixture.awayScoreFt,
    })
    .from(hubFixture)
    .where(and(inArray(hubFixture.liveState, [...ESTADOS_FINALIZADOS])))
    .orderBy(asc(hubFixture.matchDate))
    .limit(LIMITE);

  if (!rows.length) {
    console.log("Nenhum jogo finalizado no banco. Nada a medir.");
    return;
  }

  /** timeId → histórico do time (mais recente primeiro), só o que já aconteceu. */
  const historico = new Map<number, HistGame[]>();
  const medidas: Medida[] = [];
  let lidos = 0;
  let semHistorico = 0;
  let fallback = 0;
  let semProbs = 0;
  let foraDaJanela = 0;

  for (const r of rows) {
    const data = new Date(r.data as unknown as Date);
    if (!Number.isFinite(data.getTime())) continue;
    if (DESDE && data.toISOString().slice(0, 10) < DESDE) continue;
    lidos++;

    const hCasa = historico.get(r.casa) ?? [];
    const hFora = historico.get(r.fora) ?? [];
    const resultado: Resultado = {
      id: r.id,
      data,
      liga: String(r.liga),
      casa: Number(r.hg),
      fora: Number(r.ag),
    };

    /* Histórico curto: o motor cai no modo simplificado e a comparação deixa de
       ser sobre o modelo publicado. Mede só quem tem base (mesma regra do
       `engine`: < 5 jogos = fallback). */
    if (hCasa.length >= 5 && hFora.length >= 5) {
      if (hCasa.length < HISTORICO && hFora.length < HISTORICO) foraDaJanela++;
      const nomeCasa = `C${r.casa}`;
      const nomeFora = `F${r.fora}`;

      const histCasa = deslocar(hCasa.slice(0, HISTORICO));
      const histFora = deslocar(hFora.slice(0, HISTORICO));

      const semFadiga = runModel(nomeCasa, nomeFora, histCasa, histFora, MEDIA_LIGA, undefined, null, undefined, null, {
        dataJogo: new Date(data.getTime() + DIAS_NEUTRALIZA * 86_400_000),
      });
      const comFadiga = runModel(nomeCasa, nomeFora, histCasa, histFora, MEDIA_LIGA, undefined, null, undefined, null, {
        dataJogo: data,
      });

      if (semFadiga.status !== "ok" || comFadiga.status !== "ok" || !semFadiga.probs || !comFadiga.probs) {
        semProbs++;
      } else if (semFadiga.model_type === "fallback_simples" || comFadiga.model_type === "fallback_simples") {
        fallback++;
      } else {
        const y: 0 | 1 | 2 = resultado.casa > resultado.fora ? 0 : resultado.casa === resultado.fora ? 1 : 2;
        const yOver: 0 | 1 = resultado.casa + resultado.fora > 2.5 ? 1 : 0;
        const yBtts: 0 | 1 = resultado.casa > 0 && resultado.fora > 0 ? 1 : 0;

        const pA = { home: semFadiga.probs.home, draw: semFadiga.probs.draw, away: semFadiga.probs.away };
        const pB = { home: comFadiga.probs.home, draw: comFadiga.probs.draw, away: comFadiga.probs.away };
        const bA = brier1x2(pA, y);
        const bB = brier1x2(pB, y);
        const bOA = brierBin(semFadiga.probs.over25, yOver);
        const bOB = brierBin(comFadiga.probs.over25, yOver);
        const bTA = brierBin(semFadiga.probs.btts, yBtts);
        const bTB = brierBin(comFadiga.probs.btts, yBtts);

        const fadiga = comFadiga.fadiga;
        /* Dias reais (sem o deslocamento da emulação): é o que os recortes usam. */
        const diasCasaReal = diasDeDescanso(hCasa[0]?.date, data);
        const diasForaReal = diasDeDescanso(hFora[0]?.date, data);
        medidas.push({
          id: r.id,
          data: data.toISOString().slice(0, 10),
          diasCasa: diasCasaReal,
          diasFora: diasForaReal,
          aplicado: !!fadiga?.aplicado,
          cansadoCasa: diasCasaReal != null && diasCasaReal < CORTE,
          cansadoFora: diasForaReal != null && diasForaReal < CORTE,
          dBrier: bB - bA,
          dBrierOver: bOB - bOA,
          dBrierBtts: bTB - bTA,
          bA,
          bB,
          bOA,
          bOB,
          bTA,
          bTB,
        });
      }
    } else {
      semHistorico++;
    }

    /* Só DEPOIS de medir o jogo ele entra no histórico dos dois times. */
    historico.set(r.casa, [jogoDoTime(r.casa, resultado), ...hCasa].slice(0, HISTORICO));
    historico.set(r.fora, [jogoDoTimeFora(r.fora, resultado), ...hFora].slice(0, HISTORICO));
  }

  if (!medidas.length) {
    console.log("Nenhum jogo pôde ser medido (histórico insuficiente nos dois lados).");
    console.log(`  jogos lidos ......... ${lidos}`);
    console.log(`  sem histórico ....... ${semHistorico}`);
    return;
  }

  /* ---------------- Geral ---------------- */
  const dGeral = medidas.map((m) => m.dBrier);
  const pGeral = pareado(dGeral);
  const aplicadas = medidas.filter((m) => m.aplicado);
  const controle = medidas.filter((m) => !m.aplicado);

  console.log("RESULTADO GERAL (1X2)");
  console.log("  cenário".padEnd(24), "jogos".padStart(7), "Brier".padStart(10), "Δ".padStart(11));
  console.log(
    "  " + "A · sem fadiga".padEnd(22),
    String(medidas.length).padStart(7),
    fmt(media(medidas.map((m) => m.bA))).padStart(10),
    "".padStart(11),
  );
  console.log(
    "  " + "B · com fadiga".padEnd(22),
    String(medidas.length).padStart(7),
    fmt(media(medidas.map((m) => m.bB))).padStart(10),
    sinal(media(dGeral)).padStart(11),
  );
  console.log("");
  console.log(`  Δ Brier (B − A) = ${sinal(pGeral.media)}  ·  IC95 [${fmt(pGeral.lo)}, ${fmt(pGeral.hi)}]  ·  SE ${fmt(pGeral.se)}`);
  console.log("");

  /* ---------------- Recorte que importa ---------------- */
  const bloco = (nome: string, sub: Medida[]) => {
    if (!sub.length) {
      console.log("  " + nome.padEnd(30), String(0).padStart(6));
      return;
    }
    const p = pareado(sub.map((m) => m.dBrier));
    const pO = pareado(sub.map((m) => m.dBrierOver));
    const pT = pareado(sub.map((m) => m.dBrierBtts));
    const veredito = p.lo < 0 && p.hi < 0 ? " ← fadiga MELHOR" : p.lo > 0 && p.hi > 0 ? " ← fadiga PIOR" : " ← empate";
    console.log(
      "  " + nome.padEnd(30),
      String(sub.length).padStart(6),
      fmt(media(sub.map((m) => m.bA))).padStart(9),
      fmt(media(sub.map((m) => m.bB))).padStart(9),
      sinal(p.media).padStart(10),
      `[${fmt(p.lo)}, ${fmt(p.hi)}]`.padStart(19),
      veredito,
    );
    console.log(
      "  " + "".padEnd(30),
      "".padStart(6),
      `over2.5 Δ ${sinal(pO.media)} [${fmt(pO.lo)}, ${fmt(pO.hi)}]`.padStart(46),
      `· btts Δ ${sinal(pT.media)} [${fmt(pT.lo)}, ${fmt(pT.hi)}]`,
    );
  };

  console.log("RECORTE PRINCIPAL — só onde o fator entrou");
  console.log(
    "  recorte".padEnd(32),
    "jogos".padStart(6),
    "Brier A".padStart(9),
    "Brier B".padStart(9),
    "Δ B − A".padStart(10),
    "IC95".padStart(19),
  );
  bloco("fator aplicado (>=1 lado)", aplicadas);
  bloco("  · só mandante cansado", aplicadas.filter((m) => m.cansadoCasa && !m.cansadoFora));
  bloco("  · só visitante cansado", aplicadas.filter((m) => !m.cansadoCasa && m.cansadoFora));
  bloco("  · os dois cansados", aplicadas.filter((m) => m.cansadoCasa && m.cansadoFora));
  bloco("  · descanso de 3 dias", aplicadas.filter((m) => Math.min(m.diasCasa ?? 99, m.diasFora ?? 99) === 3));
  bloco("  · descanso de 2 dias", aplicadas.filter((m) => Math.min(m.diasCasa ?? 99, m.diasFora ?? 99) === 2));
  console.log("");

  console.log("CONTROLE — onde o fator NÃO entrou (Δ tem que ser 0)");
  console.log(
    "  recorte".padEnd(32),
    "jogos".padStart(6),
    "Brier A".padStart(9),
    "Brier B".padStart(9),
    "Δ B − A".padStart(10),
    "IC95".padStart(19),
  );
  bloco("nenhum lado cansado", controle);
  console.log("");

  /* ---------------- Sanidade ---------------- */
  const piorControle = controle.length ? Math.max(...controle.map((m) => Math.abs(m.dBrier))) : 0;
  const fatorOk = piorControle < 1e-12;
  console.log("CONFERÊNCIA");
  console.log(
    fatorOk
      ? "  ✅ controle fiel: nos jogos sem descanso curto os dois cenários são idênticos (Δ = 0 exato)."
      : `  ❌ controle DIVERGE em ${piorControle.toExponential(2)} — os cenários não são comparáveis, NÃO decida com estes números.`,
  );
  console.log(`  jogos medidos ............... ${medidas.length}`);
  console.log(`  fator aplicado .............. ${aplicadas.length} (${((aplicadas.length / medidas.length) * 100).toFixed(1)}%)`);
  console.log(`  jogos lidos ................. ${lidos}`);
  console.log(`  fora por histórico curto .... ${semHistorico} (<5 jogos em um dos lados)`);
  console.log(`  fora por fallback ........... ${fallback}`);
  console.log(`  fora por falta de probs ..... ${semProbs}`);
  if (foraDaJanela) console.log(`  amostra menor que ${HISTORICO} ...... ${foraDaJanela} (usou o que havia)`);
  console.log("");

  console.log("COMO LER");
  console.log("  Brier 1X2: média de (p_casa−y)²+(p_empate−y)²+(p_fora−y)². Menor é melhor; 0,667 = chute cego.");
  console.log("  Δ negativo = o cenário COM fadiga erra menos. Δ positivo = o fator está custando calibração.");
  console.log("  IC95 contendo zero = empate estatístico: o corte de 4 dias não se prova nem se refuta.");
  console.log("  Este teste mede CALIBRAÇÃO do motor em todos os jogos do banco, não só nos picks com valor.");
  console.log("");
}

main().catch((e) => {
  console.error("Falhou:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
