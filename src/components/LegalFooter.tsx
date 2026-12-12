import Link from "next/link";

/**
 * Crédito do Football Charts ("Data by football-charts.com").
 *
 * DESLIGADO DE PROPÓSITO. Hoje nenhum dado do Football Charts entra no produto:
 * a biblioteca e o MCP estão em pausa até o plano pago (xG e odds de fechamento
 * são `PaidPlanRequired`). Creditar dado que não usamos seria propaganda
 * enganosa, e a chave free é de uso pessoal — app público exige plano
 * Commercial.
 *
 * QUANDO LIGAR: junto com o plano Commercial, no mesmo PR que passar a consumir
 * os dados. Aí a obrigação da licença nasce junto com o uso, e não antes.
 */
const ATRIBUICAO_FOOTBALL_CHARTS = false;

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
      {ATRIBUICAO_FOOTBALL_CHARTS && (
        <p className="mt-1 text-ink/55">
          Parte das estatísticas de partida e das probabilidades vem do Football Charts{" "}
          <a
            href="https://www.football-charts.com"
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline"
          >
            Data by football-charts.com
          </a>
        </p>
      )}
    </footer>
  );
}