"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Crest, SourceFoot } from "@/components/ui";
import MetricModal, { type MetricModalData, type MetricPoint } from "@/components/match/MetricModal";

type Team = { id: string; name: string; logo: string };

/* =============================================================================
   ABA "CANTOS & CARTÕES" — duas perguntas diferentes, lado a lado:
   1. NESTE JOGO: quantos escanteios/cartões cada time fez (dado da partida).
   2. HISTÓRICO: em quantos dos últimos N jogos cada time bateu a linha
      (frequência por mercado, motor `lib/screener`).

   Regra de ouro: o que a fonte não publicou aparece como "sem dados". Nenhuma
   linha é preenchida com zero, e mercado sem cobertura simplesmente não entra.
   ========================================================================== */

const ORDEM = [
  { id: "cantos_time_4_5", label: "Escanteios do time", sufixo: "4.5" },
  { id: "cantos_jogo_9_5", label: "Escanteios do jogo", sufixo: "9.5" },
  { id: "cards_ambos_1_5", label: "Cartões do time", sufixo: "1.5" },
  { id: "impedimentos_1_5", label: "Impedimentos do time", sufixo: "1.5" },
];

const fmtLinha = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ","));

/** Mercados de PROP DE TIME: chave do screener + chaves da linha da casa. */
const PROPS_TIME: { screenerId: string; label: string; unidade: string; keys: { casa: string[]; fora: string[]; total: string } }[] = [
  { screenerId: "faltas_time", label: "Faltas", unidade: "faltas", keys: { casa: ["home_team_fouls", "fouls_over_under"], fora: ["away_team_fouls", "fouls_over_under"], total: "fouls_over_under" } },
  { screenerId: "impedimentos_1_5", label: "Impedimentos", unidade: "impedimentos", keys: { casa: ["home_team_offsides", "offsides_over_under"], fora: ["away_team_offsides", "offsides_over_under"], total: "offsides_over_under" } },
  { screenerId: "desarmes_time", label: "Desarmes", unidade: "desarmes", keys: { casa: ["home_team_tackles", "tackles_over_under"], fora: ["away_team_tackles", "tackles_over_under"], total: "tackles_over_under" } },
  { screenerId: "saques_time", label: "Saques de linha", unidade: "saques", keys: { casa: ["home_team_throw_ins", "throw_ins_over_under"], fora: ["away_team_throw_ins", "throw_ins_over_under"], total: "throw_ins_over_under" } },
];

function Bolinhas({ serie }: { serie: (0 | 1)[] }) {
  if (!serie.length) return <span className="text-[10px] text-mut">—</span>;
  return (
    <div className="flex gap-1">
      {serie.map((v, i) => (
        <span
          key={i}
          title={v ? "bateu" : "não bateu"}
          className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center ${v ? "bg-acc text-black" : "bg-panel2 text-mut border border-line"}`}
        >
          {v ? "✓" : "·"}
        </span>
      ))}
    </div>
  );
}

export default function StatsJogoTab({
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
  const [jogo, setJogo] = useState<any>(null);
  const [amostra, setAmostra] = useState<5 | 10>(10);
  const [metricModal, setMetricModal] = useState<MetricModalData | null>(null);

  /* A resposta da frequência guarda a chave do pedido (jogo|liga|amostra): ao
     trocar a amostra, o resultado antigo deixa de valer por DERIVAÇÃO (volta ao
     esqueleto) sem `setState` síncrono no corpo do efeito. */
  const chaveFreq = `${matchId}|${league}|${amostra}`;
  const [freqEstado, setFreqEstado] = useState<{ chave: string; freq: any; erro: string | null } | null>(null);
  const atualFreq = freqEstado?.chave === chaveFreq ? freqEstado : null;
  const freq = atualFreq?.freq ?? null;
  const erro = atualFreq?.erro ?? null;

  useEffect(() => {
    let on = true;
    fetch(`/api/matches/${matchId}/frequencia?league=${encodeURIComponent(league)}&amostra=${amostra}`)
      .then((r) => r.json())
      .then((j) => {
        if (!on) return;
        setFreqEstado(j?.error ? { chave: chaveFreq, freq: null, erro: String(j.error) } : { chave: chaveFreq, freq: j, erro: null });
      })
      .catch(() => {
        if (on) setFreqEstado({ chave: chaveFreq, freq: null, erro: "Não foi possível carregar a frequência agora." });
      });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, league, amostra]);

  /* Stats do jogo (cantos/cartões reais). Fonte pode não ter publicado — aí o
     bloco inteiro some, em vez de mostrar zeros. */
  useEffect(() => {
    let on = true;
    fetch(`/api/matches/${matchId}/team-stats?league=${encodeURIComponent(league)}`)
      .then((r) => r.json())
      .then((j) => on && setJogo(j))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [matchId, league]);

  const doJogo = (jogo?.metrics || []).filter((m: any) =>
    ["corner_kicks", "yellow_cards", "red_cards", "offsides"].includes(m.key)
  );

  const mercados: any[] = freq?.avaliacao?.mercados || [];
  const semDado: string[] = freq?.avaliacao?.semDado || [];
  const rotulo = (id: string) => ORDEM.find((o) => o.id === id)?.label || id;
  const linhasTimeProp: Record<string, any> = freq?.linhasTimeProp ?? {};

  /** Abre o MetricModal a partir de uma série bruta (valores/valoresCedidos/emCasa). */
  const abrirMetrica = (opts: { titulo: string; unidade?: string; linha: number; v: any }) => {
    const vals: number[] = opts.v?.valores ?? [];
    if (!vals.length) return;
    const em: boolean[] = opts.v?.emCasa ?? [];
    const ced: (number | null)[] = opts.v?.valoresCedidos ?? [];
    const feito: MetricPoint[] = vals.map((val, i) => ({ v: val, casa: !!em[i] }));
    const cedido = ced.length === vals.length ? ced.map((val, i) => (val == null ? null : { v: val, casa: !!em[i] })) : undefined;
    setMetricModal({ titulo: opts.titulo, unidade: opts.unidade, linha: opts.linha, passo: 0.5, feito, cedido, fonte: "ESPN" });
  };

  return (
    <div className="space-y-4">
      {/* ---------- 1. Neste jogo ---------- */}
      {doJogo.length > 0 && (
        <section>
          <h3 className="font-display text-[10px] font-black uppercase tracking-wide text-mut mb-1.5 px-0.5">Neste jogo</h3>
          <div className="bg-panel border border-line rounded-2xl p-3 space-y-2">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pb-2 border-b border-line">
              <div className="flex items-center gap-1.5 min-w-0"><Crest src={home.logo} size={20} /><span className="text-[11px] font-bold truncate">{home.name}</span></div>
              <span className="text-[9px] text-mut uppercase font-bold">vs</span>
              <div className="flex items-center gap-1.5 min-w-0 justify-end"><span className="text-[11px] font-bold truncate">{away.name}</span><Crest src={away.logo} size={20} /></div>
            </div>
            {doJogo.map((m: any) => (
              <div key={m.key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <span className="text-right font-display font-bold text-base">{m.percent ? `${Math.round(m.home)}%` : Math.round(m.home)}</span>
                <span className="text-[10px] text-mut font-bold uppercase text-center">{m.label}</span>
                <span className="font-display font-bold text-base">{m.percent ? `${Math.round(m.away)}%` : Math.round(m.away)}</span>
              </div>
            ))}
            <p className="text-[9px] text-mut text-right">{jogo?.source ? `fonte: ${jogo.source}` : ""}</p>
          </div>
        </section>
      )}

      {/* ---------- 2. Histórico por mercado ---------- */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
          <h3 className="font-display text-[10px] font-black uppercase tracking-wide text-mut">Frequência nos últimos jogos</h3>
          <div className="flex bg-panel border border-line rounded-full p-0.5">
            {([5, 10] as const).map((n) => (
              <button
                key={n}
                onClick={() => setAmostra(n)}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${amostra === n ? "bg-acc text-black" : "text-mut"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {erro && <p className="text-center text-mut text-xs py-6">{erro}</p>}
        {!freq && !erro && <div className="space-y-2"><div className="skeleton h-20" /><div className="skeleton h-20" /></div>}

        {freq && (
          <div className="space-y-2">
            {ORDEM.map((o) => {
              const m = mercados.find((x) => x.id === o.id);
              const casa = m?.lados?.casa;
              const fora = m?.lados?.fora;
              const foraDoDado = semDado.includes(o.id);
              if (!m) {
                return (
                  <div key={o.id} className="bg-panel border border-line rounded-2xl px-3 py-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-mut">{o.label} +{o.sufixo}</span>
                    <span className="text-[10px] text-mut">{foraDoDado ? "sem dados" : "—"}</span>
                  </div>
                );
              }
              return (
                <div key={o.id} className="bg-panel border border-line rounded-2xl px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-extrabold">{o.label} <span className="text-acc">+{o.sufixo}</span></p>
                    <span className={`text-[10px] font-bold ${m.aprovado ? "text-acc" : "text-mut"}`}>{m.pct == null ? "sem dados" : `${m.pct}%`}</span>
                  </div>
                  {(["casa", "fora"] as const).map((lado) => {
                    const v = m.lados[lado];
                    if (!v) return null;
                    const time = lado === "casa" ? home : away;
                    const temSerie = Array.isArray(v.valores) && v.valores.length > 0;
                    const abrir = () => {
                      if (!temSerie) return;
                      const vals: number[] = v.valores;
                      const em: boolean[] = v.emCasa ?? [];
                      const ced: (number | null)[] = v.valoresCedidos ?? [];
                      const feito: MetricPoint[] = vals.map((val, i) => ({ v: val, casa: !!em[i] }));
                      const cedido =
                        ced.length === vals.length
                          ? ced.map((val, i) => (val == null ? null : { v: val, casa: !!em[i] }))
                          : undefined;
                      setMetricModal({
                        titulo: `${o.label} — ${time.name}`,
                        unidade: o.id.startsWith("cantos")
                          ? "escanteios"
                          : o.id.startsWith("cards")
                            ? "cartões"
                            : o.id.startsWith("imped")
                              ? "impedimentos"
                              : undefined,
                        linha: typeof m.linha === "number" ? m.linha : Number(o.sufixo),
                        passo: 0.5,
                        feito,
                        cedido,
                        fonte: "ESPN",
                      });
                    };
                    return (
                      <button
                        key={lado}
                        type="button"
                        onClick={abrir}
                        disabled={!temSerie}
                        aria-label={`Ver últimos jogos de ${o.label} do ${time.name}`}
                        className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-panel2/70 disabled:opacity-70"
                      >
                        <Crest src={time.logo} size={16} />
                        <span className="text-[10px] font-bold truncate w-20 min-w-0">{time.name}</span>
                        <span className="text-[10px] text-mut w-14">{v.pct == null ? "sem dado" : `${v.acertos}/${v.total}`}</span>
                        <Bolinhas serie={v.serie} />
                        {temSerie && <span className="ml-auto text-[11px] font-black text-mut">›</span>}
                      </button>
                    );
                  })}
                  <p className="text-[9px] text-mut">{m.criterio}{freq.amostra ? ` · últimos ${freq.amostra}` : ""}</p>
                </div>
              );
            })}
            <p className="text-[9px] text-mut px-1">
              Mando: mandante em casa × visitante fora (quando há 3+ jogos assim).
              {freq.avaliacao?.mercados?.some((m: any) => m.lados?.casa?.semMando || m.lados?.fora?.semMando)
                ? " Alguns mercados usaram a amostra completa por falta de jogos no mando."
                : ""}
            </p>
          </div>
        )}
      </section>

      {/* ---------- 3. Props de time (linha da casa × últimos 10) ---------- */}
      {freq && (
        <section>
          <h3 className="font-display text-[10px] font-black uppercase tracking-wide text-mut mb-1.5 px-0.5">
            Props de time — casa × últimos {freq.amostra ?? 10}
          </h3>
          <div className="space-y-2">
            {PROPS_TIME.map((prop) => {
              const m = mercados.find((x: any) => x.id === prop.screenerId);
              if (!m) return null;
              return (
                <div key={prop.screenerId} className="bg-panel border border-line rounded-2xl px-3 py-2.5 space-y-1.5">
                  <p className="text-[11px] font-extrabold">{prop.label}</p>
                  {(["casa", "fora"] as const).map((lado) => {
                    const v = m.lados?.[lado];
                    const vals: number[] = Array.isArray(v?.valores) ? v.valores : [];
                    if (!vals.length) return null;
                    const time = lado === "casa" ? home : away;
                    const keys = lado === "casa" ? prop.keys.casa : prop.keys.fora;
                    const house = keys.map((k) => linhasTimeProp[k]).find((h: any) => h && Number.isFinite(h.linha)) ?? null;
                    const media = vals.reduce((s, n) => s + n, 0) / vals.length;
                    const linha = house?.linha ?? Math.round(media * 2) / 2;
                    const acima = vals.filter((n) => n > linha).length;
                    const pct = Math.round((acima / vals.length) * 100);
                    return (
                      <div key={lado} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Crest src={time.logo} size={16} />
                        <span className="text-[10px] font-bold truncate w-16 min-w-0">{time.name}</span>
                        <span className="text-[9px] text-mut w-20 shrink-0 tabular-nums">
                          {house
                            ? `casa ${fmtLinha(linha)}${house.over ? ` @${Number(house.over).toFixed(2)}` : ""}`
                            : `ref. ${fmtLinha(linha)}`}
                        </span>
                        <span className={`text-[10px] font-bold shrink-0 ${pct >= 60 ? "text-acc" : "text-ink"}`}>{pct}% acima</span>
                        <span className="ml-auto text-[10px] text-mut tabular-nums shrink-0">
                          {acima}/{vals.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => abrirMetrica({ titulo: `${prop.label} — ${time.name}`, unidade: prop.unidade, linha, v })}
                          aria-label={`Ajustar linha de ${prop.label} do ${time.name}`}
                          className="text-[12px] font-black text-mut"
                        >
                          ›
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {mercados.every((x: any) => x.id !== "faltas_time") && (
              <p className="text-center text-[10px] text-mut py-2">Sem histórico de faltas nesta fonte.</p>
            )}
          </div>
          <p className="text-[9px] text-mut px-1 mt-1">
            Linha da casa = melhor casa que publicou o over (Pinnacle primeiro). Sem linha da casa, mostramos a
            referência histórica (média arredondada) — nunca um número de casa inventado. Desarmes aparecem quando a fonte
            publica; saques de linha dependem do provedor (mapeamento Sportmonks pronto).
          </p>
        </section>
      )}

      <SourceFoot
        fonte="ESPN"
        amostra={freq?.amostra}
        extra="Escanteios por equipe (não o total do jogo) · sem 1º tempo para cantos"
      />

      <Link href={`/times/${home.id}?league=${encodeURIComponent(league)}`} className="block text-center text-[11px] font-bold text-acc">
        Ver página do {home.name} →
      </Link>

      <MetricModal key={metricModal ? metricModal.titulo : "closed"} data={metricModal} onClose={() => setMetricModal(null)} />
    </div>
  );
}
