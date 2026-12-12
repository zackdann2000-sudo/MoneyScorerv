"use client";
import { useEffect, useMemo, useState } from "react";
import type { PropCalculada, Mercado } from "@/lib/playerPropsEngine";
import type { PropTransparente } from "@/lib/playerPropsCalculator";
import PaywallCard from "@/components/PaywallCard";
import PlayerLast10Card from "./PlayerLast10Card";

/**
 * Selo de percentil vindo do FBref (xG, xAG, passes progressivos por 90).
 * `coorte` é o número de jogadores da MESMA posição usados na régua, para a
 * tela poder declarar a base do "Top 10%" — percentil sem base é adivinhação.
 */
type Percentil = {
  metrica: string;
  rotulo: string;
  valor: number;
  percentil: number;
  selo: string;
  grupo: string;
  coorte: number;
};

/** O que o servidor manda agora: o prop + a fórmula visível + os selos. */
type PropUI = PropCalculada & { formula?: PropTransparente; tags?: string[]; percentil?: Percentil | null };
type Card = { mercado: Mercado; top: PropUI[] };
type Indisponivel = { id: string; rotulo: string; icone: string; motivo: string; texto: string };
type H2H = {
  jogos: number;
  baseUsada?: 10 | 5 | 3 | 0;
  cartoes: { mandante: number; visitante: number };
  finalizacoes: { mandante: number; visitante: number };
  fonte: string;
};
type Resposta = {
  cards: Card[];
  /** Mercados que a fonte não publicou: card apagado, não card ausente. */
  indisponiveis?: Indisponivel[];
  h2h: H2H | null;
  amostra?: { casa: number; fora: number; maxJogos: number; temporadaCasa?: number | null; temporadaFora?: number | null };
  fontes?: { casa: string | null; fora: string | null };
  semDados?: boolean;
  desativado?: boolean;
  /** Motivo honesto quando não há card nenhum (fonte paga fora + ESPN sem jogo). */
  motivo?: string | null;
  /** Aviso de procedência, ex.: estatística individual do ESPN. */
  aviso?: string | null;
  /** 402/403 do servidor: conta sem VIP ou anônima. */
  locked?: boolean;
  erro?: string;
  error?: string;
};

const ICONE: Record<string, string> = {
  cartoes: "🟨",
  finalizacoes: "🎯",
  chutes_no_gol: "🥅",
  faltas_sofridas: "🦵",
  faltas_cometidas: "✋",
  gols: "⚽",
  assistencias: "🅰️",
  defesas: "🧤",
  passes_certos: "📤",
  desarmes: "🦶",
  duelos_ganhos: "💪",
};

/**
 * Badge da NOTA do jogador (0–10) — mesmo idioma visual do Flashscore.
 *
 * Verde ≥ 7,5 (jogo muito bom) · ciano 6,5–7,4 (jogo sólido) · amarelo < 6,5
 * (jogo fraco). A fonte é a API-Football (`games.rating`); quando ela não
 * publica nota, `p.rating` vem `null` e **nada é desenhado** — nunca um "—"
 * nem um 0,0 no lugar.
 */
function RatingBadge({ rating }: { rating: number | null }) {
  if (rating == null) return null;
  const tom =
    rating >= 7.5
      ? "bg-acc/15 text-acc border-acc/40"
      : rating >= 6.5
        ? "bg-cyanx/15 text-cyanx border-cyanx/40"
        : "bg-warn/15 text-warn border-warn/40";
  return (
    <span
      className={`shrink-0 rounded-md border px-1.5 py-[1px] text-[10px] font-extrabold tabular-nums ${tom}`}
      title="Nota média dos últimos jogos (fonte: API-Football)"
      aria-label={`Nota média ${rating.toFixed(1)} de 10`}
    >
      {rating.toFixed(1)}
    </span>
  );
}

function Barra({ valor, cor }: { valor: number; cor: string }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-panel2 overflow-hidden">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.round(Math.min(1, Math.max(0, valor)) * 100)}%` }} />
    </div>
  );
}

const JANELAS_CARD: { id: keyof PropCalculada["acerto"]; n: number }[] = [
  { id: "l3", n: 3 },
  { id: "l5", n: 5 },
  { id: "l10", n: 10 },
];

/** Métrica do FBref em português de tela ("xAG" não diz nada para quem lê a odd). */
const ROTULO_METRICA_UI: Record<string, string> = { "xAG": "Assistências" };
const rotuloDoPercentil = (rotulo: string) => ROTULO_METRICA_UI[rotulo] ?? rotulo;

function LinhaProp({ p, league, teamId }: { p: PropUI; league: string; teamId: string }) {
  // Janela default = L10, igual ao concorrente e à leitura "últimos 10 jogos".
  const [janela, setJanela] = useState<keyof PropCalculada["acerto"]>("l10");
  const [ver10, setVer10] = useState(false);
  const [verFormula, setVerFormula] = useState(false);
  const pct = Math.round(p.probOver * 100);
  const corBarra = pct >= 70 ? "bg-emerald-400" : pct >= 55 ? "bg-acc" : "bg-warn";
  const sel = p.acerto[janela];
  const formula = p.formula;
  return (
    <div className="py-1.5 border-t border-line first:border-t-0">
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-bold text-ink truncate flex-1">{p.nome}</span>
        <RatingBadge rating={p.rating} />
        <span className="text-[9px] text-mut shrink-0">{p.lado === "home" ? "casa" : "fora"}</span>
        <span className={`text-[12px] font-extrabold tabular-nums shrink-0 ${pct >= 70 ? "text-emerald-400" : pct >= 55 ? "text-acc" : "text-warn"}`}>
          {pct}%
        </span>
      </div>

      {/* Percentil do FBref + selos de ranking na liga. Cada um só aparece com
          o dado real na mão: sem pareamento no dataset, nenhum selo é desenhado. */}
      {(!!p.tags?.length || p.percentil) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {p.percentil && (
            <span
              className="rounded-full border border-cyanx/40 bg-cyanx/10 px-1.5 py-[1px] text-[8px] font-extrabold uppercase tracking-wide text-cyanx tabular-nums"
              title={`${p.percentil.selo} em ${p.percentil.rotulo} (${p.percentil.valor}/90) entre ${p.percentil.coorte} jogadores da posição ${p.percentil.grupo} — percentil ${p.percentil.percentil}. Fonte: FBref/Opta, temporada 2024-25.`}
            >
              {p.percentil.selo} {rotuloDoPercentil(p.percentil.rotulo)}
            </span>
          )}
          {p.tags?.map((t) => (
            <span
              key={t}
              className="rounded-full border border-acc/40 bg-acc/10 px-1.5 py-[1px] text-[8px] font-extrabold uppercase tracking-wide text-acc"
              title="Posição nos líderes da liga (fonte: ESPN)"
            >
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="mt-1 flex items-center gap-2">
        <Barra valor={p.probOver} cor={corBarra} />
        <span className="text-[9px] text-mut tabular-nums shrink-0">
          λ {p.lambda?.toFixed(2)} · {p.amostra}j{p.mediaH2H != null ? " · H2H" : ""}
        </span>
      </div>

      {/* FÓRMULA VISÍVEL: o número do card é uma conta, não uma caixa-preta.
          A linha de resumo fica sempre à vista; o detalhe abre no toque. */}
      {formula && (
        <div className="mt-1">
          {formula.indisponivel ? (
            <p className="text-[9px] text-mut/70">Fórmula indisponível na fonte — o % acima é só o Poisson da média.</p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setVerFormula((v) => !v)}
                aria-expanded={verFormula}
                className="w-full text-left text-[9px] leading-snug text-mut"
              >
                <span className="font-extrabold uppercase tracking-wide text-acc/80">fórmula</span>{" "}
                <span className="tabular-nums">{formula.resumo}</span>
                <span className="ml-1 text-[8px] text-mut/70">{verFormula ? "− fechar" : "+ detalhe"}</span>
              </button>
              {verFormula && (
                <ul className="mt-1 space-y-0.5 rounded-lg border border-line/60 bg-panel2/60 p-1.5">
                  {formula.breakdown.map((linha, i) => (
                    <li key={i} className="text-[9px] leading-snug text-mut tabular-nums">
                      {linha}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {/* Hit rate observado. Clicar no chip troca a janela — sem request novo:
          as 3 janelas já vieram do servidor. */}
      <div className="mt-1 flex items-center gap-1">
        {JANELAS_CARD.map(({ id, n }) => {
          const a = p.acerto[id];
          const ativo = janela === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setJanela(id)}
              aria-pressed={ativo}
              aria-label={`Janela de ${n} jogos: ${a ? `${a.acertos} de ${a.amostra}` : "sem amostra"}`}
              className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${
                ativo ? "border-acc/60 bg-acc/15 text-acc" : "border-line bg-panel2 text-mut"
              }`}
            >
              L{n} {a ? `${a.taxa}%` : "—"}
            </button>
          );
        })}
        <span className="ml-auto text-[9px] text-mut tabular-nums shrink-0">
          {sel ? `${sel.acertos}/${sel.amostra} Over ${p.linha}` : "sem amostra"}
        </span>
      </div>

      {/* Últimos 10 jogos do jogador (média exclui quem não entrou + minutos/subs). */}
      {teamId && (
        <button
          type="button"
          onClick={() => setVer10((v) => !v)}
          aria-expanded={ver10}
          className="mt-1 text-[9px] font-extrabold uppercase tracking-wide text-acc/90"
        >
          {ver10 ? "− fechar últimos 10" : "+ últimos 10 jogos"}
        </button>
      )}
      {ver10 && teamId && (
        <PlayerLast10Card jogadorId={p.jogadorId} teamId={teamId} league={league} metrica={p.stat} nome={p.nome} timeNome={p.time} />
      )}
    </div>
  );
}

export default function PropsTab({ matchId, league, home, away, homeId, awayId }: { matchId: string; league: string; home: string; away: string; homeId?: string; awayId?: string }) {
  const [data, setData] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    const qs = new URLSearchParams({ league, home, away });
    fetch(`/api/matches/${matchId}/props?${qs}`)
      .then((r) => r.json())
      .then((j) => { if (vivo) setData(j); })
      .catch(() => { if (vivo) setErro("Não foi possível carregar os props agora."); });
    return () => { vivo = false; };
  }, [matchId, league, home, away]);

  const cards = data?.cards ?? [];
  const h2h = data?.h2h ?? null;
  const resumoH2H = useMemo(() => {
    if (!h2h || !h2h.jogos) return null;
    return `Nos últimos ${h2h.jogos} confrontos, houve ${h2h.cartoes.mandante} cartões para o time mandante e ${h2h.finalizacoes.visitante} finalizações para o time visitante.`;
  }, [h2h]);

  // Gate VIP: antes caía no ramo de erro e mostrava a string do servidor numa
  // caixa vermelha, sem próximo passo. Agora é o mesmo paywall do resto do app.
  if (data?.locked) {
    return <PaywallCard reason="expired" titulo="Player Props é VIP" compacto />;
  }

  if (erro || data?.error || data?.erro) {
    return <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-[11px] text-danger">{erro || data?.error || data?.erro}</div>;
  }

  return (
    <div className="space-y-2.5">
      <div className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3">
        <p className="text-[10px] font-extrabold uppercase tracking-wide text-acc">Player props · últimos jogos</p>
        <p className="text-[10px] text-mut mt-1">
          Poisson sobre a média ponderada (jogo recente pesa mais). H2H entra como ajuste de 30% quando existe.
        </p>
        <p className="text-[10px] text-mut mt-1">
          L3 · L5 · L10 é frequência observada: em quantos dos últimos jogos o jogador passou da linha. Passado, não previsão.
        </p>
        <p className="text-[10px] text-mut mt-1">
          O selo ao lado do nome é a nota média do jogador (0–10). Sem nota publicada pela fonte, o selo não aparece.
        </p>
        <p className="text-[10px] text-mut mt-1">
          O selo <b className="text-cyanx/90">Top 10%</b> é o percentil do jogador no FBref (Opta) contra a própria
          posição — xG nos gols, xAG nas assistências e passes progressivos nos passes. Só aparece quando o jogador é
          encontrado no dataset.
        </p>
        <p className="text-[10px] text-mut mt-1">
          Toque em <b className="text-acc/80">fórmula</b> para ver a conta do card: forma (últimos 10) + H2H + média da liga,
          com o fator casa/fora declarado. Métrica que a fonte não publica aparece apagada como “Indisponível na fonte”.
        </p>
      </div>

      {resumoH2H && (
        <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-warn">Resumo H2H</p>
          <p className="text-[11px] font-semibold text-ink mt-1 leading-snug">{resumoH2H}</p>
          <p className="text-[9px] text-mut mt-1 tabular-nums">
            Mandante: {h2h!.finalizacoes.mandante} finalizações · Visitante: {h2h!.cartoes.visitante} cartões
            {h2h!.baseUsada != null && ` · base ${h2h!.baseUsada} confrontos`}
          </p>
        </div>
      )}

      {!data && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-line bg-panel animate-pulse" />
          ))}
          <p className="text-[10px] text-mut text-center">Buscando estatísticas individuais (pode levar alguns segundos)…</p>
        </div>
      )}

      {data && (data.semDados || !cards.length) && (
        <div className="rounded-xl border border-line bg-panel p-4 text-center">
          <p className="text-[11px] font-bold text-ink">Sem amostra suficiente para props deste jogo.</p>
          <p className="text-[10px] text-mut mt-1">
            {data.desativado
              ? "Módulo desativado por configuração (PLAYER_PROPS_DISABLED)."
              : /* O motivo vem da rota (fonte paga fora + ESPN sem jogo recente). Sem
                   ele, a tela culpava a API-Football mesmo quando a fonte era o ESPN. */
                data.motivo || "Nem a fonte paga nem o ESPN devolveram estatísticas individuais dos últimos jogos."}
          </p>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {cards.map(({ mercado, top }) => (
          <div key={mercado.id} className="rounded-2xl border border-line bg-panel p-3">
            <p className="text-[11px] font-extrabold text-ink flex items-center gap-1.5">
              <span aria-hidden>{ICONE[mercado.id] ?? "📊"}</span>
              {mercado.rotulo}
              <span className="ml-auto text-[9px] font-bold text-mut">Over {mercado.linha}</span>
            </p>
            <div className="mt-1">
              {top.map((p) => <LinhaProp key={p.jogadorId} p={p} league={league} teamId={p.lado === "home" ? (homeId ?? "") : (awayId ?? "")} />)}
            </div>
          </div>
        ))}
      </div>

      {/* MERCADOS SEM DADO — o card NÃO desaparece: fica apagado e diz por quê.
          Sumir sem explicação fazia o usuário achar que o mercado não existia. */}
      {!!data?.indisponiveis?.length && (
        <div className="space-y-1.5">
          <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut">
            Mercados sem dado na fonte ({data.indisponiveis.length})
          </p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {data.indisponiveis.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl border border-dashed border-line/70 bg-panel/40 p-2.5 opacity-60"
                aria-label={`${m.rotulo}: indisponível na fonte`}
              >
                <p className="text-[11px] font-extrabold text-mut flex items-center gap-1.5">
                  <span aria-hidden className="grayscale">{m.icone}</span>
                  <span className="truncate">{m.rotulo}</span>
                </p>
                <p className="mt-0.5 text-[9px] leading-snug text-mut/80">Indisponível na fonte</p>
              </div>
            ))}
          </div>
          <p className="text-[9px] text-mut/70 text-center leading-snug">
            A fonte não publica estas métricas por jogador. Nada é estimado no lugar do dado.
          </p>
        </div>
      )}

      {data?.aviso && cards.length > 0 && (
        <p className="text-[9px] text-mut text-center leading-snug">{data.aviso}</p>
      )}

      {data?.amostra && cards.length > 0 && (
        <p className="text-[9px] text-mut text-center">
          Amostra: {data.amostra.casa} jogos (casa{data.amostra.temporadaCasa ? ` · ${data.amostra.temporadaCasa}` : ""}) ·{" "}
          {data.amostra.fora} jogos (fora{data.amostra.temporadaFora ? ` · ${data.amostra.temporadaFora}` : ""}) · cache 24h
        </p>
      )}
    </div>
  );
}