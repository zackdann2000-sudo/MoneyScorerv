"use client";

import { Sparkles, Zap } from "lucide-react";
import type { EscopoPadrao, PadraoConsistente } from "@/lib/padraoConsistente";

interface PadraoConsistenteCardProps {
  teamName: string;
  lado: "casa" | "fora";
  padrao: PadraoConsistente | null;
}

const TAMANHO_ANEL = 58;
const TRACO_ANEL = 5;
const RAIO_ANEL = (TAMANHO_ANEL - TRACO_ANEL) / 2;
const CIRCUNFERENCIA = 2 * Math.PI * RAIO_ANEL;

function rotuloEscopo(escopo: EscopoPadrao, total: number): string {
  if (escopo === "casa") return `Em casa · L${total}`;
  if (escopo === "fora") return `Fora · L${total}`;
  return `Últimos ${total}`;
}

function fmtMediaBR(v: number): string {
  return v.toFixed(1).replace(".", ",");
}

/** Anel de progresso SVG em verde neon (`--acc`) com porcentagem centralizada. */
function AnelPorcentagem({ porcentagem }: { porcentagem: number }) {
  const clamp = Math.max(0, Math.min(100, porcentagem));
  const offset = CIRCUNFERENCIA * (1 - clamp / 100);

  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: TAMANHO_ANEL, height: TAMANHO_ANEL }}>
      <svg
        width={TAMANHO_ANEL}
        height={TAMANHO_ANEL}
        viewBox={`0 0 ${TAMANHO_ANEL} ${TAMANHO_ANEL}`}
        className="-rotate-90"
        aria-hidden
      >
        <circle
          cx={TAMANHO_ANEL / 2}
          cy={TAMANHO_ANEL / 2}
          r={RAIO_ANEL}
          fill="none"
          stroke="var(--line)"
          strokeWidth={TRACO_ANEL}
        />
        <circle
          cx={TAMANHO_ANEL / 2}
          cy={TAMANHO_ANEL / 2}
          r={RAIO_ANEL}
          fill="none"
          stroke="var(--acc)"
          strokeWidth={TRACO_ANEL}
          strokeLinecap="round"
          strokeDasharray={CIRCUNFERENCIA}
          strokeDashoffset={offset}
          style={{ filter: "drop-shadow(0 0 6px rgba(31, 191, 117, 0.55))" }}
        />
      </svg>
      <span className="absolute font-display text-[15px] font-black tabular-nums leading-none text-acc">
        {clamp}%
      </span>
    </div>
  );
}

/** Bolinhas cronológicas (antigo → recente): verde = bateu, cinza = não bateu. */
function BolinhasSerie({ serie }: { serie: readonly (0 | 1)[] }) {
  return (
    <div className="flex flex-wrap items-center gap-[3px]" aria-label={`Sequência de ${serie.length} jogos`}>
      {serie.map((hit, i) => (
        <span
          key={i}
          title={`${i + 1}º mais antigo: ${hit ? "bateu" : "não bateu"}`}
          className={`h-1.5 w-1.5 rounded-full ${hit ? "bg-acc" : "bg-line"}`}
          style={hit ? { boxShadow: "0 0 4px rgba(31, 191, 117, 0.45)" } : undefined}
        />
      ))}
    </div>
  );
}

/**
 * Card "Padrão Consistente" — destaca a estatística que mais se repete nos
 * últimos 10–20 jogos do time com porcentagem em destaque e descrição contextual.
 */
export function PadraoConsistenteCard({ teamName, lado, padrao }: PadraoConsistenteCardProps) {
  const corTime = lado === "casa" ? "text-home" : "text-away";

  return (
    <article className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3 space-y-2.5">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-acc/35 bg-acc/15 px-2 py-0.5 text-[8.5px] font-black uppercase tracking-wide text-acc">
            <Zap size={9} /> Padrão Consistente
          </span>
          <span className={`truncate text-[11px] font-extrabold ${corTime}`}>{teamName}</span>
        </div>
        {padrao && (
          <span className="shrink-0 rounded-full border border-line bg-panel2 px-2 py-0.5 text-[9px] font-bold text-mut tabular-nums">
            {rotuloEscopo(padrao.escopo, padrao.total)}
          </span>
        )}
      </div>

      {padrao ? (
        <>
          {/* Corpo principal: anel neon + título + amostra + bolinhas */}
          <div className="flex items-center gap-3">
            <AnelPorcentagem porcentagem={padrao.porcentagem} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[12.5px] font-extrabold leading-snug text-ink">{padrao.titulo}</p>
              <p className="text-[10px] font-bold text-mut tabular-nums">
                <b className="text-ink">{padrao.acertos}</b> de <b className="text-ink">{padrao.total}</b> jogos
                {padrao.media != null && padrao.unidade && (
                  <>
                    {" · "}média <b className="text-acc2">{fmtMediaBR(padrao.media)}</b> {padrao.unidade}
                  </>
                )}
              </p>
              <BolinhasSerie serie={padrao.serie} />
            </div>
          </div>

          {/* Espaço reservado para a Descrição do Padrão (determinística por enquanto) */}
          <div className="rounded-xl border border-line bg-panel2/80 p-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wide text-mut">
                <Sparkles size={9} className="text-acc" /> Descrição do Padrão
              </span>
              <span className="text-[8.5px] font-bold text-mut-dim">Resumo automático</span>
            </div>
            <p className="text-[10.5px] leading-relaxed text-ink/90">{padrao.descricaoBase}</p>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-line bg-panel2/60 p-3 text-center">
          <p className="text-[10.5px] font-bold text-mut">
            Sem padrão consistente com amostra mínima nos últimos jogos.
          </p>
        </div>
      )}
    </article>
  );
}
