"use client";

import { Flame, TrendingUp } from "lucide-react";
import FatoresXg from "@/components/hub/FatoresXg";
import PadroesEstatisticos from "@/components/hub/PadroesEstatisticos";
import type { FatorXgBruto } from "@/lib/hub/fatoresXg";
import type { InsightCache } from "@/lib/hub/padroes";
import type { RelatorioIA } from "@/lib/hub/aiReport";

/**
 * "Fatores de xG" + "Padrões estatísticos" na aba Pré-Live de `/jogos/[id]`.
 *
 * A Pré-Live trabalha com o id do evento na ESPN; o Hub guarda outra chave. Quem
 * faz a ponte é a rota fina `/api/matches/[id]/insights`, que só lê cache —
 * nenhum fornecedor é chamado e nenhum número é recalculado aqui. O fetch mora
 * no `PreLiveTab` (um só para os três blocos: relatório, padrões e fatores).
 *
 * Jogo que o Hub não sincronizou (`found: false`) continua renderizando os dois
 * cards — com o aviso de indisponível dentro de cada um. Esconder o bloco todo
 * escondia junto a informação de que o xG é que está fora, não a tela.
 */

export type RespostaInsights = {
  found?: boolean;
  xg?: { home: number; away: number } | null;
  labInsights?: InsightCache[];
  xgFactors?: FatorXgBruto[];
  /** `estado` = situação real do jogo (pre / ao-vivo / encerrado), lida do
   *  `hub_fixture.live_state`. `tipo` é o rótulo que o sync gravou e que nunca
   *  é atualizado depois — por isso ele não decide mais o texto do card. */
  analise?: {
    tipo: string;
    atualizadoEm: string;
    estado?: "pre" | "ao-vivo" | "encerrado" | null;
    inicio?: string | null;
  } | null;
  relatorio?: RelatorioIA | null;
};

/**
 * Data em America/Sao_Paulo.
 *
 * `toLocaleDateString` sem fuso usa o do aparelho e a data do servidor chega em
 * UTC (ISO): perto da meia-noite o card datava o dia anterior. Fuso fixo acaba
 * com isso.
 */
function diaBR(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

/**
 * Rótulo do card: o ESTADO DO JOGO manda.
 *
 * Antes o texto saía do `tipo` gravado na análise ("Preview"), que o sync nunca
 * atualiza — jogo encerrado continuava anunciado como "preview · 04/12/2026".
 */
function notaAnalise(a: NonNullable<RespostaInsights["analise"]>): string {
  const quando = a.atualizadoEm ? diaBR(a.atualizadoEm) : "";
  const rotulo =
    a.estado === "encerrado"
      ? "análise final"
      : a.estado === "ao-vivo"
        ? "ao vivo"
        : a.estado === "pre"
          ? "preview"
          : a.tipo === "Final"
            ? "análise final"
            : "preview";
  return quando ? `${rotulo} · ${quando}` : rotulo;
}

function Cabecalho({ icone, titulo, nota }: { icone: React.ReactNode; titulo: string; nota?: string }) {
  return (
    <div className="mb-1 flex items-center gap-1.5 px-0.5">
      <span className="text-acc">{icone}</span>
      <h3 className="font-display text-[10px] font-black uppercase tracking-wide text-txt">{titulo}</h3>
      {nota && <span className="ml-auto text-[9px] font-bold text-mut">{nota}</span>}
    </div>
  );
}

export function InsightsCache({
  dados,
  home,
  away,
}: {
  /** `null` = ainda carregando; `{}`/`found:false` = jogo fora do Hub. */
  dados: RespostaInsights | null;
  home: string;
  away: string;
}) {
  if (!dados) {
    return (
      <div className="space-y-2">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-24" />
      </div>
    );
  }

  /* Jogo fora do Hub (`found: false`): os blocos continuam na tela com o aviso
     de indisponível. Antes um `return null` escondia "Fatores de xG" e
     "Padrões" juntos — a pessoa ficava sem saber se o dado não existia ou se
     a tela tinha quebrado. Cada bloco é independente: um vazio não derruba o
     outro. */
  const nota = dados.analise ? notaAnalise(dados.analise) : undefined;

  return (
    <div className="space-y-4">
      <section>
        <Cabecalho icone={<Flame className="h-3.5 w-3.5" />} titulo="Fatores de xG" nota={nota} />
        <FatoresXg home={{ name: home }} away={{ name: away }} xg={dados.xg ?? null} fatores={dados.xgFactors ?? []} />
      </section>
      <section>
        <Cabecalho
          icone={<TrendingUp className="h-3.5 w-3.5" />}
          titulo="Padrões estatísticos"
          nota={dados.labInsights?.length ? `${dados.labInsights.length} padrões` : undefined}
        />
        <PadroesEstatisticos padroes={dados.labInsights ?? []} />
      </section>
    </div>
  );
}

export default InsightsCache;
