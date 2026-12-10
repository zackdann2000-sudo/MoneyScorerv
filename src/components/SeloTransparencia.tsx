/**
 * SELO DE TRANSPARÊNCIA — "Sem caixa-preta. Mostramos a conta."
 *
 * Presentacional puro (Server e Client Component): não calcula nada, não
 * depende de amostra, odd ou pick. Ele fala do MÉTODO — a conta existe e pode
 * ser conferida —, então aparece igual em qualquer tela, mesmo sem dado.
 *
 * Três tamanhos, um texto só (`SELO_TEXTO`):
 *   hero   → home deslogada, linha de confiança antes do CTA
 *   card   → ao lado do botão "Confira a conta", em card de pick
 *   rodape → fecho de análise / página institucional (discreto)
 *
 * Regra de copy (docs/GTM_PLAYBOOK.md): nada de promessa de lucro. O selo
 * promete auditabilidade, não acerto.
 */
import Link from "next/link";
import { ReceiptText } from "lucide-react";

/** Texto oficial — uma fonte só para o site inteiro. */
export const SELO_TEXTO = "Sem caixa-preta. Mostramos a conta.";

export const SELO_SUB =
  "Probabilidade do modelo, odd justa, odd do mercado e EV — linha por linha.";

export type VarianteSelo = "hero" | "card" | "rodape";

const BASE =
  "inline-flex items-center gap-1.5 font-bold transition-colors";

const VARIANTE: Record<VarianteSelo, string> = {
  hero: `${BASE} flex-wrap rounded-full border border-acc/45 bg-panel2 px-3.5 py-2 text-[12px] text-ink hover:border-acc/70`,
  card: `${BASE} rounded-full border border-line bg-panel2 px-2 py-0.5 text-[9px] text-mut`,
  rodape: `${BASE} rounded-full border border-line bg-transparent px-2.5 py-1 text-[10px] text-mut`,
};

const ICONE: Record<VarianteSelo, string> = {
  hero: "h-3.5 w-3.5 text-acc",
  card: "h-2.5 w-2.5 text-acc",
  rodape: "h-3 w-3 text-acc/70",
};

export default function SeloTransparencia({
  variante = "hero",
  comSubtitulo = false,
  href,
  className = "",
}: {
  variante?: VarianteSelo;
  /** Só no `hero`: acrescenta a linha que explica o que abre. */
  comSubtitulo?: boolean;
  /** Quando informado, o selo inteiro vira link (ex.: `/metodologia`). */
  href?: string;
  className?: string;
}) {
  const rotulo = `Selo de transparência: ${SELO_TEXTO}`;

  const corpo = (
    <>
      <ReceiptText className={ICONE[variante]} aria-hidden />
      <strong className={variante === "hero" ? "text-acc" : "font-bold"}>
        {SELO_TEXTO}
      </strong>
      {comSubtitulo && variante === "hero" ? (
        <>
          <span aria-hidden className="mx-1 h-3 w-px bg-line" />
          <span className="text-[11px] font-semibold text-mut">{SELO_SUB}</span>
        </>
      ) : null}
    </>
  );

  /* Com link, mantém a semântica de LINK (nada de role="note" aqui: trocar o
     papel do <a> esconde de leitor de tela que ele navega). O texto já é
     autoexplicativo, então o rótulo extra fica só no title (hover). */
  if (href) {
    return (
      <Link
        href={href}
        title={rotulo}
        className={`${VARIANTE[variante]} ${className}`}
      >
        {corpo}
      </Link>
    );
  }

  return (
    <span
      role="note"
      aria-label={rotulo}
      title={rotulo}
      className={`${VARIANTE[variante]} ${className}`}
    >
      {corpo}
    </span>
  );
}
