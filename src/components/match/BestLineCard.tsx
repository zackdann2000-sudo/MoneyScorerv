"use client";
import { useEffect, useState } from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import { MERCADOS_BEST_LINE, chaveBestLine, type BestLine, type Dvp } from "@/lib/bestLine";
import { OddsToggle } from "@/context/OddsFormatContext";
import HistoricoModal, { type JogoMetrica } from "./HistoricoModal";

type Team = { id: string; name: string; logo?: string };
type Lado = "casa" | "fora";

type Resposta = {
  bestLine?: BestLine;
  amostra?: { historico: number; comDado: number; h2h: number };
  /** Últimos 10 jogos com feito × cedido (cronológico, antigo → recente). */
  jogos?: JogoMetrica[];
  mercado?: string;
  escopo?: Lado;
  error?: string;
  locked?: boolean;
};

/** Resposta (ou erro) já amarrada à `chave` da seleção que a pediu. */
type Resultado = { chave: string; data: Resposta | null; erro: string };

const pct = (t: number | null) => (t == null ? "—" : `${Math.round(t * 100)}%`);

/** Valor da métrica do mercado (para o rótulo "3.5 Escanteios"). */
const unidadeDe = (id: string) => MERCADOS_BEST_LINE.find((m) => m.id === id)?.unidade ?? "";

/**
 * Card "Melhor Linha" (inspirado no PropsBR).
 *
 * Header com Time x Time, Mercado, Projeção, Bateu (x/10), Score e Matchup;
 * gráfico de barras em Tailwind puro (sem libs) com linha tracejada na linha
 * escolhida; rodapé com as taxas H2H · L5 · L10 · L20. Amostra curta aparece
 * como "Indisponível" — nunca vira número.
 */
export default function BestLineCard({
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
  const [mercadoId, setMercadoId] = useState("corners");
  const [escopo, setEscopo] = useState<Lado>("casa");
  const [gatilho, setGatilho] = useState(0);
  const [estado, setEstado] = useState<Resultado | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  /**
   * A `chave` amarra o resultado (dado ou erro) à seleção que o pediu. Como
   * `carregando`/`erro` saem da comparação chave × estado, nada precisa ser
   * escrito em estado de forma síncrona no effect — e trocar de mercado nunca
   * reaproveita o número do mercado anterior. Ela carrega TODAS as entradas do
   * fetch (inclusive `league`/`home`/`away`), então mudar o jogo com o mercado
   * igual também refaz a consulta em vez de exibir dado do jogo velho.
   */
  const chave = chaveBestLine({ matchId, league, homeId: home.id, awayId: away.id, mercadoId, escopo, gatilho });
  const atual = estado?.chave === chave ? estado : null;
  const data = atual?.data ?? null;
  const erro = atual?.erro ?? "";
  const carregando = !atual;

  useEffect(() => {
    /* Trocar de mercado rápido cancela o pedido anterior em vez de deixá-lo
       aberto: `signal.aborted` substitui a flag `vivo` e libera banda. */
    const ctl = new AbortController();
    (async () => {
      try {
        const qs = new URLSearchParams({ league, home: home.id, away: away.id, mercado: mercadoId, escopo });
        const r = await fetch(`/api/matches/${matchId}/best-line?${qs}`, { cache: "no-store", signal: ctl.signal });
        const j: Resposta = await r.json();
        if (ctl.signal.aborted) return;
        setEstado(j.error ? { chave, data: null, erro: j.error } : { chave, data: j, erro: "" });
      } catch {
        if (ctl.signal.aborted) return;
        setEstado({ chave, data: null, erro: "Não foi possível carregar a melhor linha agora." });
      }
    })();
    return () => ctl.abort();
  }, [chave, matchId, league, home.id, away.id, mercadoId, escopo]);

  const bl = data?.bestLine ?? null;
  const unidade = unidadeDe(mercadoId);
  const timeAnalisado = escopo === "fora" ? away : home;
  const adversario = escopo === "fora" ? home : away;

  return (
    <div className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel overflow-hidden">
      {/* Seletores */}
      <div className="flex items-center gap-1.5 flex-wrap px-3 pt-3">
        {MERCADOS_BEST_LINE.map((m) => (
          <button key={m.id} onClick={() => setMercadoId(m.id)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border transition-colors ${mercadoId === m.id ? "bg-acc text-black border-acc" : "bg-panel2 border-line text-mut"}`}>
            {m.rotulo}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <OddsToggle />
          <div className="flex rounded-full border border-line overflow-hidden">
            {(["casa", "fora"] as Lado[]).map((l) => (
              <button key={l} onClick={() => setEscopo(l)}
                className={`px-2.5 py-1 text-[10px] font-extrabold ${escopo === l ? "bg-acc2/20 text-acc2" : "bg-panel2 text-mut"}`}>
                {l === "casa" ? "Casa" : "Fora"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cabeçalho */}
      <div className="px-3 pt-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-extrabold uppercase tracking-wide text-acc flex items-center gap-1">
            <Sparkles size={11} /> Melhor Linha
          </p>
          <p className="text-[12px] font-bold text-ink truncate">{home.name} <span className="text-mut">x</span> {away.name}</p>
          <p className="text-[10px] text-mut truncate">
            {bl?.linha != null ? `${String(bl.linha).replace(".", ",")} ${unidade}` : unidade}
            <span className="text-mut/70"> · {timeAnalisado.name} ({escopo === "fora" ? "fora" : "casa"})</span>
          </p>
        </div>
        <button onClick={() => setGatilho((g) => g + 1)} disabled={carregando} title="Atualizar" className="shrink-0 p-1.5 rounded-lg bg-panel2 border border-line text-mut disabled:opacity-50">
          <RefreshCw size={13} className={carregando ? "animate-spin" : ""} />
        </button>
      </div>

      {erro && <div className="mx-3 mt-2 rounded-xl border border-danger/40 bg-danger/10 p-2 text-[10px] text-danger">{erro}</div>}

      {/* Região de conteúdo: altura mínima fixa para o card não pular de tamanho
          entre skeleton, "Indisponível" e dados carregados. */}
      <div className="min-h-[220px]">
        {carregando && (
          <div className="px-3 py-4 space-y-2">
            <div className="skeleton h-6 w-2/3" />
            <div className="skeleton h-24" />
          </div>
        )}

        {!carregando && !erro && bl?.indisponivel && (
          <div className="mx-3 my-3 rounded-xl border border-dashed border-line bg-panel p-4 text-center">
            <p className="text-[12px] font-bold text-ink">Indisponível</p>
            <p className="text-[10px] text-mut mt-1">{bl.motivo || "Sem histórico desta métrica para o time."}</p>
          </div>
        )}

        {!erro && bl && !bl.indisponivel && bl.linha != null && (
          <>
            {/* Score 0–99 + métricas do cabeçalho */}
            <div className="px-3 mt-2.5 flex items-stretch gap-2">
              <ScoreBadge score={bl.score} />
              <div className="grid grid-cols-3 gap-1.5 flex-1 min-w-0">
                <Metric label="Projeção" value={bl.projecao != null ? String(bl.projecao).replace(".", ",") : "—"} />
                <Metric label="Bateu" value={`${bl.acertos}/${bl.total}`} destaque />
                <Metric label="Matchup" value={escopo === "fora" ? "fora" : "casa"} sub={adversario.name} />
              </div>
            </div>

            {/* Defesas Alvo (DvP): o que o adversário cede na métrica */}
            <DvpRow dvp={bl.dvp} adversario={adversario.name} />

            {/* Gráfico de barras (Tailwind puro) — toque abre o modal de 10 jogos.
                Amostra de H2H curta = leitura fraca: o gráfico fica a 50% de
                opacidade em vez de parecer tão sólido quanto um com base. */}
            <button type="button" onClick={() => setModalOpen(true)} className="w-full text-left" aria-label="Abrir os últimos 10 jogos e o feito x cedido">
              <div className={bl.taxas.h2h.indisponivel ? "opacity-50" : ""}>
                <GraficoBarras serie={bl.serie} linha={bl.linha} unidade={unidade} />
              </div>
              <span className="block text-center text-[8px] text-mut -mt-1 mb-1">
                {bl.taxas.h2h.indisponivel ? "amostra curta · leitura fraca · " : ""}toque para ver os 10 jogos · feito × cedido
              </span>
            </button>

            {/* Rodapé: H2H · L5 · L10 · L20 */}
            <div className="grid grid-cols-4 gap-1.5 px-3 pb-3">
              <Chip titulo="H2H" t={bl.taxas.h2h} />
              <Chip titulo="L5" t={bl.taxas.l5} />
              <Chip titulo="L10" t={bl.taxas.l10} />
              <Chip titulo="L20" t={bl.taxas.l20} />
            </div>

            <p className="px-3 pb-3 text-[8px] text-mut leading-snug">
              Projeção = média dos últimos {bl.total} jogos com dado. A linha é a maior que mantém o máximo de
              acertos da amostra. <b>Score 0–99</b> = 70% acerto L10 + 30% margem da projeção, limitado pela
              cobertura da amostra. Fonte: ESPN. Não é promessa de acerto.
            </p>
          </>
        )}
      </div>

      <HistoricoModal
        key={`${mercadoId}|${escopo}|${bl?.linha ?? "x"}`}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        titulo={`${timeAnalisado.name} — ${unidade}`}
        unidade={unidade}
        linhaInicial={bl?.linha ?? bl?.projecao ?? 0.5}
        jogos={data?.jogos ?? []}
      />
    </div>
  );
}

function Metric({ label, value, sub, destaque }: { label: string; value: string; sub?: string; destaque?: boolean }) {
  return (
    <div className="rounded-lg bg-panel2 border border-line px-1.5 py-1.5 text-center min-w-0">
      <p className="text-[8px] font-extrabold uppercase tracking-wide text-mut truncate">{label}</p>
      <p className={`text-[13px] font-extrabold tabular-nums leading-tight ${destaque ? "text-acc" : "text-ink"}`}>{value}</p>
      {sub && <p className="text-[7px] text-mut truncate leading-none mt-0.5">{sub}</p>}
    </div>
  );
}

function Chip({ titulo, t }: { titulo: string; t: { acertos: number; total: number; taxa: number | null; indisponivel: boolean; nota?: string } }) {
  return (
    <div className="rounded-lg bg-panel2 border border-line px-1.5 py-1.5 text-center min-w-0">
      <p className="text-[8px] font-extrabold uppercase tracking-wide text-mut">{titulo}</p>
      {t.indisponivel ? (
        <p className="text-[8px] font-bold text-warn leading-tight mt-0.5" title={t.nota}>{t.nota || "Indisponível"}</p>
      ) : (
        <>
          <p className={`text-[13px] font-extrabold tabular-nums leading-tight ${t.taxa != null && t.taxa >= 0.7 ? "text-acc" : "text-ink"}`}>{pct(t.taxa)}</p>
          <p className="text-[7px] text-mut tabular-nums leading-none">{t.acertos}/{t.total}</p>
        </>
      )}
    </div>
  );
}

/**
 * Gráfico de 10 barras em Tailwind puro. A barra acerta (verde neon) quando o
 * valor supera a linha; a linha tracejada marca a linha escolhida na altura
 * relativa ao maior valor da escala.
 */
function GraficoBarras({
  serie,
  linha,
  unidade,
}: {
  serie: { valor: number; hit: boolean }[];
  linha: number;
  /** "Escanteios", "Finalizações"… — vira o título do eixo Y (valor por jogo). */
  unidade?: string;
}) {
  if (!serie.length) return null;
  const maxValor = Math.max(...serie.map((b) => b.valor), linha) || 1;
  const escala = Math.ceil(maxValor) + 1; // folga no topo para a linha/barras não colarem
  const linhaPct = (linha / escala) * 100;
  const eixo = [escala, +(escala / 2).toFixed(1), 0];

  return (
    <div className="px-3 mt-3 mb-1">
      {/* Eixo Y: deixa explícito que a altura da barra é QUANTIDADE por jogo,
          não porcentagem. Sem isso a barra vira "desenho" e o número não fala. */}
      <p className="mb-1 flex items-center justify-between gap-2 text-[8px] font-extrabold uppercase tracking-wide text-mut">
        <span>{unidade ? `${unidade} por jogo` : "quantidade por jogo"}</span>
        <span className="normal-case font-bold tracking-normal text-mut/70">{linha > 0 ? `linha ${String(linha).replace(".", ",")}` : ""}</span>
      </p>
      <div className="flex items-stretch gap-1">
        <div className="flex h-28 w-5 shrink-0 flex-col justify-between text-right text-[7px] font-bold tabular-nums leading-none text-mut/80">
          {eixo.map((v, i) => (
            <span key={i}>{String(v).replace(".", ",")}</span>
          ))}
        </div>
        <div className="relative h-28 flex-1 rounded-lg bg-panel2/60 border border-line/60">
        {/* linha tracejada */}
        <div className="absolute left-1 right-1 flex items-center" style={{ bottom: `${linhaPct}%` }}>
          <div className="flex-1 border-t border-dashed border-acc2/80" />
          <span className="ml-1 text-[8px] font-extrabold text-acc2 tabular-nums">Over {String(linha).replace(".", ",")}</span>
        </div>
          {/* barras */}
          <div className="absolute inset-0 flex items-end gap-1 px-1 pb-0">
            {serie.map((b, i) => {
              const h = Math.max(4, (b.valor / escala) * 100);
              return (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
                  <div
                    className={`w-full rounded-t ${b.hit ? "bg-acc" : "bg-line"}`}
                    style={{ height: `${h}%`, boxShadow: b.hit ? "0 0 8px rgba(31,191,117,0.55)" : undefined }}
                    title={`${b.valor} ${unidade ? unidade.toLowerCase() : ""} ${b.hit ? "(bateu)" : "(não bateu)"}`}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex justify-between pl-6 text-[8px] text-mut mt-1">
        <span>mais antigo</span>
        <span>mais recente</span>
      </div>
    </div>
  );
}

/** Cor da nota 0–99 por faixa: ≥85 elite · 70–84 forte · 55–69 moderado · <55 fraco. */
function classeScore(score: number | null): string {
  if (score == null) return "text-mut border-line bg-panel2";
  if (score >= 85) return "text-black bg-acc border-acc";
  if (score >= 70) return "text-acc border-acc/60 bg-acc/10";
  if (score >= 55) return "text-warn border-warn/50 bg-warn/10";
  return "text-danger border-danger/40 bg-danger/10";
}

/** Badge grande do Score 0–99. */
function ScoreBadge({ score }: { score: number | null }) {
  return (
    <div className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-center min-w-[54px] ${classeScore(score)}`}>
      <p className="text-[7px] font-extrabold uppercase tracking-wide opacity-80">Score</p>
      <p className="font-display font-extrabold text-xl leading-none tabular-nums">{score ?? "—"}</p>
      <p className="text-[6px] opacity-70 leading-none mt-0.5">de 99</p>
    </div>
  );
}

/** Linha de Defesas Alvo: o que o adversário cede na métrica vs a projeção do time. */
function DvpRow({ dvp, adversario }: { dvp: Dvp; adversario: string }) {
  if (!dvp || dvp.indisponivel) {
    return (
      <div className="mx-3 mt-2 rounded-lg border border-dashed border-line bg-panel2 px-2 py-1.5 flex items-center justify-between gap-2">
        <span className="text-[8px] font-extrabold uppercase tracking-wide text-mut">Defesas Alvo · {adversario}</span>
        <span className="text-[9px] font-bold text-warn">{dvp?.nota || "Indisponível"}</span>
      </div>
    );
  }
  const favoravel = (dvp.deltaPct ?? 0) > 0;
  return (
    <div className="mx-3 mt-2 rounded-lg border border-line bg-panel2 px-2 py-1.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[8px] font-extrabold uppercase tracking-wide text-mut">Defesas Alvo · {adversario}</p>
        <p className="text-[10px] text-ink leading-tight">
          Cede <b className="tabular-nums">{String(dvp.media).replace(".", ",")}</b>/jogo
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className={`text-[12px] font-extrabold tabular-nums leading-tight ${favoravel ? "text-acc" : "text-danger"}`}>
          {dvp.deltaPct != null ? `${dvp.deltaPct > 0 ? "+" : ""}${String(dvp.deltaPct).replace(".", ",")}%` : "—"}
        </p>
        <p className="text-[7px] text-mut leading-none">{favoravel ? "cede acima da projeção" : "cede abaixo da projeção"}</p>
      </div>
    </div>
  );
}
