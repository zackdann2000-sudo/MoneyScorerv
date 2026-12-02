"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, TrendingUp, Flame, Target, RefreshCw } from "lucide-react";
import { FILTROS_FEED, type FeedFiltro, type FeedItem, type FeedOrigem } from "@/lib/feedUnificado";
import { useOddsFormat, OddsToggle } from "@/context/OddsFormatContext";
import { SourceFoot, EmptyState } from "@/components/ui";
/**
 * Oportunidades — vitrine unificada (Feed).
 *
 * Reúne ValueBet (+EV na Pinnacle), Tips Radar (Over de escanteios/cartões) e
 * Bankers num só lugar, com filtros de produto. Substitui a antiga `/ev`
 * (que agora redireciona para cá).
 */
const ORIGEM: Record<FeedOrigem, { label: string; classe: string; Icon: typeof Sparkles }> = {
  valuebet: { label: "Valor", classe: "bg-acc/15 text-acc border-acc/40", Icon: TrendingUp },
  tipsRadar: { label: "Tips Radar", classe: "bg-cyanx/15 text-cyanx border-cyanx/40", Icon: Target },
  bankers: { label: "Banker", classe: "bg-warn/15 text-warn border-warn/40", Icon: Flame },
};

const ICONE_FILTRO: Record<FeedFiltro, typeof Sparkles> = {
  melhor_do_dia: Sparkles,
  top_confianca: Target,
  top_valor: TrendingUp,
  top_score: Flame,
};

type Resposta = { itens: FeedItem[]; total: number; universo?: number; filtro: FeedFiltro; error?: string };

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

export default function OportunidadesPage() {
  const { fmt } = useOddsFormat();
  const [filtro, setFiltro] = useState<FeedFiltro>("melhor_do_dia");
  const [data, setData] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/feed?filtro=${filtro}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: Resposta) => {
        if (!vivo) return;
        if (j.error) setErro(j.error);
        setData(j);
      })
      .catch(() => { if (vivo) setErro("Não foi possível carregar o feed agora."); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [filtro, tick]);

  const trocarFiltro = (f: FeedFiltro) => { setCarregando(true); setErro(""); setFiltro(f); };

  const itens = data?.itens ?? [];

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="text-acc" size={24} />
        <div className="flex-1 min-w-0">
          <h1 className="font-display font-bold text-2xl uppercase tracking-wide leading-none">Oportunidades</h1>
          <p className="text-[10px] text-mut">ValueBet · Tips Radar · Bankers — no mesmo lugar</p>
        </div>
        <OddsToggle />
      </div>

      {/* Filtros */}
      <div className="flex gap-1.5 flex-wrap mb-3">
        {FILTROS_FEED.map((f) => {
          const Icon = ICONE_FILTRO[f.id];
          const ativo = filtro === f.id;
          return (
            <button key={f.id} onClick={() => trocarFiltro(f.id)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-bold border ${ativo ? "bg-acc text-black border-acc" : "bg-panel2 border-line text-mut"}`}>
              <Icon size={12} />{f.rotulo}
            </button>
          );
        })}
        <button onClick={() => { setCarregando(true); setErro(""); setTick((t) => t + 1); }} title="Atualizar" className="ml-auto p-1.5 rounded-lg bg-panel2 border border-line text-mut">
          <RefreshCw size={13} className={carregando ? "animate-spin" : ""} />
        </button>
      </div>

      {erro && <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-[11px] text-danger mb-3">{erro}</div>}

      {carregando && !data && (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-20" />)}
          <p className="text-[10px] text-mut text-center">Cruzando os motores — o cache acelera as próximas visitas.</p>
        </div>
      )}

      {data && !erro && itens.length === 0 && (
        <EmptyState title="Nada no filtro agora" sub="Troca o filtro ou volta mais tarde. O feed é rigoroso de propósito." />
      )}

      <div className="space-y-2">
        {itens.map((it) => {
          const o = ORIGEM[it.origem];
          return (
            <Link key={it.id} href={it.url} className="block bg-panel border border-line rounded-2xl p-3 card-hover">
              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                <span className={`inline-flex items-center gap-1 text-[8px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded border ${o.classe}`}>
                  <o.Icon size={9} />{o.label}
                </span>
                <span className="text-[9px] text-mut truncate">{it.liga}</span>
                {it.hora && (
                  <span className="text-[9px] text-mut ml-auto">
                    {(() => { try { return new Date(it.hora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) + "h"; } catch { return ""; } })()}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold truncate">{it.jogo}</p>
                  <p className="text-[11px] text-mut truncate">{it.rotulo}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`font-display font-extrabold text-lg leading-none tabular-nums ${it.prob != null && it.prob >= 0.7 ? "text-acc" : "text-ink"}`}>{pct(it.prob)}</p>
                  {it.score != null && <p className="text-[8px] text-mut">Score {it.score}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 mt-1.5 text-[9px] text-mut flex-wrap">
                {it.odd != null && <span className="font-bold text-cyanx">@{fmt(it.odd)}</span>}
                {it.ev != null && <span className={`font-extrabold ${it.ev >= 0 ? "text-acc" : "text-danger"}`}>EV {it.ev >= 0 ? "+" : ""}{it.ev.toFixed(1)}%</span>}
                {it.trust != null && <span>TRUST {it.trust.toFixed(1)}/10</span>}
                {it.faixa && <span className="uppercase">{it.faixa}</span>}
              </div>
            </Link>
          );
        })}
      </div>

      {data && !erro && itens.length > 0 && (
        <SourceFoot fonte="ValueBet + Tips Radar + Bankers" extra={`${itens.length} de ${data.universo ?? itens.length} linhas · odd na âncora da Pinnacle quando houver · cache 10 min`} />
      )}

      <p className="mt-3 text-[9px] text-mut/80 leading-snug">
        O GreenScore não é uma casa de apostas. +18. Projeções são estimativas, não garantias de acerto.
      </p>
    </div>
  );
}
