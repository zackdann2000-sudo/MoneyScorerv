const assert = require("assert");
const { montarTopJogos } = require("./homeDashboard.js");

/* --------------------------------------------------------------------------
   hub_jogo mínimo, no formato que a query devolve (probabilidade 0..1).
   `value` é a value bet gravada; `probabilities` é o 1X2 do modelo.
   -------------------------------------------------------------------------- */
const jogo = (o = {}) => ({
  id: o.id ?? 1,
  kickoff: new Date(o.iso || "2026-11-30T22:00:00.000Z"),
  liveState: o.state || "pre",
  homeScore: 0,
  awayScore: 0,
  venueName: null,
  roundName: null,
  league: { id: 1, name: o.liga || "Brasileirão", country: "Brasil", isExperimental: false },
  home: { id: 1, name: o.casa || "Casa", logoUrl: null, tablePosition: null },
  away: { id: 2, name: o.fora || "Fora", logoUrl: null, tablePosition: null },
  probabilities: o.prob || null,
  expectedGoals: o.xg ?? null,
  xg: null,
  hasOdds: !!o.value,
  value: o.value || null,
});

const dados = (games) => ({
  groups: [{ id: 1, name: "Brasileirão", country: "Brasil", isExperimental: false, games }],
  demo: false,
  total: games.length,
  notice: null,
});

/* ---------- demonstração não vira painel ---------- */
let r = montarTopJogos({ groups: [], demo: true, total: 12, notice: "Nenhum jogo no banco." }, 8);
assert.strictEqual(r.demo, true);
assert.strictEqual(r.jogos.length, 0, "demo não entra na home de quem paga");
assert.ok(/banco/i.test(r.aviso || ""), "o aviso do banco é repassado");
assert.strictEqual(montarTopJogos(null).jogos.length, 0, "sem dados não explode");

/* ---------- value bet manda: pick, prob, odd e EV ---------- */
r = montarTopJogos(
  dados([
    jogo({
      id: 10,
      prob: { home: 0.62, draw: 0.22, away: 0.16 },
      value: { market: "1X2", selection: "Home", probability: 0.624, odds: 1.85, value: 0.1544, isHotPick: true },
    }),
  ]),
  8,
);
assert.strictEqual(r.jogos.length, 1);
let j = r.jogos[0];
assert.strictEqual(j.pick, "1X2 · Casa");
assert.strictEqual(j.prob, 62.4);
assert.strictEqual(j.odd, 1.85);
assert.strictEqual(j.ev, 15.4);
assert.strictEqual(j.origem, "valor");
assert.strictEqual(r.comValor, 1);

/* ---------- sem odd não existe EV: cai no 1X2 do modelo ---------- */
r = montarTopJogos(dados([jogo({ id: 11, prob: { home: 0.3, draw: 0.25, away: 0.45 } })]), 8);
j = r.jogos[0];
assert.strictEqual(j.pick, "1X2 · Fora", "o pick é a maior probabilidade");
assert.strictEqual(j.prob, 45);
assert.strictEqual(j.odd, null, "sem cota, odd fica nula");
assert.strictEqual(j.ev, null, "sem odd não há EV");
assert.strictEqual(j.origem, "1x2");

/* ---------- jogo encerrado não entra ---------- */
r = montarTopJogos(dados([jogo({ id: 12, state: "post", prob: { home: 0.5, draw: 0.3, away: 0.2 } })]), 8);
assert.strictEqual(r.jogos.length, 0);
assert.strictEqual(r.total, 0);

/* ---------- ordenação: EV maior primeiro, depois probabilidade ---------- */
const comValor = (id, ev, prob) =>
  jogo({
    id,
    prob: { home: prob, draw: 0.1, away: 0.05 },
    value: { market: "Over/Under", selection: "Over 2.5", probability: prob, odds: 2, value: ev },
  });
r = montarTopJogos(dados([comValor(1, 0.05, 0.55), comValor(2, 0.2, 0.5), comValor(3, 0.2, 0.6)]), 8);
assert.deepStrictEqual(
  r.jogos.map((x) => x.id),
  [3, 2, 1],
  "EV desc e, no empate de EV, probabilidade desc",
);
assert.strictEqual(r.jogos[0].pick, "Gols · Mais de 2.5");

/* ---------- limite e jogo ao vivo primeiro ---------- */
const muitos = Array.from({ length: 12 }, (_, i) => comValor(i + 1, 0.01 * i, 0.4));
muitos.push(jogo({ id: 99, state: "in", prob: { home: 0.5, draw: 0.3, away: 0.2 } }));
r = montarTopJogos(dados(muitos), 5);
assert.strictEqual(r.jogos.length, 5, "respeita o limite da tela");
assert.strictEqual(r.jogos[0].id, 99, "jogo ao vivo vem antes");
assert.strictEqual(r.jogos[0].aoVivo, true);
assert.strictEqual(r.total, 13, "o resumo conta todos os jogos em aberto");

console.log("homeDashboard: ok");
