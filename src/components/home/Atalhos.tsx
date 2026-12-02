import Link from "next/link";
import { Activity, Radar, Scale, Sparkles, Trophy } from "lucide-react";

/**
 * Atalhos da home logada — ficam ABAIXO da lista de jogos.
 *
 * São server-safe (sem hook nenhum): quem já entrou vê a grade primeiro e as
 * ferramentas logo depois. Antes os atalhos vinham antes da lista no painel.
 */
const ATALHOS = [
  { href: "/tips-radar", label: "Tips Radar", desc: "melhores mercados do dia", icon: Activity },
  { href: "/screener", label: "Screener", desc: "filtro por odd, prob e H2H", icon: Radar },
  { href: "/oportunidades", label: "Valor esperado", desc: "só o que tem EV+", icon: Sparkles },
  { href: "/desempenho", label: "Desempenho", desc: "acerto, ROI e CLV", icon: Scale },
  { href: "/hub/classificacao", label: "Classificação", desc: "tabelas das ligas", icon: Trophy },
];

export default function Atalhos() {
  return (
    <nav aria-label="Atalhos" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {ATALHOS.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          className="rounded-2xl border border-line bg-panel px-3 py-2.5 transition-colors hover:border-acc/50"
        >
          <a.icon className="h-3.5 w-3.5 text-acc" aria-hidden />
          <p className="mt-1 text-[11px] font-extrabold text-ink">{a.label}</p>
          <p className="text-[10px] leading-snug text-mut">{a.desc}</p>
        </Link>
      ))}
    </nav>
  );
}
