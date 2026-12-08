/**
 * Testes do impacto da escalação no λ (`lib/ausenciasLambda`).
 *
 * O que este arquivo prova:
 *  1. Sem escalação publicada, nada muda (fator 1,00 e nenhum aviso).
 *  2. Artilheiro (top 3 em gols) no banco ou fora → −15% no λ do próprio time.
 *  3. Goleiro titular fora → +10% no λ do ADVERSÁRIO.
 *  4. O mesmo artilheiro já descontado pelo `desfalqueLambda` NÃO perde 15% de novo.
 *  5. O motor (`runModel`) aplica o fator ao λ e publica o aviso.
 */
const assert = require("assert");
const {
  ajusteDeAusencias,
  artilheiroForaDoXi,
  goleiroTitularFora,
  temEscalacaoPublicada,
  ehGoleiro,
  PENALIDADE_ARTILHEIRO,
  BONUS_SEM_GOLEIRO,
} = require("./ausenciasLambda.js");
const { runModel } = require("./model.js");

const r4 = (v) => Math.round(v * 10000) / 10000;

/* ---------------- posição de goleiro ---------------- */

for (const p of ["GOL", "Goalkeeper", "GK", "Portero", "Arquero", "goalkeeper"]) {
  assert.strictEqual(ehGoleiro(p), true, `"${p}" é goleiro`);
}
for (const p of ["ATA", "Attacker", "Defender", "Midfielder", null, ""]) {
  assert.strictEqual(ehGoleiro(p), false, `"${p}" não é goleiro`);
}

/* ---------------- artilheiro fora do XI ---------------- */

const semXi = [{ nome: "Fulano", role: "bench", gols: 10 }];
assert.strictEqual(temEscalacaoPublicada(semXi), false);
assert.strictEqual(artilheiroForaDoXi(semXi), null, "sem XI publicado não existe artilheiro 'fora do time'");

const elencoCasa = [
  { nome: "Goleiro Titular", posicao: "Goalkeeper", role: "xi", gols: 0, minutos: 1800 },
  { nome: "Zagueiro", posicao: "Defender", role: "xi", gols: 0, minutos: 1700 },
  { nome: "Meia", posicao: "Midfielder", role: "xi", gols: 2, minutos: 1500 },
  { nome: "Artilheiro", posicao: "Attacker", role: "bench", gols: 12, minutos: 1400 },
  { nome: "Segundo", posicao: "Attacker", role: "xi", gols: 8, minutos: 1600 },
  { nome: "Terceiro", posicao: "Attacker", role: "xi", gols: 5, minutos: 1300 },
];

const artilheiro = artilheiroForaDoXi(elencoCasa);
assert.ok(artilheiro, "o artilheiro no banco precisa ser detectado");
assert.strictEqual(artilheiro.jogador, "Artilheiro");
assert.strictEqual(artilheiro.gols, 12);
assert.strictEqual(artilheiro.situacao, "banco");

// com o artilheiro entre os titulares, ninguém está fora
const comArtilheiroTitular = elencoCasa.map((p) => (p.nome === "Artilheiro" ? { ...p, role: "xi" } : p));
assert.strictEqual(artilheiroForaDoXi(comArtilheiroTitular), null);

/* ---------------- goleiro titular fora ---------------- */

// o titular é o goleiro com mais minutos; os dois estão fora do XI → titular fora
const doisGoleiros = [
  { nome: "Titular", posicao: "GOL", role: "sidelined", minutos: 1800 },
  { nome: "Reserva", posicao: "GOL", role: "xi", minutos: 200 },
];
const gk = goleiroTitularFora(doisGoleiros);
assert.ok(gk, "goleiro titular fora precisa ser detectado");
assert.strictEqual(gk.jogador, "Titular");
assert.strictEqual(gk.situacao, "fora");

// o reserva jogando com o titular no banco também é "titular fora"
const reservaJogando = [
  { nome: "Titular", posicao: "GOL", role: "bench", minutos: 1800 },
  { nome: "Reserva", posicao: "GOL", role: "xi", minutos: 200 },
];
assert.strictEqual(goleiroTitularFora(reservaJogando).situacao, "banco");

// titular em campo → nada acontece
const titularJogando = [
  { nome: "Titular", posicao: "GOL", role: "xi", minutos: 1800 },
  { nome: "Reserva", posicao: "GOL", role: "bench", minutos: 200 },
];
assert.strictEqual(goleiroTitularFora(titularJogando), null);

// sem minutos publicados não há como saber quem é o titular → Regra de Ouro
assert.strictEqual(
  goleiroTitularFora([
    { nome: "A", posicao: "GK", role: "bench", minutos: null },
    { nome: "B", posicao: "GK", role: "xi", minutos: null },
  ]),
  null,
);

/* ---------------- ajuste completo ---------------- */

// escalação ausente/vazia → neutro e sem aviso
for (const entrada of [null, undefined, {}, { casa: [], fora: [] }]) {
  const aj = ajusteDeAusencias(entrada);
  assert.strictEqual(aj.fatorCasa, 1, `entrada ${JSON.stringify(entrada)} deve ser neutra`);
  assert.strictEqual(aj.fatorFora, 1);
  assert.strictEqual(aj.aplicado, false);
  assert.deepStrictEqual(aj.avisos, []);
}

const elencoFora = [
  { nome: "Goleiro Fora", posicao: "Goalkeeper", role: "xi", gols: 0, minutos: 1700 },
  { nome: "Atacante Fora", posicao: "Attacker", role: "xi", gols: 6, minutos: 1500 },
];

// artilheiro da casa no banco: −15% no λ da casa, visitante intacto
const soArtilheiro = ajusteDeAusencias(
  { casa: elencoCasa, fora: elencoFora },
  { timeCasa: "Casa", timeFora: "Fora" },
);
assert.strictEqual(soArtilheiro.fatorCasa, +(1 - PENALIDADE_ARTILHEIRO).toFixed(4));
assert.strictEqual(soArtilheiro.fatorFora, 1);
assert.strictEqual(soArtilheiro.aplicado, true);
assert.ok(soArtilheiro.avisos.some((a) => /Desfalque: Casa sem o artilheiro Artilheiro/.test(a)), soArtilheiro.aviso);

// goleiro titular da casa fora: λ do VISITANTE sobe 10%
const soGoleiro = ajusteDeAusencias(
  {
    casa: elencoCasa.map((p) => (p.nome === "Artilheiro" ? { ...p, role: "xi" } : p)),
    fora: [
      { nome: "GK Casa", posicao: "Goalkeeper", role: "sidelined", gols: 0, minutos: 1800 },
      { nome: "GK Reserva", posicao: "Goalkeeper", role: "xi", gols: 0, minutos: 100 },
    ],
  },
  { timeCasa: "Casa", timeFora: "Fora" },
);
assert.strictEqual(soGoleiro.fatorCasa, +(1 + BONUS_SEM_GOLEIRO).toFixed(4));
assert.strictEqual(soGoleiro.fatorFora, 1);
assert.ok(soGoleiro.avisos.some((a) => /goleiro titular GK Casa/.test(a)));

// artilheiro no banco E goleiro do visitante fora → 0,85 × 1,10 = 0,935
const combinado = ajusteDeAusencias(
  {
    casa: elencoCasa,
    fora: [
      { nome: "GK Fora", posicao: "Goalkeeper", role: "sidelined", gols: 0, minutos: 1800 },
      { nome: "GK Reserva", posicao: "Goalkeeper", role: "xi", gols: 0, minutos: 100 },
    ],
  },
  { timeCasa: "Casa", timeFora: "Fora" },
);
assert.strictEqual(r4(combinado.fatorCasa), r4(0.85 * 1.1));

// artilheiro JÁ descontado pelo desfalqueLambda: não perde 15% duas vezes
const jaContado = ajusteDeAusencias(
  { casa: elencoCasa, fora: elencoFora },
  { timeCasa: "Casa", timeFora: "Fora", jaDescontadosCasa: ["Artilheiro"] },
);
assert.strictEqual(jaContado.fatorCasa, 1, "dupla contagem do mesmo jogador não é permitida");
assert.strictEqual(jaContado.artilheiroCasa.jaDescontado, true);
assert.ok(/já contabilizado/.test(jaContado.avisos[0]), jaContado.avisos[0]);

/* ---------------- integração com o motor ---------------- */

let seq = 0;
const jogo = (gf, ga, home) => ({
  id: `g${++seq}`,
  date: "2026-04-20",
  league: "bra.1",
  home,
  gf,
  ga,
  res: gf > ga ? "V" : gf === ga ? "E" : "D",
  xgEst: gf,
  oppXgEst: ga,
  xgF: null,
  xgA: null,
  corners: 5,
  oppCorners: 5,
  yellow: 1,
  red: 0,
  oppYellow: 1,
  fouls: 12,
  oppFouls: 12,
});

const historico = () => {
  seq = 0;
  return {
    casa: [3, 2, 2, 1, 2, 3, 1, 2, 2, 1].map((g) => jogo(g, 1, true)),
    fora: [1, 1, 0, 1, 2, 0, 1, 1, 0, 2].map((g) => jogo(g, 1, false)),
  };
};

// dataJogo bem depois do último jogo: só a escalação pode mexer no λ
const refer = { dataJogo: "2026-05-20" };

const h1 = historico();
const semEscalacao = runModel("Casa", "Fora", h1.casa, h1.fora, 2.65, undefined, null, undefined, null, refer);
assert.strictEqual(semEscalacao.ausencias, null, "sem escalação não há ajuste de ausência");

const h2 = historico();
const comArtilheiroFora = runModel("Casa", "Fora", h2.casa, h2.fora, 2.65, undefined, null, undefined, null, {
  ...refer,
  escalacao: { casa: elencoCasa, fora: elencoFora },
});
assert.ok(comArtilheiroFora.ausencias, "o ajuste precisa aparecer no resultado");
assert.strictEqual(comArtilheiroFora.ausencias.fatorCasa, 0.85);
assert.ok(
  comArtilheiroFora.lambdaHome < semEscalacao.lambdaHome,
  `λ da casa deve cair (${semEscalacao.lambdaHome} → ${comArtilheiroFora.lambdaHome})`,
);
assert.strictEqual(comArtilheiroFora.lambdaAway, semEscalacao.lambdaAway, "o lado sem ausência não pode se mexer");
assert.ok(
  comArtilheiroFora.factors.some((f) => /Desfalque: Casa sem o artilheiro/.test(f)),
  "o motivo congelado precisa registrar o desfalque",
);

console.log("ausenciasLambda: ok");
