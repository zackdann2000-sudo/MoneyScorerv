import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import IndiceMercados from "@/components/seo/IndiceMercados";
import { carregarIndice } from "@/lib/seoMercadoDados";
import { caminhoIndice, indicePorSlug } from "@/lib/seoMercados";

/**
 * `/palpite-futebol-hoje` — índice dos mercados da data.
 *
 * Uma consulta serve os 6 cards (a montagem é em memória). Indexação segue a
 * mesma porta das folhas: se nenhum mercado da data tem base, o índice sai com
 * `noindex` em vez de virar página vazia no Google.
 */
export const revalidate = 600;

const JANELA = "amanha" as const;

const carregar = cache(() => {
  const janela = indicePorSlug(JANELA);
  return janela ? carregarIndice(janela) : Promise.resolve(null);
});

export async function generateMetadata(): Promise<Metadata> {
  const dados = await carregar();
  if (!dados) return { title: "Palpites por mercado", robots: { index: false, follow: false } };
  const janela = dados.janela;
  return {
    title: `Palpites de ${janela.rotulo} por mercado — 1X2, ambas marcam, gols e dupla chance`,
    description: `Os jogos de ${janela.rotulo} com maior probabilidade em cada mercado: 1X2, dupla chance, ambas marcam e linhas de 1.5, 2.5 e 3.5 gols. Probabilidade do modelo e odd da casa, registradas antes do apito.`,
    alternates: { canonical: caminhoIndice(janela) },
    robots: { index: dados.itens.some((i) => i.indexavel), follow: true },
  };
}

export default async function Page() {
  const dados = await carregar();
  if (!dados) notFound();
  return <IndiceMercados indice={dados} />;
}
