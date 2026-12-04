"use client";

import { AlertTriangle } from "lucide-react";
import type { AlertaEscalacao } from "@/lib/alertaEscalacao";

/**
 * Selo "Alerta de Escalação" — o aviso que o placar do concorrente dava e o
 * nosso modelo não dava.
 *
 * Regras desta tela (as mesmas do módulo puro que a alimenta):
 *  1. Sem alerta, o componente não desenha nada. Nem borda, nem placeholder.
 *  2. O selo é fato do fornecedor (XI publicado sem o jogador), não previsão.
 *     Por isso a linha de fonte fica sempre visível.
 *  3. Jogador no banco não é escrito como "fora": o texto vem pronto do
 *     `alertaEscalacao.ts`, já com a situação correta.
 */
export default function AlertaEscalacaoSelo({ alertas }: { alertas: AlertaEscalacao[] }) {
  if (!alertas?.length) return null;
  const [principal, ...outros] = alertas;

  return (
    <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3">
      <div className="flex items-start gap-2">
        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warn" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-[11px] font-extrabold text-warn leading-snug">{principal.texto}</p>
            {principal.gravidade === "alta" && (
              <span className="rounded border border-warn/50 bg-warn/15 px-1 py-0.5 text-[8px] font-extrabold uppercase tracking-wide text-warn">
                risco alto
              </span>
            )}
            <span className="rounded border border-line px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-mut">
              {principal.lado === "casa" ? "mandante" : "visitante"}
            </span>
          </div>

          <p className="mt-0.5 text-[10px] leading-snug text-mut">{principal.detalhe}</p>

          {outros.length > 0 && (
            <p className="mt-1 text-[10px] leading-snug text-mut">
              <span className="font-bold text-warn">+{outros.length}</span>{" "}
              {outros.length === 1 ? "outro desfalque" : "outros desfalques"}:{" "}
              {outros.map((a) => a.jogador).join(", ")}
            </p>
          )}

          <p className="mt-1.5 border-t border-warn/25 pt-1 text-[9px] leading-snug text-mut">
            Base: XI confirmado do Hub — o jogador não está entre os titulares. Sem escalação publicada, não há selo.
          </p>
        </div>
      </div>
    </div>
  );
}
