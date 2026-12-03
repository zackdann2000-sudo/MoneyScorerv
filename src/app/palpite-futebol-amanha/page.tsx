import { rotaIndiceMercados } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-amanha` — índice dos mercados da data.
 *
 * Mesmo corpo de hoje/ontem (`rotaIndiceMercados`); só a janela muda.
 */
export const revalidate = 600;

const rota = rotaIndiceMercados("amanha");

export const generateMetadata = rota.generateMetadata;
export default rota.Page;
