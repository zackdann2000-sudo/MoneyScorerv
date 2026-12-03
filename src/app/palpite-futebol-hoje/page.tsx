import { rotaIndiceMercados } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-hoje` — índice dos mercados da data.
 *
 * Uma consulta serve os 6 cards (a montagem é em memória). Indexação segue a
 * mesma porta das folhas: se nenhum mercado da data tem base, o índice sai com
 * `noindex` em vez de virar página vazia no Google.
 *
 * O corpo vive em `rotaIndiceMercados` — as três janelas são o mesmo arquivo lá.
 */
export const revalidate = 600;

const rota = rotaIndiceMercados("hoje");

export const generateMetadata = rota.generateMetadata;
export default rota.Page;
