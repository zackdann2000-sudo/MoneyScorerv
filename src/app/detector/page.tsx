import { redirect } from "next/navigation";

/**
 * O antigo "Bet Detector" virou **Tips Radar** (`/tips-radar`).
 *
 * Mantemos esta rota apenas como ponte para não quebrar links, favoritos e
 * SEO antigos. A API `/api/detector` continua existindo em paralelo (usada
 * pelo Screener para ler o catálogo de métricas).
 */
export default function DetectorRedirect() {
  redirect("/tips-radar");
}
