import { rotaIndiceMercados } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-ontem` — índice dos mercados da data.
 *
 * Mesmo corpo de hoje/amanhã (`rotaIndiceMercados`); só a janela muda.
 */
export const revalidate = 600;

const rota = rotaIndiceMercados("ontem");

export const generateMetadata = rota.generateMetadata;
export default rota.Page;
