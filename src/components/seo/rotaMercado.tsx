import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PaginaMercado from "@/components/seo/PaginaMercado";
import IndiceMercados from "@/components/seo/IndiceMercados";
import { carregarIndice, carregarMercado } from "@/lib/seoMercadoDados";
import {
  caminhoIndice,
  caminhoMercado,
  descricaoMercado,
  indicePorSlug,
  mercadoPublicadoPorSlug,
  mercadosAtivos,
  tituloMercado,
  type JanelaSeo,
} from "@/lib/seoMercados";

/**
 * Fábrica das rotas `/palpite-futebol-{data}` e `/palpite-futebol-{data}/{mercado}`.
 *
 * As três janelas (hoje/amanhã/ontem) são o MESMO arquivo de propósito: só muda
 * a janela. Cada `page.tsx` guarda o que o Next lê estaticamente (`revalidate`,
 * `dynamicParams`) e reexporta o resto daqui — metadata dupicada em três
 * arquivos é como as três começam a divergir.
 *
 * `cache` mora DENTRO da fábrica: metadata e página da mesma rota compartilham
 * a carga de banco, e rotas diferentes não compartilham nada.
 */

type JanelaSlug = JanelaSeo["slug"];

type Props = { params: Promise<{ mercado: string }> };

/** Rota de mercado: `/palpite-futebol-{janela}/{mercado}`. */
export function rotaMercado(janelaSlug: JanelaSlug) {
  const janela = indicePorSlug(janelaSlug);
  const carregar = cache((slug: string) => {
    const mercado = mercadoPublicadoPorSlug(slug);
    return janela && mercado ? carregarMercado(janela, mercado) : Promise.resolve(null);
  });

  const generateStaticParams = () => mercadosAtivos().map((m) => ({ mercado: m.slug }));

  const generateMetadata = async ({ params }: Props): Promise<Metadata> => {
    const { mercado: slug } = await params;
    const dados = await carregar(slug);
    if (!dados) return { title: "Mercado não encontrado", robots: { index: false, follow: false } };
    return {
      title: tituloMercado(dados.mercado, dados.janela, dados.data),
      description: descricaoMercado(dados.mercado, dados.janela, dados.cobertura),
      alternates: { canonical: caminhoMercado(dados.janela, dados.mercado) },
      robots: { index: dados.porta.indexavel, follow: true },
    };
  };

  const Page = async ({ params }: Props) => {
    const { mercado: slug } = await params;
    const dados = await carregar(slug);
    if (!dados) notFound();
    return <PaginaMercado dados={dados} />;
  };

  return { generateStaticParams, generateMetadata, Page };
}

/** Rota de índice: `/palpite-futebol-{janela}` — os mercados da data. */
export function rotaIndiceMercados(janelaSlug: JanelaSlug) {
  const janela = indicePorSlug(janelaSlug);
  const carregar = cache(() => (janela ? carregarIndice(janela) : Promise.resolve(null)));

  const generateMetadata = async (): Promise<Metadata> => {
    const dados = await carregar();
    if (!dados) return { title: "Palpites por mercado", robots: { index: false, follow: false } };
    const j = dados.janela;
    return {
      title: `Palpites de ${j.rotulo} por mercado — 1X2, ambas marcam, gols e dupla chance`,
      description: `Os jogos de ${j.rotulo} com maior probabilidade em cada mercado: 1X2, dupla chance, ambas marcam e linhas de 1.5, 2.5 e 3.5 gols. Probabilidade do modelo e odd da casa, registradas antes do apito.`,
      alternates: { canonical: caminhoIndice(j) },
      robots: { index: dados.itens.some((i) => i.indexavel), follow: true },
    };
  };

  const Page = async () => {
    const dados = await carregar();
    if (!dados) notFound();
    return <IndiceMercados indice={dados} />;
  };

  return { generateMetadata, Page };
}
