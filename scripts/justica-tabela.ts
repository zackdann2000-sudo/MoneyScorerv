/**
 * Tabela de justiça de uma liga — xPts e xGDiff calculados do banco.
 *
 * Só LÊ o banco. Não faz build, não chama API, não escreve nada.
 *
 *   npx tsx scripts/justica-tabela.ts                 # Brasileirão
 *   npx tsx scripts/justica-tabela.ts 33              # Premier League (id interno)
 *   npx tsx scripts/justica-tabela.ts eng.1 --json    # código ESPN
 *
 * A saída é a MESMA que a aba "Justiça (xPts)" da tela de classificação
 * publica: o script existe para conferir a conta sem abrir o navegador.
 */
import "dotenv/config";
import { lerTabelaJustica } from "@/lib/hub/justicaDados";
import { resolverLigaId } from "@/lib/hub/standings";

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const alvo = args.find((a) => !a.startsWith("--")) ?? "bra.1";

  const leagueId = await resolverLigaId(alvo);
  if (!leagueId) {
    console.error(`Liga não encontrada: ${alvo}`);
    process.exit(1);
  }

  const tabela = await lerTabelaJustica(leagueId);
  if (!tabela) {
    console.error(`Sem jogos finalizados no banco para a liga ${alvo} (id ${leagueId}).`);
    process.exit(1);
  }

  if (json) {
    console.log(JSON.stringify({ leagueId, alvo, ...tabela }, null, 2));
    process.exit(0);
  }

  const n = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sinal = (v: number) => (v > 0 ? `+${n(v)}` : n(v));

  console.log(`\nJUSTIÇA — ${alvo} (liga ${leagueId}) · ${tabela.jogos} jogos · média ${n(tabela.leagueGoalAvg)} gols/jogo`);
  console.log(
    `xG real nos dois lados em ${Math.round(tabela.coberturaXg * 100)}% dos jogos` +
      (tabela.leagueFallback ? " · amostra curta (padrão neutro)" : ""),
  );
  console.log("\n  #  TIME                          xP      P      Δ      xG    xGA    xGD");
  for (const l of tabela.linhas) {
    console.log(
      `  ${String(l.position).padStart(2)}  ${l.teamName.slice(0, 26).padEnd(26)} ` +
        `${n(l.xPoints).padStart(7)} ${String(l.pontos).padStart(5)} ${sinal(l.xPointsDiff).padStart(7)} ` +
        `${n(l.xgFor).padStart(7)} ${n(l.xgAgainst).padStart(6)} ${sinal(l.xgDiff).padStart(6)}`,
    );
  }
  console.log("");
  process.exit(0);
}

main().catch((e) => {
  console.error("ERRO:", e?.message || e);
  process.exit(1);
});
