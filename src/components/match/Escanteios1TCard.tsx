"use client";

import { Flag, Zap } from "lucide-react";
import type { ResultadoEscanteios } from "@/lib/escanteiosRapidos";
import { MIN_AMOSTRA_ESCANTEIOS, rotuloOver } from "@/lib/escanteiosRapidos";
import { AnelPorcentagem, BolinhasSerie } from "./AnelPorcentagem";

interface Escanteios1TCardProps {
  teamName: string;
  lado: "casa" | "fora";
  resultado: ResultadoEscanteios | null;
  /** Meta de escanteios no 1º tempo (6 ⇒ linha "Over 5.5"). */
  meta: number;
}

/** Abaixo disto o número existe, mas não vira selo de destaque. */
const CORTE_FORTE = 60;

/**
 * Card "Escanteios 1º Tempo" — quantas vezes a linha Over 5.5 (6+ escanteios
 * antes do intervalo) bateu nos últimos jogos do time.
 *
 * Mesmo desenho do Padrão Consistente de propósito: um card, um número, a
 * amostra ao lado. Base: `match_halves_cache` (cron Bzzoiro). Jogo sem cache
 * fica fora do denominador — nunca entra como zero.
 */
export function Escanteios1TCard({ teamName, lado, resultado, meta }: Escanteios1TCardProps) {
  const corTime = lado === "casa" ? "text-home" : "text-away";
  const linha = rotuloOver(meta);
  /* Sem porcentagem (amostra curta) ou jogo nenhum com 1º tempo: sem número. */
  const pct = resultado?.porcentagem ?? null;
  const temNumero = pct != null;
  const forte = temNumero && pct >= CORTE_FORTE;

  return (
    <article className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3 space-y-2.5">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[8.5px] font-black uppercase tracking-wide ${
              forte ? "border-acc/35 bg-acc/15 text-acc" : "border-line bg-panel2 text-mut"
            }`}
          >
            {forte ? <Flag size={9} /> : <Zap size={9} />}
            Escanteios 1ºT
          </span>
          <span className={`truncate text-[11px] font-extrabold ${corTime}`}>{teamName}</span>
        </div>
        {resultado && resultado.total > 0 && (
          <span className="shrink-0 rounded-full border border-line bg-panel2 px-2 py-0.5 text-[9px] font-bold text-mut tabular-nums">
            Últimos {resultado.total}
          </span>
        )}
      </div>

      {temNumero && resultado ? (
        <>
          <div className="flex items-center gap-3">
            <AnelPorcentagem porcentagem={pct} ouro={forte} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[13.5px] font-extrabold leading-snug text-ink">
                {linha} escanteios no 1º tempo
              </p>
              <p className="text-[10px] font-bold text-mut tabular-nums">
                <b className="text-ink">{resultado.acertos}</b> de{" "}
                <b className="text-ink">{resultado.total}</b> jogos
                {resultado.media != null && (
                  <>
                    {" · "}média <b className="text-acc2">{String(resultado.media).replace(".", ",")}</b>{" "}
                    no 1ºT
                  </>
                )}
              </p>
              <BolinhasSerie serie={resultado.serie} />
            </div>
          </div>

          <p className="text-[10px] leading-relaxed text-mut">{resultado.descricao}</p>
        </>
      ) : (
        <div className="rounded-xl border border-line bg-panel2/60 p-3 text-center">
          {/* Duas razões diferentes, dois avisos diferentes: `total > 0` quer
              dizer que o cache PEGOU estes jogos, mas a amostra não chega ao
              mínimo para publicar porcentagem. Dizer “o cron não cobriu” com
              dado na mão seria mentir sobre a base. */}
          <p className="text-[10.5px] font-bold text-mut">
            {resultado && resultado.total > 0 ? (
              <>
                Amostra curta: só <b className="text-ink">{resultado.total}</b> de{" "}
                {MIN_AMOSTRA_ESCANTEIOS} jogos com dado de 1º tempo — sem
                porcentagem até fechar a base.
              </>
            ) : (
              <>
                Sem base de 1º tempo para este time — o cache do cron ainda não cobriu
                estes jogos.
              </>
            )}
          </p>
        </div>
      )}
    </article>
  );
}
