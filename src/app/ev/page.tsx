import { redirect } from "next/navigation";

/**
 * A antiga `/ev` (Oportunidades +EV) virou o **Feed Unificado** em
 * `/oportunidades`, que junta ValueBet + Tips Radar + Bankers. Mantemos esta
 * rota só como ponte para não quebrar links, favoritos e SEO antigos.
 */
export default function EvRedirect() {
  redirect("/oportunidades");
}
