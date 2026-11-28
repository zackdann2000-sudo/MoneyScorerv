/**
 * Testes do fallback de jogadores.
 *
 * O que pode quebrar em produção se isto errar:
 *  • o fallback passar por cima de um jogador que a API já trouxe (regra de ouro);
 *  • "Léo Ortiz" e "Leo Ortiz" virarem duas pessoas na mesma escalação;
 *  • o asterisco de "não verificado" sumir da tela.
 */
const assert = require("assert");
const { normName, playerKey, isUnverified, cleanPlayerName } = require("./playerKey.js");
const { mergeSquad, ehFallback, POSICOES, elencoBaseParaExibicao, resolverTimeNoMapa } = require("./fallbackPlayers.js");

function fp(name, position, teamKey = "br_0", verified = true) {
  return {
    teamKey,
    countryCode: "br",
    division: 1,
    position,
    name,
    nameNorm: normName(name),
    verified,
  };
}

function main() {
  /* ---------------- normalização ---------------- */
  assert.strictEqual(normName("Léo Ortiz"), "leo ortiz");
  assert.strictEqual(normName("LEO ORTIZ"), "leo ortiz");
  assert.strictEqual(normName("Al-Ghamdi"), "alghamdi");
  assert.strictEqual(normName("Paredão*"), "paredao");
  assert.strictEqual(normName("  João   Pedro  "), "joao pedro");
  assert.strictEqual(normName(""), "");
  assert.strictEqual(normName("***"), "");
  assert.strictEqual(playerKey("Léo Ortiz"), "leo-ortiz");

  /* ---------------- asterisco ---------------- */
  assert.strictEqual(isUnverified("Paredão*"), true);
  assert.strictEqual(isUnverified("Paredão *"), true);
  assert.strictEqual(isUnverified("Pedro"), false);
  assert.strictEqual(isUnverified("P*edro"), false, "só no fim conta como não verificado");
  assert.strictEqual(cleanPlayerName("  Paredão*  "), "Paredão", "exibição sem asterisco, com acento");
  assert.strictEqual(cleanPlayerName("Al-Ghamdi*"), "Al-Ghamdi", "hífen preservado no nome de exibição");

  /* ---------------- API vazia → tudo fallback ---------------- */
  const elenco = [fp("Rossi", "GOL"), fp("Arrascaeta", "MEI"), fp("Pedro", "ATA")];
  const soFallback = mergeSquad([], elenco);
  assert.strictEqual(soFallback.fonte, "fallback");
  assert.strictEqual(soFallback.apiCount, 0);
  assert.strictEqual(soFallback.fallbackAdicionado, 3);
  assert.strictEqual(soFallback.squad.length, 3);

  /* ---------------- API manda: mesmo nome é descartado ---------------- */
  const api = [{ name: "Pedro", place: 9 }];
  const misto = mergeSquad(api, elenco);
  assert.strictEqual(misto.fonte, "misto");
  assert.strictEqual(misto.apiCount, 1);
  assert.strictEqual(misto.fallbackDescartado, 1, "Pedro do fallback sai porque a API já tem Pedro");
  assert.strictEqual(misto.fallbackAdicionado, 2);
  assert.strictEqual(misto.squad.length, 3);
  assert.strictEqual(misto.squad[0], api[0], "objeto da API volta por referência, não copiado");
  assert.strictEqual(misto.squad[0].name, "Pedro");
  assert.strictEqual(misto.squad[0].origem, undefined, "API não ganha carimbo de fallback");

  /* ---------------- acento/caixa não duplica ---------------- */
  const apiAcento = [{ name: "Leo Ortiz" }];
  const dupAcento = mergeSquad(apiAcento, [fp("Léo Ortiz", "ZAG")]);
  assert.strictEqual(dupAcento.fallbackAdicionado, 0);
  assert.strictEqual(dupAcento.fallbackDescartado, 1);
  assert.strictEqual(dupAcento.fonte, "api");

  /* ---------------- `short` também conta como identidade ---------------- */
  const dupShort = mergeSquad([{ name: "L. Ortiz", short: "Léo Ortiz" }], [fp("Léo Ortiz", "ZAG")]);
  assert.strictEqual(dupShort.fallbackAdicionado, 0, "nome do fallback casado com o `short` da API");

  /* ---------------- dedup interno respeita a posição ---------------- */
  const mesmoTime = [fp("Al-Ghamdi", "ATA"), fp("Al-Ghamdi", "MEI")];
  const duasPessoas = mergeSquad([], mesmoTime);
  assert.strictEqual(duasPessoas.fallbackAdicionado, 2, "sa_7: mesmo sobrenome, posições diferentes, pessoas diferentes");
  assert.strictEqual(duasPessoas.fallbackDuplicado, 0);

  const repetido = mergeSquad([], [fp("Pedro", "ATA"), fp("Pedro", "ATA")]);
  assert.strictEqual(repetido.fallbackAdicionado, 1);
  assert.strictEqual(repetido.fallbackDuplicado, 1);

  /* ---------------- asterisco sobrevive ao merge ---------------- */
  const comAst = mergeSquad([], [fp("Paredão*", "GOL", "br_2", false)]);
  const p = comAst.squad[0];
  assert.ok(ehFallback(p));
  assert.strictEqual(p.naoVerificado, true);
  assert.strictEqual(p.name, "Paredão", "nome de exibição limpo");
  assert.strictEqual(p.nameNorm, "paredao", "chave sem asterisco");
  assert.strictEqual(p.verified, false, "marca de origem preservada");

  /* ---------------- entradas inválidas não inventam jogador ---------------- */
  const vazio = mergeSquad(null, null);
  assert.deepStrictEqual(vazio.squad, []);
  assert.strictEqual(vazio.fonte, "api");

  const soLixo = mergeSquad([], [fp("***", "ATA")]);
  assert.strictEqual(soLixo.fallbackAdicionado, 0, "nome que normaliza para vazio é descartado");

  /* ---------------- ordem: API primeiro, fallback no fim ---------------- */
  const ordem = mergeSquad([{ name: "Zico" }], [fp("Rossi", "GOL")]);
  assert.strictEqual(ordem.squad[0].name, "Zico");
  assert.strictEqual(ordem.squad[1].name, "Rossi");

  assert.deepStrictEqual(POSICOES, ["GOL", "ZAG", "MEI", "ATA"]);

  /* ---------------- elenco base (lista por posição) ---------------- */
  const plantel = [
    fp("Rossi", "GOL"),
    fp("Andrew", "GOL"),
    fp("Varela", "ZAG"),
    fp("Léo Ortiz", "ZAG"),
    fp("Pulgar", "MEI"),
    fp("Pedro", "ATA"),
    fp("Paredão*", "GOL", "br_0", false),
  ];
  const base = elencoBaseParaExibicao({ teamKey: "br_0", teamName: "Flamengo", countryCode: "br", division: 1 }, plantel);
  assert.strictEqual(base.teamName, "Flamengo");
  assert.strictEqual(base.total, 7);
  assert.strictEqual(base.naoVerificados, 1);
  assert.deepStrictEqual(
    base.grupos.map((g) => g.posicao),
    ["GOL", "ZAG", "MEI", "ATA"],
    "ordem fixa, grupo vazio omitido"
  );
  assert.deepStrictEqual(
    base.grupos[0].jogadores.map((j) => j.name),
    ["Andrew", "Paredão", "Rossi"],
    "alfabético dentro do grupo, sem asterisco no nome exibido"
  );
  assert.strictEqual(base.grupos[0].jogadores.find((j) => j.name === "Paredão").naoVerificado, true);
  assert.strictEqual(base.grupos[1].jogadores.length, 2);

  // Homônimo em posição diferente continua sendo duas pessoas na lista.
  const homonimos = elencoBaseParaExibicao({ teamKey: "sa_13", teamName: "Al-Hilal" }, [
    fp("Al-Ghamdi", "ATA", "sa_13", false),
    fp("Al-Ghamdi", "GOL", "sa_13", false),
  ]);
  assert.strictEqual(homonimos.total, 2);
  assert.strictEqual(homonimos.naoVerificados, 2);

  // Sem jogador, sem lista: a tela cai na mensagem de "não divulgada".
  assert.strictEqual(elencoBaseParaExibicao({ teamKey: "br_0", teamName: "Flamengo" }, []), null);
  assert.strictEqual(elencoBaseParaExibicao({ teamKey: "br_0", teamName: "Flamengo" }, null), null);

  // Posição fora do domínio é descartada em vez de virar grupo.
  const sujo = elencoBaseParaExibicao({ teamKey: "br_0", teamName: "Flamengo" }, [
    { ...fp("Zico", "ATA"), position: "VOL" },
    fp("Rossi", "GOL"),
  ]);
  assert.strictEqual(sujo.total, 1);

  /* ---------------- resolvedor do mapa: ID primeiro, nome depois ---------------- */
  const mapa = [
    { teamKey: "br_0", teamName: "Flamengo", countryCode: "br", division: 1, externalTeamId: "819" },
    { teamKey: "br_1", teamName: "Palmeiras", countryCode: "br", division: 1, externalTeamId: null },
    { teamKey: "br_4", teamName: "São Paulo", countryCode: "br", division: 1, externalTeamId: "2026" },
    { teamKey: "pt_1", teamName: "Porto", countryCode: "pt", division: 1, externalTeamId: "437" },
  ];

  // O ID vence o nome quando os dois estão presentes e discordam.
  assert.strictEqual(
    resolverTimeNoMapa(mapa, { externalTeamId: "819", teamName: "Palmeiras" }).teamKey,
    "br_0",
    "id manda: nome errado não troca o clube"
  );
  // ID desconhecido → cai para o nome exato.
  assert.strictEqual(resolverTimeNoMapa(mapa, { externalTeamId: "999999", teamName: "Palmeiras" }).teamKey, "br_1");
  // Time sem id, casado por nome com acento/caixa diferentes.
  assert.strictEqual(resolverTimeNoMapa(mapa, { teamName: "sao paulo" }).teamKey, "br_4");
  assert.strictEqual(resolverTimeNoMapa(mapa, { teamName: "  SÃO   PAULO " }).teamKey, "br_4");
  // Id com espaços acidentais ainda casa.
  assert.strictEqual(resolverTimeNoMapa(mapa, { externalTeamId: " 437 " }).teamKey, "pt_1");
  // Nada casando → null (e o fallback não serve plantel).
  assert.strictEqual(resolverTimeNoMapa(mapa, { externalTeamId: "1", teamName: "Real Madrid" }), null);
  assert.strictEqual(resolverTimeNoMapa(mapa, {}), null);
  assert.strictEqual(resolverTimeNoMapa(null, { teamName: "Flamengo" }), null);
  assert.strictEqual(resolverTimeNoMapa([], { teamName: "Flamengo" }), null);
  // Nome vazio não pode casar com o primeiro time do mapa.
  assert.strictEqual(resolverTimeNoMapa(mapa, { teamName: "" }), null);

  /* Dois slots reivindicando o mesmo clube (br_16 e br_22 = Fortaleza no
     arquivo real): o nome não pode escolher um deles no chute. */
  const ambiguo = [
    { teamKey: "br_16", teamName: "Fortaleza", countryCode: "br", division: 1, externalTeamId: null },
    { teamKey: "br_22", teamName: "Fortaleza", countryCode: "br", division: 2, externalTeamId: "6272" },
  ];
  assert.strictEqual(
    resolverTimeNoMapa(ambiguo, { teamName: "Fortaleza" }),
    null,
    "nome repetido não resolve: melhor vazio que o elenco do time errado"
  );
  assert.strictEqual(resolverTimeNoMapa(ambiguo, { externalTeamId: "6272" }).teamKey, "br_22", "o id desempata");
  assert.strictEqual(
    resolverTimeNoMapa(ambiguo, { externalTeamId: "6272", teamName: "Fortaleza" }).teamKey,
    "br_22",
    "id vence o nome ambíguo"
  );
  // Time sem id e com nome único continua resolvendo normalmente.
  assert.strictEqual(resolverTimeNoMapa(ambiguo, { teamName: "Bahia" }), null);

  console.log("✅ fallbackPlayers: 46 asserções OK");
}

main();
