const assert = require("assert");
const { readFileSync } = require("fs");
const { join } = require("path");
const {
  decodificarUnderstat,
  extrairBloco,
  resumirTime,
  parseTeamsData,
  parseUnderstatHtml,
  parsePlayersData,
  parseUnderstatPlayersHtml,
  acharTime,
  isUnderstatLeague,
  normUnderstat,
  getUnderstatXG,
  UNDERSTAT_LEAGUES,
} = require("./understat.js");

let ok = 0;
const t = (nome, fn) => {
  fn();
  ok++;
  console.log(`✅ ${nome}`);
};
const perto = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

const FIXTURE = readFileSync(join(__dirname, "__fixtures__", "understat-epl.html"), "utf8");

/* ---------------- 1. decode ---------------- */
t("decodifica \\xNN para o caractere certo", () => {
  assert.strictEqual(decodificarUnderstat("\\x41\\x42\\x43"), "ABC");
});

t("decodifica acento e UTF-8 de dois bytes", () => {
  /* "é" em UTF-8 é C3 A9 — o Understat escapa byte a byte */
  assert.strictEqual(decodificarUnderstat("caf\\xc3\\xa9"), "café");
});

t("escape desconhecido não estoura", () => {
  assert.strictEqual(decodificarUnderstat("a\\qb"), "a\\qb");
});

/* ---------------- 2. extração do bloco ---------------- */
t("extrai o bloco teamsData do HTML real", () => {
  const bruto = extrairBloco(FIXTURE, "teamsData");
  assert.ok(bruto && typeof bruto === "object", "teamsData precisa virar objeto");
});

t("HTML sem teamsData devolve null (site fora do ar)", () => {
  const fora = "<html><body><h1>Understat.com</h1> We will come back soon</body></html>";
  assert.strictEqual(extrairBloco(fora, "teamsData"), null);
  assert.deepStrictEqual(parseUnderstatHtml(fora), []);
});

t("JSON corrompido não derruba o parser", () => {
  const ruim = `<script>var teamsData = JSON.parse('\\x7B\\x22a\\x22');</script>`;
  assert.deepStrictEqual(parseUnderstatHtml(ruim), []);
});

/* ---------------- 3. média por jogo ---------------- */
t("média xG/xGA por jogo conta só jogos válidos", () => {
  const r = resumirTime("Time", [
    { xG: "2.0", xGA: "1.0" },
    { xG: "1.0", xGA: "2.0" },
  ]);
  assert.ok(perto(r.xgFor, 1.5), `xgFor ${r.xgFor}`);
  assert.ok(perto(r.xgAgainst, 1.5), `xgAgainst ${r.xgAgainst}`);
  assert.strictEqual(r.jogos, 2);
});

t("jogo com xG inválido é ignorado, não vira zero", () => {
  const r = resumirTime("Time", [
    { xG: "2.0", xGA: "1.0" },
    { xG: "abc", xGA: null },
  ]);
  assert.strictEqual(r.jogos, 1, "só 1 jogo válido");
  assert.ok(perto(r.xgFor, 2.0), `xgFor ${r.xgFor}`);
});

t("time sem jogo nenhum devolve null", () => {
  assert.strictEqual(resumirTime("Vazio", []), null);
  assert.strictEqual(resumirTime("Vazio", undefined), null);
});

/* ---------------- 4. parse da tabela ---------------- */
t("parse devolve todos os times com histórico, ordenado por xG desc", () => {
  const times = parseUnderstatHtml(FIXTURE);
  assert.strictEqual(times.length, 3, "3 times têm histórico; 2 são descartados");
  assert.deepStrictEqual(
    times.map((x) => x.team),
    ["Manchester City", "Arsenal", "Everton"]
  );
});

t("média do Manchester City confere com o fixture", () => {
  const city = parseUnderstatHtml(FIXTURE).find((x) => x.team === "Manchester City");
  assert.ok(perto(city.xgFor, (2.41 + 1.77 + 2.05) / 3), `xgFor ${city.xgFor}`);
  assert.ok(perto(city.xgAgainst, (0.87 + 1.12 + 0.94) / 3), `xgAgainst ${city.xgAgainst}`);
  assert.strictEqual(city.jogos, 3);
});

t("time sem histórico e time com xG inválido ficam fora", () => {
  const nomes = parseTeamsData(extrairBloco(FIXTURE, "teamsData")).map((x) => x.team);
  assert.ok(!nomes.includes("Time Sem Jogo"));
  assert.ok(!nomes.includes("Time Com Xg Invalido"));
});

/* ---------------- 5. busca exata ---------------- */
t("acha o time com nome exato, ignorando caixa e acento", () => {
  const times = parseUnderstatHtml(FIXTURE);
  assert.ok(acharTime(times, "manchester city"));
  assert.ok(acharTime(times, "ARSENAL"));
});

t("nome parecido NÃO casa (sem fuzzy: xG de outro clube é pior que xG nenhum)", () => {
  const times = parseUnderstatHtml(FIXTURE);
  assert.strictEqual(acharTime(times, "Man City"), null);
  assert.strictEqual(acharTime(times, "Manchester"), null);
  assert.strictEqual(acharTime(times, "City"), null);
});

t("busca vazia devolve null", () => {
  assert.strictEqual(acharTime(parseUnderstatHtml(FIXTURE), ""), null);
});

t("normalização é a mesma do resto do projeto", () => {
  assert.strictEqual(normUnderstat("Brighton & Hove Albion"), "brightonhovealbion");
  assert.strictEqual(normUnderstat("Atlético Madrid"), "atleticomadrid");
});

/* ---------------- 5b. jogadores ---------------- */
t("parse de jogadores lê xG total e por jogo", () => {
  const js = parseUnderstatPlayersHtml(FIXTURE);
  assert.strictEqual(js.length, 3, "2 jogadores inválidos ficam fora");
  const haaland = js.find((j) => j.player === "Erling Haaland");
  assert.ok(perto(haaland.xgTotal, 17.42), `xgTotal ${haaland.xgTotal}`);
  assert.ok(perto(haaland.xgPorJogo, 17.42 / 20), `xgPorJogo ${haaland.xgPorJogo}`);
  assert.strictEqual(haaland.jogos, 20);
  assert.strictEqual(haaland.team, "Manchester City");
});

t("jogador com 0 jogos é descartado (dividir por zero daria Infinity)", () => {
  const js = parseUnderstatPlayersHtml(FIXTURE);
  assert.ok(!js.some((j) => j.player === "Jogador Sem Jogo"));
  assert.ok(js.every((j) => Number.isFinite(j.xgPorJogo) && Number.isFinite(j.xgTotal)));
});

t("jogador com xG não numérico é descartado", () => {
  const js = parseUnderstatPlayersHtml(FIXTURE);
  assert.ok(!js.some((j) => j.player === "Jogador Xg Invalido"));
});

t("playersData ausente devolve lista vazia (página degradada)", () => {
  const semJogadores = "<script>var teamsData = JSON.parse('\\x7B\\x7D');</script>";
  assert.deepStrictEqual(parseUnderstatPlayersHtml(semJogadores), []);
  assert.deepStrictEqual(parsePlayersData(null), []);
  assert.deepStrictEqual(parsePlayersData({ nao: "array" }), []);
});

t("jogadores vêm ordenados por xG total desc", () => {
  const nomes = parseUnderstatPlayersHtml(FIXTURE).map((j) => j.player);
  assert.deepStrictEqual(nomes, ["Erling Haaland", "Bukayo Saka", "Atletico Nunez"]);
});

/* ---------------- 6. allow-list de ligas ---------------- */
t("só as seis ligas do Understat passam", () => {
  for (const l of Object.keys(UNDERSTAT_LEAGUES)) assert.ok(isUnderstatLeague(l), l);
  assert.strictEqual(isUnderstatLeague("Brasileirao"), false);
  assert.strictEqual(isUnderstatLeague("../../etc/passwd"), false);
});

/* ---------------- 7. rede (injetada, sem tocar no site) ---------------- */
async function rede() {
  const fetchFake = (html) => async () => ({ ok: true, text: async () => html });
  const fakeVazio = async () => ({ ok: true, text: async () => "<html>We will come back soon</html>" });
  const fakeErro = async () => {
    throw new Error("ECONNREFUSED");
  };

  const bom = await getUnderstatXG("EPL", 2025, { fetchImpl: fetchFake(FIXTURE) });
  assert.ok(bom, "com HTML válido devolve tabela");
  assert.strictEqual(bom.liga, "EPL");
  assert.strictEqual(bom.season, 2025);
  assert.strictEqual(bom.times.length, 3);
  ok++;
  console.log("✅ rede: HTML válido devolve tabela");

  const vazio = await getUnderstatXG("EPL", 2025, { fetchImpl: fakeVazio });
  assert.strictEqual(vazio, null, "página sem teamsData (site fora) devolve null");
  ok++;
  console.log("✅ rede: página sem teamsData devolve null (é o estado de hoje)");

  const erro = await getUnderstatXG("EPL", 2025, { fetchImpl: fakeErro });
  assert.strictEqual(erro, null, "erro de rede devolve null");
  ok++;
  console.log("✅ rede: erro de rede devolve null sem lançar");

  const ligaInvalida = await getUnderstatXG("Brasileirao", 2025, { fetchImpl: fetchFake(FIXTURE) });
  assert.strictEqual(ligaInvalida, null, "liga fora da allow-list nem faz request");
  ok++;
  console.log("✅ rede: liga fora da allow-list nem faz request");

  const anoInvalido = await getUnderstatXG("EPL", 1999, { fetchImpl: fetchFake(FIXTURE) });
  assert.strictEqual(anoInvalido, null);
  ok++;
  console.log("✅ rede: temporada fora da faixa é recusada");

  console.log(`\n✅ understat: ${ok} asserção(ões) verde(s)`);
}

rede().catch((e) => {
  console.error("❌ understat:", e.message);
  process.exit(1);
});
