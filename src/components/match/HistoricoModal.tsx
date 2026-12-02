"use client";
import { useState } from "react";
import { X, Minus, Plus, ArrowLeftRight } from "lucide-react";

/** Um jogo do histórico com o que o time fez e o que cedeu (opp.* na partida). */
export type JogoMetrica = {
  data: string;
  adv: string;
  /** true = time analisado jogou em casa. */
  casa: boolean;
  feito: number;
  cedido: number | null;
};

type Local = "geral" | "casa" | "fora";

const LOCAIS: { id: Local; rotulo: string }[] = [
  { id: "geral", rotulo: "Geral" },
  { id: "casa", rotulo: "Casa" },
  { id: "fora", rotulo: "Fora" },
];

const fmtVal = (v: number | null) => (v == null ? "—" : String(v).replace(".", ","));
const fmtData = (iso: string) => {
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
};

/**
 * Modal "Últimos 10 jogos" por métrica (estilo GreenScorer):
 *  • linha editável em passos de 0,5;
 *  • filtro Geral / Casa / Fora;
 *  • gráfico de barras (feito) com a linha tracejada;
 *  • bloco Feito × Cedido: o que o time produziu vs o que o adversário produziu,
 *    jogo a jogo, usando os `opp.*` que já coletamos (nunca inventa: `—` quando falta).
 *
 * Presentacional e local — não faz fetch. O pai remonta com `key` para reiniciar
 * a linha quando muda o mercado/lado.
 *
 * (Não confundir com `MetricModal.tsx`, que é o modal de estatísticas do
 * `StatsJogoTab` — este aqui é o "histórico + feito × cedido" do Best Line.)
 */
export default function HistoricoModal({
  open,
  onClose,
  titulo,
  unidade,
  linhaInicial,
  jogos,
}: {
  open: boolean;
  onClose: () => void;
  titulo: string;
  unidade: string;
  linhaInicial: number;
  jogos: JogoMetrica[];
}) {
  const [linha, setLinha] = useState(() => (Number.isFinite(linhaInicial) ? linhaInicial : 0.5));
  const [local, setLocal] = useState<Local>("geral");

  if (!open) return null;

  const filtrados = (jogos ?? []).filter((j) => (local === "geral" ? true : local === "casa" ? j.casa : !j.casa));
  const mediaFeito = filtrados.length ? filtrados.reduce((s, j) => s + j.feito, 0) / filtrados.length : null;
  const cedidos = filtrados.map((j) => j.cedido).filter((v): v is number => v != null);
  const mediaCedido = cedidos.length ? cedidos.reduce((s, v) => s + v, 0) / cedidos.length : null;

  const acertos = filtrados.filter((j) => j.feito > linha).length;
  const maxValor = Math.max(...filtrados.map((j) => j.feito), linha, 1);
  const escala = maxValor + 1;
  const linhaPct = (linha / escala) * 100;

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4" onClick={onClose}>
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-line bg-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-panel px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-acc">Últimos {filtrados.length} jogos</p>
            <p className="text-[12px] font-bold truncate">{titulo}</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="p-1.5 rounded-lg bg-panel2 border border-line text-mut">
            <X size={15} />
          </button>
        </div>

        <div className="p-3 space-y-3">
          {/* Linha editável + local */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-lg border border-line bg-panel2 overflow-hidden">
              <button onClick={() => setLinha((l) => Math.max(0, +(l - 0.5).toFixed(1)))} className="px-2 py-1.5 text-mut" aria-label="Menos 0,5"><Minus size={13} /></button>
              <span className="px-2 text-[12px] font-extrabold tabular-nums min-w-[64px] text-center">
                {fmtVal(linha)} {unidade}
              </span>
              <button onClick={() => setLinha((l) => +(l + 0.5).toFixed(1))} className="px-2 py-1.5 text-mut" aria-label="Mais 0,5"><Plus size={13} /></button>
            </div>
            <div className="ml-auto flex rounded-full border border-line overflow-hidden">
              {LOCAIS.map((l) => (
                <button key={l.id} onClick={() => setLocal(l.id)}
                  className={`px-2.5 py-1 text-[10px] font-extrabold ${local === l.id ? "bg-acc text-black" : "bg-panel2 text-mut"}`}>
                  {l.rotulo}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[10px] text-mut flex-wrap">
            <span>Bateu <b className="text-acc">{acertos}/{filtrados.length}</b></span>
            <span>Média feito <b className="text-ink">{fmtVal(mediaFeito == null ? null : +mediaFeito.toFixed(1))}</b></span>
            <span>Cedeu <b className="text-ink">{fmtVal(mediaCedido == null ? null : +mediaCedido.toFixed(1))}</b></span>
          </div>

          {/* Gráfico de barras (feito) com linha tracejada */}
          <div className="relative h-28 rounded-lg bg-panel2/60 border border-line/60">
            <div className="absolute left-1 right-1 flex items-center" style={{ bottom: `${linhaPct}%` }}>
              <div className="flex-1 border-t border-dashed border-acc2/80" />
              <span className="ml-1 text-[8px] font-extrabold text-acc2 tabular-nums">Over {fmtVal(linha)}</span>
            </div>
            <div className="absolute inset-0 flex items-end gap-1 px-1">
              {filtrados.map((j, i) => {
                const h = Math.max(4, (j.feito / escala) * 100);
                const hit = j.feito > linha;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${fmtData(j.data)} vs ${j.adv}: ${j.feito}`}>
                    <div className={`w-full rounded-t ${hit ? "bg-acc" : "bg-line"}`} style={{ height: `${h}%`, boxShadow: hit ? "0 0 8px rgba(31,191,117,0.55)" : undefined }} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex justify-between text-[8px] text-mut">
            <span>mais antigo</span>
            <span>mais recente</span>
          </div>

          {/* Feito × Cedido */}
          <div className="rounded-xl border border-line bg-panel2/40 overflow-hidden">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-line">
              <ArrowLeftRight size={12} className="text-acc" />
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-mut">Feito × Cedido</span>
              <span className="ml-auto text-[8px] text-mut">verde = lado maior</span>
            </div>
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 px-2.5 py-1 text-[8px] font-extrabold uppercase text-mut border-b border-line/60">
              <span>Jogo</span><span className="text-right w-9">Feito</span><span className="text-right w-9">Cedido</span><span className="text-right w-10">Local</span>
            </div>
            {filtrados.length === 0 && <p className="px-2.5 py-3 text-[10px] text-mut">Sem jogos neste filtro.</p>}
            {[...filtrados].reverse().map((j, i) => {
              const ced = j.cedido;
              const feitoMaior = ced == null || j.feito >= ced;
              return (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 items-center px-2.5 py-1 text-[10px] border-b border-line/30 last:border-0">
                  <span className="truncate text-mut">{fmtData(j.data)} · {j.adv}</span>
                  <span className={`text-right w-9 tabular-nums font-bold ${feitoMaior ? "text-acc" : "text-ink"}`}>{j.feito}</span>
                  <span className={`text-right w-9 tabular-nums font-bold ${ced == null ? "text-warn" : !feitoMaior ? "text-acc" : "text-ink"}`}>{ced == null ? "—" : ced}</span>
                  <span className="text-right w-10 text-[9px] text-mut">{j.casa ? "casa" : "fora"}</span>
                </div>
              );
            })}
          </div>

          <p className="text-[8px] text-mut/80 leading-snug">
            Números reais dos últimos jogos na ESPN. “Cedido” = o que o adversário produziu naquele jogo; “—” quando a fonte não publicou. Não é promessa de acerto.
          </p>
        </div>
      </div>
    </div>
  );
}
