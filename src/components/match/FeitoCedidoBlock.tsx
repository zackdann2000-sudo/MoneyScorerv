"use client";
import { useEffect, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronUp } from "lucide-react";
import type { LinhaFeitoCedido } from "@/lib/feitoCedido";

type Team = { id: string; name: string };

type Resposta = {
  linhas?: LinhaFeitoCedido[];
  amostra?: { casa: number; fora: number };
  error?: string;
};

const fmt = (v: number | null) => (v == null ? "—" : String(v).replace(".", ","));

/**
 * Bloco "Feito × Cedido" do confronto (estilo GreenScorer).
 *
 * Para as métricas principais compara o que cada time PRODUZ (feito) com o que
 * o adversário CEDE, destacando em verde o lado com vantagem. Usa os `opp.*`
 * que já coletamos da ESPN; número ausente vira "—" (nunca inventa).
 */
export default function FeitoCedidoBlock({
  matchId,
  league,
  home,
  away,
}: {
  matchId: string;
  league: string;
  home: Team;
  away: Team;
}) {
  const [data, setData] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(true);

  useEffect(() => {
    let vivo = true;
    const qs = new URLSearchParams({ league, home: home.id, away: away.id });
    fetch(`/api/matches/${matchId}/feito-cedido?${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: Resposta) => { if (vivo) { if (j.error) setErro(j.error); else setData(j); } })
      .catch(() => { if (vivo) setErro("Não foi possível carregar o feito × cedido."); });
    return () => { vivo = false; };
  }, [matchId, league, home.id, away.id]);

  const linhas = data?.linhas ?? [];

  /* Amostra curta = leitura fraca: os cards ficam a 50% de opacidade em vez de
     parecerem tão sólidos quanto um confronto com 10 jogos de cada lado. */
  const amostraCurta = !!data && ((data.amostra?.casa ?? 0) < 5 || (data.amostra?.fora ?? 0) < 5);

  return (
    <div className="rounded-2xl border border-line bg-gradient-to-br from-panel to-panel">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="w-full flex items-center gap-2 px-3 py-2.5"
      >
        <ArrowLeftRight size={15} className="text-acc shrink-0" />
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-ink">Feito × Cedido</span>
        <span className="text-[8px] text-mut ml-1 hidden sm:inline">o que produz × o que o rival cede</span>
        {aberto ? <ChevronUp size={15} className="ml-auto text-mut" /> : <ChevronDown size={15} className="ml-auto text-mut" />}
      </button>

      {aberto && (
        <div className="px-3 pb-3">
          {erro && <p className="text-[10px] text-danger py-1">{erro}</p>}
          {!erro && !data && (
            <div className="space-y-1.5">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-9" />)}</div>
          )}

          {!erro && data && linhas.length > 0 && (
            <>
              <div className="grid grid-cols-[1fr_1fr_1fr] gap-1.5 mb-1.5 px-0.5">
                <span className="text-[8px] font-extrabold uppercase tracking-wide text-mut">Métrica</span>
                <span className="text-[8px] font-extrabold uppercase tracking-wide text-mut text-center truncate">{home.name}</span>
                <span className="text-[8px] font-extrabold uppercase tracking-wide text-mut text-center truncate">{away.name}</span>
              </div>
              <div className={`space-y-1.5 ${amostraCurta ? "opacity-50" : ""}`}>
                {linhas.map((l) => (
                  <div key={l.metrica} className="grid grid-cols-[1fr_1fr_1fr] gap-1.5 items-stretch">
                    <div className="flex items-center text-[10px] font-bold text-ink">{l.rotulo}</div>
                    <Celula lado={l.casa} vencedor={l.vantagem === "casa"} perdedor={l.vantagem === "fora"} />
                    <Celula lado={l.fora} vencedor={l.vantagem === "fora"} perdedor={l.vantagem === "casa"} />
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[8px] text-mut leading-snug">
                <span className="text-acc font-bold">verde</span> = leva vantagem (produz mais do que o rival cede);{" "}
                <span className="text-danger font-bold">vermelho</span> = desvantagem. “Faz” = média do time, “cede” = média cedida ao adversário. “—” quando a fonte não publicou.
                {amostraCurta && (
                  <>
                    {" "}
                    <span className="text-warn font-bold">
                      Amostra curta ({data?.amostra?.casa ?? 0} × {data?.amostra?.fora ?? 0} jogos) — leitura fraca.
                    </span>
                  </>
                )}
              </p>
            </>
          )}

          {!erro && data && linhas.length === 0 && (
            <p className="text-[10px] text-mut py-1">Sem estatística para este confronto.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Celula({
  lado,
  vencedor,
  perdedor,
}: {
  lado: { feito: number | null; cede: number | null; amostra: number };
  vencedor: boolean;
  perdedor: boolean;
}) {
  const semDado = lado.feito == null && lado.cede == null;
  const classe = semDado
    ? "border-line bg-panel2/40"
    : vencedor
      ? "border-acc/60 bg-acc/10"
      : perdedor
        ? "border-danger/40 bg-danger/10"
        : "border-line bg-panel2/40";
  return (
    <div className={`rounded-lg border px-1.5 py-1 text-center min-w-0 ${classe}`}>
      {semDado ? (
        <p className="text-[9px] text-warn font-bold">Indisponível</p>
      ) : (
        <p className="text-[10px] leading-tight tabular-nums">
          <span className="text-mut text-[8px]">faz </span>
          <b className={vencedor ? "text-acc" : "text-ink"}>{fmt(lado.feito)}</b>
          <span className="text-mut text-[8px]"> · cede </span>
          <b className="text-ink/80">{fmt(lado.cede)}</b>
        </p>
      )}
    </div>
  );
}
