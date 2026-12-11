const assert = require("assert");
const { acharJogador, xgDoJogador } = require("./players.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

const JOGADORES = [
  { player: "Erling Haaland", team: "Manchester City", xgTotal: 17.42, xgPorJogo: 0.871, jogos: 20, chutes: 64 },
  { player: "Bukayo Saka", team: "Arsenal", xgTotal: 7.85, xgPorJogo: 0.436, jogos: 18, chutes: 48 },
  { player: "Joao Silva", team: "Arsenal", xgTotal: 1.2, xgPorJogo: 0.2, jogos: 6, chutes: 9 },
  { player: "Joao Silva", team: "Everton", xgTotal: 4.1, xgPorJogo: 0.41, jogos: 10, chutes: 22 },
];

t("acha o jogador por nome exato, ignorando caixa e acento", () => {
  assert.strictEqual(acharJogador(JOGADORES, "erling haaland").team, "Manchester City");
  assert.strictEqual(acharJogador(JOGADORES, "BUKAYO SAKA").team, "Arsenal");
});

t("nome parecido NÃO casa (xG de outro jogador é pior que xG nenhum)", () => {
  assert.strictEqual(acharJogador(JOGADORES, "Haaland"), null);
  assert.strictEqual(acharJogador(JOGADORES, "Erling"), null);
  assert.strictEqual(acharJogador(JOGADORES, "Silva"), null);
});

t("homônimo é desempatado pelo time", () => {
  const noArsenal = acharJogador(JOGADORES, "Joao Silva", "Arsenal");
  const noEverton = acharJogador(JOGADORES, "Joao Silva", "Everton");
  assert.strictEqual(noArsenal.xgPorJogo, 0.2);
  assert.strictEqual(noEverton.xgPorJogo, 0.41);
});

t("homônimo sem time informado pega o primeiro (determinístico, ordem da fonte)", () => {
  const semTime = acharJogador(JOGADORES, "Joao Silva");
  assert.strictEqual(semTime.team, "Arsenal");
});

t("jogador de outro time com o mesmo nome não vaza", () => {
  assert.strictEqual(acharJogador(JOGADORES, "Erling Haaland", "Arsenal"), null);
});

t("nome vazio devolve null", () => {
  assert.strictEqual(acharJogador(JOGADORES, ""), null);
  assert.strictEqual(acharJogador(JOGADORES, "   "), null);
});

t("xgDoJogador monta o objeto da calibração", () => {
  const r = xgDoJogador(JOGADORES, "Erling Haaland", "Manchester City");
  assert.strictEqual(r.fonte, "understat");
  assert.strictEqual(r.xgPorJogo, 0.871);
  assert.strictEqual(r.jogos, 20);
});

t("jogador inexistente devolve null (motor publica media_jogador)", () => {
  assert.strictEqual(xgDoJogador(JOGADORES, "Ninguem"), null);
});

t("lista vazia não estoura", () => {
  assert.strictEqual(acharJogador([], "Haaland"), null);
  assert.strictEqual(xgDoJogador([], "Haaland"), null);
});

console.log(`\n✅ players: ${ok} asserção(ões) verde(s)`);
