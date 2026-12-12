const assert = require("assert");
const {
  normalizarNome,
  grupoDaFonte,
  buscarPerfil,
  percentilDe,
  textoDoPercentil,
  seloDoProp,
  METRICA_DO_PROP,
  PERCENTIL_MINIMO_SELO,
  TOTAL_FBREF,
} = require("./fbref.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};

/* ---------------- 1. dataset ---------------- */

t("o dataset carrega (tuplas compactas do CSV do FBref)", () => {
  assert.ok(TOTAL_FBREF > 1500, `esperava milhares de jogadores, veio ${TOTAL_FBREF}`);
});

/* ---------------- 2. normalização ---------------- */

t("normalizarNome tira acento, caixa e pontuação", () => {
  assert.strictEqual(normalizarNome("Óscar Mingueza"), "oscar mingueza");
  assert.strictEqual(normalizarNome("  Á. Mac Allister "), "a mac allister");
  assert.strictEqual(normalizarNome(""), "");
});

t("grupoDaFonte traduz o código da fonte para a faixa do FBref", () => {
  assert.strictEqual(grupoDaFonte("G"), "GB");
  assert.strictEqual(grupoDaFonte("D"), "DF");
  assert.strictEqual(grupoDaFonte("M"), "MT");
  assert.strictEqual(grupoDaFonte("F"), "AT");
  assert.strictEqual(grupoDaFonte("Atacante"), "AT");
  assert.strictEqual(grupoDaFonte(""), null);
});

/* ---------------- 3. lookup ---------------- */

t("acha o jogador pelo nome completo e traz as três métricas", () => {
  const p = buscarPerfil("Mohamed Salah", "F");
  assert.ok(p, "Salah deveria estar no dataset");
  assert.strictEqual(p.grupo, "AT");
  assert.ok(typeof p.xg90 === "number" && p.xg90 > 0.3);
  assert.ok(typeof p.xag90 === "number");
  assert.ok(typeof p.progPasses90 === "number");
  assert.ok(p.percentis.xg90 >= 90, `xG do Salah deveria ser topo, veio ${p.percentis.xg90}`);
});

t("nome com acento da fonte casa com o dataset", () => {
  const comAcento = buscarPerfil("Óscar Mingueza", "M");
  const semAcento = buscarPerfil("Oscar Mingueza", "M");
  assert.ok(comAcento && semAcento);
  assert.strictEqual(comAcento.nome, semAcento.nome);
});

t("nome inexistente devolve null (nunca um perfil inventado)", () => {
  assert.strictEqual(buscarPerfil("Jogador Que Nao Existe", "F"), null);
  assert.strictEqual(buscarPerfil("", "F"), null);
});

t("goleiro pedido não recebe perfil de zagueiro do mesmo nome", () => {
  const p = buscarPerfil("Virgil van Dijk", "G");
  assert.strictEqual(p, null, "posição incompatível deve ser rejeitada");
});

/* ---------------- 4. percentil ---------------- */

t("percentil é a fração da coorte abaixo do valor", () => {
  const p = buscarPerfil("Mohamed Salah", "F");
  assert.ok(p.percentis.progPasses90 >= 0 && p.percentis.progPasses90 <= 100);
  assert.strictEqual(percentilDe("AT", "xg90", null), null);
});

t("selo por faixa, e nada abaixo do piso", () => {
  assert.strictEqual(textoDoPercentil(99), "Top 1%");
  assert.strictEqual(textoDoPercentil(96), "Top 5%");
  assert.strictEqual(textoDoPercentil(92), "Top 10%");
  assert.strictEqual(textoDoPercentil(78), "Top 25%");
  assert.strictEqual(textoDoPercentil(PERCENTIL_MINIMO_SELO - 1), null);
  assert.strictEqual(textoDoPercentil(Number.NaN), null);
});

/* ---------------- 5. selo do card ---------------- */

t("só os mercados mapeados recebem selo", () => {
  assert.strictEqual(METRICA_DO_PROP.gols, "xg90");
  assert.strictEqual(METRICA_DO_PROP.assistencias, "xag90");
  assert.strictEqual(METRICA_DO_PROP.passesCertos, "progPasses90");
  assert.strictEqual(seloDoProp("Mohamed Salah", "cartoes", "F"), null);
});

t("selo do card traz base e coorte (percentil sem base é adivinhação)", () => {
  const selo = seloDoProp("Mohamed Salah", "gols", "F");
  assert.ok(selo, "Salah deveria ter selo de xG");
  assert.strictEqual(selo.metrica, "xg90");
  assert.strictEqual(selo.rotulo, "xG");
  assert.ok(selo.coorte > 100);
  assert.ok(selo.percentil >= PERCENTIL_MINIMO_SELO);
  assert.strictEqual(selo.selo, textoDoPercentil(selo.percentil));
});

t("jogador fora do dataset não ganha selo", () => {
  assert.strictEqual(seloDoProp("Jogador Que Nao Existe", "gols", "F"), null);
});

console.log(`\n${ok} testes de fbref passaram`);
