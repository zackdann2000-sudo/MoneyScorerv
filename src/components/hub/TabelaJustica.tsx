import { Scale } from "lucide-react";
import { Crest } from "@/components/ui";
import type { TabelaJustica as Tabela } from "@/lib/hub/justica";

/**
 * Tabela de justiça (xPoints / xGDiff).
 *
 * Server component puro: recebe a tabela já calculada por `lerTabelaJustica`.
 * A leitura é "xPts − pontos": positivo = o time produziu futebol para mais
 * pontos do que conquistou (devendo); negativo = conquistou mais do que
 * produziu (roubando). Verde/vermelho seguem essa leitura, não o saldo de gols.
 */

const pct = (v: number) => `${Math.round(v * 100)}%`;
const num = (v: number, casas = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

function Delta({ v }: { v: number }) {
  const perto = Math.abs(v) < 0.05;
  const tom = perto ? "text-mut" : v > 0 ? "text-danger" : "text-acc";
  const sinal = v > 0 ? "+" : "";
  return (
    <span className={`tabular-nums font-bold ${tom}`} title={perto ? "Dentro do esperado" : v > 0 ? "Pontos abaixo do esperado" : "Pontos acima do esperado"}>
      {sinal}
      {num(v)}
    </span>
  );
}

export default function TabelaJustica({ tabela }: { tabela: Tabela }) {
  if (tabela.linhas.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-panel p-6 text-center">
        <Scale size={22} className="mx-auto text-mut mb-2" />
        <p className="font-display font-bold">Sem jogos finalizados para calcular</p>
        <p className="text-[11px] text-mut mt-1 leading-relaxed">
          A tabela de justiça não usa cache do fornecedor nem média de liga como se fosse time: ela precisa dos resultados
          gravados em <span className="font-bold text-ink">hub_fixture</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-panel overflow-hidden">
      <table className="w-full text-[11px] border-collapse">
        <caption className="sr-only">Tabela de justiça — pontos esperados (xPts) e saldo de gols esperado (xGDiff)</caption>
        <thead>
          <tr className="bg-panel2 text-[9px] font-extrabold tracking-wider text-mut">
            <th scope="col" className="w-0 py-2 pl-2 pr-1 text-left">#</th>
            <th scope="col" className="py-2 pl-1 pr-2 text-left">TIME</th>
            <th scope="col" className="py-2 px-1 text-center" title="Pontos esperados pelo modelo">xP</th>
            <th scope="col" className="py-2 px-1 text-center max-sm:hidden">J</th>
            <th scope="col" className="py-2 px-1 text-center">P</th>
            <th scope="col" className="py-2 px-1 text-center">Δ</th>
            <th scope="col" className="py-2 px-1 text-center max-sm:hidden">xG</th>
            <th scope="col" className="py-2 px-1 text-center max-sm:hidden">xGA</th>
            <th scope="col" className="py-2 pl-1 pr-2 text-center">xGD</th>
          </tr>
        </thead>
        <tbody>
          {tabela.linhas.map((r) => (
            <tr key={r.teamId} className="border-t border-line/60">
              <td className="py-1 pl-2 pr-1 font-display font-bold text-[12px] text-mut tabular-nums">{r.position}</td>
              <td className="py-1 pl-1 pr-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Crest src={r.teamLogo ?? undefined} size={18} alt={r.teamName} />
                  <span className="font-bold truncate">{r.teamName}</span>
                </div>
              </td>
              <td className="px-1 text-center tabular-nums font-extrabold">{num(r.xPoints)}</td>
              <td className="px-1 text-center text-mut tabular-nums max-sm:hidden">{r.jogos}</td>
              <td className="px-1 text-center tabular-nums font-bold">{r.pontos}</td>
              <td className="px-1 text-center"><Delta v={r.xPointsDiff} /></td>
              <td className="px-1 text-center text-mut tabular-nums max-sm:hidden">{num(r.xgFor)}</td>
              <td className="px-1 text-center text-mut tabular-nums max-sm:hidden">{num(r.xgAgainst)}</td>
              <td
                className={`px-1 text-center tabular-nums font-bold ${r.xgDiff > 0 ? "text-acc" : r.xgDiff < 0 ? "text-danger" : "text-mut"}`}
              >
                {r.xgDiff > 0 ? "+" : ""}
                {num(r.xgDiff)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Explicação + honestidade da amostra (xG disponível, liga média usada, n de jogos). */
export function LegendaJustica({ tabela }: { tabela: Tabela }) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-panel2/50 p-2.5">
      <p className="text-[10px] font-extrabold tracking-wide text-mut">COMO A TABELA DE JUSTIÇA É CALCULADA</p>
      <p className="text-[11px] text-ink leading-snug mt-1">
        Cada jogo finalizado é reprojetado pelo motor Poisson/Dixon-Coles{" "}
        <span className="font-bold">sem o próprio jogo na amostra</span>. Somamos 3×P(vitória) + 1×P(empate) e chegamos ao{" "}
        <span className="font-bold">xP</span>; o λ de cada lado vira o{" "}
        <span className="font-bold">xG</span> e o <span className="font-bold">xGD</span>. Δ = xP − P: positivo é time devendo,
        negativo é time roubando.
      </p>
      <p className="text-[10px] text-mut mt-1">
        {tabela.jogos.toLocaleString("pt-BR")} jogos · média da liga {num(tabela.leagueGoalAvg, 2)} gols/jogo
        {tabela.leagueFallback ? " (amostra curta: padrão neutro)" : ""} · xG real nos dois lados em {pct(tabela.coberturaXg)} dos
        jogos
        {tabela.coberturaXg < 1 ? " — no restante o motor usa gols, nunca xG inventado" : ""}. Sem fatores de escalação/H2H: a
        conta é a da temporada, não a do jogo.
      </p>
    </div>
  );
}
