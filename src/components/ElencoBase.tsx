"use client";
import type { ElencoBase } from "@/lib/fallbackPlayers";

/**
 * Exibição do "elenco base" (fallback) — usado quando a API não publicou a
 * escalação da partida.
 *
 * Regra de honestidade: isto NÃO é escalação. São os 20 nomes do arquivo
 * Boleiros v6, agrupados por posição, sem formação e sem ordem de campo. Por
 * isso nunca vira campo tático: vira lista com selo e asterisco.
 *
 * O asterisco marca quem a fonte original não confirmou (`verified=false`,
 * 1.069 dos 15.200) — o aviso precisa sobreviver até a tela.
 */

const ROTULO: Record<string, string> = { GOL: "Goleiros", ZAG: "Defensores", MEI: "Meias", ATA: "Atacantes" };

export function SeloElencoBase({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-warn/15 text-warn border border-warn/30 ${className}`}
      title="Elenco da base auxiliar — não é a escalação oficial da API"
    >
      <span aria-hidden>✱</span> Elenco base
    </span>
  );
}

export default function ElencoBaseCard({
  elenco,
  nomeTime,
  compact,
}: {
  elenco: ElencoBase;
  nomeTime?: string;
  compact?: boolean;
}) {
  const time = nomeTime || elenco.teamName;
  return (
    <div className="bg-panel border border-line rounded-2xl p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[11px] font-bold truncate">{time}</p>
        <SeloElencoBase />
      </div>

      <div className={compact ? "space-y-1" : "space-y-1.5"}>
        {elenco.grupos.map((g) => (
          <div key={g.posicao} className="flex gap-2">
            <span className="text-[9px] font-extrabold text-mut uppercase w-14 shrink-0 pt-0.5">{ROTULO[g.posicao] || g.posicao}</span>
            <p className="text-[10px] leading-relaxed text-ink/90">
              {g.jogadores.map((j, i) => (
                <span key={`${g.posicao}-${j.name}-${i}`}>
                  {i > 0 && <span className="text-mut"> · </span>}
                  {j.name}
                  {j.naoVerificado && (
                    <span className="text-warn font-bold" title="Não confirmado na fonte original">*</span>
                  )}
                </span>
              ))}
            </p>
          </div>
        ))}
      </div>

      <p className="text-[9px] text-mut mt-2">
        {elenco.total} nomes · não é a escalação oficial
        {elenco.naoVerificados > 0 ? ` · ${elenco.naoVerificados} não confirmado(s) (*)` : ""}
      </p>
    </div>
  );
}
