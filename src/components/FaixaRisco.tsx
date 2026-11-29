/**
 * Etiquetas visuais do Value Bet: FAIXA DE RISCO, ODD JUSTA (de-vig),
 * nota TRUST x/10 e o selo de acertos recentes.
 *
 * Presentacional puro — serve em Server e Client Component. Cores fixas por
 * faixa (pedido do produto):
 *   🛡️ Favorito → azul
 *   ⚖️ Valor    → verde neon
 *   💣 Bomba    → laranja/vermelho
 *
 * Nenhum número é inventado aqui: sem `oddJusta` o componente não mostra nada.
 */
import { faixaRisco, type FaixaRisco } from "@/lib/valueBet";
type Visual = { emoji: string; label: string; classe: string; dica: string };

const VISUAL: Record<FaixaRisco, Visual> = {
  favorito: {
    emoji: "🛡️",
    label: "Favorito",
    classe: "border-sky-400/50 bg-sky-400/15 text-sky-300",
    dica: "Faixa Favorito: odd ≥ 1.25 e probabilidade do modelo acima de 55%. O pick de maior confiança.",
  },
  valor: {
    emoji: "⚖️",
    label: "Valor",
    classe: "border-acc/60 bg-acc/15 text-acc",
    dica: "Faixa Valor: odd entre 1.75 e 2.90 — onde o modelo costuma se descolar mais do preço da casa.",
  },
  bomba: {
    emoji: "💣",
    label: "Bomba",
    classe: "border-orange-400/60 bg-orange-500/15 text-orange-300",
    dica: "Faixa Bomba: odd acima de 2.90 com probabilidade do modelo acima de 25%. A mais arriscada — e a que mais erra.",
  },
};

/** Cor da nota TRUST: verde > 8 · amarelo 6–8 · cinza < 6. */
export function trustCor(nota: number): string {
  if (nota > 8) return "text-acc border-acc/50 bg-acc/10";
  if (nota >= 6) return "text-warn border-warn/50 bg-warn/10";
  return "text-mut border-line bg-panel2";
}

/**
 * Converte a nota TRUST (0–10) em estrelas de 1 a 5 para leitura rápida.
 * Cortes: ≥8 → 5 · 7–7,9 → 4 · 6–6,9 → 3 · 4–5,9 → 2 · <4 → 1.
 * Sem nota (null/undefined) devolve `null` — a UI nunca inventa confiança.
 */
export function estrelasDoTrust(nota: number | null | undefined): number | null {
  if (nota == null || !Number.isFinite(nota)) return null;
  if (nota >= 8) return 5;
  if (nota >= 7) return 4;
  if (nota >= 6) return 3;
  if (nota >= 4) return 2;
  return 1;
}

const ESTRELA_DICA: Record<number, string> = {
  5: "TRUST 8,0+ — confiança máxima",
  4: "TRUST 7,0–7,9 — confiança alta",
  3: "TRUST 6,0–6,9 — confiança boa",
  2: "TRUST 4,0–5,9 — confiança moderada",
  1: "TRUST abaixo de 4,0 — confiança baixa",
};

function EstrelaSVG({ cheia }: { cheia: boolean }) {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.7 7-6.3-3.9-6.3 3.9 1.7-7L2 9.5l7.1-.6z"
        fill={cheia ? "currentColor" : "none"}
        stroke={cheia ? "none" : "currentColor"}
        strokeWidth={cheia ? 0 : 1.6}
        strokeLinejoin="round"
        opacity={cheia ? 1 : 0.35}
      />
    </svg>
  );
}

/**
 * Nota TRUST como 1–5 estrelas (complementa o número `TRUST x/10`).
 * Verde (≥4★), amarelo (3★), cinza (≤2★). Sem nota → não renderiza nada.
 */
export function TrustEstrelas({
  nota,
  compacto = false,
}: {
  nota: number | null | undefined;
  compacto?: boolean;
}) {
  const n = estrelasDoTrust(nota);
  if (n == null) return null;
  const cor = n >= 4 ? "text-acc" : n === 3 ? "text-warn" : "text-mut";
  return (
    <span
      title={`${ESTRELA_DICA[n]} (${nota!.toFixed(1)}/10)`}
      aria-label={`Confiança ${n} de 5 estrelas`}
      className={`inline-flex items-center gap-0.5 cursor-help ${cor} ${compacto ? "text-[9px]" : "text-[10px]"}`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <EstrelaSVG key={i} cheia={i <= n} />
      ))}
    </span>
  );
}

/**
 * Nota de confiança `TRUST x/10` com cor dinâmica.
 * Sem nota (undefined/null) não renderiza nada — a UI nunca inventa confiança.
 */
export function TrustNota({
  nota,
  rotulo,
  amostra,
  compacto = false,
}: {
  nota: number | null | undefined;
  rotulo?: string | null;
  amostra?: number | null;
  compacto?: boolean;
}) {
  if (nota == null || !Number.isFinite(nota)) return null;
  const dica = `TRUST ${nota.toFixed(1)}/10${rotulo ? ` · ${rotulo}` : ""}${
    amostra != null ? ` · amostra ${amostra} jogos` : ""
  } — combina probabilidade do modelo (45%), EV (35%) e tamanho da amostra (20%); amostra abaixo de 5 jogos é penalizada.`;
  return (
    <span
      title={dica}
      className={`inline-flex items-center gap-1 rounded-md border font-black tabular-nums cursor-help ${trustCor(
        nota,
      )} ${compacto ? "px-1 py-0 text-[8px]" : "px-1.5 py-0.5 text-[9px]"}`}
    >
      <span className="opacity-70">TRUST</span>
      {nota.toFixed(1)}
      <span className="opacity-50">/10</span>
    </span>
  );
}

/**
 * Selo "🎯 IA Acertou os 3 últimos" — só aparece quando o Track Record confirma
 * que TODOS os últimos palpites liquidados do time naquele mercado deram green.
 */
export function SeloAcertos({
  acertosRecentes,
  serie,
}: {
  acertosRecentes: boolean | null | undefined;
  serie?: string | null;
}) {
  if (!acertosRecentes) return null;
  const quantos = serie ? serie.split("/")[0] : "3";
  return (
    <span
      title={`No nosso Track Record, os últimos ${serie ?? "3/3"} palpites liquidados deste time neste mercado deram green (dados reais, não estimativa).`}
      className="inline-flex items-center gap-1 rounded-full border border-acc bg-acc/20 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wide text-acc shadow-[0_0_8px_rgba(34,224,107,0.45)]"
    >
      🎯 IA acertou os {quantos} últimos
    </span>
  );
}

/** Selo da faixa de risco; não renderiza nada quando o pick não tem faixa. */
export function FaixaTag({
  faixa,
  compacto = false,
}: {
  faixa: FaixaRisco | null | undefined;
  compacto?: boolean;
}) {
  if (!faixa) return null;
  const v = VISUAL[faixa];
  return (
    <span
      title={v.dica}
      className={`inline-flex items-center gap-1 rounded-full border font-extrabold uppercase tracking-wide cursor-help ${v.classe} ${
        compacto ? "px-1.5 py-0 text-[8px]" : "px-2 py-0.5 text-[9px]"
      }`}
    >
      <span aria-hidden>{v.emoji}</span>
      {v.label}
    </span>
  );
}

/** Selo calculado direto da odd + probabilidade, sem depender do motor. */
export function FaixaTagDeOdd({ odd, prob }: { odd: number | null | undefined; prob: number | null | undefined }) {
  if (odd == null || prob == null) return null;
  return <FaixaTag faixa={faixaRisco(Number(odd), Number(prob))} compacto />;
}

/**
 * Comparação de odds: "Casa 1.90 · Justa 2.02 (−6%)".
 *
 * A odd justa é a odd do mercado SEM a comissão da casa (de-vig). Como a casa
 * sempre embute margem, a justa é normalmente MAIOR que a da casa — a diferença
 * negativa mostra exatamente quanto a casa está cobrando. Quando a odd da casa
 * for maior que a justa, o strip fica verde (a casa está pagando acima do justo).
 */
export function OddJustaLinha({
  odd,
  oddJusta,
  margem,
  className = "",
  explicar = false,
}: {
  odd: number;
  oddJusta: number | null;
  margem?: number | null;
  className?: string;
  /** Mostra a frase curta explicando o que a diferença significa. */
  explicar?: boolean;
}) {
  if (oddJusta == null) {
    return (
      <span className={`text-[9px] text-mut tabular-nums ${className}`}>
        Casa {odd.toFixed(2)} · justa indisponível
      </span>
    );
  }
  const folga = (odd / oddJusta - 1) * 100;
  const pagaAcima = folga > 0;
  const margemPct = margem != null ? Math.round(margem * 1000) / 10 : null;
  return (
    <span
      title={`Odd justa = odd da casa sem o overround do mercado${
        margemPct != null ? ` (margem da casa: ${margemPct}%)` : ""
      }. Casa acima da justa = a casa está pagando mais do que o preço justo.`}
      className={`inline-flex flex-wrap items-center gap-x-1.5 text-[9px] tabular-nums cursor-help ${className}`}
    >
      <span className="text-mut">
        Casa <b className="text-ink">{odd.toFixed(2)}</b>
      </span>
      <span className="text-mut">
        Justa <b className={pagaAcima ? "text-acc" : "text-ink"}>{oddJusta.toFixed(2)}</b>
      </span>
      <span className={`font-extrabold ${pagaAcima ? "text-acc" : "text-mut"}`}>
        {folga >= 0 ? "+" : ""}
        {folga.toFixed(1)}%
      </span>
      {margemPct != null && (
        <span className="text-[8px] text-mut/80">
          margem {margemPct.toFixed(1)}%
        </span>
      )}
      {explicar && (
        <span className={`text-[8px] font-bold ${pagaAcima ? "text-acc" : "text-mut"}`}>
          {pagaAcima ? "casa paga acima do justo" : "casa paga abaixo do justo"}
        </span>
      )}
    </span>
  );
}
