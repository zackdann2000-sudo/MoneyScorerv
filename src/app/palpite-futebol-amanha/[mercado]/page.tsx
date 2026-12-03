import { rotaMercado } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-amanha/{mercado}` — uma página por mercado, amanhã.
 *
 * Mesmo corpo de hoje/ontem (`rotaMercado`); só a janela muda.
 */
export const revalidate = 600;
export const dynamicParams = true;

const rota = rotaMercado("amanha");

export const generateStaticParams = rota.generateStaticParams;
export const generateMetadata = rota.generateMetadata;
export default rota.Page;
