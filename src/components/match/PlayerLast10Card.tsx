"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, ArrowDownRight, Clock, Minus } from "lucide-react";
import type { ResumoJogador } from "@/lib/playerLast10";

type Resposta = {
  jogador?: { id: string; nome: string; posicao: string; foto: string };
  metrica?: string;
  janela?: number;
  resumo?: ResumoJogador;
  minutosDisponiveis?: boolean;
  /** De onde vieram os minutos quando o ESPN não publica (ex.: API-Football). */
  minutosFonte?: string | null;
  error?: string;
};

const ROTULO: Record<string, string> = {
  gols: "Gols",
  assistencias: "Assistências",
  finalizacoes: "Finalizações",
  chutesNoGol: "Chutes no gol",
  faltasCometidas: "Faltas cometidas",
  faltasSofridas: "Faltas sofridas",
  cartoes: "Cartões",
  defesas: "Defesas (GK)",
  passes: "Passes",
  passesCertos: "Passes certos",
};

const fmt = (v: number | null) => (v == null ? "—" : String(v).replace(".", ","));
const fmtData = (iso?: string) => {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
};

/**
 * Card "Últimos 10" de um jogador (estilo GreenScorer).
 *
 * Mostra a média EXCLUINDO os jogos em que o jogador não entrou, e por jogo:
 * valor da métrica, minutos (ou "Indisponível" quando a fonte não publica) e
 * as setas de substituição (↑ entrou no decorrer / ↓ foi substituído).
 *
 * Busca sozinho em `/api/players/[id]/last10`. Não inventa minutos: o `null`
 * vira "Indisponível" e, quando a API-Football devolve `games.minutes`, o
 * minuto real aparece (o rodapé diz de onde ele veio).
 */
export default function PlayerLast10Card({
  jogadorId,
  teamId,
  league,
  metrica,
  nome,
  timeNome,
}: {
  jogadorId: string;
  teamId: string;
  league: string;
  metrica: string;
  nome: string;
  /** Nome do time como a API-Football conhece (para casar os minutos). */
  timeNome?: string;
}) {
  const [data, setData] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    const qs = new URLSearchParams({ league, teamId, metrica, janela: "10" });
    if (timeNome) qs.set("time", timeNome);
    fetch(`/api/players/${jogadorId}/last10?${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: Resposta) => { if (vivo) { if (j.error) setErro(j.error); else setData(j); } })
      .catch(() => { if (vivo) setErro("Não foi possível carregar os últimos 10."); });
    return () => { vivo = false; };
  }, [jogadorId, teamId, league, metrica, timeNome]);

  if (erro) return <p className="text-[10px] text-danger py-1">{erro}</p>;
  if (!data?.resumo) return <div className="skeleton h-16 my-1" />;

  const r = data.resumo;
  const rotulo = ROTULO[metrica] ?? metrica;

  return (
    <div className="rounded-xl border border-line bg-panel2/40 p-2.5 mt-1">
      <div className="flex items-center gap-2">
        <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut truncate flex-1">
          {nome} · {rotulo}
        </p>
        <span className="text-[8px] text-mut">últimos {r.jogos.length}</span>
      </div>

      <div className="flex items-end gap-3 mt-1.5">
        <div>
          <p className="text-[8px] uppercase tracking-wide text-mut">Média</p>
          <p className={`font-display font-extrabold text-xl leading-none tabular-nums ${r.indisponivel ? "text-warn" : "text-acc"}`}>
            {r.indisponivel ? "Indisponível" : fmt(r.media)}
          </p>
        </div>
        <p className="text-[9px] text-mut leading-tight mb-0.5">
          média de <b className="text-ink">{r.amostra}</b> jogo(s) em que entrou
          {r.naoJogou > 0 ? <> · <span className="text-warn">{r.naoJogou} não jogou</span></> : null}
        </p>
      </div>

      <div className="mt-2 divide-y divide-line/40">
        {r.jogos.map((j, i) => (
          <div key={i} className={`grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 py-1 text-[10px] ${!j.jogou ? "opacity-55" : ""}`}>
            <span className="truncate text-mut">
              {fmtData(j.data)} · {j.adversario ?? "—"}
              {!j.jogou && <span className="ml-1 text-[8px] text-warn">não jogou</span>}
            </span>
            <span className={`w-8 text-right tabular-nums font-bold ${j.jogou ? "text-ink" : "text-mut"}`}>{j.jogou ? fmt(j.valor) : "—"}</span>
            <span className="w-16 text-right text-[9px] text-mut tabular-nums inline-flex items-center justify-end gap-0.5" title="Minutos jogados">
              {j.minutos == null ? (
                <span className="text-warn/90" title="A fonte não informou os minutos">Indisponível</span>
              ) : (
                <><Clock size={9} />{j.minutos}&apos;</>
              )}
            </span>
            <span className="w-4 flex justify-end" aria-hidden title={j.saiu ? "Foi substituído" : j.entrou ? "Entrou no decorrer" : ""}>
              {j.saiu ? <ArrowDownRight size={12} className="text-danger" /> : j.entrou ? <ArrowUpRight size={12} className="text-acc" /> : null}
            </span>
          </div>
        ))}
      </div>

      <p className="text-[8px] text-mut/80 mt-1.5 leading-snug flex items-center gap-1">
        <Minus size={9} /> ↑ entrou no decorrer · ↓ foi substituído · minutos “Indisponível” quando a fonte não publica (nunca assumimos 90).
        Fonte: ESPN{data.minutosFonte ? ` · minutos: ${data.minutosFonte}` : ""}.
      </p>
    </div>
  );
}
