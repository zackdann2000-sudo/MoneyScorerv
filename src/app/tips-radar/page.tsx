"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Radar, Search, Info } from "lucide-react";
import DateStrip, { toYmd } from "@/components/DateStrip";
import { Crest, SourceFoot, EmptyState } from "@/components/ui";
import TipsGate from "@/components/TipsGate";
import { NOTA_FONTE_ESPN, AVISO_1T } from "@/lib/tipsRadar";

type Mercado = {
  id: string; categoria: string; rotulo: string; detalhe: string;
  escopo: "time" | "jogo" | "modelo"; lado: "casa" | "fora" | null;
  linha: number | null; disponivel: boolean; motivo: string | null;
  /** Mercado de 1º tempo (valor vem do cache Bzzoiro). */
  ht: boolean;
  /** 1º tempo com cache aquecido (>0 linhas). Mercados não-1T: true. */
  aquecido: boolean;
};
type Liga = { code: string; name: string; flag: string; country: string };

const PROBS = [0.6, 0.7, 0.75, 0.8] as const;

export default function TipsRadar() {
  const [opts, setOpts] = useState<{ mercados: Mercado[]; ligas: Liga[] } | null>(null);
  const [categoria, setCategoria] = useState("Gols");
  const [mercadoId, setMercadoId] = useState("over15_jogo");
  const [date, setDate] = useState(toYmd(new Date()));
  const [liga, setLiga] = useState("all");
  const [minProb, setMinProb] = useState<number>(0.7);
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<any>(null);

  useEffect(() => { fetch("/api/tips-radar").then((r) => r.json()).then(setOpts).catch(() => {}); }, []);

  const mercados = useMemo(() => opts?.mercados || [], [opts]);
  const categorias = useMemo(() => [...new Set(mercados.map((m) => m.categoria))], [mercados]);
  const doGrupo = useMemo(() => mercados.filter((m) => m.categoria === categoria), [mercados, categoria]);
  const atual = useMemo(() => mercados.find((m) => m.id === mercadoId), [mercados, mercadoId]);

  const run = async () => {
    if (!atual) return;
    setLoading(true); setRes(null);
    try {
      const r = await fetch("/api/tips-radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, liga, mercado: mercadoId, minProb, maxJogos: 8 }),
      });
      setRes(await r.json());
    } catch { setRes({ resultados: [] }); }
    setLoading(false);
    setTimeout(() => document.getElementById("radar-results")?.scrollIntoView({ behavior: "smooth" }), 150);
  };

  const resultados = res?.resultados || [];

  return (
    <TipsGate>
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Radar className="text-acc" size={26} />
        <div>
          <h1 className="font-display font-bold text-2xl uppercase tracking-wide leading-none">Tips Radar</h1>
          <p className="text-[10px] text-mut">As melhores oportunidades do dia, por mercado · modelo sobre histórico real</p>
        </div>
      </div>

      <div className="space-y-3">
        {/* Categoria */}
        <div className="bg-panel border border-line rounded-2xl p-3">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-2">Mercado</p>
          <div className="flex gap-1.5 flex-wrap mb-2.5">
            {categorias.map((c) => (
              <button key={c} onClick={() => { setCategoria(c); const first = mercados.find((m) => m.categoria === c && m.disponivel && (!m.ht || m.aquecido)); if (first) setMercadoId(first.id); }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold border ${categoria === c ? "bg-acc text-black border-acc" : "bg-panel2 border-line text-mut"}`}>{c}</button>
            ))}
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {doGrupo.map((m) => {
              const sel = mercadoId === m.id;
              const aguardando = m.ht && !m.aquecido;
              const bloqueado = !m.disponivel || aguardando;
              if (bloqueado) {
                return (
                  <span key={m.id} title={aguardando ? AVISO_1T : (m.motivo || "")} className="px-3 py-1.5 rounded-lg text-[11px] font-bold border border-line bg-panel2/50 text-mut/60 flex items-center gap-1 cursor-not-allowed">
                    {m.rotulo}
                    <span className="text-[8px] bg-warn/15 text-warn px-1 py-0.5 rounded">{aguardando ? "AGUARDANDO" : "INDISPONÍVEL"}</span>
                  </span>
                );
              }
              return (
                <button key={m.id} onClick={() => setMercadoId(m.id)} title={m.detalhe}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border ${sel ? "bg-cyanx/20 text-cyanx border-cyanx/50" : "bg-panel2 border-line text-mut"}`}>{m.rotulo}</button>
              );
            })}
          </div>
          {atual && (!atual.disponivel || (atual.ht && !atual.aquecido)) && (
            <p className="text-[10px] text-warn mt-2 flex items-start gap-1"><Info size={12} className="mt-0.5 shrink-0" />{atual.ht && !atual.aquecido ? AVISO_1T : atual.motivo}</p>
          )}
        </div>

        {/* Filtros */}
        <div className="bg-panel border border-line rounded-2xl p-3 space-y-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-1.5">Data</p>
            <DateStrip value={date} onChange={setDate} days={7} />
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-1.5">Liga (elite)</p>
            <select value={liga} onChange={(e) => setLiga(e.target.value)} className="w-full bg-panel2 border border-line rounded-xl px-3 py-2.5 text-sm font-semibold">
              <option value="all">🌍 Todas as 18 ligas de elite</option>
              {(opts?.ligas || []).map((l) => <option key={l.code} value={l.code}>{l.flag} {l.name} — {l.country}</option>)}
            </select>
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-1.5">Probabilidade mínima</p>
            <div className="grid grid-cols-4 gap-2">
              {PROBS.map((p) => (
                <button key={p} onClick={() => setMinProb(p)}
                  className={`py-2.5 rounded-xl border font-display font-bold ${minProb === p ? "bg-acc/15 border-acc text-acc" : "bg-panel2 border-line text-mut"}`}>{Math.round(p * 100)}%</button>
              ))}
            </div>
          </div>
          <p className="text-[9px] text-mut/80 leading-snug flex items-start gap-1"><Info size={11} className="mt-0.5 shrink-0" />{NOTA_FONTE_ESPN}</p>
        </div>
      </div>

      <button onClick={run} disabled={loading || !atual?.disponivel || (atual?.ht && !atual?.aquecido)}
        className="w-full mt-3 py-3.5 rounded-2xl bg-home text-white font-display font-bold text-xl tracking-widest disabled:opacity-60 card-hover">
        {loading ? "VARRENDO OS JOGOS…" : "BUSCAR OPORTUNIDADES"}
      </button>

      <div id="radar-results" className="mt-4">
        {loading && <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-28" />)}<p className="text-[10px] text-mut text-center">Cruzando o histórico real na ESPN — o cache acelera as próximas buscas.</p></div>}

        {res && res.indisponivel && (
          <div className="bg-panel border border-warn/40 rounded-2xl p-4 text-center">
            <p className="text-sm font-bold text-warn mb-1">Mercado indisponível</p>
            <p className="text-[11px] text-mut">{res.motivo}</p>
          </div>
        )}

        {res && !res.indisponivel && (
          <>
            {res.aviso && (
              <div className="bg-panel border border-warn/40 rounded-2xl p-3 mb-2 flex items-start gap-1.5">
                <Info size={13} className="text-warn mt-0.5 shrink-0" />
                <p className="text-[11px] text-warn">{res.aviso}</p>
              </div>
            )}
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] text-mut font-bold">
                {resultados.length} jogo(s) ≥ {Math.round(minProb * 100)}% · {res.analisados}/{res.scanned} analisados · {res.mercado?.rotulo}
              </p>
            </div>
            {resultados.length === 0 && (
              <EmptyState title={`Nada ≥ ${Math.round(minProb * 100)}% para ${res.mercado?.rotulo ?? "este mercado"}`}
                sub="Troque a data, a liga ou baixe a probabilidade mínima. O filtro é rigoroso de propósito." />
            )}
            <div className="space-y-2">
              {resultados.map((r: any, i: number) => (
                <div key={i} className="bg-panel border border-line rounded-2xl p-3">
                  <p className="text-[10px] text-mut">{r.match.flag} {r.match.country} · {r.match.leagueName} · {new Date(r.match.date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}h</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <Crest src={r.match.home.logo} size={22} />
                    <span className="text-[12px] font-bold flex-1 truncate">{r.match.home.name} x {r.match.away.name}</span>
                    <Crest src={r.match.away.logo} size={22} />
                  </div>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className={`font-display font-bold text-lg ${r.prob >= 70 ? "text-acc" : "text-mut"}`}>{r.prob}%</span>
                    <span className="text-[11px] text-mut">
                      {r.time ? `${r.time.lado === "fora" ? "visitante" : "mandante"}: ${r.time.name}` : "jogo todo"}
                    </span>
                    <div className="flex gap-1 ml-auto">
                      {(r.serie || []).slice(-10).map((hit: boolean, j: number) => (
                        <span key={j} className={`w-2.5 h-2.5 rounded-full ${hit ? "bg-acc" : "bg-danger/80"}`} />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[10px] text-mut flex-wrap">
                    <span>{r.acertos}/{r.amostra} jogos na linha</span>
                    {r.media != null && <span>· média {String(r.media).replace(".", ",")}</span>}
                    {r.oddAncora != null && <span className="text-cyanx font-bold">· Pinnacle @{r.oddAncora}</span>}
                    {r.ev != null && (
                      <span className={`font-extrabold ${r.ev >= 0 ? "text-acc" : "text-danger"}`}>EV {r.ev >= 0 ? "+" : ""}{String(r.ev).replace(".", ",")}%</span>
                    )}
                  </div>
                  <div className="flex justify-end mt-2">
                    <Link href={`/jogos/${r.match.id}?league=${r.match.league}`} className="px-3 py-1.5 rounded-lg bg-warn text-black text-[10px] font-extrabold">VER TUDO &gt;</Link>
                  </div>
                </div>
              ))}
            </div>
            <SourceFoot fonte="ESPN" extra="EV só com a âncora da Pinnacle — sem cotação, sem EV" />
          </>
        )}

        {!res && !loading && (
          <div className="text-center py-8 text-mut">
            <Search size={26} className="mx-auto mb-2 opacity-50" />
            <p className="text-xs">Escolha o mercado, a data e a liga e toque em BUSCAR OPORTUNIDADES.<br />O motor lê o histórico real de cada time na ESPN.</p>
          </div>
        )}
      </div>
    </div>
    </TipsGate>
  );
}
