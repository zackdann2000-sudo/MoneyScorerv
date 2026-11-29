/**
 * Teste da régua de Bankers — módulo puro, sem banco.
 *
 * O que este teste protege:
 *  • a definição de Banker (TRUST ≥ 9, com queda declarada para prob ≥ 80%
 *    quando a nota não foi congelada);
 *  • a fronteira das faixas (9,0 é Banker; 8,99 não é);
 *  • a regra de amostra: faixa com menos de 10 liquidações NÃO publica acerto;
 *  • a matemática de ROI/lucro igual à do resto do app (green = odd − 1).
 *
 * Rodar sozinho:
 *   ./scripts/unit-tests.sh bankers
 */
const B = require("./bankers.js");

let falhas = 0;
function check(nome, obtido, esperado) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) {
    falhas++;
    console.log(`❌ ${nome}\n   obtido:   ${JSON.stringify(obtido)}\n   esperado: ${JSON.stringify(esperado)}`);
  } else {
    console.log(`✅ ${nome}`);
  }
}

/* ---------- 1. Definição de Banker ---------- */
check("trust 9.0 é Banker", B.ehBanker({ trust: 9, probModelo: 0.5 }), true);
check("trust 10 é Banker", B.ehBanker({ trust: 10, probModelo: 0.3 }), true);
check("trust 8.9 não é Banker", B.ehBanker({ trust: 8.9, probModelo: 0.99 }), false);
check("sem nota, prob 80% é Banker", B.ehBanker({ trust: null, probModelo: 0.8 }), true);
check("sem nota, prob 79% não é Banker", B.ehBanker({ trust: null, probModelo: 0.79 }), false);
check("sem nota e sem prob não é Banker", B.ehBanker({ trust: null, probModelo: null }), false);
check("nota NaN cai na probabilidade", B.ehBanker({ trust: NaN, probModelo: 0.85 }), true);

/* ---------- 2. Fronteira das faixas ---------- */
const faixa = (t) => B.faixaDaConfianca(t).key;
check("9.0 → 9+", faixa(9), "9+");
check("8.99 → 8-9", faixa(8.99), "8-9");
check("8.0 → 8-9", faixa(8), "8-9");
check("7.0 → 7-8", faixa(7), "7-8");
check("6.0 → 6-7", faixa(6), "6-7");
check("5.9 → 0-6", faixa(5.9), "0-6");
check("0 → 0-6", faixa(0), "0-6");
check("null → sem-nota", faixa(null), "sem-nota");
check("undefined → sem-nota", faixa(undefined), "sem-nota");
check("nota corrompida 12 cai na faixa 9+", faixa(12), "9+");

/* ---------- 3. Agregação ---------- */
const pick = (over) => ({
  id: 1,
  matchDate: "2026-11-29",
  homeName: "Casa",
  awayName: "Fora",
  leagueName: "Liga",
  mercado: "over25",
  rotulo: "Over 2.5",
  linha: 2.5,
  odd: 1.9,
  probModelo: 0.7,
  evPct: 10,
  stake: 2,
  status: "pendente",
  clvPct: null,
  trust: 9,
  trustRotulo: "Excelente",
  homeScore: null,
  awayScore: null,
  porque: "teste",
  ...over,
});

// 10 Bankers liquidados: 7 green, 3 red → amostra atinge o mínimo.
const lote = [
  ...Array.from({ length: 7 }, (_, i) => pick({ id: i + 1, status: "green", matchDate: "2026-11-0" + ((i % 9) + 1) })),
  ...Array.from({ length: 3 }, (_, i) => pick({ id: 20 + i, status: "red" })),
  // 4 picks de confiança média, 2 verdes
  ...Array.from({ length: 2 }, (_, i) => pick({ id: 40 + i, status: "green", trust: 7.5 })),
  ...Array.from({ length: 2 }, (_, i) => pick({ id: 50 + i, status: "red", trust: 7.2 })),
  // 1 pendente Banker, 1 sem nota (prob 85% conta como Banker)
  pick({ id: 60, status: "pendente" }),
  pick({ id: 61, status: "green", trust: null, probModelo: 0.85 }),
];

const r = B.agruparPorConfianca(lote);

check("total de picks no geral", r.geral.picks, 16);
check("bankers picks (10 + 1 + 1)", r.bankers.picks, 12);
check("bankers greens", r.bankers.greens, 8);
check("bankers reds", r.bankers.reds, 3);
check("bankers pendentes", r.bankers.pendentes, 1);
// acerto: 8 green / 11 liquidadas = 72,7%
check("bankers acerto %", r.bankers.acerto, 72.7);
// lucro: 8×(1.9−1) − 3×1 = 7,2 − 3 = 4,2 ; ROI = 4,2/11 = 38,2%
check("bankers lucro", r.bankers.lucro, 4.2);
check("bankers roi %", r.bankers.roi, 38.2);
check("bankers odd média", r.bankers.oddMedia, 1.9);
check("bankers não falta nada para publicar", r.bankers.faltamParaPublicar, 0);
check("sem-nota entra na faixa sem-nota", r.faixas.find((f) => f.key === "sem-nota").picks, 1);
check("faixa 7-8 tem 4 picks", r.faixas.find((f) => f.key === "7-8").picks, 4);

/* amostra curta NÃO publica taxa */
const curto = B.agruparPorConfianca([
  pick({ id: 1, status: "green", trust: 9 }),
  pick({ id: 2, status: "red", trust: 9 }),
  pick({ id: 3, status: "green", trust: 9 }),
]);
check("3 liquidadas: acerto null", curto.bankers.acerto, null);
check("3 liquidadas: roi null", curto.bankers.roi, null);
check("3 liquidadas: faltam 7", curto.bankers.faltamParaPublicar, 7);
// 2 greens × (1,9 − 1) = 1,8 − 1 red = 0,8 unidade
check("lucro continua calculado", curto.bankers.lucro, 0.8);

/* pick sem odd não entra na média, mas conta acerto */
const semOdd = B.agruparPorConfianca([pick({ id: 1, status: "green", odd: null, trust: 9 })]);
check("odd média null sem odd", semOdd.bankers.oddMedia, null);
check("green sem odd conta acerto", semOdd.bankers.greens, 1);

/* ledger vazio não explode */
const vazio = B.agruparPorConfianca([]);
check("vazio: geral picks", vazio.geral.picks, 0);
check("vazio: acerto null", vazio.geral.acerto, null);
check("vazio: lucro 0", vazio.geral.lucro, 0);

/* ---------- 4. Ordenação ---------- */
const ordem = B.ordenarBankers([
  pick({ id: 1, status: "green", matchDate: "2026-11-28" }),
  pick({ id: 2, status: "pendente", matchDate: "2026-11-30" }),
  pick({ id: 3, status: "red", matchDate: "2026-11-27" }),
  pick({ id: 4, status: "pendente", matchDate: "2026-11-29" }),
]);
check("pendentes primeiro, kickoff mais próximo antes", ordem.map((p) => p.id), [4, 2, 1, 3]);

/* ---------- 5. Extração da nota congelada ---------- */
check("trust do motivo", B.trustDoMotivo({ trust: 9.4, trustRotulo: "Excelente", porque: "x" }), {
  trust: 9.4,
  rotulo: "Excelente",
  porque: "x",
});
check("motivo null", B.trustDoMotivo(null), { trust: null, rotulo: null, porque: null });
check("motivo sem trust", B.trustDoMotivo({ prob: 0.8 }), { trust: null, rotulo: null, porque: null });
check("trust string não vira nota", B.trustDoMotivo({ trust: "9" }), { trust: null, rotulo: null, porque: null });

/* ---------- 6. Régua PÚBLICA de 4 faixas (tabela do /desempenho) ---------- */
const pub = (t) => B.faixaPublicaDe(t).key;
check("público: 9.0 → banker", pub(9), "banker");
check("público: 10 → banker", pub(10), "banker");
check("público: 8.99 → alto", pub(8.99), "alto");
check("público: 7.0 → alto", pub(7), "alto");
check("público: 6.99 → medio", pub(6.99), "medio");
check("público: 6.0 → medio", pub(6), "medio");
check("público: 5.99 → baixo", pub(5.99), "baixo");
check("público: null → sem-nota", pub(null), "sem-nota");
check("público: nota corrompida 12 → banker", pub(12), "banker");

// Os 4 níveis cobrem a escala inteira: nenhuma nota pode ficar órfã.
const cobertura = Array.from({ length: 101 }, (_, i) => pub(i / 10));
check("público: nenhuma nota da escala cai em sem-nota", cobertura.includes("sem-nota"), false);

// Agregação: 4 níveis + sem nota, sempre na ordem declarada.
const publicas = B.agruparPorFaixaPublica([
  pick({ id: 1, trust: 9.2, status: "green" }),
  pick({ id: 2, trust: 8.1, status: "red" }),
  pick({ id: 3, trust: 8.5, status: "green" }),
  pick({ id: 4, trust: 6.4, status: "green" }),
  pick({ id: 5, trust: 4.0, status: "red" }),
  pick({ id: 6, trust: null, status: "green" }),
]);
check("público: ordem das faixas", publicas.map((f) => f.key), ["banker", "alto", "medio", "baixo", "sem-nota"]);
check("público: soma dos picks bate com a entrada", publicas.reduce((s, f) => s + f.picks, 0), 6);
check("público: alto agrega duas notas (uma green, uma red)", publicas[1].picks, 2);
check("público: alto fica com as 2 liquidações", publicas[1].liquidadas, 2);
check("público: amostra curta não publica acerto", publicas[1].acerto, null);
check("público: diz quantas liquidações faltam", publicas[1].faltamParaPublicar, B.AMOSTRA_MINIMA_FAIXA - 2);
check("público: sem nota é faixa separada, não misturada", publicas[4].picks, 1);

console.log("");
if (falhas === 0) {
  console.log("✅ bankers: todas as verificações passaram");
  process.exit(0);
}
console.log(`❌ bankers: ${falhas} falha(s)`);
process.exit(1);
