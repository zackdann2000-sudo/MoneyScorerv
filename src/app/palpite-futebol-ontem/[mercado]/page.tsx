import { rotaMercado } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-ontem/{mercado}` — uma página por mercado, ontem.
 *
 * Mesmo corpo de hoje/amanhã (`rotaMercado`); só a janela muda.
 */
export const revalidate = 600;
export const dynamicParams = true;

const rota = rotaMercado("ontem");

export const generateStaticParams = rota.generateStaticParams;
export const generateMetadata = rota.generateMetadata;
export default rota.Page;
