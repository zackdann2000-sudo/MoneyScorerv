"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Formato de exibição de odds: Decimal (1.91) ou Americana (+150 / -110).
 *
 * Guardado no `localStorage` (chave `gs_odds_format`) para a escolha sobreviver
 * à navegação. A conversão é só de APRESENTAÇÃO — o valor interno das odds
 * continua decimal em todo o app; nenhuma conta usa o número americano.
 *
 * Fica em contexto próprio (como o BetSlip) para não vazar estado de UI para o
 * AppContext, que carrega auth/tema/favoritos.
 */

export type OddsFormato = "decimal" | "americana";

const KEY = "gs_odds_format";

/** Converte uma odd decimal para a string no formato escolhido. */
export function fmtOdd(odd: number | null | undefined, formato: OddsFormato = "decimal"): string {
  if (odd == null || !Number.isFinite(odd) || odd <= 1) return "—";
  if (formato === "decimal") return odd.toFixed(2);
  // Americana: favorito (odd < 2) é negativo, azarão (odd ≥ 2) é positivo.
  const v = odd >= 2 ? Math.round((odd - 1) * 100) : -Math.round(100 / (odd - 1));
  return v > 0 ? `+${v}` : `${v}`;
}

type OddsCtx = {
  formato: OddsFormato;
  setFormato: (f: OddsFormato) => void;
  alternar: () => void;
  fmt: (odd: number | null | undefined) => string;
};

const Ctx = createContext<OddsCtx | null>(null);

/** Fallback fora do Provider (ex.: testes/SSR parcial): decimal, sem persistência. */
const FALLBACK: OddsCtx = {
  formato: "decimal",
  setFormato: () => {},
  alternar: () => {},
  fmt: (odd) => fmtOdd(odd, "decimal"),
};

function lerSalvo(): OddsFormato {
  try {
    return localStorage.getItem(KEY) === "americana" ? "americana" : "decimal";
  } catch {
    return "decimal";
  }
}

export function OddsFormatProvider({ children }: { children: ReactNode }) {
  const [formato, setFormatoState] = useState<OddsFormato>(() => (typeof window === "undefined" ? "decimal" : lerSalvo()));

  const setFormato = useCallback((f: OddsFormato) => {
    setFormatoState(f);
    try {
      localStorage.setItem(KEY, f);
    } catch {
      /* storage indisponível — mantém só em memória */
    }
  }, []);

  const alternar = useCallback(() => {
    setFormatoState((atual) => {
      const proximo: OddsFormato = atual === "decimal" ? "americana" : "decimal";
      try {
        localStorage.setItem(KEY, proximo);
      } catch {
        /* ignora */
      }
      return proximo;
    });
  }, []);

  const value = useMemo<OddsCtx>(
    () => ({ formato, setFormato, alternar, fmt: (odd) => fmtOdd(odd, formato) }),
    [formato, setFormato, alternar],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOddsFormat(): OddsCtx {
  return useContext(Ctx) ?? FALLBACK;
}

/** Toggle compacto Decimal / Americana (presentacional). */
export function OddsToggle({ className = "" }: { className?: string }) {
  const { formato, setFormato } = useOddsFormat();
  return (
    <div className={`inline-flex rounded-full border border-line overflow-hidden ${className}`} role="group" aria-label="Formato das odds">
      {(["decimal", "americana"] as OddsFormato[]).map((f) => (
        <button
          key={f}
          type="button"
          onClick={() => setFormato(f)}
          aria-pressed={formato === f}
          className={`px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${formato === f ? "bg-acc text-black" : "bg-panel2 text-mut"}`}
        >
          {f === "decimal" ? "Dec" : "EUA"}
        </button>
      ))}
    </div>
  );
}
