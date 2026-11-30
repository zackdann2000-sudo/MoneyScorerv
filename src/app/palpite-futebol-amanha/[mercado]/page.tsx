import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PaginaMercado from "@/components/seo/PaginaMercado";
import { carregarMercado } from "@/lib/seoMercadoDados";
import {
  caminhoMercado,
  descricaoMercado,
  indicePorSlug,
  mercadoPublicadoPorSlug,
  mercadosAtivos,
  tituloMercado,
} from "@/lib/seoMercados";

/**
 * `/palpite-futebol-hoje/{mercado}` — uma página por mercado, hoje.
 *
 * ISR de 10 minutos: o número sai do banco (nunca do fornecedor no render), e a
 * página inteira é pré-renderizada para os 6 mercados ativos. `dynamicParams`
 * fica ligado para o dia em que `melhores-dicas` tiver dado e não exigir deploy.
 *
 * `noindex` é decidido pela porta (`passaPorta`): base curta continua no ar, mas
 * fora do índice. É o que impede a página de nascer como thin content.
 *
 * As três rotas (hoje/amanhã/ontem) são o MESMO arquivo de propósito: só muda a
 * janela. Duplicar o corpo em três arquivos é como as três começam a divergir.
 */
export const revalidate = 600;
export const dynamicParams = true;

const JANELA = "amanha" as const;

type Props = { params: Promise<{ mercado: string }> };

/** Metadata e página compartilham a mesma carga de banco. */
const carregar = cache((slug: string) => {
  const janela = indicePorSlug(JANELA);
  const mercado = mercadoPublicadoPorSlug(slug);
  if (!janela || !mercado) return Promise.resolve(null);
  return carregarMercado(janela, mercado);
});

export function generateStaticParams() {
  return mercadosAtivos().map((m) => ({ mercado: m.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mercado: slug } = await params;
  const dados = await carregar(slug);
  if (!dados) return { title: "Mercado não encontrado", robots: { index: false, follow: false } };
  return {
    title: tituloMercado(dados.mercado, dados.janela, dados.data),
    description: descricaoMercado(dados.mercado, dados.janela, dados.cobertura),
    alternates: { canonical: caminhoMercado(dados.janela, dados.mercado) },
    robots: { index: dados.porta.indexavel, follow: true },
  };
}

export default async function Page({ params }: Props) {
  const { mercado: slug } = await params;
  const dados = await carregar(slug);
  if (!dados) notFound();
  return <PaginaMercado dados={dados} />;
}
