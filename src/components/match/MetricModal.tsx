"use client";

/**
 * METRIC MODAL — o "Modal de Estatística Única" (padrão GreenScorer).
 *
 * Ao tocar em qualquer linha de métrica (ex.: escanteios, cartões, impedimentos)
 * abre este modal, que mostra os ÚLTIMOS N jogos do time naquela métrica com:
 *   • linha EDITÁVEL (input + slider);
 *   • comparativo "Feito vs Cedido" (média e nº de jogos);
 *   • % Acima / Abaixo da linha escolhida;
 *   • filtro rápido Todos / Casa / Fora;
 *   • grade jogo a jogo (verde quando bateu a linha).
 *
 * Componente puro de apresentação: TODOS os dados chegam por `props` (nada de
 * fetch aqui). A origem é o `lib/screener` (campos `valores`, `valoresCedidos`,
 * `emCasa`) e o histórico de cada time. Reaproveita o `Modal` de `ui.tsx`
 * (bottom-sheet mobile-first, com botão de fechar).
 */
import { useState } from "react";
import { Modal } from "@/components/ui";

export type MetricPoint = { v: number; casa: boolean };

export type MetricModalData = {
  /** Título da métrica (ex.: "Escanteios do time"). */
  titulo: string;
  /** Unidade opcional para o rótulo ("escanteios", "cartões", "gols"). */
  unidade?: string;
  /** Linha inicial sugerida (a do mercado). */
  linha: number;
  /** Passo do slider/input (0,5 para contagens; 1 para percentuais). */
  passo?: number;
  /** Série "feito" (o time produziu), na ordem em que veio do motor. */
  feito: MetricPoint[];
  /** Série "cedido" (o time sofreu), alinhada a `feito`; null = sem dado. */
  cedido?: (MetricPoint | null)[];
  fonte?: string;
};

type Mando = "todos" | "casa" | "fora";

const fmt = (v: number | null) =>
  v == null ? "—" : Number.isInteger(v) ? String(v) : v.toFixed(2).replace(".", ",");

/** Média e contagem de acertos acima da linha. */
function resumo(pontos: MetricPoint[], linha: number) {
  const n = pontos.length;
  const soma = pontos.reduce((s, p) => s + p.v, 0);
  const acima = pontos.filter((p) => p.v > linha).length;
  return {
    n,
    media: n ? soma / n : null,
    acima,
    pctAcima: n ? Math.round((acima / n) * 100) : null,
  };
}

export default function MetricModal({
  data,
  onClose,
}: {
  data: MetricModalData | null;
  onClose: () => void;
}) {
  // O pai remonta o componente (via `key`) quando a métrica muda, então o
  // estado inicial já nasce correto — sem setState dentro de efeito.
  const [linha, setLinha] = useState<number>(data?.linha ?? 2.5);
  const [mando, setMando] = useState<Mando>("todos");

  const pontos = data?.feito ?? [];
  const cedidosBrutos = data?.cedido ?? [];

  const passaMando = (p: MetricPoint) => mando === "todos" || (mando === "casa" ? p.casa : !p.casa);
  const feito = pontos.filter(passaMando);
  const cedido = cedidosBrutos.filter((p): p is MetricPoint => !!p && passaMando(p));

  const rf = resumo(feito, linha);
  const rc = resumo(cedido, linha);

  // Escala do slider: cobre o maior valor observado + 1, com piso confortável.
  const maior = Math.max(linha, data?.linha ?? 0, ...[...pontos, ...cedidosBrutos.filter((p): p is MetricPoint => !!p)].map((p) => p.v));
  const maxLinha = Math.max(10, Math.ceil(maior + 1));
  const step = data?.passo ?? 0.5;

  if (!data) return null;

  const unidade = data.unidade ? ` ${data.unidade}` : "";

  return (
    <Modal open onClose={onClose} title={data.titulo}>
      {/* Controle de linha */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[10px] font-extrabold uppercase tracking-wide text-mut">Linha</label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Diminuir linha"
              onClick={() => setLinha((v) => Math.max(0, +(v - step).toFixed(2)))}
              className="h-8 w-8 rounded-lg border border-line bg-panel2 text-lg font-black leading-none text-ink"
            >
              −
            </button>
            <input
              type="number"
              inputMode="decimal"
              value={linha}
              step={step}
              min={0}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 0) setLinha(n);
              }}
              className="h-8 w-16 rounded-lg border border-line bg-panel2 text-center font-display text-base font-extrabold text-acc tabular-nums"
            />
            <button
              type="button"
              aria-label="Aumentar linha"
              onClick={() => setLinha((v) => +(v + step).toFixed(2))}
              className="h-8 w-8 rounded-lg border border-line bg-panel2 text-lg font-black leading-none text-ink"
            >
              +
            </button>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={maxLinha}
          step={step}
          value={Math.min(linha, maxLinha)}
          onChange={(e) => setLinha(Number(e.target.value))}
          className="w-full accent-[var(--acc)]"
          aria-label="Selecionar linha"
        />

        {/* Filtro rápido de mando */}
        <div className="flex bg-panel2 border border-line rounded-full p-0.5">
          {(["todos", "casa", "fora"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMando(m)}
              className={`flex-1 px-2 py-1 rounded-full text-[11px] font-extrabold capitalize transition-colors ${
                mando === m ? "bg-acc text-black" : "text-mut"
              }`}
            >
              {m === "todos" ? "Todos" : m === "casa" ? "Casa" : "Fora"}
            </button>
          ))}
        </div>
      </section>

      {/* Feito vs Cedido */}
      <section className="grid grid-cols-2 gap-2 mt-3">
        <div className="rounded-xl border border-acc/40 bg-acc/10 p-2.5">
          <p className="text-[9px] font-extrabold uppercase tracking-wide text-acc">Feito</p>
          <p className="font-display text-xl font-extrabold text-ink tabular-nums">{fmt(rf.media)}</p>
          <p className="text-[9px] text-mut">média por jogo · {rf.n} jogo(s)</p>
          <p className="mt-1 text-[11px] font-bold text-ink">
            <span className="text-acc">{rf.pctAcima == null ? "—" : `${rf.pctAcima}%`}</span> acima de {fmt(linha)}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-panel2 p-2.5">
          <p className="text-[9px] font-extrabold uppercase tracking-wide text-mut">Cedido</p>
          <p className="font-display text-xl font-extrabold text-ink tabular-nums">{rc.n ? fmt(rc.media) : "—"}</p>
          <p className="text-[9px] text-mut">{rc.n ? `média por jogo · ${rc.n} jogo(s)` : "sem dado de cedido"}</p>
          <p className="mt-1 text-[11px] font-bold text-ink">
            {rc.n ? (
              <>
                <span className="text-warn">{rc.pctAcima}%</span> acima de {fmt(linha)}
              </>
            ) : (
              <span className="text-mut">—</span>
            )}
          </p>
        </div>
      </section>

      {/* % Acima / Abaixo da linha (feito) */}
      {rf.pctAcima != null && (
        <section className="mt-3">
          <div className="flex h-3 w-full overflow-hidden rounded-full border border-line bg-panel2">
            <span className="bg-acc" style={{ width: `${rf.pctAcima}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-bold">
            <span className="text-acc">▲ {rf.pctAcima}% acima de {fmt(linha)}{unidade}</span>
            <span className="text-mut">▼ {100 - rf.pctAcima}% abaixo</span>
          </div>
        </section>
      )}

      {/* Grade jogo a jogo — feito */}
      <section className="mt-3">
        <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-1">
          Jogo a jogo — feito {mando !== "todos" ? `(${mando})` : ""}
        </p>
        {feito.length === 0 ? (
          <p className="text-[11px] text-mut py-1">Sem jogos neste filtro.</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {feito.map((p, i) => {
              const bateu = p.v > linha;
              return (
                <span
                  key={i}
                  title={`${fmt(p.v)} ${unidade} · ${p.casa ? "casa" : "fora"} · ${bateu ? "bateu" : "não bateu"} a linha`}
                  className={`min-w-7 rounded-md px-1 py-0.5 text-center text-[10px] font-extrabold tabular-nums ${
                    bateu ? "bg-acc text-black" : "bg-panel2 text-mut border border-line"
                  }`}
                >
                  {fmt(p.v)}
                  <span className="ml-0.5 text-[7px] opacity-70">{p.casa ? "C" : "F"}</span>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Grade jogo a jogo — cedido (só quando o mercado define) */}
      {cedido.length > 0 && (
        <section className="mt-2.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-mut mb-1">Jogo a jogo — cedido</p>
          <div className="flex flex-wrap gap-1">
            {cedido.map((p, i) => {
              const bateu = p.v > linha;
              return (
                <span
                  key={i}
                  title={`${fmt(p.v)} ${unidade} cedidos · ${p.casa ? "casa" : "fora"}`}
                  className={`min-w-7 rounded-md px-1 py-0.5 text-center text-[10px] font-extrabold tabular-nums ${
                    bateu ? "bg-warn/25 text-warn border border-warn/40" : "bg-panel2 text-mut border border-line"
                  }`}
                >
                  {fmt(p.v)}
                </span>
              );
            })}
          </div>
        </section>
      )}

      <p className="mt-3 text-[9px] leading-snug text-mut">
        Frequência observada nos últimos jogos{data.fonte ? ` · fonte: ${data.fonte}` : ""}. Não é probabilidade do
        próximo jogo — dado ausente nunca entra como zero.
      </p>
    </Modal>
  );
}
