import Link from "next/link";
import { agregadosLedger, paginaLedger } from "@/lib/ledger/agregados";

export const metadata = {
  title: "Track Record público — GreenScore",
  description:
    "Todo o histórico de previsões do motor: acertos, erros, empates técnicos, ROI e CLV. Sem cherry-picking, sem filtro.",
  alternates: { canonical: "/track-record" },
};

type Props = { searchParams: Promise<{ p?: string }> };

/* ------------------------------------------------------------------ */
/* Formatação                                                          */
/* ------------------------------------------------------------------ */

const n2 = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "—" : v.toFixed(2);

const sinal = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`;

const pct = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;

const dataCurta = (d: Date | null): string => {
  if (!d) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
};

/** ROI de UMA linha, na régua pública de 1 unidade. */
function roiLinha(status: string, odd: number): number {
  if (status === "green") return odd - 1;
  if (status === "red") return -1;
  return 0; // push devolve o stake
}

const ROTULO_STATUS: Record<string, string> = { green: "GREEN", red: "RED", push: "PUSH" };

function Badge({ status }: { status: string }) {
  const cor =
    status === "green"
      ? "border-live/60 text-live"
      : status === "red"
        ? "border-red-500/60 text-red-400"
        : "border-line text-mut";
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${cor}`}>
      {ROTULO_STATUS[status] ?? status.toUpperCase()}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Gráfico de banca — SVG no servidor                                  */
/* ------------------------------------------------------------------ */

/**
 * Curva de banca em SVG inline.
 *
 * Sem `recharts` de propósito: a página é pública e precisa ser leve e
 * indexável. Um path de 200 bytes faz o mesmo trabalho de uma lib de 90 kB
 * que exigiria `"use client"` e hidratação.
 */
function CurvaBanca({ pontos }: { pontos: Array<{ t: string; banca: number }> }) {
  if (pontos.length < 2) {
    return (
      <p className="text-mut text-[13px] py-6">
        Curva de banca aparece a partir da segunda previsão liquidada.
      </p>
    );
  }
  const W = 720;
  const H = 180;
  const PAD = 8;
  const vals = pontos.map((p) => p.banca);
  const min = Math.min(0, ...vals);
  const max = Math.max(0, ...vals);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / (pontos.length - 1);
  const y = (v: number) => PAD + ((max - v) * (H - PAD * 2)) / span;
  const d = pontos.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.banca).toFixed(1)}`).join(" ");
  const yZero = y(0);
  const fim = pontos[pontos.length - 1].banca;
  const cor = fim >= 0 ? "#00D851" : "#f87171";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={`Curva de banca: de ${vals[0].toFixed(2)} a ${fim.toFixed(2)} unidades`}>
      <line x1={PAD} y1={yZero} x2={W - PAD} y2={yZero} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" />
      <path d={`${d} L${x(pontos.length - 1).toFixed(1)},${yZero.toFixed(1)} L${x(0).toFixed(1)},${yZero.toFixed(1)} Z`}
        fill={cor} fillOpacity="0.10" />
      <path d={d} fill="none" stroke={cor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <text x={PAD} y={H - 2} className="fill-current opacity-50" fontSize="10">
        {pontos[0].t.slice(0, 10)}
      </text>
      <text x={W - PAD} y={H - 2} textAnchor="end" className="fill-current opacity-50" fontSize="10">
        {pontos[pontos.length - 1].t.slice(0, 10)}
      </text>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default async function TrackRecord({ searchParams }: Props) {
  const sp = await searchParams;
  const pedida = Number(sp.p ?? 1);
  const pagina = Number.isFinite(pedida) && pedida > 0 ? Math.floor(pedida) : 1;

  const [ag, pg] = await Promise.all([agregadosLedger(), paginaLedger({ pagina })]);
  const { stats, clv, curva, contagem, anuladasPorNota } = ag;

  /** Amostra pequena: o banner é lei, não enfeite. */
  const amostraPequena = stats.stakeTotal < 100;
  const somaEstados = contagem.pendente + contagem.green + contagem.red + contagem.push;

  const kpis = [
    { rotulo: "ROI", valor: pct(stats.roi),
      nota: `${stats.stakeTotal} apostas decididas, 1 unidade cada` },
    { rotulo: "Taxa de acerto", valor: pct(stats.hitRate), nota: `${stats.greens} de ${stats.stakeTotal} decididas` },
    { rotulo: "Unidades", valor: sinal(stats.unidades), nota: "1 unidade por previsão" },
    { rotulo: "CLV médio", valor: clv.media == null ? "N/A" : pct(clv.media),
      nota: clv.amostra ? `${clv.amostra} de ${contagem.total} com par de odds` : "sem par de odds" },
  ];

  return (
    <div className="space-y-5 pb-8 text-[13px]">
      {/* ---------- Cabeçalho ---------- */}
      <header className="space-y-1">
        <h1 className="font-display font-bold text-2xl uppercase">Track Record</h1>
        <p className="text-mut">
          Todo o histórico do motor, incluindo o que errou. As previsões são publicadas quando
          nascem e liquidadas contra o placar real — nenhuma linha é removida depois.
        </p>
      </header>

      {/* ---------- Banner de amostra / fase beta ---------- */}
      {amostraPequena && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="font-bold text-amber-300 text-[12px] uppercase tracking-wide">
            Fase beta — amostra inicial de {stats.stakeTotal} previsões liquidadas
          </p>
          <p className="text-mut mt-1">
            Motor em calibração. {stats.stakeTotal < 30
              ? "Com esta amostra, o ROI pode variar dezenas de pontos percentuais por acaso: um acerto ou um erro muda o número de forma visível."
              : "Ainda é cedo para separar habilidade de variação."}{" "}
            Publicamos o resultado real de qualquer forma — inclusive quando é negativo — porque um
            track record que só mostra acertos não é um track record.
          </p>
          {/*
            Explica os "N/A" da coluna CLV antes que o leitor pergunte.

            A data é o dia em que a captura de odd de abertura passou a funcionar
            (antes disso o Hub não tinha a cotação e o registro ficava nulo).
            O número da amostra vem do banco, não é escrito à mão: se subir, a
            frase acompanha sozinha.
          */}
          <p className="text-mut mt-2 border-t border-amber-500/30 pt-2">
            <strong className="text-amber-300">CLV:</strong> o Closing Line Value começa a ser
            registrado a partir de <strong className="text-amber-300">12/12/2026</strong>. O histórico
            anterior é mostrado sem esta métrica por questões de integridade de dados — não estimamos a
            odd de abertura que não foi capturada no momento da publicação.{" "}
            {clv.amostra > 0
              ? `Hoje são ${clv.amostra} de ${contagem.total} previsões com o par de odds completo.`
              : "Ainda não há nenhuma previsão com o par de odds completo."}
          </p>
        </div>
      )}

      {/* ---------- KPIs ---------- */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {kpis.map((k) => (
          <div key={k.rotulo} className="rounded-lg border border-line p-3">
            <p className="text-mut text-[11px] uppercase tracking-wide">{k.rotulo}</p>
            <p className="font-display font-bold text-xl text-ink">{k.valor}</p>
            <p className="text-mut text-[11px] mt-0.5">{k.nota}</p>
          </div>
        ))}
      </section>

      {/* ---------- Curva de banca ---------- */}
      <section className="rounded-lg border border-line p-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display font-bold uppercase text-sm">Evolução da banca</h2>
          <span className="text-mut text-[11px]">{curva.length} previsões liquidadas · 1 unidade cada</span>
        </div>
        <CurvaBanca pontos={curva} />
      </section>

      {/* ---------- Prova de integridade ---------- */}
      <section className="rounded-lg border border-line p-3">
        <h2 className="font-display font-bold uppercase text-sm">Conferência do livro</h2>
        <p className="text-mut mt-1">
          Toda linha registrada está em um destes estados — nada é apagado, nada é filtrado.
        </p>
        <div className="mt-2 grid grid-cols-2 md:grid-cols-5 gap-2 text-[12px]">
          {[
            ["Green", contagem.green],
            ["Red", contagem.red],
            ["Push", contagem.push],
            ["Pendente", contagem.pendente],
            ["Total", contagem.total],
          ].map(([r, v]) => (
            <div key={String(r)} className="rounded border border-line px-2 py-1">
              <span className="text-mut">{r}: </span>
              <span className="font-bold">{v}</span>
            </div>
          ))}
        </div>
        <p className="text-mut mt-2 text-[11px]">
          {somaEstados === contagem.total
            ? `Soma dos estados = ${somaEstados} = total de linhas (${contagem.total}). ✅`
            : `ATENÇÃO: soma dos estados (${somaEstados}) difere do total (${contagem.total}).`}
          {Object.keys(anuladasPorNota).length > 0 && (
            <>
              {" "}Anuladas com nota:{" "}
              {Object.entries(anuladasPorNota).map(([nota, n]) => `${nota} (${n})`).join(", ")}.
            </>
          )}
        </p>
      </section>

      {/* ---------- Tabela ---------- */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display font-bold uppercase text-sm">Todas as previsões liquidadas</h2>
          <span className="text-mut text-[11px]">
            {pg.total} linhas · página {pg.pagina} de {pg.totalPaginas}
          </span>
        </div>

        {pg.linhas.length === 0 ? (
          <p className="text-mut py-6">Nenhuma previsão liquidada ainda.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-mut text-[11px] uppercase tracking-wide border-b border-line">
                  <th className="text-left px-2 py-2 font-semibold">Data</th>
                  <th className="text-left px-2 py-2 font-semibold">Jogo</th>
                  <th className="text-left px-2 py-2 font-semibold">Mercado</th>
                  <th className="text-right px-2 py-2 font-semibold">Odd justa</th>
                  <th className="text-right px-2 py-2 font-semibold">Odd real</th>
                  <th className="text-center px-2 py-2 font-semibold">Resultado</th>
                  <th className="text-right px-2 py-2 font-semibold">ROI</th>
                  <th className="text-right px-2 py-2 font-semibold">CLV</th>
                </tr>
              </thead>
              <tbody>
                {pg.linhas.map((l) => (
                  <tr key={l.id} className="border-b border-line/50 last:border-0">
                    <td className="px-2 py-1.5 whitespace-nowrap text-mut">{dataCurta(l.settledAt)}</td>
                    <td className="px-2 py-1.5">
                      <span className="whitespace-nowrap">{l.homeName} × {l.awayName}</span>
                      {l.homeScore != null && l.awayScore != null && (
                        <span className="text-mut"> ({l.homeScore}-{l.awayScore})</span>
                      )}
                      <span className="block text-mut text-[10px]">{l.leagueName}</span>
                    </td>
                    <td className="px-2 py-1.5">{l.rotulo || l.mercado}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {/* oddJusta nula = pick anterior à migração; deriva de probModelo. */}
                      {l.oddJusta != null
                        ? n2(l.oddJusta)
                        : l.probModelo > 0 && l.probModelo < 1
                          ? n2(1 / l.probModelo)
                          : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{n2(l.odd)}</td>
                    <td className="px-2 py-1.5 text-center"><Badge status={l.status} /></td>
                    <td className={`px-2 py-1.5 text-right tabular-nums font-semibold ${
                      l.status === "push" ? "text-mut" : roiLinha(l.status, l.odd) > 0 ? "text-live" : "text-red-400"
                    }`}>
                      {l.status === "push" ? "0.00" : sinal(roiLinha(l.status, l.odd))}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {/* CLV nulo é ausência de dado, não zero: "N/A" discreto. */}
                      {l.clvPct == null
                        ? <span className="text-mut/50">N/A</span>
                        : <span className={l.clvPct > 0 ? "text-live" : "text-red-400"}>{pct(l.clvPct)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginação */}
        {pg.totalPaginas > 1 && (
          <nav className="flex items-center gap-2 pt-1" aria-label="Paginação do track record">
            {pg.pagina > 1 && (
              <Link href={`/track-record?p=${pg.pagina - 1}`} className="rounded border border-line px-2 py-1 hover:border-live">
                ← Anterior
              </Link>
            )}
            <span className="text-mut text-[11px]">Página {pg.pagina} de {pg.totalPaginas}</span>
            {pg.pagina < pg.totalPaginas && (
              <Link href={`/track-record?p=${pg.pagina + 1}`} className="rounded border border-line px-2 py-1 hover:border-live">
                Próxima →
              </Link>
            )}
          </nav>
        )}
      </section>

      {/* ---------- Rodapé metodológico ---------- */}
      <footer className="rounded-lg border border-line p-3 text-mut text-[11px] space-y-1">
        <p>
          <strong className="text-ink">Como ler.</strong> ROI e unidades usam 1 unidade fixa por previsão, para
          que o número não dependa de quando o sizing do motor mudou. O painel logado usa Half-Kelly — régua
          diferente, que descreve a operação real e não é comparável a esta.
        </p>
        <p>
          <strong className="text-ink">Push.</strong> Empate técnico (linha inteira, ex.: 3 cartões na linha 3)
          devolve o stake: não conta como acerto nem como erro e fica fora do denominador do ROI.
        </p>
        <p>
          <strong className="text-ink">CLV.</strong> Só aparece com as duas pontas de odd da mesma casa
          (abertura e fechamento). Sem o par, mostra N/A — nunca uma média estimada.
        </p>
        <p>
          <Link href="/metodologia" className="text-live font-bold">Metodologia completa</Link>
          {" · "}
          <Link href="/jogo-responsavel" className="text-live font-bold">+18 · jogo responsável</Link>
        </p>
      </footer>
    </div>
  );
}
