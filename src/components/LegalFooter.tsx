import Link from "next/link";

export default function LegalFooter() {
  return (
    <footer className="mt-8 mb-2 px-1 text-[11px] leading-relaxed text-ink/75">
      <p className="font-extrabold text-warn">+18 · Jogo responsável</p>
      <p className="mt-1">O GreenScore não é uma casa de apostas. +18. Projeções são estimativas, não garantias de acerto.</p>
      <p className="mt-1">
        {/* Fica no footer de propósito: é o link que precisa estar em TODA página,
            inclusive nas de quem ainda não tem conta. */}
        <Link href="/track-record" className="underline font-bold">Track Record Público</Link>
        {" · "}
        <Link href="/jogo-responsavel" className="underline font-bold">Ajuda</Link>
        {" · "}
        <Link href="/termos" className="underline font-bold">Termos</Link>
        {" · "}
        <Link href="/privacidade" className="underline font-bold">Privacidade (LGPD)</Link>
        {" · "}
        <Link href="/config#excluir" className="underline font-bold">Excluir meus dados</Link>
      </p>
    </footer>
  );
}