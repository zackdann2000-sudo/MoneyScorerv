"use client";

/**
 * Anel de progresso compartilhado pelos cards da aba Tendências
 * (Padrão Consistente e Escanteios 1º Tempo).
 *
 * Um só componente para os dois: o produto tem um jeito de mostrar
 * porcentagem e não deve ganhar um segundo. `ouro` acende em verde neon;
 * fora dele o traço usa o âmbar e perde o glow — o card não vende força
 * que o número não tem.
 */

const TAMANHO = 62;
const TRACO = 5;
const RAIO = (TAMANHO - TRACO) / 2;
const CIRCUNFERENCIA = 2 * Math.PI * RAIO;

export function AnelPorcentagem({
  porcentagem,
  ouro = true,
  tamanho = TAMANHO,
}: {
  porcentagem: number;
  ouro?: boolean;
  tamanho?: number;
}) {
  const clamp = Math.max(0, Math.min(100, porcentagem));
  const offset = CIRCUNFERENCIA * (1 - clamp / 100);

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: tamanho, height: tamanho }}
    >
      <svg width={tamanho} height={tamanho} viewBox="0 0 62 62" className="-rotate-90" aria-hidden>
        <circle cx="31" cy="31" r={RAIO} fill="none" stroke="var(--line)" strokeWidth={TRACO} />
        <circle
          cx="31"
          cy="31"
          r={RAIO}
          fill="none"
          stroke={ouro ? "var(--acc)" : "var(--acc2)"}
          strokeWidth={TRACO}
          strokeLinecap="round"
          strokeDasharray={CIRCUNFERENCIA}
          strokeDashoffset={offset}
          style={ouro ? { filter: "drop-shadow(0 0 6px rgba(31, 191, 117, 0.55))" } : undefined}
        />
      </svg>
      <span
        className={`absolute font-display text-[17px] font-black tabular-nums leading-none ${
          ouro ? "text-acc" : "text-acc2"
        }`}
      >
        {clamp}%
      </span>
    </div>
  );
}

/** Bolinhas cronológicas (antigo → recente): verde = bateu, cinza = não bateu. */
export function BolinhasSerie({ serie }: { serie: readonly (0 | 1)[] }) {
  return (
    <div
      className="flex flex-wrap items-center gap-[3px]"
      aria-label={`Sequência de ${serie.length} jogos`}
    >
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
