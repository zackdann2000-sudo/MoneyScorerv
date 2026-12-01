import { Suspense } from "react";
import StatusAcesso from "@/components/StatusAcesso";
import BuscaGlobal from "@/components/BuscaGlobal";
import JogosTabs from "./JogosTabs";
import { carregarDia } from "@/lib/matchesLista";
import { hojeYmd } from "@/lib/semana";
import type { ListaInicial } from "@/components/flash/GamesBoard";

/* A lista é ao vivo: nada de HTML estático guardado. A frescura vem do cache
   do fornecedor (`espnGet`, 45s por liga) e o cliente refaz o polling a cada
   30s — o mesmo caminho que a rota `/api/matches` percorre. */
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const texto = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

/**
 * Aba Jogos do app (usuário logado). A landing de vendas fica em "/".
 *
 * SERVER COMPONENT desde o P0.3: o primeiro dia da grade é resolvido aqui e
 * entregue já renderizado no HTML. Quem continua no cliente (`JogosTabs` →
 * `GamesBoard`) é só o que precisa de interação: abas, filtros, polling de 30s
 * e o bloco ao vivo. Efeito colateral desejado: link compartilhado abre com a
 * lista visível, sem skeleton e sem depender de JS.
 */
export default async function JogosPage({ searchParams }: Props) {
  const sp = await searchParams;
  const dataParam = texto(sp.data);
  const data = /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hojeYmd();
  const esporteParam = texto(sp.esporte);
  const esporte: "football" | "nba" | "tennis" =
    esporteParam === "nba" || esporteParam === "tennis" ? esporteParam : "football";

  /* SSR só do futebol: é a grade principal e a única que usa o hub. NBA e tênis
     vêm do SuperTips e seguem carregando no cliente — não vale acoplar o render
     da página a um segundo fornecedor para economizar um spinner. */
  let initial: ListaInicial | null = null;
  if (esporte === "football") {
    try {
      const dia = await carregarDia(data.replace(/-/g, ""), { alertar: false });
      initial = {
        esporte,
        data,
        rows: dia.matches,
        updated: dia.now,
        degradado: Boolean(dia.degradado),
        err: dia.error && dia.matches.length === 0 ? dia.error : "",
      };
    } catch {
      /* Fonte fora no render: o cliente assume com o skeleton de sempre. */
      initial = null;
    }
  }

  return (
    <>
      <StatusAcesso />
      <BuscaGlobal inline />
      <Suspense fallback={<div className="py-10 text-center text-[13px] text-mut">Carregando…</div>}>
        <JogosTabs initial={initial} />
      </Suspense>
    </>
  );
}
