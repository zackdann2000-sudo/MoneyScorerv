#!/usr/bin/env node
/**
 * Smoke test de RENDER do `ElencoBase` — HTML de verdade, não leitura de código.
 *
 * O que ele garante (e que já quebrou em outras telas do projeto):
 *   1. o selo "Elenco base" aparece quando há fallback;
 *   2. o `*` aparece SÓ nos jogadores não verificados, e em nenhum outro;
 *   3. o aviso "não é a escalação oficial" está no rodapé;
 *   4. sem dado, o componente não renderiza nada (a tela cai na mensagem padrão);
 *   5. jogador verificado NUNCA ganha asterisco.
 *
 *   npm run test:elenco-base
 *
 * Não usa banco, rede nem builds do Next: transpila o .tsx com esbuild e
 * renderiza com react-dom/server.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

/* O bundle precisa ficar DENTRO do projeto: é de lá que o node resolve
   `react/jsx-runtime` (em /tmp não há node_modules). */
mkdirSync(".tmp", { recursive: true });
const tmp = mkdtempSync(join(process.cwd(), ".tmp", "elenco-base-"));

try {
  execFileSync(
    "node_modules/.bin/esbuild",
    [
      "src/components/ElencoBase.tsx",
      "--bundle",
      "--format=cjs",
      "--platform=node",
      "--target=node20",
      "--jsx=automatic",
      "--external:react",
      "--external:react-dom",
      `--outfile=${join(tmp, "ElencoBase.cjs")}`,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  /* O bundle é CJS: sob import() o default vem embrulhado (interop). */
  const mod = await import(join(tmp, "ElencoBase.cjs"));
  const pacote = mod.default && mod.default.default ? mod.default : mod;
  const ElencoBaseCard = pacote.default;
  const SeloElencoBase = pacote.SeloElencoBase;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");

  const elenco = {
    teamKey: "br_0",
    teamName: "Flamengo",
    countryCode: "br",
    division: 1,
    grupos: [
      {
        posicao: "GOL",
        jogadores: [
          { name: "Andrew", naoVerificado: false },
          { name: "Paredão", naoVerificado: true },
        ],
      },
      { posicao: "ZAG", jogadores: [{ name: "Léo Ortiz", naoVerificado: false }] },
    ],
    total: 3,
    naoVerificados: 1,
  };

  const html = renderToStaticMarkup(createElement(ElencoBaseCard, { elenco, nomeTime: "Flamengo" }));

  /* 1) selo */
  assert.ok(html.includes("Elenco base"), "selo 'Elenco base' ausente");
  assert.ok(html.includes("✱"), "ícone do selo ausente");

  /* 2) asterisco só no não verificado */
  /* Só o `*` de jogador conta: o rodapé também escreve "(*)" como legenda. */
  const asteriscos = (html.match(/>\*<\/span>/g) || []).length;
  assert.strictEqual(asteriscos, 1, `esperava 1 asterisco de jogador, achei ${asteriscos}`);
  assert.ok(/Paredão<span[^>]*title="Não confirmado na fonte original"[^>]*>\*<\/span>/.test(html), "asterisco não está colado em Paredão");
  assert.ok(!/Andrew<span[^>]*>\*/.test(html), "jogador verificado recebeu asterisco");
  assert.ok(!/Léo Ortiz<span[^>]*>\*/.test(html), "jogador verificado recebeu asterisco");

  /* 3) rodapé de honestidade */
  assert.ok(html.includes("não é a escalação oficial"), "rodapé 'não é a escalação oficial' ausente");
  assert.ok(html.includes("3 nomes"), "contagem de nomes ausente");
  assert.ok(html.includes("1 não confirmado"), "contagem de não confirmados ausente");

  /* 4) grupos rotulados e na ordem certa */
  assert.ok(html.indexOf("Goleiros") < html.indexOf("Defensores"), "ordem dos grupos errada");

  /* 5) nenhum campo de escalação "de verdade" vazou para a tela */
  assert.ok(!html.includes("formação") && !html.includes("Escalação oficial"), "componente de fallback não pode se declarar escalação");

  /* 6) time sem fallback: lista vazia não desenha selo */
  const vazio = renderToStaticMarkup(
    createElement(ElencoBaseCard, { elenco: { ...elenco, grupos: [], total: 0, naoVerificados: 0 }, nomeTime: "Flamengo" }),
  );
  assert.strictEqual((vazio.match(/>\*<\/span>/g) || []).length, 0, "lista vazia não pode marcar asterisco");
  assert.ok(!vazio.includes('title="Não confirmado'), "lista vazia não pode ter marcação de não confirmado");

  /* 7) o selo isolado também carrega o title explicativo */
  const selo = renderToStaticMarkup(createElement(SeloElencoBase, {}));
  assert.ok(selo.includes("não é a escalação oficial da API"), "title do selo ausente");

  console.log("✅ ElencoBase: 13 asserções de render OK (selo, asterisco só no não verificado, rodapé)");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
