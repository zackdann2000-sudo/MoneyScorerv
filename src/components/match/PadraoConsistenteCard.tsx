"use client";

import { Flame, Zap } from "lucide-react";
import type { EscopoPadrao, PadraoConsistente } from "@/lib/padraoConsistente";
import { AnelPorcentagem, BolinhasSerie } from "./AnelPorcentagem";

interface PadraoConsistenteCardProps {
  teamName: string;
  lado: "casa" | "fora";
  padrao: PadraoConsistente | null;
}

function rotuloEscopo(escopo: EscopoPadrao, total: number): string {
  if (escopo === "casa") return `Em casa · L${total}`;
  if (escopo === "fora") return `Fora · L${total}`;
  return `Últimos ${total}`;
}

function fmtMediaBR(v: number): string {
  return v.toFixed(1).replace(".", ",");
}

/**
 * Card "Padrão Consistente" — UM padrão por time, o Top 1.
 *
 * O produto não quer lista de opções medianas: se o time tem um padrão de ouro
 * (>= 80%), é ele e mais nada. O selo muda para "melhor disponível" quando o
 * único padrão passa de 70% mas não chega a 80% — o card é honesto sobre isso.
 */
export function PadraoConsistenteCard({ teamName, lado, padrao }: PadraoConsistenteCardProps) {
  const corTime = lado === "casa" ? "text-home" : "text-away";
  const ouro = padrao?.nivel === "ouro";

  return (
    <article className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3 space-y-2.5">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[8.5px] font-black uppercase tracking-wide ${
              ouro
                ? "border-acc/35 bg-acc/15 text-acc"
                : "border-line bg-panel2 text-mut"
            }`}
          >
            {ouro ? <Flame size={9} /> : <Zap size={9} />}
            {padrao && !ouro ? "Melhor disponível" : "Padrão de Ouro"}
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
          {/* A única informação forte: anel + título */}
          <div className="flex items-center gap-3">
            <AnelPorcentagem porcentagem={padrao.porcentagem} ouro={ouro} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[13.5px] font-extrabold leading-snug text-ink">{padrao.titulo}</p>
              <p className="text-[10px] font-bold text-mut tabular-nums">
                <b className="text-ink">{padrao.acertos}</b> de{" "}
                <b className="text-ink">{padrao.total}</b> jogos
                {padrao.media != null && padrao.unidade && (
                  <>
                    {" · "}média <b className="text-acc2">{fmtMediaBR(padrao.media)}</b>{" "}
                    {padrao.unidade}
                  </>
                )}
              </p>
              <BolinhasSerie serie={padrao.serie} />
            </div>
          </div>

          {/* Uma linha de contexto — sem bloco de texto concorrendo com o número */}
          <p className="text-[10px] leading-relaxed text-mut">{padrao.descricaoBase}</p>
        </>
      ) : (
        <div className="rounded-xl border border-line bg-panel2/60 p-3 text-center">
          <p className="text-[10.5px] font-bold text-mut">
            Sem padrão de 70%+ com amostra mínima nos últimos jogos.
          </p>
        </div>
      )}
    </article>
  );
}
