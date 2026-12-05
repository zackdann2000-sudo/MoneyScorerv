"use client";
import { useEffect, useMemo, useState } from "react";
import { AlarmClock, Lock, Sparkles } from "lucide-react";
import { montarMercadosEsperados, temAlgumNumero, type MercadoEsperado, type ProbsCard } from "@/lib/mercadosEsperados";
import type { MercadoProb } from "@/lib/mercadosPoisson";
import { useOddsFormat } from "@/context/OddsFormatContext";
import ConfiraAConta from "@/components/ConfiraAConta";

type Team = { id: string; name: string };

type RespostaMercados = {
  mercados?: MercadoProb[];
  error?: string;
  locked?: boolean;
  amostra?: { casa: number; fora: number };
};

type RespostaAnalise = {
  veredito?: {
    probs: ProbsCard;
    base?: { jogosCasa: number; jogosFora: number; parcial?: boolean };
  } | null;
  error?: string;
  locked?: boolean;
};

const pct = (p: number | null) => (p == null ? "—" : `${Math.round(p * 100)}%`);

/** Cor da probabilidade — mesma régua de 70/75 do resto do app. */
function corProb(p: number | null): string {
  if (p == null) return "text-mut";
  if (p >= 0.75) return "text-acc";
  if (p >= 0.7) return "text-emerald-400";
  return "text-warn";
}

function evClasse(ev: number | null): string {
  if (ev == null) return "text-mut";
  return ev > 0 ? "text-acc" : "text-mut";
}

/** Prefixo de sinal e 1 casa para o EV. */
const fmtEv = (ev: number | null) => (ev == null ? null : `${ev > 0 ? "+" : ""}${ev.toFixed(1)}%`);

/** Rótulo curto de cada grupo de mercado. */const GRUPO_ROTULO: Record<MercadoEsperado["grupo"], string> = {
  "1x2": "Resultado final (1X2)",
  gols: "Gols",
  gols_1t: "1º tempo",
  escanteios: "Escanteios",
};

/** Linha simples de mercado (BTTS, Over 1.5, escanteios…). */
function LinhaMercado({ l }: { l: MercadoEsperado }) {
  const { fmt } = useOddsFormat();
  return (
    <div className="rounded-lg border border-line bg-panel2/60 px-2 py-1">
      <div className="flex items-baseline justify-between gap-2">
        <dt className="min-w-0 truncate text-[11px] font-extrabold text-ink">
          {l.rotulo}
          {l.estimado && (
            <span className="ml-1 rounded px-1 py-px text-[8px] font-black uppercase tracking-wide text-warn border border-warn/40">
              estimado
            </span>
          )}
        </dt>
        <dd className={`shrink-0 text-[13px] font-black tabular-nums ${corProb(l.prob)}`}>
          {l.prob == null ? <span className="text-[10px] font-bold text-mut">sem dados</span> : pct(l.prob)}
        </dd>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-line">
        <div
          className={l.prob != null && l.prob >= 0.7 ? "h-full rounded-full bg-acc" : "h-full rounded-full bg-mut"}
          style={{ width: `${Math.max(0, Math.min(100, Math.round((l.prob ?? 0) * 100)))}%` }}
        />
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[9px] font-bold tabular-nums text-mut">
        <span className="min-w-0 truncate">{l.detalhe || "Poisson dos últimos 10 jogos"}</span>
        <span className="shrink-0">
          {l.odd != null ? `@ ${fmt(l.odd)}` : "sem odd"}
          {l.ev != null && <span className={`ml-1 ${evClasse(l.ev)}`}>{fmtEv(l.ev)}</span>}
        </span>
      </div>
      {/* Só quando há odd E probabilidade: sem os dois não existe conta para
          conferir, e a lib devolveria `null`. */}
      {l.odd != null && l.prob != null && (
        <ConfiraAConta odd={l.odd} probModelo={l.prob} />
      )}
    </div>
  );
}

/**
 * Bloco O/U 2.5 — Over e Under lado a lado, no MESMO bloco.
 *
 * É a leitura de casa de aposta: o par é uma linha só (`Total de gols 2.5`),
 * com dois lados. Separar em duas linhas soltas sugere dois mercados quando é
 * um só — e o Under é o complemento exato do Over.
 */
function BlocoOU({
  over,
  under,
}: {
  over?: MercadoEsperado;
  under?: MercadoEsperado;
}) {
  const { fmt } = useOddsFormat();

  const lado = (l: MercadoEsperado | undefined, nome: "Over" | "Under", alinhar: string) => {
    const prob = l?.prob ?? null;
    return (
      <div className={`min-w-0 ${alinhar}`}>
        <p className="text-[9px] font-black uppercase tracking-wide text-mut">{nome} 2.5</p>
        <p className={`text-[13px] font-black tabular-nums ${corProb(prob)}`}>
          {prob == null ? <span className="text-[10px] font-bold text-mut">sem dados</span> : pct(prob)}
        </p>
        <p className="text-[9px] font-bold tabular-nums text-mut">
          {l?.odd != null ? `@ ${fmt(l.odd)}` : "sem odd"}
          {l?.ev != null && <span className={`ml-1 ${evClasse(l.ev)}`}>{fmtEv(l.ev)}</span>}
        </p>
      </div>
    );
  };

  const pctOver = Math.round((over?.prob ?? 0) * 100);
  const semOver = over?.prob == null;

  return (
    <div className="rounded-lg border border-line bg-panel2/60 px-2 py-1">
      <div className="flex items-baseline justify-between gap-2">
        <dt className="min-w-0 truncate text-[11px] font-extrabold text-ink">Total de gols 2.5 (O/U)</dt>
        <dd className="shrink-0 text-[9px] font-bold text-mut">linha única</dd>
      </div>

      <div className="mt-1 grid grid-cols-2 gap-2 divide-x divide-line">
        {lado(over, "Over", "")}
        {lado(under, "Under", "text-right pl-2")}
      </div>

      <div className="mt-1 flex h-1 overflow-hidden rounded-full bg-line">
        <div className={semOver ? "h-full bg-mut/40" : "h-full bg-acc"} style={{ width: `${Math.max(0, Math.min(100, pctOver))}%` }} />
        <div className={semOver ? "h-full bg-mut/40" : "h-full bg-mut"} style={{ width: `${Math.max(0, Math.min(100, 100 - pctOver))}%` }} />
      </div>

      <p className="mt-0.5 truncate text-[9px] font-bold leading-snug text-mut">
        {over?.detalhe || "Poisson dos últimos 10 jogos"} · Under é o complemento exato
      </p>
    </div>
  );
}

/**
 * Card "Mercados esperados" (8 mercados) do raio-x.
 *
 * Mostra o que o modelo cobre com número — 1X2, BTTS, Over 1.5, Over 2.5, Under
 * 2.5 e escanteios 8.5+ — com a probabilidade, a odd da Pinnacle (quando cotada)
 * e o EV. Sem base, a linha sai como "sem dados"; sem cotação, não existe EV.
 *
 * Aviso fixo: os números valem para o TEMPO REGULAMENTAR (90 min + acréscimos),
 * sem prorrogação e sem pênaltis — o mesmo esclarecimento que evita confusão em
 * copas.
 */
export function MercadosEsperadosCard({
  matchId,
  league,
  home,
  away,
  odds,
  vereditoProbs,
}: {
  matchId: string;
  league: string;
  home: Team;
  away: Team;
  odds?: Partial<Record<"home" | "draw" | "away" | "over" | "under" | "btts", number | null>> | null;
  /** Quando o pai já tem o veredito, evita a chamada de `/analysis`. */
  vereditoProbs?: ProbsCard | null;
}) {
  const { fmt } = useOddsFormat();
  const [mercados, setMercados] = useState<MercadoProb[] | null>(null);
  const [probs, setProbs] = useState<ProbsCard | null>(vereditoProbs ?? null);
  const [amostra, setAmostra] = useState<number>(0);
  const [bloqueado, setBloqueado] = useState(false);
  const [erro, setErro] = useState("");
  const [carregadoId, setCarregadoId] = useState<string | null>(null);
  const carregando = carregadoId !== matchId;

  useEffect(() => {
    let vivo = true;
    const qs = new URLSearchParams({ league, home: home.id, away: away.id });

    const pedidos: Promise<unknown>[] = [
      fetch(`/api/matches/${matchId}/markets?${qs}`, { cache: "no-store" })
        .then((r) => r.json().then((j: RespostaMercados) => ({ r, j })))
        .then(({ r, j }) => {
          if (!vivo) return;
          setMercados(j.mercados ?? []);
          if (r.status === 402 || r.status === 403 || j.locked) setBloqueado(true);
        })
        .catch(() => vivo && setErro("rede")),
    ];

    if (!vereditoProbs) {
      pedidos.push(
        fetch(`/api/matches/${matchId}/analysis?league=${encodeURIComponent(league)}`, { cache: "no-store" })
          .then((r) => r.json().then((j: RespostaAnalise) => ({ r, j })))
          .then(({ r, j }) => {
            if (!vivo) return;
            if (j.veredito?.probs) {
              setProbs(j.veredito.probs);
              const b = j.veredito.base;
              if (b) setAmostra(Math.min(b.jogosCasa || 0, b.jogosFora || 0));
            }
            if (r.status === 402 || r.status === 403 || j.locked) setBloqueado(true);
            else if (!j.veredito) setErro(j.error || "sem-base");
          })
          .catch(() => vivo && setErro("rede")),
      );
    }

    Promise.allSettled(pedidos).finally(() => {
      if (vivo) setCarregadoId(matchId);
    });

    return () => {
      vivo = false;
    };
  }, [matchId, league, home.id, away.id, vereditoProbs]);

  const linhas = useMemo(
    () => montarMercadosEsperados({ mercados, probs, odds, amostra }),
    [mercados, probs, odds, amostra],
  );

  const resultado = linhas.filter((l) => l.grupo === "1x2");
  const resto = linhas.filter((l) => l.grupo !== "1x2");
  const algumNumero = temAlgumNumero(linhas);

  return (
    <section
      aria-labelledby={`mercados-esperados-${matchId}`}
      className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h2
          id={`mercados-esperados-${matchId}`}
          className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-mut"
        >
          <Sparkles className="h-3.5 w-3.5 text-acc" aria-hidden />
          Mercados esperados · {linhas.length}
        </h2>
        <span className="flex items-center gap-1 rounded-full border border-line bg-panel2 px-2 py-0.5 text-[9px] font-bold text-mut">
          <AlarmClock className="h-3 w-3" aria-hidden />
          tempo regulamentar
        </span>
      </div>

      {carregando ? (
        <div className="mt-2 space-y-1.5">
          <div className="skeleton h-12" />
          <div className="skeleton h-8" />
          <div className="skeleton h-8" />
        </div>
      ) : bloqueado ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-line bg-panel2 px-2 py-1.5 text-[10px] leading-snug text-mut">
          <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span>Os mercados com probabilidade e EV são conteúdo VIP. Entre com uma conta ativa para ver as 8 linhas deste jogo.</span>
        </p>
      ) : erro && !algumNumero ? (
        <p className="mt-2 text-[10px] leading-snug text-mut">
          {erro === "rede"
            ? "Não foi possível carregar os mercados agora."
            : "Sem base recente para estes times neste mercado. Preferimos não mostrar número a chutar."}
        </p>
      ) : (
        <>
          {/* ---- 1X2: os três resultados com barra segmentada ---- */}
          {resultado.length > 0 && (
            <div className="mt-2.5">
              <p className="text-[9px] font-black uppercase tracking-wide text-mut">{GRUPO_ROTULO["1x2"]}</p>
              <div className="mt-1 flex overflow-hidden rounded-full h-2 bg-line" role="img" aria-label={resultado.map((l) => `${l.rotulo} ${pct(l.prob)}`).join(", ")}>
                {resultado.map((l, i) => (
                  <div
                    key={l.id}
                    className={i === 0 ? "bg-acc" : i === 1 ? "bg-mut" : "bg-danger"}
                    style={{ width: `${Math.max(0, Math.min(100, Math.round((l.prob ?? 0) * 100)))}%` }}
                  />
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {resultado.map((l) => (
                  <div key={l.id} className="min-w-0 rounded-lg border border-line bg-panel2 px-2 py-1">
                    <p className="truncate text-[9px] font-bold text-mut">
                      {l.id === "1x2_home" ? home.name : l.id === "1x2_away" ? away.name : "Empate"}
                    </p>
                    <p className={`text-[13px] font-black tabular-nums ${corProb(l.prob)}`}>{pct(l.prob)}</p>
                    <p className="text-[9px] font-bold tabular-nums text-mut">
                      {l.odd != null ? `@ ${fmt(l.odd)}` : "sem odd"}
                      {l.ev != null && (
                        <span className={`ml-1 ${evClasse(l.ev)}`}>{fmtEv(l.ev)}</span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---- Gols + escanteios. O par O/U 2.5 vem agrupado num bloco só
              (Over e Under lado a lado) — é uma linha de mercado, não duas. ---- */}
          <dl className="mt-2 space-y-1">
            {resto.map((l) => {
              if (l.id === "under25_jogo") return null;
              if (l.id === "over25_jogo") {
                return (
                  <BlocoOU
                    key="ou25"
                    over={l}
                    under={resto.find((u) => u.id === "under25_jogo")}
                  />
                );
              }
              return <LinhaMercado key={l.id} l={l} />;
            })}
          </dl>
        </>
      )}

      <p className="mt-2 flex items-start gap-1 text-[9px] leading-snug text-mut">
        <AlarmClock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
        <span>
          Vale para o <strong className="font-black text-mut">tempo regulamentar</strong> (90 min + acréscimos).
          Não inclui prorrogação nem disputa de pênaltis.
          {amostra > 0 ? ` Base: ${amostra} jogo(s) de cada lado.` : ""}
        </span>
      </p>
      <p className="mt-1 text-[9px] leading-snug text-mut">
        Odd: Pinnacle, quando cotada. EV = prob × odd − 1 — sem cotação da Pinnacle não existe EV.
      </p>
    </section>
  );
}

export default MercadosEsperadosCard;
