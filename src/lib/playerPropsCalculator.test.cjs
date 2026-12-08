const assert = require("assert");
const {
  calcularPropTransparente,
  calcularLoteTransparente,
  taxaLiga,
  PESO_FORMA,
  PESO_H2H,
  PESO_LIGA,
  FATOR_CASA,
  FATOR_FORA,
  MIN_H2H_VISIVEL,
  MIN_PISCINA_LIGA,
  PISO_PROB,
  TETO_PROB,
} = require("./playerPropsCalculator.js");

const perto = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

/* ------------------------------------------------------------------ */
/* Pesos somam 1                                                       */
/* ------------------------------------------------------------------ */
assert.ok(perto(PESO_FORMA + PESO_H2H + PESO_LIGA, 1, 1e-9));

/* ------------------------------------------------------------------ */
/* Sem nenhum dado → indisponível, nunca 0%                            */
/* ------------------------------------------------------------------ */
const semDado = calcularPropTransparente({
  nome: "Zé",
  linha: 0.5,
  serieForma: [null, null, null],
});
assert.strictEqual(semDado.probabilidade, null);
assert.strictEqual(semDado.probabilidadePct, null);
assert.strictEqual(semDado.indisponivel, true);
assert.strictEqual(semDado.confianca, "sem_base");
assert.ok(/Indisponível/.test(semDado.frase));
assert.ok(semDado.breakdown.some((b) => /indisponível/i.test(b)));

/* ------------------------------------------------------------------ */
/* Só forma: 10 jogos, 7 passaram da linha                             */
/* ------------------------------------------------------------------ */
// série cronológica: 7 jogos com 1 gol, 3 sem
const serie7de10 = [1, 0, 1, 1, 0, 1, 1, 1, 0, 1];
const soForma = calcularPropTransparente({
  nome: "Atacante",
  linha: 0.5,
  serieForma: serie7de10,
});
// forma = 70%; os outros componentes ficam indisponíveis → peso renormalizado
assert.strictEqual(soForma.componentes.find((c) => c.id === "forma").valor, 0.7);
assert.strictEqual(soForma.componentes.find((c) => c.id === "h2h").disponivel, false);
assert.strictEqual(soForma.componentes.find((c) => c.id === "liga").disponivel, false);
// sem mando de campo, nenhum fator é aplicado
assert.strictEqual(soForma.componentes.find((c) => c.id === "casa_fora").disponivel, false);
assert.strictEqual(soForma.probabilidadePct, 70);
assert.ok(soForma.breakdown.some((b) => /peso redistribuído/.test(b)));
assert.ok(/70%/.test(soForma.frase));

/* ------------------------------------------------------------------ */
/* Forma + H2H + liga: a conta é auditável                             */
/* ------------------------------------------------------------------ */
const r = calcularPropTransparente({
  nome: "Completo",
  linha: 0.5,
  serieForma: serie7de10, // 70%
  serieH2H: [1, 0, 1, 0, 1], // 60%
  taxaLiga: 0.5,
  amostraLiga: 20,
});
// base = 0.5*0.7 + 0.3*0.6 + 0.2*0.5 = 0.35 + 0.18 + 0.10 = 0.63
assert.ok(perto(r.base, 0.63));
// sem mando → prob = base
assert.ok(perto(r.probabilidade, 0.63));
assert.strictEqual(r.probabilidadePct, 63);
assert.strictEqual(r.amostraForma, 10);
assert.strictEqual(r.amostraH2H, 5);
assert.strictEqual(r.amostraLiga, 20);
// breakdown tem uma linha por componente usado + o número final
assert.ok(r.breakdown.length >= 4);
assert.ok(r.breakdown[r.breakdown.length - 1].includes("Probabilidade final"));
assert.ok(/60% no H2H/.test(r.frase));

/* ------------------------------------------------------------------ */
/* Casa/fora: multiplicador declarado e visível                        */
/* ------------------------------------------------------------------ */
const emCasa = calcularPropTransparente({
  nome: "Casa",
  linha: 0.5,
  serieForma: serie7de10,
  emCasa: true,
});
assert.ok(perto(emCasa.probabilidade, 0.7 * FATOR_CASA));
assert.ok(emCasa.breakdown.some((b) => b.includes("×1.06")));
assert.ok(/em casa nos últimos 10/.test(emCasa.frase));
assert.ok(/casa \(×1\.06\)/.test(emCasa.frase));

const fora = calcularPropTransparente({
  nome: "Fora",
  linha: 0.5,
  serieForma: serie7de10,
  emCasa: false,
});
assert.ok(perto(fora.probabilidade, 0.7 * FATOR_FORA));
assert.ok(/fora nos últimos 10/.test(fora.frase));

/* ------------------------------------------------------------------ */
/* Amostra curta de H2H não entra na conta                             */
/* ------------------------------------------------------------------ */
const h2hCurto = calcularPropTransparente({
  nome: "Curto",
  linha: 0.5,
  serieForma: serie7de10,
  serieH2H: [1, 1],
});
const compH2H = h2hCurto.componentes.find((c) => c.id === "h2h");
assert.strictEqual(compH2H.disponivel, false);
assert.ok(/Amostra curta/.test(compH2H.detalhe));
assert.strictEqual(h2hCurto.probabilidadePct, 70, "H2H curto não mexe na conta");
assert.strictEqual(MIN_H2H_VISIVEL, 3);

/* ------------------------------------------------------------------ */
/* Limites publicados são aplicados e declarados                       */
/* ------------------------------------------------------------------ */
const alto = calcularPropTransparente({ nome: "Alto", linha: 0.5, serieForma: Array(10).fill(1), emCasa: true });
assert.strictEqual(alto.probabilidade, TETO_PROB);
assert.ok(alto.breakdown.some((b) => /faixa publicada/.test(b)));
const baixo = calcularPropTransparente({ nome: "Baixo", linha: 0.5, serieForma: Array(10).fill(0), emCasa: false });
assert.strictEqual(baixo.probabilidade, PISO_PROB);

/* ------------------------------------------------------------------ */
/* taxaLiga: baseline só com piscina suficiente                        */
/* ------------------------------------------------------------------ */
assert.strictEqual(taxaLiga([[1, 1, 0], [0, 0, 0]], 0.5), null, "piscina < 5 → null");
const piscina = taxaLiga(
  [
    [1, 1, 1], // 100%
    [1, 1, 0], // 67%
    [0, 0, 0], // 0%
    [1, 1, 1], // 100%
    [1, 0, 0], // 33%
  ],
  0.5,
);
assert.ok(piscina);
assert.strictEqual(piscina.amostra, 5);
assert.ok(perto(piscina.taxa, (1 + 2 / 3 + 0 + 1 + 1 / 3) / 5));
assert.strictEqual(MIN_PISCINA_LIGA, 5);

/* ------------------------------------------------------------------ */
/* Lote: todos comparam contra a MESMA baseline                        */
/* ------------------------------------------------------------------ */
const lote = calcularLoteTransparente(
  [
    { nome: "A", serieForma: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], emCasa: true },
    { nome: "B", serieForma: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], emCasa: false },
    { nome: "C", serieForma: [1, 1, 1, 1, 1, 0, 0, 0, 0, 0], emCasa: true },
    { nome: "D", serieForma: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0], emCasa: false },
    { nome: "E", serieForma: [1, 1, 0, 0, 1, 1, 0, 0, 1, 1], emCasa: true },
  ],
  0.5,
);
assert.strictEqual(lote.length, 5);
const amostrasLiga = new Set(lote.map((p) => p.amostraLiga));
assert.strictEqual(amostrasLiga.size, 1, "todos usam a mesma baseline");
assert.strictEqual([...amostrasLiga][0], 5);
assert.ok(lote.every((p) => p.indisponivel === false));

/* ------------------------------------------------------------------ */
/* Confiança sobe com amostra de forma e de H2H                        */
/* ------------------------------------------------------------------ */
const alta = calcularPropTransparente({
  nome: "Alta",
  linha: 0.5,
  serieForma: Array(10).fill(1),
  serieH2H: [1, 1, 1, 1],
});
assert.strictEqual(alta.confianca, "alta");
const baixa = calcularPropTransparente({ nome: "Baixa", linha: 0.5, serieForma: [1, 0, 1] });
assert.strictEqual(baixa.confianca, "baixa");

console.log("playerPropsCalculator: ok");
