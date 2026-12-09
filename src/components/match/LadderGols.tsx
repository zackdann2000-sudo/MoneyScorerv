"use client";

/**
 * Bloco "Projeção de Gols (Over/Under)" da aba Pré-Live.
 *
 * Recebe o ladder já calculado pelo servidor (`/api/matches/[id]/analysis`) —
 * Poisson sobre o λ total do confronto, linhas 0.5 → 6.5.
 *
 * Cores: Over acima de 50% em verde neon, Under acima de 50% em laranja.
 * Sem dados, o bloco avisa; nunca preenche linha com número inventado.
 */
import { TrendingUp } from "lucide-react";
import type { LinhaLadder } from "@/lib/golsLadder";

export type LadderInfo = { lambdaTotal?: number | null; linhas?: LinhaLadder[] | null } | null;

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function LadderGols({ ladder }: { ladder: LadderInfo }) {
  const linhas = ladder?.linhas ?? [];

  if (!linhas.length) {
    return (
      <div className="surface p-3.5">
        <div className="flex items-center gap-1.5 text-mut">
          <TrendingUp className="h-3.5 w-3.5" aria-hidden /> <span className="eyebrow">projeção de gols (over/under)</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-mut">
          Sem dados suficientes de gols para projetar as linhas desta partida.
        </p>
      </div>
    );
  }

  const lambda = ladder?.lambdaTotal ?? null;

  return (
    <section className="surface p-3.5">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-acc" aria-hidden />
            <span className="eyebrow">projeção de gols (over/under)</span>
          </h3>
          <p className="mt-1 text-[10px] leading-snug text-mut">
            Poisson sobre o total esperado do jogo{lambda != null ? <span className="num"> (λ {lambda.toFixed(2)})</span> : ""} — Over acima de 50%
            é o cenário provável da linha.
          </p>
        </div>
      </header>

      <div className="mt-2 overflow-x-auto rounded-xl border border-line/60">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-line/50">
              <th className="eyebrow px-2 py-1.5 text-left">Linha</th>
              <th className="eyebrow px-2 py-1.5 text-right">Over</th>
              <th className="eyebrow px-2 py-1.5 text-right">Under</th>
              <th className="eyebrow px-2 py-1.5 text-right" title="Odd da casa e odd justa (sem overround) para a linha publicada">
                Odd · justa
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const overForte = l.over > 0.5;
              const underForte = l.under > 0.5;
              return (
                <tr key={l.linha} className="border-b border-line/35 last:border-0">
                  <td className="metric px-2 py-1.5 text-[13px] font-bold text-ink">
                    {l.linha.toFixed(1).replace(".", ",")}
                  </td>
                  <td className={`metric whitespace-nowrap px-2 py-1.5 text-right text-[13px] font-bold ${overForte ? "text-acc" : "text-mut"}`}>
                    {pct(l.over)}
                    {overForte && <span className="ml-1 text-[8px] font-black uppercase tracking-wide text-acc/70">▲</span>}
                  </td>
                  <td className={`metric whitespace-nowrap px-2 py-1.5 text-right text-[13px] font-bold ${underForte ? "text-away" : "text-mut"}`}>
                    {pct(l.under)}
                    {underForte && <span className="ml-1 text-[8px] font-black uppercase tracking-wide text-away/70">▲</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right num">
                    {l.oddMercado != null ? (
                      <span title={`Lado destacado: ${l.ladoOdd === "over" ? "Over" : "Under"}`}>
                        <b className="text-ink">{l.oddMercado.toFixed(2)}</b>
                        {l.oddJusta != null && <span className="text-mut"> · {l.oddJusta.toFixed(2)}</span>}
                      </span>
                    ) : (
                      <span className="text-mut">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-1.5 text-[8px] leading-snug text-mut">
        Over = P(mais de N gols) · Under = 1 − Over. A coluna de odd só aparece na linha que o mercado publica; a
        &ldquo;justa&rdquo; é a odd sem a comissão da casa (de-vig). Probabilidade não é garantia.
      </p>
    </section>
  );
}
