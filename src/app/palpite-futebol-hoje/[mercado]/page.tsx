import { rotaMercado } from "@/components/seo/rotaMercado";

/**
 * `/palpite-futebol-hoje/{mercado}` — uma página por mercado, hoje.
 *
 * ISR de 10 minutos: o número sai do banco (nunca do fornecedor no render) e a
 * página é pré-renderizada para os mercados ativos. `noindex` é decidido pela
 * porta (`passaPorta`): base curta continua no ar, fora do índice.
 *
 * O corpo vive em `rotaMercado` — as três janelas são o mesmo arquivo lá.
 */
export const revalidate = 600;
export const dynamicParams = true;

const rota = rotaMercado("hoje");

export const generateStaticParams = rota.generateStaticParams;
export const generateMetadata = rota.generateMetadata;
export default rota.Page;
