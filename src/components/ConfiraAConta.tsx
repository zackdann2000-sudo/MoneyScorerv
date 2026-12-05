"use client";

/**
 * "Confira a conta" — botão que abre a aritmética do pick linha por linha.
 *
 * Não calcula nada aqui: toda a matemática mora em `@/lib/contaDoPick` (puro e
 * testado em `contaDoPick.test.cjs`). Este componente só abre, fecha e pinta.
 *
 * Regra de produto: se a lib devolve `null` (odd inválida ou sem probabilidade),
 * o botão NÃO aparece. Melhor não ter conferência do que ter uma conferência
 * inventada.
 */
import { useId, useState } from "react";
import { Calculator, ChevronDown } from "lucide-react";
import { contaDoPick, leituraConta, type EntradaConta } from "@/lib/contaDoPick";

const COR_TOM: Record<"bom" | "medio" | "fraco", string> = {
  bom: "text-acc",
  medio: "text-warn",
  fraco: "text-mut",
};

export default function ConfiraAConta(props: EntradaConta) {
  const [aberto, setAberto] = useState(false);
  const painelId = useId();
  const conta = contaDoPick(props);

  // Sem conta conferível, o botão não existe. Nunca inventamos número.
  if (!conta) return null;

  const leitura = leituraConta(conta.evPct);

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-controls={painelId}
        className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5 text-[9px] font-bold text-mut transition-colors hover:border-acc/50 hover:text-acc"
      >
        <Calculator size={10} />
        Confira a conta
        <ChevronDown
          size={10}
          className={`transition-transform ${aberto ? "rotate-180" : ""}`}
        />
      </button>

      {aberto && (
        <div
          id={painelId}
          className="mt-1 rounded-lg border border-line bg-panel/80 px-2 py-1.5"
        >
          {/* A frase de uma linha: é ela que o usuário compara com o app do
              concorrente, onde esse número não existe. */}
          <p className="text-[9px] font-semibold leading-snug text-ink tabular-nums">
            {conta.resumo}
          </p>

          <ul className="mt-1 space-y-0.5">
            {conta.etapas.map((et) => (
              <li
                key={et.rotulo}
                className="flex flex-wrap items-baseline justify-between gap-x-2 text-[9px] leading-snug"
              >
                <span className={et.destaque ? "font-bold text-ink" : "text-mut"}>
                  {et.rotulo}
                </span>
                <span className="flex-1 text-right font-extrabold tabular-nums text-ink">
                  {et.valor}
                </span>
                <span className="w-full text-[8px] text-mut/80 tabular-nums">{et.conta}</span>
              </li>
            ))}
          </ul>

          <p className={`mt-1 text-[8px] font-semibold leading-snug ${COR_TOM[leitura.tom]}`}>
            {leitura.texto}
          </p>
          <p className="mt-0.5 text-[8px] leading-snug text-mut/80">
            EV positivo não é garantia de acerto. Sem odd da Pinnacle, a perna não tem EV — e a
            gente não inventa.
          </p>
        </div>
      )}
    </div>
  );
}
